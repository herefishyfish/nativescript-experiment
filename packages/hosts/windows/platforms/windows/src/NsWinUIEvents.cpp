#include "NsWinUIBackendInternal.h"

#include <algorithm>
#include <chrono>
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
// 0xA8 Gesture Recognizer Wiring & Synthetic Pointer/Gesture Simulation
// --------------------------------------------------------------------------

void NsWinUIPlatformBackend::setGestureMask(
  uint32_t nodeId,
  uint32_t mask,
  uint32_t swipeDirectionMask
) {
  auto* rec = findRecord(nodeId);
  if (!rec || !rec->attachElement) return;
  rec->gestureMask = mask;
  rec->swipeDirectionMask = swipeDirectionMask != 0u ? swipeDirectionMask : SWIPE_DIR_ALL;

  try {
    if (mask != 0u && rec->boxBorder && !rec->hasBgColor && !rec->hasGradient) {
      rec->boxBorder.Background(makeSolidBrush(0x00000000u));
    }

    auto& el = rec->attachElement;
    // DoubleTap
    if ((mask & GESTURE_MASK_DOUBLE_TAP) != 0u) {
      el.IsDoubleTapEnabled(true);
      if (!rec->doubleTappedToken.value) {
        rec->doubleTappedToken = el.DoubleTapped(
          [this, nodeId](winrt::Windows::Foundation::IInspectable const&, muxi::DoubleTappedRoutedEventArgs const& args) {
            auto* r = findRecord(nodeId);
            if (!r || r->pointerEventsNone || (r->gestureMask & GESTURE_MASK_DOUBLE_TAP) == 0u || !engine_) return;
            auto pt = args.GetPosition(rootHostCanvas_);
            engine_->onNativeGesture(nodeId, GESTURE_DOUBLE_TAP, GESTURE_STATE_ENDED, pt.X, pt.Y);
            args.Handled(true);
          }
        );
      }
    } else if (rec->doubleTappedToken.value) {
      el.DoubleTapped(rec->doubleTappedToken);
      rec->doubleTappedToken = {};
    }

    // LongPress (Holding)
    if ((mask & GESTURE_MASK_LONG_PRESS) != 0u) {
      el.IsHoldingEnabled(true);
      if (!rec->holdingToken.value) {
        rec->holdingToken = el.Holding(
          [this, nodeId](winrt::Windows::Foundation::IInspectable const&, muxi::HoldingRoutedEventArgs const& args) {
            auto* r = findRecord(nodeId);
            if (!r || r->pointerEventsNone || (r->gestureMask & GESTURE_MASK_LONG_PRESS) == 0u || !engine_) return;
            if (args.HoldingState() == winrt::Microsoft::UI::Input::HoldingState::Started) {
              auto pt = args.GetPosition(rootHostCanvas_);
              engine_->onNativeGesture(nodeId, GESTURE_LONG_PRESS, GESTURE_STATE_ENDED, pt.X, pt.Y);
              args.Handled(true);
            }
          }
        );
      }
    } else if (rec->holdingToken.value) {
      el.Holding(rec->holdingToken);
      rec->holdingToken = {};
    }

    // Pan / Swipe / Pinch / Rotation via WinUI Manipulation events
    const uint32_t manipBits = GESTURE_MASK_PAN | GESTURE_MASK_SWIPE | GESTURE_MASK_PINCH | GESTURE_MASK_ROTATION;
    if ((mask & manipBits) != 0u) {
      muxi::ManipulationModes mode = muxi::ManipulationModes::None;
      if ((mask & (GESTURE_MASK_PAN | GESTURE_MASK_SWIPE)) != 0u) {
        mode = mode | muxi::ManipulationModes::TranslateX | muxi::ManipulationModes::TranslateY;
      }
      if ((mask & GESTURE_MASK_PINCH) != 0u) {
        mode = mode | muxi::ManipulationModes::Scale;
      }
      if ((mask & GESTURE_MASK_ROTATION) != 0u) {
        mode = mode | muxi::ManipulationModes::Rotate;
      }
      el.ManipulationMode(mode);

      if (!rec->manipulationStartedToken.value) {
        rec->manipulationStartedToken = el.ManipulationStarted(
          [this, nodeId](winrt::Windows::Foundation::IInspectable const&, muxi::ManipulationStartedRoutedEventArgs const& args) {
            auto* r = findRecord(nodeId);
            if (!r || r->pointerEventsNone || !engine_) return;
            auto pt = args.Position();
            if ((r->gestureMask & GESTURE_MASK_PAN) != 0u) {
              engine_->onNativeGesture(nodeId, GESTURE_PAN, GESTURE_STATE_BEGAN, pt.X, pt.Y, 0.0f, 0.0f);
            }
            if ((r->gestureMask & GESTURE_MASK_PINCH) != 0u) {
              engine_->onNativeGesture(nodeId, GESTURE_PINCH, GESTURE_STATE_BEGAN, pt.X, pt.Y, 0.0f, 0.0f, 1.0f);
            }
            if ((r->gestureMask & GESTURE_MASK_ROTATION) != 0u) {
              engine_->onNativeGesture(nodeId, GESTURE_ROTATION, GESTURE_STATE_BEGAN, pt.X, pt.Y, 0.0f, 0.0f, 1.0f, 0.0f);
            }
          }
        );
        rec->manipulationDeltaToken = el.ManipulationDelta(
          [this, nodeId](winrt::Windows::Foundation::IInspectable const&, muxi::ManipulationDeltaRoutedEventArgs const& args) {
            auto* r = findRecord(nodeId);
            if (!r || r->pointerEventsNone || !engine_) return;
            auto pt = args.Position();
            auto cum = args.Cumulative();
            if ((r->gestureMask & GESTURE_MASK_PAN) != 0u) {
              engine_->onNativeGesture(nodeId, GESTURE_PAN, GESTURE_STATE_CHANGED, pt.X, pt.Y, cum.Translation.X, cum.Translation.Y);
            }
            if ((r->gestureMask & GESTURE_MASK_PINCH) != 0u && std::fabs(cum.Scale - 1.0f) > 0.001f) {
              engine_->onNativeGesture(nodeId, GESTURE_PINCH, GESTURE_STATE_CHANGED, pt.X, pt.Y, 0.0f, 0.0f, cum.Scale);
            }
            if ((r->gestureMask & GESTURE_MASK_ROTATION) != 0u && std::fabs(cum.Rotation) > 0.01f) {
              engine_->onNativeGesture(nodeId, GESTURE_ROTATION, GESTURE_STATE_CHANGED, pt.X, pt.Y, 0.0f, 0.0f, 1.0f, cum.Rotation);
            }
          }
        );
        rec->manipulationCompletedToken = el.ManipulationCompleted(
          [this, nodeId](winrt::Windows::Foundation::IInspectable const&, muxi::ManipulationCompletedRoutedEventArgs const& args) {
            auto* r = findRecord(nodeId);
            if (!r || r->pointerEventsNone || !engine_) return;
            auto pt = args.Position();
            auto cum = args.Cumulative();
            if ((r->gestureMask & GESTURE_MASK_PAN) != 0u) {
              engine_->onNativeGesture(nodeId, GESTURE_PAN, GESTURE_STATE_ENDED, pt.X, pt.Y, cum.Translation.X, cum.Translation.Y);
            }
            if ((r->gestureMask & GESTURE_MASK_SWIPE) != 0u) {
              const float dx = cum.Translation.X;
              const float dy = cum.Translation.Y;
              uint32_t dir = 0u;
              if (std::fabs(dx) >= std::fabs(dy) && std::fabs(dx) >= 30.0f) {
                dir = dx > 0.0f ? SWIPE_DIR_RIGHT : SWIPE_DIR_LEFT;
              } else if (std::fabs(dy) >= 30.0f) {
                dir = dy > 0.0f ? SWIPE_DIR_DOWN : SWIPE_DIR_UP;
              }
              if (dir != 0u && (r->swipeDirectionMask & dir) != 0u) {
                engine_->onNativeGesture(nodeId, GESTURE_SWIPE, GESTURE_STATE_ENDED, pt.X, pt.Y, dx, dy, 1.0f, 0.0f, dir);
              }
            }
          }
        );
      }
    } else if (rec->manipulationStartedToken.value) {
      el.ManipulationMode(muxi::ManipulationModes::System);
      el.ManipulationStarted(rec->manipulationStartedToken);
      el.ManipulationDelta(rec->manipulationDeltaToken);
      el.ManipulationCompleted(rec->manipulationCompletedToken);
      rec->manipulationStartedToken = {};
      rec->manipulationDeltaToken = {};
      rec->manipulationCompletedToken = {};
    }
  } catch (const winrt::hresult_error& e) {
    logWinUIException("setGestureMask", e);
  } catch (const std::exception& e) {
    logWinUIStdException("setGestureMask", e);
  }
}

