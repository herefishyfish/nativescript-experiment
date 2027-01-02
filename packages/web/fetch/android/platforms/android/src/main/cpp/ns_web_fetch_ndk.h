#ifndef NS_WEB_FETCH_NDK_H
#define NS_WEB_FETCH_NDK_H

#include <stddef.h>
#include <stdint.h>

#ifdef __cplusplus
#include <string>
#include <utility>
#include <vector>
#endif

#ifdef __cplusplus
extern "C" {
#endif

typedef enum NsFetchError {
  NS_FETCH_OK = 0,
  NS_FETCH_ERR_INVALID_ARG = -1,
  NS_FETCH_ERR_INVALID_URL = -2,
  NS_FETCH_ERR_DNS = -3,
  NS_FETCH_ERR_CONNECT = -4,
  NS_FETCH_ERR_IO = -5,
  NS_FETCH_ERR_TIMEOUT = -6,
  NS_FETCH_ERR_ABORTED = -7,
  NS_FETCH_ERR_PARSE = -8,
  NS_FETCH_ERR_CHUNKED = -9,
  NS_FETCH_ERR_TOO_MANY_REDIRECTS = -10,
  NS_FETCH_ERR_REDIRECT_DISALLOWED = -11,
  NS_FETCH_ERR_TLS_UNAVAILABLE = -12,
  NS_FETCH_ERR_TLS_HANDSHAKE = -13,
  NS_FETCH_ERR_INCOMPLETE = -14,
  NS_FETCH_ERR_PROTOCOL = -15
} NsFetchError;

typedef enum NsFetchRedirectMode {
  NS_FETCH_REDIRECT_FOLLOW = 0,
  NS_FETCH_REDIRECT_MANUAL = 1,
  NS_FETCH_REDIRECT_ERROR = 2
} NsFetchRedirectMode;

typedef enum NsWsOpcode {
  NS_WS_OP_CONTINUATION = 0x0,
  NS_WS_OP_TEXT = 0x1,
  NS_WS_OP_BINARY = 0x2,
  NS_WS_OP_CLOSE = 0x8,
  NS_WS_OP_PING = 0x9,
  NS_WS_OP_PONG = 0xA
} NsWsOpcode;

/**
 * Optional TLS transport vtable hook.
 * On Android, public NDK omits libssl/TrustStore access, so a thin JNI
 * SSLSocketFactory bridge (NsAndroidTlsBridge.kt) registers this vtable while
 * HTTP/1.1 framing, header parsing, chunked decoding, redirects, and RFC 6455
 * WebSocket framing stay 100% in NDK C++.
 */
typedef struct NsFetchTlsVtable {
  int (*connect)(int sock_fd, const char* host, void* userdata, void** out_tls_ctx);
  int64_t (*read)(void* tls_ctx, uint8_t* buffer, size_t capacity);
  int64_t (*write)(void* tls_ctx, const uint8_t* buffer, size_t length);
  void (*close)(void* tls_ctx);
  void* userdata;
} NsFetchTlsVtable;

typedef struct NsFetchCancelToken NsFetchCancelToken;

NsFetchCancelToken* ns_fetch_cancel_create(void);
void ns_fetch_cancel_trigger(NsFetchCancelToken* token);
int ns_fetch_cancel_is_triggered(const NsFetchCancelToken* token);
int ns_fetch_cancel_fd(const NsFetchCancelToken* token);
void ns_fetch_cancel_destroy(NsFetchCancelToken* token);

void ns_fetch_register_tls_vtable(const NsFetchTlsVtable* vtable);
int ns_fetch_has_tls_vtable(void);
int ns_fetch_tls_connect(int sock_fd, const char* host, void** out_tls_ctx);

int ns_ws_compute_accept_key(const char* client_key, char* out_accept, size_t out_capacity);

#ifdef __cplusplus
}  // extern "C"

namespace ns::webfetch {

struct ParsedUrl {
  std::string scheme;
  std::string host;
  uint16_t port = 0;
  std::string path_and_query;
  bool is_tls = false;
};

struct HttpHeader {
  std::string name;
  std::string value;
};

struct HttpRequest {
  std::string method = "GET";
  std::string url;
  std::vector<HttpHeader> headers;
  std::vector<uint8_t> body;
  NsFetchRedirectMode redirect = NS_FETCH_REDIRECT_FOLLOW;
  int max_redirects = 20;
  int timeout_ms = 30000;
  NsFetchCancelToken* cancel_token = nullptr;
};

struct HttpResponseHead {
  int status = 0;
  std::string status_text;
  std::vector<HttpHeader> headers;
  int64_t content_length = -1;
  bool is_chunked = false;
  std::string location;
  size_t header_end_offset = 0;
};

struct HttpResponse {
  int status = 0;
  std::string status_text;
  std::vector<HttpHeader> headers;
  std::vector<uint8_t> body;
  std::string url;
  bool redirected = false;
};

struct WsFrame {
  bool fin = true;
  bool masked = false;
  uint8_t opcode = NS_WS_OP_TEXT;
  uint8_t mask_key[4] = {0, 0, 0, 0};
  std::vector<uint8_t> payload;
};

NsFetchError parse_url(const std::string& raw_url, ParsedUrl& out_url);
NsFetchError resolve_redirect_url(
    const ParsedUrl& base,
    const std::string& location,
    std::string& out_resolved);

std::vector<uint8_t> build_http1_request(
    const ParsedUrl& target,
    const std::string& method,
    const std::vector<HttpHeader>& headers,
    const std::vector<uint8_t>& body);

NsFetchError parse_http1_response_head(
    const uint8_t* data,
    size_t length,
    HttpResponseHead& out_head);

NsFetchError decode_chunked_body(
    const uint8_t* data,
    size_t length,
    std::vector<uint8_t>& out_decoded,
    size_t* out_consumed = nullptr);

NsFetchError execute_http1_request(
    const HttpRequest& request,
    HttpResponse& out_response);

std::string ws_compute_accept_key(const std::string& client_key);

std::string ws_build_handshake_request(
    const ParsedUrl& target,
    const std::string& client_key,
    const std::vector<std::string>& protocols);

NsFetchError ws_validate_handshake_response(
    const uint8_t* data,
    size_t length,
    const std::string& client_key,
    std::string& out_selected_protocol,
    size_t* out_header_end = nullptr);

NsFetchError ws_encode_frame(
    uint8_t opcode,
    bool fin,
    bool masked,
    const uint8_t mask_key[4],
    const uint8_t* payload,
    size_t payload_len,
    std::vector<uint8_t>& out_wire);

NsFetchError ws_decode_frame(
    const uint8_t* wire,
    size_t wire_len,
    WsFrame& out_frame,
    size_t& out_consumed);

}  // namespace ns::webfetch
#endif  // __cplusplus

#endif  // NS_WEB_FETCH_NDK_H
