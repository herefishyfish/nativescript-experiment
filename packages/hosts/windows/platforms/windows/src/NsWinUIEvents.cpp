#include "NsWinUIBackendInternal.h"

#include <algorithm>
#include <cmath>

namespace ns::desktop {

// --------------------------------------------------------------------------
// Introspection & Synthetic Testing Hooks
// --------------------------------------------------------------------------

std::string NsWinUIPlatformBackend::getNativeViewClass(uint32_t nodeId) const {
  auto it = views_.find(nodeId);
  if (it == views_.end() || !it->second->primaryElement) return {};
  try {
    return winuiHstringToUtf8(winrt::get_class_name(it->second->primaryElement));
  } catch (const winrt::hresult_error& e) {
    logWinUIException("getNativeViewClass", e);
    return {};
  } catch (const std::exception& e) {
    logWinUIStdException("getNativeViewClass", e);
    return {};
  }
}

NsNativeViewHandle NsWinUIPlatformBackend::getNativeViewHandle(uint32_t nodeId) const {
  auto it = views_.find(nodeId);
  if (it == views_.end() || !it->second->primaryElement) return 0;
  return reinterpret_cast<NsNativeViewHandle>(winrt::get_abi(it->second->primaryElement));
}

void NsWinUIPlatformBackend::flushPresentation() {
  try {
    if (rootHostCanvas_) {
      rootHostCanvas_.UpdateLayout();
    }
  } catch (const winrt::hresult_error& e) {
    logWinUIException("flushPresentation", e);
  } catch (const std::exception& e) {
    logWinUIStdException("flushPresentation", e);
  }
}

void NsWinUIPlatformBackend::simulateClick(float x, float y) {
  uint32_t targetId = findInteractiveViewAt(x, y);
  if (targetId == 0) return;
  auto* rec = findRecord(targetId);
  if (!rec) return;

  NsRect rc{};
  if (engine_) engine_->computeNodeWorldRect(targetId, rc);

  try {
    switch (rec->kind) {
      case NodeKind::Button:
        if (engine_) engine_->onNativeTap(targetId, x, y);
        break;

      case NodeKind::Switch:
        if (auto sw = rec->primaryElement.try_as<muxc::ToggleSwitch>()) {
          bool next = !rec->checked;
          rec->checked = next;
          rec->suppressEvents = true;
          sw.IsOn(next);
          rec->suppressEvents = false;
          if (engine_) {
            engine_->onNativeCheckedChange(targetId, next);
            engine_->onNativeTap(targetId, x, y);
          }
        }
        break;

      case NodeKind::Slider:
        if (auto sl = rec->primaryElement.try_as<muxc::Slider>()) {
          float frac = rc.width > 1.0f ? winuiClamp01((x - rc.left()) / rc.width) : 0.5f;
          float nextVal = rec->minValue + frac * (rec->maxValue - rec->minValue);
          rec->value = nextVal;
          rec->suppressEvents = true;
          sl.Value(static_cast<double>(nextVal));
          rec->suppressEvents = false;
          if (engine_) engine_->onNativeValueChange(targetId, nextVal);
        }
        break;

      case NodeKind::Input:
        focusedNodeId_ = targetId;
        if (auto ctrl = rec->primaryElement.try_as<muxc::Control>()) {
          ctrl.Focus(mux::FocusState::Programmatic);
        }
        if (engine_) {
          engine_->onNativeFocus(targetId);
          engine_->onNativeTap(targetId, x, y);
        }
        break;

      case NodeKind::Dynamic:
        if (rec->plugin) {
          rec->plugin->onSimulateClick(targetId, rec->pluginHandle, x - rc.left(), y - rc.top());
        }
        break;

      default:
        if (rec->tapEnabled && engine_) {
          engine_->onNativeTap(targetId, x, y);
        }
        break;
    }
  } catch (const winrt::hresult_error& e) {
    rec->suppressEvents = false;
    logWinUIException("simulateClick", e);
  } catch (const std::exception& e) {
    rec->suppressEvents = false;
    logWinUIStdException("simulateClick", e);
  }
}

void NsWinUIPlatformBackend::simulateMove(float x, float y) {
  uint32_t targetId = findInteractiveViewAt(x, y);
  if (targetId != 0 && engine_) {
    engine_->onNativeHover(targetId, x, y);
  }
}

void NsWinUIPlatformBackend::simulateScroll(float x, float y, float deltaY, float deltaX) {
  uint32_t svId = findScrollViewAt(x, y);
  if (svId == 0) return;
  auto* rec = findRecord(svId);
  if (!rec) return;

  float maxX = std::max(0.0f, rec->contentWidth - rec->viewportWidth);
  float maxY = std::max(0.0f, rec->contentHeight - rec->viewportHeight);
  float prevX = rec->scrollX;
  float prevY = rec->scrollY;
  // Wheel delta < 0 scrolls down (increases scrollY)
  rec->scrollX = std::clamp(rec->scrollX - deltaX, 0.0f, maxX);
  rec->scrollY = std::clamp(rec->scrollY - deltaY, 0.0f, maxY);

  try {
    if (auto sv = rec->primaryElement.try_as<muxc::ScrollViewer>()) {
      rec->suppressEvents = true;
      sv.ChangeView(static_cast<double>(rec->scrollX), static_cast<double>(rec->scrollY), nullptr, true);
      rec->suppressEvents = false;
    }
  } catch (const winrt::hresult_error& e) {
    rec->suppressEvents = false;
    logWinUIException("simulateScroll", e);
  } catch (const std::exception& e) {
    rec->suppressEvents = false;
    logWinUIStdException("simulateScroll", e);
  }

  if (std::fabs(rec->scrollX - prevX) > 0.01f || std::fabs(rec->scrollY - prevY) > 0.01f) {
    if (engine_) engine_->onNativeScroll(svId, rec->scrollX, rec->scrollY);
  }
}

void NsWinUIPlatformBackend::simulateText(const std::string& utf8Text) {
  if (focusedNodeId_ == 0 || utf8Text.empty()) return;
  auto* rec = findRecord(focusedNodeId_);
  if (!rec || rec->kind != NodeKind::Input || !rec->editable) return;

  std::string next = rec->text + utf8Text;
  if (rec->maxLength > 0 && static_cast<int>(next.size()) > rec->maxLength) {
    next.resize(static_cast<size_t>(rec->maxLength));
  }
  rec->text = next;
  try {
    rec->suppressEvents = true;
    if (auto tb = rec->primaryElement.try_as<muxc::TextBox>()) {
      tb.Text(winuiUtf8ToHstring(next));
    } else if (auto pb = rec->primaryElement.try_as<muxc::PasswordBox>()) {
      pb.Password(winuiUtf8ToHstring(next));
    }
    rec->suppressEvents = false;
  } catch (const winrt::hresult_error& e) {
    rec->suppressEvents = false;
    logWinUIException("simulateText", e);
  } catch (const std::exception& e) {
    rec->suppressEvents = false;
    logWinUIStdException("simulateText", e);
  }
  if (engine_) engine_->onNativeTextChange(rec->nodeId, rec->text);
}

void NsWinUIPlatformBackend::simulateKey(uint32_t keyCode) {
  if (focusedNodeId_ == 0) return;
  auto* rec = findRecord(focusedNodeId_);
  if (!rec || rec->kind != NodeKind::Input || !rec->editable) return;

  if (keyCode == VK_BACK && !rec->text.empty()) {
    // Remove last UTF-8 codepoint
    size_t pos = rec->text.size() - 1;
    while (pos > 0 && (static_cast<unsigned char>(rec->text[pos]) & 0xc0u) == 0x80u) {
      --pos;
    }
    rec->text.erase(pos);
    try {
      rec->suppressEvents = true;
      if (auto tb = rec->primaryElement.try_as<muxc::TextBox>()) {
        tb.Text(winuiUtf8ToHstring(rec->text));
      } else if (auto pb = rec->primaryElement.try_as<muxc::PasswordBox>()) {
        pb.Password(winuiUtf8ToHstring(rec->text));
      }
      rec->suppressEvents = false;
    } catch (const winrt::hresult_error& e) {
      rec->suppressEvents = false;
      logWinUIException("simulateKey", e);
    } catch (const std::exception& e) {
      rec->suppressEvents = false;
      logWinUIStdException("simulateKey", e);
    }
    if (engine_) engine_->onNativeTextChange(rec->nodeId, rec->text);
  }
}

// --------------------------------------------------------------------------
// Control Event Wiring & Hit-Test Picking
// --------------------------------------------------------------------------

void NsWinUIPlatformBackend::wireTextBoxEvents(WinUIViewRecord& rec, muxc::TextBox const& tb) {
  uint32_t nid = rec.nodeId;
  rec.textChangedToken = tb.TextChanged(
    [this, nid](winrt::Windows::Foundation::IInspectable const&, muxc::TextChangedEventArgs const&) {
      auto* r = findRecord(nid);
      if (!r || r->suppressEvents) return;
      if (auto box = r->primaryElement.try_as<muxc::TextBox>()) {
        std::string utf8 = winuiHstringToUtf8(box.Text());
        if (utf8 != r->text) {
          r->text = utf8;
          if (engine_) engine_->onNativeTextChange(nid, utf8);
        }
      }
    }
  );
  rec.gotFocusToken = tb.GotFocus(
    [this, nid](winrt::Windows::Foundation::IInspectable const&, mux::RoutedEventArgs const&) {
      focusedNodeId_ = nid;
      if (engine_) engine_->onNativeFocus(nid);
    }
  );
  rec.lostFocusToken = tb.LostFocus(
    [this, nid](winrt::Windows::Foundation::IInspectable const&, mux::RoutedEventArgs const&) {
      if (focusedNodeId_ == nid) focusedNodeId_ = 0;
      if (engine_) engine_->onNativeBlur(nid);
    }
  );
}

void NsWinUIPlatformBackend::wirePasswordBoxEvents(WinUIViewRecord& rec, muxc::PasswordBox const& pb) {
  uint32_t nid = rec.nodeId;
  rec.passwordChangedToken = pb.PasswordChanged(
    [this, nid](winrt::Windows::Foundation::IInspectable const&, mux::RoutedEventArgs const&) {
      auto* r = findRecord(nid);
      if (!r || r->suppressEvents) return;
      if (auto box = r->primaryElement.try_as<muxc::PasswordBox>()) {
        std::string utf8 = winuiHstringToUtf8(box.Password());
        if (utf8 != r->text) {
          r->text = utf8;
          if (engine_) engine_->onNativeTextChange(nid, utf8);
        }
      }
    }
  );
  rec.gotFocusToken = pb.GotFocus(
    [this, nid](winrt::Windows::Foundation::IInspectable const&, mux::RoutedEventArgs const&) {
      focusedNodeId_ = nid;
      if (engine_) engine_->onNativeFocus(nid);
    }
  );
  rec.lostFocusToken = pb.LostFocus(
    [this, nid](winrt::Windows::Foundation::IInspectable const&, mux::RoutedEventArgs const&) {
      if (focusedNodeId_ == nid) focusedNodeId_ = 0;
      if (engine_) engine_->onNativeBlur(nid);
    }
  );
}

void NsWinUIPlatformBackend::revokeControlEvents(WinUIViewRecord& rec) {
  try {
    if (rec.clickToken.value) {
      if (auto b = rec.primaryElement.try_as<muxc::Button>()) b.Click(rec.clickToken);
      rec.clickToken = {};
    }
    if (rec.toggledToken.value) {
      if (auto s = rec.primaryElement.try_as<muxc::ToggleSwitch>()) s.Toggled(rec.toggledToken);
      rec.toggledToken = {};
    }
    if (rec.valueChangedToken.value) {
      if (auto sl = rec.primaryElement.try_as<muxc::Slider>()) sl.ValueChanged(rec.valueChangedToken);
      rec.valueChangedToken = {};
    }
    if (rec.textChangedToken.value) {
      if (auto tb = rec.primaryElement.try_as<muxc::TextBox>()) tb.TextChanged(rec.textChangedToken);
      rec.textChangedToken = {};
    }
    if (rec.passwordChangedToken.value) {
      if (auto pb = rec.primaryElement.try_as<muxc::PasswordBox>()) pb.PasswordChanged(rec.passwordChangedToken);
      rec.passwordChangedToken = {};
    }
    if (rec.gotFocusToken.value) {
      if (rec.primaryElement) rec.primaryElement.GotFocus(rec.gotFocusToken);
      rec.gotFocusToken = {};
    }
    if (rec.lostFocusToken.value) {
      if (rec.primaryElement) rec.primaryElement.LostFocus(rec.lostFocusToken);
      rec.lostFocusToken = {};
    }
    if (rec.viewChangedToken.value) {
      if (auto sv = rec.primaryElement.try_as<muxc::ScrollViewer>()) sv.ViewChanged(rec.viewChangedToken);
      rec.viewChangedToken = {};
    }
    if (rec.pointerReleasedToken.value) {
      if (rec.boxBorder) rec.boxBorder.PointerReleased(rec.pointerReleasedToken);
      rec.pointerReleasedToken = {};
    }
  } catch (const winrt::hresult_error& e) {
    logWinUIException("revokeControlEvents", e);
  } catch (const std::exception& e) {
    logWinUIStdException("revokeControlEvents", e);
  }
}

uint32_t NsWinUIPlatformBackend::findInteractiveViewAt(float x, float y) const {
  if (!engine_) return 0;
  uint32_t bestLeaf = 0;
  float bestLeafArea = 1e30f;
  uint32_t bestContainer = 0;
  float bestContArea = 1e30f;

  for (const auto& kv : views_) {
    const auto& rec = *kv.second;
    if (rec.visibility != 0 || rec.pointerEventsNone) continue;
    NsRect rc{};
    if (!engine_->computeNodeWorldRect(rec.nodeId, rc)) continue;
    if (rc.width <= 0.0f || rc.height <= 0.0f) continue;
    if (x < rc.left() || x > rc.right() || y < rc.top() || y > rc.bottom()) continue;

    float area = rc.width * rc.height;
    if (rec.kind == NodeKind::Button || rec.kind == NodeKind::Switch ||
        rec.kind == NodeKind::Slider || rec.kind == NodeKind::Input ||
        rec.kind == NodeKind::Dynamic) {
      if (area <= bestLeafArea) {
        bestLeafArea = area;
        bestLeaf = rec.nodeId;
      }
    } else if (rec.tapEnabled) {
      if (area <= bestContArea) {
        bestContArea = area;
        bestContainer = rec.nodeId;
      }
    }
  }
  return bestLeaf != 0 ? bestLeaf : bestContainer;
}

uint32_t NsWinUIPlatformBackend::findScrollViewAt(float x, float y) const {
  if (!engine_) return 0;
  uint32_t best = 0;
  float bestArea = 1e30f;
  for (const auto& kv : views_) {
    const auto& rec = *kv.second;
    if (rec.kind != NodeKind::Scroll || rec.visibility != 0) continue;
    NsRect rc{};
    if (!engine_->computeNodeWorldRect(rec.nodeId, rc)) continue;
    if (x >= rc.left() && x <= rc.right() && y >= rc.top() && y <= rc.bottom()) {
      float area = rc.width * rc.height;
      if (area <= bestArea) {
        bestArea = area;
        best = rec.nodeId;
      }
    }
  }
  return best;
}

} // namespace ns::desktop
