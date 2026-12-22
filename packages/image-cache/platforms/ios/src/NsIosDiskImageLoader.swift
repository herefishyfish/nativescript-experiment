#if canImport(UIKit)
import CommonCrypto
import Foundation
import ImageIO
import UIKit
import NsExperimentIosRuntime

/// High-performance native iOS disk + memory image cache implementing `NsIosImageLoader` (`priority = 100`).
/// Uses `NSCache` for memory, SHA-256 keyed files in `Library/Caches/NsImageCache` for disk,
/// deduplicated `URLSession` in-flight tasks, and `ImageIO` downsampled thumbnail decoding.
public final class NsIosDiskImageLoader: NSObject, NsIosImageLoader {
    public static let shared = NsIosDiskImageLoader()

    public var loaderName: String { "ios-disk" }
    public var priority: Int { 100 }

    private let memoryCache = NSCache<NSString, UIImage>()
    private let diskQueue = DispatchQueue(label: "org.nativescript.imagecache.disk", qos: .utility, attributes: .concurrent)
    private let session: URLSession
    private let cacheDir: URL

    private let stateLock = NSLock()
    private let activeUrls = NSMapTable<UIImageView, NSString>.weakToStrongObjects()
    private var inFlightWaiters: [String: [Waiter]] = [:]
    private var inFlightTasks: [String: URLSessionDataTask] = [:]

    private var memoryHits: Int64 = 0
    private var diskHits: Int64 = 0
    private var networkLoads: Int64 = 0
    private var failedLoads: Int64 = 0
    private var prefetched: Int64 = 0

    public var defaultTransition: String = "none"
    public var defaultFadeDurationSec: TimeInterval = 0.15

    private struct Waiter {
        weak var imageView: UIImageView?
        let cacheKey: String
        let transition: String
        let onSuccess: ((String) -> Void)?
        let onError: ((String) -> Void)?
    }

    public override init() {
        let caches = FileManager.default.urls(for: .cachesDirectory, in: .userDomainMask).first
            ?? URL(fileURLWithPath: NSTemporaryDirectory(), isDirectory: true)
        self.cacheDir = caches.appendingPathComponent("NsImageCache", isDirectory: true)
        let config = URLSessionConfiguration.default
        config.urlCache = nil // Managed explicitly by NsImageCache disk store
        config.httpMaximumConnectionsPerHost = 6
        config.timeoutIntervalForRequest = 15
        self.session = URLSession(configuration: config)
        super.init()

        memoryCache.totalCostLimit = 64 * 1024 * 1024 // 64 MB
        memoryCache.countLimit = 256
        try? FileManager.default.createDirectory(at: cacheDir, withIntermediateDirectories: true)
    }

    // MARK: - NsIosImageLoader Protocol

    public func loadImage(
        into imageView: UIImageView,
        url: String,
        hintWidthPx: Int32,
        hintHeightPx: Int32,
        completion: ((UIImage?, Error?) -> Void)?
    ) {
        let scale = max(1, imageView.window?.screen.scale ?? UIScreen.main.scale)
        let targetWidthPt = hintWidthPx > 0 ? CGFloat(hintWidthPx) / scale : 0
        let targetHeightPt = hintHeightPx > 0 ? CGFloat(hintHeightPx) / scale : 0
        loadDetailed(
            src: url,
            into: imageView,
            targetWidthPt: targetWidthPt,
            targetHeightPt: targetHeightPt,
            placeHolder: nil,
            errorHolder: nil,
            fallback: nil,
            transition: defaultTransition,
            onStart: nil,
            onSuccess: completion.map { cb in
                { [weak imageView] _ in cb(imageView?.image, nil) }
            },
            onError: completion.map { cb in
                { message in
                    cb(nil, NSError(domain: "NsIosDiskImageLoader", code: -1, userInfo: [NSLocalizedDescriptionKey: message]))
                }
            }
        )
    }

    public func cancelLoad(for imageView: UIImageView) {
        stateLock.lock()
        activeUrls.removeObject(forKey: imageView)
        stateLock.unlock()
    }

