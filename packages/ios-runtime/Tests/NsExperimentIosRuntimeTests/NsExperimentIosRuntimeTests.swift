import XCTest
import CNsKernel
import CNsIosBridge
@testable import NsExperimentIosRuntime

private final class MockWidgetView {
  let nodeId: Int32
  let flags: Int32
  var count: Int32 = 0
  var enabled: Bool = false
  var ratio: Float = 0
  var colorArgb: Int32 = 0
  var title: String = ""
  var destroyed: Bool = false

  init(nodeId: Int32, flags: Int32) {
    self.nodeId = nodeId
    self.flags = flags
  }
}

private final class TestWidgetPlugin: NsIosWidgetPlugin {
  let pluginName = "test-widgets"

  func register(into registry: NsIosWireRegistry) {
    registry.registerWidget("test/Badge") { b in
      b.create { nodeId, flags in
        MockWidgetView(nodeId: nodeId, flags: flags)
      }
      b.onDestroy { view in
        (view as? MockWidgetView)?.destroyed = true
      }
      b.onI32Prop("count") { view, value in
        (view as? MockWidgetView)?.count = value
      }
      b.onBoolProp("enabled") { view, value in
        (view as? MockWidgetView)?.enabled = value
      }
      b.onF32Prop("ratio") { view, value in
        (view as? MockWidgetView)?.ratio = value
      }
      b.onColorProp("color") { view, argb in
        (view as? MockWidgetView)?.colorArgb = argb
      }
      b.onStrProp("title") { view, value in
        (view as? MockWidgetView)?.title = value
      }
    }
  }
}

private final class RecordingEventListener: NSObject, NsIosUiEventListener {
  var events: [(Int32, String, String?)] = []

  func onNodeEvent(_ nodeId: Int32, eventName: String) {
    events.append((nodeId, eventName, nil))
  }

  func onNodeValueEvent(_ nodeId: Int32, eventName: String, value: String) {
    events.append((nodeId, eventName, value))
  }
}

final class NsExperimentIosRuntimeTests: XCTestCase {
  override func tearDown() {
    NsIosRuntime.shared.reset()
    super.tearDown()
  }

