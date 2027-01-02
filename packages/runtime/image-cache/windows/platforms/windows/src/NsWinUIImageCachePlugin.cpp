#ifndef WIN32_LEAN_AND_MEAN
#define WIN32_LEAN_AND_MEAN
#endif
#ifndef NOMINMAX
#define NOMINMAX
#endif

#include <windows.h>
#include <objbase.h>
#include <wincodec.h>
#include <winhttp.h>

#ifdef GetCurrentTime
#undef GetCurrentTime
#endif

#include <winrt/base.h>
#include <winrt/Windows.Foundation.h>
#include <winrt/Windows.Storage.Streams.h>
#include <winrt/Windows.UI.h>
#include <winrt/Microsoft.UI.Dispatching.h>
#include <winrt/Microsoft.UI.Xaml.h>
#include <winrt/Microsoft.UI.Xaml.Controls.h>
#include <winrt/Microsoft.UI.Xaml.Media.h>
#include <winrt/Microsoft.UI.Xaml.Media.Imaging.h>

#include "NsDesktopEngine.h"
#include "NsPlatformBackend.h"

#include <algorithm>
#include <atomic>
#include <cstdint>
#include <cstdio>
#include <cstring>
#include <filesystem>
#include <fstream>
#include <memory>
#include <mutex>
#include <optional>
#include <sstream>
#include <string>
#include <string_view>
#include <thread>
#include <unordered_map>
#include <utility>
#include <vector>

