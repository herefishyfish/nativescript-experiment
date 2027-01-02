#if defined(_WIN32)

#ifndef WIN32_LEAN_AND_MEAN
#define WIN32_LEAN_AND_MEAN
#endif

#include <windows.h>
#include <winhttp.h>

#include <atomic>
#include <cstdint>
#include <mutex>
#include <string>
#include <unordered_map>
#include <utility>
#include <vector>

namespace ns::webfetch::win {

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
  DWORD timeout_ms = 30000;
};

struct HttpResponse {
  int status = 0;
  std::string status_text;
  std::vector<HttpHeader> headers;
  std::vector<uint8_t> body;
  std::string url;
  bool redirected = false;
  DWORD win32_error = ERROR_SUCCESS;
  bool aborted = false;
};

struct ScopedWinHttpHandle {
  HINTERNET handle = nullptr;
  ScopedWinHttpHandle() = default;
  explicit ScopedWinHttpHandle(HINTERNET h) : handle(h) {}
  ~ScopedWinHttpHandle() { reset(); }
  ScopedWinHttpHandle(const ScopedWinHttpHandle&) = delete;
  ScopedWinHttpHandle& operator=(const ScopedWinHttpHandle&) = delete;

  void reset(HINTERNET next = nullptr) {
    if (handle != nullptr) {
      WinHttpCloseHandle(handle);
    }
    handle = next;
  }

  HINTERNET release() {
    HINTERNET h = handle;
    handle = nullptr;
    return h;
  }
};

static std::wstring utf8_to_wide(const std::string& input) {
  if (input.empty()) return {};
  const int needed = MultiByteToWideChar(
      CP_UTF8, 0, input.data(), static_cast<int>(input.size()), nullptr, 0);
  if (needed <= 0) return {};
  std::wstring out(static_cast<size_t>(needed), L'\0');
  MultiByteToWideChar(
      CP_UTF8, 0, input.data(), static_cast<int>(input.size()), out.data(), needed);
  return out;
}

static std::string wide_to_utf8(const std::wstring& input) {
  if (input.empty()) return {};
  const int needed = WideCharToMultiByte(
      CP_UTF8, 0, input.data(), static_cast<int>(input.size()), nullptr, 0, nullptr, nullptr);
  if (needed <= 0) return {};
  std::string out(static_cast<size_t>(needed), '\0');
  WideCharToMultiByte(
      CP_UTF8, 0, input.data(), static_cast<int>(input.size()), out.data(), needed, nullptr, nullptr);
  return out;
}

static std::string to_lower_ascii(std::string value) {
  for (char& ch : value) {
    if (ch >= 'A' && ch <= 'Z') {
      ch = static_cast<char>(ch - 'A' + 'a');
    }
  }
  return value;
}

static std::string trim_ows(const std::string& s) {
  size_t start = 0;
  while (start < s.size() && (s[start] == ' ' || s[start] == '\t')) ++start;
  size_t end = s.size();
  while (end > start && (s[end - 1] == ' ' || s[end - 1] == '\t')) --end;
  return s.substr(start, end - start);
}

class WinHttpRequestRegistry {
 public:
  static WinHttpRequestRegistry& instance() {
    static WinHttpRequestRegistry reg;
    return reg;
  }

  void track(uint64_t request_id, HINTERNET handle) {
    if (request_id == 0 || handle == nullptr) return;
    std::lock_guard<std::mutex> lock(mu_);
    active_[request_id] = handle;
  }

  bool untrack(uint64_t request_id) {
    if (request_id == 0) return false;
    std::lock_guard<std::mutex> lock(mu_);
    const bool was_cancelled = cancelled_.erase(request_id) > 0;
    active_.erase(request_id);
    return was_cancelled;
  }

  bool cancel(uint64_t request_id) {
    HINTERNET to_close = nullptr;
    {
      std::lock_guard<std::mutex> lock(mu_);
      cancelled_[request_id] = true;
      auto it = active_.find(request_id);
      if (it != active_.end()) {
        to_close = it->second;
        active_.erase(it);
      }
    }
    if (to_close != nullptr) {
      WinHttpCloseHandle(to_close);
      return true;
    }
    return false;
  }

