#pragma once

#include "NsDesktopTypes.h"
#include "ns_mason.h"

#include <cstdint>
#include <functional>
#include <memory>
#include <mutex>
#include <string>
#include <unordered_map>
#include <vector>

namespace ns::desktop {

class NsDesktopEngine;

/**
 * Opaque native OS platform view handle:
 * - Windows: `HWND` cast via `reinterpret_cast<uintptr_t>(hwnd)`
 * - Linux:   `GtkWidget*` cast via `reinterpret_cast<uintptr_t>(widget)`
 * - `0` indicates no native view (flattened layout-only node or not yet materialized).
 */
using NsNativeViewHandle = uintptr_t;

/**
 * Callback allowing native widget plugins (e.g. Win32 `SysListView32` or GTK4
 * `GtkListView`) to emit named string-payload events (`"itemTap"`, `"scroll"`,
 * `"loadMoreItems"`, etc.) back to JS `PlatformHostDriver.onNodeValueEvent`.
 */
using NsPluginValueEventFn = std::function<void(
  uint32_t nodeId,
  const std::string& eventName,
  const std::string& rawValue
)>;

/**
 * Dynamic widget plugin SPI for `NS_OP_CREATE_DYNAMIC (0x09)` and
 * `NS_OP_WIDGET_DYNAMIC (0xFF)`.
 *
 * Plugins create and manage REAL native OS platform views (`HWND` on Windows,
 * `GtkWidget*` on Linux) and participate in Rust `ns-mason-core` v2 measurement.
 */
class NsDesktopWidgetPlugin {
public:
  virtual ~NsDesktopWidgetPlugin() = default;

  /** Canonical qualified widget name, e.g. `"ns/CollectionView"`. */
  virtual std::string qualifiedName() const = 0;

  /** Optional backend ID (`0` = auto/dynamic). */
  virtual uint32_t backendId() const { return 0u; }

  /** Declared property names mapped deterministically to 1-based wire IDs. */
  virtual std::vector<std::string> propNames() const { return {}; }

  /** Optional host engine binding called before view creation. */
  virtual void setEngine(NsDesktopEngine* /*engine*/) {}

  /** Optional named node-value event callback (`eventName`, `rawValue`). */
  virtual void setEventCallback(NsPluginValueEventFn /*callback*/) {}

  /** Create a real OS native view (e.g. `HWND` or `GtkWidget*`). */
  virtual NsNativeViewHandle createView(
    uint32_t nodeId,
    NsNativeViewHandle parentHandle,
    uint32_t createFlags
  ) = 0;

  /** Destroy the native view previously created by `createView()`. */
  virtual void destroyView(uint32_t nodeId, NsNativeViewHandle handle) = 0;

  /** Dispatch a dynamic property set (`NS_OP_WIDGET_DYNAMIC = 0xFF`). */
  virtual void setProp(
    uint32_t nodeId,
    NsNativeViewHandle handle,
    uint16_t propId,
    uint32_t arg0,
    uint32_t arg1,
    const uint8_t* slabData,
    uint32_t slabLen
  ) = 0;

  /** Optional callback invoked after Mason applies a frame to the plugin view. */
  virtual void onFrameApplied(
    uint32_t /*nodeId*/,
    NsNativeViewHandle /*handle*/,
    float /*widthDip*/,
    float /*heightDip*/
  ) {}

  /** Optional callback invoked when host dark mode changes. */
  virtual void onDarkModeChanged(
    uint32_t /*nodeId*/,
    NsNativeViewHandle /*handle*/,
    bool /*dark*/
  ) {}

  /** Optional platform notification hook (e.g. Win32 `WM_NOTIFY` routed from parent HWND). */
  virtual bool onPlatformNotify(
    uint32_t /*nodeId*/,
    NsNativeViewHandle /*handle*/,
    uint32_t /*message*/,
    uintptr_t /*wParam*/,
    intptr_t /*lParam*/,
    intptr_t* /*outResult*/
  ) {
    return false;
  }

  /** Optional synthetic click hook for automated E2E tests (`localX`, `localY` in DIPs). */
  virtual bool onSimulateClick(
    uint32_t /*nodeId*/,
    NsNativeViewHandle /*handle*/,
    float /*localX*/,
    float /*localY*/
  ) {
    return false;
  }

