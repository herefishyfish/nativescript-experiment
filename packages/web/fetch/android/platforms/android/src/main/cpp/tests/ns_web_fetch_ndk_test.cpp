#include "../ns_web_fetch_ndk.h"

#include <arpa/inet.h>
#include <netinet/in.h>
#include <sys/socket.h>
#include <unistd.h>

#include <atomic>
#include <cassert>
#include <cstdio>
#include <cstring>
#include <iostream>
#include <string>
#include <thread>
#include <vector>

namespace {

int g_passed = 0;

void check(bool cond, const char* expr, int line) {
  if (!cond) {
    std::cerr << "FAIL at line " << line << ": " << expr << "\n";
    std::exit(1);
  }
  ++g_passed;
}

#define CHECK(expr) check((expr), #expr, __LINE__)

void test_url_and_redirect_parsing() {
  using namespace ns::webfetch;

  ParsedUrl u1;
  CHECK(parse_url("http://127.0.0.1:8080/api/items?a=1#frag", u1) == NS_FETCH_OK);
  CHECK(u1.scheme == "http");
  CHECK(u1.host == "127.0.0.1");
  CHECK(u1.port == 8080);
  CHECK(u1.path_and_query == "/api/items?a=1");
  CHECK(!u1.is_tls);

  ParsedUrl u2;
  CHECK(parse_url("https://example.com", u2) == NS_FETCH_OK);
  CHECK(u2.port == 443);
  CHECK(u2.path_and_query == "/");
  CHECK(u2.is_tls);

  ParsedUrl u3;
  CHECK(parse_url("ws://[::1]:9001/chat", u3) == NS_FETCH_OK);
  CHECK(u3.host == "::1");
  CHECK(u3.port == 9001);
  CHECK(u3.path_and_query == "/chat");

  std::string resolved;
  CHECK(resolve_redirect_url(u1, "/v2/final", resolved) == NS_FETCH_OK);
  CHECK(resolved == "http://127.0.0.1:8080/v2/final");

  CHECK(resolve_redirect_url(u1, "next?ok=1", resolved) == NS_FETCH_OK);
  CHECK(resolved == "http://127.0.0.1:8080/api/next?ok=1");

  ParsedUrl bad;
  CHECK(parse_url("ftp://unsupported.example/file", bad) == NS_FETCH_ERR_INVALID_URL);
}

void test_http1_head_parsing_and_chunked_decoding() {
  using namespace ns::webfetch;

  const std::string raw_resp =
      "HTTP/1.1 200 OK\r\n"
      "Content-Type: application/json; charset=utf-8\r\n"
      "Transfer-Encoding: chunked\r\n"
      "X-Test:   hello-ndk  \r\n"
      "\r\n"
      "5;ext=1\r\nHello\r\n"
      "7\r\n, World\r\n"
      "1\r\n!\r\n"
      "0\r\n"
      "X-Trailer: done\r\n"
      "\r\n";

  HttpResponseHead head;
  CHECK(parse_http1_response_head(
            reinterpret_cast<const uint8_t*>(raw_resp.data()), raw_resp.size(), head) ==
        NS_FETCH_OK);
  CHECK(head.status == 200);
  CHECK(head.status_text == "OK");
  CHECK(head.is_chunked);
  CHECK(head.headers.size() == 3u);
  CHECK(head.headers[2].name == "x-test");
  CHECK(head.headers[2].value == "hello-ndk");

  std::vector<uint8_t> decoded;
  size_t consumed = 0;
  const uint8_t* body_ptr =
      reinterpret_cast<const uint8_t*>(raw_resp.data()) + head.header_end_offset;
  const size_t body_len = raw_resp.size() - head.header_end_offset;
  CHECK(decode_chunked_body(body_ptr, body_len, decoded, &consumed) == NS_FETCH_OK);
  CHECK(consumed == body_len);
  const std::string decoded_str(decoded.begin(), decoded.end());
  CHECK(decoded_str == "Hello, World!");

  // Truncated chunked body must report incomplete
  CHECK(decode_chunked_body(body_ptr, body_len - 4u, decoded) == NS_FETCH_ERR_INCOMPLETE);

  // Malformed hex size must fail
  const std::string bad_chunk = "ZZ\r\nabc\r\n0\r\n\r\n";
  CHECK(decode_chunked_body(
            reinterpret_cast<const uint8_t*>(bad_chunk.data()), bad_chunk.size(), decoded) ==
        NS_FETCH_ERR_CHUNKED);
}

void test_websocket_rfc6455_frames_and_handshake() {
  using namespace ns::webfetch;

  // RFC 6455 Section 1.3 official vector
  CHECK(ws_compute_accept_key("dGhlIHNhbXBsZSBub25jZQ==") ==
        "s3pPLMBiTxaQ9kYGzzhZRbK+xOo=");

  char c_accept[64];
  CHECK(ns_ws_compute_accept_key("dGhlIHNhbXBsZSBub25jZQ==", c_accept, sizeof(c_accept)) ==
        NS_FETCH_OK);
  CHECK(std::string(c_accept) == "s3pPLMBiTxaQ9kYGzzhZRbK+xOo=");

  // Handshake validation
  const std::string hs_resp =
      "HTTP/1.1 101 Switching Protocols\r\n"
      "Upgrade: websocket\r\n"
      "Connection: Upgrade\r\n"
      "Sec-WebSocket-Accept: s3pPLMBiTxaQ9kYGzzhZRbK+xOo=\r\n"
      "Sec-WebSocket-Protocol: chat.v1\r\n"
      "\r\n";
  std::string selected_proto;
  size_t hs_end = 0;
  CHECK(ws_validate_handshake_response(
            reinterpret_cast<const uint8_t*>(hs_resp.data()),
            hs_resp.size(),
            "dGhlIHNhbXBsZSBub25jZQ==",
            selected_proto,
            &hs_end) == NS_FETCH_OK);
  CHECK(selected_proto == "chat.v1");
  CHECK(hs_end == hs_resp.size());

  // Masked short text frame round-trip (verify wire bytes are actually masked)
  const uint8_t mask[4] = {0x37, 0xFA, 0x21, 0x3D};
  const std::string msg = "Hello RFC 6455!";
  std::vector<uint8_t> wire;
  CHECK(ws_encode_frame(
            NS_WS_OP_TEXT,
            true,
            true,
            mask,
            reinterpret_cast<const uint8_t*>(msg.data()),
            msg.size(),
            wire) == NS_FETCH_OK);
  CHECK(wire.size() == 2u + 4u + msg.size());
  CHECK((wire[1] & 0x80u) != 0);
  CHECK(wire[6] == static_cast<uint8_t>(msg[0] ^ mask[0]));

  WsFrame decoded;
  size_t consumed = 0;
  CHECK(ws_decode_frame(wire.data(), wire.size(), decoded, consumed) == NS_FETCH_OK);
  CHECK(consumed == wire.size());
  CHECK(decoded.fin);
  CHECK(decoded.masked);
  CHECK(decoded.opcode == NS_WS_OP_TEXT);
  CHECK(std::string(decoded.payload.begin(), decoded.payload.end()) == msg);

  // Extended 16-bit payload (> 125 bytes) masked round-trip
  std::vector<uint8_t> medium(400u);
  for (size_t i = 0; i < medium.size(); ++i) {
    medium[i] = static_cast<uint8_t>((i * 31u + 7u) & 0xFFu);
  }
  std::vector<uint8_t> med_wire;
  CHECK(ws_encode_frame(
            NS_WS_OP_BINARY, true, true, mask, medium.data(), medium.size(), med_wire) ==
        NS_FETCH_OK);
  CHECK(med_wire.size() == 4u + 4u + medium.size());
  CHECK((med_wire[1] & 0x7Fu) == 126u);

  WsFrame med_decoded;
  size_t med_consumed = 0;
  CHECK(ws_decode_frame(med_wire.data(), med_wire.size(), med_decoded, med_consumed) ==
        NS_FETCH_OK);
  CHECK(med_consumed == med_wire.size());
  CHECK(med_decoded.opcode == NS_WS_OP_BINARY);
  CHECK(med_decoded.payload == medium);

  // Extended 64-bit payload (> 65535 bytes) unmasked round-trip
  std::vector<uint8_t> large(70000u, 0xA5u);
  large[12345] = 0x5Au;
  std::vector<uint8_t> large_wire;
  CHECK(ws_encode_frame(
            NS_WS_OP_BINARY, true, false, nullptr, large.data(), large.size(), large_wire) ==
        NS_FETCH_OK);
  CHECK((large_wire[1] & 0x7Fu) == 127u);
  WsFrame large_decoded;
  size_t large_consumed = 0;
  CHECK(ws_decode_frame(large_wire.data(), large_wire.size(), large_decoded, large_consumed) ==
        NS_FETCH_OK);
  CHECK(large_consumed == large_wire.size());
  CHECK(large_decoded.payload == large);
}

void test_live_loopback_http1_and_redirect_and_cancel() {
  using namespace ns::webfetch;

  const int listen_fd = socket(AF_INET, SOCK_STREAM, 0);
  CHECK(listen_fd >= 0);
  int opt = 1;
  setsockopt(listen_fd, SOL_SOCKET, SO_REUSEADDR, &opt, sizeof(opt));

  struct sockaddr_in addr {};
  addr.sin_family = AF_INET;
  addr.sin_addr.s_addr = htonl(INADDR_LOOPBACK);
  addr.sin_port = 0;
  CHECK(bind(listen_fd, reinterpret_cast<struct sockaddr*>(&addr), sizeof(addr)) == 0);
  CHECK(listen(listen_fd, 8) == 0);

  socklen_t addr_len = sizeof(addr);
  CHECK(getsockname(listen_fd, reinterpret_cast<struct sockaddr*>(&addr), &addr_len) == 0);
  const uint16_t port = ntohs(addr.sin_port);

  std::atomic<bool> stop{false};
  std::thread server([&]() {
    for (int i = 0; i < 4 && !stop.load(); ++i) {
      const int client = accept(listen_fd, nullptr, nullptr);
      if (client < 0) {
        break;
      }
      char req_buf[2048];
      const ssize_t n = recv(client, req_buf, sizeof(req_buf) - 1, 0);
      const std::string req_str(req_buf, n > 0 ? static_cast<size_t>(n) : 0u);

      std::string response;
      if (req_str.rfind("GET /redirect ", 0) == 0) {
        response =
            "HTTP/1.1 302 Found\r\n"
            "Location: /chunked\r\n"
            "Content-Length: 0\r\n"
            "Connection: close\r\n\r\n";
      } else if (req_str.rfind("GET /chunked ", 0) == 0) {
        response =
            "HTTP/1.1 200 OK\r\n"
            "Content-Type: text/plain\r\n"
            "Transfer-Encoding: chunked\r\n"
            "Connection: close\r\n\r\n"
            "4\r\nNDK-\r\n"
            "4\r\nLIVE\r\n"
            "0\r\n\r\n";
      } else if (req_str.rfind("POST /echo ", 0) == 0) {
        const size_t body_pos = req_str.find("\r\n\r\n");
        const std::string body =
            body_pos == std::string::npos ? "" : req_str.substr(body_pos + 4u);
        response =
            "HTTP/1.1 201 Created\r\n"
            "Content-Type: text/plain\r\n"
            "Content-Length: " + std::to_string(body.size()) + "\r\n"
            "Connection: close\r\n\r\n" + body;
      } else {
        // Slow endpoint for abort test: wait briefly before closing
        usleep(400000);
        response = "HTTP/1.1 200 OK\r\nContent-Length: 2\r\n\r\nok";
      }

      const ssize_t ignored = send(client, response.data(), response.size(), 0);
      (void)ignored;
      close(client);
    }
  });

  // 1. Live loopback GET with 302 redirect -> chunked response
  HttpRequest get_req;
  get_req.method = "GET";
  get_req.url = "http://127.0.0.1:" + std::to_string(port) + "/redirect";
  get_req.redirect = NS_FETCH_REDIRECT_FOLLOW;
  get_req.timeout_ms = 5000;

  HttpResponse get_res;
  CHECK(execute_http1_request(get_req, get_res) == NS_FETCH_OK);
  CHECK(get_res.status == 200);
  CHECK(get_res.redirected);
  CHECK(get_res.url == "http://127.0.0.1:" + std::to_string(port) + "/chunked");
  CHECK(std::string(get_res.body.begin(), get_res.body.end()) == "NDK-LIVE");

  // 2. Live loopback POST with body
  HttpRequest post_req;
  post_req.method = "POST";
  post_req.url = "http://127.0.0.1:" + std::to_string(port) + "/echo";
  const std::string payload = "hello-android-ndk-posix";
  post_req.body.assign(payload.begin(), payload.end());
  post_req.headers.push_back(HttpHeader{"Content-Type", "text/plain"});
  post_req.timeout_ms = 5000;

  HttpResponse post_res;
  CHECK(execute_http1_request(post_req, post_res) == NS_FETCH_OK);
  CHECK(post_res.status == 201);
  CHECK(std::string(post_res.body.begin(), post_res.body.end()) == payload);

  // 3. Live loopback cancel via eventfd/pipe while awaiting slow response
  NsFetchCancelToken* cancel = ns_fetch_cancel_create();
  CHECK(cancel != nullptr);
  std::thread aborter([cancel]() {
    usleep(50000);
    ns_fetch_cancel_trigger(cancel);
  });

  HttpRequest slow_req;
  slow_req.method = "GET";
  slow_req.url = "http://127.0.0.1:" + std::to_string(port) + "/slow";
  slow_req.timeout_ms = 5000;
  slow_req.cancel_token = cancel;

  HttpResponse slow_res;
  CHECK(execute_http1_request(slow_req, slow_res) == NS_FETCH_ERR_ABORTED);

  aborter.join();
  ns_fetch_cancel_destroy(cancel);
  stop.store(true);
  close(listen_fd);
  server.join();
}

}  // namespace

int main() {
  test_url_and_redirect_parsing();
  test_http1_head_parsing_and_chunked_decoding();
  test_websocket_rfc6455_frames_and_handshake();
  test_live_loopback_http1_and_redirect_and_cancel();
  std::cout << "ns_web_fetch_ndk_test: ALL " << g_passed << " assertions PASSED.\n";
  return 0;
}