namespace ns::imagecache::win {

namespace {

namespace mux = winrt::Microsoft::UI::Xaml;
namespace muxc = winrt::Microsoft::UI::Xaml::Controls;
namespace muxm = winrt::Microsoft::UI::Xaml::Media;
namespace muxmi = winrt::Microsoft::UI::Xaml::Media::Imaging;

constexpr uint32_t kMaxImageDimension = 8192u;
constexpr uint64_t kMaxImagePixels = 64000000ull; // 64 MP
constexpr size_t kMaxResponseBytes = 25u * 1024u * 1024u;
constexpr size_t kDefaultMemoryBudgetBytes = 64u * 1024u * 1024u;
constexpr size_t kDefaultDiskBudgetBytes = 128u * 1024u * 1024u;
constexpr uint64_t kFnvOffsetBasis64 = 14695981039346656037ull;
constexpr uint64_t kFnvPrime64 = 1099511628211ull;

enum ImageCachePropId : uint16_t {
  PROP_SRC = 1, PROP_PLACEHOLDER = 2, PROP_ERROR_HOLDER = 3, PROP_FALLBACK = 4,
  PROP_STRETCH = 5, PROP_TRANSITION = 6, PROP_DECODE_WIDTH = 7, PROP_DECODE_HEIGHT = 8,
  PROP_TINT_COLOR = 9, PROP_BACKGROUND_COLOR = 10, PROP_BORDER_RADIUS = 11,
};

template <typename NodeT>
void listAttachFront(NodeT*& head, NodeT*& tail, NodeT* n) noexcept {
  n->prev = nullptr;
  n->next = head;
  if (head) head->prev = n;
  else tail = n;
  head = n;
}

template <typename NodeT>
void listDetach(NodeT*& head, NodeT*& tail, NodeT* n) noexcept {
  if (n->prev) n->prev->next = n->next;
  else head = n->next;
  if (n->next) n->next->prev = n->prev;
  else tail = n->prev;
  n->prev = nullptr;
  n->next = nullptr;
}

std::string fnv1a64Hex(std::string_view key) {
  static constexpr char kHex[] = "0123456789abcdef";
  uint64_t h = kFnvOffsetBasis64;
  for (unsigned char c : key) { h ^= static_cast<uint64_t>(c); h *= kFnvPrime64; }
  std::string out(16u, '0');
  for (int i = 15; i >= 0; --i) out[static_cast<size_t>(i)] = kHex[(h >> ((15 - i) * 4)) & 0x0full];
  return out;
}

std::wstring utf8ToWide(const std::string& s) {
  if (s.empty()) return {};
  const int n = MultiByteToWideChar(CP_UTF8, 0, s.data(), static_cast<int>(s.size()), nullptr, 0);
  if (n <= 0) return {};
  std::wstring out(static_cast<size_t>(n), L'\0');
  MultiByteToWideChar(CP_UTF8, 0, s.data(), static_cast<int>(s.size()), &out[0], n);
  return out;
}

float bitsToFloat(uint32_t bits) noexcept {
  float f = 0.0f;
  std::memcpy(&f, &bits, sizeof(float));
  return f;
}

std::string escapeJson(const std::string& s) {
  std::string out;
  out.reserve(s.size() + 8u);
  for (char c : s) {
    if (c == '"') out += "\\\"";
    else if (c == '\\') out += "\\\\";
    else if (c == '\n') out += "\\n";
    else if (c == '\r') out += "\\r";
    else out.push_back(c);
  }
  return out;
}

winrt::Windows::UI::Color argbToWinColor(uint32_t argb) {
  const uint8_t a = static_cast<uint8_t>((argb >> 24) & 0xffu);
  return {
    a == 0u ? static_cast<uint8_t>(255u) : a,
    static_cast<uint8_t>((argb >> 16) & 0xffu),
    static_cast<uint8_t>((argb >> 8) & 0xffu),
    static_cast<uint8_t>(argb & 0xffu),
  };
}

bool isHttpOrHttpsUrl(const std::string& url) {
  return url.size() >= 8u &&
         (_strnicmp(url.c_str(), "http://", 7) == 0 || _strnicmp(url.c_str(), "https://", 8) == 0);
}

std::filesystem::path resolveLocalAppDataCacheDir() {
  wchar_t buf[MAX_PATH * 2] = {};
  const DWORD len = GetEnvironmentVariableW(L"LOCALAPPDATA", buf, static_cast<DWORD>(std::size(buf)));
  const std::filesystem::path base = (len > 0 && len < std::size(buf))
    ? (std::filesystem::path(buf) / L"NativeScript" / L"image-cache")
    : (std::filesystem::temp_directory_path() / L"NativeScript" / L"image-cache");
  std::error_code ec;
  std::filesystem::create_directories(base, ec);
  return base;
}

// ============================================================================
// WIC Header Dimension & Decompression-Bomb Guard (Pre-Decode)
// ============================================================================

struct WicImageHeader {
  bool valid = false;
  uint32_t width = 0;
  uint32_t height = 0;
  std::string error;
};

WicImageHeader inspectWithWic(const std::vector<uint8_t>& bytes) {
  WicImageHeader out;
  if (bytes.empty() || bytes.size() > kMaxResponseBytes) {
    out.error = "Invalid image payload size";
    return out;
  }
  const HRESULT hrInit = CoInitializeEx(nullptr, COINIT_MULTITHREADED);
  const bool shouldUninit = SUCCEEDED(hrInit);

  IWICImagingFactory* factory = nullptr;
  IWICStream* stream = nullptr;
  IWICBitmapDecoder* decoder = nullptr;
  IWICBitmapFrameDecode* frame = nullptr;

  HRESULT hr = CoCreateInstance(
    CLSID_WICImagingFactory, nullptr, CLSCTX_INPROC_SERVER, IID_PPV_ARGS(&factory)
  );
  if (SUCCEEDED(hr) && factory) hr = factory->CreateStream(&stream);
  if (SUCCEEDED(hr) && stream) {
    hr = stream->InitializeFromMemory(const_cast<BYTE*>(bytes.data()), static_cast<DWORD>(bytes.size()));
  }
  if (SUCCEEDED(hr) && stream) {
    hr = factory->CreateDecoderFromStream(stream, nullptr, WICDecodeMetadataCacheOnDemand, &decoder);
  }
  if (SUCCEEDED(hr) && decoder) hr = decoder->GetFrame(0, &frame);
  if (SUCCEEDED(hr) && frame) {
    UINT w = 0, h = 0;
    if (SUCCEEDED(frame->GetSize(&w, &h))) {
      out.width = w;
      out.height = h;
      if (w == 0u || h == 0u) out.error = "Zero image dimensions";
      else if (w > kMaxImageDimension || h > kMaxImageDimension) out.error = "Dimension exceeds 8192px";
      else if (static_cast<uint64_t>(w) * h > kMaxImagePixels) out.error = "Exceeds 64MP bomb guard";
      else out.valid = true;
    } else {
      out.error = "WIC GetSize failed";
    }
  } else {
    out.error = "WIC header decode failed";
  }

  if (frame) frame->Release();
  if (decoder) decoder->Release();
  if (stream) stream->Release();
  if (factory) factory->Release();
  if (shouldUninit) CoUninitialize();
  return out;
}

// ============================================================================
// Bounded WinHTTP Fetcher (HTTP/HTTPS Only, 25MB Streaming Cap)
// ============================================================================

bool fetchRemoteBytesWinHttp(
  const std::string& url, std::vector<uint8_t>& outBytes, std::string& outError
) {
  outBytes.clear();
  if (!isHttpOrHttpsUrl(url)) { outError = "Blocked non-HTTP(S) URL"; return false; }

  const std::wstring wUrl = utf8ToWide(url);
  URL_COMPONENTS uc{};
  uc.dwStructSize = sizeof(uc);
  wchar_t hostBuf[512] = {};
  wchar_t pathBuf[2048] = {};
  uc.lpszHostName = hostBuf;
  uc.dwHostNameLength = static_cast<DWORD>(std::size(hostBuf));
  uc.lpszUrlPath = pathBuf;
  uc.dwUrlPathLength = static_cast<DWORD>(std::size(pathBuf));
  if (!WinHttpCrackUrl(wUrl.c_str(), static_cast<DWORD>(wUrl.size()), 0, &uc)) {
    outError = "Malformed URL";
    return false;
  }
  const bool isHttps = (uc.nScheme == INTERNET_SCHEME_HTTPS);
  if (uc.nScheme != INTERNET_SCHEME_HTTP && !isHttps) {
    outError = "Unsupported URL scheme";
    return false;
  }

  HINTERNET hSession = WinHttpOpen(
    L"NativeScriptImageCache/1.0", WINHTTP_ACCESS_TYPE_DEFAULT_PROXY,
    WINHTTP_NO_PROXY_NAME, WINHTTP_NO_PROXY_BYPASS, 0
  );
  if (!hSession) { outError = "WinHttpOpen failed"; return false; }
  WinHttpSetTimeouts(hSession, 5000, 5000, 10000, 15000);

  HINTERNET hConnect = WinHttpConnect(hSession, hostBuf, uc.nPort, 0);
  if (!hConnect) { WinHttpCloseHandle(hSession); outError = "WinHttpConnect failed"; return false; }

  HINTERNET hRequest = WinHttpOpenRequest(
    hConnect, L"GET", pathBuf[0] ? pathBuf : L"/", nullptr,
    WINHTTP_NO_REFERER, WINHTTP_DEFAULT_ACCEPT_TYPES, isHttps ? WINHTTP_FLAG_SECURE : 0u
  );
  if (!hRequest) {
    WinHttpCloseHandle(hConnect);
    WinHttpCloseHandle(hSession);
    outError = "WinHttpOpenRequest failed";
    return false;
  }

  bool ok = WinHttpSendRequest(
    hRequest, WINHTTP_NO_ADDITIONAL_HEADERS, 0, WINHTTP_NO_REQUEST_DATA, 0, 0, 0
  ) == TRUE && WinHttpReceiveResponse(hRequest, nullptr) == TRUE;

  DWORD statusCode = 0;
  DWORD statusSize = sizeof(statusCode);
  if (ok) {
    WinHttpQueryHeaders(
      hRequest, WINHTTP_QUERY_STATUS_CODE | WINHTTP_QUERY_FLAG_NUMBER,
      WINHTTP_HEADER_NAME_BY_INDEX, &statusCode, &statusSize, WINHTTP_NO_HEADER_INDEX
    );
    if (statusCode < 200 || statusCode >= 300) {
      ok = false;
      outError = "HTTP status " + std::to_string(statusCode);
    }
  } else {
    outError = "WinHTTP request failed";
  }

  if (ok) {
    std::vector<uint8_t> chunk(16384u);
    for (;;) {
      DWORD avail = 0;
      if (!WinHttpQueryDataAvailable(hRequest, &avail) || avail == 0) break;
      DWORD bytesRead = 0;
      if (!WinHttpReadData(hRequest, chunk.data(), std::min<DWORD>(avail, static_cast<DWORD>(chunk.size())), &bytesRead) || bytesRead == 0) {
        break;
      }
      if (outBytes.size() + bytesRead > kMaxResponseBytes) {
        outBytes.clear();
        outError = "Response exceeded 25MB cap";
        ok = false;
        break;
      }
      outBytes.insert(outBytes.end(), chunk.begin(), chunk.begin() + bytesRead);
    }
  }

  WinHttpCloseHandle(hRequest);
  WinHttpCloseHandle(hConnect);
  WinHttpCloseHandle(hSession);
  return ok && !outBytes.empty();
}

// ============================================================================
// Decoded Memory LRU + %LOCALAPPDATA% Disk LRU Manager
// ============================================================================

struct CachedMemoryEntry {
  std::string key;
  std::vector<uint8_t> bytes;
  size_t decodedBudgetBytes = 0;
  CachedMemoryEntry* prev = nullptr;
  CachedMemoryEntry* next = nullptr;
};

struct CachedDiskEntry {
  std::string key;
  std::wstring filename;
  size_t sizeBytes = 0;
  CachedDiskEntry* prev = nullptr;
  CachedDiskEntry* next = nullptr;
};

class WinImageCacheManager {
public:
  static WinImageCacheManager& instance() {
    static WinImageCacheManager mgr;
    return mgr;
  }

