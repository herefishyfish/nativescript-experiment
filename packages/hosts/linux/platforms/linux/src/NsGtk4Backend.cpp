#include "NsDesktopEngine.h"
#include "NsPlatformBackend.h"

#include <gdk/gdk.h>
#include <gdk/gdkkeysyms.h>
#include <gtk/gtk.h>
#include <pango/pango.h>

#include <algorithm>
#include <chrono>
#include <cmath>
#include <cstdint>
#include <cstdio>
#include <cstring>
#include <iomanip>
#include <memory>
#include <sstream>
#include <string>
#include <unordered_map>
#include <vector>

namespace ns::desktop {

namespace {

constexpr const char* kDefaultLinuxFontFamily = "Ubuntu Sans, Ubuntu, DejaVu Sans, Sans";

bool gGtkInitialized = false;
bool gGtkInitOk = false;

float bitsToFloat(uint32_t bits) {
  float f = 0.0f;
  std::memcpy(&f, &bits, sizeof(float));
  return f;
}

float clamp01(float v) {
  return v < 0.0f ? 0.0f : (v > 1.0f ? 1.0f : v);
}

std::string rgbaToCss(uint32_t rgba) {
  NsColorRgba c(rgba);
  std::ostringstream oss;
  oss << "rgba(" << static_cast<int>(c.r()) << "," << static_cast<int>(c.g()) << ","
      << static_cast<int>(c.b()) << "," << std::fixed << std::setprecision(4)
      << (static_cast<double>(c.a()) / 255.0) << ")";
  return oss.str();
}

const char* cssBorderStyleName(uint8_t s) {
  switch (s) {
    case NS_MASON_BORDER_SOLID: return "solid";
    case NS_MASON_BORDER_DASHED: return "dashed";
    case NS_MASON_BORDER_DOTTED: return "dotted";
    case NS_MASON_BORDER_DOUBLE: return "double";
    case NS_MASON_BORDER_GROOVE: return "groove";
    case NS_MASON_BORDER_RIDGE: return "ridge";
    case NS_MASON_BORDER_INSET: return "inset";
    case NS_MASON_BORDER_OUTSET: return "outset";
    default: return "none";
  }
}

bool decodeBase64DataUri(const std::string& uri, std::vector<uint8_t>& out) {
  size_t comma = uri.find(',');
  if (comma == std::string::npos) return false;
  static const int8_t kDec[128] = {
    -1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,
    -1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,62,-1,-1,-1,63,52,53,54,55,56,57,58,59,60,61,-1,-1,-1,-1,-1,-1,
    -1, 0, 1, 2, 3, 4, 5, 6, 7, 8, 9,10,11,12,13,14,15,16,17,18,19,20,21,22,23,24,25,-1,-1,-1,-1,-1,
    -1,26,27,28,29,30,31,32,33,34,35,36,37,38,39,40,41,42,43,44,45,46,47,48,49,50,51,-1,-1,-1,-1,-1
  };
  uint32_t buf = 0;
  int bits = 0;
  for (size_t i = comma + 1; i < uri.size(); ++i) {
    unsigned char c = static_cast<unsigned char>(uri[i]);
    if (c >= 128) continue;
    int8_t v = kDec[c];
    if (v < 0) continue;
    buf = (buf << 6) | static_cast<uint32_t>(v);
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      out.push_back(static_cast<uint8_t>((buf >> bits) & 0xffu));
    }
  }
  return !out.empty();
}

void loadCssProviderString(GtkCssProvider* provider, const std::string& css) {
  if (!provider) return;
#if GTK_CHECK_VERSION(4, 12, 0)
  gtk_css_provider_load_from_string(provider, css.c_str());
#else
  gtk_css_provider_load_from_data(provider, css.c_str(), static_cast<gssize>(css.size()));
#endif
}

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
  explicit Gtk4PlatformViewBackend(NsDesktopEngine* engine) : engine_(engine) {}

  ~Gtk4PlatformViewBackend() override {
    destroyWindow();
  }

  // --------------------------------------------------------------------------
  // Window Lifecycle
  // --------------------------------------------------------------------------

  bool createWindow(const NsWindowCreateOptions& opts, std::string& errOut) override {
    if (open_) {
      errOut = "Window already created";
      return false;
    }

    minWidth_ = std::max(240, opts.minWidth);
    minHeight_ = std::max(180, opts.minHeight);
    darkMode_ = opts.darkMode;
    hidden_ = opts.hidden;
    windowBgColor_ = opts.backgroundColor;
    clientWidthDip_ = static_cast<float>(std::max(160, opts.width));
    clientHeightDip_ = static_cast<float>(std::max(120, opts.height));
    requestedWidthDip_ = clientWidthDip_;
    requestedHeightDip_ = clientHeightDip_;
    createdAtMs_ = monotonicMs();

    if (!gGtkInitialized) {
      gGtkInitialized = true;
      // Avoid noisy Mesa/Vulkan EGL probing on WSLg when GSK_RENDERER is unset
      g_setenv("GSK_RENDERER", "cairo", FALSE);
      gGtkInitOk = (gtk_init_check() != FALSE);
    }
    gtkAvailable_ = gGtkInitOk;
    if (!gtkAvailable_) {
      errOut = "gtk_init_check() failed: no GTK4 display available (check DISPLAY / WAYLAND_DISPLAY)";
      return false;
    }

    display_ = gdk_display_get_default();
    if (display_) {
      const char* typeName = g_type_name(G_OBJECT_TYPE(display_));
      if (typeName && std::strstr(typeName, "Wayland") != nullptr) {
        displayBackend_ = "wayland";
      } else if (typeName && std::strstr(typeName, "X11") != nullptr) {
        displayBackend_ = "x11";
      } else if (typeName && std::strstr(typeName, "Broadway") != nullptr) {
        displayBackend_ = "broadway";
      } else if (typeName) {
        displayBackend_ = typeName;
      }
    }

    applyGtkDarkMode();

    window_ = gtk_window_new();
    if (!window_) {
      errOut = "gtk_window_new() failed";
      return false;
    }

    gtk_window_set_title(GTK_WINDOW(window_), opts.title.c_str());
    gtk_window_set_default_size(
      GTK_WINDOW(window_),
      static_cast<int>(std::round(clientWidthDip_)),
      static_cast<int>(std::round(clientHeightDip_))
    );
    gtk_window_set_resizable(GTK_WINDOW(window_), TRUE);

    windowCssClass_ = "ns-win-" + std::to_string(reinterpret_cast<uintptr_t>(this));
    gtk_widget_add_css_class(window_, windowCssClass_.c_str());

    windowContainer_ = gtk_fixed_new();
    gtk_widget_set_size_request(windowContainer_, minWidth_, minHeight_);
    gtk_widget_set_hexpand(windowContainer_, TRUE);
    gtk_widget_set_vexpand(windowContainer_, TRUE);
    gtk_widget_set_overflow(windowContainer_, GTK_OVERFLOW_HIDDEN);
    gtk_window_set_child(GTK_WINDOW(window_), windowContainer_);

    updateWindowCss();

    g_signal_connect(window_, "close-request", G_CALLBACK(staticCloseRequestCb), this);
    g_signal_connect(window_, "destroy", G_CALLBACK(staticDestroyCb), this);

    tickCallbackId_ = gtk_widget_add_tick_callback(window_, staticTickCb, this, nullptr);

    int scale = gtk_widget_get_scale_factor(window_);
    if (scale > 0) dpiScale_ = static_cast<float>(scale);

    if (!hidden_) {
      gtk_window_present(GTK_WINDOW(window_));
      drainGtkMainContext(32);
    } else {
      gtk_widget_realize(window_);
      drainGtkMainContext(8);
    }

    open_ = true;
    return true;
  }

  void destroyWindow() override {
    if (destroying_) return;
    destroying_ = true;
    open_ = false;

    // Destroy all managed native widgets cleanly
    std::vector<uint32_t> ids;
    ids.reserve(nodes_.size());
    for (const auto& kv : nodes_) {
      ids.push_back(kv.first);
    }
    for (uint32_t id : ids) {
      destroyNativeView(id);
    }
    nodes_.clear();
    widgetToNodeId_.clear();
    focusedNodeId_ = 0;

    if (windowCssProvider_) {
      if (display_) {
        gtk_style_context_remove_provider_for_display(
          display_, GTK_STYLE_PROVIDER(windowCssProvider_)
        );
      }
      g_object_unref(windowCssProvider_);
      windowCssProvider_ = nullptr;
    }

    if (window_) {
      GtkWidget* win = window_;
      if (tickCallbackId_ != 0) {
        gtk_widget_remove_tick_callback(win, tickCallbackId_);
        tickCallbackId_ = 0;
      }
      window_ = nullptr;
      windowContainer_ = nullptr;
      g_signal_handlers_disconnect_by_data(win, this);
      gtk_window_destroy(GTK_WINDOW(win));
      drainGtkMainContext(16);
    }

    destroying_ = false;
  }

  bool isOpen() const override { return open_; }

  void setTitle(const std::string& title) override {
    if (window_) {
      gtk_window_set_title(GTK_WINDOW(window_), title.c_str());
    }
  }

  void setDarkMode(bool dark) override {
    darkMode_ = dark;
    applyGtkDarkMode();
    updateWindowCss();
    for (auto& kv : nodes_) {
      if (kv.second && kv.second->isDynamic && kv.second->plugin && kv.second->widget) {
        kv.second->plugin->onDarkModeChanged(
          kv.first, reinterpret_cast<NsNativeViewHandle>(kv.second->widget), dark
        );
      }
    }
  }

  void resize(int width, int height) override {
    int w = std::max(minWidth_, width);
    int h = std::max(minHeight_, height);
    clientWidthDip_ = static_cast<float>(w);
    clientHeightDip_ = static_cast<float>(h);
    requestedWidthDip_ = clientWidthDip_;
    requestedHeightDip_ = clientHeightDip_;
    if (window_) {
      gtk_window_set_default_size(GTK_WINDOW(window_), w, h);
      gtk_widget_queue_resize(window_);
    }
  }

  bool pumpEvents() override {
    if (gtkAvailable_) {
      drainGtkMainContext(64);
      checkWindowAllocationResize();
    }
    return open_;
  }

  float getDpiScale() const override { return dpiScale_; }
  std::string getDisplayBackend() const override { return displayBackend_; }
  float getWidth() const override { return clientWidthDip_; }
  float getHeight() const override { return clientHeightDip_; }

  NsDialogResult showDialog(const NsDialogOptions& opts) override {
    NsDialogResult res{};
    res.backend = "gtk4-alert-dialog";
    if (hidden_ || !window_ || !gtk_widget_get_visible(window_)) {
      res.confirmed = true;
      res.nativeShown = false;
      return res;
    }

#if GTK_CHECK_VERSION(4, 10, 0)
    struct DialogState {
      bool done = false;
      int chosen = 0;
    } state{};

    std::string heading = opts.title.empty() ? "NativeScript" : opts.title;
    GtkAlertDialog* dlg = gtk_alert_dialog_new("%s", heading.c_str());
    if (!opts.message.empty()) {
      gtk_alert_dialog_set_detail(dlg, opts.message.c_str());
    }
    std::string okLabel = opts.okButtonText.empty() ? "OK" : opts.okButtonText;
    std::string cancelLabel = opts.cancelButtonText.empty() ? "Cancel" : opts.cancelButtonText;
    const bool isConfirm = (opts.kind == "confirm");
    if (isConfirm) {
      const char* buttons[] = {okLabel.c_str(), cancelLabel.c_str(), nullptr};
      gtk_alert_dialog_set_buttons(dlg, buttons);
      gtk_alert_dialog_set_default_button(dlg, 0);
      gtk_alert_dialog_set_cancel_button(dlg, 1);
    } else {
      const char* buttons[] = {okLabel.c_str(), nullptr};
      gtk_alert_dialog_set_buttons(dlg, buttons);
      gtk_alert_dialog_set_default_button(dlg, 0);
      gtk_alert_dialog_set_cancel_button(dlg, 0);
    }

    auto onChosen = +[](GObject* source, GAsyncResult* result, gpointer userData) {
      auto* st = static_cast<DialogState*>(userData);
      GError* err = nullptr;
      int idx = gtk_alert_dialog_choose_finish(GTK_ALERT_DIALOG(source), result, &err);
      if (err) {
        g_error_free(err);
        st->chosen = -1;
      } else {
        st->chosen = idx;
      }
      st->done = true;
    };

    gtk_alert_dialog_choose(dlg, GTK_WINDOW(window_), nullptr, onChosen, &state);
    while (!state.done && open_) {
      g_main_context_iteration(nullptr, TRUE);
    }
    g_object_unref(dlg);
    res.nativeShown = true;
    res.confirmed = (state.chosen == 0);
    return res;
#else
    res.confirmed = true;
    res.nativeShown = false;
    return res;
#endif
  }

