//
//  NsImageCacheIOS.swift
//  @ns-experiment/image-cache
//
//  Two-tier iOS image cache (in-memory `NSCache` + persistent `URLCache`) with
//  URL scheme allowlist (`http`/`https`), HTTP status & size guards, stale task
//  cancellation / URL-match checks on reused `UIImageView`s, main-thread delivery,
//  prefetching, and memory-warning eviction.
//

import Foundation
#if canImport(UIKit)
import UIKit

@objc(NsImageCacheIOS)
@objcMembers
public final class NsImageCacheIOS: NSObject {
    public static let shared = NsImageCacheIOS()

    private static let allowedSchemes: Set<String> = ["http", "https"]
    private static let maxResponseBytes: Int = 25 * 1024 * 1024

    private let memoryCache = NSCache<NSString, UIImage>()
    private let session: URLSession
    private let lock = NSLock()
    private let activeTasks = NSMapTable<UIImageView, URLSessionDataTask>.weakToStrongObjects()
    private let activeUrls = NSMapTable<UIImageView, NSString>.weakToStrongObjects()

    public override init() {
        memoryCache.totalCostLimit = 64 * 1024 * 1024
        let config = URLSessionConfiguration.default
        config.urlCache = URLCache(memoryCapacity: 16 * 1024 * 1024, diskCapacity: 128 * 1024 * 1024, diskPath: "ns_image_cache")
        config.requestCachePolicy = .returnCacheDataElseLoad
        session = URLSession(configuration: config)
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

    private func decodeValidatedImage(data: Data?, response: URLResponse?, error: Error?) -> UIImage? {
        guard error == nil,
              let http = response as? HTTPURLResponse,
              (200...299).contains(http.statusCode),
              http.expectedContentLength < 0 || http.expectedContentLength <= Int64(Self.maxResponseBytes),
              let data = data,
              !data.isEmpty,
              data.count <= Self.maxResponseBytes else {
            return nil
        }
        return UIImage(data: data)
    }

    public func cancelLoad(for imageView: UIImageView) {
        lock.lock()
        let prevTask = activeTasks.object(forKey: imageView)
        activeTasks.removeObject(forKey: imageView)
        activeUrls.removeObject(forKey: imageView)
        lock.unlock()
        prevTask?.cancel()
    }

    public func loadImage(urlString: String, into imageView: UIImageView) {
        guard let url = validatedRemoteURL(urlString) else {
            cancelLoad(for: imageView)
            return
        }
        let normalizedKey = url.absoluteString as NSString

        lock.lock()
        let prevTask = activeTasks.object(forKey: imageView)
        activeTasks.removeObject(forKey: imageView)
        activeUrls.setObject(normalizedKey, forKey: imageView)
        lock.unlock()
        prevTask?.cancel()

        if let cached = memoryCache.object(forKey: normalizedKey) {
            let assign = { [weak self, weak imageView] in
                guard let self = self, let iv = imageView else { return }
                self.lock.lock()
                let stillMatches = (self.activeUrls.object(forKey: iv) == normalizedKey)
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

        let task = session.dataTask(with: url) { [weak self, weak imageView] data, response, error in
            guard let self = self,
                  let img = self.decodeValidatedImage(data: data, response: response, error: error) else {
                return
            }
            let cost = Int(img.size.width * img.size.height * img.scale * img.scale * 4)
            self.memoryCache.setObject(img, forKey: normalizedKey, cost: cost)
            DispatchQueue.main.async { [weak self, weak imageView] in
                guard let self = self, let iv = imageView else { return }
                self.lock.lock()
                let stillMatches = (self.activeUrls.object(forKey: iv) == normalizedKey)
                if stillMatches {
                    self.activeTasks.removeObject(forKey: iv)
                }
                self.lock.unlock()
                if stillMatches {
                    iv.image = img
                }
            }
        }

        lock.lock()
        if activeUrls.object(forKey: imageView) == normalizedKey {
            activeTasks.setObject(task, forKey: imageView)
        } else {
            lock.unlock()
            return
        }
        lock.unlock()
        task.resume()
    }

    public func prefetch(urlString: String) {
        guard let url = validatedRemoteURL(urlString) else { return }
        let key = url.absoluteString as NSString
        if memoryCache.object(forKey: key) != nil { return }
        session.dataTask(with: url) { [weak self] data, response, error in
            guard let self = self,
                  let img = self.decodeValidatedImage(data: data, response: response, error: error) else {
                return
            }
            let cost = Int(img.size.width * img.size.height * img.scale * img.scale * 4)
            self.memoryCache.setObject(img, forKey: key, cost: cost)
        }.resume()
    }

    @objc public func clearMemory() {
        memoryCache.removeAllObjects()
    }

    public func clearAll() {
        memoryCache.removeAllObjects()
        session.configuration.urlCache?.removeAllCachedResponses()
    }
}
#endif
