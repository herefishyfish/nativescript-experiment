#include "NsDesktopEngine.h"

#include <algorithm>
#include <atomic>
#include <cmath>
#include <cstring>
#include <mutex>
#include <sstream>

#ifdef NS_HAS_GENERATED_PLUGINS
#include "ns_generated_plugins.h"
#endif

namespace ns::desktop {

namespace {

float clamp01(float v) {
  return v < 0.0f ? 0.0f : (v > 1.0f ? 1.0f : v);
}

} // namespace

float NsDesktopEngine::bitsToFloat(uint32_t bits) {
  float f = 0.0f;
  std::memcpy(&f, &bits, sizeof(float));
  return f;
}

uint32_t NsDesktopEngine::floatToBits(float v) {
  uint32_t bits = 0u;
  std::memcpy(&bits, &v, sizeof(uint32_t));
  return bits;
}

NodeKind NsDesktopEngine::kindForOpcode(uint8_t opcode) {
  switch (opcode) {
    case WOP_TEXT:
    case WOP_STD_LABEL:
      return NodeKind::Text;
    case WOP_BUTTON:
    case WOP_STD_BUTTON:
      return NodeKind::Button;
    case WOP_INPUT:
    case WOP_STD_TEXT_FIELD:
    case WOP_STD_TEXT_VIEW:
    case WOP_STD_SEARCH_BAR:
      return NodeKind::Input;
    case WOP_SWITCH:
    case WOP_STD_SWITCH:
      return NodeKind::Switch;
    case WOP_SLIDER:
    case WOP_STD_SLIDER:
      return NodeKind::Slider;
    case WOP_PROGRESS:
    case WOP_STD_PROGRESS:
      return NodeKind::Progress;
    case WOP_ACTIVITY_INDICATOR:
    case WOP_STD_ACTIVITY:
      return NodeKind::ActivityIndicator;
    case WOP_SCROLL:
    case WOP_STD_SCROLL:
      return NodeKind::Scroll;
    case WOP_IMAGE:
    case WOP_STD_IMAGE:
      return NodeKind::Image;
    case WOP_DYNAMIC:
      return NodeKind::Dynamic;
    default:
      return NodeKind::Container;
  }
}

std::string NsDesktopEngine::escapeJson(const std::string& s) {
  std::string out;
  out.reserve(s.size() + 4);
  for (unsigned char c : s) {
    switch (c) {
      case '"': out.append("\\\""); break;
      case '\\': out.append("\\\\"); break;
      case '\b': out.append("\\b"); break;
      case '\f': out.append("\\f"); break;
      case '\n': out.append("\\n"); break;
      case '\r': out.append("\\r"); break;
      case '\t': out.append("\\t"); break;
      default:
        if (c < 0x20u) {
          char buf[8];
          std::snprintf(buf, sizeof(buf), "\\u%04x", static_cast<unsigned>(c));
          out.append(buf);
        } else {
          out.push_back(static_cast<char>(c));
        }
        break;
    }
  }
  return out;
}

void nsRegisterCompiledDesktopPlugins(NsDesktopPluginRegistry& registry) {
#ifdef NS_HAS_GENERATED_PLUGINS
  static std::once_flag once;
  std::call_once(once, [&registry]() {
    ::ns::generated::registerAllNativePlugins(registry);
  });
#else
  (void)registry;
#endif
}

NsDesktopEngine::NsDesktopEngine() {
  initMasonEngine();
  nsRegisterCompiledDesktopPlugins(NsDesktopPluginRegistry::instance());
  importGlobalPlugins();
}

NsDesktopEngine::~NsDesktopEngine() {
  destroyWindow();
  if (mason_) {
    ns_mason_destroy(mason_);
    mason_ = nullptr;
  }
}

void NsDesktopEngine::importGlobalPlugins() {
  auto plugins = NsDesktopPluginRegistry::instance().listAll();
  std::sort(plugins.begin(), plugins.end(), [](const auto& a, const auto& b) {
    return a->qualifiedName() < b->qualifiedName();
  });
  for (const auto& p : plugins) {
    registerDynamicWidget(p->qualifiedName(), p->propNames(), WOP_VIEW, p);
  }
}

NsDynamicWidgetRegistration NsDesktopEngine::registerDynamicWidget(
  const std::string& qualifiedName,
  const std::vector<std::string>& propNames,
  uint8_t fallbackOpcode,
  std::shared_ptr<NsDesktopWidgetPlugin> plugin
) {
  auto bindPluginCallbacks = [this](const std::shared_ptr<NsDesktopWidgetPlugin>& p) {
    if (!p) return;
    p->setEngine(this);
    p->setEventCallback([this](uint32_t nid, const std::string& evName, const std::string& rawVal) {
      this->onNativeValueEvent(nid, evName, rawVal);
    });
  };

  auto existing = dynamicNameToId_.find(qualifiedName);
  if (existing != dynamicNameToId_.end()) {
    auto& reg = dynamicById_[existing->second];
    if (plugin) {
      reg.plugin = plugin;
      bindPluginCallbacks(reg.plugin);
    }
    if (!propNames.empty()) reg.propNames = propNames;
    reg.fallbackOpcode = fallbackOpcode;
    return reg;
  }

  NsDynamicWidgetRegistration reg{};
  reg.widgetTypeId = nextDynamicTypeId_++;
  reg.backendId = plugin ? plugin->backendId() : 0u;
  reg.qualifiedName = qualifiedName;
  reg.propNames = propNames;
  reg.fallbackOpcode = fallbackOpcode;
  reg.plugin = std::move(plugin);
  bindPluginCallbacks(reg.plugin);

  dynamicNameToId_[qualifiedName] = reg.widgetTypeId;
  dynamicById_[reg.widgetTypeId] = reg;
  return reg;
}

std::string NsDesktopEngine::getWireRegistryJson() const {
  std::ostringstream oss;
  oss << "{\"version\":1,\"backends\":{\"standard\":1,\"mason\":2},\"widgets\":{";
  std::vector<const NsDynamicWidgetRegistration*> sorted;
  sorted.reserve(dynamicById_.size());
  for (const auto& kv : dynamicById_) {
    sorted.push_back(&kv.second);
  }
  std::sort(sorted.begin(), sorted.end(), [](const auto* a, const auto* b) {
    return a->qualifiedName < b->qualifiedName;
  });
  for (size_t i = 0; i < sorted.size(); ++i) {
    const auto& reg = *sorted[i];
    if (i > 0) oss << ',';
    oss << '"' << escapeJson(reg.qualifiedName) << "\":{\"id\":" << reg.widgetTypeId
        << ",\"backendId\":" << reg.backendId << ",\"props\":{";
    for (size_t j = 0; j < reg.propNames.size(); ++j) {
      if (j > 0) oss << ',';
      oss << '"' << escapeJson(reg.propNames[j]) << "\":" << (j + 1);
    }
    oss << "}}";
  }
  oss << "}}";
  return oss.str();
}

bool NsDesktopEngine::createWindow(const NsWindowCreateOptions& options, std::string& errOut) {
  if (open_) {
    errOut = "Window already created";
    return false;
  }

  minWidth_ = std::max(240, options.minWidth);
  minHeight_ = std::max(180, options.minHeight);
  darkMode_ = options.darkMode;
  windowBgColor_ = options.backgroundColor;
  clientWidthDip_ = static_cast<float>(std::max(160, options.width));
  clientHeightDip_ = static_cast<float>(std::max(120, options.height));

  backend_ = nsCreatePlatformViewBackend(this);
  if (!backend_) {
    errOut = "nsCreatePlatformViewBackend returned null";
    return false;
  }

  NsWindowCreateOptions normalized = options;
  normalized.minWidth = minWidth_;
  normalized.minHeight = minHeight_;
  normalized.width = static_cast<int>(std::round(clientWidthDip_));
  normalized.height = static_cast<int>(std::round(clientHeightDip_));

  if (!backend_->createWindow(normalized, errOut)) {
    backend_.reset();
    return false;
  }

  float bw = backend_->getWidth();
  float bh = backend_->getHeight();
  if (bw > 0.0f && bh > 0.0f) {
    clientWidthDip_ = bw;
    clientHeightDip_ = bh;
  }

  syncViewportBasis(clientWidthDip_, clientHeightDip_);

  open_ = backend_->isOpen();
  dirty_ = true;
  layoutDirty_ = true;
  return true;
}

void NsDesktopEngine::destroyWindow() {
  open_ = false;
  animEngine_.clear();
  if (backend_) {
    backend_->setAnimationTickActive(false);
    for (auto& kv : nodes_) {
      if (kv.second.hasNativeView) {
        backend_->destroyNativeView(kv.first);
        kv.second.hasNativeView = false;
      }
    }
  }
  nodes_.clear();
  rootId_ = 0;
  resetMasonEngine();

  if (backend_) {
    backend_->destroyWindow();
    backend_.reset();
  }
}

void NsDesktopEngine::setTitle(const std::string& utf8Title) {
  if (backend_) backend_->setTitle(utf8Title);
}

void NsDesktopEngine::setDarkMode(bool dark) {
  darkMode_ = dark;
  dirty_ = true;
  if (backend_) {
    backend_->setDarkMode(dark);
  }
}

void NsDesktopEngine::resize(int dipWidth, int dipHeight) {
  int w = std::max(minWidth_, dipWidth);
  int h = std::max(minHeight_, dipHeight);
  clientWidthDip_ = static_cast<float>(w);
  clientHeightDip_ = static_cast<float>(h);
  syncViewportBasis(clientWidthDip_, clientHeightDip_);
  layoutDirty_ = true;
  dirty_ = true;
  if (backend_) {
    backend_->resize(w, h);
  }
}

NsDesktopStats NsDesktopEngine::getStats() const {
  NsDesktopStats s{};
  s.open = open_;
  s.nodeCount = static_cast<uint32_t>(nodes_.size());
  uint32_t nativeCount = 0;
  for (const auto& kv : nodes_) {
    if (kv.second.hasNativeView) ++nativeCount;
  }
  s.nativeViewCount = nativeCount;
  s.frameCount = frameCount_;
  s.width = clientWidthDip_;
  s.height = clientHeightDip_;
  s.dpiScale = backend_ ? backend_->getDpiScale() : 1.0f;
  s.lastLayoutMs = lastLayoutMs_;
  s.displayBackend = backend_ ? backend_->getDisplayBackend() : "platform";
  s.measureCalls = masonMeasureCalls_;
  s.measureCacheHits = masonMeasureCacheHits_;
  s.flattenedNodes = masonFlattenedNodes_;
  s.layoutEngine = "mason-v2";
  return s;
}

std::string NsDesktopEngine::getNativeViewClass(uint32_t nodeId) const {
  if (!backend_) return {};
  auto it = nodes_.find(nodeId);
  if (it == nodes_.end() || !it->second.hasNativeView) return {};
  return backend_->getNativeViewClass(nodeId);
}

NsNativeViewHandle NsDesktopEngine::getNativeViewHandle(uint32_t nodeId) const {
  if (!backend_) return 0;
  auto it = nodes_.find(nodeId);
  if (it == nodes_.end() || !it->second.hasNativeView) return 0;
  return backend_->getNativeViewHandle(nodeId);
}

const NsNodeA11y* NsDesktopEngine::getNodeA11y(uint32_t nodeId, bool* outNativeApplied) const {
  if (outNativeApplied) *outNativeApplied = false;
  auto it = nodes_.find(nodeId);
  if (it == nodes_.end() || !it->second.a11y) return nullptr;
  if (outNativeApplied && backend_ && it->second.hasNativeView) {
    *outNativeApplied = backend_->hasNativeA11yApplied(nodeId);
  }
  return it->second.a11y.get();
}

bool NsDesktopEngine::getNodeVisualState(
  uint32_t nodeId,
  float& opacity,
  float& translateX,
  float& translateY,
  float& scaleX,
  float& scaleY,
  float& rotate,
  uint32_t& bgColor
) const {
  auto it = nodes_.find(nodeId);
  if (it == nodes_.end()) return false;
  const auto& n = it->second;
  opacity = n.opacity;
  translateX = n.translateX;
  translateY = n.translateY;
  scaleX = n.scaleX;
  scaleY = n.scaleY;
  rotate = n.rotate;
  bgColor = n.bgColor;
  return true;
}

NsDialogResult NsDesktopEngine::showDialog(const NsDialogOptions& options) {
  if (!backend_) {
    return NsDialogResult{true, false, "closed"};
  }
  return backend_->showDialog(options);
}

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

NsTextMetrics NsDesktopEngine::measureText(
  const std::string& utf8Text,
  float fontSize,
  const std::string& fontFamily,
  int fontWeight,
  bool italic,
  float maxWidth
) {
  NsTextStyle style{};
  style.fontFamily = fontFamily;
  style.fontSize = fontSize > 0.0f ? fontSize : 14.0f;
  style.fontWeight = fontWeight;
  style.italic = italic;
  style.textWrap = (maxWidth > 0.0f && std::isfinite(maxWidth));

  if (backend_) {
    return backend_->measureText(utf8Text, style, style.textWrap ? maxWidth : -1.0f);
  }
  NsTextMetrics m{};
  m.width = static_cast<float>(utf8::countCodepoints(utf8Text)) * style.fontSize * 0.56f;
  m.height = style.fontSize * 1.35f;
  return m;
}

void NsDesktopEngine::render() {
  ensureLayoutUpToDate();
  if (backend_) {
    backend_->flushPresentation();
  }
  frameCount_++;
  dirty_ = false;
}

bool NsDesktopEngine::captureScreenshot(const std::string& utf8PngPath, std::string& errOut) {
  ensureLayoutUpToDate();
  if (!backend_) {
    errOut = "Cannot capture screenshot: window backend is closed";
    return false;
  }
  backend_->flushPresentation();
  return backend_->captureScreenshot(utf8PngPath, errOut);
}

const NsDesktopNode* NsDesktopEngine::findNode(uint32_t nodeId) const {
  auto it = nodes_.find(nodeId);
  return it != nodes_.end() ? &it->second : nullptr;
}

bool NsDesktopEngine::computeNodeWorldRect(uint32_t nodeId, NsRect& outRect) const {
  auto it = nodes_.find(nodeId);
  if (it == nodes_.end()) return false;

  std::vector<uint32_t> chain;
  uint32_t cur = nodeId;
  int guard = 0;
  while (cur != 0 && guard++ < 512) {
    chain.push_back(cur);
    auto cit = nodes_.find(cur);
    if (cit == nodes_.end()) break;
    if (cur == rootId_) break;
    cur = cit->second.parentId;
  }

  float wx = 0.0f;
  float wy = 0.0f;
  for (auto rit = chain.rbegin(); rit != chain.rend(); ++rit) {
    auto nit = nodes_.find(*rit);
    if (nit == nodes_.end()) continue;
    const auto& n = nit->second;
    wx += n.x + n.translateX;
    wy += n.y + n.translateY;
    if (*rit != nodeId && n.kind == NodeKind::Scroll) {
      wx -= n.scrollX;
      wy -= n.scrollY;
    }
  }

  const auto& target = it->second;
  outRect = {wx, wy, target.width, target.height};
  return true;
}

/* ============================================================================
 * Real Native View Materialization & Flattened Hierarchy Reconciliation
 * ============================================================================ */

uint32_t NsDesktopEngine::findNearestNativeAncestor(uint32_t nodeId) const {
  auto it = nodes_.find(nodeId);
  if (it == nodes_.end()) return 0;
  uint32_t cur = it->second.parentId;
  int guard = 0;
  while (cur != 0 && guard++ < 512) {
    auto pit = nodes_.find(cur);
    if (pit == nodes_.end()) break;
    if (pit->second.hasNativeView) return cur;
    cur = pit->second.parentId;
  }
  return 0;
}

bool NsDesktopEngine::ensureNativeView(NsDesktopNode& n) {
  if (n.hasNativeView) return true;
  if (!backend_) return false;

  bool created = false;
  if (n.kind == NodeKind::Dynamic) {
    auto regIt = dynamicById_.find(n.dynamicWidgetTypeId);
    if (regIt != dynamicById_.end() && regIt->second.plugin) {
      regIt->second.plugin->setEngine(this);
      regIt->second.plugin->setEventCallback(
        [this](uint32_t nid, const std::string& evName, const std::string& rawVal) {
          this->onNativeValueEvent(nid, evName, rawVal);
        }
      );
      created = backend_->createDynamicNativeView(n.id, regIt->second.plugin, n.flags);
    } else {
      uint8_t fallbackOp = regIt != dynamicById_.end() ? regIt->second.fallbackOpcode : WOP_VIEW;
      created = backend_->createNativeView(n.id, fallbackOp, n.flags);
    }
  } else {
    created = backend_->createNativeView(n.id, n.widgetOpcode, n.flags);
  }

  if (!created) return false;
  n.hasNativeView = true;
  n.attachedNativeParentId = UINT32_MAX;

  // Replay cached visual/host properties that arrived while container was flattened
  if ((n.bgColor & 0xffu) != 0u) {
    backend_->setHostProp(n.id, OP_HOST_SET_BG_COLOR, 0, n.bgColor, 0, nullptr, 0);
  }
  if (n.opacity < 0.999f) {
    backend_->setHostProp(n.id, OP_HOST_SET_OPACITY, 0, floatToBits(n.opacity), 0, nullptr, 0);
  }
  if (n.visibility != 0) {
    backend_->setHostProp(n.id, OP_HOST_SET_VISIBILITY, 0, n.visibility, 0, nullptr, 0);
  }
  if (n.clipToBounds) {
    backend_->setHostProp(n.id, OP_HOST_SET_CLIP, 0, 1u, 0, nullptr, 0);
  }
  if (n.cornerRadius > 0.0f) {
    backend_->setWidgetProp(n.id, WOP_VIEW, VP_CORNER_RADIUS, floatToBits(n.cornerRadius), 0);
  }
  if (n.borderWidth > 0.0f) {
    backend_->setWidgetProp(n.id, WOP_VIEW, VP_BORDER_WIDTH, floatToBits(n.borderWidth), 0);
  }
  if ((n.borderColor & 0xffu) != 0u) {
    backend_->setWidgetProp(n.id, WOP_VIEW, VP_BORDER_COLOR, n.borderColor, 0);
  }
  if (n.tapEnabled) {
    backend_->setWidgetProp(n.id, WOP_VIEW, VP_TAP_ENABLED, 1u, 0);
  }
  if (n.hasTransform) {
    if (std::fabs(n.scaleX - 1.0f) > 1e-4f) {
      backend_->setHostProp(n.id, OP_HOST_SET_TRANSFORM, TF_SCALE_X, floatToBits(n.scaleX), 0, nullptr, 0);
    }
    if (std::fabs(n.scaleY - 1.0f) > 1e-4f) {
      backend_->setHostProp(n.id, OP_HOST_SET_TRANSFORM, TF_SCALE_Y, floatToBits(n.scaleY), 0, nullptr, 0);
    }
    if (std::fabs(n.rotate) > 1e-4f) {
      backend_->setHostProp(n.id, OP_HOST_SET_TRANSFORM, TF_ROTATE, floatToBits(n.rotate), 0, nullptr, 0);
    }
  }
  if (n.a11y) {
    backend_->applyNodeA11y(n.id, *n.a11y);
  }
  if (n.hasCssVisual && mason_) {
    ns_visual_style_t vis{};
    if (ns_mason_get_visual_style(mason_, n.id, &vis) == NS_MASON_OK) {
      backend_->applyCssVisualStyle(n.id, vis);
    }
  }

  treeHierarchyDirty_ = true;
  return true;
}

void NsDesktopEngine::syncNativeAttachmentForSubtree(uint32_t nodeId, uint32_t nearestNativeParentId) {
  auto it = nodes_.find(nodeId);
  if (it == nodes_.end()) return;
  auto& n = it->second;

  uint32_t nextParent = nearestNativeParentId;
  if (n.hasNativeView && backend_) {
    if (n.attachedNativeParentId != nearestNativeParentId) {
      if (n.attachedNativeParentId != UINT32_MAX) {
        backend_->detachChild(n.attachedNativeParentId, n.id);
      }
      backend_->attachChild(nearestNativeParentId, n.id, -1);
      n.attachedNativeParentId = nearestNativeParentId;
    }
    nextParent = n.id;
  }

  auto childrenCopy = n.children;
  for (uint32_t cid : childrenCopy) {
    syncNativeAttachmentForSubtree(cid, nextParent);
  }
}

/* ============================================================================
 * Lock-Free SAB CommandRingBuffer Consumer
 * ============================================================================ */

uint32_t NsDesktopEngine::flushRing(void* data, size_t byteLen, std::string& errOut) {
  if (!data || byteLen < kRingHeaderBytes) {
    errOut = "CommandRingBuffer too small";
    return 0;
  }

  auto* header = reinterpret_cast<std::atomic<uint32_t>*>(data);
  uint32_t magic = header[RING_MAGIC].load(std::memory_order_relaxed);
  uint32_t version = header[RING_VERSION].load(std::memory_order_relaxed);
  uint32_t capacity = header[RING_CAPACITY].load(std::memory_order_relaxed);
  uint32_t slotBytes = header[RING_SLOT_BYTES].load(std::memory_order_relaxed);
  uint32_t slabOffset = header[RING_SLAB_OFFSET].load(std::memory_order_relaxed);
  uint32_t slabCapacity = header[RING_SLAB_CAPACITY].load(std::memory_order_relaxed);

  if (magic != kRingMagic || version != kRingVersion || slotBytes != kRingSlotBytes ||
      capacity < 2u || (capacity & (capacity - 1u)) != 0u) {
    errOut = "Invalid CommandRingBuffer header";
    return 0;
  }

  size_t minSlabOffset = static_cast<size_t>(kRingHeaderBytes) +
                         static_cast<size_t>(capacity) * static_cast<size_t>(kRingSlotBytes);
  if (static_cast<size_t>(slabOffset) < minSlabOffset ||
      static_cast<size_t>(slabOffset) + static_cast<size_t>(slabCapacity) > byteLen) {
    errOut = "CommandRingBuffer slab out of bounds";
    return 0;
  }

  const uint32_t* slots = reinterpret_cast<const uint32_t*>(
    static_cast<const uint8_t*>(data) + kRingHeaderBytes
  );
  const uint8_t* slab = static_cast<const uint8_t*>(data) + slabOffset;
  const uint32_t mask = capacity - 1u;

  uint32_t readIdx = header[RING_READ_IDX].load(std::memory_order_relaxed);
  uint32_t writeIdx = header[RING_WRITE_IDX].load(std::memory_order_acquire);

  uint32_t drained = 0;
  while (readIdx != writeIdx) {
    const uint32_t base = (readIdx & mask) * kRingSlotWords;
    const uint32_t word0 = slots[base];
    const uint32_t nodeId = slots[base + 1];
    const uint32_t arg0 = slots[base + 2];
    const uint32_t arg1 = slots[base + 3];

    const uint8_t opcode = static_cast<uint8_t>(word0 & 0xffu);
    const uint8_t flags = static_cast<uint8_t>((word0 >> 8) & 0xffu);
    const uint16_t propId = static_cast<uint16_t>((word0 >> 16) & 0xffffu);

    const uint8_t* slabData = nullptr;
    uint32_t slabLen = 0;
    if ((flags & kCmdFlagSlabPayload) != 0) {
      if (arg0 <= slabCapacity && arg1 <= slabCapacity - arg0) {
        slabData = slab + arg0;
        slabLen = arg1;
      }
    }

    dispatchCommand(opcode, flags, propId, nodeId, arg0, arg1, slabData, slabLen);
    readIdx++;
    drained++;
  }

  if (drained > 0) {
    header[RING_READ_IDX].store(readIdx, std::memory_order_release);
    if (header[RING_WRITE_IDX].load(std::memory_order_acquire) == readIdx) {
      uint32_t slabPos = header[RING_SLAB_WRITE_POS].load(std::memory_order_relaxed);
      if (slabPos > 0 &&
          header[RING_SLAB_WRITE_POS].compare_exchange_strong(
            slabPos, 0u, std::memory_order_acq_rel, std::memory_order_relaxed)) {
        header[RING_SLAB_RESET_EPOCH].fetch_add(1u, std::memory_order_relaxed);
      }
    }
    dirty_ = true;
  }

  return drained;
}

void NsDesktopEngine::detachFromParent(uint32_t nodeId) {
  auto it = nodes_.find(nodeId);
  if (it == nodes_.end() || it->second.parentId == 0) return;
  auto pit = nodes_.find(it->second.parentId);
  if (pit != nodes_.end()) {
    auto& ch = pit->second.children;
    ch.erase(std::remove(ch.begin(), ch.end(), nodeId), ch.end());
  }
  it->second.parentId = 0;
}

void NsDesktopEngine::destroyNodeRecursive(uint32_t nodeId) {
  auto it = nodes_.find(nodeId);
  if (it == nodes_.end()) return;
  detachFromParent(nodeId);

  auto children = it->second.children;
  it->second.children.clear();
  for (uint32_t cid : children) {
    auto cit = nodes_.find(cid);
    if (cit != nodes_.end()) {
      cit->second.parentId = 0;
      destroyNodeRecursive(cid);
    }
  }

  // Cancel any animations targeting this node before tearing down its native view
  animEngine_.onNodeDestroyed(nodeId);
  if (backend_ && !animEngine_.hasRunnable()) {
    backend_->setAnimationTickActive(false);
  }

  // Re-lookup after recursive children removals
  it = nodes_.find(nodeId);
  if (it != nodes_.end() && it->second.hasNativeView && backend_) {
    if (it->second.attachedNativeParentId != UINT32_MAX) {
      backend_->detachChild(it->second.attachedNativeParentId, nodeId);
      it->second.attachedNativeParentId = UINT32_MAX;
    }
    backend_->destroyNativeView(nodeId);
    it->second.hasNativeView = false;
  }

  if (rootId_ == nodeId) rootId_ = 0;
  if (lastMasonRootId_ == nodeId) {
    lastMasonRootId_ = 0;
    lastRootVpW_ = -1.0f;
    lastRootVpH_ = -1.0f;
  }
  if (mason_) {
    ns_mason_destroy_node(mason_, nodeId);
  }
  nodes_.erase(nodeId);
}

void NsDesktopEngine::dispatchCommand(
  uint8_t opcode,
  uint8_t /*flags*/,
  uint16_t propId,
  uint32_t nodeId,
  uint32_t arg0,
  uint32_t arg1,
  const uint8_t* slabData,
  uint32_t slabLen
) {
  switch (opcode) {
    case OP_NOOP:
      return;

    case OP_CREATE_NODE: {
      if (nodeId == 0 || nodes_.find(nodeId) != nodes_.end()) return;
      uint8_t wop = static_cast<uint8_t>(arg0 & 0xffu);
      NsDesktopNode n{};
      n.id = nodeId;
      n.widgetOpcode = wop;
      n.flags = arg1;
      n.kind = kindForOpcode(wop);
      if (n.kind == NodeKind::Button) {
        n.tapEnabled = true;
      } else if (n.kind == NodeKind::Scroll) {
        n.clipToBounds = true;
      }
      auto [it, _] = nodes_.emplace(nodeId, std::move(n));
      auto& created = it->second;

      if (mason_) {
        ns_mason_create_node(mason_, nodeId, masonLayoutModeForOpcode(wop), NS_MASON_NODE_NONE);
        if (wop == WOP_STD_WRAP) {
          ns_mason_set_style_i32(mason_, nodeId, NS_MASON_PROP_ORIENTATION, 1);
        }
        syncMasonNodeFlags(created);
      }

      // Immediately allocate a real OS platform view for all leaf widgets & ScrollViews.
      // Layout-only containers stay flattened until they need painting/clipping/interaction/root!
      if (!shouldFlattenNode(created)) {
        ensureNativeView(created);
      }
      layoutDirty_ = true;
      return;
    }

    case OP_CREATE_DYNAMIC: {
      if (nodeId == 0 || nodes_.find(nodeId) != nodes_.end()) return;
      NsDesktopNode n{};
      n.id = nodeId;
      n.widgetOpcode = WOP_DYNAMIC;
      n.dynamicWidgetTypeId = propId;
      n.flags = arg1;
      n.kind = NodeKind::Dynamic;
      auto [it, _] = nodes_.emplace(nodeId, std::move(n));
      auto& created = it->second;

      if (mason_) {
        ns_mason_create_node(mason_, nodeId, NS_MASON_LAYOUT_CSS_FLEX, NS_MASON_NODE_NONE);
        syncMasonNodeFlags(created);
      }
      ensureNativeView(created);
      layoutDirty_ = true;
      return;
    }

    case OP_DESTROY_NODE:
      destroyNodeRecursive(nodeId);
      layoutDirty_ = true;
      treeHierarchyDirty_ = true;
      return;

    case OP_APPEND_CHILD: {
      auto pit = nodes_.find(nodeId);
      auto cit = nodes_.find(arg0);
      if (pit == nodes_.end() || cit == nodes_.end() || nodeId == arg0) return;
      detachFromParent(arg0);
      pit->second.children.push_back(arg0);
      cit->second.parentId = nodeId;
      if (mason_) ns_mason_append_child(mason_, nodeId, arg0);
      treeHierarchyDirty_ = true;
      layoutDirty_ = true;
      return;
    }

    case OP_INSERT_BEFORE: {
      auto pit = nodes_.find(nodeId);
      auto cit = nodes_.find(arg0);
      if (pit == nodes_.end() || cit == nodes_.end() || nodeId == arg0) return;
      detachFromParent(arg0);
      auto& ch = pit->second.children;
      auto pos = std::find(ch.begin(), ch.end(), arg1);
      ch.insert(pos, arg0);
      cit->second.parentId = nodeId;
      if (mason_) ns_mason_insert_before(mason_, nodeId, arg0, arg1);
      treeHierarchyDirty_ = true;
      layoutDirty_ = true;
      return;
    }

    case OP_REMOVE_CHILD: {
      auto pit = nodes_.find(nodeId);
      auto cit = nodes_.find(arg0);
      if (pit == nodes_.end() || cit == nodes_.end()) return;
      auto& ch = pit->second.children;
      ch.erase(std::remove(ch.begin(), ch.end(), arg0), ch.end());
      if (cit->second.parentId == nodeId) cit->second.parentId = 0;
      if (cit->second.hasNativeView && backend_ && cit->second.attachedNativeParentId != UINT32_MAX) {
        backend_->detachChild(cit->second.attachedNativeParentId, arg0);
        cit->second.attachedNativeParentId = UINT32_MAX;
      }
      if (mason_) ns_mason_remove_child(mason_, nodeId, arg0);
      treeHierarchyDirty_ = true;
      layoutDirty_ = true;
      return;
    }

    case OP_SET_ROOT: {
      if (rootId_ != 0 && rootId_ != nodeId) {
        auto prevIt = nodes_.find(rootId_);
        if (prevIt != nodes_.end() && prevIt->second.hasNativeView && backend_ &&
            prevIt->second.attachedNativeParentId == 0u) {
          backend_->detachChild(0u, rootId_);
          prevIt->second.attachedNativeParentId = UINT32_MAX;
        }
      }
      rootId_ = nodeId;
      auto it = nodes_.find(rootId_);
      if (it != nodes_.end()) {
        syncMasonNodeFlags(it->second);
        ensureNativeView(it->second);
      }
      treeHierarchyDirty_ = true;
      layoutDirty_ = true;
      return;
    }

    case OP_MARK_DIRTY:
      if (mason_ && nodeId != 0) ns_mason_mark_dirty(mason_, nodeId);
      layoutDirty_ = true;
      dirty_ = true;
      return;

    case OP_COMPUTE_LAYOUT: {
      float w = bitsToFloat(arg0);
      float h = bitsToFloat(arg1);
      if (nodeId != 0) rootId_ = nodeId;
      runLayoutPass(w > 0.0f ? w : clientWidthDip_, h > 0.0f ? h : clientHeightDip_);
      return;
    }

    case OP_LAYOUT_SET_F32: {
      auto it = nodes_.find(nodeId);
      if (it == nodes_.end()) return;
      auto& n = it->second;
      float v = bitsToFloat(arg0);
      if (propId == SP_WIDTH) n.styleWidth = {arg1, v};
      else if (propId == SP_HEIGHT) n.styleHeight = {arg1, v};
      if (mason_) {
        float normV = normalizeMasonUnitValue(v, arg1);
        ns_mason_set_style_f32(mason_, nodeId, propId, normV, arg1);
        if (nodeId == rootId_) {
          if (propId == SP_WIDTH) lastRootVpW_ = -1.0f;
          if (propId == SP_HEIGHT) lastRootVpH_ = -1.0f;
        }
      }
      layoutDirty_ = true;
      return;
    }

    case OP_LAYOUT_SET_I32: {
      auto it = nodes_.find(nodeId);
      if (it == nodes_.end()) return;
      auto& n = it->second;
      int iv = static_cast<int32_t>(arg0);
      if (propId == SP_DISPLAY) n.display = iv;
      else if (propId == SP_Z_INDEX) {
        n.zIndex = iv;
        n.hasCssVisual = true;
      }
      if (mason_) {
        ns_mason_set_style_i32(mason_, nodeId, propId, iv);
        if (propId == SP_DISPLAY || propId == SP_Z_INDEX) {
          syncMasonNodeFlags(n);
          if (!shouldFlattenNode(n)) ensureNativeView(n);
        }
      }
      layoutDirty_ = true;
      return;
    }

    case OP_LAYOUT_SET_EDGES_F32: {
      auto it = nodes_.find(nodeId);
      if (it == nodes_.end()) return;
      auto& n = it->second;
      float v = bitsToFloat(arg0);
      uint32_t mask = arg1;
      if (propId == SP_MARGIN) {
        if (mask & EDGE_TOP) n.marginTop = v;
        if (mask & EDGE_RIGHT) n.marginRight = v;
        if (mask & EDGE_BOTTOM) n.marginBottom = v;
        if (mask & EDGE_LEFT) n.marginLeft = v;
      } else if (propId == SP_PADDING) {
        float pv = std::max(0.0f, v);
        if (mask & EDGE_TOP) n.padTop = pv;
        if (mask & EDGE_RIGHT) n.padRight = pv;
        if (mask & EDGE_BOTTOM) n.padBottom = pv;
        if (mask & EDGE_LEFT) n.padLeft = pv;
      } else if (propId == SP_BORDER) {
        n.borderWidth = std::max(0.0f, v);
      }
      if (mason_) {
        float edgeV = (propId == SP_PADDING || propId == SP_BORDER) ? std::max(0.0f, v) : v;
        ns_mason_set_edge_f32(mason_, nodeId, propId, mask, edgeV, NS_MASON_UNIT_POINTS);
        if (propId == SP_BORDER) {
          syncMasonNodeFlags(n);
          if (!shouldFlattenNode(n)) ensureNativeView(n);
        }
      }
      layoutDirty_ = true;
      return;
    }

    case OP_LAYOUT_SET_STR: {
      auto it = nodes_.find(nodeId);
      if (it == nodes_.end()) return;
      if (mason_ && slabData) {
        ns_mason_set_style_str(
          mason_,
          nodeId,
          propId,
          reinterpret_cast<const char*>(slabData),
          static_cast<size_t>(slabLen)
        );
      }
      layoutDirty_ = true;
      return;
    }

    case OP_APPLY_CSS_BLOCK: {
      auto it = nodes_.find(nodeId);
      if (it == nodes_.end()) return;
      auto& n = it->second;
      if (mason_ && slabData && slabLen > 0u) {
        syncViewportBasis(clientWidthDip_, clientHeightDip_);
        ns_mason_apply_css_block(
          mason_,
          nodeId,
          reinterpret_cast<const char*>(slabData),
          static_cast<size_t>(slabLen)
        );
        n.hasCssVisual = true;
        ns_visual_style_t vis{};
        if (ns_mason_get_visual_style(mason_, nodeId, &vis) == NS_MASON_OK) {
          n.pointerEventsNone = (vis.pointer_events == NS_MASON_POINTER_EVENTS_NONE);
          n.zIndex = vis.z_index;
          if ((vis.visual_flags & NS_MASON_VISUAL_HAS_TEXT_STYLE) != 0u) {
            ns_mason_mark_dirty(mason_, nodeId);
          }
          syncMasonNodeFlags(n);
          if (!shouldFlattenNode(n) && ensureNativeView(n) && backend_) {
            backend_->applyCssVisualStyle(nodeId, vis);
          }
        } else {
          syncMasonNodeFlags(n);
        }
      }
      layoutDirty_ = true;
      dirty_ = true;
      return;
    }

    case OP_LAYOUT_RESET_STYLE: {
      auto it = nodes_.find(nodeId);
      if (it == nodes_.end()) return;
      auto& n = it->second;
      n.styleWidth = {};
      n.styleHeight = {};
      n.marginTop = n.marginRight = n.marginBottom = n.marginLeft = 0.0f;
      n.padTop = n.padRight = n.padBottom = n.padLeft = 0.0f;
      if (mason_) {
        ns_mason_set_style_f32(mason_, nodeId, NS_MASON_PROP_WIDTH, 0.0f, NS_MASON_UNIT_AUTO);
        ns_mason_set_style_f32(mason_, nodeId, NS_MASON_PROP_HEIGHT, 0.0f, NS_MASON_UNIT_AUTO);
        ns_mason_set_edge_f32(mason_, nodeId, NS_MASON_PROP_MARGIN, NS_MASON_EDGE_ALL, 0.0f, NS_MASON_UNIT_POINTS);
        ns_mason_set_edge_f32(mason_, nodeId, NS_MASON_PROP_PADDING, NS_MASON_EDGE_ALL, 0.0f, NS_MASON_UNIT_POINTS);
      }
      layoutDirty_ = true;
      return;
    }

    case OP_HOST_SET_BG_COLOR: {
      auto it = nodes_.find(nodeId);
      if (it == nodes_.end()) return;
      auto& n = it->second;
      n.bgColor = arg0;
      syncMasonNodeFlags(n);
      if (!shouldFlattenNode(n) && ensureNativeView(n) && backend_) {
        backend_->setHostProp(nodeId, opcode, propId, arg0, arg1, slabData, slabLen);
      }
      return;
    }

    case OP_HOST_SET_OPACITY: {
      auto it = nodes_.find(nodeId);
      if (it == nodes_.end()) return;
      auto& n = it->second;
      n.opacity = clamp01(bitsToFloat(arg0));
      syncMasonNodeFlags(n);
      if (!shouldFlattenNode(n) && ensureNativeView(n) && backend_) {
        backend_->setHostProp(nodeId, opcode, propId, floatToBits(n.opacity), arg1, slabData, slabLen);
      }
      return;
    }

    case OP_HOST_SET_VISIBILITY: {
      auto it = nodes_.find(nodeId);
      if (it == nodes_.end()) return;
      auto& n = it->second;
      uint8_t nextVis = static_cast<uint8_t>(arg0 & 0xffu);
      if (n.visibility != nextVis) {
        if (n.visibility == 2 || nextVis == 2) layoutDirty_ = true;
        n.visibility = nextVis;
        syncMasonNodeFlags(n);
      }
      if (!shouldFlattenNode(n) && ensureNativeView(n) && backend_) {
        backend_->setHostProp(nodeId, opcode, propId, nextVis, arg1, slabData, slabLen);
      }
      return;
    }

    case OP_HOST_SET_CLIP: {
      auto it = nodes_.find(nodeId);
      if (it == nodes_.end()) return;
      auto& n = it->second;
      n.clipToBounds = (arg0 != 0);
      syncMasonNodeFlags(n);
      if (!shouldFlattenNode(n) && ensureNativeView(n) && backend_) {
        backend_->setHostProp(nodeId, opcode, propId, arg0, arg1, slabData, slabLen);
      }
      return;
    }

    case OP_HOST_SET_A11Y_I32: {
      auto it = nodes_.find(nodeId);
      if (it == nodes_.end()) return;
      auto& n = it->second;
      if (!n.a11y) n.a11y = std::make_unique<NsNodeA11y>();
      int32_t iv = static_cast<int32_t>(arg0);
      switch (propId) {
        case A11Y_ENABLED: n.a11y->enabled = (iv != 0); break;
        case A11Y_HIDDEN: n.a11y->hidden = (iv != 0); break;
        case A11Y_ROLE: n.a11y->role = iv; break;
        case A11Y_STATE: n.a11y->state = iv; break;
        case A11Y_LIVE_REGION: n.a11y->liveRegion = iv; break;
        case A11Y_HEADING: n.a11y->heading = (iv != 0); break;
        default: break;
      }
      syncMasonNodeFlags(n);
      if (!shouldFlattenNode(n) && ensureNativeView(n) && backend_) {
        backend_->applyNodeA11y(nodeId, *n.a11y);
      }
      return;
    }

    case OP_HOST_SET_A11Y_STR: {
      auto it = nodes_.find(nodeId);
      if (it == nodes_.end()) return;
      auto& n = it->second;
      if (!n.a11y) n.a11y = std::make_unique<NsNodeA11y>();
      std::string str = (slabData && slabLen > 0u)
        ? std::string(reinterpret_cast<const char*>(slabData), slabLen)
        : std::string();
      switch (propId) {
        case A11Y_LABEL: n.a11y->label = std::move(str); break;
        case A11Y_HINT: n.a11y->hint = std::move(str); break;
        case A11Y_VALUE: n.a11y->value = std::move(str); break;
        case A11Y_IDENTIFIER: n.a11y->identifier = std::move(str); break;
        default: break;
      }
      syncMasonNodeFlags(n);
      if (!shouldFlattenNode(n) && ensureNativeView(n) && backend_) {
        backend_->applyNodeA11y(nodeId, *n.a11y);
      }
      return;
    }

    case OP_HOST_ANIM_SUBMIT: {
      auto it = nodes_.find(nodeId);
      if (it == nodes_.end() || !slabData || slabLen < anim::kHeaderBytes) return;
      auto& n = it->second;
      n.hasTransform = true;
      syncMasonNodeFlags(n);
      ensureNativeView(n);
      animEngine_.submitBinary(nodeId, slabData, static_cast<size_t>(slabLen));
      if (backend_) {
        backend_->setAnimationTickActive(animEngine_.hasRunnable());
      }
      dirty_ = true;
      return;
    }

    case OP_HOST_ANIM_CONTROL: {
      animEngine_.control(nodeId, propId, arg0, arg1);
      if (backend_) {
        backend_->setAnimationTickActive(animEngine_.hasRunnable());
      }
      dirty_ = true;
      return;
    }

    case OP_HOST_ADOPT_VIEW: {
      auto it = nodes_.find(nodeId);
      if (it == nodes_.end() || !backend_) return;
      auto& n = it->second;
      NsNativeViewHandle handle = static_cast<NsNativeViewHandle>(
        (static_cast<uint64_t>(arg1) << 32) | static_cast<uint64_t>(arg0)
      );
      if (backend_->adoptNativeView(nodeId, handle)) {
        n.hasNativeView = (handle != 0);
        n.isAdoptedView = (handle != 0);
        n.attachedNativeParentId = UINT32_MAX;
        syncMasonNodeFlags(n);
        treeHierarchyDirty_ = true;
        layoutDirty_ = true;
      }
      return;
    }

    case OP_HOST_SET_TRANSFORM: {
      auto it = nodes_.find(nodeId);
      if (it == nodes_.end()) return;
      auto& n = it->second;
      float v = bitsToFloat(arg0);
      switch (propId) {
        case TF_TRANSLATE_X: n.translateX = v; n.hasTransform = true; break;
        case TF_TRANSLATE_Y: n.translateY = v; n.hasTransform = true; break;
        case TF_SCALE_X: n.scaleX = v; n.hasTransform = true; break;
        case TF_SCALE_Y: n.scaleY = v; n.hasTransform = true; break;
        case TF_ROTATE: n.rotate = v; n.hasTransform = true; break;
        case TF_ROTATE_X: n.rotateX = v; n.hasTransform = true; break;
        case TF_ROTATE_Y: n.rotateY = v; n.hasTransform = true; break;
        case TF_ORIGIN_X: n.originX = v; break;
        case TF_ORIGIN_Y: n.originY = v; break;
        case TF_RESET:
          n.translateX = 0.0f;
          n.translateY = 0.0f;
          n.scaleX = 1.0f;
          n.scaleY = 1.0f;
          n.rotate = 0.0f;
          n.rotateX = 0.0f;
          n.rotateY = 0.0f;
          n.originX = 0.5f;
          n.originY = 0.5f;
          n.hasTransform = false;
          break;
        default:
          n.hasTransform = true;
          break;
      }
      syncMasonNodeFlags(n);
      if (!shouldFlattenNode(n) && ensureNativeView(n) && backend_) {
        backend_->setHostProp(nodeId, opcode, propId, arg0, arg1, slabData, slabLen);
      }
      layoutDirty_ = true;
      return;
    }

    default:
      break;
  }

  // Widget opcodes (0xA0..0xFF)
  auto it = nodes_.find(nodeId);
  if (it == nodes_.end()) return;
  auto& n = it->second;

  if (opcode == WOP_DYNAMIC) {
    if (ensureNativeView(n) && backend_) {
      backend_->setDynamicWidgetProp(nodeId, propId, arg0, arg1, slabData, slabLen);
    }
    if (mason_) ns_mason_mark_dirty(mason_, nodeId);
    layoutDirty_ = true;
    return;
  }

  if (opcode == WOP_VIEW || (opcode >= WOP_STD_CONTENT && opcode <= WOP_STD_ABSOLUTE) || opcode == WOP_STD_VIEW_HOST) {
    switch (propId) {
      case VP_CORNER_RADIUS:
        n.cornerRadius = std::max(0.0f, bitsToFloat(arg0));
        syncMasonNodeFlags(n);
        if (!shouldFlattenNode(n) && ensureNativeView(n) && backend_) {
          backend_->setWidgetProp(nodeId, opcode, propId, floatToBits(n.cornerRadius), arg1);
        }
        break;
      case VP_BORDER_WIDTH:
        n.borderWidth = std::max(0.0f, bitsToFloat(arg0));
        if (mason_) {
          ns_mason_set_edge_f32(
            mason_, nodeId, NS_MASON_PROP_BORDER, NS_MASON_EDGE_ALL, n.borderWidth, NS_MASON_UNIT_POINTS
          );
        }
        syncMasonNodeFlags(n);
        if (!shouldFlattenNode(n) && ensureNativeView(n) && backend_) {
          backend_->setWidgetProp(nodeId, opcode, propId, floatToBits(n.borderWidth), arg1);
        }
        layoutDirty_ = true;
        break;
      case VP_BORDER_COLOR:
        n.borderColor = arg0;
        syncMasonNodeFlags(n);
        if (!shouldFlattenNode(n) && ensureNativeView(n) && backend_) {
          backend_->setWidgetProp(nodeId, opcode, propId, arg0, arg1);
        }
        break;
      case VP_FRAME_POS:
        n.manualFrame = true;
        n.x = bitsToFloat(arg0);
        n.y = bitsToFloat(arg1);
        layoutDirty_ = true;
        break;
      case VP_FRAME_SIZE:
        n.manualFrame = true;
        n.width = std::max(0.0f, bitsToFloat(arg0));
        n.height = std::max(0.0f, bitsToFloat(arg1));
        layoutDirty_ = true;
        break;
      case VP_TAP_ENABLED:
        n.tapEnabled = (arg0 != 0);
        syncMasonNodeFlags(n);
        if (!shouldFlattenNode(n) && ensureNativeView(n) && backend_) {
          backend_->setWidgetProp(nodeId, opcode, propId, arg0, arg1);
        }
        break;
      case VP_GRID_ROWS_SPEC:
      case VP_MASON_GRID_TEMPLATE_ROWS:
        if (slabData && mason_) {
          ns_mason_set_style_str(
            mason_, nodeId, NS_MASON_PROP_GRID_TEMPLATE_ROWS,
            reinterpret_cast<const char*>(slabData), static_cast<size_t>(slabLen)
          );
          layoutDirty_ = true;
        }
        break;
      case VP_GRID_COLS_SPEC:
      case VP_MASON_GRID_TEMPLATE_COLS:
        if (slabData && mason_) {
          ns_mason_set_style_str(
            mason_, nodeId, NS_MASON_PROP_GRID_TEMPLATE_COLS,
            reinterpret_cast<const char*>(slabData), static_cast<size_t>(slabLen)
          );
          layoutDirty_ = true;
        }
        break;
      case VP_MASON_GRID_COLUMN:
        if (slabData && mason_) {
          ns_mason_set_style_str(mason_, nodeId, NS_MASON_PROP_GRID_COLUMN,
            reinterpret_cast<const char*>(slabData), static_cast<size_t>(slabLen));
          layoutDirty_ = true;
        }
        break;
      case VP_MASON_GRID_ROW:
        if (slabData && mason_) {
          ns_mason_set_style_str(mason_, nodeId, NS_MASON_PROP_GRID_ROW_SHORTHAND,
            reinterpret_cast<const char*>(slabData), static_cast<size_t>(slabLen));
          layoutDirty_ = true;
        }
        break;
      case VP_MASON_GRID_AUTO_FLOW:
        if (slabData && mason_) {
          ns_mason_set_style_str(mason_, nodeId, NS_MASON_PROP_GRID_AUTO_FLOW,
            reinterpret_cast<const char*>(slabData), static_cast<size_t>(slabLen));
          layoutDirty_ = true;
        }
        break;
      case VP_MASON_GRID_AUTO_ROWS:
        if (slabData && mason_) {
          ns_mason_set_style_str(mason_, nodeId, NS_MASON_PROP_GRID_AUTO_ROWS,
            reinterpret_cast<const char*>(slabData), static_cast<size_t>(slabLen));
          layoutDirty_ = true;
        }
        break;
      case VP_MASON_GRID_AUTO_COLS:
        if (slabData && mason_) {
          ns_mason_set_style_str(mason_, nodeId, NS_MASON_PROP_GRID_AUTO_COLS,
            reinterpret_cast<const char*>(slabData), static_cast<size_t>(slabLen));
          layoutDirty_ = true;
        }
        break;
      case VP_MASON_GRID_TEMPLATE_AREAS:
        if (slabData && mason_) {
          ns_mason_set_style_str(mason_, nodeId, NS_MASON_PROP_GRID_TEMPLATE_AREAS,
            reinterpret_cast<const char*>(slabData), static_cast<size_t>(slabLen));
          layoutDirty_ = true;
        }
        break;
      case VP_MASON_GRID_AREA:
        if (slabData && mason_) {
          ns_mason_set_style_str(mason_, nodeId, NS_MASON_PROP_GRID_AREA,
            reinterpret_cast<const char*>(slabData), static_cast<size_t>(slabLen));
          layoutDirty_ = true;
        }
        break;
      case VP_MASON_CSS_BLOCK:
        if (slabData && slabLen > 0u) {
          dispatchCommand(OP_APPLY_CSS_BLOCK, kCmdFlagSlabPayload, 0, nodeId, arg0, arg1, slabData, slabLen);
        }
        break;
      default:
        if (n.hasNativeView && backend_) {
          if (slabData) {
            backend_->setWidgetStringProp(
              nodeId, opcode, propId, std::string(reinterpret_cast<const char*>(slabData), slabLen)
            );
          } else {
            backend_->setWidgetProp(nodeId, opcode, propId, arg0, arg1);
          }
        }
        break;
    }
    return;
  }

  // Ensure all leaf widgets & scroll views have their real native view materialized
  if (!ensureNativeView(n) || !backend_) return;

  // Normalize framework INPUT_WIDGET_PROPS (protocol.ts) onto canonical DesktopTextProp/DesktopInputProp
  // ONLY for framework-created `WOP_INPUT` nodes (compat-mount creates `WOP_STD_TEXT_FIELD/VIEW/SEARCH_BAR`
  // and emits `DesktopTextProp` 1..10 + `DesktopInputProp` 20..25 on `WOP_INPUT`).
  if (opcode == WOP_INPUT && n.widgetOpcode == WOP_INPUT) {
    if (propId == 2 && slabData != nullptr) {
      backend_->setWidgetStringProp(
        nodeId, opcode, IP_HINT, std::string(reinterpret_cast<const char*>(slabData), slabLen)
      );
      return;
    }
    if (propId == 4) { backend_->setWidgetProp(nodeId, opcode, IP_SECURE, arg0, arg1); return; }
    if (propId == 5) { backend_->setWidgetProp(nodeId, opcode, IP_EDITABLE, arg0, arg1); return; }
    if (propId == 6) { backend_->setWidgetProp(nodeId, opcode, IP_MAX_LENGTH, arg0, arg1); return; }
    if (propId == 7) { backend_->setWidgetProp(nodeId, opcode, IP_FOCUS, arg0, arg1); return; }
    if (propId == 8) {
      float fs = bitsToFloat(arg0);
      if (std::isfinite(fs) && fs >= 4.0f && fs <= 512.0f) {
        backend_->setWidgetProp(nodeId, opcode, TP_FONT_SIZE, arg0, arg1);
        if (mason_) ns_mason_mark_dirty(mason_, nodeId);
        layoutDirty_ = true;
      } else {
        backend_->setWidgetProp(nodeId, opcode, TP_TEXT_WRAP, arg0, arg1);
      }
      return;
    }
    if (propId == 9 && slabData == nullptr) {
      backend_->setWidgetProp(nodeId, opcode, TP_COLOR, arg0, arg1);
      return;
    }
    if (propId == 10) { backend_->setWidgetProp(nodeId, opcode, IP_PLACEHOLDER_COLOR, arg0, arg1); return; }
  }

  // ScrollView orientation & offsets also mirror onto NsDesktopNode for Mason layout + world rects
  if (opcode == WOP_SCROLL || opcode == WOP_STD_SCROLL) {
    if (propId == SCP_ORIENTATION) {
      n.scrollOrientation = static_cast<int>(arg0);
      if (mason_) {
        ns_mason_set_style_i32(mason_, nodeId, NS_MASON_PROP_ORIENTATION, n.scrollOrientation);
      }
      layoutDirty_ = true;
    } else if (propId == SCP_SCROLL_X) {
      n.scrollX = std::max(0.0f, bitsToFloat(arg0));
    } else if (propId == SCP_SCROLL_Y) {
      n.scrollY = std::max(0.0f, bitsToFloat(arg0));
    } else if (propId == SCP_SCROLL_TO) {
      n.scrollX = std::max(0.0f, bitsToFloat(arg0));
      n.scrollY = std::max(0.0f, bitsToFloat(arg1));
    } else if (propId == SCP_CONTENT_SIZE) {
      n.contentWidth = std::max(0.0f, bitsToFloat(arg0));
      n.contentHeight = std::max(0.0f, bitsToFloat(arg1));
    }
  }

  // Forward string or numeric widget property to the real OS platform view
  if (slabData != nullptr) {
    std::string str(reinterpret_cast<const char*>(slabData), slabLen);
    backend_->setWidgetStringProp(nodeId, opcode, propId, str);
  } else {
    backend_->setWidgetProp(nodeId, opcode, propId, arg0, arg1);
  }

  // Mark Mason layout dirty when intrinsic size could change
  bool affectsMeasure = false;
  if (opcode == WOP_TEXT || opcode == WOP_STD_LABEL ||
      opcode == WOP_BUTTON || opcode == WOP_STD_BUTTON ||
      opcode == WOP_INPUT || opcode == WOP_STD_TEXT_FIELD ||
      opcode == WOP_STD_TEXT_VIEW || opcode == WOP_STD_SEARCH_BAR) {
    affectsMeasure = (propId == TP_TEXT || propId == TP_FONT_SIZE || propId == TP_FONT_WEIGHT ||
                      propId == TP_FONT_FAMILY || propId == TP_TEXT_WRAP || propId == TP_MAX_LINES ||
                      propId == IP_HINT);
  } else if (opcode == WOP_IMAGE || opcode == WOP_STD_IMAGE) {
    affectsMeasure = (propId == IMP_SRC);
  }
  if (affectsMeasure) {
    if (mason_) ns_mason_mark_dirty(mason_, nodeId);
    layoutDirty_ = true;
  }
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