  bool getFromMemory(const std::string& url, std::vector<uint8_t>& outBytes) {
    std::lock_guard<std::mutex> lock(mu_);
    auto it = memMap_.find(url);
    if (it == memMap_.end()) return false;
    listDetach(memHead_, memTail_, it->second);
    listAttachFront(memHead_, memTail_, it->second);
    outBytes = it->second->bytes;
    ++memoryHits_;
    return true;
  }

  bool getFromDisk(const std::string& url, std::vector<uint8_t>& outBytes) {
    std::filesystem::path fullPath;
    {
      std::lock_guard<std::mutex> lock(mu_);
      auto it = diskMap_.find(url);
      if (it == diskMap_.end()) return false;
      listDetach(diskHead_, diskTail_, it->second);
      listAttachFront(diskHead_, diskTail_, it->second);
      fullPath = cacheDir_ / it->second->filename;
    }
    std::ifstream ifs(fullPath, std::ios::binary | std::ios::ate);
    if (!ifs.is_open()) return false;
    const std::streamsize sz = ifs.tellg();
    if (sz <= 0 || static_cast<size_t>(sz) > kMaxResponseBytes) return false;
    ifs.seekg(0, std::ios::beg);
    outBytes.resize(static_cast<size_t>(sz));
    if (!ifs.read(reinterpret_cast<char*>(outBytes.data()), sz)) { outBytes.clear(); return false; }
    ++diskHits_;
    return true;
  }

