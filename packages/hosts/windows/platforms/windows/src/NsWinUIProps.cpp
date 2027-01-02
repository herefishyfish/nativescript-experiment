#include "NsWinUIBackendInternal.h"

#include <algorithm>
#include <cmath>

namespace ns::desktop {

// --------------------------------------------------------------------------
// Real WinUI 3 Property Setters
// --------------------------------------------------------------------------

void NsWinUIPlatformBackend::setHostProp(
  uint32_t nodeId,
  uint8_t opcode,
  uint16_t propId,
  uint32_t arg0,
  uint32_t arg1,
  const uint8_t* /*slabData*/,
  uint32_t /*slabLen*/
) {
  auto* rec = findRecord(nodeId);
  if (!rec || !rec->attachElement) return;
  (void)arg1;

  try {
    switch (opcode) {
      case OP_HOST_SET_BG_COLOR: {
        rec->bgColor = arg0;
        rec->hasBgColor = ((arg0 & 0xffu) != 0u);
        rec->hasGradient = false;
        applyBackgroundBrush(*rec, rec->hasBgColor ? makeSolidBrush(arg0) : muxm::Brush{ nullptr });
        break;
      }

      case OP_HOST_SET_OPACITY: {
        rec->opacity = winuiClamp01(winuiBitsToFloat(arg0));
        if (rec->visibility != 1) {
          rec->attachElement.Opacity(static_cast<double>(rec->opacity));
        }
        break;
      }

      case OP_HOST_SET_VISIBILITY: {
        rec->visibility = static_cast<uint8_t>(arg0 & 0xffu);
        applyVisibility(*rec);
        break;
      }

      case OP_HOST_SET_CLIP: {
        bool clip = (arg0 != 0u);
        if (clip && rec->frameW > 0.0f && rec->frameH > 0.0f) {
          muxm::RectangleGeometry clipGeo;
          clipGeo.Rect({ 0.0f, 0.0f, rec->frameW, rec->frameH });
          rec->attachElement.Clip(clipGeo);
        } else {
          rec->attachElement.Clip(nullptr);
        }
        break;
      }

      case OP_HOST_SET_TRANSFORM: {
        float v = winuiBitsToFloat(arg0);
        switch (propId) {
          case TF_TRANSLATE_X:
          case TF_TRANSLATE_Y:
            // NsDesktopEngine already adds translateX/Y to applyFrame(fx, fy); avoid double-translating
            break;
          case TF_SCALE_X: rec->scaleX = v; break;
          case TF_SCALE_Y: rec->scaleY = v; break;
          case TF_ROTATE: rec->rotateDeg = v; break;
          case TF_ORIGIN_X: rec->originX = v; break;
          case TF_ORIGIN_Y: rec->originY = v; break;
          case TF_RESET:
            rec->scaleX = 1.0f;
            rec->scaleY = 1.0f;
            rec->rotateDeg = 0.0f;
            rec->skewXDeg = 0.0f;
            rec->skewYDeg = 0.0f;
            rec->cssTx = 0.0f;
            rec->cssTy = 0.0f;
            rec->originX = 0.5f;
            rec->originY = 0.5f;
            break;
          default:
            break;
        }
        applyCompositeTransform(*rec);
        break;
      }

      default:
        break;
    }
  } catch (const winrt::hresult_error& e) {
    logWinUIException("setHostProp", e);
  } catch (const std::exception& e) {
    logWinUIStdException("setHostProp", e);
  }
}

void NsWinUIPlatformBackend::setWidgetProp(
  uint32_t nodeId,
  uint8_t opcode,
  uint16_t propId,
  uint32_t arg0,
  uint32_t arg1
) {
  auto* rec = findRecord(nodeId);
  if (!rec || !rec->attachElement) return;

  try {
    // View properties (border, corner radius, tap enabled)
    if (opcode == WOP_VIEW || opcode == WOP_STD_CONTENT || opcode == WOP_STD_STACK ||
        opcode == WOP_STD_GRID || opcode == WOP_STD_FLEX || opcode == WOP_STD_DOCK ||
        opcode == WOP_STD_WRAP || opcode == WOP_STD_ABSOLUTE || opcode == WOP_STD_VIEW_HOST) {
      if (propId == VP_CORNER_RADIUS) {
        float r = std::max(0.0f, winuiBitsToFloat(arg0));
        rec->cornerRadius = r;
        rec->hasCornerRadius = (r > 0.0f);
        for (int i = 0; i < 4; ++i) {
          rec->cornerRadii[i] = r;
          rec->cornerRadiusIsPct[i] = 0;
        }
        applyResolvedCornerRadius(*rec);
        return;
      }
      if (propId == VP_BORDER_WIDTH) {
        rec->borderWidth = std::max(0.0f, winuiBitsToFloat(arg0));
        rec->hasBorder = (rec->borderWidth > 0.0f);
        applyBorderThickness(*rec, rec->borderWidth, rec->borderWidth, rec->borderWidth, rec->borderWidth);
        return;
      }
      if (propId == VP_BORDER_COLOR) {
        rec->borderColor = arg0;
        applyBorderBrush(*rec, (arg0 & 0xffu) != 0u ? makeSolidBrush(arg0) : muxm::Brush{ nullptr });
        return;
      }
      if (propId == VP_TAP_ENABLED) {
        rec->tapEnabled = (arg0 != 0u);
        if (rec->tapEnabled && rec->boxBorder && !rec->hasBgColor && !rec->hasGradient) {
          // Transparent brush enables hit-testing on WinUI 3 Border
          rec->boxBorder.Background(makeSolidBrush(0x00000000u));
        }
        return;
      }
    }

    // Text / Button / Input shared text properties
    if (rec->kind == NodeKind::Text || rec->kind == NodeKind::Button || rec->kind == NodeKind::Input) {
      if (opcode == WOP_TEXT || opcode == WOP_STD_LABEL ||
          opcode == WOP_BUTTON || opcode == WOP_STD_BUTTON ||
          opcode == WOP_INPUT || opcode == WOP_STD_TEXT_FIELD ||
          opcode == WOP_STD_TEXT_VIEW || opcode == WOP_STD_SEARCH_BAR) {
        switch (propId) {
          case TP_FONT_SIZE: {
            float sz = std::max(6.0f, winuiBitsToFloat(arg0));
            rec->fontSize = sz;
            applyTypography(*rec);
            return;
          }
          case TP_COLOR: {
            rec->textColor = arg0;
            rec->hasTextColor = ((arg0 & 0xffu) != 0u);
            applyForeground(*rec, rec->hasTextColor ? arg0 : defaultTextColor());
            return;
          }
          case TP_TEXT_ALIGN: {
            rec->textAlign = static_cast<int>(arg0);
            applyTextAlignment(*rec);
            return;
          }
          case TP_MAX_LINES: {
            rec->maxLines = static_cast<int>(arg0);
            applyTextWrappingAndLines(*rec);
            return;
          }
          case TP_FONT_WEIGHT: {
            int w = static_cast<int>(arg0);
            rec->fontWeight = (w >= 100 && w <= 950) ? w : (w ? 700 : 400);
            applyTypography(*rec);
            return;
          }
          case TP_FONT_ITALIC: {
            rec->fontStyle = (arg0 != 0u) ? NS_MASON_FONT_STYLE_ITALIC : NS_MASON_FONT_STYLE_NORMAL;
            applyTypography(*rec);
            return;
          }
          case TP_TEXT_WRAP: {
            rec->textWrap = (arg0 != 0u);
            applyTextWrappingAndLines(*rec);
            return;
          }
          case TP_VERTICAL_ALIGN: {
            rec->verticalAlign = static_cast<int>(arg0);
            if (auto tb = rec->primaryElement.try_as<muxc::TextBlock>()) {
              if (rec->verticalAlign == 0) tb.VerticalAlignment(mux::VerticalAlignment::Top);
              else if (rec->verticalAlign == 2) tb.VerticalAlignment(mux::VerticalAlignment::Bottom);
              else tb.VerticalAlignment(mux::VerticalAlignment::Center);
            }
            return;
          }
          default:
            break;
        }
      }
    }

    // Input-specific props
    if (rec->kind == NodeKind::Input) {
      switch (propId) {
        case IP_PLACEHOLDER_COLOR:
          if (auto tb = rec->primaryElement.try_as<muxc::TextBox>()) {
            tb.PlaceholderForeground(makeSolidBrush(arg0));
          }
          return;
        case IP_EDITABLE:
          rec->editable = (arg0 != 0u);
          if (auto tb = rec->primaryElement.try_as<muxc::TextBox>()) {
            tb.IsReadOnly(!rec->editable);
          } else if (auto pb = rec->primaryElement.try_as<muxc::PasswordBox>()) {
            pb.IsEnabled(rec->editable);
          }
          return;
        case IP_SECURE:
          setInputSecure(*rec, arg0 != 0u);
          return;
        case IP_MAX_LENGTH:
          rec->maxLength = static_cast<int>(arg0);
          if (auto tb = rec->primaryElement.try_as<muxc::TextBox>()) {
            tb.MaxLength(rec->maxLength);
          } else if (auto pb = rec->primaryElement.try_as<muxc::PasswordBox>()) {
            pb.MaxLength(rec->maxLength);
          }
          return;
        case IP_FOCUS:
          if (arg0 != 0u) {
            focusedNodeId_ = nodeId;
            if (auto ctrl = rec->primaryElement.try_as<muxc::Control>()) {
              ctrl.Focus(mux::FocusState::Programmatic);
            }
          }
          return;
        default:
          break;
      }
    }

    // Switch props
    if (rec->kind == NodeKind::Switch) {
      if (auto sw = rec->primaryElement.try_as<muxc::ToggleSwitch>()) {
        switch (propId) {
          case SWP_CHECKED:
            rec->checked = (arg0 != 0u);
            rec->suppressEvents = true;
            sw.IsOn(rec->checked);
            rec->suppressEvents = false;
            return;
          case SWP_ENABLED:
            sw.IsEnabled(arg0 != 0u);
            return;
          default:
            break;
        }
      }
    }

    // Slider props
    if (rec->kind == NodeKind::Slider) {
      if (auto sl = rec->primaryElement.try_as<muxc::Slider>()) {
        switch (propId) {
          case SLP_VALUE:
            rec->value = winuiBitsToFloat(arg0);
            rec->suppressEvents = true;
            sl.Value(static_cast<double>(rec->value));
            rec->suppressEvents = false;
            return;
          case SLP_MIN_VALUE:
            rec->minValue = winuiBitsToFloat(arg0);
            sl.Minimum(static_cast<double>(rec->minValue));
            return;
          case SLP_MAX_VALUE:
            rec->maxValue = winuiBitsToFloat(arg0);
            sl.Maximum(static_cast<double>(rec->maxValue));
            return;
          case SLP_ACCENT_COLOR:
            if ((arg0 & 0xffu) != 0u) sl.Foreground(makeSolidBrush(arg0));
            return;
          case SLP_STEP:
            rec->step = std::max(0.0f, winuiBitsToFloat(arg0));
            if (rec->step > 0.0f) sl.StepFrequency(static_cast<double>(rec->step));
            return;
          case SLP_ENABLED:
            sl.IsEnabled(arg0 != 0u);
            return;
          default:
            break;
        }
      }
    }

    // ProgressBar props
    if (rec->kind == NodeKind::Progress) {
      if (auto pb = rec->primaryElement.try_as<muxc::ProgressBar>()) {
        switch (propId) {
          case PRP_VALUE:
            rec->value = winuiBitsToFloat(arg0);
            pb.Value(static_cast<double>(rec->value));
            return;
          case PRP_MAX_VALUE:
            rec->maxValue = std::max(0.001f, winuiBitsToFloat(arg0));
            pb.Maximum(static_cast<double>(rec->maxValue));
            return;
          case PRP_ACCENT_COLOR:
            if ((arg0 & 0xffu) != 0u) pb.Foreground(makeSolidBrush(arg0));
            return;
          case PRP_TRACK_COLOR:
            if ((arg0 & 0xffu) != 0u) pb.Background(makeSolidBrush(arg0));
            return;
          default:
            break;
        }
      }
    }

    // ProgressRing props
    if (rec->kind == NodeKind::ActivityIndicator) {
      if (auto pr = rec->primaryElement.try_as<muxc::ProgressRing>()) {
        switch (propId) {
          case ACP_BUSY:
            rec->busy = (arg0 != 0u);
            pr.IsActive(rec->busy);
            return;
          case ACP_ACCENT_COLOR:
            if ((arg0 & 0xffu) != 0u) pr.Foreground(makeSolidBrush(arg0));
            return;
          default:
            break;
        }
      }
    }

    // ScrollViewer props
    if (rec->kind == NodeKind::Scroll) {
      if (auto sv = rec->primaryElement.try_as<muxc::ScrollViewer>()) {
        switch (propId) {
          case SCP_ORIENTATION: {
            rec->scrollOrientation = (arg0 == 1u) ? 1 : 0;
            auto vis = rec->showScrollIndicator
              ? muxc::ScrollBarVisibility::Auto
              : muxc::ScrollBarVisibility::Hidden;
            if (rec->scrollOrientation == 1) {
              sv.HorizontalScrollMode(muxc::ScrollMode::Enabled);
              sv.HorizontalScrollBarVisibility(vis);
              sv.VerticalScrollMode(muxc::ScrollMode::Disabled);
              sv.VerticalScrollBarVisibility(muxc::ScrollBarVisibility::Disabled);
            } else {
              sv.VerticalScrollMode(muxc::ScrollMode::Enabled);
              sv.VerticalScrollBarVisibility(vis);
              sv.HorizontalScrollMode(muxc::ScrollMode::Disabled);
              sv.HorizontalScrollBarVisibility(muxc::ScrollBarVisibility::Disabled);
            }
            return;
          }
          case SCP_SCROLL_X:
            rec->scrollX = std::max(0.0f, winuiBitsToFloat(arg0));
            sv.ChangeView(static_cast<double>(rec->scrollX), nullptr, nullptr, true);
            return;
          case SCP_SCROLL_Y:
            rec->scrollY = std::max(0.0f, winuiBitsToFloat(arg0));
            sv.ChangeView(nullptr, static_cast<double>(rec->scrollY), nullptr, true);
            return;
          case SCP_SCROLL_TO:
            rec->scrollX = std::max(0.0f, winuiBitsToFloat(arg0));
            rec->scrollY = std::max(0.0f, winuiBitsToFloat(arg1));
            sv.ChangeView(static_cast<double>(rec->scrollX), static_cast<double>(rec->scrollY), nullptr, true);
            return;
          case SCP_SHOW_INDICATOR: {
            rec->showScrollIndicator = (arg0 != 0u);
            auto vis = rec->showScrollIndicator
              ? muxc::ScrollBarVisibility::Auto
              : muxc::ScrollBarVisibility::Hidden;
            if (rec->scrollOrientation == 1) sv.HorizontalScrollBarVisibility(vis);
            else sv.VerticalScrollBarVisibility(vis);
            return;
          }
          case SCP_CONTENT_SIZE: {
            rec->contentWidth = std::max(rec->viewportWidth, winuiBitsToFloat(arg0));
            rec->contentHeight = std::max(rec->viewportHeight, winuiBitsToFloat(arg1));
            if (rec->childCanvas) {
              rec->childCanvas.Width(static_cast<double>(rec->contentWidth));
              rec->childCanvas.Height(static_cast<double>(rec->contentHeight));
            }
            return;
          }
          default:
            break;
        }
      }
    }

    // Image props
    if (rec->kind == NodeKind::Image) {
      if (auto img = rec->primaryElement.try_as<muxc::Image>()) {
        if (propId == IMP_STRETCH) {
          rec->imageStretch = static_cast<int>(arg0);
          switch (rec->imageStretch) {
            case 1: img.Stretch(muxm::Stretch::Fill); break;
            case 2: img.Stretch(muxm::Stretch::Uniform); break;
            case 3: img.Stretch(muxm::Stretch::UniformToFill); break;
            default: img.Stretch(muxm::Stretch::None); break;
          }
          return;
        }
      }
    }
  } catch (const winrt::hresult_error& e) {
    rec->suppressEvents = false;
    logWinUIException("setWidgetProp", e);
  } catch (const std::exception& e) {
    rec->suppressEvents = false;
    logWinUIStdException("setWidgetProp", e);
  }
}

void NsWinUIPlatformBackend::setWidgetStringProp(
  uint32_t nodeId,
  uint8_t opcode,
  uint16_t propId,
  const std::string& value
) {
  auto* rec = findRecord(nodeId);
  if (!rec || !rec->primaryElement) return;
  (void)opcode;

  try {
    if (propId == TP_FONT_FAMILY) {
      rec->fontFamily = value;
      applyTypography(*rec);
      return;
    }

    if (rec->kind == NodeKind::Text && propId == TP_TEXT) {
      rec->text = value;
      if (auto tb = rec->primaryElement.try_as<muxc::TextBlock>()) {
        std::wstring transformed = applyTextTransformW(winuiUtf8ToWide(value), rec->textTransform);
        tb.Text(winrt::hstring(transformed));
      }
      return;
    }

    if (rec->kind == NodeKind::Button && propId == TP_TEXT) {
      rec->text = value;
      if (auto btn = rec->primaryElement.try_as<muxc::Button>()) {
        std::wstring transformed = applyTextTransformW(winuiUtf8ToWide(value), rec->textTransform);
        btn.Content(winrt::box_value(winrt::hstring(transformed)));
      }
      return;
    }

    if (rec->kind == NodeKind::Input) {
      if (propId == TP_TEXT) {
        rec->text = value;
        rec->suppressEvents = true;
        if (auto tb = rec->primaryElement.try_as<muxc::TextBox>()) {
          tb.Text(winuiUtf8ToHstring(value));
        } else if (auto pb = rec->primaryElement.try_as<muxc::PasswordBox>()) {
          pb.Password(winuiUtf8ToHstring(value));
        }
        rec->suppressEvents = false;
        return;
      }
      if (propId == IP_HINT || propId == 2) {
        rec->hint = value;
        if (auto tb = rec->primaryElement.try_as<muxc::TextBox>()) {
          tb.PlaceholderText(winuiUtf8ToHstring(value));
        } else if (auto pb = rec->primaryElement.try_as<muxc::PasswordBox>()) {
          pb.PlaceholderText(winuiUtf8ToHstring(value));
        }
        return;
      }
    }

    if (rec->kind == NodeKind::Image && propId == IMP_SRC) {
      rec->imageSrc = value;
      loadImageSource(*rec, value);
      return;
    }

    if (propId == VP_MASON_BACKGROUND) {
      size_t uPos = value.find("url(");
      if (uPos != std::string::npos) {
        size_t start = uPos + 4;
        size_t end = value.find(')', start);
        if (end != std::string::npos && end > start) {
          std::string extracted = value.substr(start, end - start);
          while (!extracted.empty() && (extracted.front() == ' ' || extracted.front() == '"' || extracted.front() == '\'')) {
            extracted.erase(extracted.begin());
          }
          while (!extracted.empty() && (extracted.back() == ' ' || extracted.back() == '"' || extracted.back() == '\'')) {
            extracted.pop_back();
          }
          if (!extracted.empty()) {
            loadBackgroundImageUrl(*rec, extracted);
          }
        }
      }
      return;
    }
  } catch (const winrt::hresult_error& e) {
    rec->suppressEvents = false;
    logWinUIException("setWidgetStringProp", e);
  } catch (const std::exception& e) {
    rec->suppressEvents = false;
    logWinUIStdException("setWidgetStringProp", e);
  }
}

void NsWinUIPlatformBackend::setDynamicWidgetProp(
  uint32_t nodeId,
  uint16_t propId,
  uint32_t arg0,
  uint32_t arg1,
  const uint8_t* slabData,
  uint32_t slabLen
) {
  auto* rec = findRecord(nodeId);
  if (!rec || !rec->isDynamicPlugin || !rec->plugin) return;
  rec->plugin->setProp(nodeId, rec->pluginHandle, propId, arg0, arg1, slabData, slabLen);
}

// --------------------------------------------------------------------------
// Native DirectWrite Measurement (matches WinUI 3's own text engine 1:1)
// --------------------------------------------------------------------------

ns_measure_size_t NsWinUIPlatformBackend::measureNativeView(
  uint32_t nodeId,
  float knownW,
  float knownH,
  float availW,
  float availH
) {
  auto* rec = findRecord(nodeId);
  if (!rec) {
    return { knownW >= 0.0f ? knownW : 48.0f, knownH >= 0.0f ? knownH : 24.0f };
  }

  if (rec->isDynamicPlugin && rec->plugin) {
    return rec->plugin->measure(nodeId, rec->pluginHandle, knownW, knownH, availW, availH);
  }

  switch (rec->kind) {
    case NodeKind::Text: {
      NsTextStyle st{};
      st.fontFamily = rec->fontFamily;
      st.fontSize = rec->fontSize;
      st.fontWeight = rec->fontWeight;
      st.italic = (rec->fontStyle != NS_MASON_FONT_STYLE_NORMAL);
      st.textWrap = rec->textWrap;
      st.maxLines = rec->maxLines;
      st.lineHeight = rec->lineHeight;
      st.lineHeightIsPx = rec->lineHeightIsPx;
      st.letterSpacing = rec->letterSpacing;
      st.textTransform = rec->textTransform;
      float maxW = knownW >= 0.0f ? knownW : (availW > 0.0f && rec->textWrap ? availW : -1.0f);
      NsTextMetrics m = measureText(rec->text.empty() ? " " : rec->text, st, maxW);
      return {
        knownW >= 0.0f ? knownW : std::ceil(m.width),
        knownH >= 0.0f ? knownH : std::ceil(m.height),
      };
    }

    case NodeKind::Button: {
      NsTextStyle st{};
      st.fontFamily = rec->fontFamily;
      st.fontSize = rec->fontSize;
      st.fontWeight = rec->fontWeight;
      st.italic = (rec->fontStyle != NS_MASON_FONT_STYLE_NORMAL);
      NsTextMetrics m = measureText(rec->text.empty() ? "Button" : rec->text, st, -1.0f);
      return {
        knownW >= 0.0f ? knownW : std::max(64.0f, std::ceil(m.width + 24.0f)),
        knownH >= 0.0f ? knownH : std::max(32.0f, std::ceil(m.height + 12.0f)),
      };
    }

    case NodeKind::Input:
      return {
        knownW >= 0.0f ? knownW : (availW > 0.0f ? std::min(availW, 220.0f) : 200.0f),
        knownH >= 0.0f ? knownH : (rec->multiline ? 88.0f : 34.0f),
      };

    case NodeKind::Switch:
      return {
        knownW >= 0.0f ? knownW : 44.0f,
        knownH >= 0.0f ? knownH : 28.0f,
      };

    case NodeKind::Slider:
      return {
        knownW >= 0.0f ? knownW : (availW > 0.0f ? availW : 180.0f),
        knownH >= 0.0f ? knownH : 32.0f,
      };

    case NodeKind::Progress:
      return {
        knownW >= 0.0f ? knownW : (availW > 0.0f ? availW : 180.0f),
        knownH >= 0.0f ? knownH : 8.0f,
      };

    case NodeKind::ActivityIndicator:
      return {
        knownW >= 0.0f ? knownW : 32.0f,
        knownH >= 0.0f ? knownH : 32.0f,
      };

    case NodeKind::Image: {
      float iw = rec->imageNaturalW > 0.0f ? rec->imageNaturalW : 64.0f;
      float ih = rec->imageNaturalH > 0.0f ? rec->imageNaturalH : 64.0f;
      return {
        knownW >= 0.0f ? knownW : iw,
        knownH >= 0.0f ? knownH : ih,
      };
    }

    default:
      return {
        knownW >= 0.0f ? knownW : 0.0f,
        knownH >= 0.0f ? knownH : 0.0f,
      };
  }
}

NsTextMetrics NsWinUIPlatformBackend::measureText(
  const std::string& text,
  const NsTextStyle& style,
  float maxWidth
) {
  NsTextMetrics out{};
  float fontSize = style.fontSize > 0.0f ? style.fontSize : 14.0f;
  std::wstring wText = applyTextTransformW(winuiUtf8ToWide(text), style.textTransform);
  if (wText.empty()) {
    out.width = 0.0f;
    out.height = std::ceil(fontSize * 1.35f);
    return out;
  }

  auto& rt = winuiRuntimeSingleton();
  if (rt.dwriteFactory) {
    std::wstring family = style.fontFamily.empty() ? std::wstring(L"Segoe UI") : winuiUtf8ToWide(style.fontFamily);
    DWRITE_FONT_WEIGHT weight = static_cast<DWRITE_FONT_WEIGHT>(
      std::clamp(style.fontWeight > 0 ? style.fontWeight : 400, 100, 950)
    );
    DWRITE_FONT_STYLE fstyle = style.italic ? DWRITE_FONT_STYLE_ITALIC : DWRITE_FONT_STYLE_NORMAL;

    ComPtr<IDWriteTextFormat> fmt;
    HRESULT hr = rt.dwriteFactory->CreateTextFormat(
      family.c_str(),
      nullptr,
      weight,
      fstyle,
      DWRITE_FONT_STRETCH_NORMAL,
      fontSize,
      L"en-us",
      &fmt
    );
    if (SUCCEEDED(hr) && fmt) {
      bool wrap = (maxWidth > 0.0f && std::isfinite(maxWidth));
      fmt->SetWordWrapping(wrap ? DWRITE_WORD_WRAPPING_WRAP : DWRITE_WORD_WRAPPING_NO_WRAP);
      if (style.lineHeight > 0.0f) {
        float lhPx = style.lineHeightIsPx ? style.lineHeight : (style.lineHeight * fontSize);
        fmt->SetLineSpacing(DWRITE_LINE_SPACING_METHOD_UNIFORM, lhPx, lhPx * 0.8f);
      }

      ComPtr<IDWriteTextLayout> layout;
      hr = rt.dwriteFactory->CreateTextLayout(
        wText.c_str(),
        static_cast<UINT32>(wText.size()),
        fmt.Get(),
        wrap ? maxWidth : 1e6f,
        1e6f,
        &layout
      );
      if (SUCCEEDED(hr) && layout) {
        DWRITE_TEXT_METRICS tm{};
        if (SUCCEEDED(layout->GetMetrics(&tm))) {
          float extraSpacing = std::fabs(style.letterSpacing) > 0.001f
            ? style.letterSpacing * static_cast<float>(std::max<size_t>(1, wText.size()) - 1)
            : 0.0f;
          out.width = std::ceil(std::max(0.0f, tm.widthIncludingTrailingWhitespace + extraSpacing));
          float h = tm.height;
          if (style.maxLines > 0 && tm.lineCount > static_cast<UINT32>(style.maxLines)) {
            h = h * (static_cast<float>(style.maxLines) / static_cast<float>(tm.lineCount));
          }
          out.height = std::ceil(std::max(fontSize * 1.2f, h));
          return out;
        }
      }
    }
  }

  // Fallback estimate if DirectWrite unavailable
  out.width = static_cast<float>(utf8::countCodepoints(text)) * fontSize * 0.56f;
  out.height = std::ceil(fontSize * 1.35f);
  return out;
}

} // namespace ns::desktop
