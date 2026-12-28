#include "NsDesktopEngine.h"

#include <algorithm>
#include <atomic>
#include <chrono>
#include <cmath>
#include <cstring>

namespace ns::desktop {

namespace {

constexpr float kPiF = 3.14159265358979323846f;

// Canonical cross-platform virtual key codes (Win32/DOM VK + X11/GDK keysyms)
constexpr uint32_t kVkBack = 0x08u;
constexpr uint32_t kVkEscape = 0x1bu;
constexpr uint32_t kVkEnd = 0x23u;
constexpr uint32_t kVkHome = 0x24u;
constexpr uint32_t kVkLeft = 0x25u;
constexpr uint32_t kVkRight = 0x27u;
constexpr uint32_t kVkDelete = 0x2eu;

constexpr uint32_t kGdkBackSpace = 0xff08u;
constexpr uint32_t kGdkEscape = 0xff1bu;
constexpr uint32_t kGdkHome = 0xff50u;
constexpr uint32_t kGdkLeft = 0xff51u;
constexpr uint32_t kGdkRight = 0xff53u;
constexpr uint32_t kGdkEnd = 0xff57u;
constexpr uint32_t kGdkDelete = 0xffffu;

float clamp01(float v) {
  return v < 0.0f ? 0.0f : (v > 1.0f ? 1.0f : v);
}

uint32_t lerpRgba(uint32_t c0, uint32_t c1, float t) {
  auto lerpChan = [t](uint32_t a, uint32_t b, int shift) -> uint32_t {
    float ca = static_cast<float>((a >> shift) & 0xffu);
    float cb = static_cast<float>((b >> shift) & 0xffu);
    return static_cast<uint32_t>(std::round(ca + (cb - ca) * t)) & 0xffu;
  };
  return (lerpChan(c0, c1, 24) << 24) |
         (lerpChan(c0, c1, 16) << 16) |
         (lerpChan(c0, c1, 8) << 8) |
         lerpChan(c0, c1, 0);
}

} // namespace

uint64_t NsDesktopEngine::monotonicMs() {
  using namespace std::chrono;
  return static_cast<uint64_t>(
    duration_cast<milliseconds>(steady_clock::now().time_since_epoch()).count());
}

float NsDesktopEngine::bitsToFloat(uint32_t bits) {
  float f = 0.0f;
  std::memcpy(&f, &bits, sizeof(float));
  return f;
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
    default:
      return NodeKind::Container;
  }
}

LayoutKind NsDesktopEngine::layoutKindForOpcode(uint8_t opcode) {
  switch (opcode) {
    case WOP_VIEW:
    case WOP_STD_FLEX:
    case WOP_STD_VIEW_HOST:
      return LayoutKind::Flex;
    case WOP_STD_CONTENT:
      return LayoutKind::Content;
    case WOP_STD_STACK:
      return LayoutKind::Stack;
    case WOP_STD_GRID:
      return LayoutKind::Grid;
    case WOP_STD_DOCK:
      return LayoutKind::Dock;
    case WOP_STD_WRAP:
      return LayoutKind::Wrap;
    case WOP_STD_ABSOLUTE:
      return LayoutKind::Absolute;
    case WOP_SCROLL:
    case WOP_STD_SCROLL:
      return LayoutKind::Scroll;
    default:
      return LayoutKind::Leaf;
  }
}

NsMat2D NsDesktopEngine::computeLocalTransform(const NsDesktopNode& n) {
  return NsMat2D::fromTransform(
    static_cast<double>(n.x + n.translateX),
    static_cast<double>(n.y + n.translateY),
    static_cast<double>(n.scaleX),
    static_cast<double>(n.scaleY),
    static_cast<double>(n.rotateDeg),
    static_cast<double>(n.width * n.originX),
    static_cast<double>(n.height * n.originY)
  );
}

NsTextStyle NsDesktopEngine::makeTextStyle(const NsDesktopNode& n) {
  NsTextStyle s{};
  s.fontFamily = n.fontFamily;
  s.fontSize = n.fontSize > 0.0f ? n.fontSize : 14.0f;
  s.fontWeight = n.fontWeight;
  s.italic = n.fontItalic;
  s.textAlign = n.textAlign;
  s.verticalAlign = n.verticalAlign;
  s.textWrap = n.textWrap;
  s.maxLines = n.maxLines;
  return s;
}

NsThemeStyle NsDesktopEngine::themeStyle() const {
  return backend_ ? backend_->getThemeStyle() : NsThemeStyle::Fluent;
}

NsDesktopEngine::NsDesktopEngine() {
  lastAnimTickMs_ = monotonicMs();
  caretResetMs_ = lastAnimTickMs_;
}

NsDesktopEngine::~NsDesktopEngine() {
  destroyWindow();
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

  backend_ = nsCreatePlatformWindowBackend(this);
  if (!backend_) {
    errOut = "nsCreatePlatformWindowBackend returned null";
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

  open_ = backend_->isOpen();
  dirty_ = true;
  layoutDirty_ = true;
  return true;
}

void NsDesktopEngine::destroyWindow() {
  open_ = false;
  nodes_.clear();
  rootId_ = 0;
  hoveredNodeId_ = 0;
  pressedNodeId_ = 0;
  focusedNodeId_ = 0;
  activeSliderId_ = 0;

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
    backend_->requestRedraw();
  }
}

void NsDesktopEngine::resize(int dipWidth, int dipHeight) {
  int w = std::max(minWidth_, dipWidth);
  int h = std::max(minHeight_, dipHeight);
  clientWidthDip_ = static_cast<float>(w);
  clientHeightDip_ = static_cast<float>(h);
  layoutDirty_ = true;
  dirty_ = true;
  if (backend_) {
    backend_->resize(w, h);
    backend_->requestRedraw();
  }
}

NsDesktopStats NsDesktopEngine::getStats() const {
  NsDesktopStats s{};
  s.open = open_;
  s.nodeCount = static_cast<uint32_t>(nodes_.size());
  s.frameCount = frameCount_;
  s.width = clientWidthDip_;
  s.height = clientHeightDip_;
  s.dpiScale = backend_ ? backend_->getDpiScale() : 1.0f;
  s.lastLayoutMs = lastLayoutMs_;
  s.displayBackend = backend_ ? backend_->getDisplayBackend() : "offscreen";
  return s;
}

NsTextMetrics NsDesktopEngine::measureText(
  const std::string& utf8Text,
  float fontSize,
  const std::string& fontFamily,
  int fontWeight,
  bool italic,
  float maxWidth
) {
  NsDesktopNode tmp{};
  tmp.kind = NodeKind::Text;
  tmp.text = utf8Text;
  tmp.fontSize = fontSize > 0.0f ? fontSize : 14.0f;
  tmp.fontFamily = fontFamily;
  tmp.fontWeight = fontWeight;
  tmp.fontItalic = italic;
  tmp.textWrap = (maxWidth > 0.0f && std::isfinite(maxWidth));
  return measureNodeTextIntrinsic(tmp, maxWidth);
}