  /** Optional intrinsic measurement callback for Rust `ns-mason-core` v2. */
  virtual ns_measure_size_t measure(
    uint32_t /*nodeId*/,
    NsNativeViewHandle /*handle*/,
    float knownW,
    float knownH,
    float /*availW*/,
    float /*availH*/
  ) {
    return {
      knownW >= 0.0f ? knownW : 80.0f,
      knownH >= 0.0f ? knownH : 32.0f,
    };
  }
};

/**
 * Zero-manifest C factory registration macro recognized by `@ns-experiment/vite-plugin`
 * (`emitNativePluginRegistry` -> `ns_generated_plugins.h`).
 * Place at global scope in the plugin `.cpp`:
 *   `NS_REGISTER_WIDGET_PLUGIN("ns/CollectionView", NsWin32CollectionViewPlugin)`
 */
#define NS_REGISTER_WIDGET_PLUGIN(QualifiedName, ClassName) \
  extern "C" void* ns_create_widget_plugin_##ClassName() { \
    return static_cast<::ns::desktop::NsDesktopWidgetPlugin*>(new ClassName()); \
  }

/**
 * Process-wide registry for statically linked or dynamically loaded C++
 * `NsDesktopWidgetPlugin` implementations (populated by Vite-generated C++
 * plugin registries or direct `registerPlugin` calls).
 */
class NsDesktopPluginRegistry {
public:
  using FactoryFn = void* (*)();

  static NsDesktopPluginRegistry& instance() {
    static NsDesktopPluginRegistry reg;
    return reg;
  }

  void registerPlugin(std::shared_ptr<NsDesktopWidgetPlugin> plugin) {
    if (!plugin) return;
    std::lock_guard<std::mutex> lock(mu_);
    plugins_[plugin->qualifiedName()] = std::move(plugin);
  }

  /** Hook called by `ns::generated::registerAllNativePlugins(registry)`. */
  void registerWidgetPlugin(const char* /*packageName*/, const char* /*symbolName*/, FactoryFn factory) {
    if (!factory) return;
    auto* raw = static_cast<NsDesktopWidgetPlugin*>(factory());
    if (!raw) return;
    registerPlugin(std::shared_ptr<NsDesktopWidgetPlugin>(raw));
  }

  /** Hook called by `ns::generated::registerAllNativePlugins(registry)`. */
  void registerLayoutBackend(const char* /*packageName*/, const char* /*symbolName*/, FactoryFn /*factory*/) {
    // Desktop layout is driven by Rust `ns-mason-core` v2 directly.
  }

  std::shared_ptr<NsDesktopWidgetPlugin> find(const std::string& qualifiedName) const {
    std::lock_guard<std::mutex> lock(mu_);
    auto it = plugins_.find(qualifiedName);
    return it != plugins_.end() ? it->second : nullptr;
  }

  std::vector<std::shared_ptr<NsDesktopWidgetPlugin>> listAll() const {
    std::lock_guard<std::mutex> lock(mu_);
    std::vector<std::shared_ptr<NsDesktopWidgetPlugin>> out;
    out.reserve(plugins_.size());
    for (const auto& kv : plugins_) {
      out.push_back(kv.second);
    }
    return out;
  }

private:
  NsDesktopPluginRegistry() = default;
  mutable std::mutex mu_;
  std::unordered_map<std::string, std::shared_ptr<NsDesktopWidgetPlugin>> plugins_;
};

/**
 * Registers all compile-time discovered desktop plugins when built with
 * `-DNS_HAS_GENERATED_PLUGINS` (including `ns_generated_plugins.h`).
 * Safe to call multiple times (guarded with `std::call_once`).
 */
void nsRegisterCompiledDesktopPlugins(NsDesktopPluginRegistry& registry);

/**
 * Pure real-platform-view OS backend interface implemented once per desktop OS:
 * - Windows: Win32 child `HWND` controls (`BUTTON`, `EDIT`, `STATIC`,
 *   `msctls_trackbar32`, `msctls_progress32`, native scrollbars, WIC bitmaps)
 * - Linux: GTK4 real `GtkWidget*` controls (`GtkFixed`, `GtkLabel`, `GtkButton`,
 *   `GtkEntry`, `GtkTextView`, `GtkSwitch`, `GtkScale`, `GtkProgressBar`,
 *   `GtkSpinner`, `GtkScrolledWindow`, `GtkPicture`)
 *
 * ZERO custom canvas/GPU widget drawing — real native OS views only.
 *
 * Native OS events are forwarded back into the owning `NsDesktopEngine` via:
 *   engine->onResize(w, h)
 *   engine->onCloseRequested()
 *   engine->onNativeTap(nodeId, x, y)
 *   engine->onNativeHover(nodeId, x, y)
 *   engine->onNativeTextChange(nodeId, utf8Text)
 *   engine->onNativeCheckedChange(nodeId, checked)
 *   engine->onNativeValueChange(nodeId, value)
 *   engine->onNativeScroll(nodeId, scrollX, scrollY)
 *   engine->onNativeFocus(nodeId)
 *   engine->onNativeBlur(nodeId)
 */
