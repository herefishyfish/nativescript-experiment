#if defined(__linux__) || defined(__unix__)

#include <arpa/inet.h>
#include <dlfcn.h>
#include <errno.h>
#include <fcntl.h>
#include <netdb.h>
#include <poll.h>
#include <sys/socket.h>
#include <sys/types.h>
#include <unistd.h>

#include <atomic>
#include <cctype>
#include <cstdint>
#include <cstdlib>
#include <cstring>
#include <mutex>
#include <string>
#include <unordered_map>
#include <utility>
#include <vector>

namespace ns::webfetch::linux_native {

enum class RedirectPolicy : int {
  Follow = 0,
  Manual = 1,
  Error = 2,
};

struct HttpHeader {
  std::string name;
  std::string value;
};

struct HttpRequest {
  uint64_t request_id = 0;
  std::string method = "GET";
  std::string url;
  std::vector<HttpHeader> headers;
  std::vector<uint8_t> body;
  RedirectPolicy redirect = RedirectPolicy::Follow;
  long timeout_ms = 30000;
};

struct HttpResponse {
  int status = 0;
  std::string status_text;
  std::vector<HttpHeader> headers;
  std::vector<uint8_t> body;
  std::string url;
  bool redirected = false;
  bool aborted = false;
  int error_code = 0;
  std::string error_message;
};

namespace {

// Minimal libcurl C ABI subset loaded dynamically via dlopen("libcurl.so.4")
struct CurlSlist {
  char* data;
  CurlSlist* next;
};

using CurlHandle = void;
using CurlCode = int;

constexpr CurlCode kCurleOk = 0;
constexpr CurlCode kCurleAbortedByCallback = 42;

constexpr int kCurloptUrl = 10002;
constexpr int kCurloptWriteData = 10001;
constexpr int kCurloptWriteFunction = 20011;
constexpr int kCurloptHeaderData = 10029;
constexpr int kCurloptHeaderFunction = 20079;
constexpr int kCurloptHttpHeader = 10023;
constexpr int kCurloptCustomRequest = 10036;
constexpr int kCurloptPostFields = 10015;
constexpr int kCurloptPostFieldSize = 60;
constexpr int kCurloptFollowLocation = 52;
constexpr int kCurloptMaxRedirs = 68;
constexpr int kCurloptTimeoutMs = 155;
constexpr int kCurloptNoSignal = 99;
constexpr int kCurloptNoProgress = 43;
constexpr int kCurloptXferInfoData = 10057;
constexpr int kCurloptXferInfoFunction = 20219;

constexpr int kCurlinfoResponseCode = 0x200002;
constexpr int kCurlinfoEffectiveUrl = 0x100001;
constexpr int kCurlinfoRedirectCount = 0x200014;

using CurlEasyInitFn = CurlHandle* (*)();
using CurlEasySetoptFn = CurlCode (*)(CurlHandle*, int, ...);
using CurlEasyPerformFn = CurlCode (*)(CurlHandle*);
using CurlEasyGetinfoFn = CurlCode (*)(CurlHandle*, int, ...);
using CurlEasyCleanupFn = void (*)(CurlHandle*);
using CurlSlistAppendFn = CurlSlist* (*)(CurlSlist*, const char*);
using CurlSlistFreeAllFn = void (*)(CurlSlist*);

struct LibCurlApi {
  void* dl_handle = nullptr;
  CurlEasyInitFn easy_init = nullptr;
  CurlEasySetoptFn easy_setopt = nullptr;
  CurlEasyPerformFn easy_perform = nullptr;
  CurlEasyGetinfoFn easy_getinfo = nullptr;
  CurlEasyCleanupFn easy_cleanup = nullptr;
  CurlSlistAppendFn slist_append = nullptr;
  CurlSlistFreeAllFn slist_free_all = nullptr;