  bool applyNodeA11y(uint32_t nodeId, const NsNodeA11y& a11y) override {
    auto it = nodes_.find(nodeId);
    if (it == nodes_.end() || !it->second->widget) return false;
    auto& e = *it->second;

    const bool isEnabled = a11y.enabled && (a11y.state != A11Y_STATE_DISABLED);
    gtk_widget_set_sensitive(e.widget, isEnabled ? TRUE : FALSE);

    GtkAccessible* acc = GTK_ACCESSIBLE(e.widget);
    if (!a11y.label.empty()) {
      gtk_accessible_update_property(
        acc, GTK_ACCESSIBLE_PROPERTY_LABEL, a11y.label.c_str(), -1
      );
    }
    if (!a11y.hint.empty()) {
      gtk_accessible_update_property(
        acc, GTK_ACCESSIBLE_PROPERTY_DESCRIPTION, a11y.hint.c_str(), -1
      );
    }
    if (!a11y.value.empty()) {
      gtk_accessible_update_property(
        acc, GTK_ACCESSIBLE_PROPERTY_VALUE_TEXT, a11y.value.c_str(), -1
      );
    }
    if (a11y.heading) {
      gtk_accessible_update_property(acc, GTK_ACCESSIBLE_PROPERTY_LEVEL, 2, -1);
    }
    if (!a11y.identifier.empty()) {
      gtk_widget_set_name(e.widget, a11y.identifier.c_str());
    }

    gtk_accessible_update_state(
      acc,
      GTK_ACCESSIBLE_STATE_DISABLED, isEnabled ? FALSE : TRUE,
      GTK_ACCESSIBLE_STATE_HIDDEN, a11y.hidden ? TRUE : FALSE,
      GTK_ACCESSIBLE_STATE_SELECTED, a11y.state == A11Y_STATE_SELECTED ? TRUE : FALSE,
      -1
    );
    if (a11y.state == A11Y_STATE_CHECKED) {
      gtk_accessible_update_state(
        acc, GTK_ACCESSIBLE_STATE_CHECKED, GTK_ACCESSIBLE_TRISTATE_TRUE, -1
      );
    } else if (a11y.state == A11Y_STATE_UNCHECKED) {
      gtk_accessible_update_state(
        acc, GTK_ACCESSIBLE_STATE_CHECKED, GTK_ACCESSIBLE_TRISTATE_FALSE, -1
      );
    }

    e.a11yApplied = true;
    return true;
  }

  bool hasNativeA11yApplied(uint32_t nodeId) const override {
    auto it = nodes_.find(nodeId);
    return it != nodes_.end() && it->second->a11yApplied;
  }

  bool captureScreenshot(const std::string& pngPath, std::string& errOut) override {
    if (!window_ || !windowContainer_) {
      errOut = "Cannot capture screenshot: GTK4 window is closed";
      return false;
    }

    flushPresentation();

    int w = gtk_widget_get_width(windowContainer_);
    int h = gtk_widget_get_height(windowContainer_);
    if (w <= 0 || h <= 0) {
      w = std::max(1, static_cast<int>(std::round(clientWidthDip_)));
      h = std::max(1, static_cast<int>(std::round(clientHeightDip_)));
      if (!gtk_widget_get_visible(window_)) {
        gtk_widget_set_visible(window_, TRUE);
      }
      if (!gtk_widget_get_realized(window_)) {
        gtk_widget_realize(window_);
      }
      gtk_widget_allocate(windowContainer_, w, h, -1, nullptr);
      drainGtkMainContext(16);
      int allocW = gtk_widget_get_width(windowContainer_);
      int allocH = gtk_widget_get_height(windowContainer_);
      if (allocW > 0 && allocH > 0) {
        w = allocW;
        h = allocH;
      }
    }

    // Snapshot the REAL GTK4 widget tree via GtkWidgetPaintable + GskRenderer!
    GdkPaintable* paintable = gtk_widget_paintable_new(windowContainer_);
    if (!paintable) {
      errOut = "gtk_widget_paintable_new() failed";
      return false;
    }

    GtkSnapshot* snapshot = gtk_snapshot_new();
    // Fill window background behind root widget in case root has transparent pixels
    {
      NsColorRgba bg(windowBgColor_);
      GdkRGBA gdkBg{bg.rf(), bg.gf(), bg.bf(), bg.a() > 0 ? bg.af() : 1.0f};
      graphene_rect_t bgRect = GRAPHENE_RECT_INIT(0.0f, 0.0f, static_cast<float>(w), static_cast<float>(h));
      gtk_snapshot_append_color(snapshot, &gdkBg, &bgRect);
    }
    gdk_paintable_snapshot(paintable, snapshot, static_cast<double>(w), static_cast<double>(h));
    GskRenderNode* renderNode = gtk_snapshot_free_to_node(snapshot);
    g_object_unref(paintable);

    if (!renderNode) {
      errOut = "gtk_snapshot_free_to_node() returned null (widget tree produced empty snapshot)";
      return false;
    }

    GskRenderer* renderer = gsk_cairo_renderer_new();
    if (!renderer) {
      gsk_render_node_unref(renderNode);
      errOut = "gsk_cairo_renderer_new() failed";
      return false;
    }

    GError* rErr = nullptr;
    if (!gsk_renderer_realize(renderer, nullptr, &rErr)) {
      errOut = std::string("gsk_renderer_realize() failed: ") + (rErr ? rErr->message : "unknown");
      if (rErr) g_error_free(rErr);
      g_object_unref(renderer);
      gsk_render_node_unref(renderNode);
      return false;
    }

    graphene_rect_t viewport = GRAPHENE_RECT_INIT(0.0f, 0.0f, static_cast<float>(w), static_cast<float>(h));
    GdkTexture* texture = gsk_renderer_render_texture(renderer, renderNode, &viewport);
    gsk_renderer_unrealize(renderer);
    g_object_unref(renderer);
    gsk_render_node_unref(renderNode);

    if (!texture) {
      errOut = "gsk_renderer_render_texture() returned null";
      return false;
    }

    gboolean ok = gdk_texture_save_to_png(texture, pngPath.c_str());
    g_object_unref(texture);

    if (!ok) {
      errOut = "gdk_texture_save_to_png() failed for " + pngPath;
      return false;
    }
    return true;
  }

  // --------------------------------------------------------------------------
  // Real Native Platform View Lifecycle
  // --------------------------------------------------------------------------

  bool createNativeView(uint32_t nodeId, uint8_t widgetOpcode, uint32_t /*flags*/) override {
    if (!gtkAvailable_ || nodeId == 0) return false;
    if (nodes_.find(nodeId) != nodes_.end()) return true;

    auto entry = std::make_unique<GtkNodeEntry>();
    entry->nodeId = nodeId;
    entry->opcode = widgetOpcode;
    entry->cssClass = "ns-n-" + std::to_string(nodeId);

    GtkWidget* widget = nullptr;
    GtkWidget* container = nullptr;

    switch (widgetOpcode) {
      case WOP_TEXT:
      case WOP_STD_LABEL: {
        widget = gtk_label_new("");
        gtk_label_set_xalign(GTK_LABEL(widget), 0.0f);
        gtk_label_set_yalign(GTK_LABEL(widget), 0.5f);
        gtk_label_set_ellipsize(GTK_LABEL(widget), PANGO_ELLIPSIZE_END);
        gtk_widget_set_overflow(widget, GTK_OVERFLOW_HIDDEN);
        break;
      }

      case WOP_BUTTON:
      case WOP_STD_BUTTON: {
        widget = gtk_button_new_with_label("");
        g_signal_connect(widget, "clicked", G_CALLBACK(staticButtonClickedCb), this);
        break;
      }

      case WOP_INPUT:
      case WOP_STD_TEXT_FIELD:
      case WOP_STD_SEARCH_BAR: {
        widget = gtk_entry_new();
        g_signal_connect(widget, "changed", G_CALLBACK(staticEntryChangedCb), this);
        attachFocusController(widget);
        break;
      }

      case WOP_STD_TEXT_VIEW: {
        widget = gtk_text_view_new();
        gtk_text_view_set_wrap_mode(GTK_TEXT_VIEW(widget), GTK_WRAP_WORD_CHAR);
        GtkTextBuffer* buf = gtk_text_view_get_buffer(GTK_TEXT_VIEW(widget));
        if (buf) {
          g_object_set_data(G_OBJECT(buf), "ns-node-id", GUINT_TO_POINTER(nodeId));
          g_signal_connect(buf, "changed", G_CALLBACK(staticTextBufferChangedCb), this);
        }
        attachFocusController(widget);
        break;
      }

      case WOP_SWITCH:
      case WOP_STD_SWITCH: {
        widget = gtk_switch_new();
        g_signal_connect(widget, "state-set", G_CALLBACK(staticSwitchStateSetCb), this);
        break;
      }

      case WOP_SLIDER:
      case WOP_STD_SLIDER: {
        widget = gtk_scale_new_with_range(GTK_ORIENTATION_HORIZONTAL, 0.0, 100.0, 1.0);
        gtk_scale_set_draw_value(GTK_SCALE(widget), FALSE);
        g_signal_connect(widget, "value-changed", G_CALLBACK(staticScaleValueChangedCb), this);
        break;
      }

      case WOP_PROGRESS:
      case WOP_STD_PROGRESS: {
        widget = gtk_progress_bar_new();
        gtk_progress_bar_set_fraction(GTK_PROGRESS_BAR(widget), 0.0);
        break;
      }

      case WOP_ACTIVITY_INDICATOR:
      case WOP_STD_ACTIVITY: {
        widget = gtk_spinner_new();
        break;
      }

      case WOP_SCROLL:
      case WOP_STD_SCROLL: {
        widget = gtk_scrolled_window_new();
        gtk_scrolled_window_set_policy(
          GTK_SCROLLED_WINDOW(widget), GTK_POLICY_NEVER, GTK_POLICY_AUTOMATIC
        );
        gtk_scrolled_window_set_propagate_natural_width(GTK_SCROLLED_WINDOW(widget), FALSE);
        gtk_scrolled_window_set_propagate_natural_height(GTK_SCROLLED_WINDOW(widget), FALSE);
        gtk_scrolled_window_set_overlay_scrolling(GTK_SCROLLED_WINDOW(widget), TRUE);

        container = gtk_fixed_new();
        gtk_scrolled_window_set_child(GTK_SCROLLED_WINDOW(widget), container);

        GtkAdjustment* hadj = gtk_scrolled_window_get_hadjustment(GTK_SCROLLED_WINDOW(widget));
        GtkAdjustment* vadj = gtk_scrolled_window_get_vadjustment(GTK_SCROLLED_WINDOW(widget));
        if (hadj) {
          g_object_set_data(G_OBJECT(hadj), "ns-node-id", GUINT_TO_POINTER(nodeId));
          g_signal_connect(hadj, "value-changed", G_CALLBACK(staticScrollAdjChangedCb), this);
        }
        if (vadj) {
          g_object_set_data(G_OBJECT(vadj), "ns-node-id", GUINT_TO_POINTER(nodeId));
          g_signal_connect(vadj, "value-changed", G_CALLBACK(staticScrollAdjChangedCb), this);
        }
        break;
      }

      case WOP_IMAGE:
      case WOP_STD_IMAGE: {
        widget = gtk_picture_new();
        gtk_picture_set_can_shrink(GTK_PICTURE(widget), TRUE);
        gtk_picture_set_content_fit(GTK_PICTURE(widget), GTK_CONTENT_FIT_CONTAIN);
        break;
      }

      default: {
        widget = gtk_fixed_new();
        container = widget;
        break;
      }
    }

    if (!widget) return false;
    g_object_ref_sink(widget);
    gtk_widget_add_css_class(widget, entry->cssClass.c_str());
    g_object_set_data(G_OBJECT(widget), "ns-node-id", GUINT_TO_POINTER(nodeId));

    entry->widget = widget;
    entry->container = container;
    widgetToNodeId_[widget] = nodeId;
    if (container && container != widget) {
      widgetToNodeId_[container] = nodeId;
    }

    nodes_.emplace(nodeId, std::move(entry));
    return true;
  }

