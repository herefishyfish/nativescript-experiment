#pragma once

#include <gtk/gtk.h>

#include <algorithm>
#include <cmath>
#include <cstdint>
#include <cstdlib>
#include <cstring>
#include <iomanip>
#include <sstream>
#include <string>
#include <utility>
#include <vector>

namespace ns::navigation::gtk_detail {

inline void loadCssString(GtkCssProvider* provider, const std::string& css) {
  if (!provider) return;
#if GTK_CHECK_VERSION(4, 12, 0)
  gtk_css_provider_load_from_string(provider, css.c_str());
#else
  gtk_css_provider_load_from_data(provider, css.c_str(), static_cast<gssize>(css.size()));
#endif
}

inline std::string argbToCssRgba(uint32_t argb, float alphaScale = 1.0f) {
  uint8_t a = static_cast<uint8_t>((argb >> 24) & 0xffu);
  uint8_t r = static_cast<uint8_t>((argb >> 16) & 0xffu);
  uint8_t g = static_cast<uint8_t>((argb >> 8) & 0xffu);
  uint8_t b = static_cast<uint8_t>(argb & 0xffu);
  float alpha = (a == 0 ? 1.0f : static_cast<float>(a) / 255.0f) * alphaScale;
  alpha = std::clamp(alpha, 0.0f, 1.0f);
  std::ostringstream oss;
  oss << "rgba(" << static_cast<int>(r) << "," << static_cast<int>(g) << ","
      << static_cast<int>(b) << "," << std::fixed << std::setprecision(3) << alpha << ")";
  return oss.str();
}

inline float bitsToFloat(uint32_t bits) {
  float f = 0.0f;
  std::memcpy(&f, &bits, sizeof(float));
  return f;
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

inline void detachGtkWidgetFromParent(GtkWidget* widget) {
  if (!widget) return;
  GtkWidget* parent = gtk_widget_get_parent(widget);
  if (!parent) return;
  if (GTK_IS_FIXED(parent)) {
    gtk_fixed_remove(GTK_FIXED(parent), widget);
  } else if (GTK_IS_STACK(parent)) {
    gtk_stack_remove(GTK_STACK(parent), widget);
  } else if (GTK_IS_BOX(parent)) {
    gtk_box_remove(GTK_BOX(parent), widget);
  } else if (GTK_IS_HEADER_BAR(parent)) {
    gtk_header_bar_remove(GTK_HEADER_BAR(parent), widget);
  } else {
    gtk_widget_unparent(widget);
  }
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

} // namespace ns::navigation::gtk_detail
