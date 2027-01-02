#include "ns_web_fetch_ndk.h"

#include <cctype>
#include <cstdlib>
#include <string>
#include <vector>

namespace {

std::string to_lower_ascii(const std::string& input) {
  std::string out = input;
  for (char& ch : out) {
    ch = static_cast<char>(std::tolower(static_cast<unsigned char>(ch)));
  }
  return out;
}

std::string trim_ows(const std::string& input) {
  size_t start = 0;
  while (start < input.size() && (input[start] == ' ' || input[start] == '\t')) {
    ++start;
  }
  size_t end = input.size();
  while (end > start && (input[end - 1] == ' ' || input[end - 1] == '\t')) {
    --end;
  }
  return input.substr(start, end - start);
}

uint16_t default_port_for_scheme(const std::string& scheme) {
  if (scheme == "https" || scheme == "wss") {
    return 443;
  }
  return 80;
}

}  // namespace

namespace ns::webfetch {

NsFetchError parse_url(const std::string& raw_url, ParsedUrl& out_url) {
  const size_t scheme_pos = raw_url.find("://");
  if (scheme_pos == std::string::npos || scheme_pos == 0) {
    return NS_FETCH_ERR_INVALID_URL;
  }
  const std::string scheme = to_lower_ascii(raw_url.substr(0, scheme_pos));
  if (scheme != "http" && scheme != "https" && scheme != "ws" && scheme != "wss") {
    return NS_FETCH_ERR_INVALID_URL;
  }

  const size_t auth_start = scheme_pos + 3u;
  const size_t path_pos = raw_url.find_first_of("/?#", auth_start);
  const std::string authority =
      (path_pos == std::string::npos)
          ? raw_url.substr(auth_start)
          : raw_url.substr(auth_start, path_pos - auth_start);

  if (authority.empty()) {
    return NS_FETCH_ERR_INVALID_URL;
  }

  std::string host;
  uint16_t port = default_port_for_scheme(scheme);

  if (authority[0] == '[') {
    const size_t close_bracket = authority.find(']');
    if (close_bracket == std::string::npos || close_bracket == 1u) {
      return NS_FETCH_ERR_INVALID_URL;
    }
    host = authority.substr(1u, close_bracket - 1u);
    if (close_bracket + 1u < authority.size()) {
      if (authority[close_bracket + 1u] != ':') {
        return NS_FETCH_ERR_INVALID_URL;
      }
      const std::string port_part = authority.substr(close_bracket + 2u);
      if (port_part.empty()) {
        return NS_FETCH_ERR_INVALID_URL;
      }
      const long parsed_port = std::strtol(port_part.c_str(), nullptr, 10);
      if (parsed_port <= 0 || parsed_port > 65535) {
        return NS_FETCH_ERR_INVALID_URL;
      }
      port = static_cast<uint16_t>(parsed_port);
    }
  } else {
    const size_t colon = authority.rfind(':');
    if (colon != std::string::npos) {
      host = authority.substr(0, colon);
      const std::string port_part = authority.substr(colon + 1u);
      if (port_part.empty()) {
        return NS_FETCH_ERR_INVALID_URL;
      }
      char* endptr = nullptr;
      const long parsed_port = std::strtol(port_part.c_str(), &endptr, 10);
      if (endptr == nullptr || *endptr != '\0' || parsed_port <= 0 || parsed_port > 65535) {
        return NS_FETCH_ERR_INVALID_URL;
      }
      port = static_cast<uint16_t>(parsed_port);
    } else {
      host = authority;
    }
  }

  if (host.empty()) {
    return NS_FETCH_ERR_INVALID_URL;
  }

  std::string path_and_query = "/";
  if (path_pos != std::string::npos) {
    const size_t hash_pos = raw_url.find('#', path_pos);
    const std::string tail = (hash_pos == std::string::npos)
                                 ? raw_url.substr(path_pos)
                                 : raw_url.substr(path_pos, hash_pos - path_pos);
    if (!tail.empty()) {
      path_and_query = (tail[0] == '?') ? ("/" + tail) : tail;
    }
  }

  out_url.scheme = scheme;
  out_url.host = host;
  out_url.port = port;
  out_url.path_and_query = path_and_query;
  out_url.is_tls = (scheme == "https" || scheme == "wss");
  return NS_FETCH_OK;
}

NsFetchError resolve_redirect_url(
    const ParsedUrl& base,
    const std::string& location,
    std::string& out_resolved) {
  if (location.empty()) {
    return NS_FETCH_ERR_INVALID_URL;
  }
  if (location.find("://") != std::string::npos) {
    out_resolved = location;
    return NS_FETCH_OK;
  }
  if (location.size() >= 2u && location[0] == '/' && location[1] == '/') {
    out_resolved = base.scheme + ":" + location;
    return NS_FETCH_OK;
  }

  const bool is_default = (base.port == default_port_for_scheme(base.scheme));
  const bool is_ipv6 = (base.host.find(':') != std::string::npos);
  std::string origin = base.scheme + "://" + (is_ipv6 ? ("[" + base.host + "]") : base.host);
  if (!is_default) {
    origin += ":" + std::to_string(base.port);
  }

  if (location[0] == '/') {
    out_resolved = origin + location;
    return NS_FETCH_OK;
  }

  const size_t query_pos = base.path_and_query.find('?');
  const std::string base_path = (query_pos == std::string::npos)
                                    ? base.path_and_query
                                    : base.path_and_query.substr(0, query_pos);
  const size_t last_slash = base_path.rfind('/');
  const std::string dir =
      (last_slash == std::string::npos) ? "/" : base_path.substr(0, last_slash + 1u);
  out_resolved = origin + dir + location;
  return NS_FETCH_OK;
}

std::vector<uint8_t> build_http1_request(
    const ParsedUrl& target,
    const std::string& method,
    const std::vector<HttpHeader>& headers,
    const std::vector<uint8_t>& body) {
  std::string head;
  head.reserve(256u + headers.size() * 48u);
  head += method + " " + target.path_and_query + " HTTP/1.1\r\n";

  bool has_host = false;
  bool has_connection = false;
  bool has_content_length = false;

  for (const auto& h : headers) {
    const std::string lower = to_lower_ascii(h.name);
    if (lower == "host") has_host = true;
    if (lower == "connection") has_connection = true;
    if (lower == "content-length") has_content_length = true;
    head += h.name + ": " + h.value + "\r\n";
  }

  if (!has_host) {
    const bool is_default = (target.port == default_port_for_scheme(target.scheme));
    const bool is_ipv6 = (target.host.find(':') != std::string::npos);
    head += "Host: ";
    head += is_ipv6 ? ("[" + target.host + "]") : target.host;
    if (!is_default) {
      head += ":" + std::to_string(target.port);
    }
    head += "\r\n";
  }
  if (!has_connection) {
    head += "Connection: close\r\n";
  }
  if (!has_content_length && !body.empty()) {
    head += "Content-Length: " + std::to_string(body.size()) + "\r\n";
  }
  head += "\r\n";

  std::vector<uint8_t> wire;
  wire.reserve(head.size() + body.size());
  wire.insert(wire.end(), head.begin(), head.end());
  wire.insert(wire.end(), body.begin(), body.end());
  return wire;
}

NsFetchError parse_http1_response_head(
    const uint8_t* data,
    size_t length,
    HttpResponseHead& out_head) {
  if (data == nullptr || length < 4u) {
    return NS_FETCH_ERR_INCOMPLETE;
  }

  size_t sep = std::string::npos;
  for (size_t i = 0; i + 3u < length; ++i) {
    if (data[i] == '\r' && data[i + 1u] == '\n' && data[i + 2u] == '\r' &&
        data[i + 3u] == '\n') {
      sep = i;
      break;
    }
  }
  if (sep == std::string::npos) {
    return NS_FETCH_ERR_INCOMPLETE;
  }

  out_head = HttpResponseHead{};
  out_head.header_end_offset = sep + 4u;

  const std::string header_block(reinterpret_cast<const char*>(data), sep);
  const size_t first_crlf = header_block.find("\r\n");
  const std::string status_line =
      (first_crlf == std::string::npos) ? header_block : header_block.substr(0, first_crlf);

  if (status_line.rfind("HTTP/1.", 0) != 0) {
    return NS_FETCH_ERR_PARSE;
  }
  const size_t sp1 = status_line.find(' ');
  if (sp1 == std::string::npos || sp1 + 4u > status_line.size()) {
    return NS_FETCH_ERR_PARSE;
  }
  const std::string code_str = status_line.substr(sp1 + 1u, 3u);
  if (!std::isdigit(static_cast<unsigned char>(code_str[0])) ||
      !std::isdigit(static_cast<unsigned char>(code_str[1])) ||
      !std::isdigit(static_cast<unsigned char>(code_str[2]))) {
    return NS_FETCH_ERR_PARSE;
  }
  out_head.status = std::atoi(code_str.c_str());
  if (sp1 + 5u <= status_line.size() && status_line[sp1 + 4u] == ' ') {
    out_head.status_text = status_line.substr(sp1 + 5u);
  }

  if (first_crlf == std::string::npos) {
    return NS_FETCH_OK;
  }

  size_t pos = first_crlf + 2u;
  while (pos < header_block.size()) {
    size_t next = header_block.find("\r\n", pos);
    if (next == std::string::npos) {
      next = header_block.size();
    }
    const std::string line = header_block.substr(pos, next - pos);
    pos = next + 2u;
    if (line.empty()) {
      continue;
    }
    const size_t colon = line.find(':');
    if (colon == std::string::npos || colon == 0) {
      return NS_FETCH_ERR_PARSE;
    }
    const std::string name = to_lower_ascii(trim_ows(line.substr(0, colon)));
    const std::string value = trim_ows(line.substr(colon + 1u));
    out_head.headers.push_back(HttpHeader{name, value});

    if (name == "content-length") {
      char* endptr = nullptr;
      const long long parsed_len = std::strtoll(value.c_str(), &endptr, 10);
      if (endptr == nullptr || *endptr != '\0' || parsed_len < 0) {
        return NS_FETCH_ERR_PARSE;
      }
      out_head.content_length = static_cast<int64_t>(parsed_len);
    } else if (name == "transfer-encoding") {
      if (to_lower_ascii(value).find("chunked") != std::string::npos) {
        out_head.is_chunked = true;
      }
    } else if (name == "location") {
      out_head.location = value;
    }
  }

  return NS_FETCH_OK;
}

NsFetchError decode_chunked_body(
    const uint8_t* data,
    size_t length,
    std::vector<uint8_t>& out_decoded,
    size_t* out_consumed) {
  out_decoded.clear();
  if (out_consumed != nullptr) {
    *out_consumed = 0;
  }
  if (data == nullptr && length > 0) {
    return NS_FETCH_ERR_INVALID_ARG;
  }

  size_t pos = 0;
  while (true) {
    size_t line_end = std::string::npos;
    for (size_t i = pos; i + 1u < length; ++i) {
      if (data[i] == '\r' && data[i + 1u] == '\n') {
        line_end = i;
        break;
      }
    }
    if (line_end == std::string::npos) {
      return NS_FETCH_ERR_INCOMPLETE;
    }

    std::string size_line(reinterpret_cast<const char*>(data + pos), line_end - pos);
    const size_t semi = size_line.find(';');
    if (semi != std::string::npos) {
      size_line.resize(semi);
    }
    size_line = trim_ows(size_line);
    if (size_line.empty()) {
      return NS_FETCH_ERR_CHUNKED;
    }

    uint64_t chunk_size = 0;
    for (char ch : size_line) {
      uint64_t digit = 0;
      if (ch >= '0' && ch <= '9') {
        digit = static_cast<uint64_t>(ch - '0');
      } else if (ch >= 'a' && ch <= 'f') {
        digit = static_cast<uint64_t>(10 + (ch - 'a'));
      } else if (ch >= 'A' && ch <= 'F') {
        digit = static_cast<uint64_t>(10 + (ch - 'A'));
      } else {
        return NS_FETCH_ERR_CHUNKED;
      }
      if (chunk_size > (UINT64_MAX >> 4u)) {
        return NS_FETCH_ERR_CHUNKED;
      }
      chunk_size = (chunk_size << 4u) | digit;
    }

    pos = line_end + 2u;

    if (chunk_size == 0) {
      while (true) {
        if (pos + 1u >= length) {
          return NS_FETCH_ERR_INCOMPLETE;
        }
        if (data[pos] == '\r' && data[pos + 1u] == '\n') {
          pos += 2u;
          if (out_consumed != nullptr) {
            *out_consumed = pos;
          }
          return NS_FETCH_OK;
        }
        size_t trailer_end = std::string::npos;
        for (size_t i = pos; i + 1u < length; ++i) {
          if (data[i] == '\r' && data[i + 1u] == '\n') {
            trailer_end = i;
            break;
          }
        }
        if (trailer_end == std::string::npos) {
          return NS_FETCH_ERR_INCOMPLETE;
        }
        pos = trailer_end + 2u;
      }
    }

    if (chunk_size > length - pos || length - pos - static_cast<size_t>(chunk_size) < 2u) {
      return NS_FETCH_ERR_INCOMPLETE;
    }

    out_decoded.insert(
        out_decoded.end(),
        data + pos,
        data + pos + static_cast<size_t>(chunk_size));
    pos += static_cast<size_t>(chunk_size);

    if (data[pos] != '\r' || data[pos + 1u] != '\n') {
      return NS_FETCH_ERR_CHUNKED;
    }
    pos += 2u;
  }
}

}  // namespace ns::webfetch
