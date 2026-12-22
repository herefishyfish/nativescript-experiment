import Foundation

/// Sparse accessibility metadata stored only for nodes that opt into accessibility props
/// or are observed while VoiceOver is active.
public final class NsIosA11yRecord {
  public var enabled: Bool?
  public var hidden: Bool = false
  public var role: Int32 = NsA11yRole.none
  public var state: Int32 = NsA11yState.normal
  public var liveRegion: Int32 = NsA11yLiveRegion.none
  public var heading: Bool = false
  public var label: String?
  public var hint: String?
  public var value: String?
  public var identifier: String?

  public init() {}
}

/// Flat array-backed O(1) node metadata table indexed directly by `nodeId` (`1..maxDenseNodes`).
/// Zero `Dictionary` hashing or boxing on the batch replay hot path.
/// Accessibility metadata stays in a sparse dictionary so non-a11y nodes pay zero allocation.
public final class NsIosNodeTable {
  public static let maxDenseNodes: Int = 1_048_576

  private var backendIds: [Int32]
  private var widgetOpcodes: [UInt8]
  private var views: [NsPlatformView?]
  private var clickables: [Bool]
  private var a11yRecords: [Int32: NsIosA11yRecord] = [:]

  public private(set) var count: Int = 0
  public var isEmpty: Bool { count == 0 }
  public var a11yRecordCount: Int { a11yRecords.count }

  public init(initialCapacity: Int = 1024) {
    let cap = max(16, min(initialCapacity, Self.maxDenseNodes))
    self.backendIds = [Int32](repeating: 0, count: cap)
    self.widgetOpcodes = [UInt8](repeating: 0, count: cap)
    self.views = [NsPlatformView?](repeating: nil, count: cap)
    self.clickables = [Bool](repeating: false, count: cap)
  }

  private func ensureCapacity(for index: Int) -> Bool {
    guard index > 0 && index < Self.maxDenseNodes else {
      return false
    }
    if index < backendIds.count {
      return true
    }
    var newCap = backendIds.count
    while newCap <= index {
      newCap = min(newCap * 2, Self.maxDenseNodes)
      if newCap == Self.maxDenseNodes {
        break
      }
    }
    guard index < newCap else { return false }
    let extra = newCap - backendIds.count
    backendIds.append(contentsOf: repeatElement(0, count: extra))
    widgetOpcodes.append(contentsOf: repeatElement(0, count: extra))
    views.append(contentsOf: repeatElement(nil, count: extra))
    clickables.append(contentsOf: repeatElement(false, count: extra))
    return true
  }

  public func set(nodeId: Int32, backendId: Int32, widgetOpcode: UInt8, view: NsPlatformView?) {
    let idx = Int(nodeId)
    guard ensureCapacity(for: idx) else { return }
    let wasPresent = backendIds[idx] != 0
    backendIds[idx] = backendId
    widgetOpcodes[idx] = widgetOpcode
    views[idx] = view
    if backendId != 0 && !wasPresent {
      count += 1
    } else if backendId == 0 && wasPresent {
      count -= 1
    }
  }

  public func updateView(nodeId: Int32, view: NsPlatformView?) {
    let idx = Int(nodeId)
    guard idx > 0 && idx < views.count && backendIds[idx] != 0 else { return }
    views[idx] = view
  }

  @inlinable
  public func backendId(for nodeId: Int32) -> Int32 {
    let idx = Int(nodeId)
    guard idx > 0 && idx < backendIds.count else { return 0 }
    return backendIds[idx]
  }

  @inlinable
  public func widgetOpcode(for nodeId: Int32) -> UInt8 {
    let idx = Int(nodeId)
    guard idx > 0 && idx < widgetOpcodes.count else { return 0 }
    return widgetOpcodes[idx]
  }

  @inlinable
  public func view(for nodeId: Int32) -> NsPlatformView? {
    let idx = Int(nodeId)
    guard idx > 0 && idx < views.count else { return nil }
    return views[idx]
  }

  @inlinable
  public func contains(_ nodeId: Int32) -> Bool {
    backendId(for: nodeId) != 0
  }

  public func setClickable(_ clickable: Bool, for nodeId: Int32) {
    let idx = Int(nodeId)
    guard ensureCapacity(for: idx) else { return }
    clickables[idx] = clickable
  }

  @inlinable
  public func isClickable(_ nodeId: Int32) -> Bool {
    let idx = Int(nodeId)
    guard idx > 0 && idx < clickables.count else { return false }
    return clickables[idx]
  }

  public func a11yRecord(for nodeId: Int32) -> NsIosA11yRecord? {
    a11yRecords[nodeId]
  }

  public func getOrCreateA11yRecord(for nodeId: Int32) -> NsIosA11yRecord {
    if let existing = a11yRecords[nodeId] {
      return existing
    }
    let rec = NsIosA11yRecord()
    a11yRecords[nodeId] = rec
    return rec
  }

  public func allA11yNodeIds() -> [Int32] {
    Array(a11yRecords.keys)
  }

  public func allLiveNodes() -> [(nodeId: Int32, backendId: Int32)] {
    var out: [(Int32, Int32)] = []
    out.reserveCapacity(count)
    for idx in 1..<backendIds.count {
      let bid = backendIds[idx]
      if bid != 0 {
        out.append((Int32(idx), bid))
      }
    }
    return out
  }

  @discardableResult
  public func remove(_ nodeId: Int32) -> Int32 {
    let idx = Int(nodeId)
    guard idx > 0 && idx < backendIds.count else { return 0 }
    let prev = backendIds[idx]
    backendIds[idx] = 0
    widgetOpcodes[idx] = 0
    views[idx] = nil
    clickables[idx] = false
    a11yRecords.removeValue(forKey: nodeId)
    if prev != 0 {
      count -= 1
    }
    return prev
  }

  public func reset() {
    let cap = backendIds.count
    for i in 0..<cap {
      backendIds[i] = 0
      widgetOpcodes[i] = 0
      views[i] = nil
      clickables[i] = false
    }
    a11yRecords.removeAll(keepingCapacity: true)
    count = 0
  }
}
