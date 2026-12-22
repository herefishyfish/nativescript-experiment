import Foundation
#if canImport(UIKit)
import UIKit
#endif

/// Service Provider protocol for zero-opcode dynamic widget plugins.
public protocol NsIosWidgetPlugin: AnyObject {
  var pluginName: String { get }
  func register(into registry: NsIosWireRegistry)
}

public typealias NsDynamicViewFactory = (_ nodeId: Int32, _ createFlags: Int32) -> NsPlatformView
public typealias NsDynamicDestroyHook = (_ view: NsPlatformView) -> Void
public typealias NsDynamicIntPropHandler = (_ view: NsPlatformView, _ arg0: Int32, _ arg1: Int32) -> Void
public typealias NsDynamicStrPropHandler = (_ view: NsPlatformView, _ value: String) -> Void

final class NsDynamicWidgetDescriptor {
  let widgetTypeId: Int32
  let qualifiedName: String
  let backendId: Int32
  let factory: NsDynamicViewFactory
  let destroyHook: NsDynamicDestroyHook?
  let propIdsByName: [String: Int32]
  let intPropHandlers: [NsDynamicIntPropHandler?]
  let strPropHandlers: [NsDynamicStrPropHandler?]

  init(
    widgetTypeId: Int32,
    qualifiedName: String,
    backendId: Int32,
    factory: @escaping NsDynamicViewFactory,
    destroyHook: NsDynamicDestroyHook?,
    propIdsByName: [String: Int32],
    intPropHandlers: [NsDynamicIntPropHandler?],
    strPropHandlers: [NsDynamicStrPropHandler?]
  ) {
    self.widgetTypeId = widgetTypeId
    self.qualifiedName = qualifiedName
    self.backendId = backendId
    self.factory = factory
    self.destroyHook = destroyHook
    self.propIdsByName = propIdsByName
    self.intPropHandlers = intPropHandlers
    self.strPropHandlers = strPropHandlers
  }
}

/// Fluent builder passed to `NsIosWireRegistry.registerWidget` so plugins define
/// native iOS widgets with zero hardcoded opcode numbers.
public final class NsIosWidgetBuilder {
  private let qualifiedName: String
  private let hostProvider: () -> NsIosBackendHost?

  private var factory: NsDynamicViewFactory?
  private var destroyHook: NsDynamicDestroyHook?
  private var propIdsByName: [String: Int32] = [:]
  private var propOrder: [String] = []
  private var intHandlers: [NsDynamicIntPropHandler?] = [nil]
  private var strHandlers: [NsDynamicStrPropHandler?] = [nil]

  init(qualifiedName: String, hostProvider: @escaping () -> NsIosBackendHost?) {
    self.qualifiedName = qualifiedName
    self.hostProvider = hostProvider
  }

  public var scale: Float {
    hostProvider()?.scale ?? 1.0
  }

  public func emitEvent(nodeId: Int32, eventName: String) {
    if nodeId != 0 {
      hostProvider()?.emitNodeEvent(nodeId: nodeId, eventName: eventName)
    }
  }

  public func emitValueEvent(nodeId: Int32, eventName: String, value: String) {
    if nodeId != 0 {
      hostProvider()?.emitNodeValueEvent(nodeId: nodeId, eventName: eventName, value: value)
    }
  }

  #if canImport(UIKit)
  public func emitEvent(view: UIView, eventName: String) {
    let nodeId = Int32(view.tag)
    if nodeId > 0 {
      hostProvider()?.emitNodeEvent(nodeId: nodeId, eventName: eventName)
    }
  }

  public func emitValueEvent(view: UIView, eventName: String, value: String) {
    let nodeId = Int32(view.tag)
    if nodeId > 0 {
      hostProvider()?.emitNodeValueEvent(nodeId: nodeId, eventName: eventName, value: value)
    }
  }
  #endif

  public func create(_ block: @escaping NsDynamicViewFactory) {
    factory = block
  }

  public func onDestroy(_ block: @escaping NsDynamicDestroyHook) {
    destroyHook = block
  }

  public func onI32Prop(_ name: String, _ handler: @escaping (NsPlatformView, Int32) -> Void) {
    let pid = allocatePropId(name)
    intHandlers[Int(pid)] = { view, arg0, _ in handler(view, arg0) }
  }

