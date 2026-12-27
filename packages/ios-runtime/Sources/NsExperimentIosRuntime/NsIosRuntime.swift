import Foundation
import CNsIosBridge
#if canImport(UIKit)
import UIKit
#endif
#if canImport(os)
import os.log
#endif

/// Listener invoked when a node emits a UI event (`"tap"`, `"textChange"`, `"valueChange"`, etc.).
@objc public protocol NsIosUiEventListener: AnyObject {
  func onNodeEvent(_ nodeId: Int32, eventName: String)
  @objc optional func onNodeValueEvent(_ nodeId: Int32, eventName: String, value: String)
}

/// Listener invoked when the safe-area viewport size (in points) changes.
@objc public protocol NsIosViewportListener: AnyObject {
  func onViewportChanged(_ widthPt: Float, heightPt: Float)
}

/// Callback delivering native `UIAlertController` results back to JS.
@objc public protocol NsIosDialogCallback: AnyObject {
  func onResult(_ payload: String)
}

#if canImport(UIKit)
/// Root host container tracking safe-area inset & layout bounds changes.
public final class NsIosRootContainer: UIView {
  public var onSafeAreaBoundsChanged: ((Float, Float) -> Void)?
  private var lastReportedSize: CGSize = .zero

  public override init(frame: CGRect) {
    super.init(frame: frame)
    backgroundColor = .clear
  }

  required init?(coder: NSCoder) {
    super.init(coder: coder)
    backgroundColor = .clear
  }

  public override func safeAreaInsetsDidChange() {
    super.safeAreaInsetsDidChange()
    notifyViewportIfChanged()
  }

  public override func layoutSubviews() {
    super.layoutSubviews()
    notifyViewportIfChanged()
  }

  private func notifyViewportIfChanged() {
    let usable = bounds.inset(by: safeAreaInsets).size
    guard usable.width > 0, usable.height > 0 else { return }
    if abs(usable.width - lastReportedSize.width) < 0.5 &&
       abs(usable.height - lastReportedSize.height) < 0.5 {
      return
    }
    lastReportedSize = usable
    onSafeAreaBoundsChanged?(Float(usable.width), Float(usable.height))
  }
}
#endif

/// Engine-agnostic iOS runtime bridging the C11 `@ns-experiment` micro-kernel
/// (via `CNsIosBridge`) to any number of independently registered `NsIosLayoutBackend`,
/// `NsIosWidgetPlugin`, and `NsIosImageLoader` implementations.
///
/// Strictly zero layout-engine imports and zero hardcoded backend/plugin names.
@objc(NsIosRuntime)
@objcMembers
public final class NsIosRuntime: NSObject, NsIosBackendHost {
  public static let verifyTag = "NS_EXPERIMENT_IOS_VERIFY"
  public static let shared = NsIosRuntime()

  private let lock = NSLock()

  // O(1) 256-slot backend & segregated capability dispatch tables.
  private var backends = [NsIosNodeBackend?](repeating: nil, count: NsBackendIds.maxBackends)
  private var hostBackends = [NsIosHostStylingBackend?](repeating: nil, count: NsBackendIds.maxBackends)
  private var widgetBackends = [NsIosWidgetDispatchBackend?](repeating: nil, count: NsBackendIds.maxBackends)
  private var layoutBackends = [NsIosLayoutEngineBackend?](repeating: nil, count: NsBackendIds.maxBackends)
  private var directRectBackends = [NsIosDirectRectBackend?](repeating: nil, count: NsBackendIds.maxBackends)
  private var rootBackends = [NsIosRootLayoutBackend?](repeating: nil, count: NsBackendIds.maxBackends)
  private var inspectableBackends = [NsIosInspectableBackend?](repeating: nil, count: NsBackendIds.maxBackends)
  private var activeBackends: [NsIosNodeBackend] = []

  private var defaultBackendId: Int32 = 0
  private var explicitDefaultBackendId: Int32 = 0

  private let nodeTable = NsIosNodeTable(initialCapacity: 1024)
  private var hostedViews: [Int32: NsPlatformView] = [:]
  private var nextHostedViewHandle: Int32 = 1

  private var wireRegistry: NsIosWireRegistry!
  private var dynamicBackend: NsIosDynamicWidgetBackend!
  private var cachedWireRegistryJson: String?

  private var inFlushBatch = false
  private var rootNodeId: Int32 = 0
  private var subtreeRootNodes = Set<Int32>()
  private var viewportWidthPtValue: Float = 0
  private var viewportHeightPtValue: Float = 0
  private var cachedScale: Float = 0
  private var voiceOverEnabled = false
  private var voiceOverObserverInstalled = false
  private var animationEngine: NsIosAnimationEngine!

  private final class NodeGestureState: NSObject {
    let nodeId: Int32
    var enabledMask: Int32 = 0
    var swipeDirectionMask: Int32 = NsSwipeDirection.all
    var emitGesture: ((Int32, Int32, Float, Float, Float?, Float?, Float?, Float?, Int32?) -> Void)?

    #if canImport(UIKit)
    weak var attachedView: UIView?
    var tapRecognizer: UITapGestureRecognizer?
    var doubleTapRecognizer: UITapGestureRecognizer?
    var longPressRecognizer: UILongPressGestureRecognizer?
    var panRecognizer: UIPanGestureRecognizer?
    var pinchRecognizer: UIPinchGestureRecognizer?
    var rotationRecognizer: UIRotationGestureRecognizer?
    var swipeRecognizers: [UISwipeGestureRecognizer] = []

    func detachAll() {
      guard let v = attachedView else { return }
      if let r = tapRecognizer { v.removeGestureRecognizer(r); tapRecognizer = nil }
      if let r = doubleTapRecognizer { v.removeGestureRecognizer(r); doubleTapRecognizer = nil }
      if let r = longPressRecognizer { v.removeGestureRecognizer(r); longPressRecognizer = nil }
      if let r = panRecognizer { v.removeGestureRecognizer(r); panRecognizer = nil }
      if let r = pinchRecognizer { v.removeGestureRecognizer(r); pinchRecognizer = nil }
      if let r = rotationRecognizer { v.removeGestureRecognizer(r); rotationRecognizer = nil }
      for r in swipeRecognizers { v.removeGestureRecognizer(r) }
      swipeRecognizers.removeAll()
      attachedView = nil
    }

    private func mapState(_ state: UIGestureRecognizer.State) -> Int32 {
      switch state {
      case .began: return NsGestureState.began
      case .changed: return NsGestureState.changed
      case .cancelled, .failed: return NsGestureState.cancelled
      default: return NsGestureState.ended
      }
    }

    @objc func handleTap(_ r: UITapGestureRecognizer) {
      let pt = r.location(in: r.view)
      emitGesture?(NsGestureType.tap, NsGestureState.ended, Float(pt.x), Float(pt.y), nil, nil, nil, nil, nil)
    }

    @objc func handleDoubleTap(_ r: UITapGestureRecognizer) {
      let pt = r.location(in: r.view)
      emitGesture?(NsGestureType.doubleTap, NsGestureState.ended, Float(pt.x), Float(pt.y), nil, nil, nil, nil, nil)
    }

    @objc func handleLongPress(_ r: UILongPressGestureRecognizer) {
      let st = mapState(r.state)
      guard st == NsGestureState.began || st == NsGestureState.ended || st == NsGestureState.cancelled else { return }
      let pt = r.location(in: r.view)
      emitGesture?(NsGestureType.longPress, st, Float(pt.x), Float(pt.y), nil, nil, nil, nil, nil)
    }

    @objc func handlePan(_ r: UIPanGestureRecognizer) {
      let pt = r.location(in: r.view)
      let tr = r.translation(in: r.view)
      emitGesture?(NsGestureType.pan, mapState(r.state), Float(pt.x), Float(pt.y), Float(tr.x), Float(tr.y), nil, nil, nil)
    }

    @objc func handlePinch(_ r: UIPinchGestureRecognizer) {
      let pt = r.location(in: r.view)
      emitGesture?(NsGestureType.pinch, mapState(r.state), Float(pt.x), Float(pt.y), nil, nil, Float(r.scale), nil, nil)
    }

    @objc func handleRotation(_ r: UIRotationGestureRecognizer) {
      let pt = r.location(in: r.view)
      let deg = Float(r.rotation * 180.0 / .pi)
      emitGesture?(NsGestureType.rotation, mapState(r.state), Float(pt.x), Float(pt.y), nil, nil, nil, deg, nil)
    }

    @objc func handleSwipe(_ r: UISwipeGestureRecognizer) {
      let pt = r.location(in: r.view)
      let dir: Int32
      switch r.direction {
      case .left: dir = NsSwipeDirection.left
      case .up: dir = NsSwipeDirection.up
      case .down: dir = NsSwipeDirection.down
      default: dir = NsSwipeDirection.right
      }
      emitGesture?(NsGestureType.swipe, NsGestureState.ended, Float(pt.x), Float(pt.y), nil, nil, nil, nil, dir)
    }
    #endif