  bool createDynamicNativeView(
    uint32_t nodeId,
    const std::shared_ptr<NsDesktopWidgetPlugin>& plugin,
    uint32_t createFlags
  ) override {
    if (!gtkAvailable_ || !plugin || nodeId == 0) return false;
    if (nodes_.find(nodeId) != nodes_.end()) return true;

    NsNativeViewHandle parentHandle = reinterpret_cast<NsNativeViewHandle>(windowContainer_);
    NsNativeViewHandle rawHandle = plugin->createView(nodeId, parentHandle, createFlags);
    if (rawHandle == 0) return false;

    auto* widget = reinterpret_cast<GtkWidget*>(rawHandle);
    if (!GTK_IS_WIDGET(widget)) return false;
    g_object_ref_sink(widget);

    auto entry = std::make_unique<GtkNodeEntry>();
    entry->nodeId = nodeId;
    entry->opcode = WOP_DYNAMIC;
    entry->widget = widget;
    entry->container = GTK_IS_FIXED(widget) ? widget : nullptr;
    entry->cssClass = "ns-n-" + std::to_string(nodeId);
    entry->isDynamic = true;
    entry->plugin = plugin;

    gtk_widget_add_css_class(widget, entry->cssClass.c_str());
    g_object_set_data(G_OBJECT(widget), "ns-node-id", GUINT_TO_POINTER(nodeId));
    widgetToNodeId_[widget] = nodeId;
    plugin->onDarkModeChanged(nodeId, reinterpret_cast<NsNativeViewHandle>(widget), darkMode_);
    nodes_.emplace(nodeId, std::move(entry));
    return true;
  }

  NsNativeViewHandle getNativeParentHandle(uint32_t parentNodeId) const override {
    if (parentNodeId == 0) {
      return reinterpret_cast<NsNativeViewHandle>(windowContainer_);
    }
    auto it = nodes_.find(parentNodeId);
    if (it == nodes_.end()) return reinterpret_cast<NsNativeViewHandle>(windowContainer_);
    GtkWidget* target = it->second->container ? it->second->container : it->second->widget;
    return reinterpret_cast<NsNativeViewHandle>(target ? target : windowContainer_);
  }

  bool adoptNativeView(uint32_t nodeId, NsNativeViewHandle platformHandle) override {
    if (!gtkAvailable_ || nodeId == 0) return false;

    auto existing = nodes_.find(nodeId);
    if (platformHandle == 0) {
      if (existing != nodes_.end()) {
        destroyNativeView(nodeId);
      }
      return true;
    }

    auto* widget = reinterpret_cast<GtkWidget*>(platformHandle);
    if (!GTK_IS_WIDGET(widget)) return false;

    if (existing != nodes_.end()) {
      destroyNativeView(nodeId);
    }

    g_object_ref_sink(widget);
    auto entry = std::make_unique<GtkNodeEntry>();
    entry->nodeId = nodeId;
    entry->opcode = WOP_STD_VIEW_HOST;
    entry->widget = widget;
    entry->container = GTK_IS_FIXED(widget) ? widget : nullptr;
    entry->cssClass = "ns-n-" + std::to_string(nodeId);
    entry->isAdopted = true;

    gtk_widget_add_css_class(widget, entry->cssClass.c_str());
    g_object_set_data(G_OBJECT(widget), "ns-node-id", GUINT_TO_POINTER(nodeId));
    widgetToNodeId_[widget] = nodeId;
    nodes_.emplace(nodeId, std::move(entry));
    return true;
  }

  void destroyNativeView(uint32_t nodeId) override {
    auto it = nodes_.find(nodeId);
    if (it == nodes_.end()) return;
    auto& e = *it->second;

    if (focusedNodeId_ == nodeId) {
      focusedNodeId_ = 0;
    }

    if (e.cssProvider) {
      if (display_) {
        gtk_style_context_remove_provider_for_display(
          display_, GTK_STYLE_PROVIDER(e.cssProvider)
        );
      }
      g_object_unref(e.cssProvider);
      e.cssProvider = nullptr;
    }

    if (e.widget) {
      g_signal_handlers_disconnect_by_data(e.widget, this);
      if (GTK_IS_TEXT_VIEW(e.widget)) {
        GtkTextBuffer* buf = gtk_text_view_get_buffer(GTK_TEXT_VIEW(e.widget));
        if (buf) g_signal_handlers_disconnect_by_data(buf, this);
      } else if (GTK_IS_SCROLLED_WINDOW(e.widget)) {
        GtkAdjustment* hadj = gtk_scrolled_window_get_hadjustment(GTK_SCROLLED_WINDOW(e.widget));
        GtkAdjustment* vadj = gtk_scrolled_window_get_vadjustment(GTK_SCROLLED_WINDOW(e.widget));
        if (hadj) g_signal_handlers_disconnect_by_data(hadj, this);
        if (vadj) g_signal_handlers_disconnect_by_data(vadj, this);
      }

      unparentFromFixed(e.widget);
      widgetToNodeId_.erase(e.widget);
      if (e.container && e.container != e.widget) {
        widgetToNodeId_.erase(e.container);
      }

      if (e.isDynamic && e.plugin) {
        NsNativeViewHandle h = reinterpret_cast<NsNativeViewHandle>(e.widget);
        e.plugin->destroyView(nodeId, h);
        g_object_unref(e.widget);
      } else {
        g_object_unref(e.widget);
      }
      e.widget = nullptr;
      e.container = nullptr;
    }

    nodes_.erase(it);
  }

  void attachChild(uint32_t parentId, uint32_t childId, int32_t /*index*/) override {
    auto cit = nodes_.find(childId);
    if (cit == nodes_.end() || !cit->second->widget) return;
    GtkWidget* childWidget = cit->second->widget;

    GtkWidget* targetFixed = nullptr;
    if (parentId == 0) {
      targetFixed = windowContainer_;
    } else {
      auto pit = nodes_.find(parentId);
      if (pit != nodes_.end() && pit->second->container) {
        targetFixed = pit->second->container;
      }
    }
    if (!targetFixed || !GTK_IS_FIXED(targetFixed)) return;

    GtkWidget* curParent = gtk_widget_get_parent(childWidget);
    if (curParent == targetFixed) return;
    if (curParent) {
      unparentFromFixed(childWidget);
    }
    gtk_fixed_put(
      GTK_FIXED(targetFixed),
      childWidget,
      static_cast<double>(cit->second->lastX),
      static_cast<double>(cit->second->lastY)
    );
  }

  void detachChild(uint32_t parentId, uint32_t childId) override {
    auto cit = nodes_.find(childId);
    if (cit == nodes_.end() || !cit->second->widget) return;
    (void)parentId;
    unparentFromFixed(cit->second->widget);
  }

  void applyFrame(
    uint32_t nodeId,
    float x,
    float y,
    float w,
    float h,
    bool clipped
  ) override {
    auto it = nodes_.find(nodeId);
    if (it == nodes_.end() || !it->second->widget) return;
    auto& e = *it->second;

    e.lastX = x;
    e.lastY = y;
    e.lastW = w;
    e.lastH = h;

    int iw = std::max(0, static_cast<int>(std::round(w)));
    int ih = std::max(0, static_cast<int>(std::round(h)));
    e.reqW = iw;
    e.reqH = ih;

    gtk_widget_set_size_request(e.widget, iw, ih);

    // Note: Labels and containers respect clipping; interactive controls keep default overflow unless clipped
    if (clipped || GTK_IS_LABEL(e.widget) || GTK_IS_PICTURE(e.widget)) {
      gtk_widget_set_overflow(e.widget, GTK_OVERFLOW_HIDDEN);
    } else if (GTK_IS_FIXED(e.widget)) {
      gtk_widget_set_overflow(e.widget, GTK_OVERFLOW_VISIBLE);
    }

    GtkWidget* parent = gtk_widget_get_parent(e.widget);
    if (parent && GTK_IS_FIXED(parent)) {
      gtk_fixed_move(
        GTK_FIXED(parent),
        e.widget,
        static_cast<double>(std::round(x)),
        static_cast<double>(std::round(y))
      );
    }

    if (GTK_IS_SCROLLED_WINDOW(e.widget)) {
      syncScrollAdjustments(e);
    }

    if (e.isDynamic && e.plugin && e.widget) {
      e.plugin->onFrameApplied(nodeId, reinterpret_cast<NsNativeViewHandle>(e.widget), w, h);
    }

    if (e.cssDirty) {
      rebuildNodeCss(e);
    }
  }

  void endLayoutBatch() override {
    for (auto& kv : nodes_) {
      if (kv.second->cssDirty) {
        rebuildNodeCss(*kv.second);
      }
    }
  }

  void flushPresentation() override {
    for (auto& kv : nodes_) {
      if (kv.second->cssDirty) {
        rebuildNodeCss(*kv.second);
      }
    }
    if (window_) {
      gtk_widget_queue_allocate(window_);
      gtk_widget_queue_draw(window_);
      drainGtkMainContext(16);
    }
  }

  // --------------------------------------------------------------------------
  // Real Native Property Setters
  // --------------------------------------------------------------------------

  void setHostProp(
    uint32_t nodeId,
    uint8_t opcode,
    uint16_t propId,
    uint32_t arg0,
    uint32_t arg1,
    const uint8_t* slabData,
    uint32_t slabLen
  ) override {
    auto it = nodes_.find(nodeId);
    if (it == nodes_.end() || !it->second->widget) return;
    auto& e = *it->second;
    (void)arg1;

    switch (opcode) {
      case OP_HOST_SET_BG_COLOR:
        e.style.hasBgColor = true;
        e.style.bgColor = arg0;
        e.cssDirty = true;
        break;

      case OP_HOST_SET_OPACITY:
        e.style.opacity = clamp01(bitsToFloat(arg0));
        if (e.style.visibility != 1) {
          gtk_widget_set_opacity(e.widget, static_cast<double>(e.style.opacity));
        }
        break;

      case OP_HOST_SET_VISIBILITY: {
        uint8_t vis = static_cast<uint8_t>(arg0 & 0xffu);
        e.style.visibility = vis;
        if (vis == 2) {
          gtk_widget_set_visible(e.widget, FALSE);
        } else if (vis == 1) {
          gtk_widget_set_visible(e.widget, TRUE);
          gtk_widget_set_opacity(e.widget, 0.0);
        } else {
          gtk_widget_set_visible(e.widget, TRUE);
          gtk_widget_set_opacity(e.widget, static_cast<double>(e.style.opacity));
        }
        break;
      }

      case OP_HOST_SET_CLIP:
        gtk_widget_set_overflow(
          e.widget, (arg0 != 0u) ? GTK_OVERFLOW_HIDDEN : GTK_OVERFLOW_VISIBLE
        );
        break;

      case OP_HOST_SET_A11Y_STR: {
        if (slabData && slabLen > 0u) {
          std::string s(reinterpret_cast<const char*>(slabData), slabLen);
          if (propId == A11Y_LABEL) {
            gtk_accessible_update_property(
              GTK_ACCESSIBLE(e.widget), GTK_ACCESSIBLE_PROPERTY_LABEL, s.c_str(), -1
            );
          } else if (propId == A11Y_HINT) {
            gtk_accessible_update_property(
              GTK_ACCESSIBLE(e.widget), GTK_ACCESSIBLE_PROPERTY_DESCRIPTION, s.c_str(), -1
            );
          }
        }
        break;
      }

      case OP_HOST_SET_TRANSFORM: {
        float v = bitsToFloat(arg0);
        if (propId == TF_SCALE_X) {
          e.style.scaleX = v;
          e.style.hasTransform = true;
          e.cssDirty = true;
        } else if (propId == TF_SCALE_Y) {
          e.style.scaleY = v;
          e.style.hasTransform = true;
          e.cssDirty = true;
        } else if (propId == TF_ROTATE) {
          e.style.rotateDeg = v;
          e.style.hasTransform = true;
          e.cssDirty = true;
        } else if (propId == TF_RESET) {
          e.style.scaleX = 1.0f;
          e.style.scaleY = 1.0f;
          e.style.rotateDeg = 0.0f;
          e.style.hasTransform = false;
          e.cssDirty = true;
        }
        break;
      }

      default:
        break;
    }

    if (e.cssDirty) {
      rebuildNodeCss(e);
    }
  }