void NsDesktopEngine::render() {
  ensureLayoutUpToDate();
  if (backend_) {
    backend_->renderWith(*this);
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
  return backend_->captureScreenshot(utf8PngPath, *this, errOut);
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
  if (hoveredNodeId_ == nodeId) hoveredNodeId_ = 0;
  if (pressedNodeId_ == nodeId) pressedNodeId_ = 0;
  if (focusedNodeId_ == nodeId) focusedNodeId_ = 0;
  if (activeSliderId_ == nodeId) activeSliderId_ = 0;
  if (rootId_ == nodeId) rootId_ = 0;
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
      n.layoutKind = layoutKindForOpcode(wop);
      if (wop == WOP_STD_WRAP) {
        n.orientation = 1; // WrapLayout defaults to horizontal
      }
      if (n.kind == NodeKind::Button) {
        n.textAlign = 1;
        n.verticalAlign = 1;
        n.tapEnabled = true;
      } else if (n.kind == NodeKind::Input) {
        n.textAlign = 0;
        n.verticalAlign = 1;
      } else if (n.kind == NodeKind::Scroll) {
        n.clipToBounds = true;
      }
      nodes_.emplace(nodeId, std::move(n));
      layoutDirty_ = true;
      return;
    }

    case OP_DESTROY_NODE:
      destroyNodeRecursive(nodeId);
      layoutDirty_ = true;
      return;

    case OP_APPEND_CHILD: {
      auto pit = nodes_.find(nodeId);
      auto cit = nodes_.find(arg0);
      if (pit == nodes_.end() || cit == nodes_.end() || nodeId == arg0) return;
      detachFromParent(arg0);
      pit->second.children.push_back(arg0);
      cit->second.parentId = nodeId;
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
      layoutDirty_ = true;
      return;
    }

    case OP_SET_ROOT:
      rootId_ = nodeId;
      layoutDirty_ = true;
      return;

    case OP_MARK_DIRTY:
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
      switch (propId) {
        case SP_WIDTH: n.styleWidth = {arg1, v}; break;
        case SP_HEIGHT: n.styleHeight = {arg1, v}; break;
        case SP_MIN_WIDTH: n.styleMinWidth = {arg1, v}; break;
        case SP_MIN_HEIGHT: n.styleMinHeight = {arg1, v}; break;
        case SP_MAX_WIDTH: n.styleMaxWidth = {arg1, v}; break;
        case SP_MAX_HEIGHT: n.styleMaxHeight = {arg1, v}; break;
        case SP_FLEX_GROW: n.flexGrow = v; break;
        case SP_FLEX_SHRINK: n.flexShrink = v; break;
        case SP_FLEX_BASIS: n.flexBasis = {arg1, v}; break;
        case SP_GAP: n.gap = std::max(0.0f, v); break;
        case SP_ROW_GAP: n.rowGap = std::max(0.0f, v); break;
        case SP_COLUMN_GAP: n.columnGap = std::max(0.0f, v); break;
        case SP_ABS_LEFT: n.absLeft = v; break;
        case SP_ABS_TOP: n.absTop = v; break;
        case SP_WRAP_ITEM_WIDTH: n.wrapItemWidth = v; break;
        case SP_WRAP_ITEM_HEIGHT: n.wrapItemHeight = v; break;
        default: break;
      }
      layoutDirty_ = true;
      return;
    }

    case OP_LAYOUT_SET_I32: {
      auto it = nodes_.find(nodeId);
      if (it == nodes_.end()) return;
      auto& n = it->second;
      int iv = static_cast<int32_t>(arg0);
      switch (propId) {
        case SP_DISPLAY: n.display = iv; break;
        case SP_FLEX_DIRECTION: n.flexDirection = iv; break;
        case SP_FLEX_WRAP: n.flexWrap = iv; break;
        case SP_JUSTIFY_CONTENT: n.justifyContent = iv; break;
        case SP_ALIGN_ITEMS: n.alignItems = iv; break;
        case SP_ALIGN_SELF: n.alignSelf = iv; break;
        case SP_HORIZONTAL_ALIGNMENT: n.hAlign = iv; break;
        case SP_VERTICAL_ALIGNMENT: n.vAlign = iv; break;
        case SP_ORIENTATION: n.orientation = iv; break;
        case SP_GRID_ROW: n.gridRow = std::max(0, iv); break;
        case SP_GRID_COL: n.gridCol = std::max(0, iv); break;
        case SP_GRID_ROW_SPAN: n.gridRowSpan = std::max(1, iv); break;
        case SP_GRID_COL_SPAN: n.gridColSpan = std::max(1, iv); break;
        case SP_DOCK: n.dock = iv; break;
        case SP_STRETCH_LAST_CHILD: n.stretchLastChild = (iv != 0); break;
        case SP_FLEX_ORDER: n.flexOrder = iv; break;
        default: break;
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
        if (mask & EDGE_TOP) n.padTop = std::max(0.0f, v);
        if (mask & EDGE_RIGHT) n.padRight = std::max(0.0f, v);
        if (mask & EDGE_BOTTOM) n.padBottom = std::max(0.0f, v);
        if (mask & EDGE_LEFT) n.padLeft = std::max(0.0f, v);
      } else if (propId == SP_BORDER) {
        n.borderWidth = std::max(0.0f, v);
      }
      layoutDirty_ = true;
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
      layoutDirty_ = true;
      return;
    }

    case OP_HOST_SET_BG_COLOR: {
      auto it = nodes_.find(nodeId);
      if (it != nodes_.end()) it->second.bgColor = arg0;
      return;
    }

    case OP_HOST_SET_OPACITY: {
      auto it = nodes_.find(nodeId);
      if (it != nodes_.end()) it->second.opacity = clamp01(bitsToFloat(arg0));
      return;
    }

    case OP_HOST_SET_VISIBILITY: {
      auto it = nodes_.find(nodeId);
      if (it != nodes_.end()) {
        uint8_t nextVis = static_cast<uint8_t>(arg0 & 0xffu);
        if (it->second.visibility != nextVis) {
          if (it->second.visibility == 2 || nextVis == 2) layoutDirty_ = true;
          it->second.visibility = nextVis;
        }
      }
      return;
    }

    case OP_HOST_SET_CLIP: {
      auto it = nodes_.find(nodeId);
      if (it != nodes_.end()) it->second.clipToBounds = (arg0 != 0);
      return;
    }

    case OP_HOST_SET_TRANSFORM: {
      auto it = nodes_.find(nodeId);
      if (it == nodes_.end()) return;
      auto& n = it->second;
      float v = bitsToFloat(arg0);
      switch (propId) {
        case TF_TRANSLATE_X: n.translateX = v; break;
        case TF_TRANSLATE_Y: n.translateY = v; break;
        case TF_SCALE_X: n.scaleX = v; break;
        case TF_SCALE_Y: n.scaleY = v; break;
        case TF_ROTATE: n.rotateDeg = v; break;
        case TF_ORIGIN_X: n.originX = v; break;
        case TF_ORIGIN_Y: n.originY = v; break;
        case TF_RESET:
          n.translateX = 0.0f;
          n.translateY = 0.0f;
          n.scaleX = 1.0f;
          n.scaleY = 1.0f;
          n.rotateDeg = 0.0f;
          n.originX = 0.5f;
          n.originY = 0.5f;
          break;
        default: break;
      }
      return;
    }

    default:
      break;
  }

  // Widget opcodes (0xA0..0xFF)
  auto it = nodes_.find(nodeId);
  if (it == nodes_.end()) return;
  auto& n = it->second;

  if (opcode == WOP_VIEW || (opcode >= WOP_STD_CONTENT && opcode <= WOP_STD_ABSOLUTE) || opcode == WOP_STD_VIEW_HOST) {
    switch (propId) {
      case VP_CORNER_RADIUS: n.cornerRadius = std::max(0.0f, bitsToFloat(arg0)); break;
      case VP_BORDER_WIDTH: n.borderWidth = std::max(0.0f, bitsToFloat(arg0)); layoutDirty_ = true; break;
      case VP_BORDER_COLOR: n.borderColor = arg0; break;
      case VP_FRAME_POS:
        n.manualFrame = true;
        n.x = bitsToFloat(arg0);
        n.y = bitsToFloat(arg1);
        break;
      case VP_FRAME_SIZE:
        n.manualFrame = true;
        n.width = std::max(0.0f, bitsToFloat(arg0));
        n.height = std::max(0.0f, bitsToFloat(arg1));
        break;
      case VP_TAP_ENABLED: n.tapEnabled = (arg0 != 0); break;
      case VP_GRID_ROWS_SPEC:
        if (slabData) {
          n.gridRows = parseGridTrackSpecs(std::string(reinterpret_cast<const char*>(slabData), slabLen));
          layoutDirty_ = true;
        }
        break;
      case VP_GRID_COLS_SPEC:
        if (slabData) {
          n.gridCols = parseGridTrackSpecs(std::string(reinterpret_cast<const char*>(slabData), slabLen));
          layoutDirty_ = true;
        }
        break;
      default: break;
    }
    return;
  }

  if (opcode == WOP_TEXT || opcode == WOP_STD_LABEL ||
      opcode == WOP_BUTTON || opcode == WOP_STD_BUTTON ||
      opcode == WOP_INPUT || opcode == WOP_STD_TEXT_FIELD ||
      opcode == WOP_STD_TEXT_VIEW || opcode == WOP_STD_SEARCH_BAR) {
    switch (propId) {
      case TP_TEXT:
        n.text = slabData ? std::string(reinterpret_cast<const char*>(slabData), slabLen) : "";
        if (n.caretBytePos > n.text.size()) n.caretBytePos = n.text.size();
        layoutDirty_ = true;
        break;
      case TP_FONT_SIZE:
        n.fontSize = std::max(6.0f, bitsToFloat(arg0));
        layoutDirty_ = true;
        break;
      case TP_COLOR:
        n.textColor = arg0;
        break;
      case TP_TEXT_ALIGN:
        n.textAlign = static_cast<int>(arg0);
        break;
      case TP_MAX_LINES:
        n.maxLines = static_cast<int>(arg0);
        layoutDirty_ = true;
        break;
      case TP_FONT_WEIGHT:
        n.fontWeight = static_cast<int>(arg0);
        layoutDirty_ = true;
        break;
      case TP_FONT_ITALIC:
        n.fontItalic = (arg0 != 0);
        break;
      case TP_TEXT_WRAP:
        n.textWrap = (arg0 != 0);
        layoutDirty_ = true;
        break;
      case TP_FONT_FAMILY:
        if (slabData && slabLen > 0) {
          n.fontFamily.assign(reinterpret_cast<const char*>(slabData), slabLen);
          layoutDirty_ = true;
        }
        break;
      case TP_VERTICAL_ALIGN:
        n.verticalAlign = static_cast<int>(arg0);
        break;
      case IP_HINT:
        n.hint = slabData ? std::string(reinterpret_cast<const char*>(slabData), slabLen) : "";
        break;
      case IP_PLACEHOLDER_COLOR:
        n.placeholderColor = arg0;
        break;
      case IP_EDITABLE:
        n.editable = (arg0 != 0);
        break;
      case IP_SECURE:
        n.secure = (arg0 != 0);
        break;
      case IP_MAX_LENGTH:
        n.maxLength = static_cast<int>(arg0);
        break;
      default: break;
    }
    return;
  }

  if (opcode == WOP_SWITCH || opcode == WOP_STD_SWITCH) {
    switch (propId) {
      case SWP_CHECKED:
        n.checked = (arg0 != 0);
        if (!n.everRendered) n.thumbAnim = n.checked ? 1.0f : 0.0f;
        break;
      case SWP_ACCENT_COLOR:
        n.accentColor = arg0;
        break;
      case SWP_OFF_BG_COLOR:
        n.offBgColor = arg0;
        break;
      default: break;
    }
    return;
  }

  if (opcode == WOP_SLIDER || opcode == WOP_STD_SLIDER) {
    switch (propId) {
      case SLP_VALUE: n.value = bitsToFloat(arg0); break;
      case SLP_MIN_VALUE: n.minValue = bitsToFloat(arg0); break;
      case SLP_MAX_VALUE: n.maxValue = bitsToFloat(arg0); break;
      case SLP_ACCENT_COLOR: n.accentColor = arg0; break;
      default: break;
    }
    return;
  }

  if (opcode == WOP_PROGRESS || opcode == WOP_STD_PROGRESS) {
    switch (propId) {
      case PRP_VALUE: n.value = bitsToFloat(arg0); break;
      case PRP_MAX_VALUE: n.maxValue = std::max(0.0001f, bitsToFloat(arg0)); break;
      case PRP_ACCENT_COLOR: n.accentColor = arg0; break;
      case PRP_TRACK_COLOR: n.trackColor = arg0; break;
      default: break;
    }
    return;
  }

  if (opcode == WOP_ACTIVITY_INDICATOR || opcode == WOP_STD_ACTIVITY) {
    switch (propId) {
      case ACP_BUSY: n.busy = (arg0 != 0); break;
      case ACP_ACCENT_COLOR: n.accentColor = arg0; break;
      default: break;
    }
    return;
  }

  if (opcode == WOP_SCROLL || opcode == WOP_STD_SCROLL) {
    switch (propId) {
      case SCP_ORIENTATION: n.scrollOrientation = static_cast<int>(arg0); layoutDirty_ = true; break;
      case SCP_SCROLL_X: n.scrollX = bitsToFloat(arg0); clampScrollOffsets(n); break;
      case SCP_SCROLL_Y: n.scrollY = bitsToFloat(arg0); clampScrollOffsets(n); break;
      case SCP_SCROLL_TO:
        n.scrollX = bitsToFloat(arg0);
        n.scrollY = bitsToFloat(arg1);
        clampScrollOffsets(n);
        break;
      case SCP_SHOW_INDICATOR: n.showScrollbar = (arg0 != 0); break;
      case SCP_CONTENT_SIZE:
        n.contentWidth = std::max(0.0f, bitsToFloat(arg0));
        n.contentHeight = std::max(0.0f, bitsToFloat(arg1));
        clampScrollOffsets(n);
        break;
      default: break;
    }
    return;
  }

  if (opcode == WOP_IMAGE || opcode == WOP_STD_IMAGE) {
    switch (propId) {
      case IMP_SRC: {
        std::string next = slabData ? std::string(reinterpret_cast<const char*>(slabData), slabLen) : "";
        if (next != n.imageSrc) {
          n.imageSrc = std::move(next);
          n.imageDirty = true;
          n.imageNaturalW = 0.0f;
          n.imageNaturalH = 0.0f;
          layoutDirty_ = true;
        }
        break;
      }
      case IMP_STRETCH: n.imageStretch = static_cast<int>(arg0); break;
      case IMP_TINT_COLOR: n.tintColor = arg0; break;
      default: break;
    }
    return;
  }
}