  bool loaded() const {
    return easy_init != nullptr && easy_setopt != nullptr && easy_perform != nullptr &&
           easy_getinfo != nullptr && easy_cleanup != nullptr && slist_append != nullptr &&
           slist_free_all != nullptr;
  }
};

template <typename Fn>
Fn load_sym(void* handle, const char* symbol) {
  void* raw = dlsym(handle, symbol);
  Fn fn = nullptr;
  static_assert(sizeof(fn) == sizeof(raw), "POSIX function pointer size mismatch");
  std::memcpy(&fn, &raw, sizeof(fn));
  return fn;
}

const LibCurlApi& get_libcurl() {
  static LibCurlApi api = []() {
    LibCurlApi out;
    out.dl_handle = dlopen("libcurl.so.4", RTLD_LAZY);
    if (out.dl_handle == nullptr) {
      out.dl_handle = dlopen("libcurl-gnutls.so.4", RTLD_LAZY);
    }
    if (out.dl_handle != nullptr) {
      out.easy_init = load_sym<CurlEasyInitFn>(out.dl_handle, "curl_easy_init");
      out.easy_setopt = load_sym<CurlEasySetoptFn>(out.dl_handle, "curl_easy_setopt");
      out.easy_perform = load_sym<CurlEasyPerformFn>(out.dl_handle, "curl_easy_perform");
      out.easy_getinfo = load_sym<CurlEasyGetinfoFn>(out.dl_handle, "curl_easy_getinfo");
      out.easy_cleanup = load_sym<CurlEasyCleanupFn>(out.dl_handle, "curl_easy_cleanup");
      out.slist_append = load_sym<CurlSlistAppendFn>(out.dl_handle, "curl_slist_append");
      out.slist_free_all = load_sym<CurlSlistFreeAllFn>(out.dl_handle, "curl_slist_free_all");
    }
    return out;
  }();
  return api;
}

class LinuxCancelRegistry {
 public:
  static LinuxCancelRegistry& instance() {
    static LinuxCancelRegistry reg;
    return reg;
  }

  void cancel(uint64_t request_id) {
    if (request_id == 0) return;
    std::lock_guard<std::mutex> lock(mu_);
    cancelled_[request_id] = true;
  }

  bool is_cancelled(uint64_t request_id) {
    if (request_id == 0) return false;
    std::lock_guard<std::mutex> lock(mu_);
    return cancelled_.find(request_id) != cancelled_.end();
  }

  void clear(uint64_t request_id) {
    if (request_id == 0) return;
    std::lock_guard<std::mutex> lock(mu_);
    cancelled_.erase(request_id);
  }