class NsPlatformViewBackend {
public:
  virtual ~NsPlatformViewBackend() = default;

  // --------------------------------------------------------------------------
  // Window Lifecycle
  // --------------------------------------------------------------------------
  virtual bool createWindow(const NsWindowCreateOptions& opts, std::string& errOut) = 0;
  virtual void destroyWindow() = 0;
  virtual bool isOpen() const = 0;

  virtual void setTitle(const std::string& title) = 0;
  virtual void setDarkMode(bool dark) = 0;
  virtual void resize(int width, int height) = 0;

  /** Drain pending OS window/control messages non-blockingly. Returns false if closed. */
  virtual bool pumpEvents() = 0;

  virtual float getDpiScale() const = 0;
  virtual std::string getDisplayBackend() const = 0;
  virtual float getWidth() const = 0;
  virtual float getHeight() const = 0;

  /** Capture the real native OS window / widget tree to a PNG file. */
  virtual bool captureScreenshot(const std::string& pngPath, std::string& errOut) = 0;

  /**
   * Toggle native OS animation cadence timer / frame tick (e.g. Win32 `SetTimer` ~16ms,
   * GTK4 `gtk_widget_add_tick_callback`). When false, zero idle CPU is used.
   */
  virtual void setAnimationTickActive(bool /*active*/) {}

  /**
   * Show a native OS modal dialog (`MessageBoxW` on Win32, `GtkAlertDialog` on GTK4).
   * When the window was created with `hidden: true`, resolves non-blockingly so CI/smoke
   * tests never hang waiting on a modal click.
   */
  virtual NsDialogResult showDialog(const NsDialogOptions& /*opts*/) {
    return NsDialogResult{true, false, "headless"};
  }

  /** Apply lazy native accessibility properties to `nodeId`'s real OS view. */
  virtual bool applyNodeA11y(uint32_t /*nodeId*/, const NsNodeA11y& /*a11y*/) {
    return false;
  }

  /** Returns true if native OS accessibility metadata was applied to `nodeId`. */
  virtual bool hasNativeA11yApplied(uint32_t /*nodeId*/) const {
    return false;
  }

  // --------------------------------------------------------------------------
  // Real Native Platform View Lifecycle
  // --------------------------------------------------------------------------

  /** Allocate a real native OS control for `nodeId` matching `widgetOpcode`. */
  virtual bool createNativeView(uint32_t nodeId, uint8_t widgetOpcode, uint32_t flags) = 0;

  /** Allocate a real native OS control via a registered `NsDesktopWidgetPlugin` (0x09). */
  virtual bool createDynamicNativeView(
    uint32_t nodeId,
    const std::shared_ptr<NsDesktopWidgetPlugin>& plugin,
    uint32_t createFlags
  ) {
    (void)nodeId;
    (void)plugin;
    (void)createFlags;
    return false;
  }

  /**
   * Adopt an externally created native OS view (`OP_HOST_ADOPT_VIEW = 0x66`).
   * Passing `platformHandle == 0` releases the adoption without destroying the external view.
   */
  virtual bool adoptNativeView(uint32_t nodeId, NsNativeViewHandle platformHandle) {
    (void)nodeId;
    (void)platformHandle;
    return false;
  }

  /**
   * Convenience helper for plugins adopting a real OS native view (`HWND` on Win32,
   * `GtkWidget*` on GTK4) with optional expected class name hint.
   */
  virtual bool adoptPluginNativeView(
    uint32_t nodeId,
    void* nativeHandle,
    const char* /*className*/ = nullptr
  ) {
    return adoptNativeView(nodeId, reinterpret_cast<NsNativeViewHandle>(nativeHandle));
  }