/* ============================================================================
 * Shared Fluent / Adwaita Scene Painting (NsCanvas2D)
 * ============================================================================ */

void NsDesktopEngine::paintTree(NsCanvas2D& canvas) {
  ensureLayoutUpToDate();
  canvas.clear(NsColorRgba(windowBgColor_));
  if (rootId_ != 0 && nodes_.find(rootId_) != nodes_.end()) {
    paintNode(canvas, rootId_);
  }
}

void NsDesktopEngine::paintNode(NsCanvas2D& canvas, uint32_t nodeId) {
  auto it = nodes_.find(nodeId);
  if (it == nodes_.end()) return;
  NsDesktopNode& node = it->second;
  node.everRendered = true;
  if (node.visibility != 0 || node.display == 2) return;
  if (node.opacity <= 0.001f || node.width <= 0.0f || node.height <= 0.0f) return;

  const bool isAdwaita = (themeStyle() == NsThemeStyle::Adwaita);
  const float w = node.width;
  const float h = node.height;
  const float radius = std::min(node.cornerRadius, std::min(w, h) * 0.5f);

  canvas.pushOpacity(node.opacity);
  canvas.pushTransform(
    node.x + node.translateX,
    node.y + node.translateY,
    node.scaleX,
    node.scaleY,
    node.rotateDeg,
    w * node.originX,
    h * node.originY
  );

  // 1. Background fill
  uint32_t bg = node.bgColor;
  if (node.kind == NodeKind::Button && (bg & 0xffu) == 0u) {
    bg = isAdwaita
           ? (darkMode_ ? 0x303038ffu : 0xeaeaefffu)
           : (darkMode_ ? 0x2d2d30ffu : 0xf3f3f3ffu);
  } else if (node.kind == NodeKind::Input && (bg & 0xffu) == 0u) {
    bg = isAdwaita
           ? (darkMode_ ? 0x26262effu : 0xffffffffu)
           : (darkMode_ ? 0x2b2b2effu : 0xffffffffu);
  }

  if ((bg & 0xffu) > 0u) {
    canvas.fillRoundedRect(0.0f, 0.0f, w, h, radius, radius, NsColorRgba(bg));
  }

  // Interactive hover / pressed overlay for Buttons & tapEnabled containers
  if (node.kind == NodeKind::Button || node.tapEnabled) {
    if (pressedNodeId_ == node.id) {
      canvas.fillRoundedRect(0.0f, 0.0f, w, h, radius, radius, NsColorRgba(0x00000029u)); // ~16% black
    } else if (hoveredNodeId_ == node.id) {
      uint32_t hoverOverlay = darkMode_ ? 0xffffff14u : 0x0000000du; // ~8% white / ~5% black
      canvas.fillRoundedRect(0.0f, 0.0f, w, h, radius, radius, NsColorRgba(hoverOverlay));
    }
  }

  // 2. Border stroke
  float bw = node.borderWidth;
  uint32_t bc = node.borderColor;
  if (node.kind == NodeKind::Input) {
    if (bw <= 0.0f) bw = 1.0f;
    if ((bc & 0xffu) == 0u) bc = darkMode_ ? 0x4b5563ffu : 0xd1d5dbffu;
  }
  if (bw > 0.0f && (bc & 0xffu) > 0u) {
    float inset = bw * 0.5f;
    float rw = std::max(0.0f, w - bw);
    float rh = std::max(0.0f, h - bw);
    float br = std::max(0.0f, radius - inset);
    canvas.strokeRoundedRect(inset, inset, rw, rh, br, br, bw, NsColorRgba(bc));
  }

  // Platform-authentic focus ring for focused TextField
  if (node.kind == NodeKind::Input && focusedNodeId_ == node.id) {
    if (isAdwaita) {
      uint32_t ringCol = darkMode_ ? 0x3584e4ffu : 0x1c71d8ffu;
      float r = std::max(radius, 6.0f);
      canvas.strokeRoundedRect(1.0f, 1.0f, std::max(0.0f, w - 2.0f), std::max(0.0f, h - 2.0f), r, r, 2.0f, NsColorRgba(ringCol));
    } else {
      uint32_t ringCol = darkMode_ ? 0x60cdffffu : 0x0078d4ffu;
      float r = std::max(radius, 4.0f);
      canvas.strokeRoundedRect(1.0f, 1.0f, std::max(0.0f, w - 2.0f), std::max(0.0f, h - 2.0f), r, r, 1.5f, NsColorRgba(ringCol));
      float barX = r * 0.5f;
      float barW = std::max(0.0f, w - r);
      canvas.fillRoundedRect(barX, std::max(0.0f, h - 2.5f), barW, 2.5f, 0.0f, 0.0f, NsColorRgba(ringCol));
    }
  }

  // 3. Widget-specific content
  switch (node.kind) {
    case NodeKind::Text:
    case NodeKind::Button:
      paintTextContent(canvas, node, node.text, node.textColor, false);
      break;
    case NodeKind::Input: {
      bool showHint = node.text.empty() && !node.hint.empty();
      std::string display;
      if (showHint) {
        display = node.hint;
      } else if (node.secure && !node.text.empty()) {
        size_t cnt = utf8::countCodepoints(node.text);
        display.reserve(cnt * 3);
        for (size_t i = 0; i < cnt; ++i) display.append("\xe2\x80\xa2");
      } else {
        display = node.text;
      }
      uint32_t col = showHint ? node.placeholderColor : node.textColor;
      paintTextContent(canvas, node, display, col, focusedNodeId_ == node.id);
      break;
    }
    case NodeKind::Switch:
      paintSwitch(canvas, node);
      break;
    case NodeKind::Slider:
      paintSlider(canvas, node);
      break;
    case NodeKind::Progress:
      paintProgress(canvas, node);
      break;
    case NodeKind::ActivityIndicator:
      paintActivityIndicator(canvas, node);
      break;
    case NodeKind::Image: {
      if (node.imageDirty) {
        node.imageDirty = false;
        node.imageNaturalW = 0.0f;
        node.imageNaturalH = 0.0f;
        if (backend_ && !node.imageSrc.empty()) {
          backend_->measureImage(node.imageSrc, node.imageNaturalW, node.imageNaturalH);
        }
      }
      if (node.imageSrc.empty()) {
        uint32_t placeholder = isAdwaita
                                 ? (darkMode_ ? 0x2a2a32ffu : 0xe5e7ebffu)
                                 : (darkMode_ ? 0x2a2a30ffu : 0xe5e7ebffu);
        canvas.fillRoundedRect(0.0f, 0.0f, w, h, 4.0f, 4.0f, NsColorRgba(placeholder));
      } else {
        canvas.drawImage(node.imageSrc, 0.0f, 0.0f, w, h, node.imageStretch, radius);
      }
      break;
    }
    default:
      break;
  }

  // 4. Children (with rounded/rect clipping & ScrollView translation)
  if (!node.children.empty()) {
    bool clip = node.clipToBounds || node.kind == NodeKind::Scroll;
    if (clip) {
      canvas.pushClip(0.0f, 0.0f, w, h, radius);
    }

    if (node.kind == NodeKind::Scroll) {
      canvas.pushTransform(-node.scrollX, -node.scrollY, 1.0f, 1.0f, 0.0f, 0.0f, 0.0f);
    }

    auto childrenCopy = node.children;
    for (uint32_t cid : childrenCopy) {
      paintNode(canvas, cid);
    }

    if (node.kind == NodeKind::Scroll) {
      canvas.popTransform();
      if (node.showScrollbar) {
        paintScrollbars(canvas, node);
      }
    }

    if (clip) {
      canvas.popClip();
    }
  }

  canvas.popTransform();
  canvas.popOpacity();
}

