#include "NsGtk4BackendInternal.h"

#include <algorithm>
#include <cctype>
#include <cmath>
#include <cstdio>
#include <cstring>

namespace ns::desktop {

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

const char* gtkCursorNameForMason(uint8_t cursor) {
  switch (cursor) {
    case NS_MASON_CURSOR_DEFAULT:     return "default";
    case NS_MASON_CURSOR_POINTER:     return "pointer";
    case NS_MASON_CURSOR_TEXT:        return "text";
    case NS_MASON_CURSOR_MOVE:        return "move";
    case NS_MASON_CURSOR_NOT_ALLOWED: return "not-allowed";
    case NS_MASON_CURSOR_GRAB:        return "grab";
    case NS_MASON_CURSOR_GRABBING:    return "grabbing";
    case NS_MASON_CURSOR_CROSSHAIR:   return "crosshair";
    case NS_MASON_CURSOR_WAIT:        return "wait";
    case NS_MASON_CURSOR_HELP:        return "help";
    case NS_MASON_CURSOR_EW_RESIZE:   return "ew-resize";
    case NS_MASON_CURSOR_NS_RESIZE:   return "ns-resize";
    case NS_MASON_CURSOR_NESW_RESIZE: return "nesw-resize";
    case NS_MASON_CURSOR_NWSE_RESIZE: return "nwse-resize";
    case NS_MASON_CURSOR_ZOOM_IN:     return "zoom-in";
    case NS_MASON_CURSOR_ZOOM_OUT:    return "zoom-out";
    case NS_MASON_CURSOR_NONE:        return "none";
    default:                          return nullptr;
  }
}

std::string applyGtkTextTransform(const std::string& raw, uint8_t mode) {
  if (raw.empty() || mode == NS_MASON_TEXT_TRANSFORM_NONE) return raw;
  if (mode == NS_MASON_TEXT_TRANSFORM_UPPERCASE) {
    char* up = g_utf8_strup(raw.c_str(), static_cast<gssize>(raw.size()));
    if (!up) return raw;
    std::string out(up);
    g_free(up);
    return out;
  }
  if (mode == NS_MASON_TEXT_TRANSFORM_LOWERCASE) {
    char* lo = g_utf8_strdown(raw.c_str(), static_cast<gssize>(raw.size()));
    if (!lo) return raw;
    std::string out(lo);
    g_free(lo);
    return out;
  }
  if (mode == NS_MASON_TEXT_TRANSFORM_CAPITALIZE) {
    std::string out = raw;
    bool newWord = true;
    for (char& ch : out) {
      unsigned char uc = static_cast<unsigned char>(ch);
      if (std::isspace(uc)) {
        newWord = true;
      } else if (newWord) {
        ch = static_cast<char>(std::toupper(uc));
        newWord = false;
      }
    }
    return out;
  }
  return raw;
}

void gtkLoadCssProviderString(GtkCssProvider* provider, const std::string& css) {
  if (!provider) return;
#if GTK_CHECK_VERSION(4, 12, 0)
  gtk_css_provider_load_from_string(provider, css.c_str());
#else
  gtk_css_provider_load_from_data(provider, css.c_str(), static_cast<gssize>(css.size()));
#endif
}

// --------------------------------------------------------------------------
// Consolidated Single-Provider CSS Visual Styling & Theme Helpers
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

void Gtk4PlatformViewBackend::markNodeCssDirty(GtkNodeEntry& e) {
  e.cssDirty = true;
  dirtyCssNodes_.insert(e.nodeId);
  presentationDirty_ = true;
}

void Gtk4PlatformViewBackend::getBackendCssStats(uint64_t& rebuildCount, double& rebuildMs) const {
  rebuildCount = cssRebuildCount_;
  rebuildMs = cssRebuildMs_;
}

uint64_t Gtk4PlatformViewBackend::fnv1a64(const std::string& data) {
  uint64_t h = 14695981039346656037ULL;
  for (unsigned char c : data) {
    h ^= static_cast<uint64_t>(c);
    h *= 1099511628211ULL;
  }
  return h;
}

bool Gtk4PlatformViewBackend::labelUsesPangoColor(const GtkNodeEntry& e) {
  if (!e.widget || !GTK_IS_LABEL(e.widget)) return false;
  if (e.style.hasCssVisual &&
      e.style.cssVisual.background_clip == NS_MASON_BG_CLIP_TEXT &&
      ((e.style.cssVisual.visual_flags & NS_MASON_VISUAL_HAS_GRADIENT) != 0u)) {
    return false;
  }
  return true;
}

bool Gtk4PlatformViewBackend::widgetUsesFixedTransform(const GtkNodeEntry& e) {
  return e.widget != nullptr && !e.isAdopted;
}

void Gtk4PlatformViewBackend::applyWidgetFixedTransform(GtkNodeEntry& e, bool force) {
  if (!e.widget) return;
  GtkWidget* parent = gtk_widget_get_parent(e.widget);
  if (!parent || !GTK_IS_FIXED(parent)) return;

  const int rx = static_cast<int>(std::round(e.lastX));
  const int ry = static_cast<int>(std::round(e.lastY));
  const auto& st = e.style;

  const bool hasNonTranslateHostTf = st.hasTransform && (
    std::fabs(st.rotateDeg) > 0.01f ||
    std::fabs(st.rotateXDeg) > 0.01f ||
    std::fabs(st.rotateYDeg) > 0.01f ||
    std::fabs(st.scaleX - 1.0f) > 0.001f ||
    std::fabs(st.scaleY - 1.0f) > 0.001f
  );
  const bool hasCssTf = st.hasCssVisual &&
    ((st.cssVisual.visual_flags & NS_MASON_VISUAL_HAS_TRANSFORM) != 0u) &&
    st.cssVisual.transform.has_transform != 0u;
  const bool needsMatrix = hasNonTranslateHostTf || hasCssTf;

  if (!needsMatrix) {
    if (force || e.hasActiveGskTransform || parent != e.placedParent ||
        rx != e.placedX || ry != e.placedY) {
      e.placedParent = parent;
      e.placedX = rx;
      e.placedY = ry;
      e.hasActiveGskTransform = false;
      gtk_fixed_move(GTK_FIXED(parent), e.widget, static_cast<double>(rx), static_cast<double>(ry));
      allocationDirty_ = true;
      presentationDirty_ = true;
    }
    return;
  }

  GskTransform* t = nullptr;
  if (rx != 0 || ry != 0) {
    graphene_point_t pt = GRAPHENE_POINT_INIT(static_cast<float>(rx), static_cast<float>(ry));
    t = gsk_transform_translate(t, &pt);
  }

  const float w = e.lastW > 0.0f ? e.lastW : 0.0f;
  const float h = e.lastH > 0.0f ? e.lastH : 0.0f;
  float ox = 0.5f * w;
  float oy = 0.5f * h;
  if (st.hasOrigin) {
    ox = st.originX * w;
    oy = st.originY * h;
  } else if (hasCssTf) {
    const auto& tf = st.cssVisual.transform;
    ox = tf.origin_is_pct[0] ? (tf.origin_x * w) : tf.origin_x;
    oy = tf.origin_is_pct[1] ? (tf.origin_y * h) : tf.origin_y;
  }

  const bool useOrigin = (std::fabs(ox) > 0.001f || std::fabs(oy) > 0.001f);
  if (useOrigin) {
    graphene_point_t po = GRAPHENE_POINT_INIT(ox, oy);
    t = gsk_transform_translate(t, &po);
  }

  if (hasNonTranslateHostTf) {
    if (std::fabs(st.rotateDeg) > 0.01f) {
      t = gsk_transform_rotate(t, st.rotateDeg);
    }
    if (std::fabs(st.rotateXDeg) > 0.01f) {
      graphene_vec3_t axis{};
      graphene_vec3_init(&axis, 1.0f, 0.0f, 0.0f);
      t = gsk_transform_rotate_3d(t, st.rotateXDeg, &axis);
    }
    if (std::fabs(st.rotateYDeg) > 0.01f) {
      graphene_vec3_t axis{};
      graphene_vec3_init(&axis, 0.0f, 1.0f, 0.0f);
      t = gsk_transform_rotate_3d(t, st.rotateYDeg, &axis);
    }
    if (std::fabs(st.scaleX - 1.0f) > 0.001f || std::fabs(st.scaleY - 1.0f) > 0.001f) {
      t = gsk_transform_scale(t, st.scaleX, st.scaleY);
    }
  } else if (hasCssTf) {
    const auto& m = st.cssVisual.transform.matrix;
    graphene_matrix_t gm{};
    float vals[16] = {
      m[0], m[1], 0.0f, 0.0f,
      m[2], m[3], 0.0f, 0.0f,
      0.0f, 0.0f, 1.0f, 0.0f,
      m[4], m[5], 0.0f, 1.0f,
    };
    graphene_matrix_init_from_float(&gm, vals);
    t = gsk_transform_matrix(t, &gm);
  }

  if (useOrigin) {
    graphene_point_t negPo = GRAPHENE_POINT_INIT(-ox, -oy);
    t = gsk_transform_translate(t, &negPo);
  }

  e.placedParent = parent;
  e.placedX = rx;
  e.placedY = ry;
  e.hasActiveGskTransform = true;
  gtk_fixed_set_child_transform(GTK_FIXED(parent), e.widget, t);
  if (t) gsk_transform_unref(t);
  presentationDirty_ = true;
}

uint32_t Gtk4PlatformViewBackend::resolveLabelTextColor(const GtkNodeEntry& e, bool& hasColor) {
  if (e.style.hasTextColor && (e.style.textColor & 0xffu) != 0u) {
    hasColor = true;
    return e.style.textColor;
  }
  if (e.style.hasCssVisual &&
      ((e.style.cssVisual.visual_flags & NS_MASON_VISUAL_HAS_TEXT_STYLE) != 0u) &&
      (e.style.cssVisual.text.color & 0xffu) != 0u) {
    hasColor = true;
    return e.style.cssVisual.text.color;
  }
  hasColor = false;
  return 0u;
}

void Gtk4PlatformViewBackend::applyLabelColorAttr(GtkNodeEntry& e) {
  if (!e.widget || !GTK_IS_LABEL(e.widget)) return;
  bool hasColor = false;
  uint32_t rgba = resolveLabelTextColor(e, hasColor);
  if (!labelUsesPangoColor(e) || !hasColor) {
    if (e.hasAppliedPangoColor) {
      gtk_label_set_attributes(GTK_LABEL(e.widget), nullptr);
      e.hasAppliedPangoColor = false;
      e.appliedPangoColor = 0u;
      presentationDirty_ = true;
    }
    return;
  }
  if (e.hasAppliedPangoColor && e.appliedPangoColor == rgba) {
    return;
  }

  NsColorRgba c(rgba);
  PangoAttrList* attrs = pango_attr_list_new();
  pango_attr_list_insert(
    attrs,
    pango_attr_foreground_new(
      static_cast<guint16>(c.r()) * 257u,
      static_cast<guint16>(c.g()) * 257u,
      static_cast<guint16>(c.b()) * 257u
    )
  );
  if (c.a() < 255u) {
    pango_attr_list_insert(
      attrs,
      pango_attr_foreground_alpha_new(static_cast<guint16>(c.a()) * 257u)
    );
  }
  gtk_label_set_attributes(GTK_LABEL(e.widget), attrs);
  pango_attr_list_unref(attrs);
  e.hasAppliedPangoColor = true;
  e.appliedPangoColor = rgba;
  presentationDirty_ = true;
}

void Gtk4PlatformViewBackend::applyLabelTextWithTransform(GtkNodeEntry& e) {
  if (!GTK_IS_LABEL(e.widget)) return;
  uint8_t tfMode = (e.style.hasCssVisual &&
                    (e.style.cssVisual.visual_flags & NS_MASON_VISUAL_HAS_TEXT_STYLE) != 0u)
    ? e.style.cssVisual.text.text_transform
    : static_cast<uint8_t>(NS_MASON_TEXT_TRANSFORM_NONE);
  std::string displayed = applyGtkTextTransform(e.text, tfMode);
  if (displayed != e.displayedText) {
    e.displayedText = displayed;
    gtk_label_set_text(GTK_LABEL(e.widget), displayed.c_str());
    presentationDirty_ = true;
  }
}

void Gtk4PlatformViewBackend::applyLabelWrap(GtkNodeEntry& e) {
  if (!GTK_IS_LABEL(e.widget)) return;
  bool shouldWrap = e.textWrap;
  PangoEllipsizeMode ellip = (shouldWrap && e.maxLines <= 0) ? PANGO_ELLIPSIZE_NONE : PANGO_ELLIPSIZE_END;

  if (e.style.hasCssVisual && (e.style.cssVisual.visual_flags & NS_MASON_VISUAL_HAS_TEXT_STYLE) != 0u) {
    const auto& tv = e.style.cssVisual.text;
    if (tv.white_space == NS_MASON_WHITE_SPACE_NOWRAP || tv.white_space == NS_MASON_WHITE_SPACE_PRE) {
      shouldWrap = false;
    } else if (tv.white_space == NS_MASON_WHITE_SPACE_PRE_WRAP ||
               tv.white_space == NS_MASON_WHITE_SPACE_PRE_LINE ||
               tv.white_space == NS_MASON_WHITE_SPACE_BREAK_SPACES) {
      shouldWrap = true;
    }
    if (tv.text_wrap == NS_MASON_TEXT_WRAP_NOWRAP) {
      shouldWrap = false;
    }
    if (tv.text_overflow == NS_MASON_TEXT_OVERFLOW_ELLIPSIS || tv.line_clamp > 0) {
      ellip = PANGO_ELLIPSIZE_END;
    } else if (tv.text_overflow == NS_MASON_TEXT_OVERFLOW_CLIP && e.maxLines <= 0) {
      ellip = PANGO_ELLIPSIZE_NONE;
    }
  }

  const int wrapVal = shouldWrap ? 1 : 0;
  if (e.appliedWrap != wrapVal) {
    e.appliedWrap = wrapVal;
    gtk_label_set_wrap(GTK_LABEL(e.widget), shouldWrap ? TRUE : FALSE);
    gtk_label_set_wrap_mode(GTK_LABEL(e.widget), PANGO_WRAP_WORD_CHAR);
  }
  const int ellipVal = static_cast<int>(ellip);
  if (e.appliedEllipsize != ellipVal) {
    e.appliedEllipsize = ellipVal;
    gtk_label_set_ellipsize(GTK_LABEL(e.widget), ellip);
  }
}

void Gtk4PlatformViewBackend::applyCssVisualStyle(uint32_t nodeId, const ns_visual_style_t& vis) {
  auto it = nodes_.find(nodeId);
  if (it == nodes_.end() || !it->second->widget) return;
  auto& e = *it->second;

  e.style.hasCssVisual = true;
  e.style.cssVisual = vis;

  if ((vis.visual_flags & NS_MASON_VISUAL_HAS_OPACITY) != 0u) {
    float nextOpacity = gtkClamp01(vis.opacity);
    if (std::fabs(nextOpacity - e.style.opacity) > 1e-4f) {
      e.style.opacity = nextOpacity;
      if (vis.visibility == NS_MASON_VISIBILITY_VISIBLE) {
        gtk_widget_set_opacity(e.widget, static_cast<double>(e.style.opacity));
        presentationDirty_ = true;
      }
    }
  }
  if (vis.visibility == NS_MASON_VISIBILITY_COLLAPSE) {
    gtk_widget_set_visible(e.widget, FALSE);
  } else if (vis.visibility == NS_MASON_VISIBILITY_HIDDEN) {
    gtk_widget_set_visible(e.widget, TRUE);
    gtk_widget_set_opacity(e.widget, 0.0);
  }

  // pointer-events: none disables GTK4 hit-targeting directly on the native widget
  gtk_widget_set_can_target(
    e.widget,
    (vis.pointer_events == NS_MASON_POINTER_EVENTS_NONE) ? FALSE : TRUE
  );

  // cursor: maps all CSS cursor keywords onto GTK4 GdkCursor
  if (vis.cursor != NS_MASON_CURSOR_AUTO) {
    const char* cname = gtkCursorNameForMason(vis.cursor);
    gtk_widget_set_cursor_from_name(e.widget, cname);
  } else {
    gtk_widget_set_cursor(e.widget, nullptr);
  }

  if (GTK_IS_PICTURE(e.widget)) {
    GtkContentFit fit = GTK_CONTENT_FIT_CONTAIN;
    if (vis.object_fit == NS_MASON_OBJECT_FIT_FILL) fit = GTK_CONTENT_FIT_FILL;
    else if (vis.object_fit == NS_MASON_OBJECT_FIT_COVER) fit = GTK_CONTENT_FIT_COVER;
    else if (vis.object_fit == NS_MASON_OBJECT_FIT_SCALE_DOWN) fit = GTK_CONTENT_FIT_SCALE_DOWN;
    else if (vis.object_fit == NS_MASON_OBJECT_FIT_CONTAIN) fit = GTK_CONTENT_FIT_CONTAIN;
    gtk_picture_set_content_fit(GTK_PICTURE(e.widget), fit);
  }

  if (GTK_IS_LABEL(e.widget)) {
    applyLabelColorAttr(e);
    if ((vis.visual_flags & NS_MASON_VISUAL_HAS_TEXT_STYLE) != 0u) {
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
      }
      applyLabelWrap(e);
      applyLabelTextWithTransform(e);
    }
  }

