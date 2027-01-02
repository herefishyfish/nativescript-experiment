#pragma once

#include "NsWinUIBackendInternal.h"

#include <winhttp.h>
#pragma comment(lib, "winhttp.lib")

#include <cstring>
#include <list>
#include <mutex>
#include <thread>
#include <unordered_map>

namespace ns::desktop {

inline constexpr size_t kMaxImageCacheBytes = 25u * 1024u * 1024u;
inline constexpr size_t kMaxHttpImageBytes = 25u * 1024u * 1024u;
inline constexpr uint32_t kMaxImageDimension = 8192u;
inline constexpr uint64_t kMaxImagePixels = 16777216ull;

inline bool decodeImageBytesWithWic(
  IWICImagingFactory* wic,
  const uint8_t* bytes,
  size_t len,
  DecodedImagePixels& out
) {
  if (!wic || !bytes || len == 0 || len > kMaxHttpImageBytes) return false;
  HGLOBAL hMem = GlobalAlloc(GMEM_MOVEABLE, len);
  if (!hMem) return false;
  void* raw = GlobalLock(hMem);
  if (!raw) {
    GlobalFree(hMem);
    return false;
  }
  std::memcpy(raw, bytes, len);
  GlobalUnlock(hMem);

  ComPtr<IStream> stream;
  if (FAILED(CreateStreamOnHGlobal(hMem, TRUE, &stream)) || !stream) {
    GlobalFree(hMem);
    return false;
  }

  ComPtr<IWICBitmapDecoder> decoder;
  if (FAILED(wic->CreateDecoderFromStream(
        stream.Get(), nullptr, WICDecodeMetadataCacheOnLoad, &decoder)) || !decoder) {
    return false;
  }
  ComPtr<IWICBitmapFrameDecode> frame;
  if (FAILED(decoder->GetFrame(0, &frame)) || !frame) return false;

  UINT w = 0, h = 0;
  if (FAILED(frame->GetSize(&w, &h)) || w == 0 || h == 0) return false;
  if (w > kMaxImageDimension || h > kMaxImageDimension ||
      static_cast<uint64_t>(w) * static_cast<uint64_t>(h) > kMaxImagePixels) {
    return false;
  }

  ComPtr<IWICFormatConverter> converter;
  if (FAILED(wic->CreateFormatConverter(&converter)) || !converter) return false;
  if (FAILED(converter->Initialize(
        frame.Get(), GUID_WICPixelFormat32bppPBGRA, WICBitmapDitherTypeNone,
        nullptr, 0.0, WICBitmapPaletteTypeCustom))) {
    return false;
  }

  const UINT stride = w * 4u;
  out.width = w;
  out.height = h;
  out.bgra.resize(static_cast<size_t>(stride) * h);
  if (FAILED(converter->CopyPixels(
        nullptr, stride, static_cast<UINT>(out.bgra.size()), out.bgra.data()))) {
    out.bgra.clear();
    return false;
  }
  return true;
}

inline bool fetchHttpImageBytes(const std::string& url, std::vector<uint8_t>& outBytes) {
  outBytes.clear();
  std::wstring wUrl = winuiUtf8ToWide(url);
  if (wUrl.empty()) return false;

  URL_COMPONENTSW uc{};
  uc.dwStructSize = sizeof(uc);
  uc.dwSchemeLength = static_cast<DWORD>(-1);
  uc.dwHostNameLength = static_cast<DWORD>(-1);
  uc.dwUrlPathLength = static_cast<DWORD>(-1);
  uc.dwExtraInfoLength = static_cast<DWORD>(-1);
  if (!WinHttpCrackUrl(wUrl.c_str(), static_cast<DWORD>(wUrl.size()), 0, &uc)) {
    return false;
  }
  if (uc.nScheme != INTERNET_SCHEME_HTTP && uc.nScheme != INTERNET_SCHEME_HTTPS) {
    return false;
  }
  if (!uc.lpszHostName || uc.dwHostNameLength == 0) return false;

  std::wstring host(uc.lpszHostName, uc.dwHostNameLength);
  std::wstring pathAndQuery;
  if (uc.lpszUrlPath && uc.dwUrlPathLength > 0) {
    pathAndQuery.append(uc.lpszUrlPath, uc.dwUrlPathLength);
  } else {
    pathAndQuery = L"/";
  }
  if (uc.lpszExtraInfo && uc.dwExtraInfoLength > 0) {
    pathAndQuery.append(uc.lpszExtraInfo, uc.dwExtraInfoLength);
  }

  HINTERNET hSession = WinHttpOpen(
    L"NativeScriptDesktop/1.0",
    WINHTTP_ACCESS_TYPE_AUTOMATIC_PROXY,
    WINHTTP_NO_PROXY_NAME,
    WINHTTP_NO_PROXY_BYPASS,
    0
  );
  if (!hSession) return false;

  WinHttpSetTimeouts(hSession, 5000, 8000, 8000, 15000);
  DWORD redirectPolicy = WINHTTP_OPTION_REDIRECT_POLICY_ALWAYS;
  WinHttpSetOption(hSession, WINHTTP_OPTION_REDIRECT_POLICY, &redirectPolicy, sizeof(redirectPolicy));

  HINTERNET hConnect = WinHttpConnect(hSession, host.c_str(), uc.nPort, 0);
  if (!hConnect) {
    WinHttpCloseHandle(hSession);
    return false;
  }

  DWORD reqFlags = (uc.nScheme == INTERNET_SCHEME_HTTPS) ? WINHTTP_FLAG_SECURE : 0;
  HINTERNET hRequest = WinHttpOpenRequest(
    hConnect, L"GET", pathAndQuery.c_str(), nullptr,
    WINHTTP_NO_REFERER, WINHTTP_DEFAULT_ACCEPT_TYPES, reqFlags
  );
  if (!hRequest) {
    WinHttpCloseHandle(hConnect);
    WinHttpCloseHandle(hSession);
    return false;
  }

  bool ok = false;
  if (WinHttpSendRequest(hRequest, WINHTTP_NO_ADDITIONAL_HEADERS, 0,
                         WINHTTP_NO_REQUEST_DATA, 0, 0, 0) &&
      WinHttpReceiveResponse(hRequest, nullptr)) {
    DWORD statusCode = 0;
    DWORD statusSize = sizeof(statusCode);
    if (WinHttpQueryHeaders(
          hRequest, WINHTTP_QUERY_STATUS_CODE | WINHTTP_QUERY_FLAG_NUMBER,
          WINHTTP_HEADER_NAME_BY_INDEX, &statusCode, &statusSize, WINHTTP_NO_HEADER_INDEX) &&
        statusCode >= 200 && statusCode < 300) {
      DWORD avail = 0;
      ok = true;
      while (WinHttpQueryDataAvailable(hRequest, &avail) && avail > 0) {
        if (outBytes.size() + avail > kMaxHttpImageBytes) {
          ok = false;
          outBytes.clear();
          break;
        }
        const size_t prevSize = outBytes.size();
        outBytes.resize(prevSize + avail);
        DWORD readBytes = 0;
        if (!WinHttpReadData(hRequest, outBytes.data() + prevSize, avail, &readBytes)) {
          ok = false;
          outBytes.clear();
          break;
        }
        outBytes.resize(prevSize + readBytes);
      }
      if (outBytes.empty()) ok = false;
    }
  }

  WinHttpCloseHandle(hRequest);
  WinHttpCloseHandle(hConnect);
  WinHttpCloseHandle(hSession);
  return ok;
}

class WinUIImageCache {
public:
  static WinUIImageCache& instance() {
    static WinUIImageCache* s = new WinUIImageCache();
    return *s;
  }