void NsDesktopEngine::paintTextContent(
  NsCanvas2D& canvas,
  const NsDesktopNode& node,
  const std::string& displayText,
  uint32_t colorRgba,
  bool drawCaret
) {
  float padL = node.padLeft;
  float padR = node.padRight;
  float padT = node.padTop;
  float padB = node.padBottom;
  if (node.kind == NodeKind::Input && padL == 0.0f && padR == 0.0f) {
    padL = 10.0f;
    padR = 10.0f;
  }
  float innerW = std::max(1.0f, node.width - padL - padR);
  float innerH = std::max(1.0f, node.height - padT - padB);

  NsTextStyle style = makeTextStyle(node);

  canvas.pushClip(padL, padT, innerW, innerH, 0.0f);

  if (!displayText.empty()) {
    canvas.drawText(displayText, padL, padT, innerW, innerH, style, NsColorRgba(colorRgba));
  }

  if (drawCaret) {
    uint64_t elapsed = monotonicMs() - caretResetMs_;
    bool visible = ((elapsed / 530ULL) % 2ULL) == 0ULL;
    if (visible) {
      float cx = padL;
      float cyH = std::max(12.0f, node.fontSize * 1.25f);
      float cyTop = padT + (innerH - cyH) * 0.5f;

      if (!node.text.empty() && backend_) {
        size_t byteIndex = std::min(node.caretBytePos, displayText.size());
        if (node.secure) {
          size_t cpCount = utf8::countCodepoints(node.text, node.caretBytePos);
          byteIndex = std::min(cpCount * 3, displayText.size());
        }
        cx = padL + backend_->textMeasurer().measureCaretX(displayText, byteIndex, style, innerW);
      }

      uint32_t caretCol = darkMode_ ? 0xffffffffu
                                    : (themeStyle() == NsThemeStyle::Adwaita ? 0x1e1e24ffu : 0x111827ffu);
      canvas.fillRoundedRect(cx, cyTop, 1.5f, cyH, 0.0f, 0.0f, NsColorRgba(caretCol));
    }
  }

  canvas.popClip();
}

