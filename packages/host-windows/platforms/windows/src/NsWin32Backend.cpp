#ifndef WIN32_LEAN_AND_MEAN
#define WIN32_LEAN_AND_MEAN
#endif
#ifndef NOMINMAX
#define NOMINMAX
#endif

#include <windows.h>
#include <windowsx.h>
#include <commctrl.h>
#include <uxtheme.h>
#include <dwmapi.h>
#include <oleacc.h>
#include <wincodec.h>
#include <wrl/client.h>

#include "NsDesktopEngine.h"

#include <algorithm>
#include <cmath>
#include <cstdint>
#include <cstring>
#include <memory>
#include <string>
#include <unordered_map>
#include <vector>

#ifndef DWMWA_USE_IMMERSIVE_DARK_MODE
#define DWMWA_USE_IMMERSIVE_DARK_MODE 20
#endif

#ifndef PW_RENDERFULLCONTENT
#define PW_RENDERFULLCONTENT 0x00000002
#endif

#ifndef PBM_SETMARQUEE
#define PBM_SETMARQUEE (WM_USER + 10)
#endif

#ifndef PBS_MARQUEE
#define PBS_MARQUEE 0x08
#endif

#ifndef EM_SETCUEBANNER
#define EM_SETCUEBANNER 0x1501
#endif