  bool hasItem(const std::string& url) {
    std::lock_guard<std::mutex> lock(mu_);
    if (memMap_.find(url) != memMap_.end()) return true;
    auto it = diskMap_.find(url);
    if (it == diskMap_.end()) return false;
    std::error_code ec;
    return std::filesystem::is_regular_file(cacheDir_ / it->second->filename, ec);
  }

  void putValidated(
    const std::string& url, const std::vector<uint8_t>& bytes, uint32_t w, uint32_t h
  ) {
    if (url.empty() || bytes.empty()) return;
    const size_t decodedCost = std::max<size_t>(bytes.size(), static_cast<size_t>(w) * h * 4u);
    const std::wstring filename = utf8ToWide(fnv1a64Hex(url) + ".img");
    const auto finalPath = cacheDir_ / filename;
    const auto tmpPath = cacheDir_ / (filename + L".tmp." + std::to_wstring(++tmpSeq_));

    bool diskWritten = false;
    if (bytes.size() <= diskBudget_) {
      std::ofstream ofs(tmpPath, std::ios::binary | std::ios::trunc);
      if (ofs.is_open()) {
        ofs.write(reinterpret_cast<const char*>(bytes.data()), static_cast<std::streamsize>(bytes.size()));
        ofs.flush();
        const bool good = ofs.good();
        ofs.close();
        if (good && MoveFileExW(tmpPath.c_str(), finalPath.c_str(), MOVEFILE_REPLACE_EXISTING) != 0) {
          diskWritten = true;
        } else {
          std::error_code ec;
          std::filesystem::remove(tmpPath, ec);
        }
      }
    }

    std::lock_guard<std::mutex> lock(mu_);
    if (diskWritten) {
      auto dit = diskMap_.find(url);
      if (dit != diskMap_.end()) {
        diskBytes_ = (dit->second->sizeBytes <= diskBytes_) ? (diskBytes_ - dit->second->sizeBytes) : 0u;
        dit->second->sizeBytes = bytes.size();
        dit->second->filename = filename;
        diskBytes_ += bytes.size();
        listDetach(diskHead_, diskTail_, dit->second);
        listAttachFront(diskHead_, diskTail_, dit->second);
      } else {
        auto* dn = new CachedDiskEntry{url, filename, bytes.size(), nullptr, nullptr};
        diskBytes_ += bytes.size();
        diskMap_.emplace(dn->key, dn);
        listAttachFront(diskHead_, diskTail_, dn);
      }
      while (diskBytes_ > diskBudget_ && diskTail_) evictDiskTailLocked();
    }

    if (decodedCost <= memBudget_) {
      auto mit = memMap_.find(url);
      if (mit != memMap_.end()) {
        memBytes_ = (mit->second->decodedBudgetBytes <= memBytes_) ? (memBytes_ - mit->second->decodedBudgetBytes) : 0u;
        mit->second->bytes = bytes;
        mit->second->decodedBudgetBytes = decodedCost;
        memBytes_ += decodedCost;
        listDetach(memHead_, memTail_, mit->second);
        listAttachFront(memHead_, memTail_, mit->second);
      } else {
        auto* mn = new CachedMemoryEntry{url, bytes, decodedCost, nullptr, nullptr};
        memBytes_ += decodedCost;
        memMap_.emplace(mn->key, mn);
        listAttachFront(memHead_, memTail_, mn);
      }
      while (memBytes_ > memBudget_ && memTail_) evictMemTailLocked();
    }
  }

