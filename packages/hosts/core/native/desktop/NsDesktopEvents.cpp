#include "NsDesktopEngine.h"

#include <algorithm>
#include <cmath>

namespace ns::desktop {

namespace {

float clamp01(float v) {
  return v < 0.0f ? 0.0f : (v > 1.0f ? 1.0f : v);
}

} // namespace

/* ============================================================================
 * Native Animation Host Bridge (NSA1)
 * ============================================================================ */

bool NsDesktopEngine::tickAnimations() {
  const bool updated = animEngine_.tickNow();
  if (backend_) {
    backend_->setAnimationTickActive(animEngine_.hasRunnable());
  }
  if (updated) {
    dirty_ = true;
  }
  return updated;
}

bool NsDesktopEngine::hasAnimNode(uint32_t nodeId) const {
  return nodes_.find(nodeId) != nodes_.end();
}

float NsDesktopEngine::readAnimScalar(uint32_t nodeId, uint32_t propId) const {
  auto it = nodes_.find(nodeId);
  if (it == nodes_.end()) return 0.0f;
  const auto& n = it->second;
  switch (propId) {
    case anim::kPropTranslateX: return n.translateX;
    case anim::kPropTranslateY: return n.translateY;
    case anim::kPropScaleX: return n.scaleX;
    case anim::kPropScaleY: return n.scaleY;
    case anim::kPropRotate: return n.rotate;
    case anim::kPropRotateX: return n.rotateX;
    case anim::kPropRotateY: return n.rotateY;
    case anim::kPropOpacity: return n.opacity;
    case anim::kPropWidth: return n.width;
    case anim::kPropHeight: return n.height;
    case anim::kPropBorderRadius: return n.cornerRadius;
    default: return 0.0f;
  }
}

uint32_t NsDesktopEngine::readAnimColorRgba(uint32_t nodeId) const {
  auto it = nodes_.find(nodeId);
  if (it == nodes_.end()) return 0u;
  return it->second.bgColor;
}

void NsDesktopEngine::applyLiveNodeFrame(const NsDesktopNode& n) {
  if (!backend_ || !n.hasNativeView) return;
  const bool collapsed = isNodeCollapsed(n);
  if (collapsed) return;
  const float baseX = (n.id == rootId_) ? (n.manualFrame ? n.x : 0.0f) : (n.manualFrame ? n.x : n.flatX);
  const float baseY = (n.id == rootId_) ? (n.manualFrame ? n.y : 0.0f) : (n.manualFrame ? n.y : n.flatY);
  const float fx = baseX + n.translateX;
  const float fy = baseY + n.translateY;
  const bool clipped = n.clipToBounds || n.kind == NodeKind::Scroll;
  backend_->applyFrame(n.id, fx, fy, n.width, n.height, clipped);
}

void NsDesktopEngine::applyAnimScalar(uint32_t nodeId, uint32_t propId, float value) {
  auto it = nodes_.find(nodeId);
  if (it == nodes_.end()) return;
  auto& n = it->second;
  const bool hasView = ensureNativeView(n) && backend_ != nullptr;

  switch (propId) {
    case anim::kPropTranslateX:
      n.translateX = value;
      n.hasTransform = true;
      if (hasView) {
        backend_->setHostProp(nodeId, OP_HOST_SET_TRANSFORM, TF_TRANSLATE_X, floatToBits(value), 0, nullptr, 0);
        applyLiveNodeFrame(n);
      }
      break;
    case anim::kPropTranslateY:
      n.translateY = value;
      n.hasTransform = true;
      if (hasView) {
        backend_->setHostProp(nodeId, OP_HOST_SET_TRANSFORM, TF_TRANSLATE_Y, floatToBits(value), 0, nullptr, 0);
        applyLiveNodeFrame(n);
      }
      break;
    case anim::kPropScaleX:
      n.scaleX = value;
      n.hasTransform = true;
      if (hasView) {
        backend_->setHostProp(nodeId, OP_HOST_SET_TRANSFORM, TF_SCALE_X, floatToBits(value), 0, nullptr, 0);
      }
      break;
    case anim::kPropScaleY:
      n.scaleY = value;
      n.hasTransform = true;
      if (hasView) {
        backend_->setHostProp(nodeId, OP_HOST_SET_TRANSFORM, TF_SCALE_Y, floatToBits(value), 0, nullptr, 0);
      }
      break;
    case anim::kPropRotate:
      n.rotate = value;
      n.hasTransform = true;
      if (hasView) {
        backend_->setHostProp(nodeId, OP_HOST_SET_TRANSFORM, TF_ROTATE, floatToBits(value), 0, nullptr, 0);
      }
      break;
    case anim::kPropRotateX:
      n.rotateX = value;
      n.hasTransform = true;
      if (hasView) {
        backend_->setHostProp(nodeId, OP_HOST_SET_TRANSFORM, TF_ROTATE_X, floatToBits(value), 0, nullptr, 0);
      }
      break;
    case anim::kPropRotateY:
      n.rotateY = value;
      n.hasTransform = true;
      if (hasView) {
        backend_->setHostProp(nodeId, OP_HOST_SET_TRANSFORM, TF_ROTATE_Y, floatToBits(value), 0, nullptr, 0);
      }
      break;
    case anim::kPropOpacity:
      n.opacity = clamp01(value);
      if (hasView) {
        backend_->setHostProp(nodeId, OP_HOST_SET_OPACITY, 0, floatToBits(n.opacity), 0, nullptr, 0);
      }
      break;
    case anim::kPropWidth: {
      float w = std::max(0.0f, value);
      n.styleWidth = {UNIT_POINTS, w};
      if (mason_) ns_mason_set_style_f32(mason_, nodeId, SP_WIDTH, w, UNIT_POINTS);
      layoutDirty_ = true;
      break;
    }
    case anim::kPropHeight: {
      float h = std::max(0.0f, value);
      n.styleHeight = {UNIT_POINTS, h};
      if (mason_) ns_mason_set_style_f32(mason_, nodeId, SP_HEIGHT, h, UNIT_POINTS);
      layoutDirty_ = true;
      break;
    }
    case anim::kPropBorderRadius:
      n.cornerRadius = std::max(0.0f, value);
      if (hasView) {
        backend_->setWidgetProp(nodeId, WOP_VIEW, VP_CORNER_RADIUS, floatToBits(n.cornerRadius), 0);
      }
      break;
    default:
      break;
  }
  dirty_ = true;
}

void NsDesktopEngine::applyAnimColorRgba(uint32_t nodeId, uint32_t rgba) {
  auto it = nodes_.find(nodeId);
  if (it == nodes_.end()) return;
  auto& n = it->second;
  n.bgColor = rgba;
  if (ensureNativeView(n) && backend_) {
    backend_->setHostProp(nodeId, OP_HOST_SET_BG_COLOR, 0, rgba, 0, nullptr, 0);
  }
  dirty_ = true;
}

void NsDesktopEngine::emitAnimEvent(uint32_t nodeId, NsDesktopEventType evType, uint32_t animId) {
  NsDesktopEvent ev{};
  ev.type = evType;
  ev.nodeId = nodeId;
  ev.animId = animId;
  pushEvent(ev);
}

/* ============================================================================
 * Real Native OS Event Callbacks & Synthetic Test Forwarders
 * ============================================================================ */

void NsDesktopEngine::onResize(float widthDip, float heightDip) {
  if (widthDip <= 0.0f || heightDip <= 0.0f) return;
  if (std::fabs(widthDip - clientWidthDip_) > 0.5f || std::fabs(heightDip - clientHeightDip_) > 0.5f) {
    clientWidthDip_ = widthDip;
    clientHeightDip_ = heightDip;
    syncViewportBasis(clientWidthDip_, clientHeightDip_);
    layoutDirty_ = true;
    dirty_ = true;

    NsDesktopEvent ev{};
    ev.type = NsDesktopEventType::Resize;
    ev.width = widthDip;
    ev.height = heightDip;
    pushEvent(ev);
  }
}

void NsDesktopEngine::onCloseRequested() {
  if (!open_) return;
  open_ = false;
  NsDesktopEvent ev{};
  ev.type = NsDesktopEventType::Close;
  pushEvent(ev);
}

void NsDesktopEngine::onNativeTap(uint32_t nodeId, float x, float y) {
  NsDesktopEvent ev{};
  ev.type = NsDesktopEventType::Tap;
  ev.nodeId = nodeId;
  ev.x = x;
  ev.y = y;
  pushEvent(ev);
}

void NsDesktopEngine::onNativeHover(uint32_t nodeId, float x, float y) {
  NsDesktopEvent ev{};
  ev.type = NsDesktopEventType::Hover;
  ev.nodeId = nodeId;
  ev.x = x;
  ev.y = y;
  pushEvent(ev);
}

void NsDesktopEngine::onNativeTextChange(uint32_t nodeId, const std::string& utf8Text) {
  NsDesktopEvent ev{};
  ev.type = NsDesktopEventType::TextChange;
  ev.nodeId = nodeId;
  ev.text = utf8Text;
  pushEvent(ev);
}

void NsDesktopEngine::onNativeCheckedChange(uint32_t nodeId, bool checked) {
  NsDesktopEvent ev{};
  ev.type = NsDesktopEventType::CheckedChange;
  ev.nodeId = nodeId;
  ev.checked = checked;
  pushEvent(ev);
}

void NsDesktopEngine::onNativeValueChange(uint32_t nodeId, float value) {
  NsDesktopEvent ev{};
  ev.type = NsDesktopEventType::ValueChange;
  ev.nodeId = nodeId;
  ev.value = value;
  pushEvent(ev);
}

void NsDesktopEngine::onNativeValueEvent(
  uint32_t nodeId,
  const std::string& eventName,
  const std::string& rawValue
) {
  NsDesktopEvent ev{};
  ev.type = NsDesktopEventType::NodeValue;
  ev.nodeId = nodeId;
  ev.eventName = eventName;
  ev.text = rawValue;
  pushEvent(ev);
}

void NsDesktopEngine::onNativeScroll(uint32_t nodeId, float scrollX, float scrollY) {
  auto it = nodes_.find(nodeId);
  if (it != nodes_.end()) {
    it->second.scrollX = scrollX;
    it->second.scrollY = scrollY;
  }
  NsDesktopEvent ev{};
  ev.type = NsDesktopEventType::Scroll;
  ev.nodeId = nodeId;
  ev.scrollX = scrollX;
  ev.scrollY = scrollY;
  pushEvent(ev);
}

void NsDesktopEngine::onNativeFocus(uint32_t nodeId) {
  NsDesktopEvent ev{};
  ev.type = NsDesktopEventType::Focus;
  ev.nodeId = nodeId;
  pushEvent(ev);
}

void NsDesktopEngine::onNativeBlur(uint32_t nodeId) {
  NsDesktopEvent ev{};
  ev.type = NsDesktopEventType::Blur;
  ev.nodeId = nodeId;
  pushEvent(ev);
}

void NsDesktopEngine::markNodeDirty(uint32_t nodeId) {
  if (mason_ && nodeId != 0) ns_mason_mark_dirty(mason_, nodeId);
  layoutDirty_ = true;
  dirty_ = true;
}

void NsDesktopEngine::simulateClick(float x, float y) {
  ensureLayoutUpToDate();
  if (backend_) backend_->simulateClick(x, y);
  if (layoutDirty_ || dirty_) render();
}

void NsDesktopEngine::simulateMove(float x, float y) {
  ensureLayoutUpToDate();
  if (backend_) backend_->simulateMove(x, y);
}

void NsDesktopEngine::simulateScroll(float x, float y, float deltaY, float deltaX) {
  ensureLayoutUpToDate();
  if (backend_) backend_->simulateScroll(x, y, deltaY, deltaX);
  if (layoutDirty_ || dirty_) render();
}

void NsDesktopEngine::simulateText(const std::string& utf8Text) {
  ensureLayoutUpToDate();
  if (backend_) backend_->simulateText(utf8Text);
  if (layoutDirty_ || dirty_) render();
}

void NsDesktopEngine::simulateKey(uint32_t keyCode) {
  ensureLayoutUpToDate();
  if (backend_) backend_->simulateKey(keyCode);
  if (layoutDirty_ || dirty_) render();
}

void NsDesktopEngine::pushEvent(const NsDesktopEvent& ev) {
  pendingEvents_.push_back(ev);
}

void NsDesktopEngine::pollEvents(std::vector<NsDesktopEvent>& outEvents) {
  if (!pendingEvents_.empty()) {
    outEvents.swap(pendingEvents_);
    pendingEvents_.clear();
  }
}

bool NsDesktopEngine::pumpEvents(std::vector<NsDesktopEvent>& outEvents) {
  if (backend_) {
    if (!backend_->pumpEvents() || !backend_->isOpen()) {
      open_ = false;
    }
  }

  if (open_) {
    tickAnimations();
  }

  if (open_ && (dirty_ || layoutDirty_ || treeHierarchyDirty_)) {
    render();
  }

  pollEvents(outEvents);
  return open_;
}

} // namespace ns::desktop
