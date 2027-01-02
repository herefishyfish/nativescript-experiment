#include "NsWinUIBackendInternal.h"
#include "NsWinUIImageCache.h"

#include <algorithm>
#include <cmath>
#include <cwctype>

namespace ns::desktop {

winrt::Windows::UI::Color rgbaToWinColor(uint32_t rgba) {
  NsColorRgba c(rgba);
  return winrt::Windows::UI::Color{ c.a(), c.r(), c.g(), c.b() };
}

muxm::SolidColorBrush makeSolidBrush(uint32_t rgba) {
  return muxm::SolidColorBrush(rgbaToWinColor(rgba));
}

std::wstring applyTextTransformW(const std::wstring& src, uint8_t mode) {
  if (src.empty() || mode == NS_MASON_TEXT_TRANSFORM_NONE) return src;
  std::wstring out = src;
  if (mode == NS_MASON_TEXT_TRANSFORM_UPPERCASE) {
    for (wchar_t& ch : out) ch = static_cast<wchar_t>(std::towupper(ch));
  } else if (mode == NS_MASON_TEXT_TRANSFORM_LOWERCASE) {
    for (wchar_t& ch : out) ch = static_cast<wchar_t>(std::towlower(ch));
  } else if (mode == NS_MASON_TEXT_TRANSFORM_CAPITALIZE) {
    bool startWord = true;
    for (wchar_t& ch : out) {
      if (std::iswspace(ch)) {
        startWord = true;
      } else if (startWord) {
        ch = static_cast<wchar_t>(std::towupper(ch));
        startWord = false;
      }
    }
  }
  return out;
}

winrt::Windows::UI::Text::FontStretch mapFontStretch(uint8_t pct) {
  if (pct <= 56) return winrt::Windows::UI::Text::FontStretch::UltraCondensed;
  if (pct <= 68) return winrt::Windows::UI::Text::FontStretch::ExtraCondensed;
  if (pct <= 81) return winrt::Windows::UI::Text::FontStretch::Condensed;
  if (pct <= 93) return winrt::Windows::UI::Text::FontStretch::SemiCondensed;
  if (pct <= 106) return winrt::Windows::UI::Text::FontStretch::Normal;
  if (pct <= 118) return winrt::Windows::UI::Text::FontStretch::SemiExpanded;
  if (pct <= 137) return winrt::Windows::UI::Text::FontStretch::Expanded;
  if (pct <= 175) return winrt::Windows::UI::Text::FontStretch::ExtraExpanded;
  return winrt::Windows::UI::Text::FontStretch::UltraExpanded;
}

DWRITE_FONT_STRETCH mapDWriteFontStretch(uint8_t pct) {
  if (pct <= 56) return DWRITE_FONT_STRETCH_ULTRA_CONDENSED;
  if (pct <= 68) return DWRITE_FONT_STRETCH_EXTRA_CONDENSED;
  if (pct <= 81) return DWRITE_FONT_STRETCH_CONDENSED;
  if (pct <= 93) return DWRITE_FONT_STRETCH_SEMI_CONDENSED;
  if (pct <= 106) return DWRITE_FONT_STRETCH_NORMAL;
  if (pct <= 118) return DWRITE_FONT_STRETCH_SEMI_EXPANDED;
  if (pct <= 137) return DWRITE_FONT_STRETCH_EXPANDED;
  if (pct <= 175) return DWRITE_FONT_STRETCH_EXTRA_EXPANDED;
  return DWRITE_FONT_STRETCH_ULTRA_EXPANDED;
}

// --------------------------------------------------------------------------
// CSS Visual & Typography Styling (WinUI 3 XAML Controls)
// --------------------------------------------------------------------------

void NsWinUIPlatformBackend::applyCssVisualStyle(uint32_t nodeId, const ns_visual_style_t& vis) {
  auto* rec = findRecord(nodeId);
  if (!rec || !rec->attachElement) return;

  const uint32_t vf = vis.visual_flags;

  try {
    // 1. Background color, LinearGradientBrush, or RadialGradient ImageBrush
    if ((vf & NS_MASON_VISUAL_HAS_GRADIENT) != 0u && vis.gradient_count > 0) {
      const auto& g = vis.gradients[0];
      if (g.stop_count >= 2 && g.kind == NS_MASON_GRADIENT_RADIAL) {
        constexpr uint32_t kDim = 96u;
        DecodedImagePixels px{};
        px.width = kDim;
        px.height = kDim;
        px.bgra.resize(static_cast<size_t>(kDim) * kDim * 4u);
        const float cx = g.center_is_pct[0] ? winuiClamp01(g.center_x) : 0.5f;
        const float cy = g.center_is_pct[1] ? winuiClamp01(g.center_y) : 0.5f;
        float pos[NS_MASON_MAX_GRADIENT_STOPS];
        for (uint8_t i = 0; i < g.stop_count; ++i) {
          pos[i] = g.stops[i].has_position
            ? winuiClamp01(g.stops[i].position)
            : static_cast<float>(i) / static_cast<float>(std::max<uint8_t>(1, g.stop_count - 1));
        }
        for (uint32_t y = 0; y < kDim; ++y) {
          const float ny = (static_cast<float>(y) + 0.5f) / static_cast<float>(kDim) - cy;
          for (uint32_t x = 0; x < kDim; ++x) {
            const float nx = (static_cast<float>(x) + 0.5f) / static_cast<float>(kDim) - cx;
            const float t = winuiClamp01(std::hypot(nx, ny) * 2.0f);
            uint8_t s0 = 0, s1 = g.stop_count - 1;
            for (uint8_t i = 0; i + 1 < g.stop_count; ++i) {
              if (t <= pos[i + 1]) { s0 = i; s1 = i + 1; break; }
            }
            const float span = pos[s1] - pos[s0];
            const float f = span > 1e-4f ? winuiClamp01((t - pos[s0]) / span) : 0.0f;
            NsColorRgba c0(g.stops[s0].color_rgba);
            NsColorRgba c1(g.stops[s1].color_rgba);
            const float a = (c0.af() + (c1.af() - c0.af()) * f);
            const uint8_t r = static_cast<uint8_t>(std::round((c0.r() + (c1.r() - c0.r()) * f) * a));
            const uint8_t gr = static_cast<uint8_t>(std::round((c0.g() + (c1.g() - c0.g()) * f) * a));
            const uint8_t b = static_cast<uint8_t>(std::round((c0.b() + (c1.b() - c0.b()) * f) * a));
            const uint8_t au = static_cast<uint8_t>(std::round(a * 255.0f));
            const size_t idx = (static_cast<size_t>(y) * kDim + x) * 4u;
            px.bgra[idx + 0] = b;
            px.bgra[idx + 1] = gr;
            px.bgra[idx + 2] = r;
            px.bgra[idx + 3] = au;
          }
        }
        muxm::ImageBrush ib;
        ib.ImageSource(createWriteableBitmapFromPixels(px));
        ib.Stretch(muxm::Stretch::Fill);
        rec->hasGradient = true;
        rec->hasBgColor = false;
        applyBackgroundBrush(*rec, ib);
      } else if (g.stop_count >= 2) {
        muxm::LinearGradientBrush lgb;
        // CSS angle: 0deg = bottom->top, 90deg = left->right, 180deg = top->bottom
        float rad = (g.angle_deg - 90.0f) * (kWinUIPi / 180.0f);
        float dx = std::cos(rad) * 0.5f;
        float dy = std::sin(rad) * 0.5f;
        lgb.StartPoint({ 0.5f - dx, 0.5f - dy });
        lgb.EndPoint({ 0.5f + dx, 0.5f + dy });

        auto stops = lgb.GradientStops();
        for (uint8_t i = 0; i < g.stop_count; ++i) {
          const auto& st = g.stops[i];
          muxm::GradientStop gs;
          gs.Color(rgbaToWinColor(st.color_rgba));
          double pos = st.has_position
            ? static_cast<double>(winuiClamp01(st.position))
            : static_cast<double>(i) / static_cast<double>(std::max<uint8_t>(1, g.stop_count - 1));
          gs.Offset(pos);
          stops.Append(gs);
        }
        rec->hasGradient = true;
        rec->hasBgColor = false;
        applyBackgroundBrush(*rec, lgb);
      }
    } else if ((vf & NS_MASON_VISUAL_HAS_BG_COLOR) != 0u) {
      rec->bgColor = vis.background_color;
      rec->hasBgColor = ((vis.background_color & 0xffu) != 0u);
      rec->hasGradient = false;
      applyBackgroundBrush(*rec, rec->hasBgColor ? makeSolidBrush(vis.background_color) : muxm::Brush{ nullptr });
    }

    // 2. Per-side BorderThickness + BorderBrush + BorderStyle (none/solid/dashed/dotted)
    if ((vf & NS_MASON_VISUAL_HAS_BORDER) != 0u) {
      // TRBL -> WinUI Thickness(Left, Top, Right, Bottom)
      float t = vis.border.style[0] == NS_MASON_BORDER_NONE ? 0.0f : std::max(0.0f, vis.border.width[0]);
      float r = vis.border.style[1] == NS_MASON_BORDER_NONE ? 0.0f : std::max(0.0f, vis.border.width[1]);
      float b = vis.border.style[2] == NS_MASON_BORDER_NONE ? 0.0f : std::max(0.0f, vis.border.width[2]);
      float l = vis.border.style[3] == NS_MASON_BORDER_NONE ? 0.0f : std::max(0.0f, vis.border.width[3]);
      rec->borderWidth = std::max({ t, r, b, l });
      rec->hasBorder = (rec->borderWidth > 0.0f);
      rec->borderStyle = vis.border.style[0];
      uint32_t col = vis.border.color[0];
      for (int i = 0; i < 4; ++i) {
        if ((vis.border.color[i] & 0xffu) != 0u) {
          col = vis.border.color[i];
          break;
        }
      }
      rec->borderColor = col;
      const bool isDashedOrDotted =
        rec->borderStyle == NS_MASON_BORDER_DASHED || rec->borderStyle == NS_MASON_BORDER_DOTTED;
      if (isDashedOrDotted && rec->childCanvas && rec->hasBorder) {
        applyBorderThickness(*rec, 0.0f, 0.0f, 0.0f, 0.0f);
        applyBorderBrush(*rec, muxm::Brush{ nullptr });
        applyBorderStyleOverlay(*rec);
      } else {
        applyBorderStyleOverlay(*rec);
        applyBorderThickness(*rec, l, t, r, b);
        applyBorderBrush(*rec, (col & 0xffu) != 0u ? makeSolidBrush(col) : muxm::Brush{ nullptr });
      }
    }

    // 3. Per-corner CornerRadius (px or %)
    if ((vf & NS_MASON_VISUAL_HAS_RADIUS) != 0u) {
      bool any = false;
      for (int i = 0; i < 4; ++i) {
        rec->cornerRadii[i] = std::max(0.0f, vis.border.radius_x[i]);
        rec->cornerRadiusIsPct[i] = vis.border.radius_is_percent[i];
        if (rec->cornerRadii[i] > 0.0f) any = true;
      }
      rec->cornerRadius = rec->cornerRadii[0];
      rec->hasCornerRadius = any;
      applyResolvedCornerRadius(*rec);
    }

    // 4. Opacity
    if ((vf & NS_MASON_VISUAL_HAS_OPACITY) != 0u) {
      rec->opacity = winuiClamp01(vis.opacity);
      if (rec->visibility != 1) {
        rec->attachElement.Opacity(static_cast<double>(rec->opacity));
      }
    }

    // 5. Visibility
    rec->visibility = vis.visibility;
    applyVisibility(*rec);

    // 6. Z-Index
    if ((vf & NS_MASON_VISUAL_HAS_Z_INDEX) != 0u) {
      rec->zIndex = vis.z_index;
      muxc::Canvas::SetZIndex(rec->attachElement, rec->zIndex);
    }

    // 7. Box-Shadow via WinUI 3 ThemeShadow + Composition DropShadow (color/blur/offset)
    if ((vf & NS_MASON_VISUAL_HAS_BOX_SHADOW) != 0u && vis.box_shadow_count > 0) {
      const auto& sh = vis.box_shadows[0];
      float elev = std::clamp(std::max(sh.blur, std::fabs(sh.offset_y) * 2.0f), 4.0f, 64.0f);
      if (!rec->themeShadow) {
        rec->themeShadow = muxm::ThemeShadow();
        if (rootHostCanvas_) {
          rec->themeShadow.Receivers().Append(rootHostCanvas_);
        }
      }
      rec->attachElement.Shadow(rec->themeShadow);
      rec->attachElement.Translation({ 0.0f, 0.0f, elev });
      if ((sh.color_rgba & 0xffu) != 0u) {
        auto hostVisual = muxh::ElementCompositionPreview::GetElementVisual(rec->attachElement);
        if (hostVisual) {
          auto compositor = hostVisual.Compositor();
          auto dropShadow = compositor.CreateDropShadow();
          dropShadow.Color(rgbaToWinColor(sh.color_rgba));
          dropShadow.BlurRadius(std::clamp(sh.blur, 0.0f, 100.0f));
          dropShadow.Offset({ sh.offset_x, sh.offset_y, 0.0f });
          auto sprite = compositor.CreateSpriteVisual();
          sprite.Size({ std::max(0.0f, rec->frameW), std::max(0.0f, rec->frameH) });
          sprite.Shadow(dropShadow);
          rec->shadowVisual = sprite;
          muxh::ElementCompositionPreview::SetElementChildVisual(rec->attachElement, sprite);
        }
      }
      rec->hasBoxShadow = true;
    } else if (rec->hasBoxShadow) {
      rec->attachElement.Shadow(nullptr);
      rec->attachElement.Translation({ 0.0f, 0.0f, 0.0f });
      if (rec->shadowVisual) {
        muxh::ElementCompositionPreview::SetElementChildVisual(rec->attachElement, nullptr);
        rec->shadowVisual = nullptr;
      }
      rec->hasBoxShadow = false;
    }

    // 8. 2D Affine Transform + Transform-Origin via CompositeTransform
    if ((vf & NS_MASON_VISUAL_HAS_TRANSFORM) != 0u && vis.transform.has_transform != 0u) {
      const float a = vis.transform.matrix[0];
      const float b = vis.transform.matrix[1];
      const float c = vis.transform.matrix[2];
      const float d = vis.transform.matrix[3];
      const float tx = vis.transform.matrix[4];
      const float ty = vis.transform.matrix[5];

      float sx = std::hypot(a, b);
      float sy = std::hypot(c, d);
      if (a * d - b * c < 0.0f) sy = -sy;
      float rotRad = std::atan2(b, a);
      rec->scaleX = sx;
      rec->scaleY = sy;
      rec->rotateDeg = rotRad * (180.0f / kWinUIPi);
      rec->cssTx = tx;
      rec->cssTy = ty;
      rec->originX = vis.transform.origin_is_pct[0] ? vis.transform.origin_x : 0.5f;
      rec->originY = vis.transform.origin_is_pct[1] ? vis.transform.origin_y : 0.5f;
      rec->hasCssTransform = true;
      applyCompositeTransform(*rec);
    }

    // 9. Pointer-events (IsHitTestVisible) & Cursor
    rec->pointerEventsNone = (vis.pointer_events == NS_MASON_POINTER_EVENTS_NONE);
    if (rec->visibility != 1) {
      rec->attachElement.IsHitTestVisible(!rec->pointerEventsNone);
    }
    if (rec->cursor != vis.cursor) {
      rec->cursor = vis.cursor;
      applyCursorEvents(*rec);
    }

    // 10. Direction (LTR / RTL)
    rec->direction = vis.direction;
    rec->attachElement.FlowDirection(
      vis.direction == NS_MASON_DIR_RTL
        ? mux::FlowDirection::RightToLeft
        : mux::FlowDirection::LeftToRight
    );

    // 11. Image object-fit & object-position
    if (rec->kind == NodeKind::Image) {
      if (auto img = rec->primaryElement.try_as<muxc::Image>()) {
        switch (vis.object_fit) {
          case NS_MASON_OBJECT_FIT_FILL: img.Stretch(muxm::Stretch::Fill); break;
          case NS_MASON_OBJECT_FIT_CONTAIN: img.Stretch(muxm::Stretch::Uniform); break;
          case NS_MASON_OBJECT_FIT_COVER: img.Stretch(muxm::Stretch::UniformToFill); break;
          case NS_MASON_OBJECT_FIT_NONE: img.Stretch(muxm::Stretch::None); break;
          case NS_MASON_OBJECT_FIT_SCALE_DOWN: img.Stretch(muxm::Stretch::Uniform); break;
          default: break;
        }
        if (vis.object_pos_x < 0.25f) img.HorizontalAlignment(mux::HorizontalAlignment::Left);
        else if (vis.object_pos_x > 0.75f) img.HorizontalAlignment(mux::HorizontalAlignment::Right);
        else img.HorizontalAlignment(mux::HorizontalAlignment::Center);

        if (vis.object_pos_y < 0.25f) img.VerticalAlignment(mux::VerticalAlignment::Top);
        else if (vis.object_pos_y > 0.75f) img.VerticalAlignment(mux::VerticalAlignment::Bottom);
        else img.VerticalAlignment(mux::VerticalAlignment::Center);
      }
    }

    // 12. Typography (TextBlock / Button / TextBox)
    if ((vf & NS_MASON_VISUAL_HAS_TEXT_STYLE) != 0u) {
      const auto& tv = vis.text;
      if ((tv.color & 0xffu) != 0u) {
        rec->textColor = tv.color;
        rec->hasTextColor = true;
        applyForeground(*rec, tv.color);
      }
      if (tv.font_size > 0.0f) rec->fontSize = tv.font_size;
      if (tv.font_weight >= 100 && tv.font_weight <= 950) rec->fontWeight = tv.font_weight;
      rec->fontStyle = tv.font_style;
      if (tv.font_stretch >= 50 && tv.font_stretch <= 200) rec->fontStretch = tv.font_stretch;
      rec->lineHeight = tv.line_height;
      rec->lineHeightIsPx = (tv.line_height_is_px != 0u);
      rec->letterSpacing = tv.letter_spacing;
      rec->textDecorations = tv.decoration_line;
      rec->textTransform = tv.text_transform;
      rec->textOverflow = tv.text_overflow;
      rec->whiteSpace = tv.white_space;
      rec->textIndent = tv.text_indent;
      rec->caretColor = tv.caret_color;
      if (tv.line_clamp > 0) rec->maxLines = static_cast<int>(tv.line_clamp);

      switch (tv.text_align) {
        case NS_MASON_TEXT_ALIGN_CENTER: rec->textAlign = 1; break;
        case NS_MASON_TEXT_ALIGN_RIGHT:
        case NS_MASON_TEXT_ALIGN_END: rec->textAlign = 2; break;
        case NS_MASON_TEXT_ALIGN_JUSTIFY: rec->textAlign = 3; break;
        default: rec->textAlign = 0; break;
      }
      if (tv.white_space == NS_MASON_WHITE_SPACE_NOWRAP || tv.text_wrap == NS_MASON_TEXT_WRAP_NOWRAP) {
        rec->textWrap = false;
      } else if (tv.text_wrap == NS_MASON_TEXT_WRAP_WRAP || tv.line_clamp > 0) {
        rec->textWrap = true;
      }

      applyTypography(*rec);
      applyTextAlignment(*rec);
      applyTextWrappingAndLines(*rec);

      if (rec->kind == NodeKind::Text && !rec->text.empty()) {
        if (auto tb = rec->primaryElement.try_as<muxc::TextBlock>()) {
          tb.Text(winrt::hstring(applyTextTransformW(winuiUtf8ToWide(rec->text), rec->textTransform)));
        }
      } else if (rec->kind == NodeKind::Button && !rec->text.empty()) {
        if (auto btn = rec->primaryElement.try_as<muxc::Button>()) {
          btn.Content(winrt::box_value(winrt::hstring(applyTextTransformW(winuiUtf8ToWide(rec->text), rec->textTransform))));
        }
      }
      if ((tv.caret_color & 0xffu) != 0u) {
        if (auto tbox = rec->primaryElement.try_as<muxc::TextBox>()) {
          auto caretBrush = makeSolidBrush(tv.caret_color);
          tbox.SelectionHighlightColor(caretBrush);
          tbox.Resources().Insert(winrt::box_value(L"TextControlSelectionHighlightColor"), caretBrush);
        } else if (auto pbox = rec->primaryElement.try_as<muxc::PasswordBox>()) {
          auto caretBrush = makeSolidBrush(tv.caret_color);
          pbox.SelectionHighlightColor(caretBrush);
        }
      }
    }
  } catch (const winrt::hresult_error& e) {
    logWinUIException("applyCssVisualStyle", e);
  } catch (const std::exception& e) {
    logWinUIStdException("applyCssVisualStyle", e);
  }
}

void NsWinUIPlatformBackend::applyBackgroundBrush(WinUIViewRecord& rec, muxm::Brush const& brush) {
  if (rec.boxBorder) {
    rec.boxBorder.Background(brush);
  } else if (auto ctrl = rec.primaryElement.try_as<muxc::Control>()) {
    ctrl.Background(brush);
  } else if (auto panel = rec.attachElement.try_as<muxc::Panel>()) {
    panel.Background(brush);
  }
}

void NsWinUIPlatformBackend::applyBorderBrush(WinUIViewRecord& rec, muxm::Brush const& brush) {
  if (rec.boxBorder) {
    rec.boxBorder.BorderBrush(brush);
  } else if (auto ctrl = rec.primaryElement.try_as<muxc::Control>()) {
    ctrl.BorderBrush(brush);
  }
}

void NsWinUIPlatformBackend::applyBorderThickness(
  WinUIViewRecord& rec,
  float l,
  float t,
  float r,
  float b
) {
  mux::Thickness thick{ l, t, r, b };
  if (rec.boxBorder) {
    rec.boxBorder.BorderThickness(thick);
  } else if (auto ctrl = rec.primaryElement.try_as<muxc::Control>()) {
    ctrl.BorderThickness(thick);
  }
}

void NsWinUIPlatformBackend::applyResolvedCornerRadius(WinUIViewRecord& rec) {
  float ref = std::min(rec.frameW > 0.0f ? rec.frameW : 100.0f, rec.frameH > 0.0f ? rec.frameH : 100.0f);
  double r[4];
  for (int i = 0; i < 4; ++i) {
    float raw = rec.cornerRadii[i];
    r[i] = rec.cornerRadiusIsPct[i] ? static_cast<double>(ref * (raw / 100.0f)) : static_cast<double>(raw);
  }
  mux::CornerRadius cr{ r[0], r[1], r[2], r[3] };
  if (rec.boxBorder) {
    rec.boxBorder.CornerRadius(cr);
  } else if (auto ctrl = rec.primaryElement.try_as<muxc::Control>()) {
    ctrl.CornerRadius(cr);
  }
}

void NsWinUIPlatformBackend::applyVisibility(WinUIViewRecord& rec) {
  if (!rec.attachElement) return;
  if (rec.visibility == 2) {
    rec.attachElement.Visibility(mux::Visibility::Collapsed);
  } else if (rec.visibility == 1) {
    rec.attachElement.Visibility(mux::Visibility::Visible);
    rec.attachElement.Opacity(0.0);
    rec.attachElement.IsHitTestVisible(false);
  } else {
    rec.attachElement.Visibility(mux::Visibility::Visible);
    rec.attachElement.Opacity(static_cast<double>(rec.opacity));
    rec.attachElement.IsHitTestVisible(!rec.pointerEventsNone);
  }
}

void NsWinUIPlatformBackend::applyCompositeTransform(WinUIViewRecord& rec) {
  if (!rec.attachElement) return;
  const bool identity =
    std::fabs(rec.scaleX - 1.0f) < 1e-4f &&
    std::fabs(rec.scaleY - 1.0f) < 1e-4f &&
    std::fabs(rec.rotateDeg) < 1e-4f &&
    std::fabs(rec.skewXDeg) < 1e-4f &&
    std::fabs(rec.skewYDeg) < 1e-4f &&
    std::fabs(rec.cssTx) < 1e-4f &&
    std::fabs(rec.cssTy) < 1e-4f;
  if (identity) {
    if (rec.compositeTransform) {
      rec.attachElement.RenderTransform(nullptr);
      rec.compositeTransform = nullptr;
    }
    return;
  }
  if (!rec.compositeTransform) {
    rec.compositeTransform = muxm::CompositeTransform();
    rec.attachElement.RenderTransform(rec.compositeTransform);
  }
  rec.attachElement.RenderTransformOrigin({ rec.originX, rec.originY });
  rec.compositeTransform.ScaleX(static_cast<double>(rec.scaleX));
  rec.compositeTransform.ScaleY(static_cast<double>(rec.scaleY));
  rec.compositeTransform.Rotation(static_cast<double>(rec.rotateDeg));
  rec.compositeTransform.SkewX(static_cast<double>(rec.skewXDeg));
  rec.compositeTransform.SkewY(static_cast<double>(rec.skewYDeg));
  rec.compositeTransform.TranslateX(static_cast<double>(rec.cssTx));
  rec.compositeTransform.TranslateY(static_cast<double>(rec.cssTy));
}

void NsWinUIPlatformBackend::applyForeground(WinUIViewRecord& rec, uint32_t rgba) {
  auto brush = makeSolidBrush(rgba);
  if (auto tb = rec.primaryElement.try_as<muxc::TextBlock>()) {
    tb.Foreground(brush);
  } else if (auto ctrl = rec.primaryElement.try_as<muxc::Control>()) {
    ctrl.Foreground(brush);
  }
}

void NsWinUIPlatformBackend::applyTypography(WinUIViewRecord& rec) {
  muxm::FontFamily fam(rec.fontFamily.empty() ? L"Segoe UI" : winuiUtf8ToWide(rec.fontFamily));
  winrt::Windows::UI::Text::FontWeight fw{ static_cast<uint16_t>(std::clamp(rec.fontWeight, 100, 950)) };
  winrt::Windows::UI::Text::FontStyle fs = winrt::Windows::UI::Text::FontStyle::Normal;
  if (rec.fontStyle == NS_MASON_FONT_STYLE_ITALIC) fs = winrt::Windows::UI::Text::FontStyle::Italic;
  else if (rec.fontStyle == NS_MASON_FONT_STYLE_OBLIQUE) fs = winrt::Windows::UI::Text::FontStyle::Oblique;
  auto stretch = mapFontStretch(rec.fontStretch);
  int32_t charSpacing = (std::fabs(rec.letterSpacing) > 0.001f && rec.fontSize > 0.0f)
    ? static_cast<int32_t>(std::round((rec.letterSpacing / rec.fontSize) * 1000.0f))
    : 0;

  if (auto tb = rec.primaryElement.try_as<muxc::TextBlock>()) {
    tb.FontFamily(fam);
    tb.FontSize(static_cast<double>(rec.fontSize));
    tb.FontWeight(fw);
    tb.FontStyle(fs);
    tb.FontStretch(stretch);
    tb.CharacterSpacing(charSpacing);

    if (rec.lineHeight > 0.0f) {
      double lh = rec.lineHeightIsPx
        ? static_cast<double>(rec.lineHeight)
        : static_cast<double>(rec.lineHeight * rec.fontSize);
      tb.LineHeight(lh);
      tb.LineStackingStrategy(mux::LineStackingStrategy::BlockLineHeight);
    } else {
      tb.LineHeight(0.0);
      tb.LineStackingStrategy(mux::LineStackingStrategy::MaxHeight);
    }

    using winrt::Windows::UI::Text::TextDecorations;
    TextDecorations decos = TextDecorations::None;
    if ((rec.textDecorations & NS_MASON_TEXT_DECO_UNDERLINE) != 0u) {
      decos = decos | TextDecorations::Underline;
    }
    if ((rec.textDecorations & NS_MASON_TEXT_DECO_LINE_THROUGH) != 0u) {
      decos = decos | TextDecorations::Strikethrough;
    }
    tb.TextDecorations(decos);
    if (std::fabs(rec.textIndent) > 0.01f) {
      tb.Padding({ static_cast<double>(std::max(0.0f, rec.textIndent)), 0.0, 0.0, 0.0 });
    } else {
      tb.Padding({ 0.0, 0.0, 0.0, 0.0 });
    }
  } else if (auto ctrl = rec.primaryElement.try_as<muxc::Control>()) {
    ctrl.FontFamily(fam);
    ctrl.FontSize(static_cast<double>(rec.fontSize));
    ctrl.FontWeight(fw);
    ctrl.FontStyle(fs);
    ctrl.FontStretch(stretch);
    ctrl.CharacterSpacing(charSpacing);
  }
}

void NsWinUIPlatformBackend::applyTextAlignment(WinUIViewRecord& rec) {
  mux::TextAlignment ta = mux::TextAlignment::Left;
  if (rec.textAlign == 1) ta = mux::TextAlignment::Center;
  else if (rec.textAlign == 2) ta = mux::TextAlignment::Right;
  else if (rec.textAlign == 3) ta = mux::TextAlignment::Justify;

  if (auto tb = rec.primaryElement.try_as<muxc::TextBlock>()) {
    tb.TextAlignment(ta);
  } else if (auto box = rec.primaryElement.try_as<muxc::TextBox>()) {
    box.TextAlignment(ta);
  }
}

void NsWinUIPlatformBackend::applyTextWrappingAndLines(WinUIViewRecord& rec) {
  if (auto tb = rec.primaryElement.try_as<muxc::TextBlock>()) {
    bool wrap = rec.textWrap && (rec.whiteSpace != NS_MASON_WHITE_SPACE_NOWRAP);
    tb.TextWrapping(wrap ? mux::TextWrapping::Wrap : mux::TextWrapping::NoWrap);
    tb.MaxLines(std::max(0, rec.maxLines));
    bool ellipsis = (rec.textOverflow == NS_MASON_TEXT_OVERFLOW_ELLIPSIS) || (rec.maxLines > 0);
    tb.TextTrimming(ellipsis ? mux::TextTrimming::CharacterEllipsis : mux::TextTrimming::Clip);
  }
}

void NsWinUIPlatformBackend::applyBorderStyleOverlay(WinUIViewRecord& rec) {
  if (!rec.childCanvas) return;
  const bool wantDash =
    rec.hasBorder &&
    (rec.borderStyle == NS_MASON_BORDER_DASHED || rec.borderStyle == NS_MASON_BORDER_DOTTED);
  if (!wantDash) {
    if (rec.dashedBorderRect) {
      uint32_t idx = 0;
      if (rec.childCanvas.Children().IndexOf(rec.dashedBorderRect, idx)) {
        rec.childCanvas.Children().RemoveAt(idx);
      }
      rec.dashedBorderRect = nullptr;
    }
    return;
  }
  if (!rec.dashedBorderRect) {
    muxs::Rectangle rect;
    rect.IsHitTestVisible(false);
    muxc::Canvas::SetLeft(rect, 0.0);
    muxc::Canvas::SetTop(rect, 0.0);
    muxc::Canvas::SetZIndex(rect, 9999);
    rec.dashedBorderRect = rect;
    rec.childCanvas.Children().Append(rect);
  }
  rec.dashedBorderRect.Width(static_cast<double>(std::max(0.0f, rec.frameW)));
  rec.dashedBorderRect.Height(static_cast<double>(std::max(0.0f, rec.frameH)));
  rec.dashedBorderRect.StrokeThickness(static_cast<double>(rec.borderWidth));
  rec.dashedBorderRect.Stroke((rec.borderColor & 0xffu) != 0u ? makeSolidBrush(rec.borderColor) : muxm::Brush{ nullptr });
  rec.dashedBorderRect.RadiusX(static_cast<double>(rec.cornerRadius));
  rec.dashedBorderRect.RadiusY(static_cast<double>(rec.cornerRadius));
  muxm::DoubleCollection dashes;
  if (rec.borderStyle == NS_MASON_BORDER_DOTTED) {
    dashes.Append(1.5);
    dashes.Append(2.0);
  } else {
    dashes.Append(4.0);
    dashes.Append(2.5);
  }
  rec.dashedBorderRect.StrokeDashArray(dashes);
}

void NsWinUIPlatformBackend::applyWin32Cursor(uint8_t cursorMode) {
  LPCWSTR idc = IDC_ARROW;
  switch (cursorMode) {
    case NS_MASON_CURSOR_POINTER:
    case NS_MASON_CURSOR_GRAB:
    case NS_MASON_CURSOR_GRABBING: idc = IDC_HAND; break;
    case NS_MASON_CURSOR_TEXT: idc = IDC_IBEAM; break;
    case NS_MASON_CURSOR_MOVE: idc = IDC_SIZEALL; break;
    case NS_MASON_CURSOR_NOT_ALLOWED: idc = IDC_NO; break;
    case NS_MASON_CURSOR_CROSSHAIR: idc = IDC_CROSS; break;
    case NS_MASON_CURSOR_WAIT: idc = IDC_WAIT; break;
    case NS_MASON_CURSOR_HELP: idc = IDC_HELP; break;
    case NS_MASON_CURSOR_EW_RESIZE: idc = IDC_SIZEWE; break;
    case NS_MASON_CURSOR_NS_RESIZE: idc = IDC_SIZENS; break;
    case NS_MASON_CURSOR_NESW_RESIZE: idc = IDC_SIZENESW; break;
    case NS_MASON_CURSOR_NWSE_RESIZE: idc = IDC_SIZENWSE; break;
    case NS_MASON_CURSOR_NONE: SetCursor(nullptr); return;
    default: idc = IDC_ARROW; break;
  }
  SetCursor(LoadCursorW(nullptr, idc));
}

void NsWinUIPlatformBackend::applyCursorEvents(WinUIViewRecord& rec) {
  if (!rec.attachElement) return;
  if (rec.cursor == NS_MASON_CURSOR_AUTO) {
    if (rec.pointerEnteredToken.value) {
      rec.attachElement.PointerEntered(rec.pointerEnteredToken);
      rec.pointerEnteredToken = {};
    }
    if (rec.pointerExitedToken.value) {
      rec.attachElement.PointerExited(rec.pointerExitedToken);
      rec.pointerExitedToken = {};
    }
    return;
  }
  if (!rec.pointerEnteredToken.value) {
    uint32_t nid = rec.nodeId;
    rec.pointerEnteredToken = rec.attachElement.PointerEntered(
      [this, nid](winrt::Windows::Foundation::IInspectable const&, muxi::PointerRoutedEventArgs const&) {
        auto* r = findRecord(nid);
        if (r && r->cursor != NS_MASON_CURSOR_AUTO) {
          activeCursor_ = r->cursor;
          applyWin32Cursor(activeCursor_);
        }
      }
    );
    rec.pointerExitedToken = rec.attachElement.PointerExited(
      [this](winrt::Windows::Foundation::IInspectable const&, muxi::PointerRoutedEventArgs const&) {
        activeCursor_ = NS_MASON_CURSOR_AUTO;
        applyWin32Cursor(NS_MASON_CURSOR_AUTO);
      }
    );
  }
}

std::unique_ptr<NsPlatformViewBackend> nsCreatePlatformViewBackend(NsDesktopEngine* engine) {
  return std::make_unique<NsWinUIPlatformBackend>(engine);
}

} // namespace ns::desktop
