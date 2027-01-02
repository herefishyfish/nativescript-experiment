#include <gtk/gtk.h>

#include "NsDesktopEngine.h"
#include "NsPlatformBackend.h"

#include <algorithm>
#include <cmath>
#include <cstdint>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <iomanip>
#include <memory>
#include <sstream>
#include <string>
#include <unordered_map>
#include <utility>
#include <vector>

namespace ns::collectionview {

namespace {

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

std::string argbToCss(uint32_t argb) {
  uint8_t a = static_cast<uint8_t>((argb >> 24) & 0xffu);
  uint8_t r = static_cast<uint8_t>((argb >> 16) & 0xffu);
  uint8_t g = static_cast<uint8_t>((argb >> 8) & 0xffu);
  uint8_t b = static_cast<uint8_t>(argb & 0xffu);
  std::ostringstream oss;
  oss << "rgba(" << static_cast<int>(r) << "," << static_cast<int>(g) << ","
      << static_cast<int>(b) << "," << std::fixed << std::setprecision(4)
      << (static_cast<double>(a) / 255.0) << ")";
  return oss.str();
}

void loadCssString(GtkCssProvider* provider, const std::string& css) {
  if (!provider) return;
#if GTK_CHECK_VERSION(4, 12, 0)
  gtk_css_provider_load_from_string(provider, css.c_str());
#else
  gtk_css_provider_load_from_data(provider, css.c_str(), static_cast<gssize>(css.size()));
#endif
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

void onFactorySetup(GtkListItemFactory* /*factory*/, GtkListItem* listItem, gpointer /*userData*/) {
  GtkWidget* label = gtk_label_new("");
  gtk_label_set_xalign(GTK_LABEL(label), 0.0f);
  gtk_label_set_ellipsize(GTK_LABEL(label), PANGO_ELLIPSIZE_END);
  gtk_widget_set_margin_start(label, 12);
  gtk_widget_set_margin_end(label, 12);
  gtk_widget_set_margin_top(label, 6);
  gtk_widget_set_margin_bottom(label, 6);
  gtk_widget_add_css_class(label, "ns-cv-row");
  gtk_list_item_set_child(listItem, label);
}

void onFactoryBind(GtkListItemFactory* /*factory*/, GtkListItem* listItem, gpointer /*userData*/) {
  GtkWidget* child = gtk_list_item_get_child(listItem);
  gpointer itemObj = gtk_list_item_get_item(listItem);
  if (!GTK_IS_LABEL(child) || !GTK_IS_STRING_OBJECT(itemObj)) return;
  const char* text = gtk_string_object_get_string(GTK_STRING_OBJECT(itemObj));
  gtk_label_set_text(GTK_LABEL(child), text ? text : "");
}

} // namespace

/**
 * Real GTK4 virtualized/recycled `GtkScrolledWindow` + `GtkListView` native platform-view
 * plugin implementing `"ns/CollectionView"` with ZERO custom manifests and ZERO canvas drawing.
 */
class NsGtk4CollectionViewPlugin final : public ns::desktop::NsDesktopWidgetPlugin {
public:
  struct GtkListViewInstance {
    NsGtk4CollectionViewPlugin* owner = nullptr;
    uint32_t nodeId = 0;
    GtkWidget* scrolled = nullptr;
    GtkWidget* listView = nullptr;
    GtkStringList* stringList = nullptr;
    GtkSingleSelection* selection = nullptr;
    GtkCssProvider* cssProvider = nullptr;
    std::string cssClass;
    std::vector<std::string> items;
    bool darkMode = true;
    bool hasCustomBg = false;
    uint32_t customBgRgba = 0u;
    int orientation = 0;
    int spanCount = 1;
  };

  NsGtk4CollectionViewPlugin() = default;
  ~NsGtk4CollectionViewPlugin() override = default;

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
    GtkWidget* scrolled = gtk_scrolled_window_new();
    if (!scrolled) return 0;

    gtk_scrolled_window_set_policy(
      GTK_SCROLLED_WINDOW(scrolled), GTK_POLICY_NEVER, GTK_POLICY_AUTOMATIC
    );
    gtk_scrolled_window_set_has_frame(GTK_SCROLLED_WINDOW(scrolled), TRUE);
    gtk_scrolled_window_set_propagate_natural_width(GTK_SCROLLED_WINDOW(scrolled), FALSE);
    gtk_scrolled_window_set_propagate_natural_height(GTK_SCROLLED_WINDOW(scrolled), FALSE);
    gtk_scrolled_window_set_overlay_scrolling(GTK_SCROLLED_WINDOW(scrolled), TRUE);

