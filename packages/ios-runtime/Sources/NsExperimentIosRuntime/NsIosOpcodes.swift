import Foundation
#if canImport(UIKit)
import UIKit
public typealias NsPlatformView = UIView
#else
public typealias NsPlatformView = AnyObject
#endif

/// Canonical backend IDs carried in `CREATE_NODE` `flags & 0xFF`.
/// Must match `NsBackendIds` in `NsLayoutBackend.kt` and `LayoutBackendId` in `packages/kernel/src/abi.ts`.
public enum NsBackendIds {
  public static let backendDefault: Int32 = 0
  public static let backendStandard: Int32 = 1
  public static let backendLegacy: Int32 = backendStandard
  public static let backendMason: Int32 = 2
  public static let backendYoga: Int32 = 3
  public static let backendDynamic: Int32 = 15
  public static let backendCustomMin: Int32 = 16
  public static let maxBackends: Int = 256
}

/// Packed 24-byte (6 x Int32) batch opcodes matching `native/ios-bridge/include/NsIosBridge.h`.
public enum NsBatchOp {
  public static let createView: Int32 = 1
  public static let destroyView: Int32 = 2
  public static let attachChild: Int32 = 3
  public static let detachChild: Int32 = 4
  public static let hostOp: Int32 = 5
  public static let hostOpSlab: Int32 = 6
  public static let widgetProp: Int32 = 7
  public static let widgetStr: Int32 = 8
  public static let layoutF32: Int32 = 9
  public static let layoutI32: Int32 = 10
  public static let layoutEdgesF32: Int32 = 11
  public static let layoutReset: Int32 = 12
  public static let layoutCompute: Int32 = 13
  public static let setRoot: Int32 = 14
  public static let createDynamic: Int32 = 15

  public static let wordsPerOp: Int = 6
  public static let bytesPerOp: Int = 24
}

/// Kernel and layout opcodes matching `native/kernel/include/ns_kernel.h`.
public enum NsKernelOpcode {
  public static let noop: UInt8 = 0x00
  public static let createNode: UInt8 = 0x01
  public static let destroyNode: UInt8 = 0x02
  public static let appendChild: UInt8 = 0x03
  public static let insertBefore: UInt8 = 0x04
  public static let removeChild: UInt8 = 0x05
  public static let setRoot: UInt8 = 0x06
  public static let markDirty: UInt8 = 0x07
  public static let computeLayout: UInt8 = 0x08
  public static let createDynamic: UInt8 = 0x09

  public static let layoutSetF32: UInt8 = 0x20
  public static let layoutSetI32: UInt8 = 0x21
  public static let layoutSetEdgesF32: UInt8 = 0x22
  public static let layoutResetStyle: UInt8 = 0x23
}

/// Host opcodes (`0x60..0x69`) matching `native/kernel/include/ns_kernel.h`.
public enum NsHostOpcode {
  public static let setBgColor: UInt8 = 0x60
  public static let setOpacity: UInt8 = 0x61
  public static let setVisibility: UInt8 = 0x62
  public static let setClip: UInt8 = 0x63
  public static let setA11yI32: UInt8 = 0x64
  public static let setA11yStr: UInt8 = 0x65
  public static let adoptView: UInt8 = 0x66
  public static let setTransform: UInt8 = 0x67
  public static let animSubmit: UInt8 = 0x68
  public static let animControl: UInt8 = 0x69
}

/// Canonical `"NSA1"` binary animation protocol constants matching `native/kernel/include/ns_kernel.h`.
public enum NsAnimProtocol {
  public static let magic: Int32 = 0x4E534131 // "NSA1"
  public static let version: Int32 = 1
  public static let headerBytes: Int = 64
  public static let trackHeaderBytes: Int = 8
  public static let stopBytes: Int = 16