  public func onI32PairProp(_ name: String, _ handler: @escaping NsDynamicIntPropHandler) {
    let pid = allocatePropId(name)
    intHandlers[Int(pid)] = handler
  }

  public func onF32Prop(_ name: String, _ handler: @escaping (NsPlatformView, Float) -> Void) {
    let pid = allocatePropId(name)
    intHandlers[Int(pid)] = { view, arg0, _ in
      handler(view, Float(bitPattern: UInt32(bitPattern: arg0)))
    }
  }

  public func onBoolProp(_ name: String, _ handler: @escaping (NsPlatformView, Bool) -> Void) {
    let pid = allocatePropId(name)
    intHandlers[Int(pid)] = { view, arg0, _ in handler(view, arg0 != 0) }
  }

  /// Registers a color property handler receiving packed `0xAARRGGBB` `Int32`.
  public func onColorProp(_ name: String, _ handler: @escaping (NsPlatformView, Int32) -> Void) {
    let pid = allocatePropId(name)
    intHandlers[Int(pid)] = { view, arg0, _ in handler(view, arg0) }
  }

  /// Registers a color property handler receiving packed `0xRRGGBBAA` `UInt32`.
  public func onRgbaColorProp(_ name: String, _ handler: @escaping (NsPlatformView, UInt32) -> Void) {
    let pid = allocatePropId(name)
    intHandlers[Int(pid)] = { view, arg0, _ in handler(view, UInt32(bitPattern: arg0)) }
  }

  #if canImport(UIKit)
  public func onUIColorProp(_ name: String, _ handler: @escaping (UIView, UIColor) -> Void) {
    let pid = allocatePropId(name)
    intHandlers[Int(pid)] = { view, arg0, _ in
      handler(view, NsIosColor.fromRgba(arg0))
    }
  }
  #endif

  public func onStrProp(_ name: String, _ handler: @escaping NsDynamicStrPropHandler) {
    let pid = allocatePropId(name)
    strHandlers[Int(pid)] = handler
  }

  private func allocatePropId(_ name: String) -> Int32 {
    let trimmed = name.trimmingCharacters(in: .whitespacesAndNewlines)
    precondition(!trimmed.isEmpty, "Property name for widget '\(qualifiedName)' must not be blank")
    if let existing = propIdsByName[trimmed] {
      return existing
    }
    let nextId = Int32(propOrder.count + 1)
    precondition(
      nextId <= NsIosWireRegistry.maxPropId,
      "Widget '\(qualifiedName)' exceeded max dynamic prop count (\(NsIosWireRegistry.maxPropId))"
    )
    propIdsByName[trimmed] = nextId
    propOrder.append(trimmed)
    intHandlers.append(nil)
    strHandlers.append(nil)
    return nextId
  }

  func build(widgetTypeId: Int32, backendId: Int32) -> NsDynamicWidgetDescriptor {
    guard let viewFactory = factory else {
      preconditionFailure("Widget '\(qualifiedName)' must define a create { nodeId, flags in ... } factory")
    }
    return NsDynamicWidgetDescriptor(
      widgetTypeId: widgetTypeId,
      qualifiedName: qualifiedName,
      backendId: backendId,
      factory: viewFactory,
      destroyHook: destroyHook,
      propIdsByName: propIdsByName,
      intPropHandlers: intHandlers,
      strPropHandlers: strHandlers
    )
  }
}

/// Zero-opcode Dynamic Wire Registry mapping qualified widget names and property names
/// to compact 16-bit wire IDs (`1..65535`) backed by dense O(1) arrays on the hot path.
public final class NsIosWireRegistry {
  public static let maxWidgetTypeId: Int32 = 65535
  public static let maxPropId: Int32 = 65535

  private let lock = NSLock()
  private let hostProvider: () -> NsIosBackendHost?
  private let onChanged: (() -> Void)?

  private var descriptorsById: [NsDynamicWidgetDescriptor?] = [NsDynamicWidgetDescriptor?](repeating: nil, count: 32)
  private var widgetIdsByName: [String: Int32] = [:]
  private var widgetOrder: [String] = []
  private var nextWidgetTypeId: Int32 = 1