  void setWidgetProp(
    uint32_t nodeId,
    uint8_t opcode,
    uint16_t propId,
    uint32_t arg0,
    uint32_t arg1
  ) override {
    auto it = nodes_.find(nodeId);
    if (it == nodes_.end() || !it->second->widget) return;
    auto& e = *it->second;

    // View visual props (shared across all widgets)
    if (opcode == WOP_VIEW || (opcode >= WOP_STD_CONTENT && opcode <= WOP_STD_ABSOLUTE) || opcode == WOP_STD_VIEW_HOST) {
      switch (propId) {
        case VP_CORNER_RADIUS:
          e.style.cornerRadius = std::max(0.0f, bitsToFloat(arg0));
          e.cssDirty = true;
          break;
        case VP_BORDER_WIDTH:
          e.style.borderWidth = std::max(0.0f, bitsToFloat(arg0));
          e.cssDirty = true;
          break;
        case VP_BORDER_COLOR:
          e.style.borderColor = arg0;
          e.cssDirty = true;
          break;
        case VP_TAP_ENABLED:
          if (arg0 != 0u && !e.tapControllerAttached) {
            attachTapGesture(e);
          }
          break;
        default:
          break;
      }
      if (e.cssDirty) rebuildNodeCss(e);
      return;
    }

    // Text / Button / Input numeric props
    if (opcode == WOP_TEXT || opcode == WOP_STD_LABEL ||
        opcode == WOP_BUTTON || opcode == WOP_STD_BUTTON ||
        opcode == WOP_INPUT || opcode == WOP_STD_TEXT_FIELD ||
        opcode == WOP_STD_TEXT_VIEW || opcode == WOP_STD_SEARCH_BAR) {
      switch (propId) {
        case TP_FONT_SIZE: {
          float fs = bitsToFloat(arg0);
          if (std::isfinite(fs) && fs >= 4.0f) {
            e.style.fontSize = fs;
            e.cssDirty = true;
          }
          break;
        }
        case TP_COLOR:
          e.style.hasTextColor = true;
          e.style.textColor = arg0;
          e.cssDirty = true;
          break;
        case TP_TEXT_ALIGN: {
          e.textAlign = static_cast<int>(arg0);
          if (GTK_IS_LABEL(e.widget)) {
            float xa = 0.0f;
            GtkJustification just = GTK_JUSTIFY_LEFT;
            if (e.textAlign == 1) { xa = 0.5f; just = GTK_JUSTIFY_CENTER; }
            else if (e.textAlign == 2) { xa = 1.0f; just = GTK_JUSTIFY_RIGHT; }
            else if (e.textAlign == 3) { xa = 0.0f; just = GTK_JUSTIFY_FILL; }
            gtk_label_set_xalign(GTK_LABEL(e.widget), xa);
            gtk_label_set_justify(GTK_LABEL(e.widget), just);
          } else if (GTK_IS_ENTRY(e.widget)) {
            float xa = (e.textAlign == 1) ? 0.5f : (e.textAlign == 2 ? 1.0f : 0.0f);
            gtk_entry_set_alignment(GTK_ENTRY(e.widget), xa);
          }
          break;
        }
        case TP_VERTICAL_ALIGN: {
          e.verticalAlign = static_cast<int>(arg0);
          if (GTK_IS_LABEL(e.widget)) {
            float ya = (e.verticalAlign == 0) ? 0.0f : (e.verticalAlign == 2 ? 1.0f : 0.5f);
            gtk_label_set_yalign(GTK_LABEL(e.widget), ya);
          }
          break;
        }
        case TP_MAX_LINES:
          e.maxLines = static_cast<int>(arg0);
          if (GTK_IS_LABEL(e.widget)) {
            gtk_label_set_lines(GTK_LABEL(e.widget), e.maxLines > 0 ? e.maxLines : -1);
            if (e.maxLines > 0) {
              gtk_label_set_ellipsize(GTK_LABEL(e.widget), PANGO_ELLIPSIZE_END);
            }
          }
          break;
        case TP_FONT_WEIGHT:
          e.style.fontWeight = std::clamp(static_cast<int>(arg0), 100, 900);
          e.cssDirty = true;
          break;
        case TP_FONT_ITALIC:
          e.style.fontItalic = (arg0 != 0u);
          e.cssDirty = true;
          break;
        case TP_TEXT_WRAP:
          e.textWrap = (arg0 != 0u);
          if (GTK_IS_LABEL(e.widget)) {
            gtk_label_set_wrap(GTK_LABEL(e.widget), e.textWrap ? TRUE : FALSE);
            gtk_label_set_wrap_mode(GTK_LABEL(e.widget), PANGO_WRAP_WORD_CHAR);
            gtk_label_set_ellipsize(
              GTK_LABEL(e.widget),
              (e.textWrap && e.maxLines <= 0) ? PANGO_ELLIPSIZE_NONE : PANGO_ELLIPSIZE_END
            );
          }
          break;
        case IP_PLACEHOLDER_COLOR:
          e.style.hasPlaceholderColor = true;
          e.style.placeholderColor = arg0;
          e.cssDirty = true;
          break;
        case IP_EDITABLE:
          if (GTK_IS_EDITABLE(e.widget)) {
            gtk_editable_set_editable(GTK_EDITABLE(e.widget), arg0 != 0u ? TRUE : FALSE);
          } else if (GTK_IS_TEXT_VIEW(e.widget)) {
            gtk_text_view_set_editable(GTK_TEXT_VIEW(e.widget), arg0 != 0u ? TRUE : FALSE);
          }
          break;
        case IP_SECURE:
          e.secure = (arg0 != 0u);
          if (GTK_IS_ENTRY(e.widget)) {
            gtk_entry_set_visibility(GTK_ENTRY(e.widget), e.secure ? FALSE : TRUE);
            if (e.secure) {
              gtk_entry_set_invisible_char(GTK_ENTRY(e.widget), 0x2022u);
            }
          }
          break;
        case IP_MAX_LENGTH:
          if (GTK_IS_ENTRY(e.widget)) {
            gtk_entry_set_max_length(GTK_ENTRY(e.widget), static_cast<int>(arg0));
          }
          break;
        case IP_FOCUS:
          if (arg0 != 0u) {
            gtk_widget_grab_focus(e.widget);
            focusedNodeId_ = nodeId;
          }
          break;
        default:
          break;
      }
      if (e.cssDirty) rebuildNodeCss(e);
      return;
    }

    // Switch
    if (opcode == WOP_SWITCH || opcode == WOP_STD_SWITCH) {
      if (propId == SWP_CHECKED && GTK_IS_SWITCH(e.widget)) {
        gboolean active = (arg0 != 0u) ? TRUE : FALSE;
        e.suppressSignals = true;
        gtk_switch_set_active(GTK_SWITCH(e.widget), active);
        gtk_switch_set_state(GTK_SWITCH(e.widget), active);
        e.suppressSignals = false;
      } else if (propId == SWP_ACCENT_COLOR) {
        e.style.hasAccentColor = true;
        e.style.accentColor = arg0;
        e.cssDirty = true;
      } else if (propId == SWP_OFF_BG_COLOR) {
        e.style.hasOffBgColor = true;
        e.style.offBgColor = arg0;
        e.cssDirty = true;
      } else if (propId == SWP_ENABLED) {
        gtk_widget_set_sensitive(e.widget, arg0 != 0u ? TRUE : FALSE);
      }
      if (e.cssDirty) rebuildNodeCss(e);
      return;
    }

    // Slider
    if (opcode == WOP_SLIDER || opcode == WOP_STD_SLIDER) {
      if (propId == SLP_VALUE) {
        e.value = bitsToFloat(arg0);
        syncScaleAdjustment(e);
      } else if (propId == SLP_MIN_VALUE) {
        e.minValue = bitsToFloat(arg0);
        syncScaleAdjustment(e);
      } else if (propId == SLP_MAX_VALUE) {
        e.maxValue = bitsToFloat(arg0);
        syncScaleAdjustment(e);
      } else if (propId == SLP_STEP) {
        e.step = std::max(0.001f, bitsToFloat(arg0));
        syncScaleAdjustment(e);
      } else if (propId == SLP_ACCENT_COLOR) {
        e.style.hasAccentColor = true;
        e.style.accentColor = arg0;
        e.cssDirty = true;
      } else if (propId == SLP_ENABLED) {
        gtk_widget_set_sensitive(e.widget, arg0 != 0u ? TRUE : FALSE);
      }
      if (e.cssDirty) rebuildNodeCss(e);
      return;
    }

    // Progress
    if (opcode == WOP_PROGRESS || opcode == WOP_STD_PROGRESS) {
      if (propId == PRP_VALUE) {
        e.value = bitsToFloat(arg0);
        syncProgressBar(e);
      } else if (propId == PRP_MAX_VALUE) {
        e.maxValue = std::max(0.001f, bitsToFloat(arg0));
        syncProgressBar(e);
      } else if (propId == PRP_ACCENT_COLOR) {
        e.style.hasAccentColor = true;
        e.style.accentColor = arg0;
        e.cssDirty = true;
      } else if (propId == PRP_TRACK_COLOR) {
        e.style.hasTrackColor = true;
        e.style.trackColor = arg0;
        e.cssDirty = true;
      }
      if (e.cssDirty) rebuildNodeCss(e);
      return;
    }

    // ActivityIndicator
    if (opcode == WOP_ACTIVITY_INDICATOR || opcode == WOP_STD_ACTIVITY) {
      if (propId == ACP_BUSY && GTK_IS_SPINNER(e.widget)) {
        if (arg0 != 0u) gtk_spinner_start(GTK_SPINNER(e.widget));
        else gtk_spinner_stop(GTK_SPINNER(e.widget));
      } else if (propId == ACP_ACCENT_COLOR) {
        e.style.hasAccentColor = true;
        e.style.accentColor = arg0;
        e.cssDirty = true;
      }
      if (e.cssDirty) rebuildNodeCss(e);
      return;
    }

    // ScrollView
    if (opcode == WOP_SCROLL || opcode == WOP_STD_SCROLL) {
      if (GTK_IS_SCROLLED_WINDOW(e.widget)) {
        if (propId == SCP_ORIENTATION) {
          e.scrollOrientation = static_cast<int>(arg0);
          if (e.scrollOrientation == 1) {
            gtk_scrolled_window_set_policy(
              GTK_SCROLLED_WINDOW(e.widget), GTK_POLICY_AUTOMATIC, GTK_POLICY_NEVER
            );
          } else {
            gtk_scrolled_window_set_policy(
              GTK_SCROLLED_WINDOW(e.widget), GTK_POLICY_NEVER, GTK_POLICY_AUTOMATIC
            );
          }
        } else if (propId == SCP_CONTENT_SIZE) {
          e.contentW = std::max(0.0f, bitsToFloat(arg0));
          e.contentH = std::max(0.0f, bitsToFloat(arg1));
          if (e.container) {
            gtk_widget_set_size_request(
              e.container,
              std::max(1, static_cast<int>(std::ceil(e.contentW))),
              std::max(1, static_cast<int>(std::ceil(e.contentH)))
            );
          }
          syncScrollAdjustments(e);
        } else if (propId == SCP_SCROLL_X) {
          GtkAdjustment* hadj = gtk_scrolled_window_get_hadjustment(GTK_SCROLLED_WINDOW(e.widget));
          if (hadj) {
            e.suppressSignals = true;
            gtk_adjustment_set_value(hadj, static_cast<double>(std::max(0.0f, bitsToFloat(arg0))));
            e.suppressSignals = false;
          }
        } else if (propId == SCP_SCROLL_Y) {
          GtkAdjustment* vadj = gtk_scrolled_window_get_vadjustment(GTK_SCROLLED_WINDOW(e.widget));
          if (vadj) {
            e.suppressSignals = true;
            gtk_adjustment_set_value(vadj, static_cast<double>(std::max(0.0f, bitsToFloat(arg0))));
            e.suppressSignals = false;
          }
        } else if (propId == SCP_SCROLL_TO) {
          GtkAdjustment* hadj = gtk_scrolled_window_get_hadjustment(GTK_SCROLLED_WINDOW(e.widget));
          GtkAdjustment* vadj = gtk_scrolled_window_get_vadjustment(GTK_SCROLLED_WINDOW(e.widget));
          e.suppressSignals = true;
          if (hadj) gtk_adjustment_set_value(hadj, static_cast<double>(std::max(0.0f, bitsToFloat(arg0))));
          if (vadj) gtk_adjustment_set_value(vadj, static_cast<double>(std::max(0.0f, bitsToFloat(arg1))));
          e.suppressSignals = false;
        } else if (propId == SCP_SHOW_INDICATOR) {
          bool show = (arg0 != 0u);
          if (!show) {
            gtk_scrolled_window_set_policy(
              GTK_SCROLLED_WINDOW(e.widget), GTK_POLICY_EXTERNAL, GTK_POLICY_EXTERNAL
            );
          } else {
            gtk_scrolled_window_set_policy(
              GTK_SCROLLED_WINDOW(e.widget),
              e.scrollOrientation == 1 ? GTK_POLICY_AUTOMATIC : GTK_POLICY_NEVER,
              e.scrollOrientation == 1 ? GTK_POLICY_NEVER : GTK_POLICY_AUTOMATIC
            );
          }
        }
      }
      return;
    }

    // Image
    if (opcode == WOP_IMAGE || opcode == WOP_STD_IMAGE) {
      if (propId == IMP_STRETCH && GTK_IS_PICTURE(e.widget)) {
        int stretch = static_cast<int>(arg0);
        GtkContentFit fit = GTK_CONTENT_FIT_CONTAIN;
        if (stretch == 0) fit = GTK_CONTENT_FIT_SCALE_DOWN;
        else if (stretch == 1) fit = GTK_CONTENT_FIT_CONTAIN;
        else if (stretch == 2) fit = GTK_CONTENT_FIT_COVER;
        else if (stretch == 3) fit = GTK_CONTENT_FIT_FILL;
        gtk_picture_set_content_fit(GTK_PICTURE(e.widget), fit);
      }
      return;
    }
  }

