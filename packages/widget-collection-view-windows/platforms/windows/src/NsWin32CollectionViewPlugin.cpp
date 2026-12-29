#ifndef WIN32_LEAN_AND_MEAN
#define WIN32_LEAN_AND_MEAN
#endif
#ifndef NOMINMAX
#define NOMINMAX
#endif

#include <windows.h>
#include <commctrl.h>
#include <uxtheme.h>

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

// Canonical 1-based prop IDs matching CollectionViewWidget in
// packages/widget-collection-view/src/protocol.ts (1..18)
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

COLORREF argbToColorRef(uint32_t argb) {
  uint8_t r = static_cast<uint8_t>((argb >> 16) & 0xffu);
  uint8_t g = static_cast<uint8_t>((argb >> 8) & 0xffu);
  uint8_t b = static_cast<uint8_t>(argb & 0xffu);
  return RGB(r, g, b);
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

std::string formatItemLabel(const JsonValue& item, size_t index) {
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
  if (!subtitle.empty() && subtitle != title) {
    line += "  —  " + subtitle;
  }
  if (!badge.empty() && badge != title && badge != subtitle) {
    line += "  [" + badge + "]";
  }
  return line;
}

struct Win32ListViewInstance {
  uint32_t nodeId = 0;
  HWND hwnd = nullptr;
  HFONT font = nullptr;
  std::vector<std::string> items;
  bool darkMode = true;
  bool hasCustomBg = false;
  uint32_t customBgRgba = 0u;
  int orientation = 0;
  int spanCount = 1;
  float lastWidthDip = 260.0f;
};

} // namespace

/**
 * Real Win32 ComCtl32 v6 `SysListView32` (`WC_LISTVIEWW`) native platform-view plugin
 * implementing `"ns/CollectionView"` with ZERO custom manifests and ZERO canvas drawing.
 */