    init(nodeId: Int32) {
      self.nodeId = nodeId
      super.init()
    }
  }

  private var gestureStates: [Int32: NodeGestureState] = [:]

  private weak var uiEventListener: NsIosUiEventListener?
  private weak var viewportListener: NsIosViewportListener?

  #if canImport(UIKit)
  private weak var hostViewControllerRef: UIViewController?
  private weak var rootContainerView: UIView?
  #endif

  // MARK: - Init (safe to call from ObjC +load; performs zero UIKit queries)

  private override init() {
    super.init()
    self.wireRegistry = NsIosWireRegistry(
      hostProvider: { [weak self] in self },
      onChanged: { [weak self] in
        self?.invalidateWireRegistryJson()
      }
    )
    self.dynamicBackend = NsIosDynamicWidgetBackend(registry: self.wireRegistry)
    self.animationEngine = NsIosAnimationEngine(
      viewLookup: { [weak self] nodeId in self?.getNativeView(nodeId) },
      emitEvent: { [weak self] nodeId, eventName, value in
        self?.emitNodeValueEvent(nodeId: nodeId, eventName: eventName, value: value)
      }
    )
    registerBackend(self.dynamicBackend)
    installBridgeCallbacks()
  }

  private func installBridgeCallbacks() {
    ns_ios_register_batch_executor { ops, opCount, slab, slabLen, isUiRoot in
      NsIosRuntime.shared.executeBatchWithOps(
        ops,
        opCount: Int32(bitPattern: opCount),
        slab: slab,
        slabLen: Int32(bitPattern: slabLen),
        isUiRoot: isUiRoot != 0
      )
    }
    ns_ios_register_rect_reader { nodeId, outRect in
      guard let outRect = outRect else { return 0 }
      return NsIosRuntime.shared.layoutGetRect(nodeId: Int32(bitPattern: nodeId), outRect: outRect) ? 1 : 0
    }
  }

  // MARK: - N-API Bridge Bootstrap

  public func installNapiBindings() -> Bool {
    ns_ios_register_napi_module() != 0
  }

  // MARK: - Backend / Widget Plugin / Image Loader Registration (OCP + DIP)

  @nonobjc
  public func registerBackend(_ backend: NsIosNodeBackend) {
    let bid = backend.backendId
    precondition(
      bid > 0 && Int(bid) < NsBackendIds.maxBackends,
      "Backend ID must be in 1..<\(NsBackendIds.maxBackends), got \(bid) (\(backend.backendName))"
    )
    let slot = Int(bid)
    backend.initialize(host: self)

    lock.lock()
    backends[slot] = backend
    hostBackends[slot] = backend as? NsIosHostStylingBackend
    widgetBackends[slot] = backend as? NsIosWidgetDispatchBackend
    layoutBackends[slot] = backend as? NsIosLayoutEngineBackend
    directRectBackends[slot] = backend as? NsIosDirectRectBackend
    rootBackends[slot] = backend as? NsIosRootLayoutBackend
    inspectableBackends[slot] = backend as? NsIosInspectableBackend

    var list: [NsIosNodeBackend] = []
    var bestId: Int32 = 0
    var bestPriority = Int.min
    for i in 1..<NsBackendIds.maxBackends {
      guard let b = backends[i] else { continue }
      list.append(b)
      if b.defaultPriority > bestPriority {
        bestPriority = b.defaultPriority
        bestId = Int32(i)
      }
    }
    activeBackends = list
    let pinned = explicitDefaultBackendId
    defaultBackendId = (pinned != 0 && backends[Int(pinned)] != nil) ? pinned : bestId
    let vw = viewportWidthPtValue
    let vh = viewportHeightPtValue
    let curScale = cachedScale
    cachedWireRegistryJson = nil
    #if canImport(UIKit)
    let vc = hostViewControllerRef
    #endif
    lock.unlock()

    #if canImport(UIKit)
    if let vc = vc {
      backend.onViewControllerAttached(vc)
    }
    #endif
    if vw > 0 && vh > 0 {
      backend.onViewportChanged(widthPt: vw, heightPt: vh, scale: curScale > 0 ? curScale : 1.0)
    }
  }

  /// Registers a backend class by ObjC/Swift runtime name (callable from ObjC `+load`).
  public func registerBackendClassName(_ className: String) -> Bool {
    guard let cls = NSClassFromString(className) as? NSObject.Type else {
      return false
    }
    guard let backend = cls.init() as? NsIosNodeBackend else {
      return false
    }
    registerBackend(backend)
    return true
  }

  @nonobjc
  public func getWireRegistry() -> NsIosWireRegistry {
    wireRegistry
  }

  @nonobjc
  public func registerWidgetPlugin(_ plugin: NsIosWidgetPlugin) {
    plugin.register(into: wireRegistry)
    invalidateWireRegistryJson()
  }

  /// Registers a widget plugin class by ObjC/Swift runtime name (callable from ObjC `+load`).
  public func registerWidgetPluginClassName(_ className: String) -> Bool {
    guard let cls = NSClassFromString(className) as? NSObject.Type else {
      return false
    }
    guard let plugin = cls.init() as? NsIosWidgetPlugin else {
      return false
    }
    registerWidgetPlugin(plugin)
    return true
  }

  @nonobjc
  public func registerImageLoader(_ loader: NsIosImageLoader) {
    NsIosHttpHelper.shared.registerImageLoader(loader)
  }

  /// Registers an image loader class by ObjC/Swift runtime name (callable from ObjC `+load`).
  public func registerImageLoaderClassName(_ className: String) -> Bool {
    guard let cls = NSClassFromString(className) as? NSObject.Type else {
      return false
    }
    guard let loader = cls.init() as? NsIosImageLoader else {
      return false
    }
    registerImageLoader(loader)
    return true
  }

  private func invalidateWireRegistryJson() {
    lock.lock()
    cachedWireRegistryJson = nil
    lock.unlock()
  }

  public func getWireRegistryJson() -> String {
    lock.lock()
    if let cached = cachedWireRegistryJson {
      lock.unlock()
      return cached
    }
    var backendPairs: [(String, Int32)] = []
    for i in 1..<NsBackendIds.maxBackends {
      if let b = backends[i] {
        backendPairs.append((b.backendName, b.backendId))
      }
    }
    let json = wireRegistry.wireManifestJson(backends: backendPairs)
    cachedWireRegistryJson = json
    lock.unlock()
    return json
  }

  public func wireManifestJson() -> String { getWireRegistryJson() }

  public func setDefaultBackend(_ backendId: Int32) -> Bool {
    lock.lock()
    defer { lock.unlock() }
    if backendId == NsBackendIds.backendDefault {
      explicitDefaultBackendId = 0
      var bestId: Int32 = 0
      var bestPriority = Int.min
      for i in 1..<NsBackendIds.maxBackends {
        guard let b = backends[i] else { continue }
        if b.defaultPriority > bestPriority {
          bestPriority = b.defaultPriority
          bestId = Int32(i)
        }
      }
      defaultBackendId = bestId
      return true
    }
    let slot = Int(backendId)
    guard slot > 0 && slot < NsBackendIds.maxBackends && backends[slot] != nil else {
      return false
    }
    explicitDefaultBackendId = backendId
    defaultBackendId = backendId
    return true
  }

  public func getDefaultBackendId() -> Int32 {
    lock.lock()
    defer { lock.unlock() }
    return defaultBackendId
  }

  public func hasBackend(_ backendId: Int32) -> Bool {
    let slot = Int(backendId)
    guard slot > 0 && slot < NsBackendIds.maxBackends else { return false }
    lock.lock()
    defer { lock.unlock() }
    return backends[slot] != nil
  }

  public func getRegisteredBackendNames() -> [String] {
    lock.lock()
    defer { lock.unlock() }
    return activeBackends.map { $0.backendName }
  }

  public func getNodeBackendId(_ nodeId: Int32) -> Int32 {
    nodeTable.backendId(for: nodeId)
  }

  public func getNodeCount() -> Int32 {
    Int32(nodeTable.count)
  }

  @nonobjc
  public func getNativeView(_ nodeId: Int32) -> NsPlatformView? {
    if let cached = nodeTable.view(for: nodeId) {
      return cached
    }
    let bid = nodeTable.backendId(for: nodeId)
    guard bid > 0, Int(bid) < NsBackendIds.maxBackends else { return nil }
    return backends[Int(bid)]?.getNativeView(nodeId: nodeId)
  }

  #if canImport(UIKit)
  @objc(getNativeView:)
  public func getNativeUIView(_ nodeId: Int32) -> UIView? {
    getNativeView(nodeId)
  }
  #endif