    public func prefetch(urls: [String]) {
        let valid = urls.map { $0.trimmingCharacters(in: .whitespacesAndNewlines) }
            .filter { $0.hasPrefix("http://") || $0.hasPrefix("https://") }
        guard !valid.isEmpty else { return }

        diskQueue.async { [weak self] in
            guard let self = self else { return }
            for urlStr in valid {
                let fileURL = self.diskFileURL(for: urlStr)
                if FileManager.default.fileExists(atPath: fileURL.path) {
                    continue
                }
                guard let url = URL(string: urlStr) else { continue }
                self.stateLock.lock()
                self.prefetched += 1
                self.stateLock.unlock()
                let task = self.session.dataTask(with: url) { [weak self] data, response, _ in
                    guard let self = self,
                          let data = data, !data.isEmpty,
                          let http = response as? HTTPURLResponse,
                          (200...299).contains(http.statusCode) else { return }
                    try? data.write(to: fileURL, options: .atomic)
                }
                task.resume()
            }
        }
    }

    public func clearCache() {
        memoryCache.removeAllObjects()
        stateLock.lock()
        inFlightTasks.values.forEach { $0.cancel() }
        inFlightTasks.removeAll()
        inFlightWaiters.removeAll()
        memoryHits = 0
        diskHits = 0
        networkLoads = 0
        failedLoads = 0
        prefetched = 0
        stateLock.unlock()

        let dir = cacheDir
        diskQueue.async(flags: .barrier) {
            let fm = FileManager.default
            if let entries = try? fm.contentsOfDirectory(at: dir, includingPropertiesForKeys: nil) {
                for entry in entries {
                    try? fm.removeItem(at: entry)
                }
            }
        }
    }

    public func statsJson() -> String {
        var diskFiles = 0
        var diskBytes: Int64 = 0
        let fm = FileManager.default
        if let entries = try? fm.contentsOfDirectory(
            at: cacheDir,
            includingPropertiesForKeys: [.fileSizeKey, .isRegularFileKey],
            options: [.skipsHiddenFiles]
        ) {
            for url in entries {
                if let vals = try? url.resourceValues(forKeys: [.fileSizeKey, .isRegularFileKey]),
                   vals.isRegularFile == true {
                    diskFiles += 1
                    diskBytes += Int64(vals.fileSize ?? 0)
                }
            }
        }

        stateLock.lock()
        let mem = memoryHits
        let disk = diskHits
        let net = networkLoads
        let fail = failedLoads
        let pref = prefetched
        stateLock.unlock()

        let obj: [String: Any] = [
            "engine": loaderName,
            "memoryHits": mem,
            "diskHits": disk,
            "networkLoads": net,
            "failedLoads": fail,
            "prefetched": pref,
            "prefetchCount": pref,
            "diskFiles": diskFiles,
            "diskBytes": diskBytes
        ]
        if let data = try? JSONSerialization.data(withJSONObject: obj),
           let str = String(data: data, encoding: .utf8) {
            return str
        }
        return "{\"engine\":\"ios-disk\",\"memoryHits\":\(mem),\"diskHits\":\(disk),\"networkLoads\":\(net),\"prefetched\":\(pref),\"diskFiles\":\(diskFiles),\"diskBytes\":\(diskBytes)}"
    }

    // MARK: - Rich Load API (used by NsIosImageCachePlugin)