  void setWidgetStringProp(
    uint32_t nodeId,
    uint8_t opcode,
    uint16_t propId,
    const std::string& value
  ) override {
    auto it = nodes_.find(nodeId);
    if (it == nodes_.end() || !it->second->widget) return;
    auto& e = *it->second;

    if (opcode == WOP_IMAGE || opcode == WOP_STD_IMAGE) {
      if (propId == IMP_SRC) {
        loadImageTexture(e, value);
      }
      return;
    }

    if (propId == TP_TEXT) {
      e.text = value;
      if (GTK_IS_LABEL(e.widget)) {
        gtk_label_set_text(GTK_LABEL(e.widget), value.c_str());
      } else if (GTK_IS_BUTTON(e.widget)) {
        gtk_button_set_label(GTK_BUTTON(e.widget), value.c_str());
      } else if (GTK_IS_EDITABLE(e.widget)) {
        const char* cur = gtk_editable_get_text(GTK_EDITABLE(e.widget));
        if (!cur || value != cur) {
          e.suppressSignals = true;
          gtk_editable_set_text(GTK_EDITABLE(e.widget), value.c_str());
          e.suppressSignals = false;
        }
      } else if (GTK_IS_TEXT_VIEW(e.widget)) {
        GtkTextBuffer* buf = gtk_text_view_get_buffer(GTK_TEXT_VIEW(e.widget));
        if (buf) {
          e.suppressSignals = true;
          gtk_text_buffer_set_text(buf, value.c_str(), static_cast<int>(value.size()));
          e.suppressSignals = false;
        }
      }
      return;
    }

    if (propId == TP_FONT_FAMILY) {
      e.style.fontFamily = value;
      e.cssDirty = true;
      rebuildNodeCss(e);
      return;
    }

    if (propId == IP_HINT) {
      e.hint = value;
      if (GTK_IS_ENTRY(e.widget)) {
        gtk_entry_set_placeholder_text(GTK_ENTRY(e.widget), value.c_str());
      }
      return;
    }
  }

  void applyCssVisualStyle(uint32_t nodeId, const ns_visual_style_t& vis) override {
    auto it = nodes_.find(nodeId);
    if (it == nodes_.end() || !it->second->widget) return;
    auto& e = *it->second;

    e.style.hasCssVisual = true;
    e.style.cssVisual = vis;

    if ((vis.visual_flags & NS_MASON_VISUAL_HAS_OPACITY) != 0u) {
      e.style.opacity = clamp01(vis.opacity);
      if (vis.visibility == NS_MASON_VISIBILITY_VISIBLE) {
        gtk_widget_set_opacity(e.widget, static_cast<double>(e.style.opacity));
      }
    }
    if (vis.visibility == NS_MASON_VISIBILITY_COLLAPSE) {
      gtk_widget_set_visible(e.widget, FALSE);
    } else if (vis.visibility == NS_MASON_VISIBILITY_HIDDEN) {
      gtk_widget_set_visible(e.widget, TRUE);
      gtk_widget_set_opacity(e.widget, 0.0);
    }

    if (GTK_IS_PICTURE(e.widget)) {
      GtkContentFit fit = GTK_CONTENT_FIT_CONTAIN;
      if (vis.object_fit == NS_MASON_OBJECT_FIT_FILL) fit = GTK_CONTENT_FIT_FILL;
      else if (vis.object_fit == NS_MASON_OBJECT_FIT_COVER) fit = GTK_CONTENT_FIT_COVER;
      else if (vis.object_fit == NS_MASON_OBJECT_FIT_SCALE_DOWN) fit = GTK_CONTENT_FIT_SCALE_DOWN;
      else if (vis.object_fit == NS_MASON_OBJECT_FIT_CONTAIN) fit = GTK_CONTENT_FIT_CONTAIN;
      gtk_picture_set_content_fit(GTK_PICTURE(e.widget), fit);
    }

    if (GTK_IS_LABEL(e.widget) && (vis.visual_flags & NS_MASON_VISUAL_HAS_TEXT_STYLE) != 0u) {
      if (vis.text.text_align == NS_MASON_TEXT_ALIGN_CENTER) {
        gtk_label_set_xalign(GTK_LABEL(e.widget), 0.5f);
        gtk_label_set_justify(GTK_LABEL(e.widget), GTK_JUSTIFY_CENTER);
      } else if (vis.text.text_align == NS_MASON_TEXT_ALIGN_RIGHT ||
                 vis.text.text_align == NS_MASON_TEXT_ALIGN_END) {
        gtk_label_set_xalign(GTK_LABEL(e.widget), 1.0f);
        gtk_label_set_justify(GTK_LABEL(e.widget), GTK_JUSTIFY_RIGHT);
      } else if (vis.text.text_align == NS_MASON_TEXT_ALIGN_JUSTIFY) {
        gtk_label_set_xalign(GTK_LABEL(e.widget), 0.0f);
        gtk_label_set_justify(GTK_LABEL(e.widget), GTK_JUSTIFY_FILL);
      }
      if (vis.text.line_clamp > 0) {
        gtk_label_set_lines(GTK_LABEL(e.widget), static_cast<int>(vis.text.line_clamp));
        gtk_label_set_ellipsize(GTK_LABEL(e.widget), PANGO_ELLIPSIZE_END);
      }
    }

    e.cssDirty = true;
    rebuildNodeCss(e);
  }

  void setDynamicWidgetProp(
    uint32_t nodeId,
    uint16_t propId,
    uint32_t arg0,
    uint32_t arg1,
    const uint8_t* slabData,
    uint32_t slabLen
  ) override {
    auto it = nodes_.find(nodeId);
    if (it == nodes_.end() || !it->second->isDynamic || !it->second->plugin) return;
    NsNativeViewHandle h = reinterpret_cast<NsNativeViewHandle>(it->second->widget);
    it->second->plugin->setProp(nodeId, h, propId, arg0, arg1, slabData, slabLen);
  }

  // --------------------------------------------------------------------------
  // Native Measurement (REAL gtk_widget_measure & GTK4 PangoContext)
  // --------------------------------------------------------------------------

  ns_measure_size_t measureNativeView(
    uint32_t nodeId,
    float knownW,
    float knownH,
    float availW,
    float availH
  ) override {
    if (knownW >= 0.0f && knownH >= 0.0f) {
      return {knownW, knownH};
    }

    auto it = nodes_.find(nodeId);
    if (it == nodes_.end() || !it->second->widget) {
      return {knownW >= 0.0f ? knownW : 48.0f, knownH >= 0.0f ? knownH : 24.0f};
    }
    auto& e = *it->second;

    if (e.isDynamic && e.plugin) {
      NsNativeViewHandle h = reinterpret_cast<NsNativeViewHandle>(e.widget);
      return e.plugin->measure(nodeId, h, knownW, knownH, availW, availH);
    }

    if (e.cssDirty) {
      rebuildNodeCss(e);
    }

    // Images use decoded GdkTexture natural dimensions
    if (GTK_IS_PICTURE(e.widget)) {
      float nw = e.imageNaturalW > 0.0f ? e.imageNaturalW : 48.0f;
      float nh = e.imageNaturalH > 0.0f ? e.imageNaturalH : 48.0f;
      return {knownW >= 0.0f ? knownW : nw, knownH >= 0.0f ? knownH : nh};
    }

    // Temporarily clear explicit size request so gtk_widget_measure reports genuine intrinsic size!
    int savedW = e.reqW;
    int savedH = e.reqH;
    if (savedW >= 0 || savedH >= 0) {
      gtk_widget_set_size_request(e.widget, -1, -1);
    }

    int minW = 0, natW = 0;
    int minH = 0, natH = 0;
    gtk_widget_measure(e.widget, GTK_ORIENTATION_HORIZONTAL, -1, &minW, &natW, nullptr, nullptr);

    float constraintW = -1.0f;
    if (knownW >= 0.0f) {
      constraintW = knownW;
    } else if (availW >= 0.0f && e.textWrap) {
      constraintW = availW;
    } else if (availW <= NS_MASON_AVAIL_MIN_CONTENT + 0.5f && e.textWrap) {
      constraintW = 1.0f;
    }

    int forW = (constraintW > 0.0f && std::isfinite(constraintW))
      ? static_cast<int>(std::ceil(constraintW))
      : -1;

    // For labels with textWrap, measure natural unwrapped width and wrapped height at forW
    if (GTK_IS_LABEL(e.widget)) {
      if (e.text.empty()) {
        gtk_widget_measure(e.widget, GTK_ORIENTATION_VERTICAL, -1, &minH, &natH, nullptr, nullptr);
        if (savedW >= 0 || savedH >= 0) gtk_widget_set_size_request(e.widget, savedW, savedH);
        float fs = e.style.fontSize > 0.0f ? e.style.fontSize : 14.0f;
        float fh = std::max(static_cast<float>(natH), std::ceil(fs * 1.25f));
        return {knownW >= 0.0f ? knownW : 0.0f, knownH >= 0.0f ? knownH : fh};
      }
      int measureForW = (e.textWrap && forW > 0) ? forW : -1;
      gtk_widget_measure(e.widget, GTK_ORIENTATION_VERTICAL, measureForW, &minH, &natH, nullptr, nullptr);
      if (savedW >= 0 || savedH >= 0) gtk_widget_set_size_request(e.widget, savedW, savedH);

      float rw = static_cast<float>(std::max(minW, natW));
      if (e.textWrap && constraintW > 0.0f) {
        rw = std::min(rw, constraintW);
      }
      float rh = static_cast<float>(std::max(minH, natH));
      return {
        knownW >= 0.0f ? knownW : rw,
        knownH >= 0.0f ? knownH : rh,
      };
    }

    gtk_widget_measure(e.widget, GTK_ORIENTATION_VERTICAL, forW, &minH, &natH, nullptr, nullptr);

    if (savedW >= 0 || savedH >= 0) {
      gtk_widget_set_size_request(e.widget, savedW, savedH);
    }

    float rw = static_cast<float>(std::max(minW, natW));
    float rh = static_cast<float>(std::max(minH, natH));

    // Guard native widget defaults if queried before theme realization
    if (GTK_IS_BUTTON(e.widget)) {
      rw = std::max(rw, 44.0f);
      rh = std::max(rh, 32.0f);
    } else if (GTK_IS_ENTRY(e.widget)) {
      rw = std::max(rw, 140.0f);
      rh = std::max(rh, 34.0f);
    } else if (GTK_IS_TEXT_VIEW(e.widget)) {
      rw = std::max(rw, 160.0f);
      rh = std::max(rh, 64.0f);
    } else if (GTK_IS_SWITCH(e.widget)) {
      rw = std::max(rw, 46.0f);
      rh = std::max(rh, 24.0f);
    } else if (GTK_IS_SCALE(e.widget)) {
      rw = std::max(rw, 140.0f);
      rh = std::max(rh, 28.0f);
    } else if (GTK_IS_PROGRESS_BAR(e.widget)) {
      rw = std::max(rw, 140.0f);
      rh = std::max(rh, 8.0f);
    } else if (GTK_IS_SPINNER(e.widget)) {
      rw = std::max(rw, 24.0f);
      rh = std::max(rh, 24.0f);
    }

    (void)availH;
    return {
      knownW >= 0.0f ? knownW : rw,
      knownH >= 0.0f ? knownH : rh,
    };
  }

