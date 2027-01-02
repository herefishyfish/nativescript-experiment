#pragma once

#ifndef WIN32_LEAN_AND_MEAN
#define WIN32_LEAN_AND_MEAN
#endif
#ifndef NOMINMAX
#define NOMINMAX
#endif

#include <windows.h>
#include <objbase.h>
#include <robuffer.h>
#include <wincodec.h>
#include <winhttp.h>
#include <wrl/client.h>

#pragma comment(lib, "winhttp.lib")
#pragma comment(lib, "windowscodecs.lib")

#ifdef GetCurrentTime
#undef GetCurrentTime
#endif

#include <winrt/base.h>
#include <winrt/Windows.Foundation.h>
#include <winrt/Windows.Foundation.Collections.h>
#include <winrt/Windows.Media.Core.h>
#include <winrt/Windows.Media.Playback.h>
#include <winrt/Windows.Storage.Streams.h>
#include <winrt/Windows.UI.h>
#include <winrt/Microsoft.UI.Dispatching.h>
#include <winrt/Microsoft.UI.Input.h>
#include <winrt/Microsoft.UI.Xaml.h>
#include <winrt/Microsoft.UI.Xaml.Controls.h>
#include <winrt/Microsoft.UI.Xaml.Input.h>
#include <winrt/Microsoft.UI.Xaml.Media.h>
#include <winrt/Microsoft.UI.Xaml.Media.Imaging.h>

#include <algorithm>
#include <chrono>
#include <cstdint>
#include <cstring>
#include <string>
#include <utility>
#include <vector>

