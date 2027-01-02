#include "NsGtk4BackendInternal.h"

#include <algorithm>
#include <cmath>

namespace ns::desktop {

// --------------------------------------------------------------------------
// Real Native Property Setters (Zero inline CSS rebuilds — coalesced in endLayoutBatch)
// --------------------------------------------------------------------------

void Gtk4PlatformViewBackend::setHostProp(
  uint32_t nodeId,
  uint8_t opcode,
  uint16_t propId,
  uint32_t arg0,
  uint32_t arg1,
  const uint8_t* slabData,
  uint32_t slabLen
) {
  auto it = nodes_.find(nodeId);
  if (it == nodes_.end() || !it->second->widget) return;
  auto& e = *it->second;
  (void)arg1;

  switch (opcode) {
    case OP_HOST_SET_BG_COLOR:
      if (!e.style.hasBgColor || e.style.bgColor != arg0) {
        e.style.hasBgColor = true;
        e.style.bgColor = arg0;
        markNodeCssDirty(e);
      }
      break;

    case OP_HOST_SET_OPACITY: {
      float nextOp = gtkClamp01(gtkBitsToFloat(arg0));
      if (std::fabs(nextOp - e.style.opacity) > 1e-4f) {
        e.style.opacity = nextOp;
        if (e.style.visibility != 1) {
          gtk_widget_set_opacity(e.widget, static_cast<double>(e.style.opacity));
          presentationDirty_ = true;
        }
      }
      break;
    }

    case OP_HOST_SET_VISIBILITY: {
      uint8_t vis = static_cast<uint8_t>(arg0 & 0xffu);
      if (vis != e.style.visibility) {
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
        presentationDirty_ = true;
      }
      break;
    }

    case OP_HOST_SET_CLIP: {
      int wantOverflow = (arg0 != 0u) ? 1 : 0;
      if (e.appliedOverflow != wantOverflow) {
        e.appliedOverflow = wantOverflow;
        gtk_widget_set_overflow(
          e.widget, (arg0 != 0u) ? GTK_OVERFLOW_HIDDEN : GTK_OVERFLOW_VISIBLE
        );
      }
      break;
    }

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
        } else if (propId == A11Y_IDENTIFIER) {
          e.a11yIdentifier = s;
          gtk_widget_set_name(e.widget, s.c_str());
        }
      }
      break;
    }

    case OP_HOST_SET_TRANSFORM: {
      float v = gtkBitsToFloat(arg0);
      bool changed = false;
      bool needsFixedApply = false;
      switch (propId) {
        case TF_TRANSLATE_X:
          if (std::fabs(e.style.translateX - v) > 1e-4f || !e.style.hasTransform) {
            e.style.translateX = v;
            e.style.hasTransform = true;
            changed = true;
          }
          break;
        case TF_TRANSLATE_Y:
          if (std::fabs(e.style.translateY - v) > 1e-4f || !e.style.hasTransform) {
            e.style.translateY = v;
            e.style.hasTransform = true;
            changed = true;
          }
          break;
        case TF_SCALE_X:
          if (std::fabs(e.style.scaleX - v) > 1e-4f || !e.style.hasTransform) {
            e.style.scaleX = v;
            e.style.hasTransform = true;
            changed = true;
            needsFixedApply = true;
          }
          break;
        case TF_SCALE_Y:
          if (std::fabs(e.style.scaleY - v) > 1e-4f || !e.style.hasTransform) {
            e.style.scaleY = v;
            e.style.hasTransform = true;
            changed = true;
            needsFixedApply = true;
          }
          break;
        case TF_ROTATE:
          if (std::fabs(e.style.rotateDeg - v) > 1e-4f || !e.style.hasTransform) {
            e.style.rotateDeg = v;
            e.style.hasTransform = true;
            changed = true;
            needsFixedApply = true;
          }
          break;
        case TF_ROTATE_X:
          if (std::fabs(e.style.rotateXDeg - v) > 1e-4f || !e.style.hasTransform) {
            e.style.rotateXDeg = v;
            e.style.hasTransform = true;
            changed = true;
            needsFixedApply = true;
          }
          break;
        case TF_ROTATE_Y:
          if (std::fabs(e.style.rotateYDeg - v) > 1e-4f || !e.style.hasTransform) {
            e.style.rotateYDeg = v;
            e.style.hasTransform = true;
            changed = true;
            needsFixedApply = true;
          }
          break;
        case TF_ORIGIN_X:
          if (std::fabs(e.style.originX - v) > 1e-4f || !e.style.hasOrigin) {
            e.style.originX = v;
            e.style.hasOrigin = true;
            changed = true;
            needsFixedApply = true;
          }
          break;
        case TF_ORIGIN_Y:
          if (std::fabs(e.style.originY - v) > 1e-4f || !e.style.hasOrigin) {
            e.style.originY = v;
            e.style.hasOrigin = true;
            changed = true;
            needsFixedApply = true;
          }
          break;
        case TF_RESET:
          e.style.translateX = 0.0f;
          e.style.translateY = 0.0f;
          e.style.scaleX = 1.0f;
          e.style.scaleY = 1.0f;
          e.style.rotateDeg = 0.0f;
          e.style.rotateXDeg = 0.0f;
          e.style.rotateYDeg = 0.0f;
          e.style.originX = 0.5f;
          e.style.originY = 0.5f;
          e.style.hasTransform = false;
          e.style.hasOrigin = false;
          changed = true;
          needsFixedApply = true;
          break;
        default:
          break;
      }
      if (changed) {
        if (widgetUsesFixedTransform(e)) {
          if (needsFixedApply) {
            applyWidgetFixedTransform(e, /*force=*/true);
          }
        } else {
          markNodeCssDirty(e);
        }
      }
      break;
    }

    default:
      break;
  }
}

