import Foundation
#if canImport(UIKit)
import UIKit
#endif
#if canImport(Network)
import Network
#endif

/// Callback invoked on the main queue when a timer scheduled by `NsIosTimerManager` fires.
@objc public protocol NsIosTimerCallback: AnyObject {
  func onTick(_ id: Int32)
}

/// Callback invoked on the main queue when network reachability changes.
@objc public protocol NsIosConnectivityCallback: AnyObject {
  func onConnectivityChanged(_ type: String)
}

/// `UserDefaults`-backed ApplicationSettings helper preserving exact IEEE-754 double bits.
@objc(NsIosAppSettings)
@objcMembers
public final class NsIosAppSettings: NSObject {
  private static let defaults = UserDefaults.standard

  public static func hasKey(_ key: String) -> Bool {
    defaults.object(forKey: key) != nil
  }

  /// Returns `-1` when absent, `0` for `false`, `1` for `true`.
  public static func getBoolean(_ key: String) -> Int32 {
    guard let val = defaults.object(forKey: key) else { return -1 }
    if let boolVal = val as? Bool { return boolVal ? 1 : 0 }
    if let num = val as? NSNumber { return num.boolValue ? 1 : 0 }
    return -1
  }

  public static func getBoolean(_ key: String, defaultValue: Bool) -> Bool {
    let raw = getBoolean(key)
    return raw < 0 ? defaultValue : (raw != 0)
  }

  public static func setBoolean(_ key: String, value: Bool) {
    defaults.set(value, forKey: key)
  }

  public static func getString(_ key: String, defaultValue: String?) -> String? {
    defaults.string(forKey: key) ?? defaultValue
  }

  public static func setString(_ key: String, value: String) {
    defaults.set(value, forKey: key)
  }

  /// Returns exact IEEE-754 `Double` stored as raw `UInt64` bit pattern (preserving `NaN`, `-0.0`, `Infinity`).
  public static func getNumber(_ key: String) -> NSNumber? {
    guard let raw = defaults.object(forKey: key) else { return nil }
    if let data = raw as? Data, data.count == MemoryLayout<UInt64>.size {
      var bits: UInt64 = 0
      _ = withUnsafeMutableBytes(of: &bits) { data.copyBytes(to: $0) }
      return NSNumber(value: Double(bitPattern: bits))
    }
    if let num = raw as? NSNumber {
      return num
    }
    return nil
  }

  public static func setNumber(_ key: String, value: Double) {
    var bits = value.bitPattern
    let data = withUnsafeBytes(of: &bits) { Data($0) }
    defaults.set(data, forKey: key)
  }

  public static func remove(_ key: String) {
    defaults.removeObject(forKey: key)
  }

  public static func clear() {
    guard let domain = Bundle.main.bundleIdentifier else { return }
    defaults.removePersistentDomain(forName: domain)
  }

  public static func flush() -> Bool {
    defaults.synchronize()
  }

  public static func getAllKeysJson() -> String {
    let keys = Array(defaults.dictionaryRepresentation().keys)
    guard let data = try? JSONSerialization.data(withJSONObject: keys, options: []),
          let str = String(data: data, encoding: .utf8) else {
      return "[]"
    }
    return str
  }
}

/// Bulk `FileManager` helper eliminating per-byte and per-entry JS/native crossings.
@objc(NsIosFileSystem)
@objcMembers
public final class NsIosFileSystem: NSObject {
  private static let fm = FileManager.default

  public static func initKnownDirsJson() -> String {
    let docs = fm.urls(for: .documentDirectory, in: .userDomainMask).first?.path ?? NSTemporaryDirectory()
    let caches = fm.urls(for: .cachesDirectory, in: .userDomainMask).first?.path ?? NSTemporaryDirectory()
    let temp = NSTemporaryDirectory()
    let app = (docs as NSString).appendingPathComponent("app")
    for dir in [docs, caches, temp, app] {
      try? fm.createDirectory(atPath: dir, withIntermediateDirectories: true)
    }
    let dict: [String: String] = [
      "documents": docs,
      "caches": caches,
      "temp": temp,
      "currentApp": app,
    ]
    guard let data = try? JSONSerialization.data(withJSONObject: dict, options: [.sortedKeys]),
          let str = String(data: data, encoding: .utf8) else {
      return "{}"
    }
    return str
  }