  /**
   * Return the real OS parent container handle (`HWND` on Win32, `GtkWidget*` on GTK4)
   * for attaching child controls under `parentNodeId` (`0` = top-level host window container).
   */
  virtual NsNativeViewHandle getNativeParentHandle(uint32_t parentNodeId) const {
    (void)parentNodeId;
    return 0;
  }

  /** Destroy (or release if adopted) the native OS view for `nodeId`. */
  virtual void destroyNativeView(uint32_t nodeId) = 0;

  /**
   * Attach `childId`'s native view inside `parentId`'s native container at `index`
   * (`index < 0` appends at end; `parentId == 0` attaches `childId` as the window's root view).
   * Note: with Rust `ns-mason-core` v2 view flattening, `parentId` is the nearest
   * non-flattened ancestor node ID (or `0` for root).
   */
  virtual void attachChild(uint32_t parentId, uint32_t childId, int32_t index) = 0;

  /** Detach `childId`'s native view from `parentId` (or window root if `parentId == 0`). */
  virtual void detachChild(uint32_t parentId, uint32_t childId) = 0;

  /** Optional batching hooks around a frame's `applyFrame` calls (e.g. Win32 DeferWindowPos). */
  virtual void beginLayoutBatch() {}

  /**
   * Position and size `nodeId`'s real native view at `(x, y, w, h)` in DIPs relative to
   * its attached native parent (`flat_parent_id`), applying clipping if requested.
   */
  virtual void applyFrame(
    uint32_t nodeId,
    float x,
    float y,
    float w,
    float h,
    bool clipped
  ) = 0;

  virtual void endLayoutBatch() {}

  // --------------------------------------------------------------------------
  // Real Native Property Setters
  // --------------------------------------------------------------------------

  /** Forward canonical host ops (`0x60..0x69`: bgColor, opacity, visibility, clip, a11y, transform). */
  virtual void setHostProp(
    uint32_t nodeId,
    uint8_t opcode,
    uint16_t propId,
    uint32_t arg0,
    uint32_t arg1,
    const uint8_t* slabData,
    uint32_t slabLen
  ) = 0;

  /** Forward numeric widget properties (`0xA0..0xC2`). */
  virtual void setWidgetProp(
    uint32_t nodeId,
    uint8_t opcode,
    uint16_t propId,
    uint32_t arg0,
    uint32_t arg1
  ) = 0;

  /** Forward UTF-8 string widget properties (`0xA0..0xC2`). */
  virtual void setWidgetStringProp(
    uint32_t nodeId,
    uint8_t opcode,
    uint16_t propId,
    const std::string& value
  ) = 0;

  /** Apply parsed Rust Mason.1 CSS visual & typography style to the real native view. */
  virtual void applyCssVisualStyle(uint32_t nodeId, const ns_visual_style_t& vis) = 0;

  /** Dispatch dynamic widget property (`NS_OP_WIDGET_DYNAMIC = 0xFF`). */
  virtual void setDynamicWidgetProp(
    uint32_t nodeId,
    uint16_t propId,
    uint32_t arg0,
    uint32_t arg1,
    const uint8_t* slabData,
    uint32_t slabLen
  ) {
    (void)nodeId;
    (void)propId;
    (void)arg0;
    (void)arg1;
    (void)slabData;
    (void)slabLen;
  }

  /**
   * Configure active `0xA8` gesture recognizers for `nodeId`.
   * `mask` uses `DesktopGestureMaskBits` (`GESTURE_MASK_TAP`..`GESTURE_MASK_ROTATION`);
   * `swipeDirectionMask` uses `DesktopSwipeDirBits` (`SWIPE_DIR_RIGHT`..`SWIPE_DIR_DOWN`).
   */
  virtual void setGestureMask(
    uint32_t /*nodeId*/,
    uint32_t /*mask*/,
    uint32_t /*swipeDirectionMask*/ = SWIPE_DIR_ALL
  ) {}

  /** Report backend CSS rebuild count & cumulative duration into `NsDesktopStats`. */
  virtual void getBackendCssStats(uint64_t& rebuildCount, double& rebuildMs) const {
    rebuildCount = 0;
    rebuildMs = 0.0;
  }

  // --------------------------------------------------------------------------
  // Native Measurement (for Rust ns-mason-core v2 & public measureText API)
  // --------------------------------------------------------------------------