  func testOpcodeParityWithCKernelHeader() {
    XCTAssertEqual(NsKernelOpcode.noop, UInt8(NS_OP_NOOP.rawValue))
    XCTAssertEqual(NsKernelOpcode.createNode, UInt8(NS_OP_CREATE_NODE.rawValue))
    XCTAssertEqual(NsKernelOpcode.destroyNode, UInt8(NS_OP_DESTROY_NODE.rawValue))
    XCTAssertEqual(NsKernelOpcode.appendChild, UInt8(NS_OP_APPEND_CHILD.rawValue))
    XCTAssertEqual(NsKernelOpcode.insertBefore, UInt8(NS_OP_INSERT_BEFORE.rawValue))
    XCTAssertEqual(NsKernelOpcode.removeChild, UInt8(NS_OP_REMOVE_CHILD.rawValue))
    XCTAssertEqual(NsKernelOpcode.setRoot, UInt8(NS_OP_SET_ROOT.rawValue))
    XCTAssertEqual(NsKernelOpcode.markDirty, UInt8(NS_OP_MARK_DIRTY.rawValue))
    XCTAssertEqual(NsKernelOpcode.computeLayout, UInt8(NS_OP_COMPUTE_LAYOUT.rawValue))
    XCTAssertEqual(NsKernelOpcode.createDynamic, UInt8(NS_OP_CREATE_DYNAMIC.rawValue))

    XCTAssertEqual(NsKernelOpcode.layoutSetF32, UInt8(NS_OP_LAYOUT_SET_F32.rawValue))
    XCTAssertEqual(NsKernelOpcode.layoutSetI32, UInt8(NS_OP_LAYOUT_SET_I32.rawValue))
    XCTAssertEqual(NsKernelOpcode.layoutSetEdgesF32, UInt8(NS_OP_LAYOUT_SET_EDGES_F32.rawValue))
    XCTAssertEqual(NsKernelOpcode.layoutResetStyle, UInt8(NS_OP_LAYOUT_RESET_STYLE.rawValue))

    XCTAssertEqual(NsHostOpcode.setBgColor, UInt8(NS_OP_HOST_SET_BG_COLOR.rawValue))
    XCTAssertEqual(NsHostOpcode.setOpacity, UInt8(NS_OP_HOST_SET_OPACITY.rawValue))
    XCTAssertEqual(NsHostOpcode.setVisibility, UInt8(NS_OP_HOST_SET_VISIBILITY.rawValue))
    XCTAssertEqual(NsHostOpcode.setClip, UInt8(NS_OP_HOST_SET_CLIP.rawValue))
    XCTAssertEqual(NsHostOpcode.setA11yI32, UInt8(NS_OP_HOST_SET_A11Y_I32.rawValue))
    XCTAssertEqual(NsHostOpcode.setA11yStr, UInt8(NS_OP_HOST_SET_A11Y_STR.rawValue))
    XCTAssertEqual(NsHostOpcode.adoptView, UInt8(NS_OP_HOST_ADOPT_VIEW.rawValue))

    XCTAssertEqual(NsA11yProp.enabled, Int32(NS_A11Y_PROP_ENABLED.rawValue))
    XCTAssertEqual(NsA11yProp.hidden, Int32(NS_A11Y_PROP_HIDDEN.rawValue))
    XCTAssertEqual(NsA11yProp.role, Int32(NS_A11Y_PROP_ROLE.rawValue))
    XCTAssertEqual(NsA11yProp.state, Int32(NS_A11Y_PROP_STATE.rawValue))
    XCTAssertEqual(NsA11yProp.liveRegion, Int32(NS_A11Y_PROP_LIVE_REGION.rawValue))
    XCTAssertEqual(NsA11yProp.heading, Int32(NS_A11Y_PROP_HEADING.rawValue))
    XCTAssertEqual(NsA11yProp.label, Int32(NS_A11Y_PROP_LABEL.rawValue))
    XCTAssertEqual(NsA11yProp.hint, Int32(NS_A11Y_PROP_HINT.rawValue))
    XCTAssertEqual(NsA11yProp.value, Int32(NS_A11Y_PROP_VALUE.rawValue))
    XCTAssertEqual(NsA11yProp.identifier, Int32(NS_A11Y_PROP_IDENTIFIER.rawValue))

    XCTAssertEqual(NsVisibility.visible, Int32(NS_VISIBILITY_VISIBLE.rawValue))
    XCTAssertEqual(NsVisibility.hidden, Int32(NS_VISIBILITY_HIDDEN.rawValue))
    XCTAssertEqual(NsVisibility.collapsed, Int32(NS_VISIBILITY_COLLAPSED.rawValue))

    XCTAssertEqual(NsBatchOp.createView, Int32(NS_BATCH_CREATE_VIEW.rawValue))
    XCTAssertEqual(NsBatchOp.destroyView, Int32(NS_BATCH_DESTROY_VIEW.rawValue))
    XCTAssertEqual(NsBatchOp.attachChild, Int32(NS_BATCH_ATTACH_CHILD.rawValue))
    XCTAssertEqual(NsBatchOp.detachChild, Int32(NS_BATCH_DETACH_CHILD.rawValue))
    XCTAssertEqual(NsBatchOp.hostOp, Int32(NS_BATCH_HOST_OP.rawValue))
    XCTAssertEqual(NsBatchOp.hostOpSlab, Int32(NS_BATCH_HOST_OP_SLAB.rawValue))
    XCTAssertEqual(NsBatchOp.widgetProp, Int32(NS_BATCH_WIDGET_PROP.rawValue))
    XCTAssertEqual(NsBatchOp.widgetStr, Int32(NS_BATCH_WIDGET_STR.rawValue))
    XCTAssertEqual(NsBatchOp.layoutF32, Int32(NS_BATCH_LAYOUT_F32.rawValue))
    XCTAssertEqual(NsBatchOp.layoutI32, Int32(NS_BATCH_LAYOUT_I32.rawValue))
    XCTAssertEqual(NsBatchOp.layoutEdgesF32, Int32(NS_BATCH_LAYOUT_EDGES_F32.rawValue))
    XCTAssertEqual(NsBatchOp.layoutReset, Int32(NS_BATCH_LAYOUT_RESET.rawValue))
    XCTAssertEqual(NsBatchOp.layoutCompute, Int32(NS_BATCH_LAYOUT_COMPUTE.rawValue))
    XCTAssertEqual(NsBatchOp.setRoot, Int32(NS_BATCH_SET_ROOT.rawValue))
    XCTAssertEqual(NsBatchOp.createDynamic, Int32(NS_BATCH_CREATE_DYNAMIC.rawValue))

    XCTAssertEqual(NsUniversalOpcode.view, UInt8(NS_OP_WIDGET_VIEW.rawValue))
    XCTAssertEqual(NsUniversalOpcode.text, UInt8(NS_OP_WIDGET_TEXT.rawValue))
    XCTAssertEqual(NsUniversalOpcode.image, UInt8(NS_OP_WIDGET_IMAGE.rawValue))
    XCTAssertEqual(NsUniversalOpcode.dynamic, UInt8(NS_OP_WIDGET_DYNAMIC.rawValue))

    XCTAssertEqual(NsStandardOpcode.contentView, 0xB0)
    XCTAssertEqual(NsStandardOpcode.searchBar, 0xC2)
    XCTAssertEqual(NsBackendIds.backendStandard, 1)
    XCTAssertEqual(NsBackendIds.backendMason, 2)
    XCTAssertEqual(NsBackendIds.backendYoga, 3)
    XCTAssertEqual(NsBackendIds.backendDynamic, 15)
  }

