#include "ns_web_fetch_ndk.h"

#include <arpa/inet.h>
#include <errno.h>
#include <fcntl.h>
#include <netdb.h>
#include <poll.h>
#include <sys/socket.h>
#include <sys/types.h>
#include <unistd.h>

#if defined(__linux__)
#include <sys/eventfd.h>
#endif

#include <algorithm>
#include <atomic>
#include <cctype>
#include <chrono>
#include <mutex>

struct NsFetchCancelToken {
  int read_fd = -1;
  int write_fd = -1;
  bool is_eventfd = false;
  std::atomic<bool> triggered{false};
};

namespace {

std::mutex g_tls_mutex;
NsFetchTlsVtable g_tls_vtable = {nullptr, nullptr, nullptr, nullptr, nullptr};

bool has_valid_tls_vtable(const NsFetchTlsVtable& vt) {
  return vt.connect != nullptr && vt.read != nullptr && vt.write != nullptr && vt.close != nullptr;
}

std::string to_lower_ascii(const std::string& input) {
  std::string out = input;
  for (char& ch : out) {
    ch = static_cast<char>(std::tolower(static_cast<unsigned char>(ch)));
  }
  return out;
}

bool set_nonblocking(int fd) {
  int flags = fcntl(fd, F_GETFL, 0);
  if (flags < 0) {
    return false;
  }
  return fcntl(fd, F_SETFL, flags | O_NONBLOCK) == 0;
}

int remaining_ms(std::chrono::steady_clock::time_point deadline, int total_timeout_ms) {
  if (total_timeout_ms <= 0) {
    return -1;
  }
  const auto now = std::chrono::steady_clock::now();
  if (now >= deadline) {
    return 0;
  }
  return static_cast<int>(
      std::chrono::duration_cast<std::chrono::milliseconds>(deadline - now).count());
}

NsFetchError wait_for_fd(
    int fd,
    short events,
    NsFetchCancelToken* cancel_token,
    std::chrono::steady_clock::time_point deadline,
    int total_timeout_ms) {
  while (true) {
    if (cancel_token != nullptr && ns_fetch_cancel_is_triggered(cancel_token) != 0) {
      return NS_FETCH_ERR_ABORTED;
    }
    const int wait_ms = remaining_ms(deadline, total_timeout_ms);
    if (total_timeout_ms > 0 && wait_ms == 0) {
      return NS_FETCH_ERR_TIMEOUT;
    }

    struct pollfd pfds[2];
    nfds_t nfds = 1;
    pfds[0].fd = fd;
    pfds[0].events = events;
    pfds[0].revents = 0;

    const int cancel_fd = ns_fetch_cancel_fd(cancel_token);
    if (cancel_fd >= 0) {
      pfds[1].fd = cancel_fd;
      pfds[1].events = POLLIN;
      pfds[1].revents = 0;
      nfds = 2;
    }

    const int rc = poll(pfds, nfds, wait_ms);
    if (rc < 0) {
      if (errno == EINTR) {
        continue;
      }
      return NS_FETCH_ERR_IO;
    }
    if (rc == 0) {
      return NS_FETCH_ERR_TIMEOUT;
    }
    if (nfds == 2 && (pfds[1].revents & POLLIN) != 0) {
      return NS_FETCH_ERR_ABORTED;
    }
    if ((pfds[0].revents & (POLLERR | POLLNVAL)) != 0) {
      return NS_FETCH_ERR_IO;
    }
    if ((pfds[0].revents & (events | POLLHUP)) != 0) {
      return NS_FETCH_OK;
    }
  }
}

NsFetchError connect_tcp_nonblocking(
    const ns::webfetch::ParsedUrl& target,
    NsFetchCancelToken* cancel_token,
    std::chrono::steady_clock::time_point deadline,
    int timeout_ms,
    int& out_fd) {
  out_fd = -1;
  struct addrinfo hints {};
  hints.ai_family = AF_UNSPEC;
  hints.ai_socktype = SOCK_STREAM;

  const std::string port_str = std::to_string(target.port);
  struct addrinfo* res = nullptr;
  const int gai_rc = getaddrinfo(target.host.c_str(), port_str.c_str(), &hints, &res);
  if (gai_rc != 0 || res == nullptr) {
    return NS_FETCH_ERR_DNS;
  }

  NsFetchError last_err = NS_FETCH_ERR_CONNECT;
  for (struct addrinfo* ai = res; ai != nullptr; ai = ai->ai_next) {
    if (cancel_token != nullptr && ns_fetch_cancel_is_triggered(cancel_token) != 0) {
      last_err = NS_FETCH_ERR_ABORTED;
      break;
    }

    const int fd = socket(ai->ai_family, ai->ai_socktype, ai->ai_protocol);
    if (fd < 0) {
      continue;
    }
    if (!set_nonblocking(fd)) {
      close(fd);
      continue;
    }

    const int conn_rc = connect(fd, ai->ai_addr, ai->ai_addrlen);
    if (conn_rc == 0) {
      out_fd = fd;
      freeaddrinfo(res);
      return NS_FETCH_OK;
    }
    if (errno == EINPROGRESS) {
      const NsFetchError wait_err =
          wait_for_fd(fd, POLLOUT, cancel_token, deadline, timeout_ms);
      if (wait_err != NS_FETCH_OK) {
        close(fd);
        last_err = wait_err;
        if (wait_err == NS_FETCH_ERR_ABORTED || wait_err == NS_FETCH_ERR_TIMEOUT) {
          break;
        }
        continue;
      }
      int so_err = 0;
      socklen_t so_len = sizeof(so_err);
      if (getsockopt(fd, SOL_SOCKET, SO_ERROR, &so_err, &so_len) == 0 && so_err == 0) {
        out_fd = fd;
        freeaddrinfo(res);
        return NS_FETCH_OK;
      }
    }
    close(fd);
    last_err = NS_FETCH_ERR_CONNECT;
  }

  freeaddrinfo(res);
  return last_err;
}

struct SocketTransport {
  int fd = -1;
  void* tls_ctx = nullptr;
  NsFetchTlsVtable tls_vt = {nullptr, nullptr, nullptr, nullptr, nullptr};
  bool use_tls = false;

