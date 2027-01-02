#include "NsGtk4BackendInternal.h"

#include <algorithm>
#include <chrono>
#include <cmath>
#include <cstring>

namespace ns::desktop {

namespace {

bool gGtkInitialized = false;
bool gGtkInitOk = false;

} // namespace

float gtkBitsToFloat(uint32_t bits) {
  float f = 0.0f;
  std::memcpy(&f, &bits, sizeof(float));
  return f;
}

float gtkClamp01(float v) {
  return v < 0.0f ? 0.0f : (v > 1.0f ? 1.0f : v);
}

std::string gtkRgbaToCss(uint32_t rgba) {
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

bool gtkDecodeBase64DataUri(const std::string& uri, std::vector<uint8_t>& out) {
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

void gtkLoadCssProviderString(GtkCssProvider* provider, const std::string& css) {
  if (!provider) return;
#if GTK_CHECK_VERSION(4, 12, 0)
  gtk_css_provider_load_from_string(provider, css.c_str());
#else
  gtk_css_provider_load_from_data(provider, css.c_str(), static_cast<gssize>(css.size()));
#endif
}

Gtk4PlatformViewBackend::Gtk4PlatformViewBackend(NsDesktopEngine* engine) : engine_(engine) {}

Gtk4PlatformViewBackend::~Gtk4PlatformViewBackend() {
  destroyWindow();
}

uint64_t Gtk4PlatformViewBackend::monotonicMs() {
  using namespace std::chrono;
  return static_cast<uint64_t>(
    duration_cast<milliseconds>(steady_clock::now().time_since_epoch()).count()
  );
}

void Gtk4PlatformViewBackend::drainGtkMainContext(int maxIter) {
  while (maxIter-- > 0 && g_main_context_iteration(nullptr, FALSE)) {}
}

// --------------------------------------------------------------------------
// Window Lifecycle
// --------------------------------------------------------------------------

bool Gtk4PlatformViewBackend::createWindow(const NsWindowCreateOptions& opts, std::string& errOut) {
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

void Gtk4PlatformViewBackend::destroyWindow() {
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

void Gtk4PlatformViewBackend::setTitle(const std::string& title) {
  if (window_) {
    gtk_window_set_title(GTK_WINDOW(window_), title.c_str());
  }
}

void Gtk4PlatformViewBackend::setDarkMode(bool dark) {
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

void Gtk4PlatformViewBackend::resize(int width, int height) {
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

bool Gtk4PlatformViewBackend::pumpEvents() {
  if (gtkAvailable_) {
    drainGtkMainContext(64);
    checkWindowAllocationResize();
  }
  return open_;
}

NsDialogResult Gtk4PlatformViewBackend::showDialog(const NsDialogOptions& opts) {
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

bool Gtk4PlatformViewBackend::applyNodeA11y(uint32_t nodeId, const NsNodeA11y& a11y) {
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

bool Gtk4PlatformViewBackend::hasNativeA11yApplied(uint32_t nodeId) const {
  auto it = nodes_.find(nodeId);
  return it != nodes_.end() && it->second->a11yApplied;
}

bool Gtk4PlatformViewBackend::captureScreenshot(const std::string& pngPath, std::string& errOut) {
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
// CSS Visual Styling & Theme Helpers
// --------------------------------------------------------------------------

void Gtk4PlatformViewBackend::applyGtkDarkMode() {
  if (!gtkAvailable_) return;
  GtkSettings* settings = gtk_settings_get_default();
  if (settings) {
    g_object_set(settings, "gtk-application-prefer-dark-theme", darkMode_ ? TRUE : FALSE, nullptr);
  }
}

void Gtk4PlatformViewBackend::updateWindowCss() {
  if (!display_ || windowCssClass_.empty()) return;
  if (!windowCssProvider_) {
    windowCssProvider_ = gtk_css_provider_new();
    gtk_style_context_add_provider_for_display(
      display_, GTK_STYLE_PROVIDER(windowCssProvider_), GTK_STYLE_PROVIDER_PRIORITY_USER
    );
  }
  std::ostringstream css;
  css << "window." << windowCssClass_ << " { background-color: " << gtkRgbaToCss(windowBgColor_) << "; }\n";
  gtkLoadCssProviderString(windowCssProvider_, css.str());
}

void Gtk4PlatformViewBackend::applyLabelWrap(GtkNodeEntry& e) {
  if (GTK_IS_LABEL(e.widget)) {
    gtk_label_set_wrap(GTK_LABEL(e.widget), e.textWrap ? TRUE : FALSE);
    gtk_label_set_wrap_mode(GTK_LABEL(e.widget), PANGO_WRAP_WORD_CHAR);
    gtk_label_set_ellipsize(
      GTK_LABEL(e.widget),
      (e.textWrap && e.maxLines <= 0) ? PANGO_ELLIPSIZE_NONE : PANGO_ELLIPSIZE_END
    );
  }
}

void Gtk4PlatformViewBackend::applyCssVisualStyle(uint32_t nodeId, const ns_visual_style_t& vis) {
  auto it = nodes_.find(nodeId);
  if (it == nodes_.end() || !it->second->widget) return;
  auto& e = *it->second;

  e.style.hasCssVisual = true;
  e.style.cssVisual = vis;

  if ((vis.visual_flags & NS_MASON_VISUAL_HAS_OPACITY) != 0u) {
    e.style.opacity = gtkClamp01(vis.opacity);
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

void Gtk4PlatformViewBackend::rebuildNodeCss(GtkNodeEntry& e) {
  e.cssDirty = false;
  if (!display_ || !e.widget) return;

  const auto& st = e.style;
  std::ostringstream rules;
  std::ostringstream extra;
  const std::string sel = "." + e.cssClass;

  // Background color (explicit host bg or Mason CSS visual)
  if (st.hasBgColor && (st.bgColor & 0xffu) != 0u) {
    rules << "background-image: none; background-color: " << gtkRgbaToCss(st.bgColor) << "; ";
  } else if (st.hasCssVisual && (st.cssVisual.visual_flags & NS_MASON_VISUAL_HAS_BG_COLOR) != 0u &&
             (st.cssVisual.background_color & 0xffu) != 0u) {
    rules << "background-image: none; background-color: " << gtkRgbaToCss(st.cssVisual.background_color) << "; ";
  }

  // CSS linear gradient from Mason.1
  if (st.hasCssVisual && (st.cssVisual.visual_flags & NS_MASON_VISUAL_HAS_GRADIENT) != 0u &&
      st.cssVisual.gradient_count > 0u) {
    const auto& g = st.cssVisual.gradients[0];
    if (g.kind == NS_MASON_GRADIENT_LINEAR && g.stop_count >= 2u) {
      rules << "background-image: linear-gradient(" << g.angle_deg << "deg";
      for (uint8_t i = 0; i < g.stop_count && i < NS_MASON_MAX_GRADIENT_STOPS; ++i) {
        rules << ", " << gtkRgbaToCss(g.stops[i].color_rgba);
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
    rules << "border: " << st.borderWidth << "px solid " << gtkRgbaToCss(st.borderColor) << "; ";
  } else if (st.hasCssVisual && (st.cssVisual.visual_flags & NS_MASON_VISUAL_HAS_BORDER) != 0u) {
    const auto& b = st.cssVisual.border;
    static const char* kSides[4] = {"top", "right", "bottom", "left"};
    for (int i = 0; i < 4; ++i) {
      if (b.width[i] > 0.0f && b.style[i] != NS_MASON_BORDER_NONE) {
        rules << "border-" << kSides[i] << ": " << b.width[i] << "px "
              << cssBorderStyleName(b.style[i]) << " " << gtkRgbaToCss(b.color[i]) << "; ";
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

  // Box shadow from Mason.1
  if (st.hasCssVisual && (st.cssVisual.visual_flags & NS_MASON_VISUAL_HAS_BOX_SHADOW) != 0u &&
      st.cssVisual.box_shadow_count > 0u) {
    rules << "box-shadow: ";
    for (uint8_t i = 0; i < st.cssVisual.box_shadow_count && i < NS_MASON_MAX_BOX_SHADOWS; ++i) {
      const auto& sh = st.cssVisual.box_shadows[i];
      if (i > 0) rules << ", ";
      if (sh.inset) rules << "inset ";
      rules << sh.offset_x << "px " << sh.offset_y << "px " << sh.blur << "px "
            << sh.spread << "px " << gtkRgbaToCss(sh.color_rgba);
    }
    rules << "; ";
  }

  // Typography
  if (st.hasTextColor && (st.textColor & 0xffu) != 0u) {
    rules << "color: " << gtkRgbaToCss(st.textColor) << "; ";
  } else if (st.hasCssVisual && (st.cssVisual.visual_flags & NS_MASON_VISUAL_HAS_TEXT_STYLE) != 0u &&
             (st.cssVisual.text.color & 0xffu) != 0u) {
    rules << "color: " << gtkRgbaToCss(st.cssVisual.text.color) << "; ";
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
      extra << "color: " << gtkRgbaToCss(st.textColor) << "; ";
    }
    if (st.fontSize > 0.0f) {
      extra << "font-size: " << st.fontSize << "px; ";
    }
    extra << "}\n";
    if (st.hasPlaceholderColor && (st.placeholderColor & 0xffu) != 0u) {
      extra << sel << " text placeholder { color: " << gtkRgbaToCss(st.placeholderColor) << "; }\n";
    }
  } else if (GTK_IS_PROGRESS_BAR(e.widget)) {
    extra << sel << " trough { min-height: 6px; ";
    if (st.hasTrackColor && (st.trackColor & 0xffu) != 0u) {
      extra << "background-color: " << gtkRgbaToCss(st.trackColor) << "; ";
    }
    extra << "}\n";
    extra << sel << " progress { min-height: 6px; ";
    if (st.hasAccentColor && (st.accentColor & 0xffu) != 0u) {
      extra << "background-color: " << gtkRgbaToCss(st.accentColor) << "; ";
    }
    extra << "}\n";
  } else if (GTK_IS_SCALE(e.widget)) {
    if (st.hasAccentColor && (st.accentColor & 0xffu) != 0u) {
      extra << sel << " highlight { background-color: " << gtkRgbaToCss(st.accentColor) << "; }\n";
    }
  } else if (GTK_IS_SWITCH(e.widget)) {
    if (st.hasAccentColor && (st.accentColor & 0xffu) != 0u) {
      extra << sel << ":checked { background-color: " << gtkRgbaToCss(st.accentColor) << "; }\n";
    }
    if (st.hasOffBgColor && (st.offBgColor & 0xffu) != 0u) {
      extra << sel << " { background-color: " << gtkRgbaToCss(st.offBgColor) << "; }\n";
    }
  } else if (GTK_IS_SPINNER(e.widget)) {
    if (st.hasAccentColor && (st.accentColor & 0xffu) != 0u) {
      rules << "color: " << gtkRgbaToCss(st.accentColor) << "; ";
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
  gtkLoadCssProviderString(e.cssProvider, full.str());
}

bool Gtk4PlatformViewBackend::isTransientWslgFallbackConfigure(int width, int height) {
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

void Gtk4PlatformViewBackend::checkWindowAllocationResize() {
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

std::unique_ptr<NsPlatformViewBackend> nsCreatePlatformViewBackend(NsDesktopEngine* engine) {
  return std::make_unique<Gtk4PlatformViewBackend>(engine);
}

} // namespace ns::desktop
