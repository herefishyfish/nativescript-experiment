#pragma once

#include "NsDesktopEngine.h"
#include "NsPlatformBackend.h"

#include <gdk/gdk.h>
#include <gdk/gdkkeysyms.h>
#include <gtk/gtk.h>
#include <pango/pango.h>

#include <cstdint>
#include <iomanip>
#include <memory>
#include <sstream>
#include <string>
#include <unordered_map>
#include <unordered_set>
#include <vector>

namespace ns::desktop {

inline constexpr const char* kDefaultLinuxFontFamily = "Ubuntu Sans, Ubuntu, DejaVu Sans, Sans";

float gtkBitsToFloat(uint32_t bits);
float gtkClamp01(float v);
std::string gtkRgbaToCss(uint32_t rgba);
const char* cssBorderStyleName(uint8_t s);
const char* gtkCursorNameForMason(uint8_t cursor);
std::string applyGtkTextTransform(const std::string& raw, uint8_t mode);
void gtkLoadCssProviderString(GtkCssProvider* provider, const std::string& css);

struct GtkNodeStyle {
  bool hasBgColor = false;
  uint32_t bgColor = 0u;
  bool hasTextColor = false;
  uint32_t textColor = 0u;
  bool hasPlaceholderColor = false;
  uint32_t placeholderColor = 0u;
  bool hasAccentColor = false;
  uint32_t accentColor = 0u;
  bool hasTrackColor = false;
  uint32_t trackColor = 0u;
  bool hasOffBgColor = false;
  uint32_t offBgColor = 0u;

  float borderWidth = 0.0f;
  uint32_t borderColor = 0u;
  float cornerRadius = 0.0f;

  std::string fontFamily;
  float fontSize = 0.0f;
  int fontWeight = 0;
  bool fontItalic = false;

  float opacity = 1.0f;
  uint8_t visibility = 0; // 0=visible, 1=hidden, 2=collapsed

  bool hasTransform = false;
  float translateX = 0.0f;
  float translateY = 0.0f;
  float scaleX = 1.0f;
  float scaleY = 1.0f;
  float rotateDeg = 0.0f;
  float rotateXDeg = 0.0f;
  float rotateYDeg = 0.0f;
  bool hasOrigin = false;
  float originX = 0.5f;
  float originY = 0.5f;

  bool hasCssVisual = false;
  ns_visual_style_t cssVisual{};
};

struct GtkNodeEntry {
  uint32_t nodeId = 0;
  uint8_t opcode = WOP_VIEW;
  GtkWidget* widget = nullptr;    // Primary real GTK4 platform widget
  GtkWidget* container = nullptr; // GtkFixed that receives children (widget itself or ScrollView inner GtkFixed)
  std::string appliedCssClass;    // Deduplicated `.ns-s<hex>` class currently attached to widget
  bool cssDirty = false;
  bool hasAppliedPangoColor = false;
  uint32_t appliedPangoColor = 0u;
  bool isAdopted = false;
  bool isDynamic = false;
  bool a11yApplied = false;
  int32_t a11yLiveRegion = A11Y_LIVE_NONE;
  std::string a11yRoleName;
  std::string a11yIdentifier;
  std::shared_ptr<NsDesktopWidgetPlugin> plugin;

  // Gesture & signal state
  bool tapControllerAttached = false;
  bool longPressControllerAttached = false;
  bool dragControllerAttached = false;
  bool zoomControllerAttached = false;
  bool rotateControllerAttached = false;
  uint32_t gestureMask = GESTURE_MASK_NONE;
  uint32_t swipeDirectionMask = SWIPE_DIR_ALL;
  double dragStartX = 0.0;
  double dragStartY = 0.0;
  bool suppressSignals = false;

  // Cached frame & layout state
  float lastX = 0.0f;
  float lastY = 0.0f;
  float lastW = -1.0f;
  float lastH = -1.0f;
  int reqW = -1;
  int reqH = -1;
  int placedX = -2147483647;
  int placedY = -2147483647;
  GtkWidget* placedParent = nullptr;
  bool hasActiveGskTransform = false;
  int appliedOverflow = -1; // -1=unset, 0=visible, 1=hidden

  // Text / Input metadata
  std::string text;
  std::string displayedText;
  std::string hint;
  bool textWrap = false;
  int appliedWrap = -1;      // -1=unset, 0=false, 1=true
  int appliedEllipsize = -1; // -1=unset, else PangoEllipsizeMode
  int maxLines = 0;
  int textAlign = 0;
  int verticalAlign = 1;
  bool secure = false;