  // ns_transform_prop_t (OP_HOST_SET_TRANSFORM = 0x67)
  public static let transformTranslateX: Int32 = 1
  public static let transformTranslateY: Int32 = 2
  public static let transformScaleX: Int32 = 3
  public static let transformScaleY: Int32 = 4
  public static let transformRotate: Int32 = 5
  public static let transformRotateX: Int32 = 6
  public static let transformRotateY: Int32 = 7
  public static let transformOriginX: Int32 = 8
  public static let transformOriginY: Int32 = 9
  public static let transformReset: Int32 = 10

  // ns_anim_kind_t
  public static let kindTiming: Int32 = 1
  public static let kindSpring: Int32 = 2
  public static let kindKeyframes: Int32 = 3
  public static let kindSharedElement: Int32 = 4

  // ns_anim_control_t (OP_HOST_ANIM_CONTROL = 0x69)
  public static let ctrlCancel: Int32 = 1
  public static let ctrlPause: Int32 = 2
  public static let ctrlResume: Int32 = 3
  public static let ctrlFinish: Int32 = 4
  public static let ctrlSeek: Int32 = 5
  public static let ctrlCancelNode: Int32 = 6
  public static let ctrlSetPlaybackRate: Int32 = 7

  // ns_anim_track_prop_t
  public static let propTranslateX: Int32 = 1
  public static let propTranslateY: Int32 = 2
  public static let propScaleX: Int32 = 3
  public static let propScaleY: Int32 = 4
  public static let propRotate: Int32 = 5
  public static let propRotateX: Int32 = 6
  public static let propRotateY: Int32 = 7
  public static let propOpacity: Int32 = 8
  public static let propBackgroundColor: Int32 = 9
  public static let propWidth: Int32 = 10
  public static let propHeight: Int32 = 11
  public static let propBorderRadius: Int32 = 12
  public static let propElevation: Int32 = 13

  // ns_anim_curve_kind_t
  public static let curveLinear: Int32 = 0
  public static let curveEase: Int32 = 1
  public static let curveEaseIn: Int32 = 2
  public static let curveEaseOut: Int32 = 3
  public static let curveEaseInOut: Int32 = 4
  public static let curveCubicBezier: Int32 = 5
  public static let curveSpring: Int32 = 6
  public static let curveSteps: Int32 = 7

  // ns_anim_flag_t
  public static let flagFillForwards: Int32 = 0x01
  public static let flagFillBackwards: Int32 = 0x02
  public static let flagDirectionReverse: Int32 = 0x04
  public static let flagDirectionAlternate: Int32 = 0x08
  public static let flagCommitOnCancel: Int32 = 0x10
  public static let flagInterruptExisting: Int32 = 0x20

  public static let stopFlagFromCurrent: Int32 = 0x01
  public static let segCurveInherit: Int32 = -1
  public static let defaultSpringRest: Float = 0.001
}

/// Gesture widget property IDs (`OP_WIDGET_GESTURES = 0xA8`) matching `packages/widget-gestures/src/index.ts`.
public enum NsGestureProp {
  public static let enableRecognizer: Int32 = 1
  public static let disableRecognizer: Int32 = 2
}

/// Gesture recognizer type IDs matching `GestureType` in `packages/widget-gestures/src/index.ts`.
public enum NsGestureType {
  public static let tap: Int32 = 1
  public static let doubleTap: Int32 = 2
  public static let longPress: Int32 = 3
  public static let pan: Int32 = 4
  public static let pinch: Int32 = 5
  public static let swipe: Int32 = 6
  public static let rotation: Int32 = 7
}

/// Gesture state values matching `GestureState` in `packages/widget-gestures/src/index.ts`.
public enum NsGestureState {
  public static let began: Int32 = 0
  public static let changed: Int32 = 1
  public static let ended: Int32 = 2
  public static let cancelled: Int32 = 3
}

/// Swipe direction bitmask matching `SwipeDirection` in `packages/widget-gestures/src/index.ts`.
public enum NsSwipeDirection {
  public static let right: Int32 = 1 << 0
  public static let left: Int32 = 1 << 1
  public static let up: Int32 = 1 << 2
  public static let down: Int32 = 1 << 3
  public static let all: Int32 = right | left | up | down
}