  public static func readData(_ path: String) -> Data? {
    fm.contents(atPath: path)
  }

  public static func writeData(_ path: String, data: Data, append: Bool) -> Bool {
    let parent = (path as NSString).deletingLastPathComponent
    if !parent.isEmpty && !fm.fileExists(atPath: parent) {
      do {
        try fm.createDirectory(atPath: parent, withIntermediateDirectories: true)
      } catch {
        return false
      }
    }
    if append && fm.fileExists(atPath: path) {
      guard let handle = FileHandle(forWritingAtPath: path) else { return false }
      defer { try? handle.close() }
      do {
        try handle.seekToEnd()
        try handle.write(contentsOf: data)
        return true
      } catch {
        return false
      }
    }
    do {
      try data.write(to: URL(fileURLWithPath: path), options: .atomic)
      return true
    } catch {
      return false
    }
  }

  public static func readText(_ path: String) -> String? {
    try? String(contentsOfFile: path, encoding: .utf8)
  }

  public static func writeText(_ path: String, text: String) -> Bool {
    guard let data = text.data(using: .utf8) else { return false }
    return writeData(path, data: data, append: false)
  }

  public static func appendText(_ path: String, text: String) -> Bool {
    guard let data = text.data(using: .utf8) else { return false }
    return writeData(path, data: data, append: true)
  }

  public static func readBase64(_ path: String) -> String? {
    readData(path)?.base64EncodedString()
  }

  public static func writeBase64(_ path: String, base64: String) -> Bool {
    guard let data = Data(base64Encoded: base64, options: .ignoreUnknownCharacters) else { return false }
    return writeData(path, data: data, append: false)
  }

  public static func copyFile(src: String, dst: String) -> Bool {
    let parent = (dst as NSString).deletingLastPathComponent
    do {
      if !parent.isEmpty && !fm.fileExists(atPath: parent) {
        try fm.createDirectory(atPath: parent, withIntermediateDirectories: true)
      }
      if fm.fileExists(atPath: dst) {
        try fm.removeItem(atPath: dst)
      }
      try fm.copyItem(atPath: src, toPath: dst)
      return true
    } catch {
      return false
    }
  }

  public static func deleteRecursive(_ path: String) -> Bool {
    guard fm.fileExists(atPath: path) else { return true }
    do {
      try fm.removeItem(atPath: path)
      return true
    } catch {
      return false
    }
  }

  public static func clearFolder(_ path: String) -> Bool {
    var isDir: ObjCBool = false
    guard fm.fileExists(atPath: path, isDirectory: &isDir), isDir.boolValue else { return true }
    guard let entries = try? fm.contentsOfDirectory(atPath: path) else { return true }
    var ok = true
    for name in entries {
      let full = (path as NSString).appendingPathComponent(name)
      do {
        try fm.removeItem(atPath: full)
      } catch {
        ok = false
      }
    }
    return ok
  }

  public static func listEntriesJson(_ path: String) -> String {
    guard let names = try? fm.contentsOfDirectory(atPath: path) else { return "[]" }
    var list: [[String: Any]] = []
    list.reserveCapacity(names.count)
    for name in names {
      let full = (path as NSString).appendingPathComponent(name)
      var isDir: ObjCBool = false
      fm.fileExists(atPath: full, isDirectory: &isDir)
      list.append([
        "name": name,
        "path": full,
        "isDirectory": isDir.boolValue,
      ])
    }
    guard let data = try? JSONSerialization.data(withJSONObject: list, options: []),
          let str = String(data: data, encoding: .utf8) else {
      return "[]"
    }
    return str
  }