  void deleteItem(const std::string& url) {
    std::lock_guard<std::mutex> lock(mu_);
    if (auto mit = memMap_.find(url); mit != memMap_.end()) {
      CachedMemoryEntry* n = mit->second;
      listDetach(memHead_, memTail_, n);
      memMap_.erase(mit);
      memBytes_ = (n->decodedBudgetBytes <= memBytes_) ? (memBytes_ - n->decodedBudgetBytes) : 0u;
      delete n;
    }
    if (auto dit = diskMap_.find(url); dit != diskMap_.end()) {
      CachedDiskEntry* n = dit->second;
      listDetach(diskHead_, diskTail_, n);
      diskMap_.erase(dit);
      diskBytes_ = (n->sizeBytes <= diskBytes_) ? (diskBytes_ - n->sizeBytes) : 0u;
      std::error_code ec;
      std::filesystem::remove(cacheDir_ / n->filename, ec);
      delete n;
    }
  }

  void clearMemory() {
    std::lock_guard<std::mutex> lock(mu_);
    for (CachedMemoryEntry* cur = memHead_; cur != nullptr;) {
      CachedMemoryEntry* next = cur->next;
      delete cur;
      cur = next;
    }
    memHead_ = memTail_ = nullptr;
    memMap_.clear();
    memBytes_ = 0;
  }

  void clearAll() {
    clearMemory();
    std::lock_guard<std::mutex> lock(mu_);
    std::error_code ec;
    for (CachedDiskEntry* cur = diskHead_; cur != nullptr;) {
      CachedDiskEntry* next = cur->next;
      std::filesystem::remove(cacheDir_ / cur->filename, ec);
      delete cur;
      cur = next;
    }
    diskHead_ = diskTail_ = nullptr;
    diskMap_.clear();
    diskBytes_ = 0;
    memoryHits_ = diskHits_ = networkLoads_ = failedLoads_ = prefetchCount_ = 0;
  }

