#ifndef WIN32_LEAN_AND_MEAN
#define WIN32_LEAN_AND_MEAN
#endif
#ifndef NOMINMAX
#define NOMINMAX
#endif

#include <windows.h>
#include <windowsx.h>
#include <dwmapi.h>
#include <dwrite.h>
#include <objbase.h>
#include <robuffer.h>
#include <wincodec.h>
#include <wrl/client.h>

#ifdef GetCurrentTime
#undef GetCurrentTime
#endif

#include <winrt/base.h>
#include <winrt/Windows.Foundation.h>
#include <winrt/Windows.Foundation.Collections.h>
#include <winrt/Windows.Foundation.Numerics.h>
#include <winrt/Windows.Graphics.h>
#include <winrt/Windows.Storage.Streams.h>
#include <winrt/Windows.UI.h>
#include <winrt/Windows.UI.Text.h>
#include <winrt/Windows.UI.Xaml.Interop.h>
#include <winrt/Microsoft.UI.h>
#include <winrt/Microsoft.UI.Interop.h>
#include <winrt/Microsoft.UI.Content.h>
#include <winrt/Microsoft.UI.Dispatching.h>
#include <winrt/Microsoft.UI.Xaml.h>
#include <winrt/Microsoft.UI.Xaml.Automation.h>
#include <winrt/Microsoft.UI.Xaml.Automation.Peers.h>
#include <winrt/Microsoft.UI.Xaml.Controls.h>
#include <winrt/Microsoft.UI.Xaml.Controls.Primitives.h>
#include <winrt/Microsoft.UI.Xaml.Hosting.h>
#include <winrt/Microsoft.UI.Xaml.Input.h>
#include <winrt/Microsoft.UI.Xaml.Markup.h>
#include <winrt/Microsoft.UI.Xaml.Media.h>
#include <winrt/Microsoft.UI.Xaml.Media.Imaging.h>
#include <winrt/Microsoft.UI.Xaml.XamlTypeInfo.h>

#include "NsDesktopEngine.h"

#include <algorithm>
#include <chrono>
#include <cmath>
#include <cstdint>
#include <cstring>
#include <cwctype>
#include <memory>
#include <string>
#include <unordered_map>
#include <vector>

#ifndef DWMWA_USE_IMMERSIVE_DARK_MODE
#define DWMWA_USE_IMMERSIVE_DARK_MODE 20
#endif

#ifndef DWMWA_CLOAK
#define DWMWA_CLOAK 13
#endif

#ifndef PW_RENDERFULLCONTENT
#define PW_RENDERFULLCONTENT 0x00000002
#endif