 private:
  std::mutex mu_;
  std::unordered_map<uint64_t, bool> cancelled_;
};

std::string to_lower_ascii(std::string s) {
  for (char& ch : s) {
    ch = static_cast<char>(std::tolower(static_cast<unsigned char>(ch)));
  }
  return s;
}

std::string trim_ows(const std::string& s) {
  size_t start = 0;
  while (start < s.size() && (s[start] == ' ' || s[start] == '\t' || s[start] == '\r' || s[start] == '\n')) {
    ++start;
  }
  size_t end = s.size();
  while (end > start && (s[end - 1] == ' ' || s[end - 1] == '\t' || s[end - 1] == '\r' || s[end - 1] == '\n')) {
    --end;
  }
  return s.substr(start, end - start);
}

size_t curl_write_cb(char* ptr, size_t size, size_t nmemb, void* userdata) {
  auto* body = static_cast<std::vector<uint8_t>*>(userdata);
  const size_t total = size * nmemb;
  const auto* bytes = reinterpret_cast<const uint8_t*>(ptr);
  body->insert(body->end(), bytes, bytes + total);
  return total;
}

size_t curl_header_cb(char* buffer, size_t size, size_t nitems, void* userdata) {
  auto* res = static_cast<HttpResponse*>(userdata);
  const size_t total = size * nitems;
  const std::string line = trim_ows(std::string(buffer, total));
  if (line.rfind("HTTP/", 0) == 0) {
    // New response block (after redirect): reset headers
    res->headers.clear();
    const size_t sp1 = line.find(' ');
    if (sp1 != std::string::npos && sp1 + 4 <= line.size()) {
      res->status = std::atoi(line.substr(sp1 + 1, 3).c_str());
      res->status_text = (sp1 + 5 <= line.size()) ? line.substr(sp1 + 5) : "";
    }
    return total;
  }
  const size_t colon = line.find(':');
  if (colon != std::string::npos && colon > 0) {
    res->headers.push_back(HttpHeader{
        to_lower_ascii(trim_ows(line.substr(0, colon))),
        trim_ows(line.substr(colon + 1)),
    });
  }
  return total;
}

int curl_xferinfo_cb(
    void* clientp,
    int64_t /*dltotal*/,
    int64_t /*dlnow*/,
    int64_t /*ultotal*/,
    int64_t /*ulnow*/) {
  const uint64_t request_id = *static_cast<const uint64_t*>(clientp);
  return LinuxCancelRegistry::instance().is_cancelled(request_id) ? 1 : 0;
}

bool parse_plain_http_url(
    const std::string& url,
    std::string& out_host,
    uint16_t& out_port,
    std::string& out_path) {
  if (url.rfind("http://", 0) != 0 && url.rfind("ws://", 0) != 0) {
    return false;
  }
  const size_t auth_start = url.find("://") + 3u;
  const size_t path_pos = url.find('/', auth_start);
  const std::string authority =
      (path_pos == std::string::npos) ? url.substr(auth_start) : url.substr(auth_start, path_pos - auth_start);
  out_path = (path_pos == std::string::npos) ? "/" : url.substr(path_pos);
  const size_t colon = authority.rfind(':');
  if (colon != std::string::npos) {
    out_host = authority.substr(0, colon);
    out_port = static_cast<uint16_t>(std::atoi(authority.substr(colon + 1).c_str()));
  } else {
    out_host = authority;
    out_port = 80;
  }
  return !out_host.empty() && out_port > 0;
}

HttpResponse execute_posix_http1_fallback(const HttpRequest& req) {
  HttpResponse res;
  res.url = req.url;

  std::string host;
  uint16_t port = 80;
  std::string path;
  if (!parse_plain_http_url(req.url, host, port, path)) {
    res.error_code = -2;
    res.error_message = "POSIX fallback requires http:// URL when libcurl.so.4 is absent";
    return res;
  }

  struct addrinfo hints {};
  hints.ai_family = AF_UNSPEC;
  hints.ai_socktype = SOCK_STREAM;
  struct addrinfo* ai_list = nullptr;
  const std::string port_str = std::to_string(port);
  if (getaddrinfo(host.c_str(), port_str.c_str(), &hints, &ai_list) != 0 || ai_list == nullptr) {
    res.error_code = -3;
    res.error_message = "DNS resolution failed";
    return res;
  }

  int fd = -1;
  for (struct addrinfo* ai = ai_list; ai != nullptr; ai = ai->ai_next) {
    fd = socket(ai->ai_family, ai->ai_socktype, ai->ai_protocol);
    if (fd < 0) continue;
    if (connect(fd, ai->ai_addr, ai->ai_addrlen) == 0) break;
    close(fd);
    fd = -1;
  }
  freeaddrinfo(ai_list);

  if (fd < 0) {
    res.error_code = -4;
    res.error_message = "TCP connect failed";
    return res;
  }

  std::string wire = req.method + " " + path + " HTTP/1.1\r\n";
  wire += "Host: " + host + (port == 80 ? "" : (":" + port_str)) + "\r\n";
  wire += "Connection: close\r\n";
  for (const auto& h : req.headers) {
    wire += h.name + ": " + h.value + "\r\n";
  }
  if (!req.body.empty()) {
    wire += "Content-Length: " + std::to_string(req.body.size()) + "\r\n";
  }
  wire += "\r\n";

  std::vector<uint8_t> send_buf(wire.begin(), wire.end());
  send_buf.insert(send_buf.end(), req.body.begin(), req.body.end());

  size_t sent = 0;
  while (sent < send_buf.size()) {
    if (LinuxCancelRegistry::instance().is_cancelled(req.request_id)) {
      close(fd);
      res.aborted = true;
      res.error_code = -7;
      return res;
    }
    const ssize_t n = send(fd, send_buf.data() + sent, send_buf.size() - sent, MSG_NOSIGNAL);
    if (n <= 0) {
      close(fd);
      res.error_code = -5;
      res.error_message = "Socket send failed";
      return res;
    }
    sent += static_cast<size_t>(n);
  }

  std::vector<uint8_t> raw;
  uint8_t chunk[4096];
  while (true) {
    if (LinuxCancelRegistry::instance().is_cancelled(req.request_id)) {
      close(fd);
      res.aborted = true;
      res.error_code = -7;
      return res;
    }
    struct pollfd pfd {fd, POLLIN, 0};
    const int prc = poll(&pfd, 1, 200);
    if (prc == 0) continue;
    if (prc < 0) {
      if (errno == EINTR) continue;
      break;
    }
    const ssize_t n = recv(fd, chunk, sizeof(chunk), 0);
    if (n <= 0) break;
    raw.insert(raw.end(), chunk, chunk + n);
  }
  close(fd);

  const std::string raw_str(raw.begin(), raw.end());
  const size_t sep = raw_str.find("\r\n\r\n");
  if (sep == std::string::npos) {
    res.error_code = -8;
    res.error_message = "Malformed HTTP/1.1 response";
    return res;
  }

  size_t pos = 0;
  bool first = true;
  while (pos < sep) {
    size_t next = raw_str.find("\r\n", pos);
    if (next == std::string::npos || next > sep) next = sep;
    const std::string line = raw_str.substr(pos, next - pos);
    pos = next + 2;
    if (first) {
      first = false;
      const size_t sp1 = line.find(' ');
      if (sp1 != std::string::npos && sp1 + 4 <= line.size()) {
        res.status = std::atoi(line.substr(sp1 + 1, 3).c_str());
        res.status_text = (sp1 + 5 <= line.size()) ? line.substr(sp1 + 5) : "";
      }
      continue;
    }
    const size_t colon = line.find(':');
    if (colon != std::string::npos && colon > 0) {
      res.headers.push_back(HttpHeader{
          to_lower_ascii(trim_ows(line.substr(0, colon))),
          trim_ows(line.substr(colon + 1)),
      });
    }
  }
  res.body.assign(raw.begin() + static_cast<std::ptrdiff_t>(sep + 4u), raw.end());
  return res;
}

}  // namespace

bool is_libcurl_available() {
  return get_libcurl().loaded();
}

void cancel_linux_request(uint64_t request_id) {
  LinuxCancelRegistry::instance().cancel(request_id);
}

HttpResponse execute_linux_request(const HttpRequest& req) {
  if (LinuxCancelRegistry::instance().is_cancelled(req.request_id)) {
    HttpResponse aborted;
    aborted.url = req.url;
    aborted.aborted = true;
    aborted.error_code = -7;
    LinuxCancelRegistry::instance().clear(req.request_id);
    return aborted;
  }

  const LibCurlApi& curl = get_libcurl();
  if (!curl.loaded()) {
    HttpResponse fallback = execute_posix_http1_fallback(req);
    LinuxCancelRegistry::instance().clear(req.request_id);
    return fallback;
  }

  HttpResponse res;
  res.url = req.url;

  CurlHandle* handle = curl.easy_init();
  if (handle == nullptr) {
    res.error_code = -1;
    res.error_message = "curl_easy_init failed";
    LinuxCancelRegistry::instance().clear(req.request_id);
    return res;
  }

  CurlSlist* header_list = nullptr;
  for (const auto& h : req.headers) {
    const std::string line = h.name + ": " + h.value;
    header_list = curl.slist_append(header_list, line.c_str());
  }

  curl.easy_setopt(handle, kCurloptUrl, req.url.c_str());
  curl.easy_setopt(handle, kCurloptCustomRequest, req.method.c_str());
  curl.easy_setopt(handle, kCurloptNoSignal, 1L);
  curl.easy_setopt(handle, kCurloptTimeoutMs, req.timeout_ms);
  curl.easy_setopt(handle, kCurloptFollowLocation, req.redirect == RedirectPolicy::Follow ? 1L : 0L);
  curl.easy_setopt(handle, kCurloptMaxRedirs, 20L);
  curl.easy_setopt(handle, kCurloptWriteFunction, &curl_write_cb);
  curl.easy_setopt(handle, kCurloptWriteData, &res.body);
  curl.easy_setopt(handle, kCurloptHeaderFunction, &curl_header_cb);
  curl.easy_setopt(handle, kCurloptHeaderData, &res);

  uint64_t req_id_copy = req.request_id;
  curl.easy_setopt(handle, kCurloptNoProgress, 0L);
  curl.easy_setopt(handle, kCurloptXferInfoFunction, &curl_xferinfo_cb);
  curl.easy_setopt(handle, kCurloptXferInfoData, &req_id_copy);

  if (header_list != nullptr) {
    curl.easy_setopt(handle, kCurloptHttpHeader, header_list);
  }
  if (!req.body.empty()) {
    curl.easy_setopt(handle, kCurloptPostFields, req.body.data());
    curl.easy_setopt(handle, kCurloptPostFieldSize, static_cast<long>(req.body.size()));
  }

  const CurlCode code = curl.easy_perform(handle);
  if (code == kCurleAbortedByCallback) {
    res.aborted = true;
    res.error_code = -7;
  } else if (code != kCurleOk) {
    res.error_code = code;
    res.error_message = "curl_easy_perform failed";
  } else {
    long http_code = 0;
    long redir_count = 0;
    char* eff_url = nullptr;
    curl.easy_getinfo(handle, kCurlinfoResponseCode, &http_code);
    curl.easy_getinfo(handle, kCurlinfoRedirectCount, &redir_count);
    curl.easy_getinfo(handle, kCurlinfoEffectiveUrl, &eff_url);
    res.status = static_cast<int>(http_code);
    res.redirected = (redir_count > 0);
    if (eff_url != nullptr) {
      res.url = eff_url;
    }
    if (req.redirect == RedirectPolicy::Error &&
        (res.status == 301 || res.status == 302 || res.status == 303 ||
         res.status == 307 || res.status == 308)) {
      res.error_code = -11;
      res.error_message = "Redirect disallowed by redirect=error policy";
    }
  }

  if (header_list != nullptr) {
    curl.slist_free_all(header_list);
  }
  curl.easy_cleanup(handle);
  LinuxCancelRegistry::instance().clear(req.request_id);
  return res;
}

// POSIX socket RFC 6455 masked client WebSocket frame helper for Linux fallback
std::vector<uint8_t> build_posix_ws_client_frame(
    uint8_t opcode,
    const uint8_t* payload,
    size_t len,
    const uint8_t mask[4]) {
  std::vector<uint8_t> out;
  out.reserve(len + 14u);
  out.push_back(static_cast<uint8_t>(0x80u | (opcode & 0x0Fu)));
  if (len < 126u) {
    out.push_back(static_cast<uint8_t>(0x80u | len));
  } else if (len <= 0xFFFFu) {
    out.push_back(static_cast<uint8_t>(0x80u | 126u));
    out.push_back(static_cast<uint8_t>((len >> 8u) & 0xFFu));
    out.push_back(static_cast<uint8_t>(len & 0xFFu));
  } else {
    out.push_back(static_cast<uint8_t>(0x80u | 127u));
    const uint64_t len64 = static_cast<uint64_t>(len);
    for (int shift = 56; shift >= 0; shift -= 8) {
      out.push_back(static_cast<uint8_t>((len64 >> shift) & 0xFFu));
    }
  }
  out.insert(out.end(), mask, mask + 4u);
  for (size_t i = 0; i < len; ++i) {
    out.push_back(static_cast<uint8_t>(payload[i] ^ mask[i & 3u]));
  }
  return out;
}

}  // namespace ns::webfetch::linux_native

#endif  // __linux__ || __unix__