  func testNodeTableFlatLifecycleAndGrowth() {
    let table = NsIosNodeTable(initialCapacity: 16)
    XCTAssertTrue(table.isEmpty)

    let view1 = NSObject()
    table.set(nodeId: 1, backendId: 1, widgetOpcode: NsStandardOpcode.label, view: view1)
    table.set(nodeId: 64, backendId: 2, widgetOpcode: NsUniversalOpcode.text, view: nil)
    XCTAssertEqual(table.count, 2)
    XCTAssertEqual(table.backendId(for: 1), 1)
    XCTAssertEqual(table.widgetOpcode(for: 1), NsStandardOpcode.label)
    XCTAssertTrue(table.view(for: 1) === view1)
    XCTAssertEqual(table.backendId(for: 64), 2)
    XCTAssertFalse(table.contains(0))

    table.setClickable(true, for: 64)
    XCTAssertTrue(table.isClickable(64))

    let a11y = table.getOrCreateA11yRecord(for: 64)
    a11y.label = "Greeting"
    XCTAssertEqual(table.a11yRecordCount, 1)
    XCTAssertEqual(table.a11yRecord(for: 64)?.label, "Greeting")

    XCTAssertEqual(table.remove(64), 2)
    XCTAssertEqual(table.count, 1)
    XCTAssertFalse(table.isClickable(64))
    XCTAssertNil(table.a11yRecord(for: 64))

    table.reset()
    XCTAssertTrue(table.isEmpty)
    XCTAssertEqual(table.a11yRecordCount, 0)
  }