    GtkStringList* stringList = gtk_string_list_new(nullptr);
    // GtkSingleSelection takes ownership of one ref to the model; hold our own ref too
    GtkSingleSelection* selection = gtk_single_selection_new(G_LIST_MODEL(g_object_ref(stringList)));
    gtk_single_selection_set_autoselect(selection, FALSE);
    gtk_single_selection_set_can_unselect(selection, TRUE);

    GtkListItemFactory* factory = gtk_signal_list_item_factory_new();
    g_signal_connect(factory, "setup", G_CALLBACK(onFactorySetup), nullptr);
    g_signal_connect(factory, "bind", G_CALLBACK(onFactoryBind), nullptr);

    GtkWidget* listView = gtk_list_view_new(GTK_SELECTION_MODEL(g_object_ref(selection)), factory);
    gtk_list_view_set_single_click_activate(GTK_LIST_VIEW(listView), TRUE);
    gtk_list_view_set_show_separators(GTK_LIST_VIEW(listView), TRUE);

    gtk_scrolled_window_set_child(GTK_SCROLLED_WINDOW(scrolled), listView);

    auto inst = std::make_unique<GtkListViewInstance>();
    inst->owner = this;
    inst->nodeId = nodeId;
    inst->scrolled = scrolled;
    inst->listView = listView;
    inst->stringList = stringList;
    inst->selection = selection;
    inst->darkMode = engine_ ? engine_->isDarkMode() : true;
    inst->cssClass = "ns-cv-" + std::to_string(nodeId);

    gtk_widget_add_css_class(scrolled, inst->cssClass.c_str());
    gtk_widget_add_css_class(listView, inst->cssClass.c_str());

    g_signal_connect(listView, "activate", G_CALLBACK(staticListActivateCb), inst.get());

    applyTheme(*inst);
    instances_[nodeId] = std::move(inst);
    return reinterpret_cast<ns::desktop::NsNativeViewHandle>(scrolled);
  }