  public init(
    hostProvider: @escaping () -> NsIosBackendHost? = { nil },
    onChanged: (() -> Void)? = nil
  ) {
    self.hostProvider = hostProvider
    self.onChanged = onChanged
  }

  @discardableResult
  public func registerWidget(
    _ qualifiedName: String,
    backendId: Int32 = NsBackendIds.backendDynamic,
    configure: (NsIosWidgetBuilder) -> Void
  ) -> Int32 {
    let name = qualifiedName.trimmingCharacters(in: .whitespacesAndNewlines)
    precondition(!name.isEmpty, "Dynamic widget qualifiedName must not be blank")
    let builder = NsIosWidgetBuilder(qualifiedName: name, hostProvider: hostProvider)
    configure(builder)

    let assignedId: Int32
    lock.lock()
    if let existingId = widgetIdsByName[name] {
      assignedId = existingId
    } else {
      let id = nextWidgetTypeId
      precondition(
        id <= Self.maxWidgetTypeId,
        "Dynamic wire registry exceeded max widget count (\(Self.maxWidgetTypeId))"
      )
      nextWidgetTypeId = id + 1
      widgetIdsByName[name] = id
      widgetOrder.append(name)
      assignedId = id
    }

    let descriptor = builder.build(widgetTypeId: assignedId, backendId: backendId)
    var table = descriptorsById
    let idx = Int(assignedId)
    if idx >= table.count {
      var newSize = table.count
      while newSize <= idx {
        newSize *= 2
      }
      table.append(contentsOf: repeatElement(nil, count: newSize - table.count))
    }
    table[idx] = descriptor
    descriptorsById = table
    lock.unlock()

    onChanged?()
    return assignedId
  }

  public func resolveWidgetId(_ qualifiedName: String) -> Int32 {
    lock.lock()
    defer { lock.unlock() }
    return widgetIdsByName[qualifiedName] ?? 0
  }

  public func resolvePropId(widget qualifiedName: String, prop propName: String) -> Int32 {
    lock.lock()
    defer { lock.unlock() }
    guard let id = widgetIdsByName[qualifiedName] else { return 0 }
    let idx = Int(id)
    guard idx > 0 && idx < descriptorsById.count else { return 0 }
    return descriptorsById[idx]?.propIdsByName[propName] ?? 0
  }

  public var widgetCount: Int {
    lock.lock()
    defer { lock.unlock() }
    return widgetIdsByName.count
  }

  func descriptor(for widgetTypeId: Int32) -> NsDynamicWidgetDescriptor? {
    let idx = Int(widgetTypeId)
    let table = descriptorsById
    guard idx > 0 && idx < table.count else { return nil }
    return table[idx]
  }

  /// Serializes registered backends and dynamic widgets into the boot handshake JSON format.
  public func wireManifestJson(backends: [(String, Int32)] = []) -> String {
    lock.lock()
    var backendsDict: [String: Int32] = [:]
    for (name, id) in backends {
      backendsDict[name] = id
    }
    var widgetsDict: [String: Any] = [:]
    for name in widgetOrder {
      guard let id = widgetIdsByName[name] else { continue }
      let idx = Int(id)
      guard idx > 0 && idx < descriptorsById.count, let desc = descriptorsById[idx] else { continue }
      widgetsDict[name] = [
        "id": desc.widgetTypeId,
        "backendId": desc.backendId,
        "props": desc.propIdsByName,
      ]
    }
    lock.unlock()

    let root: [String: Any] = [
      "version": 1,
      "backends": backendsDict,
      "widgets": widgetsDict,
    ]
    guard let data = try? JSONSerialization.data(withJSONObject: root, options: [.sortedKeys]),
          let json = String(data: data, encoding: .utf8) else {
      return "{\"version\":1,\"backends\":{},\"widgets\":{}}"
    }
    return json
  }
}

#if canImport(UIKit)
private final class NsDynamicTapTarget: NSObject {
  weak var host: NsIosBackendHost?
  let nodeId: Int32

  init(host: NsIosBackendHost?, nodeId: Int32) {
    self.host = host
    self.nodeId = nodeId
  }