  /**
   * Measure the intrinsic content-box size of `nodeId`'s real native OS control
   * (e.g. `DrawTextW(DT_CALCRECT)` on Win32, `gtk_widget_measure` on GTK4).
   * Sentinels match `ns_mason.h`: `< 0` means indefinite / unconstrained.
   */
  virtual ns_measure_size_t measureNativeView(
    uint32_t nodeId,
    float knownW,
    float knownH,
    float availW,
    float availH
  ) = 0;

  /** Measure arbitrary UTF-8 text using the OS native font/text engine. */
  virtual NsTextMetrics measureText(
    const std::string& text,
    const NsTextStyle& style,
    float maxWidth
  ) = 0;

  // --------------------------------------------------------------------------
  // Introspection & Testing Hooks
  // --------------------------------------------------------------------------

  /**
   * Return the real OS platform widget class name for `nodeId`
   * (e.g. `"Button"`, `"Edit"`, `"Static"`, `"msctls_trackbar32"`, `"msctls_progress32"`,
   * `"GtkButton"`, `"GtkLabel"`, `"GtkEntry"`, `"GtkSwitch"`, `"GtkScale"`, etc.).
   * Returns an empty string if `nodeId` is flattened (no native view allocated) or unknown.
   */
  virtual std::string getNativeViewClass(uint32_t nodeId) const = 0;

  /** Return the underlying OS view handle (`HWND` / `GtkWidget*`), or `0` if flattened/unknown. */
  virtual NsNativeViewHandle getNativeViewHandle(uint32_t nodeId) const {
    (void)nodeId;
    return 0;
  }

  /** Optional hook invoked after layout commits to flush OS window updates/invalidation. */
  virtual void flushPresentation() {}

  /**
   * Optional backend UI tree JSON dump. Return empty string to use
   * `NsDesktopEngine::dumpTreeJson()`'s canonical tree serializer.
   */
  virtual std::string dumpTreeJson() const { return {}; }

  /**
   * Fast offscreen burst capture (e.g. 20 FPS transition flash detection).
   * Writes `count` PNGs into `outDir` spaced by `intervalMs` and populates `outPaths`.
   */
  virtual bool captureBurstFrames(
    uint32_t /*count*/,
    uint32_t /*intervalMs*/,
    const std::string& /*outDir*/,
    std::vector<std::string>& outPaths,
    std::string& errOut
  ) {
    outPaths.clear();
    errOut = "captureBurstFrames not implemented on this backend";
    return false;
  }

  /**
   * Synthetic interaction hooks for automated E2E tests driving real OS controls
   * (coordinates are in top-level window client DIPs).
   */
  virtual void simulateClick(float /*x*/, float /*y*/) {}
  virtual void simulateMove(float /*x*/, float /*y*/) {}
  virtual void simulateScroll(float /*x*/, float /*y*/, float /*deltaY*/, float /*deltaX*/) {}
  virtual void simulateText(const std::string& /*utf8Text*/) {}
  virtual void simulateKey(uint32_t /*keyCode*/) {}
  virtual void simulatePointer(
    NsPointerPhase /*phase*/,
    float /*x*/,
    float /*y*/,
    uint32_t /*pointerId*/ = 0
  ) {}
  virtual void simulateDrag(
    float /*x1*/,
    float /*y1*/,
    float /*x2*/,
    float /*y2*/,
    uint32_t /*steps*/ = 10,
    uint32_t /*durationMs*/ = 160
  ) {}
  virtual void simulateSwipe(
    float /*x1*/,
    float /*y1*/,
    float /*x2*/,
    float /*y2*/,
    uint32_t /*durationMs*/ = 120
  ) {}
  virtual void simulateLongPress(float /*x*/, float /*y*/) {}
};

/**
 * Platform factory implemented exactly once by each OS host addon:
 * - Windows: `packages/hosts/windows/platforms/windows/src/NsWin32Backend.cpp`
 * - Linux:   `packages/hosts/linux/platforms/linux/src/NsGtk4Backend.cpp`
 */
std::unique_ptr<NsPlatformViewBackend> nsCreatePlatformViewBackend(NsDesktopEngine* engine);

using NsPlatformShutdownHookFn = void (*)() noexcept;
void nsRegisterPlatformShutdownHook(NsPlatformShutdownHookFn fn) noexcept;
void nsInvokePlatformShutdownHooks() noexcept;

} // namespace ns::desktop