  void destroyView(uint32_t nodeId, ns::desktop::NsNativeViewHandle /*handle*/) override {
    auto it = instances_.find(nodeId);
    if (it == instances_.end()) return;
    auto& inst = *it->second;

    if (inst.listView) {
      g_signal_handlers_disconnect_by_data(inst.listView, &inst);
    }
    if (inst.cssProvider) {
      GdkDisplay* display = gdk_display_get_default();
      if (display) {
        gtk_style_context_remove_provider_for_display(
          display, GTK_STYLE_PROVIDER(inst.cssProvider)
        );
      }
      g_object_unref(inst.cssProvider);
      inst.cssProvider = nullptr;
    }
    if (inst.selection) {
      g_object_unref(inst.selection);
      inst.selection = nullptr;
    }
    if (inst.stringList) {
      g_object_unref(inst.stringList);
      inst.stringList = nullptr;
    }
    // Note: Gtk4PlatformViewBackend owns and unrefs the root `scrolled` GtkWidget*
    instances_.erase(it);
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
    if (it == instances_.end()) return;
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
              inst.items.push_back(formatItemLabel(root.arrVal[i], i));
            }
          }
        }
        syncStringList(inst);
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
        syncStringList(inst);
        break;
      }

      case PROP_ORIENTATION: {
        inst.orientation = static_cast<int>(arg0);
        if (inst.listView && GTK_IS_ORIENTABLE(inst.listView)) {
          gtk_orientable_set_orientation(
            GTK_ORIENTABLE(inst.listView),
            inst.orientation == 1 ? GTK_ORIENTATION_HORIZONTAL : GTK_ORIENTATION_VERTICAL
          );
        }
        if (inst.scrolled) {
          gtk_scrolled_window_set_policy(
            GTK_SCROLLED_WINDOW(inst.scrolled),
            inst.orientation == 1 ? GTK_POLICY_AUTOMATIC : GTK_POLICY_NEVER,
            inst.orientation == 1 ? GTK_POLICY_NEVER : GTK_POLICY_AUTOMATIC
          );
        }
        break;
      }

      case PROP_SPAN_COUNT:
        inst.spanCount = std::max(1, static_cast<int>(arg0));
        break;

      case PROP_SCROLL_TO_INDEX: {
        guint idx = static_cast<guint>(arg0);
        if (idx < inst.items.size()) {
          if (inst.selection) {
            gtk_single_selection_set_selected(inst.selection, idx);
          }
#if GTK_CHECK_VERSION(4, 12, 0)
          if (inst.listView) {
            gtk_list_view_scroll_to(GTK_LIST_VIEW(inst.listView), idx, GTK_LIST_SCROLL_NONE, nullptr);
          }
#endif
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

  bool onSimulateClick(
    uint32_t nodeId,
    ns::desktop::NsNativeViewHandle /*handle*/,
    float /*localX*/,
    float localY
  ) override {
    auto it = instances_.find(nodeId);
    if (it == instances_.end()) return false;
    auto& inst = *it->second;
    if (!inst.listView || inst.items.empty()) return false;

    int approx = static_cast<int>(std::floor(std::max(0.0f, localY) / 32.0f));
    guint idx = static_cast<guint>(std::clamp(approx, 0, static_cast<int>(inst.items.size()) - 1));
    if (inst.selection) {
      gtk_single_selection_set_selected(inst.selection, idx);
    }
    // Emit genuine GTK4 GtkListView::activate signal so the real signal path runs end-to-end
    g_signal_emit_by_name(inst.listView, "activate", idx);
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
    float defaultH = std::clamp(static_cast<float>(std::max<size_t>(4, count)) * 32.0f, 120.0f, 360.0f);
    return {
      knownW >= 0.0f ? knownW : defaultW,
      knownH >= 0.0f ? knownH : defaultH,
    };
  }

private:
  static void staticListActivateCb(GtkListView* /*listView*/, guint position, gpointer userData) {
    auto* inst = static_cast<GtkListViewInstance*>(userData);
    if (!inst || !inst->owner) return;
    if (inst->owner->eventCallback_) {
      inst->owner->eventCallback_(inst->nodeId, "itemTap", std::to_string(position));
    }
  }

  void syncStringList(GtkListViewInstance& inst) {
    if (!inst.stringList) return;
    guint oldCount = g_list_model_get_n_items(G_LIST_MODEL(inst.stringList));
    std::vector<const char*> ptrs;
    ptrs.reserve(inst.items.size() + 1);
    for (const auto& s : inst.items) {
      ptrs.push_back(s.c_str());
    }
    ptrs.push_back(nullptr);
    gtk_string_list_splice(inst.stringList, 0, oldCount, ptrs.data());
  }

  void applyTheme(GtkListViewInstance& inst) {
    GdkDisplay* display = gdk_display_get_default();
    if (!display) return;
    if (!inst.cssProvider) {
      inst.cssProvider = gtk_css_provider_new();
      gtk_style_context_add_provider_for_display(
        display, GTK_STYLE_PROVIDER(inst.cssProvider), GTK_STYLE_PROVIDER_PRIORITY_APPLICATION
      );
    }
    std::string bg = inst.hasCustomBg
      ? argbToCss(inst.customBgRgba)
      : (inst.darkMode ? "rgba(30,34,42,1.0)" : "rgba(255,255,255,1.0)");
    std::string fg = inst.darkMode ? "rgba(238,242,247,1.0)" : "rgba(24,28,36,1.0)";
    std::string border = inst.darkMode ? "rgba(62,70,84,1.0)" : "rgba(209,213,219,1.0)";

    std::ostringstream css;
    css << "scrolledwindow." << inst.cssClass << " { background-color: " << bg
        << "; border: 1px solid " << border << "; border-radius: 6px; }\n"
        << "listview." << inst.cssClass << " { background-color: " << bg
        << "; color: " << fg << "; }\n"
        << "listview." << inst.cssClass << " > row { color: " << fg
        << "; padding: 2px 4px; }\n";
    loadCssString(inst.cssProvider, css.str());
  }

  ns::desktop::NsDesktopEngine* engine_ = nullptr;
  ns::desktop::NsPluginValueEventFn eventCallback_;
  std::unordered_map<uint32_t, std::unique_ptr<GtkListViewInstance>> instances_;
};

} // namespace ns::collectionview

using ns::collectionview::NsGtk4CollectionViewPlugin;

// Zero-manifest plugin registration macro discovered by @ns-experiment/vite-plugin
NS_REGISTER_WIDGET_PLUGIN("ns/CollectionView", NsGtk4CollectionViewPlugin)