  bool is_cancelled(uint64_t request_id) {
    if (request_id == 0) return false;
    std::lock_guard<std::mutex> lock(mu_);
    return cancelled_.find(request_id) != cancelled_.end();
  }

 private:
  std::mutex mu_;
  std::unordered_map<uint64_t, HINTERNET> active_;
  std::unordered_map<uint64_t, bool> cancelled_;
};

static bool crack_url(
    const std::wstring& wide_url,
    std::wstring& out_host,
    INTERNET_PORT& out_port,
    std::wstring& out_path,
    bool& out_secure) {
  URL_COMPONENTS comps {};
  comps.dwStructSize = sizeof(comps);
  comps.dwHostNameLength = static_cast<DWORD>(-1);
  comps.dwUrlPathLength = static_cast<DWORD>(-1);
  comps.dwExtraInfoLength = static_cast<DWORD>(-1);

  if (!WinHttpCrackUrl(wide_url.c_str(), static_cast<DWORD>(wide_url.size()), 0, &comps)) {
    return false;
  }

  out_host.assign(comps.lpszHostName, comps.dwHostNameLength);
  out_port = comps.nPort;
  out_path.assign(comps.lpszUrlPath, comps.dwUrlPathLength);
  if (comps.dwExtraInfoLength > 0 && comps.lpszExtraInfo != nullptr) {
    out_path.append(comps.lpszExtraInfo, comps.dwExtraInfoLength);
  }
  if (out_path.empty()) {
    out_path = L"/";
  }
  out_secure = (comps.nScheme == INTERNET_SCHEME_HTTPS);
  return true;
}

static void parse_raw_headers(const std::wstring& raw_crlf, std::vector<HttpHeader>& out_headers) {
  const std::string utf8 = wide_to_utf8(raw_crlf);
  size_t pos = 0;
  bool first_line = true;
  while (pos < utf8.size()) {
    size_t end = utf8.find("\r\n", pos);
    if (end == std::string::npos) end = utf8.size();
    const std::string line = utf8.substr(pos, end - pos);
    pos = end + 2;
    if (first_line) {
      first_line = false;
      continue;
    }
    if (line.empty()) continue;
    const size_t colon = line.find(':');
    if (colon == std::string::npos || colon == 0) continue;
    out_headers.push_back(HttpHeader{
        to_lower_ascii(trim_ows(line.substr(0, colon))),
        trim_ows(line.substr(colon + 1)),
    });
  }
}

