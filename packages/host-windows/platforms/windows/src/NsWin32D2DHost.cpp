#include "NsWin32D2DHost.h"

#include <windowsx.h>
#include <algorithm>
#include <atomic>
#include <cmath>
#include <cstring>

#ifndef DWMWA_USE_IMMERSIVE_DARK_MODE
#define DWMWA_USE_IMMERSIVE_DARK_MODE 20
#endif

namespace ns::win32 {

static const wchar_t* kWindowClassName = L"NativeScriptNextWin32D2DHost";
static bool gWindowClassRegistered = false;

static float Clamp01(float v) {
  return v < 0.0f ? 0.0f : (v > 1.0f ? 1.0f : v);
}

NsWin32D2DHost::NsWin32D2DHost() {
  lastAnimTickMs_ = GetTickCount64();
  caretResetMs_ = lastAnimTickMs_;
}

NsWin32D2DHost::~NsWin32D2DHost() {
  Destroy();
}

std::wstring NsWin32D2DHost::Utf8ToWide(const char* data, size_t len) {
  if (!data || len == 0) return {};
  int needed = MultiByteToWideChar(CP_UTF8, 0, data, static_cast<int>(len), nullptr, 0);
  if (needed <= 0) return {};
  std::wstring out(static_cast<size_t>(needed), L'\0');
  MultiByteToWideChar(CP_UTF8, 0, data, static_cast<int>(len), &out[0], needed);
  return out;
}

std::string NsWin32D2DHost::WideToUtf8(const std::wstring& w) {
  if (w.empty()) return {};
  int needed = WideCharToMultiByte(CP_UTF8, 0, w.data(), static_cast<int>(w.size()), nullptr, 0, nullptr, nullptr);
  if (needed <= 0) return {};
  std::string out(static_cast<size_t>(needed), '\0');
  WideCharToMultiByte(CP_UTF8, 0, w.data(), static_cast<int>(w.size()), &out[0], needed, nullptr, nullptr);
  return out;
}

D2D1_COLOR_F NsWin32D2DHost::RgbaToD2D(uint32_t rgba, float opacityMul) {
  float r = static_cast<float>((rgba >> 24) & 0xffu) / 255.0f;
  float g = static_cast<float>((rgba >> 16) & 0xffu) / 255.0f;
  float b = static_cast<float>((rgba >> 8) & 0xffu) / 255.0f;
  float a = (static_cast<float>(rgba & 0xffu) / 255.0f) * Clamp01(opacityMul);
  return D2D1::ColorF(r, g, b, a);
}

float NsWin32D2DHost::BitsToFloat(uint32_t bits) {
  float f = 0.0f;
  std::memcpy(&f, &bits, sizeof(float));
  return f;
}

NodeKind NsWin32D2DHost::KindForOpcode(uint8_t opcode) {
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

LayoutKind NsWin32D2DHost::LayoutKindForOpcode(uint8_t opcode) {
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

bool NsWin32D2DHost::EnsureFactories(std::string& errOut) {
  if (!comInitialized_) {
    HRESULT hr = CoInitializeEx(nullptr, COINIT_APARTMENTTHREADED);
    if (SUCCEEDED(hr) || hr == RPC_E_CHANGED_MODE) {
      comInitialized_ = (hr != RPC_E_CHANGED_MODE);
    }
  }

  if (!d2dFactory_) {
    D2D1_FACTORY_OPTIONS opts{};
    HRESULT hr = D2D1CreateFactory(
      D2D1_FACTORY_TYPE_SINGLE_THREADED,
      __uuidof(ID2D1Factory),
      &opts,
      reinterpret_cast<void**>(d2dFactory_.GetAddressOf())
    );
    if (FAILED(hr)) {
      errOut = "D2D1CreateFactory failed";
      return false;
    }
  }

  if (!dwriteFactory_) {
    HRESULT hr = DWriteCreateFactory(
      DWRITE_FACTORY_TYPE_SHARED,
      __uuidof(IDWriteFactory),
      reinterpret_cast<IUnknown**>(dwriteFactory_.GetAddressOf())
    );
    if (FAILED(hr)) {
      errOut = "DWriteCreateFactory failed";
      return false;
    }
  }

  if (!wicFactory_) {
    HRESULT hr = CoCreateInstance(
      CLSID_WICImagingFactory,
      nullptr,
      CLSCTX_INPROC_SERVER,
      IID_PPV_ARGS(&wicFactory_)
    );
    if (FAILED(hr)) {
      errOut = "CoCreateInstance(CLSID_WICImagingFactory) failed";
      return false;
    }
  }

  return true;
}

bool NsWin32D2DHost::Create(const WinWindowCreateOptions& options, std::string& errOut) {
  if (hwnd_) {
    errOut = "Window already created";
    return false;
  }

  // Enable Per-Monitor V2 DPI awareness so Direct2D renders razor-sharp on Win11 displays
  SetProcessDpiAwarenessContext(DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2);

  if (!EnsureFactories(errOut)) {
    return false;
  }

  HINSTANCE hInst = GetModuleHandleW(nullptr);
  if (!gWindowClassRegistered) {
    WNDCLASSEXW wc{};
    wc.cbSize = sizeof(WNDCLASSEXW);
    wc.style = CS_HREDRAW | CS_VREDRAW | CS_DBLCLKS;
    wc.lpfnWndProc = StaticWndProc;
    wc.hInstance = hInst;
    wc.hCursor = LoadCursorW(nullptr, IDC_ARROW);
    wc.hbrBackground = nullptr;
    wc.lpszClassName = kWindowClassName;
    if (!RegisterClassExW(&wc)) {
      DWORD err = GetLastError();
      if (err != ERROR_CLASS_ALREADY_EXISTS) {
        errOut = "RegisterClassExW failed";
        return false;
      }
    }
    gWindowClassRegistered = true;
  }

  minWidth_ = std::max(240, options.minWidth);
  minHeight_ = std::max(180, options.minHeight);
  darkMode_ = options.darkMode;
  windowBgColor_ = options.backgroundColor;
  clientWidthDip_ = static_cast<float>(std::max(160, options.width));
  clientHeightDip_ = static_cast<float>(std::max(120, options.height));

  UINT sysDpi = GetDpiForSystem();
  dpiScale_ = (sysDpi > 0) ? (static_cast<float>(sysDpi) / 96.0f) : 1.0f;

  RECT rc{0, 0, static_cast<LONG>(std::round(clientWidthDip_ * dpiScale_)),
          static_cast<LONG>(std::round(clientHeightDip_ * dpiScale_))};
  AdjustWindowRectExForDpi(&rc, WS_OVERLAPPEDWINDOW, FALSE, 0, sysDpi > 0 ? sysDpi : 96u);

  std::wstring wTitle = Utf8ToWide(options.title.data(), options.title.size());
  hwnd_ = CreateWindowExW(
    0,
    kWindowClassName,
    wTitle.c_str(),
    WS_OVERLAPPEDWINDOW,
    CW_USEDEFAULT,
    CW_USEDEFAULT,
    rc.right - rc.left,
    rc.bottom - rc.top,
    nullptr,
    nullptr,
    hInst,
    this
  );
  if (!hwnd_) {
    errOut = "CreateWindowExW failed";
    return false;
  }

  UINT winDpi = GetDpiForWindow(hwnd_);
  if (winDpi > 0) {
    dpiScale_ = static_cast<float>(winDpi) / 96.0f;
  }
  ApplyDwmDarkMode();

  // Re-adjust client size to exact requested DIPs on target monitor DPI
  RECT adj{0, 0, static_cast<LONG>(std::round(clientWidthDip_ * dpiScale_)),
           static_cast<LONG>(std::round(clientHeightDip_ * dpiScale_))};
  AdjustWindowRectExForDpi(&adj, WS_OVERLAPPEDWINDOW, FALSE, 0, winDpi > 0 ? winDpi : 96u);
  SetWindowPos(hwnd_, nullptr, 0, 0, adj.right - adj.left, adj.bottom - adj.top,
               SWP_NOMOVE | SWP_NOZORDER | SWP_NOACTIVATE);

  RECT actualClient{};
  if (GetClientRect(hwnd_, &actualClient) && actualClient.right > 0 && actualClient.bottom > 0) {
    clientWidthDip_ = static_cast<float>(actualClient.right) / dpiScale_;
    clientHeightDip_ = static_cast<float>(actualClient.bottom) / dpiScale_;
  }

  open_ = true;
  dirty_ = true;
  layoutDirty_ = true;

  if (!options.hidden) {
    ShowWindow(hwnd_, SW_SHOW);
    UpdateWindow(hwnd_);
  }

  EnsureRenderTarget();
  return true;
}

void NsWin32D2DHost::Destroy() {
  open_ = false;
  DiscardRenderTarget();
  nodes_.clear();
  rootId_ = 0;
  hoveredNodeId_ = 0;
  pressedNodeId_ = 0;
  focusedNodeId_ = 0;
  activeSliderId_ = 0;

  if (hwnd_) {
    HWND h = hwnd_;
    hwnd_ = nullptr;
    SetWindowLongPtrW(h, GWLP_USERDATA, 0);
    DestroyWindow(h);
  }
  wicFactory_.Reset();
  dwriteFactory_.Reset();
  d2dFactory_.Reset();
  if (comInitialized_) {
    CoUninitialize();
    comInitialized_ = false;
  }
}

void NsWin32D2DHost::ApplyDwmDarkMode() {
  if (!hwnd_) return;
  BOOL dark = darkMode_ ? TRUE : FALSE;
  HRESULT hr = DwmSetWindowAttribute(hwnd_, DWMWA_USE_IMMERSIVE_DARK_MODE, &dark, sizeof(dark));
  if (FAILED(hr)) {
    DwmSetWindowAttribute(hwnd_, 19, &dark, sizeof(dark));
  }
}

void NsWin32D2DHost::SetTitle(const std::string& utf8Title) {
  if (!hwnd_) return;
  std::wstring w = Utf8ToWide(utf8Title.data(), utf8Title.size());
  SetWindowTextW(hwnd_, w.c_str());
}

void NsWin32D2DHost::SetDarkMode(bool dark) {
  darkMode_ = dark;
  ApplyDwmDarkMode();
  dirty_ = true;
}

void NsWin32D2DHost::Resize(int dipWidth, int dipHeight) {
  if (!hwnd_) return;
  int w = std::max(minWidth_, dipWidth);
  int h = std::max(minHeight_, dipHeight);
  UINT dpi = GetDpiForWindow(hwnd_);
  float scale = dpi > 0 ? static_cast<float>(dpi) / 96.0f : dpiScale_;
  RECT rc{0, 0, static_cast<LONG>(std::round(w * scale)), static_cast<LONG>(std::round(h * scale))};
  AdjustWindowRectExForDpi(&rc, WS_OVERLAPPEDWINDOW, FALSE, 0, dpi > 0 ? dpi : 96u);
  SetWindowPos(hwnd_, nullptr, 0, 0, rc.right - rc.left, rc.bottom - rc.top,
               SWP_NOMOVE | SWP_NOZORDER | SWP_NOACTIVATE);
  clientWidthDip_ = static_cast<float>(w);
  clientHeightDip_ = static_cast<float>(h);
  layoutDirty_ = true;
  dirty_ = true;
}

WinHostStats NsWin32D2DHost::GetStats() const {
  WinHostStats s{};
  s.open = open_;
  s.nodeCount = static_cast<uint32_t>(nodes_.size());
  s.frameCount = frameCount_;
  s.width = clientWidthDip_;
  s.height = clientHeightDip_;
  s.dpiScale = dpiScale_;
  s.lastLayoutMs = lastLayoutMs_;
  return s;
}

bool NsWin32D2DHost::EnsureRenderTarget() {
  if (renderTarget_) return true;
  if (!hwnd_ || !d2dFactory_) return false;

  RECT rc{};
  GetClientRect(hwnd_, &rc);
  UINT32 pw = std::max<UINT32>(1u, static_cast<UINT32>(rc.right - rc.left));
  UINT32 ph = std::max<UINT32>(1u, static_cast<UINT32>(rc.bottom - rc.top));

  D2D1_RENDER_TARGET_PROPERTIES rtProps = D2D1::RenderTargetProperties(
    D2D1_RENDER_TARGET_TYPE_DEFAULT,
    D2D1::PixelFormat(DXGI_FORMAT_B8G8R8A8_UNORM, D2D1_ALPHA_MODE_PREMULTIPLIED),
    96.0f * dpiScale_,
    96.0f * dpiScale_
  );
  D2D1_HWND_RENDER_TARGET_PROPERTIES hwndProps = D2D1::HwndRenderTargetProperties(
    hwnd_,
    D2D1::SizeU(pw, ph),
    D2D1_PRESENT_OPTIONS_IMMEDIATELY
  );

  HRESULT hr = d2dFactory_->CreateHwndRenderTarget(rtProps, hwndProps, &renderTarget_);
  if (FAILED(hr) || !renderTarget_) return false;

  renderTarget_->SetAntialiasMode(D2D1_ANTIALIAS_MODE_PER_PRIMITIVE);
  renderTarget_->SetTextAntialiasMode(D2D1_TEXT_ANTIALIAS_MODE_GRAYSCALE);
  renderTarget_->CreateSolidColorBrush(D2D1::ColorF(D2D1::ColorF::White), &solidBrush_);

  // Invalidate cached D2D bitmaps (bound to old render target)
  for (auto& kv : nodes_) {
    kv.second.d2dBitmap.Reset();
  }
  return true;
}

void NsWin32D2DHost::DiscardRenderTarget() {
  for (auto& kv : nodes_) {
    kv.second.d2dBitmap.Reset();
  }
  solidBrush_.Reset();
  renderTarget_.Reset();
}

/* ============================================================================
 * Lock-Free SAB CommandRingBuffer Consumer
 * ============================================================================ */

uint32_t NsWin32D2DHost::FlushRing(void* data, size_t byteLen, std::string& errOut) {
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

    DispatchCommand(opcode, flags, propId, nodeId, arg0, arg1, slabData, slabLen);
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

void NsWin32D2DHost::DetachFromParent(uint32_t nodeId) {
  auto it = nodes_.find(nodeId);
  if (it == nodes_.end() || it->second.parentId == 0) return;
  auto pit = nodes_.find(it->second.parentId);
  if (pit != nodes_.end()) {
    auto& ch = pit->second.children;
    ch.erase(std::remove(ch.begin(), ch.end(), nodeId), ch.end());
  }
  it->second.parentId = 0;
}

void NsWin32D2DHost::DestroyNodeRecursive(uint32_t nodeId) {
  auto it = nodes_.find(nodeId);
  if (it == nodes_.end()) return;
  DetachFromParent(nodeId);
  auto children = it->second.children;
  it->second.children.clear();
  for (uint32_t cid : children) {
    auto cit = nodes_.find(cid);
    if (cit != nodes_.end()) {
      cit->second.parentId = 0;
      DestroyNodeRecursive(cid);
    }
  }
  if (hoveredNodeId_ == nodeId) hoveredNodeId_ = 0;
  if (pressedNodeId_ == nodeId) pressedNodeId_ = 0;
  if (focusedNodeId_ == nodeId) focusedNodeId_ = 0;
  if (activeSliderId_ == nodeId) activeSliderId_ = 0;
  if (rootId_ == nodeId) rootId_ = 0;
  nodes_.erase(nodeId);
}

void NsWin32D2DHost::DispatchCommand(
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
      WinD2DNode n{};
      n.id = nodeId;
      n.widgetOpcode = wop;
      n.flags = arg1;
      n.kind = KindForOpcode(wop);
      n.layoutKind = LayoutKindForOpcode(wop);
      if (wop == WOP_STD_WRAP) {
        n.orientation = 1; // WrapLayout defaults to horizontal
      }
      if (n.kind == NodeKind::Button) {
        n.textAlign = 1; // Center text inside buttons by default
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
      DestroyNodeRecursive(nodeId);
      layoutDirty_ = true;
      return;

    case OP_APPEND_CHILD: {
      auto pit = nodes_.find(nodeId);
      auto cit = nodes_.find(arg0);
      if (pit == nodes_.end() || cit == nodes_.end() || nodeId == arg0) return;
      DetachFromParent(arg0);
      pit->second.children.push_back(arg0);
      cit->second.parentId = nodeId;
      layoutDirty_ = true;
      return;
    }

    case OP_INSERT_BEFORE: {
      auto pit = nodes_.find(nodeId);
      auto cit = nodes_.find(arg0);
      if (pit == nodes_.end() || cit == nodes_.end() || nodeId == arg0) return;
      DetachFromParent(arg0);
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
      float w = BitsToFloat(arg0);
      float h = BitsToFloat(arg1);
      if (nodeId != 0) rootId_ = nodeId;
      RunLayoutPass(w > 0.0f ? w : clientWidthDip_, h > 0.0f ? h : clientHeightDip_);
      return;
    }

    case OP_LAYOUT_SET_F32: {
      auto it = nodes_.find(nodeId);
      if (it == nodes_.end()) return;
      auto& n = it->second;
      float v = BitsToFloat(arg0);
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
      float v = BitsToFloat(arg0);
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
      if (it != nodes_.end()) it->second.opacity = Clamp01(BitsToFloat(arg0));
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
      float v = BitsToFloat(arg0);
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
      case VP_CORNER_RADIUS: n.cornerRadius = std::max(0.0f, BitsToFloat(arg0)); break;
      case VP_BORDER_WIDTH: n.borderWidth = std::max(0.0f, BitsToFloat(arg0)); layoutDirty_ = true; break;
      case VP_BORDER_COLOR: n.borderColor = arg0; break;
      case VP_FRAME_POS:
        n.manualFrame = true;
        n.x = BitsToFloat(arg0);
        n.y = BitsToFloat(arg1);
        break;
      case VP_FRAME_SIZE:
        n.manualFrame = true;
        n.width = std::max(0.0f, BitsToFloat(arg0));
        n.height = std::max(0.0f, BitsToFloat(arg1));
        break;
      case VP_TAP_ENABLED: n.tapEnabled = (arg0 != 0); break;
      case VP_GRID_ROWS_SPEC:
        if (slabData) {
          n.gridRows = ParseGridTrackSpecs(std::string(reinterpret_cast<const char*>(slabData), slabLen));
          layoutDirty_ = true;
        }
        break;
      case VP_GRID_COLS_SPEC:
        if (slabData) {
          n.gridCols = ParseGridTrackSpecs(std::string(reinterpret_cast<const char*>(slabData), slabLen));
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
        n.text = slabData ? Utf8ToWide(reinterpret_cast<const char*>(slabData), slabLen) : L"";
        if (n.caretPos > n.text.size()) n.caretPos = n.text.size();
        layoutDirty_ = true;
        break;
      case TP_FONT_SIZE:
        n.fontSize = std::max(6.0f, BitsToFloat(arg0));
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
          n.fontFamily = Utf8ToWide(reinterpret_cast<const char*>(slabData), slabLen);
          layoutDirty_ = true;
        }
        break;
      case TP_VERTICAL_ALIGN:
        n.verticalAlign = static_cast<int>(arg0);
        break;
      case IP_HINT:
        n.hint = slabData ? Utf8ToWide(reinterpret_cast<const char*>(slabData), slabLen) : L"";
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
      case SLP_VALUE: n.value = BitsToFloat(arg0); break;
      case SLP_MIN_VALUE: n.minValue = BitsToFloat(arg0); break;
      case SLP_MAX_VALUE: n.maxValue = BitsToFloat(arg0); break;
      case SLP_ACCENT_COLOR: n.accentColor = arg0; break;
      default: break;
    }
    return;
  }

  if (opcode == WOP_PROGRESS || opcode == WOP_STD_PROGRESS) {
    switch (propId) {
      case PRP_VALUE: n.value = BitsToFloat(arg0); break;
      case PRP_MAX_VALUE: n.maxValue = std::max(0.0001f, BitsToFloat(arg0)); break;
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
      case SCP_SCROLL_X: n.scrollX = BitsToFloat(arg0); ClampScrollOffsets(n); break;
      case SCP_SCROLL_Y: n.scrollY = BitsToFloat(arg0); ClampScrollOffsets(n); break;
      case SCP_SCROLL_TO:
        n.scrollX = BitsToFloat(arg0);
        n.scrollY = BitsToFloat(arg1);
        ClampScrollOffsets(n);
        break;
      case SCP_SHOW_INDICATOR: n.showScrollbar = (arg0 != 0); break;
      case SCP_CONTENT_SIZE:
        n.contentWidth = std::max(0.0f, BitsToFloat(arg0));
        n.contentHeight = std::max(0.0f, BitsToFloat(arg1));
        ClampScrollOffsets(n);
        break;
      default: break;
    }
    return;
  }

  if (opcode == WOP_IMAGE || opcode == WOP_STD_IMAGE) {
    switch (propId) {
      case IMP_SRC: {
        std::wstring next = slabData ? Utf8ToWide(reinterpret_cast<const char*>(slabData), slabLen) : L"";
        if (next != n.imageSrc) {
          n.imageSrc = std::move(next);
          n.imageDirty = true;
          n.wicBitmap.Reset();
          n.d2dBitmap.Reset();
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
 * DirectWrite & WIC Helpers
 * ============================================================================ */

Microsoft::WRL::ComPtr<IDWriteTextFormat> NsWin32D2DHost::CreateTextFormat(
  const std::wstring& family,
  float fontSize,
  int fontWeight,
  bool italic,
  int textAlign,
  int verticalAlign,
  bool textWrap
) {
  Microsoft::WRL::ComPtr<IDWriteTextFormat> fmt;
  if (!dwriteFactory_) return fmt;

  DWRITE_FONT_WEIGHT weight = DWRITE_FONT_WEIGHT_NORMAL;
  if (fontWeight >= 700) weight = DWRITE_FONT_WEIGHT_BOLD;
  else if (fontWeight >= 600) weight = DWRITE_FONT_WEIGHT_SEMI_BOLD;
  else if (fontWeight >= 500) weight = DWRITE_FONT_WEIGHT_MEDIUM;
  else if (fontWeight > 0 && fontWeight <= 300) weight = DWRITE_FONT_WEIGHT_LIGHT;

  const wchar_t* fam = family.empty() ? L"Segoe UI Variable Text" : family.c_str();
  HRESULT hr = dwriteFactory_->CreateTextFormat(
    fam,
    nullptr,
    weight,
    italic ? DWRITE_FONT_STYLE_ITALIC : DWRITE_FONT_STYLE_NORMAL,
    DWRITE_FONT_STRETCH_NORMAL,
    fontSize > 0.0f ? fontSize : 14.0f,
    L"en-US",
    &fmt
  );
  if (FAILED(hr) || !fmt) {
    dwriteFactory_->CreateTextFormat(
      L"Segoe UI", nullptr, weight,
      italic ? DWRITE_FONT_STYLE_ITALIC : DWRITE_FONT_STYLE_NORMAL,
      DWRITE_FONT_STRETCH_NORMAL,
      fontSize > 0.0f ? fontSize : 14.0f,
      L"en-US", &fmt
    );
  }
  if (!fmt) return fmt;

  if (textAlign == 1) fmt->SetTextAlignment(DWRITE_TEXT_ALIGNMENT_CENTER);
  else if (textAlign == 2) fmt->SetTextAlignment(DWRITE_TEXT_ALIGNMENT_TRAILING);
  else fmt->SetTextAlignment(DWRITE_TEXT_ALIGNMENT_LEADING);

  if (verticalAlign == 0) fmt->SetParagraphAlignment(DWRITE_PARAGRAPH_ALIGNMENT_NEAR);
  else if (verticalAlign == 2) fmt->SetParagraphAlignment(DWRITE_PARAGRAPH_ALIGNMENT_FAR);
  else fmt->SetParagraphAlignment(DWRITE_PARAGRAPH_ALIGNMENT_CENTER);

  fmt->SetWordWrapping(textWrap ? DWRITE_WORD_WRAPPING_WRAP : DWRITE_WORD_WRAPPING_NO_WRAP);
  if (!textWrap) {
    DWRITE_TRIMMING trim{DWRITE_TRIMMING_GRANULARITY_CHARACTER, 0, 0};
    Microsoft::WRL::ComPtr<IDWriteInlineObject> ellipsis;
    if (SUCCEEDED(dwriteFactory_->CreateEllipsisTrimmingSign(fmt.Get(), &ellipsis))) {
      fmt->SetTrimming(&trim, ellipsis.Get());
    }
  }
  return fmt;
}

WinTextMetrics NsWin32D2DHost::MeasureText(
  const std::string& utf8Text,
  float fontSize,
  const std::string& fontFamily,
  int fontWeight,
  bool italic,
  float maxWidth
) {
  WinD2DNode tmp{};
  tmp.kind = NodeKind::Text;
  tmp.text = Utf8ToWide(utf8Text.data(), utf8Text.size());
  tmp.fontSize = fontSize > 0.0f ? fontSize : 14.0f;
  if (!fontFamily.empty()) tmp.fontFamily = Utf8ToWide(fontFamily.data(), fontFamily.size());
  tmp.fontWeight = fontWeight;
  tmp.fontItalic = italic;
  tmp.textWrap = (maxWidth > 0.0f && std::isfinite(maxWidth));
  return MeasureNodeTextIntrinsic(tmp, maxWidth);
}

static bool DecodeBase64DataUri(const std::wstring& uri, std::vector<uint8_t>& out) {
  size_t comma = uri.find(L',');
  if (comma == std::wstring::npos) return false;
  static const int8_t kDec[128] = {
    -1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,
    -1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,62,-1,-1,-1,63,52,53,54,55,56,57,58,59,60,61,-1,-1,-1,-1,-1,-1,
    -1, 0, 1, 2, 3, 4, 5, 6, 7, 8, 9,10,11,12,13,14,15,16,17,18,19,20,21,22,23,24,25,-1,-1,-1,-1,-1,
    -1,26,27,28,29,30,31,32,33,34,35,36,37,38,39,40,41,42,43,44,45,46,47,48,49,50,51,-1,-1,-1,-1,-1
  };
  uint32_t buf = 0;
  int bits = 0;
  for (size_t i = comma + 1; i < uri.size(); ++i) {
    wchar_t c = uri[i];
    if (c <= 0 || c >= 128) continue;
    int8_t v = kDec[c];
    if (v < 0) continue;
    buf = (buf << 6) | static_cast<uint32_t>(v);
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      out.push_back(static_cast<uint8_t>((buf >> bits) & 0xffu));
    }
  }
  return !out.empty();
}

void NsWin32D2DHost::LoadNodeImage(WinD2DNode& node) {
  node.imageDirty = false;
  node.wicBitmap.Reset();
  node.d2dBitmap.Reset();
  node.imageNaturalW = 0.0f;
  node.imageNaturalH = 0.0f;
  if (!wicFactory_ || node.imageSrc.empty()) return;

  Microsoft::WRL::ComPtr<IWICBitmapDecoder> decoder;
  HRESULT hr = E_FAIL;

  if (node.imageSrc.rfind(L"data:", 0) == 0) {
    std::vector<uint8_t> bytes;
    if (DecodeBase64DataUri(node.imageSrc, bytes)) {
      HGLOBAL hMem = GlobalAlloc(GMEM_MOVEABLE, bytes.size());
      if (hMem) {
        void* ptr = GlobalLock(hMem);
        if (ptr) {
          std::memcpy(ptr, bytes.data(), bytes.size());
          GlobalUnlock(hMem);
          Microsoft::WRL::ComPtr<IStream> stream;
          if (SUCCEEDED(CreateStreamOnHGlobal(hMem, TRUE, &stream))) {
            hr = wicFactory_->CreateDecoderFromStream(
              stream.Get(), nullptr, WICDecodeMetadataCacheOnLoad, &decoder);
          } else {
            GlobalFree(hMem);
          }
        } else {
          GlobalFree(hMem);
        }
      }
    }
  } else {
    std::wstring path = node.imageSrc;
    if (path.rfind(L"file:///", 0) == 0) path = path.substr(8);
    else if (path.rfind(L"file://", 0) == 0) path = path.substr(7);
    hr = wicFactory_->CreateDecoderFromFilename(
      path.c_str(), nullptr, GENERIC_READ, WICDecodeMetadataCacheOnLoad, &decoder);
  }

  if (FAILED(hr) || !decoder) return;
  Microsoft::WRL::ComPtr<IWICBitmapFrameDecode> frame;
  if (FAILED(decoder->GetFrame(0, &frame)) || !frame) return;

  Microsoft::WRL::ComPtr<IWICFormatConverter> converter;
  if (FAILED(wicFactory_->CreateFormatConverter(&converter)) || !converter) return;
  if (FAILED(converter->Initialize(
        frame.Get(), GUID_WICPixelFormat32bppPBGRA, WICBitmapDitherTypeNone,
        nullptr, 0.0, WICBitmapPaletteTypeCustom))) {
    return;
  }

  UINT w = 0, h = 0;
  if (SUCCEEDED(converter->GetSize(&w, &h))) {
    node.imageNaturalW = static_cast<float>(w);
    node.imageNaturalH = static_cast<float>(h);
  }
  node.wicBitmap = converter;
}

/* ============================================================================
 * Direct2D + DirectWrite Scene Rendering (Shared by Live HWND & WIC PNG)
 * ============================================================================ */

void NsWin32D2DHost::Render() {
  EnsureLayoutUpToDate();
  if (!hwnd_ || !EnsureRenderTarget()) return;

  renderTarget_->BeginDraw();
  RenderToTarget(renderTarget_.Get(), clientWidthDip_, clientHeightDip_, false);
  HRESULT hr = renderTarget_->EndDraw();
  if (hr == D2DERR_RECREATE_TARGET) {
    DiscardRenderTarget();
  }
  frameCount_++;
  dirty_ = false;
}

bool NsWin32D2DHost::CaptureScreenshot(const std::string& utf8PngPath, std::string& errOut) {
  EnsureLayoutUpToDate();
  if (!EnsureFactories(errOut)) return false;

  UINT pixW = std::max<UINT>(1u, static_cast<UINT>(std::round(clientWidthDip_ * dpiScale_)));
  UINT pixH = std::max<UINT>(1u, static_cast<UINT>(std::round(clientHeightDip_ * dpiScale_)));

  Microsoft::WRL::ComPtr<IWICBitmap> wicBitmap;
  HRESULT hr = wicFactory_->CreateBitmap(
    pixW, pixH, GUID_WICPixelFormat32bppPBGRA, WICBitmapCacheOnDemand, &wicBitmap);
  if (FAILED(hr) || !wicBitmap) {
    errOut = "CreateBitmap failed";
    return false;
  }

  D2D1_RENDER_TARGET_PROPERTIES rtProps = D2D1::RenderTargetProperties(
    D2D1_RENDER_TARGET_TYPE_DEFAULT,
    D2D1::PixelFormat(DXGI_FORMAT_B8G8R8A8_UNORM, D2D1_ALPHA_MODE_PREMULTIPLIED),
    96.0f * dpiScale_,
    96.0f * dpiScale_
  );

  Microsoft::WRL::ComPtr<ID2D1RenderTarget> wicRT;
  hr = d2dFactory_->CreateWicBitmapRenderTarget(wicBitmap.Get(), rtProps, &wicRT);
  if (FAILED(hr) || !wicRT) {
    errOut = "CreateWicBitmapRenderTarget failed";
    return false;
  }

  wicRT->SetAntialiasMode(D2D1_ANTIALIAS_MODE_PER_PRIMITIVE);
  wicRT->SetTextAntialiasMode(D2D1_TEXT_ANTIALIAS_MODE_GRAYSCALE);

  wicRT->BeginDraw();
  RenderToTarget(wicRT.Get(), clientWidthDip_, clientHeightDip_, true);
  hr = wicRT->EndDraw();
  if (FAILED(hr)) {
    errOut = "Offscreen EndDraw failed";
    return false;
  }

  std::wstring wPath = Utf8ToWide(utf8PngPath.data(), utf8PngPath.size());
  Microsoft::WRL::ComPtr<IWICStream> stream;
  hr = wicFactory_->CreateStream(&stream);
  if (FAILED(hr) || !stream) {
    errOut = "CreateStream failed";
    return false;
  }
  hr = stream->InitializeFromFilename(wPath.c_str(), GENERIC_WRITE);
  if (FAILED(hr)) {
    errOut = "Failed to open PNG path for writing: " + utf8PngPath;
    return false;
  }

  Microsoft::WRL::ComPtr<IWICBitmapEncoder> encoder;
  hr = wicFactory_->CreateEncoder(GUID_ContainerFormatPng, nullptr, &encoder);
  if (FAILED(hr) || !encoder) { errOut = "CreateEncoder(PNG) failed"; return false; }
  hr = encoder->Initialize(stream.Get(), WICBitmapEncoderNoCache);
  if (FAILED(hr)) { errOut = "Encoder Initialize failed"; return false; }

  Microsoft::WRL::ComPtr<IWICBitmapFrameEncode> frame;
  hr = encoder->CreateNewFrame(&frame, nullptr);
  if (FAILED(hr) || !frame) { errOut = "CreateNewFrame failed"; return false; }
  hr = frame->Initialize(nullptr);
  if (FAILED(hr)) { errOut = "Frame Initialize failed"; return false; }
  hr = frame->SetSize(pixW, pixH);
  if (FAILED(hr)) { errOut = "Frame SetSize failed"; return false; }
  WICPixelFormatGUID fmt = GUID_WICPixelFormat32bppBGRA;
  frame->SetPixelFormat(&fmt);
  hr = frame->WriteSource(wicBitmap.Get(), nullptr);
  if (FAILED(hr)) { errOut = "Frame WriteSource failed"; return false; }
  hr = frame->Commit();
  if (FAILED(hr)) { errOut = "Frame Commit failed"; return false; }
  hr = encoder->Commit();
  if (FAILED(hr)) { errOut = "Encoder Commit failed"; return false; }

  return true;
}

void NsWin32D2DHost::RenderToTarget(ID2D1RenderTarget* rt, float /*vpW*/, float /*vpH*/, bool isOffscreen) {
  rt->SetTransform(D2D1::Matrix3x2F::Identity());
  rt->Clear(RgbaToD2D(windowBgColor_, 1.0f));

  if (rootId_ == 0 || nodes_.find(rootId_) == nodes_.end()) return;

  Microsoft::WRL::ComPtr<ID2D1SolidColorBrush> brush;
  if (!isOffscreen && solidBrush_) {
    brush = solidBrush_;
  } else {
    rt->CreateSolidColorBrush(D2D1::ColorF(D2D1::ColorF::White), &brush);
  }
  if (!brush) return;

  RenderNode(rt, brush.Get(), rootId_, D2D1::Matrix3x2F::Identity(), 1.0f, isOffscreen);
}

static D2D1::Matrix3x2F ComputeLocalTransform(const WinD2DNode& n) {
  D2D1::Matrix3x2F m = D2D1::Matrix3x2F::Translation(n.x, n.y);
  if (n.translateX != 0.0f || n.translateY != 0.0f ||
      n.scaleX != 1.0f || n.scaleY != 1.0f || n.rotateDeg != 0.0f) {
    float px = n.width * n.originX;
    float py = n.height * n.originY;
    D2D1::Matrix3x2F pivot =
      D2D1::Matrix3x2F::Translation(-px, -py) *
      D2D1::Matrix3x2F::Scale(n.scaleX, n.scaleY) *
      D2D1::Matrix3x2F::Rotation(n.rotateDeg) *
      D2D1::Matrix3x2F::Translation(px + n.translateX, py + n.translateY);
    m = pivot * m;
  }
  return m;
}

void NsWin32D2DHost::RenderNode(
  ID2D1RenderTarget* rt,
  ID2D1SolidColorBrush* brush,
  uint32_t nodeId,
  const D2D1::Matrix3x2F& parentTransform,
  float inheritedOpacity,
  bool isOffscreen
) {
  auto it = nodes_.find(nodeId);
  if (it == nodes_.end()) return;
  WinD2DNode& node = it->second;
  node.everRendered = true;
  if (node.visibility != 0 || node.display == 2) return;
  float effOpacity = inheritedOpacity * node.opacity;
  if (effOpacity <= 0.001f || node.width <= 0.0f || node.height <= 0.0f) return;

  D2D1::Matrix3x2F world = ComputeLocalTransform(node) * parentTransform;
  rt->SetTransform(world);

  D2D1_RECT_F bounds = D2D1::RectF(0.0f, 0.0f, node.width, node.height);
  float radius = std::min(node.cornerRadius, std::min(node.width, node.height) * 0.5f);

  // 1. Background fill
  uint32_t bg = node.bgColor;
  if (node.kind == NodeKind::Button && (bg & 0xffu) == 0u) {
    bg = darkMode_ ? 0x2d2d30ffu : 0xf3f3f3ffu;
  } else if (node.kind == NodeKind::Input && (bg & 0xffu) == 0u) {
    bg = darkMode_ ? 0x2b2b2effu : 0xffffffffu;
  }

  if ((bg & 0xffu) > 0u) {
    brush->SetColor(RgbaToD2D(bg, effOpacity));
    if (radius > 0.0f) {
      rt->FillRoundedRectangle(D2D1::RoundedRect(bounds, radius, radius), brush);
    } else {
      rt->FillRectangle(bounds, brush);
    }
  }

  // Interactive hover / pressed overlay for Buttons & tapEnabled containers
  if (node.kind == NodeKind::Button || node.tapEnabled) {
    if (pressedNodeId_ == node.id) {
      brush->SetColor(D2D1::ColorF(0.0f, 0.0f, 0.0f, 0.16f * effOpacity));
      if (radius > 0.0f) rt->FillRoundedRectangle(D2D1::RoundedRect(bounds, radius, radius), brush);
      else rt->FillRectangle(bounds, brush);
    } else if (hoveredNodeId_ == node.id) {
      brush->SetColor(darkMode_ ? D2D1::ColorF(1.0f, 1.0f, 1.0f, 0.08f * effOpacity)
                                : D2D1::ColorF(0.0f, 0.0f, 0.0f, 0.05f * effOpacity));
      if (radius > 0.0f) rt->FillRoundedRectangle(D2D1::RoundedRect(bounds, radius, radius), brush);
      else rt->FillRectangle(bounds, brush);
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
    D2D1_RECT_F bRect = D2D1::RectF(inset, inset, std::max(inset, node.width - inset),
                                    std::max(inset, node.height - inset));
    brush->SetColor(RgbaToD2D(bc, effOpacity));
    if (radius > 0.0f) {
      float br = std::max(0.0f, radius - inset);
      rt->DrawRoundedRectangle(D2D1::RoundedRect(bRect, br, br), brush, bw);
    } else {
      rt->DrawRectangle(bRect, brush, bw);
    }
  }

  // Fluent focus underline & ring for focused TextField
  if (node.kind == NodeKind::Input && focusedNodeId_ == node.id) {
    brush->SetColor(RgbaToD2D(darkMode_ ? 0x60cdffffu : 0x0078d4ffu, effOpacity));
    float r = std::max(radius, 4.0f);
    D2D1_RECT_F fRect = D2D1::RectF(1.0f, 1.0f, std::max(1.0f, node.width - 1.0f),
                                    std::max(1.0f, node.height - 1.0f));
    rt->DrawRoundedRectangle(D2D1::RoundedRect(fRect, r, r), brush, 1.5f);
    rt->FillRectangle(D2D1::RectF(r * 0.5f, std::max(0.0f, node.height - 2.5f),
                                  std::max(r * 0.5f, node.width - r * 0.5f), node.height), brush);
  }

  // 3. Widget-specific content
  switch (node.kind) {
    case NodeKind::Text:
    case NodeKind::Button:
      RenderTextContent(rt, brush, node, node.text, node.textColor, effOpacity, false);
      break;
    case NodeKind::Input: {
      bool showHint = node.text.empty() && !node.hint.empty();
      std::wstring display = showHint ? node.hint : node.text;
      if (!showHint && node.secure && !display.empty()) {
        display.assign(display.size(), L'\u2022');
      }
      uint32_t col = showHint ? node.placeholderColor : node.textColor;
      RenderTextContent(rt, brush, node, display, col, effOpacity, focusedNodeId_ == node.id);
      break;
    }
    case NodeKind::Switch:
      RenderSwitch(rt, brush, node, effOpacity);
      break;
    case NodeKind::Slider:
      RenderSlider(rt, brush, node, effOpacity);
      break;
    case NodeKind::Progress:
      RenderProgress(rt, brush, node, effOpacity);
      break;
    case NodeKind::ActivityIndicator:
      RenderActivityIndicator(rt, brush, node, effOpacity);
      break;
    case NodeKind::Image:
      RenderImage(rt, brush, node, effOpacity, isOffscreen);
      break;
    default:
      break;
  }

  // 4. Children (with clipping & ScrollView translation)
  if (!node.children.empty()) {
    bool clip = node.clipToBounds || node.kind == NodeKind::Scroll;
    Microsoft::WRL::ComPtr<ID2D1Layer> clipLayer;
    Microsoft::WRL::ComPtr<ID2D1RoundedRectangleGeometry> clipGeom;
    bool usedLayer = false;

    if (clip) {
      if (radius > 0.0f && d2dFactory_) {
        if (SUCCEEDED(d2dFactory_->CreateRoundedRectangleGeometry(
              D2D1::RoundedRect(bounds, radius, radius), &clipGeom)) &&
            SUCCEEDED(rt->CreateLayer(nullptr, &clipLayer))) {
          rt->PushLayer(D2D1::LayerParameters(bounds, clipGeom.Get()), clipLayer.Get());
          usedLayer = true;
        }
      }
      if (!usedLayer) {
        rt->PushAxisAlignedClip(bounds, D2D1_ANTIALIAS_MODE_PER_PRIMITIVE);
      }
    }

    D2D1::Matrix3x2F childParent = world;
    if (node.kind == NodeKind::Scroll) {
      childParent = D2D1::Matrix3x2F::Translation(-node.scrollX, -node.scrollY) * world;
    }

    for (uint32_t cid : node.children) {
      RenderNode(rt, brush, cid, childParent, effOpacity, isOffscreen);
    }

    rt->SetTransform(world);
    if (node.kind == NodeKind::Scroll && node.showScrollbar) {
      RenderScrollbars(rt, brush, node, effOpacity);
    }

    if (clip) {
      if (usedLayer) rt->PopLayer();
      else rt->PopAxisAlignedClip();
    }
  }
}

void NsWin32D2DHost::RenderTextContent(
  ID2D1RenderTarget* rt,
  ID2D1SolidColorBrush* brush,
  const WinD2DNode& node,
  const std::wstring& displayText,
  uint32_t colorRgba,
  float effectiveOpacity,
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

  auto fmt = CreateTextFormat(
    node.fontFamily, node.fontSize, node.fontWeight, node.fontItalic,
    node.textAlign, node.verticalAlign, node.textWrap
  );
  if (!fmt) return;

  Microsoft::WRL::ComPtr<IDWriteTextLayout> layout;
  HRESULT hr = dwriteFactory_->CreateTextLayout(
    displayText.c_str(),
    static_cast<UINT32>(displayText.size()),
    fmt.Get(),
    innerW,
    innerH,
    &layout
  );
  if (FAILED(hr) || !layout) return;

  rt->PushAxisAlignedClip(D2D1::RectF(padL, padT, padL + innerW, padT + innerH),
                          D2D1_ANTIALIAS_MODE_PER_PRIMITIVE);

  if (!displayText.empty()) {
    brush->SetColor(RgbaToD2D(colorRgba, effectiveOpacity));
    rt->DrawTextLayout(D2D1::Point2F(padL, padT), layout.Get(), brush,
                       D2D1_DRAW_TEXT_OPTIONS_ENABLE_COLOR_FONT);
  }

  if (drawCaret) {
    ULONGLONG elapsed = GetTickCount64() - caretResetMs_;
    bool visible = ((elapsed / 530ULL) % 2ULL) == 0ULL;
    if (visible) {
      float cx = padL;
      float cyTop = padT + (innerH - node.fontSize * 1.25f) * 0.5f;
      float cyBot = cyTop + node.fontSize * 1.25f;
      if (!node.text.empty()) {
        FLOAT hx = 0.0f, hy = 0.0f;
        DWRITE_HIT_TEST_METRICS hm{};
        UINT32 pos = static_cast<UINT32>(std::min(node.caretPos, node.text.size()));
        if (SUCCEEDED(layout->HitTestTextPosition(pos, FALSE, &hx, &hy, &hm))) {
          cx = padL + hx;
          cyTop = padT + hm.top;
          cyBot = padT + hm.top + std::max(node.fontSize * 1.1f, hm.height);
        }
      }
      brush->SetColor(RgbaToD2D(darkMode_ ? 0xffffffffu : 0x111827ffu, effectiveOpacity));
      rt->FillRectangle(D2D1::RectF(cx, cyTop, cx + 1.5f, cyBot), brush);
    }
  }

  rt->PopAxisAlignedClip();
}

void NsWin32D2DHost::RenderSwitch(
  ID2D1RenderTarget* rt, ID2D1SolidColorBrush* brush, const WinD2DNode& node, float opacity
) {
  float trackW = std::min(44.0f, node.width);
  float trackH = std::min(22.0f, node.height);
  float tx = (node.width - trackW) * 0.5f;
  float ty = (node.height - trackH) * 0.5f;
  float r = trackH * 0.5f;
  D2D1_RECT_F trackRect = D2D1::RectF(tx, ty, tx + trackW, ty + trackH);

  float t = Clamp01(node.thumbAnim);
  uint32_t onCol = (node.accentColor & 0xffu) > 0u ? node.accentColor : 0x0078d4ffu;
  uint32_t offCol = (node.offBgColor & 0xffu) > 0u ? node.offBgColor
                    : (darkMode_ ? 0x3a3a3effu : 0xe5e7ebffu);

  // Track fill
  brush->SetColor(RgbaToD2D(t > 0.5f ? onCol : offCol, opacity));
  rt->FillRoundedRectangle(D2D1::RoundedRect(trackRect, r, r), brush);

  if (t <= 0.5f) {
    brush->SetColor(RgbaToD2D(darkMode_ ? 0x8e8e93ffu : 0x6b7280ffu, opacity));
    rt->DrawRoundedRectangle(D2D1::RoundedRect(trackRect, r, r), brush, 1.25f);
  }

  // Animated circular thumb
  float thumbR = (hoveredNodeId_ == node.id) ? 7.5f : 6.5f;
  float minX = tx + r;
  float maxX = tx + trackW - r;
  float cx = minX + (maxX - minX) * t;
  float cy = ty + r;

  brush->SetColor(RgbaToD2D((t > 0.5f || darkMode_) ? 0xffffffffu : 0x374151ffu, opacity));
  rt->FillEllipse(D2D1::Ellipse(D2D1::Point2F(cx, cy), thumbR, thumbR), brush);
}

void NsWin32D2DHost::RenderSlider(
  ID2D1RenderTarget* rt, ID2D1SolidColorBrush* brush, const WinD2DNode& node, float opacity
) {
  float thumbOuterR = 9.0f;
  float pad = thumbOuterR + 1.0f;
  float trackL = pad;
  float trackR = std::max(trackL + 1.0f, node.width - pad);
  float cy = node.height * 0.5f;
  float trackH = 4.0f;
  float range = std::max(0.0001f, node.maxValue - node.minValue);
  float frac = Clamp01((node.value - node.minValue) / range);
  float thumbX = trackL + (trackR - trackL) * frac;

  // Inactive track
  brush->SetColor(RgbaToD2D(darkMode_ ? 0x4b5563ffu : 0xd1d5dbffu, opacity));
  rt->FillRoundedRectangle(
    D2D1::RoundedRect(D2D1::RectF(trackL, cy - trackH * 0.5f, trackR, cy + trackH * 0.5f), 2.0f, 2.0f),
    brush);

  // Active fill
  uint32_t accent = (node.accentColor & 0xffu) > 0u ? node.accentColor : 0x0078d4ffu;
  brush->SetColor(RgbaToD2D(accent, opacity));
  rt->FillRoundedRectangle(
    D2D1::RoundedRect(D2D1::RectF(trackL, cy - trackH * 0.5f, thumbX, cy + trackH * 0.5f), 2.0f, 2.0f),
    brush);

  // Fluent double-ring thumb
  brush->SetColor(RgbaToD2D(darkMode_ ? 0x3f3f46ffu : 0xffffffffu, opacity));
  rt->FillEllipse(D2D1::Ellipse(D2D1::Point2F(thumbX, cy), thumbOuterR, thumbOuterR), brush);
  brush->SetColor(RgbaToD2D(darkMode_ ? 0x71717affu : 0xcbd5e1ffu, opacity));
  rt->DrawEllipse(D2D1::Ellipse(D2D1::Point2F(thumbX, cy), thumbOuterR, thumbOuterR), brush, 1.0f);

  float innerR = (activeSliderId_ == node.id) ? 4.5f : (hoveredNodeId_ == node.id ? 6.2f : 5.2f);
  brush->SetColor(RgbaToD2D(accent, opacity));
  rt->FillEllipse(D2D1::Ellipse(D2D1::Point2F(thumbX, cy), innerR, innerR), brush);
}

void NsWin32D2DHost::RenderProgress(
  ID2D1RenderTarget* rt, ID2D1SolidColorBrush* brush, const WinD2DNode& node, float opacity
) {
  float h = std::max(4.0f, std::min(node.height, 12.0f));
  float y = (node.height - h) * 0.5f;
  float r = h * 0.5f;
  float frac = Clamp01(node.value / std::max(0.0001f, node.maxValue));

  uint32_t trackCol = (node.trackColor & 0xffu) > 0u ? node.trackColor
                      : (darkMode_ ? 0x374151ffu : 0xe5e7ebffu);
  brush->SetColor(RgbaToD2D(trackCol, opacity));
  rt->FillRoundedRectangle(D2D1::RoundedRect(D2D1::RectF(0.0f, y, node.width, y + h), r, r), brush);

  if (frac > 0.001f) {
    uint32_t accent = (node.accentColor & 0xffu) > 0u ? node.accentColor : 0x0078d4ffu;
    brush->SetColor(RgbaToD2D(accent, opacity));
    float fillW = std::max(h, node.width * frac);
    rt->FillRoundedRectangle(D2D1::RoundedRect(D2D1::RectF(0.0f, y, std::min(node.width, fillW), y + h), r, r), brush);
  }
}

void NsWin32D2DHost::RenderActivityIndicator(
  ID2D1RenderTarget* rt, ID2D1SolidColorBrush* brush, const WinD2DNode& node, float opacity
) {
  if (!node.busy || !d2dFactory_) return;
  float size = std::min(node.width, node.height);
  float cx = node.width * 0.5f;
  float cy = node.height * 0.5f;
  float r = std::max(4.0f, size * 0.38f);
  float stroke = std::max(2.5f, size * 0.11f);

  // Background track ring
  brush->SetColor(RgbaToD2D(darkMode_ ? 0xffffff22u : 0x0000001au, opacity));
  rt->DrawEllipse(D2D1::Ellipse(D2D1::Point2F(cx, cy), r, r), brush, stroke);

  // Rotating 250-degree Fluent arc
  Microsoft::WRL::ComPtr<ID2D1PathGeometry> path;
  if (SUCCEEDED(d2dFactory_->CreatePathGeometry(&path))) {
    Microsoft::WRL::ComPtr<ID2D1GeometrySink> sink;
    if (SUCCEEDED(path->Open(&sink))) {
      float startRad = spinnerAngleDeg_ * 3.14159265f / 180.0f;
      float sweepRad = 240.0f * 3.14159265f / 180.0f;
      D2D1_POINT_2F p0 = D2D1::Point2F(cx + r * std::cos(startRad), cy + r * std::sin(startRad));
      D2D1_POINT_2F p1 = D2D1::Point2F(cx + r * std::cos(startRad + sweepRad), cy + r * std::sin(startRad + sweepRad));
      sink->BeginFigure(p0, D2D1_FIGURE_BEGIN_HOLLOW);
      sink->AddArc(D2D1::ArcSegment(p1, D2D1::SizeF(r, r), 0.0f,
                                    D2D1_SWEEP_DIRECTION_CLOCKWISE, D2D1_ARC_SIZE_LARGE));
      sink->EndFigure(D2D1_FIGURE_END_OPEN);
      sink->Close();

      Microsoft::WRL::ComPtr<ID2D1StrokeStyle> style;
      D2D1_STROKE_STYLE_PROPERTIES sp = D2D1::StrokeStyleProperties(
        D2D1_CAP_STYLE_ROUND, D2D1_CAP_STYLE_ROUND, D2D1_CAP_STYLE_ROUND);
      d2dFactory_->CreateStrokeStyle(sp, nullptr, 0, &style);

      uint32_t accent = (node.accentColor & 0xffu) > 0u ? node.accentColor : 0x60cdffffu;
      brush->SetColor(RgbaToD2D(accent, opacity));
      rt->DrawGeometry(path.Get(), brush, stroke, style.Get());
    }
  }
}

void NsWin32D2DHost::RenderImage(
  ID2D1RenderTarget* rt, ID2D1SolidColorBrush* brush, WinD2DNode& node, float opacity, bool isOffscreen
) {
  if (node.imageDirty) {
    LoadNodeImage(node);
  }
  if (!node.wicBitmap) {
    // Subtle placeholder frame when no image is loaded
    brush->SetColor(RgbaToD2D(darkMode_ ? 0x2a2a30ffu : 0xe5e7ebffu, opacity));
    rt->FillRoundedRectangle(D2D1::RoundedRect(D2D1::RectF(0, 0, node.width, node.height), 4.0f, 4.0f), brush);
    return;
  }

  Microsoft::WRL::ComPtr<ID2D1Bitmap> bmp;
  if (!isOffscreen && node.d2dBitmap) {
    bmp = node.d2dBitmap;
  } else {
    if (SUCCEEDED(rt->CreateBitmapFromWicBitmap(node.wicBitmap.Get(), nullptr, &bmp))) {
      if (!isOffscreen) node.d2dBitmap = bmp;
    }
  }
  if (!bmp) return;

  D2D1_SIZE_F sz = bmp->GetSize();
  D2D1_RECT_F dest = D2D1::RectF(0.0f, 0.0f, node.width, node.height);
  if (node.imageStretch == 0) { // none
    dest = D2D1::RectF(0.0f, 0.0f, sz.width, sz.height);
  } else if (node.imageStretch == 1 && sz.width > 0.0f && sz.height > 0.0f) { // aspectFit
    float s = std::min(node.width / sz.width, node.height / sz.height);
    float dw = sz.width * s, dh = sz.height * s;
    float dx = (node.width - dw) * 0.5f, dy = (node.height - dh) * 0.5f;
    dest = D2D1::RectF(dx, dy, dx + dw, dy + dh);
  } else if (node.imageStretch == 2 && sz.width > 0.0f && sz.height > 0.0f) { // aspectFill
    float s = std::max(node.width / sz.width, node.height / sz.height);
    float dw = sz.width * s, dh = sz.height * s;
    float dx = (node.width - dw) * 0.5f, dy = (node.height - dh) * 0.5f;
    dest = D2D1::RectF(dx, dy, dx + dw, dy + dh);
  }
  rt->PushAxisAlignedClip(D2D1::RectF(0.0f, 0.0f, node.width, node.height), D2D1_ANTIALIAS_MODE_PER_PRIMITIVE);
  rt->DrawBitmap(bmp.Get(), dest, opacity, D2D1_BITMAP_INTERPOLATION_MODE_LINEAR);
  rt->PopAxisAlignedClip();
}

void NsWin32D2DHost::RenderScrollbars(
  ID2D1RenderTarget* rt, ID2D1SolidColorBrush* brush, const WinD2DNode& node, float opacity
) {
  if (node.scrollOrientation == 0 && node.contentHeight > node.height + 1.0f) {
    float barW = 6.0f;
    float margin = 3.0f;
    float trackH = std::max(1.0f, node.height - margin * 2.0f);
    float thumbH = std::max(28.0f, trackH * (node.height / node.contentHeight));
    float maxScroll = std::max(1.0f, node.contentHeight - node.height);
    float thumbY = margin + (trackH - thumbH) * Clamp01(node.scrollY / maxScroll);
    D2D1_RECT_F tr = D2D1::RectF(node.width - barW - margin, thumbY, node.width - margin, thumbY + thumbH);
    brush->SetColor(RgbaToD2D(darkMode_ ? 0xffffff55u : 0x00000044u, opacity));
    rt->FillRoundedRectangle(D2D1::RoundedRect(tr, 3.0f, 3.0f), brush);
  } else if (node.scrollOrientation == 1 && node.contentWidth > node.width + 1.0f) {
    float barH = 6.0f;
    float margin = 3.0f;
    float trackW = std::max(1.0f, node.width - margin * 2.0f);
    float thumbW = std::max(28.0f, trackW * (node.width / node.contentWidth));
    float maxScroll = std::max(1.0f, node.contentWidth - node.width);
    float thumbX = margin + (trackW - thumbW) * Clamp01(node.scrollX / maxScroll);
    D2D1_RECT_F tr = D2D1::RectF(thumbX, node.height - barH - margin, thumbX + thumbW, node.height - margin);
    brush->SetColor(RgbaToD2D(darkMode_ ? 0xffffff55u : 0x00000044u, opacity));
    rt->FillRoundedRectangle(D2D1::RoundedRect(tr, 3.0f, 3.0f), brush);
  }
}

/* ============================================================================
 * Hit-Testing, Interaction, Input, & Animations
 * ============================================================================ */

bool NsWin32D2DHost::ComputeNodeWorldRect(uint32_t nodeId, D2D1_RECT_F& outRect) const {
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

  D2D1::Matrix3x2F m = D2D1::Matrix3x2F::Identity();
  for (auto rit = chain.rbegin(); rit != chain.rend(); ++rit) {
    const auto& n = nodes_.at(*rit);
    m = ComputeLocalTransform(n) * m;
    if (*rit != nodeId && n.kind == NodeKind::Scroll) {
      m = D2D1::Matrix3x2F::Translation(-n.scrollX, -n.scrollY) * m;
    }
  }

  const auto& target = it->second;
  D2D1_POINT_2F p0 = m.TransformPoint(D2D1::Point2F(0.0f, 0.0f));
  D2D1_POINT_2F p1 = m.TransformPoint(D2D1::Point2F(target.width, target.height));
  outRect = D2D1::RectF(std::min(p0.x, p1.x), std::min(p0.y, p1.y),
                        std::max(p0.x, p1.x), std::max(p0.y, p1.y));
  return true;
}

uint32_t NsWin32D2DHost::HitTest(float x, float y) const {
  if (rootId_ == 0) return 0;
  return HitTestNode(rootId_, x, y, D2D1::Matrix3x2F::Identity());
}

uint32_t NsWin32D2DHost::HitTestNode(
  uint32_t nodeId, float x, float y, const D2D1::Matrix3x2F& parentTransform
) const {
  auto it = nodes_.find(nodeId);
  if (it == nodes_.end()) return 0;
  const auto& n = it->second;
  if (n.visibility != 0 || n.display == 2 || n.opacity <= 0.001f) return 0;

  D2D1::Matrix3x2F world = ComputeLocalTransform(n) * parentTransform;
  D2D1::Matrix3x2F inv = world;
  if (!inv.Invert()) return 0;
  D2D1_POINT_2F local = inv.TransformPoint(D2D1::Point2F(x, y));
  bool inside = (local.x >= 0.0f && local.y >= 0.0f && local.x <= n.width && local.y <= n.height);

  bool clip = n.clipToBounds || n.kind == NodeKind::Scroll;
  if (clip && !inside) return 0;

  D2D1::Matrix3x2F childParent = world;
  if (n.kind == NodeKind::Scroll) {
    childParent = D2D1::Matrix3x2F::Translation(-n.scrollX, -n.scrollY) * world;
  }

  for (auto rit = n.children.rbegin(); rit != n.children.rend(); ++rit) {
    uint32_t hit = HitTestNode(*rit, x, y, childParent);
    if (hit != 0) return hit;
  }

  return inside ? nodeId : 0;
}

uint32_t NsWin32D2DHost::FindAncestorOfKind(uint32_t startId, NodeKind kind) const {
  uint32_t cur = startId;
  while (cur != 0) {
    auto it = nodes_.find(cur);
    if (it == nodes_.end()) break;
    if (it->second.kind == kind) return cur;
    cur = it->second.parentId;
  }
  return 0;
}

uint32_t NsWin32D2DHost::FindInteractiveTarget(uint32_t hitId) const {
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

void NsWin32D2DHost::ClampScrollOffsets(WinD2DNode& node) {
  float maxX = std::max(0.0f, node.contentWidth - node.width);
  float maxY = std::max(0.0f, node.contentHeight - node.height);
  node.scrollX = std::clamp(node.scrollX, 0.0f, maxX);
  node.scrollY = std::clamp(node.scrollY, 0.0f, maxY);
}

void NsWin32D2DHost::UpdateSliderFromPoint(uint32_t nodeId, float x) {
  auto it = nodes_.find(nodeId);
  if (it == nodes_.end()) return;
  D2D1_RECT_F rc{};
  if (!ComputeNodeWorldRect(nodeId, rc)) return;
  float pad = 10.0f;
  float left = rc.left + pad;
  float right = std::max(left + 1.0f, rc.right - pad);
  float frac = Clamp01((x - left) / (right - left));
  auto& n = it->second;
  float next = n.minValue + frac * (n.maxValue - n.minValue);
  if (std::fabs(next - n.value) > 0.001f) {
    n.value = next;
    dirty_ = true;
    WinHostEvent ev{};
    ev.type = HostEventType::ValueChange;
    ev.nodeId = nodeId;
    ev.value = next;
    PushEvent(ev);
  }
}

void NsWin32D2DHost::UpdateCursorForNode(uint32_t nodeId) {
  auto it = nodes_.find(nodeId);
  LPCWSTR cursor = IDC_ARROW;
  if (it != nodes_.end()) {
    auto k = it->second.kind;
    if (k == NodeKind::Input) cursor = IDC_IBEAM;
    else if (k == NodeKind::Button || k == NodeKind::Switch || k == NodeKind::Slider || it->second.tapEnabled) {
      cursor = IDC_HAND;
    }
  }
  SetCursor(LoadCursorW(nullptr, cursor));
}

void NsWin32D2DHost::HandlePointerMove(float x, float y) {
  EnsureLayoutUpToDate();
  if (activeSliderId_ != 0) {
    UpdateSliderFromPoint(activeSliderId_, x);
    return;
  }
  uint32_t hit = HitTest(x, y);
  uint32_t target = FindInteractiveTarget(hit);
  if (target != hoveredNodeId_) {
    hoveredNodeId_ = target;
    dirty_ = true;
    WinHostEvent ev{};
    ev.type = HostEventType::Hover;
    ev.nodeId = target;
    ev.x = x;
    ev.y = y;
    PushEvent(ev);
  }
  UpdateCursorForNode(target);
}

void NsWin32D2DHost::HandlePointerDown(float x, float y) {
  EnsureLayoutUpToDate();
  uint32_t hit = HitTest(x, y);
  uint32_t target = FindInteractiveTarget(hit);
  pressedNodeId_ = target;
  dirty_ = true;

  auto it = nodes_.find(target);
  if (it != nodes_.end() && it->second.kind == NodeKind::Input && it->second.editable) {
    if (focusedNodeId_ != target) {
      if (focusedNodeId_ != 0) {
        WinHostEvent blurEv{};
        blurEv.type = HostEventType::Blur;
        blurEv.nodeId = focusedNodeId_;
        PushEvent(blurEv);
      }
      focusedNodeId_ = target;
      it->second.caretPos = it->second.text.size();
      caretResetMs_ = GetTickCount64();
      WinHostEvent focusEv{};
      focusEv.type = HostEventType::Focus;
      focusEv.nodeId = target;
      PushEvent(focusEv);
    }
  } else if (focusedNodeId_ != 0) {
    WinHostEvent blurEv{};
    blurEv.type = HostEventType::Blur;
    blurEv.nodeId = focusedNodeId_;
    PushEvent(blurEv);
    focusedNodeId_ = 0;
  }

  if (it != nodes_.end() && it->second.kind == NodeKind::Slider) {
    activeSliderId_ = target;
    if (hwnd_) SetCapture(hwnd_);
    UpdateSliderFromPoint(target, x);
  }
}

void NsWin32D2DHost::HandlePointerUp(float x, float y) {
  EnsureLayoutUpToDate();
  if (activeSliderId_ != 0) {
    UpdateSliderFromPoint(activeSliderId_, x);
    activeSliderId_ = 0;
    if (hwnd_) ReleaseCapture();
    pressedNodeId_ = 0;
    dirty_ = true;
    return;
  }

  uint32_t hit = HitTest(x, y);
  uint32_t target = FindInteractiveTarget(hit);
  uint32_t pressed = pressedNodeId_;
  pressedNodeId_ = 0;
  dirty_ = true;

  if (target != 0 && target == pressed) {
    auto it = nodes_.find(target);
    if (it != nodes_.end()) {
      if (it->second.kind == NodeKind::Switch) {
        it->second.checked = !it->second.checked;
        WinHostEvent ev{};
        ev.type = HostEventType::CheckedChange;
        ev.nodeId = target;
        ev.checked = it->second.checked;
        PushEvent(ev);
      }
      WinHostEvent tap{};
      tap.type = HostEventType::Tap;
      tap.nodeId = target;
      tap.x = x;
      tap.y = y;
      PushEvent(tap);
    }
  }
}

void NsWin32D2DHost::HandleWheel(float x, float y, float deltaY, float deltaX) {
  EnsureLayoutUpToDate();
  uint32_t hit = HitTest(x, y);
  uint32_t scrollId = FindAncestorOfKind(hit, NodeKind::Scroll);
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
  ClampScrollOffsets(n);
  if (n.scrollX != prevX || n.scrollY != prevY) {
    dirty_ = true;
    WinHostEvent ev{};
    ev.type = HostEventType::Scroll;
    ev.nodeId = scrollId;
    ev.scrollX = n.scrollX;
    ev.scrollY = n.scrollY;
    PushEvent(ev);
  }
}

void NsWin32D2DHost::HandleCharInput(wchar_t ch) {
  if (focusedNodeId_ == 0) return;
  auto it = nodes_.find(focusedNodeId_);
  if (it == nodes_.end() || it->second.kind != NodeKind::Input || !it->second.editable) return;
  if (ch < 32 || ch == 127) return; // control chars handled in KeyDown
  auto& n = it->second;
  if (n.maxLength > 0 && static_cast<int>(n.text.size()) >= n.maxLength) return;
  size_t pos = std::min(n.caretPos, n.text.size());
  n.text.insert(n.text.begin() + static_cast<ptrdiff_t>(pos), ch);
  n.caretPos = pos + 1;
  caretResetMs_ = GetTickCount64();
  dirty_ = true;

  WinHostEvent ev{};
  ev.type = HostEventType::TextChange;
  ev.nodeId = focusedNodeId_;
  ev.text = WideToUtf8(n.text);
  PushEvent(ev);
}

void NsWin32D2DHost::HandleKeyDown(uint32_t vkCode) {
  if (focusedNodeId_ == 0) return;
  auto it = nodes_.find(focusedNodeId_);
  if (it == nodes_.end() || it->second.kind != NodeKind::Input || !it->second.editable) return;
  auto& n = it->second;
  bool changed = false;

  switch (vkCode) {
    case VK_BACK:
      if (n.caretPos > 0 && !n.text.empty()) {
        size_t pos = std::min(n.caretPos, n.text.size());
        n.text.erase(pos - 1, 1);
        n.caretPos = pos - 1;
        changed = true;
      }
      break;
    case VK_DELETE:
      if (n.caretPos < n.text.size()) {
        n.text.erase(n.caretPos, 1);
        changed = true;
      }
      break;
    case VK_LEFT:
      if (n.caretPos > 0) { n.caretPos--; dirty_ = true; }
      break;
    case VK_RIGHT:
      if (n.caretPos < n.text.size()) { n.caretPos++; dirty_ = true; }
      break;
    case VK_HOME:
      n.caretPos = 0; dirty_ = true;
      break;
    case VK_END:
      n.caretPos = n.text.size(); dirty_ = true;
      break;
    case VK_ESCAPE: {
      WinHostEvent blurEv{};
      blurEv.type = HostEventType::Blur;
      blurEv.nodeId = focusedNodeId_;
      PushEvent(blurEv);
      focusedNodeId_ = 0;
      dirty_ = true;
      return;
    }
    default:
      break;
  }

  caretResetMs_ = GetTickCount64();
  if (changed) {
    dirty_ = true;
    WinHostEvent ev{};
    ev.type = HostEventType::TextChange;
    ev.nodeId = focusedNodeId_;
    ev.text = WideToUtf8(n.text);
    PushEvent(ev);
  }
}

void NsWin32D2DHost::SimulateClick(float x, float y) {
  HandlePointerMove(x, y);
  HandlePointerDown(x, y);
  HandlePointerUp(x, y);
  if (dirty_) Render();
}

void NsWin32D2DHost::SimulateMove(float x, float y) {
  HandlePointerMove(x, y);
  if (dirty_) Render();
}

void NsWin32D2DHost::SimulateScroll(float x, float y, float deltaY, float deltaX) {
  HandleWheel(x, y, deltaY, deltaX);
  if (dirty_) Render();
}

void NsWin32D2DHost::SimulateText(const std::string& utf8Text) {
  std::wstring w = Utf8ToWide(utf8Text.data(), utf8Text.size());
  for (wchar_t ch : w) {
    if (ch == L'\b') HandleKeyDown(VK_BACK);
    else HandleCharInput(ch);
  }
  if (dirty_) Render();
}

void NsWin32D2DHost::SimulateKey(uint32_t vkCode) {
  HandleKeyDown(vkCode);
  if (dirty_) Render();
}

void NsWin32D2DHost::StepAnimations() {
  ULONGLONG now = GetTickCount64();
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

bool NsWin32D2DHost::HasActiveAnimations() const {
  if (focusedNodeId_ != 0) return true;
  for (const auto& kv : nodes_) {
    if (kv.second.kind == NodeKind::ActivityIndicator && kv.second.busy && kv.second.visibility == 0) {
      return true;
    }
  }
  return false;
}

void NsWin32D2DHost::PushEvent(const WinHostEvent& ev) {
  pendingEvents_.push_back(ev);
}

bool NsWin32D2DHost::PumpMessages(std::vector<WinHostEvent>& outEvents) {
  MSG msg{};
  while (PeekMessageW(&msg, nullptr, 0, 0, PM_REMOVE)) {
    if (msg.message == WM_QUIT) {
      open_ = false;
      break;
    }
    TranslateMessage(&msg);
    DispatchMessageW(&msg);
  }

  StepAnimations();
  if (open_ && (dirty_ || layoutDirty_)) {
    Render();
  }

  if (!pendingEvents_.empty()) {
    outEvents.swap(pendingEvents_);
    pendingEvents_.clear();
  }
  return open_;
}

/* ============================================================================
 * Win32 Window Procedure
 * ============================================================================ */

LRESULT CALLBACK NsWin32D2DHost::StaticWndProc(HWND hwnd, UINT msg, WPARAM wParam, LPARAM lParam) {
  NsWin32D2DHost* self = nullptr;
  if (msg == WM_NCCREATE) {
    auto* cs = reinterpret_cast<CREATESTRUCTW*>(lParam);
    self = reinterpret_cast<NsWin32D2DHost*>(cs->lpCreateParams);
    SetWindowLongPtrW(hwnd, GWLP_USERDATA, reinterpret_cast<LONG_PTR>(self));
    self->hwnd_ = hwnd;
  } else {
    self = reinterpret_cast<NsWin32D2DHost*>(GetWindowLongPtrW(hwnd, GWLP_USERDATA));
  }
  if (self) return self->HandleMessage(msg, wParam, lParam);
  return DefWindowProcW(hwnd, msg, wParam, lParam);
}

LRESULT NsWin32D2DHost::HandleMessage(UINT msg, WPARAM wParam, LPARAM lParam) {
  switch (msg) {
    case WM_ERASEBKGND:
      return 1;

    case WM_PAINT: {
      PAINTSTRUCT ps{};
      BeginPaint(hwnd_, &ps);
      Render();
      EndPaint(hwnd_, &ps);
      return 0;
    }

    case WM_GETMINMAXINFO: {
      auto* mmi = reinterpret_cast<MINMAXINFO*>(lParam);
      mmi->ptMinTrackSize.x = static_cast<LONG>(std::round(minWidth_ * dpiScale_));
      mmi->ptMinTrackSize.y = static_cast<LONG>(std::round(minHeight_ * dpiScale_));
      return 0;
    }

    case WM_SIZE: {
      UINT pw = LOWORD(lParam);
      UINT ph = HIWORD(lParam);
      if (pw > 0 && ph > 0) {
        if (renderTarget_) {
          renderTarget_->Resize(D2D1::SizeU(pw, ph));
        }
        clientWidthDip_ = static_cast<float>(pw) / dpiScale_;
        clientHeightDip_ = static_cast<float>(ph) / dpiScale_;
        layoutDirty_ = true;
        dirty_ = true;

        WinHostEvent ev{};
        ev.type = HostEventType::Resize;
        ev.width = clientWidthDip_;
        ev.height = clientHeightDip_;
        PushEvent(ev);
      }
      return 0;
    }

    case WM_DPICHANGED: {
      UINT newDpi = HIWORD(wParam);
      if (newDpi > 0) {
        dpiScale_ = static_cast<float>(newDpi) / 96.0f;
        if (renderTarget_) {
          renderTarget_->SetDpi(96.0f * dpiScale_, 96.0f * dpiScale_);
        }
      }
      auto* suggested = reinterpret_cast<const RECT*>(lParam);
      if (suggested) {
        SetWindowPos(hwnd_, nullptr, suggested->left, suggested->top,
                     suggested->right - suggested->left, suggested->bottom - suggested->top,
                     SWP_NOZORDER | SWP_NOACTIVATE);
      }
      layoutDirty_ = true;
      dirty_ = true;
      return 0;
    }

    case WM_MOUSEMOVE: {
      if (!trackingMouseLeave_) {
        TRACKMOUSEEVENT tme{sizeof(TRACKMOUSEEVENT), TME_LEAVE, hwnd_, 0};
        TrackMouseEvent(&tme);
        trackingMouseLeave_ = true;
      }
      float x = static_cast<float>(GET_X_LPARAM(lParam)) / dpiScale_;
      float y = static_cast<float>(GET_Y_LPARAM(lParam)) / dpiScale_;
      HandlePointerMove(x, y);
      return 0;
    }

    case WM_MOUSELEAVE:
      trackingMouseLeave_ = false;
      if (hoveredNodeId_ != 0) {
        hoveredNodeId_ = 0;
        dirty_ = true;
      }
      return 0;

    case WM_SETCURSOR:
      if (LOWORD(lParam) == HTCLIENT) {
        UpdateCursorForNode(hoveredNodeId_);
        return TRUE;
      }
      break;

    case WM_LBUTTONDOWN: {
      SetFocus(hwnd_);
      float x = static_cast<float>(GET_X_LPARAM(lParam)) / dpiScale_;
      float y = static_cast<float>(GET_Y_LPARAM(lParam)) / dpiScale_;
      HandlePointerDown(x, y);
      return 0;
    }

    case WM_LBUTTONUP: {
      float x = static_cast<float>(GET_X_LPARAM(lParam)) / dpiScale_;
      float y = static_cast<float>(GET_Y_LPARAM(lParam)) / dpiScale_;
      HandlePointerUp(x, y);
      return 0;
    }

    case WM_MOUSEWHEEL: {
      POINT pt{GET_X_LPARAM(lParam), GET_Y_LPARAM(lParam)};
      ScreenToClient(hwnd_, &pt);
      float x = static_cast<float>(pt.x) / dpiScale_;
      float y = static_cast<float>(pt.y) / dpiScale_;
      float delta = static_cast<float>(GET_WHEEL_DELTA_WPARAM(wParam)) / 120.0f * 48.0f;
      HandleWheel(x, y, delta, 0.0f);
      return 0;
    }

    case WM_MOUSEHWHEEL: {
      POINT pt{GET_X_LPARAM(lParam), GET_Y_LPARAM(lParam)};
      ScreenToClient(hwnd_, &pt);
      float x = static_cast<float>(pt.x) / dpiScale_;
      float y = static_cast<float>(pt.y) / dpiScale_;
      float delta = static_cast<float>(GET_WHEEL_DELTA_WPARAM(wParam)) / 120.0f * 48.0f;
      HandleWheel(x, y, 0.0f, -delta);
      return 0;
    }

    case WM_CHAR:
      HandleCharInput(static_cast<wchar_t>(wParam));
      return 0;

    case WM_KEYDOWN:
      HandleKeyDown(static_cast<uint32_t>(wParam));
      return 0;

    case WM_CLOSE: {
      open_ = false;
      WinHostEvent ev{};
      ev.type = HostEventType::Close;
      PushEvent(ev);
      DestroyWindow(hwnd_);
      return 0;
    }

    case WM_DESTROY:
      open_ = false;
      hwnd_ = nullptr;
      return 0;

    default:
      break;
  }
  return DefWindowProcW(hwnd_, msg, wParam, lParam);
}

} // namespace ns::win32
