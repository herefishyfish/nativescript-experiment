//
//  NsMasonBatchIOS.swift
//  @ns-experiment/layout-mason-ios
//
//  Thin @objc adapter wrapping MasonKit's `MasonBatchExecutor` (MASON_BATCH_PROTOCOL v1)
//  for iOS, iPadOS, Mac Catalyst, visionOS (UIKit) and macOS (AppKit).
//

import Foundation
import Mason
#if canImport(UIKit)
import UIKit
public typealias NsMasonPlatformView = UIView
#else
import AppKit
public typealias NsMasonPlatformView = NSView
#endif

/// Objective-C / NativeScript runtime adapter over MasonKit's `MasonBatchExecutor`.
///
/// Executes `MASON_BATCH_PROTOCOL v1` (`0x4D424154`, "MBAT") binary command buffers +
/// UTF-8 string blobs in a single JS-to-native crossing on both UIKit and AppKit targets.
@objc(NsMasonBatchIOS)
@objcMembers
public final class NsMasonBatchIOS: NSObject {
  public static let magic: UInt32 = MasonBatchExecutor.magic
  public static let protocolVersion: UInt32 = MasonBatchExecutor.protocolVersion

  /// Default shared adapter bound to `NSCMason.shared`.
  public static let shared = NsMasonBatchIOS()

  public let executor: MasonBatchExecutor

  /// Unified callback invoked for native events gated by `OP_SET_EVENT_MASK`.
  public var onEvent: ((_ nodeId: UInt32, _ eventType: String, _ event: MasonEvent) -> Void)? {
    didSet {
      executor.onEvent = onEvent
    }
  }

  public init(mason: NSCMason = NSCMason.shared) {
    self.executor = MasonBatchExecutor(mason: mason)
    super.init()
  }

  public init(executor: MasonBatchExecutor) {
    self.executor = executor
    super.init()
  }

  /// Executes a `MASON_BATCH_PROTOCOL v1` batch from `Data` buffers.
  /// Returns the number of commands executed (`>= 0`), or a negative error code on failure.
  @discardableResult
  public func exec(_ commands: Data, strings: Data) -> Int32 {
    return executor.execute(commands: commands, strings: strings)
  }

  /// Executes a `MASON_BATCH_PROTOCOL v1` batch directly from raw pointers (zero copy).
  @discardableResult
  public func execRaw(
    _ commandsPtr: UnsafeRawPointer?,
    commandsLength: Int,
    stringsPtr: UnsafeRawPointer?,
    stringsLength: Int
  ) -> Int32 {
    return executor.execute(
      commandsPtr: commandsPtr,
      commandsLength: commandsLength,
      stringsPtr: stringsPtr,
      stringsLength: stringsLength
    )
  }

  /// Returns the platform view (`UIView` on UIKit, `NSView` on AppKit) registered at `nodeId`.
  public func getView(_ nodeId: UInt32) -> NsMasonPlatformView? {
    return executor.view(forNodeId: nodeId)
  }

  /// Returns the underlying `MasonNode` registered at `nodeId`, if present.
  public func getNode(_ nodeId: UInt32) -> MasonNode? {
    return executor.node(forNodeId: nodeId)
  }

  /// Registers an externally created foreign native view at `nodeId`.
  public func registerForeignView(_ nodeId: UInt32, _ view: NsMasonPlatformView) {
    executor.registerForeignView(view, forNodeId: nodeId)
  }

  /// Returns the latest laid-out frame (in points) for `nodeId`, or `.zero` if absent.
  public func getRect(_ nodeId: UInt32) -> CGRect {
    return executor.getRect(forNodeId: nodeId)
  }

  /// Writes `[x, y, width, height]` (in points) into `out` and returns `true` if `nodeId` exists.
  public func getRectValues(_ nodeId: UInt32, out: UnsafeMutablePointer<Float>) -> Bool {
    return executor.getRectValues(forNodeId: nodeId, out: out)
  }

  /// Configures the app root folder used for resolving `~/` asset URLs.
  public func setAppFolder(_ path: String?) {
    NSCMason.appFolder = path
  }

  /// Updates the display scale factor on the backing `NSCMason` instance.
  public func setDeviceScale(_ scale: Float) {
    if scale > 0 && scale.isFinite {
      executor.mason.setDeviceScale(scale)
    }
  }

  /// Detaches all registered event listeners and clears the node table.
  public func clear() {
    executor.clear()
  }

  // MARK: - Static convenience entry points backed by `shared`

  @discardableResult
  public static func exec(_ commands: Data, strings: Data) -> Int32 {
    return shared.exec(commands, strings: strings)
  }

  public static func getView(_ nodeId: UInt32) -> NsMasonPlatformView? {
    return shared.getView(nodeId)
  }

  public static func registerForeignView(_ nodeId: UInt32, _ view: NsMasonPlatformView) {
    shared.registerForeignView(nodeId, view)
  }

  public static func getRect(_ nodeId: UInt32) -> CGRect {
    return shared.getRect(nodeId)
  }

  public static func clear() {
    shared.clear()
  }
}
