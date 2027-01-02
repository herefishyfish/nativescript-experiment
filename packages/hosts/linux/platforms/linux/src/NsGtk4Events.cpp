#include "NsGtk4BackendInternal.h"

#include <algorithm>
#include <chrono>
#include <cmath>
#include <sstream>
#include <thread>

namespace ns::desktop {

namespace {

constexpr float kSwipeMinDistancePx = 30.0f;
constexpr float kRadToDeg = 57.29577951308232f;

uint32_t classifySwipeDirection(float dx, float dy) {
  if (std::fabs(dx) >= std::fabs(dy)) {
    return (dx >= 0.0f) ? SWIPE_DIR_RIGHT : SWIPE_DIR_LEFT;
  }
  return (dy >= 0.0f) ? SWIPE_DIR_DOWN : SWIPE_DIR_UP;
}

} // namespace

// --------------------------------------------------------------------------
// Introspection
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

// --------------------------------------------------------------------------
// 0xA8 Gesture Recognizer Registration
// --------------------------------------------------------------------------

void Gtk4PlatformViewBackend::setGestureMask(
  uint32_t nodeId,
  uint32_t mask,
  uint32_t swipeDirectionMask
) {
  auto it = nodes_.find(nodeId);
  if (it == nodes_.end() || !it->second || !it->second->widget) return;
  auto& e = *it->second;
  e.gestureMask = mask;
  e.swipeDirectionMask = swipeDirectionMask ? swipeDirectionMask : SWIPE_DIR_ALL;
  attachGestureControllers(e);
}

void Gtk4PlatformViewBackend::attachTapGesture(GtkNodeEntry& e) {
  if (!e.widget || e.tapControllerAttached) return;
  e.tapControllerAttached = true;
  GtkGesture* click = gtk_gesture_click_new();
  gtk_gesture_single_set_button(GTK_GESTURE_SINGLE(click), GDK_BUTTON_PRIMARY);
  g_object_set_data(G_OBJECT(click), "ns-node-id", GUINT_TO_POINTER(e.nodeId));
  g_signal_connect(click, "released", G_CALLBACK(staticTapReleasedCb), this);
  gtk_widget_add_controller(e.widget, GTK_EVENT_CONTROLLER(click));
}

void Gtk4PlatformViewBackend::attachGestureControllers(GtkNodeEntry& e) {
  if (!e.widget) return;
  const uint32_t m = e.gestureMask;

  if ((m & (GESTURE_MASK_TAP | GESTURE_MASK_DOUBLE_TAP)) != 0u && !e.tapControllerAttached) {
    attachTapGesture(e);
  }
  if ((m & GESTURE_MASK_LONG_PRESS) != 0u && !e.longPressControllerAttached) {
    e.longPressControllerAttached = true;
    GtkGesture* lp = gtk_gesture_long_press_new();
    g_object_set_data(G_OBJECT(lp), "ns-node-id", GUINT_TO_POINTER(e.nodeId));
    g_signal_connect(lp, "pressed", G_CALLBACK(staticLongPressCb), this);
    gtk_widget_add_controller(e.widget, GTK_EVENT_CONTROLLER(lp));
  }
  if ((m & (GESTURE_MASK_PAN | GESTURE_MASK_SWIPE)) != 0u && !e.dragControllerAttached) {
    e.dragControllerAttached = true;
    GtkGesture* drag = gtk_gesture_drag_new();
    g_object_set_data(G_OBJECT(drag), "ns-node-id", GUINT_TO_POINTER(e.nodeId));
    g_signal_connect(drag, "drag-begin", G_CALLBACK(staticDragBeginCb), this);
    g_signal_connect(drag, "drag-update", G_CALLBACK(staticDragUpdateCb), this);
    g_signal_connect(drag, "drag-end", G_CALLBACK(staticDragEndCb), this);
    gtk_widget_add_controller(e.widget, GTK_EVENT_CONTROLLER(drag));
  }
  if ((m & GESTURE_MASK_PINCH) != 0u && !e.zoomControllerAttached) {
    e.zoomControllerAttached = true;
    GtkGesture* zoom = gtk_gesture_zoom_new();
    g_object_set_data(G_OBJECT(zoom), "ns-node-id", GUINT_TO_POINTER(e.nodeId));
    g_signal_connect(zoom, "begin", G_CALLBACK(staticZoomBeginCb), this);
    g_signal_connect(zoom, "scale-changed", G_CALLBACK(staticZoomScaleChangedCb), this);
    g_signal_connect(zoom, "end", G_CALLBACK(staticZoomEndCb), this);
    gtk_widget_add_controller(e.widget, GTK_EVENT_CONTROLLER(zoom));
  }
  if ((m & GESTURE_MASK_ROTATION) != 0u && !e.rotateControllerAttached) {
    e.rotateControllerAttached = true;
    GtkGesture* rot = gtk_gesture_rotate_new();
    g_object_set_data(G_OBJECT(rot), "ns-node-id", GUINT_TO_POINTER(e.nodeId));
    g_signal_connect(rot, "angle-changed", G_CALLBACK(staticRotateAngleChangedCb), this);
    gtk_widget_add_controller(e.widget, GTK_EVENT_CONTROLLER(rot));
  }
}

void Gtk4PlatformViewBackend::attachFocusController(GtkWidget* widget) {
  if (!widget) return;
  GtkEventController* focus = gtk_event_controller_focus_new();
  g_signal_connect(focus, "enter", G_CALLBACK(staticFocusEnterCb), this);
  g_signal_connect(focus, "leave", G_CALLBACK(staticFocusLeaveCb), this);
  gtk_widget_add_controller(widget, focus);
}

// --------------------------------------------------------------------------
// Synthetic E2E Interaction Hooks (driving REAL GTK4 widgets & gestures)
// --------------------------------------------------------------------------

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

