#include <gdk-pixbuf/gdk-pixbuf.h>
#include <gtk/gtk.h>

#include "NsDesktopEngine.h"
#include "NsPlatformBackend.h"

#include <dirent.h>
#include <dlfcn.h>
#include <sys/stat.h>
#include <unistd.h>

#include <algorithm>
#include <atomic>
#include <cctype>
#include <cstdint>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <filesystem>
#include <fstream>
#include <memory>
#include <mutex>
#include <sstream>
#include <string>
#include <string_view>
#include <thread>
#include <unordered_map>
#include <utility>
#include <vector>

namespace ns::imagecache::linux_gtk {

namespace {

constexpr uint32_t kMaxImageDimension = 8192u;
constexpr uint64_t kMaxImagePixels = 64000000ull; // 64 MP
constexpr size_t kMaxResponseBytes = 25u * 1024u * 1024u;
constexpr size_t kDefaultTextureBudgetBytes = 64u * 1024u * 1024u;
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

float bitsToFloat(uint32_t bits) noexcept {
  float f = 0.0f;
  std::memcpy(&f, &bits, sizeof(float));
  return f;
}

void loadCssString(GtkCssProvider* provider, const std::string& css) {
  if (!provider) return;
#if GTK_CHECK_VERSION(4, 12, 0)
  gtk_css_provider_load_from_string(provider, css.c_str());
#else
  gtk_css_provider_load_from_data(provider, css.c_str(), static_cast<gssize>(css.size()));
#endif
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

bool isHttpOrHttpsUrl(const std::string& url) {
  auto eqPrefix = [&](const char* pfx, size_t n) {
    if (url.size() < n) return false;
    for (size_t i = 0; i < n; ++i) {
      if (std::tolower(static_cast<unsigned char>(url[i])) != pfx[i]) return false;
    }
    return true;
  };
  return eqPrefix("http://", 7u) || eqPrefix("https://", 8u);
}

std::filesystem::path resolveXdgCacheDir() {
  std::filesystem::path base;
  if (const char* xdg = std::getenv("XDG_CACHE_HOME"); xdg && xdg[0] != '\0') {
    base = std::filesystem::path(xdg) / "ns-image-cache";
  } else if (const char* home = std::getenv("HOME"); home && home[0] != '\0') {
    base = std::filesystem::path(home) / ".cache" / "ns-image-cache";
  } else {
    base = std::filesystem::temp_directory_path() / "ns-image-cache";
  }
  std::error_code ec;
  std::filesystem::create_directories(base, ec);
  return base;
}

// ============================================================================
// Platform GdkPixbufLoader Header Inspection & Decompression-Bomb Guard
// ============================================================================

struct HeaderCheckResult {
  bool valid = false;
  uint32_t width = 0;
  uint32_t height = 0;
  std::string error;
};

HeaderCheckResult finalizeDims(uint32_t w, uint32_t h) {
  if (w == 0u || h == 0u) return {false, w, h, "Zero image dimensions"};
  if (w > kMaxImageDimension || h > kMaxImageDimension) return {false, w, h, "Dimension exceeds 8192px"};
  if (static_cast<uint64_t>(w) * h > kMaxImagePixels) return {false, w, h, "Exceeds 64MP bomb guard"};
  return {true, w, h, ""};
}

struct PixbufSizeProbe {
  bool gotSize = false;
  int width = 0;
  int height = 0;
};

void onPixbufSizePrepared(GdkPixbufLoader* loader, gint width, gint height, gpointer userData) {
  auto* probe = static_cast<PixbufSizeProbe*>(userData);
  if (!probe || probe->gotSize) return;
  probe->gotSize = true;
  probe->width = width;
  probe->height = height;
  // Clamp output to 1x1 so header inspection never allocates a full pixel buffer.
  gdk_pixbuf_loader_set_size(loader, 1, 1);
}

HeaderCheckResult validateImageHeader(const uint8_t* d, size_t len) {
  if (!d || len == 0u) return {false, 0, 0, "Empty image payload"};
  GdkPixbufLoader* loader = gdk_pixbuf_loader_new();
  if (!loader) return {false, 0, 0, "gdk_pixbuf_loader_new failed"};

  PixbufSizeProbe probe;
  g_signal_connect(loader, "size-prepared", G_CALLBACK(onPixbufSizePrepared), &probe);

  GError* gerr = nullptr;
  size_t offset = 0u;
  bool writeOk = true;
  while (offset < len && !probe.gotSize) {
    const size_t step = (offset < 256u) ? 64u : 4096u;
    const size_t chunk = std::min(step, len - offset);
    if (!gdk_pixbuf_loader_write(loader, reinterpret_cast<const guchar*>(d + offset), chunk, &gerr)) {
      writeOk = false;
      break;
    }
    offset += chunk;
  }

  if (writeOk && !probe.gotSize) {
    (void)gdk_pixbuf_loader_close(loader, &gerr);
  } else {
    (void)gdk_pixbuf_loader_close(loader, nullptr);
  }
  g_object_unref(loader);

  std::string errMsg;
  if (gerr) {
    if (gerr->message) errMsg = gerr->message;
    g_error_free(gerr);
  }
  if (!probe.gotSize) {
    return {false, 0, 0, errMsg.empty() ? "Unsupported or corrupt image header" : errMsg};
  }
  if (probe.width <= 0 || probe.height <= 0) {
    return {false, 0, 0, "Zero image dimensions"};
  }
  return finalizeDims(static_cast<uint32_t>(probe.width), static_cast<uint32_t>(probe.height));
}

// ============================================================================
// Dynamic dlopen("libcurl.so.4") HTTP Fetcher
// ============================================================================

struct DynamicLibCurl {
  using EasyInitFn = void* (*)();
  using EasySetOptFn = int (*)(void*, int, ...);
  using EasyPerformFn = int (*)(void*);
  using EasyGetInfoFn = int (*)(void*, int, ...);
  using EasyCleanupFn = void (*)(void*);

  static constexpr int kOptUrl = 10002, kOptWriteData = 10001, kOptWriteFn = 20011;
  static constexpr int kOptFollow = 52, kOptMaxRedirs = 68, kOptTimeout = 13;
  static constexpr int kOptConnectTimeout = 78, kOptNoSignal = 99, kOptUserAgent = 10018;
  static constexpr int kOptProtocols = 181, kOptRedirProtocols = 182;
  static constexpr int kOptProtocolsStr = 10318, kOptRedirProtocolsStr = 10319;
  static constexpr long kProtoHttpHttps = (1L << 0) | (1L << 1); // CURLPROTO_HTTP | CURLPROTO_HTTPS
  static constexpr int kInfoResponseCode = 0x200002;

  void* handle = nullptr;
  EasyInitFn easyInit = nullptr;
  EasySetOptFn easySetOpt = nullptr;
  EasyPerformFn easyPerform = nullptr;
  EasyGetInfoFn easyGetInfo = nullptr;
  EasyCleanupFn easyCleanup = nullptr;

  static DynamicLibCurl& instance() { static DynamicLibCurl api; return api; }
  bool available() const noexcept {
    return handle && easyInit && easySetOpt && easyPerform && easyGetInfo && easyCleanup;
  }

private:
  DynamicLibCurl() {
    handle = ::dlopen("libcurl.so.4", RTLD_LAZY | RTLD_LOCAL);
    if (!handle) return;
    easyInit = reinterpret_cast<EasyInitFn>(::dlsym(handle, "curl_easy_init"));
    easySetOpt = reinterpret_cast<EasySetOptFn>(::dlsym(handle, "curl_easy_setopt"));
    easyPerform = reinterpret_cast<EasyPerformFn>(::dlsym(handle, "curl_easy_perform"));
    easyGetInfo = reinterpret_cast<EasyGetInfoFn>(::dlsym(handle, "curl_easy_getinfo"));
    easyCleanup = reinterpret_cast<EasyCleanupFn>(::dlsym(handle, "curl_easy_cleanup"));
  }
};

struct CurlWriteState { std::vector<uint8_t>* out = nullptr; bool overflowed = false; };

size_t curlWriteCallback(char* ptr, size_t size, size_t nmemb, void* userdata) {
  auto* st = static_cast<CurlWriteState*>(userdata);
  if (!st || !st->out || size == 0u || nmemb == 0u) return 0u;
  if (nmemb > (kMaxResponseBytes / size) || st->out->size() + (size * nmemb) > kMaxResponseBytes) {
    st->overflowed = true;
    return 0u;
  }
  const size_t total = size * nmemb;
  const auto* bytes = reinterpret_cast<const uint8_t*>(ptr);
  st->out->insert(st->out->end(), bytes, bytes + total);
  return total;
}

bool fetchRemoteBytesCurl(const std::string& url, std::vector<uint8_t>& outBytes, std::string& outErr) {
  outBytes.clear();
  if (!isHttpOrHttpsUrl(url)) { outErr = "Blocked non-HTTP(S) URL"; return false; }
  auto& curl = DynamicLibCurl::instance();
  if (!curl.available()) { outErr = "libcurl.so.4 unavailable"; return false; }
  void* easy = curl.easyInit();
  if (!easy) { outErr = "curl_easy_init failed"; return false; }

  CurlWriteState st{&outBytes, false};
  curl.easySetOpt(easy, DynamicLibCurl::kOptUrl, url.c_str());
  curl.easySetOpt(easy, DynamicLibCurl::kOptWriteFn, &curlWriteCallback);
  curl.easySetOpt(easy, DynamicLibCurl::kOptWriteData, &st);
  // Restrict both initial and redirected protocols to HTTP/HTTPS (blocks file://, gopher://, etc.)
  const bool redirRestricted =
    (curl.easySetOpt(easy, DynamicLibCurl::kOptRedirProtocolsStr, "http,https") == 0) ||
    (curl.easySetOpt(easy, DynamicLibCurl::kOptRedirProtocols, DynamicLibCurl::kProtoHttpHttps) == 0);
  if (curl.easySetOpt(easy, DynamicLibCurl::kOptProtocolsStr, "http,https") != 0) {
    (void)curl.easySetOpt(easy, DynamicLibCurl::kOptProtocols, DynamicLibCurl::kProtoHttpHttps);
  }
  curl.easySetOpt(easy, DynamicLibCurl::kOptFollow, redirRestricted ? 1L : 0L);
  curl.easySetOpt(easy, DynamicLibCurl::kOptMaxRedirs, 5L);
  curl.easySetOpt(easy, DynamicLibCurl::kOptConnectTimeout, 5L);
  curl.easySetOpt(easy, DynamicLibCurl::kOptTimeout, 15L);
  curl.easySetOpt(easy, DynamicLibCurl::kOptNoSignal, 1L);
  curl.easySetOpt(easy, DynamicLibCurl::kOptUserAgent, "NativeScriptImageCache/1.0");

  const int rc = curl.easyPerform(easy);
  long httpCode = 0;
  curl.easyGetInfo(easy, DynamicLibCurl::kInfoResponseCode, &httpCode);
  curl.easyCleanup(easy);

  if (st.overflowed) { outBytes.clear(); outErr = "Response exceeded 25MB cap"; return false; }
  if (rc != 0) { outBytes.clear(); outErr = "libcurl error " + std::to_string(rc); return false; }
  if (httpCode < 200 || httpCode >= 300) { outBytes.clear(); outErr = "HTTP status " + std::to_string(httpCode); return false; }
  return !outBytes.empty();
}

// ============================================================================
// GdkTexture Memory LRU + XDG Disk LRU Manager
// ============================================================================

struct TextureNode {
  std::string key;
  GdkTexture* texture = nullptr;
  size_t pixelBytes = 0;
  TextureNode* prev = nullptr;
  TextureNode* next = nullptr;
};

struct DiskNode {
  std::string key;
  std::string filename;
  size_t sizeBytes = 0;
  DiskNode* prev = nullptr;
  DiskNode* next = nullptr;
};

class GtkImageCacheManager {
public:
  static GtkImageCacheManager& instance() { static GtkImageCacheManager mgr; return mgr; }

  GdkTexture* getTexture(const std::string& url) {
    std::lock_guard<std::mutex> lock(mu_);
    auto it = texMap_.find(url);
    if (it == texMap_.end()) return nullptr;
    listDetach(texHead_, texTail_, it->second);
    listAttachFront(texHead_, texTail_, it->second);
    ++memoryHits_;
    return GDK_TEXTURE(g_object_ref(it->second->texture));
  }

  void putTexture(const std::string& url, GdkTexture* texture, uint32_t w, uint32_t h) {
    if (url.empty() || !texture) return;
    const size_t cost = std::max<size_t>(4096u, static_cast<size_t>(w) * h * 4u);
    if (cost > texBudget_) return;
    std::lock_guard<std::mutex> lock(mu_);
    auto it = texMap_.find(url);
    if (it != texMap_.end()) {
      TextureNode* n = it->second;
      texBytes_ = (n->pixelBytes <= texBytes_) ? (texBytes_ - n->pixelBytes) : 0u;
      g_object_unref(n->texture);
      n->texture = GDK_TEXTURE(g_object_ref(texture));
      n->pixelBytes = cost;
      texBytes_ += cost;
      listDetach(texHead_, texTail_, n);
      listAttachFront(texHead_, texTail_, n);
    } else {
      auto* n = new TextureNode{url, GDK_TEXTURE(g_object_ref(texture)), cost, nullptr, nullptr};
      texBytes_ += cost;
      texMap_.emplace(n->key, n);
      listAttachFront(texHead_, texTail_, n);
    }
    while (texBytes_ > texBudget_ && texTail_) evictTexTailLocked();
  }

  bool getDiskBytes(const std::string& url, std::vector<uint8_t>& outBytes) {
    const std::string diskKey = diskCacheFilename(url);
    std::filesystem::path fullPath;
    {
      std::lock_guard<std::mutex> lock(mu_);
      auto it = diskMap_.find(diskKey);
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

  bool putDiskBytes(const std::string& url, const std::vector<uint8_t>& bytes) {
    if (url.empty() || bytes.empty() || bytes.size() > diskBudget_) return false;
    const std::string filename = fnv1a64Hex(url) + ".img";
    const auto finalPath = cacheDir_ / filename;
    const auto tmpPath =
      cacheDir_ / (filename + ".tmp." + std::to_string(::getpid()) + "." + std::to_string(++tmpSeq_));
    {
      std::ofstream ofs(tmpPath, std::ios::binary | std::ios::trunc);
      if (!ofs.is_open()) return false;
      ofs.write(reinterpret_cast<const char*>(bytes.data()), static_cast<std::streamsize>(bytes.size()));
      ofs.flush();
      if (!ofs.good()) { ofs.close(); std::error_code ec; std::filesystem::remove(tmpPath, ec); return false; }
    }
    if (std::rename(tmpPath.c_str(), finalPath.c_str()) != 0) {
      std::error_code ec;
      std::filesystem::remove(tmpPath, ec);
      return false;
    }
    std::lock_guard<std::mutex> lock(mu_);
    auto it = diskMap_.find(filename);
    if (it != diskMap_.end()) {
      diskBytes_ = (it->second->sizeBytes <= diskBytes_) ? (diskBytes_ - it->second->sizeBytes) : 0u;
      it->second->filename = filename;
      it->second->sizeBytes = bytes.size();
      diskBytes_ += bytes.size();
      listDetach(diskHead_, diskTail_, it->second);
      listAttachFront(diskHead_, diskTail_, it->second);
    } else {
      auto* n = new DiskNode{filename, filename, bytes.size(), nullptr, nullptr};
      diskBytes_ += bytes.size();
      diskMap_.emplace(n->key, n);
      listAttachFront(diskHead_, diskTail_, n);
    }
    while (diskBytes_ > diskBudget_ && diskTail_) evictDiskTailLocked();
    return true;
  }

  bool fetchValidatedBytes(
    const std::string& url, std::vector<uint8_t>& outBytes,
    HeaderCheckResult& outHdr, std::string& outSource, std::string& outErr
  ) {
    if (getDiskBytes(url, outBytes)) {
      outHdr = validateImageHeader(outBytes.data(), outBytes.size());
      if (outHdr.valid) { outSource = "disk"; return true; }
      deleteItem(url);
    }
    if (!fetchRemoteBytesCurl(url, outBytes, outErr)) { ++failedLoads_; return false; }
    outHdr = validateImageHeader(outBytes.data(), outBytes.size());
    if (!outHdr.valid) { ++failedLoads_; outBytes.clear(); outErr = outHdr.error; return false; }
    (void)putDiskBytes(url, outBytes);
    ++networkLoads_;
    outSource = "network";
    return true;
  }

  bool hasItem(const std::string& url) {
    const std::string diskKey = diskCacheFilename(url);
    std::lock_guard<std::mutex> lock(mu_);
    if (texMap_.find(url) != texMap_.end()) return true;
    auto it = diskMap_.find(diskKey);
    if (it == diskMap_.end()) return false;
    std::error_code ec;
    return std::filesystem::is_regular_file(cacheDir_ / it->second->filename, ec);
  }

  void deleteItem(const std::string& url) {
    const std::string diskKey = diskCacheFilename(url);
    std::lock_guard<std::mutex> lock(mu_);
    if (auto tit = texMap_.find(url); tit != texMap_.end()) {
      TextureNode* n = tit->second;
      listDetach(texHead_, texTail_, n);
      texMap_.erase(tit);
      texBytes_ = (n->pixelBytes <= texBytes_) ? (texBytes_ - n->pixelBytes) : 0u;
      if (n->texture) g_object_unref(n->texture);
      delete n;
    }
    if (auto dit = diskMap_.find(diskKey); dit != diskMap_.end()) {
      DiskNode* n = dit->second;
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
    for (TextureNode* cur = texHead_; cur != nullptr;) {
      TextureNode* next = cur->next;
      if (cur->texture) g_object_unref(cur->texture);
      delete cur;
      cur = next;
    }
    texHead_ = texTail_ = nullptr;
    texMap_.clear();
    texBytes_ = 0;
  }

  void clearAll() {
    clearMemory();
    std::lock_guard<std::mutex> lock(mu_);
    std::error_code ec;
    for (DiskNode* cur = diskHead_; cur != nullptr;) {
      DiskNode* next = cur->next;
      std::filesystem::remove(cacheDir_ / cur->filename, ec);
      delete cur;
      cur = next;
    }
    diskHead_ = diskTail_ = nullptr;
    diskMap_.clear();
    diskBytes_ = 0;
    memoryHits_ = diskHits_ = networkLoads_ = failedLoads_ = prefetchCount_ = 0;
  }

  void recordPrefetch() { ++prefetchCount_; }

  std::string statsJson() const {
    std::lock_guard<std::mutex> lock(mu_);
    std::ostringstream oss;
    oss << "{\"engine\":\"linux\",\"diskBytes\":" << diskBytes_
        << ",\"diskFiles\":" << diskMap_.size()
        << ",\"memoryHits\":" << memoryHits_.load()
        << ",\"diskHits\":" << diskHits_.load()
        << ",\"networkLoads\":" << networkLoads_.load()
        << ",\"failedLoads\":" << failedLoads_.load()
        << ",\"prefetchCount\":" << prefetchCount_.load() << "}";
    return oss.str();
  }

private:
  static std::string diskCacheFilename(const std::string& url) {
    return fnv1a64Hex(url) + ".img";
  }

  GtkImageCacheManager() : cacheDir_(resolveXdgCacheDir()) {
    scanExistingDiskCache();
  }

  void scanExistingDiskCache() {
    DIR* dir = ::opendir(cacheDir_.c_str());
    if (!dir) return;
    struct DiskEntry { std::string name; size_t sizeBytes; time_t mtime; };
    std::vector<DiskEntry> entries;
    while (struct dirent* ent = ::readdir(dir)) {
      std::string name(ent->d_name);
      if (name.size() <= 4u || name.compare(name.size() - 4u, 4u, ".img") != 0) continue;
      const auto fullPath = cacheDir_ / name;
      struct stat st {};
      if (::stat(fullPath.c_str(), &st) != 0 || !S_ISREG(st.st_mode) || st.st_size <= 0) continue;
      entries.push_back({std::move(name), static_cast<size_t>(st.st_size), st.st_mtime});
    }
    ::closedir(dir);
    std::sort(entries.begin(), entries.end(), [](const DiskEntry& a, const DiskEntry& b) {
      return a.mtime < b.mtime;
    });
    for (const auto& entry : entries) {
      auto* n = new DiskNode{entry.name, entry.name, entry.sizeBytes, nullptr, nullptr};
      diskBytes_ += entry.sizeBytes;
      diskMap_.emplace(n->key, n);
      listAttachFront(diskHead_, diskTail_, n);
    }
    while (diskBytes_ > diskBudget_ && diskTail_) evictDiskTailLocked();
  }

  void evictTexTailLocked() noexcept {
    TextureNode* v = texTail_;
    listDetach(texHead_, texTail_, v);
    texMap_.erase(v->key);
    texBytes_ = (v->pixelBytes <= texBytes_) ? (texBytes_ - v->pixelBytes) : 0u;
    if (v->texture) g_object_unref(v->texture);
    delete v;
  }

  void evictDiskTailLocked() {
    DiskNode* v = diskTail_;
    listDetach(diskHead_, diskTail_, v);
    diskMap_.erase(v->key);
    diskBytes_ = (v->sizeBytes <= diskBytes_) ? (diskBytes_ - v->sizeBytes) : 0u;
    std::error_code ec;
    std::filesystem::remove(cacheDir_ / v->filename, ec);
    delete v;
  }

  mutable std::mutex mu_;
  std::filesystem::path cacheDir_;
  size_t texBudget_ = kDefaultTextureBudgetBytes;
  size_t diskBudget_ = kDefaultDiskBudgetBytes;
  size_t texBytes_ = 0;
  size_t diskBytes_ = 0;
  TextureNode* texHead_ = nullptr;
  TextureNode* texTail_ = nullptr;
  DiskNode* diskHead_ = nullptr;
  DiskNode* diskTail_ = nullptr;
  std::unordered_map<std::string, TextureNode*> texMap_;
  std::unordered_map<std::string, DiskNode*> diskMap_;
  std::atomic<uint64_t> tmpSeq_{0}, memoryHits_{0}, diskHits_{0}, networkLoads_{0}, failedLoads_{0}, prefetchCount_{0};
};

} // namespace

// ============================================================================
// NsGtk4ImageCachePlugin — Real GTK4 `ns/ImageCache` Dynamic Widget Plugin
// ============================================================================

class NsGtk4ImageCachePlugin final : public ns::desktop::NsDesktopWidgetPlugin {
public:
  struct Instance {
    uint32_t nodeId = 0;
    GtkWidget* picture = nullptr;
    GtkCssProvider* cssProvider = nullptr;
    std::string cssClass;
    std::string src;
    std::string stretch = "aspectFill";
    bool hasCustomBg = false;
    uint32_t bgArgb = 0;
    float borderRadius = 0.0f;
    std::shared_ptr<std::atomic<uint64_t>> generation = std::make_shared<std::atomic<uint64_t>>(0);
    std::shared_ptr<std::atomic<bool>> alive = std::make_shared<std::atomic<bool>>(true);
  };

  struct IdleDelivery {
    NsGtk4ImageCachePlugin* owner = nullptr;
    uint32_t nodeId = 0;
    uint64_t expectedGen = 0;
    std::shared_ptr<std::atomic<uint64_t>> generation;
    std::shared_ptr<std::atomic<bool>> alive;
    std::string url, source, error;
    std::vector<uint8_t> bytes;
    uint32_t width = 0, height = 0;
    bool ok = false;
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
    GtkWidget* pic = gtk_picture_new();
    if (!pic) return 0;
    g_object_ref_sink(pic);
    auto inst = std::make_unique<Instance>();
    inst->nodeId = nodeId;
    inst->picture = pic;
    inst->cssClass = "ns-imgcache-" + std::to_string(nodeId);
    gtk_widget_add_css_class(pic, inst->cssClass.c_str());
    applyStretch(*inst);
    instances_[nodeId] = std::move(inst);
    return reinterpret_cast<ns::desktop::NsNativeViewHandle>(pic);
  }

  void destroyView(uint32_t nodeId, ns::desktop::NsNativeViewHandle) override {
    auto it = instances_.find(nodeId);
    if (it == instances_.end()) return;
    auto& inst = *it->second;
    inst.alive->store(false);
    inst.generation->fetch_add(1);
    if (inst.cssProvider) {
      if (GdkDisplay* d = gdk_display_get_default()) {
        gtk_style_context_remove_provider_for_display(d, GTK_STYLE_PROVIDER(inst.cssProvider));
      }
      g_object_unref(inst.cssProvider);
    }
    if (inst.picture) {
      gtk_picture_set_paintable(GTK_PICTURE(inst.picture), nullptr);
      g_object_unref(inst.picture);
    }
    instances_.erase(it);
  }

  void setProp(
    uint32_t nodeId, ns::desktop::NsNativeViewHandle, uint16_t propId,
    uint32_t arg0, uint32_t, const uint8_t* slabData, uint32_t slabLen
  ) override {
    auto it = instances_.find(nodeId);
    if (it == instances_.end() || !it->second->picture) return;
    auto& inst = *it->second;
    const std::string strVal = (slabData && slabLen > 0)
      ? std::string(reinterpret_cast<const char*>(slabData), slabLen)
      : std::string();

    switch (propId) {
      case PROP_SRC:
        if (inst.src != strVal) { inst.src = strVal; startLoad(inst); }
        break;
      case PROP_STRETCH:
        inst.stretch = strVal;
        applyStretch(inst);
        break;
      case PROP_BACKGROUND_COLOR:
        inst.hasCustomBg = true;
        inst.bgArgb = arg0;
        applyStyle(inst);
        break;
      case PROP_BORDER_RADIUS:
        inst.borderRadius = std::max(0.0f, bitsToFloat(arg0));
        applyStyle(inst);
        break;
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
    if (!inst.picture) return;
#if GTK_CHECK_VERSION(4, 8, 0)
    GtkContentFit fit = GTK_CONTENT_FIT_COVER;
    if (inst.stretch == "aspectFit" || inst.stretch == "contain") fit = GTK_CONTENT_FIT_CONTAIN;
    else if (inst.stretch == "fill") fit = GTK_CONTENT_FIT_FILL;
    else if (inst.stretch == "none") fit = GTK_CONTENT_FIT_SCALE_DOWN;
    gtk_picture_set_content_fit(GTK_PICTURE(inst.picture), fit);
#else
    gtk_picture_set_keep_aspect_ratio(GTK_PICTURE(inst.picture), inst.stretch != "fill");
#endif
  }

  void applyStyle(Instance& inst) {
    GdkDisplay* display = gdk_display_get_default();
    if (!display) return;
    if (!inst.cssProvider) {
      inst.cssProvider = gtk_css_provider_new();
      gtk_style_context_add_provider_for_display(
        display, GTK_STYLE_PROVIDER(inst.cssProvider), GTK_STYLE_PROVIDER_PRIORITY_APPLICATION
      );
    }
    std::ostringstream css;
    css << "picture." << inst.cssClass << " {";
    if (inst.hasCustomBg) {
      css << " background-color: rgba(" << static_cast<int>((inst.bgArgb >> 16) & 0xffu) << ","
          << static_cast<int>((inst.bgArgb >> 8) & 0xffu) << "," << static_cast<int>(inst.bgArgb & 0xffu)
          << "," << (static_cast<double>((inst.bgArgb >> 24) & 0xffu) / 255.0) << ");";
    }
    if (inst.borderRadius > 0.0f) css << " border-radius: " << inst.borderRadius << "px;";
    css << " }";
    loadCssString(inst.cssProvider, css.str());
  }

  static gboolean onIdleApplyTexture(gpointer userData) {
    std::unique_ptr<IdleDelivery> d(static_cast<IdleDelivery*>(userData));
    if (!d || !d->alive->load() || d->generation->load() != d->expectedGen) return G_SOURCE_REMOVE;
    auto it = d->owner->instances_.find(d->nodeId);
    if (it == d->owner->instances_.end() || !it->second->picture) return G_SOURCE_REMOVE;
    if (!d->ok) {
      if (d->owner->eventCallback_) {
        d->owner->eventCallback_(d->nodeId, "loadError", "{\"src\":\"" + escapeJson(d->url) + "\",\"error\":\"" + escapeJson(d->error) + "\"}");
      }
      return G_SOURCE_REMOVE;
    }

    GBytes* gbytes = g_bytes_new(d->bytes.data(), d->bytes.size());
    GError* gerr = nullptr;
    GdkTexture* tex = gdk_texture_new_from_bytes(gbytes, &gerr);
    g_bytes_unref(gbytes);
    if (!tex) {
      std::string errMsg = gerr && gerr->message ? gerr->message : "GdkTexture decode failed";
      if (gerr) g_error_free(gerr);
      if (d->owner->eventCallback_) {
        d->owner->eventCallback_(d->nodeId, "loadError", "{\"src\":\"" + escapeJson(d->url) + "\",\"error\":\"" + escapeJson(errMsg) + "\"}");
      }
      return G_SOURCE_REMOVE;
    }

    GtkImageCacheManager::instance().putTexture(d->url, tex, d->width, d->height);
    gtk_picture_set_paintable(GTK_PICTURE(it->second->picture), GDK_PAINTABLE(tex));
    g_object_unref(tex);
    if (d->owner->eventCallback_) {
      d->owner->eventCallback_(d->nodeId, "loadEnd", "{\"src\":\"" + escapeJson(d->url) + "\",\"source\":\"" + d->source + "\"}");
    }
    return G_SOURCE_REMOVE;
  }

  void startLoad(Instance& inst) {
    const uint64_t myGen = inst.generation->fetch_add(1) + 1;
    const std::string url = inst.src;
    if (url.empty()) { gtk_picture_set_paintable(GTK_PICTURE(inst.picture), nullptr); return; }
    if (eventCallback_) eventCallback_(inst.nodeId, "loadStart", "{\"src\":\"" + escapeJson(url) + "\"}");

    if (GdkTexture* cached = GtkImageCacheManager::instance().getTexture(url)) {
      gtk_picture_set_paintable(GTK_PICTURE(inst.picture), GDK_PAINTABLE(cached));
      g_object_unref(cached);
      if (eventCallback_) {
        eventCallback_(inst.nodeId, "loadEnd", "{\"src\":\"" + escapeJson(url) + "\",\"source\":\"memory\"}");
      }
      return;
    }

    auto alive = inst.alive;
    auto genPtr = inst.generation;
    const uint32_t nodeId = inst.nodeId;
    std::thread([this, nodeId, url, myGen, alive, genPtr]() {
      auto delivery = std::make_unique<IdleDelivery>();
      delivery->owner = this;
      delivery->nodeId = nodeId;
      delivery->expectedGen = myGen;
      delivery->generation = genPtr;
      delivery->alive = alive;
      delivery->url = url;
      HeaderCheckResult hdr;
      delivery->ok = GtkImageCacheManager::instance().fetchValidatedBytes(
        url, delivery->bytes, hdr, delivery->source, delivery->error
      );
      delivery->width = hdr.width;
      delivery->height = hdr.height;
      if (!alive->load() || genPtr->load() != myGen) return;
      g_idle_add(&NsGtk4ImageCachePlugin::onIdleApplyTexture, delivery.release());
    }).detach();
  }

  ns::desktop::NsDesktopEngine* engine_ = nullptr;
  ns::desktop::NsPluginValueEventFn eventCallback_;
  std::unordered_map<uint32_t, std::unique_ptr<Instance>> instances_;
};

} // namespace ns::imagecache::linux_gtk

using ns::imagecache::linux_gtk::NsGtk4ImageCachePlugin;
NS_REGISTER_WIDGET_PLUGIN("ns/ImageCache", NsGtk4ImageCachePlugin)

extern "C" {
int ns_linux_image_cache_has_item(const char* url) {
  return (url && ns::imagecache::linux_gtk::GtkImageCacheManager::instance().hasItem(url)) ? 1 : 0;
}
void ns_linux_image_cache_prefetch(const char* url) {
  if (!url) return;
  std::string copy(url);
  ns::imagecache::linux_gtk::GtkImageCacheManager::instance().recordPrefetch();
  std::thread([copy]() {
    std::vector<uint8_t> bytes;
    ns::imagecache::linux_gtk::HeaderCheckResult hdr;
    std::string source, err;
    (void)ns::imagecache::linux_gtk::GtkImageCacheManager::instance().fetchValidatedBytes(copy, bytes, hdr, source, err);
  }).detach();
}
void ns_linux_image_cache_delete_item(const char* url) {
  if (url) ns::imagecache::linux_gtk::GtkImageCacheManager::instance().deleteItem(url);
}
void ns_linux_image_cache_clear_memory() { ns::imagecache::linux_gtk::GtkImageCacheManager::instance().clearMemory(); }
void ns_linux_image_cache_clear_all() { ns::imagecache::linux_gtk::GtkImageCacheManager::instance().clearAll(); }
size_t ns_linux_image_cache_get_stats_json(char* outBuf, size_t outCap) {
  const std::string json = ns::imagecache::linux_gtk::GtkImageCacheManager::instance().statsJson();
  if (outBuf && outCap > 0u) {
    const size_t n = std::min(outCap - 1u, json.size());
    std::memcpy(outBuf, json.data(), n);
    outBuf[n] = '\0';
  }
  return json.size();
}
} // extern "C"
