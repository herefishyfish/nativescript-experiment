#include "ns_web_fetch_ndk.h"

#include <cctype>
#include <cstring>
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

uint16_t default_port_for_scheme(const std::string& scheme) {
  if (scheme == "https" || scheme == "wss") {
    return 443;
  }
  return 80;
}

// Pure C++17 SHA-1 for RFC 6455 Sec-WebSocket-Accept (zero external deps)
void sha1_compute(const uint8_t* data, size_t len, uint8_t out[20]) {
  uint32_t h0 = 0x67452301u;
  uint32_t h1 = 0xEFCDAB89u;
  uint32_t h2 = 0x98BADCFEu;
  uint32_t h3 = 0x10325476u;
  uint32_t h4 = 0xC3D2E1F0u;

  std::vector<uint8_t> msg(data, data + len);
  msg.push_back(0x80u);
  while ((msg.size() % 64u) != 56u) {
    msg.push_back(0x00u);
  }
  const uint64_t bit_len = static_cast<uint64_t>(len) * 8u;
  for (int i = 7; i >= 0; --i) {
    msg.push_back(static_cast<uint8_t>((bit_len >> (i * 8)) & 0xFFu));
  }

  auto rol = [](uint32_t v, unsigned int bits) -> uint32_t {
    return (v << bits) | (v >> (32u - bits));
  };

  for (size_t chunk = 0; chunk < msg.size(); chunk += 64u) {
    uint32_t w[80];
    for (int i = 0; i < 16; ++i) {
      const size_t idx = chunk + static_cast<size_t>(i) * 4u;
      w[i] = (static_cast<uint32_t>(msg[idx]) << 24u) |
             (static_cast<uint32_t>(msg[idx + 1]) << 16u) |
             (static_cast<uint32_t>(msg[idx + 2]) << 8u) |
             static_cast<uint32_t>(msg[idx + 3]);
    }
    for (int i = 16; i < 80; ++i) {
      w[i] = rol(w[i - 3] ^ w[i - 8] ^ w[i - 14] ^ w[i - 16], 1u);
    }

    uint32_t a = h0;
    uint32_t b = h1;
    uint32_t c = h2;
    uint32_t d = h3;
    uint32_t e = h4;

    for (int i = 0; i < 80; ++i) {
      uint32_t f = 0;
      uint32_t k = 0;
      if (i < 20) {
        f = (b & c) | ((~b) & d);
        k = 0x5A827999u;
      } else if (i < 40) {
        f = b ^ c ^ d;
        k = 0x6ED9EBA1u;
      } else if (i < 60) {
        f = (b & c) | (b & d) | (c & d);
        k = 0x8F1BBCDCu;
      } else {
        f = b ^ c ^ d;
        k = 0xCA62C1D6u;
      }
      const uint32_t temp = rol(a, 5u) + f + e + k + w[i];
      e = d;
      d = c;
      c = rol(b, 30u);
      b = a;
      a = temp;
    }

    h0 += a;
    h1 += b;
    h2 += c;
    h3 += d;
    h4 += e;
  }

  const uint32_t hs[5] = {h0, h1, h2, h3, h4};
  for (int i = 0; i < 5; ++i) {
    out[i * 4 + 0] = static_cast<uint8_t>((hs[i] >> 24u) & 0xFFu);
    out[i * 4 + 1] = static_cast<uint8_t>((hs[i] >> 16u) & 0xFFu);
    out[i * 4 + 2] = static_cast<uint8_t>((hs[i] >> 8u) & 0xFFu);
    out[i * 4 + 3] = static_cast<uint8_t>(hs[i] & 0xFFu);
  }
}

std::string base64_encode(const uint8_t* data, size_t len) {
  static constexpr char kTable[] =
      "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
  std::string out;
  out.reserve(((len + 2u) / 3u) * 4u);
  for (size_t i = 0; i < len; i += 3u) {
    const uint32_t b0 = data[i];
    const uint32_t b1 = (i + 1u < len) ? data[i + 1u] : 0u;
    const uint32_t b2 = (i + 2u < len) ? data[i + 2u] : 0u;
    const uint32_t triple = (b0 << 16u) | (b1 << 8u) | b2;
    out.push_back(kTable[(triple >> 18u) & 0x3Fu]);
    out.push_back(kTable[(triple >> 12u) & 0x3Fu]);
    out.push_back((i + 1u < len) ? kTable[(triple >> 6u) & 0x3Fu] : '=');
    out.push_back((i + 2u < len) ? kTable[triple & 0x3Fu] : '=');
  }
  return out;
}

}  // namespace