namespace ns::desktop {

namespace {

using Microsoft::WRL::ComPtr;

constexpr const wchar_t* kHostWindowClass = L"NativeScriptWin32HostWindow";
constexpr const wchar_t* kContainerClass = L"NativeScriptWin32Container";
constexpr const wchar_t* kScrollViewClass = L"NativeScriptWin32ScrollView";
constexpr int kSliderTrackSteps = 1000;
constexpr int kProgressSteps = 1000;
constexpr UINT_PTR kAnimTimerId = 0x4E53u;

// Inline COM GUIDs for MSAA IAccPropServices (implemented in oleacc.dll via ole32.lib CoCreateInstance)
static const GUID kClsidAccPropServices = {
  0xb5f8350b, 0x0548, 0x48b1, {0xa6, 0xee, 0x88, 0xbd, 0x00, 0xb4, 0xa5, 0xe7}
};
static const GUID kIidAccPropServices = {
  0x6e26e776, 0x04f0, 0x495d, {0x80, 0xe4, 0x33, 0x30, 0x35, 0x2e, 0x31, 0x69}
};
static const GUID kPropIdAccName = {
  0x608d3df8, 0x8128, 0x4aa7, {0xa4, 0x28, 0xf5, 0x5e, 0x49, 0x26, 0x72, 0x91}
};
static const GUID kPropIdAccDescription = {
  0x4d48dfe4, 0xbd3f, 0x491f, {0xa6, 0x48, 0x49, 0x2d, 0x6f, 0x20, 0xc5, 0x88}
};
static const GUID kPropIdAccValue = {
  0x123fe4bd, 0x3bf7, 0x44aa, {0x83, 0xcf, 0x32, 0x78, 0x9f, 0x33, 0x81, 0x64}
};
static const GUID kPropIdAccRole = {
  0xcb905ff2, 0x7bd1, 0x4c05, {0xb3, 0xc8, 0xe6, 0xc2, 0x41, 0x36, 0x4d, 0x70}
};
static const GUID kPropIdAccState = {
  0xa8d4d5b0, 0x0a21, 0x42d0, {0xa5, 0xc0, 0x51, 0x4e, 0x98, 0x4f, 0x45, 0x7b}
};

LONG mapA11yRoleToMsaa(int32_t role) {
  switch (role) {
    case A11Y_ROLE_BUTTON:
    case A11Y_ROLE_IMAGE_BUTTON: return ROLE_SYSTEM_PUSHBUTTON;
    case A11Y_ROLE_LINK: return ROLE_SYSTEM_LINK;
    case A11Y_ROLE_HEADER: return ROLE_SYSTEM_STATICTEXT;
    case A11Y_ROLE_IMAGE: return ROLE_SYSTEM_GRAPHIC;
    case A11Y_ROLE_SEARCH: return ROLE_SYSTEM_TEXT;
    case A11Y_ROLE_STATIC_TEXT:
    case A11Y_ROLE_SUMMARY: return ROLE_SYSTEM_STATICTEXT;
    case A11Y_ROLE_ADJUSTABLE: return ROLE_SYSTEM_SLIDER;
    case A11Y_ROLE_CHECKBOX: return ROLE_SYSTEM_CHECKBUTTON;
    case A11Y_ROLE_SWITCH: return ROLE_SYSTEM_CHECKBUTTON;
    case A11Y_ROLE_RADIO_BUTTON: return ROLE_SYSTEM_RADIOBUTTON;
    case A11Y_ROLE_TAB: return ROLE_SYSTEM_PAGETAB;
    case A11Y_ROLE_PROGRESS_BAR: return ROLE_SYSTEM_PROGRESSBAR;
    case A11Y_ROLE_SPIN_BUTTON: return ROLE_SYSTEM_SPINBUTTON;
    default: return ROLE_SYSTEM_CLIENT;
  }
}

bool gClassesRegistered = false;
bool gComCtlInitialized = false;
bool gUxThemeDarkInitialized = false;

using FnSetPreferredAppMode = int(WINAPI*)(int);
using FnAllowDarkModeForWindow = BOOL(WINAPI*)(HWND, BOOL);
using FnFlushMenuThemes = void(WINAPI*)();

FnSetPreferredAppMode gSetPreferredAppMode = nullptr;
FnAllowDarkModeForWindow gAllowDarkModeForWindow = nullptr;
FnFlushMenuThemes gFlushMenuThemes = nullptr;

void initUxThemeDarkMode() {
  if (gUxThemeDarkInitialized) return;
  gUxThemeDarkInitialized = true;
  HMODULE hUx = GetModuleHandleW(L"uxtheme.dll");
  if (!hUx) hUx = LoadLibraryW(L"uxtheme.dll");
  if (!hUx) return;
  gSetPreferredAppMode = reinterpret_cast<FnSetPreferredAppMode>(
    GetProcAddress(hUx, MAKEINTRESOURCEA(135))
  );
  gAllowDarkModeForWindow = reinterpret_cast<FnAllowDarkModeForWindow>(
    GetProcAddress(hUx, MAKEINTRESOURCEA(133))
  );
  gFlushMenuThemes = reinterpret_cast<FnFlushMenuThemes>(
    GetProcAddress(hUx, MAKEINTRESOURCEA(136))
  );
}

std::wstring utf8ToWide(const char* data, size_t len) {
  if (!data || len == 0) return {};
  int needed = MultiByteToWideChar(CP_UTF8, 0, data, static_cast<int>(len), nullptr, 0);
  if (needed <= 0) return {};
  std::wstring out(static_cast<size_t>(needed), L'\0');
  MultiByteToWideChar(CP_UTF8, 0, data, static_cast<int>(len), &out[0], needed);
  return out;
}

std::wstring utf8ToWide(const std::string& s) {
  return utf8ToWide(s.data(), s.size());
}

std::string wideToUtf8(const wchar_t* data, size_t len) {
  if (!data || len == 0) return {};
  int needed = WideCharToMultiByte(CP_UTF8, 0, data, static_cast<int>(len), nullptr, 0, nullptr, nullptr);
  if (needed <= 0) return {};
  std::string out(static_cast<size_t>(needed), '\0');
  WideCharToMultiByte(CP_UTF8, 0, data, static_cast<int>(len), &out[0], needed, nullptr, nullptr);
  return out;
}

std::string wideToUtf8(const std::wstring& s) {
  return wideToUtf8(s.data(), s.size());
}

COLORREF rgbaToColorRef(uint32_t rgba) {
  NsColorRgba c(rgba);
  return RGB(c.r(), c.g(), c.b());
}

float bitsToFloat(uint32_t bits) {
  float f = 0.0f;
  std::memcpy(&f, &bits, sizeof(float));
  return f;
}

float clamp01(float v) {
  return v < 0.0f ? 0.0f : (v > 1.0f ? 1.0f : v);
}

bool decodeBase64DataUri(const std::wstring& uri, std::vector<uint8_t>& out) {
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

/* ============================================================================
 * WIC Image Decoder -> Native GDI HBITMAP Cache (Zero Direct2D)
 * ============================================================================ */

struct CachedWicBitmap {
  HBITMAP hBitmap = nullptr;
  float naturalW = 0.0f;
  float naturalH = 0.0f;
  bool attempted = false;

  ~CachedWicBitmap() {
    if (hBitmap) {
      DeleteObject(hBitmap);
      hBitmap = nullptr;
    }
  }
};

class WicGdiBitmapCache {
public:
  void setFactory(IWICImagingFactory* factory) { wicFactory_ = factory; }
  void clear() { entries_.clear(); }

  CachedWicBitmap* getOrLoad(const std::string& src) {
    if (src.empty() || !wicFactory_) return nullptr;
    auto& ptr = entries_[src];
    if (!ptr) ptr = std::make_unique<CachedWicBitmap>();
    auto& entry = *ptr;
    if (entry.attempted) {
      return entry.hBitmap ? &entry : nullptr;
    }
    entry.attempted = true;

    std::wstring wSrc = utf8ToWide(src);
    ComPtr<IWICBitmapDecoder> decoder;
    HRESULT hr = E_FAIL;

    if (wSrc.rfind(L"data:", 0) == 0) {
      std::vector<uint8_t> bytes;
      if (decodeBase64DataUri(wSrc, bytes)) {
        HGLOBAL hMem = GlobalAlloc(GMEM_MOVEABLE, bytes.size());
        if (hMem) {
          void* raw = GlobalLock(hMem);
          if (raw) {
            std::memcpy(raw, bytes.data(), bytes.size());
            GlobalUnlock(hMem);
            ComPtr<IStream> stream;
            if (SUCCEEDED(CreateStreamOnHGlobal(hMem, TRUE, &stream))) {
              hr = wicFactory_->CreateDecoderFromStream(
                stream.Get(), nullptr, WICDecodeMetadataCacheOnLoad, &decoder
              );
            } else {
              GlobalFree(hMem);
            }
          } else {
            GlobalFree(hMem);
          }
        }
      }
    } else {
      std::wstring path = wSrc;
      if (path.rfind(L"file:///", 0) == 0) path = path.substr(8);
      else if (path.rfind(L"file://", 0) == 0) path = path.substr(7);
      hr = wicFactory_->CreateDecoderFromFilename(
        path.c_str(), nullptr, GENERIC_READ, WICDecodeMetadataCacheOnLoad, &decoder
      );
    }

    if (FAILED(hr) || !decoder) return nullptr;
    ComPtr<IWICBitmapFrameDecode> frame;
    if (FAILED(decoder->GetFrame(0, &frame)) || !frame) return nullptr;

    ComPtr<IWICFormatConverter> converter;
    if (FAILED(wicFactory_->CreateFormatConverter(&converter)) || !converter) return nullptr;
    if (FAILED(converter->Initialize(
          frame.Get(), GUID_WICPixelFormat32bppBGRA, WICBitmapDitherTypeNone,
          nullptr, 0.0, WICBitmapPaletteTypeCustom))) {
      return nullptr;
    }

    UINT w = 0, h = 0;
    if (FAILED(converter->GetSize(&w, &h)) || w == 0 || h == 0) return nullptr;

    BITMAPINFO bmi{};
    bmi.bmiHeader.biSize = sizeof(BITMAPINFOHEADER);
    bmi.bmiHeader.biWidth = static_cast<LONG>(w);
    bmi.bmiHeader.biHeight = -static_cast<LONG>(h); // top-down DIB
    bmi.bmiHeader.biPlanes = 1;
    bmi.bmiHeader.biBitCount = 32;
    bmi.bmiHeader.biCompression = BI_RGB;

    void* bits = nullptr;
    HBITMAP bmp = CreateDIBSection(nullptr, &bmi, DIB_RGB_COLORS, &bits, nullptr, 0);
    if (!bmp || !bits) {
      if (bmp) DeleteObject(bmp);
      return nullptr;
    }

    const UINT stride = w * 4u;
    const UINT bufSize = stride * h;
    if (FAILED(converter->CopyPixels(nullptr, stride, bufSize, static_cast<BYTE*>(bits)))) {
      DeleteObject(bmp);
      return nullptr;
    }

    entry.hBitmap = bmp;
    entry.naturalW = static_cast<float>(w);
    entry.naturalH = static_cast<float>(h);
    return &entry;
  }

private:
  IWICImagingFactory* wicFactory_ = nullptr;
  std::unordered_map<std::string, std::unique_ptr<CachedWicBitmap>> entries_;
};

/* ============================================================================
 * Per-Node Real Win32 HWND Record
 * ============================================================================ */

struct Win32ViewRecord {
  uint32_t nodeId = 0;
  uint8_t widgetOpcode = WOP_VIEW;
  NodeKind kind = NodeKind::Container;
  HWND hwnd = nullptr;
  HWND contentHwnd = nullptr; // Inner scrollable viewport HWND for ScrollView
  bool isAdopted = false;
  std::shared_ptr<NsDesktopWidgetPlugin> plugin;

  // Owned GDI resources for native control styling
  HFONT font = nullptr;
  HBRUSH bgBrush = nullptr;
  uint32_t bgColor = 0x00000000u;
  bool hasBgColor = false;
  uint32_t borderColor = 0x00000000u;
  float borderWidth = 0.0f;
  float cornerRadius = 0.0f;
  uint8_t visibility = 0;
  float opacity = 1.0f;
  float scaleX = 1.0f;
  float scaleY = 1.0f;
  float rotate = 0.0f;
  bool layeredByOpacity = false;
  bool a11yApplied = false;
  bool tapEnabled = false;
  bool suppressEvents = false;

  // Text / Input state
  std::string text;
  std::string hint;
  std::string fontFamily;
  float fontSize = 14.0f;
  int fontWeight = 400;
  bool fontItalic = false;
  int textAlign = 0;
  bool textWrap = false;
  int maxLines = 0;
  uint32_t textColor = 0x00000000u;
  bool hasTextColor = false;
  bool editable = true;
  bool secure = false;
  int maxLength = 0;

  // Switch / Slider / Progress / ActivityIndicator
  bool checked = false;
  float value = 0.0f;
  float minValue = 0.0f;
  float maxValue = 100.0f;
  bool busy = false;

  // ScrollView state (DIPs)
  int scrollOrientation = 0; // 0=vertical, 1=horizontal
  float scrollX = 0.0f;
  float scrollY = 0.0f;
  float contentWidth = 0.0f;
  float contentHeight = 0.0f;
  float viewportWidth = 0.0f;
  float viewportHeight = 0.0f;
  bool showScrollbar = true;

  // Image state
  std::string imageSrc;
  float imageNaturalW = 0.0f;
  float imageNaturalH = 0.0f;

  // Cached last frame (physical px) to avoid redundant SetWindowPos churn
  int lastPx = -100000;
  int lastPy = -100000;
  int lastPw = -1;
  int lastPh = -1;

  void releaseGdi() {
    if (font) {
      DeleteObject(font);
      font = nullptr;
    }
    if (bgBrush) {
      DeleteObject(bgBrush);
      bgBrush = nullptr;
    }
  }
};

/* ============================================================================
 * Real Win32 HWND Platform View Backend (Zero Direct2D / Zero DirectWrite)
 * ============================================================================ */

class NsWin32PlatformBackend final : public NsPlatformViewBackend {
public:
  explicit NsWin32PlatformBackend(NsDesktopEngine* engine) : engine_(engine) {}

  ~NsWin32PlatformBackend() override {
    destroyWindow();
  }

  bool createWindow(const NsWindowCreateOptions& opts, std::string& errOut) override {
    if (hwnd_) {
      errOut = "Win32 window already created";
      return false;
    }

    initComCtlAndClasses();
    if (!ensureWicFactory(errOut)) return false;

    SetProcessDpiAwarenessContext(DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2);

    minWidth_ = std::max(240, opts.minWidth);
    minHeight_ = std::max(180, opts.minHeight);
    darkMode_ = opts.darkMode;
    hidden_ = opts.hidden;
    windowBgColor_ = opts.backgroundColor;
    clientWidthDip_ = static_cast<float>(std::max(160, opts.width));
    clientHeightDip_ = static_cast<float>(std::max(120, opts.height));

    UINT sysDpi = GetDpiForSystem();
    dpiScale_ = sysDpi > 0 ? static_cast<float>(sysDpi) / 96.0f : 1.0f;

    RECT rc{
      0, 0,
      static_cast<LONG>(std::round(clientWidthDip_ * dpiScale_)),
      static_cast<LONG>(std::round(clientHeightDip_ * dpiScale_))
    };
    AdjustWindowRectExForDpi(&rc, WS_OVERLAPPEDWINDOW, FALSE, 0, sysDpi > 0 ? sysDpi : 96u);

    std::wstring wTitle = utf8ToWide(opts.title);
    HINSTANCE hInst = GetModuleHandleW(nullptr);
    hwnd_ = CreateWindowExW(
      0,
      kHostWindowClass,
      wTitle.c_str(),
      WS_OVERLAPPEDWINDOW | WS_CLIPCHILDREN,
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
      errOut = "CreateWindowExW failed (error " + std::to_string(GetLastError()) + ")";
      return false;
    }

    UINT winDpi = GetDpiForWindow(hwnd_);
    if (winDpi > 0) {
      dpiScale_ = static_cast<float>(winDpi) / 96.0f;
    }

    measureDc_ = CreateCompatibleDC(nullptr);
    rebuildThemeBrushes();
    applyDwmDarkMode();

    RECT adj{
      0, 0,
      static_cast<LONG>(std::round(clientWidthDip_ * dpiScale_)),
      static_cast<LONG>(std::round(clientHeightDip_ * dpiScale_))
    };
    AdjustWindowRectExForDpi(&adj, WS_OVERLAPPEDWINDOW, FALSE, 0, winDpi > 0 ? winDpi : 96u);
    SetWindowPos(
      hwnd_, nullptr, 0, 0, adj.right - adj.left, adj.bottom - adj.top,
      SWP_NOMOVE | SWP_NOZORDER | SWP_NOACTIVATE
    );

    RECT actualClient{};
    if (GetClientRect(hwnd_, &actualClient) && actualClient.right > 0 && actualClient.bottom > 0) {
      clientWidthDip_ = static_cast<float>(actualClient.right) / dpiScale_;
      clientHeightDip_ = static_cast<float>(actualClient.bottom) / dpiScale_;
    }

    open_ = true;
    if (!opts.hidden) {
      ShowWindow(hwnd_, SW_SHOW);
      UpdateWindow(hwnd_);
    }
    return true;
  }

  void destroyWindow() override {
    open_ = false;
    focusedNodeId_ = 0;

    // Destroy all child views cleanly
    std::vector<uint32_t> ids;
    ids.reserve(views_.size());
    for (const auto& kv : views_) ids.push_back(kv.first);
    for (uint32_t id : ids) {
      destroyNativeView(id);
    }
    views_.clear();
    hwndToNode_.clear();
    bitmapCache_.clear();

    if (hwnd_) {
      if (animTimerActive_) {
        KillTimer(hwnd_, kAnimTimerId);
        animTimerActive_ = false;
      }
      HWND h = hwnd_;
      hwnd_ = nullptr;
      SetWindowLongPtrW(h, GWLP_USERDATA, 0);
      DestroyWindow(h);
    }

    if (measureDc_) {
      DeleteDC(measureDc_);
      measureDc_ = nullptr;
    }
    if (windowBgBrush_) { DeleteObject(windowBgBrush_); windowBgBrush_ = nullptr; }
    if (editBgBrush_) { DeleteObject(editBgBrush_); editBgBrush_ = nullptr; }

    bitmapCache_.setFactory(nullptr);
    accPropServices_.Reset();
    wicFactory_.Reset();
    if (comInitialized_) {
      CoUninitialize();
      comInitialized_ = false;
    }
  }

  bool isOpen() const override { return open_; }

  void setTitle(const std::string& title) override {
    if (!hwnd_) return;
    std::wstring w = utf8ToWide(title);
    SetWindowTextW(hwnd_, w.c_str());
  }

  void setDarkMode(bool dark) override {
    darkMode_ = dark;
    rebuildThemeBrushes();
    applyDwmDarkMode();
    for (auto& kv : views_) {
      if (!kv.second) continue;
      applyThemeToControl(*kv.second);
      if (kv.second->plugin && kv.second->hwnd) {
        kv.second->plugin->onDarkModeChanged(
          kv.first, reinterpret_cast<NsNativeViewHandle>(kv.second->hwnd), dark
        );
      }
      if (kv.second->hwnd) {
        InvalidateRect(kv.second->hwnd, nullptr, TRUE);
      }
    }
    if (hwnd_) {
      InvalidateRect(hwnd_, nullptr, TRUE);
    }
  }

  void resize(int width, int height) override {
    if (!hwnd_) return;
    int w = std::max(minWidth_, width);
    int h = std::max(minHeight_, height);
    UINT dpi = GetDpiForWindow(hwnd_);
    float scale = dpi > 0 ? static_cast<float>(dpi) / 96.0f : dpiScale_;
    RECT rc{
      0, 0,
      static_cast<LONG>(std::round(w * scale)),
      static_cast<LONG>(std::round(h * scale))
    };
    AdjustWindowRectExForDpi(&rc, WS_OVERLAPPEDWINDOW, FALSE, 0, dpi > 0 ? dpi : 96u);
    SetWindowPos(
      hwnd_, nullptr, 0, 0, rc.right - rc.left, rc.bottom - rc.top,
      SWP_NOMOVE | SWP_NOZORDER | SWP_NOACTIVATE
    );
    clientWidthDip_ = static_cast<float>(w);
    clientHeightDip_ = static_cast<float>(h);
  }

  bool pumpEvents() override {
    MSG msg{};
    while (PeekMessageW(&msg, nullptr, 0, 0, PM_REMOVE)) {
      if (msg.message == WM_QUIT) {
        open_ = false;
        break;
      }
      TranslateMessage(&msg);
      DispatchMessageW(&msg);
    }
    return open_;
  }

  float getDpiScale() const override { return dpiScale_; }
  std::string getDisplayBackend() const override { return "win32-hwnd"; }
  float getWidth() const override { return clientWidthDip_; }
  float getHeight() const override { return clientHeightDip_; }

  void setAnimationTickActive(bool active) override {
    if (!hwnd_) {
      animTimerActive_ = false;
      return;
    }
    if (active && !animTimerActive_) {
      SetTimer(hwnd_, kAnimTimerId, 16u, nullptr);
      animTimerActive_ = true;
    } else if (!active && animTimerActive_) {
      KillTimer(hwnd_, kAnimTimerId);
      animTimerActive_ = false;
    }
  }

  NsDialogResult showDialog(const NsDialogOptions& opts) override {
    NsDialogResult res{};
    res.backend = "win32-messagebox";
    if (hidden_ || !hwnd_ || !IsWindowVisible(hwnd_)) {
      res.confirmed = true;
      res.nativeShown = false;
      return res;
    }
    std::wstring wTitle = utf8ToWide(opts.title.empty() ? "NativeScript" : opts.title);
    std::wstring wMsg = utf8ToWide(opts.message);
    UINT flags = (opts.kind == "confirm" ? MB_OKCANCEL : MB_OK) | MB_ICONINFORMATION;
    int clicked = MessageBoxW(hwnd_, wMsg.c_str(), wTitle.c_str(), flags);
    res.nativeShown = true;
    res.confirmed = (clicked == IDOK || clicked == IDYES);
    return res;
  }

  bool applyNodeA11y(uint32_t nodeId, const NsNodeA11y& a11y) override {
    auto it = views_.find(nodeId);
    if (it == views_.end() || !it->second->hwnd) return false;
    auto& rec = *it->second;

    const bool isEnabled = a11y.enabled && (a11y.state != A11Y_STATE_DISABLED);
    EnableWindow(rec.hwnd, isEnabled ? TRUE : FALSE);

    if (rec.kind == NodeKind::Container && !a11y.label.empty()) {
      std::wstring wLabel = utf8ToWide(a11y.label);
      SetWindowTextW(rec.hwnd, wLabel.c_str());
    }

    ensureAccPropServices();
    if (accPropServices_) {
      if (!a11y.label.empty()) {
        std::wstring wLabel = utf8ToWide(a11y.label);
        accPropServices_->SetHwndPropStr(
          rec.hwnd, OBJID_CLIENT, CHILDID_SELF, kPropIdAccName, wLabel.c_str()
        );
      }
      if (!a11y.hint.empty()) {
        std::wstring wHint = utf8ToWide(a11y.hint);
        accPropServices_->SetHwndPropStr(
          rec.hwnd, OBJID_CLIENT, CHILDID_SELF, kPropIdAccDescription, wHint.c_str()
        );
      }
      if (!a11y.value.empty()) {
        std::wstring wVal = utf8ToWide(a11y.value);
        accPropServices_->SetHwndPropStr(
          rec.hwnd, OBJID_CLIENT, CHILDID_SELF, kPropIdAccValue, wVal.c_str()
        );
      }
      if (a11y.role != A11Y_ROLE_NONE) {
        VARIANT varRole{};
        varRole.vt = VT_I4;
        varRole.lVal = mapA11yRoleToMsaa(a11y.role);
        accPropServices_->SetHwndProp(
          rec.hwnd, OBJID_CLIENT, CHILDID_SELF, kPropIdAccRole, varRole
        );
      }
      LONG stateFlags = 0;
      if (!isEnabled) stateFlags |= STATE_SYSTEM_UNAVAILABLE;
      if (a11y.hidden) stateFlags |= STATE_SYSTEM_INVISIBLE;
      if (a11y.state == A11Y_STATE_SELECTED) stateFlags |= STATE_SYSTEM_SELECTED;
      if (a11y.state == A11Y_STATE_CHECKED) stateFlags |= STATE_SYSTEM_CHECKED;
      if (stateFlags != 0) {
        VARIANT varState{};
        varState.vt = VT_I4;
        varState.lVal = stateFlags;
        accPropServices_->SetHwndProp(
          rec.hwnd, OBJID_CLIENT, CHILDID_SELF, kPropIdAccState, varState
        );
      }
    }

    rec.a11yApplied = true;
    return true;
  }

  bool hasNativeA11yApplied(uint32_t nodeId) const override {
    auto it = views_.find(nodeId);
    return it != views_.end() && it->second->a11yApplied;
  }

  /* --------------------------------------------------------------------------
   * Real Native Win32 Child HWND Lifecycle
   * -------------------------------------------------------------------------- */

  bool createNativeView(uint32_t nodeId, uint8_t widgetOpcode, uint32_t /*flags*/) override {
    if (!hwnd_) return false;
    if (views_.find(nodeId) != views_.end()) return true;

    auto rec = std::make_unique<Win32ViewRecord>();
    rec->nodeId = nodeId;
    rec->widgetOpcode = widgetOpcode;
    rec->kind = classifyOpcode(widgetOpcode);

    HINSTANCE hInst = GetModuleHandleW(nullptr);
    HWND h = nullptr;
    HWND contentH = nullptr;

    switch (rec->kind) {
      case NodeKind::Text: {
        h = CreateWindowExW(
          0, L"STATIC", L"",
          WS_CHILD | WS_VISIBLE | SS_LEFT | SS_NOTIFY | SS_NOPREFIX,
          0, 0, 10, 10, hwnd_, nullptr, hInst, nullptr
        );
        break;
      }
      case NodeKind::Button: {
        h = CreateWindowExW(
          0, L"BUTTON", L"",
          WS_CHILD | WS_VISIBLE | WS_TABSTOP | BS_PUSHBUTTON,
          0, 0, 10, 10, hwnd_, nullptr, hInst, nullptr
        );
        break;
      }
      case NodeKind::Input: {
        DWORD style = WS_CHILD | WS_VISIBLE | WS_TABSTOP | WS_BORDER | ES_LEFT;
        if (widgetOpcode == WOP_STD_TEXT_VIEW) {
          style |= ES_MULTILINE | ES_AUTOVSCROLL | WS_VSCROLL;
        } else {
          style |= ES_AUTOHSCROLL;
        }
        h = CreateWindowExW(
          0, L"EDIT", L"", style,
          0, 0, 10, 10, hwnd_, nullptr, hInst, nullptr
        );
        break;
      }
      case NodeKind::Switch: {
        h = CreateWindowExW(
          0, L"BUTTON", L"",
          WS_CHILD | WS_VISIBLE | WS_TABSTOP | BS_AUTOCHECKBOX,
          0, 0, 10, 10, hwnd_, nullptr, hInst, nullptr
        );
        break;
      }
      case NodeKind::Slider: {
        h = CreateWindowExW(
          0, TRACKBAR_CLASSW, L"",
          WS_CHILD | WS_VISIBLE | WS_TABSTOP | TBS_HORZ | TBS_NOTICKS,
          0, 0, 10, 10, hwnd_, nullptr, hInst, nullptr
        );
        if (h) {
          SendMessageW(h, TBM_SETRANGEMIN, FALSE, 0);
          SendMessageW(h, TBM_SETRANGEMAX, TRUE, kSliderTrackSteps);
          SendMessageW(h, TBM_SETPOS, TRUE, 0);
        }
        break;
      }
      case NodeKind::Progress: {
        h = CreateWindowExW(
          0, PROGRESS_CLASSW, L"",
          WS_CHILD | WS_VISIBLE | PBS_SMOOTH,
          0, 0, 10, 10, hwnd_, nullptr, hInst, nullptr
        );
        if (h) {
          SendMessageW(h, PBM_SETRANGE32, 0, kProgressSteps);
          SendMessageW(h, PBM_SETPOS, 0, 0);
        }
        break;
      }
      case NodeKind::ActivityIndicator: {
        h = CreateWindowExW(
          0, PROGRESS_CLASSW, L"",
          WS_CHILD | WS_VISIBLE | PBS_MARQUEE,
          0, 0, 10, 10, hwnd_, nullptr, hInst, nullptr
        );
        if (h) {
          SendMessageW(h, PBM_SETMARQUEE, FALSE, 30);
        }
        break;
      }
      case NodeKind::Image: {
        h = CreateWindowExW(
          0, L"STATIC", L"",
          WS_CHILD | WS_VISIBLE | SS_BITMAP | SS_REALSIZECONTROL,
          0, 0, 10, 10, hwnd_, nullptr, hInst, nullptr
        );
        break;
      }
      case NodeKind::Scroll: {
        h = CreateWindowExW(
          0, kScrollViewClass, L"",
          WS_CHILD | WS_VISIBLE | WS_CLIPCHILDREN | WS_CLIPSIBLINGS | WS_VSCROLL,
          0, 0, 10, 10, hwnd_, nullptr, hInst, this
        );
        if (h) {
          contentH = CreateWindowExW(
            0, kContainerClass, L"",
            WS_CHILD | WS_VISIBLE | WS_CLIPCHILDREN | WS_CLIPSIBLINGS,
            0, 0, 10, 10, h, nullptr, hInst, this
          );
        }
        break;
      }
      case NodeKind::Container:
      default: {
        h = CreateWindowExW(
          0, kContainerClass, L"",
          WS_CHILD | WS_VISIBLE | WS_CLIPCHILDREN | WS_CLIPSIBLINGS,
          0, 0, 10, 10, hwnd_, nullptr, hInst, this
        );
        break;
      }
    }

    if (!h) return false;
    rec->hwnd = h;
    rec->contentHwnd = contentH;
    hwndToNode_[h] = nodeId;
    if (contentH) {
      hwndToNode_[contentH] = nodeId;
    }

    rebuildControlFont(*rec);
    applyThemeToControl(*rec);
    views_.emplace(nodeId, std::move(rec));
    return true;
  }

  bool createDynamicNativeView(
    uint32_t nodeId,
    const std::shared_ptr<NsDesktopWidgetPlugin>& plugin,
    uint32_t createFlags
  ) override {
    if (!hwnd_ || !plugin) return false;
    if (views_.find(nodeId) != views_.end()) return true;

    NsNativeViewHandle raw = plugin->createView(
      nodeId, reinterpret_cast<NsNativeViewHandle>(hwnd_), createFlags
    );
    HWND h = reinterpret_cast<HWND>(raw);
    if (!h || !IsWindow(h)) return false;

    auto rec = std::make_unique<Win32ViewRecord>();
    rec->nodeId = nodeId;
    rec->widgetOpcode = WOP_DYNAMIC;
    rec->kind = NodeKind::Dynamic;
    rec->hwnd = h;
    rec->plugin = plugin;
    hwndToNode_[h] = nodeId;
    if (plugin) {
      plugin->onDarkModeChanged(nodeId, reinterpret_cast<NsNativeViewHandle>(h), darkMode_);
    }
    views_.emplace(nodeId, std::move(rec));
    return true;
  }

  NsNativeViewHandle getNativeParentHandle(uint32_t parentNodeId) const override {
    if (parentNodeId == 0) {
      return reinterpret_cast<NsNativeViewHandle>(hwnd_);
    }
    auto it = views_.find(parentNodeId);
    if (it == views_.end()) return reinterpret_cast<NsNativeViewHandle>(hwnd_);
    HWND h = it->second->contentHwnd ? it->second->contentHwnd : it->second->hwnd;
    return reinterpret_cast<NsNativeViewHandle>(h ? h : hwnd_);
  }

  bool adoptNativeView(uint32_t nodeId, NsNativeViewHandle platformHandle) override {
    if (platformHandle == 0) {
      auto it = views_.find(nodeId);
      if (it != views_.end()) {
        if (it->second->hwnd) hwndToNode_.erase(it->second->hwnd);
        it->second->releaseGdi();
        views_.erase(it);
      }
      return true;
    }
    HWND h = reinterpret_cast<HWND>(platformHandle);
    if (!h || !IsWindow(h)) return false;

    auto rec = std::make_unique<Win32ViewRecord>();
    rec->nodeId = nodeId;
    rec->widgetOpcode = WOP_STD_VIEW_HOST;
    rec->kind = NodeKind::Container;
    rec->hwnd = h;
    rec->isAdopted = true;
    hwndToNode_[h] = nodeId;
    views_.emplace(nodeId, std::move(rec));
    return true;
  }

  void destroyNativeView(uint32_t nodeId) override {
    auto it = views_.find(nodeId);
    if (it == views_.end()) return;
    auto& rec = *it->second;
    if (focusedNodeId_ == nodeId) focusedNodeId_ = 0;

    if (rec.contentHwnd) {
      hwndToNode_.erase(rec.contentHwnd);
      if (IsWindow(rec.contentHwnd)) DestroyWindow(rec.contentHwnd);
      rec.contentHwnd = nullptr;
    }
    if (rec.hwnd) {
      if (rec.a11yApplied && accPropServices_) {
        static const MSAAPROPID kClearProps[] = {
          kPropIdAccName, kPropIdAccDescription, kPropIdAccValue, kPropIdAccRole, kPropIdAccState
        };
        accPropServices_->ClearHwndProps(
          rec.hwnd, OBJID_CLIENT, CHILDID_SELF, kClearProps,
          static_cast<int>(sizeof(kClearProps) / sizeof(kClearProps[0]))
        );
      }
      hwndToNode_.erase(rec.hwnd);
      if (rec.plugin) {
        rec.plugin->destroyView(nodeId, reinterpret_cast<NsNativeViewHandle>(rec.hwnd));
      } else if (!rec.isAdopted && IsWindow(rec.hwnd)) {
        DestroyWindow(rec.hwnd);
      }
      rec.hwnd = nullptr;
    }
    rec.releaseGdi();
    views_.erase(it);
  }

  void attachChild(uint32_t parentId, uint32_t childId, int32_t /*index*/) override {
    auto cit = views_.find(childId);
    if (cit == views_.end() || !cit->second->hwnd) return;

    HWND targetParent = hwnd_;
    if (parentId != 0) {
      auto pit = views_.find(parentId);
      if (pit != views_.end()) {
        targetParent = pit->second->contentHwnd ? pit->second->contentHwnd : pit->second->hwnd;
      }
    }
    if (!targetParent) return;
    if (GetParent(cit->second->hwnd) != targetParent) {
      SetParent(cit->second->hwnd, targetParent);
    }
    // Keep child visible unless explicitly hidden/collapsed
    if (cit->second->visibility == 0) {
      ShowWindow(cit->second->hwnd, SW_SHOWNA);
    }
  }

  void detachChild(uint32_t /*parentId*/, uint32_t childId) override {
    auto cit = views_.find(childId);
    if (cit == views_.end() || !cit->second->hwnd) return;
    ShowWindow(cit->second->hwnd, SW_HIDE);
  }

  void applyFrame(
    uint32_t nodeId,
    float x,
    float y,
    float w,
    float h,
    bool /*clipped*/
  ) override {
    auto it = views_.find(nodeId);
    if (it == views_.end() || !it->second->hwnd) return;
    auto& rec = *it->second;

    // Apply scale transform around the layout box center onto the real Win32 HWND bounds
    float effW = w * std::max(0.0f, rec.scaleX);
    float effH = h * std::max(0.0f, rec.scaleY);
    float effX = x + (w - effW) * 0.5f;
    float effY = y + (h - effH) * 0.5f;

    int px = static_cast<int>(std::round(effX * dpiScale_));
    int py = static_cast<int>(std::round(effY * dpiScale_));
    int pw = std::max(0, static_cast<int>(std::round(effW * dpiScale_)));
    int ph = std::max(0, static_cast<int>(std::round(effH * dpiScale_)));

    if (rec.visibility != 0 || pw <= 0 || ph <= 0) {
      ShowWindow(rec.hwnd, SW_HIDE);
      rec.lastPw = 0;
      rec.lastPh = 0;
      return;
    }

    if (px != rec.lastPx || py != rec.lastPy || pw != rec.lastPw || ph != rec.lastPh) {
      SetWindowPos(rec.hwnd, nullptr, px, py, pw, ph, SWP_NOZORDER | SWP_NOACTIVATE | SWP_SHOWWINDOW);
      rec.lastPx = px;
      rec.lastPy = py;
      rec.lastPw = pw;
      rec.lastPh = ph;
    } else if (!IsWindowVisible(rec.hwnd)) {
      ShowWindow(rec.hwnd, SW_SHOWNA);
    }

    if (rec.kind == NodeKind::Scroll) {
      rec.viewportWidth = w;
      rec.viewportHeight = h;
      syncScrollViewLayout(rec);
    }
    if (rec.plugin && rec.hwnd) {
      rec.plugin->onFrameApplied(nodeId, reinterpret_cast<NsNativeViewHandle>(rec.hwnd), w, h);
    }
  }

  /* --------------------------------------------------------------------------
   * Real Native Property Setters
   * -------------------------------------------------------------------------- */

  void setHostProp(
    uint32_t nodeId,
    uint8_t opcode,
    uint16_t propId,
    uint32_t arg0,
    uint32_t /*arg1*/,
    const uint8_t* slabData,
    uint32_t slabLen
  ) override {
    auto it = views_.find(nodeId);
    if (it == views_.end()) return;
    auto& rec = *it->second;

    switch (opcode) {
      case OP_HOST_SET_BG_COLOR: {
        rec.bgColor = arg0;
        rec.hasBgColor = ((arg0 & 0xffu) != 0u);
        if (rec.bgBrush) {
          DeleteObject(rec.bgBrush);
          rec.bgBrush = nullptr;
        }
        if (rec.hasBgColor) {
          rec.bgBrush = CreateSolidBrush(rgbaToColorRef(arg0));
        }
        if (rec.hwnd) InvalidateRect(rec.hwnd, nullptr, TRUE);
        if (rec.contentHwnd) InvalidateRect(rec.contentHwnd, nullptr, TRUE);
        break;
      }
      case OP_HOST_SET_OPACITY: {
        rec.opacity = clamp01(bitsToFloat(arg0));
        if (rec.hwnd) {
          BYTE alpha = static_cast<BYTE>(std::lround(rec.opacity * 255.0f));
          LONG_PTR ex = GetWindowLongPtrW(rec.hwnd, GWL_EXSTYLE);
          if (alpha < 255) {
            if ((ex & WS_EX_LAYERED) == 0) {
              SetWindowLongPtrW(rec.hwnd, GWL_EXSTYLE, ex | WS_EX_LAYERED);
              rec.layeredByOpacity = true;
            }
            SetLayeredWindowAttributes(rec.hwnd, 0, alpha, LWA_ALPHA);
          } else if (rec.layeredByOpacity || (ex & WS_EX_LAYERED) != 0) {
            SetLayeredWindowAttributes(rec.hwnd, 0, 255, LWA_ALPHA);
            if (rec.layeredByOpacity) {
              SetWindowLongPtrW(rec.hwnd, GWL_EXSTYLE, ex & ~WS_EX_LAYERED);
              rec.layeredByOpacity = false;
            }
          }
          InvalidateRect(rec.hwnd, nullptr, TRUE);
        }
        break;
      }
      case OP_HOST_SET_VISIBILITY: {
        rec.visibility = static_cast<uint8_t>(arg0 & 0xffu);
        if (rec.hwnd) {
          ShowWindow(rec.hwnd, rec.visibility == 0 ? SW_SHOWNA : SW_HIDE);
        }
        break;
      }
      case OP_HOST_SET_TRANSFORM: {
        float v = bitsToFloat(arg0);
        bool frameChanged = false;
        if (propId == TF_SCALE_X) { rec.scaleX = v; frameChanged = true; }
        else if (propId == TF_SCALE_Y) { rec.scaleY = v; frameChanged = true; }
        else if (propId == TF_ROTATE) { rec.rotate = v; }
        else if (propId == TF_RESET) {
          rec.scaleX = 1.0f;
          rec.scaleY = 1.0f;
          rec.rotate = 0.0f;
          frameChanged = true;
        }
        if (frameChanged && engine_) {
          if (const auto* n = engine_->findNode(nodeId)) {
            float baseX = (n->id == engine_->rootId()) ? (n->manualFrame ? n->x : 0.0f) : (n->manualFrame ? n->x : n->flatX);
            float baseY = (n->id == engine_->rootId()) ? (n->manualFrame ? n->y : 0.0f) : (n->manualFrame ? n->y : n->flatY);
            applyFrame(nodeId, baseX + n->translateX, baseY + n->translateY, n->width, n->height, n->clipToBounds);
          }
        }
        break;
      }
      case OP_HOST_SET_A11Y_STR: {
        if (propId == A11Y_LABEL && slabData && slabLen > 0 && rec.hwnd &&
            rec.kind == NodeKind::Container) {
          std::wstring w = utf8ToWide(reinterpret_cast<const char*>(slabData), slabLen);
          SetWindowTextW(rec.hwnd, w.c_str());
        }
        break;
      }
      case OP_HOST_SET_A11Y_I32: {
        if (propId == A11Y_ENABLED && rec.hwnd) {
          EnableWindow(rec.hwnd, arg0 != 0 ? TRUE : FALSE);
        }
        break;
      }
      default:
        break;
    }
  }

  void setWidgetProp(
    uint32_t nodeId,
    uint8_t opcode,
    uint16_t propId,
    uint32_t arg0,
    uint32_t arg1
  ) override {
    auto it = views_.find(nodeId);
    if (it == views_.end()) return;
    auto& rec = *it->second;

    if (opcode == WOP_VIEW || (opcode >= WOP_STD_CONTENT && opcode <= WOP_STD_ABSOLUTE) || opcode == WOP_STD_VIEW_HOST) {
      switch (propId) {
        case VP_CORNER_RADIUS:
          rec.cornerRadius = std::max(0.0f, bitsToFloat(arg0));
          break;
        case VP_BORDER_WIDTH:
          rec.borderWidth = std::max(0.0f, bitsToFloat(arg0));
          if (rec.hwnd) InvalidateRect(rec.hwnd, nullptr, TRUE);
          break;
        case VP_BORDER_COLOR:
          rec.borderColor = arg0;
          if (rec.hwnd) InvalidateRect(rec.hwnd, nullptr, TRUE);
          break;
        case VP_TAP_ENABLED:
          rec.tapEnabled = (arg0 != 0);
          break;
        default:
          break;
      }
      return;
    }

    if (rec.kind == NodeKind::Text || rec.kind == NodeKind::Button || rec.kind == NodeKind::Input) {
      switch (propId) {
        case TP_FONT_SIZE:
          rec.fontSize = std::max(6.0f, bitsToFloat(arg0));
          rebuildControlFont(rec);
          break;
        case TP_COLOR:
          rec.textColor = arg0;
          rec.hasTextColor = ((arg0 & 0xffu) != 0u);
          if (rec.hwnd) InvalidateRect(rec.hwnd, nullptr, TRUE);
          break;
        case TP_TEXT_ALIGN: {
          rec.textAlign = static_cast<int>(arg0);
          if (rec.hwnd && rec.kind == NodeKind::Text) {
            LONG_PTR style = GetWindowLongPtrW(rec.hwnd, GWL_STYLE);
            style &= ~(SS_LEFT | SS_CENTER | SS_RIGHT);
            if (rec.textAlign == 1) style |= SS_CENTER;
            else if (rec.textAlign == 2) style |= SS_RIGHT;
            else style |= SS_LEFT;
            SetWindowLongPtrW(rec.hwnd, GWL_STYLE, style);
            InvalidateRect(rec.hwnd, nullptr, TRUE);
          }
          break;
        }
        case TP_MAX_LINES:
          rec.maxLines = static_cast<int>(arg0);
          break;
        case TP_FONT_WEIGHT:
          rec.fontWeight = static_cast<int>(arg0);
          rebuildControlFont(rec);
          break;
        case TP_FONT_ITALIC:
          rec.fontItalic = (arg0 != 0);
          rebuildControlFont(rec);
          break;
        case TP_TEXT_WRAP:
          rec.textWrap = (arg0 != 0);
          break;
        case IP_EDITABLE:
          rec.editable = (arg0 != 0);
          if (rec.hwnd && rec.kind == NodeKind::Input) {
            SendMessageW(rec.hwnd, EM_SETREADONLY, rec.editable ? FALSE : TRUE, 0);
          }
          break;
        case IP_SECURE:
          rec.secure = (arg0 != 0);
          if (rec.hwnd && rec.kind == NodeKind::Input) {
            SendMessageW(rec.hwnd, EM_SETPASSWORDCHAR, rec.secure ? static_cast<WPARAM>(L'\u25CF') : 0, 0);
            InvalidateRect(rec.hwnd, nullptr, TRUE);
          }
          break;
        case IP_MAX_LENGTH:
          rec.maxLength = static_cast<int>(arg0);
          if (rec.hwnd && rec.kind == NodeKind::Input) {
            SendMessageW(rec.hwnd, EM_SETLIMITTEXT, rec.maxLength > 0 ? static_cast<WPARAM>(rec.maxLength) : 0, 0);
          }
          break;
        case IP_FOCUS:
          if (rec.hwnd && rec.kind == NodeKind::Input && arg0 != 0) {
            focusedNodeId_ = nodeId;
            SetFocus(rec.hwnd);
          }
          break;
        default:
          break;
      }
      return;
    }

    if (rec.kind == NodeKind::Switch) {
      if (propId == SWP_CHECKED) {
        rec.checked = (arg0 != 0);
        if (rec.hwnd) {
          rec.suppressEvents = true;
          SendMessageW(rec.hwnd, BM_SETCHECK, rec.checked ? BST_CHECKED : BST_UNCHECKED, 0);
          rec.suppressEvents = false;
        }
      } else if (propId == SWP_ENABLED && rec.hwnd) {
        EnableWindow(rec.hwnd, arg0 != 0 ? TRUE : FALSE);
      }
      return;
    }

    if (rec.kind == NodeKind::Slider) {
      bool syncSlider = false;
      if (propId == SLP_VALUE) { rec.value = bitsToFloat(arg0); syncSlider = true; }
      else if (propId == SLP_MIN_VALUE) { rec.minValue = bitsToFloat(arg0); syncSlider = true; }
      else if (propId == SLP_MAX_VALUE) { rec.maxValue = bitsToFloat(arg0); syncSlider = true; }
      else if (propId == SLP_ENABLED && rec.hwnd) { EnableWindow(rec.hwnd, arg0 != 0 ? TRUE : FALSE); }
      if (syncSlider && rec.hwnd) {
        int pos = sliderValueToPos(rec);
        rec.suppressEvents = true;
        SendMessageW(rec.hwnd, TBM_SETPOS, TRUE, pos);
        rec.suppressEvents = false;
      }
      return;
    }

    if (rec.kind == NodeKind::Progress) {
      bool syncProg = false;
      if (propId == PRP_VALUE) { rec.value = bitsToFloat(arg0); syncProg = true; }
      else if (propId == PRP_MAX_VALUE) { rec.maxValue = std::max(0.0001f, bitsToFloat(arg0)); syncProg = true; }
      if (syncProg && rec.hwnd) {
        float frac = clamp01(rec.value / std::max(0.0001f, rec.maxValue));
        SendMessageW(rec.hwnd, PBM_SETPOS, static_cast<WPARAM>(std::round(frac * kProgressSteps)), 0);
      }
      return;
    }

    if (rec.kind == NodeKind::ActivityIndicator) {
      if (propId == ACP_BUSY) {
        rec.busy = (arg0 != 0);
        if (rec.hwnd) {
          SendMessageW(rec.hwnd, PBM_SETMARQUEE, rec.busy ? TRUE : FALSE, 30);
        }
      }
      return;
    }

    if (rec.kind == NodeKind::Scroll) {
      switch (propId) {
        case SCP_ORIENTATION:
          rec.scrollOrientation = static_cast<int>(arg0);
          if (rec.hwnd) {
            LONG_PTR style = GetWindowLongPtrW(rec.hwnd, GWL_STYLE);
            style &= ~(WS_VSCROLL | WS_HSCROLL);
            if (rec.showScrollbar) {
              style |= (rec.scrollOrientation == 1) ? WS_HSCROLL : WS_VSCROLL;
            }
            SetWindowLongPtrW(rec.hwnd, GWL_STYLE, style);
            syncScrollViewLayout(rec);
          }
          break;
        case SCP_SCROLL_X:
          rec.scrollX = std::max(0.0f, bitsToFloat(arg0));
          syncScrollViewLayout(rec);
          break;
        case SCP_SCROLL_Y:
          rec.scrollY = std::max(0.0f, bitsToFloat(arg0));
          syncScrollViewLayout(rec);
          break;
        case SCP_SCROLL_TO:
          rec.scrollX = std::max(0.0f, bitsToFloat(arg0));
          rec.scrollY = std::max(0.0f, bitsToFloat(arg1));
          syncScrollViewLayout(rec);
          break;
        case SCP_SHOW_INDICATOR:
          rec.showScrollbar = (arg0 != 0);
          syncScrollViewLayout(rec);
          break;
        case SCP_CONTENT_SIZE:
          rec.contentWidth = std::max(0.0f, bitsToFloat(arg0));
          rec.contentHeight = std::max(0.0f, bitsToFloat(arg1));
          syncScrollViewLayout(rec);
          break;
        default:
          break;
      }
      return;
    }
  }

  void setWidgetStringProp(
    uint32_t nodeId,
    uint8_t /*opcode*/,
    uint16_t propId,
    const std::string& value
  ) override {
    auto it = views_.find(nodeId);
    if (it == views_.end()) return;
    auto& rec = *it->second;

    if (rec.kind == NodeKind::Text || rec.kind == NodeKind::Button || rec.kind == NodeKind::Input) {
      if (propId == TP_TEXT) {
        if (rec.text != value) {
          rec.text = value;
          if (rec.hwnd) {
            std::wstring w = utf8ToWide(value);
            rec.suppressEvents = true;
            SetWindowTextW(rec.hwnd, w.c_str());
            rec.suppressEvents = false;
          }
        }
      } else if (propId == TP_FONT_FAMILY) {
        rec.fontFamily = value;
        rebuildControlFont(rec);
      } else if (propId == IP_HINT) {
        rec.hint = value;
        if (rec.hwnd && rec.kind == NodeKind::Input) {
          std::wstring w = utf8ToWide(value);
          SendMessageW(rec.hwnd, EM_SETCUEBANNER, TRUE, reinterpret_cast<LPARAM>(w.c_str()));
        }
      }
      return;
    }

    if (rec.kind == NodeKind::Image && propId == IMP_SRC) {
      if (rec.imageSrc != value) {
        rec.imageSrc = value;
        rec.imageNaturalW = 0.0f;
        rec.imageNaturalH = 0.0f;
        if (auto* cached = bitmapCache_.getOrLoad(value)) {
          rec.imageNaturalW = cached->naturalW;
          rec.imageNaturalH = cached->naturalH;
          if (rec.hwnd) {
            SendMessageW(rec.hwnd, STM_SETIMAGE, IMAGE_BITMAP, reinterpret_cast<LPARAM>(cached->hBitmap));
          }
        }
      }
    }
  }

  void applyCssVisualStyle(uint32_t nodeId, const ns_visual_style_t& vis) override {
    auto it = views_.find(nodeId);
    if (it == views_.end()) return;
    auto& rec = *it->second;
    const uint32_t vf = vis.visual_flags;

    if ((vf & NS_MASON_VISUAL_HAS_BG_COLOR) != 0u) {
      setHostProp(nodeId, OP_HOST_SET_BG_COLOR, 0, vis.background_color, 0, nullptr, 0);
    }
    if ((vf & NS_MASON_VISUAL_HAS_BORDER) != 0u && vis.border.width[0] > 0.0f) {
      rec.borderWidth = vis.border.width[0];
      rec.borderColor = vis.border.color[0];
      if (rec.hwnd) InvalidateRect(rec.hwnd, nullptr, TRUE);
    }
    if ((vf & NS_MASON_VISUAL_HAS_TEXT_STYLE) != 0u) {
      bool fontDirty = false;
      if (vis.text.font_size > 0.0f && std::fabs(vis.text.font_size - 16.0f) > 0.01f) {
        rec.fontSize = vis.text.font_size;
        fontDirty = true;
      }
      if (vis.text.font_weight > 0 && vis.text.font_weight != 400) {
        rec.fontWeight = static_cast<int>(vis.text.font_weight);
        fontDirty = true;
      }
      if (vis.text.font_style == NS_MASON_FONT_STYLE_ITALIC ||
          vis.text.font_style == NS_MASON_FONT_STYLE_OBLIQUE) {
        rec.fontItalic = true;
        fontDirty = true;
      }
      if ((vis.text.color & 0xffu) != 0u) {
        rec.textColor = vis.text.color;
        rec.hasTextColor = true;
      }
      if (fontDirty) rebuildControlFont(rec);
      if (rec.hwnd) InvalidateRect(rec.hwnd, nullptr, TRUE);
    }
    if (vis.visibility != NS_MASON_VISIBILITY_VISIBLE && rec.hwnd) {
      ShowWindow(rec.hwnd, SW_HIDE);
    }
  }

  void setDynamicWidgetProp(
    uint32_t nodeId,
    uint16_t propId,
    uint32_t arg0,
    uint32_t arg1,
    const uint8_t* slabData,
    uint32_t slabLen
  ) override {
    auto it = views_.find(nodeId);
    if (it == views_.end()) return;
    auto& rec = *it->second;
    if (rec.plugin && rec.hwnd) {
      rec.plugin->setProp(
        nodeId, reinterpret_cast<NsNativeViewHandle>(rec.hwnd),
        propId, arg0, arg1, slabData, slabLen
      );
    }
  }

  /* --------------------------------------------------------------------------
   * Real Native GDI Text & Control Measurement (for Rust ns-mason-core v2)
   * -------------------------------------------------------------------------- */

  NsTextMetrics measureText(
    const std::string& text,
    const NsTextStyle& style,
    float maxWidth
  ) override {
    NsTextMetrics m{0.0f, 0.0f};
    float fs = style.fontSize > 0.0f ? style.fontSize : 14.0f;

    HDC hdc = measureDc_ ? measureDc_ : GetDC(nullptr);
    bool releaseDc = (measureDc_ == nullptr);
    if (!hdc) {
      m.width = static_cast<float>(utf8::countCodepoints(text)) * fs * 0.56f;
      m.height = fs * 1.35f;
      return m;
    }

    HFONT font = createDipFont(style.fontFamily, fs, style.fontWeight, style.italic, 1.0f);
    HGDIOBJ prevFont = font ? SelectObject(hdc, font) : nullptr;

    std::wstring wText = text.empty() ? std::wstring(L" ") : utf8ToWide(text);
    bool wrap = style.textWrap && std::isfinite(maxWidth) && maxWidth > 0.0f;

    if (!wrap && wText.find(L'\n') == std::wstring::npos) {
      SIZE sz{};
      if (GetTextExtentPoint32W(hdc, wText.c_str(), static_cast<int>(wText.size()), &sz)) {
        m.width = text.empty() ? 0.0f : static_cast<float>(sz.cx);
        m.height = static_cast<float>(sz.cy);
      }
    } else {
      RECT rc{0, 0, wrap ? std::max<LONG>(1, static_cast<LONG>(std::ceil(maxWidth))) : 100000, 0};
      UINT fmt = DT_CALCRECT | DT_NOPREFIX | (wrap ? DT_WORDBREAK : 0u);
      DrawTextW(hdc, wText.c_str(), static_cast<int>(wText.size()), &rc, fmt);
      m.width = text.empty() ? 0.0f : static_cast<float>(rc.right - rc.left);
      m.height = static_cast<float>(rc.bottom - rc.top);
      if (style.maxLines > 0) {
        TEXTMETRICW tm{};
        if (GetTextMetricsW(hdc, &tm) && tm.tmHeight > 0) {
          float maxH = static_cast<float>(tm.tmHeight * style.maxLines);
          if (m.height > maxH) m.height = maxH;
        }
      }
    }

    if (prevFont) SelectObject(hdc, prevFont);
    if (font) DeleteObject(font);
    if (releaseDc) ReleaseDC(nullptr, hdc);

    if (m.height <= 0.0f) m.height = std::ceil(fs * 1.35f);
    return m;
  }

  ns_measure_size_t measureNativeView(
    uint32_t nodeId,
    float knownW,
    float knownH,
    float availW,
    float availH
  ) override {
    auto it = views_.find(nodeId);
    if (it == views_.end()) {
      return {knownW >= 0.0f ? knownW : 0.0f, knownH >= 0.0f ? knownH : 0.0f};
    }
    const auto& rec = *it->second;

    if (rec.plugin && rec.hwnd) {
      return rec.plugin->measure(
        nodeId, reinterpret_cast<NsNativeViewHandle>(rec.hwnd), knownW, knownH, availW, availH
      );
    }

    float wrapConstraintW = -1.0f;
    if (knownW >= 0.0f) wrapConstraintW = knownW;
    else if (availW >= 0.0f) wrapConstraintW = availW;
    else if (availW <= NS_MASON_AVAIL_MIN_CONTENT + 0.5f && rec.textWrap) wrapConstraintW = 1.0f;

    float contentW = 0.0f;
    float contentH = 0.0f;

    NsTextStyle ts{};
    ts.fontFamily = rec.fontFamily;
    ts.fontSize = rec.fontSize;
    ts.fontWeight = rec.fontWeight;
    ts.italic = rec.fontItalic;
    ts.textWrap = rec.textWrap;
    ts.maxLines = rec.maxLines;

    switch (rec.kind) {
      case NodeKind::Text: {
        NsTextMetrics tm = measureText(rec.text, ts, wrapConstraintW);
        contentW = tm.width;
        contentH = tm.height;
        break;
      }
      case NodeKind::Button: {
        float maxTextW = wrapConstraintW > 0.0f ? std::max(0.0f, wrapConstraintW - 24.0f) : -1.0f;
        NsTextMetrics tm = measureText(rec.text, ts, maxTextW);
        contentW = std::max(44.0f, tm.width + 24.0f);
        contentH = std::max(32.0f, tm.height + 14.0f);
        break;
      }
      case NodeKind::Input: {
        const std::string& sample = !rec.text.empty() ? rec.text : rec.hint;
        NsTextMetrics tm = measureText(sample, ts, -1.0f);
        contentW = std::max(140.0f, tm.width + 20.0f);
        contentH = std::max(34.0f, tm.height + 14.0f);
        break;
      }
      case NodeKind::Switch:
        contentW = 46.0f;
        contentH = 24.0f;
        break;
      case NodeKind::Slider:
        contentW = 160.0f;
        contentH = 28.0f;
        break;
      case NodeKind::Progress:
        contentW = 160.0f;
        contentH = 12.0f;
        break;
      case NodeKind::ActivityIndicator:
        contentW = 28.0f;
        contentH = 28.0f;
        break;
      case NodeKind::Image:
        contentW = rec.imageNaturalW > 0.0f ? rec.imageNaturalW : 48.0f;
        contentH = rec.imageNaturalH > 0.0f ? rec.imageNaturalH : 48.0f;
        break;
      default:
        break;
    }

    (void)availH;
    return {
      knownW >= 0.0f ? knownW : contentW,
      knownH >= 0.0f ? knownH : contentH,
    };
  }

  /* --------------------------------------------------------------------------
   * Real OS Introspection & PrintWindow PNG Screenshot via WIC
   * -------------------------------------------------------------------------- */

  std::string getNativeViewClass(uint32_t nodeId) const override {
    auto it = views_.find(nodeId);
    if (it == views_.end() || !it->second->hwnd || !IsWindow(it->second->hwnd)) return {};
    wchar_t cls[256]{};
    int len = GetClassNameW(it->second->hwnd, cls, 255);
    if (len <= 0) return {};
    return wideToUtf8(cls, static_cast<size_t>(len));
  }

  NsNativeViewHandle getNativeViewHandle(uint32_t nodeId) const override {
    auto it = views_.find(nodeId);
    if (it == views_.end() || !it->second->hwnd) return 0;
    return reinterpret_cast<NsNativeViewHandle>(it->second->hwnd);
  }

  void flushPresentation() override {
    if (hwnd_ && IsWindowVisible(hwnd_)) {
      UpdateWindow(hwnd_);
    }
  }

  bool captureScreenshot(const std::string& pngPath, std::string& errOut) override {
    if (!hwnd_ || !IsWindow(hwnd_)) {
      errOut = "Cannot capture screenshot: Win32 window is closed";
      return false;
    }
    if (!ensureWicFactory(errOut)) return false;

    RECT clientRc{};
    GetClientRect(hwnd_, &clientRc);
    UINT pixW = std::max<UINT>(1u, static_cast<UINT>(clientRc.right - clientRc.left));
    UINT pixH = std::max<UINT>(1u, static_cast<UINT>(clientRc.bottom - clientRc.top));

    BITMAPINFO bmi{};
    bmi.bmiHeader.biSize = sizeof(BITMAPINFOHEADER);
    bmi.bmiHeader.biWidth = static_cast<LONG>(pixW);
    bmi.bmiHeader.biHeight = -static_cast<LONG>(pixH);
    bmi.bmiHeader.biPlanes = 1;
    bmi.bmiHeader.biBitCount = 32;
    bmi.bmiHeader.biCompression = BI_RGB;

    void* bits = nullptr;
    HDC screenDc = GetDC(hwnd_);
    HDC memDc = CreateCompatibleDC(screenDc);
    HBITMAP hBmp = CreateDIBSection(screenDc, &bmi, DIB_RGB_COLORS, &bits, nullptr, 0);
    if (!memDc || !hBmp) {
      if (hBmp) DeleteObject(hBmp);
      if (memDc) DeleteDC(memDc);
      if (screenDc) ReleaseDC(hwnd_, screenDc);
      errOut = "CreateDIBSection failed for screenshot";
      return false;
    }

    HGDIOBJ prevBmp = SelectObject(memDc, hBmp);

    // Pre-fill background with window background color
    RECT fillRc{0, 0, static_cast<LONG>(pixW), static_cast<LONG>(pixH)};
    FillRect(memDc, &fillRc, windowBgBrush_ ? windowBgBrush_ : reinterpret_cast<HBRUSH>(GetStockObject(BLACK_BRUSH)));

    // Render real native Win32 window + all child HWNDs via PrintWindow(PW_RENDERFULLCONTENT)
    BOOL printed = PrintWindow(hwnd_, memDc, PW_CLIENTONLY | PW_RENDERFULLCONTENT);
    if (!printed || !IsWindowVisible(hwnd_)) {
      // Fallback for hidden test windows where DWM hasn't composed a surface yet
      SendMessageW(hwnd_, WM_PRINT, reinterpret_cast<WPARAM>(memDc), PRF_CLIENT | PRF_CHILDREN | PRF_ERASEBKGND);
    }

    // Force opaque alpha channel on GDI-rendered pixels (GDI leaves alpha byte 0 on some controls)
    if (bits) {
      uint8_t* p = static_cast<uint8_t*>(bits);
      const size_t pixelCount = static_cast<size_t>(pixW) * static_cast<size_t>(pixH);
      for (size_t i = 0; i < pixelCount; ++i) {
        p[i * 4 + 3] = 0xffu;
      }
    }

    SelectObject(memDc, prevBmp);
    DeleteDC(memDc);
    if (screenDc) ReleaseDC(hwnd_, screenDc);

    // Encode HBITMAP to PNG using WIC (zero Direct2D)
    ComPtr<IWICBitmap> wicBmp;
    HRESULT hr = wicFactory_->CreateBitmapFromHBITMAP(hBmp, nullptr, WICBitmapUseAlpha, &wicBmp);
    DeleteObject(hBmp);
    if (FAILED(hr) || !wicBmp) {
      errOut = "CreateBitmapFromHBITMAP failed";
      return false;
    }

    std::wstring wPath = utf8ToWide(pngPath);
    ComPtr<IWICStream> stream;
    hr = wicFactory_->CreateStream(&stream);
    if (FAILED(hr) || !stream) { errOut = "CreateStream failed"; return false; }
    hr = stream->InitializeFromFilename(wPath.c_str(), GENERIC_WRITE);
    if (FAILED(hr)) { errOut = "Failed to open PNG path for writing: " + pngPath; return false; }

    ComPtr<IWICBitmapEncoder> encoder;
    hr = wicFactory_->CreateEncoder(GUID_ContainerFormatPng, nullptr, &encoder);
    if (FAILED(hr) || !encoder) { errOut = "CreateEncoder(PNG) failed"; return false; }
    hr = encoder->Initialize(stream.Get(), WICBitmapEncoderNoCache);
    if (FAILED(hr)) { errOut = "Encoder Initialize failed"; return false; }

    ComPtr<IWICBitmapFrameEncode> frame;
    hr = encoder->CreateNewFrame(&frame, nullptr);
    if (FAILED(hr) || !frame) { errOut = "CreateNewFrame failed"; return false; }
    hr = frame->Initialize(nullptr);
    if (FAILED(hr)) { errOut = "Frame Initialize failed"; return false; }
    hr = frame->SetSize(pixW, pixH);
    if (FAILED(hr)) { errOut = "Frame SetSize failed"; return false; }
    WICPixelFormatGUID fmt = GUID_WICPixelFormat32bppBGRA;
    frame->SetPixelFormat(&fmt);
    hr = frame->WriteSource(wicBmp.Get(), nullptr);
    if (FAILED(hr)) { errOut = "Frame WriteSource failed"; return false; }
    hr = frame->Commit();
    if (FAILED(hr)) { errOut = "Frame Commit failed"; return false; }
    hr = encoder->Commit();
    if (FAILED(hr)) { errOut = "Encoder Commit failed"; return false; }
    return true;
  }

  /* --------------------------------------------------------------------------
   * Synthetic Test Hooks Driving Real Win32 HWNDs
   * -------------------------------------------------------------------------- */

  void simulateClick(float x, float y) override {
    uint32_t targetId = findInteractiveViewAt(x, y);
    if (targetId == 0) return;
    auto it = views_.find(targetId);
    if (it == views_.end() || !it->second->hwnd) return;
    auto& rec = *it->second;

    if (rec.kind == NodeKind::Input) {
      if (focusedNodeId_ != targetId) {
        if (focusedNodeId_ != 0 && engine_) engine_->onNativeBlur(focusedNodeId_);
        focusedNodeId_ = targetId;
        SetFocus(rec.hwnd);
        // Move caret to end of Edit text
        int len = GetWindowTextLengthW(rec.hwnd);
        SendMessageW(rec.hwnd, EM_SETSEL, len, len);
        if (engine_) engine_->onNativeFocus(targetId);
      }
      if (engine_) engine_->onNativeTap(targetId, x, y);
      return;
    }

    if (focusedNodeId_ != 0) {
      if (engine_) engine_->onNativeBlur(focusedNodeId_);
      focusedNodeId_ = 0;
    }

    if (rec.kind == NodeKind::Button) {
      // Trigger real Win32 BN_CLICKED command through parent window procedure
      HWND parent = GetParent(rec.hwnd);
      if (parent) {
        SendMessageW(parent, WM_COMMAND, MAKEWPARAM(0, BN_CLICKED), reinterpret_cast<LPARAM>(rec.hwnd));
      } else if (engine_) {
        engine_->onNativeTap(targetId, x, y);
      }
      return;
    }

    if (rec.kind == NodeKind::Switch) {
      // Toggle real Win32 BS_AUTOCHECKBOX state & dispatch real BN_CLICKED
      LRESULT cur = SendMessageW(rec.hwnd, BM_GETCHECK, 0, 0);
      LRESULT next = (cur == BST_CHECKED) ? BST_UNCHECKED : BST_CHECKED;
      SendMessageW(rec.hwnd, BM_SETCHECK, next, 0);
      HWND parent = GetParent(rec.hwnd);
      if (parent) {
        SendMessageW(parent, WM_COMMAND, MAKEWPARAM(0, BN_CLICKED), reinterpret_cast<LPARAM>(rec.hwnd));
      }
      return;
    }

    if (rec.kind == NodeKind::Slider) {
      NsRect rc{};
      if (engine_ && engine_->computeNodeWorldRect(targetId, rc) && rc.width > 1.0f) {
        float frac = clamp01((x - rc.x) / rc.width);
        int pos = static_cast<int>(std::round(frac * kSliderTrackSteps));
        SendMessageW(rec.hwnd, TBM_SETPOS, TRUE, pos);
        HWND parent = GetParent(rec.hwnd);
        if (parent) {
          SendMessageW(parent, WM_HSCROLL, MAKEWPARAM(TB_THUMBTRACK, pos), reinterpret_cast<LPARAM>(rec.hwnd));
        }
      }
      return;
    }

    if (rec.kind == NodeKind::Dynamic && rec.plugin && rec.hwnd) {
      NsRect rc{};
      float localX = x;
      float localY = y;
      if (engine_ && engine_->computeNodeWorldRect(targetId, rc)) {
        localX = x - rc.x;
        localY = y - rc.y;
      }
      if (rec.plugin->onSimulateClick(
            targetId, reinterpret_cast<NsNativeViewHandle>(rec.hwnd), localX, localY)) {
        return;
      }
    }

    if (engine_) {
      engine_->onNativeTap(targetId, x, y);
    }
  }

  void simulateMove(float x, float y) override {
    uint32_t targetId = findInteractiveViewAt(x, y);
    if (engine_ && targetId != 0) {
      engine_->onNativeHover(targetId, x, y);
    }
  }

  void simulateScroll(float x, float y, float deltaY, float deltaX) override {
    uint32_t scrollId = findScrollViewAt(x, y);
    if (scrollId == 0) return;
    auto it = views_.find(scrollId);
    if (it == views_.end()) return;
    auto& rec = *it->second;
    if (rec.scrollOrientation == 0) {
      scrollByDip(rec, 0.0f, -deltaY);
    } else {
      scrollByDip(rec, -(deltaX != 0.0f ? deltaX : deltaY), 0.0f);
    }
  }

  void simulateText(const std::string& utf8Text) override {
    if (focusedNodeId_ == 0) return;
    auto it = views_.find(focusedNodeId_);
    if (it == views_.end() || !it->second->hwnd || it->second->kind != NodeKind::Input || !it->second->editable) return;
    HWND hEdit = it->second->hwnd;

    std::wstring w = utf8ToWide(utf8Text);
    for (wchar_t ch : w) {
      if (ch == L'\b') {
        simulateKey(VK_BACK);
      } else {
        wchar_t buf[2]{ch, L'\0'};
        SendMessageW(hEdit, EM_REPLACESEL, TRUE, reinterpret_cast<LPARAM>(buf));
      }
    }
  }

  void simulateKey(uint32_t keyCode) override {
    if (focusedNodeId_ == 0) return;
    auto it = views_.find(focusedNodeId_);
    if (it == views_.end() || !it->second->hwnd || it->second->kind != NodeKind::Input) return;
    HWND hEdit = it->second->hwnd;

    if (keyCode == VK_ESCAPE || keyCode == 0xff1bu) {
      if (engine_) engine_->onNativeBlur(focusedNodeId_);
      focusedNodeId_ = 0;
      return;
    }
    if (!it->second->editable) return;

    if (keyCode == VK_BACK || keyCode == 0xff08u) {
      DWORD start = 0, end = 0;
      SendMessageW(hEdit, EM_GETSEL, reinterpret_cast<WPARAM>(&start), reinterpret_cast<LPARAM>(&end));
      if (start == end && start > 0) {
        SendMessageW(hEdit, EM_SETSEL, start - 1, end);
      }
      SendMessageW(hEdit, EM_REPLACESEL, TRUE, reinterpret_cast<LPARAM>(L""));
    } else if (keyCode == VK_DELETE || keyCode == 0xffffu) {
      DWORD start = 0, end = 0;
      SendMessageW(hEdit, EM_GETSEL, reinterpret_cast<WPARAM>(&start), reinterpret_cast<LPARAM>(&end));
      int len = GetWindowTextLengthW(hEdit);
      if (start == end && static_cast<int>(end) < len) {
        SendMessageW(hEdit, EM_SETSEL, start, end + 1);
      }
      SendMessageW(hEdit, EM_REPLACESEL, TRUE, reinterpret_cast<LPARAM>(L""));
    }
  }

private:
  static NodeKind classifyOpcode(uint8_t opcode) {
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

  void initComCtlAndClasses() {
    if (!gComCtlInitialized) {
      INITCOMMONCONTROLSEX icc{};
      icc.dwSize = sizeof(icc);
      icc.dwICC = ICC_STANDARD_CLASSES | ICC_BAR_CLASSES | ICC_PROGRESS_CLASS | ICC_LISTVIEW_CLASSES;
      InitCommonControlsEx(&icc);
      gComCtlInitialized = true;
    }

    if (!gClassesRegistered) {
      HINSTANCE hInst = GetModuleHandleW(nullptr);

      WNDCLASSEXW hostWc{};
      hostWc.cbSize = sizeof(hostWc);
      hostWc.style = CS_HREDRAW | CS_VREDRAW;
      hostWc.lpfnWndProc = &NsWin32PlatformBackend::hostWndProc;
      hostWc.hInstance = hInst;
      hostWc.hCursor = LoadCursorW(nullptr, IDC_ARROW);
      hostWc.lpszClassName = kHostWindowClass;
      RegisterClassExW(&hostWc);

      WNDCLASSEXW contWc{};
      contWc.cbSize = sizeof(contWc);
      contWc.style = CS_HREDRAW | CS_VREDRAW;
      contWc.lpfnWndProc = &NsWin32PlatformBackend::containerWndProc;
      contWc.hInstance = hInst;
      contWc.hCursor = LoadCursorW(nullptr, IDC_ARROW);
      contWc.lpszClassName = kContainerClass;
      RegisterClassExW(&contWc);

      WNDCLASSEXW scrollWc{};
      scrollWc.cbSize = sizeof(scrollWc);
      scrollWc.style = CS_HREDRAW | CS_VREDRAW;
      scrollWc.lpfnWndProc = &NsWin32PlatformBackend::scrollViewWndProc;
      scrollWc.hInstance = hInst;
      scrollWc.hCursor = LoadCursorW(nullptr, IDC_ARROW);
      scrollWc.lpszClassName = kScrollViewClass;
      RegisterClassExW(&scrollWc);

      gClassesRegistered = true;
    }
  }

  void ensureAccPropServices() {
    if (accPropServices_ || accPropAttempted_) return;
    accPropAttempted_ = true;
    IAccPropServices* raw = nullptr;
    HRESULT hr = CoCreateInstance(
      kClsidAccPropServices, nullptr, CLSCTX_INPROC_SERVER, kIidAccPropServices,
      reinterpret_cast<void**>(&raw)
    );
    if (SUCCEEDED(hr) && raw) {
      accPropServices_.Attach(raw);
    }
  }

  bool ensureWicFactory(std::string& errOut) {
    if (!comInitialized_) {
      HRESULT hr = CoInitializeEx(nullptr, COINIT_APARTMENTTHREADED);
      if (SUCCEEDED(hr) || hr == RPC_E_CHANGED_MODE) {
        comInitialized_ = (hr != RPC_E_CHANGED_MODE);
      }
    }
    if (!wicFactory_) {
      HRESULT hr = CoCreateInstance(
        CLSID_WICImagingFactory, nullptr, CLSCTX_INPROC_SERVER, IID_PPV_ARGS(&wicFactory_)
      );
      if (FAILED(hr) || !wicFactory_) {
        errOut = "CoCreateInstance(CLSID_WICImagingFactory) failed";
        return false;
      }
      bitmapCache_.setFactory(wicFactory_.Get());
    }
    return true;
  }

  void rebuildThemeBrushes() {
    if (windowBgBrush_) DeleteObject(windowBgBrush_);
    if (editBgBrush_) DeleteObject(editBgBrush_);

    COLORREF winCol = (windowBgColor_ & 0xffu) != 0u
      ? rgbaToColorRef(windowBgColor_)
      : (darkMode_ ? RGB(30, 30, 30) : RGB(243, 243, 243));
    windowBgBrush_ = CreateSolidBrush(winCol);
    editBgBrush_ = CreateSolidBrush(darkMode_ ? RGB(43, 45, 51) : RGB(255, 255, 255));
  }

  void applyDwmDarkMode() {
    if (!hwnd_) return;
    initUxThemeDarkMode();
    if (gSetPreferredAppMode) {
      gSetPreferredAppMode(darkMode_ ? 2 : 3); // 2=ForceDark, 3=ForceLight
    }
    if (gAllowDarkModeForWindow) {
      gAllowDarkModeForWindow(hwnd_, darkMode_ ? TRUE : FALSE);
    }
    if (gFlushMenuThemes) {
      gFlushMenuThemes();
    }
    BOOL dark = darkMode_ ? TRUE : FALSE;
    HRESULT hr = DwmSetWindowAttribute(hwnd_, DWMWA_USE_IMMERSIVE_DARK_MODE, &dark, sizeof(dark));
    if (FAILED(hr)) {
      DwmSetWindowAttribute(hwnd_, 19, &dark, sizeof(dark));
    }
  }

  void applyThemeToControl(Win32ViewRecord& rec) {
    if (!rec.hwnd) return;
    initUxThemeDarkMode();
    if (gAllowDarkModeForWindow) {
      gAllowDarkModeForWindow(rec.hwnd, darkMode_ ? TRUE : FALSE);
    }
    if (rec.kind == NodeKind::Button || rec.kind == NodeKind::Switch ||
        rec.kind == NodeKind::Slider || rec.kind == NodeKind::Scroll) {
      SetWindowTheme(rec.hwnd, darkMode_ ? L"DarkMode_Explorer" : L"Explorer", nullptr);
    } else if (rec.kind == NodeKind::Input) {
      SetWindowTheme(rec.hwnd, darkMode_ ? L"DarkMode_CFD" : L"Explorer", nullptr);
    }
  }

  HFONT createDipFont(
    const std::string& family,
    float fontSizeDip,
    int fontWeight,
    bool italic,
    float scale
  ) const {
    int heightPx = -std::max(8, static_cast<int>(std::round(fontSizeDip * scale)));
    int weight = fontWeight > 0 ? fontWeight : FW_NORMAL;
    std::wstring face = family.empty() ? std::wstring(L"Segoe UI") : utf8ToWide(family);
    return CreateFontW(
      heightPx,
      0,
      0,
      0,
      weight,
      italic ? TRUE : FALSE,
      FALSE,
      FALSE,
      DEFAULT_CHARSET,
      OUT_DEFAULT_PRECIS,
      CLIP_DEFAULT_PRECIS,
      CLEARTYPE_QUALITY,
      DEFAULT_PITCH | FF_DONTCARE,
      face.c_str()
    );
  }

  void rebuildControlFont(Win32ViewRecord& rec) {
    if (!rec.hwnd) return;
    if (rec.kind != NodeKind::Text && rec.kind != NodeKind::Button &&
        rec.kind != NodeKind::Input && rec.kind != NodeKind::Switch) {
      return;
    }
    HFONT next = createDipFont(rec.fontFamily, rec.fontSize, rec.fontWeight, rec.fontItalic, dpiScale_);
    if (!next) return;
    SendMessageW(rec.hwnd, WM_SETFONT, reinterpret_cast<WPARAM>(next), TRUE);
    if (rec.font) DeleteObject(rec.font);
    rec.font = next;
  }

  static int sliderValueToPos(const Win32ViewRecord& rec) {
    float span = rec.maxValue - rec.minValue;
    if (std::fabs(span) < 1e-6f) return 0;
    float frac = clamp01((rec.value - rec.minValue) / span);
    return static_cast<int>(std::round(frac * kSliderTrackSteps));
  }

  static float sliderPosToValue(const Win32ViewRecord& rec, int pos) {
    float frac = clamp01(static_cast<float>(pos) / static_cast<float>(kSliderTrackSteps));
    return rec.minValue + frac * (rec.maxValue - rec.minValue);
  }

  void syncScrollViewLayout(Win32ViewRecord& rec) {
    if (!rec.hwnd || !rec.contentHwnd) return;
    float maxX = std::max(0.0f, rec.contentWidth - rec.viewportWidth);
    float maxY = std::max(0.0f, rec.contentHeight - rec.viewportHeight);
    rec.scrollX = std::clamp(rec.scrollX, 0.0f, maxX);
    rec.scrollY = std::clamp(rec.scrollY, 0.0f, maxY);

    int cwPx = std::max(1, static_cast<int>(std::round(std::max(rec.viewportWidth, rec.contentWidth) * dpiScale_)));
    int chPx = std::max(1, static_cast<int>(std::round(std::max(rec.viewportHeight, rec.contentHeight) * dpiScale_)));
    int sxPx = static_cast<int>(std::round(rec.scrollX * dpiScale_));
    int syPx = static_cast<int>(std::round(rec.scrollY * dpiScale_));

    SetWindowPos(
      rec.contentHwnd, nullptr, -sxPx, -syPx, cwPx, chPx,
      SWP_NOZORDER | SWP_NOACTIVATE
    );

    if (rec.scrollOrientation == 0) {
      SCROLLINFO si{};
      si.cbSize = sizeof(si);
      si.fMask = SIF_RANGE | SIF_PAGE | SIF_POS;
      si.nMin = 0;
      si.nMax = std::max(0, chPx - 1);
      si.nPage = std::max(1, static_cast<int>(std::round(rec.viewportHeight * dpiScale_)));
      si.nPos = syPx;
      SetScrollInfo(rec.hwnd, SB_VERT, &si, TRUE);
    } else {
      SCROLLINFO si{};
      si.cbSize = sizeof(si);
      si.fMask = SIF_RANGE | SIF_PAGE | SIF_POS;
      si.nMin = 0;
      si.nMax = std::max(0, cwPx - 1);
      si.nPage = std::max(1, static_cast<int>(std::round(rec.viewportWidth * dpiScale_)));
      si.nPos = sxPx;
      SetScrollInfo(rec.hwnd, SB_HORZ, &si, TRUE);
    }
  }

  void scrollByDip(Win32ViewRecord& rec, float dx, float dy) {
    float prevX = rec.scrollX;
    float prevY = rec.scrollY;
    rec.scrollX += dx;
    rec.scrollY += dy;
    syncScrollViewLayout(rec);
    if (std::fabs(rec.scrollX - prevX) > 0.01f || std::fabs(rec.scrollY - prevY) > 0.01f) {
      if (engine_) {
        engine_->onNativeScroll(rec.nodeId, rec.scrollX, rec.scrollY);
      }
    }
  }

  uint32_t findInteractiveViewAt(float x, float y) const {
    if (!engine_) return 0;
    uint32_t bestLeaf = 0;
    float bestLeafArea = 1e30f;
    uint32_t bestContainer = 0;
    float bestContArea = 1e30f;

    for (const auto& kv : views_) {
      const auto& rec = *kv.second;
      if (rec.visibility != 0) continue;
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

  uint32_t findScrollViewAt(float x, float y) const {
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

  Win32ViewRecord* findRecordByHwnd(HWND h) {
    auto it = hwndToNode_.find(h);
    if (it == hwndToNode_.end()) return nullptr;
    auto vit = views_.find(it->second);
    return vit != views_.end() ? vit->second.get() : nullptr;
  }

  HBRUSH findEffectiveBgBrush(HWND h, COLORREF& outBgColor) {
    HWND cur = h;
    int guard = 0;
    while (cur && cur != hwnd_ && guard++ < 64) {
      if (auto* rec = findRecordByHwnd(cur)) {
        if (rec->hasBgColor && rec->bgBrush) {
          outBgColor = rgbaToColorRef(rec->bgColor);
          return rec->bgBrush;
        }
      }
      cur = GetParent(cur);
    }
    outBgColor = (windowBgColor_ & 0xffu) != 0u
      ? rgbaToColorRef(windowBgColor_)
      : (darkMode_ ? RGB(30, 30, 30) : RGB(243, 243, 243));
    return windowBgBrush_;
  }

  /* --------------------------------------------------------------------------
   * Shared Native Control Notification Handlers (WM_COMMAND / WM_HSCROLL / WM_CTLCOLOR*)
   * -------------------------------------------------------------------------- */

  bool handleCommonControlMessage(HWND ownerHwnd, UINT msg, WPARAM wParam, LPARAM lParam, LRESULT& outResult) {
    switch (msg) {
      case WM_CTLCOLORSTATIC:
      case WM_CTLCOLORBTN: {
        HDC hdc = reinterpret_cast<HDC>(wParam);
        HWND ctrl = reinterpret_cast<HWND>(lParam);
        auto* rec = findRecordByHwnd(ctrl);
        COLORREF textCol = (rec && rec->hasTextColor)
          ? rgbaToColorRef(rec->textColor)
          : (darkMode_ ? RGB(243, 244, 246) : RGB(17, 24, 39));
        COLORREF bgCol = darkMode_ ? RGB(30, 30, 30) : RGB(243, 243, 243);
        HBRUSH brush = findEffectiveBgBrush(ctrl, bgCol);
        SetTextColor(hdc, textCol);
        SetBkColor(hdc, bgCol);
        SetBkMode(hdc, OPAQUE);
        outResult = reinterpret_cast<LRESULT>(brush ? brush : GetStockObject(NULL_BRUSH));
        return true;
      }

      case WM_CTLCOLOREDIT: {
        HDC hdc = reinterpret_cast<HDC>(wParam);
        HWND ctrl = reinterpret_cast<HWND>(lParam);
        auto* rec = findRecordByHwnd(ctrl);
        COLORREF textCol = (rec && rec->hasTextColor)
          ? rgbaToColorRef(rec->textColor)
          : (darkMode_ ? RGB(243, 244, 246) : RGB(17, 24, 39));
        COLORREF bgCol = (rec && rec->hasBgColor)
          ? rgbaToColorRef(rec->bgColor)
          : (darkMode_ ? RGB(43, 45, 51) : RGB(255, 255, 255));
        HBRUSH brush = (rec && rec->hasBgColor && rec->bgBrush) ? rec->bgBrush : editBgBrush_;
        SetTextColor(hdc, textCol);
        SetBkColor(hdc, bgCol);
        outResult = reinterpret_cast<LRESULT>(brush);
        return true;
      }

      case WM_COMMAND: {
        HWND ctrl = reinterpret_cast<HWND>(lParam);
        WORD code = HIWORD(wParam);
        auto* rec = findRecordByHwnd(ctrl);
        if (!rec || rec->suppressEvents) break;

        if (rec->kind == NodeKind::Button && code == BN_CLICKED) {
          NsRect rc{};
          if (engine_) {
            engine_->computeNodeWorldRect(rec->nodeId, rc);
            engine_->onNativeTap(rec->nodeId, rc.x + rc.width * 0.5f, rc.y + rc.height * 0.5f);
          }
          outResult = 0;
          return true;
        }
        if (rec->kind == NodeKind::Switch && code == BN_CLICKED) {
          bool isChecked = (SendMessageW(ctrl, BM_GETCHECK, 0, 0) == BST_CHECKED);
          rec->checked = isChecked;
          if (engine_) {
            engine_->onNativeCheckedChange(rec->nodeId, isChecked);
            NsRect rc{};
            engine_->computeNodeWorldRect(rec->nodeId, rc);
            engine_->onNativeTap(rec->nodeId, rc.x + rc.width * 0.5f, rc.y + rc.height * 0.5f);
          }
          outResult = 0;
          return true;
        }
        if (rec->kind == NodeKind::Input) {
          if (code == EN_CHANGE) {
            int len = GetWindowTextLengthW(ctrl);
            std::wstring w(static_cast<size_t>(std::max(0, len)), L'\0');
            if (len > 0) {
              GetWindowTextW(ctrl, &w[0], len + 1);
            }
            std::string utf8 = wideToUtf8(w);
            if (utf8 != rec->text) {
              rec->text = utf8;
              if (engine_) engine_->onNativeTextChange(rec->nodeId, utf8);
            }
            outResult = 0;
            return true;
          }
          if (code == EN_SETFOCUS) {
            focusedNodeId_ = rec->nodeId;
            if (engine_) engine_->onNativeFocus(rec->nodeId);
            outResult = 0;
            return true;
          }
          if (code == EN_KILLFOCUS) {
            if (focusedNodeId_ == rec->nodeId) focusedNodeId_ = 0;
            if (engine_) engine_->onNativeBlur(rec->nodeId);
            outResult = 0;
            return true;
          }
        }
        if (rec->kind == NodeKind::Text && code == STN_CLICKED && rec->tapEnabled) {
          if (engine_) {
            NsRect rc{};
            engine_->computeNodeWorldRect(rec->nodeId, rc);
            engine_->onNativeTap(rec->nodeId, rc.x + rc.width * 0.5f, rc.y + rc.height * 0.5f);
          }
          outResult = 0;
          return true;
        }
        break;
      }

      case WM_HSCROLL: {
        HWND ctrl = reinterpret_cast<HWND>(lParam);
        if (ctrl) {
          auto* rec = findRecordByHwnd(ctrl);
          if (rec && rec->kind == NodeKind::Slider && !rec->suppressEvents) {
            int pos = static_cast<int>(SendMessageW(ctrl, TBM_GETPOS, 0, 0));
            float nextVal = sliderPosToValue(*rec, pos);
            if (std::fabs(nextVal - rec->value) > 0.001f) {
              rec->value = nextVal;
              if (engine_) engine_->onNativeValueChange(rec->nodeId, nextVal);
            }
            outResult = 0;
            return true;
          }
        }
        break;
      }

      case WM_NOTIFY: {
        auto* nm = reinterpret_cast<NMHDR*>(lParam);
        if (nm && nm->hwndFrom) {
          auto* rec = findRecordByHwnd(nm->hwndFrom);
          if (rec && rec->plugin) {
            intptr_t res = 0;
            if (rec->plugin->onPlatformNotify(
                  rec->nodeId,
                  reinterpret_cast<NsNativeViewHandle>(rec->hwnd),
                  msg,
                  static_cast<uintptr_t>(wParam),
                  static_cast<intptr_t>(lParam),
                  &res)) {
              outResult = static_cast<LRESULT>(res);
              return true;
            }
          }
        }
        break;
      }

      case WM_MOUSEWHEEL: {
        POINT pt{GET_X_LPARAM(lParam), GET_Y_LPARAM(lParam)};
        ScreenToClient(hwnd_, &pt);
        float x = static_cast<float>(pt.x) / dpiScale_;
        float y = static_cast<float>(pt.y) / dpiScale_;
        float delta = static_cast<float>(GET_WHEEL_DELTA_WPARAM(wParam)) / 120.0f * 48.0f;
        simulateScroll(x, y, delta, 0.0f);
        outResult = 0;
        return true;
      }

      default:
        break;
    }
    (void)ownerHwnd;
    return false;
  }

  /* --------------------------------------------------------------------------
   * Window Procedures
   * -------------------------------------------------------------------------- */

  static LRESULT CALLBACK hostWndProc(HWND hwnd, UINT msg, WPARAM wParam, LPARAM lParam) {
    NsWin32PlatformBackend* self = nullptr;
    if (msg == WM_NCCREATE) {
      auto* cs = reinterpret_cast<CREATESTRUCTW*>(lParam);
      self = reinterpret_cast<NsWin32PlatformBackend*>(cs->lpCreateParams);
      SetWindowLongPtrW(hwnd, GWLP_USERDATA, reinterpret_cast<LONG_PTR>(self));
      self->hwnd_ = hwnd;
    } else {
      self = reinterpret_cast<NsWin32PlatformBackend*>(GetWindowLongPtrW(hwnd, GWLP_USERDATA));
    }
    if (self) return self->handleHostMessage(msg, wParam, lParam);
    return DefWindowProcW(hwnd, msg, wParam, lParam);
  }

  LRESULT handleHostMessage(UINT msg, WPARAM wParam, LPARAM lParam) {
    LRESULT commonRes = 0;
    if (handleCommonControlMessage(hwnd_, msg, wParam, lParam, commonRes)) {
      return commonRes;
    }

    switch (msg) {
      case WM_TIMER: {
        if (wParam == kAnimTimerId && engine_) {
          engine_->tickAnimations();
          return 0;
        }
        break;
      }

      case WM_ERASEBKGND: {
        HDC hdc = reinterpret_cast<HDC>(wParam);
        RECT rc{};
        GetClientRect(hwnd_, &rc);
        FillRect(hdc, &rc, windowBgBrush_ ? windowBgBrush_ : reinterpret_cast<HBRUSH>(GetStockObject(BLACK_BRUSH)));
        return 1;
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
          clientWidthDip_ = static_cast<float>(pw) / dpiScale_;
          clientHeightDip_ = static_cast<float>(ph) / dpiScale_;
          if (engine_) {
            engine_->onResize(clientWidthDip_, clientHeightDip_);
            engine_->ensureLayoutUpToDate();
          }
        }
        return 0;
      }

      case WM_DPICHANGED: {
        UINT newDpi = HIWORD(wParam);
        if (newDpi > 0) {
          dpiScale_ = static_cast<float>(newDpi) / 96.0f;
          for (auto& kv : views_) {
            rebuildControlFont(*kv.second);
          }
        }
        auto* suggested = reinterpret_cast<const RECT*>(lParam);
        if (suggested) {
          SetWindowPos(
            hwnd_, nullptr, suggested->left, suggested->top,
            suggested->right - suggested->left, suggested->bottom - suggested->top,
            SWP_NOZORDER | SWP_NOACTIVATE
          );
        }
        RECT actualClient{};
        if (GetClientRect(hwnd_, &actualClient) && actualClient.right > 0 && actualClient.bottom > 0) {
          clientWidthDip_ = static_cast<float>(actualClient.right) / dpiScale_;
          clientHeightDip_ = static_cast<float>(actualClient.bottom) / dpiScale_;
          if (engine_) {
            engine_->onResize(clientWidthDip_, clientHeightDip_);
            engine_->ensureLayoutUpToDate();
          }
        }
        return 0;
      }

      case WM_CLOSE:
        open_ = false;
        if (engine_) engine_->onCloseRequested();
        DestroyWindow(hwnd_);
        return 0;

      case WM_DESTROY:
        open_ = false;
        hwnd_ = nullptr;
        return 0;

      default:
        break;
    }
    return DefWindowProcW(hwnd_, msg, wParam, lParam);
  }

  static LRESULT CALLBACK containerWndProc(HWND hwnd, UINT msg, WPARAM wParam, LPARAM lParam) {
    NsWin32PlatformBackend* self = nullptr;
    if (msg == WM_NCCREATE) {
      auto* cs = reinterpret_cast<CREATESTRUCTW*>(lParam);
      self = reinterpret_cast<NsWin32PlatformBackend*>(cs->lpCreateParams);
      SetWindowLongPtrW(hwnd, GWLP_USERDATA, reinterpret_cast<LONG_PTR>(self));
    } else {
      self = reinterpret_cast<NsWin32PlatformBackend*>(GetWindowLongPtrW(hwnd, GWLP_USERDATA));
    }
    if (self) {
      LRESULT commonRes = 0;
      if (self->handleCommonControlMessage(hwnd, msg, wParam, lParam, commonRes)) {
        return commonRes;
      }
      if (msg == WM_ERASEBKGND) {
        HDC hdc = reinterpret_cast<HDC>(wParam);
        RECT rc{};
        GetClientRect(hwnd, &rc);
        COLORREF bgCol = 0;
        HBRUSH brush = self->findEffectiveBgBrush(hwnd, bgCol);
        FillRect(hdc, &rc, brush ? brush : reinterpret_cast<HBRUSH>(GetStockObject(BLACK_BRUSH)));
        return 1;
      }
      if (msg == WM_PAINT) {
        PAINTSTRUCT ps{};
        HDC hdc = BeginPaint(hwnd, &ps);
        RECT rc{};
        GetClientRect(hwnd, &rc);
        COLORREF bgCol = 0;
        HBRUSH brush = self->findEffectiveBgBrush(hwnd, bgCol);
        FillRect(hdc, &rc, brush ? brush : reinterpret_cast<HBRUSH>(GetStockObject(BLACK_BRUSH)));

        if (auto* rec = self->findRecordByHwnd(hwnd)) {
          if (rec->borderWidth > 0.0f && (rec->borderColor & 0xffu) != 0u) {
            int bw = std::max(1, static_cast<int>(std::round(rec->borderWidth * self->dpiScale_)));
            HPEN pen = CreatePen(PS_SOLID, bw, rgbaToColorRef(rec->borderColor));
            HGDIOBJ oldPen = SelectObject(hdc, pen);
            HGDIOBJ oldBrush = SelectObject(hdc, GetStockObject(NULL_BRUSH));
            Rectangle(hdc, rc.left, rc.top, rc.right, rc.bottom);
            SelectObject(hdc, oldBrush);
            SelectObject(hdc, oldPen);
            DeleteObject(pen);
          }
        }
        EndPaint(hwnd, &ps);
        return 0;
      }
      if (msg == WM_LBUTTONUP) {
        if (auto* rec = self->findRecordByHwnd(hwnd)) {
          if (rec->tapEnabled && self->engine_) {
            POINT pt{GET_X_LPARAM(lParam), GET_Y_LPARAM(lParam)};
            MapWindowPoints(hwnd, self->hwnd_, &pt, 1);
            self->engine_->onNativeTap(
              rec->nodeId,
              static_cast<float>(pt.x) / self->dpiScale_,
              static_cast<float>(pt.y) / self->dpiScale_
            );
          }
        }
        return 0;
      }
    }
    return DefWindowProcW(hwnd, msg, wParam, lParam);
  }

  static LRESULT CALLBACK scrollViewWndProc(HWND hwnd, UINT msg, WPARAM wParam, LPARAM lParam) {
    NsWin32PlatformBackend* self = nullptr;
    if (msg == WM_NCCREATE) {
      auto* cs = reinterpret_cast<CREATESTRUCTW*>(lParam);
      self = reinterpret_cast<NsWin32PlatformBackend*>(cs->lpCreateParams);
      SetWindowLongPtrW(hwnd, GWLP_USERDATA, reinterpret_cast<LONG_PTR>(self));
    } else {
      self = reinterpret_cast<NsWin32PlatformBackend*>(GetWindowLongPtrW(hwnd, GWLP_USERDATA));
    }
    if (self) {
      if (msg == WM_VSCROLL || (msg == WM_HSCROLL && lParam == 0)) {
        if (auto* rec = self->findRecordByHwnd(hwnd)) {
          bool isVert = (msg == WM_VSCROLL);
          int bar = isVert ? SB_VERT : SB_HORZ;
          SCROLLINFO si{};
          si.cbSize = sizeof(si);
          si.fMask = SIF_ALL;
          GetScrollInfo(hwnd, bar, &si);
          int pos = si.nPos;
          switch (LOWORD(wParam)) {
            case SB_LINEUP: pos -= static_cast<int>(std::round(32.0f * self->dpiScale_)); break;
            case SB_LINEDOWN: pos += static_cast<int>(std::round(32.0f * self->dpiScale_)); break;
            case SB_PAGEUP: pos -= static_cast<int>(si.nPage); break;
            case SB_PAGEDOWN: pos += static_cast<int>(si.nPage); break;
            case SB_THUMBTRACK:
            case SB_THUMBPOSITION: pos = si.nTrackPos; break;
            default: break;
          }
          float dipPos = static_cast<float>(std::max(0, pos)) / self->dpiScale_;
          if (isVert) self->scrollByDip(*rec, 0.0f, dipPos - rec->scrollY);
          else self->scrollByDip(*rec, dipPos - rec->scrollX, 0.0f);
          return 0;
        }
      }
      LRESULT commonRes = 0;
      if (self->handleCommonControlMessage(hwnd, msg, wParam, lParam, commonRes)) {
        return commonRes;
      }
      if (msg == WM_ERASEBKGND) {
        HDC hdc = reinterpret_cast<HDC>(wParam);
        RECT rc{};
        GetClientRect(hwnd, &rc);
        COLORREF bgCol = 0;
        HBRUSH brush = self->findEffectiveBgBrush(hwnd, bgCol);
        FillRect(hdc, &rc, brush ? brush : reinterpret_cast<HBRUSH>(GetStockObject(BLACK_BRUSH)));
        return 1;
      }
    }
    return DefWindowProcW(hwnd, msg, wParam, lParam);
  }

  NsDesktopEngine* engine_ = nullptr;
  HWND hwnd_ = nullptr;
  HDC measureDc_ = nullptr;
  HBRUSH windowBgBrush_ = nullptr;
  HBRUSH editBgBrush_ = nullptr;
  bool comInitialized_ = false;
  bool open_ = false;
  bool hidden_ = false;
  bool darkMode_ = true;
  bool animTimerActive_ = false;
  bool accPropAttempted_ = false;
  uint32_t windowBgColor_ = 0x1e1e1effu;

  int minWidth_ = 480;
  int minHeight_ = 360;
  float clientWidthDip_ = 1200.0f;
  float clientHeightDip_ = 800.0f;
  float dpiScale_ = 1.0f;
  uint32_t focusedNodeId_ = 0;

  ComPtr<IWICImagingFactory> wicFactory_;
  ComPtr<IAccPropServices> accPropServices_;
  WicGdiBitmapCache bitmapCache_;
  std::unordered_map<uint32_t, std::unique_ptr<Win32ViewRecord>> views_;
  std::unordered_map<HWND, uint32_t> hwndToNode_;
};

} // namespace

std::unique_ptr<NsPlatformViewBackend> nsCreatePlatformViewBackend(NsDesktopEngine* engine) {
  return std::make_unique<NsWin32PlatformBackend>(engine);
}

} // namespace ns::desktop