  NsTextMetrics measureText(
    const std::string& text,
    const NsTextStyle& style,
    float maxWidth
  ) override {
    float fs = style.fontSize > 0.0f ? style.fontSize : 14.0f;
    NsTextMetrics m{0.0f, std::ceil(fs * 1.25f)};
    if (!windowContainer_) {
      m.width = std::max(0.0f, static_cast<float>(utf8::countCodepoints(text))) * fs * 0.56f;
      m.height = fs * 1.35f;
      return m;
    }

    PangoLayout* layout = gtk_widget_create_pango_layout(windowContainer_, text.c_str());
    if (!layout) return m;

    PangoFontDescription* desc = pango_font_description_new();
    const char* fam = style.fontFamily.empty() ? kDefaultLinuxFontFamily : style.fontFamily.c_str();
    pango_font_description_set_family(desc, fam);
    pango_font_description_set_absolute_size(desc, static_cast<double>(fs) * static_cast<double>(PANGO_SCALE));
    int weight = std::clamp(style.fontWeight > 0 ? style.fontWeight : 400, 100, 900);
    pango_font_description_set_weight(desc, static_cast<PangoWeight>(weight));
    pango_font_description_set_style(desc, style.italic ? PANGO_STYLE_ITALIC : PANGO_STYLE_NORMAL);
    pango_layout_set_font_description(layout, desc);
    pango_font_description_free(desc);

    if (style.textWrap && std::isfinite(maxWidth) && maxWidth > 0.0f) {
      pango_layout_set_width(layout, static_cast<int>(std::ceil(maxWidth * static_cast<float>(PANGO_SCALE))));
      pango_layout_set_wrap(layout, PANGO_WRAP_WORD_CHAR);
    } else {
      pango_layout_set_width(layout, -1);
    }

    PangoRectangle logical{};
    pango_layout_get_extents(layout, nullptr, &logical);
    m.width = std::ceil(static_cast<float>(logical.width) / static_cast<float>(PANGO_SCALE));
    m.height = std::max(
      std::ceil(static_cast<float>(logical.height) / static_cast<float>(PANGO_SCALE)),
      std::ceil(fs * 1.25f)
    );
    g_object_unref(layout);
    return m;
  }

  // --------------------------------------------------------------------------
  // Introspection & Synthetic E2E Interaction Hooks (driving REAL GTK4 widgets)
  // --------------------------------------------------------------------------

  std::string getNativeViewClass(uint32_t nodeId) const override {
    auto it = nodes_.find(nodeId);
    if (it == nodes_.end() || !it->second->widget) return {};
    const char* typeName = G_OBJECT_TYPE_NAME(it->second->widget);
    return typeName ? std::string(typeName) : std::string();
  }

  NsNativeViewHandle getNativeViewHandle(uint32_t nodeId) const override {
    auto it = nodes_.find(nodeId);
    if (it == nodes_.end() || !it->second->widget) return 0;
    return reinterpret_cast<NsNativeViewHandle>(it->second->widget);
  }

  void simulateClick(float x, float y) override {
    if (!engine_) return;
    flushPresentation();
    uint32_t nodeId = pickNodeAt(x, y, /*preferInteractive=*/true);
    if (nodeId == 0) return;

    auto it = nodes_.find(nodeId);
    if (it == nodes_.end() || !it->second->widget) return;
    auto& e = *it->second;

    if (GTK_IS_BUTTON(e.widget)) {
      g_signal_emit_by_name(e.widget, "clicked");
      drainGtkMainContext(8);
      return;
    }

    if (GTK_IS_SWITCH(e.widget)) {
      gboolean next = gtk_switch_get_active(GTK_SWITCH(e.widget)) ? FALSE : TRUE;
      gtk_switch_set_active(GTK_SWITCH(e.widget), next);
      drainGtkMainContext(8);
      return;
    }

    if (GTK_IS_SCALE(e.widget)) {
      NsRect rc{};
      if (engine_->computeNodeWorldRect(nodeId, rc) && rc.width > 1.0f) {
        double ratio = std::clamp(
          static_cast<double>(x - rc.x) / static_cast<double>(rc.width), 0.0, 1.0
        );
        GtkAdjustment* adj = gtk_range_get_adjustment(GTK_RANGE(e.widget));
        double lo = adj ? gtk_adjustment_get_lower(adj) : static_cast<double>(e.minValue);
        double hi = adj ? gtk_adjustment_get_upper(adj) : static_cast<double>(e.maxValue);
        double nextVal = lo + ratio * (hi - lo);
        gtk_range_set_value(GTK_RANGE(e.widget), nextVal);
        drainGtkMainContext(8);
      }
      return;
    }

    if (GTK_IS_ENTRY(e.widget) || GTK_IS_TEXT_VIEW(e.widget)) {
      if (focusedNodeId_ != 0 && focusedNodeId_ != nodeId) {
        engine_->onNativeBlur(focusedNodeId_);
      }
      focusedNodeId_ = nodeId;
      gtk_widget_grab_focus(e.widget);
      engine_->onNativeFocus(nodeId);
      drainGtkMainContext(8);
      return;
    }

    if (e.isDynamic && e.plugin && e.widget) {
      NsRect rc{};
      float localX = x;
      float localY = y;
      if (engine_->computeNodeWorldRect(nodeId, rc)) {
        localX = x - rc.x;
        localY = y - rc.y;
      }
      if (e.plugin->onSimulateClick(
            nodeId, reinterpret_cast<NsNativeViewHandle>(e.widget), localX, localY)) {
        drainGtkMainContext(8);
        return;
      }
    }

    engine_->onNativeTap(nodeId, x, y);
  }

  void simulateMove(float x, float y) override {
    if (!engine_) return;
    uint32_t nodeId = pickNodeAt(x, y, /*preferInteractive=*/false);
    if (nodeId != 0) {
      engine_->onNativeHover(nodeId, x, y);
    }
  }

  void simulateScroll(float x, float y, float deltaY, float deltaX) override {
    if (!engine_) return;
    flushPresentation();
    uint32_t scrollId = pickScrollNodeAt(x, y);
    if (scrollId == 0) return;

    auto it = nodes_.find(scrollId);
    if (it == nodes_.end() || !GTK_IS_SCROLLED_WINDOW(it->second->widget)) return;
    auto& e = *it->second;
    syncScrollAdjustments(e);

    GtkAdjustment* vadj = gtk_scrolled_window_get_vadjustment(GTK_SCROLLED_WINDOW(e.widget));
    GtkAdjustment* hadj = gtk_scrolled_window_get_hadjustment(GTK_SCROLLED_WINDOW(e.widget));

    // Engine convention: negative deltaY scrolls down (increases scrollY)
    if (vadj && std::fabs(deltaY) > 0.001f) {
      double maxY = std::max(0.0, gtk_adjustment_get_upper(vadj) - gtk_adjustment_get_page_size(vadj));
      double nextY = std::clamp(gtk_adjustment_get_value(vadj) - static_cast<double>(deltaY), 0.0, maxY);
      gtk_adjustment_set_value(vadj, nextY);
    }
    if (hadj && std::fabs(deltaX) > 0.001f) {
      double maxX = std::max(0.0, gtk_adjustment_get_upper(hadj) - gtk_adjustment_get_page_size(hadj));
      double nextX = std::clamp(gtk_adjustment_get_value(hadj) - static_cast<double>(deltaX), 0.0, maxX);
      gtk_adjustment_set_value(hadj, nextX);
    }
    drainGtkMainContext(8);
  }

  void simulateText(const std::string& utf8Text) override {
    if (focusedNodeId_ == 0 || utf8Text.empty()) return;
    auto it = nodes_.find(focusedNodeId_);
    if (it == nodes_.end() || !it->second->widget) return;
    auto& e = *it->second;

    if (GTK_IS_EDITABLE(e.widget)) {
      const char* cur = gtk_editable_get_text(GTK_EDITABLE(e.widget));
      int pos = cur ? static_cast<int>(g_utf8_strlen(cur, -1)) : 0;
      gtk_editable_insert_text(
        GTK_EDITABLE(e.widget),
        utf8Text.c_str(),
        static_cast<int>(utf8Text.size()),
        &pos
      );
      drainGtkMainContext(8);
    } else if (GTK_IS_TEXT_VIEW(e.widget)) {
      GtkTextBuffer* buf = gtk_text_view_get_buffer(GTK_TEXT_VIEW(e.widget));
      if (buf) {
        GtkTextIter end{};
        gtk_text_buffer_get_end_iter(buf, &end);
        gtk_text_buffer_insert(buf, &end, utf8Text.c_str(), static_cast<int>(utf8Text.size()));
        drainGtkMainContext(8);
      }
    }
  }

  void simulateKey(uint32_t keyCode) override {
    if (focusedNodeId_ == 0) return;
    auto it = nodes_.find(focusedNodeId_);
    if (it == nodes_.end() || !it->second->widget) return;
    auto& e = *it->second;

    const bool isBackspace = (keyCode == 0x08u || keyCode == GDK_KEY_BackSpace);
    const bool isEnter = (keyCode == 0x0Du || keyCode == GDK_KEY_Return || keyCode == GDK_KEY_KP_Enter);

    if (GTK_IS_EDITABLE(e.widget)) {
      if (isBackspace) {
        const char* cur = gtk_editable_get_text(GTK_EDITABLE(e.widget));
        glong charLen = cur ? g_utf8_strlen(cur, -1) : 0;
        if (charLen > 0) {
          gtk_editable_delete_text(GTK_EDITABLE(e.widget), static_cast<int>(charLen - 1), static_cast<int>(charLen));
          drainGtkMainContext(8);
        }
      } else if (isEnter && GTK_IS_ENTRY(e.widget)) {
        g_signal_emit_by_name(e.widget, "activate");
        drainGtkMainContext(8);
      }
    } else if (GTK_IS_TEXT_VIEW(e.widget)) {
      GtkTextBuffer* buf = gtk_text_view_get_buffer(GTK_TEXT_VIEW(e.widget));
      if (buf && isBackspace) {
        GtkTextIter end{};
        gtk_text_buffer_get_end_iter(buf, &end);
        gtk_text_buffer_backspace(buf, &end, TRUE, TRUE);
        drainGtkMainContext(8);
      } else if (buf && isEnter) {
        GtkTextIter end{};
        gtk_text_buffer_get_end_iter(buf, &end);
        gtk_text_buffer_insert(buf, &end, "\n", 1);
        drainGtkMainContext(8);
      }
    }
  }

private:
  // --------------------------------------------------------------------------
  // Internal Helpers
  // --------------------------------------------------------------------------

  static uint64_t monotonicMs() {
    using namespace std::chrono;
    return static_cast<uint64_t>(
      duration_cast<milliseconds>(steady_clock::now().time_since_epoch()).count()
    );
  }

  static void drainGtkMainContext(int maxIter) {
    while (maxIter-- > 0 && g_main_context_iteration(nullptr, FALSE)) {}
  }

  static void unparentFromFixed(GtkWidget* widget) {
    if (!widget) return;
    GtkWidget* parent = gtk_widget_get_parent(widget);
    if (!parent) return;
    if (GTK_IS_FIXED(parent)) {
      gtk_fixed_remove(GTK_FIXED(parent), widget);
    } else {
      gtk_widget_unparent(widget);
    }
  }

  void applyGtkDarkMode() {
    if (!gtkAvailable_) return;
    GtkSettings* settings = gtk_settings_get_default();
    if (settings) {
      g_object_set(settings, "gtk-application-prefer-dark-theme", darkMode_ ? TRUE : FALSE, nullptr);
    }
  }

  void updateWindowCss() {
    if (!display_ || windowCssClass_.empty()) return;
    if (!windowCssProvider_) {
      windowCssProvider_ = gtk_css_provider_new();
      gtk_style_context_add_provider_for_display(
        display_, GTK_STYLE_PROVIDER(windowCssProvider_), GTK_STYLE_PROVIDER_PRIORITY_USER
      );
    }
    std::ostringstream css;
    css << "window." << windowCssClass_ << " { background-color: " << rgbaToCss(windowBgColor_) << "; }\n";
    loadCssProviderString(windowCssProvider_, css.str());
  }

