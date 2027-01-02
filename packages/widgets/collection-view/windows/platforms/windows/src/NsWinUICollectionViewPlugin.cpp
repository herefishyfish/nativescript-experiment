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

#include "NsDesktopEngine.h"
#include "NsPlatformBackend.h"

#include <algorithm>
#include <cmath>
#include <cstdint>
#include <cstring>
#include <memory>
#include <string>
#include <unordered_map>
#include <utility>
#include <vector>

namespace ns::collectionview {

namespace {

namespace mux = winrt::Microsoft::UI::Xaml;
namespace muxc = winrt::Microsoft::UI::Xaml::Controls;
namespace muxm = winrt::Microsoft::UI::Xaml::Media;

// Canonical 1-based prop IDs matching CollectionViewWidget in
// packages/widgets/collection-view/core/src/protocol.ts (1..18)
enum CollectionPropId : uint16_t {
  PROP_TEMPLATES_JSON = 1,
  PROP_ITEMS_JSON = 2,
  PROP_PATCH_ITEMS_JSON = 3,
  PROP_TEMPLATE_KEY_FIELD = 4,
  PROP_ORIENTATION = 5,
  PROP_SPAN_COUNT = 6,
  PROP_COL_WIDTH = 7,
  PROP_ROW_HEIGHT = 8,
  PROP_ITEM_SPACING = 9,
  PROP_LOAD_MORE_THRESHOLD = 10,
  PROP_SCROLL_EVENTS_ENABLED = 11,
  PROP_SCROLL_THROTTLE_MS = 12,
  PROP_SCROLL_TO_INDEX = 13,
  PROP_BACKGROUND_COLOR = 14,
  PROP_RECYCLE_POOL_SIZE = 15,
  PROP_CONTENT_INSET_TOP = 16,
  PROP_CONTENT_INSET_BOTTOM = 17,
  PROP_SCROLL_LINKED_JSON = 18,
};

std::wstring utf8ToWide(const std::string& s) {
  if (s.empty()) return {};
  int needed = MultiByteToWideChar(CP_UTF8, 0, s.data(), static_cast<int>(s.size()), nullptr, 0);
  if (needed <= 0) return {};
  std::wstring out(static_cast<size_t>(needed), L'\0');
  MultiByteToWideChar(CP_UTF8, 0, s.data(), static_cast<int>(s.size()), &out[0], needed);
  return out;
}

winrt::hstring utf8ToHstring(const std::string& s) {
  return winrt::hstring(utf8ToWide(s));
}

winrt::Windows::UI::Color argbToWinColor(uint32_t argb) {
  uint8_t a = static_cast<uint8_t>((argb >> 24) & 0xffu);
  uint8_t r = static_cast<uint8_t>((argb >> 16) & 0xffu);
  uint8_t g = static_cast<uint8_t>((argb >> 8) & 0xffu);
  uint8_t b = static_cast<uint8_t>(argb & 0xffu);
  return winrt::Windows::UI::Color{ a == 0 ? static_cast<uint8_t>(255) : a, r, g, b };
}

// ============================================================================
// Lightweight zero-dependency JSON parser for itemsJson / patchItemsJson
// ============================================================================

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

