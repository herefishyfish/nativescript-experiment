#include "NsWinUIBackendInternal.h"
#include "NsWinUIImageCache.h"

#include <algorithm>
#include <cmath>
#include <cstring>

namespace ns::desktop {

uint32_t NsWinUIPlatformBackend::effectiveWindowBgColor() const {
  if ((windowBgColor_ & 0xffu) != 0u) return windowBgColor_;
  return darkMode_ ? 0x1e1e1effu : 0xf3f3f3ffu;
}

uint32_t NsWinUIPlatformBackend::defaultTextColor() const {
  return darkMode_ ? 0xf3f4f6ffu : 0x111827ffu;
}

WinUIViewRecord* NsWinUIPlatformBackend::findRecord(uint32_t nodeId) {
  auto it = views_.find(nodeId);
  return it != views_.end() ? it->second.get() : nullptr;
}

void NsWinUIPlatformBackend::applyDefaultInputChrome(WinUIViewRecord& rec) {
  auto ctrl = rec.primaryElement.try_as<muxc::Control>();
  if (!ctrl) return;
  if (!rec.hasBgColor && !rec.hasGradient) {
    ctrl.Background(makeSolidBrush(darkMode_ ? 0x262b36ffu : 0xffffffffu));
  }
  if (!rec.hasBorder) {
    ctrl.BorderBrush(makeSolidBrush(darkMode_ ? 0x4b5563ffu : 0xcbd5e1ffu));
    ctrl.BorderThickness({ 1.0, 1.0, 1.0, 1.0 });
  }
  if (!rec.hasTextColor) {
    ctrl.Foreground(makeSolidBrush(defaultTextColor()));
  }
}

// --------------------------------------------------------------------------
// Real WinUI 3 Platform View Lifecycle
// --------------------------------------------------------------------------

bool NsWinUIPlatformBackend::createNativeView(
  uint32_t nodeId,
  uint8_t widgetOpcode,
  uint32_t /*flags*/
) {
  if (views_.find(nodeId) != views_.end()) return true;
  if (!rootHostCanvas_) return false;

  auto rec = std::make_unique<WinUIViewRecord>();
  rec->nodeId = nodeId;
  rec->widgetOpcode = widgetOpcode;
  rec->kind = winuiNodeKindForOpcode(widgetOpcode);
  rec->multiline = (widgetOpcode == WOP_STD_TEXT_VIEW);

  try {
    switch (rec->kind) {
      case NodeKind::Container: {
        muxc::Border border;
        muxc::Canvas inner;
        border.Child(inner);
        rec->boxBorder = border;
        rec->childCanvas = inner;
        rec->attachElement = border;
        rec->primaryElement = border;
        rec->pointerReleasedToken = border.PointerReleased(
          [this, nodeId](winrt::Windows::Foundation::IInspectable const&, muxi::PointerRoutedEventArgs const& args) {
            auto* r = findRecord(nodeId);
            if (r && r->tapEnabled && !r->pointerEventsNone && engine_) {
              NsRect rc{};
              engine_->computeNodeWorldRect(nodeId, rc);
              engine_->onNativeTap(nodeId, rc.x + rc.width * 0.5f, rc.y + rc.height * 0.5f);
              args.Handled(true);
            }
          }
        );
        break;
      }

      case NodeKind::Text: {
        muxc::Border border;
        muxc::TextBlock tb;
        tb.FontFamily(muxm::FontFamily(L"Segoe UI"));
        tb.FontSize(14.0);
        tb.Foreground(makeSolidBrush(defaultTextColor()));
        tb.VerticalAlignment(mux::VerticalAlignment::Center);
        tb.TextWrapping(mux::TextWrapping::NoWrap);
        border.Child(tb);
        rec->boxBorder = border;
        rec->attachElement = border;
        rec->primaryElement = tb;
        rec->pointerReleasedToken = border.PointerReleased(
          [this, nodeId](winrt::Windows::Foundation::IInspectable const&, muxi::PointerRoutedEventArgs const& args) {
            auto* r = findRecord(nodeId);
            if (r && r->tapEnabled && !r->pointerEventsNone && engine_) {
              NsRect rc{};
              engine_->computeNodeWorldRect(nodeId, rc);
              engine_->onNativeTap(nodeId, rc.x + rc.width * 0.5f, rc.y + rc.height * 0.5f);
              args.Handled(true);
            }
          }
        );
        break;
      }

      case NodeKind::Button: {
        muxc::Button btn;
        btn.FontFamily(muxm::FontFamily(L"Segoe UI"));
        btn.FontSize(14.0);
        btn.MinWidth(0.0);
        btn.MinHeight(0.0);
        btn.Padding({ 8.0, 2.0, 8.0, 2.0 });
        btn.HorizontalContentAlignment(mux::HorizontalAlignment::Center);
        btn.VerticalContentAlignment(mux::VerticalAlignment::Center);
        rec->attachElement = btn;
        rec->primaryElement = btn;
        rec->clickToken = btn.Click(
          [this, nodeId](winrt::Windows::Foundation::IInspectable const&, mux::RoutedEventArgs const&) {
            auto* r = findRecord(nodeId);
            if (r && !r->suppressEvents && engine_) {
              NsRect rc{};
              engine_->computeNodeWorldRect(nodeId, rc);
              engine_->onNativeTap(nodeId, rc.x + rc.width * 0.5f, rc.y + rc.height * 0.5f);
            }
          }
        );
        break;
      }

      case NodeKind::Input: {
        muxc::TextBox tb;
        tb.FontFamily(muxm::FontFamily(L"Segoe UI"));
        tb.FontSize(14.0);
        tb.MinWidth(0.0);
        tb.MinHeight(0.0);
        tb.CornerRadius({ 6.0, 6.0, 6.0, 6.0 });
        if (rec->multiline) {
          tb.AcceptsReturn(true);
          tb.TextWrapping(mux::TextWrapping::Wrap);
        }
        rec->attachElement = tb;
        rec->primaryElement = tb;
        applyDefaultInputChrome(*rec);
        wireTextBoxEvents(*rec, tb);
        break;
      }

      case NodeKind::Switch: {
        muxc::ToggleSwitch sw;
        sw.OnContent(nullptr);
        sw.OffContent(nullptr);
        sw.MinWidth(0.0);
        sw.Padding({ 0.0, 0.0, 0.0, 0.0 });
        rec->attachElement = sw;
        rec->primaryElement = sw;
        rec->toggledToken = sw.Toggled(
          [this, nodeId](winrt::Windows::Foundation::IInspectable const&, mux::RoutedEventArgs const&) {
            auto* r = findRecord(nodeId);
            if (!r || r->suppressEvents) return;
            if (auto s = r->primaryElement.try_as<muxc::ToggleSwitch>()) {
              bool on = s.IsOn();
              r->checked = on;
              if (engine_) {
                engine_->onNativeCheckedChange(nodeId, on);
                NsRect rc{};
                engine_->computeNodeWorldRect(nodeId, rc);
                engine_->onNativeTap(nodeId, rc.x + rc.width * 0.5f, rc.y + rc.height * 0.5f);
              }
            }
          }
        );
        break;
      }

      case NodeKind::Slider: {
        muxc::Slider sl;
        sl.Minimum(0.0);
        sl.Maximum(100.0);
        sl.Value(0.0);
        sl.IsThumbToolTipEnabled(false);
        rec->attachElement = sl;
        rec->primaryElement = sl;
        rec->valueChangedToken = sl.ValueChanged(
          [this, nodeId](winrt::Windows::Foundation::IInspectable const&, muxcp::RangeBaseValueChangedEventArgs const& args) {
            auto* r = findRecord(nodeId);
            if (!r || r->suppressEvents) return;
            float nv = static_cast<float>(args.NewValue());
            if (std::fabs(nv - r->value) > 0.001f) {
              r->value = nv;
              if (engine_) engine_->onNativeValueChange(nodeId, nv);
            }
          }
        );
        break;
      }

      case NodeKind::Progress: {
        muxc::ProgressBar pb;
        pb.Minimum(0.0);
        pb.Maximum(100.0);
        pb.Value(0.0);
        rec->attachElement = pb;
        rec->primaryElement = pb;
        break;
      }

      case NodeKind::ActivityIndicator: {
        muxc::ProgressRing pr;
        pr.IsActive(false);
        pr.Width(28.0);
        pr.Height(28.0);
        rec->attachElement = pr;
        rec->primaryElement = pr;
        break;
      }

      case NodeKind::Scroll: {
        muxc::ScrollViewer sv;
        muxc::Canvas inner;
        inner.HorizontalAlignment(mux::HorizontalAlignment::Left);
        inner.VerticalAlignment(mux::VerticalAlignment::Top);
        sv.Content(inner);
        sv.VerticalScrollMode(muxc::ScrollMode::Enabled);
        sv.VerticalScrollBarVisibility(muxc::ScrollBarVisibility::Auto);
        sv.HorizontalScrollMode(muxc::ScrollMode::Disabled);
        sv.HorizontalScrollBarVisibility(muxc::ScrollBarVisibility::Disabled);
        sv.ZoomMode(muxc::ZoomMode::Disabled);
        rec->childCanvas = inner;
        rec->attachElement = sv;
        rec->primaryElement = sv;
        rec->viewChangedToken = sv.ViewChanged(
          [this, nodeId](winrt::Windows::Foundation::IInspectable const&, muxc::ScrollViewerViewChangedEventArgs const&) {
            auto* r = findRecord(nodeId);
            if (!r || r->suppressEvents) return;
            if (auto s = r->primaryElement.try_as<muxc::ScrollViewer>()) {
              float sx = static_cast<float>(s.HorizontalOffset());
              float sy = static_cast<float>(s.VerticalOffset());
              if (std::fabs(sx - r->scrollX) > 0.05f || std::fabs(sy - r->scrollY) > 0.05f) {
                r->scrollX = sx;
                r->scrollY = sy;
                if (engine_) engine_->onNativeScroll(nodeId, sx, sy);
              }
            }
          }
        );
        break;
      }

      case NodeKind::Image: {
        muxc::Border border;
        muxc::Image img;
        img.Stretch(muxm::Stretch::Uniform);
        border.Child(img);
        rec->boxBorder = border;
        rec->attachElement = border;
        rec->primaryElement = img;
        break;
      }

      default: {
        muxc::Border border;
        muxc::Canvas inner;
        border.Child(inner);
        rec->boxBorder = border;
        rec->childCanvas = inner;
        rec->attachElement = border;
        rec->primaryElement = border;
        break;
      }
    }

    if (rec->attachElement) {
      rec->attachElement.RequestedTheme(darkMode_ ? mux::ElementTheme::Dark : mux::ElementTheme::Light);
    }
  } catch (const winrt::hresult_error& e) {
    logWinUIException("createNativeView", e);
    return false;
  } catch (const std::exception& e) {
    logWinUIStdException("createNativeView", e);
    return false;
  }

  views_[nodeId] = std::move(rec);
  return true;
}

bool NsWinUIPlatformBackend::createDynamicNativeView(
  uint32_t nodeId,
  const std::shared_ptr<NsDesktopWidgetPlugin>& plugin,
  uint32_t createFlags
) {
  if (!plugin || !rootHostCanvas_) return false;
  if (views_.find(nodeId) != views_.end()) return true;

  NsNativeViewHandle rawHandle = plugin->createView(nodeId, getNativeParentHandle(0), createFlags);
  if (rawHandle == 0) return false;

  try {
    winrt::Windows::Foundation::IUnknown unk{ nullptr };
    winrt::copy_from_abi(unk, reinterpret_cast<void*>(rawHandle));
    auto fe = unk.try_as<mux::FrameworkElement>();
    if (!fe) {
      plugin->destroyView(nodeId, rawHandle);
      return false;
    }

    auto rec = std::make_unique<WinUIViewRecord>();
    rec->nodeId = nodeId;
    rec->widgetOpcode = WOP_DYNAMIC;
    rec->kind = NodeKind::Dynamic;
    rec->isDynamicPlugin = true;
    rec->plugin = plugin;
    rec->pluginHandle = rawHandle;
    rec->attachElement = fe;
    rec->primaryElement = fe;
    fe.RequestedTheme(darkMode_ ? mux::ElementTheme::Dark : mux::ElementTheme::Light);
    plugin->onDarkModeChanged(nodeId, rawHandle, darkMode_);

    views_[nodeId] = std::move(rec);
    return true;
  } catch (const winrt::hresult_error& e) {
    logWinUIException("createDynamicNativeView", e);
    plugin->destroyView(nodeId, rawHandle);
    return false;
  } catch (const std::exception& e) {
    logWinUIStdException("createDynamicNativeView", e);
    plugin->destroyView(nodeId, rawHandle);
    return false;
  }
}

bool NsWinUIPlatformBackend::adoptNativeView(uint32_t nodeId, NsNativeViewHandle platformHandle) {
  if (platformHandle == 0) {
    auto it = views_.find(nodeId);
    if (it != views_.end() && it->second->isAdopted) {
      detachElementFromCurrentParent(*it->second);
      views_.erase(it);
    }
    return true;
  }
  try {
    winrt::Windows::Foundation::IUnknown unk{ nullptr };
    winrt::copy_from_abi(unk, reinterpret_cast<void*>(platformHandle));
    auto fe = unk.try_as<mux::FrameworkElement>();
    if (!fe) return false;

    auto rec = std::make_unique<WinUIViewRecord>();
    rec->nodeId = nodeId;
    rec->kind = NodeKind::Container;
    rec->isAdopted = true;
    rec->attachElement = fe;
    rec->primaryElement = fe;
    views_[nodeId] = std::move(rec);
    return true;
  } catch (const winrt::hresult_error& e) {
    logWinUIException("adoptNativeView", e);
    return false;
  } catch (const std::exception& e) {
    logWinUIStdException("adoptNativeView", e);
    return false;
  }
}

NsNativeViewHandle NsWinUIPlatformBackend::getNativeParentHandle(uint32_t parentNodeId) const {
  if (parentNodeId == 0) {
    return rootHostCanvas_ ? reinterpret_cast<NsNativeViewHandle>(winrt::get_abi(rootHostCanvas_)) : 0;
  }
  auto it = views_.find(parentNodeId);
  if (it == views_.end()) return 0;
  if (it->second->childCanvas) {
    return reinterpret_cast<NsNativeViewHandle>(winrt::get_abi(it->second->childCanvas));
  }
  return it->second->attachElement
    ? reinterpret_cast<NsNativeViewHandle>(winrt::get_abi(it->second->attachElement))
    : 0;
}

void NsWinUIPlatformBackend::destroyNativeView(uint32_t nodeId) {
  auto it = views_.find(nodeId);
  if (it == views_.end()) return;
  auto rec = std::move(it->second);
  views_.erase(it);

  if (focusedNodeId_ == nodeId) focusedNodeId_ = 0;

  try {
    revokeControlEvents(*rec);
    detachElementFromCurrentParent(*rec);

    if (rec->shadowVisual && rec->attachElement) {
      muxh::ElementCompositionPreview::SetElementChildVisual(rec->attachElement, nullptr);
      rec->shadowVisual = nullptr;
    }
    rec->dashedBorderRect = nullptr;
    if (rec->childCanvas) {
      rec->childCanvas.Children().Clear();
    }
    if (rec->boxBorder) {
      rec->boxBorder.Child(nullptr);
    }
    if (rec->isDynamicPlugin && rec->plugin && rec->pluginHandle != 0) {
      rec->plugin->destroyView(nodeId, rec->pluginHandle);
    }
  } catch (const winrt::hresult_error& e) {
    logWinUIException("destroyNativeView", e);
  } catch (const std::exception& e) {
    logWinUIStdException("destroyNativeView", e);
  }
}

void NsWinUIPlatformBackend::attachChild(uint32_t parentId, uint32_t childId, int32_t index) {
  auto* child = findRecord(childId);
  if (!child || !child->attachElement) return;

  muxc::Canvas targetCanvas{ nullptr };
  if (parentId == 0) {
    targetCanvas = rootHostCanvas_;
  } else if (auto* parent = findRecord(parentId)) {
    targetCanvas = parent->childCanvas;
  }
  if (!targetCanvas) return;

  try {
    detachElementFromCurrentParent(*child);
    auto children = targetCanvas.Children();
    uint32_t existingIdx = 0;
    if (!children.IndexOf(child->attachElement, existingIdx)) {
      if (index >= 0 && static_cast<uint32_t>(index) < children.Size()) {
        children.InsertAt(static_cast<uint32_t>(index), child->attachElement);
      } else {
        children.Append(child->attachElement);
      }
    }
    child->attachedParentId = parentId;
    if (child->zIndex != 0) {
      muxc::Canvas::SetZIndex(child->attachElement, child->zIndex);
    }
  } catch (const winrt::hresult_error& e) {
    logWinUIException("attachChild", e);
  } catch (const std::exception& e) {
    logWinUIStdException("attachChild", e);
  }
}

void NsWinUIPlatformBackend::detachChild(uint32_t parentId, uint32_t childId) {
  auto* child = findRecord(childId);
  if (!child || !child->attachElement) return;
  if (child->attachedParentId == parentId || child->attachedParentId != UINT32_MAX) {
    detachElementFromCurrentParent(*child);
  }
}

void NsWinUIPlatformBackend::detachElementFromCurrentParent(WinUIViewRecord& rec) {
  if (!rec.attachElement || rec.attachedParentId == UINT32_MAX) return;
  muxc::Canvas prevCanvas{ nullptr };
  if (rec.attachedParentId == 0) {
    prevCanvas = rootHostCanvas_;
  } else if (auto* p = findRecord(rec.attachedParentId)) {
    prevCanvas = p->childCanvas;
  }
  if (prevCanvas) {
    try {
      uint32_t idx = 0;
      if (prevCanvas.Children().IndexOf(rec.attachElement, idx)) {
        prevCanvas.Children().RemoveAt(idx);
      }
    } catch (const winrt::hresult_error& e) {
      logWinUIException("detachElementFromCurrentParent", e);
    } catch (const std::exception& e) {
      logWinUIStdException("detachElementFromCurrentParent", e);
    }
  }
  rec.attachedParentId = UINT32_MAX;
}

void NsWinUIPlatformBackend::applyFrame(
  uint32_t nodeId,
  float x,
  float y,
  float w,
  float h,
  bool clipped
) {
  auto* rec = findRecord(nodeId);
  if (!rec || !rec->attachElement) return;

  float fw = std::max(0.0f, w);
  float fh = std::max(0.0f, h);
  rec->frameW = fw;
  rec->frameH = fh;

  try {
    if (rec->kind == NodeKind::ActivityIndicator && fw > 0.0f && fh > 0.0f) {
      float side = std::min(fw, fh);
      float ox = x + (fw - side) * 0.5f;
      float oy = y + (fh - side) * 0.5f;
      muxc::Canvas::SetLeft(rec->attachElement, static_cast<double>(ox));
      muxc::Canvas::SetTop(rec->attachElement, static_cast<double>(oy));
      rec->attachElement.Width(static_cast<double>(side));
      rec->attachElement.Height(static_cast<double>(side));
    } else {
      muxc::Canvas::SetLeft(rec->attachElement, static_cast<double>(x));
      muxc::Canvas::SetTop(rec->attachElement, static_cast<double>(y));
      rec->attachElement.Width(static_cast<double>(fw));
      rec->attachElement.Height(static_cast<double>(fh));
    }

    if (rec->childCanvas && rec->kind == NodeKind::Container) {
      rec->childCanvas.Width(static_cast<double>(fw));
      rec->childCanvas.Height(static_cast<double>(fh));
    }

    if (rec->kind == NodeKind::Scroll) {
      rec->viewportWidth = fw;
      rec->viewportHeight = fh;
      if (rec->childCanvas) {
        rec->childCanvas.Width(static_cast<double>(std::max(fw, rec->contentWidth)));
        rec->childCanvas.Height(static_cast<double>(std::max(fh, rec->contentHeight)));
      }
    }

    if (clipped && fw > 0.0f && fh > 0.0f) {
      muxm::RectangleGeometry clipGeo;
      clipGeo.Rect({ 0.0f, 0.0f, fw, fh });
      rec->attachElement.Clip(clipGeo);
    } else {
      rec->attachElement.Clip(nullptr);
    }

    // Resolve percentage border-radius once frame size is known
    if (rec->hasCornerRadius &&
        (rec->cornerRadiusIsPct[0] || rec->cornerRadiusIsPct[1] ||
         rec->cornerRadiusIsPct[2] || rec->cornerRadiusIsPct[3])) {
      applyResolvedCornerRadius(*rec);
    }
    if (rec->dashedBorderRect) {
      rec->dashedBorderRect.Width(static_cast<double>(fw));
      rec->dashedBorderRect.Height(static_cast<double>(fh));
    }
    if (rec->shadowVisual) {
      rec->shadowVisual.Size({ fw, fh });
    }

    if (rec->isDynamicPlugin && rec->plugin) {
      rec->plugin->onFrameApplied(nodeId, rec->pluginHandle, fw, fh);
    }
  } catch (const winrt::hresult_error& e) {
    logWinUIException("applyFrame", e);
  } catch (const std::exception& e) {
    logWinUIStdException("applyFrame", e);
  }
}

void NsWinUIPlatformBackend::setInputSecure(WinUIViewRecord& rec, bool secure) {
  if (rec.secure == secure || rec.kind != NodeKind::Input) return;
  rec.secure = secure;

  uint32_t savedParent = rec.attachedParentId;
  double left = 0.0, top = 0.0;
  try {
    left = muxc::Canvas::GetLeft(rec.attachElement);
    top = muxc::Canvas::GetTop(rec.attachElement);
  } catch (const winrt::hresult_error& e) {
    logWinUIException("setInputSecure", e);
  } catch (const std::exception& e) {
    logWinUIStdException("setInputSecure", e);
  }

  revokeControlEvents(rec);
  detachElementFromCurrentParent(rec);

  if (secure) {
    muxc::PasswordBox pb;
    pb.FontFamily(muxm::FontFamily(rec.fontFamily.empty() ? L"Segoe UI" : winuiUtf8ToWide(rec.fontFamily)));
    pb.FontSize(rec.fontSize);
    pb.PlaceholderText(winuiUtf8ToHstring(rec.hint));
    pb.Password(winuiUtf8ToHstring(rec.text));
    if (rec.maxLength > 0) pb.MaxLength(rec.maxLength);
    pb.IsEnabled(rec.editable);
    pb.RequestedTheme(darkMode_ ? mux::ElementTheme::Dark : mux::ElementTheme::Light);
    rec.attachElement = pb;
    rec.primaryElement = pb;
    wirePasswordBoxEvents(rec, pb);
  } else {
    muxc::TextBox tb;
    tb.FontFamily(muxm::FontFamily(rec.fontFamily.empty() ? L"Segoe UI" : winuiUtf8ToWide(rec.fontFamily)));
    tb.FontSize(rec.fontSize);
    tb.PlaceholderText(winuiUtf8ToHstring(rec.hint));
    tb.Text(winuiUtf8ToHstring(rec.text));
    if (rec.maxLength > 0) tb.MaxLength(rec.maxLength);
    tb.IsReadOnly(!rec.editable);
    if (rec.multiline) {
      tb.AcceptsReturn(true);
      tb.TextWrapping(mux::TextWrapping::Wrap);
    }
    tb.RequestedTheme(darkMode_ ? mux::ElementTheme::Dark : mux::ElementTheme::Light);
    rec.attachElement = tb;
    rec.primaryElement = tb;
    wireTextBoxEvents(rec, tb);
  }

  if (rec.frameW > 0.0f) rec.attachElement.Width(rec.frameW);
  if (rec.frameH > 0.0f) rec.attachElement.Height(rec.frameH);
  muxc::Canvas::SetLeft(rec.attachElement, left);
  muxc::Canvas::SetTop(rec.attachElement, top);
  if (savedParent != UINT32_MAX) {
    attachChild(savedParent, rec.nodeId, -1);
  }
}

void NsWinUIPlatformBackend::applyDecodedImageToNode(
  uint32_t nodeId,
  const std::string& expectedSrc,
  const std::shared_ptr<const DecodedImagePixels>& decoded
) {
  if (!decoded || decoded->bgra.empty()) return;
  auto* rec = findRecord(nodeId);
  if (!rec || rec->kind != NodeKind::Image || rec->imageSrc != expectedSrc) return;
  auto img = rec->primaryElement.try_as<muxc::Image>();
  if (!img) return;
  try {
    auto wb = createWriteableBitmapFromPixels(*decoded);
    img.Source(wb);
    rec->imageNaturalW = static_cast<float>(decoded->width);
    rec->imageNaturalH = static_cast<float>(decoded->height);
    if (engine_) engine_->markNodeDirty(nodeId);
  } catch (const winrt::hresult_error& e) {
    logWinUIException("applyDecodedImageToNode", e);
  } catch (const std::exception& e) {
    logWinUIStdException("applyDecodedImageToNode", e);
  }
}

void NsWinUIPlatformBackend::applyDecodedBgImageToNode(
  uint32_t nodeId,
  const std::string& expectedUrl,
  const std::shared_ptr<const DecodedImagePixels>& decoded
) {
  if (!decoded || decoded->bgra.empty()) return;
  auto* rec = findRecord(nodeId);
  if (!rec || rec->bgImageUrl != expectedUrl) return;
  try {
    auto wb = createWriteableBitmapFromPixels(*decoded);
    muxm::ImageBrush ib;
    ib.ImageSource(wb);
    ib.Stretch(muxm::Stretch::UniformToFill);
    rec->hasGradient = true;
    applyBackgroundBrush(*rec, ib);
  } catch (const winrt::hresult_error& e) {
    logWinUIException("applyDecodedBgImageToNode", e);
  } catch (const std::exception& e) {
    logWinUIStdException("applyDecodedBgImageToNode", e);
  }
}

void NsWinUIPlatformBackend::loadImageSource(WinUIViewRecord& rec, const std::string& src) {
  auto img = rec.primaryElement.try_as<muxc::Image>();
  if (!img) return;
  if (src.empty()) {
    img.Source(nullptr);
    rec.imageNaturalW = 0.0f;
    rec.imageNaturalH = 0.0f;
    return;
  }

  auto cached = WinUIImageCache::instance().get(src);
  if (cached) {
    applyDecodedImageToNode(rec.nodeId, src, cached);
    return;
  }

  if (src.rfind("http://", 0) == 0 || src.rfind("https://", 0) == 0) {
    auto& rt = winuiRuntimeSingleton();
    auto dq = rt.dqController ? rt.dqController.DispatcherQueue() : mud::DispatcherQueue{ nullptr };
    if (!dq) return;
    auto alive = alive_;
    uint32_t nodeId = rec.nodeId;
    std::string url = src;
    std::thread([this, alive, dq, nodeId, url = std::move(url)]() {
      std::vector<uint8_t> raw;
      if (!fetchHttpImageBytes(url, raw)) return;

      HRESULT hrCom = CoInitializeEx(nullptr, COINIT_MULTITHREADED);
      ComPtr<IWICImagingFactory> threadWic;
      std::shared_ptr<DecodedImagePixels> decoded;
      if (SUCCEEDED(CoCreateInstance(
            CLSID_WICImagingFactory, nullptr, CLSCTX_INPROC_SERVER, IID_PPV_ARGS(&threadWic))) &&
          threadWic) {
        auto px = std::make_shared<DecodedImagePixels>();
        if (decodeImageBytesWithWic(threadWic.Get(), raw.data(), raw.size(), *px)) {
          decoded = std::move(px);
        }
      }
      threadWic.Reset();
      if (SUCCEEDED(hrCom)) CoUninitialize();
      if (!decoded) return;

      WinUIImageCache::instance().put(url, decoded);
      if (!alive->load(std::memory_order_acquire)) return;
      dq.TryEnqueue([this, alive, nodeId, url, decoded]() {
        if (!alive->load(std::memory_order_acquire)) return;
        applyDecodedImageToNode(nodeId, url, decoded);
      });
    }).detach();
    return;
  }

  auto& rt = winuiRuntimeSingleton();
  auto decoded = std::make_shared<DecodedImagePixels>();
  if (decodeImageWithWic(rt.wicFactory.Get(), src, *decoded)) {
    if (decoded->width <= kMaxImageDimension && decoded->height <= kMaxImageDimension) {
      WinUIImageCache::instance().put(src, decoded);
      applyDecodedImageToNode(rec.nodeId, src, decoded);
    }
  }
}

void NsWinUIPlatformBackend::loadBackgroundImageUrl(WinUIViewRecord& rec, const std::string& url) {
  rec.bgImageUrl = url;
  if (url.empty()) return;

  auto cached = WinUIImageCache::instance().get(url);
  if (cached) {
    applyDecodedBgImageToNode(rec.nodeId, url, cached);
    return;
  }

  if (url.rfind("http://", 0) == 0 || url.rfind("https://", 0) == 0) {
    auto& rt = winuiRuntimeSingleton();
    auto dq = rt.dqController ? rt.dqController.DispatcherQueue() : mud::DispatcherQueue{ nullptr };
    if (!dq) return;
    auto alive = alive_;
    uint32_t nodeId = rec.nodeId;
    std::thread([this, alive, dq, nodeId, url]() {
      std::vector<uint8_t> raw;
      if (!fetchHttpImageBytes(url, raw)) return;

      HRESULT hrCom = CoInitializeEx(nullptr, COINIT_MULTITHREADED);
      ComPtr<IWICImagingFactory> threadWic;
      std::shared_ptr<DecodedImagePixels> decoded;
      if (SUCCEEDED(CoCreateInstance(
            CLSID_WICImagingFactory, nullptr, CLSCTX_INPROC_SERVER, IID_PPV_ARGS(&threadWic))) &&
          threadWic) {
        auto px = std::make_shared<DecodedImagePixels>();
        if (decodeImageBytesWithWic(threadWic.Get(), raw.data(), raw.size(), *px)) {
          decoded = std::move(px);
        }
      }
      threadWic.Reset();
      if (SUCCEEDED(hrCom)) CoUninitialize();
      if (!decoded) return;

      WinUIImageCache::instance().put(url, decoded);
      if (!alive->load(std::memory_order_acquire)) return;
      dq.TryEnqueue([this, alive, nodeId, url, decoded]() {
        if (!alive->load(std::memory_order_acquire)) return;
        applyDecodedBgImageToNode(nodeId, url, decoded);
      });
    }).detach();
    return;
  }

  auto& rt = winuiRuntimeSingleton();
  auto decoded = std::make_shared<DecodedImagePixels>();
  if (decodeImageWithWic(rt.wicFactory.Get(), url, *decoded)) {
    WinUIImageCache::instance().put(url, decoded);
    applyDecodedBgImageToNode(rec.nodeId, url, decoded);
  }
}

} // namespace ns::desktop