/// Accessibility property IDs matching `ns_a11y_prop_t`.
public enum NsA11yProp {
  public static let enabled: Int32 = 1
  public static let hidden: Int32 = 2
  public static let role: Int32 = 3
  public static let state: Int32 = 4
  public static let liveRegion: Int32 = 5
  public static let heading: Int32 = 6

  public static let label: Int32 = 10
  public static let hint: Int32 = 11
  public static let value: Int32 = 12
  public static let identifier: Int32 = 13
}

/// Semantic accessibility roles matching `A11yRole`.
public enum NsA11yRole {
  public static let none: Int32 = 0
  public static let button: Int32 = 1
  public static let link: Int32 = 2
  public static let header: Int32 = 3
  public static let image: Int32 = 4
  public static let imageButton: Int32 = 5
  public static let search: Int32 = 6
  public static let summary: Int32 = 7
  public static let staticText: Int32 = 8
  public static let adjustable: Int32 = 9
  public static let checkbox: Int32 = 10
  public static let switchControl: Int32 = 11
  public static let radioButton: Int32 = 12
  public static let tab: Int32 = 13
  public static let progressBar: Int32 = 14
  public static let spinButton: Int32 = 15
  public static let playsSound: Int32 = 16
  public static let keyboardKey: Int32 = 17
}

/// Accessibility states matching `A11yState`.
public enum NsA11yState {
  public static let normal: Int32 = 0
  public static let selected: Int32 = 1
  public static let checked: Int32 = 2
  public static let unchecked: Int32 = 3
  public static let disabled: Int32 = 4
}

/// Accessibility live region modes matching `A11yLiveRegion`.
public enum NsA11yLiveRegion {
  public static let none: Int32 = 0
  public static let polite: Int32 = 1
  public static let assertive: Int32 = 2
}

/// Host visibility values matching `ns_host_visibility_t`.
public enum NsVisibility {
  public static let visible: Int32 = 0
  public static let hidden: Int32 = 1
  public static let collapsed: Int32 = 2
}

/// Canonical universal layout style property IDs matching `packages/kernel/src/abi.ts`.
public enum NsStyleProp {
  // Enum / i32 properties (LAYOUT_SET_I32)
  public static let display: Int32 = 1
  public static let flexDirection: Int32 = 2
  public static let flexWrap: Int32 = 3
  public static let justifyContent: Int32 = 4
  public static let alignItems: Int32 = 5
  public static let alignSelf: Int32 = 6
  public static let positionType: Int32 = 7

  // Scalar / dimension f32 properties (LAYOUT_SET_F32)
  public static let width: Int32 = 10
  public static let height: Int32 = 11
  public static let minWidth: Int32 = 12
  public static let minHeight: Int32 = 13
  public static let maxWidth: Int32 = 14
  public static let maxHeight: Int32 = 15
  public static let flexGrow: Int32 = 16
  public static let flexShrink: Int32 = 17
  public static let flexBasis: Int32 = 18
  public static let gap: Int32 = 19
  public static let rowGap: Int32 = 20
  public static let columnGap: Int32 = 21
  public static let aspectRatio: Int32 = 22

  // Edge f32 properties (LAYOUT_SET_EDGES_F32)
  public static let margin: Int32 = 30
  public static let padding: Int32 = 31
  public static let border: Int32 = 32
  public static let inset: Int32 = 33
}

/// Dimension units matching `StyleUnit` in `packages/kernel/src/abi.ts`.
public enum NsStyleUnit {
  public static let auto: Int32 = 0
  public static let points: Int32 = 1
  public static let percent: Int32 = 2
}

/// Edge bitmask for universal `LAYOUT_SET_EDGES_F32`.
public enum NsEdgeMask {
  public static let top: Int32 = 1 << 0
  public static let right: Int32 = 1 << 1
  public static let bottom: Int32 = 1 << 2
  public static let left: Int32 = 1 << 3
  public static let vertical: Int32 = top | bottom
  public static let horizontal: Int32 = right | left
  public static let all: Int32 = top | right | bottom | left
}