void NsWinUIPlatformBackend::simulatePointer(
  NsPointerPhase phase,
  float x,
  float y,
  uint32_t /*pointerId*/
) {
  if (!engine_) return;
  switch (phase) {
    case NsPointerPhase::Down: {
      synthPointerDown_ = true;
      synthPanActive_ = false;
      synthStartX_ = synthLastX_ = x;
      synthStartY_ = synthLastY_ = y;
      synthPointerNodeId_ = findGestureViewAt(x, y, 0xffffffffu);
      if (synthPointerNodeId_ == 0) {
        synthPointerNodeId_ = findInteractiveViewAt(x, y);
      }
      break;
    }

    case NsPointerPhase::Move: {
      if (!synthPointerDown_) {
        simulateMove(x, y);
        return;
      }
      const float dx = x - synthStartX_;
      const float dy = y - synthStartY_;
      const float stepDx = x - synthLastX_;
      const float stepDy = y - synthLastY_;
      synthLastX_ = x;
      synthLastY_ = y;

      uint32_t panNode = (synthPointerNodeId_ != 0)
        ? synthPointerNodeId_
        : findGestureViewAt(synthStartX_, synthStartY_, GESTURE_MASK_PAN);
      auto* rec = findRecord(panNode);
      if (rec && (rec->gestureMask & GESTURE_MASK_PAN) != 0u) {
        if (!synthPanActive_ && std::hypot(dx, dy) >= 4.0f) {
          synthPanActive_ = true;
          engine_->onNativeGesture(panNode, GESTURE_PAN, GESTURE_STATE_BEGAN, x, y, dx, dy);
        } else if (synthPanActive_) {
          engine_->onNativeGesture(panNode, GESTURE_PAN, GESTURE_STATE_CHANGED, x, y, dx, dy);
        }
      } else {
        uint32_t svId = findScrollViewAt(synthStartX_, synthStartY_);
        if (svId != 0 && (std::fabs(stepDx) > 0.1f || std::fabs(stepDy) > 0.1f)) {
          simulateScroll(synthStartX_, synthStartY_, stepDy, stepDx);
        }
      }
      break;
    }

    case NsPointerPhase::Up:
    case NsPointerPhase::Cancel: {
      if (!synthPointerDown_) return;
      const bool cancelled = (phase == NsPointerPhase::Cancel);
      const float dx = x - synthStartX_;
      const float dy = y - synthStartY_;
      const uint32_t targetId = synthPointerNodeId_;
      const bool wasPan = synthPanActive_;
      synthPointerDown_ = false;
      synthPanActive_ = false;
      synthPointerNodeId_ = 0;

      auto* rec = findRecord(targetId);
      if (wasPan && rec && (rec->gestureMask & GESTURE_MASK_PAN) != 0u) {
        engine_->onNativeGesture(
          targetId, GESTURE_PAN,
          cancelled ? GESTURE_STATE_CANCELLED : GESTURE_STATE_ENDED,
          x, y, dx, dy
        );
        return;
      }
      if (cancelled) return;

      if (std::hypot(dx, dy) < 8.0f) {
        const auto nowMs = std::chrono::duration_cast<std::chrono::milliseconds>(
          std::chrono::steady_clock::now().time_since_epoch()
        ).count();
        if (rec && (rec->gestureMask & GESTURE_MASK_DOUBLE_TAP) != 0u &&
            synthLastTapNodeId_ == targetId && (nowMs - synthLastTapMs_) <= 350) {
          synthLastTapNodeId_ = 0;
          synthLastTapMs_ = 0;
          engine_->onNativeGesture(targetId, GESTURE_DOUBLE_TAP, GESTURE_STATE_ENDED, x, y);
          return;
        }
        synthLastTapNodeId_ = targetId;
        synthLastTapMs_ = nowMs;
        if (rec && (rec->gestureMask & GESTURE_MASK_TAP) != 0u) {
          engine_->onNativeGesture(targetId, GESTURE_TAP, GESTURE_STATE_ENDED, x, y);
        }
        simulateClick(x, y);
      }
      break;
    }
  }
}

