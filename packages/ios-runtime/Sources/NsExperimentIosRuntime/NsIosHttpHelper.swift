import Foundation
#if canImport(UIKit)
import UIKit
#endif
#if canImport(ImageIO)
import ImageIO
#endif

private final class NoRedirectSessionDelegate: NSObject, URLSessionTaskDelegate {
  func urlSession(
    _ session: URLSession,
    task: URLSessionTask,
    willPerformHTTPRedirection response: HTTPURLResponse,
    newRequest request: URLRequest,
    completionHandler: @escaping (URLRequest?) -> Void
  ) {
    completionHandler(nil)
  }
}

#if canImport(UIKit)
private final class WeakImageViewBox {
  weak var view: UIImageView?
  init(_ view: UIImageView) { self.view = view }
}
#endif

/// Single-call `URLSession` HTTP helper and `NSCache`-backed image loader with
/// pluggable `NsIosImageLoader` delegation (highest priority wins).
@objc(NsIosHttpHelper)
@objcMembers
public final class NsIosHttpHelper: NSObject {
  public static let shared = NsIosHttpHelper()

  private let lock = NSLock()
  private var registeredLoaders: [NsIosImageLoader] = []
  private lazy var defaultSession: URLSession = {
    URLSession(configuration: .default)
  }()
  private lazy var noRedirectSession: URLSession = {
    URLSession(configuration: .default, delegate: NoRedirectSessionDelegate(), delegateQueue: nil)
  }()

  #if canImport(UIKit)
  private let imageCache: NSCache<NSString, UIImage> = {
    let cache = NSCache<NSString, UIImage>()
    cache.totalCostLimit = 50 * 1024 * 1024
    return cache
  }()
  private let activeImageKeys = NSMapTable<UIImageView, NSString>.weakToStrongObjects()
  private var inFlightImages: [String: [WeakImageViewBox]] = [:]
  private let imageDecodeQueue: DispatchQueue = DispatchQueue(
    label: "org.nativescript.experiment.ios.imageDecode",
    qos: .userInitiated,
    attributes: .concurrent
  )
  private var cacheHits: Int64 = 0
  private var cacheMisses: Int64 = 0
  #endif

  public override init() {
    super.init()
  }

  // MARK: - Pluggable Image Loader Registry

  @nonobjc
  public func registerImageLoader(_ loader: NsIosImageLoader) {
    lock.lock()
    registeredLoaders.removeAll { $0 === loader || $0.loaderName == loader.loaderName }
    registeredLoaders.append(loader)
    registeredLoaders.sort { $0.priority > $1.priority }
    lock.unlock()
  }

  @nonobjc
  public func setImageLoader(_ loader: NsIosImageLoader?) {
    lock.lock()
    registeredLoaders.removeAll()
    if let loader = loader {
      registeredLoaders.append(loader)
    }
    lock.unlock()
  }

  @nonobjc
  public func activeImageLoader() -> NsIosImageLoader? {
    lock.lock()
    defer { lock.unlock() }
    return registeredLoaders.first
  }

  public func getActiveImageLoaderName() -> String {
    activeImageLoader()?.loaderName ?? "builtin"
  }

  // MARK: - Single-Call HTTP