  private func resolveBackendIdForCreate(flags: Int32) -> Int32 {
    let requested = flags & 0xFF
    if requested != NsBackendIds.backendDefault {
      let slot = Int(requested)
      guard slot > 0 && slot < NsBackendIds.maxBackends && backends[slot] != nil else {
        return 0
      }
      return requested
    }
    return defaultBackendId
  }

  // MARK: - NsIosBackendHost

  public var scale: Float {
    if cachedScale > 0 { return cachedScale }
    #if canImport(UIKit)
    if let vcScale = hostViewControllerRef?.view.window?.screen.scale, vcScale > 0 {
      cachedScale = Float(vcScale)
      return cachedScale
    }
    if Thread.isMainThread {
      cachedScale = Float(UIScreen.main.scale)
      return cachedScale
    }
    #endif
    return 1.0
  }

  public func getDensity() -> Float { scale }
  public func getScale() -> Float { scale }

  public var viewportWidthPt: Float {
    if viewportWidthPtValue > 0 { return viewportWidthPtValue }
    #if canImport(UIKit)
    if Thread.isMainThread {
      return Float(UIScreen.main.bounds.width)
    }
    #endif
    return 0
  }

  public func getViewportWidthDp() -> Float { viewportWidthPt }
  public func getViewportWidthPt() -> Float { viewportWidthPt }

  public var viewportHeightPt: Float {
    if viewportHeightPtValue > 0 { return viewportHeightPtValue }
    #if canImport(UIKit)
    if Thread.isMainThread {
      return Float(UIScreen.main.bounds.height)
    }
    #endif
    return 0
  }

  public func getViewportHeightDp() -> Float { viewportHeightPt }
  public func getViewportHeightPt() -> Float { viewportHeightPt }

  #if canImport(UIKit)
  public var hostViewController: UIViewController? {
    hostViewControllerRef
  }
  #endif

  @nonobjc
  public func takeHostedView(handle: Int32) -> NsPlatformView? {
    guard handle != 0 else { return nil }
    lock.lock()
    defer { lock.unlock() }
    return hostedViews.removeValue(forKey: handle)
  }

  @nonobjc
  public func registerHostedView(_ view: NsPlatformView) -> Int32 {
    lock.lock()
    defer { lock.unlock() }
    var handle = nextHostedViewHandle
    while hostedViews[handle] != nil {
      handle = (handle == Int32.max) ? 1 : (handle + 1)
    }
    nextHostedViewHandle = (handle == Int32.max) ? 1 : (handle + 1)
    hostedViews[handle] = view
    return handle
  }

  #if canImport(UIKit)
  @objc(registerHostedView:)
  public func registerHostedUIView(_ view: UIView) -> Int32 {
    registerHostedView(view)
  }

  @objc(takeHostedView:)
  public func takeHostedUIView(_ handle: Int32) -> UIView? {
    takeHostedView(handle: handle)
  }
  #endif

  public func releaseHostedView(_ handle: Int32) {
    _ = takeHostedView(handle: handle)
  }

  public func emitNodeEvent(nodeId: Int32, eventName: String) {
    uiEventListener?.onNodeEvent(nodeId, eventName: eventName)
  }

  public func emitNodeValueEvent(nodeId: Int32, eventName: String, value: String) {
    if let listener = uiEventListener {
      if listener.onNodeValueEvent?(nodeId, eventName: eventName, value: value) == nil {
        listener.onNodeEvent(nodeId, eventName: eventName)
      }
    }
  }

  public var isVoiceOverEnabled: Bool {
    voiceOverEnabled
  }

  public func isNodeClickable(nodeId: Int32) -> Bool {
    nodeTable.isClickable(nodeId)
  }

  @nonobjc
  public func applyAccessibilityIfNeeded(nodeId: Int32, view: NsPlatformView) {
    #if canImport(UIKit)
    guard let rec = nodeTable.a11yRecord(for: nodeId) else { return }
    applyA11yRecord(rec, to: view)
    #endif
  }

  @nonobjc
  public func onNodeViewReplaced(nodeId: Int32, newView: NsPlatformView) {
    nodeTable.updateView(nodeId: nodeId, view: newView)
    applyAccessibilityIfNeeded(nodeId: nodeId, view: newView)
    #if canImport(UIKit)
    if let state = gestureStates[nodeId] {
      syncGestureRecognizers(for: state, on: newView)
    }
    #endif
    if rootNodeId == nodeId {
      attachRootNodeToContainer(nodeId)
    }
  }

  // MARK: - Subtree Root & Navigation Host Support (ns/FragmentHost parity)

  public func hasFragmentHostSupport() -> Bool {
    wireRegistry.resolveWidgetId("ns/FragmentHost") > 0
  }

  public func getFragmentBackStackCount() -> Int32 {
    #if canImport(UIKit)
    if let nav = hostViewControllerRef as? UINavigationController {
      return Int32(max(0, nav.viewControllers.count - 1))
    }
    #endif
    return 0
  }

  public func registerSubtreeRoot(_ nodeId: Int32) {
    guard nodeId > 0 else { return }
    subtreeRootNodes.insert(nodeId)
  }

  public func unregisterSubtreeRoot(_ nodeId: Int32) {
    subtreeRootNodes.remove(nodeId)
  }

  public func isSubtreeRoot(_ nodeId: Int32) -> Bool {
    subtreeRootNodes.contains(nodeId)
  }

  public func layoutSubtreeRoot(_ nodeId: Int32, widthDp: Float, heightDp: Float) {
    guard nodeId > 0, widthDp > 0, heightDp > 0 else { return }
    let bid = nodeTable.backendId(for: nodeId)
    guard bid > 0 else { return }
    runOnMainSync {
      self.layoutBackends[Int(bid)]?.computeLayout(rootId: nodeId, availableWidth: widthDp, availableHeight: heightDp)
      #if canImport(UIKit)
      if let view = self.getNativeView(nodeId) {
        view.frame = CGRect(x: view.frame.origin.x, y: view.frame.origin.y, width: CGFloat(widthDp), height: CGFloat(heightDp))
        view.setNeedsLayout()
      }
      #endif
    }
  }

  public func onRootViewReady(nodeId: Int32) {
    if rootNodeId == nodeId {
      attachRootNodeToContainer(nodeId)
    }
  }

  // MARK: - Listeners & Root Container

  public func setUiEventListener(_ listener: NsIosUiEventListener?) {
    uiEventListener = listener
  }

  public func setViewportListener(_ listener: NsIosViewportListener?) {
    viewportListener = listener
    let w = viewportWidthPtValue
    let h = viewportHeightPtValue
    if let listener = listener, w > 0, h > 0 {
      DispatchQueue.main.async { [weak self] in
        if self?.viewportListener === listener {
          listener.onViewportChanged(w, heightPt: h)
        }
      }
    }
  }

  public func updateViewportSizePt(_ widthPt: Float, heightPt: Float) {
    guard widthPt > 0, heightPt > 0 else { return }
    if abs(viewportWidthPtValue - widthPt) < 0.5 && abs(viewportHeightPtValue - heightPt) < 0.5 {
      return
    }
    viewportWidthPtValue = widthPt
    viewportHeightPtValue = heightPt
    let s = scale
    lock.lock()
    let active = activeBackends
    lock.unlock()
    for backend in active {
      backend.onViewportChanged(widthPt: widthPt, heightPt: heightPt, scale: s)
    }
    viewportListener?.onViewportChanged(widthPt, heightPt: heightPt)
  }

  public func updateViewportSizeDp(_ widthDp: Float, heightDp: Float) {
    updateViewportSizePt(widthDp, heightPt: heightDp)
  }

  public func setNodeClickable(_ nodeId: Int32, clickable: Bool) {
    guard nodeId > 0 else { return }
    nodeTable.setClickable(clickable, for: nodeId)
    let bid = nodeTable.backendId(for: nodeId)
    guard bid > 0, let backend = backends[Int(bid)] else { return }
    runOnMainSync {
      backend.onNodeClickableChanged(nodeId: nodeId, clickable: clickable)
    }
  }

  #if canImport(UIKit)
  public func attachRootContainer(_ viewController: UIViewController) -> UIView {
    hostViewControllerRef = viewController
    ensureVoiceOverObserver()
    if let winScale = viewController.view.window?.screen.scale, winScale > 0 {
      cachedScale = Float(winScale)
    } else if Thread.isMainThread {
      cachedScale = Float(UIScreen.main.scale)
    }

    lock.lock()
    let active = activeBackends
    lock.unlock()
    for backend in active {
      backend.onViewControllerAttached(viewController)
    }

    let container = NsIosRootContainer(frame: viewController.view.bounds)
    container.autoresizingMask = [.flexibleWidth, .flexibleHeight]
    container.onSafeAreaBoundsChanged = { [weak self] widthPt, heightPt in
      self?.updateViewportSizePt(widthPt, heightPt: heightPt)
    }

    runOnMainSync {
      viewController.view.addSubview(container)
      self.rootContainerView = container
      if self.rootNodeId != 0 {
        self.attachRootNodeToContainer(self.rootNodeId)
      }
    }
    return container
  }