void NsWinUIPlatformBackend::simulateDrag(
  float x1,
  float y1,
  float x2,
  float y2,
  uint32_t steps,
  uint32_t /*durationMs*/
) {
  const uint32_t n = std::max<uint32_t>(2u, std::min<uint32_t>(steps, 120u));
  simulatePointer(NsPointerPhase::Down, x1, y1, 0);
  for (uint32_t i = 1; i <= n; ++i) {
    const float t = static_cast<float>(i) / static_cast<float>(n);
    simulatePointer(NsPointerPhase::Move, x1 + (x2 - x1) * t, y1 + (y2 - y1) * t, 0);
  }
  simulatePointer(NsPointerPhase::Up, x2, y2, 0);
}

void NsWinUIPlatformBackend::simulateSwipe(
  float x1,
  float y1,
  float x2,
  float y2,
  uint32_t durationMs
) {
  if (!engine_) return;
  const float dx = x2 - x1;
  const float dy = y2 - y1;
  uint32_t dir = 0u;
  if (std::fabs(dx) >= std::fabs(dy)) {
    dir = dx >= 0.0f ? SWIPE_DIR_RIGHT : SWIPE_DIR_LEFT;
  } else {
    dir = dy >= 0.0f ? SWIPE_DIR_DOWN : SWIPE_DIR_UP;
  }
  uint32_t swipeTarget = findGestureViewAt(x1, y1, GESTURE_MASK_SWIPE);
  if (swipeTarget != 0) {
    auto* rec = findRecord(swipeTarget);
    if (rec && (rec->swipeDirectionMask & dir) != 0u) {
      engine_->onNativeGesture(swipeTarget, GESTURE_SWIPE, GESTURE_STATE_ENDED, x2, y2, dx, dy, 1.0f, 0.0f, dir);
      return;
    }
  }
  simulateDrag(x1, y1, x2, y2, 8, durationMs);
}