  /// Returns `[exists(0/1), isDir(0/1), isFile(0/1), sizeBytes, lastModifiedMs]` as `NSNumber` array.
  public static func statPacked(_ path: String) -> [NSNumber] {
    var isDir: ObjCBool = false
    guard fm.fileExists(atPath: path, isDirectory: &isDir) else {
      return [0, 0, 0, 0, 0]
    }
    let attrs = try? fm.attributesOfItem(atPath: path)
    let size = (attrs?[.size] as? NSNumber)?.int64Value ?? 0
    let mtimeMs = Int64(((attrs?[.modificationDate] as? Date)?.timeIntervalSince1970 ?? 0) * 1000.0)
    return [
      1,
      isDir.boolValue ? 1 : 0,
      isDir.boolValue ? 0 : 1,
      NSNumber(value: isDir.boolValue ? 0 : size),
      NSNumber(value: mtimeMs),
    ]
  }

  public static func ensureFile(_ path: String) -> Bool {
    if fm.fileExists(atPath: path) { return true }
    let parent = (path as NSString).deletingLastPathComponent
    if !parent.isEmpty && !fm.fileExists(atPath: parent) {
      do {
        try fm.createDirectory(atPath: parent, withIntermediateDirectories: true)
      } catch {
        return false
      }
    }
    return fm.createFile(atPath: path, contents: Data())
  }

  public static func ensureDir(_ path: String) -> Bool {
    var isDir: ObjCBool = false
    if fm.fileExists(atPath: path, isDirectory: &isDir) {
      return isDir.boolValue
    }
    do {
      try fm.createDirectory(atPath: path, withIntermediateDirectories: true)
      return true
    } catch {
      return false
    }
  }

  public static func rename(src: String, dst: String) -> Bool {
    let parent = (dst as NSString).deletingLastPathComponent
    do {
      if !parent.isEmpty && !fm.fileExists(atPath: parent) {
        try fm.createDirectory(atPath: parent, withIntermediateDirectories: true)
      }
      try fm.moveItem(atPath: src, toPath: dst)
      return true
    } catch {
      return false
    }
  }
}

/// 1-call `DispatchSourceTimer` scheduler on the main queue (`setTimeout`/`setInterval`/`clearTimer`).
@objc(NsIosTimerManager)
@objcMembers
public final class NsIosTimerManager: NSObject {
  public static let shared = NsIosTimerManager()

  private final class Entry {
    let source: DispatchSourceTimer
    var cancelled = false
    init(_ source: DispatchSourceTimer) { self.source = source }
  }

  private let lock = NSLock()
  private var timers: [Int32: Entry] = [:]

  public override init() {
    super.init()
  }

  public func setTimeout(_ id: Int32, delayMs: Int32, callback: NsIosTimerCallback) {
    schedule(id: id, delayMs: delayMs, intervalMs: -1, callback: callback)
  }

  public func setInterval(_ id: Int32, delayMs: Int32, intervalMs: Int32, callback: NsIosTimerCallback) {
    schedule(id: id, delayMs: delayMs, intervalMs: max(1, intervalMs), callback: callback)
  }

  public func schedule(id: Int32, delayMs: Int32, intervalMs: Int32, callback: NsIosTimerCallback) {
    clearTimer(id)
    let source = DispatchSource.makeTimerSource(queue: .main)
    let entry = Entry(source)
    let delay = DispatchTime.now() + .milliseconds(Int(max(0, delayMs)))

    if intervalMs >= 0 {
      source.schedule(deadline: delay, repeating: .milliseconds(Int(max(1, intervalMs))))
    } else {
      source.schedule(deadline: delay)
    }

    source.setEventHandler { [weak self, weak entry] in
      guard let self = self, let entry = entry, !entry.cancelled else { return }
      if intervalMs < 0 {
        self.lock.lock()
        let isCurrent = self.timers[id] === entry
        if isCurrent {
          self.timers.removeValue(forKey: id)
          entry.cancelled = true
        }
        self.lock.unlock()
        if isCurrent {
          entry.source.cancel()
          callback.onTick(id)
        }
      } else {
        callback.onTick(id)
      }
    }

    lock.lock()
    timers[id] = entry
    lock.unlock()
    source.resume()
  }

  public func clearTimer(_ id: Int32) {
    lock.lock()
    let entry = timers.removeValue(forKey: id)
    entry?.cancelled = true
    lock.unlock()
    entry?.source.cancel()
  }

