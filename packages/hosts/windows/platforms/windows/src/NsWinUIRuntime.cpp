#include "NsWinUIBackendInternal.h"

#include <cstring>

namespace ns::desktop {

namespace {

void drainWin32Messages(int maxMsgs = 128) noexcept {
  MSG msg{};
  int guard = 0;
  while (guard++ < maxMsgs && PeekMessageW(&msg, nullptr, 0, 0, PM_REMOVE)) {
    TranslateMessage(&msg);
    DispatchMessageW(&msg);
  }
}

void shutdownWinUI3Runtime() noexcept {
  auto& rt = winuiRuntimeSingleton();
  // 1. Destroy any still-open WinUI 3 host windows before tearing down XAML runtime
  while (!rt.activeBackends.empty()) {
    auto* backend = rt.activeBackends.back();
    rt.activeBackends.pop_back();
    if (backend) {
      try {
        backend->destroyWindow();
      } catch (...) {
      }
    }
  }
  drainWin32Messages(256);

  // 2. Dispose WindowsXamlManager on STA thread before DispatcherQueueController shutdown
  try {
    if (rt.xamlManager) {
      rt.xamlManager.Close();
      rt.xamlManager = nullptr;
    }
  } catch (...) {
    rt.xamlManager = nullptr;
  }
  drainWin32Messages(256);

  // 3. Release XamlApplication before shutting down DispatcherQueueController
  try {
    rt.xamlApp = nullptr;
  } catch (...) {
  }
  drainWin32Messages(128);

  // 4. Synchronously shut down DispatcherQueueController on the UI thread (WinAppSDK 1.6)
  try {
    if (rt.dqController) {
      rt.dqController.ShutdownQueue();
      rt.dqController = nullptr;
    }
  } catch (...) {
    rt.dqController = nullptr;
  }
  drainWin32Messages(128);

  rt.dwriteFactory.Reset();
  rt.wicFactory.Reset();
  if (rt.actCtxCookie != 0) {
    DeactivateActCtx(0, rt.actCtxCookie);
    rt.actCtxCookie = 0;
  }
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

} // namespace

WinUI3RuntimeSingleton& winuiRuntimeSingleton() {
  // Intentionally heap-allocated so WindowsXamlManager / DispatcherQueueController
  // are never released during DLL_PROCESS_DETACH after COM apartment teardown.
  static WinUI3RuntimeSingleton* s = new WinUI3RuntimeSingleton();
  return *s;
}

std::wstring winuiUtf8ToWide(const char* data, size_t len) {
  if (!data || len == 0) return {};
  int needed = MultiByteToWideChar(CP_UTF8, 0, data, static_cast<int>(len), nullptr, 0);
  if (needed <= 0) return {};
  std::wstring out(static_cast<size_t>(needed), L'\0');
  MultiByteToWideChar(CP_UTF8, 0, data, static_cast<int>(len), &out[0], needed);
  return out;
}

std::wstring winuiUtf8ToWide(const std::string& s) {
  return winuiUtf8ToWide(s.data(), s.size());
}

std::string winuiWideToUtf8(const wchar_t* data, size_t len) {
  if (!data || len == 0) return {};
  int needed = WideCharToMultiByte(CP_UTF8, 0, data, static_cast<int>(len), nullptr, 0, nullptr, nullptr);
  if (needed <= 0) return {};
  std::string out(static_cast<size_t>(needed), '\0');
  WideCharToMultiByte(CP_UTF8, 0, data, static_cast<int>(len), &out[0], needed, nullptr, nullptr);
  return out;
}

std::string winuiWideToUtf8(const std::wstring& s) {
  return winuiWideToUtf8(s.data(), s.size());
}

std::string winuiHstringToUtf8(const winrt::hstring& hs) {
  return winuiWideToUtf8(hs.c_str(), hs.size());
}

winrt::hstring winuiUtf8ToHstring(const std::string& s) {
  return winrt::hstring(winuiUtf8ToWide(s));
}

float winuiBitsToFloat(uint32_t bits) {
  float f = 0.0f;
  std::memcpy(&f, &bits, sizeof(float));
  return f;
}

float winuiClamp01(float v) {
  return v < 0.0f ? 0.0f : (v > 1.0f ? 1.0f : v);
}

NodeKind winuiNodeKindForOpcode(uint8_t opcode) {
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

bool decodeImageWithWic(IWICImagingFactory* wic, const std::string& src, DecodedImagePixels& out) {
  if (!wic || src.empty()) return false;
  std::wstring wSrc = winuiUtf8ToWide(src);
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
  std::wstring wPath = winuiUtf8ToWide(utf8PngPath);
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
  auto& rt = winuiRuntimeSingleton();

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
      errOut = "Missing self-contained WinUI 3 runtime manifest at " + winuiWideToUtf8(manifestPath) +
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
    nsRegisterPlatformShutdownHook(&shutdownWinUI3Runtime);
  } catch (winrt::hresult_error const& e) {
    errOut = "WinUI 3 WindowsXamlManager initialization failed: " + winuiHstringToUtf8(e.message());
    return false;
  }

  return true;
}

} // namespace ns::desktop
