#pragma once

#ifndef WIN32_LEAN_AND_MEAN
#define WIN32_LEAN_AND_MEAN
#endif
#ifndef NOMINMAX
#define NOMINMAX
#endif

#include <windows.h>

#ifdef GetCurrentTime
#undef GetCurrentTime
#endif

#include <winrt/base.h>
#include <winrt/Windows.Foundation.h>
#include <winrt/Windows.Foundation.Collections.h>
#include <winrt/Windows.UI.h>
#include <winrt/Windows.UI.Text.h>
#include <winrt/Microsoft.UI.Xaml.h>
#include <winrt/Microsoft.UI.Xaml.Controls.h>
#include <winrt/Microsoft.UI.Xaml.Controls.Primitives.h>
#include <winrt/Microsoft.UI.Xaml.Media.h>
#include <winrt/Microsoft.UI.Xaml.Media.Animation.h>

#include <algorithm>
#include <cmath>
#include <cstdint>
#include <cstdlib>
#include <cstring>
#include <string>
#include <utility>
#include <vector>

namespace ns::navigation::winui_detail {

inline std::wstring utf8ToWide(const std::string& s) {
  if (s.empty()) return {};
  int needed = MultiByteToWideChar(CP_UTF8, 0, s.data(), static_cast<int>(s.size()), nullptr, 0);
  if (needed <= 0) return {};
  std::wstring out(static_cast<size_t>(needed), L'\0');
  MultiByteToWideChar(CP_UTF8, 0, s.data(), static_cast<int>(s.size()), &out[0], needed);
  return out;
}

inline winrt::hstring utf8ToHstring(const std::string& s) {
  return winrt::hstring(utf8ToWide(s));
}

inline winrt::Windows::UI::Color argbToWinColor(uint32_t argb) {
  uint8_t a = static_cast<uint8_t>((argb >> 24) & 0xffu);
  uint8_t r = static_cast<uint8_t>((argb >> 16) & 0xffu);
  uint8_t g = static_cast<uint8_t>((argb >> 8) & 0xffu);
  uint8_t b = static_cast<uint8_t>(argb & 0xffu);
  return winrt::Windows::UI::Color{ a == 0 ? static_cast<uint8_t>(255) : a, r, g, b };
}

inline winrt::Windows::UI::Color withAlphaFactor(winrt::Windows::UI::Color c, float factor) {
  int a = static_cast<int>(std::lround(static_cast<float>(c.A) * factor));
  c.A = static_cast<uint8_t>(std::clamp(a, 0, 255));
  return c;
}

inline std::string escapeJson(const std::string& s) {
  std::string out;
  out.reserve(s.size() + 4);
  for (unsigned char c : s) {
    switch (c) {
      case '"': out.append("\\\""); break;
      case '\\': out.append("\\\\"); break;
      case '\n': out.append("\\n"); break;
      case '\r': out.append("\\r"); break;
      case '\t': out.append("\\t"); break;
      default: out.push_back(static_cast<char>(c)); break;
    }
  }
  return out;
}

struct JsonValue {
  enum class Type { Null, Bool, Number, String, Array, Object };
  Type type = Type::Null;
  bool boolVal = false;
  double numVal = 0.0;
  std::string strVal;
  std::vector<JsonValue> arrVal;
  std::vector<std::pair<std::string, JsonValue>> objVal;

  const JsonValue* get(const std::string& key) const {
    if (type != Type::Object) return nullptr;
    for (const auto& kv : objVal) {
      if (kv.first == key) return &kv.second;
    }
    return nullptr;
  }

  std::string getString(const std::string& key, const std::string& fallback = {}) const {
    const JsonValue* v = get(key);
    return (v && v->type == Type::String) ? v->strVal : fallback;
  }

  int64_t getInt(const std::string& key, int64_t fallback = 0) const {
    const JsonValue* v = get(key);
    return (v && v->type == Type::Number) ? static_cast<int64_t>(std::llround(v->numVal)) : fallback;
  }

  bool getBool(const std::string& key, bool fallback = false) const {
    const JsonValue* v = get(key);
    return (v && v->type == Type::Bool) ? v->boolVal : fallback;
  }
};

class MiniJsonParser {
public:
  MiniJsonParser(const char* data, size_t len) : data_(data), len_(len) {}

  bool parse(JsonValue& out) {
    skipWs();
    return parseValue(out, 0);
  }

private:
  void skipWs() {
    while (pos_ < len_) {
      char c = data_[pos_];
      if (c == ' ' || c == '\t' || c == '\r' || c == '\n') ++pos_;
      else break;
    }
  }

  bool parseHex4(uint32_t& out) {
    if (pos_ + 4 > len_) return false;
    uint32_t v = 0;
    for (int i = 0; i < 4; ++i) {
      char c = data_[pos_++];
      v <<= 4;
      if (c >= '0' && c <= '9') v |= static_cast<uint32_t>(c - '0');
      else if (c >= 'a' && c <= 'f') v |= static_cast<uint32_t>(c - 'a' + 10);
      else if (c >= 'A' && c <= 'F') v |= static_cast<uint32_t>(c - 'A' + 10);
      else return false;
    }
    out = v;
    return true;
  }

