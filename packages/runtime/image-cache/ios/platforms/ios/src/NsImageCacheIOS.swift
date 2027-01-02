//
//  NsImageCacheIOS.swift
//  @ns-experiment/image-cache
//
//  Two-tier iOS image cache (in-memory `NSCache` + persistent `URLCache`) with
//  URL scheme allowlist (`http`/`https`), streaming accumulated-byte guards
//  (`NsIOSBoundedImageFetcher`), pre-decode ImageIO pixel dimension checks,
//  overflow-safe byte-cost accounting, per-request `UUID` token matching on
//  reused `UIImageView`s, main-thread delivery, prefetching, and memory-warning eviction.
//

import Foundation
#if canImport(UIKit)
import UIKit
import NsHostIOS

@objc(NsImageCacheIOS)
@objcMembers
public final class NsImageCacheIOS: NSObject {
    public static let shared = NsImageCacheIOS()

    private static let allowedSchemes: Set<String> = ["http", "https"]
    private static let maxResponseBytes: Int = 25 * 1024 * 1024

    private let memoryCache = NSCache<NSString, UIImage>()
    private let fetcher: NsIOSBoundedImageFetcher
    private let lock = NSLock()
    private let activeHandles = NSMapTable<UIImageView, NsIOSImageFetchHandle>.weakToStrongObjects()
    private let activeTokens = NSMapTable<UIImageView, NSUUID>.weakToStrongObjects()

    public override init() {
        memoryCache.totalCostLimit = 64 * 1024 * 1024
        let config = URLSessionConfiguration.default
        config.urlCache = URLCache(memoryCapacity: 16 * 1024 * 1024, diskCapacity: 128 * 1024 * 1024, diskPath: "ns_image_cache")
        config.requestCachePolicy = .returnCacheDataElseLoad
        fetcher = NsIOSBoundedImageFetcher(configuration: config, maxBytes: Self.maxResponseBytes)
        super.init()
        NotificationCenter.default.addObserver(
            self,
            selector: #selector(clearMemory),
            name: UIApplication.didReceiveMemoryWarningNotification,
            object: nil
        )
    }

    deinit {
        NotificationCenter.default.removeObserver(self)
    }

    private func validatedRemoteURL(_ urlString: String) -> URL? {
        let trimmed = urlString.trimmingCharacters(in: .whitespacesAndNewlines)
        guard let url = URL(string: trimmed),
              let scheme = url.scheme?.lowercased(),
              Self.allowedSchemes.contains(scheme),
              let host = url.host, !host.isEmpty else {
            return nil
        }
        return url
    }

    public func cancelLoad(for imageView: UIImageView) {
        lock.lock()
        let prevHandle = activeHandles.object(forKey: imageView)
        activeHandles.removeObject(forKey: imageView)
        activeTokens.removeObject(forKey: imageView)
        lock.unlock()
        prevHandle?.cancel()
    }

    public func loadImage(urlString: String, into imageView: UIImageView) {
        guard let url = validatedRemoteURL(urlString) else {
            cancelLoad(for: imageView)
            return
        }
        let normalizedKey = url.absoluteString as NSString
        let requestToken = UUID()
        let tokenObj = requestToken as NSUUID

        lock.lock()
        let prevHandle = activeHandles.object(forKey: imageView)
        activeHandles.removeObject(forKey: imageView)
        activeTokens.setObject(tokenObj, forKey: imageView)
        lock.unlock()
        prevHandle?.cancel()

        if let cached = memoryCache.object(forKey: normalizedKey) {
            let assign = { [weak self, weak imageView] in
                guard let self = self, let iv = imageView else { return }
                self.lock.lock()
                let stillMatches = (self.activeTokens.object(forKey: iv) == tokenObj)
                self.lock.unlock()
                if stillMatches {
                    iv.image = cached
                }
            }
            if Thread.isMainThread {
                assign()
            } else {
                DispatchQueue.main.async(execute: assign)
            }
            return
        }

        let handle = fetcher.fetchImage(url: url, maxBytes: Self.maxResponseBytes, token: requestToken) { [weak self, weak imageView] img, completedToken in
            guard let self = self else { return }
            let completedObj = completedToken as NSUUID
            if let img = img {
                let cost = NsIOSBoundedImageFetcher.safeImageCost(img)
                self.memoryCache.setObject(img, forKey: normalizedKey, cost: cost)
            }
            DispatchQueue.main.async { [weak self, weak imageView] in
                guard let self = self, let iv = imageView else { return }
                self.lock.lock()
                let stillMatches = (self.activeTokens.object(forKey: iv) == completedObj)
                if stillMatches {
                    self.activeHandles.removeObject(forKey: iv)
                }
                self.lock.unlock()
                if stillMatches, let img = img {
                    iv.image = img
                }
            }
        }

        lock.lock()
        if activeTokens.object(forKey: imageView) == tokenObj {
            activeHandles.setObject(handle, forKey: imageView)
            lock.unlock()
        } else {
            lock.unlock()
            handle.cancel()
        }
    }

    public func prefetch(urlString: String) {
        guard let url = validatedRemoteURL(urlString) else { return }
        let key = url.absoluteString as NSString
        if memoryCache.object(forKey: key) != nil { return }
        _ = fetcher.fetchImage(url: url, maxBytes: Self.maxResponseBytes) { [weak self] img, _ in
            guard let self = self, let img = img else { return }
            let cost = NsIOSBoundedImageFetcher.safeImageCost(img)
            self.memoryCache.setObject(img, forKey: key, cost: cost)
        }
    }

    @objc public func clearMemory() {
        memoryCache.removeAllObjects()
    }

    public func clearAll() {
        memoryCache.removeAllObjects()
        fetcher.clearCache()
    }
}
#endif
