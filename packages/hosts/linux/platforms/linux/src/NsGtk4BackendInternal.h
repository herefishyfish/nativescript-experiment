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
#include <vector>

namespace ns::desktop {

inline constexpr const char* kDefaultLinuxFontFamily = "Ubuntu Sans, Ubuntu, DejaVu Sans, Sans";

float gtkBitsToFloat(uint32_t bits);
float gtkClamp01(float v);
std::string gtkRgbaToCss(uint32_t rgba);
const char* cssBorderStyleName(uint8_t s);
bool gtkDecodeBase64DataUri(const std::string& uri, std::vector<uint8_t>& out);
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
  float scaleX = 1.0f;
  float scaleY = 1.0f;
  float rotateDeg = 0.0f;

  bool hasCssVisual = false;
  ns_visual_style_t cssVisual{};
};

struct GtkNodeEntry {
  uint32_t nodeId = 0;
  uint8_t opcode = WOP_VIEW;
  GtkWidget* widget = nullptr;       // Primary real GTK4 platform widget
  GtkWidget* container = nullptr;    // GtkFixed that receives children (widget itself or ScrollView inner GtkFixed)
  GtkCssProvider* cssProvider = nullptr;
  std::string cssClass;
  bool cssDirty = false;
  bool isAdopted = false;
  bool isDynamic = false;
  bool a11yApplied = false;
  std::shared_ptr<NsDesktopWidgetPlugin> plugin;

  // Widget-specific cached state
  bool tapControllerAttached = false;
  bool suppressSignals = false;
  float lastX = 0.0f;
  float lastY = 0.0f;
  float lastW = -1.0f;
  float lastH = -1.0f;
  int reqW = -1;
  int reqH = -1;

  // Text / Input metadata
  std::string text;
  std::string hint;
  bool textWrap = false;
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

  GtkNodeStyle style;
};

/**
 * Pure GTK4 real platform-view backend implementing `NsPlatformViewBackend`.
 * Every visible element is a genuine GTK4 `GtkWidget*` styled with `GtkCssProvider`,
 * measured via `gtk_widget_measure` / GTK4 PangoContext, laid out by Rust `ns-mason-core` v2
 * via `gtk_fixed_put` / `gtk_fixed_move` / `gtk_widget_set_size_request`, and screenshotted
 * directly from GTK4's own `GtkWidgetPaintable` + `GskRenderer` scene graph.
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
  NsDialogResult showDialog(const NsDialogOptions& opts) override;
  bool applyNodeA11y(uint32_t nodeId, const NsNodeA11y& a11y) override;
  bool hasNativeA11yApplied(uint32_t nodeId) const override;
  bool captureScreenshot(const std::string& pngPath, std::string& errOut) override;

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
  void simulateClick(float x, float y) override;
  void simulateMove(float x, float y) override;
  void simulateScroll(float x, float y, float deltaY, float deltaX) override;
  void simulateText(const std::string& utf8Text) override;
  void simulateKey(uint32_t keyCode) override;

private:
  // Internal helpers
  static uint64_t monotonicMs();
  static void drainGtkMainContext(int maxIter);
  static void unparentFromFixed(GtkWidget* widget);
  static bool isInteractiveWidget(GtkWidget* w);

  void applyGtkDarkMode();
  void updateWindowCss();
  void rebuildNodeCss(GtkNodeEntry& e);
  void applyLabelWrap(GtkNodeEntry& e);
  void syncScaleAdjustment(GtkNodeEntry& e);
  void syncProgressBar(GtkNodeEntry& e);
  void syncScrollAdjustments(GtkNodeEntry& e);
  void loadImageTexture(GtkNodeEntry& e, const std::string& src);
  void attachTapGesture(GtkNodeEntry& e);
  void attachFocusController(GtkWidget* widget);
  uint32_t findNodeIdForWidget(GtkWidget* w) const;
  uint32_t pickNodeAt(float x, float y, bool preferInteractive) const;
  uint32_t pickScrollNodeAt(float x, float y) const;
  bool isTransientWslgFallbackConfigure(int width, int height);
  void checkWindowAllocationResize();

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
  static void staticFocusEnterCb(GtkEventControllerFocus* ctrl, gpointer userData);
  static void staticFocusLeaveCb(GtkEventControllerFocus* ctrl, gpointer userData);

  NsDesktopEngine* engine_ = nullptr;
  GdkDisplay* display_ = nullptr;
  GtkWidget* window_ = nullptr;
  GtkWidget* windowContainer_ = nullptr;
  GtkCssProvider* windowCssProvider_ = nullptr;
  std::string windowCssClass_;
  guint tickCallbackId_ = 0;

  std::unordered_map<uint32_t, std::unique_ptr<GtkNodeEntry>> nodes_;
  std::unordered_map<GtkWidget*, uint32_t> widgetToNodeId_;
  uint32_t focusedNodeId_ = 0;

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
