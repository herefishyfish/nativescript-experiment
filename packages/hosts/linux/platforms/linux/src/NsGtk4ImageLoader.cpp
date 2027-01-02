#include "NsGtk4ImageLoader.h"

#include <arpa/inet.h>
#include <dlfcn.h>
#include <netdb.h>
#include <sys/socket.h>
#include <sys/time.h>
#include <unistd.h>

#include <algorithm>
#include <atomic>
#include <condition_variable>
#include <cstring>
#include <deque>
#include <list>
#include <mutex>
#include <thread>
#include <unordered_map>

namespace ns::desktop {

namespace {

constexpr size_t kMaxCacheBytes = 25u * 1024u * 1024u;     // 25 MB LRU cache cap
constexpr size_t kMaxDownloadBytes = 25u * 1024u * 1024u;  // 25 MB network payload cap
constexpr size_t kMaxDecodedBytes = 32u * 1024u * 1024u;   // 32 MB RGBA decoded cap
constexpr int kMaxImageDimension = 8192;                   // 8192px dimension guard
constexpr int kWorkerThreadCount = 2;

// Minimal ABI-stable libcurl.so.4 subset (loaded via dlopen — zero libcurl-dev dependency)
using CurlHandle = void;
using CurlEasyInitFn = CurlHandle* (*)();
using CurlEasyCleanupFn = void (*)(CurlHandle*);
using CurlEasyPerformFn = int (*)(CurlHandle*);
using CurlEasySetoptPtrFn = int (*)(CurlHandle*, int, const void*);
using CurlEasySetoptLongFn = int (*)(CurlHandle*, int, long);
using CurlEasyGetinfoLongFn = int (*)(CurlHandle*, int, long*);

// Stable libcurl CURLOPT / CURLINFO numeric constants
constexpr int kCurlOptWriteData = 10001;
constexpr int kCurlOptUrl = 10002;
constexpr int kCurlOptUserAgent = 10018;
constexpr int kCurlOptWriteFunction = 20011;
constexpr int kCurlOptFollowLocation = 52;
constexpr int kCurlOptMaxRedirs = 68;
constexpr int kCurlOptNoSignal = 99;
constexpr int kCurlOptTimeoutMs = 155;
constexpr int kCurlOptConnectTimeoutMs = 156;
constexpr int kCurlInfoResponseCode = 0x200002;

struct CurlApi {
  void* handle = nullptr;
  CurlEasyInitFn easyInit = nullptr;
  CurlEasyCleanupFn easyCleanup = nullptr;
  CurlEasyPerformFn easyPerform = nullptr;
  CurlEasySetoptPtrFn easySetoptPtr = nullptr;
  CurlEasySetoptLongFn easySetoptLong = nullptr;
  CurlEasyGetinfoLongFn easyGetinfoLong = nullptr;
  bool available = false;