void NsDesktopEngine::paintSwitch(NsCanvas2D& canvas, const NsDesktopNode& node) {
  const bool isAdwaita = (themeStyle() == NsThemeStyle::Adwaita);
  float t = clamp01(node.thumbAnim);

  if (isAdwaita) {
    float trackW = std::min(46.0f, node.width);
    float trackH = std::min(24.0f, node.height);
    float tx = (node.width - trackW) * 0.5f;
    float ty = (node.height - trackH) * 0.5f;
    float r = trackH * 0.5f;

    uint32_t onCol = (node.accentColor & 0xffu) > 0u ? node.accentColor : (darkMode_ ? 0x3584e4ffu : 0x1c71d8ffu);
    uint32_t offCol = (node.offBgColor & 0xffu) > 0u ? node.offBgColor : (darkMode_ ? 0x45454effu : 0xd0d0d8ffu);
    uint32_t trackCol = lerpRgba(offCol, onCol, t);

    canvas.fillRoundedRect(tx, ty, trackW, trackH, r, r, NsColorRgba(trackCol));

    if (t < 0.99f) {
      NsColorRgba borderCol = NsColorRgba(darkMode_ ? 0x62626effu : 0xb0b0bcffu).withAlphaMul(1.0f - t);
      canvas.strokeRoundedRect(tx + 0.5f, ty + 0.5f, trackW - 1.0f, trackH - 1.0f, r - 0.5f, r - 0.5f, 1.0f, borderCol);
    }

    float thumbR = (hoveredNodeId_ == node.id) ? 9.0f : 8.5f;
    float minX = tx + r;
    float maxX = tx + trackW - r;
    float cx = minX + (maxX - minX) * t;
    float cy = ty + r;

    canvas.fillCircle(cx, cy + 1.0f, thumbR, NsColorRgba(0x0000002eu)); // subtle shadow
    canvas.fillCircle(cx, cy, thumbR, NsColorRgba(0xffffffffu));
  } else {
    float trackW = std::min(44.0f, node.width);
    float trackH = std::min(22.0f, node.height);
    float tx = (node.width - trackW) * 0.5f;
    float ty = (node.height - trackH) * 0.5f;
    float r = trackH * 0.5f;

    uint32_t onCol = (node.accentColor & 0xffu) > 0u ? node.accentColor : 0x0078d4ffu;
    uint32_t offCol = (node.offBgColor & 0xffu) > 0u ? node.offBgColor : (darkMode_ ? 0x3a3a3effu : 0xe5e7ebffu);

    canvas.fillRoundedRect(tx, ty, trackW, trackH, r, r, NsColorRgba(t > 0.5f ? onCol : offCol));
    if (t <= 0.5f) {
      canvas.strokeRoundedRect(tx, ty, trackW, trackH, r, r, 1.25f, NsColorRgba(darkMode_ ? 0x8e8e93ffu : 0x6b7280ffu));
    }

    float thumbR = (hoveredNodeId_ == node.id) ? 7.5f : 6.5f;
    float minX = tx + r;
    float maxX = tx + trackW - r;
    float cx = minX + (maxX - minX) * t;
    float cy = ty + r;

    canvas.fillCircle(cx, cy, thumbR, NsColorRgba((t > 0.5f || darkMode_) ? 0xffffffffu : 0x374151ffu));
  }
}

void NsDesktopEngine::paintSlider(NsCanvas2D& canvas, const NsDesktopNode& node) {
  const bool isAdwaita = (themeStyle() == NsThemeStyle::Adwaita);
  float thumbOuterR = 9.0f;
  float pad = thumbOuterR + 1.0f;
  float trackL = pad;
  float trackR = std::max(trackL + 1.0f, node.width - pad);
  float cy = node.height * 0.5f;
  float trackH = 4.0f;
  float range = std::max(0.0001f, node.maxValue - node.minValue);
  float frac = clamp01((node.value - node.minValue) / range);
  float thumbX = trackL + (trackR - trackL) * frac;

  uint32_t inactiveCol = isAdwaita
                           ? (darkMode_ ? 0x45454effu : 0xd0d0d8ffu)
                           : (darkMode_ ? 0x4b5563ffu : 0xd1d5dbffu);
  uint32_t defaultAccent = isAdwaita
                             ? (darkMode_ ? 0x3584e4ffu : 0x1c71d8ffu)
                             : 0x0078d4ffu;
  uint32_t accent = (node.accentColor & 0xffu) > 0u ? node.accentColor : defaultAccent;

  canvas.fillRoundedRect(trackL, cy - trackH * 0.5f, trackR - trackL, trackH, 2.0f, 2.0f, NsColorRgba(inactiveCol));
  canvas.fillRoundedRect(trackL, cy - trackH * 0.5f, std::max(0.0f, thumbX - trackL), trackH, 2.0f, 2.0f, NsColorRgba(accent));

  if (isAdwaita) {
    canvas.fillCircle(thumbX, cy + 1.0f, thumbOuterR, NsColorRgba(0x00000038u));
    canvas.fillCircle(thumbX, cy, thumbOuterR, NsColorRgba(darkMode_ ? 0xf6f5f4ffu : 0xffffffffu));
    canvas.strokeCircle(thumbX, cy, thumbOuterR - 0.5f, 1.0f, NsColorRgba(darkMode_ ? 0x5c5c66ffu : 0xc0bfbcffu));
    float innerR = (activeSliderId_ == node.id) ? 4.2f : (hoveredNodeId_ == node.id ? 5.2f : 3.8f);
    canvas.fillCircle(thumbX, cy, innerR, NsColorRgba(accent));
  } else {
    canvas.fillCircle(thumbX, cy, thumbOuterR, NsColorRgba(darkMode_ ? 0x3f3f46ffu : 0xffffffffu));
    canvas.strokeCircle(thumbX, cy, thumbOuterR, 1.0f, NsColorRgba(darkMode_ ? 0x71717affu : 0xcbd5e1ffu));
    float innerR = (activeSliderId_ == node.id) ? 4.5f : (hoveredNodeId_ == node.id ? 6.2f : 5.2f);
    canvas.fillCircle(thumbX, cy, innerR, NsColorRgba(accent));
  }
}