  func testWireRegistryManifestAndDynamicBatchDispatch() throws {
    let runtime = NsIosRuntime.shared
    let plugin = TestWidgetPlugin()
    runtime.registerWidgetPlugin(plugin)

    let registry = runtime.getWireRegistry()
    let widgetId = registry.resolveWidgetId("test/Badge")
    let countPid = registry.resolvePropId(widget: "test/Badge", prop: "count")
    let enabledPid = registry.resolvePropId(widget: "test/Badge", prop: "enabled")
    let ratioPid = registry.resolvePropId(widget: "test/Badge", prop: "ratio")
    let colorPid = registry.resolvePropId(widget: "test/Badge", prop: "color")
    let titlePid = registry.resolvePropId(widget: "test/Badge", prop: "title")

    XCTAssertGreaterThan(widgetId, 0)
    XCTAssertGreaterThan(countPid, 0)
    XCTAssertGreaterThan(titlePid, 0)

    let manifestData = try XCTUnwrap(runtime.getWireRegistryJson().data(using: .utf8))
    let manifest = try XCTUnwrap(JSONSerialization.jsonObject(with: manifestData) as? [String: Any])
    XCTAssertEqual(manifest["version"] as? Int, 1)
    let widgets = try XCTUnwrap(manifest["widgets"] as? [String: [String: Any]])
    let badge = try XCTUnwrap(widgets["test/Badge"])
    XCTAssertEqual((badge["id"] as? NSNumber)?.int32Value, widgetId)
    XCTAssertEqual((badge["backendId"] as? NSNumber)?.int32Value, NsBackendIds.backendDynamic)

    let titleBytes = Array("Hello iOS".utf8)
    let ratioBits = Int32(bitPattern: Float(0.75).bitPattern)
    let colorArgb = Int32(bitPattern: 0xFF112233)
    let ops: [Int32] = [
      NsBatchOp.createDynamic, 42, widgetId, NsBackendIds.backendDefault, 7, 0,
      NsBatchOp.widgetProp, Int32(NsUniversalOpcode.dynamic), 42, countPid, 99, 0,
      NsBatchOp.widgetProp, Int32(NsUniversalOpcode.dynamic), 42, enabledPid, 1, 0,
      NsBatchOp.widgetProp, Int32(NsUniversalOpcode.dynamic), 42, ratioPid, ratioBits, 0,
      NsBatchOp.widgetProp, Int32(NsUniversalOpcode.dynamic), 42, colorPid, colorArgb, 0,
      NsBatchOp.widgetStr, Int32(NsUniversalOpcode.dynamic), 42, titlePid, 0, Int32(titleBytes.count),
    ]

    ops.withUnsafeBufferPointer { opPtr in
      titleBytes.withUnsafeBufferPointer { slabPtr in
        runtime.executeBatchWithOps(
          opPtr.baseAddress,
          opCount: 6,
          slab: slabPtr.baseAddress,
          slabLen: Int32(titleBytes.count),
          isUiRoot: false
        )
      }
    }

    let created = try XCTUnwrap(runtime.getNativeView(42) as? MockWidgetView)
    XCTAssertEqual(created.nodeId, 42)
    XCTAssertEqual(created.flags, 7)
    XCTAssertEqual(created.count, 99)
    XCTAssertTrue(created.enabled)
    XCTAssertEqual(created.ratio, 0.75, accuracy: 0.0001)
    XCTAssertEqual(created.colorArgb, colorArgb)
    XCTAssertEqual(created.title, "Hello iOS")
    XCTAssertEqual(runtime.getNodeBackendId(42), NsBackendIds.backendDynamic)

    let listener = RecordingEventListener()
    runtime.setUiEventListener(listener)
    runtime.emitNodeEvent(nodeId: 42, eventName: "tap")
    runtime.emitNodeValueEvent(nodeId: 42, eventName: "change", value: "ok")
    XCTAssertEqual(listener.events.count, 2)
    XCTAssertEqual(listener.events[0].0, 42)
    XCTAssertEqual(listener.events[0].1, "tap")
    XCTAssertEqual(listener.events[1].2, "ok")

    runtime.destroyView(42)
    XCTAssertTrue(created.destroyed)
    XCTAssertNil(runtime.getNativeView(42))
  }

  func testIosColorParsingAndFormatting() {
    XCTAssertEqual(
      NsIosColor.argbComponents(Int32(bitPattern: 0x80112233)),
      NsIosColor.RgbaComponents(r: 0x11, g: 0x22, b: 0x33, a: 0x80)
    )
    XCTAssertEqual(
      NsIosColor.rgbaComponents(0xAABBCCDD),
      NsIosColor.RgbaComponents(r: 0xAA, g: 0xBB, b: 0xCC, a: 0xDD)
    )
    XCTAssertEqual(
      NsIosColor.parseCssHexComponents("#F0A"),
      NsIosColor.RgbaComponents(r: 0xFF, g: 0x00, b: 0xAA, a: 0xFF)
    )
    XCTAssertEqual(
      NsIosColor.parseCssHexComponents("#1234"),
      NsIosColor.RgbaComponents(r: 0x11, g: 0x22, b: 0x33, a: 0x44)
    )
    XCTAssertEqual(
      NsIosColor.parseCssHexComponents(" #112233 "),
      NsIosColor.RgbaComponents(r: 0x11, g: 0x22, b: 0x33, a: 0xFF)
    )
    XCTAssertEqual(
      NsIosColor.parseCssHexComponents("#11223344"),
      NsIosColor.RgbaComponents(r: 0x11, g: 0x22, b: 0x33, a: 0x44)
    )
    XCTAssertEqual(
      NsIosColor.parseCssHexComponents("transparent"),
      NsIosColor.RgbaComponents(r: 0, g: 0, b: 0, a: 0)
    )
    XCTAssertNil(NsIosColor.parseCssHexComponents("#12"))
    XCTAssertNil(NsIosColor.parseCssHexComponents("not-a-color"))

    XCTAssertEqual(NsIosColor.toCssHex(rgba: 0x11223300), "transparent")
    XCTAssertEqual(NsIosColor.toCssHex(rgba: 0x112233FF), "#112233")
    XCTAssertEqual(NsIosColor.toCssHex(rgba: 0x11223380), "#11223380")
  }

  func testBridgeCallbacksRegisteredByRuntime() {
    _ = NsIosRuntime.shared
    XCTAssertEqual(ns_ios_has_batch_executor(), 1)
    XCTAssertEqual(ns_ios_has_rect_reader(), 1)
  }
}