  static void appendUtf8(std::string& out, uint32_t cp) {
    if (cp <= 0x7Fu) {
      out.push_back(static_cast<char>(cp));
    } else if (cp <= 0x7FFu) {
      out.push_back(static_cast<char>(0xC0u | (cp >> 6)));
      out.push_back(static_cast<char>(0x80u | (cp & 0x3Fu)));
    } else {
      out.push_back(static_cast<char>(0xE0u | (cp >> 12)));
      out.push_back(static_cast<char>(0x80u | ((cp >> 6) & 0x3Fu)));
      out.push_back(static_cast<char>(0x80u | (cp & 0x3Fu)));
    }
  }

  bool parseString(std::string& out) {
    if (pos_ >= len_ || data_[pos_] != '"') return false;
    ++pos_;
    out.clear();
    while (pos_ < len_) {
      char c = data_[pos_++];
      if (c == '"') return true;
      if (c == '\\') {
        if (pos_ >= len_) return false;
        char esc = data_[pos_++];
        switch (esc) {
          case '"': out.push_back('"'); break;
          case '\\': out.push_back('\\'); break;
          case '/': out.push_back('/'); break;
          case 'n': out.push_back('\n'); break;
          case 'r': out.push_back('\r'); break;
          case 't': out.push_back('\t'); break;
          case 'u': {
            uint32_t cp = 0;
            if (!parseHex4(cp)) return false;
            appendUtf8(out, cp);
            break;
          }
          default: out.push_back(esc); break;
        }
      } else {
        out.push_back(c);
      }
    }
    return false;
  }

  bool parseValue(JsonValue& out, int depth) {
    if (depth > 24) return false;
    skipWs();
    if (pos_ >= len_) return false;
    char c = data_[pos_];
    if (c == '"') { out.type = JsonValue::Type::String; return parseString(out.strVal); }
    if (c == '[') {
      out.type = JsonValue::Type::Array;
      ++pos_;
      skipWs();
      if (pos_ < len_ && data_[pos_] == ']') { ++pos_; return true; }
      while (pos_ < len_) {
        JsonValue el;
        if (!parseValue(el, depth + 1)) return false;
        out.arrVal.push_back(std::move(el));
        skipWs();
        if (pos_ < len_ && data_[pos_] == ',') { ++pos_; continue; }
        if (pos_ < len_ && data_[pos_] == ']') { ++pos_; return true; }
        return false;
      }
      return false;
    }
    if (c == '{') {
      out.type = JsonValue::Type::Object;
      ++pos_;
      skipWs();
      if (pos_ < len_ && data_[pos_] == '}') { ++pos_; return true; }
      while (pos_ < len_) {
        skipWs();
        std::string key;
        if (!parseString(key)) return false;
        skipWs();
        if (pos_ >= len_ || data_[pos_] != ':') return false;
        ++pos_;
        JsonValue val;
        if (!parseValue(val, depth + 1)) return false;
        out.objVal.emplace_back(std::move(key), std::move(val));
        skipWs();
        if (pos_ < len_ && data_[pos_] == ',') { ++pos_; continue; }
        if (pos_ < len_ && data_[pos_] == '}') { ++pos_; return true; }
        return false;
      }
      return false;
    }
    if (c == 't' && pos_ + 4 <= len_ && std::memcmp(data_ + pos_, "true", 4) == 0) {
      out.type = JsonValue::Type::Bool; out.boolVal = true; pos_ += 4; return true;
    }
    if (c == 'f' && pos_ + 5 <= len_ && std::memcmp(data_ + pos_, "false", 5) == 0) {
      out.type = JsonValue::Type::Bool; out.boolVal = false; pos_ += 5; return true;
    }
    if (c == 'n' && pos_ + 4 <= len_ && std::memcmp(data_ + pos_, "null", 4) == 0) {
      out.type = JsonValue::Type::Null; pos_ += 4; return true;
    }
    if (c == '-' || (c >= '0' && c <= '9')) {
      size_t start = pos_;
      if (data_[pos_] == '-') ++pos_;
      while (pos_ < len_ && data_[pos_] >= '0' && data_[pos_] <= '9') ++pos_;
      if (pos_ < len_ && data_[pos_] == '.') {
        ++pos_;
        while (pos_ < len_ && data_[pos_] >= '0' && data_[pos_] <= '9') ++pos_;
      }
      std::string numStr(data_ + start, pos_ - start);
      out.type = JsonValue::Type::Number;
      out.numVal = std::strtod(numStr.c_str(), nullptr);
      return true;
    }
    return false;
  }

  const char* data_;
  size_t len_;
  size_t pos_ = 0;
};

} // namespace ns::navigation::winui_detail