  std::shared_ptr<const DecodedImagePixels> get(const std::string& key) {
    std::lock_guard<std::mutex> lock(mu_);
    auto it = map_.find(key);
    if (it == map_.end()) return nullptr;
    lru_.splice(lru_.begin(), lru_, it->second);
    return it->second->pixels;
  }

  void put(const std::string& key, std::shared_ptr<const DecodedImagePixels> pixels) {
    if (!pixels || pixels->bgra.empty() || pixels->bgra.size() > kMaxImageCacheBytes) return;
    std::lock_guard<std::mutex> lock(mu_);
    auto existing = map_.find(key);
    if (existing != map_.end()) {
      totalBytes_ -= existing->second->pixels->bgra.size();
      lru_.erase(existing->second);
      map_.erase(existing);
    }
    const size_t byteLen = pixels->bgra.size();
    while (!lru_.empty() && totalBytes_ + byteLen > kMaxImageCacheBytes) {
      auto& back = lru_.back();
      totalBytes_ -= back.pixels->bgra.size();
      map_.erase(back.key);
      lru_.pop_back();
    }
    lru_.push_front(Entry{ key, std::move(pixels) });
    map_[key] = lru_.begin();
    totalBytes_ += byteLen;
  }

private:
  struct Entry {
    std::string key;
    std::shared_ptr<const DecodedImagePixels> pixels;
  };
  std::mutex mu_;
  std::list<Entry> lru_;
  std::unordered_map<std::string, std::list<Entry>::iterator> map_;
  size_t totalBytes_ = 0;
};

inline muxmi::WriteableBitmap createWriteableBitmapFromPixels(const DecodedImagePixels& decoded) {
  muxmi::WriteableBitmap wb(
    static_cast<int32_t>(decoded.width),
    static_cast<int32_t>(decoded.height)
  );
  auto buf = wb.PixelBuffer();
  auto byteAccess = buf.as<Windows::Storage::Streams::IBufferByteAccess>();
  uint8_t* dst = nullptr;
  if (SUCCEEDED(byteAccess->Buffer(&dst)) && dst) {
    std::memcpy(dst, decoded.bgra.data(), decoded.bgra.size());
  }
  wb.Invalidate();
  return wb;
}

} // namespace ns::desktop