public enum NsDisplayMode {
  public static let flex: Int32 = 0
  public static let block: Int32 = 1
  public static let none: Int32 = 2
  public static let grid: Int32 = 3
}

public enum NsFlexDirection {
  public static let row: Int32 = 0
  public static let column: Int32 = 1
  public static let rowReverse: Int32 = 2
  public static let columnReverse: Int32 = 3
}

public enum NsFlexWrap {
  public static let noWrap: Int32 = 0
  public static let wrap: Int32 = 1
  public static let wrapReverse: Int32 = 2
}

public enum NsJustifyContent {
  public static let flexStart: Int32 = 0
  public static let flexEnd: Int32 = 1
  public static let center: Int32 = 2
  public static let spaceBetween: Int32 = 3
  public static let spaceAround: Int32 = 4
  public static let spaceEvenly: Int32 = 5
}

public enum NsAlignItems {
  public static let stretch: Int32 = 0
  public static let flexStart: Int32 = 1
  public static let flexEnd: Int32 = 2
  public static let center: Int32 = 3
  public static let baseline: Int32 = 4
}

public enum NsAlignSelf {
  public static let auto: Int32 = 0
  public static let stretch: Int32 = 1
  public static let flexStart: Int32 = 2
  public static let flexEnd: Int32 = 3
  public static let center: Int32 = 4
  public static let baseline: Int32 = 5
}

public enum NsPositionType {
  public static let relative: Int32 = 0
  public static let absolute: Int32 = 1
}

/// Universal CSS string style property IDs matching `NsAndroidRuntime.STR_PROP_*`.
public enum NsCssStrStyleProp {
  public static let gridTemplateColumns: Int32 = 100
  public static let gridTemplateRows: Int32 = 101
  public static let gridColumn: Int32 = 102
  public static let gridRow: Int32 = 103
  public static let boxShadow: Int32 = 104
  public static let background: Int32 = 105
  public static let borderRadius: Int32 = 106
  public static let border: Int32 = 107
  public static let overflowX: Int32 = 108
  public static let overflowY: Int32 = 109
  public static let gridAutoFlow: Int32 = 110
  public static let gridAutoRows: Int32 = 111
  public static let gridAutoColumns: Int32 = 112
  public static let cornerShape: Int32 = 113
}

/// Rich text property IDs on `OP_WIDGET_TEXT` (`0xA1`).
public enum NsTextProp {
  public static let formattedSpans: Int32 = 120
}

/// Built-in universal widget opcodes (`0xA0..0xAC`, plus `0xFF` dynamic wire).
public enum NsUniversalOpcode {
  public static let view: UInt8 = 0xA0
  public static let text: UInt8 = 0xA1
  public static let image: UInt8 = 0xA2
  public static let scroll: UInt8 = 0xA3
  public static let input: UInt8 = 0xA4
  public static let list: UInt8 = 0xA5
  public static let canvas: UInt8 = 0xA6
  public static let navigation: UInt8 = 0xA7
  public static let gestures: UInt8 = 0xA8
  public static let animations: UInt8 = 0xA9
  public static let button: UInt8 = 0xAA
  public static let switchControl: UInt8 = 0xAB
  public static let slider: UInt8 = 0xAC
  public static let dynamic: UInt8 = 0xFF
}

/// Standard built-in widget opcodes (`0xB0..0xC2`) matching `packages/compat/src/sab-android.ts`.
public enum NsStandardOpcode {
  public static let contentView: UInt8 = 0xB0
  public static let stackLayout: UInt8 = 0xB1
  public static let gridLayout: UInt8 = 0xB2
  public static let flexboxLayout: UInt8 = 0xB3
  public static let dockLayout: UInt8 = 0xB4
  public static let wrapLayout: UInt8 = 0xB5
  public static let absoluteLayout: UInt8 = 0xB6
  public static let scrollView: UInt8 = 0xB7
  public static let label: UInt8 = 0xB8
  public static let button: UInt8 = 0xB9
  public static let image: UInt8 = 0xBA
  public static let viewHost: UInt8 = 0xBB
  public static let textField: UInt8 = 0xBC
  public static let textView: UInt8 = 0xBD
  public static let switchControl: UInt8 = 0xBE
  public static let slider: UInt8 = 0xBF
  public static let progress: UInt8 = 0xC0
  public static let activityIndicator: UInt8 = 0xC1
  public static let searchBar: UInt8 = 0xC2
}

