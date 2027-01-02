#pragma once

#include <dlfcn.h>
#include <gtk/gtk.h>

#include <algorithm>
#include <chrono>
#include <cstdint>
#include <cstdio>
#include <cstring>
#include <string>
#include <utility>
#include <vector>

namespace ns::media::detail {

inline constexpr size_t kMaxHttpBytes = 25u * 1024u * 1024u;
inline constexpr int kMaxImageDim = 8192;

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

inline std::string slabToString(const uint8_t* data, uint32_t len) {
  if (!data || len == 0) return {};
  return std::string(reinterpret_cast<const char*>(data), len);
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

inline std::string argbToCssRgba(uint32_t argb) {
  uint8_t a = static_cast<uint8_t>((argb >> 24) & 0xffu);
  uint8_t r = static_cast<uint8_t>((argb >> 16) & 0xffu);
  uint8_t g = static_cast<uint8_t>((argb >> 8) & 0xffu);
  uint8_t b = static_cast<uint8_t>(argb & 0xffu);
  double alpha = a == 0 ? 1.0 : static_cast<double>(a) / 255.0;
  char buf[64];
  std::snprintf(buf, sizeof(buf), "rgba(%u,%u,%u,%.3f)", r, g, b, alpha);
  return buf;
}

inline void loadCssString(GtkCssProvider* provider, const std::string& css) {
  if (!provider) return;
#if GTK_CHECK_VERSION(4, 12, 0)
  gtk_css_provider_load_from_string(provider, css.c_str());
#else
  gtk_css_provider_load_from_data(provider, css.c_str(), static_cast<gssize>(css.size()));
#endif
}

inline bool isRemoteUri(const std::string& src) {
  return src.rfind("http://", 0) == 0 || src.rfind("https://", 0) == 0;
}

inline GFile* createGFileForSource(const std::string& src) {
  if (src.empty()) return nullptr;
  if (isRemoteUri(src) || src.rfind("file://", 0) == 0) {
    return g_file_new_for_uri(src.c_str());
  }
  return g_file_new_for_path(src.c_str());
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

struct CurlApi {
  using EasyInitFn = void* (*)();
  using EasyCleanupFn = void (*)(void*);
  using EasyPerformFn = int (*)(void*);
  using EasySetoptPtrFn = int (*)(void*, int, const void*);
  using EasySetoptLongFn = int (*)(void*, int, long);
  using EasyGetinfoLongFn = int (*)(void*, int, long*);

  void* lib = nullptr;
  EasyInitFn init = nullptr;
  EasyCleanupFn cleanup = nullptr;
  EasyPerformFn perform = nullptr;
  EasySetoptPtrFn setoptPtr = nullptr;
  EasySetoptLongFn setoptLong = nullptr;
  EasyGetinfoLongFn getinfoLong = nullptr;
  bool ok = false;

  CurlApi() {
    static const char* kLibs[] = { "libcurl.so.4", "libcurl-gnutls.so.4", "libcurl.so" };
    for (const char* name : kLibs) {
      lib = dlopen(name, RTLD_LAZY | RTLD_LOCAL);
      if (lib) break;
    }
    if (!lib) return;
    init = reinterpret_cast<EasyInitFn>(dlsym(lib, "curl_easy_init"));
    cleanup = reinterpret_cast<EasyCleanupFn>(dlsym(lib, "curl_easy_cleanup"));
    perform = reinterpret_cast<EasyPerformFn>(dlsym(lib, "curl_easy_perform"));
    void* setoptSym = dlsym(lib, "curl_easy_setopt");
    setoptPtr = reinterpret_cast<EasySetoptPtrFn>(setoptSym);
    setoptLong = reinterpret_cast<EasySetoptLongFn>(setoptSym);
    getinfoLong = reinterpret_cast<EasyGetinfoLongFn>(dlsym(lib, "curl_easy_getinfo"));
    ok = (init && cleanup && perform && setoptPtr && setoptLong && getinfoLong);
  }
};

inline const CurlApi& getCurlApi() {
  static CurlApi api;
  return api;
}

struct CurlWriteBuf {
  std::vector<uint8_t>* bytes = nullptr;
  bool overflow = false;
};

inline size_t curlWriteCb(char* ptr, size_t size, size_t nmemb, void* userData) {
  auto* buf = static_cast<CurlWriteBuf*>(userData);
  size_t total = size * nmemb;
  if (!buf || !buf->bytes) return 0;
  if (buf->bytes->size() + total > kMaxHttpBytes) {
    buf->overflow = true;
    return 0;
  }
  const auto* raw = reinterpret_cast<const uint8_t*>(ptr);
  buf->bytes->insert(buf->bytes->end(), raw, raw + total);
  return total;
}

inline bool fetchHttpViaCurl(const std::string& url, std::vector<uint8_t>& outBytes) {
  const auto& curl = getCurlApi();
  if (!curl.ok) return false;
  void* h = curl.init();
  if (!h) return false;

  CurlWriteBuf wbuf{ &outBytes, false };
  curl.setoptPtr(h, 10002, url.c_str());
  curl.setoptPtr(h, 10018, "NativeScriptMediaGTK4/1.0");
  curl.setoptPtr(h, 20011, reinterpret_cast<const void*>(&curlWriteCb));
  curl.setoptPtr(h, 10001, &wbuf);
  curl.setoptLong(h, 52, 1L);
  curl.setoptLong(h, 68, 5L);
  curl.setoptLong(h, 99, 1L);
  curl.setoptLong(h, 156, 8000L);
  curl.setoptLong(h, 155, 15000L);

  int rc = curl.perform(h);
  long httpCode = 0;
  curl.getinfoLong(h, 0x200002, &httpCode);
  curl.cleanup(h);
  if (rc != 0 || wbuf.overflow || httpCode < 200 || httpCode >= 300 || outBytes.empty()) {
    outBytes.clear();
    return false;
  }
  return true;
}

inline GdkTexture* decodeTextureFromBytes(const uint8_t* data, size_t len) {
  if (!data || len == 0 || len > kMaxHttpBytes) return nullptr;
  GBytes* gb = g_bytes_new(data, len);
  if (!gb) return nullptr;
  GError* err = nullptr;
  GdkTexture* tex = gdk_texture_new_from_bytes(gb, &err);
  g_bytes_unref(gb);
  if (err) g_error_free(err);
  if (!tex) return nullptr;
  int w = gdk_texture_get_width(tex);
  int h = gdk_texture_get_height(tex);
  if (w <= 0 || h <= 0 || w > kMaxImageDim || h > kMaxImageDim) {
    g_object_unref(tex);
    return nullptr;
  }
  return tex;
}

} // namespace ns::media::detail