  ~SocketTransport() {
    if (use_tls && tls_ctx != nullptr && tls_vt.close != nullptr) {
      tls_vt.close(tls_ctx);
      tls_ctx = nullptr;
    }
    if (fd >= 0) {
      close(fd);
      fd = -1;
    }
  }

  NsFetchError write_all(
      const uint8_t* data,
      size_t len,
      NsFetchCancelToken* cancel_token,
      std::chrono::steady_clock::time_point deadline,
      int timeout_ms) {
    size_t offset = 0;
    while (offset < len) {
      if (cancel_token != nullptr && ns_fetch_cancel_is_triggered(cancel_token) != 0) {
        return NS_FETCH_ERR_ABORTED;
      }
      int64_t written = 0;
      if (use_tls) {
        written = tls_vt.write(tls_ctx, data + offset, len - offset);
      } else {
        written = static_cast<int64_t>(send(fd, data + offset, len - offset, MSG_NOSIGNAL));
      }
      if (written > 0) {
        offset += static_cast<size_t>(written);
        continue;
      }
      if (!use_tls && written < 0 && (errno == EAGAIN || errno == EWOULDBLOCK)) {
        const NsFetchError wait_err =
            wait_for_fd(fd, POLLOUT, cancel_token, deadline, timeout_ms);
        if (wait_err != NS_FETCH_OK) {
          return wait_err;
        }
        continue;
      }
      if (!use_tls && written < 0 && errno == EINTR) {
        continue;
      }
      return NS_FETCH_ERR_IO;
    }
    return NS_FETCH_OK;
  }