/// Dimension units for `BACKEND_STANDARD` `LAYOUT_SET_F32`.
public enum NsStandardLayoutUnit {
  public static let dip: Int32 = 0
  public static let percent: Int32 = 1
  public static let auto: Int32 = 2
  public static let px: Int32 = 3
}

/// Edge/corner bitmasks for `BACKEND_STANDARD` `LAYOUT_SET_EDGES_F32`.
public enum NsStandardEdgeMask {
  public static let left: Int32 = 1 << 0
  public static let top: Int32 = 1 << 1
  public static let right: Int32 = 1 << 2
  public static let bottom: Int32 = 1 << 3
  public static let horizontal: Int32 = left | right
  public static let vertical: Int32 = top | bottom
  public static let all: Int32 = 0x0F

  public static let topLeft: Int32 = 1 << 0
  public static let topRight: Int32 = 1 << 1
  public static let bottomRight: Int32 = 1 << 2
  public static let bottomLeft: Int32 = 1 << 3
}

/// `LAYOUT_SET_F32` property IDs for `BACKEND_STANDARD` (`1..29`).
public enum NsStandardLayoutF32Prop {
  public static let width: Int32 = 1
  public static let height: Int32 = 2
  public static let minWidth: Int32 = 3
  public static let minHeight: Int32 = 4
  public static let marginLeft: Int32 = 5
  public static let marginTop: Int32 = 6
  public static let marginRight: Int32 = 7
  public static let marginBottom: Int32 = 8
  public static let paddingLeft: Int32 = 9
  public static let paddingTop: Int32 = 10
  public static let paddingRight: Int32 = 11
  public static let paddingBottom: Int32 = 12
  public static let flexGrow: Int32 = 13
  public static let flexShrink: Int32 = 14
  public static let flexBasis: Int32 = 15
  public static let absLeft: Int32 = 16
  public static let absTop: Int32 = 17
  public static let wrapItemWidth: Int32 = 18
  public static let wrapItemHeight: Int32 = 19
  public static let borderWidth: Int32 = 20
  public static let borderRadius: Int32 = 21
  public static let rotate: Int32 = 22
  public static let scaleX: Int32 = 23
  public static let scaleY: Int32 = 24
  public static let translateX: Int32 = 25
  public static let translateY: Int32 = 26
  public static let elevation: Int32 = 27
  public static let maxWidth: Int32 = 28
  public static let maxHeight: Int32 = 29
}

/// `LAYOUT_SET_I32` property IDs for `BACKEND_STANDARD` (`30..54`).
public enum NsStandardLayoutI32Prop {
  public static let horizontalAlignment: Int32 = 30
  public static let verticalAlignment: Int32 = 31
  public static let orientation: Int32 = 32
  public static let gridRow: Int32 = 33
  public static let gridCol: Int32 = 34
  public static let gridRowSpan: Int32 = 35
  public static let gridColSpan: Int32 = 36
  public static let dock: Int32 = 37
  public static let stretchLastChild: Int32 = 38
  public static let flexDirection: Int32 = 39
  public static let flexWrap: Int32 = 40
  public static let justifyContent: Int32 = 41
  public static let alignItems: Int32 = 42
  public static let alignContent: Int32 = 43
  public static let alignSelf: Int32 = 44
  public static let flexOrder: Int32 = 45
  public static let flexWrapBefore: Int32 = 46
  public static let borderColor: Int32 = 47
  public static let isEnabled: Int32 = 48
  public static let clipToOutline: Int32 = 49
  public static let gridRowColPacked: Int32 = 50
  public static let borderColorLeft: Int32 = 51
  public static let borderColorTop: Int32 = 52
  public static let borderColorRight: Int32 = 53
  public static let borderColorBottom: Int32 = 54
}

