#include "NsDesktopEngine.h"

#include <algorithm>
#include <chrono>
#include <cmath>
#include <cstdio>
#include <cstring>
#include <mutex>
#include <sstream>

#ifdef NS_HAS_GENERATED_PLUGINS
#include "ns_generated_plugins.h"
#endif

namespace ns::desktop {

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

namespace {
std::mutex& shutdownHooksMutex() {
  static auto* m = new std::mutex();
  return *m;
}
std::vector<NsPlatformShutdownHookFn>& shutdownHooksList() {
  static auto* v = new std::vector<NsPlatformShutdownHookFn>();
  return *v;
}
} // namespace

void nsRegisterPlatformShutdownHook(NsPlatformShutdownHookFn fn) noexcept {
  if (!fn) return;
  try {
    std::lock_guard<std::mutex> lock(shutdownHooksMutex());
    auto& hooks = shutdownHooksList();
    if (std::find(hooks.begin(), hooks.end(), fn) == hooks.end()) {
      hooks.push_back(fn);
    }
  } catch (...) {
  }
}

void nsInvokePlatformShutdownHooks() noexcept {
  std::vector<NsPlatformShutdownHookFn> snapshot;
  try {
    std::lock_guard<std::mutex> lock(shutdownHooksMutex());
    snapshot = shutdownHooksList();
    shutdownHooksList().clear();
  } catch (...) {
    return;
  }
  for (auto it = snapshot.rbegin(); it != snapshot.rend(); ++it) {
    if (*it) (*it)();
  }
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
  frameCount_ = 0;
  lastLayoutMs_ = 0.0;
  lastFlushMs_ = 0.0;
  lastRenderMs_ = 0.0;
  maxFrameMs_ = 0.0;
  droppedFrames_ = 0;
  totalFlushes_ = 0;
  frameRingHead_ = 0;
  frameRingCount_ = 0;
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

void NsDesktopEngine::recordFrameTimeMs(double frameMs) {
  if (!std::isfinite(frameMs) || frameMs < 0.0) return;
  frameTimesMs_[frameRingHead_] = frameMs;
  frameRingHead_ = (frameRingHead_ + 1u) % kFrameRingCapacity;
  if (frameRingCount_ < kFrameRingCapacity) {
    ++frameRingCount_;
  }
  if (frameMs > maxFrameMs_) {
    maxFrameMs_ = frameMs;
  }
  if (frameMs > 16.67) {
    ++droppedFrames_;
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
  s.lastFlushMs = lastFlushMs_;
  s.lastRenderMs = lastRenderMs_;
  s.maxFrameMs = maxFrameMs_;
  s.droppedFrames = droppedFrames_;
  s.totalFlushes = totalFlushes_;

  if (frameRingCount_ > 0u) {
    double sorted[kFrameRingCapacity];
    const size_t n = frameRingCount_;
    for (size_t i = 0; i < n; ++i) {
      sorted[i] = frameTimesMs_[i];
    }
    std::sort(sorted, sorted + n);
    auto pct = [n, &sorted](double q) -> double {
      const size_t idx = std::min<size_t>(
        n - 1u,
        static_cast<size_t>(std::ceil(q * static_cast<double>(n))) > 0u
          ? static_cast<size_t>(std::ceil(q * static_cast<double>(n))) - 1u
          : 0u
      );
      return sorted[idx];
    };
    s.p50FrameMs = pct(0.50);
    s.p95FrameMs = pct(0.95);
    s.p99FrameMs = pct(0.99);
  }

  if (backend_) {
    backend_->getBackendCssStats(s.cssRebuildCount, s.cssRebuildMs);
  }
  s.displayBackend = backend_ ? backend_->getDisplayBackend() : "platform";
  s.measureCalls = masonMeasureCalls_;
  s.measureCacheHits = masonMeasureCacheHits_;
  s.flattenedNodes = masonFlattenedNodes_;
  s.layoutEngine = "mason";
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

void NsDesktopEngine::setAnimatorDurationScale(float scale) {
  animEngine_.setDurationScale(scale);
  if (backend_) {
    backend_->setAnimationTickActive(animEngine_.hasRunnable());
  }
}

namespace {

const char* roleNameForNode(const NsDesktopNode& n) {
  if (n.a11y && n.a11y->role != A11Y_ROLE_NONE) {
    switch (n.a11y->role) {
      case A11Y_ROLE_BUTTON: return "button";
      case A11Y_ROLE_LINK: return "link";
      case A11Y_ROLE_HEADER: return "header";
      case A11Y_ROLE_IMAGE: return "image";
      case A11Y_ROLE_IMAGE_BUTTON: return "imageButton";
      case A11Y_ROLE_SEARCH: return "search";
      case A11Y_ROLE_SUMMARY: return "summary";
      case A11Y_ROLE_STATIC_TEXT: return "text";
      case A11Y_ROLE_ADJUSTABLE: return "slider";
      case A11Y_ROLE_CHECKBOX: return "checkbox";
      case A11Y_ROLE_SWITCH: return "switch";
      case A11Y_ROLE_RADIO_BUTTON: return "radio";
      case A11Y_ROLE_TAB: return "tab";
      case A11Y_ROLE_PROGRESS_BAR: return "progress";
      case A11Y_ROLE_SPIN_BUTTON: return "spinButton";
      default: break;
    }
  }
  switch (n.kind) {
    case NodeKind::Text: return "text";
    case NodeKind::Button: return "button";
    case NodeKind::Input: return "input";
    case NodeKind::Switch: return "switch";
    case NodeKind::Slider: return "slider";
    case NodeKind::Progress: return "progress";
    case NodeKind::ActivityIndicator: return "activityIndicator";
    case NodeKind::Scroll: return "scroll";
    case NodeKind::Image: return "image";
    case NodeKind::Dynamic: return "dynamic";
    default: return "view";
  }
}

} // namespace

void NsDesktopEngine::appendNodeTreeJson(uint32_t nodeId, std::string& out) const {
  auto it = nodes_.find(nodeId);
  if (it == nodes_.end()) {
    out.append("null");
    return;
  }
  const auto& n = it->second;
  NsRect rc{};
  computeNodeWorldRect(nodeId, rc);
  const bool visible = (n.visibility == 0 && n.display != 2 && n.opacity > 0.0f);
  const std::string testId = n.a11y ? n.a11y->identifier : std::string();
  const std::string label = n.a11y ? n.a11y->label : std::string();
  const std::string cls = (backend_ && n.hasNativeView) ? backend_->getNativeViewClass(nodeId) : std::string();

  char numBuf[192];
  std::snprintf(
    numBuf,
    sizeof(numBuf),
    "{\"nodeId\":%u,\"parentId\":%u,\"x\":%.2f,\"y\":%.2f,\"width\":%.2f,\"height\":%.2f,\"visible\":%s,\"gestureMask\":%u,",
    n.id,
    n.parentId,
    static_cast<double>(rc.x),
    static_cast<double>(rc.y),
    static_cast<double>(rc.width),
    static_cast<double>(rc.height),
    visible ? "true" : "false",
    n.gestureMask
  );
  out.append(numBuf);
  out.append("\"testId\":\""); out.append(escapeJson(testId));
  out.append("\",\"label\":\""); out.append(escapeJson(label));
  out.append("\",\"role\":\""); out.append(roleNameForNode(n));
  out.append("\",\"text\":\""); out.append(escapeJson(n.text));
  out.append("\",\"className\":\""); out.append(escapeJson(cls));
  out.append("\",\"children\":[");
  for (size_t i = 0; i < n.children.size(); ++i) {
    if (i > 0) out.push_back(',');
    appendNodeTreeJson(n.children[i], out);
  }
  out.append("]}");
}

std::string NsDesktopEngine::dumpTreeJson() {
  ensureLayoutUpToDate();
  if (backend_) {
    std::string custom = backend_->dumpTreeJson();
    if (!custom.empty()) return custom;
  }
  if (rootId_ == 0 || nodes_.find(rootId_) == nodes_.end()) {
    return "{}";
  }
  std::string out;
  out.reserve(nodes_.size() * 192u + 64u);
  appendNodeTreeJson(rootId_, out);
  return out;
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
  const auto t0 = std::chrono::steady_clock::now();
  ensureLayoutUpToDate();
  const auto tPre = std::chrono::steady_clock::now();
  if (backend_) {
    backend_->flushPresentation();
  }
  const auto t1 = std::chrono::steady_clock::now();
  lastRenderMs_ = std::chrono::duration<double, std::milli>(t1 - tPre).count();
  const double totalFrameMs = std::chrono::duration<double, std::milli>(t1 - t0).count();
  recordFrameTimeMs(totalFrameMs);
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

bool NsDesktopEngine::captureBurstFrames(
  uint32_t count,
  uint32_t intervalMs,
  const std::string& outDir,
  std::vector<std::string>& outPaths,
  std::string& errOut
) {
  ensureLayoutUpToDate();
  if (!backend_) {
    errOut = "Cannot capture burst frames: window backend is closed";
    return false;
  }
  backend_->flushPresentation();
  return backend_->captureBurstFrames(count, intervalMs, outDir, outPaths, errOut);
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
  if (n.gestureMask != 0u) {
    backend_->setGestureMask(n.id, n.gestureMask, n.swipeDirectionMask);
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

} // namespace ns::desktop