  bool fetchAndCache(
    const std::string& url, std::vector<uint8_t>& outBytes, std::string& outSource, std::string& outErr
  ) {
    if (getFromMemory(url, outBytes)) { outSource = "memory"; return true; }
    if (getFromDisk(url, outBytes)) {
      if (const WicImageHeader hdr = inspectWithWic(outBytes); hdr.valid) {
        putValidated(url, outBytes, hdr.width, hdr.height);
        outSource = "disk";
        return true;
      }
      deleteItem(url);
    }
    if (!fetchRemoteBytesWinHttp(url, outBytes, outErr)) { ++failedLoads_; return false; }
    const WicImageHeader hdr = inspectWithWic(outBytes);
    if (!hdr.valid) { ++failedLoads_; outBytes.clear(); outErr = hdr.error; return false; }
    putValidated(url, outBytes, hdr.width, hdr.height);
    ++networkLoads_;
    outSource = "network";
    return true;
  }

  void recordPrefetch() { ++prefetchCount_; }

  std::string statsJson() const {
    std::lock_guard<std::mutex> lock(mu_);
    std::ostringstream oss;
    oss << "{\"engine\":\"windows\",\"diskBytes\":" << diskBytes_
        << ",\"diskFiles\":" << diskMap_.size()
        << ",\"memoryHits\":" << memoryHits_.load()
        << ",\"diskHits\":" << diskHits_.load()
        << ",\"networkLoads\":" << networkLoads_.load()
        << ",\"failedLoads\":" << failedLoads_.load()
        << ",\"prefetchCount\":" << prefetchCount_.load() << "}";
    return oss.str();
  }

private:
  WinImageCacheManager() : cacheDir_(resolveLocalAppDataCacheDir()) {}

  void evictMemTailLocked() noexcept {
    CachedMemoryEntry* v = memTail_;
    listDetach(memHead_, memTail_, v);
    memMap_.erase(v->key);
    memBytes_ = (v->decodedBudgetBytes <= memBytes_) ? (memBytes_ - v->decodedBudgetBytes) : 0u;
    delete v;
  }

  void evictDiskTailLocked() {
    CachedDiskEntry* v = diskTail_;
    listDetach(diskHead_, diskTail_, v);
    diskMap_.erase(v->key);
    diskBytes_ = (v->sizeBytes <= diskBytes_) ? (diskBytes_ - v->sizeBytes) : 0u;
    std::error_code ec;
    std::filesystem::remove(cacheDir_ / v->filename, ec);
    delete v;
  }

  mutable std::mutex mu_;
  std::filesystem::path cacheDir_;
  size_t memBudget_ = kDefaultMemoryBudgetBytes;
  size_t diskBudget_ = kDefaultDiskBudgetBytes;
  size_t memBytes_ = 0;
  size_t diskBytes_ = 0;
  CachedMemoryEntry* memHead_ = nullptr;
  CachedMemoryEntry* memTail_ = nullptr;
  CachedDiskEntry* diskHead_ = nullptr;
  CachedDiskEntry* diskTail_ = nullptr;
  std::unordered_map<std::string, CachedMemoryEntry*> memMap_;
  std::unordered_map<std::string, CachedDiskEntry*> diskMap_;
  std::atomic<uint64_t> tmpSeq_{0}, memoryHits_{0}, diskHits_{0}, networkLoads_{0}, failedLoads_{0}, prefetchCount_{0};
};

} // namespace

// ============================================================================
// NsWinUIImageCachePlugin — Real WinUI 3 `ns/ImageCache` Dynamic Widget Plugin
// ============================================================================

class NsWinUIImageCachePlugin final : public ns::desktop::NsDesktopWidgetPlugin {
public:
  struct Instance {
    uint32_t nodeId = 0;
    muxc::Border container{nullptr};
    muxc::Image image{nullptr};
    winrt::Microsoft::UI::Dispatching::DispatcherQueue dispatcher{nullptr};
    std::string src;
    std::string stretch = "aspectFill";
    int32_t decodeWidth = 0;
    int32_t decodeHeight = 0;
    std::shared_ptr<std::atomic<uint64_t>> generation = std::make_shared<std::atomic<uint64_t>>(0);
    std::shared_ptr<std::atomic<bool>> alive = std::make_shared<std::atomic<bool>>(true);
  };

  std::string qualifiedName() const override { return "ns/ImageCache"; }

  std::vector<std::string> propNames() const override {
    return {
      "src", "placeHolder", "errorHolder", "fallback", "stretch", "transition",
      "decodeWidth", "decodeHeight", "tintColor", "backgroundColor", "borderRadius",
    };
  }

