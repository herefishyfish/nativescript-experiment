#include "NsGtk4BackendInternal.h"

#include <algorithm>
#include <cmath>

namespace ns::desktop {

// --------------------------------------------------------------------------
// Introspection & Synthetic E2E Interaction Hooks (driving REAL GTK4 widgets)
// --------------------------------------------------------------------------

std::string Gtk4PlatformViewBackend::getNativeViewClass(uint32_t nodeId) const {
  auto it = nodes_.find(nodeId);
  if (it == nodes_.end() || !it->second->widget) return {};
  const char* typeName = G_OBJECT_TYPE_NAME(it->second->widget);
  return typeName ? std::string(typeName) : std::string();
}

NsNativeViewHandle Gtk4PlatformViewBackend::getNativeViewHandle(uint32_t nodeId) const {
  auto it = nodes_.find(nodeId);
  if (it == nodes_.end() || !it->second->widget) return 0;
  return reinterpret_cast<NsNativeViewHandle>(it->second->widget);
}

void Gtk4PlatformViewBackend::simulateClick(float x, float y) {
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

void Gtk4PlatformViewBackend::simulateMove(float x, float y) {
  if (!engine_) return;
  uint32_t nodeId = pickNodeAt(x, y, /*preferInteractive=*/false);
  if (nodeId != 0) {
    engine_->onNativeHover(nodeId, x, y);
  }
}

void Gtk4PlatformViewBackend::simulateScroll(float x, float y, float deltaY, float deltaX) {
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

void Gtk4PlatformViewBackend::simulateText(const std::string& utf8Text) {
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

void Gtk4PlatformViewBackend::simulateKey(uint32_t keyCode) {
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

// --------------------------------------------------------------------------
// Gesture / Focus Wiring & Widget Picking
// --------------------------------------------------------------------------

void Gtk4PlatformViewBackend::attachTapGesture(GtkNodeEntry& e) {
  if (!e.widget || e.tapControllerAttached) return;
  e.tapControllerAttached = true;
  GtkGesture* click = gtk_gesture_click_new();
  gtk_gesture_single_set_button(GTK_GESTURE_SINGLE(click), GDK_BUTTON_PRIMARY);
  g_object_set_data(G_OBJECT(click), "ns-node-id", GUINT_TO_POINTER(e.nodeId));
  g_signal_connect(click, "released", G_CALLBACK(staticTapReleasedCb), this);
  gtk_widget_add_controller(e.widget, GTK_EVENT_CONTROLLER(click));
}

void Gtk4PlatformViewBackend::attachFocusController(GtkWidget* widget) {
  if (!widget) return;
  GtkEventController* focus = gtk_event_controller_focus_new();
  g_signal_connect(focus, "enter", G_CALLBACK(staticFocusEnterCb), this);
  g_signal_connect(focus, "leave", G_CALLBACK(staticFocusLeaveCb), this);
  gtk_widget_add_controller(widget, focus);
}

uint32_t Gtk4PlatformViewBackend::findNodeIdForWidget(GtkWidget* w) const {
  while (w) {
    auto it = widgetToNodeId_.find(w);
    if (it != widgetToNodeId_.end()) return it->second;
    gpointer d = g_object_get_data(G_OBJECT(w), "ns-node-id");
    if (d) return GPOINTER_TO_UINT(d);
    w = gtk_widget_get_parent(w);
  }
  return 0;
}

uint32_t Gtk4PlatformViewBackend::pickNodeAt(float x, float y, bool preferInteractive) const {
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

uint32_t Gtk4PlatformViewBackend::pickScrollNodeAt(float x, float y) const {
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

bool Gtk4PlatformViewBackend::isInteractiveWidget(GtkWidget* w) {
  if (!w) return false;
  return GTK_IS_BUTTON(w) || GTK_IS_ENTRY(w) || GTK_IS_TEXT_VIEW(w) ||
         GTK_IS_SWITCH(w) || GTK_IS_SCALE(w);
}

// --------------------------------------------------------------------------
// Real GTK4 Signal Callbacks
// --------------------------------------------------------------------------

gboolean Gtk4PlatformViewBackend::staticTickCb(GtkWidget* /*widget*/, GdkFrameClock* /*clock*/, gpointer userData) {
  auto* self = static_cast<Gtk4PlatformViewBackend*>(userData);
  if (!self || self->destroying_) return G_SOURCE_REMOVE;
  self->checkWindowAllocationResize();
  if (self->engine_) {
    self->engine_->tickAnimations();
  }
  return G_SOURCE_CONTINUE;
}

gboolean Gtk4PlatformViewBackend::staticCloseRequestCb(GtkWindow* /*win*/, gpointer userData) {
  auto* self = static_cast<Gtk4PlatformViewBackend*>(userData);
  if (!self || self->destroying_) return FALSE;
  self->open_ = false;
  if (self->engine_) self->engine_->onCloseRequested();
  return FALSE;
}

void Gtk4PlatformViewBackend::staticDestroyCb(GtkWidget* /*widget*/, gpointer userData) {
  auto* self = static_cast<Gtk4PlatformViewBackend*>(userData);
  if (!self) return;
  self->open_ = false;
  self->window_ = nullptr;
  self->windowContainer_ = nullptr;
}

void Gtk4PlatformViewBackend::staticButtonClickedCb(GtkButton* btn, gpointer userData) {
  auto* self = static_cast<Gtk4PlatformViewBackend*>(userData);
  if (!self || self->destroying_ || !self->engine_) return;
  uint32_t nodeId = self->findNodeIdForWidget(GTK_WIDGET(btn));
  if (nodeId == 0) return;
  float w = static_cast<float>(gtk_widget_get_width(GTK_WIDGET(btn)));
  float h = static_cast<float>(gtk_widget_get_height(GTK_WIDGET(btn)));
  self->engine_->onNativeTap(nodeId, w * 0.5f, h * 0.5f);
}

void Gtk4PlatformViewBackend::staticEntryChangedCb(GtkEditable* editable, gpointer userData) {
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

void Gtk4PlatformViewBackend::staticTextBufferChangedCb(GtkTextBuffer* buf, gpointer userData) {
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

gboolean Gtk4PlatformViewBackend::staticSwitchStateSetCb(GtkSwitch* sw, gboolean state, gpointer userData) {
  auto* self = static_cast<Gtk4PlatformViewBackend*>(userData);
  if (!self || self->destroying_ || !self->engine_) return FALSE;
  uint32_t nodeId = self->findNodeIdForWidget(GTK_WIDGET(sw));
  auto it = self->nodes_.find(nodeId);
  if (it == self->nodes_.end() || it->second->suppressSignals) return FALSE;
  self->engine_->onNativeCheckedChange(nodeId, state != FALSE);
  // Return FALSE so GTK4's default handler completes state transition cleanly
  return FALSE;
}

void Gtk4PlatformViewBackend::staticScaleValueChangedCb(GtkRange* range, gpointer userData) {
  auto* self = static_cast<Gtk4PlatformViewBackend*>(userData);
  if (!self || self->destroying_ || !self->engine_) return;
  uint32_t nodeId = self->findNodeIdForWidget(GTK_WIDGET(range));
  auto it = self->nodes_.find(nodeId);
  if (it == self->nodes_.end() || it->second->suppressSignals) return;
  float val = static_cast<float>(gtk_range_get_value(range));
  it->second->value = val;
  self->engine_->onNativeValueChange(nodeId, val);
}

void Gtk4PlatformViewBackend::staticScrollAdjChangedCb(GtkAdjustment* adj, gpointer userData) {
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

void Gtk4PlatformViewBackend::staticTapReleasedCb(
  GtkGestureClick* gesture, int /*nPress*/, double x, double y, gpointer userData
) {
  auto* self = static_cast<Gtk4PlatformViewBackend*>(userData);
  if (!self || self->destroying_ || !self->engine_) return;
  uint32_t nodeId = GPOINTER_TO_UINT(g_object_get_data(G_OBJECT(gesture), "ns-node-id"));
  if (nodeId != 0) {
    self->engine_->onNativeTap(nodeId, static_cast<float>(x), static_cast<float>(y));
  }
}

void Gtk4PlatformViewBackend::staticFocusEnterCb(GtkEventControllerFocus* ctrl, gpointer userData) {
  auto* self = static_cast<Gtk4PlatformViewBackend*>(userData);
  if (!self || self->destroying_ || !self->engine_) return;
  GtkWidget* w = gtk_event_controller_get_widget(GTK_EVENT_CONTROLLER(ctrl));
  uint32_t nodeId = self->findNodeIdForWidget(w);
  if (nodeId != 0) {
    self->focusedNodeId_ = nodeId;
    self->engine_->onNativeFocus(nodeId);
  }
}

void Gtk4PlatformViewBackend::staticFocusLeaveCb(GtkEventControllerFocus* ctrl, gpointer userData) {
  auto* self = static_cast<Gtk4PlatformViewBackend*>(userData);
  if (!self || self->destroying_ || !self->engine_) return;
  GtkWidget* w = gtk_event_controller_get_widget(GTK_EVENT_CONTROLLER(ctrl));
  uint32_t nodeId = self->findNodeIdForWidget(w);
  if (nodeId != 0) {
    if (self->focusedNodeId_ == nodeId) self->focusedNodeId_ = 0;
    self->engine_->onNativeBlur(nodeId);
  }
}

} // namespace ns::desktop