extern "C" {

int ns_ws_compute_accept_key(const char* client_key, char* out_accept, size_t out_capacity) {
  if (client_key == nullptr || out_accept == nullptr) {
    return NS_FETCH_ERR_INVALID_ARG;
  }
  const std::string accept = ns::webfetch::ws_compute_accept_key(client_key);
  if (accept.size() + 1u > out_capacity) {
    return NS_FETCH_ERR_INVALID_ARG;
  }
  std::memcpy(out_accept, accept.c_str(), accept.size() + 1u);
  return NS_FETCH_OK;
}

}  // extern "C"

namespace ns::webfetch {

std::string ws_compute_accept_key(const std::string& client_key) {
  static constexpr char kWsGuid[] = "258EAFA5-E914-47DA-95CA-C5AB0DC85B11";
  const std::string combined = client_key + kWsGuid;
  uint8_t digest[20];
  sha1_compute(
      reinterpret_cast<const uint8_t*>(combined.data()), combined.size(), digest);
  return base64_encode(digest, sizeof(digest));
}

std::string ws_build_handshake_request(
    const ParsedUrl& target,
    const std::string& client_key,
    const std::vector<std::string>& protocols) {
  const bool is_default = (target.port == default_port_for_scheme(target.scheme));
  std::string req = "GET " + target.path_and_query + " HTTP/1.1\r\n";
  req += "Host: " + target.host;
  if (!is_default) {
    req += ":" + std::to_string(target.port);
  }
  req += "\r\n";
  req += "Upgrade: websocket\r\n";
  req += "Connection: Upgrade\r\n";
  req += "Sec-WebSocket-Key: " + client_key + "\r\n";
  req += "Sec-WebSocket-Version: 13\r\n";
  if (!protocols.empty()) {
    req += "Sec-WebSocket-Protocol: ";
    for (size_t i = 0; i < protocols.size(); ++i) {
      if (i > 0) req += ", ";
      req += protocols[i];
    }
    req += "\r\n";
  }
  req += "\r\n";
  return req;
}

NsFetchError ws_validate_handshake_response(
    const uint8_t* data,
    size_t length,
    const std::string& client_key,
    std::string& out_selected_protocol,
    size_t* out_header_end) {
  HttpResponseHead head;
  const NsFetchError err = parse_http1_response_head(data, length, head);
  if (err != NS_FETCH_OK) {
    return err;
  }
  if (head.status != 101) {
    return NS_FETCH_ERR_PROTOCOL;
  }
  bool has_upgrade = false;
  bool has_connection = false;
  std::string accept_val;
  out_selected_protocol.clear();
  for (const auto& h : head.headers) {
    if (h.name == "upgrade" && to_lower_ascii(h.value) == "websocket") {
      has_upgrade = true;
    } else if (h.name == "connection" &&
               to_lower_ascii(h.value).find("upgrade") != std::string::npos) {
      has_connection = true;
    } else if (h.name == "sec-websocket-accept") {
      accept_val = h.value;
    } else if (h.name == "sec-websocket-protocol") {
      out_selected_protocol = h.value;
    }
  }
  if (!has_upgrade || !has_connection || accept_val != ws_compute_accept_key(client_key)) {
    return NS_FETCH_ERR_PROTOCOL;
  }
  if (out_header_end != nullptr) {
    *out_header_end = head.header_end_offset;
  }
  return NS_FETCH_OK;
}

NsFetchError ws_encode_frame(
    uint8_t opcode,
    bool fin,
    bool masked,
    const uint8_t mask_key[4],
    const uint8_t* payload,
    size_t payload_len,
    std::vector<uint8_t>& out_wire) {
  if (opcode > 0x0Fu) {
    return NS_FETCH_ERR_INVALID_ARG;
  }
  const bool is_control = (opcode & 0x08u) != 0;
  if (is_control && (!fin || payload_len > 125u)) {
    return NS_FETCH_ERR_PROTOCOL;
  }
  if (payload == nullptr && payload_len > 0) {
    return NS_FETCH_ERR_INVALID_ARG;
  }
  if (masked && mask_key == nullptr) {
    return NS_FETCH_ERR_INVALID_ARG;
  }

  out_wire.clear();
  out_wire.reserve(payload_len + 14u);

  const uint8_t b0 = static_cast<uint8_t>((fin ? 0x80u : 0x00u) | (opcode & 0x0Fu));
  out_wire.push_back(b0);

  const uint8_t mask_bit = masked ? 0x80u : 0x00u;
  if (payload_len < 126u) {
    out_wire.push_back(static_cast<uint8_t>(mask_bit | payload_len));
  } else if (payload_len <= 0xFFFFu) {
    out_wire.push_back(static_cast<uint8_t>(mask_bit | 126u));
    out_wire.push_back(static_cast<uint8_t>((payload_len >> 8u) & 0xFFu));
    out_wire.push_back(static_cast<uint8_t>(payload_len & 0xFFu));
  } else {
    out_wire.push_back(static_cast<uint8_t>(mask_bit | 127u));
    const uint64_t len64 = static_cast<uint64_t>(payload_len);
    for (int shift = 56; shift >= 0; shift -= 8) {
      out_wire.push_back(static_cast<uint8_t>((len64 >> shift) & 0xFFu));
    }
  }

  if (masked) {
    out_wire.insert(out_wire.end(), mask_key, mask_key + 4u);
    for (size_t i = 0; i < payload_len; ++i) {
      out_wire.push_back(static_cast<uint8_t>(payload[i] ^ mask_key[i & 3u]));
    }
  } else if (payload_len > 0) {
    out_wire.insert(out_wire.end(), payload, payload + payload_len);
  }

  return NS_FETCH_OK;
}

NsFetchError ws_decode_frame(
    const uint8_t* wire,
    size_t wire_len,
    WsFrame& out_frame,
    size_t& out_consumed) {
  out_consumed = 0;
  if (wire == nullptr || wire_len < 2u) {
    return NS_FETCH_ERR_INCOMPLETE;
  }

  const uint8_t b0 = wire[0];
  const uint8_t b1 = wire[1];
  if ((b0 & 0x70u) != 0) {
    return NS_FETCH_ERR_PROTOCOL;
  }

  const bool fin = (b0 & 0x80u) != 0;
  const uint8_t opcode = static_cast<uint8_t>(b0 & 0x0Fu);
  const bool masked = (b1 & 0x80u) != 0;
  uint64_t payload_len = static_cast<uint64_t>(b1 & 0x7Fu);
  size_t pos = 2u;

  if (payload_len == 126u) {
    if (wire_len < pos + 2u) {
      return NS_FETCH_ERR_INCOMPLETE;
    }
    payload_len = (static_cast<uint64_t>(wire[pos]) << 8u) |
                  static_cast<uint64_t>(wire[pos + 1u]);
    pos += 2u;
  } else if (payload_len == 127u) {
    if (wire_len < pos + 8u) {
      return NS_FETCH_ERR_INCOMPLETE;
    }
    payload_len = 0;
    for (int i = 0; i < 8; ++i) {
      payload_len =
          (payload_len << 8u) | static_cast<uint64_t>(wire[pos + static_cast<size_t>(i)]);
    }
    if ((payload_len & (1ULL << 63u)) != 0) {
      return NS_FETCH_ERR_PROTOCOL;
    }
    pos += 8u;
  }

  const bool is_control = (opcode & 0x08u) != 0;
  if (is_control && (!fin || payload_len > 125u)) {
    return NS_FETCH_ERR_PROTOCOL;
  }

  uint8_t mask_key[4] = {0, 0, 0, 0};
  if (masked) {
    if (wire_len < pos + 4u) {
      return NS_FETCH_ERR_INCOMPLETE;
    }
    std::memcpy(mask_key, wire + pos, 4u);
    pos += 4u;
  }

  if (payload_len > wire_len - pos) {
    return NS_FETCH_ERR_INCOMPLETE;
  }

  out_frame.fin = fin;
  out_frame.masked = masked;
  out_frame.opcode = opcode;
  std::memcpy(out_frame.mask_key, mask_key, 4u);
  out_frame.payload.resize(static_cast<size_t>(payload_len));

  if (masked) {
    for (size_t i = 0; i < out_frame.payload.size(); ++i) {
      out_frame.payload[i] = static_cast<uint8_t>(wire[pos + i] ^ mask_key[i & 3u]);
    }
  } else if (payload_len > 0) {
    std::memcpy(out_frame.payload.data(), wire + pos, static_cast<size_t>(payload_len));
  }

  out_consumed = pos + static_cast<size_t>(payload_len);
  return NS_FETCH_OK;
}

}  // namespace ns::webfetch