  void setEngine(ns::desktop::NsDesktopEngine* engine) override { engine_ = engine; }
  void setEventCallback(ns::desktop::NsPluginValueEventFn cb) override { eventCallback_ = std::move(cb); }

  ns::desktop::NsNativeViewHandle createView(
    uint32_t nodeId, ns::desktop::NsNativeViewHandle, uint32_t
  ) override {
    try {
      muxc::Border border;
      muxc::Image img;
      img.Stretch(muxm::Stretch::UniformToFill);
      border.Child(img);

      auto inst = std::make_unique<Instance>();
      inst->nodeId = nodeId;
      inst->container = border;
      inst->image = img;
      inst->dispatcher = winrt::Microsoft::UI::Dispatching::DispatcherQueue::GetForCurrentThread();

      void* abiPtr = winrt::get_abi(inst->container);
      instances_[nodeId] = std::move(inst);
      return reinterpret_cast<ns::desktop::NsNativeViewHandle>(abiPtr);
    } catch (...) {
      return 0;
    }
  }

  void destroyView(uint32_t nodeId, ns::desktop::NsNativeViewHandle) override {
    auto it = instances_.find(nodeId);
    if (it == instances_.end()) return;
    it->second->alive->store(false);
    it->second->generation->fetch_add(1);
    try {
      if (it->second->image) it->second->image.Source(nullptr);
      if (it->second->container) it->second->container.Child(nullptr);
    } catch (...) {}
    instances_.erase(it);
  }

  void setProp(
    uint32_t nodeId, ns::desktop::NsNativeViewHandle, uint16_t propId,
    uint32_t arg0, uint32_t, const uint8_t* slabData, uint32_t slabLen
  ) override {
    auto it = instances_.find(nodeId);
    if (it == instances_.end()) return;
    auto& inst = *it->second;
    const std::string strVal = (slabData && slabLen > 0)
      ? std::string(reinterpret_cast<const char*>(slabData), slabLen)
      : std::string();

    switch (propId) {
      case PROP_SRC:
        if (inst.src != strVal) { inst.src = strVal; startAsyncLoad(inst); }
        break;
      case PROP_STRETCH:
        inst.stretch = strVal;
        applyStretch(inst);
        break;
      case PROP_DECODE_WIDTH:
        inst.decodeWidth = static_cast<int32_t>(arg0);
        break;
      case PROP_DECODE_HEIGHT:
        inst.decodeHeight = static_cast<int32_t>(arg0);
        break;
      case PROP_BACKGROUND_COLOR:
        try { if (inst.container) inst.container.Background(muxm::SolidColorBrush(argbToWinColor(arg0))); } catch (...) {}
        break;
      case PROP_BORDER_RADIUS: {
        const double r = std::max(0.0, static_cast<double>(bitsToFloat(arg0)));
        try { if (inst.container) inst.container.CornerRadius({r, r, r, r}); } catch (...) {}
        break;
      }
      default:
        break;
    }
  }

  ns_measure_size_t measure(
    uint32_t, ns::desktop::NsNativeViewHandle, float knownW, float knownH, float, float
  ) override {
    return {knownW >= 0.0f ? knownW : 64.0f, knownH >= 0.0f ? knownH : 64.0f};
  }

private:
  void applyStretch(Instance& inst) {
    if (!inst.image) return;
    try {
      if (inst.stretch == "aspectFit" || inst.stretch == "contain") inst.image.Stretch(muxm::Stretch::Uniform);
      else if (inst.stretch == "fill") inst.image.Stretch(muxm::Stretch::Fill);
      else if (inst.stretch == "none") inst.image.Stretch(muxm::Stretch::None);
      else inst.image.Stretch(muxm::Stretch::UniformToFill);
    } catch (...) {}
  }