  void rebuildNodeCss(GtkNodeEntry& e) {
    e.cssDirty = false;
    if (!display_ || !e.widget) return;

    const auto& st = e.style;
    std::ostringstream rules;
    std::ostringstream extra;
    const std::string sel = "." + e.cssClass;

    // Background color (explicit host bg or Mason CSS visual)
    if (st.hasBgColor && (st.bgColor & 0xffu) != 0u) {
      rules << "background-image: none; background-color: " << rgbaToCss(st.bgColor) << "; ";
    } else if (st.hasCssVisual && (st.cssVisual.visual_flags & NS_MASON_VISUAL_HAS_BG_COLOR) != 0u &&
               (st.cssVisual.background_color & 0xffu) != 0u) {
      rules << "background-image: none; background-color: " << rgbaToCss(st.cssVisual.background_color) << "; ";
    }

    // CSS linear gradient from Mason v2.1
    if (st.hasCssVisual && (st.cssVisual.visual_flags & NS_MASON_VISUAL_HAS_GRADIENT) != 0u &&
        st.cssVisual.gradient_count > 0u) {
      const auto& g = st.cssVisual.gradients[0];
      if (g.kind == NS_MASON_GRADIENT_LINEAR && g.stop_count >= 2u) {
        rules << "background-image: linear-gradient(" << g.angle_deg << "deg";
        for (uint8_t i = 0; i < g.stop_count && i < NS_MASON_MAX_GRADIENT_STOPS; ++i) {
          rules << ", " << rgbaToCss(g.stops[i].color_rgba);
          if (g.stops[i].has_position) {
            if (g.stops[i].position_is_px) rules << " " << g.stops[i].position << "px";
            else rules << " " << (g.stops[i].position * 100.0f) << "%";
          }
        }
        rules << "); ";
      }
    }

    // Borders
    if (st.borderWidth > 0.0f && (st.borderColor & 0xffu) != 0u) {
      rules << "border: " << st.borderWidth << "px solid " << rgbaToCss(st.borderColor) << "; ";
    } else if (st.hasCssVisual && (st.cssVisual.visual_flags & NS_MASON_VISUAL_HAS_BORDER) != 0u) {
      const auto& b = st.cssVisual.border;
      static const char* kSides[4] = {"top", "right", "bottom", "left"};
      for (int i = 0; i < 4; ++i) {
        if (b.width[i] > 0.0f && b.style[i] != NS_MASON_BORDER_NONE) {
          rules << "border-" << kSides[i] << ": " << b.width[i] << "px "
                << cssBorderStyleName(b.style[i]) << " " << rgbaToCss(b.color[i]) << "; ";
        }
      }
    }

    // Border radius
    if (st.cornerRadius > 0.0f) {
      rules << "border-radius: " << st.cornerRadius << "px; ";
    } else if (st.hasCssVisual && (st.cssVisual.visual_flags & NS_MASON_VISUAL_HAS_RADIUS) != 0u) {
      const auto& b = st.cssVisual.border;
      rules << "border-radius: "
            << b.radius_x[0] << (b.radius_is_percent[0] ? "% " : "px ")
            << b.radius_x[1] << (b.radius_is_percent[1] ? "% " : "px ")
            << b.radius_x[2] << (b.radius_is_percent[2] ? "% " : "px ")
            << b.radius_x[3] << (b.radius_is_percent[3] ? "%; " : "px; ");
    }

    // Box shadow from Mason v2.1
    if (st.hasCssVisual && (st.cssVisual.visual_flags & NS_MASON_VISUAL_HAS_BOX_SHADOW) != 0u &&
        st.cssVisual.box_shadow_count > 0u) {
      rules << "box-shadow: ";
      for (uint8_t i = 0; i < st.cssVisual.box_shadow_count && i < NS_MASON_MAX_BOX_SHADOWS; ++i) {
        const auto& sh = st.cssVisual.box_shadows[i];
        if (i > 0) rules << ", ";
        if (sh.inset) rules << "inset ";
        rules << sh.offset_x << "px " << sh.offset_y << "px " << sh.blur << "px "
              << sh.spread << "px " << rgbaToCss(sh.color_rgba);
      }
      rules << "; ";
    }

    // Typography
    if (st.hasTextColor && (st.textColor & 0xffu) != 0u) {
      rules << "color: " << rgbaToCss(st.textColor) << "; ";
    } else if (st.hasCssVisual && (st.cssVisual.visual_flags & NS_MASON_VISUAL_HAS_TEXT_STYLE) != 0u &&
               (st.cssVisual.text.color & 0xffu) != 0u) {
      rules << "color: " << rgbaToCss(st.cssVisual.text.color) << "; ";
    }

    if (st.fontSize > 0.0f) {
      rules << "font-size: " << st.fontSize << "px; ";
    } else if (st.hasCssVisual && (st.cssVisual.visual_flags & NS_MASON_VISUAL_HAS_TEXT_STYLE) != 0u &&
               st.cssVisual.text.font_size > 0.0f) {
      rules << "font-size: " << st.cssVisual.text.font_size << "px; ";
    }

    if (st.fontWeight > 0) {
      rules << "font-weight: " << st.fontWeight << "; ";
    } else if (st.hasCssVisual && (st.cssVisual.visual_flags & NS_MASON_VISUAL_HAS_TEXT_STYLE) != 0u &&
               st.cssVisual.text.font_weight > 0) {
      rules << "font-weight: " << st.cssVisual.text.font_weight << "; ";
    }

    if (st.fontItalic ||
        (st.hasCssVisual && (st.cssVisual.visual_flags & NS_MASON_VISUAL_HAS_TEXT_STYLE) != 0u &&
         st.cssVisual.text.font_style != NS_MASON_FONT_STYLE_NORMAL)) {
      rules << "font-style: italic; ";
    }

    if (!st.fontFamily.empty()) {
      rules << "font-family: \"" << st.fontFamily << "\", sans-serif; ";
    }

    // 2D CSS Transform (GTK4 supports CSS transform natively on GtkWidget!)
    if (st.hasTransform && (std::fabs(st.rotateDeg) > 0.01f ||
                            std::fabs(st.scaleX - 1.0f) > 0.001f ||
                            std::fabs(st.scaleY - 1.0f) > 0.001f)) {
      rules << "transform: ";
      if (std::fabs(st.rotateDeg) > 0.01f) rules << "rotate(" << st.rotateDeg << "deg) ";
      if (std::fabs(st.scaleX - 1.0f) > 0.001f || std::fabs(st.scaleY - 1.0f) > 0.001f) {
        rules << "scale(" << st.scaleX << ", " << st.scaleY << ")";
      }
      rules << "; ";
    }

    // Widget-specific sub-node styling (GTK4 Adwaita CSS nodes)
    if (GTK_IS_BUTTON(e.widget)) {
      rules << "min-height: 0; min-width: 0; padding: 4px 10px; ";
    } else if (GTK_IS_ENTRY(e.widget)) {
      rules << "min-height: 0; min-width: 0; ";
      extra << sel << " text { min-width: 0; ";
      if (st.hasTextColor && (st.textColor & 0xffu) != 0u) {
        extra << "color: " << rgbaToCss(st.textColor) << "; ";
      }
      if (st.fontSize > 0.0f) {
        extra << "font-size: " << st.fontSize << "px; ";
      }
      extra << "}\n";
      if (st.hasPlaceholderColor && (st.placeholderColor & 0xffu) != 0u) {
        extra << sel << " text placeholder { color: " << rgbaToCss(st.placeholderColor) << "; }\n";
      }
    } else if (GTK_IS_PROGRESS_BAR(e.widget)) {
      extra << sel << " trough { min-height: 6px; ";
      if (st.hasTrackColor && (st.trackColor & 0xffu) != 0u) {
        extra << "background-color: " << rgbaToCss(st.trackColor) << "; ";
      }
      extra << "}\n";
      extra << sel << " progress { min-height: 6px; ";
      if (st.hasAccentColor && (st.accentColor & 0xffu) != 0u) {
        extra << "background-color: " << rgbaToCss(st.accentColor) << "; ";
      }
      extra << "}\n";
    } else if (GTK_IS_SCALE(e.widget)) {
      if (st.hasAccentColor && (st.accentColor & 0xffu) != 0u) {
        extra << sel << " highlight { background-color: " << rgbaToCss(st.accentColor) << "; }\n";
      }
    } else if (GTK_IS_SWITCH(e.widget)) {
      if (st.hasAccentColor && (st.accentColor & 0xffu) != 0u) {
        extra << sel << ":checked { background-color: " << rgbaToCss(st.accentColor) << "; }\n";
      }
      if (st.hasOffBgColor && (st.offBgColor & 0xffu) != 0u) {
        extra << sel << " { background-color: " << rgbaToCss(st.offBgColor) << "; }\n";
      }
    } else if (GTK_IS_SPINNER(e.widget)) {
      if (st.hasAccentColor && (st.accentColor & 0xffu) != 0u) {
        rules << "color: " << rgbaToCss(st.accentColor) << "; ";
      }
    }

    std::string body = rules.str();
    std::string extraStr = extra.str();
    if (body.empty() && extraStr.empty()) return;

    if (!e.cssProvider) {
      e.cssProvider = gtk_css_provider_new();
      gtk_style_context_add_provider_for_display(
        display_, GTK_STYLE_PROVIDER(e.cssProvider), GTK_STYLE_PROVIDER_PRIORITY_USER
      );
    }

    std::ostringstream full;
    if (!body.empty()) {
      full << sel << " { " << body << "}\n";
    }
    if (!extraStr.empty()) {
      full << extraStr;
    }
    loadCssProviderString(e.cssProvider, full.str());
  }

  void syncScaleAdjustment(GtkNodeEntry& e) {
    if (!GTK_IS_RANGE(e.widget)) return;
    double lo = static_cast<double>(e.minValue);
    double hi = static_cast<double>(std::max(e.maxValue, e.minValue + 0.001f));
    double val = std::clamp(static_cast<double>(e.value), lo, hi);
    double step = static_cast<double>(std::max(e.step, 0.001f));
    e.suppressSignals = true;
    gtk_range_set_range(GTK_RANGE(e.widget), lo, hi);
    gtk_range_set_increments(GTK_RANGE(e.widget), step, step * 10.0);
    gtk_range_set_value(GTK_RANGE(e.widget), val);
    e.suppressSignals = false;
  }

  void syncProgressBar(GtkNodeEntry& e) {
    if (!GTK_IS_PROGRESS_BAR(e.widget)) return;
    double maxV = static_cast<double>(std::max(0.001f, e.maxValue));
    double frac = std::clamp(static_cast<double>(e.value) / maxV, 0.0, 1.0);
    gtk_progress_bar_set_fraction(GTK_PROGRESS_BAR(e.widget), frac);
  }

  void syncScrollAdjustments(GtkNodeEntry& e) {
    if (!GTK_IS_SCROLLED_WINDOW(e.widget)) return;
    double pageW = std::max(1.0, static_cast<double>(e.lastW > 0.0f ? e.lastW : 1.0f));
    double pageH = std::max(1.0, static_cast<double>(e.lastH > 0.0f ? e.lastH : 1.0f));
    double upperW = std::max(pageW, static_cast<double>(e.contentW));
    double upperH = std::max(pageH, static_cast<double>(e.contentH));

    GtkAdjustment* hadj = gtk_scrolled_window_get_hadjustment(GTK_SCROLLED_WINDOW(e.widget));
    GtkAdjustment* vadj = gtk_scrolled_window_get_vadjustment(GTK_SCROLLED_WINDOW(e.widget));
    e.suppressSignals = true;
    if (hadj) {
      double curX = std::clamp(gtk_adjustment_get_value(hadj), 0.0, std::max(0.0, upperW - pageW));
      gtk_adjustment_configure(hadj, curX, 0.0, upperW, 20.0, pageW * 0.9, pageW);
    }
    if (vadj) {
      double curY = std::clamp(gtk_adjustment_get_value(vadj), 0.0, std::max(0.0, upperH - pageH));
      gtk_adjustment_configure(vadj, curY, 0.0, upperH, 20.0, pageH * 0.9, pageH);
    }
    e.suppressSignals = false;
  }

  void loadImageTexture(GtkNodeEntry& e, const std::string& src) {
    e.imageSrc = src;
    e.imageNaturalW = 0.0f;
    e.imageNaturalH = 0.0f;
    if (!GTK_IS_PICTURE(e.widget)) return;

    if (src.empty()) {
      gtk_picture_set_paintable(GTK_PICTURE(e.widget), nullptr);
      return;
    }

    GdkTexture* texture = nullptr;
    GError* err = nullptr;

    if (src.rfind("data:", 0) == 0) {
      std::vector<uint8_t> bytes;
      if (decodeBase64DataUri(src, bytes)) {
        GBytes* gb = g_bytes_new(bytes.data(), bytes.size());
        texture = gdk_texture_new_from_bytes(gb, &err);
        g_bytes_unref(gb);
      }
    } else {
      std::string filePath = src;
      if (filePath.rfind("file://", 0) == 0) filePath = filePath.substr(7);
      texture = gdk_texture_new_from_filename(filePath.c_str(), &err);
    }

    if (err) g_error_free(err);

    if (texture) {
      e.imageNaturalW = static_cast<float>(gdk_texture_get_width(texture));
      e.imageNaturalH = static_cast<float>(gdk_texture_get_height(texture));
      gtk_picture_set_paintable(GTK_PICTURE(e.widget), GDK_PAINTABLE(texture));
      g_object_unref(texture);
    }
  }

  void attachTapGesture(GtkNodeEntry& e) {
    if (!e.widget || e.tapControllerAttached) return;
    e.tapControllerAttached = true;
    GtkGesture* click = gtk_gesture_click_new();
    gtk_gesture_single_set_button(GTK_GESTURE_SINGLE(click), GDK_BUTTON_PRIMARY);
    g_object_set_data(G_OBJECT(click), "ns-node-id", GUINT_TO_POINTER(e.nodeId));
    g_signal_connect(click, "released", G_CALLBACK(staticTapReleasedCb), this);
    gtk_widget_add_controller(e.widget, GTK_EVENT_CONTROLLER(click));
  }