  public func requestJson(
    method: String,
    url: String,
    headersJson: String?,
    bodyData: Data?,
    timeoutMs: Int32,
    followRedirects: Bool,
    decodeUtf8: Bool,
    completion: @escaping (_ statusCode: Int32, _ headersJson: String?, _ bodyData: Data?, _ bodyUtf8: String?, _ error: String?) -> Void
  ) {
    guard let parsedUrl = URL(string: url) else {
      DispatchQueue.main.async {
        completion(0, nil, nil, nil, "Invalid URL: \(url)")
      }
      return
    }

    var request = URLRequest(url: parsedUrl)
    let upperMethod = method.trimmingCharacters(in: .whitespacesAndNewlines).uppercased()
    request.httpMethod = upperMethod.isEmpty ? "GET" : upperMethod
    request.timeoutInterval = timeoutMs > 0 ? TimeInterval(timeoutMs) / 1000.0 : 15.0

    if let headersJson = headersJson,
       !headersJson.isEmpty,
       let data = headersJson.data(using: .utf8),
       let dict = try? JSONSerialization.jsonObject(with: data) as? [String: Any] {
      for (key, value) in dict {
        request.setValue(String(describing: value), forHTTPHeaderField: key)
      }
    }

    if let bodyData = bodyData, request.httpMethod != "GET", request.httpMethod != "HEAD" {
      request.httpBody = bodyData
    }

    let session = followRedirects ? defaultSession : noRedirectSession
    let task = session.dataTask(with: request) { data, response, error in
      if let error = error {
        DispatchQueue.main.async {
          completion(0, nil, nil, nil, error.localizedDescription)
        }
        return
      }

      let httpResp = response as? HTTPURLResponse
      let status = Int32(httpResp?.statusCode ?? 0)
      var encodedHeaders: String?
      if let allHeaders = httpResp?.allHeaderFields {
        var normalized: [String: String] = [:]
        normalized.reserveCapacity(allHeaders.count)
        for (k, v) in allHeaders {
          normalized[String(describing: k)] = String(describing: v)
        }
        if let jsonData = try? JSONSerialization.data(withJSONObject: normalized, options: []),
           let jsonStr = String(data: jsonData, encoding: .utf8) {
          encodedHeaders = jsonStr
        }
      }

      let payload = (request.httpMethod == "HEAD") ? Data() : (data ?? Data())
      if decodeUtf8 {
        let utf8 = payload.isEmpty ? "" : (String(data: payload, encoding: .utf8) ?? "")
        DispatchQueue.main.async {
          completion(status, encodedHeaders, nil, utf8, nil)
        }
      } else {
        DispatchQueue.main.async {
          completion(status, encodedHeaders, payload.isEmpty ? nil : payload, nil, nil)
        }
      }
    }
    task.resume()
  }

  public func requestJson(
    method: String,
    url: String,
    headersJson: String?,
    bodyData: Data?,
    timeoutMs: Int32,
    completion: @escaping (_ statusCode: Int32, _ headersJson: String?, _ bodyData: Data?, _ bodyUtf8: String?, _ error: String?) -> Void
  ) {
    requestJson(
      method: method,
      url: url,
      headersJson: headersJson,
      bodyData: bodyData,
      timeoutMs: timeoutMs,
      followRedirects: true,
      decodeUtf8: true,
      completion: completion
    )
  }

  // MARK: - Image Loading & Caching

  public func prefetch(urls: [String]) {
    if let external = activeImageLoader() {
      external.prefetch(urls: urls)
      return
    }
    #if canImport(UIKit)
    for url in urls where !url.isEmpty {
      let bucket = 1080
      let cacheKey = "\(url)#\(bucket)"
      if imageCache.object(forKey: cacheKey as NSString) != nil { continue }
      guard let parsed = URL(string: url) else { continue }
      defaultSession.dataTask(with: parsed) { [weak self] data, response, _ in
        guard let self = self,
              let data = data,
              !data.isEmpty,
              let http = response as? HTTPURLResponse,
              (200...299).contains(http.statusCode),
              let image = Self.decodeDownsampled(data: data, maxEdgePx: bucket) else {
          return
        }
        self.imageCache.setObject(image, forKey: cacheKey as NSString, cost: Self.estimatedByteCost(image))
      }.resume()
    }
    #endif
  }

  public func clearCache() {
    activeImageLoader()?.clearCache()
    #if canImport(UIKit)
    imageCache.removeAllObjects()
    #endif
  }

  public func statsJson() -> String {
    if let external = activeImageLoader() {
      return external.statsJson()
    }
    #if canImport(UIKit)
    lock.lock()
    let hits = cacheHits
    let misses = cacheMisses
    lock.unlock()
    return "{\"loader\":\"builtin\",\"hits\":\(hits),\"misses\":\(misses)}"
    #else
    return "{\"loader\":\"builtin\",\"available\":false}"
    #endif
  }

  #if canImport(UIKit)
  public func loadImage(into imageView: UIImageView, url: String) {
    loadImage(into: imageView, url: url, hintWidthPx: 0, hintHeightPx: 0)
  }