namespace ns::desktop {

namespace {

using Microsoft::WRL::ComPtr;
namespace mux = winrt::Microsoft::UI::Xaml;
namespace muxc = winrt::Microsoft::UI::Xaml::Controls;
namespace muxcp = winrt::Microsoft::UI::Xaml::Controls::Primitives;
namespace muxh = winrt::Microsoft::UI::Xaml::Hosting;
namespace muxi = winrt::Microsoft::UI::Xaml::Input;
namespace muxm = winrt::Microsoft::UI::Xaml::Media;
namespace muxmi = winrt::Microsoft::UI::Xaml::Media::Imaging;
namespace muxa = winrt::Microsoft::UI::Xaml::Automation;
namespace muxap = winrt::Microsoft::UI::Xaml::Automation::Peers;
namespace mud = winrt::Microsoft::UI::Dispatching;

constexpr const wchar_t* kHostWindowClass = L"NativeScriptWinUI3HostWindow";
constexpr float kPi = 3.14159265358979323846f;

// Official WinUI 3 XAML Islands Application + IXamlMetadataProvider so XamlControlsResources
// provides full Fluent 2 templates for TextBox, PasswordBox, ProgressBar, ProgressRing, etc.
struct NsWinUIIslandApp
  : mux::ApplicationT<NsWinUIIslandApp, mux::Markup::IXamlMetadataProvider> {
  winrt::Microsoft::UI::Xaml::XamlTypeInfo::XamlControlsXamlMetaDataProvider provider_;

  mux::Markup::IXamlType GetXamlType(winrt::Windows::UI::Xaml::Interop::TypeName const& type) {
    return provider_.GetXamlType(type);
  }
  mux::Markup::IXamlType GetXamlType(winrt::hstring const& fullName) {
    return provider_.GetXamlType(fullName);
  }
  winrt::com_array<mux::Markup::XmlnsDefinition> GetXmlnsDefinitions() {
    return provider_.GetXmlnsDefinitions();
  }
};

// Process/thread-wide WinUI 3 Island runtime singletons (must stay alive across windows in-proc)
struct WinUI3RuntimeSingleton {
  bool bootstrapped = false;
  bool classRegistered = false;
  HANDLE actCtx = INVALID_HANDLE_VALUE;
  ULONG_PTR actCtxCookie = 0;
  HMODULE winAppRuntimeDll = nullptr;
  mud::DispatcherQueueController dqController{ nullptr };
  winrt::com_ptr<NsWinUIIslandApp> xamlApp;
  muxh::WindowsXamlManager xamlManager{ nullptr };
  ComPtr<IDWriteFactory> dwriteFactory;
  ComPtr<IWICImagingFactory> wicFactory;
};

WinUI3RuntimeSingleton& runtimeSingleton() {
  // Intentionally heap-allocated so WindowsXamlManager / DispatcherQueueController
  // are never released during DLL_PROCESS_DETACH after COM apartment teardown.
  static WinUI3RuntimeSingleton* s = new WinUI3RuntimeSingleton();
  return *s;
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

std::string hstringToUtf8(const winrt::hstring& hs) {
  return wideToUtf8(hs.c_str(), hs.size());
}

winrt::hstring utf8ToHstring(const std::string& s) {
  return winrt::hstring(utf8ToWide(s));
}

float bitsToFloat(uint32_t bits) {
  float f = 0.0f;
  std::memcpy(&f, &bits, sizeof(float));
  return f;
}

float clamp01(float v) {
  return v < 0.0f ? 0.0f : (v > 1.0f ? 1.0f : v);
}

NodeKind nodeKindForOpcode(uint8_t opcode) {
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

winrt::Windows::UI::Color rgbaToWinColor(uint32_t rgba) {
  NsColorRgba c(rgba);
  return winrt::Windows::UI::Color{ c.a(), c.r(), c.g(), c.b() };
}

muxm::SolidColorBrush makeSolidBrush(uint32_t rgba) {
  return muxm::SolidColorBrush(rgbaToWinColor(rgba));
}

std::wstring applyTextTransformW(const std::wstring& src, uint8_t mode) {
  if (src.empty() || mode == NS_MASON_TEXT_TRANSFORM_NONE) return src;
  std::wstring out = src;
  if (mode == NS_MASON_TEXT_TRANSFORM_UPPERCASE) {
    for (wchar_t& ch : out) ch = static_cast<wchar_t>(std::towupper(ch));
  } else if (mode == NS_MASON_TEXT_TRANSFORM_LOWERCASE) {
    for (wchar_t& ch : out) ch = static_cast<wchar_t>(std::towlower(ch));
  } else if (mode == NS_MASON_TEXT_TRANSFORM_CAPITALIZE) {
    bool startWord = true;
    for (wchar_t& ch : out) {
      if (std::iswspace(ch)) {
        startWord = true;
      } else if (startWord) {
        ch = static_cast<wchar_t>(std::towupper(ch));
        startWord = false;
      }
    }
  }
  return out;
}

winrt::Windows::UI::Text::FontStretch mapFontStretch(uint8_t pct) {
  if (pct <= 56) return winrt::Windows::UI::Text::FontStretch::UltraCondensed;
  if (pct <= 68) return winrt::Windows::UI::Text::FontStretch::ExtraCondensed;
  if (pct <= 81) return winrt::Windows::UI::Text::FontStretch::Condensed;
  if (pct <= 93) return winrt::Windows::UI::Text::FontStretch::SemiCondensed;
  if (pct <= 106) return winrt::Windows::UI::Text::FontStretch::Normal;
  if (pct <= 118) return winrt::Windows::UI::Text::FontStretch::SemiExpanded;
  if (pct <= 137) return winrt::Windows::UI::Text::FontStretch::Expanded;
  if (pct <= 175) return winrt::Windows::UI::Text::FontStretch::ExtraExpanded;
  return winrt::Windows::UI::Text::FontStretch::UltraExpanded;
}

DWRITE_FONT_STRETCH mapDWriteFontStretch(uint8_t pct) {
  if (pct <= 56) return DWRITE_FONT_STRETCH_ULTRA_CONDENSED;
  if (pct <= 68) return DWRITE_FONT_STRETCH_EXTRA_CONDENSED;
  if (pct <= 81) return DWRITE_FONT_STRETCH_CONDENSED;
  if (pct <= 93) return DWRITE_FONT_STRETCH_SEMI_CONDENSED;
  if (pct <= 106) return DWRITE_FONT_STRETCH_NORMAL;
  if (pct <= 118) return DWRITE_FONT_STRETCH_SEMI_EXPANDED;
  if (pct <= 137) return DWRITE_FONT_STRETCH_EXPANDED;
  if (pct <= 175) return DWRITE_FONT_STRETCH_EXTRA_EXPANDED;
  return DWRITE_FONT_STRETCH_ULTRA_EXPANDED;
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

struct DecodedImagePixels {
  std::vector<uint8_t> bgra;
  uint32_t width = 0;
  uint32_t height = 0;
};

bool decodeImageWithWic(IWICImagingFactory* wic, const std::string& src, DecodedImagePixels& out) {
  if (!wic || src.empty()) return false;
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
            hr = wic->CreateDecoderFromStream(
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
    hr = wic->CreateDecoderFromFilename(
      path.c_str(), nullptr, GENERIC_READ, WICDecodeMetadataCacheOnLoad, &decoder
    );
  }

  if (FAILED(hr) || !decoder) return false;
  ComPtr<IWICBitmapFrameDecode> frame;
  if (FAILED(decoder->GetFrame(0, &frame)) || !frame) return false;

  ComPtr<IWICFormatConverter> converter;
  if (FAILED(wic->CreateFormatConverter(&converter)) || !converter) return false;
  if (FAILED(converter->Initialize(
        frame.Get(), GUID_WICPixelFormat32bppPBGRA, WICBitmapDitherTypeNone,
        nullptr, 0.0, WICBitmapPaletteTypeCustom))) {
    return false;
  }

  UINT w = 0, h = 0;
  if (FAILED(converter->GetSize(&w, &h)) || w == 0 || h == 0) return false;

  const UINT stride = w * 4u;
  out.width = w;
  out.height = h;
  out.bgra.resize(static_cast<size_t>(stride) * h);
  if (FAILED(converter->CopyPixels(nullptr, stride, static_cast<UINT>(out.bgra.size()), out.bgra.data()))) {
    out.bgra.clear();
    return false;
  }
  return true;
}

bool saveBgraToPngFile(
  IWICImagingFactory* wic,
  const std::string& utf8PngPath,
  const uint8_t* bgraData,
  uint32_t width,
  uint32_t height,
  std::string& errOut
) {
  if (!wic || !bgraData || width == 0 || height == 0) {
    errOut = "Invalid WIC factory or empty image buffer";
    return false;
  }
  std::wstring wPath = utf8ToWide(utf8PngPath);
  ComPtr<IWICStream> stream;
  HRESULT hr = wic->CreateStream(&stream);
  if (FAILED(hr) || !stream) {
    errOut = "WIC CreateStream failed";
    return false;
  }
  hr = stream->InitializeFromFilename(wPath.c_str(), GENERIC_WRITE);
  if (FAILED(hr)) {
    errOut = "Failed to open PNG output file: " + utf8PngPath;
    return false;
  }
  ComPtr<IWICBitmapEncoder> encoder;
  hr = wic->CreateEncoder(GUID_ContainerFormatPng, nullptr, &encoder);
  if (FAILED(hr) || !encoder) {
    errOut = "WIC CreateEncoder(PNG) failed";
    return false;
  }
  hr = encoder->Initialize(stream.Get(), WICBitmapEncoderNoCache);
  if (FAILED(hr)) {
    errOut = "WIC encoder Initialize failed";
    return false;
  }
  ComPtr<IWICBitmapFrameEncode> frame;
  hr = encoder->CreateNewFrame(&frame, nullptr);
  if (FAILED(hr) || !frame) {
    errOut = "WIC CreateNewFrame failed";
    return false;
  }
  hr = frame->Initialize(nullptr);
  if (FAILED(hr)) {
    errOut = "WIC frame Initialize failed";
    return false;
  }
  hr = frame->SetSize(width, height);
  if (FAILED(hr)) {
    errOut = "WIC frame SetSize failed";
    return false;
  }
  WICPixelFormatGUID fmt = GUID_WICPixelFormat32bppBGRA;
  hr = frame->SetPixelFormat(&fmt);
  if (FAILED(hr)) {
    errOut = "WIC frame SetPixelFormat failed";
    return false;
  }
  const UINT stride = width * 4u;
  hr = frame->WritePixels(height, stride, stride * height, const_cast<BYTE*>(bgraData));
  if (FAILED(hr)) {
    errOut = "WIC frame WritePixels failed";
    return false;
  }
  hr = frame->Commit();
  if (FAILED(hr)) {
    errOut = "WIC frame Commit failed";
    return false;
  }
  hr = encoder->Commit();
  if (FAILED(hr)) {
    errOut = "WIC encoder Commit failed";
    return false;
  }
  return true;
}

bool ensureWinUI3RuntimeInitialized(std::string& errOut) {
  auto& rt = runtimeSingleton();

  // WinUI 3 XAML Islands require STA on the UI thread
  HRESULT hrCom = CoInitializeEx(nullptr, COINIT_APARTMENTTHREADED);
  if (FAILED(hrCom) && hrCom != RPC_E_CHANGED_MODE) {
    errOut = "CoInitializeEx(STA) failed";
    return false;
  }

  if (!rt.wicFactory) {
    CoCreateInstance(
      CLSID_WICImagingFactory, nullptr, CLSCTX_INPROC_SERVER,
      IID_PPV_ARGS(&rt.wicFactory)
    );
  }
  if (!rt.dwriteFactory) {
    DWriteCreateFactory(
      DWRITE_FACTORY_TYPE_SHARED,
      __uuidof(IDWriteFactory),
      reinterpret_cast<IUnknown**>(rt.dwriteFactory.GetAddressOf())
    );
  }

  if (!rt.bootstrapped) {
    // Locate self-contained WindowsAppSDK runtime sibling folder next to ns_windows_host.node
    HMODULE hMod = nullptr;
    GetModuleHandleExW(
      GET_MODULE_HANDLE_EX_FLAG_FROM_ADDRESS | GET_MODULE_HANDLE_EX_FLAG_UNCHANGED_REFCOUNT,
      reinterpret_cast<LPCWSTR>(&ensureWinUI3RuntimeInitialized),
      &hMod
    );
    wchar_t modPath[MAX_PATH] = {};
    GetModuleFileNameW(hMod, modPath, MAX_PATH);
    std::wstring dir(modPath);
    size_t slash = dir.find_last_of(L"\\/");
    if (slash != std::wstring::npos) {
      dir = dir.substr(0, slash + 1);
    }
    std::wstring rtDir = dir + L"winappsdk\\";
    std::wstring manifestPath = rtDir + L"ns_winappsdk.manifest";

    if (GetFileAttributesW(manifestPath.c_str()) == INVALID_FILE_ATTRIBUTES) {
      errOut = "Missing self-contained WinUI 3 runtime manifest at " + wideToUtf8(manifestPath) +
               ". Run: node scripts/build-windows-host.mjs";
      return false;
    }

    SetEnvironmentVariableW(L"MICROSOFT_WINDOWSAPPRUNTIME_BASE_DIRECTORY", rtDir.c_str());
    SetDllDirectoryW(rtDir.c_str());

    ACTCTXW actCtx{};
    actCtx.cbSize = sizeof(actCtx);
    actCtx.dwFlags = ACTCTX_FLAG_ASSEMBLY_DIRECTORY_VALID;
    actCtx.lpSource = manifestPath.c_str();
    actCtx.lpAssemblyDirectory = rtDir.c_str();
    rt.actCtx = CreateActCtxW(&actCtx);
    if (rt.actCtx == INVALID_HANDLE_VALUE) {
      errOut = "CreateActCtxW failed for WinUI 3 SxS manifest (err=" + std::to_string(GetLastError()) + ")";
      return false;
    }
    if (!ActivateActCtx(rt.actCtx, &rt.actCtxCookie)) {
      errOut = "ActivateActCtx failed for WinUI 3 SxS manifest (err=" + std::to_string(GetLastError()) + ")";
      return false;
    }

    std::wstring rtDllPath = rtDir + L"Microsoft.WindowsAppRuntime.dll";
    rt.winAppRuntimeDll = LoadLibraryW(rtDllPath.c_str());
    if (!rt.winAppRuntimeDll) {
      errOut = "Failed to load Microsoft.WindowsAppRuntime.dll (err=" + std::to_string(GetLastError()) + ")";
      return false;
    }
    rt.bootstrapped = true;
  }

  try {
    if (!rt.dqController) {
      rt.dqController = mud::DispatcherQueueController::CreateOnCurrentThread();
    }
    if (!rt.xamlApp) {
      rt.xamlApp = winrt::make_self<NsWinUIIslandApp>();
    }
    if (!rt.xamlManager) {
      rt.xamlManager = muxh::WindowsXamlManager::InitializeForCurrentThread();
      // Merge WinUI 3 Fluent 2 control styles & templates into Application.Resources
      muxc::XamlControlsResources xamlResources;
      rt.xamlApp->Resources().MergedDictionaries().Append(xamlResources);
    }
  } catch (winrt::hresult_error const& e) {
    errOut = "WinUI 3 WindowsXamlManager initialization failed: " + hstringToUtf8(e.message());
    return false;
  }

  return true;
}

/* ============================================================================
 * Per-Node Real WinUI 3 Control Record
 * ============================================================================ */

struct WinUIViewRecord {
  uint32_t nodeId = 0;
  uint8_t widgetOpcode = WOP_VIEW;
  NodeKind kind = NodeKind::Container;
  bool isAdopted = false;
  bool isDynamicPlugin = false;
  bool a11yApplied = false;
  bool suppressEvents = false;
  bool multiline = false;
  bool secure = false;
  bool editable = true;
  bool tapEnabled = false;
  bool pointerEventsNone = false;
  bool hasBgColor = false;
  bool hasGradient = false;
  bool hasTextColor = false;
  bool hasBorder = false;
  bool hasCornerRadius = false;
  bool hasBoxShadow = false;
  bool hasCssTransform = false;
  bool checked = false;
  bool busy = false;
  bool showScrollIndicator = true;

  // Real WinUI 3 XAML elements
  mux::FrameworkElement attachElement{ nullptr };   // Element added to parent Canvas
  mux::FrameworkElement primaryElement{ nullptr };  // Semantic WinUI 3 control (get_class_name)
  muxc::Border boxBorder{ nullptr };                // Border for container/text/image visuals
  muxc::Canvas childCanvas{ nullptr };              // Child host Canvas for containers & ScrollViewer
  muxm::CompositeTransform compositeTransform{ nullptr };
  muxm::ThemeShadow themeShadow{ nullptr };

  // Dynamic widget plugin reference (when kind == NodeKind::Dynamic)
  std::shared_ptr<NsDesktopWidgetPlugin> plugin;
  NsNativeViewHandle pluginHandle = 0;

  // Parent attachment tracking
  uint32_t attachedParentId = UINT32_MAX;

  // Visual / widget state
  uint32_t bgColor = 0u;
  uint32_t textColor = 0u;
  uint32_t borderColor = 0u;
  float borderWidth = 0.0f;
  float cornerRadius = 0.0f;
  float cornerRadii[4] = { 0.0f, 0.0f, 0.0f, 0.0f };
  uint8_t cornerRadiusIsPct[4] = { 0, 0, 0, 0 };
  float opacity = 1.0f;
  uint8_t visibility = 0; // 0=visible, 1=hidden, 2=collapsed
  int32_t zIndex = 0;

  // Transform state (host OP_HOST_SET_TRANSFORM + CSS transform)
  float scaleX = 1.0f;
  float scaleY = 1.0f;
  float rotateDeg = 0.0f;
  float skewXDeg = 0.0f;
  float skewYDeg = 0.0f;
  float cssTx = 0.0f;
  float cssTy = 0.0f;
  float originX = 0.5f;
  float originY = 0.5f;

  // Text / typography state
  std::string text;
  std::string hint;
  std::string fontFamily;
  float fontSize = 14.0f;
  int fontWeight = 400;
  uint8_t fontStyle = NS_MASON_FONT_STYLE_NORMAL;
  uint8_t fontStretch = 100;
  int textAlign = 0;       // 0=left, 1=center, 2=right, 3=justify
  int verticalAlign = 1;   // 0=top, 1=center, 2=bottom
  bool textWrap = false;
  int maxLines = 0;
  float lineHeight = 0.0f;
  bool lineHeightIsPx = false;
  float letterSpacing = 0.0f;
  uint8_t textDecorations = NS_MASON_TEXT_DECO_NONE;
  uint8_t textTransform = NS_MASON_TEXT_TRANSFORM_NONE;
  uint8_t textOverflow = NS_MASON_TEXT_OVERFLOW_CLIP;
  uint8_t whiteSpace = NS_MASON_WHITE_SPACE_NORMAL;
  uint8_t direction = NS_MASON_DIR_LTR;
  int maxLength = 0;

  // Slider / Progress / Switch
  float minValue = 0.0f;
  float maxValue = 100.0f;
  float value = 0.0f;
  float step = 0.0f;

  // ScrollViewer
  int scrollOrientation = 0; // 0=vertical, 1=horizontal
  float scrollX = 0.0f;
  float scrollY = 0.0f;
  float viewportWidth = 0.0f;
  float viewportHeight = 0.0f;
  float contentWidth = 0.0f;
  float contentHeight = 0.0f;

  // Image
  std::string imageSrc;
  int imageStretch = 0;
  float imageNaturalW = 0.0f;
  float imageNaturalH = 0.0f;

  // Last applied frame (DIPs)
  float frameW = 0.0f;
  float frameH = 0.0f;

  // Event tokens for clean teardown
  winrt::event_token clickToken{};
  winrt::event_token toggledToken{};
  winrt::event_token valueChangedToken{};
  winrt::event_token textChangedToken{};
  winrt::event_token passwordChangedToken{};
  winrt::event_token gotFocusToken{};
  winrt::event_token lostFocusToken{};
  winrt::event_token viewChangedToken{};
  winrt::event_token pointerReleasedToken{};
};

/* ============================================================================
 * Real WinUI 3 (`Microsoft.UI.Xaml`) Platform View Backend
 * ============================================================================ */

class NsWinUIPlatformBackend final : public NsPlatformViewBackend {
public:
  explicit NsWinUIPlatformBackend(NsDesktopEngine* engine) : engine_(engine) {}

  ~NsWinUIPlatformBackend() override {
    destroyWindow();
  }

  // --------------------------------------------------------------------------
  // Window Lifecycle
  // --------------------------------------------------------------------------

  bool createWindow(const NsWindowCreateOptions& opts, std::string& errOut) override {
    if (!ensureWinUI3RuntimeInitialized(errOut)) {
      return false;
    }

    auto& rt = runtimeSingleton();
    if (!rt.classRegistered) {
      WNDCLASSEXW wc{};
      wc.cbSize = sizeof(wc);
      wc.style = CS_HREDRAW | CS_VREDRAW;
      wc.lpfnWndProc = &NsWinUIPlatformBackend::hostWndProc;
      wc.hInstance = GetModuleHandleW(nullptr);
      wc.hCursor = LoadCursorW(nullptr, IDC_ARROW);
      wc.lpszClassName = kHostWindowClass;
      RegisterClassExW(&wc);
      rt.classRegistered = true;
    }

    minWidth_ = std::max(240, opts.minWidth);
    minHeight_ = std::max(180, opts.minHeight);
    darkMode_ = opts.darkMode;
    hidden_ = opts.hidden;
    windowBgColor_ = opts.backgroundColor;

    // Query system DPI
    UINT sysDpi = GetDpiForSystem();
    dpiScale_ = sysDpi > 0 ? static_cast<float>(sysDpi) / 96.0f : 1.0f;

    clientWidthDip_ = static_cast<float>(std::max(160, opts.width));
    clientHeightDip_ = static_cast<float>(std::max(120, opts.height));

    DWORD style = WS_OVERLAPPEDWINDOW | WS_CLIPCHILDREN;
    DWORD exStyle = hidden_ ? (WS_EX_TOOLWINDOW | WS_EX_NOACTIVATE) : WS_EX_APPWINDOW;

    RECT wr{
      0,
      0,
      static_cast<LONG>(std::round(clientWidthDip_ * dpiScale_)),
      static_cast<LONG>(std::round(clientHeightDip_ * dpiScale_))
    };
    AdjustWindowRectExForDpi(&wr, style, FALSE, exStyle, sysDpi > 0 ? sysDpi : 96u);

    int posX = hidden_ ? -32000 : CW_USEDEFAULT;
    int posY = hidden_ ? -32000 : CW_USEDEFAULT;

    std::wstring wTitle = utf8ToWide(opts.title);
    hwnd_ = CreateWindowExW(
      exStyle,
      kHostWindowClass,
      wTitle.c_str(),
      style,
      posX,
      posY,
      wr.right - wr.left,
      wr.bottom - wr.top,
      nullptr,
      nullptr,
      GetModuleHandleW(nullptr),
      this
    );
    if (!hwnd_) {
      errOut = "CreateWindowExW failed for WinUI 3 host window (err=" + std::to_string(GetLastError()) + ")";
      return false;
    }

    UINT winDpi = GetDpiForWindow(hwnd_);
    if (winDpi > 0) {
      dpiScale_ = static_cast<float>(winDpi) / 96.0f;
    }

    applyWindowTitlebarTheme();

    if (hidden_) {
      BOOL cloak = TRUE;
      DwmSetWindowAttribute(hwnd_, DWMWA_CLOAK, &cloak, sizeof(cloak));
    }

    try {
      xamlSource_ = muxh::DesktopWindowXamlSource();
      auto windowId = winrt::Microsoft::UI::GetWindowIdFromWindow(hwnd_);
      xamlSource_.Initialize(windowId);

      RECT clientRc{};
      GetClientRect(hwnd_, &clientRc);
      int cw = std::max(1, static_cast<int>(clientRc.right - clientRc.left));
      int ch = std::max(1, static_cast<int>(clientRc.bottom - clientRc.top));
      clientWidthDip_ = static_cast<float>(cw) / dpiScale_;
      clientHeightDip_ = static_cast<float>(ch) / dpiScale_;
      xamlSource_.SiteBridge().MoveAndResize({ 0, 0, cw, ch });

      rootHostCanvas_ = muxc::Canvas();
      rootHostCanvas_.Width(clientWidthDip_);
      rootHostCanvas_.Height(clientHeightDip_);
      rootHostCanvas_.RequestedTheme(darkMode_ ? mux::ElementTheme::Dark : mux::ElementTheme::Light);
      rootHostCanvas_.Background(makeSolidBrush(effectiveWindowBgColor()));
      xamlSource_.Content(rootHostCanvas_);
    } catch (winrt::hresult_error const& e) {
      errOut = "WinUI 3 DesktopWindowXamlSource initialization failed: " + hstringToUtf8(e.message());
      DestroyWindow(hwnd_);
      hwnd_ = nullptr;
      return false;
    }

    // Show window (cloaked & off-screen if hidden so DirectComposition still renders screenshots!)
    ShowWindow(hwnd_, hidden_ ? SW_SHOWNOACTIVATE : SW_SHOW);
    UpdateWindow(hwnd_);
    open_ = true;

    // Pump initial XAML island startup messages
    pumpEvents();
    return true;
  }

  void destroyWindow() override {
    open_ = false;
    setAnimationTickActive(false);

    try {
      if (animTimer_) {
        animTimer_.Stop();
        if (animTimerToken_.value) {
          animTimer_.Tick(animTimerToken_);
          animTimerToken_ = {};
        }
        animTimer_ = nullptr;
      }
    } catch (...) {
      animTimer_ = nullptr;
    }

    // Hide host window first so TSF / InputFocus detaches cleanly from TextBox/ListView
    if (hwnd_ && IsWindow(hwnd_)) {
      ShowWindow(hwnd_, SW_HIDE);
    }

    // Tear down all native views cleanly before closing DesktopWindowXamlSource
    std::vector<uint32_t> ids;
    ids.reserve(views_.size());
    for (const auto& kv : views_) ids.push_back(kv.first);
    for (uint32_t id : ids) {
      destroyNativeView(id);
    }
    views_.clear();

    try {
      if (xamlSource_) {
        xamlSource_.Content(nullptr);
      }
      if (rootHostCanvas_) {
        rootHostCanvas_.Children().Clear();
        rootHostCanvas_ = nullptr;
      }
    } catch (...) {
      rootHostCanvas_ = nullptr;
    }

    // Pump messages so WinUI 3 finishes unloading TextBox / ContentIsland before Close()
    {
      MSG msg{};
      int guard = 0;
      while (guard++ < 64 && PeekMessageW(&msg, nullptr, 0, 0, PM_REMOVE)) {
        TranslateMessage(&msg);
        DispatchMessageW(&msg);
      }
    }

    try {
      if (xamlSource_) {
        xamlSource_.Close();
        xamlSource_ = nullptr;
      }
    } catch (...) {
      xamlSource_ = nullptr;
    }

    {
      MSG msg{};
      int guard = 0;
      while (guard++ < 64 && PeekMessageW(&msg, nullptr, 0, 0, PM_REMOVE)) {
        TranslateMessage(&msg);
        DispatchMessageW(&msg);
      }
    }

    if (hwnd_ && IsWindow(hwnd_)) {
      HWND h = hwnd_;
      hwnd_ = nullptr;
      SetWindowLongPtrW(h, GWLP_USERDATA, 0);
      DestroyWindow(h);
    }
    hwnd_ = nullptr;

    // Drain any queued WM_DESTROY / XAML / CoreMessaging teardown messages before process exit
    for (int pass = 0; pass < 3; ++pass) {
      MSG msg{};
      int drainGuard = 0;
      while (drainGuard++ < 64 && PeekMessageW(&msg, nullptr, 0, 0, PM_REMOVE)) {
        TranslateMessage(&msg);
        DispatchMessageW(&msg);
      }
      if (pass < 2) Sleep(10);
    }
  }

  bool isOpen() const override {
    return open_ && hwnd_ != nullptr && IsWindow(hwnd_);
  }

  void setTitle(const std::string& title) override {
    if (hwnd_ && IsWindow(hwnd_)) {
      std::wstring w = utf8ToWide(title);
      SetWindowTextW(hwnd_, w.c_str());
    }
  }

  void setDarkMode(bool dark) override {
    darkMode_ = dark;
    applyWindowTitlebarTheme();
    try {
      if (rootHostCanvas_) {
        rootHostCanvas_.RequestedTheme(dark ? mux::ElementTheme::Dark : mux::ElementTheme::Light);
        if ((windowBgColor_ & 0xffu) == 0u) {
          rootHostCanvas_.Background(makeSolidBrush(effectiveWindowBgColor()));
        }
      }
      for (auto& kv : views_) {
        auto& rec = *kv.second;
        if (rec.attachElement) {
          rec.attachElement.RequestedTheme(dark ? mux::ElementTheme::Dark : mux::ElementTheme::Light);
        }
        if (rec.kind == NodeKind::Text && !rec.hasTextColor) {
          if (auto tb = rec.primaryElement.try_as<muxc::TextBlock>()) {
            tb.Foreground(makeSolidBrush(defaultTextColor()));
          }
        }
        if (rec.kind == NodeKind::Input) {
          applyDefaultInputChrome(rec);
        }
        if (rec.isDynamicPlugin && rec.plugin) {
          rec.plugin->onDarkModeChanged(rec.nodeId, rec.pluginHandle, dark);
        }
      }
    } catch (...) {}
  }

  void resize(int width, int height) override {
    int w = std::max(minWidth_, width);
    int h = std::max(minHeight_, height);
    clientWidthDip_ = static_cast<float>(w);
    clientHeightDip_ = static_cast<float>(h);
    if (hwnd_ && IsWindow(hwnd_)) {
      DWORD style = static_cast<DWORD>(GetWindowLongPtrW(hwnd_, GWL_STYLE));
      DWORD exStyle = static_cast<DWORD>(GetWindowLongPtrW(hwnd_, GWL_EXSTYLE));
      UINT dpi = GetDpiForWindow(hwnd_);
      RECT wr{
        0,
        0,
        static_cast<LONG>(std::round(clientWidthDip_ * dpiScale_)),
        static_cast<LONG>(std::round(clientHeightDip_ * dpiScale_))
      };
      AdjustWindowRectExForDpi(&wr, style, FALSE, exStyle, dpi > 0 ? dpi : 96u);
      SetWindowPos(
        hwnd_, nullptr, 0, 0,
        wr.right - wr.left, wr.bottom - wr.top,
        SWP_NOMOVE | SWP_NOZORDER | SWP_NOACTIVATE
      );
      syncSiteBridgeSize();
    }
  }

  bool pumpEvents() override {
    if (!open_) return false;
    MSG msg{};
    int guard = 0;
    while (guard++ < 256 && PeekMessageW(&msg, nullptr, 0, 0, PM_REMOVE)) {
      if (msg.message == WM_QUIT) {
        open_ = false;
        break;
      }
      TranslateMessage(&msg);
      DispatchMessageW(&msg);
    }
    if (animTickActive_ && engine_) {
      engine_->tickAnimations();
    }
    return isOpen();
  }

  float getDpiScale() const override { return dpiScale_; }
  std::string getDisplayBackend() const override { return "winui3-xaml"; }
  float getWidth() const override { return clientWidthDip_; }
  float getHeight() const override { return clientHeightDip_; }

  bool captureScreenshot(const std::string& pngPath, std::string& errOut) override {
    if (!hwnd_ || !IsWindow(hwnd_)) {
      errOut = "Cannot capture screenshot: WinUI 3 host window is closed";
      return false;
    }

    auto& rt = runtimeSingleton();
    if (!rt.wicFactory) {
      errOut = "WIC factory unavailable";
      return false;
    }

    // Flush XAML layout & pump a couple frames so DirectComposition commits all visuals
    try {
      if (rootHostCanvas_) {
        rootHostCanvas_.UpdateLayout();
      }
    } catch (...) {}

    bool temporarilyUncloaked = false;
    if (hidden_) {
      // Uncloak offscreen (-32000, -32000) briefly so DWM renders full DComp content for PrintWindow
      BOOL cloak = FALSE;
      DwmSetWindowAttribute(hwnd_, DWMWA_CLOAK, &cloak, sizeof(cloak));
      temporarilyUncloaked = true;
    }

    for (int i = 0; i < 6; ++i) {
      pumpEvents();
      Sleep(8);
    }

    RECT rc{};
    GetClientRect(hwnd_, &rc);
    int w = std::max(1, static_cast<int>(rc.right - rc.left));
    int h = std::max(1, static_cast<int>(rc.bottom - rc.top));

    HDC wdc = GetDC(hwnd_);
    HDC mdc = CreateCompatibleDC(wdc);
    BITMAPINFO bmi{};
    bmi.bmiHeader.biSize = sizeof(BITMAPINFOHEADER);
    bmi.bmiHeader.biWidth = w;
    bmi.bmiHeader.biHeight = -h; // top-down
    bmi.bmiHeader.biPlanes = 1;
    bmi.bmiHeader.biBitCount = 32;
    bmi.bmiHeader.biCompression = BI_RGB;

    uint8_t* bits = nullptr;
    HBITMAP hBmp = CreateDIBSection(mdc, &bmi, DIB_RGB_COLORS, reinterpret_cast<void**>(&bits), nullptr, 0);
    bool ok = false;
    if (hBmp && bits) {
      HGDIOBJ old = SelectObject(mdc, hBmp);
      NsColorRgba bg(effectiveWindowBgColor());
      uint32_t bgBgra = (0xffu << 24) | (static_cast<uint32_t>(bg.r()) << 16) |
                        (static_cast<uint32_t>(bg.g()) << 8) | static_cast<uint32_t>(bg.b());
      auto* px = reinterpret_cast<uint32_t*>(bits);
      const size_t totalPx = static_cast<size_t>(w) * h;
      for (int attempt = 0; attempt < 16; ++attempt) {
        std::fill(px, px + totalPx, bgBgra);
        PrintWindow(hwnd_, mdc, PW_RENDERFULLCONTENT | PW_CLIENTONLY);

        // Check if DComp has committed real XAML pixels (not uniform uninitialized white/solid)
        uint32_t firstRgb = px[0] & 0x00ffffffu;
        bool hasContent = false;
        const size_t step = std::max<size_t>(1, totalPx / 2048);
        for (size_t i = 0; i < totalPx; i += step) {
          if ((px[i] & 0x00ffffffu) != firstRgb) {
            hasContent = true;
            break;
          }
        }
        if (hasContent || attempt == 15) {
          break;
        }
        pumpEvents();
        Sleep(20);
      }

      // Force opaque alpha channel in captured PNG
      for (size_t i = 0; i < totalPx; ++i) {
        px[i] |= 0xff000000u;
      }

      ok = saveBgraToPngFile(rt.wicFactory.Get(), pngPath, bits, static_cast<uint32_t>(w), static_cast<uint32_t>(h), errOut);
      SelectObject(mdc, old);
      DeleteObject(hBmp);
    } else {
      errOut = "CreateDIBSection failed during WinUI 3 screenshot capture";
    }
    DeleteDC(mdc);
    ReleaseDC(hwnd_, wdc);

    if (temporarilyUncloaked) {
      BOOL cloak = TRUE;
      DwmSetWindowAttribute(hwnd_, DWMWA_CLOAK, &cloak, sizeof(cloak));
    }

    return ok;
  }

  void setAnimationTickActive(bool active) override {
    if (animTickActive_ == active) return;
    animTickActive_ = active;

    try {
      if (active) {
        // Real WinUI 3 CompositionTarget::Rendering (vsync) + DispatcherQueueTimer (for hidden/offscreen)
        if (!renderingToken_.value) {
          renderingToken_ = muxm::CompositionTarget::Rendering(
            [this](winrt::Windows::Foundation::IInspectable const&, winrt::Windows::Foundation::IInspectable const&) {
              if (animTickActive_ && engine_) {
                engine_->tickAnimations();
              }
            }
          );
        }
        auto& rt = runtimeSingleton();
        if (!animTimer_ && rt.dqController) {
          animTimer_ = rt.dqController.DispatcherQueue().CreateTimer();
          animTimer_.Interval(std::chrono::milliseconds(8));
          animTimer_.IsRepeating(true);
          animTimerToken_ = animTimer_.Tick(
            [this](mud::DispatcherQueueTimer const&, winrt::Windows::Foundation::IInspectable const&) {
              if (animTickActive_ && engine_) {
                engine_->tickAnimations();
              }
            }
          );
        }
        if (animTimer_) animTimer_.Start();
      } else {
        if (renderingToken_.value) {
          muxm::CompositionTarget::Rendering(renderingToken_);
          renderingToken_ = {};
        }
        if (animTimer_) {
          animTimer_.Stop();
        }
      }
    } catch (...) {}
  }

  NsDialogResult showDialog(const NsDialogOptions& opts) override {
    if (hidden_ || !rootHostCanvas_ || !rootHostCanvas_.XamlRoot()) {
      return NsDialogResult{ true, false, "winui3-contentdialog" };
    }

    bool confirmed = true;
    bool shown = false;
    try {
      muxc::ContentDialog dlg;
      dlg.XamlRoot(rootHostCanvas_.XamlRoot());
      dlg.RequestedTheme(darkMode_ ? mux::ElementTheme::Dark : mux::ElementTheme::Light);
      dlg.Title(winrt::box_value(utf8ToHstring(opts.title.empty() ? "NativeScript" : opts.title)));
      dlg.Content(winrt::box_value(utf8ToHstring(opts.message)));
      dlg.PrimaryButtonText(utf8ToHstring(opts.okButtonText.empty() ? "OK" : opts.okButtonText));
      if (opts.kind == "confirm") {
        dlg.CloseButtonText(utf8ToHstring(opts.cancelButtonText.empty() ? "Cancel" : opts.cancelButtonText));
      }
      dlg.DefaultButton(muxc::ContentDialogButton::Primary);

      auto op = dlg.ShowAsync();
      shown = true;
      while (op.Status() == winrt::Windows::Foundation::AsyncStatus::Started && isOpen()) {
        MSG msg{};
        if (PeekMessageW(&msg, nullptr, 0, 0, PM_REMOVE)) {
          TranslateMessage(&msg);
          DispatchMessageW(&msg);
        } else {
          Sleep(8);
        }
      }
      if (op.Status() == winrt::Windows::Foundation::AsyncStatus::Completed) {
        confirmed = (op.GetResults() == muxc::ContentDialogResult::Primary);
      }
    } catch (...) {
      return NsDialogResult{ true, false, "winui3-contentdialog" };
    }

    return NsDialogResult{ confirmed, shown, "winui3-contentdialog" };
  }

  bool applyNodeA11y(uint32_t nodeId, const NsNodeA11y& a11y) override {
    auto* rec = findRecord(nodeId);
    if (!rec || !rec->primaryElement) return false;

    try {
      mux::DependencyObject target = rec->primaryElement;
      if (!a11y.label.empty()) {
        muxa::AutomationProperties::SetName(target, utf8ToHstring(a11y.label));
      }
      if (!a11y.hint.empty()) {
        muxa::AutomationProperties::SetHelpText(target, utf8ToHstring(a11y.hint));
      }
      if (!a11y.value.empty()) {
        muxa::AutomationProperties::SetFullDescription(target, utf8ToHstring(a11y.value));
      }
      if (!a11y.identifier.empty()) {
        muxa::AutomationProperties::SetAutomationId(target, utf8ToHstring(a11y.identifier));
      }

      muxap::AutomationLiveSetting live = muxap::AutomationLiveSetting::Off;
      if (a11y.liveRegion == A11Y_LIVE_POLITE) live = muxap::AutomationLiveSetting::Polite;
      else if (a11y.liveRegion == A11Y_LIVE_ASSERTIVE) live = muxap::AutomationLiveSetting::Assertive;
      muxa::AutomationProperties::SetLiveSetting(target, live);

      muxap::AutomationHeadingLevel heading = a11y.heading
        ? muxap::AutomationHeadingLevel::Level1
        : muxap::AutomationHeadingLevel::None;
      muxa::AutomationProperties::SetHeadingLevel(target, heading);

      muxap::AccessibilityView view = (a11y.hidden || !a11y.enabled)
        ? muxap::AccessibilityView::Raw
        : muxap::AccessibilityView::Control;
      muxa::AutomationProperties::SetAccessibilityView(target, view);

      rec->a11yApplied = true;
      return true;
    } catch (...) {
      return false;
    }
  }

  bool hasNativeA11yApplied(uint32_t nodeId) const override {
    auto it = views_.find(nodeId);
    return it != views_.end() && it->second->a11yApplied;
  }

  // --------------------------------------------------------------------------
  // Real WinUI 3 Platform View Lifecycle
  // --------------------------------------------------------------------------

  bool createNativeView(uint32_t nodeId, uint8_t widgetOpcode, uint32_t /*flags*/) override {
    if (views_.find(nodeId) != views_.end()) return true;
    if (!rootHostCanvas_) return false;

    auto rec = std::make_unique<WinUIViewRecord>();
    rec->nodeId = nodeId;
    rec->widgetOpcode = widgetOpcode;
    rec->kind = nodeKindForOpcode(widgetOpcode);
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
    } catch (...) {
      return false;
    }

    views_[nodeId] = std::move(rec);
    return true;
  }

  bool createDynamicNativeView(
    uint32_t nodeId,
    const std::shared_ptr<NsDesktopWidgetPlugin>& plugin,
    uint32_t createFlags
  ) override {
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
    } catch (...) {
      plugin->destroyView(nodeId, rawHandle);
      return false;
    }
  }

  bool adoptNativeView(uint32_t nodeId, NsNativeViewHandle platformHandle) override {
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
    } catch (...) {
      return false;
    }
  }

  NsNativeViewHandle getNativeParentHandle(uint32_t parentNodeId) const override {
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

  void destroyNativeView(uint32_t nodeId) override {
    auto it = views_.find(nodeId);
    if (it == views_.end()) return;
    auto rec = std::move(it->second);
    views_.erase(it);

    if (focusedNodeId_ == nodeId) focusedNodeId_ = 0;

    try {
      revokeControlEvents(*rec);
      detachElementFromCurrentParent(*rec);

      if (rec->childCanvas) {
        rec->childCanvas.Children().Clear();
      }
      if (rec->boxBorder) {
        rec->boxBorder.Child(nullptr);
      }
      if (rec->isDynamicPlugin && rec->plugin && rec->pluginHandle != 0) {
        rec->plugin->destroyView(nodeId, rec->pluginHandle);
      }
    } catch (...) {}
  }

  void attachChild(uint32_t parentId, uint32_t childId, int32_t index) override {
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
    } catch (...) {}
  }

  void detachChild(uint32_t parentId, uint32_t childId) override {
    auto* child = findRecord(childId);
    if (!child || !child->attachElement) return;
    if (child->attachedParentId == parentId || child->attachedParentId != UINT32_MAX) {
      detachElementFromCurrentParent(*child);
    }
  }

  void applyFrame(
    uint32_t nodeId,
    float x,
    float y,
    float w,
    float h,
    bool clipped
  ) override {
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

      if (rec->isDynamicPlugin && rec->plugin) {
        rec->plugin->onFrameApplied(nodeId, rec->pluginHandle, fw, fh);
      }
    } catch (...) {}
  }