namespace ns::media::detail {

using Microsoft::WRL::ComPtr;
namespace wf = winrt::Windows::Foundation;
namespace wmc = winrt::Windows::Media::Core;
namespace wmp = winrt::Windows::Media::Playback;
namespace mud = winrt::Microsoft::UI::Dispatching;
namespace mux = winrt::Microsoft::UI::Xaml;
namespace muxc = winrt::Microsoft::UI::Xaml::Controls;
namespace muxi = winrt::Microsoft::UI::Xaml::Input;
namespace muxm = winrt::Microsoft::UI::Xaml::Media;
namespace muxmi = winrt::Microsoft::UI::Xaml::Media::Imaging;

inline constexpr size_t kMaxHttpBytes = 25u * 1024u * 1024u;
inline constexpr uint32_t kMaxImageDim = 8192u;
inline constexpr uint64_t kMaxImagePixels = 16777216ull;

enum VideoPropId : uint16_t {
  VP_SRC = 1,
  VP_POSTER = 2,
  VP_ASPECT_RATIO = 3,
  VP_AUTOPLAY = 4,
  VP_LOOP = 5,
  VP_MUTED = 6,
  VP_PLAYING = 7,
  VP_SEEK_MS = 8,
  VP_DISMISSIBLE = 9,
  VP_CONTROLS_VISIBLE = 10,
  VP_VOLUME = 11,
  VP_PLAYBACK_RATE = 12,
  VP_CONTROLS = 13,
  VP_FIT = 14,
};

enum ImagePropId : uint16_t {
  IP_IMAGES_JSON = 1,
  IP_INITIAL_INDEX = 2,
  IP_BACKGROUND_COLOR = 3,
  IP_SRC = 4,
  IP_MIN_ZOOM = 5,
  IP_MAX_ZOOM = 6,
  IP_ZOOM = 7,
};

inline float bitsToFloat(uint32_t bits) {
  float f = 0.0f;
  std::memcpy(&f, &bits, sizeof(float));
  return f;
}

inline uint64_t monotonicMs() {
  using namespace std::chrono;
  return static_cast<uint64_t>(
    duration_cast<milliseconds>(steady_clock::now().time_since_epoch()).count()
  );
}

inline std::wstring utf8ToWide(const std::string& s) {
  if (s.empty()) return {};
  int needed = MultiByteToWideChar(CP_UTF8, 0, s.data(), static_cast<int>(s.size()), nullptr, 0);
  if (needed <= 0) return {};
  std::wstring out(static_cast<size_t>(needed), L'\0');
  MultiByteToWideChar(CP_UTF8, 0, s.data(), static_cast<int>(s.size()), &out[0], needed);
  return out;
}

inline std::string wideToUtf8(const std::wstring& ws) {
  if (ws.empty()) return {};
  int needed = WideCharToMultiByte(
    CP_UTF8, 0, ws.data(), static_cast<int>(ws.size()), nullptr, 0, nullptr, nullptr
  );
  if (needed <= 0) return {};
  std::string out(static_cast<size_t>(needed), '\0');
  WideCharToMultiByte(
    CP_UTF8, 0, ws.data(), static_cast<int>(ws.size()), &out[0], needed, nullptr, nullptr
  );
  return out;
}

inline std::string slabToString(const uint8_t* data, uint32_t len) {
  if (!data || len == 0) return {};
  return std::string(reinterpret_cast<const char*>(data), len);
}

inline winrt::Windows::UI::Color argbToWinColor(uint32_t argb) {
  uint8_t a = static_cast<uint8_t>((argb >> 24) & 0xffu);
  uint8_t r = static_cast<uint8_t>((argb >> 16) & 0xffu);
  uint8_t g = static_cast<uint8_t>((argb >> 8) & 0xffu);
  uint8_t b = static_cast<uint8_t>(argb & 0xffu);
  return winrt::Windows::UI::Color{ a == 0 ? static_cast<uint8_t>(255) : a, r, g, b };
}

inline std::string escapeJson(const std::string& s) {
  std::string out;
  out.reserve(s.size() + 8);
  for (char c : s) {
    switch (c) {
      case '"': out += "\\\""; break;
      case '\\': out += "\\\\"; break;
      case '\n': out += "\\n"; break;
      case '\r': out += "\\r"; break;
      case '\t': out += "\\t"; break;
      default:
        if (static_cast<unsigned char>(c) >= 0x20u) out.push_back(c);
        break;
    }
  }
  return out;
}

inline std::wstring normalizeMediaUri(const std::string& raw) {
  if (raw.empty()) return {};
  if (raw.rfind("http://", 0) == 0 || raw.rfind("https://", 0) == 0 ||
      raw.rfind("file://", 0) == 0 || raw.rfind("ms-appx://", 0) == 0) {
    return utf8ToWide(raw);
  }
  std::string norm = raw;
  for (char& c : norm) {
    if (c == '\\') c = '/';
  }
  if (norm.size() >= 2 && norm[1] == ':') {
    return utf8ToWide("file:///" + norm);
  }
  return utf8ToWide(norm);
}

struct GalleryEntry {
  std::string fullsize;
  std::string thumb;
};

inline bool readJsonString(const std::string& s, size_t& pos, std::string& out) {
  if (pos >= s.size() || s[pos] != '"') return false;
  ++pos;
  out.clear();
  while (pos < s.size()) {
    char c = s[pos++];
    if (c == '"') return true;
    if (c == '\\' && pos < s.size()) {
      char esc = s[pos++];
      switch (esc) {
        case '"': out.push_back('"'); break;
        case '\\': out.push_back('\\'); break;
        case '/': out.push_back('/'); break;
        case 'n': out.push_back('\n'); break;
        case 'r': out.push_back('\r'); break;
        case 't': out.push_back('\t'); break;
        default: out.push_back(esc); break;
      }
    } else {
      out.push_back(c);
    }
  }
  return false;
}

inline std::vector<GalleryEntry> parseImagesJson(const std::string& json) {
  std::vector<GalleryEntry> items;
  size_t pos = 0;
  auto skipWs = [&]() {
    while (pos < json.size() &&
           (json[pos] == ' ' || json[pos] == '\t' || json[pos] == '\r' || json[pos] == '\n')) {
      ++pos;
    }
  };
  while (pos < json.size()) {
    size_t objStart = json.find('{', pos);
    if (objStart == std::string::npos) break;
    pos = objStart + 1;
    GalleryEntry entry{};
    int depth = 1;
    while (pos < json.size() && depth > 0) {
      skipWs();
      if (pos >= json.size()) break;
      if (json[pos] == '}') { --depth; ++pos; break; }
      if (json[pos] == '{') { ++depth; ++pos; continue; }
      if (json[pos] == '"') {
        std::string key;
        if (!readJsonString(json, pos, key)) break;
        skipWs();
        if (pos < json.size() && json[pos] == ':') {
          ++pos;
          skipWs();
          if (pos < json.size() && json[pos] == '"') {
            std::string val;
            if (readJsonString(json, pos, val)) {
              if (depth == 1 && key == "fullsize") entry.fullsize = std::move(val);
              else if (depth == 1 && key == "thumb") entry.thumb = std::move(val);
            }
          }
        }
        continue;
      }
      ++pos;
    }
    if (!entry.fullsize.empty() || !entry.thumb.empty()) {
      if (entry.fullsize.empty()) entry.fullsize = entry.thumb;
      items.push_back(std::move(entry));
    }
  }
  return items;
}

struct DecodedPixels {
  std::vector<uint8_t> bgra;
  uint32_t width = 0;
  uint32_t height = 0;
};

inline bool decodeBase64DataUri(const std::string& uri, std::vector<uint8_t>& out) {
  size_t comma = uri.find(',');
  if (comma == std::string::npos) return false;
  static const int8_t kDec[128] = {
    -1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,
    -1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,62,-1,-1,-1,63,52,53,54,55,56,57,58,59,60,61,-1,-1,-1,-1,-1,-1,
    -1, 0, 1, 2, 3, 4, 5, 6, 7, 8, 9,10,11,12,13,14,15,16,17,18,19,20,21,22,23,24,25,-1,-1,-1,-1,-1,
    -1,26,27,28,29,30,31,32,33,34,35,36,37,38,39,40,41,42,43,44,45,46,47,48,49,50,51,-1,-1,-1,-1,-1
  };
  uint32_t buf = 0;
  int bits = 0;
  for (size_t i = comma + 1; i < uri.size(); ++i) {
    unsigned char c = static_cast<unsigned char>(uri[i]);
    if (c >= 128) continue;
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

inline bool fetchHttpBytes(const std::string& url, std::vector<uint8_t>& outBytes) {
  outBytes.clear();
  std::wstring wUrl = utf8ToWide(url);
  if (wUrl.empty()) return false;

  URL_COMPONENTSW uc{};
  uc.dwStructSize = sizeof(uc);
  uc.dwSchemeLength = static_cast<DWORD>(-1);
  uc.dwHostNameLength = static_cast<DWORD>(-1);
  uc.dwUrlPathLength = static_cast<DWORD>(-1);
  uc.dwExtraInfoLength = static_cast<DWORD>(-1);
  if (!WinHttpCrackUrl(wUrl.c_str(), static_cast<DWORD>(wUrl.size()), 0, &uc)) return false;
  if (uc.nScheme != INTERNET_SCHEME_HTTP && uc.nScheme != INTERNET_SCHEME_HTTPS) return false;
  if (!uc.lpszHostName || uc.dwHostNameLength == 0) return false;

  std::wstring host(uc.lpszHostName, uc.dwHostNameLength);
  std::wstring pathAndQuery = (uc.lpszUrlPath && uc.dwUrlPathLength > 0)
    ? std::wstring(uc.lpszUrlPath, uc.dwUrlPathLength)
    : L"/";
  if (uc.lpszExtraInfo && uc.dwExtraInfoLength > 0) {
    pathAndQuery.append(uc.lpszExtraInfo, uc.dwExtraInfoLength);
  }

  HINTERNET hSession = WinHttpOpen(
    L"NativeScriptMediaWinUI/1.0", WINHTTP_ACCESS_TYPE_AUTOMATIC_PROXY,
    WINHTTP_NO_PROXY_NAME, WINHTTP_NO_PROXY_BYPASS, 0
  );
  if (!hSession) return false;
  WinHttpSetTimeouts(hSession, 5000, 8000, 8000, 15000);
  DWORD redirect = WINHTTP_OPTION_REDIRECT_POLICY_ALWAYS;
  WinHttpSetOption(hSession, WINHTTP_OPTION_REDIRECT_POLICY, &redirect, sizeof(redirect));

  HINTERNET hConnect = WinHttpConnect(hSession, host.c_str(), uc.nPort, 0);
  if (!hConnect) {
    WinHttpCloseHandle(hSession);
    return false;
  }

  DWORD flags = (uc.nScheme == INTERNET_SCHEME_HTTPS) ? WINHTTP_FLAG_SECURE : 0;
  HINTERNET hRequest = WinHttpOpenRequest(
    hConnect, L"GET", pathAndQuery.c_str(), nullptr,
    WINHTTP_NO_REFERER, WINHTTP_DEFAULT_ACCEPT_TYPES, flags
  );
  bool ok = false;
  if (hRequest) {
    if (WinHttpSendRequest(hRequest, WINHTTP_NO_ADDITIONAL_HEADERS, 0,
                           WINHTTP_NO_REQUEST_DATA, 0, 0, 0) &&
        WinHttpReceiveResponse(hRequest, nullptr)) {
      DWORD status = 0;
      DWORD statusLen = sizeof(status);
      if (WinHttpQueryHeaders(
            hRequest, WINHTTP_QUERY_STATUS_CODE | WINHTTP_QUERY_FLAG_NUMBER,
            WINHTTP_HEADER_NAME_BY_INDEX, &status, &statusLen, WINHTTP_NO_HEADER_INDEX) &&
          status >= 200 && status < 300) {
        DWORD avail = 0;
        ok = true;
        while (WinHttpQueryDataAvailable(hRequest, &avail) && avail > 0) {
          if (outBytes.size() + avail > kMaxHttpBytes) {
            ok = false;
            outBytes.clear();
            break;
          }
          size_t prev = outBytes.size();
          outBytes.resize(prev + avail);
          DWORD readNow = 0;
          if (!WinHttpReadData(hRequest, outBytes.data() + prev, avail, &readNow)) {
            ok = false;
            outBytes.clear();
            break;
          }
          outBytes.resize(prev + readNow);
        }
        if (outBytes.empty()) ok = false;
      }
    }
    WinHttpCloseHandle(hRequest);
  }
  WinHttpCloseHandle(hConnect);
  WinHttpCloseHandle(hSession);
  return ok;
}

inline bool decodeFrameWithWic(
  IWICImagingFactory* wic,
  IWICBitmapFrameDecode* frame,
  DecodedPixels& out
) {
  if (!wic || !frame) return false;
  UINT w = 0, h = 0;
  if (FAILED(frame->GetSize(&w, &h)) || w == 0 || h == 0) return false;
  if (w > kMaxImageDim || h > kMaxImageDim ||
      static_cast<uint64_t>(w) * static_cast<uint64_t>(h) > kMaxImagePixels) {
    return false;
  }
  ComPtr<IWICFormatConverter> conv;
  if (FAILED(wic->CreateFormatConverter(&conv)) || !conv) return false;
  if (FAILED(conv->Initialize(
        frame, GUID_WICPixelFormat32bppPBGRA, WICBitmapDitherTypeNone,
        nullptr, 0.0, WICBitmapPaletteTypeCustom))) {
    return false;
  }
  UINT stride = w * 4u;
  out.width = w;
  out.height = h;
  out.bgra.resize(static_cast<size_t>(stride) * h);
  if (FAILED(conv->CopyPixels(nullptr, stride, static_cast<UINT>(out.bgra.size()), out.bgra.data()))) {
    out.bgra.clear();
    return false;
  }
  return true;
}

inline bool decodeSourceWithWic(const std::string& src, DecodedPixels& out) {
  ComPtr<IWICImagingFactory> wic;
  if (FAILED(CoCreateInstance(CLSID_WICImagingFactory, nullptr, CLSCTX_INPROC_SERVER,
                              IID_PPV_ARGS(&wic))) || !wic) {
    return false;
  }
  if (src.rfind("http://", 0) == 0 || src.rfind("https://", 0) == 0 ||
      src.rfind("data:", 0) == 0) {
    std::vector<uint8_t> bytes;
    bool got = (src.rfind("data:", 0) == 0) ? decodeBase64DataUri(src, bytes) : fetchHttpBytes(src, bytes);
    if (!got || bytes.empty()) return false;
    HGLOBAL hMem = GlobalAlloc(GMEM_MOVEABLE, bytes.size());
    if (!hMem) return false;
    void* ptr = GlobalLock(hMem);
    if (!ptr) { GlobalFree(hMem); return false; }
    std::memcpy(ptr, bytes.data(), bytes.size());
    GlobalUnlock(hMem);
    ComPtr<IStream> stream;
    if (FAILED(CreateStreamOnHGlobal(hMem, TRUE, &stream)) || !stream) {
      GlobalFree(hMem);
      return false;
    }
    ComPtr<IWICBitmapDecoder> dec;
    if (FAILED(wic->CreateDecoderFromStream(
          stream.Get(), nullptr, WICDecodeMetadataCacheOnLoad, &dec)) || !dec) {
      return false;
    }
    ComPtr<IWICBitmapFrameDecode> frame;
    if (FAILED(dec->GetFrame(0, &frame)) || !frame) return false;
    return decodeFrameWithWic(wic.Get(), frame.Get(), out);
  }

  std::string local = src;
  if (local.rfind("file:///", 0) == 0) local = local.substr(8);
  else if (local.rfind("file://", 0) == 0) local = local.substr(7);
  std::wstring wPath = utf8ToWide(local);
  if (wPath.empty()) return false;
  ComPtr<IWICBitmapDecoder> dec;
  if (FAILED(wic->CreateDecoderFromFilename(
        wPath.c_str(), nullptr, GENERIC_READ, WICDecodeMetadataCacheOnLoad, &dec)) || !dec) {
    return false;
  }
  ComPtr<IWICBitmapFrameDecode> frame;
  if (FAILED(dec->GetFrame(0, &frame)) || !frame) return false;
  return decodeFrameWithWic(wic.Get(), frame.Get(), out);
}

inline muxmi::WriteableBitmap createWriteableBitmap(const DecodedPixels& px) {
  muxmi::WriteableBitmap wb(static_cast<int32_t>(px.width), static_cast<int32_t>(px.height));
  auto buf = wb.PixelBuffer();
  auto byteAccess = buf.as<Windows::Storage::Streams::IBufferByteAccess>();
  uint8_t* dst = nullptr;
  if (SUCCEEDED(byteAccess->Buffer(&dst)) && dst) {
    std::memcpy(dst, px.bgra.data(), px.bgra.size());
  }
  wb.Invalidate();
  return wb;
}

} // namespace ns::media::detail