  @objc func handleTap() {
    host?.emitNodeEvent(nodeId: nodeId, eventName: "tap")
  }
}
#endif

/// O(1) dynamic widget backend (`backendId = 15`) dispatching `NS_BATCH_CREATE_DYNAMIC`
/// and `OP_WIDGET_DYNAMIC (0xFF)` using dense arrays indexed by `nodeId` and `propId`.
public final class NsIosDynamicWidgetBackend:
  NsIosLayoutBackend,
  NsIosHostStylingBackend,
  NsIosWidgetDispatchBackend,
  NsIosLayoutEngineBackend,
  NsIosDirectRectBackend
{
  private final class DynamicNodeRecord {
    let nodeId: Int32
    let descriptor: NsDynamicWidgetDescriptor
    let view: NsPlatformView
    var dirtyFlags: Int = 0
    var widthPt: Float = -1
    var heightPt: Float = -1
    var minWidthPt: Float = 0
    var minHeightPt: Float = 0
    var hostHidden: Bool = false
    var displayNone: Bool = false
    #if canImport(UIKit)
    var tapGesture: UITapGestureRecognizer?
    var tapTarget: NsDynamicTapTarget?
    #endif

    init(nodeId: Int32, descriptor: NsDynamicWidgetDescriptor, view: NsPlatformView) {
      self.nodeId = nodeId
      self.descriptor = descriptor
      self.view = view
    }
  }

  public let registry: NsIosWireRegistry
  public let backendId: Int32 = NsBackendIds.backendDynamic
  public let backendName: String = "dynamic"
  public var defaultPriority: Int { Int.min }

  private weak var host: NsIosBackendHost?
  private var records: [DynamicNodeRecord?] = [DynamicNodeRecord?](repeating: nil, count: 256)
  public private(set) var nodeCount: Int = 0

  private var cachedId: Int32 = 0
  private var cachedRec: DynamicNodeRecord?

  public init(registry: NsIosWireRegistry) {
    self.registry = registry
  }

  public func initialize(host: NsIosBackendHost) {
    self.host = host
  }

  private func ensureCapacity(for nodeId: Int32) -> Bool {
    let idx = Int(nodeId)
    guard idx > 0 && idx < NsIosNodeTable.maxDenseNodes else { return false }
    if idx < records.count { return true }
    var newCap = records.count
    while newCap <= idx {
      newCap = min(newCap * 2, NsIosNodeTable.maxDenseNodes)
      if newCap == NsIosNodeTable.maxDenseNodes { break }
    }
    guard idx < newCap else { return false }
    records.append(contentsOf: repeatElement(nil, count: newCap - records.count))
    return true
  }

  private func lookup(_ nodeId: Int32) -> DynamicNodeRecord? {
    if nodeId == cachedId, let cached = cachedRec {
      return cached
    }
    let idx = Int(nodeId)
    guard idx > 0 && idx < records.count else { return nil }
    let rec = records[idx]
    cachedId = nodeId
    cachedRec = rec
    return rec
  }

  public func createDynamicView(
    nodeId: Int32,
    widgetTypeId: Int32,
    createFlags: Int32,
    inBatch: Bool
  ) -> NsPlatformView? {
    guard nodeId > 0, let desc = registry.descriptor(for: widgetTypeId) else { return nil }
    guard ensureCapacity(for: nodeId) else { return nil }
    let view = desc.factory(nodeId, createFlags)
    #if canImport(UIKit)
    if view.tag == 0 {
      view.tag = Int(nodeId)
    }
    #endif
    let idx = Int(nodeId)
    if records[idx] == nil {
      nodeCount += 1
    }
    let rec = DynamicNodeRecord(nodeId: nodeId, descriptor: desc, view: view)
    records[idx] = rec
    cachedId = nodeId
    cachedRec = rec
    return view
  }

  public func createView(
    nodeId: Int32,
    widgetOpcode: UInt8,
    flags: Int32,
    inBatch: Bool
  ) -> NsPlatformView? {
    guard widgetOpcode == NsUniversalOpcode.dynamic else { return nil }
    let raw = UInt32(bitPattern: flags)
    let widgetTypeId = Int32((raw >> 16) & 0xFFFF)
    let createFlags = Int32(raw & 0xFFFF)
    return createDynamicView(nodeId: nodeId, widgetTypeId: widgetTypeId, createFlags: createFlags, inBatch: inBatch)
  }

  public func destroyView(nodeId: Int32) {
    if cachedId == nodeId {
      cachedId = 0
      cachedRec = nil
    }
    let idx = Int(nodeId)
    guard idx > 0 && idx < records.count, let rec = records[idx] else { return }
    records[idx] = nil
    nodeCount -= 1

    rec.descriptor.destroyHook?(rec.view)
    #if canImport(UIKit)
    if let tap = rec.tapGesture {
      rec.view.removeGestureRecognizer(tap)
      rec.tapGesture = nil
      rec.tapTarget = nil
    }
    rec.view.removeFromSuperview()
    #endif
  }

  public func attachChild(parentId: Int32, childId: Int32, index: Int32) {
    #if canImport(UIKit)
    guard let parent = lookup(parentId)?.view, let child = lookup(childId)?.view else { return }
    attachView(child, to: parent, index: index)
    #endif
  }

  public func detachChild(parentId: Int32, childId: Int32) {
    #if canImport(UIKit)
    guard let parent = lookup(parentId)?.view, let child = lookup(childId)?.view else { return }
    if child.superview === parent {
      child.removeFromSuperview()
    }
    #endif
  }

  public func attachExternalChild(parentId: Int32, childView: NsPlatformView, index: Int32) {
    #if canImport(UIKit)
    guard let parent = lookup(parentId)?.view else { return }
    attachView(childView, to: parent, index: index)
    #endif
  }

  public func detachExternalChild(parentId: Int32, childView: NsPlatformView) {
    #if canImport(UIKit)
    guard let parent = lookup(parentId)?.view else { return }
    if childView.superview === parent {
      childView.removeFromSuperview()
    }
    #endif
  }

  #if canImport(UIKit)
  private func attachView(_ child: UIView, to parent: UIView, index: Int32) {
    if parent === child { return }
    if child.superview != nil && child.superview !== parent {
      child.removeFromSuperview()
    }
    let count = parent.subviews.count
    let idx = Int(index)
    if idx < 0 || idx >= count {
      parent.addSubview(child)
    } else {
      parent.insertSubview(child, at: idx)
    }
  }
  #endif

  public func getNativeView(nodeId: Int32) -> NsPlatformView? {
    lookup(nodeId)?.view
  }

  public func getNodeCount() -> Int {
    nodeCount
  }

  public func onNodeClickableChanged(nodeId: Int32, clickable: Bool) {
    #if canImport(UIKit)
    guard let rec = lookup(nodeId) else { return }
    if clickable {
      if rec.tapGesture == nil {
        let target = NsDynamicTapTarget(host: host, nodeId: nodeId)
        let gr = UITapGestureRecognizer(target: target, action: #selector(NsDynamicTapTarget.handleTap))
        rec.view.isUserInteractionEnabled = true
        rec.view.addGestureRecognizer(gr)
        rec.tapTarget = target
        rec.tapGesture = gr
      }
    } else if let tap = rec.tapGesture {
      rec.view.removeGestureRecognizer(tap)
      rec.tapGesture = nil
      rec.tapTarget = nil
    }
    #endif
  }

  // MARK: - O(1) Widget Dispatch

  public func dispatchWidgetProp(
    opcode: UInt8,
    nodeId: Int32,
    propId: Int32,
    arg0: Int32,
    arg1: Int32,
    inBatch: Bool
  ) {
    guard let rec = lookup(nodeId) else { return }
    let pid = Int(propId & 0xFFFF)
    let handlers = rec.descriptor.intPropHandlers
    guard pid > 0 && pid < handlers.count else { return }
    handlers[pid]?(rec.view, arg0, arg1)
  }

  public func dispatchWidgetStr(
    opcode: UInt8,
    nodeId: Int32,
    propId: Int32,
    value: String,
    inBatch: Bool
  ) {
    guard let rec = lookup(nodeId) else { return }
    let pid = Int(propId & 0xFFFF)
    let handlers = rec.descriptor.strPropHandlers
    guard pid > 0 && pid < handlers.count else { return }
    handlers[pid]?(rec.view, value)
  }

  // MARK: - Host Styling Ops (0x60..0x63)

  public func dispatchHostOp(
    opcode: UInt8,
    propId: Int32,
    nodeId: Int32,
    arg0: Int32,
    arg1: Int32,
    inBatch: Bool
  ) {
    guard let rec = lookup(nodeId) else { return }
    #if canImport(UIKit)
    switch opcode {
    case NsHostOpcode.setBgColor:
      rec.view.backgroundColor = NsIosColor.fromRgba(arg0)
    case NsHostOpcode.setOpacity:
      let alpha = Float(bitPattern: UInt32(bitPattern: arg0))
      rec.view.alpha = CGFloat(max(0, min(1, alpha)))
    case NsHostOpcode.setVisibility:
      rec.hostHidden = (arg0 != NsVisibility.visible)
      rec.view.isHidden = rec.displayNone || rec.hostHidden
    case NsHostOpcode.setClip:
      rec.view.clipsToBounds = (arg0 != 0)
    default:
      break
    }
    #endif
  }

  // MARK: - Basic Layout Ops (0x20..0x23)

  public func setStyleF32(nodeId: Int32, propId: Int32, value: Float, unit: Int32, inBatch: Bool) {
    guard let rec = lookup(nodeId) else { return }
    let isAuto = value.isNaN || !value.isFinite
    switch propId {
    case NsStyleProp.width:
      rec.widthPt = (unit == NsStyleUnit.auto || isAuto) ? -1 : max(0, value)
    case NsStyleProp.height:
      rec.heightPt = (unit == NsStyleUnit.auto || isAuto) ? -1 : max(0, value)
    case NsStyleProp.minWidth:
      rec.minWidthPt = (unit == NsStyleUnit.auto || isAuto) ? 0 : max(0, value)
    case NsStyleProp.minHeight:
      rec.minHeightPt = (unit == NsStyleUnit.auto || isAuto) ? 0 : max(0, value)
    case NsStandardLayoutF32Prop.width:
      rec.widthPt = (unit == NsStandardLayoutUnit.auto || isAuto) ? -1 : max(0, value)
    case NsStandardLayoutF32Prop.height:
      rec.heightPt = (unit == NsStandardLayoutUnit.auto || isAuto) ? -1 : max(0, value)
    default:
      break
    }
    #if canImport(UIKit)
    if rec.widthPt >= 0 || rec.heightPt >= 0 {
      var frame = rec.view.frame
      if rec.widthPt >= 0 { frame.size.width = CGFloat(max(rec.widthPt, rec.minWidthPt)) }
      if rec.heightPt >= 0 { frame.size.height = CGFloat(max(rec.heightPt, rec.minHeightPt)) }
      rec.view.frame = frame
    }
    #endif
  }

  public func setStyleI32(nodeId: Int32, propId: Int32, value: Int32, inBatch: Bool) {
    guard let rec = lookup(nodeId) else { return }
    if propId == NsStyleProp.display {
      rec.displayNone = (value == NsDisplayMode.none)
      #if canImport(UIKit)
      rec.view.isHidden = rec.displayNone || rec.hostHidden
      #endif
    }
  }

  public func setStyleEdgesF32(nodeId: Int32, propId: Int32, value: Float, edgeMask: Int32, inBatch: Bool) {
    // Dynamic custom widgets manage internal padding/margins directly via props or container layout.
  }

  public func resetStyle(nodeId: Int32, inBatch: Bool) {
    guard let rec = lookup(nodeId) else { return }
    rec.widthPt = -1
    rec.heightPt = -1
    rec.minWidthPt = 0
    rec.minHeightPt = 0
    rec.displayNone = false
    #if canImport(UIKit)
    rec.view.isHidden = rec.hostHidden
    #endif
  }

  public func computeLayout(rootId: Int32, availableWidth: Float, availableHeight: Float) {
    #if canImport(UIKit)
    guard let rec = lookup(rootId) else { return }
    let targetW = CGFloat(rec.widthPt >= 0 ? rec.widthPt : max(0, availableWidth))
    let targetH = CGFloat(rec.heightPt >= 0 ? rec.heightPt : max(0, availableHeight))
    let fit = rec.view.sizeThatFits(CGSize(width: targetW, height: targetH))
    let w = rec.widthPt >= 0 ? CGFloat(rec.widthPt) : max(fit.width, CGFloat(rec.minWidthPt))
    let h = rec.heightPt >= 0 ? CGFloat(rec.heightPt) : max(fit.height, CGFloat(rec.minHeightPt))
    rec.view.frame = CGRect(x: rec.view.frame.origin.x, y: rec.view.frame.origin.y, width: w, height: h)
    rec.view.layoutIfNeeded()
    #endif
  }

  public func applyFrame(nodeId: Int32, x: Float, y: Float, width: Float, height: Float, inBatch: Bool) {
    #if canImport(UIKit)
    guard let rec = lookup(nodeId) else { return }
    rec.view.frame = CGRect(x: CGFloat(x), y: CGFloat(y), width: CGFloat(width), height: CGFloat(height))
    #endif
  }

  public func getRect(nodeId: Int32) -> NsRect? {
    guard let rec = lookup(nodeId) else { return nil }
    #if canImport(UIKit)
    let f = rec.view.frame
    return NsRect(x: Float(f.origin.x), y: Float(f.origin.y), width: Float(f.size.width), height: Float(f.size.height))
    #else
    return NsRect(
      x: 0,
      y: 0,
      width: rec.widthPt >= 0 ? Float(rec.widthPt) : 0,
      height: rec.heightPt >= 0 ? Float(rec.heightPt) : 0
    )
    #endif
  }

  public func writeRectPt(nodeId: Int32, outRect: UnsafeMutablePointer<Float>) -> Bool {
    guard let rect = getRect(nodeId: nodeId) else { return false }
    outRect[0] = rect.x
    outRect[1] = rect.y
    outRect[2] = rect.width
    outRect[3] = rect.height
    return true
  }

  // MARK: - Diagnostics

  public func verifyRenderedNodes() -> NsBackendVerifyResult {
    var hasView = false
    var hasText = false
    for rec in records {
      guard let rec = rec else { continue }
      #if canImport(UIKit)
      let f = rec.view.frame
      if f.width < 0 || f.height < 0 {
        return NsBackendVerifyResult(valid: false)
      }
      if rec.view.isHidden || (f.width <= 0 && f.height <= 0) { continue }
      hasView = true
      if let label = rec.view as? UILabel, let text = label.text, !text.isEmpty {
        hasText = true
      }
      #else
      hasView = true
      #endif
    }
    return NsBackendVerifyResult(valid: true, hasView: hasView, hasText: hasText)
  }

  public func collectNodeSnapshots(into out: inout [NsNodeSnapshot]) {
    for rec in records {
      guard let rec = rec else { continue }
      let escaped = rec.descriptor.qualifiedName
        .replacingOccurrences(of: "\\", with: "\\\\")
        .replacingOccurrences(of: "\"", with: "\\\"")
      let rect = getRect(nodeId: rec.nodeId) ?? NsRect()
      var text: String?
      #if canImport(UIKit)
      text = (rec.view as? UILabel)?.text
      #endif
      out.append(
        NsNodeSnapshot(
          nodeId: rec.nodeId,
          backendName: backendName,
          widgetOpcode: NsUniversalOpcode.dynamic,
          view: rec.view,
          rect: rect,
          text: text,
          extraJson: "\"widgetType\":\"\(escaped)\",\"widgetTypeId\":\(rec.descriptor.widgetTypeId)",
          extraLogInfo: " type=\(rec.descriptor.qualifiedName)#\(rec.descriptor.widgetTypeId)"
        )
      )
    }
  }

  public func reset() {
    for i in 0..<records.count {
      guard let rec = records[i] else { continue }
      records[i] = nil
      rec.descriptor.destroyHook?(rec.view)
      #if canImport(UIKit)
      if let tap = rec.tapGesture {
        rec.view.removeGestureRecognizer(tap)
      }
      rec.view.removeFromSuperview()
      #endif
    }
    cachedId = 0
    cachedRec = nil
    nodeCount = 0
  }
}
