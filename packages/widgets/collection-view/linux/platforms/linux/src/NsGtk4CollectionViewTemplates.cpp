#include "NsGtk4CollectionViewTemplates.h"
#include "NsGtk4ImageLoader.h"

#include <pango/pango.h>

#include <algorithm>
#include <cmath>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <iomanip>
#include <sstream>

namespace ns::collectionview {

// ============================================================================
// JsonValue & MiniJsonParser
// ============================================================================

const JsonValue* JsonValue::get(const std::string& key) const {
  if (type != Type::Object) return nullptr;
  for (const auto& kv : objVal) {
    if (kv.first == key) return &kv.second;
  }
  return nullptr;
}

const JsonValue* JsonValue::resolvePath(const std::string& dotPath) const {
  if (dotPath.empty()) return nullptr;
  const JsonValue* cur = this;
  size_t start = 0;
  while (cur && start <= dotPath.size()) {
    size_t dot = dotPath.find('.', start);
    std::string seg = (dot == std::string::npos)
      ? dotPath.substr(start)
      : dotPath.substr(start, dot - start);
    if (cur->type == Type::Object) {
      cur = cur->get(seg);
    } else if (cur->type == Type::Array) {
      char* endPtr = nullptr;
      long idx = std::strtol(seg.c_str(), &endPtr, 10);
      if (!endPtr || *endPtr != '\0' || idx < 0 || static_cast<size_t>(idx) >= cur->arrVal.size()) {
        return nullptr;
      }
      cur = &cur->arrVal[static_cast<size_t>(idx)];
    } else {
      return nullptr;
    }
    if (dot == std::string::npos) break;
    start = dot + 1;
  }
  return cur;
}

std::string JsonValue::asString() const {
  if (type == Type::String) return strVal;
  if (type == Type::Bool) return boolVal ? "true" : "false";
  if (type == Type::Number) {
    if (std::fabs(numVal - std::round(numVal)) < 1e-6) {
      return std::to_string(static_cast<long long>(std::llround(numVal)));
    }
    char buf[64];
    std::snprintf(buf, sizeof(buf), "%.2f", numVal);
    return buf;
  }
  return {};
}

double JsonValue::asNumber(double fallback) const {
  if (type == Type::Number) return numVal;
  if (type == Type::Bool) return boolVal ? 1.0 : 0.0;
  if (type == Type::String && !strVal.empty()) {
    char* endPtr = nullptr;
    double v = std::strtod(strVal.c_str(), &endPtr);
    if (endPtr != strVal.c_str()) return v;
  }
  return fallback;
}

bool JsonValue::asTruthy() const {
  if (type == Type::Bool) return boolVal;
  if (type == Type::Number) return numVal != 0.0;
  if (type == Type::String) {
    return !strVal.empty() && strVal != "false" && strVal != "0" &&
           strVal != "hidden" && strVal != "gone" && strVal != "collapse";
  }
  if (type == Type::Array) return !arrVal.empty();
  if (type == Type::Object) return !objVal.empty();
  return false;
}

bool MiniJsonParser::parse(JsonValue& out) {
  skipWs();
  return parseValue(out, 0);
}

void MiniJsonParser::skipWs() {
  while (pos_ < len_) {
    char c = data_[pos_];
    if (c == ' ' || c == '\t' || c == '\r' || c == '\n') ++pos_;
    else break;
  }
}

void MiniJsonParser::appendUtf8(std::string& out, uint32_t cp) {
  if (cp <= 0x7Fu) {
    out.push_back(static_cast<char>(cp));
  } else if (cp <= 0x7FFu) {
    out.push_back(static_cast<char>(0xC0u | (cp >> 6)));
    out.push_back(static_cast<char>(0x80u | (cp & 0x3Fu)));
  } else if (cp <= 0xFFFFu) {
    out.push_back(static_cast<char>(0xE0u | (cp >> 12)));
    out.push_back(static_cast<char>(0x80u | ((cp >> 6) & 0x3Fu)));
    out.push_back(static_cast<char>(0x80u | (cp & 0x3Fu)));
  } else {
    out.push_back(static_cast<char>(0xF0u | (cp >> 18)));
    out.push_back(static_cast<char>(0x80u | ((cp >> 12) & 0x3Fu)));
    out.push_back(static_cast<char>(0x80u | ((cp >> 6) & 0x3Fu)));
    out.push_back(static_cast<char>(0x80u | (cp & 0x3Fu)));
  }
}

bool MiniJsonParser::parseHex4(uint32_t& out) {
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

bool MiniJsonParser::parseString(std::string& out) {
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
        case 'b': out.push_back('\b'); break;
        case 'f': out.push_back('\f'); break;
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

bool MiniJsonParser::parseValue(JsonValue& out, int depth) {
  if (depth > 32) return false;
  skipWs();
  if (pos_ >= len_) return false;
  char c = data_[pos_];
  if (c == '"') {
    out.type = JsonValue::Type::String;
    return parseString(out.strVal);
  }
  if (c == '[') {
    out.type = JsonValue::Type::Array;
    ++pos_;
    skipWs();
    if (pos_ < len_ && data_[pos_] == ']') {
      ++pos_;
      return true;
    }
    while (pos_ < len_) {
      JsonValue elem;
      if (!parseValue(elem, depth + 1)) return false;
      out.arrVal.push_back(std::move(elem));
      skipWs();
      if (pos_ < len_ && data_[pos_] == ',') {
        ++pos_;
        continue;
      }
      if (pos_ < len_ && data_[pos_] == ']') {
        ++pos_;
        return true;
      }
      return false;
    }
    return false;
  }
  if (c == '{') {
    out.type = JsonValue::Type::Object;
    ++pos_;
    skipWs();
    if (pos_ < len_ && data_[pos_] == '}') {
      ++pos_;
      return true;
    }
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
      if (pos_ < len_ && data_[pos_] == ',') {
        ++pos_;
        continue;
      }
      if (pos_ < len_ && data_[pos_] == '}') {
        ++pos_;
        return true;
      }
      return false;
    }
    return false;
  }
  if (c == 't' && pos_ + 4 <= len_ && std::memcmp(data_ + pos_, "true", 4) == 0) {
    out.type = JsonValue::Type::Bool;
    out.boolVal = true;
    pos_ += 4;
    return true;
  }
  if (c == 'f' && pos_ + 5 <= len_ && std::memcmp(data_ + pos_, "false", 5) == 0) {
    out.type = JsonValue::Type::Bool;
    out.boolVal = false;
    pos_ += 5;
    return true;
  }
  if (c == 'n' && pos_ + 4 <= len_ && std::memcmp(data_ + pos_, "null", 4) == 0) {
    out.type = JsonValue::Type::Null;
    pos_ += 4;
    return true;
  }
  if (c == '-' || (c >= '0' && c <= '9')) {
    size_t start = pos_;
    if (data_[pos_] == '-') ++pos_;
    while (pos_ < len_ && data_[pos_] >= '0' && data_[pos_] <= '9') ++pos_;
    if (pos_ < len_ && data_[pos_] == '.') {
      ++pos_;
      while (pos_ < len_ && data_[pos_] >= '0' && data_[pos_] <= '9') ++pos_;
    }
    if (pos_ < len_ && (data_[pos_] == 'e' || data_[pos_] == 'E')) {
      ++pos_;
      if (pos_ < len_ && (data_[pos_] == '+' || data_[pos_] == '-')) ++pos_;
      while (pos_ < len_ && data_[pos_] >= '0' && data_[pos_] <= '9') ++pos_;
    }
    std::string numStr(data_ + start, pos_ - start);
    out.type = JsonValue::Type::Number;
    out.numVal = std::strtod(numStr.c_str(), nullptr);
    return true;
  }
  return false;
}

// ============================================================================
// Color Parsing
// ============================================================================

std::string CvRgba::toCss() const {
  std::ostringstream oss;
  oss << "rgba(" << static_cast<int>(r) << "," << static_cast<int>(g) << ","
      << static_cast<int>(b) << "," << std::fixed << std::setprecision(4)
      << (static_cast<double>(a) / 255.0) << ")";
  return oss.str();
}

CvRgba parseArgbUint(uint32_t argb) {
  uint8_t a = static_cast<uint8_t>((argb >> 24) & 0xffu);
  uint8_t r = static_cast<uint8_t>((argb >> 16) & 0xffu);
  uint8_t g = static_cast<uint8_t>((argb >> 8) & 0xffu);
  uint8_t b = static_cast<uint8_t>(argb & 0xffu);
  return CvRgba{r, g, b, a, true};
}

CvRgba parseCssColorString(const std::string& raw) {
  if (raw.empty()) return {};
  if (raw == "transparent") return CvRgba{0, 0, 0, 0, true};
  if (raw[0] == '#') {
    std::string hex = raw.substr(1);
    auto hexVal = [](char ch) -> int {
      if (ch >= '0' && ch <= '9') return ch - '0';
      if (ch >= 'a' && ch <= 'f') return ch - 'a' + 10;
      if (ch >= 'A' && ch <= 'F') return ch - 'A' + 10;
      return -1;
    };
    auto byteAt = [&](size_t i) -> uint8_t {
      int hi = hexVal(hex[i]);
      int lo = hexVal(hex[i + 1]);
      return (hi >= 0 && lo >= 0) ? static_cast<uint8_t>((hi << 4) | lo) : 0;
    };
    if (hex.size() == 3) {
      int r = hexVal(hex[0]), g = hexVal(hex[1]), b = hexVal(hex[2]);
      if (r >= 0 && g >= 0 && b >= 0) {
        return CvRgba{
          static_cast<uint8_t>(r * 17),
          static_cast<uint8_t>(g * 17),
          static_cast<uint8_t>(b * 17),
          255, true
        };
      }
    } else if (hex.size() == 6) {
      return CvRgba{byteAt(0), byteAt(2), byteAt(4), 255, true};
    } else if (hex.size() == 8) {
      // Convention in CollectionView templates: #AARRGGBB or #RRGGBBAA; CSS standard #RRGGBBAA
      return CvRgba{byteAt(0), byteAt(2), byteAt(4), byteAt(6), true};
    }
  }
  if (raw.rfind("rgb(", 0) == 0 || raw.rfind("rgba(", 0) == 0) {
    GdkRGBA parsed{};
    if (gdk_rgba_parse(&parsed, raw.c_str())) {
      return CvRgba{
        static_cast<uint8_t>(std::clamp(std::lround(parsed.red * 255.0f), 0L, 255L)),
        static_cast<uint8_t>(std::clamp(std::lround(parsed.green * 255.0f), 0L, 255L)),
        static_cast<uint8_t>(std::clamp(std::lround(parsed.blue * 255.0f), 0L, 255L)),
        static_cast<uint8_t>(std::clamp(std::lround(parsed.alpha * 255.0f), 0L, 255L)),
        true
      };
    }
  }
  return {};
}

CvRgba parseJsonColor(const JsonValue* v) {
  if (!v) return {};
  if (v->type == JsonValue::Type::String) return parseCssColorString(v->strVal);
  if (v->type == JsonValue::Type::Number) {
    uint32_t u = static_cast<uint32_t>(static_cast<int64_t>(v->numVal));
    return parseArgbUint(u);
  }
  return {};
}

// ============================================================================
// Template Parsing
// ============================================================================

namespace {

float parseDimension(const JsonValue* v) {
  if (!v) return -1.0f;
  if (v->type == JsonValue::Type::Number) return static_cast<float>(std::max(0.0, v->numVal));
  if (v->type == JsonValue::Type::String) {
    if (v->strVal == "match" || v->strVal == "100%" || v->strVal == "fill") return -2.0f;
    if (v->strVal == "auto" || v->strVal == "wrap") return -1.0f;
    return static_cast<float>(std::max(0.0, v->asNumber(-1.0)));
  }
  return -1.0f;
}

void parseEdgeInsets(const JsonValue& obj, const char* prefix, float out[4]) {
  if (const JsonValue* all = obj.get(prefix)) {
    if (all->type == JsonValue::Type::Number) {
      float f = static_cast<float>(all->numVal);
      out[0] = out[1] = out[2] = out[3] = f;
    } else if (all->type == JsonValue::Type::Array) {
      if (all->arrVal.size() == 2) {
        float v = static_cast<float>(all->arrVal[0].asNumber(0.0));
        float h = static_cast<float>(all->arrVal[1].asNumber(0.0));
        out[0] = out[2] = v;
        out[1] = out[3] = h;
      } else if (all->arrVal.size() >= 4) {
        for (int i = 0; i < 4; ++i) out[i] = static_cast<float>(all->arrVal[i].asNumber(0.0));
      }
    } else if (all->type == JsonValue::Type::Object) {
      if (auto* t = all->get("top")) out[0] = static_cast<float>(t->asNumber(0.0));
      if (auto* r = all->get("right")) out[1] = static_cast<float>(r->asNumber(0.0));
      if (auto* b = all->get("bottom")) out[2] = static_cast<float>(b->asNumber(0.0));
      if (auto* l = all->get("left")) out[3] = static_cast<float>(l->asNumber(0.0));
    }
  }
  std::string p(prefix);
  if (auto* t = obj.get(p + "Top")) out[0] = static_cast<float>(t->asNumber(out[0]));
  if (auto* r = obj.get(p + "Right")) out[1] = static_cast<float>(r->asNumber(out[1]));
  if (auto* b = obj.get(p + "Bottom")) out[2] = static_cast<float>(b->asNumber(out[2]));
  if (auto* l = obj.get(p + "Left")) out[3] = static_cast<float>(l->asNumber(out[3]));
}

bool parseTemplateNode(const JsonValue& j, TemplateNode& out, uint32_t& nextStyleId) {
  if (j.type != JsonValue::Type::Object) return false;
  out.styleId = ++nextStyleId;

  const JsonValue* typeVal = j.get("type");
  std::string typeStr = typeVal ? typeVal->asString() : "row";
  if (typeStr == "row") out.kind = TemplateNode::Kind::Row;
  else if (typeStr == "col") out.kind = TemplateNode::Kind::Col;
  else if (typeStr == "box" || typeStr == "stack") out.kind = TemplateNode::Kind::Box;
  else if (typeStr == "text") out.kind = TemplateNode::Kind::Text;
  else if (typeStr == "image") out.kind = TemplateNode::Kind::Image;
  else if (typeStr == "badge") out.kind = TemplateNode::Kind::Badge;
  else out.kind = TemplateNode::Kind::Row;

  out.width = parseDimension(j.get("width"));
  out.height = parseDimension(j.get("height"));
  if (auto* w = j.get("weight")) out.weight = static_cast<float>(w->asNumber(0.0));
  if (auto* g = j.get("gap")) out.gap = static_cast<float>(std::max(0.0, g->asNumber(0.0)));
  parseEdgeInsets(j, "margin", out.margin);
  parseEdgeInsets(j, "padding", out.padding);

  if (auto* v = j.get("alignSelf")) out.alignSelf = v->asString();
  if (auto* v = j.get("alignItems")) out.alignItems = v->asString();
  if (auto* v = j.get("justifyContent")) out.justifyContent = v->asString();

  out.bgColor = parseJsonColor(j.get("bgColor"));
  if (!out.bgColor.valid) out.bgColor = parseJsonColor(j.get("backgroundColor"));
  if (auto* cr = j.get("cornerRadius")) out.cornerRadius = static_cast<float>(std::max(0.0, cr->asNumber(0.0)));
  if (auto* bw = j.get("borderWidth")) out.borderWidth = static_cast<float>(std::max(0.0, bw->asNumber(0.0)));
  out.borderColor = parseJsonColor(j.get("borderColor"));

  if (auto* v = j.get("bind")) out.bind = v->asString();
  if (auto* v = j.get("text")) out.text = v->asString();
  if (auto* v = j.get("fontSize")) out.fontSize = static_cast<float>(std::max(0.0, v->asNumber(0.0)));
  if (auto* v = j.get("bold")) out.bold = v->asTruthy();
  if (auto* v = j.get("italic")) out.italic = v->asTruthy();
  out.textColor = parseJsonColor(j.get("color"));
  if (auto* v = j.get("maxLines")) out.maxLines = static_cast<int>(v->asNumber(0.0));
  if (auto* v = j.get("align")) out.align = v->asString();
  if (auto* v = j.get("ellipsize")) out.ellipsize = v->asString();
  if (auto* v = j.get("hideWhenEmpty")) out.hideWhenEmpty = v->asTruthy();

  if (auto* v = j.get("src")) out.src = v->asString();
  if (auto* v = j.get("scaleType")) out.scaleType = v->asString();
  out.placeholderColor = parseJsonColor(j.get("placeholderColor"));

  if (auto* v = j.get("visibleBind")) out.visibleBind = v->asString();
  if (auto* v = j.get("bgBind")) out.bgBind = v->asString();
  if (auto* v = j.get("colorBind")) out.colorBind = v->asString();
  if (auto* v = j.get("opacityBind")) out.opacityBind = v->asString();
  if (auto* v = j.get("padLeftBind")) out.padLeftBind = v->asString();
  if (auto* v = j.get("tapAction")) out.tapAction = v->asString();

  if (const JsonValue* kids = j.get("children"); kids && kids->type == JsonValue::Type::Array) {
    out.children.reserve(kids->arrVal.size());
    for (const auto& c : kids->arrVal) {
      TemplateNode child;
      if (parseTemplateNode(c, child, nextStyleId)) {
        out.children.push_back(std::move(child));
      }
    }
  }
  return true;
}

void collectNodeCss(
  const std::string& scopePrefix,
  const TemplateNode& node,
  std::ostringstream& css
) {
  std::ostringstream body;
  if (node.bgColor.valid) {
    body << "background-color: " << node.bgColor.toCss() << "; ";
  } else if (node.kind == TemplateNode::Kind::Image && node.placeholderColor.valid) {
    body << "background-color: " << node.placeholderColor.toCss() << "; ";
  }
  if (node.cornerRadius > 0.0f) {
    body << "border-radius: " << node.cornerRadius << "px; ";
  } else if (node.kind == TemplateNode::Kind::Badge) {
    body << "border-radius: 10px; ";
  }
  if (node.borderWidth > 0.0f && node.borderColor.valid) {
    body << "border: " << node.borderWidth << "px solid " << node.borderColor.toCss() << "; ";
  }
  if (node.padding[0] > 0.0f || node.padding[1] > 0.0f || node.padding[2] > 0.0f || node.padding[3] > 0.0f) {
    body << "padding: " << node.padding[0] << "px " << node.padding[1] << "px "
         << node.padding[2] << "px " << node.padding[3] << "px; ";
  } else if (node.kind == TemplateNode::Kind::Badge) {
    body << "padding: 2px 8px; ";
  }
  if (node.textColor.valid) {
    body << "color: " << node.textColor.toCss() << "; ";
  }
  if (node.fontSize > 0.0f) {
    body << "font-size: " << node.fontSize << "px; ";
  }
  if (node.bold) {
    body << "font-weight: 700; ";
  }
  if (node.italic) {
    body << "font-style: italic; ";
  }

  std::string bodyStr = body.str();
  if (!bodyStr.empty()) {
    css << "." << scopePrefix << "-n" << node.styleId << " { " << bodyStr << "}\n";
  }
  for (const auto& ch : node.children) {
    collectNodeCss(scopePrefix, ch, css);
  }
}

struct TapActionBinding {
  RecycledCellState* cell = nullptr;
  std::string action;
};

void onTapActionReleased(
  GtkGestureClick* gesture,
  int /*nPress*/,
  double /*x*/,
  double /*y*/,
  gpointer userData
) {
  auto* b = static_cast<TapActionBinding*>(userData);
  if (!b || !b->cell || !b->cell->onAction) return;
  gtk_gesture_set_state(GTK_GESTURE(gesture), GTK_EVENT_SEQUENCE_CLAIMED);
  b->cell->onAction(b->cell->currentPosition, b->action);
}

void applyWidgetLayoutProps(GtkWidget* w, const TemplateNode& spec, bool parentIsRow) {
  if (spec.margin[0] > 0.0f) gtk_widget_set_margin_top(w, static_cast<int>(std::round(spec.margin[0])));
  if (spec.margin[1] > 0.0f) gtk_widget_set_margin_end(w, static_cast<int>(std::round(spec.margin[1])));
  if (spec.margin[2] > 0.0f) gtk_widget_set_margin_bottom(w, static_cast<int>(std::round(spec.margin[2])));
  if (spec.margin[3] > 0.0f) gtk_widget_set_margin_start(w, static_cast<int>(std::round(spec.margin[3])));

  int reqW = spec.width >= 0.0f ? static_cast<int>(std::round(spec.width)) : -1;
  int reqH = spec.height >= 0.0f ? static_cast<int>(std::round(spec.height)) : -1;
  if (reqW >= 0 || reqH >= 0) {
    gtk_widget_set_size_request(w, reqW, reqH);
  }
  if (spec.width == -2.0f || (parentIsRow && spec.weight > 0.0f)) {
    gtk_widget_set_hexpand(w, TRUE);
  }
  if (spec.height == -2.0f || (!parentIsRow && spec.weight > 0.0f)) {
    gtk_widget_set_vexpand(w, TRUE);
  }

  if (spec.alignSelf == "center" || spec.alignSelf == "center-horizontal") {
    gtk_widget_set_halign(w, GTK_ALIGN_CENTER);
  } else if (spec.alignSelf == "end" || spec.alignSelf == "top-end" || spec.alignSelf == "bottom-end") {
    gtk_widget_set_halign(w, GTK_ALIGN_END);
  } else if (spec.alignSelf == "start" || spec.alignSelf == "bottom-start") {
    gtk_widget_set_halign(w, GTK_ALIGN_START);
  }
  if (spec.alignSelf == "center" || spec.alignSelf == "center-vertical") {
    gtk_widget_set_valign(w, GTK_ALIGN_CENTER);
  } else if (spec.alignSelf == "bottom" || spec.alignSelf == "bottom-end" || spec.alignSelf == "bottom-start") {
    gtk_widget_set_valign(w, GTK_ALIGN_END);
  } else if (spec.alignSelf == "top" || spec.alignSelf == "top-end") {
    gtk_widget_set_valign(w, GTK_ALIGN_START);
  }
}

GtkWidget* buildNodeRecursive(
  const TemplateNode& spec,
  const std::string& scopePrefix,
  bool parentIsRow,
  RecycledCellState& cellState
) {
  GtkWidget* w = nullptr;
  switch (spec.kind) {
    case TemplateNode::Kind::Row:
    case TemplateNode::Kind::Col: {
      bool isRow = (spec.kind == TemplateNode::Kind::Row);
      w = gtk_box_new(
        isRow ? GTK_ORIENTATION_HORIZONTAL : GTK_ORIENTATION_VERTICAL,
        static_cast<int>(std::round(spec.gap))
      );
      if (spec.alignItems == "center") {
        if (isRow) gtk_widget_set_valign(w, GTK_ALIGN_CENTER);
        else gtk_widget_set_halign(w, GTK_ALIGN_CENTER);
      }
      for (const auto& ch : spec.children) {
        GtkWidget* childW = buildNodeRecursive(ch, scopePrefix, isRow, cellState);
        if (childW) gtk_box_append(GTK_BOX(w), childW);
      }
      break;
    }
    case TemplateNode::Kind::Box: {
      w = gtk_overlay_new();
      for (size_t i = 0; i < spec.children.size(); ++i) {
        GtkWidget* childW = buildNodeRecursive(spec.children[i], scopePrefix, false, cellState);
        if (!childW) continue;
        if (i == 0) gtk_overlay_set_child(GTK_OVERLAY(w), childW);
        else gtk_overlay_add_overlay(GTK_OVERLAY(w), childW);
      }
      break;
    }
    case TemplateNode::Kind::Text:
    case TemplateNode::Kind::Badge: {
      w = gtk_label_new(spec.text.c_str());
      float xalign = 0.0f;
      if (spec.align == "center" || spec.kind == TemplateNode::Kind::Badge) xalign = 0.5f;
      else if (spec.align == "right" || spec.align == "end") xalign = 1.0f;
      gtk_label_set_xalign(GTK_LABEL(w), xalign);
      if (spec.maxLines > 0) {
        gtk_label_set_lines(GTK_LABEL(w), spec.maxLines);
        gtk_label_set_wrap(GTK_LABEL(w), spec.maxLines > 1 ? TRUE : FALSE);
        gtk_label_set_ellipsize(GTK_LABEL(w), PANGO_ELLIPSIZE_END);
      } else if (spec.ellipsize == "start") {
        gtk_label_set_ellipsize(GTK_LABEL(w), PANGO_ELLIPSIZE_START);
      } else if (spec.ellipsize == "middle") {
        gtk_label_set_ellipsize(GTK_LABEL(w), PANGO_ELLIPSIZE_MIDDLE);
      } else if (spec.ellipsize == "none") {
        gtk_label_set_ellipsize(GTK_LABEL(w), PANGO_ELLIPSIZE_NONE);
      } else if (spec.kind == TemplateNode::Kind::Text) {
        gtk_label_set_ellipsize(GTK_LABEL(w), PANGO_ELLIPSIZE_END);
      }
      break;
    }
    case TemplateNode::Kind::Image: {
      w = gtk_picture_new();
      gtk_picture_set_can_shrink(GTK_PICTURE(w), TRUE);
      GtkContentFit fit = GTK_CONTENT_FIT_COVER;
      if (spec.scaleType == "fitCenter" || spec.scaleType == "aspectFit" || spec.scaleType == "contain") {
        fit = GTK_CONTENT_FIT_CONTAIN;
      } else if (spec.scaleType == "fitXY" || spec.scaleType == "fill" || spec.scaleType == "stretch") {
        fit = GTK_CONTENT_FIT_FILL;
      } else if (spec.scaleType == "centerInside") {
        fit = GTK_CONTENT_FIT_SCALE_DOWN;
      }
      gtk_picture_set_content_fit(GTK_PICTURE(w), fit);
      gtk_widget_set_overflow(w, GTK_OVERFLOW_HIDDEN);
      break;
    }
  }

  if (!w) return nullptr;
  std::string cls = scopePrefix + "-n" + std::to_string(spec.styleId);
  gtk_widget_add_css_class(w, cls.c_str());
  applyWidgetLayoutProps(w, spec, parentIsRow);

  if (!spec.tapAction.empty()) {
    GtkGesture* click = gtk_gesture_click_new();
    gtk_gesture_single_set_button(GTK_GESTURE_SINGLE(click), GDK_BUTTON_PRIMARY);
    auto* binding = new TapActionBinding{&cellState, spec.tapAction};
    g_signal_connect_data(
      click,
      "released",
      G_CALLBACK(onTapActionReleased),
      binding,
      +[](gpointer data, GClosure*) { delete static_cast<TapActionBinding*>(data); },
      static_cast<GConnectFlags>(0)
    );
    gtk_widget_add_controller(w, GTK_EVENT_CONTROLLER(click));
  }

  const bool hasDynamicBinding =
    !spec.bind.empty() || !spec.src.empty() || !spec.visibleBind.empty() ||
    !spec.bgBind.empty() || !spec.colorBind.empty() || !spec.opacityBind.empty() ||
    !spec.padLeftBind.empty() || spec.kind == TemplateNode::Kind::Badge;
  if (hasDynamicBinding) {
    cellState.slots.push_back(CellSlot{&spec, w, 0});
  }
  return w;
}

} // namespace

bool parseTemplatesJson(
  const char* data,
  size_t len,
  std::vector<TemplateDef>& outDefs,
  std::unordered_map<std::string, size_t>& outByName,
  uint32_t& nextStyleId
) {
  outDefs.clear();
  outByName.clear();
  if (!data || len == 0) return false;

  JsonValue root;
  MiniJsonParser parser(data, len);
  if (!parser.parse(root)) return false;

  auto ingestDef = [&](const std::string& fallbackName, const JsonValue& entry) {
    if (entry.type != JsonValue::Type::Object) return;
    TemplateDef def;
    if (const JsonValue* n = entry.get("name")) def.name = n->asString();
    if (def.name.empty()) def.name = fallbackName.empty() ? "default" : fallbackName;
    if (const JsonValue* sp = entry.get("spanSize")) {
      if (sp->type == JsonValue::Type::String && sp->strVal == "full") {
        def.fullSpan = true;
      } else {
        def.spanSize = std::max(1, static_cast<int>(sp->asNumber(1.0)));
      }
    }
    if (const JsonValue* h = entry.get("height")) {
      def.height = static_cast<float>(std::max(0.0, h->asNumber(0.0)));
    }
    const JsonValue* rootNode = entry.get("root");
    if (!rootNode) rootNode = &entry;
    if (parseTemplateNode(*rootNode, def.root, nextStyleId)) {
      outByName[def.name] = outDefs.size();
      outDefs.push_back(std::move(def));
    }
  };

  if (root.type == JsonValue::Type::Array) {
    for (size_t i = 0; i < root.arrVal.size(); ++i) {
      ingestDef("tpl_" + std::to_string(i), root.arrVal[i]);
    }
  } else if (root.type == JsonValue::Type::Object) {
    for (const auto& kv : root.objVal) {
      ingestDef(kv.first, kv.second);
    }
  }
  return !outDefs.empty();
}

std::string buildTemplatesCss(
  const std::string& scopePrefix,
  const std::vector<TemplateDef>& defs
) {
  std::ostringstream css;
  for (const auto& def : defs) {
    collectNodeCss(scopePrefix, def.root, css);
  }
  return css.str();
}

void buildTemplateWidgetTree(
  const TemplateDef& def,
  const std::string& scopePrefix,
  RecycledCellState& cellState
) {
  cellState.slots.clear();
  cellState.templateName = def.name;
  cellState.rootWidget = buildNodeRecursive(def.root, scopePrefix, false, cellState);
  if (cellState.rootWidget && def.height > 0.0f) {
    gtk_widget_set_size_request(cellState.rootWidget, -1, static_cast<int>(std::round(def.height)));
  }
}

void bindTemplateCell(
  RecycledCellState& cellState,
  const JsonValue& item,
  uint32_t position,
  bool /*darkMode*/
) {
  cellState.currentPosition = position;

  for (auto& slot : cellState.slots) {
    if (!slot.spec || !slot.widget) continue;
    const TemplateNode& spec = *slot.spec;

    // 1. Visibility binding
    bool visible = true;
    if (!spec.visibleBind.empty()) {
      const JsonValue* v = item.resolvePath(spec.visibleBind);
      visible = v ? v->asTruthy() : false;
    }

    // 2. Opacity binding
    if (!spec.opacityBind.empty()) {
      const JsonValue* v = item.resolvePath(spec.opacityBind);
      double op = v ? std::clamp(v->asNumber(1.0), 0.0, 1.0) : 1.0;
      gtk_widget_set_opacity(slot.widget, op);
    }

    // 3. Dynamic left-padding / indentation binding
    if (!spec.padLeftBind.empty()) {
      const JsonValue* v = item.resolvePath(spec.padLeftBind);
      int px = v ? static_cast<int>(std::round(std::max(0.0, v->asNumber(0.0)))) : 0;
      gtk_widget_set_margin_start(slot.widget, px);
    }

    // 4. Kind-specific content & zero-cascade Pango color binding
    if (spec.kind == TemplateNode::Kind::Text || spec.kind == TemplateNode::Kind::Badge) {
      std::string val = spec.text;
      if (!spec.bind.empty()) {
        const JsonValue* v = item.resolvePath(spec.bind);
        val = v ? v->asString() : std::string();
      }
      if (spec.kind == TemplateNode::Kind::Badge && spec.hideWhenEmpty && val.empty()) {
        visible = false;
      }
      gtk_label_set_text(GTK_LABEL(slot.widget), val.c_str());

      if (!spec.colorBind.empty() || !spec.bgBind.empty()) {
        PangoAttrList* attrs = pango_attr_list_new();
        if (!spec.colorBind.empty()) {
          CvRgba fg = parseJsonColor(item.resolvePath(spec.colorBind));
          if (fg.valid) {
            pango_attr_list_insert(attrs, pango_attr_foreground_new(
              static_cast<guint16>(fg.r * 257),
              static_cast<guint16>(fg.g * 257),
              static_cast<guint16>(fg.b * 257)
            ));
          }
        }
        if (!spec.bgBind.empty()) {
          CvRgba bg = parseJsonColor(item.resolvePath(spec.bgBind));
          if (bg.valid) {
            pango_attr_list_insert(attrs, pango_attr_background_new(
              static_cast<guint16>(bg.r * 257),
              static_cast<guint16>(bg.g * 257),
              static_cast<guint16>(bg.b * 257)
            ));
          }
        }
        gtk_label_set_attributes(GTK_LABEL(slot.widget), attrs);
        pango_attr_list_unref(attrs);
      }
    } else if (spec.kind == TemplateNode::Kind::Image && GTK_IS_PICTURE(slot.widget)) {
      std::string url = spec.src;
      if (!spec.bind.empty()) {
        const JsonValue* v = item.resolvePath(spec.bind);
        if (v) url = v->asString();
      }
      uint64_t gen = ++slot.imageGen;
      if (url.empty()) {
        gtk_picture_set_paintable(GTK_PICTURE(slot.widget), nullptr);
      } else {
        GtkWidget* picWidget = slot.widget;
        g_object_ref(picWidget);
        g_object_set_data(G_OBJECT(picWidget), "ns-cv-img-gen", GUINT_TO_POINTER(static_cast<guint>(gen)));
        ns::desktop::NsGtk4ImageLoader::instance().load(
          url,
          [picWidget, gen](GdkTexture* tex, float /*nw*/, float /*nh*/) {
            guint cur = GPOINTER_TO_UINT(g_object_get_data(G_OBJECT(picWidget), "ns-cv-img-gen"));
            if (cur == static_cast<guint>(gen) && GTK_IS_PICTURE(picWidget)) {
              gtk_picture_set_paintable(GTK_PICTURE(picWidget), tex ? GDK_PAINTABLE(tex) : nullptr);
            }
            g_object_unref(picWidget);
          }
        );
      }
    }

    gtk_widget_set_visible(slot.widget, visible ? TRUE : FALSE);
  }
}

std::string formatFallbackItemLabel(const JsonValue& item, size_t index) {
  if (item.type == JsonValue::Type::String) return item.strVal;
  if (item.type != JsonValue::Type::Object) {
    std::string s = item.asString();
    return s.empty() ? ("Item " + std::to_string(index + 1)) : s;
  }

  auto readFirst = [&](std::initializer_list<const char*> keys) -> std::string {
    for (const char* k : keys) {
      if (const JsonValue* v = item.get(k)) {
        std::string s = v->asString();
        if (!s.empty()) return s;
      }
    }
    return {};
  };

  std::string title = readFirst({"title", "name", "label", "text", "heading", "summary"});
  std::string subtitle = readFirst({"subtitle", "description", "detail", "category", "author", "body"});
  std::string badge = readFirst({"badge", "tag", "status", "meta", "count"});

  if (title.empty()) {
    for (const auto& kv : item.objVal) {
      if (kv.first == "id" || kv.first == "type" || kv.first == "template") continue;
      std::string s = kv.second.asString();
      if (!s.empty()) {
        title = s;
        break;
      }
    }
  }
  if (title.empty()) title = "Item " + std::to_string(index + 1);

  std::string line = title;
  if (!subtitle.empty() && subtitle != title) line += "  —  " + subtitle;
  if (!badge.empty() && badge != title && badge != subtitle) line += "  [" + badge + "]";
  return line;
}

} // namespace ns::collectionview