  // Slider / Progress metadata
  float minValue = 0.0f;
  float maxValue = 100.0f;
  float value = 0.0f;
  float step = 1.0f;

  // ScrollView metadata
  int scrollOrientation = 0;
  float contentW = 0.0f;
  float contentH = 0.0f;

  // Image metadata
  std::string imageSrc;
  float imageNaturalW = 0.0f;
  float imageNaturalH = 0.0f;
  uint64_t imageLoadGen = 0;

  GtkNodeStyle style;
};

/**
 * Pure GTK4 real platform-view backend implementing `NsPlatformViewBackend`.
 * Uses a SINGLE consolidated display `GtkCssProvider` (coalesced via `dirtyCssNodes_`
 * and flushed once in `endLayoutBatch()`), persistent `GskRenderer` for screenshots/bursts,
 * zero-idle animation tick callbacks, async HTTP/HTTPS image loading with LRU cache,
 * and full 0xA8 gesture & E2E introspection parity.
 */
class Gtk4PlatformViewBackend final : public NsPlatformViewBackend {
public:
  explicit Gtk4PlatformViewBackend(NsDesktopEngine* engine);
  ~Gtk4PlatformViewBackend() override;

  // Window Lifecycle (NsGtk4Backend.cpp)
  bool createWindow(const NsWindowCreateOptions& opts, std::string& errOut) override;
  void destroyWindow() override;
  bool isOpen() const override { return open_; }
  void setTitle(const std::string& title) override;
  void setDarkMode(bool dark) override;
  void resize(int width, int height) override;
  bool pumpEvents() override;
  float getDpiScale() const override { return dpiScale_; }
  std::string getDisplayBackend() const override { return displayBackend_; }
  float getWidth() const override { return clientWidthDip_; }
  float getHeight() const override { return clientHeightDip_; }
  void setAnimationTickActive(bool active) override;
  NsDialogResult showDialog(const NsDialogOptions& opts) override;
  bool applyNodeA11y(uint32_t nodeId, const NsNodeA11y& a11y) override;
  bool hasNativeA11yApplied(uint32_t nodeId) const override;
  bool captureScreenshot(const std::string& pngPath, std::string& errOut) override;
  bool captureBurstFrames(
    uint32_t count,
    uint32_t intervalMs,
    const std::string& outDir,
    std::vector<std::string>& outPaths,
    std::string& errOut
  ) override;
  void getBackendCssStats(uint64_t& rebuildCount, double& rebuildMs) const override;

  // Real Native Platform View Lifecycle (NsGtk4Nodes.cpp)
  bool createNativeView(uint32_t nodeId, uint8_t widgetOpcode, uint32_t flags) override;
  bool createDynamicNativeView(
    uint32_t nodeId,
    const std::shared_ptr<NsDesktopWidgetPlugin>& plugin,
    uint32_t createFlags
  ) override;
  NsNativeViewHandle getNativeParentHandle(uint32_t parentNodeId) const override;
  bool adoptNativeView(uint32_t nodeId, NsNativeViewHandle platformHandle) override;
  void destroyNativeView(uint32_t nodeId) override;
  void attachChild(uint32_t parentId, uint32_t childId, int32_t index) override;
  void detachChild(uint32_t parentId, uint32_t childId) override;
  void applyFrame(uint32_t nodeId, float x, float y, float w, float h, bool clipped) override;
  void endLayoutBatch() override;
  void flushPresentation() override;

  // Real Native Property Setters & CSS Visual Style (NsGtk4Props.cpp & NsGtk4Backend.cpp)
  void setHostProp(
    uint32_t nodeId,
    uint8_t opcode,
    uint16_t propId,
    uint32_t arg0,
    uint32_t arg1,
    const uint8_t* slabData,
    uint32_t slabLen
  ) override;
  void setWidgetProp(
    uint32_t nodeId,
    uint8_t opcode,
    uint16_t propId,
    uint32_t arg0,
    uint32_t arg1
  ) override;
  void setWidgetStringProp(
    uint32_t nodeId,
    uint8_t opcode,
    uint16_t propId,
    const std::string& value
  ) override;
  void applyCssVisualStyle(uint32_t nodeId, const ns_visual_style_t& vis) override;
  void setDynamicWidgetProp(
    uint32_t nodeId,
    uint16_t propId,
    uint32_t arg0,
    uint32_t arg1,
    const uint8_t* slabData,
    uint32_t slabLen
  ) override;
  void setGestureMask(
    uint32_t nodeId,
    uint32_t mask,
    uint32_t swipeDirectionMask = SWIPE_DIR_ALL
  ) override;