void NsWinUIPlatformBackend::simulateLongPress(float x, float y) {
  if (!engine_) return;
  uint32_t targetId = findGestureViewAt(x, y, GESTURE_MASK_LONG_PRESS);
  if (targetId != 0) {
    engine_->onNativeGesture(targetId, GESTURE_LONG_PRESS, GESTURE_STATE_ENDED, x, y);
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
    if (rec.attachElement) {
      if (rec.doubleTappedToken.value) { rec.attachElement.DoubleTapped(rec.doubleTappedToken); rec.doubleTappedToken = {}; }
      if (rec.holdingToken.value) { rec.attachElement.Holding(rec.holdingToken); rec.holdingToken = {}; }
      if (rec.manipulationStartedToken.value) { rec.attachElement.ManipulationStarted(rec.manipulationStartedToken); rec.manipulationStartedToken = {}; }
      if (rec.manipulationDeltaToken.value) { rec.attachElement.ManipulationDelta(rec.manipulationDeltaToken); rec.manipulationDeltaToken = {}; }
      if (rec.manipulationCompletedToken.value) { rec.attachElement.ManipulationCompleted(rec.manipulationCompletedToken); rec.manipulationCompletedToken = {}; }
      if (rec.pointerEnteredToken.value) { rec.attachElement.PointerEntered(rec.pointerEnteredToken); rec.pointerEnteredToken = {}; }
      if (rec.pointerExitedToken.value) { rec.attachElement.PointerExited(rec.pointerExitedToken); rec.pointerExitedToken = {}; }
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

uint32_t NsWinUIPlatformBackend::findGestureViewAt(float x, float y, uint32_t requiredMask) const {
  if (!engine_ || requiredMask == 0u) return 0;
  uint32_t best = 0;
  float bestArea = 1e30f;
  for (const auto& kv : views_) {
    const auto& rec = *kv.second;
    if (rec.visibility != 0 || rec.pointerEventsNone) continue;
    if ((rec.gestureMask & requiredMask) == 0u) continue;
    NsRect rc{};
    if (!engine_->computeNodeWorldRect(rec.nodeId, rc)) continue;
    if (rc.width <= 0.0f || rc.height <= 0.0f) continue;
    if (x < rc.left() || x > rc.right() || y < rc.top() || y > rc.bottom()) continue;
    float area = rc.width * rc.height;
    if (area <= bestArea) {
      bestArea = area;
      best = rec.nodeId;
    }
  }
  return best;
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