  public func attachRootContainerView(_ container: UIView) {
    ensureVoiceOverObserver()
    runOnMainSync {
      self.rootContainerView = container
      if self.rootNodeId != 0 {
        self.attachRootNodeToContainer(self.rootNodeId)
      }
    }
  }
  #endif

  public func setRootNodeId(_ nodeId: Int32) {
    rootNodeId = nodeId
    let bid = nodeTable.backendId(for: nodeId)
    if bid > 0 {
      rootBackends[Int(bid)]?.markLayoutDirty()
      rootBackends[Int(bid)]?.onRootNodeAttached(rootNodeId: nodeId)
    }
    attachRootNodeToContainer(nodeId)
  }

  private func attachRootNodeToContainer(_ nodeId: Int32) {
    #if canImport(UIKit)
    guard let container = rootContainerView, let view = getNativeView(nodeId) else { return }
    runOnMainSync {
      if view.superview !== container {
        for sub in container.subviews {
          sub.removeFromSuperview()
        }
        view.frame = container.bounds
        view.autoresizingMask = [.flexibleWidth, .flexibleHeight]
        container.addSubview(view)
      }
      view.setNeedsLayout()
    }
    #endif
  }

  // MARK: - 1-Call Batch Executor (C -> Swift, zero per-op bridge overhead)

  public func executeBatchWithOps(
    _ ops: UnsafePointer<Int32>?,
    opCount: Int32,
    slab: UnsafePointer<UInt8>?,
    slabLen: Int32
  ) {
    executeBatchWithOps(ops, opCount: opCount, slab: slab, slabLen: slabLen, isUiRoot: true)
  }

  public func executeBatchWithOps(
    _ ops: UnsafePointer<Int32>?,
    opCount: Int32,
    slab: UnsafePointer<UInt8>?,
    slabLen: Int32,
    isUiRoot: Bool
  ) {
    guard let ops = ops, opCount > 0 else { return }
    let count = Int(opCount)
    let safeSlabLen = max(0, Int(slabLen))

    runOnMainSync {
      self.inFlushBatch = true
      let active = self.activeBackends
      for backend in active {
        backend.onBatchBegin()
      }

      var cachedId: Int32 = 0
      var cachedBid: Int32 = 0

      func lookupBid(_ id: Int32) -> Int32 {
        if id == cachedId && cachedBid != 0 {
          return cachedBid
        }
        let bid = self.nodeTable.backendId(for: id)
        cachedId = id
        cachedBid = bid
        return bid
      }

      func decodeSlab(offset: Int32, length: Int32) -> String {
        guard let slab = slab, offset >= 0, length > 0 else { return "" }
        let start = Int(offset)
        let len = Int(length)
        guard start <= safeSlabLen, len <= safeSlabLen - start else { return "" }
        let slice = UnsafeBufferPointer(start: slab.advanced(by: start), count: len)
        return String(decoding: slice, as: UTF8.self)
      }

      var off = 0
      for _ in 0..<count {
        let tag = ops[off]
        let a0 = ops[off + 1]
        let a1 = ops[off + 2]
        let a2 = ops[off + 3]
        let a3 = ops[off + 4]
        let a4 = ops[off + 5]
        off += NsBatchOp.wordsPerOp

        switch tag {
        case NsBatchOp.createView:
          let nodeId = a0
          if nodeId > 0 && !self.nodeTable.contains(nodeId) {
            let bid = self.resolveBackendIdForCreate(flags: a2)
            let slot = Int(bid)
            if slot > 0, let backend = self.backends[slot] {
              let widgetOp = UInt8(truncatingIfNeeded: a1 & 0xFF)
              if let view = backend.createView(nodeId: nodeId, widgetOpcode: widgetOp, flags: a2, inBatch: true) {
                self.nodeTable.set(nodeId: nodeId, backendId: bid, widgetOpcode: widgetOp, view: view)
                cachedId = nodeId
                cachedBid = bid
                if self.voiceOverEnabled {
                  self.applyAccessibilityIfNeeded(nodeId: nodeId, view: view)
                }
                if self.nodeTable.isClickable(nodeId) {
                  backend.onNodeClickableChanged(nodeId: nodeId, clickable: true)
                }
                if self.rootNodeId == nodeId {
                  self.attachRootNodeToContainer(nodeId)
                }
              }
            }
          }

        case NsBatchOp.createDynamic:
          let nodeId = a0
          if nodeId > 0 && !self.nodeTable.contains(nodeId) {
            let widgetTypeId = a1 & 0xFFFF
            let targetBid = (a2 == NsBackendIds.backendDefault) ? NsBackendIds.backendDynamic : a2
            let slot = Int(targetBid)
            if slot > 0 && slot < NsBackendIds.maxBackends {
              let created: NsPlatformView?
              if targetBid == NsBackendIds.backendDynamic {
                created = self.dynamicBackend.createDynamicView(
                  nodeId: nodeId,
                  widgetTypeId: widgetTypeId,
                  createFlags: a3,
                  inBatch: true
                )
              } else {
                let packedFlags = (widgetTypeId << 16) | (a3 & 0xFFFF)
                created = self.backends[slot]?.createView(
                  nodeId: nodeId,
                  widgetOpcode: NsUniversalOpcode.dynamic,
                  flags: packedFlags,
                  inBatch: true
                )
              }
              if let view = created {
                self.nodeTable.set(
                  nodeId: nodeId,
                  backendId: targetBid,
                  widgetOpcode: NsUniversalOpcode.dynamic,
                  view: view
                )
                cachedId = nodeId
                cachedBid = targetBid
                if self.voiceOverEnabled {
                  self.applyAccessibilityIfNeeded(nodeId: nodeId, view: view)
                }
                if self.nodeTable.isClickable(nodeId) {
                  self.backends[slot]?.onNodeClickableChanged(nodeId: nodeId, clickable: true)
                }
                if self.rootNodeId == nodeId {
                  self.attachRootNodeToContainer(nodeId)
                }
              }
            }
          }

        case NsBatchOp.destroyView:
          let nodeId = a0
          if cachedId == nodeId {
            cachedId = 0
            cachedBid = 0
          }
          self.subtreeRootNodes.remove(nodeId)
          if let gs = self.gestureStates.removeValue(forKey: nodeId) {
            #if canImport(UIKit)
            gs.detachAll()
            #else
            _ = gs
            #endif
          }
          self.animationEngine.onNodeDestroyed(nodeId)
          let bid = self.nodeTable.remove(nodeId)
          if bid > 0 {
            self.backends[Int(bid)]?.destroyView(nodeId: nodeId)
          }
          if self.rootNodeId == nodeId {
            self.rootNodeId = 0
          }

        case NsBatchOp.attachChild:
          let parentBid = lookupBid(a0)
          let childBid = parentBid > 0 ? self.nodeTable.backendId(for: a1) : 0
          if parentBid > 0 && childBid > 0 {
            if parentBid == childBid {
              self.backends[Int(parentBid)]?.attachChild(parentId: a0, childId: a1, index: a2)
            } else if let childView = self.getNativeView(a1) {
              self.backends[Int(parentBid)]?.attachExternalChild(parentId: a0, childView: childView, index: a2)
              self.backends[Int(childBid)]?.onNodeAttachedToExternalParent(nodeId: a1)
            }
          }

        case NsBatchOp.detachChild:
          let parentBid = lookupBid(a0)
          let childBid = parentBid > 0 ? self.nodeTable.backendId(for: a1) : 0
          if parentBid > 0 && childBid > 0 {
            if parentBid == childBid {
              self.backends[Int(parentBid)]?.detachChild(parentId: a0, childId: a1)
            } else if let childView = self.getNativeView(a1) {
              self.backends[Int(parentBid)]?.detachExternalChild(parentId: a0, childView: childView)
            }
          }

        case NsBatchOp.hostOp:
          let opcode = UInt8(truncatingIfNeeded: a0 & 0xFF)
          let nodeId = a2
          if opcode == NsHostOpcode.animControl {
            self.animationEngine.control(nodeId: nodeId, controlOp: a1, animId: a3, arg1: a4)
            break
          }
          let bid = lookupBid(nodeId)
          if opcode == NsHostOpcode.setA11yI32 {
            if bid > 0 {
              self.applyA11yI32(nodeId: nodeId, backendId: bid, propId: a1, value: a3)
            }
          } else if opcode == NsHostOpcode.setTransform {
            if bid > 0, let view = self.getNativeView(nodeId) {
              let fVal = Float(bitPattern: UInt32(bitPattern: a3))
              self.animationEngine.applyTransform(view: view, propId: a1, value: fVal, unit: a4)
            }
          } else if bid > 0 {
            self.hostBackends[Int(bid)]?.dispatchHostOp(
              opcode: opcode,
              propId: a1,
              nodeId: nodeId,
              arg0: a3,
              arg1: a4,
              inBatch: true
            )
            if opcode == NsHostOpcode.adoptView {
              cachedId = 0
              cachedBid = 0
            }
          } else if opcode == NsHostOpcode.adoptView && a3 != 0 {
            self.releaseHostedView(a3)
          }

        case NsBatchOp.hostOpSlab:
          let opcode = UInt8(truncatingIfNeeded: a0 & 0xFF)
          let nodeId = a2
          if opcode == NsHostOpcode.animSubmit {
            if let slab = slab, a3 >= 0, a4 > 0 {
              let start = Int(a3)
              let len = Int(a4)
              if start <= safeSlabLen, len <= safeSlabLen - start {
                self.animationEngine.submitBinary(nodeId: nodeId, bytes: slab, offset: start, length: len)
              }
            }
            break
          }
          let bid = lookupBid(nodeId)
          if bid > 0 {
            let str = decodeSlab(offset: a3, length: a4)
            if opcode == NsHostOpcode.setA11yStr {
              self.applyA11yStr(nodeId: nodeId, backendId: bid, propId: a1, value: str)
            } else {
              self.hostBackends[Int(bid)]?.dispatchHostOpStr(opcode: opcode, propId: a1, nodeId: nodeId, value: str)
            }
          }

        case NsBatchOp.widgetProp:
          let widgetOp = UInt8(truncatingIfNeeded: a0 & 0xFF)
          if widgetOp == NsUniversalOpcode.gestures {
            self.handleGestureWidgetProp(nodeId: a1, propId: a2, arg0: a3, arg1: a4)
            break
          }
          let bid = lookupBid(a1)
          if bid > 0 {
            self.widgetBackends[Int(bid)]?.dispatchWidgetProp(
              opcode: widgetOp,
              nodeId: a1,
              propId: a2,
              arg0: a3,
              arg1: a4,
              inBatch: true
            )
          }

        case NsBatchOp.widgetStr:
          let bid = lookupBid(a1)
          if bid > 0 {
            let str = decodeSlab(offset: a3, length: a4)
            self.widgetBackends[Int(bid)]?.dispatchWidgetStr(
              opcode: UInt8(truncatingIfNeeded: a0 & 0xFF),
              nodeId: a1,
              propId: a2,
              value: str,
              inBatch: true
            )
          }

        case NsBatchOp.layoutF32:
          let bid = lookupBid(a0)
          if bid > 0 {
            let fVal = Float(bitPattern: UInt32(bitPattern: a2))
            self.layoutBackends[Int(bid)]?.setStyleF32(
              nodeId: a0,
              propId: a1,
              value: fVal,
              unit: a3,
              inBatch: true
            )
          }

        case NsBatchOp.layoutI32:
          let bid = lookupBid(a0)
          if bid > 0 {
            self.layoutBackends[Int(bid)]?.setStyleI32(nodeId: a0, propId: a1, value: a2, inBatch: true)
          }

        case NsBatchOp.layoutEdgesF32:
          let bid = lookupBid(a0)
          if bid > 0 {
            let fVal = Float(bitPattern: UInt32(bitPattern: a2))
            self.layoutBackends[Int(bid)]?.setStyleEdgesF32(
              nodeId: a0,
              propId: a1,
              value: fVal,
              edgeMask: a3,
              inBatch: true
            )
          }

        case NsBatchOp.layoutReset:
          let bid = lookupBid(a0)
          if bid > 0 {
            self.layoutBackends[Int(bid)]?.resetStyle(nodeId: a0, inBatch: true)
          }

        case NsBatchOp.layoutCompute:
          let bid = lookupBid(a0)
          if bid > 0 {
            let availW = Float(bitPattern: UInt32(bitPattern: a1))
            let availH = Float(bitPattern: UInt32(bitPattern: a2))
            self.layoutBackends[Int(bid)]?.computeLayout(rootId: a0, availableWidth: availW, availableHeight: availH)
          }

        case NsBatchOp.setRoot:
          self.rootNodeId = a0
          let bid = lookupBid(a0)
          if bid > 0 {
            self.rootBackends[Int(bid)]?.markLayoutDirty()
            self.rootBackends[Int(bid)]?.onRootNodeAttached(rootNodeId: a0)
          }
          self.attachRootNodeToContainer(a0)

        default:
          break
        }
      }

      for backend in active {
        backend.onBatchEnd(isUiRoot: isUiRoot, rootNodeId: self.rootNodeId)
      }
      self.inFlushBatch = false

      #if canImport(UIKit)
      if isUiRoot && self.rootNodeId != 0 {
        let rootBid = self.nodeTable.backendId(for: self.rootNodeId)
        if rootBid > 0,
           let rootLayout = self.rootBackends[Int(rootBid)],
           rootLayout.isLayoutDirty(),
           let rootView = self.getNativeView(self.rootNodeId) {
          rootView.setNeedsLayout()
        }
      }
      #endif
    }
  }

