//
//  NsImageCacheIOS.swift
//  @ns-experiment/image-cache
//
//  Two-tier iOS image cache (in-memory `NSCache` + persistent `URLCache`) with
//  async `URLSession` fetch, prefetching, and memory-warning eviction.
//

import Foundation
#if canImport(UIKit)
import UIKit

@objc(NsImageCacheIOS)
@objcMembers
public final class NsImageCacheIOS: NSObject {
    public static let shared = NsImageCacheIOS()

    private let memoryCache = NSCache<NSString, UIImage>()
    private let session: URLSession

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

    public func loadImage(urlString: String, into imageView: UIImageView) {
        let key = urlString as NSString
        if let cached = memoryCache.object(forKey: key) {
            imageView.image = cached
            return
        }
        guard let url = URL(string: urlString) else { return }
        session.dataTask(with: url) { [weak self, weak imageView] data, _, _ in
            guard let data = data, let img = UIImage(data: data) else { return }
            let cost = Int(img.size.width * img.size.height * img.scale * img.scale * 4)
            self?.memoryCache.setObject(img, forKey: key, cost: cost)
            DispatchQueue.main.async {
                imageView?.image = img
            }
        }.resume()
    }

    public func prefetch(urlString: String) {
        let key = urlString as NSString
        if memoryCache.object(forKey: key) != nil { return }
        guard let url = URL(string: urlString) else { return }
        session.dataTask(with: url) { [weak self] data, _, _ in
            guard let data = data, let img = UIImage(data: data) else { return }
            let cost = Int(img.size.width * img.size.height * img.scale * img.scale * 4)
            self?.memoryCache.setObject(img, forKey: key, cost: cost)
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