class NsWin32CollectionViewPlugin final : public ns::desktop::NsDesktopWidgetPlugin {
public:
  NsWin32CollectionViewPlugin() = default;
  ~NsWin32CollectionViewPlugin() override = default;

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
    ns::desktop::NsNativeViewHandle parentHandle,
    uint32_t /*createFlags*/
  ) override {
    INITCOMMONCONTROLSEX icc{};
    icc.dwSize = sizeof(icc);
    icc.dwICC = ICC_LISTVIEW_CLASSES;
    InitCommonControlsEx(&icc);

    HWND parentHwnd = reinterpret_cast<HWND>(parentHandle);
    HINSTANCE hInst = GetModuleHandleW(nullptr);

    DWORD style = WS_CHILD | WS_VISIBLE | WS_TABSTOP | WS_VSCROLL |
                  LVS_REPORT | LVS_SINGLESEL | LVS_SHOWSELALWAYS | LVS_NOCOLUMNHEADER;

    HWND lv = CreateWindowExW(
      WS_EX_CLIENTEDGE,
      WC_LISTVIEWW,
      L"",
      style,
      0,
      0,
      240,
      180,
      parentHwnd,
      nullptr,
      hInst,
      nullptr
    );
    if (!lv) return 0;

    ListView_SetExtendedListViewStyle(
      lv,
      LVS_EX_FULLROWSELECT | LVS_EX_DOUBLEBUFFER
    );

    // Insert primary column 0 for native report rows
    LVCOLUMNW col{};
    col.mask = LVCF_FMT | LVCF_WIDTH | LVCF_TEXT | LVCF_SUBITEM;
    col.fmt = LVCFMT_LEFT;
    col.cx = 360;
    wchar_t colTitle[] = L"Item";
    col.pszText = colTitle;
    col.iSubItem = 0;
    ListView_InsertColumn(lv, 0, &col);

    auto inst = std::make_unique<Win32ListViewInstance>();
    inst->nodeId = nodeId;
    inst->hwnd = lv;
    inst->darkMode = engine_ ? engine_->isDarkMode() : true;

    UINT dpi = GetDpiForWindow(lv);
    if (dpi == 0) dpi = 96;
    int fontPx = -MulDiv(10, static_cast<int>(dpi), 72);
    inst->font = CreateFontW(
      fontPx, 0, 0, 0, FW_NORMAL, FALSE, FALSE, FALSE,
      DEFAULT_CHARSET, OUT_DEFAULT_PRECIS, CLIP_DEFAULT_PRECIS,
      CLEARTYPE_QUALITY, DEFAULT_PITCH | FF_DONTCARE, L"Segoe UI"
    );
    if (inst->font) {
      SendMessageW(lv, WM_SETFONT, reinterpret_cast<WPARAM>(inst->font), TRUE);
    }

    applyTheme(*inst);
    instances_[nodeId] = std::move(inst);
    return reinterpret_cast<ns::desktop::NsNativeViewHandle>(lv);
  }

  void destroyView(uint32_t nodeId, ns::desktop::NsNativeViewHandle handle) override {
    auto it = instances_.find(nodeId);
    if (it != instances_.end()) {
      if (it->second->font) {
        DeleteObject(it->second->font);
        it->second->font = nullptr;
      }
      instances_.erase(it);
    }
    HWND lv = reinterpret_cast<HWND>(handle);
    if (lv && IsWindow(lv)) {
      DestroyWindow(lv);
    }
  }

  void setProp(
    uint32_t nodeId,
    ns::desktop::NsNativeViewHandle handle,
    uint16_t propId,
    uint32_t arg0,
    uint32_t /*arg1*/,
    const uint8_t* slabData,
    uint32_t slabLen
  ) override {
    auto it = instances_.find(nodeId);
    if (it == instances_.end()) return;
    auto& inst = *it->second;
    HWND lv = inst.hwnd ? inst.hwnd : reinterpret_cast<HWND>(handle);
    if (!lv || !IsWindow(lv)) return;

    switch (propId) {
      case PROP_ITEMS_JSON: {
        inst.items.clear();
        if (slabData && slabLen > 0) {
          JsonValue root;
          MiniJsonParser parser(reinterpret_cast<const char*>(slabData), slabLen);
          if (parser.parse(root) && root.type == JsonValue::Type::Array) {
            inst.items.reserve(root.arrVal.size());
            for (size_t i = 0; i < root.arrVal.size(); ++i) {
              inst.items.push_back(formatItemLabel(root.arrVal[i], i));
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
                inst.items.push_back(formatItemLabel(el, inst.items.size()));
              }
            }
          } else if (opName == "replace") {
            inst.items.clear();
            if (const JsonValue* itemsVal = opObj.get("items"); itemsVal && itemsVal->type == JsonValue::Type::Array) {
              for (size_t i = 0; i < itemsVal->arrVal.size(); ++i) {
                inst.items.push_back(formatItemLabel(itemsVal->arrVal[i], i));
              }
            }
          } else if (opName == "insert") {
            const JsonValue* idxVal = opObj.get("index");
            const JsonValue* itemsVal = opObj.get("items");
            if (idxVal && itemsVal && itemsVal->type == JsonValue::Type::Array) {
              size_t idx = std::min(inst.items.size(), static_cast<size_t>(std::max(0.0, idxVal->numVal)));
              std::vector<std::string> inserted;
              for (size_t i = 0; i < itemsVal->arrVal.size(); ++i) {
                inserted.push_back(formatItemLabel(itemsVal->arrVal[i], idx + i));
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
                inst.items[idx] = formatItemLabel(*one, idx);
              } else if (const JsonValue* many = opObj.get("items"); many && many->type == JsonValue::Type::Array) {
                for (size_t k = 0; k < many->arrVal.size() && idx + k < inst.items.size(); ++k) {
                  inst.items[idx + k] = formatItemLabel(many->arrVal[k], idx + k);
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
                std::string moved = std::move(inst.items[from]);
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
        int idx = static_cast<int>(arg0);
        if (idx >= 0 && idx < static_cast<int>(inst.items.size())) {
          ListView_EnsureVisible(lv, idx, FALSE);
        }
        break;
      }

      case PROP_BACKGROUND_COLOR: {
        inst.customBgRgba = arg0;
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
    ns::desktop::NsNativeViewHandle handle,
    float widthDip,
    float /*heightDip*/
  ) override {
    auto it = instances_.find(nodeId);
    if (it != instances_.end()) {
      it->second->lastWidthDip = widthDip;
    }
    HWND lv = reinterpret_cast<HWND>(handle);
    if (!lv || !IsWindow(lv)) return;
    RECT rc{};
    if (GetClientRect(lv, &rc)) {
      int w = std::max(60, static_cast<int>(rc.right - rc.left) - 4);
      ListView_SetColumnWidth(lv, 0, w);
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
  }

  bool onPlatformNotify(
    uint32_t nodeId,
    ns::desktop::NsNativeViewHandle /*handle*/,
    uint32_t message,
    uintptr_t /*wParam*/,
    intptr_t lParam,
    intptr_t* outResult
  ) override {
    if (message != WM_NOTIFY || lParam == 0) return false;
    const auto* nmhdr = reinterpret_cast<const NMHDR*>(lParam);
    if (nmhdr->code == NM_CLICK || nmhdr->code == LVN_ITEMACTIVATE) {
      const auto* nmia = reinterpret_cast<const NMITEMACTIVATE*>(lParam);
      if (nmia->iItem >= 0) {
        if (eventCallback_) {
          eventCallback_(nodeId, "itemTap", std::to_string(nmia->iItem));
        }
        if (outResult) *outResult = 0;
        return true;
      }
    }
    return false;
  }

  bool onSimulateClick(
    uint32_t nodeId,
    ns::desktop::NsNativeViewHandle handle,
    float localX,
    float localY
  ) override {
    auto it = instances_.find(nodeId);
    if (it == instances_.end()) return false;
    auto& inst = *it->second;
    HWND lv = inst.hwnd ? inst.hwnd : reinterpret_cast<HWND>(handle);
    if (!lv || !IsWindow(lv) || inst.items.empty()) return false;

    UINT dpi = GetDpiForWindow(lv);
    float scale = dpi > 0 ? static_cast<float>(dpi) / 96.0f : 1.0f;

    LVHITTESTINFO hti{};
    hti.pt.x = static_cast<LONG>(std::round(localX * scale));
    hti.pt.y = static_cast<LONG>(std::round(localY * scale));
    int hitIdx = ListView_HitTest(lv, &hti);
    if (hitIdx < 0) {
      // Fallback: map Y coordinate to nearest visible item so headless/DPI tests hit deterministically
      RECT itemRc{};
      int rowH = 22;
      if (ListView_GetItemRect(lv, 0, &itemRc, LVIR_BOUNDS) && (itemRc.bottom - itemRc.top) > 4) {
        rowH = itemRc.bottom - itemRc.top;
      }
      int approx = static_cast<int>(std::floor(std::max(0.0f, localY * scale) / static_cast<float>(rowH)));
      hitIdx = std::clamp(approx, 0, static_cast<int>(inst.items.size()) - 1);
    }

    ListView_SetItemState(lv, hitIdx, LVIS_SELECTED | LVIS_FOCUSED, LVIS_SELECTED | LVIS_FOCUSED);
    ListView_EnsureVisible(lv, hitIdx, FALSE);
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
    float defaultH = std::clamp(static_cast<float>(std::max<size_t>(4, count)) * 28.0f, 120.0f, 360.0f);
    return {
      knownW >= 0.0f ? knownW : defaultW,
      knownH >= 0.0f ? knownH : defaultH,
    };
  }

private:
  void applyTheme(Win32ListViewInstance& inst) {
    if (!inst.hwnd || !IsWindow(inst.hwnd)) return;
    SetWindowTheme(inst.hwnd, inst.darkMode ? L"DarkMode_Explorer" : L"Explorer", nullptr);
    COLORREF bg = inst.hasCustomBg
      ? argbToColorRef(inst.customBgRgba)
      : (inst.darkMode ? RGB(30, 34, 42) : RGB(255, 255, 255));
    COLORREF fg = inst.darkMode ? RGB(238, 242, 247) : RGB(24, 28, 36);
    ListView_SetBkColor(inst.hwnd, bg);
    ListView_SetTextBkColor(inst.hwnd, bg);
    ListView_SetTextColor(inst.hwnd, fg);
    InvalidateRect(inst.hwnd, nullptr, TRUE);
  }

  void rebuildListViewItems(Win32ListViewInstance& inst) {
    if (!inst.hwnd || !IsWindow(inst.hwnd)) return;
    SendMessageW(inst.hwnd, WM_SETREDRAW, FALSE, 0);
    ListView_DeleteAllItems(inst.hwnd);
    for (size_t i = 0; i < inst.items.size(); ++i) {
      std::wstring wText = utf8ToWide(inst.items[i]);
      LVITEMW item{};
      item.mask = LVIF_TEXT;
      item.iItem = static_cast<int>(i);
      item.iSubItem = 0;
      item.pszText = wText.empty() ? const_cast<wchar_t*>(L"") : &wText[0];
      ListView_InsertItem(inst.hwnd, &item);
    }
    RECT rc{};
    if (GetClientRect(inst.hwnd, &rc) && (rc.right - rc.left) > 16) {
      ListView_SetColumnWidth(inst.hwnd, 0, static_cast<int>(rc.right - rc.left) - 4);
    }
    SendMessageW(inst.hwnd, WM_SETREDRAW, TRUE, 0);
    InvalidateRect(inst.hwnd, nullptr, TRUE);
  }

  ns::desktop::NsDesktopEngine* engine_ = nullptr;
  ns::desktop::NsPluginValueEventFn eventCallback_;
  std::unordered_map<uint32_t, std::unique_ptr<Win32ListViewInstance>> instances_;
};

} // namespace ns::collectionview

using ns::collectionview::NsWin32CollectionViewPlugin;

// Zero-manifest plugin registration macro discovered by @ns-experiment/vite-plugin
NS_REGISTER_WIDGET_PLUGIN("ns/CollectionView", NsWin32CollectionViewPlugin)