  // Native Measurement (NsGtk4Props.cpp)
  ns_measure_size_t measureNativeView(
    uint32_t nodeId,
    float knownW,
    float knownH,
    float availW,
    float availH
  ) override;
  NsTextMetrics measureText(
    const std::string& text,
    const NsTextStyle& style,
    float maxWidth
  ) override;

  // Introspection & Synthetic E2E Interaction Hooks (NsGtk4Events.cpp)
  std::string getNativeViewClass(uint32_t nodeId) const override;
  NsNativeViewHandle getNativeViewHandle(uint32_t nodeId) const override;
  std::string dumpTreeJson() const override;
  void simulateClick(float x, float y) override;
  void simulateMove(float x, float y) override;
  void simulateScroll(float x, float y, float deltaY, float deltaX) override;
  void simulateText(const std::string& utf8Text) override;
  void simulateKey(uint32_t keyCode) override;
  void simulatePointer(NsPointerPhase phase, float x, float y, uint32_t pointerId = 0) override;
  void simulateDrag(
    float x1, float y1, float x2, float y2, uint32_t steps = 10, uint32_t durationMs = 160
  ) override;
  void simulateSwipe(
    float x1, float y1, float x2, float y2, uint32_t durationMs = 120
  ) override;
  void simulateLongPress(float x, float y) override;

private:
  // Internal helpers
  static uint64_t monotonicMs();
  static double monotonicMsF64();
  static void drainGtkMainContext(int maxIter);
  static void unparentFromFixed(GtkWidget* widget);
  static bool isInteractiveWidget(GtkWidget* w);

  static uint64_t fnv1a64(const std::string& data);
  static bool labelUsesPangoColor(const GtkNodeEntry& e);
  static bool widgetUsesFixedTransform(const GtkNodeEntry& e);
  static uint32_t resolveLabelTextColor(const GtkNodeEntry& e, bool& hasColor);

  void applyGtkDarkMode();
  void updateWindowCss();
  void markNodeCssDirty(GtkNodeEntry& e);
  void applyLabelColorAttr(GtkNodeEntry& e);
  void applyWidgetFixedTransform(GtkNodeEntry& e, bool force = false);
  std::string buildNodeCssTemplate(const GtkNodeEntry& e) const;
  std::string internCssClass(const std::string& cssTemplate, bool& addedNewRule);
  void flushDirtyCss();
  void applyLabelTextWithTransform(GtkNodeEntry& e);
  void applyLabelWrap(GtkNodeEntry& e);
  void syncScaleAdjustment(GtkNodeEntry& e);
  void syncProgressBar(GtkNodeEntry& e);
  void syncScrollAdjustments(GtkNodeEntry& e);
  void loadImageTexture(GtkNodeEntry& e, const std::string& src);
  GskRenderer* ensureScreenshotRenderer(std::string& errOut);
  bool renderWindowToPng(const std::string& pngPath, std::string& errOut);
  void attachTapGesture(GtkNodeEntry& e);
  void attachGestureControllers(GtkNodeEntry& e);
  void attachFocusController(GtkWidget* widget);
  uint32_t findNodeIdForWidget(GtkWidget* w) const;
  uint32_t pickNodeAt(float x, float y, bool preferInteractive) const;
  uint32_t pickGestureNodeAt(float x, float y, uint32_t requiredMask) const;
  uint32_t pickScrollNodeAt(float x, float y) const;
  bool isTransientWslgFallbackConfigure(int width, int height);
  void checkWindowAllocationResize();
  void dumpNodeRecursive(uint32_t nodeId, std::ostringstream& out) const;