/// Widget property IDs for `0xB0..0xC2` matching `StandardWidgetProp` in `packages/compat/src/sab-android.ts`.
public enum NsStandardProp {
  public static let text: Int32 = 1
  public static let textColor: Int32 = 2
  public static let fontSize: Int32 = 3
  public static let fontWeight: Int32 = 4
  public static let fontStyle: Int32 = 5
  public static let textAlignment: Int32 = 6
  public static let textWrap: Int32 = 7
  public static let maxLines: Int32 = 8
  public static let gridRowsSpec: Int32 = 9
  public static let gridColsSpec: Int32 = 10
  public static let fontFamily: Int32 = 11
  public static let tapEnabled: Int32 = 12
  public static let letterSpacing: Int32 = 14
  public static let lineHeight: Int32 = 15
  public static let textDecoration: Int32 = 16
  public static let textTransform: Int32 = 17
  public static let scrollOrientation: Int32 = 18
  public static let imageSrc: Int32 = 19
  public static let imageStretch: Int32 = 20
  public static let imageTintColor: Int32 = 21
  public static let scrollBarIndicatorVisible: Int32 = 22
  public static let includeFontPadding: Int32 = 23
  public static let lineSpacingExtra: Int32 = 24
  public static let ellipsize: Int32 = 25
  public static let formattedText: Int32 = 26
  public static let hint: Int32 = 28
  public static let hintColor: Int32 = 29
  public static let secure: Int32 = 30
  public static let keyboardType: Int32 = 31
  public static let editable: Int32 = 32
  public static let maxLength: Int32 = 33
  public static let returnKeyType: Int32 = 34
  public static let checked: Int32 = 35
  public static let offBackgroundColor: Int32 = 36
  public static let sliderValue: Int32 = 37
  public static let sliderMin: Int32 = 38
  public static let sliderMax: Int32 = 39
  public static let busy: Int32 = 40
  public static let scrollListenerEnabled: Int32 = 41
  public static let scrollTo: Int32 = 42
  public static let textFieldBgColor: Int32 = 43
  public static let formattedSpansJson: Int32 = 44
  public static let colorTint: Int32 = 45
  public static let borderColorMasked: Int32 = 47
  public static let gridRowColPacked: Int32 = 50
}

/// Color conversion helpers shared across runtime and plugins.
public enum NsIosColor {
  public struct RgbaComponents: Equatable {
    public let r: UInt8
    public let g: UInt8
    public let b: UInt8
    public let a: UInt8

    public init(r: UInt8, g: UInt8, b: UInt8, a: UInt8) {
      self.r = r
      self.g = g
      self.b = b
      self.a = a
    }

    public var packedRgba: UInt32 {
      (UInt32(r) << 24) | (UInt32(g) << 16) | (UInt32(b) << 8) | UInt32(a)
    }

    public var packedArgb: Int32 {
      Int32(bitPattern: (UInt32(a) << 24) | (UInt32(r) << 16) | (UInt32(g) << 8) | UInt32(b))
    }
  }

  /// Extracts channels from packed `0xAARRGGBB`.
  @inlinable
  public static func argbComponents(_ argb: Int32) -> RgbaComponents {
    let bits = UInt32(bitPattern: argb)
    return RgbaComponents(
      r: UInt8((bits >> 16) & 0xFF),
      g: UInt8((bits >> 8) & 0xFF),
      b: UInt8(bits & 0xFF),
      a: UInt8((bits >> 24) & 0xFF)
    )
  }

  /// Extracts channels from packed `0xRRGGBBAA`.
  @inlinable
  public static func rgbaComponents(_ rgba: UInt32) -> RgbaComponents {
    RgbaComponents(
      r: UInt8((rgba >> 24) & 0xFF),
      g: UInt8((rgba >> 16) & 0xFF),
      b: UInt8((rgba >> 8) & 0xFF),
      a: UInt8(rgba & 0xFF)
    )
  }