  // --------------------------------------------------------------------------
  // Real WinUI 3 Property Setters
  // --------------------------------------------------------------------------

  void setHostProp(
    uint32_t nodeId,
    uint8_t opcode,
    uint16_t propId,
    uint32_t arg0,
    uint32_t arg1,
    const uint8_t* /*slabData*/,
    uint32_t /*slabLen*/
  ) override {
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
          rec->opacity = clamp01(bitsToFloat(arg0));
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
          float v = bitsToFloat(arg0);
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
    } catch (...) {}
  }

  void setWidgetProp(
    uint32_t nodeId,
    uint8_t opcode,
    uint16_t propId,
    uint32_t arg0,
    uint32_t arg1
  ) override {
    auto* rec = findRecord(nodeId);
    if (!rec || !rec->attachElement) return;

    try {
      // View properties (border, corner radius, tap enabled)
      if (opcode == WOP_VIEW || opcode == WOP_STD_CONTENT || opcode == WOP_STD_STACK ||
          opcode == WOP_STD_GRID || opcode == WOP_STD_FLEX || opcode == WOP_STD_DOCK ||
          opcode == WOP_STD_WRAP || opcode == WOP_STD_ABSOLUTE || opcode == WOP_STD_VIEW_HOST) {
        if (propId == VP_CORNER_RADIUS) {
          float r = std::max(0.0f, bitsToFloat(arg0));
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
          rec->borderWidth = std::max(0.0f, bitsToFloat(arg0));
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
              float sz = std::max(6.0f, bitsToFloat(arg0));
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
              rec->value = bitsToFloat(arg0);
              rec->suppressEvents = true;
              sl.Value(static_cast<double>(rec->value));
              rec->suppressEvents = false;
              return;
            case SLP_MIN_VALUE:
              rec->minValue = bitsToFloat(arg0);
              sl.Minimum(static_cast<double>(rec->minValue));
              return;
            case SLP_MAX_VALUE:
              rec->maxValue = bitsToFloat(arg0);
              sl.Maximum(static_cast<double>(rec->maxValue));
              return;
            case SLP_ACCENT_COLOR:
              if ((arg0 & 0xffu) != 0u) sl.Foreground(makeSolidBrush(arg0));
              return;
            case SLP_STEP:
              rec->step = std::max(0.0f, bitsToFloat(arg0));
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
              rec->value = bitsToFloat(arg0);
              pb.Value(static_cast<double>(rec->value));
              return;
            case PRP_MAX_VALUE:
              rec->maxValue = std::max(0.001f, bitsToFloat(arg0));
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
              rec->scrollX = std::max(0.0f, bitsToFloat(arg0));
              sv.ChangeView(static_cast<double>(rec->scrollX), nullptr, nullptr, true);
              return;
            case SCP_SCROLL_Y:
              rec->scrollY = std::max(0.0f, bitsToFloat(arg0));
              sv.ChangeView(nullptr, static_cast<double>(rec->scrollY), nullptr, true);
              return;
            case SCP_SCROLL_TO:
              rec->scrollX = std::max(0.0f, bitsToFloat(arg0));
              rec->scrollY = std::max(0.0f, bitsToFloat(arg1));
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
              rec->contentWidth = std::max(rec->viewportWidth, bitsToFloat(arg0));
              rec->contentHeight = std::max(rec->viewportHeight, bitsToFloat(arg1));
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
    } catch (...) {}
  }

  void setWidgetStringProp(
    uint32_t nodeId,
    uint8_t opcode,
    uint16_t propId,
    const std::string& value
  ) override {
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
          std::wstring transformed = applyTextTransformW(utf8ToWide(value), rec->textTransform);
          tb.Text(winrt::hstring(transformed));
        }
        return;
      }

      if (rec->kind == NodeKind::Button && propId == TP_TEXT) {
        rec->text = value;
        if (auto btn = rec->primaryElement.try_as<muxc::Button>()) {
          std::wstring transformed = applyTextTransformW(utf8ToWide(value), rec->textTransform);
          btn.Content(winrt::box_value(winrt::hstring(transformed)));
        }
        return;
      }

      if (rec->kind == NodeKind::Input) {
        if (propId == TP_TEXT) {
          rec->text = value;
          rec->suppressEvents = true;
          if (auto tb = rec->primaryElement.try_as<muxc::TextBox>()) {
            tb.Text(utf8ToHstring(value));
          } else if (auto pb = rec->primaryElement.try_as<muxc::PasswordBox>()) {
            pb.Password(utf8ToHstring(value));
          }
          rec->suppressEvents = false;
          return;
        }
        if (propId == IP_HINT || propId == 2) {
          rec->hint = value;
          if (auto tb = rec->primaryElement.try_as<muxc::TextBox>()) {
            tb.PlaceholderText(utf8ToHstring(value));
          } else if (auto pb = rec->primaryElement.try_as<muxc::PasswordBox>()) {
            pb.PlaceholderText(utf8ToHstring(value));
          }
          return;
        }
      }

      if (rec->kind == NodeKind::Image && propId == IMP_SRC) {
        rec->imageSrc = value;
        loadImageSource(*rec, value);
        return;
      }
    } catch (...) {}
  }

  void applyCssVisualStyle(uint32_t nodeId, const ns_visual_style_t& vis) override {
    auto* rec = findRecord(nodeId);
    if (!rec || !rec->attachElement) return;

    const uint32_t vf = vis.visual_flags;

    try {
      // 1. Background color or LinearGradientBrush
      if ((vf & NS_MASON_VISUAL_HAS_GRADIENT) != 0u && vis.gradient_count > 0) {
        const auto& g = vis.gradients[0];
        if (g.stop_count >= 2) {
          muxm::LinearGradientBrush lgb;
          // CSS angle: 0deg = bottom->top, 90deg = left->right, 180deg = top->bottom
          float rad = (g.angle_deg - 90.0f) * (kPi / 180.0f);
          float dx = std::cos(rad) * 0.5f;
          float dy = std::sin(rad) * 0.5f;
          lgb.StartPoint({ 0.5f - dx, 0.5f - dy });
          lgb.EndPoint({ 0.5f + dx, 0.5f + dy });

          auto stops = lgb.GradientStops();
          for (uint8_t i = 0; i < g.stop_count; ++i) {
            const auto& st = g.stops[i];
            muxm::GradientStop gs;
            gs.Color(rgbaToWinColor(st.color_rgba));
            double pos = st.has_position
              ? static_cast<double>(clamp01(st.position))
              : static_cast<double>(i) / static_cast<double>(std::max<uint8_t>(1, g.stop_count - 1));
            gs.Offset(pos);
            stops.Append(gs);
          }
          rec->hasGradient = true;
          rec->hasBgColor = false;
          applyBackgroundBrush(*rec, lgb);
        }
      } else if ((vf & NS_MASON_VISUAL_HAS_BG_COLOR) != 0u) {
        rec->bgColor = vis.background_color;
        rec->hasBgColor = ((vis.background_color & 0xffu) != 0u);
        rec->hasGradient = false;
        applyBackgroundBrush(*rec, rec->hasBgColor ? makeSolidBrush(vis.background_color) : muxm::Brush{ nullptr });
      }

      // 2. Per-side BorderThickness + BorderBrush
      if ((vf & NS_MASON_VISUAL_HAS_BORDER) != 0u) {
        // TRBL -> WinUI Thickness(Left, Top, Right, Bottom)
        float t = std::max(0.0f, vis.border.width[0]);
        float r = std::max(0.0f, vis.border.width[1]);
        float b = std::max(0.0f, vis.border.width[2]);
        float l = std::max(0.0f, vis.border.width[3]);
        rec->borderWidth = std::max({ t, r, b, l });
        rec->hasBorder = (rec->borderWidth > 0.0f);
        uint32_t col = vis.border.color[0];
        for (int i = 0; i < 4; ++i) {
          if ((vis.border.color[i] & 0xffu) != 0u) {
            col = vis.border.color[i];
            break;
          }
        }
        rec->borderColor = col;
        applyBorderThickness(*rec, l, t, r, b);
        applyBorderBrush(*rec, (col & 0xffu) != 0u ? makeSolidBrush(col) : muxm::Brush{ nullptr });
      }

      // 3. Per-corner CornerRadius (px or %)
      if ((vf & NS_MASON_VISUAL_HAS_RADIUS) != 0u) {
        bool any = false;
        for (int i = 0; i < 4; ++i) {
          rec->cornerRadii[i] = std::max(0.0f, vis.border.radius_x[i]);
          rec->cornerRadiusIsPct[i] = vis.border.radius_is_percent[i];
          if (rec->cornerRadii[i] > 0.0f) any = true;
        }
        rec->cornerRadius = rec->cornerRadii[0];
        rec->hasCornerRadius = any;
        applyResolvedCornerRadius(*rec);
      }

      // 4. Opacity
      if ((vf & NS_MASON_VISUAL_HAS_OPACITY) != 0u) {
        rec->opacity = clamp01(vis.opacity);
        if (rec->visibility != 1) {
          rec->attachElement.Opacity(static_cast<double>(rec->opacity));
        }
      }

      // 5. Visibility
      rec->visibility = vis.visibility;
      applyVisibility(*rec);

      // 6. Z-Index
      if ((vf & NS_MASON_VISUAL_HAS_Z_INDEX) != 0u) {
        rec->zIndex = vis.z_index;
        muxc::Canvas::SetZIndex(rec->attachElement, rec->zIndex);
      }

      // 7. Box-Shadow via WinUI 3 ThemeShadow + Z-Elevation
      if ((vf & NS_MASON_VISUAL_HAS_BOX_SHADOW) != 0u && vis.box_shadow_count > 0) {
        const auto& sh = vis.box_shadows[0];
        float elev = std::clamp(std::max(sh.blur, std::fabs(sh.offset_y) * 2.0f), 4.0f, 64.0f);
        if (!rec->themeShadow) {
          rec->themeShadow = muxm::ThemeShadow();
          if (rootHostCanvas_) {
            rec->themeShadow.Receivers().Append(rootHostCanvas_);
          }
        }
        rec->attachElement.Shadow(rec->themeShadow);
        rec->attachElement.Translation({ 0.0f, 0.0f, elev });
        rec->hasBoxShadow = true;
      } else if (rec->hasBoxShadow) {
        rec->attachElement.Shadow(nullptr);
        rec->attachElement.Translation({ 0.0f, 0.0f, 0.0f });
        rec->hasBoxShadow = false;
      }

      // 8. 2D Affine Transform + Transform-Origin via CompositeTransform
      if ((vf & NS_MASON_VISUAL_HAS_TRANSFORM) != 0u && vis.transform.has_transform != 0u) {
        const float a = vis.transform.matrix[0];
        const float b = vis.transform.matrix[1];
        const float c = vis.transform.matrix[2];
        const float d = vis.transform.matrix[3];
        const float tx = vis.transform.matrix[4];
        const float ty = vis.transform.matrix[5];

        float sx = std::hypot(a, b);
        float sy = std::hypot(c, d);
        if (a * d - b * c < 0.0f) sy = -sy;
        float rotRad = std::atan2(b, a);
        rec->scaleX = sx;
        rec->scaleY = sy;
        rec->rotateDeg = rotRad * (180.0f / kPi);
        rec->cssTx = tx;
        rec->cssTy = ty;
        rec->originX = vis.transform.origin_is_pct[0] ? vis.transform.origin_x : 0.5f;
        rec->originY = vis.transform.origin_is_pct[1] ? vis.transform.origin_y : 0.5f;
        rec->hasCssTransform = true;
        applyCompositeTransform(*rec);
      }

      // 9. Pointer-events (IsHitTestVisible)
      rec->pointerEventsNone = (vis.pointer_events == NS_MASON_POINTER_EVENTS_NONE);
      if (rec->visibility != 1) {
        rec->attachElement.IsHitTestVisible(!rec->pointerEventsNone);
      }

      // 10. Direction (LTR / RTL)
      rec->direction = vis.direction;
      rec->attachElement.FlowDirection(
        vis.direction == NS_MASON_DIR_RTL
          ? mux::FlowDirection::RightToLeft
          : mux::FlowDirection::LeftToRight
      );

      // 11. Image object-fit & object-position
      if (rec->kind == NodeKind::Image) {
        if (auto img = rec->primaryElement.try_as<muxc::Image>()) {
          switch (vis.object_fit) {
            case NS_MASON_OBJECT_FIT_FILL: img.Stretch(muxm::Stretch::Fill); break;
            case NS_MASON_OBJECT_FIT_CONTAIN: img.Stretch(muxm::Stretch::Uniform); break;
            case NS_MASON_OBJECT_FIT_COVER: img.Stretch(muxm::Stretch::UniformToFill); break;
            case NS_MASON_OBJECT_FIT_NONE: img.Stretch(muxm::Stretch::None); break;
            case NS_MASON_OBJECT_FIT_SCALE_DOWN: img.Stretch(muxm::Stretch::Uniform); break;
            default: break;
          }
          if (vis.object_pos_x < 0.25f) img.HorizontalAlignment(mux::HorizontalAlignment::Left);
          else if (vis.object_pos_x > 0.75f) img.HorizontalAlignment(mux::HorizontalAlignment::Right);
          else img.HorizontalAlignment(mux::HorizontalAlignment::Center);

          if (vis.object_pos_y < 0.25f) img.VerticalAlignment(mux::VerticalAlignment::Top);
          else if (vis.object_pos_y > 0.75f) img.VerticalAlignment(mux::VerticalAlignment::Bottom);
          else img.VerticalAlignment(mux::VerticalAlignment::Center);
        }
      }

      // 12. Typography (TextBlock / Button / TextBox)
      if ((vf & NS_MASON_VISUAL_HAS_TEXT_STYLE) != 0u) {
        const auto& tv = vis.text;
        if ((tv.color & 0xffu) != 0u) {
          rec->textColor = tv.color;
          rec->hasTextColor = true;
          applyForeground(*rec, tv.color);
        }
        if (tv.font_size > 0.0f) rec->fontSize = tv.font_size;
        if (tv.font_weight >= 100 && tv.font_weight <= 950) rec->fontWeight = tv.font_weight;
        rec->fontStyle = tv.font_style;
        if (tv.font_stretch >= 50 && tv.font_stretch <= 200) rec->fontStretch = tv.font_stretch;
        rec->lineHeight = tv.line_height;
        rec->lineHeightIsPx = (tv.line_height_is_px != 0u);
        rec->letterSpacing = tv.letter_spacing;
        rec->textDecorations = tv.decoration_line;
        rec->textTransform = tv.text_transform;
        rec->textOverflow = tv.text_overflow;
        rec->whiteSpace = tv.white_space;
        if (tv.line_clamp > 0) rec->maxLines = static_cast<int>(tv.line_clamp);

        switch (tv.text_align) {
          case NS_MASON_TEXT_ALIGN_CENTER: rec->textAlign = 1; break;
          case NS_MASON_TEXT_ALIGN_RIGHT:
          case NS_MASON_TEXT_ALIGN_END: rec->textAlign = 2; break;
          case NS_MASON_TEXT_ALIGN_JUSTIFY: rec->textAlign = 3; break;
          default: rec->textAlign = 0; break;
        }
        if (tv.white_space == NS_MASON_WHITE_SPACE_NOWRAP || tv.text_wrap == NS_MASON_TEXT_WRAP_NOWRAP) {
          rec->textWrap = false;
        } else if (tv.text_wrap == NS_MASON_TEXT_WRAP_WRAP || tv.line_clamp > 0) {
          rec->textWrap = true;
        }

        applyTypography(*rec);
        applyTextAlignment(*rec);
        applyTextWrappingAndLines(*rec);

        if (rec->kind == NodeKind::Text && !rec->text.empty()) {
          if (auto tb = rec->primaryElement.try_as<muxc::TextBlock>()) {
            tb.Text(winrt::hstring(applyTextTransformW(utf8ToWide(rec->text), rec->textTransform)));
          }
        }
      }
    } catch (...) {}
  }

  void setDynamicWidgetProp(
    uint32_t nodeId,
    uint16_t propId,
    uint32_t arg0,
    uint32_t arg1,
    const uint8_t* slabData,
    uint32_t slabLen
  ) override {
    auto* rec = findRecord(nodeId);
    if (!rec || !rec->isDynamicPlugin || !rec->plugin) return;
    rec->plugin->setProp(nodeId, rec->pluginHandle, propId, arg0, arg1, slabData, slabLen);
  }

  // --------------------------------------------------------------------------
  // Native DirectWrite Measurement (matches WinUI 3's own text engine 1:1)
  // --------------------------------------------------------------------------

  ns_measure_size_t measureNativeView(
    uint32_t nodeId,
    float knownW,
    float knownH,
    float availW,
    float availH
  ) override {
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

  NsTextMetrics measureText(
    const std::string& text,
    const NsTextStyle& style,
    float maxWidth
  ) override {
    NsTextMetrics out{};
    float fontSize = style.fontSize > 0.0f ? style.fontSize : 14.0f;
    std::wstring wText = applyTextTransformW(utf8ToWide(text), style.textTransform);
    if (wText.empty()) {
      out.width = 0.0f;
      out.height = std::ceil(fontSize * 1.35f);
      return out;
    }

    auto& rt = runtimeSingleton();
    if (rt.dwriteFactory) {
      std::wstring family = style.fontFamily.empty() ? std::wstring(L"Segoe UI") : utf8ToWide(style.fontFamily);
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

  // --------------------------------------------------------------------------
  // Introspection & Synthetic Testing Hooks
  // --------------------------------------------------------------------------

  std::string getNativeViewClass(uint32_t nodeId) const override {
    auto it = views_.find(nodeId);
    if (it == views_.end() || !it->second->primaryElement) return {};
    try {
      return hstringToUtf8(winrt::get_class_name(it->second->primaryElement));
    } catch (...) {
      return {};
    }
  }

  NsNativeViewHandle getNativeViewHandle(uint32_t nodeId) const override {
    auto it = views_.find(nodeId);
    if (it == views_.end() || !it->second->primaryElement) return 0;
    return reinterpret_cast<NsNativeViewHandle>(winrt::get_abi(it->second->primaryElement));
  }

  void flushPresentation() override {
    try {
      if (rootHostCanvas_) {
        rootHostCanvas_.UpdateLayout();
      }
    } catch (...) {}
  }

  void simulateClick(float x, float y) override {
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
            float frac = rc.width > 1.0f ? clamp01((x - rc.left()) / rc.width) : 0.5f;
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
    } catch (...) {}
  }

  void simulateMove(float x, float y) override {
    uint32_t targetId = findInteractiveViewAt(x, y);
    if (targetId != 0 && engine_) {
      engine_->onNativeHover(targetId, x, y);
    }
  }

  void simulateScroll(float x, float y, float deltaY, float deltaX) override {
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
    } catch (...) {}

    if (std::fabs(rec->scrollX - prevX) > 0.01f || std::fabs(rec->scrollY - prevY) > 0.01f) {
      if (engine_) engine_->onNativeScroll(svId, rec->scrollX, rec->scrollY);
    }
  }

  void simulateText(const std::string& utf8Text) override {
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
        tb.Text(utf8ToHstring(next));
      } else if (auto pb = rec->primaryElement.try_as<muxc::PasswordBox>()) {
        pb.Password(utf8ToHstring(next));
      }
      rec->suppressEvents = false;
    } catch (...) {}
    if (engine_) engine_->onNativeTextChange(rec->nodeId, rec->text);
  }

  void simulateKey(uint32_t keyCode) override {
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
          tb.Text(utf8ToHstring(rec->text));
        } else if (auto pb = rec->primaryElement.try_as<muxc::PasswordBox>()) {
          pb.Password(utf8ToHstring(rec->text));
        }
        rec->suppressEvents = false;
      } catch (...) {}
      if (engine_) engine_->onNativeTextChange(rec->nodeId, rec->text);
    }
  }