    internal func loadDetailed(
        src: String,
        into imageView: UIImageView,
        targetWidthPt: CGFloat,
        targetHeightPt: CGFloat,
        placeHolder: String?,
        errorHolder: String?,
        fallback: String?,
        transition: String,
        onStart: (() -> Void)?,
        onSuccess: ((String) -> Void)?,
        onError: ((String) -> Void)?
    ) {
        let trimmed = src.trimmingCharacters(in: .whitespacesAndNewlines)
        if trimmed.isEmpty {
            cancelLoad(for: imageView)
            applySpec(fallback ?? placeHolder, to: imageView)
            return
        }

        if trimmed.hasPrefix("res://") {
            cancelLoad(for: imageView)
            let name = String(trimmed.dropFirst(6))
            if let img = UIImage(named: name) {
                imageView.image = img
                onSuccess?("local")
            } else {
                applySpec(errorHolder ?? fallback, to: imageView)
                onError?("Resource not found: \(trimmed)")
            }
            return
        }

        if trimmed.hasPrefix("file://") || trimmed.hasPrefix("/") {
            cancelLoad(for: imageView)
            let path = trimmed.hasPrefix("file://") ? String(trimmed.dropFirst(7)) : trimmed
            if let img = UIImage(contentsOfFile: path) {
                imageView.image = img
                onSuccess?("local")
            } else {
                applySpec(errorHolder ?? fallback, to: imageView)
                onError?("File not found: \(trimmed)")
            }
            return
        }

        let maxPx = quantizeBucket(widthPt: targetWidthPt, heightPt: targetHeightPt, view: imageView)
        let cacheKey = "\(trimmed)#\(maxPx)"

        stateLock.lock()
        activeUrls.setObject(cacheKey as NSString, forKey: imageView)
        stateLock.unlock()

        if let cached = memoryCache.object(forKey: cacheKey as NSString) {
            stateLock.lock()
            memoryHits += 1
            stateLock.unlock()
            applyImage(cached, to: imageView, transition: "none")
            onSuccess?("memory")
            return
        }

        onStart?()
        if let ph = placeHolder {
            applySpec(ph, to: imageView)
        } else {
            imageView.image = nil
        }

        let waiter = Waiter(imageView: imageView, cacheKey: cacheKey, transition: transition, onSuccess: onSuccess, onError: onError)
        var shouldStart = false
        stateLock.lock()
        if inFlightWaiters[cacheKey] != nil {
            inFlightWaiters[cacheKey]?.append(waiter)
        } else {
            inFlightWaiters[cacheKey] = [waiter]
            shouldStart = true
        }
        stateLock.unlock()

        guard shouldStart else { return }

        let fileURL = diskFileURL(for: trimmed)
        diskQueue.async { [weak self] in
            guard let self = self else { return }
            if let diskData = try? Data(contentsOf: fileURL), !diskData.isEmpty,
               let decoded = Self.decodeDownsampled(data: diskData, maxPixelSize: maxPx) {
                self.memoryCache.setObject(decoded, forKey: cacheKey as NSString, cost: Self.imageCost(decoded))
                self.stateLock.lock()
                self.diskHits += 1
                self.stateLock.unlock()
                self.finishWaiters(cacheKey: cacheKey, image: decoded, source: "disk", error: nil, errorHolder: errorHolder, fallback: fallback)
                return
            }

            guard let url = URL(string: trimmed) else {
                self.stateLock.lock()
                self.failedLoads += 1
                self.stateLock.unlock()
                self.finishWaiters(cacheKey: cacheKey, image: nil, source: nil, error: "Invalid URL: \(trimmed)", errorHolder: errorHolder, fallback: fallback)
                return
            }

            let task = self.session.dataTask(with: url) { [weak self] data, response, err in
                guard let self = self else { return }
                defer {
                    self.stateLock.lock()
                    self.inFlightTasks.removeValue(forKey: cacheKey)
                    self.stateLock.unlock()
                }
                if let err = err {
                    self.stateLock.lock()
                    self.failedLoads += 1
                    self.stateLock.unlock()
                    self.finishWaiters(cacheKey: cacheKey, image: nil, source: nil, error: err.localizedDescription, errorHolder: errorHolder, fallback: fallback)
                    return
                }
                guard let data = data, !data.isEmpty,
                      let http = response as? HTTPURLResponse,
                      (200...299).contains(http.statusCode),
                      let decoded = Self.decodeDownsampled(data: data, maxPixelSize: maxPx) else {
                    self.stateLock.lock()
                    self.failedLoads += 1
                    self.stateLock.unlock()
                    self.finishWaiters(cacheKey: cacheKey, image: nil, source: nil, error: "Image decode or HTTP error", errorHolder: errorHolder, fallback: fallback)
                    return
                }

                self.memoryCache.setObject(decoded, forKey: cacheKey as NSString, cost: Self.imageCost(decoded))
                self.diskQueue.async(flags: .barrier) {
                    try? data.write(to: fileURL, options: .atomic)
                }
                self.stateLock.lock()
                self.networkLoads += 1
                self.stateLock.unlock()
                self.finishWaiters(cacheKey: cacheKey, image: decoded, source: "network", error: nil, errorHolder: errorHolder, fallback: fallback)
            }

            self.stateLock.lock()
            self.inFlightTasks[cacheKey] = task
            self.stateLock.unlock()
            task.resume()
        }
    }

