#include "NsGtk4BackendInternal.h"

#include <algorithm>
#include <chrono>
#include <cmath>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <sstream>
#include <thread>

namespace ns::desktop {

namespace {

bool gGtkInitialized = false;
bool gGtkInitOk = false;

GtkAccessibleRole mapA11yRoleToGtk(int32_t role, const char*& outRoleName) {
  switch (role) {
    case A11Y_ROLE_BUTTON:       outRoleName = "button";       return GTK_ACCESSIBLE_ROLE_BUTTON;
    case A11Y_ROLE_LINK:         outRoleName = "link";         return GTK_ACCESSIBLE_ROLE_LINK;
    case A11Y_ROLE_HEADER:       outRoleName = "heading";      return GTK_ACCESSIBLE_ROLE_HEADING;
    case A11Y_ROLE_IMAGE:        outRoleName = "image";        return GTK_ACCESSIBLE_ROLE_IMG;
    case A11Y_ROLE_IMAGE_BUTTON: outRoleName = "imageButton";  return GTK_ACCESSIBLE_ROLE_BUTTON;
    case A11Y_ROLE_SEARCH:       outRoleName = "search";       return GTK_ACCESSIBLE_ROLE_SEARCH_BOX;
    case A11Y_ROLE_SUMMARY:      outRoleName = "summary";      return GTK_ACCESSIBLE_ROLE_STATUS;
    case A11Y_ROLE_STATIC_TEXT:  outRoleName = "text";         return GTK_ACCESSIBLE_ROLE_LABEL;
    case A11Y_ROLE_ADJUSTABLE:   outRoleName = "slider";       return GTK_ACCESSIBLE_ROLE_SLIDER;
    case A11Y_ROLE_CHECKBOX:     outRoleName = "checkbox";     return GTK_ACCESSIBLE_ROLE_CHECKBOX;
    case A11Y_ROLE_SWITCH:       outRoleName = "switch";       return GTK_ACCESSIBLE_ROLE_SWITCH;
    case A11Y_ROLE_RADIO_BUTTON: outRoleName = "radio";        return GTK_ACCESSIBLE_ROLE_RADIO;
    case A11Y_ROLE_TAB:          outRoleName = "tab";          return GTK_ACCESSIBLE_ROLE_TAB;
    case A11Y_ROLE_PROGRESS_BAR: outRoleName = "progressbar";  return GTK_ACCESSIBLE_ROLE_PROGRESS_BAR;
    case A11Y_ROLE_SPIN_BUTTON:  outRoleName = "spinbutton";   return GTK_ACCESSIBLE_ROLE_SPIN_BUTTON;
    case A11Y_ROLE_PLAYS_SOUND:  outRoleName = "playsSound";   return GTK_ACCESSIBLE_ROLE_BUTTON;
    case A11Y_ROLE_KEYBOARD_KEY: outRoleName = "keyboardKey";  return GTK_ACCESSIBLE_ROLE_BUTTON;
    default:                     outRoleName = "";             return GTK_ACCESSIBLE_ROLE_GENERIC;
  }
}

std::string jsonEscapeTree(const std::string& s) {
  std::string out;
  out.reserve(s.size() + 8);
  for (char ch : s) {
    unsigned char uc = static_cast<unsigned char>(ch);
    switch (ch) {
      case '"':  out += "\\\""; break;
      case '\\': out += "\\\\"; break;
      case '\b': out += "\\b"; break;
      case '\f': out += "\\f"; break;
      case '\n': out += "\\n"; break;
      case '\r': out += "\\r"; break;
      case '\t': out += "\\t"; break;
      default:
        if (uc < 0x20u) {
          char buf[8];
          std::snprintf(buf, sizeof(buf), "\\u%04x", uc);
          out += buf;
        } else {
          out.push_back(ch);
        }
        break;
    }
  }
  return out;
}

} // namespace

Gtk4PlatformViewBackend::Gtk4PlatformViewBackend(NsDesktopEngine* engine) : engine_(engine) {}

Gtk4PlatformViewBackend::~Gtk4PlatformViewBackend() {
  *aliveToken_ = false;
  destroyWindow();
}

uint64_t Gtk4PlatformViewBackend::monotonicMs() {
  using namespace std::chrono;
  return static_cast<uint64_t>(
    duration_cast<milliseconds>(steady_clock::now().time_since_epoch()).count()
  );
}

double Gtk4PlatformViewBackend::monotonicMsF64() {
  using namespace std::chrono;
  return duration_cast<duration<double, std::milli>>(steady_clock::now().time_since_epoch()).count();
}

void Gtk4PlatformViewBackend::drainGtkMainContext(int maxIter) {
  while (maxIter-- > 0 && g_main_context_iteration(nullptr, FALSE)) {}
}

// --------------------------------------------------------------------------
// Window Lifecycle & Persistent GskRenderer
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
    const char* forceCairo = std::getenv("NS_GTK_FORCE_CAIRO");
    const char* disp = std::getenv("DISPLAY");
    const char* wayland = std::getenv("WAYLAND_DISPLAY");
    const bool headlessEnv = (!disp || disp[0] == '\0') && (!wayland || wayland[0] == '\0');
    if ((forceCairo && forceCairo[0] == '1') || headlessEnv) {
      g_setenv("GSK_RENDERER", "cairo", FALSE);
    }
    gGtkInitOk = (gtk_init_check() != FALSE);
    if (!gGtkInitOk) {
      g_setenv("GSK_RENDERER", "cairo", TRUE);
      gGtkInitOk = (gtk_init_check() != FALSE);
    }
  }
  gtkAvailable_ = gGtkInitOk;
  if (!gtkAvailable_) {
    errOut = "gtk_init_check() failed: no GTK4 display available (check DISPLAY / WAYLAND_DISPLAY)";
    return false;
  }

  display_ = gdk_display_get_default();
  if (display_) {
    const char* typeName = g_type_name(G_OBJECT_TYPE(display_));
    if (typeName && std::strstr(typeName, "Wayland") != nullptr) displayBackend_ = "wayland";
    else if (typeName && std::strstr(typeName, "X11") != nullptr) displayBackend_ = "x11";
    else if (typeName && std::strstr(typeName, "Broadway") != nullptr) displayBackend_ = "broadway";
    else if (typeName) displayBackend_ = typeName;
  }

  applyGtkDarkMode();

  window_ = gtk_window_new();
  if (!window_) {
    errOut = "gtk_window_new() failed";
    return false;
  }

  const int reqW = static_cast<int>(std::round(clientWidthDip_));
  const int reqH = static_cast<int>(std::round(clientHeightDip_));

  gtk_window_set_title(GTK_WINDOW(window_), opts.title.c_str());
  gtk_window_set_default_size(GTK_WINDOW(window_), reqW, reqH);
  gtk_window_set_resizable(GTK_WINDOW(window_), TRUE);

  windowCssClass_ = "ns-win-" + std::to_string(reinterpret_cast<uintptr_t>(this));
  gtk_widget_add_css_class(window_, windowCssClass_.c_str());

  // Wrap root GtkFixed inside a non-propagating GtkScrolledWindow (GTK_POLICY_EXTERNAL)
  // so offscreen/oversized children never expand the Wayland GtkWindow surface beyond reqW x reqH.
  windowViewport_ = gtk_scrolled_window_new();
  gtk_scrolled_window_set_policy(
    GTK_SCROLLED_WINDOW(windowViewport_), GTK_POLICY_EXTERNAL, GTK_POLICY_EXTERNAL
  );
  gtk_scrolled_window_set_propagate_natural_width(GTK_SCROLLED_WINDOW(windowViewport_), FALSE);
  gtk_scrolled_window_set_propagate_natural_height(GTK_SCROLLED_WINDOW(windowViewport_), FALSE);
  gtk_scrolled_window_set_min_content_width(GTK_SCROLLED_WINDOW(windowViewport_), 0);
  gtk_scrolled_window_set_min_content_height(GTK_SCROLLED_WINDOW(windowViewport_), 0);
  gtk_scrolled_window_set_has_frame(GTK_SCROLLED_WINDOW(windowViewport_), FALSE);
  gtk_scrolled_window_set_kinetic_scrolling(GTK_SCROLLED_WINDOW(windowViewport_), FALSE);
  gtk_widget_set_size_request(windowViewport_, reqW, reqH);
  gtk_widget_set_hexpand(windowViewport_, TRUE);
  gtk_widget_set_vexpand(windowViewport_, TRUE);
  gtk_widget_set_overflow(windowViewport_, GTK_OVERFLOW_HIDDEN);

  windowContainer_ = gtk_fixed_new();
  gtk_widget_set_hexpand(windowContainer_, TRUE);
  gtk_widget_set_vexpand(windowContainer_, TRUE);
  gtk_widget_set_overflow(windowContainer_, GTK_OVERFLOW_HIDDEN);
  gtk_scrolled_window_set_child(GTK_SCROLLED_WINDOW(windowViewport_), windowContainer_);
  gtk_window_set_child(GTK_WINDOW(window_), windowViewport_);

  windowPaintable_ = gtk_widget_paintable_new(windowViewport_);

  // Attach ONE consolidated display-level GtkCssProvider for all node styles
  if (display_ && !consolidatedCssProvider_) {
    consolidatedCssProvider_ = gtk_css_provider_new();
    gtk_style_context_add_provider_for_display(
      display_, GTK_STYLE_PROVIDER(consolidatedCssProvider_), GTK_STYLE_PROVIDER_PRIORITY_USER
    );
  }

  updateWindowCss();

  g_signal_connect(window_, "close-request", G_CALLBACK(staticCloseRequestCb), this);
  g_signal_connect(window_, "destroy", G_CALLBACK(staticDestroyCb), this);

  // Zero idle wakeups: tickCallbackId_ stays 0 until setAnimationTickActive(true)

  int scale = gtk_widget_get_scale_factor(window_);
  if (scale > 0) dpiScale_ = static_cast<float>(scale);

  if (!hidden_) {
    gtk_window_present(GTK_WINDOW(window_));
    drainGtkMainContext(32);
  } else {
    gtk_widget_realize(window_);
    drainGtkMainContext(8);
  }

  presentationDirty_ = true;
  open_ = true;
  return true;
}