HttpResponse execute_winhttp_request(const HttpRequest& req) {
  HttpResponse res;
  res.url = req.url;

  if (WinHttpRequestRegistry::instance().is_cancelled(req.request_id)) {
    res.aborted = true;
    res.win32_error = ERROR_OPERATION_ABORTED;
    return res;
  }

  const std::wstring wide_url = utf8_to_wide(req.url);
  std::wstring host;
  std::wstring path;
  INTERNET_PORT port = INTERNET_DEFAULT_HTTP_PORT;
  bool is_secure = false;
  if (!crack_url(wide_url, host, port, path, is_secure)) {
    res.win32_error = GetLastError();
    return res;
  }

  ScopedWinHttpHandle session(WinHttpOpen(
      L"NativeScriptNext-WinHTTP/1.0",
      WINHTTP_ACCESS_TYPE_AUTOMATIC_PROXY,
      WINHTTP_NO_PROXY_NAME,
      WINHTTP_NO_PROXY_BYPASS,
      0));
  if (session.handle == nullptr) {
    res.win32_error = GetLastError();
    return res;
  }

  const int timeout = static_cast<int>(req.timeout_ms);
  WinHttpSetTimeouts(session.handle, timeout, timeout, timeout, timeout);

  ScopedWinHttpHandle connection(
      WinHttpConnect(session.handle, host.c_str(), port, 0));
  if (connection.handle == nullptr) {
    res.win32_error = GetLastError();
    return res;
  }

  const std::wstring wide_method = utf8_to_wide(req.method);
  const DWORD flags = is_secure ? WINHTTP_FLAG_SECURE : 0;
  ScopedWinHttpHandle request(WinHttpOpenRequest(
      connection.handle,
      wide_method.c_str(),
      path.c_str(),
      nullptr,
      WINHTTP_NO_REFERER,
      WINHTTP_DEFAULT_ACCEPT_TYPES,
      flags));
  if (request.handle == nullptr) {
    res.win32_error = GetLastError();
    return res;
  }

  DWORD redir_policy =
      (req.redirect == RedirectPolicy::Follow)
          ? WINHTTP_OPTION_REDIRECT_POLICY_ALWAYS
          : WINHTTP_OPTION_REDIRECT_POLICY_NEVER;
  WinHttpSetOption(
      request.handle, WINHTTP_OPTION_REDIRECT_POLICY, &redir_policy, sizeof(redir_policy));

  for (const auto& h : req.headers) {
    const std::wstring header_line = utf8_to_wide(h.name + ": " + h.value + "\r\n");
    WinHttpAddRequestHeaders(
        request.handle,
        header_line.c_str(),
        static_cast<DWORD>(header_line.size()),
        WINHTTP_ADDREQ_FLAG_ADD);
  }

  WinHttpRequestRegistry::instance().track(req.request_id, request.handle);

  LPVOID body_ptr =
      req.body.empty() ? WINHTTP_NO_REQUEST_DATA : const_cast<uint8_t*>(req.body.data());
  const DWORD body_len = static_cast<DWORD>(req.body.size());

  const BOOL sent = WinHttpSendRequest(
      request.handle,
      WINHTTP_NO_ADDITIONAL_HEADERS,
      0,
      body_ptr,
      body_len,
      body_len,
      0);
  if (!sent || !WinHttpReceiveResponse(request.handle, nullptr)) {
    const DWORD err = GetLastError();
    const bool cancelled = WinHttpRequestRegistry::instance().untrack(req.request_id);
    if (cancelled) {
      request.release();  // Handle already closed by cancel()
      res.aborted = true;
      res.win32_error = ERROR_OPERATION_ABORTED;
    } else {
      res.win32_error = err;
    }
    return res;
  }

  DWORD status_code = 0;
  DWORD status_size = sizeof(status_code);
  WinHttpQueryHeaders(
      request.handle,
      WINHTTP_QUERY_STATUS_CODE | WINHTTP_QUERY_FLAG_NUMBER,
      WINHTTP_HEADER_NAME_BY_INDEX,
      &status_code,
      &status_size,
      WINHTTP_NO_HEADER_INDEX);
  res.status = static_cast<int>(status_code);

  DWORD status_text_bytes = 0;
  WinHttpQueryHeaders(
      request.handle,
      WINHTTP_QUERY_STATUS_TEXT,
      WINHTTP_HEADER_NAME_BY_INDEX,
      nullptr,
      &status_text_bytes,
      WINHTTP_NO_HEADER_INDEX);
  if (status_text_bytes > sizeof(wchar_t)) {
    std::wstring status_w(status_text_bytes / sizeof(wchar_t), L'\0');
    if (WinHttpQueryHeaders(
            request.handle,
            WINHTTP_QUERY_STATUS_TEXT,
            WINHTTP_HEADER_NAME_BY_INDEX,
            status_w.data(),
            &status_text_bytes,
            WINHTTP_NO_HEADER_INDEX)) {
      while (!status_w.empty() && status_w.back() == L'\0') status_w.pop_back();
      res.status_text = wide_to_utf8(status_w);
    }
  }

  DWORD raw_headers_bytes = 0;
  WinHttpQueryHeaders(
      request.handle,
      WINHTTP_QUERY_RAW_HEADERS_CRLF,
      WINHTTP_HEADER_NAME_BY_INDEX,
      nullptr,
      &raw_headers_bytes,
      WINHTTP_NO_HEADER_INDEX);
  if (raw_headers_bytes > sizeof(wchar_t)) {
    std::wstring raw_w(raw_headers_bytes / sizeof(wchar_t), L'\0');
    if (WinHttpQueryHeaders(
            request.handle,
            WINHTTP_QUERY_RAW_HEADERS_CRLF,
            WINHTTP_HEADER_NAME_BY_INDEX,
            raw_w.data(),
            &raw_headers_bytes,
            WINHTTP_NO_HEADER_INDEX)) {
      parse_raw_headers(raw_w, res.headers);
    }
  }

  if (req.redirect == RedirectPolicy::Error &&
      (res.status == 301 || res.status == 302 || res.status == 303 ||
       res.status == 307 || res.status == 308)) {
    const bool cancelled = WinHttpRequestRegistry::instance().untrack(req.request_id);
    if (cancelled) request.release();
    res.win32_error = ERROR_WINHTTP_REDIRECT_FAILED;
    return res;
  }

  while (true) {
    DWORD available = 0;
    if (!WinHttpQueryDataAvailable(request.handle, &available)) {
      res.win32_error = GetLastError();
      break;
    }
    if (available == 0) {
      break;
    }
    const size_t prev_size = res.body.size();
    res.body.resize(prev_size + available);
    DWORD read_bytes = 0;
    if (!WinHttpReadData(request.handle, res.body.data() + prev_size, available, &read_bytes)) {
      res.win32_error = GetLastError();
      res.body.resize(prev_size);
      break;
    }
    res.body.resize(prev_size + read_bytes);
  }

  const bool cancelled = WinHttpRequestRegistry::instance().untrack(req.request_id);
  if (cancelled) {
    request.release();
    res.aborted = true;
    res.win32_error = ERROR_OPERATION_ABORTED;
  }
  return res;
}