void NsDesktopEngine::paintProgress(NsCanvas2D& canvas, const NsDesktopNode& node) {
  const bool isAdwaita = (themeStyle() == NsThemeStyle::Adwaita);
  float maxBarH = isAdwaita ? 10.0f : 12.0f;
  float h = std::max(4.0f, std::min(node.height, maxBarH));
  float y = (node.height - h) * 0.5f;
  float r = h * 0.5f;
  float frac = clamp01(node.value / std::max(0.0001f, node.maxValue));

  uint32_t defaultTrack = isAdwaita
                            ? (darkMode_ ? 0x3a3a44ffu : 0xe0e0e6ffu)
                            : (darkMode_ ? 0x374151ffu : 0xe5e7ebffu);
  uint32_t trackCol = (node.trackColor & 0xffu) > 0u ? node.trackColor : defaultTrack;
  canvas.fillRoundedRect(0.0f, y, node.width, h, r, r, NsColorRgba(trackCol));

  if (frac > 0.001f) {
    uint32_t defaultAccent = isAdwaita
                               ? (darkMode_ ? 0x3584e4ffu : 0x1c71d8ffu)
                               : 0x0078d4ffu;
    uint32_t accent = (node.accentColor & 0xffu) > 0u ? node.accentColor : defaultAccent;
    float fillW = std::min(node.width, std::max(h, node.width * frac));
    canvas.fillRoundedRect(0.0f, y, fillW, h, r, r, NsColorRgba(accent));
  }
}

void NsDesktopEngine::paintActivityIndicator(NsCanvas2D& canvas, const NsDesktopNode& node) {
  if (!node.busy) return;
  const bool isAdwaita = (themeStyle() == NsThemeStyle::Adwaita);
  float size = std::min(node.width, node.height);
  float cx = node.width * 0.5f;
  float cy = node.height * 0.5f;
  float r = std::max(4.0f, size * 0.38f);
  float stroke = std::max(2.5f, size * 0.11f);

  canvas.strokeCircle(cx, cy, r, stroke, NsColorRgba(darkMode_ ? 0xffffff22u : 0x0000001au));

  float startRad = spinnerAngleDeg_ * kPiF / 180.0f;
  float sweepRad = 240.0f * kPiF / 180.0f;
  uint32_t defaultAccent = isAdwaita
                             ? (darkMode_ ? 0x3584e4ffu : 0x1c71d8ffu)
                             : 0x60cdffffu;
  uint32_t accent = (node.accentColor & 0xffu) > 0u ? node.accentColor : defaultAccent;
  canvas.strokeArc(cx, cy, r, startRad, sweepRad, stroke, NsColorRgba(accent));
}

void NsDesktopEngine::paintScrollbars(NsCanvas2D& canvas, const NsDesktopNode& node) {
  uint32_t col = darkMode_ ? 0xffffff55u : 0x00000044u;
  if (node.scrollOrientation == 0 && node.contentHeight > node.height + 1.0f) {
    float barW = 6.0f;
    float margin = 3.0f;
    float trackH = std::max(1.0f, node.height - margin * 2.0f);
    float thumbH = std::max(28.0f, trackH * (node.height / node.contentHeight));
    float maxScroll = std::max(1.0f, node.contentHeight - node.height);
    float thumbY = margin + (trackH - thumbH) * clamp01(node.scrollY / maxScroll);
    canvas.fillRoundedRect(node.width - barW - margin, thumbY, barW, thumbH, 3.0f, 3.0f, NsColorRgba(col));
  } else if (node.scrollOrientation == 1 && node.contentWidth > node.width + 1.0f) {
    float barH = 6.0f;
    float margin = 3.0f;
    float trackW = std::max(1.0f, node.width - margin * 2.0f);
    float thumbW = std::max(28.0f, trackW * (node.width / node.contentWidth));
    float maxScroll = std::max(1.0f, node.contentWidth - node.width);
    float thumbX = margin + (trackW - thumbW) * clamp01(node.scrollX / maxScroll);
    canvas.fillRoundedRect(thumbX, node.height - barH - margin, thumbW, barH, 3.0f, 3.0f, NsColorRgba(col));
  }
}

/* ============================================================================
 * Hit-Testing, Interaction, Input, & Animations
 * ============================================================================ */

bool NsDesktopEngine::computeNodeWorldRect(uint32_t nodeId, NsRect& outRect) const {
  auto it = nodes_.find(nodeId);
  if (it == nodes_.end()) return false;

  std::vector<uint32_t> chain;
  uint32_t cur = nodeId;
  while (cur != 0) {
    chain.push_back(cur);
    auto cit = nodes_.find(cur);
    if (cit == nodes_.end()) break;
    cur = cit->second.parentId;
  }

  NsMat2D m = NsMat2D::identity();
  for (auto rit = chain.rbegin(); rit != chain.rend(); ++rit) {
    const auto& n = nodes_.at(*rit);
    m = NsMat2D::compose(m, computeLocalTransform(n));
    if (*rit != nodeId && n.kind == NodeKind::Scroll) {
      m = NsMat2D::compose(m, NsMat2D::translation(-n.scrollX, -n.scrollY));
    }
  }

  const auto& target = it->second;
  NsPoint p0 = m.transformPoint(0.0, 0.0);
  NsPoint p1 = m.transformPoint(static_cast<double>(target.width), static_cast<double>(target.height));
  float minX = std::min(p0.x, p1.x);
  float minY = std::min(p0.y, p1.y);
  float maxX = std::max(p0.x, p1.x);
  float maxY = std::max(p0.y, p1.y);
  outRect = {minX, minY, maxX - minX, maxY - minY};
  return true;
}

uint32_t NsDesktopEngine::hitTest(float x, float y) const {
  if (rootId_ == 0) return 0;
  return hitTestNode(rootId_, x, y, NsMat2D::identity());
}