  // MARK: - Single-op Fallback API

  public func createView(_ nodeId: Int32, widgetOpcode: Int32, flags: Int32) {
    let words: [Int32] = [NsBatchOp.createView, nodeId, widgetOpcode, flags, 0, 0]
    words.withUnsafeBufferPointer { ptr in
      executeBatchWithOps(ptr.baseAddress, opCount: 1, slab: nil, slabLen: 0, isUiRoot: false)
    }
  }

  public func destroyView(_ nodeId: Int32) {
    let words: [Int32] = [NsBatchOp.destroyView, nodeId, 0, 0, 0, 0]
    words.withUnsafeBufferPointer { ptr in
      executeBatchWithOps(ptr.baseAddress, opCount: 1, slab: nil, slabLen: 0, isUiRoot: false)
    }
  }

  public func attachChild(_ parentId: Int32, childId: Int32, index: Int32) {
    let words: [Int32] = [NsBatchOp.attachChild, parentId, childId, index, 0, 0]
    words.withUnsafeBufferPointer { ptr in
      executeBatchWithOps(ptr.baseAddress, opCount: 1, slab: nil, slabLen: 0, isUiRoot: false)
    }
  }

  public func detachChild(_ parentId: Int32, childId: Int32) {
    let words: [Int32] = [NsBatchOp.detachChild, parentId, childId, 0, 0, 0]
    words.withUnsafeBufferPointer { ptr in
      executeBatchWithOps(ptr.baseAddress, opCount: 1, slab: nil, slabLen: 0, isUiRoot: false)
    }
  }

  public func applyFrame(_ nodeId: Int32, x: Float, y: Float, width: Float, height: Float) {
    let bid = nodeTable.backendId(for: nodeId)
    guard bid > 0, let backend = layoutBackends[Int(bid)] else { return }
    runOnMainSync {
      backend.applyFrame(nodeId: nodeId, x: x, y: y, width: width, height: height, inBatch: self.inFlushBatch)
    }
  }

  public func dispatchHostOp(_ opcode: Int32, propId: Int32, nodeId: Int32, arg0: Int32, arg1: Int32) {
    let words: [Int32] = [NsBatchOp.hostOp, opcode, propId, nodeId, arg0, arg1]
    words.withUnsafeBufferPointer { ptr in
      executeBatchWithOps(ptr.baseAddress, opCount: 1, slab: nil, slabLen: 0, isUiRoot: false)
    }
  }

  public func dispatchHostOpStr(_ opcode: Int32, propId: Int32, nodeId: Int32, value: String) {
    let bytes = Array(value.utf8)
    let words: [Int32] = [NsBatchOp.hostOpSlab, opcode, propId, nodeId, 0, Int32(bytes.count)]
    words.withUnsafeBufferPointer { wPtr in
      bytes.withUnsafeBufferPointer { bPtr in
        executeBatchWithOps(wPtr.baseAddress, opCount: 1, slab: bPtr.baseAddress, slabLen: Int32(bytes.count), isUiRoot: false)
      }
    }
  }

  /// Dispatches raw binary host slab bytes (e.g. `"NSA1"` animation programs for `0x68`).
  public func dispatchHostOpBytes(_ opcode: Int32, propId: Int32, nodeId: Int32, bytes: [UInt8]) {
    let words: [Int32] = [NsBatchOp.hostOpSlab, opcode, propId, nodeId, 0, Int32(bytes.count)]
    words.withUnsafeBufferPointer { wPtr in
      bytes.withUnsafeBufferPointer { bPtr in
        executeBatchWithOps(wPtr.baseAddress, opCount: 1, slab: bPtr.baseAddress, slabLen: Int32(bytes.count), isUiRoot: false)
      }
    }
  }

  // MARK: - Native 0xA8 Gesture Recognizers