  std::string asString() const {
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

  static void appendUtf8(std::string& out, uint32_t cp) {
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

  bool parseValue(JsonValue& out, int depth) {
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

  const char* data_;
  size_t len_;
  size_t pos_ = 0;
};

struct RowDisplayData {
  std::string title;
  std::string subtitle;
  std::string badge;
};

RowDisplayData formatRowData(const JsonValue& item, size_t index) {
  RowDisplayData row{};
  if (item.type == JsonValue::Type::String) {
    row.title = item.strVal;
    return row;
  }
  if (item.type != JsonValue::Type::Object) {
    std::string s = item.asString();
    row.title = s.empty() ? ("Item " + std::to_string(index + 1)) : s;
    return row;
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

  row.title = readFirst({"title", "name", "label", "text", "heading", "summary"});
  row.subtitle = readFirst({"subtitle", "description", "detail", "category", "author", "body"});
  row.badge = readFirst({"badge", "tag", "status", "meta", "count"});

  if (row.title.empty()) {
    for (const auto& kv : item.objVal) {
      if (kv.first == "id" || kv.first == "type" || kv.first == "template") continue;
      std::string s = kv.second.asString();
      if (!s.empty()) {
        row.title = s;
        break;
      }
    }
  }
  if (row.title.empty()) row.title = "Item " + std::to_string(index + 1);
  return row;
}

struct WinUIListViewInstance {
  uint32_t nodeId = 0;
  muxc::ListView listView{ nullptr };
  winrt::event_token itemClickToken{};
  std::vector<RowDisplayData> items;
  bool darkMode = true;
  bool hasCustomBg = false;
  uint32_t customBgArgb = 0u;
  int orientation = 0;
  int spanCount = 1;
  float lastWidthDip = 320.0f;
};

} // namespace

/**
 * Real WinUI 3 (`Microsoft.UI.Xaml.Controls.ListView`) native platform-view plugin
 * implementing `"ns/CollectionView"` with ZERO custom manifests and ZERO canvas drawing.
 */
class NsWinUICollectionViewPlugin final : public ns::desktop::NsDesktopWidgetPlugin {
public:
  NsWinUICollectionViewPlugin() = default;
  ~NsWinUICollectionViewPlugin() override = default;

  std::string qualifiedName() const override {
    return "ns/CollectionView";
  }

  std::vector<std::string> propNames() const override {
    return {
      "templatesJson",
      "itemsJson",
      "patchItemsJson",
      "templateKeyField",
      "orientation",
      "spanCount",
      "colWidth",
      "rowHeight",
      "itemSpacing",
      "loadMoreThreshold",
      "scrollEventsEnabled",
      "scrollThrottleMs",
      "scrollToIndex",
      "backgroundColor",
      "recyclePoolSize",
      "contentInsetTop",
      "contentInsetBottom",
      "scrollLinkedJson",
    };
  }

  void setEngine(ns::desktop::NsDesktopEngine* engine) override {
    engine_ = engine;
  }

  void setEventCallback(ns::desktop::NsPluginValueEventFn callback) override {
    eventCallback_ = std::move(callback);
  }

  ns::desktop::NsNativeViewHandle createView(
    uint32_t nodeId,
    ns::desktop::NsNativeViewHandle /*parentHandle*/,
    uint32_t /*createFlags*/
  ) override {
    try {
      muxc::ListView lv;
      lv.SelectionMode(muxc::ListViewSelectionMode::Single);
      lv.IsItemClickEnabled(true);
      lv.CornerRadius({ 8.0, 8.0, 8.0, 8.0 });
      lv.Padding({ 4.0, 4.0, 4.0, 4.0 });

      auto inst = std::make_unique<WinUIListViewInstance>();
      inst->nodeId = nodeId;
      inst->listView = lv;
      inst->darkMode = engine_ ? engine_->isDarkMode() : true;

      inst->itemClickToken = lv.ItemClick(
        [this, nodeId](winrt::Windows::Foundation::IInspectable const&, muxc::ItemClickEventArgs const& args) {
          auto it = instances_.find(nodeId);
          if (it == instances_.end() || !it->second->listView) return;
          uint32_t idx = 0;
          if (it->second->listView.Items().IndexOf(args.ClickedItem(), idx)) {
            if (eventCallback_) {
              eventCallback_(nodeId, "itemTap", std::to_string(idx));
            }
          }
        }
      );

      applyTheme(*inst);
      void* abiPtr = winrt::get_abi(inst->listView);
      instances_[nodeId] = std::move(inst);
      return reinterpret_cast<ns::desktop::NsNativeViewHandle>(abiPtr);
    } catch (...) {
      return 0;
    }
  }

  void destroyView(uint32_t nodeId, ns::desktop::NsNativeViewHandle /*handle*/) override {
    auto it = instances_.find(nodeId);
    if (it != instances_.end()) {
      try {
        if (it->second->listView) {
          if (it->second->itemClickToken.value) {
            it->second->listView.ItemClick(it->second->itemClickToken);
          }
          it->second->listView.Items().Clear();
          it->second->listView = nullptr;
        }
      } catch (...) {}
      instances_.erase(it);
    }
  }

  void setProp(
    uint32_t nodeId,
    ns::desktop::NsNativeViewHandle /*handle*/,
    uint16_t propId,
    uint32_t arg0,
    uint32_t /*arg1*/,
    const uint8_t* slabData,
    uint32_t slabLen
  ) override {
    auto it = instances_.find(nodeId);
    if (it == instances_.end() || !it->second->listView) return;
    auto& inst = *it->second;

    switch (propId) {
      case PROP_ITEMS_JSON: {
        inst.items.clear();
        if (slabData && slabLen > 0) {
          JsonValue root;
          MiniJsonParser parser(reinterpret_cast<const char*>(slabData), slabLen);
          if (parser.parse(root) && root.type == JsonValue::Type::Array) {
            inst.items.reserve(root.arrVal.size());
            for (size_t i = 0; i < root.arrVal.size(); ++i) {
              inst.items.push_back(formatRowData(root.arrVal[i], i));
            }
          }
        }
        rebuildListViewItems(inst);
        break;
      }

      case PROP_PATCH_ITEMS_JSON: {
        if (!slabData || slabLen == 0) break;
        JsonValue ops;
        MiniJsonParser parser(reinterpret_cast<const char*>(slabData), slabLen);
        if (!parser.parse(ops) || ops.type != JsonValue::Type::Array) break;
        for (const auto& opObj : ops.arrVal) {
          if (opObj.type != JsonValue::Type::Object) continue;
          const JsonValue* opNameVal = opObj.get("op");
          if (!opNameVal || opNameVal->type != JsonValue::Type::String) continue;
          const std::string& opName = opNameVal->strVal;
          if (opName == "append") {
            if (const JsonValue* itemsVal = opObj.get("items"); itemsVal && itemsVal->type == JsonValue::Type::Array) {
              for (const auto& el : itemsVal->arrVal) {
                inst.items.push_back(formatRowData(el, inst.items.size()));
              }
            }
          } else if (opName == "replace") {
            inst.items.clear();
            if (const JsonValue* itemsVal = opObj.get("items"); itemsVal && itemsVal->type == JsonValue::Type::Array) {
              for (size_t i = 0; i < itemsVal->arrVal.size(); ++i) {
                inst.items.push_back(formatRowData(itemsVal->arrVal[i], i));
              }
            }
          } else if (opName == "insert") {
            const JsonValue* idxVal = opObj.get("index");
            const JsonValue* itemsVal = opObj.get("items");
            if (idxVal && itemsVal && itemsVal->type == JsonValue::Type::Array) {
              size_t idx = std::min(inst.items.size(), static_cast<size_t>(std::max(0.0, idxVal->numVal)));
              std::vector<RowDisplayData> inserted;
              for (size_t i = 0; i < itemsVal->arrVal.size(); ++i) {
                inserted.push_back(formatRowData(itemsVal->arrVal[i], idx + i));
              }
              inst.items.insert(inst.items.begin() + static_cast<ptrdiff_t>(idx), inserted.begin(), inserted.end());
            }
          } else if (opName == "remove") {
            const JsonValue* idxVal = opObj.get("index");
            const JsonValue* cntVal = opObj.get("count");
            if (idxVal && cntVal) {
              size_t idx = static_cast<size_t>(std::max(0.0, idxVal->numVal));
              size_t cnt = static_cast<size_t>(std::max(0.0, cntVal->numVal));
              if (idx < inst.items.size() && cnt > 0) {
                size_t end = std::min(inst.items.size(), idx + cnt);
                inst.items.erase(inst.items.begin() + static_cast<ptrdiff_t>(idx),
                                 inst.items.begin() + static_cast<ptrdiff_t>(end));
              }
            }
          } else if (opName == "update") {
            const JsonValue* idxVal = opObj.get("index");
            if (idxVal) {
              size_t idx = static_cast<size_t>(std::max(0.0, idxVal->numVal));
              if (const JsonValue* one = opObj.get("item"); one && idx < inst.items.size()) {
                inst.items[idx] = formatRowData(*one, idx);
              } else if (const JsonValue* many = opObj.get("items"); many && many->type == JsonValue::Type::Array) {
                for (size_t k = 0; k < many->arrVal.size() && idx + k < inst.items.size(); ++k) {
                  inst.items[idx + k] = formatRowData(many->arrVal[k], idx + k);
                }
              }
            }
          } else if (opName == "move") {
            const JsonValue* fromVal = opObj.get("from");
            const JsonValue* toVal = opObj.get("to");
            if (fromVal && toVal) {
              size_t from = static_cast<size_t>(std::max(0.0, fromVal->numVal));
              size_t to = static_cast<size_t>(std::max(0.0, toVal->numVal));
              if (from < inst.items.size() && to < inst.items.size() && from != to) {
                RowDisplayData moved = std::move(inst.items[from]);
                inst.items.erase(inst.items.begin() + static_cast<ptrdiff_t>(from));
                inst.items.insert(inst.items.begin() + static_cast<ptrdiff_t>(to), std::move(moved));
              }
            }
          }
        }
        rebuildListViewItems(inst);
        break;
      }

      case PROP_ORIENTATION:
        inst.orientation = static_cast<int>(arg0);
        break;

      case PROP_SPAN_COUNT:
        inst.spanCount = std::max(1, static_cast<int>(arg0));
        break;

      case PROP_SCROLL_TO_INDEX: {
        uint32_t idx = arg0;
        try {
          if (idx < inst.listView.Items().Size()) {
            inst.listView.ScrollIntoView(inst.listView.Items().GetAt(idx));
          }
        } catch (...) {}
        break;
      }

      case PROP_BACKGROUND_COLOR: {
        inst.customBgArgb = arg0;
        inst.hasCustomBg = (((arg0 >> 24) & 0xffu) != 0u);
        applyTheme(inst);
        break;
      }

      default:
        break;
    }
  }

  void onFrameApplied(
    uint32_t nodeId,
    ns::desktop::NsNativeViewHandle /*handle*/,
    float widthDip,
    float /*heightDip*/
  ) override {
    auto it = instances_.find(nodeId);
    if (it != instances_.end()) {
      it->second->lastWidthDip = widthDip;
    }
  }

  void onDarkModeChanged(
    uint32_t nodeId,
    ns::desktop::NsNativeViewHandle /*handle*/,
    bool dark
  ) override {
    auto it = instances_.find(nodeId);
    if (it == instances_.end()) return;
    it->second->darkMode = dark;
    applyTheme(*it->second);
    rebuildListViewItems(*it->second);
  }

  bool onSimulateClick(
    uint32_t nodeId,
    ns::desktop::NsNativeViewHandle /*handle*/,
    float /*localX*/,
    float localY
  ) override {
    auto it = instances_.find(nodeId);
    if (it == instances_.end() || !it->second->listView || it->second->items.empty()) return false;
    auto& inst = *it->second;

    int approx = static_cast<int>(std::floor(std::max(0.0f, localY) / 56.0f));
    int hitIdx = std::clamp(approx, 0, static_cast<int>(inst.items.size()) - 1);
    try {
      inst.listView.SelectedIndex(hitIdx);
      if (static_cast<uint32_t>(hitIdx) < inst.listView.Items().Size()) {
        inst.listView.ScrollIntoView(inst.listView.Items().GetAt(static_cast<uint32_t>(hitIdx)));
      }
    } catch (...) {}

    if (eventCallback_) {
      eventCallback_(nodeId, "itemTap", std::to_string(hitIdx));
    }
    return true;
  }

  ns_measure_size_t measure(
    uint32_t nodeId,
    ns::desktop::NsNativeViewHandle /*handle*/,
    float knownW,
    float knownH,
    float availW,
    float /*availH*/
  ) override {
    size_t count = 0;
    auto it = instances_.find(nodeId);
    if (it != instances_.end()) {
      count = it->second->items.size();
    }
    float defaultW = availW > 0.0f ? availW : 320.0f;
    float defaultH = std::clamp(static_cast<float>(std::max<size_t>(4, count)) * 56.0f, 160.0f, 420.0f);
    return {
      knownW >= 0.0f ? knownW : defaultW,
      knownH >= 0.0f ? knownH : defaultH,
    };
  }

private:
  void applyTheme(WinUIListViewInstance& inst) {
    if (!inst.listView) return;
    try {
      inst.listView.RequestedTheme(inst.darkMode ? mux::ElementTheme::Dark : mux::ElementTheme::Light);
      winrt::Windows::UI::Color bg = inst.hasCustomBg
        ? argbToWinColor(inst.customBgArgb)
        : (inst.darkMode
            ? winrt::Windows::UI::Color{ 255, 30, 34, 42 }
            : winrt::Windows::UI::Color{ 255, 255, 255, 255 });
      inst.listView.Background(muxm::SolidColorBrush(bg));
    } catch (...) {}
  }

  void rebuildListViewItems(WinUIListViewInstance& inst) {
    if (!inst.listView) return;
    try {
      auto lvItems = inst.listView.Items();
      lvItems.Clear();

      auto titleColor = inst.darkMode
        ? winrt::Windows::UI::Color{ 255, 243, 244, 246 }
        : winrt::Windows::UI::Color{ 255, 17, 24, 39 };
      auto subColor = inst.darkMode
        ? winrt::Windows::UI::Color{ 255, 156, 163, 175 }
        : winrt::Windows::UI::Color{ 255, 75, 85, 99 };
      auto badgeBg = inst.darkMode
        ? winrt::Windows::UI::Color{ 255, 37, 99, 235 }
        : winrt::Windows::UI::Color{ 255, 219, 234, 254 };
      auto badgeFg = inst.darkMode
        ? winrt::Windows::UI::Color{ 255, 255, 255, 255 }
        : winrt::Windows::UI::Color{ 255, 29, 78, 216 };

      for (const auto& row : inst.items) {
        muxc::StackPanel panel;
        panel.Orientation(muxc::Orientation::Vertical);
        panel.Padding({ 8.0, 6.0, 8.0, 6.0 });
        panel.Spacing(2.0);

        muxc::StackPanel header;
        header.Orientation(muxc::Orientation::Horizontal);
        header.Spacing(8.0);

        muxc::TextBlock titleTb;
        titleTb.Text(utf8ToHstring(row.title));
        titleTb.FontSize(14.0);
        titleTb.FontWeight(winrt::Windows::UI::Text::FontWeight{ 600 });
        titleTb.Foreground(muxm::SolidColorBrush(titleColor));
        header.Children().Append(titleTb);

        if (!row.badge.empty()) {
          muxc::Border badgeBorder;
          badgeBorder.Background(muxm::SolidColorBrush(badgeBg));
          badgeBorder.CornerRadius({ 4.0, 4.0, 4.0, 4.0 });
          badgeBorder.Padding({ 6.0, 1.0, 6.0, 1.0 });
          muxc::TextBlock badgeTb;
          badgeTb.Text(utf8ToHstring(row.badge));
          badgeTb.FontSize(11.0);
          badgeTb.FontWeight(winrt::Windows::UI::Text::FontWeight{ 600 });
          badgeTb.Foreground(muxm::SolidColorBrush(badgeFg));
          badgeBorder.Child(badgeTb);
          header.Children().Append(badgeBorder);
        }

        panel.Children().Append(header);

        if (!row.subtitle.empty() && row.subtitle != row.title) {
          muxc::TextBlock subTb;
          subTb.Text(utf8ToHstring(row.subtitle));
          subTb.FontSize(12.0);
          subTb.Foreground(muxm::SolidColorBrush(subColor));
          panel.Children().Append(subTb);
        }

        lvItems.Append(panel);
      }
    } catch (...) {}
  }

  ns::desktop::NsDesktopEngine* engine_ = nullptr;
  ns::desktop::NsPluginValueEventFn eventCallback_;
  std::unordered_map<uint32_t, std::unique_ptr<WinUIListViewInstance>> instances_;
};

} // namespace ns::collectionview

using ns::collectionview::NsWinUICollectionViewPlugin;

// Zero-manifest plugin registration macro discovered by @ns-experiment/vite-plugin
NS_REGISTER_WIDGET_PLUGIN("ns/CollectionView", NsWinUICollectionViewPlugin)