void Gtk4PlatformViewBackend::setWidgetProp(
  uint32_t nodeId,
  uint8_t opcode,
  uint16_t propId,
  uint32_t arg0,
  uint32_t arg1
) {
  auto it = nodes_.find(nodeId);
  if (it == nodes_.end() || !it->second->widget) return;
  auto& e = *it->second;

  // View visual props (shared across all widgets)
  if (opcode == WOP_VIEW || (opcode >= WOP_STD_CONTENT && opcode <= WOP_STD_ABSOLUTE) || opcode == WOP_STD_VIEW_HOST) {
    switch (propId) {
      case VP_CORNER_RADIUS: {
        float cr = std::max(0.0f, gtkBitsToFloat(arg0));
        if (std::fabs(cr - e.style.cornerRadius) > 1e-3f) {
          e.style.cornerRadius = cr;
          markNodeCssDirty(e);
        }
        break;
      }
      case VP_BORDER_WIDTH: {
        float bw = std::max(0.0f, gtkBitsToFloat(arg0));
        if (std::fabs(bw - e.style.borderWidth) > 1e-3f) {
          e.style.borderWidth = bw;
          markNodeCssDirty(e);
        }
        break;
      }
      case VP_BORDER_COLOR:
        if (e.style.borderColor != arg0) {
          e.style.borderColor = arg0;
          markNodeCssDirty(e);
        }
        break;
      case VP_TAP_ENABLED:
        if (arg0 != 0u && !e.tapControllerAttached) {
          attachTapGesture(e);
        }
        break;
      default:
        break;
    }
    return;
  }

  // Text / Button / Input numeric props
  if (opcode == WOP_TEXT || opcode == WOP_STD_LABEL ||
      opcode == WOP_BUTTON || opcode == WOP_STD_BUTTON ||
      opcode == WOP_INPUT || opcode == WOP_STD_TEXT_FIELD ||
      opcode == WOP_STD_TEXT_VIEW || opcode == WOP_STD_SEARCH_BAR) {
    switch (propId) {
      case TP_FONT_SIZE: {
        float fs = gtkBitsToFloat(arg0);
        if (std::isfinite(fs) && fs >= 4.0f && std::fabs(fs - e.style.fontSize) > 1e-3f) {
          e.style.fontSize = fs;
          markNodeCssDirty(e);
        }
        break;
      }
      case TP_COLOR:
        if (!e.style.hasTextColor || e.style.textColor != arg0) {
          e.style.hasTextColor = true;
          e.style.textColor = arg0;
          if (labelUsesPangoColor(e)) {
            applyLabelColorAttr(e);
          } else {
            markNodeCssDirty(e);
          }
        }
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
      case TP_FONT_WEIGHT: {
        int fw = std::clamp(static_cast<int>(arg0), 100, 900);
        if (fw != e.style.fontWeight) {
          e.style.fontWeight = fw;
          markNodeCssDirty(e);
        }
        break;
      }
      case TP_FONT_ITALIC: {
        bool itl = (arg0 != 0u);
        if (itl != e.style.fontItalic) {
          e.style.fontItalic = itl;
          markNodeCssDirty(e);
        }
        break;
      }
      case TP_TEXT_WRAP:
        e.textWrap = (arg0 != 0u);
        applyLabelWrap(e);
        break;
      case IP_PLACEHOLDER_COLOR:
        if (!e.style.hasPlaceholderColor || e.style.placeholderColor != arg0) {
          e.style.hasPlaceholderColor = true;
          e.style.placeholderColor = arg0;
          markNodeCssDirty(e);
        }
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
      markNodeCssDirty(e);
    } else if (propId == SWP_OFF_BG_COLOR) {
      e.style.hasOffBgColor = true;
      e.style.offBgColor = arg0;
      markNodeCssDirty(e);
    } else if (propId == SWP_ENABLED) {
      gtk_widget_set_sensitive(e.widget, arg0 != 0u ? TRUE : FALSE);
    }
    return;
  }

  // Slider
  if (opcode == WOP_SLIDER || opcode == WOP_STD_SLIDER) {
    if (propId == SLP_VALUE) {
      e.value = gtkBitsToFloat(arg0);
      syncScaleAdjustment(e);
    } else if (propId == SLP_MIN_VALUE) {
      e.minValue = gtkBitsToFloat(arg0);
      syncScaleAdjustment(e);
    } else if (propId == SLP_MAX_VALUE) {
      e.maxValue = gtkBitsToFloat(arg0);
      syncScaleAdjustment(e);
    } else if (propId == SLP_STEP) {
      e.step = std::max(0.001f, gtkBitsToFloat(arg0));
      syncScaleAdjustment(e);
    } else if (propId == SLP_ACCENT_COLOR) {
      e.style.hasAccentColor = true;
      e.style.accentColor = arg0;
      markNodeCssDirty(e);
    } else if (propId == SLP_ENABLED) {
      gtk_widget_set_sensitive(e.widget, arg0 != 0u ? TRUE : FALSE);
    }
    return;
  }

  // Progress
  if (opcode == WOP_PROGRESS || opcode == WOP_STD_PROGRESS) {
    if (propId == PRP_VALUE) {
      e.value = gtkBitsToFloat(arg0);
      syncProgressBar(e);
    } else if (propId == PRP_MAX_VALUE) {
      e.maxValue = std::max(0.001f, gtkBitsToFloat(arg0));
      syncProgressBar(e);
    } else if (propId == PRP_ACCENT_COLOR) {
      e.style.hasAccentColor = true;
      e.style.accentColor = arg0;
      markNodeCssDirty(e);
    } else if (propId == PRP_TRACK_COLOR) {
      e.style.hasTrackColor = true;
      e.style.trackColor = arg0;
      markNodeCssDirty(e);
    }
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
      markNodeCssDirty(e);
    }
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
        e.contentW = std::max(0.0f, gtkBitsToFloat(arg0));
        e.contentH = std::max(0.0f, gtkBitsToFloat(arg1));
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
          gtk_adjustment_set_value(hadj, static_cast<double>(std::max(0.0f, gtkBitsToFloat(arg0))));
          e.suppressSignals = false;
        }
      } else if (propId == SCP_SCROLL_Y) {
        GtkAdjustment* vadj = gtk_scrolled_window_get_vadjustment(GTK_SCROLLED_WINDOW(e.widget));
        if (vadj) {
          e.suppressSignals = true;
          gtk_adjustment_set_value(vadj, static_cast<double>(std::max(0.0f, gtkBitsToFloat(arg0))));
          e.suppressSignals = false;
        }
      } else if (propId == SCP_SCROLL_TO) {
        GtkAdjustment* hadj = gtk_scrolled_window_get_hadjustment(GTK_SCROLLED_WINDOW(e.widget));
        GtkAdjustment* vadj = gtk_scrolled_window_get_vadjustment(GTK_SCROLLED_WINDOW(e.widget));
        e.suppressSignals = true;
        if (hadj) gtk_adjustment_set_value(hadj, static_cast<double>(std::max(0.0f, gtkBitsToFloat(arg0))));
        if (vadj) gtk_adjustment_set_value(vadj, static_cast<double>(std::max(0.0f, gtkBitsToFloat(arg1))));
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

void Gtk4PlatformViewBackend::setWidgetStringProp(
  uint32_t nodeId,
  uint8_t opcode,
  uint16_t propId,
  const std::string& value
) {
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
    if (e.text == value) return;
    e.text = value;
    if (GTK_IS_LABEL(e.widget)) {
      applyLabelTextWithTransform(e);
#if GTK_CHECK_VERSION(4, 14, 0)
      if (e.a11yLiveRegion != A11Y_LIVE_NONE && !value.empty()) {
        GtkAccessibleAnnouncementPriority prio = (e.a11yLiveRegion == A11Y_LIVE_ASSERTIVE)
          ? GTK_ACCESSIBLE_ANNOUNCEMENT_PRIORITY_HIGH
          : GTK_ACCESSIBLE_ANNOUNCEMENT_PRIORITY_MEDIUM;
        gtk_accessible_announce(GTK_ACCESSIBLE(e.widget), value.c_str(), prio);
      }
#endif
    } else if (GTK_IS_BUTTON(e.widget)) {
      gtk_button_set_label(GTK_BUTTON(e.widget), value.c_str());
      presentationDirty_ = true;
    } else if (GTK_IS_EDITABLE(e.widget)) {
      const char* cur = gtk_editable_get_text(GTK_EDITABLE(e.widget));
      if (!cur || value != cur) {
        e.suppressSignals = true;
        gtk_editable_set_text(GTK_EDITABLE(e.widget), value.c_str());
        e.suppressSignals = false;
        presentationDirty_ = true;
      }
    } else if (GTK_IS_TEXT_VIEW(e.widget)) {
      GtkTextBuffer* buf = gtk_text_view_get_buffer(GTK_TEXT_VIEW(e.widget));
      if (buf) {
        e.suppressSignals = true;
        gtk_text_buffer_set_text(buf, value.c_str(), static_cast<int>(value.size()));
        e.suppressSignals = false;
        presentationDirty_ = true;
      }
    }
    return;
  }

  if (propId == TP_FONT_FAMILY) {
    if (e.style.fontFamily != value) {
      e.style.fontFamily = value;
      markNodeCssDirty(e);
    }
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

void Gtk4PlatformViewBackend::setDynamicWidgetProp(
  uint32_t nodeId,
  uint16_t propId,
  uint32_t arg0,
  uint32_t arg1,
  const uint8_t* slabData,
  uint32_t slabLen
) {
  auto it = nodes_.find(nodeId);
  if (it == nodes_.end() || !it->second->isDynamic || !it->second->plugin) return;
  NsNativeViewHandle h = reinterpret_cast<NsNativeViewHandle>(it->second->widget);
  it->second->plugin->setProp(nodeId, h, propId, arg0, arg1, slabData, slabLen);
}

void Gtk4PlatformViewBackend::syncScaleAdjustment(GtkNodeEntry& e) {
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

void Gtk4PlatformViewBackend::syncProgressBar(GtkNodeEntry& e) {
  if (!GTK_IS_PROGRESS_BAR(e.widget)) return;
  double maxV = static_cast<double>(std::max(0.001f, e.maxValue));
  double frac = std::clamp(static_cast<double>(e.value) / maxV, 0.0, 1.0);
  gtk_progress_bar_set_fraction(GTK_PROGRESS_BAR(e.widget), frac);
}

void Gtk4PlatformViewBackend::syncScrollAdjustments(GtkNodeEntry& e) {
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

// --------------------------------------------------------------------------
// Native Measurement (REAL gtk_widget_measure & GTK4 PangoContext)
// --------------------------------------------------------------------------

ns_measure_size_t Gtk4PlatformViewBackend::measureNativeView(
  uint32_t nodeId,
  float knownW,
  float knownH,
  float availW,
  float availH
) {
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

  // Coalesced single flush before intrinsic measurement if any CSS rules are pending
  if (!dirtyCssNodes_.empty() || cssSheetNeedsReload_) {
    flushDirtyCss();
  }

  if (GTK_IS_PICTURE(e.widget)) {
    float nw = e.imageNaturalW > 0.0f ? e.imageNaturalW : 48.0f;
    float nh = e.imageNaturalH > 0.0f ? e.imageNaturalH : 48.0f;
    return {knownW >= 0.0f ? knownW : nw, knownH >= 0.0f ? knownH : nh};
  }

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

NsTextMetrics Gtk4PlatformViewBackend::measureText(
  const std::string& text,
  const NsTextStyle& style,
  float maxWidth
) {
  float fs = style.fontSize > 0.0f ? style.fontSize : 14.0f;
  NsTextMetrics m{0.0f, std::ceil(fs * 1.25f)};
  if (!windowContainer_) {
    m.width = std::max(0.0f, static_cast<float>(utf8::countCodepoints(text))) * fs * 0.56f;
    m.height = fs * 1.35f;
    return m;
  }

  std::string measured = applyGtkTextTransform(text, style.textTransform);
  PangoLayout* layout = gtk_widget_create_pango_layout(windowContainer_, measured.c_str());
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

  if (std::fabs(style.letterSpacing) > 0.001f) {
    PangoAttrList* attrs = pango_attr_list_new();
    pango_attr_list_insert(
      attrs,
      pango_attr_letter_spacing_new(static_cast<int>(std::round(style.letterSpacing * PANGO_SCALE)))
    );
    pango_layout_set_attributes(layout, attrs);
    pango_attr_list_unref(attrs);
  }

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

} // namespace ns::desktop