  private static func gestureName(for type: Int32) -> String {
    switch type {
    case NsGestureType.tap: return "tap"
    case NsGestureType.doubleTap: return "doubleTap"
    case NsGestureType.longPress: return "longPress"
    case NsGestureType.pan: return "pan"
    case NsGestureType.pinch: return "pinch"
    case NsGestureType.swipe: return "swipe"
    case NsGestureType.rotation: return "rotation"
    default: return "unknown"
    }
  }

  private func emitGestureJson(
    nodeId: Int32,
    type: Int32,
    state: Int32,
    xPt: Float,
    yPt: Float,
    deltaXPt: Float? = nil,
    deltaYPt: Float? = nil,
    scale: Float? = nil,
    rotationDeg: Float? = nil,
    direction: Int32? = nil
  ) {
    func round2(_ v: Float) -> Double { (Double(v) * 100.0).rounded() / 100.0 }
    var dict: [String: Any] = [
      "type": type,
      "name": Self.gestureName(for: type),
      "state": state,
      "x": round2(xPt),
      "y": round2(yPt),
      "timestamp": Int64(Date().timeIntervalSince1970 * 1000.0),
    ]
    if let dx = deltaXPt { dict["deltaX"] = round2(dx) }
    if let dy = deltaYPt { dict["deltaY"] = round2(dy) }
    if let sc = scale { dict["scale"] = (Double(sc) * 1000.0).rounded() / 1000.0 }
    if let rot = rotationDeg { dict["rotation"] = round2(rot) }
    if let dir = direction { dict["direction"] = dir }
    guard let data = try? JSONSerialization.data(withJSONObject: dict),
          let json = String(data: data, encoding: .utf8) else {
      return
    }
    emitNodeValueEvent(nodeId: nodeId, eventName: "gesture", value: json)
  }

  private func handleGestureWidgetProp(nodeId: Int32, propId: Int32, arg0: Int32, arg1: Int32) {
    guard nodeId > 0, arg0 >= NsGestureType.tap && arg0 <= NsGestureType.rotation else { return }
    let bit: Int32 = 1 << arg0
    switch propId {
    case NsGestureProp.enableRecognizer:
      let state = gestureStates[nodeId] ?? {
        let s = NodeGestureState(nodeId: nodeId)
        s.emitGesture = { [weak self] type, st, x, y, dx, dy, sc, rot, dir in
          self?.emitGestureJson(
            nodeId: nodeId,
            type: type,
            state: st,
            xPt: x,
            yPt: y,
            deltaXPt: dx,
            deltaYPt: dy,
            scale: sc,
            rotationDeg: rot,
            direction: dir
          )
        }
        gestureStates[nodeId] = s
        return s
      }()
      state.enabledMask |= bit
      if arg0 == NsGestureType.swipe && arg1 != 0 {
        state.swipeDirectionMask = arg1
      }
      #if canImport(UIKit)
      if let view = getNativeView(nodeId) {
        syncGestureRecognizers(for: state, on: view)
      }
      #endif
    case NsGestureProp.disableRecognizer:
      guard let state = gestureStates[nodeId] else { return }
      state.enabledMask &= ~bit
      if state.enabledMask == 0 {
        #if canImport(UIKit)
        state.detachAll()
        #endif
        gestureStates.removeValue(forKey: nodeId)
      } else {
        #if canImport(UIKit)
        if let view = getNativeView(nodeId) {
          syncGestureRecognizers(for: state, on: view)
        }
        #endif
      }
    default:
      break
    }
  }

