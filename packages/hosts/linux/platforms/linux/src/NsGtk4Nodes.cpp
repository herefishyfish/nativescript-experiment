#include "NsGtk4BackendInternal.h"
#include "NsGtk4ImageLoader.h"

#include <algorithm>
#include <cmath>

namespace ns::desktop {

// --------------------------------------------------------------------------
// Real Native Platform View Lifecycle
// --------------------------------------------------------------------------

void Gtk4PlatformViewBackend::unparentFromFixed(GtkWidget* widget) {
  if (!widget) return;
  GtkWidget* parent = gtk_widget_get_parent(widget);
  if (!parent) return;
  if (GTK_IS_FIXED(parent)) {
    gtk_fixed_remove(GTK_FIXED(parent), widget);
  } else {
    gtk_widget_unparent(widget);
  }
}

bool Gtk4PlatformViewBackend::createNativeView(
  uint32_t nodeId,
  uint8_t widgetOpcode,
  uint32_t /*flags*/
) {
  if (!gtkAvailable_ || nodeId == 0) return false;
  if (nodes_.find(nodeId) != nodes_.end()) return true;

  auto entry = std::make_unique<GtkNodeEntry>();
  entry->nodeId = nodeId;
  entry->opcode = widgetOpcode;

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
  g_object_set_data(G_OBJECT(widget), "ns-node-id", GUINT_TO_POINTER(nodeId));

  entry->widget = widget;
  entry->container = container;
  widgetToNodeId_[widget] = nodeId;
  if (container && container != widget) {
    widgetToNodeId_[container] = nodeId;
  }

  // Widgets with default sub-node CSS rules (Button, Entry, ProgressBar) mark dirty once
  if (GTK_IS_BUTTON(widget) || GTK_IS_ENTRY(widget) || GTK_IS_PROGRESS_BAR(widget)) {
    markNodeCssDirty(*entry);
  }

  nodes_.emplace(nodeId, std::move(entry));
  return true;
}

bool Gtk4PlatformViewBackend::createDynamicNativeView(
  uint32_t nodeId,
  const std::shared_ptr<NsDesktopWidgetPlugin>& plugin,
  uint32_t createFlags
) {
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
  entry->isDynamic = true;
  entry->plugin = plugin;

  g_object_set_data(G_OBJECT(widget), "ns-node-id", GUINT_TO_POINTER(nodeId));
  widgetToNodeId_[widget] = nodeId;
  plugin->onDarkModeChanged(nodeId, reinterpret_cast<NsNativeViewHandle>(widget), darkMode_);
  nodes_.emplace(nodeId, std::move(entry));
  return true;
}

NsNativeViewHandle Gtk4PlatformViewBackend::getNativeParentHandle(uint32_t parentNodeId) const {
  if (parentNodeId == 0) {
    return reinterpret_cast<NsNativeViewHandle>(windowContainer_);
  }
  auto it = nodes_.find(parentNodeId);
  if (it == nodes_.end()) return reinterpret_cast<NsNativeViewHandle>(windowContainer_);
  GtkWidget* target = it->second->container ? it->second->container : it->second->widget;
  return reinterpret_cast<NsNativeViewHandle>(target ? target : windowContainer_);
}

bool Gtk4PlatformViewBackend::adoptNativeView(uint32_t nodeId, NsNativeViewHandle platformHandle) {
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
  entry->isAdopted = true;

  g_object_set_data(G_OBJECT(widget), "ns-node-id", GUINT_TO_POINTER(nodeId));
  widgetToNodeId_[widget] = nodeId;
  nodes_.emplace(nodeId, std::move(entry));
  return true;
}

void Gtk4PlatformViewBackend::destroyNativeView(uint32_t nodeId) {
  auto it = nodes_.find(nodeId);
  if (it == nodes_.end()) return;
  auto& e = *it->second;

  if (focusedNodeId_ == nodeId) {
    focusedNodeId_ = 0;
  }
  if (pointerNodeId_ == nodeId) {
    pointerNodeId_ = 0;
    pointerDown_ = false;
  }

  dirtyCssNodes_.erase(nodeId);
  presentationDirty_ = true;
  allocationDirty_ = true;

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

void Gtk4PlatformViewBackend::attachChild(uint32_t parentId, uint32_t childId, int32_t /*index*/) {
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
  const int px = static_cast<int>(std::round(cit->second->lastX));
  const int py = static_cast<int>(std::round(cit->second->lastY));
  gtk_fixed_put(GTK_FIXED(targetFixed), childWidget, static_cast<double>(px), static_cast<double>(py));
  cit->second->placedParent = targetFixed;
  cit->second->placedX = px;
  cit->second->placedY = py;
  cit->second->hasActiveGskTransform = false;
  if (widgetUsesFixedTransform(*cit->second)) {
    applyWidgetFixedTransform(*cit->second, /*force=*/false);
  }
  allocationDirty_ = true;
  presentationDirty_ = true;
}

void Gtk4PlatformViewBackend::detachChild(uint32_t parentId, uint32_t childId) {
  auto cit = nodes_.find(childId);
  if (cit == nodes_.end() || !cit->second->widget) return;
  (void)parentId;
  unparentFromFixed(cit->second->widget);
  cit->second->placedParent = nullptr;
  cit->second->placedX = -2147483647;
  cit->second->placedY = -2147483647;
  cit->second->hasActiveGskTransform = false;
  allocationDirty_ = true;
  presentationDirty_ = true;
}

void Gtk4PlatformViewBackend::applyFrame(
  uint32_t nodeId,
  float x,
  float y,
  float w,
  float h,
  bool clipped
) {
  auto it = nodes_.find(nodeId);
  if (it == nodes_.end() || !it->second->widget) return;
  auto& e = *it->second;

  e.lastX = x;
  e.lastY = y;
  e.lastW = w;
  e.lastH = h;

  int iw = std::max(0, static_cast<int>(std::round(w)));
  int ih = std::max(0, static_cast<int>(std::round(h)));
  bool sizeChanged = (iw != e.reqW || ih != e.reqH);
  if (sizeChanged) {
    e.reqW = iw;
    e.reqH = ih;
    gtk_widget_set_size_request(e.widget, iw, ih);
    allocationDirty_ = true;
    presentationDirty_ = true;
  }

  if (clipped || GTK_IS_LABEL(e.widget) || GTK_IS_PICTURE(e.widget)) {
    if (e.appliedOverflow != 1) {
      e.appliedOverflow = 1;
      gtk_widget_set_overflow(e.widget, GTK_OVERFLOW_HIDDEN);
      presentationDirty_ = true;
    }
  } else if (GTK_IS_FIXED(e.widget)) {
    if (e.appliedOverflow != 0) {
      e.appliedOverflow = 0;
      gtk_widget_set_overflow(e.widget, GTK_OVERFLOW_VISIBLE);
      presentationDirty_ = true;
    }
  }

  if (widgetUsesFixedTransform(e)) {
    const bool needsTransformRefresh = sizeChanged && (e.style.hasTransform || e.hasActiveGskTransform ||
      (e.style.hasCssVisual && ((e.style.cssVisual.visual_flags & NS_MASON_VISUAL_HAS_TRANSFORM) != 0u)));
    applyWidgetFixedTransform(e, /*force=*/needsTransformRefresh);
  } else {
    GtkWidget* parent = gtk_widget_get_parent(e.widget);
    if (parent && GTK_IS_FIXED(parent)) {
      int rx = static_cast<int>(std::round(x));
      int ry = static_cast<int>(std::round(y));
      if (parent != e.placedParent || rx != e.placedX || ry != e.placedY) {
        e.placedParent = parent;
        e.placedX = rx;
        e.placedY = ry;
        gtk_fixed_move(GTK_FIXED(parent), e.widget, static_cast<double>(rx), static_cast<double>(ry));
        allocationDirty_ = true;
        presentationDirty_ = true;
      }
    }
  }

  if (sizeChanged && GTK_IS_SCROLLED_WINDOW(e.widget)) {
    syncScrollAdjustments(e);
  }

  if (sizeChanged && e.isDynamic && e.plugin && e.widget) {
    e.plugin->onFrameApplied(nodeId, reinterpret_cast<NsNativeViewHandle>(e.widget), w, h);
  }
}

void Gtk4PlatformViewBackend::endLayoutBatch() {
  // Flush ALL coalesced node CSS mutations in O(dirty) class swaps (+ reload ONLY on unseen hash)
  flushDirtyCss();
}

void Gtk4PlatformViewBackend::flushPresentation() {
  flushDirtyCss();
  if (!presentationDirty_) return;
  presentationDirty_ = false;
  if (window_) {
    drainGtkMainContext(4);
  }
}

void Gtk4PlatformViewBackend::loadImageTexture(GtkNodeEntry& e, const std::string& src) {
  e.imageSrc = src;
  e.imageNaturalW = 0.0f;
  e.imageNaturalH = 0.0f;
  uint64_t gen = ++e.imageLoadGen;
  if (!GTK_IS_PICTURE(e.widget)) return;

  if (src.empty()) {
    gtk_picture_set_paintable(GTK_PICTURE(e.widget), nullptr);
    return;
  }

  uint32_t nodeId = e.nodeId;
  std::weak_ptr<bool> weakAlive = aliveToken_;
  NsGtk4ImageLoader::instance().load(
    src,
    [this, weakAlive, nodeId, gen](GdkTexture* tex, float natW, float natH) {
      auto alive = weakAlive.lock();
      if (!alive || !*alive || destroying_) return;
      auto it = nodes_.find(nodeId);
      if (it == nodes_.end() || !it->second || !GTK_IS_PICTURE(it->second->widget)) return;
      auto& entry = *it->second;
      if (entry.imageLoadGen != gen) return;

      if (tex) {
        entry.imageNaturalW = natW;
        entry.imageNaturalH = natH;
        gtk_picture_set_paintable(GTK_PICTURE(entry.widget), GDK_PAINTABLE(tex));
        if (engine_) {
          engine_->markNodeDirty(nodeId);
        }
      }
    }
  );
}

} // namespace ns::desktop