  public func clearAll() {
    lock.lock()
    let snapshot = Array(timers.values)
    timers.removeAll()
    for entry in snapshot {
      entry.cancelled = true
    }
    lock.unlock()
    for entry in snapshot {
      entry.source.cancel()
    }
  }
}

/// Device and screen metrics helper (`UIDevice` / `UIScreen`).
@objc(NsIosDeviceMetrics)
@objcMembers
public final class NsIosDeviceMetrics: NSObject {
  public static func model() -> String {
    #if canImport(UIKit)
    return UIDevice.current.model
    #else
    return "macOS"
    #endif
  }

  public static func deviceType() -> String {
    #if canImport(UIKit)
    return UIDevice.current.userInterfaceIdiom == .pad ? "Tablet" : "Phone"
    #else
    return "Desktop"
    #endif
  }

  public static func osVersion() -> String {
    #if canImport(UIKit)
    return UIDevice.current.systemVersion
    #else
    let v = ProcessInfo.processInfo.operatingSystemVersion
    return "\(v.majorVersion).\(v.minorVersion).\(v.patchVersion)"
    #endif
  }

  public static func language() -> String {
    Locale.preferredLanguages.first ?? Locale.current.identifier
  }

  public static func region() -> String {
    if #available(iOS 16.0, macOS 13.0, *) {
      return Locale.current.region?.identifier ?? ""
    }
    return Locale.current.regionCode ?? ""
  }

  public static func scale() -> Float {
    #if canImport(UIKit)
    return Float(UIScreen.main.scale)
    #else
    return 1.0
    #endif
  }

  public static func screenWidthPt() -> Float {
    #if canImport(UIKit)
    return Float(UIScreen.main.bounds.width)
    #else
    return 0
    #endif
  }

  public static func screenHeightPt() -> Float {
    #if canImport(UIKit)
    return Float(UIScreen.main.bounds.height)
    #else
    return 0
    #endif
  }

  public static func screenWidthPx() -> Int32 {
    Int32((screenWidthPt() * scale()).rounded())
  }

  public static func screenHeightPx() -> Int32 {
    Int32((screenHeightPt() * scale()).rounded())
  }

  public static func metricsJson() -> String {
    let dict: [String: Any] = [
      "model": model(),
      "deviceType": deviceType(),
      "osVersion": osVersion(),
      "language": language(),
      "region": region(),
      "scale": scale(),
      "widthPt": screenWidthPt(),
      "heightPt": screenHeightPt(),
      "widthPx": screenWidthPx(),
      "heightPx": screenHeightPx(),
    ]
    guard let data = try? JSONSerialization.data(withJSONObject: dict, options: [.sortedKeys]),
          let str = String(data: data, encoding: .utf8) else {
      return "{}"
    }
    return str
  }
}

#if canImport(UIKit)
/// `UIImage` decode / resize / encode helper.
@objc(NsIosImageCodec)
@objcMembers
public final class NsIosImageCodec: NSObject {
  public static func loadResource(_ resName: String) -> UIImage? {
    let trimmed = resName.trimmingCharacters(in: .whitespacesAndNewlines)
    let clean = trimmed.hasPrefix("res://") ? String(trimmed.dropFirst(6)) : trimmed
    guard !clean.isEmpty else { return nil }
    return UIImage(named: clean)
  }

  public static func decodeData(_ data: Data) -> UIImage? {
    UIImage(data: data)
  }

  public static func decodeFile(_ path: String) -> UIImage? {
    UIImage(contentsOfFile: path)
  }

  public static func decodeBase64(_ source: String) -> UIImage? {
    let cleaned: String
    if source.hasPrefix("data:"), let comma = source.firstIndex(of: ",") {
      cleaned = String(source[source.index(after: comma)...])
    } else {
      cleaned = source
    }
    guard let data = Data(base64Encoded: cleaned, options: .ignoreUnknownCharacters) else {
      return nil
    }
    return UIImage(data: data)
  }