    private func finishWaiters(
        cacheKey: String,
        image: UIImage?,
        source: String?,
        error: String?,
        errorHolder: String?,
        fallback: String?
    ) {
        stateLock.lock()
        let waiters = inFlightWaiters.removeValue(forKey: cacheKey) ?? []
        stateLock.unlock()

        DispatchQueue.main.async { [weak self] in
            guard let self = self else { return }
            for w in waiters {
                guard let iv = w.imageView else { continue }
                self.stateLock.lock()
                let currentKey = self.activeUrls.object(forKey: iv) as String?
                self.stateLock.unlock()
                guard currentKey == w.cacheKey else { continue }

                if let image = image, let source = source {
                    self.applyImage(image, to: iv, transition: w.transition)
                    w.onSuccess?(source)
                } else {
                    self.applySpec(errorHolder ?? fallback, to: iv)
                    w.onError?(error ?? "Image load failed")
                }
            }
        }
    }

    private func applyImage(_ image: UIImage, to imageView: UIImageView, transition: String) {
        if transition.lowercased() == "fade" {
            UIView.transition(with: imageView, duration: defaultFadeDurationSec, options: .transitionCrossDissolve) {
                imageView.image = image
            }
        } else {
            imageView.image = image
        }
    }

    private func applySpec(_ spec: String?, to imageView: UIImageView) {
        guard let trimmed = spec?.trimmingCharacters(in: .whitespacesAndNewlines), !trimmed.isEmpty else {
            imageView.image = nil
            return
        }
        if trimmed.hasPrefix("#"), let color = NsIosColor.parseCssHex(trimmed) {
            imageView.image = nil
            imageView.backgroundColor = color
            return
        }
        if trimmed.hasPrefix("res://") {
            imageView.image = UIImage(named: String(trimmed.dropFirst(6)))
        }
    }

    // MARK: - Helpers (SHA-256 Disk Key + ImageIO Downsampling)

    private func diskFileURL(for url: String) -> URL {
        cacheDir.appendingPathComponent(Self.sha256Hex(url), isDirectory: false)
    }

    private static func sha256Hex(_ string: String) -> String {
        let data = Data(string.utf8)
        var digest = [UInt8](repeating: 0, count: Int(CC_SHA256_DIGEST_LENGTH))
        data.withUnsafeBytes { raw in
            _ = CC_SHA256(raw.baseAddress, CC_LONG(data.count), &digest)
        }
        return digest.map { String(format: "%02x", $0) }.joined()
    }

    private func quantizeBucket(widthPt: CGFloat, heightPt: CGFloat, view: UIImageView) -> Int {
        let scale = max(1, UIScreen.main.scale)
        let wPt = widthPt > 0 ? widthPt : view.bounds.width
        let hPt = heightPt > 0 ? heightPt : view.bounds.height
        let maxPx = Int((max(wPt, hPt) * scale).rounded())
        if maxPx <= 0 { return 1080 }
        if maxPx <= 160 { return 160 }
        if maxPx <= 320 { return 320 }
        if maxPx <= 640 { return 640 }
        return min(2048, maxPx)
    }

    private static func decodeDownsampled(data: Data, maxPixelSize: Int) -> UIImage? {
        let sourceOpts: [CFString: Any] = [kCGImageSourceShouldCache: false]
        guard let source = CGImageSourceCreateWithData(data as CFData, sourceOpts as CFDictionary) else {
            return UIImage(data: data)
        }
        let thumbOpts: [CFString: Any] = [
            kCGImageSourceCreateThumbnailFromImageAlways: true,
            kCGImageSourceShouldCacheImmediately: true,
            kCGImageSourceCreateThumbnailWithTransform: true,
            kCGImageSourceThumbnailMaxPixelSize: max(1, maxPixelSize)
        ]
        guard let cgImage = CGImageSourceCreateThumbnailAtIndex(source, 0, thumbOpts as CFDictionary) else {
            return UIImage(data: data)
        }
        return UIImage(cgImage: cgImage)
    }

    private static func imageCost(_ image: UIImage) -> Int {
        guard let cg = image.cgImage else { return 1 }
        return max(1, cg.bytesPerRow * cg.height)
    }
}
#endif