bool cancel_winhttp_request(uint64_t request_id) {
  return WinHttpRequestRegistry::instance().cancel(request_id);
}

class WinHttpWebSocketClient {
 public:
  ~WinHttpWebSocketClient() { close_now(); }

  DWORD connect(const std::string& url, const std::vector<std::string>& protocols) {
    std::string http_url = url;
    bool secure = false;
    if (http_url.rfind("wss://", 0) == 0) {
      http_url.replace(0, 6, "https://");
      secure = true;
    } else if (http_url.rfind("ws://", 0) == 0) {
      http_url.replace(0, 5, "http://");
    } else {
      return ERROR_INVALID_PARAMETER;
    }

    std::wstring host;
    std::wstring path;
    INTERNET_PORT port = secure ? INTERNET_DEFAULT_HTTPS_PORT : INTERNET_DEFAULT_HTTP_PORT;
    if (!crack_url(utf8_to_wide(http_url), host, port, path, secure)) {
      return GetLastError();
    }

    session_.reset(WinHttpOpen(
        L"NativeScriptNext-WinHTTP-WS/1.0",
        WINHTTP_ACCESS_TYPE_AUTOMATIC_PROXY,
        WINHTTP_NO_PROXY_NAME,
        WINHTTP_NO_PROXY_BYPASS,
        0));
    if (session_.handle == nullptr) return GetLastError();

    connection_.reset(WinHttpConnect(session_.handle, host.c_str(), port, 0));
    if (connection_.handle == nullptr) return GetLastError();

    ScopedWinHttpHandle req(WinHttpOpenRequest(
        connection_.handle,
        L"GET",
        path.c_str(),
        nullptr,
        WINHTTP_NO_REFERER,
        WINHTTP_DEFAULT_ACCEPT_TYPES,
        secure ? WINHTTP_FLAG_SECURE : 0));
    if (req.handle == nullptr) return GetLastError();

    if (!WinHttpSetOption(req.handle, WINHTTP_OPTION_UPGRADE_TO_WEB_SOCKET, nullptr, 0)) {
      return GetLastError();
    }

    if (!protocols.empty()) {
      std::string joined;
      for (size_t i = 0; i < protocols.size(); ++i) {
        if (i > 0) joined += ", ";
        joined += protocols[i];
      }
      const std::wstring proto_hdr = utf8_to_wide("Sec-WebSocket-Protocol: " + joined + "\r\n");
      WinHttpAddRequestHeaders(
          req.handle,
          proto_hdr.c_str(),
          static_cast<DWORD>(proto_hdr.size()),
          WINHTTP_ADDREQ_FLAG_ADD);
    }

    if (!WinHttpSendRequest(
            req.handle, WINHTTP_NO_ADDITIONAL_HEADERS, 0, WINHTTP_NO_REQUEST_DATA, 0, 0, 0) ||
        !WinHttpReceiveResponse(req.handle, nullptr)) {
      return GetLastError();
    }

    websocket_.reset(WinHttpWebSocketCompleteUpgrade(req.handle, 0));
    if (websocket_.handle == nullptr) {
      return GetLastError();
    }
    return ERROR_SUCCESS;
  }