  CurlApi() {
    static const char* kCandidates[] = {
      "libcurl.so.4",
      "libcurl-gnutls.so.4",
      "libcurl.so",
    };
    for (const char* lib : kCandidates) {
      handle = dlopen(lib, RTLD_LAZY | RTLD_LOCAL);
      if (handle) break;
    }
    if (!handle) return;
    easyInit = reinterpret_cast<CurlEasyInitFn>(dlsym(handle, "curl_easy_init"));
    easyCleanup = reinterpret_cast<CurlEasyCleanupFn>(dlsym(handle, "curl_easy_cleanup"));
    easyPerform = reinterpret_cast<CurlEasyPerformFn>(dlsym(handle, "curl_easy_perform"));
    void* setoptSym = dlsym(handle, "curl_easy_setopt");
    easySetoptPtr = reinterpret_cast<CurlEasySetoptPtrFn>(setoptSym);
    easySetoptLong = reinterpret_cast<CurlEasySetoptLongFn>(setoptSym);
    easyGetinfoLong = reinterpret_cast<CurlEasyGetinfoLongFn>(dlsym(handle, "curl_easy_getinfo"));
    available = (easyInit && easyCleanup && easyPerform && easySetoptPtr && easySetoptLong && easyGetinfoLong);
  }
};

const CurlApi& getCurlApi() {
  static CurlApi api;
  return api;
}

struct CurlWriteBuf {
  std::vector<uint8_t>* data = nullptr;
  bool overflow = false;
};

size_t curlWriteCb(char* ptr, size_t size, size_t nmemb, void* userdata) {
  auto* buf = static_cast<CurlWriteBuf*>(userdata);
  size_t total = size * nmemb;
  if (!buf || !buf->data) return 0;
  if (buf->data->size() + total > kMaxDownloadBytes) {
    buf->overflow = true;
    return 0; // Abort transfer
  }
  const auto* bytes = reinterpret_cast<const uint8_t*>(ptr);
  buf->data->insert(buf->data->end(), bytes, bytes + total);
  return total;
}

bool fetchUrlViaCurl(const std::string& url, std::vector<uint8_t>& outBytes) {
  const auto& curl = getCurlApi();
  if (!curl.available) return false;

  CurlHandle* h = curl.easyInit();
  if (!h) return false;

  CurlWriteBuf wbuf{&outBytes, false};
  curl.easySetoptPtr(h, kCurlOptUrl, url.c_str());
  curl.easySetoptPtr(h, kCurlOptUserAgent, "NativeScript-Next-GTK4/1.0");
  curl.easySetoptPtr(h, kCurlOptWriteFunction, reinterpret_cast<const void*>(&curlWriteCb));
  curl.easySetoptPtr(h, kCurlOptWriteData, &wbuf);
  curl.easySetoptLong(h, kCurlOptFollowLocation, 1L);
  curl.easySetoptLong(h, kCurlOptMaxRedirs, 5L);
  curl.easySetoptLong(h, kCurlOptNoSignal, 1L);
  curl.easySetoptLong(h, kCurlOptConnectTimeoutMs, 8000L);
  curl.easySetoptLong(h, kCurlOptTimeoutMs, 15000L);

  int rc = curl.easyPerform(h);
  long httpCode = 0;
  curl.easyGetinfoLong(h, kCurlInfoResponseCode, &httpCode);
  curl.easyCleanup(h);

  if (rc != 0 || wbuf.overflow || httpCode < 200 || httpCode >= 300 || outBytes.empty()) {
    outBytes.clear();
    return false;
  }
  return true;
}

// Fallback plain HTTP/1.1 GET over POSIX TCP sockets when libcurl.so.4 is unavailable
bool fetchHttpViaSocket(const std::string& url, std::vector<uint8_t>& outBytes) {
  if (url.rfind("http://", 0) != 0) return false;
  std::string rest = url.substr(7);
  size_t slash = rest.find('/');
  std::string hostPort = (slash == std::string::npos) ? rest : rest.substr(0, slash);
  std::string path = (slash == std::string::npos) ? "/" : rest.substr(slash);

  std::string host = hostPort;
  std::string port = "80";
  size_t colon = hostPort.rfind(':');
  if (colon != std::string::npos) {
    host = hostPort.substr(0, colon);
    port = hostPort.substr(colon + 1);
  }
  if (host.empty()) return false;

  addrinfo hints{};
  hints.ai_family = AF_UNSPEC;
  hints.ai_socktype = SOCK_STREAM;
  addrinfo* res = nullptr;
  if (getaddrinfo(host.c_str(), port.c_str(), &hints, &res) != 0 || !res) {
    return false;
  }

  int fd = -1;
  for (addrinfo* p = res; p; p = p->ai_next) {
    fd = socket(p->ai_family, p->ai_socktype, p->ai_protocol);
    if (fd < 0) continue;
    timeval tv{8, 0};
    setsockopt(fd, SOL_SOCKET, SO_RCVTIMEO, &tv, sizeof(tv));
    setsockopt(fd, SOL_SOCKET, SO_SNDTIMEO, &tv, sizeof(tv));
    if (connect(fd, p->ai_addr, p->ai_addrlen) == 0) break;
    close(fd);
    fd = -1;
  }
  freeaddrinfo(res);
  if (fd < 0) return false;

  std::string req =
    "GET " + path + " HTTP/1.1\r\nHost: " + hostPort +
    "\r\nUser-Agent: NativeScript-Next-GTK4/1.0\r\nConnection: close\r\n\r\n";
  if (send(fd, req.data(), req.size(), 0) < 0) {
    close(fd);
    return false;
  }

  std::vector<uint8_t> raw;
  uint8_t chunk[8192];
  for (;;) {
    ssize_t n = recv(fd, chunk, sizeof(chunk), 0);
    if (n <= 0) break;
    if (raw.size() + static_cast<size_t>(n) > kMaxDownloadBytes + 16384u) {
      close(fd);
      return false;
    }
    raw.insert(raw.end(), chunk, chunk + n);
  }
  close(fd);

  const char* sep = "\r\n\r\n";
  auto it = std::search(raw.begin(), raw.end(), sep, sep + 4);
  if (it == raw.end()) return false;
  std::string header(raw.begin(), it);
  if (header.find(" 200 ") == std::string::npos && header.find(" 200\r") == std::string::npos) {
    return false;
  }
  outBytes.assign(it + 4, raw.end());
  return !outBytes.empty();
}

GdkTexture* decodeTextureGuarded(const std::vector<uint8_t>& bytes, size_t& outEstimatedBytes) {
  outEstimatedBytes = 0;
  if (bytes.empty() || bytes.size() > kMaxDownloadBytes) return nullptr;

  GBytes* gb = g_bytes_new(bytes.data(), bytes.size());
  if (!gb) return nullptr;
  GError* err = nullptr;
  GdkTexture* tex = gdk_texture_new_from_bytes(gb, &err);
  g_bytes_unref(gb);
  if (err) g_error_free(err);
  if (!tex) return nullptr;

  int w = gdk_texture_get_width(tex);
  int h = gdk_texture_get_height(tex);
  if (w <= 0 || h <= 0 || w > kMaxImageDimension || h > kMaxImageDimension) {
    g_object_unref(tex);
    return nullptr;
  }
  size_t decoded = static_cast<size_t>(w) * static_cast<size_t>(h) * 4u;
  if (decoded > kMaxDecodedBytes) {
    g_object_unref(tex);
    return nullptr;
  }
  outEstimatedBytes = decoded;
  return tex;
}

bool isRemoteUrl(const std::string& src) {
  return src.rfind("http://", 0) == 0 || src.rfind("https://", 0) == 0;
}

} // namespace

struct NsGtk4ImageLoader::Impl {
  struct CacheEntry {
    std::string key;
    GdkTexture* texture = nullptr; // owned ref
    size_t bytes = 0;
    float natW = 0.0f;
    float natH = 0.0f;
  };