private:
  uint32_t effectiveWindowBgColor() const {
    if ((windowBgColor_ & 0xffu) != 0u) return windowBgColor_;
    return darkMode_ ? 0x1e1e1effu : 0xf3f3f3ffu;
  }

  uint32_t defaultTextColor() const {
    return darkMode_ ? 0xf3f4f6ffu : 0x111827ffu;
  }

  void applyDefaultInputChrome(WinUIViewRecord& rec) {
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

  WinUIViewRecord* findRecord(uint32_t nodeId) {
    auto it = views_.find(nodeId);
    return it != views_.end() ? it->second.get() : nullptr;
  }

  void applyWindowTitlebarTheme() {
    if (!hwnd_ || !IsWindow(hwnd_)) return;
    BOOL dark = darkMode_ ? TRUE : FALSE;
    DwmSetWindowAttribute(hwnd_, DWMWA_USE_IMMERSIVE_DARK_MODE, &dark, sizeof(dark));
  }

  void syncSiteBridgeSize() {
    if (!hwnd_ || !xamlSource_) return;
    RECT rc{};
    if (GetClientRect(hwnd_, &rc) && rc.right > rc.left && rc.bottom > rc.top) {
      int pw = rc.right - rc.left;
      int ph = rc.bottom - rc.top;
      clientWidthDip_ = static_cast<float>(pw) / dpiScale_;
      clientHeightDip_ = static_cast<float>(ph) / dpiScale_;
      try {
        xamlSource_.SiteBridge().MoveAndResize({ 0, 0, pw, ph });
        if (rootHostCanvas_) {
          rootHostCanvas_.Width(clientWidthDip_);
          rootHostCanvas_.Height(clientHeightDip_);
        }
      } catch (...) {}
    }
  }

  void wireTextBoxEvents(WinUIViewRecord& rec, muxc::TextBox const& tb) {
    uint32_t nid = rec.nodeId;
    rec.textChangedToken = tb.TextChanged(
      [this, nid](winrt::Windows::Foundation::IInspectable const&, muxc::TextChangedEventArgs const&) {
        auto* r = findRecord(nid);
        if (!r || r->suppressEvents) return;
        if (auto box = r->primaryElement.try_as<muxc::TextBox>()) {
          std::string utf8 = hstringToUtf8(box.Text());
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

  void wirePasswordBoxEvents(WinUIViewRecord& rec, muxc::PasswordBox const& pb) {
    uint32_t nid = rec.nodeId;
    rec.passwordChangedToken = pb.PasswordChanged(
      [this, nid](winrt::Windows::Foundation::IInspectable const&, mux::RoutedEventArgs const&) {
        auto* r = findRecord(nid);
        if (!r || r->suppressEvents) return;
        if (auto box = r->primaryElement.try_as<muxc::PasswordBox>()) {
          std::string utf8 = hstringToUtf8(box.Password());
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

  void revokeControlEvents(WinUIViewRecord& rec) {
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
    } catch (...) {}
  }

  void setInputSecure(WinUIViewRecord& rec, bool secure) {
    if (rec.secure == secure || rec.kind != NodeKind::Input) return;
    rec.secure = secure;

    uint32_t savedParent = rec.attachedParentId;
    double left = 0.0, top = 0.0;
    try {
      left = muxc::Canvas::GetLeft(rec.attachElement);
      top = muxc::Canvas::GetTop(rec.attachElement);
    } catch (...) {}

    revokeControlEvents(rec);
    detachElementFromCurrentParent(rec);

    if (secure) {
      muxc::PasswordBox pb;
      pb.FontFamily(muxm::FontFamily(rec.fontFamily.empty() ? L"Segoe UI" : utf8ToWide(rec.fontFamily)));
      pb.FontSize(rec.fontSize);
      pb.PlaceholderText(utf8ToHstring(rec.hint));
      pb.Password(utf8ToHstring(rec.text));
      if (rec.maxLength > 0) pb.MaxLength(rec.maxLength);
      pb.IsEnabled(rec.editable);
      pb.RequestedTheme(darkMode_ ? mux::ElementTheme::Dark : mux::ElementTheme::Light);
      rec.attachElement = pb;
      rec.primaryElement = pb;
      wirePasswordBoxEvents(rec, pb);
    } else {
      muxc::TextBox tb;
      tb.FontFamily(muxm::FontFamily(rec.fontFamily.empty() ? L"Segoe UI" : utf8ToWide(rec.fontFamily)));
      tb.FontSize(rec.fontSize);
      tb.PlaceholderText(utf8ToHstring(rec.hint));
      tb.Text(utf8ToHstring(rec.text));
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

  void detachElementFromCurrentParent(WinUIViewRecord& rec) {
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
      } catch (...) {}
    }
    rec.attachedParentId = UINT32_MAX;
  }

  void applyBackgroundBrush(WinUIViewRecord& rec, muxm::Brush const& brush) {
    if (rec.boxBorder) {
      rec.boxBorder.Background(brush);
    } else if (auto ctrl = rec.primaryElement.try_as<muxc::Control>()) {
      ctrl.Background(brush);
    } else if (auto panel = rec.attachElement.try_as<muxc::Panel>()) {
      panel.Background(brush);
    }
  }

  void applyBorderBrush(WinUIViewRecord& rec, muxm::Brush const& brush) {
    if (rec.boxBorder) {
      rec.boxBorder.BorderBrush(brush);
    } else if (auto ctrl = rec.primaryElement.try_as<muxc::Control>()) {
      ctrl.BorderBrush(brush);
    }
  }

  void applyBorderThickness(WinUIViewRecord& rec, float l, float t, float r, float b) {
    mux::Thickness thick{ l, t, r, b };
    if (rec.boxBorder) {
      rec.boxBorder.BorderThickness(thick);
    } else if (auto ctrl = rec.primaryElement.try_as<muxc::Control>()) {
      ctrl.BorderThickness(thick);
    }
  }

  void applyResolvedCornerRadius(WinUIViewRecord& rec) {
    float ref = std::min(rec.frameW > 0.0f ? rec.frameW : 100.0f, rec.frameH > 0.0f ? rec.frameH : 100.0f);
    double r[4];
    for (int i = 0; i < 4; ++i) {
      float raw = rec.cornerRadii[i];
      r[i] = rec.cornerRadiusIsPct[i] ? static_cast<double>(ref * (raw / 100.0f)) : static_cast<double>(raw);
    }
    mux::CornerRadius cr{ r[0], r[1], r[2], r[3] };
    if (rec.boxBorder) {
      rec.boxBorder.CornerRadius(cr);
    } else if (auto ctrl = rec.primaryElement.try_as<muxc::Control>()) {
      ctrl.CornerRadius(cr);
    }
  }

  void applyVisibility(WinUIViewRecord& rec) {
    if (!rec.attachElement) return;
    if (rec.visibility == 2) {
      rec.attachElement.Visibility(mux::Visibility::Collapsed);
    } else if (rec.visibility == 1) {
      rec.attachElement.Visibility(mux::Visibility::Visible);
      rec.attachElement.Opacity(0.0);
      rec.attachElement.IsHitTestVisible(false);
    } else {
      rec.attachElement.Visibility(mux::Visibility::Visible);
      rec.attachElement.Opacity(static_cast<double>(rec.opacity));
      rec.attachElement.IsHitTestVisible(!rec.pointerEventsNone);
    }
  }

  void applyCompositeTransform(WinUIViewRecord& rec) {
    if (!rec.attachElement) return;
    const bool identity =
      std::fabs(rec.scaleX - 1.0f) < 1e-4f &&
      std::fabs(rec.scaleY - 1.0f) < 1e-4f &&
      std::fabs(rec.rotateDeg) < 1e-4f &&
      std::fabs(rec.skewXDeg) < 1e-4f &&
      std::fabs(rec.skewYDeg) < 1e-4f &&
      std::fabs(rec.cssTx) < 1e-4f &&
      std::fabs(rec.cssTy) < 1e-4f;
    if (identity) {
      if (rec.compositeTransform) {
        rec.attachElement.RenderTransform(nullptr);
        rec.compositeTransform = nullptr;
      }
      return;
    }
    if (!rec.compositeTransform) {
      rec.compositeTransform = muxm::CompositeTransform();
      rec.attachElement.RenderTransform(rec.compositeTransform);
    }
    rec.attachElement.RenderTransformOrigin({ rec.originX, rec.originY });
    rec.compositeTransform.ScaleX(static_cast<double>(rec.scaleX));
    rec.compositeTransform.ScaleY(static_cast<double>(rec.scaleY));
    rec.compositeTransform.Rotation(static_cast<double>(rec.rotateDeg));
    rec.compositeTransform.SkewX(static_cast<double>(rec.skewXDeg));
    rec.compositeTransform.SkewY(static_cast<double>(rec.skewYDeg));
    rec.compositeTransform.TranslateX(static_cast<double>(rec.cssTx));
    rec.compositeTransform.TranslateY(static_cast<double>(rec.cssTy));
  }

  void applyForeground(WinUIViewRecord& rec, uint32_t rgba) {
    auto brush = makeSolidBrush(rgba);
    if (auto tb = rec.primaryElement.try_as<muxc::TextBlock>()) {
      tb.Foreground(brush);
    } else if (auto ctrl = rec.primaryElement.try_as<muxc::Control>()) {
      ctrl.Foreground(brush);
    }
  }

  void applyTypography(WinUIViewRecord& rec) {
    muxm::FontFamily fam(rec.fontFamily.empty() ? L"Segoe UI" : utf8ToWide(rec.fontFamily));
    winrt::Windows::UI::Text::FontWeight fw{ static_cast<uint16_t>(std::clamp(rec.fontWeight, 100, 950)) };
    winrt::Windows::UI::Text::FontStyle fs = winrt::Windows::UI::Text::FontStyle::Normal;
    if (rec.fontStyle == NS_MASON_FONT_STYLE_ITALIC) fs = winrt::Windows::UI::Text::FontStyle::Italic;
    else if (rec.fontStyle == NS_MASON_FONT_STYLE_OBLIQUE) fs = winrt::Windows::UI::Text::FontStyle::Oblique;
    auto stretch = mapFontStretch(rec.fontStretch);
    int32_t charSpacing = (std::fabs(rec.letterSpacing) > 0.001f && rec.fontSize > 0.0f)
      ? static_cast<int32_t>(std::round((rec.letterSpacing / rec.fontSize) * 1000.0f))
      : 0;

    if (auto tb = rec.primaryElement.try_as<muxc::TextBlock>()) {
      tb.FontFamily(fam);
      tb.FontSize(static_cast<double>(rec.fontSize));
      tb.FontWeight(fw);
      tb.FontStyle(fs);
      tb.FontStretch(stretch);
      tb.CharacterSpacing(charSpacing);

      if (rec.lineHeight > 0.0f) {
        double lh = rec.lineHeightIsPx
          ? static_cast<double>(rec.lineHeight)
          : static_cast<double>(rec.lineHeight * rec.fontSize);
        tb.LineHeight(lh);
        tb.LineStackingStrategy(mux::LineStackingStrategy::BlockLineHeight);
      } else {
        tb.LineHeight(0.0);
        tb.LineStackingStrategy(mux::LineStackingStrategy::MaxHeight);
      }

      using winrt::Windows::UI::Text::TextDecorations;
      TextDecorations decos = TextDecorations::None;
      if ((rec.textDecorations & NS_MASON_TEXT_DECO_UNDERLINE) != 0u) {
        decos = decos | TextDecorations::Underline;
      }
      if ((rec.textDecorations & NS_MASON_TEXT_DECO_LINE_THROUGH) != 0u) {
        decos = decos | TextDecorations::Strikethrough;
      }
      tb.TextDecorations(decos);
    } else if (auto ctrl = rec.primaryElement.try_as<muxc::Control>()) {
      ctrl.FontFamily(fam);
      ctrl.FontSize(static_cast<double>(rec.fontSize));
      ctrl.FontWeight(fw);
      ctrl.FontStyle(fs);
      ctrl.FontStretch(stretch);
      ctrl.CharacterSpacing(charSpacing);
    }
  }

  void applyTextAlignment(WinUIViewRecord& rec) {
    mux::TextAlignment ta = mux::TextAlignment::Left;
    if (rec.textAlign == 1) ta = mux::TextAlignment::Center;
    else if (rec.textAlign == 2) ta = mux::TextAlignment::Right;
    else if (rec.textAlign == 3) ta = mux::TextAlignment::Justify;

    if (auto tb = rec.primaryElement.try_as<muxc::TextBlock>()) {
      tb.TextAlignment(ta);
    } else if (auto box = rec.primaryElement.try_as<muxc::TextBox>()) {
      box.TextAlignment(ta);
    }
  }

  void applyTextWrappingAndLines(WinUIViewRecord& rec) {
    if (auto tb = rec.primaryElement.try_as<muxc::TextBlock>()) {
      bool wrap = rec.textWrap && (rec.whiteSpace != NS_MASON_WHITE_SPACE_NOWRAP);
      tb.TextWrapping(wrap ? mux::TextWrapping::Wrap : mux::TextWrapping::NoWrap);
      tb.MaxLines(std::max(0, rec.maxLines));
      bool ellipsis = (rec.textOverflow == NS_MASON_TEXT_OVERFLOW_ELLIPSIS) || (rec.maxLines > 0);
      tb.TextTrimming(ellipsis ? mux::TextTrimming::CharacterEllipsis : mux::TextTrimming::Clip);
    }
  }

  void loadImageSource(WinUIViewRecord& rec, const std::string& src) {
    auto img = rec.primaryElement.try_as<muxc::Image>();
    if (!img) return;
    if (src.empty()) {
      img.Source(nullptr);
      rec.imageNaturalW = 0.0f;
      rec.imageNaturalH = 0.0f;
      return;
    }

    if (src.rfind("http://", 0) == 0 || src.rfind("https://", 0) == 0) {
      muxmi::BitmapImage bi(winrt::Windows::Foundation::Uri(utf8ToHstring(src)));
      img.Source(bi);
      return;
    }

    auto& rt = runtimeSingleton();
    DecodedImagePixels decoded;
    if (decodeImageWithWic(rt.wicFactory.Get(), src, decoded)) {
      muxmi::WriteableBitmap wb(static_cast<int32_t>(decoded.width), static_cast<int32_t>(decoded.height));
      auto buf = wb.PixelBuffer();
      auto byteAccess = buf.as<Windows::Storage::Streams::IBufferByteAccess>();
      uint8_t* dst = nullptr;
      if (SUCCEEDED(byteAccess->Buffer(&dst)) && dst) {
        std::memcpy(dst, decoded.bgra.data(), decoded.bgra.size());
      }
      wb.Invalidate();
      img.Source(wb);
      rec.imageNaturalW = static_cast<float>(decoded.width);
      rec.imageNaturalH = static_cast<float>(decoded.height);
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

  static LRESULT CALLBACK hostWndProc(HWND hwnd, UINT msg, WPARAM wParam, LPARAM lParam) {
    NsWinUIPlatformBackend* self = nullptr;
    if (msg == WM_NCCREATE) {
      auto* cs = reinterpret_cast<CREATESTRUCTW*>(lParam);
      self = reinterpret_cast<NsWinUIPlatformBackend*>(cs->lpCreateParams);
      SetWindowLongPtrW(hwnd, GWLP_USERDATA, reinterpret_cast<LONG_PTR>(self));
      self->hwnd_ = hwnd;
    } else {
      self = reinterpret_cast<NsWinUIPlatformBackend*>(GetWindowLongPtrW(hwnd, GWLP_USERDATA));
    }
    if (self) return self->handleHostMessage(msg, wParam, lParam);
    return DefWindowProcW(hwnd, msg, wParam, lParam);
  }

  LRESULT handleHostMessage(UINT msg, WPARAM wParam, LPARAM lParam) {
    switch (msg) {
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
          syncSiteBridgeSize();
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
        }
        auto* suggested = reinterpret_cast<const RECT*>(lParam);
        if (suggested) {
          SetWindowPos(
            hwnd_, nullptr, suggested->left, suggested->top,
            suggested->right - suggested->left, suggested->bottom - suggested->top,
            SWP_NOZORDER | SWP_NOACTIVATE
          );
        }
        syncSiteBridgeSize();
        if (engine_) {
          engine_->onResize(clientWidthDip_, clientHeightDip_);
          engine_->ensureLayoutUpToDate();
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

  NsDesktopEngine* engine_ = nullptr;
  HWND hwnd_ = nullptr;
  muxh::DesktopWindowXamlSource xamlSource_{ nullptr };
  muxc::Canvas rootHostCanvas_{ nullptr };
  mud::DispatcherQueueTimer animTimer_{ nullptr };
  winrt::event_token renderingToken_{};
  winrt::event_token animTimerToken_{};

  bool open_ = false;
  bool hidden_ = false;
  bool darkMode_ = true;
  bool animTickActive_ = false;
  uint32_t windowBgColor_ = 0x1e1e1effu;

  int minWidth_ = 480;
  int minHeight_ = 360;
  float clientWidthDip_ = 1200.0f;
  float clientHeightDip_ = 800.0f;
  float dpiScale_ = 1.0f;
  uint32_t focusedNodeId_ = 0;

  std::unordered_map<uint32_t, std::unique_ptr<WinUIViewRecord>> views_;
};

} // namespace

std::unique_ptr<NsPlatformViewBackend> nsCreatePlatformViewBackend(NsDesktopEngine* engine) {
  return std::make_unique<NsWinUIPlatformBackend>(engine);
}

} // namespace ns::desktop