  NsFetchError read_some(
      uint8_t* buf,
      size_t cap,
      size_t& out_read,
      NsFetchCancelToken* cancel_token,
      std::chrono::steady_clock::time_point deadline,
      int timeout_ms) {
    out_read = 0;
    while (true) {
      if (cancel_token != nullptr && ns_fetch_cancel_is_triggered(cancel_token) != 0) {
        return NS_FETCH_ERR_ABORTED;
      }
      int64_t n = 0;
      if (use_tls) {
        n = tls_vt.read(tls_ctx, buf, cap);
      } else {
        n = static_cast<int64_t>(recv(fd, buf, cap, 0));
      }
      if (n >= 0) {
        out_read = static_cast<size_t>(n);
        return NS_FETCH_OK;
      }
      if (!use_tls && (errno == EAGAIN || errno == EWOULDBLOCK)) {
        const NsFetchError wait_err =
            wait_for_fd(fd, POLLIN, cancel_token, deadline, timeout_ms);
        if (wait_err != NS_FETCH_OK) {
          return wait_err;
        }
        continue;
      }
      if (!use_tls && errno == EINTR) {
        continue;
      }
      return NS_FETCH_ERR_IO;
    }
  }
};

bool is_redirect_status(int status) {
  return status == 301 || status == 302 || status == 303 || status == 307 || status == 308;
}

bool is_null_body_status(int status) {
  return status == 204 || status == 205 || status == 304 || (status >= 100 && status < 200);
}

}  // namespace

extern "C" {

NsFetchCancelToken* ns_fetch_cancel_create(void) {
  auto* token = new NsFetchCancelToken();
#if defined(__linux__)
  const int efd = eventfd(0, EFD_NONBLOCK | EFD_CLOEXEC);
  if (efd >= 0) {
    token->read_fd = efd;
    token->write_fd = efd;
    token->is_eventfd = true;
    return token;
  }
#endif
  int fds[2] = {-1, -1};
  if (pipe(fds) == 0) {
    set_nonblocking(fds[0]);
    set_nonblocking(fds[1]);
    token->read_fd = fds[0];
    token->write_fd = fds[1];
    token->is_eventfd = false;
  }
  return token;
}

void ns_fetch_cancel_trigger(NsFetchCancelToken* token) {
  if (token == nullptr) {
    return;
  }
  const bool was_triggered = token->triggered.exchange(true);
  if (was_triggered || token->write_fd < 0) {
    return;
  }
  if (token->is_eventfd) {
    const uint64_t val = 1;
    const ssize_t ignored = write(token->write_fd, &val, sizeof(val));
    (void)ignored;
  } else {
    const uint8_t byte = 1;
    const ssize_t ignored = write(token->write_fd, &byte, sizeof(byte));
    (void)ignored;
  }
}

int ns_fetch_cancel_is_triggered(const NsFetchCancelToken* token) {
  if (token == nullptr) {
    return 0;
  }
  return token->triggered.load() ? 1 : 0;
}

int ns_fetch_cancel_fd(const NsFetchCancelToken* token) {
  return token != nullptr ? token->read_fd : -1;
}

void ns_fetch_cancel_destroy(NsFetchCancelToken* token) {
  if (token == nullptr) {
    return;
  }
  if (token->is_eventfd) {
    if (token->read_fd >= 0) {
      close(token->read_fd);
    }
  } else {
    if (token->read_fd >= 0) {
      close(token->read_fd);
    }
    if (token->write_fd >= 0) {
      close(token->write_fd);
    }
  }
  delete token;
}

void ns_fetch_register_tls_vtable(const NsFetchTlsVtable* vtable) {
  std::lock_guard<std::mutex> lock(g_tls_mutex);
  if (vtable == nullptr) {
    g_tls_vtable = {nullptr, nullptr, nullptr, nullptr, nullptr};
  } else {
    g_tls_vtable = *vtable;
  }
}

int ns_fetch_has_tls_vtable(void) {
  std::lock_guard<std::mutex> lock(g_tls_mutex);
  return has_valid_tls_vtable(g_tls_vtable) ? 1 : 0;
}

int ns_fetch_tls_connect(int sock_fd, const char* host, void** out_tls_ctx) {
  if (host == nullptr || out_tls_ctx == nullptr) {
    return NS_FETCH_ERR_INVALID_ARG;
  }
  NsFetchTlsVtable vt;
  {
    std::lock_guard<std::mutex> lock(g_tls_mutex);
    vt = g_tls_vtable;
  }
  if (!has_valid_tls_vtable(vt)) {
    return NS_FETCH_ERR_TLS_UNAVAILABLE;
  }
  const int rc = vt.connect(sock_fd, host, vt.userdata, out_tls_ctx);
  return rc == 0 ? NS_FETCH_OK : NS_FETCH_ERR_TLS_HANDSHAKE;
}

}  // extern "C"