  struct Job {
    std::string url;
    CompletionFn callback;
  };

  struct IdleDelivery {
    std::string url;
    GdkTexture* texture = nullptr; // owned ref
    float natW = 0.0f;
    float natH = 0.0f;
    CompletionFn callback;
  };

  mutable std::mutex cacheMu;
  std::list<CacheEntry> lruList;
  std::unordered_map<std::string, std::list<CacheEntry>::iterator> cacheMap;
  size_t totalCacheBytes = 0;

  std::mutex queueMu;
  std::condition_variable queueCv;
  std::deque<Job> queue;
  std::atomic<bool> stopping{false};
  std::vector<std::thread> workers;

  Impl() {
    workers.reserve(kWorkerThreadCount);
    for (int i = 0; i < kWorkerThreadCount; ++i) {
      workers.emplace_back([this]() { workerLoop(); });
    }
  }

  ~Impl() {
    stopping.store(true);
    queueCv.notify_all();
    for (auto& t : workers) {
      if (t.joinable()) t.join();
    }
    clearCache();
  }

  GdkTexture* lookupCache(const std::string& key, float& outW, float& outH) {
    std::lock_guard<std::mutex> lock(cacheMu);
    auto it = cacheMap.find(key);
    if (it == cacheMap.end()) return nullptr;
    lruList.splice(lruList.begin(), lruList, it->second);
    outW = it->second->natW;
    outH = it->second->natH;
    return GDK_TEXTURE(g_object_ref(it->second->texture));
  }

  void insertCache(const std::string& key, GdkTexture* tex, size_t bytes, float w, float h) {
    if (!tex || bytes > kMaxCacheBytes) return;
    std::lock_guard<std::mutex> lock(cacheMu);
    auto existing = cacheMap.find(key);
    if (existing != cacheMap.end()) {
      totalCacheBytes -= existing->second->bytes;
      if (existing->second->texture) g_object_unref(existing->second->texture);
      lruList.erase(existing->second);
      cacheMap.erase(existing);
    }
    while (totalCacheBytes + bytes > kMaxCacheBytes && !lruList.empty()) {
      auto& back = lruList.back();
      totalCacheBytes -= back.bytes;
      if (back.texture) g_object_unref(back.texture);
      cacheMap.erase(back.key);
      lruList.pop_back();
    }
    lruList.push_front(CacheEntry{key, GDK_TEXTURE(g_object_ref(tex)), bytes, w, h});
    cacheMap[key] = lruList.begin();
    totalCacheBytes += bytes;
  }

  void clearCache() {
    std::lock_guard<std::mutex> lock(cacheMu);
    for (auto& entry : lruList) {
      if (entry.texture) g_object_unref(entry.texture);
    }
    lruList.clear();
    cacheMap.clear();
    totalCacheBytes = 0;
  }

