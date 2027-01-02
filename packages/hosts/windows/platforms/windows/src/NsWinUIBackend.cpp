#include "NsWinUIBackendInternal.h"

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
    // 1. Background color or LinearGradientBrush
    if ((vf & NS_MASON_VISUAL_HAS_GRADIENT) != 0u && vis.gradient_count > 0) {
      const auto& g = vis.gradients[0];
      if (g.stop_count >= 2) {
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

    // 2. Per-side BorderThickness + BorderBrush
    if ((vf & NS_MASON_VISUAL_HAS_BORDER) != 0u) {
      // TRBL -> WinUI Thickness(Left, Top, Right, Bottom)
      float t = std::max(0.0f, vis.border.width[0]);
      float r = std::max(0.0f, vis.border.width[1]);
      float b = std::max(0.0f, vis.border.width[2]);
      float l = std::max(0.0f, vis.border.width[3]);
      rec->borderWidth = std::max({ t, r, b, l });
      rec->hasBorder = (rec->borderWidth > 0.0f);
      uint32_t col = vis.border.color[0];
      for (int i = 0; i < 4; ++i) {
        if ((vis.border.color[i] & 0xffu) != 0u) {
          col = vis.border.color[i];
          break;
        }
      }
      rec->borderColor = col;
      applyBorderThickness(*rec, l, t, r, b);
      applyBorderBrush(*rec, (col & 0xffu) != 0u ? makeSolidBrush(col) : muxm::Brush{ nullptr });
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

    // 7. Box-Shadow via WinUI 3 ThemeShadow + Z-Elevation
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
      rec->hasBoxShadow = true;
    } else if (rec->hasBoxShadow) {
      rec->attachElement.Shadow(nullptr);
      rec->attachElement.Translation({ 0.0f, 0.0f, 0.0f });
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

    // 9. Pointer-events (IsHitTestVisible)
    rec->pointerEventsNone = (vis.pointer_events == NS_MASON_POINTER_EVENTS_NONE);
    if (rec->visibility != 1) {
      rec->attachElement.IsHitTestVisible(!rec->pointerEventsNone);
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

std::unique_ptr<NsPlatformViewBackend> nsCreatePlatformViewBackend(NsDesktopEngine* engine) {
  return std::make_unique<NsWinUIPlatformBackend>(engine);
}

} // namespace ns::desktop