namespace ns::webfetch {

NsFetchError execute_http1_request(const HttpRequest& request, HttpResponse& out_response) {
  out_response = HttpResponse{};
  std::string current_url = request.url;
  std::string current_method = request.method;
  std::vector<HttpHeader> current_headers = request.headers;
  std::vector<uint8_t> current_body = request.body;

  const auto deadline =
      std::chrono::steady_clock::now() + std::chrono::milliseconds(request.timeout_ms);
  const int max_hops = request.max_redirects >= 0 ? request.max_redirects : 20;

  for (int hop = 0; hop <= max_hops; ++hop) {
    if (request.cancel_token != nullptr &&
        ns_fetch_cancel_is_triggered(request.cancel_token) != 0) {
      return NS_FETCH_ERR_ABORTED;
    }

    ParsedUrl parsed;
    const NsFetchError url_err = parse_url(current_url, parsed);
    if (url_err != NS_FETCH_OK) {
      return url_err;
    }

    SocketTransport transport;
    const NsFetchError conn_err = connect_tcp_nonblocking(
        parsed, request.cancel_token, deadline, request.timeout_ms, transport.fd);
    if (conn_err != NS_FETCH_OK) {
      return conn_err;
    }

    if (parsed.is_tls) {
      {
        std::lock_guard<std::mutex> lock(g_tls_mutex);
        transport.tls_vt = g_tls_vtable;
      }
      if (!has_valid_tls_vtable(transport.tls_vt)) {
        return NS_FETCH_ERR_TLS_UNAVAILABLE;
      }
      const int tls_rc = transport.tls_vt.connect(
          transport.fd, parsed.host.c_str(), transport.tls_vt.userdata, &transport.tls_ctx);
      if (tls_rc != 0 || transport.tls_ctx == nullptr) {
        return NS_FETCH_ERR_TLS_HANDSHAKE;
      }
      transport.use_tls = true;
    }

    const std::vector<uint8_t> wire_req =
        build_http1_request(parsed, current_method, current_headers, current_body);
    const NsFetchError write_err = transport.write_all(
        wire_req.data(), wire_req.size(), request.cancel_token, deadline, request.timeout_ms);
    if (write_err != NS_FETCH_OK) {
      return write_err;
    }

    std::vector<uint8_t> recv_buf;
    recv_buf.reserve(4096u);
    HttpResponseHead head;
    bool head_parsed = false;

    uint8_t tmp[4096];
    while (!head_parsed) {
      size_t n = 0;
      const NsFetchError read_err = transport.read_some(
          tmp, sizeof(tmp), n, request.cancel_token, deadline, request.timeout_ms);
      if (read_err != NS_FETCH_OK) {
        return read_err;
      }
      if (n == 0) {
        return NS_FETCH_ERR_PARSE;
      }
      recv_buf.insert(recv_buf.end(), tmp, tmp + n);
      const NsFetchError parse_err =
          parse_http1_response_head(recv_buf.data(), recv_buf.size(), head);
      if (parse_err == NS_FETCH_OK) {
        head_parsed = true;
      } else if (parse_err != NS_FETCH_ERR_INCOMPLETE) {
        return parse_err;
      }
    }

    std::vector<uint8_t> raw_body(
        recv_buf.begin() + static_cast<std::ptrdiff_t>(head.header_end_offset), recv_buf.end());
    std::vector<uint8_t> decoded_body;

    const bool suppress_body = (current_method == "HEAD") || is_null_body_status(head.status);
    if (!suppress_body) {
      if (head.is_chunked) {
        while (true) {
          const NsFetchError dec_err =
              decode_chunked_body(raw_body.data(), raw_body.size(), decoded_body);
          if (dec_err == NS_FETCH_OK) {
            break;
          }
          if (dec_err != NS_FETCH_ERR_INCOMPLETE) {
            return dec_err;
          }
          size_t n = 0;
          const NsFetchError read_err = transport.read_some(
              tmp, sizeof(tmp), n, request.cancel_token, deadline, request.timeout_ms);
          if (read_err != NS_FETCH_OK) {
            return read_err;
          }
          if (n == 0) {
            return NS_FETCH_ERR_CHUNKED;
          }
          raw_body.insert(raw_body.end(), tmp, tmp + n);
        }
      } else if (head.content_length >= 0) {
        const size_t expected = static_cast<size_t>(head.content_length);
        while (raw_body.size() < expected) {
          size_t n = 0;
          const NsFetchError read_err = transport.read_some(
              tmp, sizeof(tmp), n, request.cancel_token, deadline, request.timeout_ms);
          if (read_err != NS_FETCH_OK) {
            return read_err;
          }
          if (n == 0) {
            return NS_FETCH_ERR_IO;
          }
          raw_body.insert(raw_body.end(), tmp, tmp + n);
        }
        raw_body.resize(expected);
        decoded_body = std::move(raw_body);
      } else {
        while (true) {
          size_t n = 0;
          const NsFetchError read_err = transport.read_some(
              tmp, sizeof(tmp), n, request.cancel_token, deadline, request.timeout_ms);
          if (read_err != NS_FETCH_OK) {
            return read_err;
          }
          if (n == 0) {
            break;
          }
          raw_body.insert(raw_body.end(), tmp, tmp + n);
        }
        decoded_body = std::move(raw_body);
      }
    }

    if (is_redirect_status(head.status) && !head.location.empty()) {
      if (request.redirect == NS_FETCH_REDIRECT_ERROR) {
        return NS_FETCH_ERR_REDIRECT_DISALLOWED;
      }
      if (request.redirect == NS_FETCH_REDIRECT_FOLLOW) {
        if (hop == max_hops) {
          return NS_FETCH_ERR_TOO_MANY_REDIRECTS;
        }
        std::string next_url;
        const NsFetchError redir_err = resolve_redirect_url(parsed, head.location, next_url);
        if (redir_err != NS_FETCH_OK) {
          return redir_err;
        }
        current_url = next_url;
        if (head.status == 303 ||
            ((head.status == 301 || head.status == 302) && current_method == "POST")) {
          current_method = "GET";
          current_body.clear();
          current_headers.erase(
              std::remove_if(
                  current_headers.begin(),
                  current_headers.end(),
                  [](const HttpHeader& h) {
                    const std::string lower = to_lower_ascii(h.name);
                    return lower == "content-length" || lower == "content-type";
                  }),
              current_headers.end());
        }
        continue;
      }
    }

    out_response.status = head.status;
    out_response.status_text = std::move(head.status_text);
    out_response.headers = std::move(head.headers);
    out_response.body = std::move(decoded_body);
    out_response.url = current_url;
    out_response.redirected = (hop > 0);
    return NS_FETCH_OK;
  }

  return NS_FETCH_ERR_TOO_MANY_REDIRECTS;
}

}  // namespace ns::webfetch