  if (widgetUsesFixedTransform(e) &&
      ((vis.visual_flags & NS_MASON_VISUAL_HAS_TRANSFORM) != 0u || e.hasActiveGskTransform)) {
    applyWidgetFixedTransform(e, /*force=*/true);
  }

  markNodeCssDirty(e);
}

std::string Gtk4PlatformViewBackend::buildNodeCssTemplate(const GtkNodeEntry& e) const {
  if (!e.widget) return {};

  const auto& st = e.style;
  std::ostringstream rules;
  std::ostringstream extra;
  static constexpr const char* kSel = "\x01";

  // Background color
  if (st.hasBgColor && (st.bgColor & 0xffu) != 0u) {
    rules << "background-image: none; background-color: " << gtkRgbaToCss(st.bgColor) << "; ";
  } else if (st.hasCssVisual && (st.cssVisual.visual_flags & NS_MASON_VISUAL_HAS_BG_COLOR) != 0u &&
             (st.cssVisual.background_color & 0xffu) != 0u) {
    rules << "background-image: none; background-color: " << gtkRgbaToCss(st.cssVisual.background_color) << "; ";
  }

  // CSS linear-gradient() and radial-gradient() from Mason.1
  if (st.hasCssVisual && (st.cssVisual.visual_flags & NS_MASON_VISUAL_HAS_GRADIENT) != 0u &&
      st.cssVisual.gradient_count > 0u) {
    const auto& g = st.cssVisual.gradients[0];
    if (g.stop_count >= 2u &&
        (g.kind == NS_MASON_GRADIENT_LINEAR || g.kind == NS_MASON_GRADIENT_RADIAL)) {
      if (g.kind == NS_MASON_GRADIENT_LINEAR) {
        rules << "background-image: " << (g.repeating ? "repeating-linear-gradient(" : "linear-gradient(")
              << g.angle_deg << "deg";
      } else {
        rules << "background-image: " << (g.repeating ? "repeating-radial-gradient(" : "radial-gradient(")
              << (g.shape == 1 ? "circle at " : "ellipse at ")
              << (g.center_is_pct[0] ? (g.center_x * 100.0f) : g.center_x)
              << (g.center_is_pct[0] ? "% " : "px ")
              << (g.center_is_pct[1] ? (g.center_y * 100.0f) : g.center_y)
              << (g.center_is_pct[1] ? "%" : "px");
      }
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

  // Box shadow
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
  const bool hasVisText = st.hasCssVisual &&
    ((st.cssVisual.visual_flags & NS_MASON_VISUAL_HAS_TEXT_STYLE) != 0u);
  const bool usePangoLabelColor = labelUsesPangoColor(e);

  if (!usePangoLabelColor) {
    if (st.hasTextColor && (st.textColor & 0xffu) != 0u) {
      rules << "color: " << gtkRgbaToCss(st.textColor) << "; ";
    } else if (hasVisText && (st.cssVisual.text.color & 0xffu) != 0u) {
      rules << "color: " << gtkRgbaToCss(st.cssVisual.text.color) << "; ";
    }
  }

  if (st.fontSize > 0.0f) {
    rules << "font-size: " << st.fontSize << "px; ";
  } else if (hasVisText && st.cssVisual.text.font_size > 0.0f) {
    rules << "font-size: " << st.cssVisual.text.font_size << "px; ";
  }

  if (st.fontWeight > 0) {
    rules << "font-weight: " << st.fontWeight << "; ";
  } else if (hasVisText && st.cssVisual.text.font_weight > 0) {
    rules << "font-weight: " << st.cssVisual.text.font_weight << "; ";
  }

  if (st.fontItalic || (hasVisText && st.cssVisual.text.font_style != NS_MASON_FONT_STYLE_NORMAL)) {
    rules << "font-style: italic; ";
  }

  if (!st.fontFamily.empty()) {
    rules << "font-family: \"" << st.fontFamily << "\", sans-serif; ";
  }

  if (hasVisText) {
    const auto& tv = st.cssVisual.text;
    if (tv.line_height > 0.0f) {
      rules << "line-height: " << tv.line_height << (tv.line_height_is_px ? "px; " : "; ");
    }
    if (std::fabs(tv.letter_spacing) > 0.001f) {
      rules << "letter-spacing: " << tv.letter_spacing << "px; ";
    }
    if (tv.decoration_line != NS_MASON_TEXT_DECO_NONE) {
      rules << "text-decoration: ";
      bool first = true;
      if ((tv.decoration_line & NS_MASON_TEXT_DECO_UNDERLINE) != 0u) {
        rules << "underline"; first = false;
      }
      if ((tv.decoration_line & NS_MASON_TEXT_DECO_LINE_THROUGH) != 0u) {
        if (!first) rules << " ";
        rules << "line-through"; first = false;
      }
      if ((tv.decoration_line & NS_MASON_TEXT_DECO_OVERLINE) != 0u) {
        if (!first) rules << " ";
        rules << "overline";
      }
      if (tv.decoration_style == NS_MASON_TEXT_DECO_DOUBLE) rules << " double";
      else if (tv.decoration_style == NS_MASON_TEXT_DECO_WAVY) rules << " wavy";
      uint32_t decoColor = tv.decoration_color;
      if ((decoColor & 0xffu) == 0u && usePangoLabelColor) {
        bool hasCol = false;
        decoColor = resolveLabelTextColor(e, hasCol);
      }
      if ((decoColor & 0xffu) != 0u) {
        rules << " " << gtkRgbaToCss(decoColor);
      }
      rules << "; ";
    }
    if ((tv.caret_color & 0xffu) != 0u) {
      rules << "caret-color: " << gtkRgbaToCss(tv.caret_color) << "; ";
    }
  }

  // Transform & transform-origin: normal GtkFixed-hosted widgets apply transforms in O(1)
  // via gtk_fixed_set_child_transform() (GskTransform) without CSS rebuilds; adopted views use CSS fallback.
  if (!widgetUsesFixedTransform(e)) {
    const bool hasCssTf = st.hasCssVisual &&
      ((st.cssVisual.visual_flags & NS_MASON_VISUAL_HAS_TRANSFORM) != 0u) &&
      st.cssVisual.transform.has_transform != 0u;
    const bool hasHostTf = st.hasTransform && (
      std::fabs(st.rotateDeg) > 0.01f || std::fabs(st.rotateXDeg) > 0.01f ||
      std::fabs(st.rotateYDeg) > 0.01f || std::fabs(st.scaleX - 1.0f) > 0.001f ||
      std::fabs(st.scaleY - 1.0f) > 0.001f || std::fabs(st.translateX) > 0.01f ||
      std::fabs(st.translateY) > 0.01f
    );

    if (hasHostTf || hasCssTf) {
      rules << "transform: ";
      if (hasHostTf) {
        if (std::fabs(st.translateX) > 0.01f || std::fabs(st.translateY) > 0.01f) {
          rules << "translate(" << st.translateX << "px, " << st.translateY << "px) ";
        }
        if (std::fabs(st.rotateDeg) > 0.01f) rules << "rotate(" << st.rotateDeg << "deg) ";
        if (std::fabs(st.rotateXDeg) > 0.01f) rules << "rotateX(" << st.rotateXDeg << "deg) ";
        if (std::fabs(st.rotateYDeg) > 0.01f) rules << "rotateY(" << st.rotateYDeg << "deg) ";
        if (std::fabs(st.scaleX - 1.0f) > 0.001f || std::fabs(st.scaleY - 1.0f) > 0.001f) {
          rules << "scale(" << st.scaleX << ", " << st.scaleY << ")";
        }
      } else {
        const auto& m = st.cssVisual.transform.matrix;
        rules << "matrix(" << m[0] << "," << m[1] << "," << m[2] << ","
              << m[3] << "," << m[4] << "," << m[5] << ")";
      }
      rules << "; ";
    }

    if (st.hasOrigin) {
      rules << "transform-origin: " << (st.originX * 100.0f) << "% " << (st.originY * 100.0f) << "%; ";
    } else if (hasCssTf) {
      const auto& tf = st.cssVisual.transform;
      rules << "transform-origin: "
            << (tf.origin_is_pct[0] ? (tf.origin_x * 100.0f) : tf.origin_x)
            << (tf.origin_is_pct[0] ? "% " : "px ")
            << (tf.origin_is_pct[1] ? (tf.origin_y * 100.0f) : tf.origin_y)
            << (tf.origin_is_pct[1] ? "%; " : "px; ");
    }
  }

  // Widget-specific sub-node styling
  if (GTK_IS_BUTTON(e.widget)) {
    rules << "min-height: 0; min-width: 0; padding: 4px 10px; ";
  } else if (GTK_IS_ENTRY(e.widget)) {
    rules << "min-height: 0; min-width: 0; ";
    extra << kSel << " text { min-width: 0; ";
    if (st.hasTextColor && (st.textColor & 0xffu) != 0u) {
      extra << "color: " << gtkRgbaToCss(st.textColor) << "; ";
    }
    if (st.fontSize > 0.0f) {
      extra << "font-size: " << st.fontSize << "px; ";
    }
    if (hasVisText && (st.cssVisual.text.caret_color & 0xffu) != 0u) {
      extra << "caret-color: " << gtkRgbaToCss(st.cssVisual.text.caret_color) << "; ";
    }
    extra << "}\n";
    if (st.hasPlaceholderColor && (st.placeholderColor & 0xffu) != 0u) {
      extra << kSel << " text placeholder { color: " << gtkRgbaToCss(st.placeholderColor) << "; }\n";
    }
  } else if (GTK_IS_PROGRESS_BAR(e.widget)) {
    extra << kSel << " trough { min-height: 6px; ";
    if (st.hasTrackColor && (st.trackColor & 0xffu) != 0u) {
      extra << "background-color: " << gtkRgbaToCss(st.trackColor) << "; ";
    }
    extra << "}\n";
    extra << kSel << " progress { min-height: 6px; ";
    if (st.hasAccentColor && (st.accentColor & 0xffu) != 0u) {
      extra << "background-color: " << gtkRgbaToCss(st.accentColor) << "; ";
    }
    extra << "}\n";
  } else if (GTK_IS_SCALE(e.widget)) {
    if (st.hasAccentColor && (st.accentColor & 0xffu) != 0u) {
      extra << kSel << " highlight { background-color: " << gtkRgbaToCss(st.accentColor) << "; }\n";
    }
  } else if (GTK_IS_SWITCH(e.widget)) {
    if (st.hasAccentColor && (st.accentColor & 0xffu) != 0u) {
      extra << kSel << ":checked { background-color: " << gtkRgbaToCss(st.accentColor) << "; }\n";
    }
    if (st.hasOffBgColor && (st.offBgColor & 0xffu) != 0u) {
      extra << kSel << " { background-color: " << gtkRgbaToCss(st.offBgColor) << "; }\n";
    }
  } else if (GTK_IS_SPINNER(e.widget)) {
    if (st.hasAccentColor && (st.accentColor & 0xffu) != 0u) {
      rules << "color: " << gtkRgbaToCss(st.accentColor) << "; ";
    }
  }

  std::string body = rules.str();
  std::string extraStr = extra.str();
  if (body.empty() && extraStr.empty()) return {};

  std::ostringstream full;
  if (!body.empty()) full << kSel << " { " << body << "}\n";
  if (!extraStr.empty()) full << extraStr;
  return full.str();
}

std::string Gtk4PlatformViewBackend::internCssClass(const std::string& cssTemplate, bool& addedNewRule) {
  addedNewRule = false;
  if (cssTemplate.empty()) return {};

  auto it = cssTemplateToClass_.find(cssTemplate);
  if (it != cssTemplateToClass_.end()) {
    return it->second;
  }

  uint64_t h = fnv1a64(cssTemplate);
  char buf[24];
  std::string cls;
  do {
    std::snprintf(buf, sizeof(buf), "ns-s%016llx", static_cast<unsigned long long>(h));
    cls = buf;
    ++h;
  } while (!usedCssClasses_.insert(cls).second);

  cssTemplateToClass_.emplace(cssTemplate, cls);

  const std::string sel = "." + cls;
  consolidatedCssSheet_.reserve(consolidatedCssSheet_.size() + cssTemplate.size() + 32);
  for (char ch : cssTemplate) {
    if (ch == '\x01') {
      consolidatedCssSheet_.append(sel);
    } else {
      consolidatedCssSheet_.push_back(ch);
    }
  }
  addedNewRule = true;
  return cls;
}

void Gtk4PlatformViewBackend::flushDirtyCss() {
  if (!consolidatedCssProvider_ || (dirtyCssNodes_.empty() && !cssSheetNeedsReload_)) return;

  for (uint32_t nid : dirtyCssNodes_) {
    auto it = nodes_.find(nid);
    if (it == nodes_.end() || !it->second || !it->second->widget) continue;
    auto& e = *it->second;
    e.cssDirty = false;

    std::string tmpl = buildNodeCssTemplate(e);
    bool addedNew = false;
    std::string nextClass = internCssClass(tmpl, addedNew);
    if (addedNew) {
      cssSheetNeedsReload_ = true;
    }

    if (nextClass != e.appliedCssClass) {
      if (!e.appliedCssClass.empty()) {
        gtk_widget_remove_css_class(e.widget, e.appliedCssClass.c_str());
      }
      if (!nextClass.empty()) {
        gtk_widget_add_css_class(e.widget, nextClass.c_str());
      }
      e.appliedCssClass = std::move(nextClass);
      presentationDirty_ = true;
    }
  }
  dirtyCssNodes_.clear();

  if (!cssSheetNeedsReload_) return;

  double t0 = monotonicMsF64();
  gtkLoadCssProviderString(consolidatedCssProvider_, consolidatedCssSheet_);
  cssRebuildCount_++;
  cssRebuildMs_ += (monotonicMsF64() - t0);
  cssSheetNeedsReload_ = false;
  presentationDirty_ = true;
}

std::unique_ptr<NsPlatformViewBackend> nsCreatePlatformViewBackend(NsDesktopEngine* engine) {
  return std::make_unique<Gtk4PlatformViewBackend>(engine);
}

} // namespace ns::desktop