  DWORD send_message(const uint8_t* data, DWORD length, bool is_binary) {
    if (websocket_.handle == nullptr) return ERROR_INVALID_HANDLE;
    const WINHTTP_WEB_SOCKET_BUFFER_TYPE type =
        is_binary ? WINHTTP_WEB_SOCKET_BINARY_MESSAGE_BUFFER_TYPE
                  : WINHTTP_WEB_SOCKET_UTF8_MESSAGE_BUFFER_TYPE;
    return WinHttpWebSocketSend(
        websocket_.handle, type, const_cast<uint8_t*>(data), length);
  }

  DWORD receive_message(std::vector<uint8_t>& out_payload, bool& out_is_binary, bool& out_is_close) {
    out_payload.clear();
    out_is_binary = false;
    out_is_close = false;
    if (websocket_.handle == nullptr) return ERROR_INVALID_HANDLE;

    uint8_t chunk[4096];
    while (true) {
      DWORD bytes_read = 0;
      WINHTTP_WEB_SOCKET_BUFFER_TYPE buf_type = WINHTTP_WEB_SOCKET_UTF8_MESSAGE_BUFFER_TYPE;
      const DWORD err = WinHttpWebSocketReceive(
          websocket_.handle, chunk, sizeof(chunk), &bytes_read, &buf_type);
      if (err != ERROR_SUCCESS) return err;
      if (buf_type == WINHTTP_WEB_SOCKET_CLOSE_BUFFER_TYPE) {
        out_is_close = true;
        return ERROR_SUCCESS;
      }
      out_payload.insert(out_payload.end(), chunk, chunk + bytes_read);
      if (buf_type == WINHTTP_WEB_SOCKET_BINARY_MESSAGE_BUFFER_TYPE) {
        out_is_binary = true;
        return ERROR_SUCCESS;
      }
      if (buf_type == WINHTTP_WEB_SOCKET_UTF8_MESSAGE_BUFFER_TYPE) {
        out_is_binary = false;
        return ERROR_SUCCESS;
      }
    }
  }

  DWORD close(USHORT status_code = WINHTTP_WEB_SOCKET_SUCCESS_CLOSE_STATUS, const std::string& reason = "") {
    if (websocket_.handle == nullptr) return ERROR_SUCCESS;
    const DWORD err = WinHttpWebSocketClose(
        websocket_.handle,
        status_code,
        reason.empty() ? nullptr : const_cast<char*>(reason.data()),
        static_cast<DWORD>(reason.size()));
    close_now();
    return err;
  }

 private:
  void close_now() {
    websocket_.reset();
    connection_.reset();
    session_.reset();
  }

  ScopedWinHttpHandle session_;
  ScopedWinHttpHandle connection_;
  ScopedWinHttpHandle websocket_;
};

}  // namespace ns::webfetch::win

#endif  // _WIN32