  static gboolean idleDeliverCb(gpointer userData) {
    auto* msg = static_cast<IdleDelivery*>(userData);
    if (msg) {
      if (msg->callback) {
        msg->callback(msg->texture, msg->natW, msg->natH);
      }
      if (msg->texture) {
        g_object_unref(msg->texture);
      }
      delete msg;
    }
    return G_SOURCE_REMOVE;
  }

  void workerLoop() {
    for (;;) {
      Job job;
      {
        std::unique_lock<std::mutex> lock(queueMu);
        queueCv.wait(lock, [this]() { return stopping.load() || !queue.empty(); });
        if (stopping.load()) return;
        job = std::move(queue.front());
        queue.pop_front();
      }

      float natW = 0.0f;
      float natH = 0.0f;
      GdkTexture* tex = lookupCache(job.url, natW, natH);
      if (!tex) {
        std::vector<uint8_t> raw;
        bool fetched = fetchUrlViaCurl(job.url, raw);
        if (!fetched && job.url.rfind("http://", 0) == 0) {
          fetched = fetchHttpViaSocket(job.url, raw);
        }
        if (fetched && !raw.empty()) {
          size_t estBytes = 0;
          tex = decodeTextureGuarded(raw, estBytes);
          if (tex) {
            natW = static_cast<float>(gdk_texture_get_width(tex));
            natH = static_cast<float>(gdk_texture_get_height(tex));
            insertCache(job.url, tex, estBytes, natW, natH);
          }
        }
      }

      auto* delivery = new IdleDelivery{
        job.url,
        tex,
        natW,
        natH,
        std::move(job.callback),
      };
      g_idle_add(idleDeliverCb, delivery);
    }
  }
};

NsGtk4ImageLoader::NsGtk4ImageLoader() : impl_(new Impl()) {}
NsGtk4ImageLoader::~NsGtk4ImageLoader() { delete impl_; }

NsGtk4ImageLoader& NsGtk4ImageLoader::instance() {
  static NsGtk4ImageLoader loader;
  return loader;
}

bool NsGtk4ImageLoader::decodeBase64DataUri(const std::string& uri, std::vector<uint8_t>& out) {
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

void NsGtk4ImageLoader::load(const std::string& src, CompletionFn onReady) {
  if (src.empty() || !onReady) return;

  float cachedW = 0.0f;
  float cachedH = 0.0f;
  if (GdkTexture* hit = impl_->lookupCache(src, cachedW, cachedH)) {
    onReady(hit, cachedW, cachedH);
    g_object_unref(hit);
    return;
  }

  if (isRemoteUrl(src)) {
    {
      std::lock_guard<std::mutex> lock(impl_->queueMu);
      if (impl_->queue.size() < 256) {
        impl_->queue.push_back(Impl::Job{src, std::move(onReady)});
      }
    }
    impl_->queueCv.notify_one();
    return;
  }

  // Synchronous decode for data: URI and local files
  GdkTexture* tex = nullptr;
  size_t estBytes = 0;
  if (src.rfind("data:", 0) == 0) {
    std::vector<uint8_t> bytes;
    if (decodeBase64DataUri(src, bytes)) {
      tex = decodeTextureGuarded(bytes, estBytes);
    }
  } else {
    std::string filePath = src;
    if (filePath.rfind("file://", 0) == 0) filePath = filePath.substr(7);
    GError* err = nullptr;
    GdkTexture* rawTex = gdk_texture_new_from_filename(filePath.c_str(), &err);
    if (err) g_error_free(err);
    if (rawTex) {
      int w = gdk_texture_get_width(rawTex);
      int h = gdk_texture_get_height(rawTex);
      if (w > 0 && h > 0 && w <= kMaxImageDimension && h <= kMaxImageDimension) {
        size_t decoded = static_cast<size_t>(w) * static_cast<size_t>(h) * 4u;
        if (decoded <= kMaxDecodedBytes) {
          tex = rawTex;
          estBytes = decoded;
        } else {
          g_object_unref(rawTex);
        }
      } else {
        g_object_unref(rawTex);
      }
    }
  }

  if (tex) {
    float natW = static_cast<float>(gdk_texture_get_width(tex));
    float natH = static_cast<float>(gdk_texture_get_height(tex));
    impl_->insertCache(src, tex, estBytes, natW, natH);
    onReady(tex, natW, natH);
    g_object_unref(tex);
  } else {
    onReady(nullptr, 0.0f, 0.0f);
  }
}

void NsGtk4ImageLoader::clearCache() {
  impl_->clearCache();
}

size_t NsGtk4ImageLoader::cachedBytes() const {
  std::lock_guard<std::mutex> lock(impl_->cacheMu);
  return impl_->totalCacheBytes;
}

} // namespace ns::desktop