  // GTK4 Signal Callbacks (NsGtk4Events.cpp)
  static gboolean staticTickCb(GtkWidget* widget, GdkFrameClock* clock, gpointer userData);
  static gboolean staticCloseRequestCb(GtkWindow* win, gpointer userData);
  static void staticDestroyCb(GtkWidget* widget, gpointer userData);
  static void staticButtonClickedCb(GtkButton* btn, gpointer userData);
  static void staticEntryChangedCb(GtkEditable* editable, gpointer userData);
  static void staticTextBufferChangedCb(GtkTextBuffer* buf, gpointer userData);
  static gboolean staticSwitchStateSetCb(GtkSwitch* sw, gboolean state, gpointer userData);
  static void staticScaleValueChangedCb(GtkRange* range, gpointer userData);
  static void staticScrollAdjChangedCb(GtkAdjustment* adj, gpointer userData);
  static void staticTapReleasedCb(
    GtkGestureClick* gesture, int nPress, double x, double y, gpointer userData
  );
  static void staticLongPressCb(
    GtkGestureLongPress* gesture, double x, double y, gpointer userData
  );
  static void staticDragBeginCb(
    GtkGestureDrag* gesture, double startX, double startY, gpointer userData
  );
  static void staticDragUpdateCb(
    GtkGestureDrag* gesture, double offsetX, double offsetY, gpointer userData
  );
  static void staticDragEndCb(
    GtkGestureDrag* gesture, double offsetX, double offsetY, gpointer userData
  );
  static void staticZoomBeginCb(
    GtkGesture* gesture, GdkEventSequence* seq, gpointer userData
  );
  static void staticZoomScaleChangedCb(
    GtkGestureZoom* gesture, double scale, gpointer userData
  );
  static void staticZoomEndCb(
    GtkGesture* gesture, GdkEventSequence* seq, gpointer userData
  );
  static void staticRotateAngleChangedCb(
    GtkGestureRotate* gesture, double angle, double angleDelta, gpointer userData
  );
  static void staticFocusEnterCb(GtkEventControllerFocus* ctrl, gpointer userData);
  static void staticFocusLeaveCb(GtkEventControllerFocus* ctrl, gpointer userData);

  NsDesktopEngine* engine_ = nullptr;
  GdkDisplay* display_ = nullptr;
  GtkWidget* window_ = nullptr;
  GtkWidget* windowViewport_ = nullptr; // Non-propagating GtkScrolledWindow clamping Wayland surface size
  GtkWidget* windowContainer_ = nullptr;
  GtkCssProvider* windowCssProvider_ = nullptr;
  GtkCssProvider* consolidatedCssProvider_ = nullptr;
  std::string windowCssClass_;
  guint tickCallbackId_ = 0;

  // Persistent GskRenderer & paintable for zero-recreate screenshots & burst frame capture
  GskRenderer* screenshotRenderer_ = nullptr;
  bool screenshotRendererRealized_ = false;
  GdkPaintable* windowPaintable_ = nullptr;
  bool presentationDirty_ = true;
  bool allocationDirty_ = true;

  // Coalesced deduplicated CSS tracking & telemetry
  std::unordered_set<uint32_t> dirtyCssNodes_;
  std::unordered_map<std::string, std::string> cssTemplateToClass_;
  std::unordered_set<std::string> usedCssClasses_;
  std::string consolidatedCssSheet_;
  bool cssSheetNeedsReload_ = false;
  uint64_t cssRebuildCount_ = 0;
  double cssRebuildMs_ = 0.0;

  // Synthetic pointer state
  bool pointerDown_ = false;
  uint32_t pointerNodeId_ = 0;
  float pointerStartX_ = 0.0f;
  float pointerStartY_ = 0.0f;
  float pointerLastX_ = 0.0f;
  float pointerLastY_ = 0.0f;

  std::unordered_map<uint32_t, std::unique_ptr<GtkNodeEntry>> nodes_;
  std::unordered_map<GtkWidget*, uint32_t> widgetToNodeId_;
  uint32_t focusedNodeId_ = 0;
  std::shared_ptr<bool> aliveToken_ = std::make_shared<bool>(true);

  bool gtkAvailable_ = false;
  bool open_ = false;
  bool hidden_ = false;
  bool darkMode_ = true;
  bool destroying_ = false;
  uint32_t windowBgColor_ = 0x1e1e24ffu;
  std::string displayBackend_ = "wayland";

  int minWidth_ = 480;
  int minHeight_ = 360;
  float clientWidthDip_ = 1200.0f;
  float clientHeightDip_ = 800.0f;
  float requestedWidthDip_ = 1200.0f;
  float requestedHeightDip_ = 800.0f;
  uint64_t createdAtMs_ = 0;
  float dpiScale_ = 1.0f;
};

} // namespace ns::desktop