  public func loadImage(
    into imageView: UIImageView,
    url: String,
    hintWidthPx: Int32,
    hintHeightPx: Int32
  ) {
    let trimmed = url.trimmingCharacters(in: .whitespacesAndNewlines)
    guard !trimmed.isEmpty else {
      cancelImageLoad(imageView)
      imageView.image = nil
      return
    }

    if trimmed.hasPrefix("res://") {
      cancelImageLoad(imageView)
      let name = String(trimmed.dropFirst(6))
      imageView.image = name.isEmpty ? nil : UIImage(named: name)
      return
    }

    if let external = activeImageLoader() {
      lock.lock()
      activeImageKeys.removeObject(forKey: imageView)
      lock.unlock()
      external.loadImage(
        into: imageView,
        url: trimmed,
        hintWidthPx: hintWidthPx,
        hintHeightPx: hintHeightPx,
        completion: nil
      )
      return
    }

    let scale = Float(imageView.window?.screen.scale ?? UIScreen.main.scale)
    let w = hintWidthPx > 0 ? Int(hintWidthPx) : Int(Float(imageView.bounds.width) * scale)
    let h = hintHeightPx > 0 ? Int(hintHeightPx) : Int(Float(imageView.bounds.height) * scale)
    let bucket = Self.quantizeBucket(max(w, h))
    let cacheKey = "\(trimmed)#\(bucket)"

    lock.lock()
    activeImageKeys.setObject(cacheKey as NSString, forKey: imageView)
    if let cached = imageCache.object(forKey: cacheKey as NSString) {
      cacheHits += 1
      lock.unlock()
      imageView.image = cached
      return
    }
    cacheMisses += 1
    if inFlightImages[cacheKey] != nil {
      inFlightImages[cacheKey]?.append(WeakImageViewBox(imageView))
      lock.unlock()
      imageView.image = nil
      return
    }
    inFlightImages[cacheKey] = [WeakImageViewBox(imageView)]
    lock.unlock()
    imageView.image = nil

    guard let parsedUrl = URL(string: trimmed) else {
      lock.lock()
      inFlightImages.removeValue(forKey: cacheKey)
      lock.unlock()
      return
    }

    defaultSession.dataTask(with: parsedUrl) { [weak self] data, response, _ in
      guard let self = self else { return }
      let okStatus = (response as? HTTPURLResponse).map { (200...299).contains($0.statusCode) } ?? false
      guard okStatus, let data = data, !data.isEmpty else {
        self.lock.lock()
        self.inFlightImages.removeValue(forKey: cacheKey)
        self.lock.unlock()
        return
      }
      self.imageDecodeQueue.async {
        let decoded = Self.decodeDownsampled(data: data, maxEdgePx: bucket)
        if let decoded = decoded {
          self.imageCache.setObject(decoded, forKey: cacheKey as NSString, cost: Self.estimatedByteCost(decoded))
        }
        self.lock.lock()
        let waiters = self.inFlightImages.removeValue(forKey: cacheKey) ?? []
        self.lock.unlock()
        guard let image = decoded, !waiters.isEmpty else { return }
        DispatchQueue.main.async {
          for box in waiters {
            guard let target = box.view else { continue }
            self.lock.lock()
            let activeKey = self.activeImageKeys.object(forKey: target) as String?
            self.lock.unlock()
            if activeKey == cacheKey {
              target.image = image
            }
          }
        }
      }
    }.resume()
  }

  public func cancelImageLoad(_ imageView: UIImageView) {
    lock.lock()
    activeImageKeys.removeObject(forKey: imageView)
    lock.unlock()
    activeImageLoader()?.cancelLoad(for: imageView)
  }

  private static func quantizeBucket(_ maxDimPx: Int) -> Int {
    if maxDimPx <= 0 { return 1080 }
    if maxDimPx <= 160 { return 160 }
    if maxDimPx <= 320 { return 320 }
    if maxDimPx <= 640 { return 640 }
    return 1080
  }

  private static func estimatedByteCost(_ image: UIImage) -> Int {
    if let cg = image.cgImage {
      return max(1, cg.bytesPerRow * cg.height)
    }
    let scale = max(1, image.scale)
    return max(1, Int(image.size.width * scale * image.size.height * scale * 4))
  }

  private static func decodeDownsampled(data: Data, maxEdgePx: Int) -> UIImage? {
    #if canImport(ImageIO)
    let sourceOptions: [CFString: Any] = [kCGImageSourceShouldCache: false]
    guard let source = CGImageSourceCreateWithData(data as CFData, sourceOptions as CFDictionary) else {
      return UIImage(data: data)
    }
    let downsampleOptions: [CFString: Any] = [
      kCGImageSourceCreateThumbnailFromImageAlways: true,
      kCGImageSourceShouldCacheImmediately: true,
      kCGImageSourceCreateThumbnailWithTransform: true,
      kCGImageSourceThumbnailMaxPixelSize: max(1, maxEdgePx),
    ]
    if let cg = CGImageSourceCreateThumbnailAtIndex(source, 0, downsampleOptions as CFDictionary) {
      return UIImage(cgImage: cg)
    }
    #endif
    return UIImage(data: data)
  }
  #endif
}