  #if canImport(UIKit)
  private func syncGestureRecognizers(for state: NodeGestureState, on view: UIView) {
    if state.attachedView !== view {
      state.detachAll()
      state.attachedView = view
    }
    let mask = state.enabledMask
    view.isUserInteractionEnabled = mask != 0 || nodeTable.isClickable(state.nodeId)

    let wantDouble = (mask & (1 << NsGestureType.doubleTap)) != 0
    if wantDouble && state.doubleTapRecognizer == nil {
      let r = UITapGestureRecognizer(target: state, action: #selector(NodeGestureState.handleDoubleTap(_:)))
      r.numberOfTapsRequired = 2
      view.addGestureRecognizer(r)
      state.doubleTapRecognizer = r
    } else if !wantDouble, let r = state.doubleTapRecognizer {
      view.removeGestureRecognizer(r)
      state.doubleTapRecognizer = nil
    }

    let wantTap = (mask & (1 << NsGestureType.tap)) != 0
    if wantTap && state.tapRecognizer == nil {
      let r = UITapGestureRecognizer(target: state, action: #selector(NodeGestureState.handleTap(_:)))
      r.numberOfTapsRequired = 1
      if let dbl = state.doubleTapRecognizer {
        r.require(toFail: dbl)
      }
      view.addGestureRecognizer(r)
      state.tapRecognizer = r
    } else if wantTap, let tap = state.tapRecognizer, let dbl = state.doubleTapRecognizer {
      tap.require(toFail: dbl)
    } else if !wantTap, let r = state.tapRecognizer {
      view.removeGestureRecognizer(r)
      state.tapRecognizer = nil
    }

    let wantLong = (mask & (1 << NsGestureType.longPress)) != 0
    if wantLong && state.longPressRecognizer == nil {
      let r = UILongPressGestureRecognizer(target: state, action: #selector(NodeGestureState.handleLongPress(_:)))
      view.addGestureRecognizer(r)
      state.longPressRecognizer = r
    } else if !wantLong, let r = state.longPressRecognizer {
      view.removeGestureRecognizer(r)
      state.longPressRecognizer = nil
    }

    let wantPan = (mask & (1 << NsGestureType.pan)) != 0
    if wantPan && state.panRecognizer == nil {
      let r = UIPanGestureRecognizer(target: state, action: #selector(NodeGestureState.handlePan(_:)))
      view.addGestureRecognizer(r)
      state.panRecognizer = r
    } else if !wantPan, let r = state.panRecognizer {
      view.removeGestureRecognizer(r)
      state.panRecognizer = nil
    }

    let wantPinch = (mask & (1 << NsGestureType.pinch)) != 0
    if wantPinch && state.pinchRecognizer == nil {
      let r = UIPinchGestureRecognizer(target: state, action: #selector(NodeGestureState.handlePinch(_:)))
      view.addGestureRecognizer(r)
      state.pinchRecognizer = r
    } else if !wantPinch, let r = state.pinchRecognizer {
      view.removeGestureRecognizer(r)
      state.pinchRecognizer = nil
    }

    let wantRot = (mask & (1 << NsGestureType.rotation)) != 0
    if wantRot && state.rotationRecognizer == nil {
      let r = UIRotationGestureRecognizer(target: state, action: #selector(NodeGestureState.handleRotation(_:)))
      view.addGestureRecognizer(r)
      state.rotationRecognizer = r
    } else if !wantRot, let r = state.rotationRecognizer {
      view.removeGestureRecognizer(r)
      state.rotationRecognizer = nil
    }

    for r in state.swipeRecognizers {
      view.removeGestureRecognizer(r)
    }
    state.swipeRecognizers.removeAll()
    if (mask & (1 << NsGestureType.swipe)) != 0 {
      let dirs: [(Int32, UISwipeGestureRecognizer.Direction)] = [
        (NsSwipeDirection.right, .right),
        (NsSwipeDirection.left, .left),
        (NsSwipeDirection.up, .up),
        (NsSwipeDirection.down, .down),
      ]
      for (bit, uiDir) in dirs where (state.swipeDirectionMask & bit) != 0 {
        let r = UISwipeGestureRecognizer(target: state, action: #selector(NodeGestureState.handleSwipe(_:)))
        r.direction = uiDir
        view.addGestureRecognizer(r)
        state.swipeRecognizers.append(r)
      }
    }
  }
  #endif

  public func onWidgetProp(_ opcode: Int32, nodeId: Int32, propId: Int32, arg0: Int32, arg1: Int32) {
    let words: [Int32] = [NsBatchOp.widgetProp, opcode, nodeId, propId, arg0, arg1]
    words.withUnsafeBufferPointer { ptr in
      executeBatchWithOps(ptr.baseAddress, opCount: 1, slab: nil, slabLen: 0, isUiRoot: false)
    }
  }

  public func onWidgetStringPropStr(_ opcode: Int32, nodeId: Int32, propId: Int32, value: String) {
    let bytes = Array(value.utf8)
    let words: [Int32] = [NsBatchOp.widgetStr, opcode, nodeId, propId, 0, Int32(bytes.count)]
    words.withUnsafeBufferPointer { wPtr in
      bytes.withUnsafeBufferPointer { bPtr in
        executeBatchWithOps(wPtr.baseAddress, opCount: 1, slab: bPtr.baseAddress, slabLen: Int32(bytes.count), isUiRoot: false)
      }
    }
  }

  public func layoutGetRect(nodeId: Int32, outRect: UnsafeMutablePointer<Float>) -> Bool {
    let bid = nodeTable.backendId(for: nodeId)
    guard bid > 0 else { return false }
    let slot = Int(bid)
    if let direct = directRectBackends[slot] {
      return direct.writeRectPt(nodeId: nodeId, outRect: outRect)
    }
    if let rect = layoutBackends[slot]?.getRect(nodeId: nodeId) {
      outRect[0] = rect.x
      outRect[1] = rect.y
      outRect[2] = rect.width
      outRect[3] = rect.height
      return true
    }
    #if canImport(UIKit)
    if let view = getNativeView(nodeId) {
      let f = view.frame
      outRect[0] = Float(f.origin.x)
      outRect[1] = Float(f.origin.y)
      outRect[2] = Float(f.size.width)
      outRect[3] = Float(f.size.height)
      return true
    }
    #endif
    return false
  }

  public func isLayoutValid(_ nodeId: Int32) -> Bool {
    #if canImport(UIKit)
    guard let view = getNativeView(nodeId) else { return false }
    return view.bounds.width > 0 && view.bounds.height > 0
    #else
    return getNativeView(nodeId) != nil
    #endif
  }

  public func requestNodeLayout(_ nodeId: Int32) {
    #if canImport(UIKit)
    getNativeView(nodeId)?.setNeedsLayout()
    #endif
  }

  public func syncNodeLayoutParams(_ nodeId: Int32) {
    let bid = nodeTable.backendId(for: nodeId)
    if bid > 0 {
      backends[Int(bid)]?.onNodeAttachedToExternalParent(nodeId: nodeId)
    }
  }

  // MARK: - Lazy VoiceOver Accessibility (0x64 / 0x65)

  private func ensureVoiceOverObserver() {
    #if canImport(UIKit)
    lock.lock()
    if voiceOverObserverInstalled {
      lock.unlock()
      return
    }
    voiceOverObserverInstalled = true
    voiceOverEnabled = UIAccessibility.isVoiceOverRunning
    lock.unlock()

    NotificationCenter.default.addObserver(
      self,
      selector: #selector(handleVoiceOverStatusChanged),
      name: UIAccessibility.voiceOverStatusDidChangeNotification,
      object: nil
    )
    #endif
  }

  @objc private func handleVoiceOverStatusChanged() {
    #if canImport(UIKit)
    let enabled = UIAccessibility.isVoiceOverRunning
    setVoiceOverEnabledInternal(enabled)
    #endif
  }

  public func setVoiceOverEnabledForTest(_ enabled: Bool) {
    setVoiceOverEnabledInternal(enabled)
  }

  private func setVoiceOverEnabledInternal(_ enabled: Bool) {
    guard voiceOverEnabled != enabled else { return }
    voiceOverEnabled = enabled
    lock.lock()
    let active = activeBackends
    lock.unlock()
    runOnMainSync {
      for backend in active {
        backend.onVoiceOverChanged(enabled: enabled)
      }
      if enabled {
        #if canImport(UIKit)
        for nid in self.nodeTable.allA11yNodeIds() {
          if let view = self.getNativeView(nid), let rec = self.nodeTable.a11yRecord(for: nid) {
            self.applyA11yRecord(rec, to: view)
          }
        }
        #endif
      }
    }
  }

  private func applyA11yI32(nodeId: Int32, backendId: Int32, propId: Int32, value: Int32) {
    let rec = nodeTable.getOrCreateA11yRecord(for: nodeId)
    switch propId {
    case NsA11yProp.enabled:
      rec.enabled = (value != 0)
    case NsA11yProp.hidden:
      rec.hidden = (value != 0)
    case NsA11yProp.role:
      rec.role = value
    case NsA11yProp.state:
      rec.state = value
    case NsA11yProp.liveRegion:
      rec.liveRegion = value
    case NsA11yProp.heading:
      rec.heading = (value != 0)
    default:
      return
    }
    #if canImport(UIKit)
    if let view = getNativeView(nodeId) {
      applyA11yRecord(rec, to: view)
    }
    #endif
  }

  private func applyA11yStr(nodeId: Int32, backendId: Int32, propId: Int32, value: String) {
    let rec = nodeTable.getOrCreateA11yRecord(for: nodeId)
    let nonEmpty = value.isEmpty ? nil : value
    switch propId {
    case NsA11yProp.label:
      rec.label = nonEmpty
      backends[Int(backendId)]?.onNodeA11yLabelChanged(nodeId: nodeId, label: nonEmpty)
    case NsA11yProp.hint:
      rec.hint = nonEmpty
    case NsA11yProp.value:
      rec.value = nonEmpty
    case NsA11yProp.identifier:
      rec.identifier = nonEmpty
    default:
      return
    }
    #if canImport(UIKit)
    if let view = getNativeView(nodeId) {
      applyA11yRecord(rec, to: view)
    }
    #endif
  }

  #if canImport(UIKit)
  private func applyA11yRecord(_ rec: NsIosA11yRecord, to view: UIView) {
    if let enabled = rec.enabled {
      view.isAccessibilityElement = enabled && !rec.hidden
    }
    view.accessibilityElementsHidden = rec.hidden
    view.accessibilityLabel = rec.label
    view.accessibilityHint = rec.hint
    view.accessibilityValue = rec.value
    view.accessibilityIdentifier = rec.identifier

    var traits: UIAccessibilityTraits = .none
    switch rec.role {
    case NsA11yRole.button, NsA11yRole.imageButton, NsA11yRole.checkbox, NsA11yRole.switchControl, NsA11yRole.radioButton, NsA11yRole.tab:
      traits.insert(.button)
    case NsA11yRole.link:
      traits.insert(.link)
    case NsA11yRole.header:
      traits.insert(.header)
    case NsA11yRole.image:
      traits.insert(.image)
    case NsA11yRole.search:
      traits.insert(.searchField)
    case NsA11yRole.staticText, NsA11yRole.summary:
      traits.insert(.staticText)
    case NsA11yRole.adjustable, NsA11yRole.spinButton:
      traits.insert(.adjustable)
    case NsA11yRole.playsSound:
      traits.insert(.playsSound)
    case NsA11yRole.keyboardKey:
      traits.insert(.keyboardKey)
    default:
      break
    }
    if rec.heading {
      traits.insert(.header)
    }
    switch rec.state {
    case NsA11yState.selected, NsA11yState.checked:
      traits.insert(.selected)
    case NsA11yState.disabled:
      traits.insert(.notEnabled)
    default:
      break
    }
    if rec.liveRegion != NsA11yLiveRegion.none {
      traits.insert(.updatesFrequently)
    }
    view.accessibilityTraits = traits
  }
  #endif

  // MARK: - Native UIAlertController Dialogs

  private func makeOneShotDelivery(_ callback: NsIosDialogCallback) -> (String) -> Void {
    let deliveryLock = NSLock()
    var delivered = false
    return { payload in
      deliveryLock.lock()
      let shouldFire = !delivered
      if shouldFire { delivered = true }
      deliveryLock.unlock()
      if shouldFire {
        callback.onResult(payload)
      }
    }
  }

  #if canImport(UIKit)
  private func topPresentingViewController() -> UIViewController? {
    var current = hostViewControllerRef
    while let presented = current?.presentedViewController {
      current = presented
    }
    return current
  }
  #endif

  public func showAlert(
    title: String,
    message: String,
    okButtonText: String,
    callback: NsIosDialogCallback
  ) {
    let deliver = makeOneShotDelivery(callback)
    #if canImport(UIKit)
    DispatchQueue.main.async { [weak self] in
      guard let presenter = self?.topPresentingViewController() else {
        deliver("ok")
        return
      }
      let alert = UIAlertController(
        title: title.isEmpty ? nil : title,
        message: message.isEmpty ? nil : message,
        preferredStyle: .alert
      )
      alert.addAction(UIAlertAction(title: okButtonText.isEmpty ? "OK" : okButtonText, style: .default) { _ in
        deliver("ok")
      })
      presenter.present(alert, animated: true)
    }
    #else
    deliver("ok")
    #endif
  }

  public func showConfirm(
    title: String,
    message: String,
    okButtonText: String,
    cancelButtonText: String,
    callback: NsIosDialogCallback
  ) {
    let deliver = makeOneShotDelivery(callback)
    #if canImport(UIKit)
    DispatchQueue.main.async { [weak self] in
      guard let presenter = self?.topPresentingViewController() else {
        deliver("false")
        return
      }
      let alert = UIAlertController(
        title: title.isEmpty ? nil : title,
        message: message.isEmpty ? nil : message,
        preferredStyle: .alert
      )
      alert.addAction(UIAlertAction(title: cancelButtonText.isEmpty ? "Cancel" : cancelButtonText, style: .cancel) { _ in
        deliver("false")
      })
      alert.addAction(UIAlertAction(title: okButtonText.isEmpty ? "OK" : okButtonText, style: .default) { _ in
        deliver("true")
      })
      presenter.present(alert, animated: true)
    }
    #else
    deliver("false")
    #endif
  }

  public func showPrompt(
    title: String,
    message: String,
    defaultText: String,
    okButtonText: String,
    cancelButtonText: String,
    callback: NsIosDialogCallback
  ) {
    let deliver = makeOneShotDelivery(callback)
    #if canImport(UIKit)
    DispatchQueue.main.async { [weak self] in
      guard let presenter = self?.topPresentingViewController() else {
        deliver("0:")
        return
      }
      let alert = UIAlertController(
        title: title.isEmpty ? nil : title,
        message: message.isEmpty ? nil : message,
        preferredStyle: .alert
      )
      alert.addTextField { field in
        field.text = defaultText
      }
      alert.addAction(UIAlertAction(title: cancelButtonText.isEmpty ? "Cancel" : cancelButtonText, style: .cancel) { _ in
        deliver("0:")
      })
      alert.addAction(UIAlertAction(title: okButtonText.isEmpty ? "OK" : okButtonText, style: .default) { _ in
        let text = alert.textFields?.first?.text ?? ""
        deliver("1:\(text)")
      })
      presenter.present(alert, animated: true)
    }
    #else
    deliver("0:")
    #endif
  }

  public func showAction(
    title: String,
    message: String,
    cancelButtonText: String,
    actionsEncoded: String,
    callback: NsIosDialogCallback
  ) {
    let deliver = makeOneShotDelivery(callback)
    let cancelText = cancelButtonText.isEmpty ? "Cancel" : cancelButtonText
    #if canImport(UIKit)
    DispatchQueue.main.async { [weak self] in
      guard let presenter = self?.topPresentingViewController() else {
        deliver(cancelText)
        return
      }
      let sheet = UIAlertController(
        title: title.isEmpty ? nil : title,
        message: message.isEmpty ? nil : message,
        preferredStyle: .actionSheet
      )
      let items = actionsEncoded.isEmpty ? [] : actionsEncoded.split(separator: "\u{001F}", omittingEmptySubsequences: false).map(String.init)
      for item in items {
        sheet.addAction(UIAlertAction(title: item, style: .default) { _ in
          deliver(item)
        })
      }
      sheet.addAction(UIAlertAction(title: cancelText, style: .cancel) { _ in
        deliver(cancelText)
      })
      if let popover = sheet.popoverPresentationController {
        popover.sourceView = presenter.view
        popover.sourceRect = CGRect(x: presenter.view.bounds.midX, y: presenter.view.bounds.midY, width: 0, height: 0)
        popover.permittedArrowDirections = []
      }
      presenter.present(sheet, animated: true)
    }
    #else
    deliver(cancelText)
    #endif
  }

  // MARK: - Diagnostics, Verification & Reset

  public func verifyRenderedTree() -> Bool {
    guard !nodeTable.isEmpty else { return false }
    var hasView = false
    var hasText = false
    var anyImage = false
    var hasImage = false
    lock.lock()
    let active = activeBackends
    let inspectables = inspectableBackends
    lock.unlock()
    for backend in active where backend.getNodeCount() > 0 {
      guard let inspectable = inspectables[Int(backend.backendId)] else { continue }
      let res = inspectable.verifyRenderedNodes()
      if !res.valid { return false }
      if res.hasView { hasView = true }
      if res.hasText { hasText = true }
      if res.anyImage { anyImage = true }
      if res.hasImage { hasImage = true }
    }
    return hasView && hasText && (!anyImage || hasImage)
  }

  public func snapshotStateJson() -> String {
    lock.lock()
    let active = activeBackends
    let inspectables = inspectableBackends
    lock.unlock()

    var snapshots: [NsNodeSnapshot] = []
    snapshots.reserveCapacity(nodeTable.count)
    for backend in active {
      inspectables[Int(backend.backendId)]?.collectNodeSnapshots(into: &snapshots)
    }
    snapshots.sort { $0.nodeId < $1.nodeId }

    func finiteFloat(_ v: Float) -> Float { v.isFinite ? v : 0 }

    var nodesJson: [[String: Any]] = []
    nodesJson.reserveCapacity(snapshots.count)
    for snap in snapshots {
      var entry: [String: Any] = [
        "id": snap.nodeId,
        "backend": snap.backendName,
        "opcode": String(format: "0x%X", snap.widgetOpcode),
        "viewClass": String(describing: type(of: snap.view)),
        "rect": [
          "x": finiteFloat(snap.rect.x),
          "y": finiteFloat(snap.rect.y),
          "width": finiteFloat(snap.rect.width),
          "height": finiteFloat(snap.rect.height),
        ],
      ]
      #if canImport(UIKit)
      let f = snap.view.frame
      entry["iosFrame"] = [
        "x": f.origin.x.isFinite ? f.origin.x : 0,
        "y": f.origin.y.isFinite ? f.origin.y : 0,
        "width": f.size.width.isFinite ? f.size.width : 0,
        "height": f.size.height.isFinite ? f.size.height : 0,
      ]
      #endif
      if let extra = snap.extraJson,
         !extra.isEmpty,
         let extraData = "{\(extra)}".data(using: .utf8),
         let extraDict = try? JSONSerialization.jsonObject(with: extraData) as? [String: Any] {
        for (k, v) in extraDict {
          entry[k] = v
        }
      }
      if let text = snap.text { entry["text"] = text }
      if let src = snap.src { entry["src"] = src }
      if let a11y = nodeTable.a11yRecord(for: snap.nodeId) {
        var a11yDict: [String: Any] = [
          "role": a11y.role,
          "state": a11y.state,
          "hidden": a11y.hidden,
        ]
        if let label = a11y.label { a11yDict["label"] = label }
        if let hint = a11y.hint { a11yDict["hint"] = hint }
        if let value = a11y.value { a11yDict["value"] = value }
        if let identifier = a11y.identifier { a11yDict["id"] = identifier }
        entry["a11y"] = a11yDict
      }
      nodesJson.append(entry)
    }

    let root: [String: Any] = [
      "rootNodeId": rootNodeId,
      "defaultBackendId": defaultBackendId,
      "backends": getRegisteredBackendNames(),
      "scale": finiteFloat(scale),
      "viewportWidthPt": finiteFloat(viewportWidthPt),
      "viewportHeightPt": finiteFloat(viewportHeightPt),
      "voiceOverEnabled": voiceOverEnabled,
      "a11yRecordCount": nodeTable.a11yRecordCount,
      "fragmentBackStackCount": getFragmentBackStackCount(),
      "activeAnimationCount": animationEngine.activeCount,
      "nodeCount": snapshots.count,
      "nodes": nodesJson,
    ]
    guard let data = try? JSONSerialization.data(withJSONObject: root, options: [.sortedKeys]),
          let json = String(data: data, encoding: .utf8) else {
      return "{}"
    }
    return json
  }

  public func emitVerificationLog() {
    emitVerificationLog(Self.verifyTag)
  }

  public func emitVerificationLog(_ tag: String) {
    let ok = verifyRenderedTree()
    let snapshot = snapshotStateJson()
    logLine(tag, "[\(tag)] SNAPSHOT \(snapshot)")
    logLine(tag, ok ? "[\(tag)] PASS native_render_tree nodes=\(nodeTable.count)" : "[\(tag)] FAIL native_render_tree nodes=\(nodeTable.count)")
  }

  public func reset() {
    runOnMainSync {
      let live = self.nodeTable.allLiveNodes()
      for entry in live {
        let slot = Int(entry.backendId)
        if slot > 0 && slot < NsBackendIds.maxBackends {
          self.backends[slot]?.destroyView(nodeId: entry.nodeId)
        }
      }
      self.nodeTable.reset()
      self.dynamicBackend.reset()
      self.animationEngine.reset()
      for (_, gs) in self.gestureStates {
        #if canImport(UIKit)
        gs.detachAll()
        #endif
      }
      self.gestureStates.removeAll()
      self.subtreeRootNodes.removeAll()
      self.lock.lock()
      self.hostedViews.removeAll()
      self.nextHostedViewHandle = 1
      self.lock.unlock()
      self.rootNodeId = 0
      #if canImport(UIKit)
      if let container = self.rootContainerView {
        for sub in container.subviews {
          sub.removeFromSuperview()
        }
      }
      #endif
    }
  }

  private func logLine(_ tag: String, _ message: String) {
    #if canImport(os)
    os_log("%{public}@: %{public}@", tag as NSString, message as NSString)
    #else
    print("\(tag): \(message)")
    #endif
  }

  private func runOnMainSync(_ block: () -> Void) {
    if Thread.isMainThread {
      block()
    } else {
      DispatchQueue.main.sync(execute: block)
    }
  }
}