  void startAsyncLoad(Instance& inst) {
    const uint64_t myGen = inst.generation->fetch_add(1) + 1;
    const std::string url = inst.src;
    if (url.empty()) {
      try { if (inst.image) inst.image.Source(nullptr); } catch (...) {}
      return;
    }
    if (eventCallback_) eventCallback_(inst.nodeId, "loadStart", "{\"src\":\"" + escapeJson(url) + "\"}");

    auto alive = inst.alive;
    auto genPtr = inst.generation;
    auto dispatcher = inst.dispatcher;
    const uint32_t nodeId = inst.nodeId;
    const int32_t decodeW = inst.decodeWidth;
    const int32_t decodeH = inst.decodeHeight;

    std::thread([this, nodeId, url, myGen, alive, genPtr, dispatcher, decodeW, decodeH]() {
      std::vector<uint8_t> bytes;
      std::string source, err;
      const bool ok = WinImageCacheManager::instance().fetchAndCache(url, bytes, source, err);
      if (!alive->load() || genPtr->load() != myGen || !dispatcher) return;

      dispatcher.TryEnqueue([this, nodeId, url, myGen, alive, genPtr, ok, source, err, decodeW, decodeH, bytes = std::move(bytes)]() {
        if (!alive->load() || genPtr->load() != myGen) return;
        auto it = instances_.find(nodeId);
        if (it == instances_.end() || !it->second->image) return;
        if (!ok) {
          if (eventCallback_) {
            eventCallback_(nodeId, "loadError", "{\"src\":\"" + escapeJson(url) + "\",\"error\":\"" + escapeJson(err) + "\"}");
          }
          return;
        }
        try {
          winrt::Windows::Storage::Streams::InMemoryRandomAccessStream stream;
          winrt::Windows::Storage::Streams::DataWriter writer(stream);
          writer.WriteBytes(bytes);
          writer.StoreAsync().get();
          writer.DetachStream();
          stream.Seek(0);
          muxmi::BitmapImage bmp;
          if (decodeW > 0) bmp.DecodePixelWidth(decodeW);
          if (decodeH > 0) bmp.DecodePixelHeight(decodeH);
          bmp.SetSource(stream);
          it->second->image.Source(bmp);
          if (eventCallback_) {
            eventCallback_(nodeId, "loadEnd", "{\"src\":\"" + escapeJson(url) + "\",\"source\":\"" + source + "\"}");
          }
        } catch (...) {
          if (eventCallback_) {
            eventCallback_(nodeId, "loadError", "{\"src\":\"" + escapeJson(url) + "\",\"error\":\"BitmapImage SetSource failed\"}");
          }
        }
      });
    }).detach();
  }

  ns::desktop::NsDesktopEngine* engine_ = nullptr;
  ns::desktop::NsPluginValueEventFn eventCallback_;
  std::unordered_map<uint32_t, std::unique_ptr<Instance>> instances_;
};

} // namespace ns::imagecache::win

using ns::imagecache::win::NsWinUIImageCachePlugin;
NS_REGISTER_WIDGET_PLUGIN("ns/ImageCache", NsWinUIImageCachePlugin)

extern "C" {
int ns_win_image_cache_has_item(const char* url) {
  return (url && ns::imagecache::win::WinImageCacheManager::instance().hasItem(url)) ? 1 : 0;
}
void ns_win_image_cache_prefetch(const char* url) {
  if (!url) return;
  std::string copy(url);
  ns::imagecache::win::WinImageCacheManager::instance().recordPrefetch();
  std::thread([copy]() {
    std::vector<uint8_t> bytes;
    std::string source, err;
    (void)ns::imagecache::win::WinImageCacheManager::instance().fetchAndCache(copy, bytes, source, err);
  }).detach();
}
void ns_win_image_cache_delete_item(const char* url) {
  if (url) ns::imagecache::win::WinImageCacheManager::instance().deleteItem(url);
}
void ns_win_image_cache_clear_memory() { ns::imagecache::win::WinImageCacheManager::instance().clearMemory(); }
void ns_win_image_cache_clear_all() { ns::imagecache::win::WinImageCacheManager::instance().clearAll(); }
size_t ns_win_image_cache_get_stats_json(char* outBuf, size_t outCap) {
  const std::string json = ns::imagecache::win::WinImageCacheManager::instance().statsJson();
  if (outBuf && outCap > 0u) {
    const size_t n = std::min(outCap - 1u, json.size());
    std::memcpy(outBuf, json.data(), n);
    outBuf[n] = '\0';
  }
  return json.size();
}
} // extern "C"