uint32_t NsDesktopEngine::hitTestNode(
  uint32_t nodeId, float x, float y, const NsMat2D& parentTransform
) const {
  auto it = nodes_.find(nodeId);
  if (it == nodes_.end()) return 0;
  const auto& n = it->second;
  if (n.visibility != 0 || n.display == 2 || n.opacity <= 0.001f) return 0;

  NsMat2D world = NsMat2D::compose(parentTransform, computeLocalTransform(n));
  NsMat2D inv;
  if (!world.invert(inv)) return 0;
  NsPoint local = inv.transformPoint(static_cast<double>(x), static_cast<double>(y));
  bool inside = (local.x >= 0.0f && local.y >= 0.0f && local.x <= n.width && local.y <= n.height);

  bool clip = n.clipToBounds || n.kind == NodeKind::Scroll;
  if (clip && !inside) return 0;

  NsMat2D childParent = world;
  if (n.kind == NodeKind::Scroll) {
    childParent = NsMat2D::compose(world, NsMat2D::translation(-n.scrollX, -n.scrollY));
  }

  for (auto rit = n.children.rbegin(); rit != n.children.rend(); ++rit) {
    uint32_t hit = hitTestNode(*rit, x, y, childParent);
    if (hit != 0) return hit;
  }

  return inside ? nodeId : 0;
}

uint32_t NsDesktopEngine::findAncestorOfKind(uint32_t startId, NodeKind kind) const {
  uint32_t cur = startId;
  while (cur != 0) {
    auto it = nodes_.find(cur);
    if (it == nodes_.end()) break;
    if (it->second.kind == kind) return cur;
    cur = it->second.parentId;
  }
  return 0;
}

uint32_t NsDesktopEngine::findInteractiveTarget(uint32_t hitId) const {
  uint32_t cur = hitId;
  while (cur != 0) {
    auto it = nodes_.find(cur);
    if (it == nodes_.end()) break;
    const auto& n = it->second;
    if (n.kind == NodeKind::Button || n.kind == NodeKind::Switch ||
        n.kind == NodeKind::Slider || n.kind == NodeKind::Input || n.tapEnabled) {
      return cur;
    }
    cur = n.parentId;
  }
  return hitId;
}

void NsDesktopEngine::clampScrollOffsets(NsDesktopNode& node) {
  float maxX = std::max(0.0f, node.contentWidth - node.width);
  float maxY = std::max(0.0f, node.contentHeight - node.height);
  node.scrollX = std::clamp(node.scrollX, 0.0f, maxX);
  node.scrollY = std::clamp(node.scrollY, 0.0f, maxY);
}

void NsDesktopEngine::updateSliderFromPoint(uint32_t nodeId, float x) {
  auto it = nodes_.find(nodeId);
  if (it == nodes_.end()) return;
  NsRect rc{};
  if (!computeNodeWorldRect(nodeId, rc)) return;
  float pad = 10.0f;
  float left = rc.left() + pad;
  float right = std::max(left + 1.0f, rc.right() - pad);
  float frac = clamp01((x - left) / (right - left));
  auto& n = it->second;
  float next = n.minValue + frac * (n.maxValue - n.minValue);
  if (std::fabs(next - n.value) > 0.001f) {
    n.value = next;
    dirty_ = true;
    NsDesktopEvent ev{};
    ev.type = NsDesktopEventType::ValueChange;
    ev.nodeId = nodeId;
    ev.value = next;
    pushEvent(ev);
  }
}

void NsDesktopEngine::updateCursorForNode(uint32_t nodeId) {
  if (!backend_) return;
  NsCursorKind cursor = NsCursorKind::Default;
  auto it = nodes_.find(nodeId);
  if (it != nodes_.end()) {
    auto k = it->second.kind;
    if (k == NodeKind::Input) cursor = NsCursorKind::Text;
    else if (k == NodeKind::Button || k == NodeKind::Switch || k == NodeKind::Slider || it->second.tapEnabled) {
      cursor = NsCursorKind::Pointer;
    }
  }
  backend_->setCursor(cursor);
}

