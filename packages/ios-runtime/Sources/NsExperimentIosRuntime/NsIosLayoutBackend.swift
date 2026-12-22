import Foundation
#if canImport(UIKit)
import UIKit
#endif

/// Computed layout rectangle matching `ns_rect_t` in `native/kernel/include/ns_kernel.h`.
public struct NsRect: Equatable {
  public var x: Float
  public var y: Float
  public var width: Float
  public var height: Float

  public init(x: Float = 0, y: Float = 0, width: Float = 0, height: Float = 0) {
    self.x = x
    self.y = y
    self.width = width
    self.height = height
  }
}

/// Diagnostic snapshot entry contributed by a backend for `snapshotStateJson()` and verification logs.
public struct NsNodeSnapshot {
  public let nodeId: Int32
  public let backendName: String
  public let widgetOpcode: UInt8
  public let view: NsPlatformView
  public let rect: NsRect
  public let text: String?
  public let src: String?
  public let extraJson: String?
  public let extraLogInfo: String?

  public init(
    nodeId: Int32,
    backendName: String,
    widgetOpcode: UInt8,
    view: NsPlatformView,
    rect: NsRect,
    text: String? = nil,
    src: String? = nil,
    extraJson: String? = nil,
    extraLogInfo: String? = nil
  ) {
    self.nodeId = nodeId
    self.backendName = backendName
    self.widgetOpcode = widgetOpcode
    self.view = view
    self.rect = rect
    self.text = text
    self.src = src
    self.extraJson = extraJson
    self.extraLogInfo = extraLogInfo
  }
}

/// Aggregated tree verification flags reported by a backend for `verifyRenderedTree()`.
public struct NsBackendVerifyResult: Equatable {
  public var valid: Bool
  public var hasView: Bool
  public var hasText: Bool
  public var anyImage: Bool
  public var hasImage: Bool

  public init(
    valid: Bool = true,
    hasView: Bool = false,
    hasText: Bool = false,
    anyImage: Bool = false,
    hasImage: Bool = false
  ) {
    self.valid = valid
    self.hasView = hasView
    self.hasText = hasText
    self.anyImage = anyImage
    self.hasImage = hasImage
  }
}

/// Narrow host services injected into every registered backend (Dependency Inversion).
/// Backends depend only on this protocol, never on concrete runtime internals.
public protocol NsIosBackendHost: AnyObject {
  var scale: Float { get }
  var viewportWidthPt: Float { get }
  var viewportHeightPt: Float { get }
  #if canImport(UIKit)
  var hostViewController: UIViewController? { get }
  #endif
  func takeHostedView(handle: Int32) -> NsPlatformView?
  func emitNodeEvent(nodeId: Int32, eventName: String)
  func emitNodeValueEvent(nodeId: Int32, eventName: String, value: String)
  var isVoiceOverEnabled: Bool { get }
  func isNodeClickable(nodeId: Int32) -> Bool
  func applyAccessibilityIfNeeded(nodeId: Int32, view: NsPlatformView)
  func onNodeViewReplaced(nodeId: Int32, newView: NsPlatformView)
  func onRootViewReady(nodeId: Int32)
}

/// Core node lifecycle & cross-backend parenting contract (Interface Segregation).
public protocol NsIosNodeBackend: AnyObject {
  var backendId: Int32 { get }
  var backendName: String { get }
  var defaultPriority: Int { get }

  func initialize(host: NsIosBackendHost)
  func createView(nodeId: Int32, widgetOpcode: UInt8, flags: Int32, inBatch: Bool) -> NsPlatformView?
  func destroyView(nodeId: Int32)
  func attachChild(parentId: Int32, childId: Int32, index: Int32)
  func detachChild(parentId: Int32, childId: Int32)
  func attachExternalChild(parentId: Int32, childView: NsPlatformView, index: Int32)
  func detachExternalChild(parentId: Int32, childView: NsPlatformView)
  func onNodeAttachedToExternalParent(nodeId: Int32)
  func getNativeView(nodeId: Int32) -> NsPlatformView?
  func getNodeCount() -> Int
  func onBatchBegin()
  func onBatchEnd(isUiRoot: Bool, rootNodeId: Int32)
  #if canImport(UIKit)
  func onViewControllerAttached(_ viewController: UIViewController)
  #endif
  func onViewportChanged(widthPt: Float, heightPt: Float, scale: Float)
  func onVoiceOverChanged(enabled: Bool)
  func onNodeClickableChanged(nodeId: Int32, clickable: Bool)
  func onNodeA11yLabelChanged(nodeId: Int32, label: String?)
}

public extension NsIosNodeBackend {
  var defaultPriority: Int { 50 }
  func onNodeAttachedToExternalParent(nodeId: Int32) {}
  func onBatchBegin() {}
  func onBatchEnd(isUiRoot: Bool, rootNodeId: Int32) {}
  #if canImport(UIKit)
  func onViewControllerAttached(_ viewController: UIViewController) {}
  #endif
  func onViewportChanged(widthPt: Float, heightPt: Float, scale: Float) {}
  func onVoiceOverChanged(enabled: Bool) {}
  func onNodeClickableChanged(nodeId: Int32, clickable: Bool) {}
  func onNodeA11yLabelChanged(nodeId: Int32, label: String?) {}
}