  /// Parses `#RGB`, `#RGBA`, `#RRGGBB`, `#RRGGBBAA`, or `"transparent"`.
  public static func parseCssHexComponents(_ str: String) -> RgbaComponents? {
    let trimmed = str.trimmingCharacters(in: .whitespacesAndNewlines)
    if trimmed.isEmpty {
      return nil
    }
    if trimmed.caseInsensitiveCompare("transparent") == .orderedSame {
      return RgbaComponents(r: 0, g: 0, b: 0, a: 0)
    }
    let hex = trimmed.hasPrefix("#") ? String(trimmed.dropFirst()) : trimmed
    let chars = Array(hex.utf8)
    func nibble(_ byte: UInt8) -> UInt8? {
      switch byte {
      case 0x30...0x39: return byte - 0x30
      case 0x41...0x46: return byte - 0x41 + 10
      case 0x61...0x66: return byte - 0x61 + 10
      default: return nil
      }
    }
    func bytePair(_ hi: UInt8, _ lo: UInt8) -> UInt8? {
      guard let h = nibble(hi), let l = nibble(lo) else { return nil }
      return (h << 4) | l
    }

    switch chars.count {
    case 3:
      guard let r = nibble(chars[0]), let g = nibble(chars[1]), let b = nibble(chars[2]) else {
        return nil
      }
      return RgbaComponents(r: r * 17, g: g * 17, b: b * 17, a: 255)
    case 4:
      guard let r = nibble(chars[0]), let g = nibble(chars[1]), let b = nibble(chars[2]), let a = nibble(chars[3]) else {
        return nil
      }
      return RgbaComponents(r: r * 17, g: g * 17, b: b * 17, a: a * 17)
    case 6:
      guard let r = bytePair(chars[0], chars[1]),
            let g = bytePair(chars[2], chars[3]),
            let b = bytePair(chars[4], chars[5]) else {
        return nil
      }
      return RgbaComponents(r: r, g: g, b: b, a: 255)
    case 8:
      guard let r = bytePair(chars[0], chars[1]),
            let g = bytePair(chars[2], chars[3]),
            let b = bytePair(chars[4], chars[5]),
            let a = bytePair(chars[6], chars[7]) else {
        return nil
      }
      return RgbaComponents(r: r, g: g, b: b, a: a)
    default:
      return nil
    }
  }

  /// Converts packed `0xRRGGBBAA` to CSS hex (`"transparent"`, `"#RRGGBB"`, or `"#RRGGBBAA"`).
  public static func toCssHex(rgba: UInt32) -> String {
    let c = rgbaComponents(rgba)
    if c.a == 0 {
      return "transparent"
    }
    if c.a == 0xFF {
      return String(format: "#%02X%02X%02X", c.r, c.g, c.b)
    }
    return String(format: "#%02X%02X%02X%02X", c.r, c.g, c.b, c.a)
  }

  #if canImport(UIKit)
  @inlinable
  public static func fromArgb(_ argb: Int32) -> UIColor {
    let c = argbComponents(argb)
    return UIColor(
      red: CGFloat(c.r) / 255.0,
      green: CGFloat(c.g) / 255.0,
      blue: CGFloat(c.b) / 255.0,
      alpha: CGFloat(c.a) / 255.0
    )
  }

  @inlinable
  public static func fromRgba(_ rgba: UInt32) -> UIColor {
    let c = rgbaComponents(rgba)
    return UIColor(
      red: CGFloat(c.r) / 255.0,
      green: CGFloat(c.g) / 255.0,
      blue: CGFloat(c.b) / 255.0,
      alpha: CGFloat(c.a) / 255.0
    )
  }

  @inlinable
  public static func fromRgba(_ rgba: Int32) -> UIColor {
    fromRgba(UInt32(bitPattern: rgba))
  }

  public static func parseCssHex(_ str: String) -> UIColor? {
    guard let c = parseCssHexComponents(str) else { return nil }
    return UIColor(
      red: CGFloat(c.r) / 255.0,
      green: CGFloat(c.g) / 255.0,
      blue: CGFloat(c.b) / 255.0,
      alpha: CGFloat(c.a) / 255.0
    )
  }
  #endif
}