void Gtk4PlatformViewBackend::destroyWindow() {
  if (destroying_) return;
  destroying_ = true;
  open_ = false;
  *aliveToken_ = false;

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
  dirtyCssNodes_.clear();
  cssTemplateToClass_.clear();
  usedCssClasses_.clear();
  consolidatedCssSheet_.clear();
  cssSheetNeedsReload_ = false;
  focusedNodeId_ = 0;

  if (windowPaintable_) {
    g_object_unref(windowPaintable_);
    windowPaintable_ = nullptr;
  }

  if (screenshotRenderer_) {
    if (screenshotRendererRealized_) {
      gsk_renderer_unrealize(screenshotRenderer_);
      screenshotRendererRealized_ = false;
    }
    g_object_unref(screenshotRenderer_);
    screenshotRenderer_ = nullptr;
  }

  if (consolidatedCssProvider_) {
    if (display_) {
      gtk_style_context_remove_provider_for_display(
        display_, GTK_STYLE_PROVIDER(consolidatedCssProvider_)
      );
    }
    g_object_unref(consolidatedCssProvider_);
    consolidatedCssProvider_ = nullptr;
  }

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
    windowViewport_ = nullptr;
    windowContainer_ = nullptr;
    g_signal_handlers_disconnect_by_data(win, this);
    gtk_window_destroy(GTK_WINDOW(win));
    drainGtkMainContext(16);
  }

  destroying_ = false;
}