/// Optional capability for handling host opcodes (`0x60..0x9F`).
public protocol NsIosHostStylingBackend: AnyObject {
  func dispatchHostOp(
    opcode: UInt8,
    propId: Int32,
    nodeId: Int32,
    arg0: Int32,
    arg1: Int32,
    inBatch: Bool
  )
  func dispatchHostOpStr(opcode: UInt8, propId: Int32, nodeId: Int32, value: String)
}

public extension NsIosHostStylingBackend {
  func dispatchHostOpStr(opcode: UInt8, propId: Int32, nodeId: Int32, value: String) {}
}

/// Optional capability for handling widget opcodes (`0xA0..0xFF`).
public protocol NsIosWidgetDispatchBackend: AnyObject {
  func dispatchWidgetProp(
    opcode: UInt8,
    nodeId: Int32,
    propId: Int32,
    arg0: Int32,
    arg1: Int32,
    inBatch: Bool
  )
  func dispatchWidgetStr(
    opcode: UInt8,
    nodeId: Int32,
    propId: Int32,
    value: String,
    inBatch: Bool
  )
}

/// Optional capability for handling layout style & compute opcodes (`0x20..0x5F`, `COMPUTE_LAYOUT`).
public protocol NsIosLayoutEngineBackend: AnyObject {
  func setStyleF32(nodeId: Int32, propId: Int32, value: Float, unit: Int32, inBatch: Bool)
  func setStyleI32(nodeId: Int32, propId: Int32, value: Int32, inBatch: Bool)
  func setStyleEdgesF32(nodeId: Int32, propId: Int32, value: Float, edgeMask: Int32, inBatch: Bool)
  func resetStyle(nodeId: Int32, inBatch: Bool)
  func computeLayout(rootId: Int32, availableWidth: Float, availableHeight: Float)
  func getRect(nodeId: Int32) -> NsRect?
  func applyFrame(nodeId: Int32, x: Float, y: Float, width: Float, height: Float, inBatch: Bool)
}

public extension NsIosLayoutEngineBackend {
  func applyFrame(nodeId: Int32, x: Float, y: Float, width: Float, height: Float, inBatch: Bool) {}
}

/// Optional zero-allocation rect reader capability.
public protocol NsIosDirectRectBackend: AnyObject {
  func writeRectPt(nodeId: Int32, outRect: UnsafeMutablePointer<Float>) -> Bool
}

/// Optional root layout invalidation & dirty tracking capability.
public protocol NsIosRootLayoutBackend: AnyObject {
  func isLayoutDirty() -> Bool
  func markLayoutDirty()
  func onRootNodeAttached(rootNodeId: Int32)
}

public extension NsIosRootLayoutBackend {
  func onRootNodeAttached(rootNodeId: Int32) {}
}

/// Optional diagnostic snapshot & rendered-tree verification capability.
public protocol NsIosInspectableBackend: AnyObject {
  func collectNodeSnapshots(into out: inout [NsNodeSnapshot])
  func verifyRenderedNodes() -> NsBackendVerifyResult
}

public extension NsIosInspectableBackend {
  func collectNodeSnapshots(into out: inout [NsNodeSnapshot]) {}
  func verifyRenderedNodes() -> NsBackendVerifyResult { NsBackendVerifyResult() }
}

/// Umbrella protocol implemented by pluggable iOS layout/view backends.
/// Plugins additionally conform to whichever optional capability protocols they support.
public protocol NsIosLayoutBackend: NsIosNodeBackend, NsIosInspectableBackend {}

/// Pluggable image loading and caching SPI (e.g. `@ns-experiment/image-cache`).
/// Higher `priority` wins when multiple loaders are registered.
public protocol NsIosImageLoader: AnyObject {
  var loaderName: String { get }
  var priority: Int { get }

  #if canImport(UIKit)
  func loadImage(
    into imageView: UIImageView,
    url: String,
    hintWidthPx: Int32,
    hintHeightPx: Int32,
    completion: ((UIImage?, Error?) -> Void)?
  )
  func cancelLoad(for imageView: UIImageView)
  #else
  func loadImage(
    url: String,
    hintWidthPx: Int32,
    hintHeightPx: Int32,
    completion: ((Data?, Error?) -> Void)?
  )
  #endif

  func prefetch(urls: [String])
  func clearCache()
  func statsJson() -> String
}

public extension NsIosImageLoader {
  var priority: Int { 50 }
  func prefetch(urls: [String]) {}
  func clearCache() {}
  func statsJson() -> String { "{}" }

  #if canImport(UIKit)
  func loadImage(into imageView: UIImageView, url: String, hintWidthPx: Int32 = 0, hintHeightPx: Int32 = 0) {
    loadImage(into: imageView, url: url, hintWidthPx: hintWidthPx, hintHeightPx: hintHeightPx, completion: nil)
  }
  #endif
}