void NsDesktopEngine::onResize(float widthDip, float heightDip) {
  if (widthDip <= 0.0f || heightDip <= 0.0f) return;
  if (std::fabs(widthDip - clientWidthDip_) > 0.5f || std::fabs(heightDip - clientHeightDip_) > 0.5f) {
    clientWidthDip_ = widthDip;
    clientHeightDip_ = heightDip;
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

void NsDesktopEngine::onPointerMove(float x, float y) {
  ensureLayoutUpToDate();
  if (activeSliderId_ != 0) {
    updateSliderFromPoint(activeSliderId_, x);
    return;
  }
  uint32_t hit = hitTest(x, y);
  uint32_t target = findInteractiveTarget(hit);
  if (target != hoveredNodeId_) {
    hoveredNodeId_ = target;
    dirty_ = true;
    NsDesktopEvent ev{};
    ev.type = NsDesktopEventType::Hover;
    ev.nodeId = target;
    ev.x = x;
    ev.y = y;
    pushEvent(ev);
  }
  updateCursorForNode(target);
}

void NsDesktopEngine::onPointerLeave() {
  if (hoveredNodeId_ != 0) {
    hoveredNodeId_ = 0;
    dirty_ = true;
  }
  if (backend_) {
    backend_->setCursor(NsCursorKind::Default);
  }
}

void NsDesktopEngine::onPointerDown(float x, float y) {
  ensureLayoutUpToDate();
  uint32_t hit = hitTest(x, y);
  uint32_t target = findInteractiveTarget(hit);
  pressedNodeId_ = target;
  dirty_ = true;

  auto it = nodes_.find(target);
  if (it != nodes_.end() && it->second.kind == NodeKind::Input && it->second.editable) {
    if (focusedNodeId_ != target) {
      if (focusedNodeId_ != 0) {
        NsDesktopEvent blurEv{};
        blurEv.type = NsDesktopEventType::Blur;
        blurEv.nodeId = focusedNodeId_;
        pushEvent(blurEv);
      }
      focusedNodeId_ = target;
      it->second.caretBytePos = it->second.text.size();
      caretResetMs_ = monotonicMs();
      NsDesktopEvent focusEv{};
      focusEv.type = NsDesktopEventType::Focus;
      focusEv.nodeId = target;
      pushEvent(focusEv);
    }
  } else if (focusedNodeId_ != 0) {
    NsDesktopEvent blurEv{};
    blurEv.type = NsDesktopEventType::Blur;
    blurEv.nodeId = focusedNodeId_;
    pushEvent(blurEv);
    focusedNodeId_ = 0;
  }

  if (it != nodes_.end() && it->second.kind == NodeKind::Slider) {
    activeSliderId_ = target;
    if (backend_) backend_->setPointerCapture(true);
    updateSliderFromPoint(target, x);
  }
}

void NsDesktopEngine::onPointerUp(float x, float y) {
  ensureLayoutUpToDate();
  if (activeSliderId_ != 0) {
    updateSliderFromPoint(activeSliderId_, x);
    activeSliderId_ = 0;
    if (backend_) backend_->setPointerCapture(false);
    pressedNodeId_ = 0;
    dirty_ = true;
    return;
  }

  uint32_t hit = hitTest(x, y);
  uint32_t target = findInteractiveTarget(hit);
  uint32_t pressed = pressedNodeId_;
  pressedNodeId_ = 0;
  dirty_ = true;

  if (target != 0 && target == pressed) {
    auto it = nodes_.find(target);
    if (it != nodes_.end()) {
      if (it->second.kind == NodeKind::Switch) {
        it->second.checked = !it->second.checked;
        NsDesktopEvent ev{};
        ev.type = NsDesktopEventType::CheckedChange;
        ev.nodeId = target;
        ev.checked = it->second.checked;
        pushEvent(ev);
      }
      NsDesktopEvent tap{};
      tap.type = NsDesktopEventType::Tap;
      tap.nodeId = target;
      tap.x = x;
      tap.y = y;
      pushEvent(tap);
    }
  }
}

void NsDesktopEngine::onWheel(float x, float y, float deltaY, float deltaX) {
  ensureLayoutUpToDate();
  uint32_t hit = hitTest(x, y);
  uint32_t scrollId = findAncestorOfKind(hit, NodeKind::Scroll);
  if (scrollId == 0) return;
  auto it = nodes_.find(scrollId);
  if (it == nodes_.end()) return;
  auto& n = it->second;
  float prevX = n.scrollX, prevY = n.scrollY;
  if (n.scrollOrientation == 0) {
    n.scrollY -= deltaY;
  } else {
    n.scrollX -= (deltaX != 0.0f ? deltaX : deltaY);
  }
  clampScrollOffsets(n);
  if (n.scrollX != prevX || n.scrollY != prevY) {
    dirty_ = true;
    NsDesktopEvent ev{};
    ev.type = NsDesktopEventType::Scroll;
    ev.nodeId = scrollId;
    ev.scrollX = n.scrollX;
    ev.scrollY = n.scrollY;
    pushEvent(ev);
  }
}

void NsDesktopEngine::onCharInput(uint32_t unicodeCp) {
  if (focusedNodeId_ == 0) return;
  auto it = nodes_.find(focusedNodeId_);
  if (it == nodes_.end() || it->second.kind != NodeKind::Input || !it->second.editable) return;
  if (unicodeCp < 32u || unicodeCp == 127u) return;
  auto& n = it->second;
  if (n.maxLength > 0 && static_cast<int>(utf8::countCodepoints(n.text)) >= n.maxLength) return;

  std::string encoded;
  utf8::appendCodepoint(encoded, unicodeCp);
  size_t pos = std::min(n.caretBytePos, n.text.size());
  n.text.insert(pos, encoded);
  n.caretBytePos = pos + encoded.size();
  caretResetMs_ = monotonicMs();
  dirty_ = true;

  NsDesktopEvent ev{};
  ev.type = NsDesktopEventType::TextChange;
  ev.nodeId = focusedNodeId_;
  ev.text = n.text;
  pushEvent(ev);
}

void NsDesktopEngine::onKeyDown(uint32_t keyCode) {
  if (focusedNodeId_ == 0) return;
  auto it = nodes_.find(focusedNodeId_);
  if (it == nodes_.end() || it->second.kind != NodeKind::Input || !it->second.editable) return;
  auto& n = it->second;
  bool changed = false;

  if (keyCode == kVkBack || keyCode == kGdkBackSpace) {
    if (n.caretBytePos > 0 && !n.text.empty()) {
      size_t endPos = std::min(n.caretBytePos, n.text.size());
      size_t prevPos = utf8::prevBoundary(n.text, endPos);
      n.text.erase(prevPos, endPos - prevPos);
      n.caretBytePos = prevPos;
      changed = true;
    }
  } else if (keyCode == kVkDelete || keyCode == kGdkDelete) {
    if (n.caretBytePos < n.text.size()) {
      size_t nextPos = utf8::nextBoundary(n.text, n.caretBytePos);
      n.text.erase(n.caretBytePos, nextPos - n.caretBytePos);
      changed = true;
    }
  } else if (keyCode == kVkLeft || keyCode == kGdkLeft) {
    if (n.caretBytePos > 0) {
      n.caretBytePos = utf8::prevBoundary(n.text, n.caretBytePos);
      dirty_ = true;
    }
  } else if (keyCode == kVkRight || keyCode == kGdkRight) {
    if (n.caretBytePos < n.text.size()) {
      n.caretBytePos = utf8::nextBoundary(n.text, n.caretBytePos);
      dirty_ = true;
    }
  } else if (keyCode == kVkHome || keyCode == kGdkHome) {
    n.caretBytePos = 0;
    dirty_ = true;
  } else if (keyCode == kVkEnd || keyCode == kGdkEnd) {
    n.caretBytePos = n.text.size();
    dirty_ = true;
  } else if (keyCode == kVkEscape || keyCode == kGdkEscape) {
    NsDesktopEvent blurEv{};
    blurEv.type = NsDesktopEventType::Blur;
    blurEv.nodeId = focusedNodeId_;
    pushEvent(blurEv);
    focusedNodeId_ = 0;
    dirty_ = true;
    return;
  }

  caretResetMs_ = monotonicMs();
  if (changed) {
    dirty_ = true;
    NsDesktopEvent ev{};
    ev.type = NsDesktopEventType::TextChange;
    ev.nodeId = focusedNodeId_;
    ev.text = n.text;
    pushEvent(ev);
  }
}

void NsDesktopEngine::simulateClick(float x, float y) {
  onPointerMove(x, y);
  onPointerDown(x, y);
  onPointerUp(x, y);
  // Settle toggled switches immediately for deterministic synthetic click screenshots
  for (auto& kv : nodes_) {
    if (kv.second.kind == NodeKind::Switch) {
      kv.second.thumbAnim = kv.second.checked ? 1.0f : 0.0f;
    }
  }
  if (dirty_) render();
}

void NsDesktopEngine::simulateMove(float x, float y) {
  onPointerMove(x, y);
  if (dirty_) render();
}

void NsDesktopEngine::simulateScroll(float x, float y, float deltaY, float deltaX) {
  onWheel(x, y, deltaY, deltaX);
  if (dirty_) render();
}

void NsDesktopEngine::simulateText(const std::string& utf8Text) {
  size_t pos = 0;
  while (pos < utf8Text.size()) {
    uint32_t cp = utf8::decodeNext(utf8Text, pos);
    if (cp == '\b') {
      onKeyDown(kVkBack);
    } else if (cp != 0u) {
      onCharInput(cp);
    }
  }
  if (dirty_) render();
}

void NsDesktopEngine::simulateKey(uint32_t keyCode) {
  onKeyDown(keyCode);
  if (dirty_) render();
}

void NsDesktopEngine::stepAnimations() {
  uint64_t now = monotonicMs();
  float dt = std::min(0.1f, static_cast<float>(now - lastAnimTickMs_) / 1000.0f);
  lastAnimTickMs_ = now;
  if (dt <= 0.0f) return;

  bool animating = false;
  for (auto& kv : nodes_) {
    auto& n = kv.second;
    if (n.kind == NodeKind::Switch) {
      float target = n.checked ? 1.0f : 0.0f;
      if (std::fabs(n.thumbAnim - target) > 0.005f) {
        float step = std::min(1.0f, dt * 12.0f);
        n.thumbAnim += (target - n.thumbAnim) * step;
        if (std::fabs(n.thumbAnim - target) <= 0.005f) n.thumbAnim = target;
        animating = true;
      }
    } else if (n.kind == NodeKind::ActivityIndicator && n.busy && n.visibility == 0) {
      animating = true;
    }
  }
  if (animating) {
    spinnerAngleDeg_ = std::fmod(spinnerAngleDeg_ + dt * 360.0f, 360.0f);
    dirty_ = true;
  }
  if (focusedNodeId_ != 0) {
    dirty_ = true; // blink caret
  }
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

  stepAnimations();
  if (open_ && (dirty_ || layoutDirty_)) {
    render();
  }

  pollEvents(outEvents);
  return open_;
}

} // namespace ns::desktop