void Gtk4PlatformViewBackend::setAnimationTickActive(bool active) {
  if (!window_ || destroying_) return;
  if (active) {
    if (tickCallbackId_ == 0) {
      tickCallbackId_ = gtk_widget_add_tick_callback(window_, staticTickCb, this, nullptr);
    }
  } else if (tickCallbackId_ != 0) {
    gtk_widget_remove_tick_callback(window_, tickCallbackId_);
    tickCallbackId_ = 0;
  }
}

void Gtk4PlatformViewBackend::setTitle(const std::string& title) {
  if (window_) {
    gtk_window_set_title(GTK_WINDOW(window_), title.c_str());
  }
}

void Gtk4PlatformViewBackend::setDarkMode(bool dark) {
  darkMode_ = dark;
  presentationDirty_ = true;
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
  presentationDirty_ = true;
  allocationDirty_ = true;
  if (window_ && windowViewport_) {
    gtk_widget_set_size_request(windowViewport_, w, h);
  }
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
  if (a11y.role != A11Y_ROLE_NONE) {
    const char* roleName = "";
    GtkAccessibleRole gtkRole = mapA11yRoleToGtk(a11y.role, roleName);
    e.a11yRoleName = roleName ? roleName : "";
    g_object_set(G_OBJECT(e.widget), "accessible-role", gtkRole, nullptr);
    if (roleName && roleName[0] != '\0') {
      gtk_accessible_update_property(
        acc, GTK_ACCESSIBLE_PROPERTY_ROLE_DESCRIPTION, roleName, -1
      );
    }
  }
  if (!a11y.label.empty()) {
    gtk_accessible_update_property(acc, GTK_ACCESSIBLE_PROPERTY_LABEL, a11y.label.c_str(), -1);
  }
  if (!a11y.hint.empty()) {
    gtk_accessible_update_property(acc, GTK_ACCESSIBLE_PROPERTY_DESCRIPTION, a11y.hint.c_str(), -1);
  }
  if (!a11y.value.empty()) {
    gtk_accessible_update_property(acc, GTK_ACCESSIBLE_PROPERTY_VALUE_TEXT, a11y.value.c_str(), -1);
  }
  if (a11y.heading) {
    gtk_accessible_update_property(acc, GTK_ACCESSIBLE_PROPERTY_LEVEL, 2, -1);
  }
  if (!a11y.identifier.empty()) {
    e.a11yIdentifier = a11y.identifier;
    gtk_widget_set_name(e.widget, a11y.identifier.c_str());
  }

  e.a11yLiveRegion = a11y.liveRegion;
#if GTK_CHECK_VERSION(4, 14, 0)
  if (a11y.liveRegion != A11Y_LIVE_NONE) {
    const std::string& announcement = !a11y.label.empty() ? a11y.label : e.text;
    if (!announcement.empty()) {
      GtkAccessibleAnnouncementPriority prio = (a11y.liveRegion == A11Y_LIVE_ASSERTIVE)
        ? GTK_ACCESSIBLE_ANNOUNCEMENT_PRIORITY_HIGH
        : GTK_ACCESSIBLE_ANNOUNCEMENT_PRIORITY_MEDIUM;
      gtk_accessible_announce(acc, announcement.c_str(), prio);
    }
  }
#endif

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

// --------------------------------------------------------------------------
// Persistent GskRenderer Screenshot & Burst Capture
// --------------------------------------------------------------------------

GskRenderer* Gtk4PlatformViewBackend::ensureScreenshotRenderer(std::string& errOut) {
  if (screenshotRenderer_ && screenshotRendererRealized_) {
    return screenshotRenderer_;
  }
  if (!screenshotRenderer_) {
    screenshotRenderer_ = gsk_cairo_renderer_new();
    if (!screenshotRenderer_) {
      errOut = "gsk_cairo_renderer_new() failed";
      return nullptr;
    }
  }
  GError* rErr = nullptr;
  if (!gsk_renderer_realize(screenshotRenderer_, nullptr, &rErr)) {
    errOut = std::string("gsk_renderer_realize() failed: ") + (rErr ? rErr->message : "unknown");
    if (rErr) g_error_free(rErr);
    g_object_unref(screenshotRenderer_);
    screenshotRenderer_ = nullptr;
    return nullptr;
  }
  screenshotRendererRealized_ = true;
  return screenshotRenderer_;
}

bool Gtk4PlatformViewBackend::renderWindowToPng(const std::string& pngPath, std::string& errOut) {
  if (!window_ || !windowContainer_) {
    errOut = "Cannot capture screenshot: GTK4 window is closed";
    return false;
  }

  GtkWidget* surfaceWidget = windowViewport_ ? windowViewport_ : windowContainer_;
  int w = gtk_widget_get_width(surfaceWidget);
  int h = gtk_widget_get_height(surfaceWidget);
  if (w <= 0 || h <= 0) {
    w = std::max(1, static_cast<int>(std::round(clientWidthDip_)));
    h = std::max(1, static_cast<int>(std::round(clientHeightDip_)));
    if (!gtk_widget_get_visible(window_)) {
      gtk_widget_set_visible(window_, TRUE);
    }
    if (!gtk_widget_get_realized(window_)) {
      gtk_widget_realize(window_);
    }
    allocationDirty_ = true;
  }

  // Synchronously allocate widget tree when layout/CSS changed so GtkWidgetPaintable
  // never captures an unallocated/blank frame even when idle tick callbacks are off.
  if (allocationDirty_) {
    int mw = 0, nw = 0, mh = 0, nh = 0;
    gtk_widget_measure(surfaceWidget, GTK_ORIENTATION_HORIZONTAL, -1, &mw, &nw, nullptr, nullptr);
    gtk_widget_measure(surfaceWidget, GTK_ORIENTATION_VERTICAL, w, &mh, &nh, nullptr, nullptr);
    gtk_widget_allocate(surfaceWidget, w, h, -1, nullptr);
    drainGtkMainContext(8);
    int allocW = gtk_widget_get_width(surfaceWidget);
    int allocH = gtk_widget_get_height(surfaceWidget);
    if (allocW > 0 && allocH > 0) {
      w = allocW;
      h = allocH;
    }
    allocationDirty_ = false;
  }

  if (!windowPaintable_) {
    windowPaintable_ = gtk_widget_paintable_new(surfaceWidget);
    if (!windowPaintable_) {
      errOut = "gtk_widget_paintable_new() failed";
      return false;
    }
  }

  GtkSnapshot* snapshot = gtk_snapshot_new();
  {
    NsColorRgba bg(windowBgColor_);
    GdkRGBA gdkBg{bg.rf(), bg.gf(), bg.bf(), bg.a() > 0 ? bg.af() : 1.0f};
    graphene_rect_t bgRect = GRAPHENE_RECT_INIT(0.0f, 0.0f, static_cast<float>(w), static_cast<float>(h));
    gtk_snapshot_append_color(snapshot, &gdkBg, &bgRect);
  }
  gdk_paintable_snapshot(windowPaintable_, snapshot, static_cast<double>(w), static_cast<double>(h));
  GskRenderNode* renderNode = gtk_snapshot_free_to_node(snapshot);

  if (!renderNode) {
    errOut = "gtk_snapshot_free_to_node() returned null";
    return false;
  }

  // Reuse persistent realized GskRenderer directly to CPU memory (zero realize/unrealize per frame,
  // zero GPU->CPU readback stalls or slow software-GL llvmpipe roundtrips)
  GskRenderer* renderer = ensureScreenshotRenderer(errOut);
  if (!renderer) {
    gsk_render_node_unref(renderNode);
    return false;
  }

  graphene_rect_t viewport = GRAPHENE_RECT_INIT(0.0f, 0.0f, static_cast<float>(w), static_cast<float>(h));
  GdkTexture* texture = gsk_renderer_render_texture(renderer, renderNode, &viewport);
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

bool Gtk4PlatformViewBackend::captureScreenshot(const std::string& pngPath, std::string& errOut) {
  if (presentationDirty_ || !dirtyCssNodes_.empty() || cssSheetNeedsReload_) {
    flushPresentation();
  }
  return renderWindowToPng(pngPath, errOut);
}

bool Gtk4PlatformViewBackend::captureBurstFrames(
  uint32_t count,
  uint32_t intervalMs,
  const std::string& outDir,
  std::vector<std::string>& outPaths,
  std::string& errOut
) {
  outPaths.clear();
  if (count == 0) return true;
  if (g_mkdir_with_parents(outDir.c_str(), 0755) != 0) {
    errOut = "Failed to create burst output directory: " + outDir;
    return false;
  }

  if (presentationDirty_ || !dirtyCssNodes_.empty() || cssSheetNeedsReload_) {
    flushPresentation();
  }
  outPaths.reserve(count);
  for (uint32_t i = 0; i < count; ++i) {
    double t0 = monotonicMsF64();
    if (i > 0) {
      if (engine_) engine_->tickAnimations();
      if (presentationDirty_ || !dirtyCssNodes_.empty() || cssSheetNeedsReload_) {
        flushDirtyCss();
        drainGtkMainContext(4);
        presentationDirty_ = false;
      }
    }
    char fname[64];
    std::snprintf(fname, sizeof(fname), "/frame_%03u.png", i);
    std::string fullPath = outDir + fname;
    if (!renderWindowToPng(fullPath, errOut)) {
      return false;
    }
    outPaths.push_back(fullPath);

    if (i + 1 < count && intervalMs > 0) {
      double elapsed = monotonicMsF64() - t0;
      double remain = static_cast<double>(intervalMs) - elapsed;
      if (remain > 1.0) {
        std::this_thread::sleep_for(std::chrono::milliseconds(static_cast<int>(remain)));
      }
    }
  }
  return true;
}

// --------------------------------------------------------------------------
// Resize Guards & UI Tree Dump
// --------------------------------------------------------------------------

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
  if (!window_ || !windowContainer_ || destroying_ || !engine_) return;
  GtkWidget* surfaceWidget = windowViewport_ ? windowViewport_ : windowContainer_;
  int w = gtk_widget_get_width(surfaceWidget);
  int h = gtk_widget_get_height(surfaceWidget);
  if (w <= 0 || h <= 0) return;

  int scale = gtk_widget_get_scale_factor(surfaceWidget);
  if (scale > 0) dpiScale_ = static_cast<float>(scale);

  if (isTransientWslgFallbackConfigure(w, h)) return;

  float fw = static_cast<float>(w);
  float fh = static_cast<float>(h);
  if (std::fabs(fw - clientWidthDip_) > 0.5f || std::fabs(fh - clientHeightDip_) > 0.5f) {
    clientWidthDip_ = fw;
    clientHeightDip_ = fh;
    presentationDirty_ = true;
    engine_->onResize(fw, fh);
  }
}

void Gtk4PlatformViewBackend::dumpNodeRecursive(uint32_t nodeId, std::ostringstream& out) const {
  if (!engine_) return;
  const NsDesktopNode* n = engine_->findNode(nodeId);
  if (!n) return;

  NsRect rc{};
  engine_->computeNodeWorldRect(nodeId, rc);

  std::string cls;
  std::string text;
  std::string testId;
  std::string role;
  bool visible = (n->visibility == 0);

  auto it = nodes_.find(nodeId);
  if (it != nodes_.end() && it->second && it->second->widget) {
    const auto& e = *it->second;
    const char* tn = G_OBJECT_TYPE_NAME(e.widget);
    if (tn) cls = tn;
    visible = (gtk_widget_get_visible(e.widget) != FALSE) && (n->visibility == 0);
    testId = e.a11yIdentifier;
    role = e.a11yRoleName;
    if (GTK_IS_LABEL(e.widget)) {
      const char* t = gtk_label_get_text(GTK_LABEL(e.widget));
      if (t) text = t;
    } else if (GTK_IS_BUTTON(e.widget)) {
      const char* t = gtk_button_get_label(GTK_BUTTON(e.widget));
      if (t) text = t;
    } else if (GTK_IS_EDITABLE(e.widget)) {
      const char* t = gtk_editable_get_text(GTK_EDITABLE(e.widget));
      if (t) text = t;
    } else {
      text = e.text;
    }
  }
  if (n->a11y) {
    if (testId.empty()) testId = n->a11y->identifier;
    if (text.empty() && !n->a11y->label.empty()) text = n->a11y->label;
  }

  out << "{\"nodeId\":" << nodeId
      << ",\"testId\":\"" << jsonEscapeTree(testId) << "\""
      << ",\"role\":\"" << jsonEscapeTree(role) << "\""
      << ",\"text\":\"" << jsonEscapeTree(text) << "\""
      << ",\"className\":\"" << jsonEscapeTree(cls) << "\""
      << ",\"x\":" << rc.x
      << ",\"y\":" << rc.y
      << ",\"width\":" << rc.width
      << ",\"height\":" << rc.height
      << ",\"visible\":" << (visible ? "true" : "false")
      << ",\"children\":[";

  bool first = true;
  for (uint32_t cid : n->children) {
    if (!first) out << ",";
    first = false;
    dumpNodeRecursive(cid, out);
  }
  out << "]}";
}

std::string Gtk4PlatformViewBackend::dumpTreeJson() const {
  if (!engine_ || engine_->rootId() == 0) return "{}";
  std::ostringstream out;
  dumpNodeRecursive(engine_->rootId(), out);
  return out.str();
}

} // namespace ns::desktop