  if ((e.gestureMask & GESTURE_MASK_TAP) != 0u) {
    engine_->onNativeGesture(nodeId, GESTURE_TAP, GESTURE_STATE_ENDED, x, y);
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

void Gtk4PlatformViewBackend::simulatePointer(
  NsPointerPhase phase,
  float x,
  float y,
  uint32_t /*pointerId*/
) {
  if (!engine_) return;
  flushPresentation();

  if (phase == NsPointerPhase::Down) {
    uint32_t panTarget = pickGestureNodeAt(x, y, GESTURE_MASK_PAN | GESTURE_MASK_SWIPE);
    pointerNodeId_ = panTarget != 0 ? panTarget : pickNodeAt(x, y, /*preferInteractive=*/true);
    pointerDown_ = (pointerNodeId_ != 0);
    pointerStartX_ = pointerLastX_ = x;
    pointerStartY_ = pointerLastY_ = y;
    if (pointerDown_) {
      auto it = nodes_.find(pointerNodeId_);
      if (it != nodes_.end() && (it->second->gestureMask & GESTURE_MASK_PAN) != 0u) {
        engine_->onNativeGesture(pointerNodeId_, GESTURE_PAN, GESTURE_STATE_BEGAN, x, y, 0.0f, 0.0f);
      }
    }
    return;
  }

  if (phase == NsPointerPhase::Move) {
    simulateMove(x, y);
    if (pointerDown_ && pointerNodeId_ != 0) {
      float dx = x - pointerStartX_;
      float dy = y - pointerStartY_;
      pointerLastX_ = x;
      pointerLastY_ = y;
      auto it = nodes_.find(pointerNodeId_);
      if (it != nodes_.end() && (it->second->gestureMask & GESTURE_MASK_PAN) != 0u) {
        engine_->onNativeGesture(pointerNodeId_, GESTURE_PAN, GESTURE_STATE_CHANGED, x, y, dx, dy);
      }
    }
    return;
  }

  if (phase == NsPointerPhase::Up) {
    if (!pointerDown_) return;
    uint32_t nid = pointerNodeId_;
    float dx = x - pointerStartX_;
    float dy = y - pointerStartY_;
    float dist = std::hypot(dx, dy);
    pointerDown_ = false;
    pointerNodeId_ = 0;

    auto it = nodes_.find(nid);
    if (it != nodes_.end()) {
      const uint32_t mask = it->second->gestureMask;
      if ((mask & GESTURE_MASK_PAN) != 0u) {
        engine_->onNativeGesture(nid, GESTURE_PAN, GESTURE_STATE_ENDED, x, y, dx, dy);
      }
      if ((mask & GESTURE_MASK_SWIPE) != 0u && dist >= kSwipeMinDistancePx) {
        uint32_t dir = classifySwipeDirection(dx, dy);
        if ((it->second->swipeDirectionMask & dir) != 0u) {
          engine_->onNativeGesture(nid, GESTURE_SWIPE, GESTURE_STATE_ENDED, x, y, dx, dy, 1.0f, 0.0f, dir);
        }
      } else if (dist < 8.0f) {
        simulateClick(x, y);
      }
    }
    return;
  }

  if (phase == NsPointerPhase::Cancel && pointerDown_) {
    uint32_t nid = pointerNodeId_;
    pointerDown_ = false;
    pointerNodeId_ = 0;
    auto it = nodes_.find(nid);
    if (it != nodes_.end() && (it->second->gestureMask & GESTURE_MASK_PAN) != 0u) {
      engine_->onNativeGesture(
        nid, GESTURE_PAN, GESTURE_STATE_CANCELLED, x, y, x - pointerStartX_, y - pointerStartY_
      );
    }
  }
}

void Gtk4PlatformViewBackend::simulateDrag(
  float x1, float y1, float x2, float y2, uint32_t steps, uint32_t durationMs
) {
  if (!engine_) return;
  uint32_t n = std::max<uint32_t>(1u, steps);
  uint32_t stepDelay = durationMs > 0 ? std::min<uint32_t>(20u, durationMs / n) : 0u;
  simulatePointer(NsPointerPhase::Down, x1, y1, 0);
  for (uint32_t i = 1; i <= n; ++i) {
    float t = static_cast<float>(i) / static_cast<float>(n);
    float cx = x1 + (x2 - x1) * t;
    float cy = y1 + (y2 - y1) * t;
    simulatePointer(NsPointerPhase::Move, cx, cy, 0);
    if (stepDelay > 0) {
      std::this_thread::sleep_for(std::chrono::milliseconds(stepDelay));
    }
  }
  simulatePointer(NsPointerPhase::Up, x2, y2, 0);
}

void Gtk4PlatformViewBackend::simulateSwipe(
  float x1, float y1, float x2, float y2, uint32_t /*durationMs*/
) {
  if (!engine_) return;
  flushPresentation();
  float dx = x2 - x1;
  float dy = y2 - y1;
  uint32_t dir = classifySwipeDirection(dx, dy);
  uint32_t target = pickGestureNodeAt(x1, y1, GESTURE_MASK_SWIPE);
  if (target != 0) {
    auto it = nodes_.find(target);
    if (it != nodes_.end() && (it->second->swipeDirectionMask & dir) != 0u) {
      engine_->onNativeGesture(target, GESTURE_SWIPE, GESTURE_STATE_ENDED, x2, y2, dx, dy, 1.0f, 0.0f, dir);
      return;
    }
  }
  // Fallback: drive GtkScrolledWindow if swipe occurs over a scroll container
  uint32_t scrollId = pickScrollNodeAt(x1, y1);
  if (scrollId != 0) {
    simulateScroll(x1, y1, dy, dx);
  }
}

void Gtk4PlatformViewBackend::simulateLongPress(float x, float y) {
  if (!engine_) return;
  flushPresentation();
  uint32_t target = pickGestureNodeAt(x, y, GESTURE_MASK_LONG_PRESS);
  if (target == 0) target = pickNodeAt(x, y, /*preferInteractive=*/true);
  if (target != 0) {
    engine_->onNativeGesture(target, GESTURE_LONG_PRESS, GESTURE_STATE_ENDED, x, y);
  }
}

// --------------------------------------------------------------------------
// Widget Picking Helpers
// --------------------------------------------------------------------------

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

  uint32_t bestId = 0;
  float bestArea = 1e30f;
  bool bestInteractive = false;

  for (const auto& kv : nodes_) {
    uint32_t nid = kv.first;
    const auto& e = *kv.second;
    if (!e.widget || !gtk_widget_get_visible(e.widget)) continue;
    if (!gtk_widget_get_can_target(e.widget)) continue;
    NsRect rc{};
    if (!engine_ || !engine_->computeNodeWorldRect(nid, rc)) continue;
    if (rc.width <= 0.0f || rc.height <= 0.0f) continue;
    if (x < rc.left() || x > rc.right() || y < rc.top() || y > rc.bottom()) continue;

    bool inter = isInteractiveWidget(e.widget) || e.tapControllerAttached || e.gestureMask != 0u || e.isDynamic;
    float area = rc.width * rc.height;
    if (preferInteractive) {
      if (inter && !bestInteractive) {
        bestId = nid; bestArea = area; bestInteractive = true;
      } else if (inter == bestInteractive && area <= bestArea) {
        bestId = nid; bestArea = area;
      }
    } else if (area <= bestArea) {
      bestId = nid; bestArea = area;
    }
  }
  return bestId;
}

uint32_t Gtk4PlatformViewBackend::pickGestureNodeAt(float x, float y, uint32_t requiredMask) const {
  uint32_t bestId = 0;
  float bestArea = 1e30f;
  for (const auto& kv : nodes_) {
    const auto& e = *kv.second;
    if (!e.widget || !gtk_widget_get_visible(e.widget)) continue;
    if ((e.gestureMask & requiredMask) == 0u) continue;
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
// Real GTK4 Signal & Gesture Callbacks
// --------------------------------------------------------------------------

gboolean Gtk4PlatformViewBackend::staticTickCb(GtkWidget* /*widget*/, GdkFrameClock* /*clock*/, gpointer userData) {
  auto* self = static_cast<Gtk4PlatformViewBackend*>(userData);
  if (!self || self->destroying_) return G_SOURCE_REMOVE;
  self->checkWindowAllocationResize();
  if (self->engine_) {
    bool stillActive = self->engine_->tickAnimations();
    if (!stillActive && self->engine_->getActiveAnimationCount() == 0) {
      self->tickCallbackId_ = 0;
      return G_SOURCE_REMOVE;
    }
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
  self->tickCallbackId_ = 0;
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
  GtkGestureClick* gesture, int nPress, double x, double y, gpointer userData
) {
  auto* self = static_cast<Gtk4PlatformViewBackend*>(userData);
  if (!self || self->destroying_ || !self->engine_) return;
  uint32_t nodeId = GPOINTER_TO_UINT(g_object_get_data(G_OBJECT(gesture), "ns-node-id"));
  if (nodeId == 0) return;
  auto it = self->nodes_.find(nodeId);
  uint32_t mask = (it != self->nodes_.end()) ? it->second->gestureMask : GESTURE_MASK_NONE;
  if (nPress >= 2 && (mask & GESTURE_MASK_DOUBLE_TAP) != 0u) {
    self->engine_->onNativeGesture(
      nodeId, GESTURE_DOUBLE_TAP, GESTURE_STATE_ENDED, static_cast<float>(x), static_cast<float>(y)
    );
    return;
  }
  if ((mask & GESTURE_MASK_TAP) != 0u) {
    self->engine_->onNativeGesture(
      nodeId, GESTURE_TAP, GESTURE_STATE_ENDED, static_cast<float>(x), static_cast<float>(y)
    );
  }
  self->engine_->onNativeTap(nodeId, static_cast<float>(x), static_cast<float>(y));
}

void Gtk4PlatformViewBackend::staticLongPressCb(
  GtkGestureLongPress* gesture, double x, double y, gpointer userData
) {
  auto* self = static_cast<Gtk4PlatformViewBackend*>(userData);
  if (!self || self->destroying_ || !self->engine_) return;
  uint32_t nodeId = GPOINTER_TO_UINT(g_object_get_data(G_OBJECT(gesture), "ns-node-id"));
  if (nodeId != 0) {
    self->engine_->onNativeGesture(
      nodeId, GESTURE_LONG_PRESS, GESTURE_STATE_ENDED, static_cast<float>(x), static_cast<float>(y)
    );
  }
}

void Gtk4PlatformViewBackend::staticDragBeginCb(
  GtkGestureDrag* gesture, double startX, double startY, gpointer userData
) {
  auto* self = static_cast<Gtk4PlatformViewBackend*>(userData);
  if (!self || self->destroying_ || !self->engine_) return;
  uint32_t nodeId = GPOINTER_TO_UINT(g_object_get_data(G_OBJECT(gesture), "ns-node-id"));
  auto it = self->nodes_.find(nodeId);
  if (it == self->nodes_.end()) return;
  it->second->dragStartX = startX;
  it->second->dragStartY = startY;
  if ((it->second->gestureMask & GESTURE_MASK_PAN) != 0u) {
    self->engine_->onNativeGesture(
      nodeId, GESTURE_PAN, GESTURE_STATE_BEGAN,
      static_cast<float>(startX), static_cast<float>(startY), 0.0f, 0.0f
    );
  }
}

void Gtk4PlatformViewBackend::staticDragUpdateCb(
  GtkGestureDrag* gesture, double offsetX, double offsetY, gpointer userData
) {
  auto* self = static_cast<Gtk4PlatformViewBackend*>(userData);
  if (!self || self->destroying_ || !self->engine_) return;
  uint32_t nodeId = GPOINTER_TO_UINT(g_object_get_data(G_OBJECT(gesture), "ns-node-id"));
  auto it = self->nodes_.find(nodeId);
  if (it == self->nodes_.end()) return;
  if ((it->second->gestureMask & GESTURE_MASK_PAN) != 0u) {
    self->engine_->onNativeGesture(
      nodeId, GESTURE_PAN, GESTURE_STATE_CHANGED,
      static_cast<float>(it->second->dragStartX + offsetX),
      static_cast<float>(it->second->dragStartY + offsetY),
      static_cast<float>(offsetX),
      static_cast<float>(offsetY)
    );
  }
}

void Gtk4PlatformViewBackend::staticDragEndCb(
  GtkGestureDrag* gesture, double offsetX, double offsetY, gpointer userData
) {
  auto* self = static_cast<Gtk4PlatformViewBackend*>(userData);
  if (!self || self->destroying_ || !self->engine_) return;
  uint32_t nodeId = GPOINTER_TO_UINT(g_object_get_data(G_OBJECT(gesture), "ns-node-id"));
  auto it = self->nodes_.find(nodeId);
  if (it == self->nodes_.end()) return;
  float endX = static_cast<float>(it->second->dragStartX + offsetX);
  float endY = static_cast<float>(it->second->dragStartY + offsetY);
  float dx = static_cast<float>(offsetX);
  float dy = static_cast<float>(offsetY);

  if ((it->second->gestureMask & GESTURE_MASK_PAN) != 0u) {
    self->engine_->onNativeGesture(nodeId, GESTURE_PAN, GESTURE_STATE_ENDED, endX, endY, dx, dy);
  }
  if ((it->second->gestureMask & GESTURE_MASK_SWIPE) != 0u && std::hypot(dx, dy) >= kSwipeMinDistancePx) {
    uint32_t dir = classifySwipeDirection(dx, dy);
    if ((it->second->swipeDirectionMask & dir) != 0u) {
      self->engine_->onNativeGesture(nodeId, GESTURE_SWIPE, GESTURE_STATE_ENDED, endX, endY, dx, dy, 1.0f, 0.0f, dir);
    }
  }
}

void Gtk4PlatformViewBackend::staticZoomBeginCb(
  GtkGesture* gesture, GdkEventSequence* /*seq*/, gpointer userData
) {
  auto* self = static_cast<Gtk4PlatformViewBackend*>(userData);
  if (!self || self->destroying_ || !self->engine_) return;
  uint32_t nodeId = GPOINTER_TO_UINT(g_object_get_data(G_OBJECT(gesture), "ns-node-id"));
  if (nodeId != 0) {
    self->engine_->onNativeGesture(nodeId, GESTURE_PINCH, GESTURE_STATE_BEGAN, 0.0f, 0.0f, 0.0f, 0.0f, 1.0f);
  }
}

void Gtk4PlatformViewBackend::staticZoomScaleChangedCb(
  GtkGestureZoom* gesture, double scale, gpointer userData
) {
  auto* self = static_cast<Gtk4PlatformViewBackend*>(userData);
  if (!self || self->destroying_ || !self->engine_) return;
  uint32_t nodeId = GPOINTER_TO_UINT(g_object_get_data(G_OBJECT(gesture), "ns-node-id"));
  if (nodeId != 0) {
    self->engine_->onNativeGesture(
      nodeId, GESTURE_PINCH, GESTURE_STATE_CHANGED, 0.0f, 0.0f, 0.0f, 0.0f, static_cast<float>(scale)
    );
  }
}

void Gtk4PlatformViewBackend::staticZoomEndCb(
  GtkGesture* gesture, GdkEventSequence* /*seq*/, gpointer userData
) {
  auto* self = static_cast<Gtk4PlatformViewBackend*>(userData);
  if (!self || self->destroying_ || !self->engine_) return;
  uint32_t nodeId = GPOINTER_TO_UINT(g_object_get_data(G_OBJECT(gesture), "ns-node-id"));
  if (nodeId != 0) {
    double scale = gtk_gesture_zoom_get_scale_delta(GTK_GESTURE_ZOOM(gesture));
    self->engine_->onNativeGesture(
      nodeId, GESTURE_PINCH, GESTURE_STATE_ENDED, 0.0f, 0.0f, 0.0f, 0.0f, static_cast<float>(scale)
    );
  }
}

void Gtk4PlatformViewBackend::staticRotateAngleChangedCb(
  GtkGestureRotate* gesture, double angle, double /*angleDelta*/, gpointer userData
) {
  auto* self = static_cast<Gtk4PlatformViewBackend*>(userData);
  if (!self || self->destroying_ || !self->engine_) return;
  uint32_t nodeId = GPOINTER_TO_UINT(g_object_get_data(G_OBJECT(gesture), "ns-node-id"));
  if (nodeId != 0) {
    self->engine_->onNativeGesture(
      nodeId, GESTURE_ROTATION, GESTURE_STATE_CHANGED,
      0.0f, 0.0f, 0.0f, 0.0f, 1.0f, static_cast<float>(angle) * kRadToDeg
    );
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