  public static func resize(_ image: UIImage, width: CGFloat, height: CGFloat) -> UIImage {
    let targetSize = CGSize(width: max(1, width), height: max(1, height))
    let format = UIGraphicsImageRendererFormat.default()
    format.scale = image.scale
    return UIGraphicsImageRenderer(size: targetSize, format: format).image { _ in
      image.draw(in: CGRect(origin: .zero, size: targetSize))
    }
  }

  public static func encodePng(_ image: UIImage) -> Data? {
    image.pngData()
  }

  public static func encodeJpeg(_ image: UIImage, quality: Float) -> Data? {
    image.jpegData(compressionQuality: CGFloat(max(0, min(1, quality))))
  }

  public static func toBase64(_ image: UIImage, format: String, quality: Int32) -> String {
    let lower = format.lowercased()
    let data: Data?
    if lower == "jpeg" || lower == "jpg" {
      data = encodeJpeg(image, quality: Float(max(0, min(100, quality))) / 100.0)
    } else {
      data = encodePng(image)
    }
    return data?.base64EncodedString() ?? ""
  }

  public static func renderFontIcon(_ text: String, font: UIFont, color: UIColor) -> UIImage {
    let attrs: [NSAttributedString.Key: Any] = [.font: font, .foregroundColor: color]
    let measured = (text as NSString).size(withAttributes: attrs)
    let size = CGSize(width: max(1, ceil(measured.width) + 2), height: max(1, ceil(measured.height) + 2))
    return UIGraphicsImageRenderer(size: size).image { _ in
      (text as NSString).draw(at: CGPoint(x: 1, y: 1), withAttributes: attrs)
    }
  }
}
#endif

/// `NWPathMonitor`-backed connectivity helper (started lazily via `start()`).
@objc(NsIosConnectivity)
@objcMembers
public final class NsIosConnectivity: NSObject {
  public static let shared = NsIosConnectivity()

  private let lock = NSLock()
  private var currentType: String = "none"
  private var running: Bool = false
  private weak var listener: NsIosConnectivityCallback?

  #if canImport(Network)
  private var monitor: NWPathMonitor?
  private let queue = DispatchQueue(label: "org.nativescript.experiment.ios.connectivity")
  #endif

  public override init() {
    super.init()
  }

  public func start() {
    #if canImport(Network)
    lock.lock()
    if running {
      lock.unlock()
      return
    }
    running = true
    let mon = NWPathMonitor()
    monitor = mon
    lock.unlock()

    mon.pathUpdateHandler = { [weak self] path in
      guard let self = self else { return }
      let nextType: String
      if path.status != .satisfied {
        nextType = "none"
      } else if path.usesInterfaceType(.wifi) {
        nextType = "wifi"
      } else if path.usesInterfaceType(.cellular) {
        nextType = "cellular"
      } else if path.usesInterfaceType(.wiredEthernet) {
        nextType = "ethernet"
      } else {
        nextType = "other"
      }
      self.lock.lock()
      let changed = (self.currentType != nextType)
      self.currentType = nextType
      let cb = self.listener
      self.lock.unlock()
      if changed, let cb = cb {
        DispatchQueue.main.async {
          cb.onConnectivityChanged(nextType)
        }
      }
    }
    mon.start(queue: queue)
    #endif
  }

  public func stop() {
    #if canImport(Network)
    lock.lock()
    let mon = monitor
    monitor = nil
    running = false
    lock.unlock()
    mon?.cancel()
    #endif
  }

  public func connectionType() -> String {
    lock.lock()
    defer { lock.unlock() }
    return currentType
  }

  public func isConnected() -> Bool {
    connectionType() != "none"
  }

  public func setChangeListener(_ callback: NsIosConnectivityCallback?) {
    lock.lock()
    listener = callback
    lock.unlock()
  }
}

/// Convenience ObjC/JS facade grouping core helper singletons.
@objc(NsIosCoreHelpers)
@objcMembers
public final class NsIosCoreHelpers: NSObject {
  public static let timers = NsIosTimerManager.shared
  public static let connectivity = NsIosConnectivity.shared
  public static func knownDirsJson() -> String { NsIosFileSystem.initKnownDirsJson() }
  public static func deviceMetricsJson() -> String { NsIosDeviceMetrics.metricsJson() }
}
