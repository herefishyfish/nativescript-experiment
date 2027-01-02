#pragma once

#include <gtk/gtk.h>

#include <cstdint>
#include <functional>
#include <memory>
#include <string>
#include <unordered_map>
#include <utility>
#include <vector>

namespace ns::collectionview {

struct JsonValue {
  enum class Type { Null, Bool, Number, String, Array, Object };
  Type type = Type::Null;
  bool boolVal = false;
  double numVal = 0.0;
  std::string strVal;
  std::vector<JsonValue> arrVal;
  std::vector<std::pair<std::string, JsonValue>> objVal;

  const JsonValue* get(const std::string& key) const;
  const JsonValue* resolvePath(const std::string& dotPath) const;
  std::string asString() const;
  double asNumber(double fallback = 0.0) const;
  bool asTruthy() const;
};

class MiniJsonParser {
public:
  MiniJsonParser(const char* data, size_t len) : data_(data), len_(len) {}
  bool parse(JsonValue& out);

private:
  void skipWs();
  static void appendUtf8(std::string& out, uint32_t cp);
  bool parseHex4(uint32_t& out);
  bool parseString(std::string& out);
  bool parseValue(JsonValue& out, int depth);

  const char* data_;
  size_t len_;
  size_t pos_ = 0;
};

struct CvRgba {
  uint8_t r = 0;
  uint8_t g = 0;
  uint8_t b = 0;
  uint8_t a = 0;
  bool valid = false;

  std::string toCss() const;
};

CvRgba parseCssColorString(const std::string& raw);
CvRgba parseArgbUint(uint32_t argb);
CvRgba parseJsonColor(const JsonValue* v);

struct TemplateNode {
  enum class Kind { Row, Col, Box, Text, Image, Badge };

  Kind kind = Kind::Row;
  uint32_t styleId = 0;

  // Sizing: -1 = auto, -2 = match/100%, >=0 = explicit px
  float width = -1.0f;
  float height = -1.0f;
  float weight = 0.0f;
  float margin[4]{0.0f, 0.0f, 0.0f, 0.0f};  // T, R, B, L
  float padding[4]{0.0f, 0.0f, 0.0f, 0.0f}; // T, R, B, L
  float gap = 0.0f;

  std::string alignSelf;
  std::string alignItems;
  std::string justifyContent;

  CvRgba bgColor{};
  float cornerRadius = 0.0f;
  float borderWidth = 0.0f;
  CvRgba borderColor{};

  // Text / Badge
  std::string bind;
  std::string text;
  float fontSize = 0.0f;
  bool bold = false;
  bool italic = false;
  CvRgba textColor{};
  int maxLines = 0;
  std::string align;
  std::string ellipsize;
  bool hideWhenEmpty = true;

  // Image
  std::string src;
  std::string scaleType;
  CvRgba placeholderColor{};

  // Dynamic per-item bindings & actions
  std::string visibleBind;
  std::string bgBind;
  std::string colorBind;
  std::string opacityBind;
  std::string padLeftBind;
  std::string tapAction;

  std::vector<TemplateNode> children;
};

struct TemplateDef {
  std::string name;
  bool fullSpan = false;
  int spanSize = 1;
  float height = 0.0f;
  TemplateNode root;
};

using ItemActionFn = std::function<void(uint32_t position, const std::string& action)>;

struct CellSlot {
  const TemplateNode* spec = nullptr;
  GtkWidget* widget = nullptr;
  uint64_t imageGen = 0;
};

struct RecycledCellState {
  uint32_t currentPosition = 0;
  uint64_t templateEpoch = 0;
  std::string templateName;
  GtkWidget* rootWidget = nullptr;
  std::vector<CellSlot> slots;
  ItemActionFn onAction;
};

bool parseTemplatesJson(
  const char* data,
  size_t len,
  std::vector<TemplateDef>& outDefs,
  std::unordered_map<std::string, size_t>& outByName,
  uint32_t& nextStyleId
);

std::string buildTemplatesCss(
  const std::string& scopePrefix,
  const std::vector<TemplateDef>& defs
);

void buildTemplateWidgetTree(
  const TemplateDef& def,
  const std::string& scopePrefix,
  RecycledCellState& cellState
);

void bindTemplateCell(
  RecycledCellState& cellState,
  const JsonValue& item,
  uint32_t position,
  bool darkMode
);

std::string formatFallbackItemLabel(const JsonValue& item, size_t index);

} // namespace ns::collectionview