  void attachFocusController(GtkWidget* widget) {
    if (!widget) return;
    GtkEventController* focus = gtk_event_controller_focus_new();
    g_signal_connect(focus, "enter", G_CALLBACK(staticFocusEnterCb), this);
    g_signal_connect(focus, "leave", G_CALLBACK(staticFocusLeaveCb), this);
    gtk_widget_add_controller(widget, focus);
  }

  uint32_t findNodeIdForWidget(GtkWidget* w) const {
    while (w) {
      auto it = widgetToNodeId_.find(w);
      if (it != widgetToNodeId_.end()) return it->second;
      gpointer d = g_object_get_data(G_OBJECT(w), "ns-node-id");
      if (d) return GPOINTER_TO_UINT(d);
      w = gtk_widget_get_parent(w);
    }
    return 0;
  }

  uint32_t pickNodeAt(float x, float y, bool preferInteractive) const {
    // 1. Try GTK4's own real widget picking first (when mapped/allocated)
    if (windowContainer_ && gtk_widget_get_width(windowContainer_) > 0) {
      GtkWidget* picked = gtk_widget_pick(windowContainer_, static_cast<double>(x), static_cast<double>(y), GTK_PICK_DEFAULT);
      uint32_t id = findNodeIdForWidget(picked);
      if (id != 0) {
        if (!preferInteractive) return id;
        auto it = nodes_.find(id);
        if (it != nodes_.end() && isInteractiveWidget(it->second->widget)) {
          return id;
        }
      }
    }

    // 2. Fallback: find deepest/smallest native widget whose computed Mason world rect contains (x, y)
    uint32_t bestId = 0;
    float bestArea = 1e30f;
    bool bestInteractive = false;

    for (const auto& kv : nodes_) {
      uint32_t nid = kv.first;
      const auto& e = *kv.second;
      if (!e.widget || !gtk_widget_get_visible(e.widget)) continue;
      NsRect rc{};
      if (!engine_ || !engine_->computeNodeWorldRect(nid, rc)) continue;
      if (rc.width <= 0.0f || rc.height <= 0.0f) continue;
      if (x < rc.left() || x > rc.right() || y < rc.top() || y > rc.bottom()) continue;

      bool inter = isInteractiveWidget(e.widget) || e.tapControllerAttached || e.isDynamic;
      float area = rc.width * rc.height;
      if (preferInteractive) {
        if (inter && !bestInteractive) {
          bestId = nid;
          bestArea = area;
          bestInteractive = true;
        } else if (inter == bestInteractive && area <= bestArea) {
          bestId = nid;
          bestArea = area;
        }
      } else if (area <= bestArea) {
        bestId = nid;
        bestArea = area;
      }
    }
    return bestId;
  }

  uint32_t pickScrollNodeAt(float x, float y) const {
    uint32_t bestId = 0;
    float bestArea = 1e30f;
    for (const auto& kv : nodes_) {
      if (!GTK_IS_SCROLLED_WINDOW(kv.second->widget)) continue;
      NsRect rc{};
      if (!engine_ || !engine_->computeNodeWorldRect(kv.first, rc)) continue;
      if (x >= rc.left() && x <= rc.right() && y >= rc.top() && y <= rc.bottom()) {
        float area = rc.width * rc.height;
        if (area <= bestArea) {
          bestId = kv.first;
          bestArea = area;
        }
      }
    }
    return bestId;
  }

  static bool isInteractiveWidget(GtkWidget* w) {
    if (!w) return false;
    return GTK_IS_BUTTON(w) || GTK_IS_ENTRY(w) || GTK_IS_TEXT_VIEW(w) ||
           GTK_IS_SWITCH(w) || GTK_IS_SCALE(w);
  }

  bool isTransientWslgFallbackConfigure(int width, int height) {
    if (displayBackend_ != "wayland") return false;
    if (requestedWidthDip_ <= 640.0f) return false;
    if (width != 640 || height > 480) return false;
    if (monotonicMs() - createdAtMs_ > 1500ULL) return false;
    if (window_) {
      gtk_window_set_default_size(
        GTK_WINDOW(window_),
        static_cast<int>(std::round(requestedWidthDip_)),
        static_cast<int>(std::round(requestedHeightDip_))
      );
      gtk_widget_queue_resize(window_);
    }
    return true;
  }

  void checkWindowAllocationResize() {
    if (!windowContainer_ || destroying_ || !engine_) return;
    int w = gtk_widget_get_width(windowContainer_);
    int h = gtk_widget_get_height(windowContainer_);
    if (w <= 0 || h <= 0) return;

    int scale = gtk_widget_get_scale_factor(windowContainer_);
    if (scale > 0) dpiScale_ = static_cast<float>(scale);

    if (isTransientWslgFallbackConfigure(w, h)) return;

    float fw = static_cast<float>(w);
    float fh = static_cast<float>(h);
    if (std::fabs(fw - clientWidthDip_) > 0.5f || std::fabs(fh - clientHeightDip_) > 0.5f) {
      clientWidthDip_ = fw;
      clientHeightDip_ = fh;
      engine_->onResize(fw, fh);
    }
  }

  // --------------------------------------------------------------------------
  // Real GTK4 Signal Callbacks
  // --------------------------------------------------------------------------

  static gboolean staticTickCb(GtkWidget* /*widget*/, GdkFrameClock* /*clock*/, gpointer userData) {
    auto* self = static_cast<Gtk4PlatformViewBackend*>(userData);
    if (!self || self->destroying_) return G_SOURCE_REMOVE;
    self->checkWindowAllocationResize();
    if (self->engine_) {
      self->engine_->tickAnimations();
    }
    return G_SOURCE_CONTINUE;
  }

  static gboolean staticCloseRequestCb(GtkWindow* /*win*/, gpointer userData) {
    auto* self = static_cast<Gtk4PlatformViewBackend*>(userData);
    if (!self || self->destroying_) return FALSE;
    self->open_ = false;
    if (self->engine_) self->engine_->onCloseRequested();
    return FALSE;
  }

  static void staticDestroyCb(GtkWidget* /*widget*/, gpointer userData) {
    auto* self = static_cast<Gtk4PlatformViewBackend*>(userData);
    if (!self) return;
    self->open_ = false;
    self->window_ = nullptr;
    self->windowContainer_ = nullptr;
  }

  static void staticButtonClickedCb(GtkButton* btn, gpointer userData) {
    auto* self = static_cast<Gtk4PlatformViewBackend*>(userData);
    if (!self || self->destroying_ || !self->engine_) return;
    uint32_t nodeId = self->findNodeIdForWidget(GTK_WIDGET(btn));
    if (nodeId == 0) return;
    float w = static_cast<float>(gtk_widget_get_width(GTK_WIDGET(btn)));
    float h = static_cast<float>(gtk_widget_get_height(GTK_WIDGET(btn)));
    self->engine_->onNativeTap(nodeId, w * 0.5f, h * 0.5f);
  }

  static void staticEntryChangedCb(GtkEditable* editable, gpointer userData) {
    auto* self = static_cast<Gtk4PlatformViewBackend*>(userData);
    if (!self || self->destroying_ || !self->engine_) return;
    uint32_t nodeId = self->findNodeIdForWidget(GTK_WIDGET(editable));
    auto it = self->nodes_.find(nodeId);
    if (it == self->nodes_.end() || it->second->suppressSignals) return;
    const char* txt = gtk_editable_get_text(editable);
    std::string val = txt ? std::string(txt) : std::string();
    it->second->text = val;
    self->engine_->onNativeTextChange(nodeId, val);
  }

  static void staticTextBufferChangedCb(GtkTextBuffer* buf, gpointer userData) {
    auto* self = static_cast<Gtk4PlatformViewBackend*>(userData);
    if (!self || self->destroying_ || !self->engine_) return;
    uint32_t nodeId = GPOINTER_TO_UINT(g_object_get_data(G_OBJECT(buf), "ns-node-id"));
    auto it = self->nodes_.find(nodeId);
    if (it == self->nodes_.end() || it->second->suppressSignals) return;
    GtkTextIter start{}, end{};
    gtk_text_buffer_get_bounds(buf, &start, &end);
    char* raw = gtk_text_buffer_get_text(buf, &start, &end, FALSE);
    std::string val = raw ? std::string(raw) : std::string();
    if (raw) g_free(raw);
    it->second->text = val;
    self->engine_->onNativeTextChange(nodeId, val);
  }

  static gboolean staticSwitchStateSetCb(GtkSwitch* sw, gboolean state, gpointer userData) {
    auto* self = static_cast<Gtk4PlatformViewBackend*>(userData);
    if (!self || self->destroying_ || !self->engine_) return FALSE;
    uint32_t nodeId = self->findNodeIdForWidget(GTK_WIDGET(sw));
    auto it = self->nodes_.find(nodeId);
    if (it == self->nodes_.end() || it->second->suppressSignals) return FALSE;
    self->engine_->onNativeCheckedChange(nodeId, state != FALSE);
    // Return FALSE so GTK4's default handler completes state transition cleanly
    return FALSE;
  }

  static void staticScaleValueChangedCb(GtkRange* range, gpointer userData) {
    auto* self = static_cast<Gtk4PlatformViewBackend*>(userData);
    if (!self || self->destroying_ || !self->engine_) return;
    uint32_t nodeId = self->findNodeIdForWidget(GTK_WIDGET(range));
    auto it = self->nodes_.find(nodeId);
    if (it == self->nodes_.end() || it->second->suppressSignals) return;
    float val = static_cast<float>(gtk_range_get_value(range));
    it->second->value = val;
    self->engine_->onNativeValueChange(nodeId, val);
  }

  static void staticScrollAdjChangedCb(GtkAdjustment* adj, gpointer userData) {
    auto* self = static_cast<Gtk4PlatformViewBackend*>(userData);
    if (!self || self->destroying_ || !self->engine_) return;
    uint32_t nodeId = GPOINTER_TO_UINT(g_object_get_data(G_OBJECT(adj), "ns-node-id"));
    auto it = self->nodes_.find(nodeId);
    if (it == self->nodes_.end() || it->second->suppressSignals || !GTK_IS_SCROLLED_WINDOW(it->second->widget)) {
      return;
    }
    GtkAdjustment* hadj = gtk_scrolled_window_get_hadjustment(GTK_SCROLLED_WINDOW(it->second->widget));
    GtkAdjustment* vadj = gtk_scrolled_window_get_vadjustment(GTK_SCROLLED_WINDOW(it->second->widget));
    float sx = hadj ? static_cast<float>(gtk_adjustment_get_value(hadj)) : 0.0f;
    float sy = vadj ? static_cast<float>(gtk_adjustment_get_value(vadj)) : 0.0f;
    self->engine_->onNativeScroll(nodeId, sx, sy);
  }

  static void staticTapReleasedCb(
    GtkGestureClick* gesture, int /*nPress*/, double x, double y, gpointer userData
  ) {
    auto* self = static_cast<Gtk4PlatformViewBackend*>(userData);
    if (!self || self->destroying_ || !self->engine_) return;
    uint32_t nodeId = GPOINTER_TO_UINT(g_object_get_data(G_OBJECT(gesture), "ns-node-id"));
    if (nodeId != 0) {
      self->engine_->onNativeTap(nodeId, static_cast<float>(x), static_cast<float>(y));
    }
  }

  static void staticFocusEnterCb(GtkEventControllerFocus* ctrl, gpointer userData) {
    auto* self = static_cast<Gtk4PlatformViewBackend*>(userData);
    if (!self || self->destroying_ || !self->engine_) return;
    GtkWidget* w = gtk_event_controller_get_widget(GTK_EVENT_CONTROLLER(ctrl));
    uint32_t nodeId = self->findNodeIdForWidget(w);
    if (nodeId != 0) {
      self->focusedNodeId_ = nodeId;
      self->engine_->onNativeFocus(nodeId);
    }
  }

  static void staticFocusLeaveCb(GtkEventControllerFocus* ctrl, gpointer userData) {
    auto* self = static_cast<Gtk4PlatformViewBackend*>(userData);
    if (!self || self->destroying_ || !self->engine_) return;
    GtkWidget* w = gtk_event_controller_get_widget(GTK_EVENT_CONTROLLER(ctrl));
    uint32_t nodeId = self->findNodeIdForWidget(w);
    if (nodeId != 0) {
      if (self->focusedNodeId_ == nodeId) self->focusedNodeId_ = 0;
      self->engine_->onNativeBlur(nodeId);
    }
  }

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

} // namespace

std::unique_ptr<NsPlatformViewBackend> nsCreatePlatformViewBackend(NsDesktopEngine* engine) {
  return std::make_unique<Gtk4PlatformViewBackend>(engine);
}

} // namespace ns::desktop
