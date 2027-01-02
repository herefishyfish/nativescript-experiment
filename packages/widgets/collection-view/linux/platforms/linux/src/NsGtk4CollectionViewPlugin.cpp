#include <gtk/gtk.h>

#include "NsDesktopEngine.h"
#include "NsGtk4CollectionViewTemplates.h"
#include "NsPlatformBackend.h"

#include <algorithm>
#include <chrono>
#include <cmath>
#include <cstdint>
#include <cstdio>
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

float bitsToFloat(uint32_t bits) {
  float f = 0.0f;
  std::memcpy(&f, &bits, sizeof(float));
  return f;
}

uint64_t monotonicMs() {
  using namespace std::chrono;
  return static_cast<uint64_t>(
    duration_cast<milliseconds>(steady_clock::now().time_since_epoch()).count()
  );
}

void loadCssString(GtkCssProvider* provider, const std::string& css) {
  if (!provider) return;
#if GTK_CHECK_VERSION(4, 12, 0)
  gtk_css_provider_load_from_string(provider, css.c_str());
#else
  gtk_css_provider_load_from_data(provider, css.c_str(), static_cast<gssize>(css.size()));
#endif
}

} // namespace

/**
 * Real GTK4 virtualized/recycled `GtkScrolledWindow` + `GtkListView` / `GtkGridView`
 * native platform-view plugin implementing `"ns/CollectionView"` with declarative
 * template trees (`row`/`col`/`box`/`text`/`image`/`badge`), multi-column grid layout,
 * spacing, content insets, scroll metrics, `loadMoreItems`, `itemTap`, and `itemAction`.
 */
class NsGtk4CollectionViewPlugin final : public ns::desktop::NsDesktopWidgetPlugin {
public:
  struct GtkCollectionInstance {
    NsGtk4CollectionViewPlugin* owner = nullptr;
    uint32_t nodeId = 0;
    GtkWidget* scrolled = nullptr;
    GtkWidget* listOrGrid = nullptr; // GtkListView (1-col) or GtkGridView (multi-col)
    bool usingGrid = false;
    GtkStringList* stringList = nullptr;
    GtkSingleSelection* selection = nullptr;
    GtkCssProvider* cssProvider = nullptr;
    std::string cssClass;

    // Parsed items & declarative templates
    std::vector<JsonValue> items;
    std::vector<TemplateDef> templates;
    std::unordered_map<std::string, size_t> templatesByName;
    std::string templateKeyField = "type";
    uint32_t nextTemplateStyleId = 0;
    uint64_t templateEpoch = 1;

    // Layout & styling configuration
    bool darkMode = true;
    bool hasCustomBg = false;
    uint32_t customBgArgb = 0u;
    int orientation = 0; // 0=vertical, 1=horizontal
    int spanCount = 1;
    float colWidth = 0.0f;
    float rowHeight = 0.0f;
    float itemSpacing = 0.0f;
    float contentInsetTop = 0.0f;
    float contentInsetBottom = 0.0f;
    float viewportW = 320.0f;
    float viewportH = 360.0f;

    // Scroll & load-more state
    bool scrollEventsEnabled = false;
    int scrollThrottleMs = 16;
    int loadMoreThreshold = 0;
    uint64_t lastScrollEventMs = 0;
    size_t loadMoreFiredAtCount = 0;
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
    GtkSingleSelection* selection = gtk_single_selection_new(G_LIST_MODEL(g_object_ref(stringList)));
    gtk_single_selection_set_autoselect(selection, FALSE);
    gtk_single_selection_set_can_unselect(selection, TRUE);

    auto inst = std::make_unique<GtkCollectionInstance>();
    inst->owner = this;
    inst->nodeId = nodeId;
    inst->scrolled = scrolled;
    inst->stringList = stringList;
    inst->selection = selection;
    inst->darkMode = engine_ ? engine_->isDarkMode() : true;
    inst->cssClass = "ns-cv-" + std::to_string(nodeId);

    gtk_widget_add_css_class(scrolled, inst->cssClass.c_str());

    GtkAdjustment* vadj = gtk_scrolled_window_get_vadjustment(GTK_SCROLLED_WINDOW(scrolled));
    GtkAdjustment* hadj = gtk_scrolled_window_get_hadjustment(GTK_SCROLLED_WINDOW(scrolled));
    if (vadj) g_signal_connect(vadj, "value-changed", G_CALLBACK(staticScrollAdjCb), inst.get());
    if (hadj) g_signal_connect(hadj, "value-changed", G_CALLBACK(staticScrollAdjCb), inst.get());

    rebuildInnerView(*inst, /*wantGrid=*/false, 1);
    applyTheme(*inst);

    instances_[nodeId] = std::move(inst);
    return reinterpret_cast<ns::desktop::NsNativeViewHandle>(scrolled);
  }

  void destroyView(uint32_t nodeId, ns::desktop::NsNativeViewHandle /*handle*/) override {
    auto it = instances_.find(nodeId);
    if (it == instances_.end()) return;
    auto& inst = *it->second;

    if (inst.scrolled) {
      GtkAdjustment* vadj = gtk_scrolled_window_get_vadjustment(GTK_SCROLLED_WINDOW(inst.scrolled));
      GtkAdjustment* hadj = gtk_scrolled_window_get_hadjustment(GTK_SCROLLED_WINDOW(inst.scrolled));
      if (vadj) g_signal_handlers_disconnect_by_data(vadj, &inst);
      if (hadj) g_signal_handlers_disconnect_by_data(hadj, &inst);
    }
    if (inst.listOrGrid) {
      g_signal_handlers_disconnect_by_data(inst.listOrGrid, &inst);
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
      case PROP_TEMPLATES_JSON: {
        inst.nextTemplateStyleId = 0;
        parseTemplatesJson(
          reinterpret_cast<const char*>(slabData),
          slabLen,
          inst.templates,
          inst.templatesByName,
          inst.nextTemplateStyleId
        );
        ++inst.templateEpoch;
        applyTheme(inst);
        syncModel(inst);
        break;
      }

      case PROP_TEMPLATE_KEY_FIELD: {
        if (slabData && slabLen > 0) {
          inst.templateKeyField.assign(reinterpret_cast<const char*>(slabData), slabLen);
        } else {
          inst.templateKeyField = "type";
        }
        syncModel(inst);
        break;
      }

      case PROP_ITEMS_JSON: {
        inst.items.clear();
        if (slabData && slabLen > 0) {
          JsonValue root;
          MiniJsonParser parser(reinterpret_cast<const char*>(slabData), slabLen);
          if (parser.parse(root) && root.type == JsonValue::Type::Array) {
            inst.items = std::move(root.arrVal);
          }
        }
        if (inst.items.size() > inst.loadMoreFiredAtCount) {
          inst.loadMoreFiredAtCount = 0;
        }
        syncModel(inst);
        break;
      }

      case PROP_PATCH_ITEMS_JSON: {
        applyPatchOps(inst, slabData, slabLen);
        syncModel(inst);
        break;
      }

      case PROP_ORIENTATION: {
        inst.orientation = static_cast<int>(arg0);
        applyOrientation(inst);
        break;
      }

      case PROP_SPAN_COUNT: {
        inst.spanCount = std::max(1, static_cast<int>(arg0));
        syncGridLayout(inst);
        break;
      }

      case PROP_COL_WIDTH: {
        float cw = bitsToFloat(arg0);
        inst.colWidth = (std::isfinite(cw) && cw > 0.0f) ? cw : 0.0f;
        syncGridLayout(inst);
        break;
      }

      case PROP_ROW_HEIGHT: {
        float rh = bitsToFloat(arg0);
        inst.rowHeight = (std::isfinite(rh) && rh > 0.0f) ? rh : 0.0f;
        applyTheme(inst);
        break;
      }

      case PROP_ITEM_SPACING: {
        float sp = bitsToFloat(arg0);
        inst.itemSpacing = (std::isfinite(sp) && sp >= 0.0f) ? sp : 0.0f;
        applyTheme(inst);
        break;
      }

      case PROP_LOAD_MORE_THRESHOLD:
        inst.loadMoreThreshold = std::max(0, static_cast<int>(arg0));
        break;

      case PROP_SCROLL_EVENTS_ENABLED:
        inst.scrollEventsEnabled = (arg0 != 0u);
        break;

      case PROP_SCROLL_THROTTLE_MS:
        inst.scrollThrottleMs = std::max(0, static_cast<int>(arg0));
        break;

      case PROP_CONTENT_INSET_TOP: {
        float v = bitsToFloat(arg0);
        inst.contentInsetTop = (std::isfinite(v) && v >= 0.0f) ? v : 0.0f;
        applyTheme(inst);
        break;
      }

      case PROP_CONTENT_INSET_BOTTOM: {
        float v = bitsToFloat(arg0);
        inst.contentInsetBottom = (std::isfinite(v) && v >= 0.0f) ? v : 0.0f;
        applyTheme(inst);
        break;
      }

      case PROP_SCROLL_TO_INDEX: {
        guint idx = static_cast<guint>(arg0);
        if (idx < inst.items.size()) {
          if (inst.selection) {
            gtk_single_selection_set_selected(inst.selection, idx);
          }
#if GTK_CHECK_VERSION(4, 12, 0)
          if (inst.listOrGrid) {
            if (inst.usingGrid && GTK_IS_GRID_VIEW(inst.listOrGrid)) {
              gtk_grid_view_scroll_to(GTK_GRID_VIEW(inst.listOrGrid), idx, GTK_LIST_SCROLL_NONE, nullptr);
            } else if (GTK_IS_LIST_VIEW(inst.listOrGrid)) {
              gtk_list_view_scroll_to(GTK_LIST_VIEW(inst.listOrGrid), idx, GTK_LIST_SCROLL_NONE, nullptr);
            }
          }
#endif
        }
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
    float heightDip
  ) override {
    auto it = instances_.find(nodeId);
    if (it == instances_.end()) return;
    auto& inst = *it->second;
    bool widthChanged = std::fabs(widthDip - inst.viewportW) > 1.0f;
    inst.viewportW = std::max(1.0f, widthDip);
    inst.viewportH = std::max(1.0f, heightDip);
    if (widthChanged && inst.colWidth > 0.0f) {
      syncGridLayout(inst);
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
    float localX,
    float localY
  ) override {
    auto it = instances_.find(nodeId);
    if (it == instances_.end()) return false;
    auto& inst = *it->second;
    if (!inst.listOrGrid || inst.items.empty()) return false;

    int cols = effectiveColumns(inst);
    float rowH = effectiveRowHeight(inst);
    int row = static_cast<int>(std::floor(std::max(0.0f, localY - inst.contentInsetTop) / rowH));
    int col = (cols > 1 && inst.viewportW > 0.0f)
      ? std::clamp(static_cast<int>(std::floor(std::max(0.0f, localX) / (inst.viewportW / cols))), 0, cols - 1)
      : 0;
    int idxInt = std::clamp(row * cols + col, 0, static_cast<int>(inst.items.size()) - 1);
    guint idx = static_cast<guint>(idxInt);

    if (inst.selection) {
      gtk_single_selection_set_selected(inst.selection, idx);
    }
    g_signal_emit_by_name(inst.listOrGrid, "activate", idx);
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
    float rowH = 36.0f;
    int cols = 1;
    auto it = instances_.find(nodeId);
    if (it != instances_.end()) {
      count = it->second->items.size();
      rowH = effectiveRowHeight(*it->second);
      cols = effectiveColumns(*it->second);
    }
    size_t rows = (count + static_cast<size_t>(cols) - 1u) / static_cast<size_t>(cols);
    float defaultW = availW > 0.0f ? availW : 320.0f;
    float defaultH = std::clamp(static_cast<float>(std::max<size_t>(4, rows)) * rowH, 120.0f, 360.0f);
    return {
      knownW >= 0.0f ? knownW : defaultW,
      knownH >= 0.0f ? knownH : defaultH,
    };
  }

private:
  int effectiveColumns(const GtkCollectionInstance& inst) const {
    if (inst.colWidth > 1.0f && inst.viewportW > 0.0f) {
      return std::max(1, static_cast<int>(std::floor((inst.viewportW + inst.itemSpacing) / (inst.colWidth + inst.itemSpacing))));
    }
    return std::max(1, inst.spanCount);
  }

  float effectiveRowHeight(const GtkCollectionInstance& inst) const {
    if (inst.rowHeight > 1.0f) return inst.rowHeight + inst.itemSpacing;
    if (!inst.templates.empty() && inst.templates[0].height > 1.0f) {
      return inst.templates[0].height + inst.itemSpacing;
    }
    return 36.0f + inst.itemSpacing;
  }

  const TemplateDef* resolveTemplateForItem(const GtkCollectionInstance& inst, const JsonValue& item) const {
    if (inst.templates.empty()) return nullptr;
    if (!inst.templateKeyField.empty()) {
      if (const JsonValue* k = item.resolvePath(inst.templateKeyField)) {
        std::string key = k->asString();
        auto found = inst.templatesByName.find(key);
        if (found != inst.templatesByName.end()) {
          return &inst.templates[found->second];
        }
      }
    }
    auto defIt = inst.templatesByName.find("default");
    if (defIt != inst.templatesByName.end()) return &inst.templates[defIt->second];
    return &inst.templates[0];
  }

  static void staticFactorySetupCb(
    GtkListItemFactory* /*factory*/,
    GtkListItem* listItem,
    gpointer userData
  ) {
    auto* inst = static_cast<GtkCollectionInstance*>(userData);
    GtkWidget* container = gtk_box_new(GTK_ORIENTATION_VERTICAL, 0);
    gtk_widget_set_hexpand(container, TRUE);
    gtk_widget_add_css_class(container, "ns-cv-row");

    auto* state = new RecycledCellState{};
    if (inst && inst->owner) {
      NsGtk4CollectionViewPlugin* owner = inst->owner;
      uint32_t nid = inst->nodeId;
      state->onAction = [owner, nid](uint32_t pos, const std::string& action) {
        if (owner->eventCallback_) {
          owner->eventCallback_(nid, "itemAction", std::to_string(pos) + ":" + action);
        }
      };
    }
    g_object_set_data_full(
      G_OBJECT(listItem),
      "ns-cv-cell",
      state,
      +[](gpointer p) { delete static_cast<RecycledCellState*>(p); }
    );
    gtk_list_item_set_child(listItem, container);
  }

  static void staticFactoryBindCb(
    GtkListItemFactory* /*factory*/,
    GtkListItem* listItem,
    gpointer userData
  ) {
    auto* inst = static_cast<GtkCollectionInstance*>(userData);
    if (!inst || !inst->owner) return;
    GtkWidget* container = gtk_list_item_get_child(listItem);
    auto* state = static_cast<RecycledCellState*>(g_object_get_data(G_OBJECT(listItem), "ns-cv-cell"));
    if (!GTK_IS_BOX(container) || !state) return;

    guint pos = gtk_list_item_get_position(listItem);
    if (pos >= inst->items.size()) return;
    const JsonValue& item = inst->items[pos];

    const TemplateDef* tpl = inst->owner->resolveTemplateForItem(*inst, item);
    if (!tpl) {
      // Fallback plain-label mode when no templatesJson is provided
      GtkWidget* first = gtk_widget_get_first_child(container);
      if (!GTK_IS_LABEL(first) || !state->templateName.empty()) {
        while (GtkWidget* ch = gtk_widget_get_first_child(container)) {
          gtk_box_remove(GTK_BOX(container), ch);
        }
        state->slots.clear();
        state->templateName.clear();
        GtkWidget* label = gtk_label_new("");
        gtk_label_set_xalign(GTK_LABEL(label), 0.0f);
        gtk_label_set_ellipsize(GTK_LABEL(label), PANGO_ELLIPSIZE_END);
        gtk_widget_set_margin_start(label, 12);
        gtk_widget_set_margin_end(label, 12);
        gtk_widget_set_margin_top(label, 6);
        gtk_widget_set_margin_bottom(label, 6);
        gtk_box_append(GTK_BOX(container), label);
        first = label;
      }
      std::string text = formatFallbackItemLabel(item, pos);
      gtk_label_set_text(GTK_LABEL(first), text.c_str());
      state->currentPosition = pos;
      return;
    }

    // Rebuild recycled subtree only if template name or template epoch changed
    if (state->templateName != tpl->name || state->templateEpoch != inst->templateEpoch || !state->rootWidget) {
      while (GtkWidget* ch = gtk_widget_get_first_child(container)) {
        gtk_box_remove(GTK_BOX(container), ch);
      }
      state->templateEpoch = inst->templateEpoch;
      buildTemplateWidgetTree(*tpl, inst->cssClass, *state);
      if (state->rootWidget) {
        gtk_box_append(GTK_BOX(container), state->rootWidget);
      }
    }
    bindTemplateCell(*state, item, pos, inst->darkMode);
  }

  static void staticActivateCb(GtkWidget* /*view*/, guint position, gpointer userData) {
    auto* inst = static_cast<GtkCollectionInstance*>(userData);
    if (!inst || !inst->owner || !inst->owner->eventCallback_) return;
    inst->owner->eventCallback_(inst->nodeId, "itemTap", std::to_string(position));
  }

  static void staticScrollAdjCb(GtkAdjustment* /*adj*/, gpointer userData) {
    auto* inst = static_cast<GtkCollectionInstance*>(userData);
    if (!inst || !inst->owner || !inst->scrolled) return;
    inst->owner->handleScrollChange(*inst);
  }

  void handleScrollChange(GtkCollectionInstance& inst) {
    if (!eventCallback_ || !inst.scrolled) return;
    GtkAdjustment* hadj = gtk_scrolled_window_get_hadjustment(GTK_SCROLLED_WINDOW(inst.scrolled));
    GtkAdjustment* vadj = gtk_scrolled_window_get_vadjustment(GTK_SCROLLED_WINDOW(inst.scrolled));
    double sx = hadj ? gtk_adjustment_get_value(hadj) : 0.0;
    double sy = vadj ? gtk_adjustment_get_value(vadj) : 0.0;
    double page = (inst.orientation == 1)
      ? (hadj ? gtk_adjustment_get_page_size(hadj) : static_cast<double>(inst.viewportW))
      : (vadj ? gtk_adjustment_get_page_size(vadj) : static_cast<double>(inst.viewportH));
    double offset = (inst.orientation == 1) ? sx : sy;

    int cols = effectiveColumns(inst);
    double rowH = std::max(1.0, static_cast<double>(effectiveRowHeight(inst)));
    int total = static_cast<int>(inst.items.size());
    int firstRow = std::max(0, static_cast<int>(std::floor(std::max(0.0, offset - inst.contentInsetTop) / rowH)));
    int lastRow = std::max(firstRow, static_cast<int>(std::ceil(std::max(0.0, offset + page - inst.contentInsetTop) / rowH)));
    int firstVis = total > 0 ? std::clamp(firstRow * cols, 0, total - 1) : -1;
    int lastVis = total > 0 ? std::clamp((lastRow + 1) * cols - 1, 0, total - 1) : -1;

    if (inst.scrollEventsEnabled) {
      uint64_t now = monotonicMs();
      if (now - inst.lastScrollEventMs >= static_cast<uint64_t>(inst.scrollThrottleMs)) {
        inst.lastScrollEventMs = now;
        std::ostringstream payload;
        payload << std::fixed << std::setprecision(1) << sx << "," << sy << ","
                << firstVis << "," << lastVis;
        eventCallback_(inst.nodeId, "scroll", payload.str());
      }
    }

    if (inst.loadMoreThreshold > 0 && total > 0 && lastVis >= 0) {
      int triggerIdx = std::max(0, total - inst.loadMoreThreshold);
      if (lastVis >= triggerIdx && inst.loadMoreFiredAtCount != inst.items.size()) {
        inst.loadMoreFiredAtCount = inst.items.size();
        eventCallback_(inst.nodeId, "loadMoreItems", std::to_string(inst.items.size()));
      }
    }
  }

  void rebuildInnerView(GtkCollectionInstance& inst, bool wantGrid, int cols) {
    if (inst.listOrGrid) {
      g_signal_handlers_disconnect_by_data(inst.listOrGrid, &inst);
    }
    GtkListItemFactory* factory = gtk_signal_list_item_factory_new();
    g_signal_connect(factory, "setup", G_CALLBACK(staticFactorySetupCb), &inst);
    g_signal_connect(factory, "bind", G_CALLBACK(staticFactoryBindCb), &inst);

    GtkWidget* view = nullptr;
    if (wantGrid) {
      view = gtk_grid_view_new(GTK_SELECTION_MODEL(g_object_ref(inst.selection)), factory);
      gtk_grid_view_set_min_columns(GTK_GRID_VIEW(view), static_cast<guint>(std::max(1, cols)));
      gtk_grid_view_set_max_columns(GTK_GRID_VIEW(view), static_cast<guint>(std::max(1, cols)));
      gtk_grid_view_set_single_click_activate(GTK_GRID_VIEW(view), TRUE);
    } else {
      view = gtk_list_view_new(GTK_SELECTION_MODEL(g_object_ref(inst.selection)), factory);
      gtk_list_view_set_single_click_activate(GTK_LIST_VIEW(view), TRUE);
      gtk_list_view_set_show_separators(GTK_LIST_VIEW(view), inst.templates.empty() ? TRUE : FALSE);
    }

    inst.listOrGrid = view;
    inst.usingGrid = wantGrid;
    gtk_widget_add_css_class(view, inst.cssClass.c_str());
    g_signal_connect(view, "activate", G_CALLBACK(staticActivateCb), &inst);
    gtk_scrolled_window_set_child(GTK_SCROLLED_WINDOW(inst.scrolled), view);
    applyOrientation(inst);
  }

  void syncGridLayout(GtkCollectionInstance& inst) {
    int cols = effectiveColumns(inst);
    bool wantGrid = (cols > 1);
    if (wantGrid != inst.usingGrid || !inst.listOrGrid) {
      rebuildInnerView(inst, wantGrid, cols);
      applyTheme(inst);
    } else if (wantGrid && GTK_IS_GRID_VIEW(inst.listOrGrid)) {
      gtk_grid_view_set_min_columns(GTK_GRID_VIEW(inst.listOrGrid), static_cast<guint>(cols));
      gtk_grid_view_set_max_columns(GTK_GRID_VIEW(inst.listOrGrid), static_cast<guint>(cols));
    }
  }

  void applyOrientation(GtkCollectionInstance& inst) {
    if (inst.listOrGrid && GTK_IS_ORIENTABLE(inst.listOrGrid)) {
      gtk_orientable_set_orientation(
        GTK_ORIENTABLE(inst.listOrGrid),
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
  }

  void applyPatchOps(GtkCollectionInstance& inst, const uint8_t* slabData, uint32_t slabLen) {
    if (!slabData || slabLen == 0) return;
    JsonValue ops;
    MiniJsonParser parser(reinterpret_cast<const char*>(slabData), slabLen);
    if (!parser.parse(ops) || ops.type != JsonValue::Type::Array) return;
    for (const auto& opObj : ops.arrVal) {
      if (opObj.type != JsonValue::Type::Object) continue;
      const JsonValue* opNameVal = opObj.get("op");
      if (!opNameVal || opNameVal->type != JsonValue::Type::String) continue;
      const std::string& opName = opNameVal->strVal;
      if (opName == "append") {
        if (const JsonValue* itemsVal = opObj.get("items"); itemsVal && itemsVal->type == JsonValue::Type::Array) {
          for (const auto& el : itemsVal->arrVal) inst.items.push_back(el);
        }
      } else if (opName == "replace") {
        inst.items.clear();
        if (const JsonValue* itemsVal = opObj.get("items"); itemsVal && itemsVal->type == JsonValue::Type::Array) {
          inst.items = itemsVal->arrVal;
        }
      } else if (opName == "insert") {
        const JsonValue* idxVal = opObj.get("index");
        const JsonValue* itemsVal = opObj.get("items");
        if (idxVal && itemsVal && itemsVal->type == JsonValue::Type::Array) {
          size_t idx = std::min(inst.items.size(), static_cast<size_t>(std::max(0.0, idxVal->numVal)));
          inst.items.insert(
            inst.items.begin() + static_cast<ptrdiff_t>(idx),
            itemsVal->arrVal.begin(),
            itemsVal->arrVal.end()
          );
        }
      } else if (opName == "remove") {
        const JsonValue* idxVal = opObj.get("index");
        const JsonValue* cntVal = opObj.get("count");
        if (idxVal && cntVal) {
          size_t idx = static_cast<size_t>(std::max(0.0, idxVal->numVal));
          size_t cnt = static_cast<size_t>(std::max(0.0, cntVal->numVal));
          if (idx < inst.items.size() && cnt > 0) {
            size_t end = std::min(inst.items.size(), idx + cnt);
            inst.items.erase(
              inst.items.begin() + static_cast<ptrdiff_t>(idx),
              inst.items.begin() + static_cast<ptrdiff_t>(end)
            );
          }
        }
      } else if (opName == "update") {
        const JsonValue* idxVal = opObj.get("index");
        if (idxVal) {
          size_t idx = static_cast<size_t>(std::max(0.0, idxVal->numVal));
          if (const JsonValue* one = opObj.get("item"); one && idx < inst.items.size()) {
            inst.items[idx] = *one;
          } else if (const JsonValue* many = opObj.get("items"); many && many->type == JsonValue::Type::Array) {
            for (size_t k = 0; k < many->arrVal.size() && idx + k < inst.items.size(); ++k) {
              inst.items[idx + k] = many->arrVal[k];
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
            JsonValue moved = std::move(inst.items[from]);
            inst.items.erase(inst.items.begin() + static_cast<ptrdiff_t>(from));
            inst.items.insert(inst.items.begin() + static_cast<ptrdiff_t>(to), std::move(moved));
          }
        }
      }
    }
    if (inst.items.size() > inst.loadMoreFiredAtCount) {
      inst.loadMoreFiredAtCount = 0;
    }
  }

  void syncModel(GtkCollectionInstance& inst) {
    if (!inst.stringList) return;
    guint oldCount = g_list_model_get_n_items(G_LIST_MODEL(inst.stringList));
    std::vector<std::string> keys;
    keys.reserve(inst.items.size());
    std::vector<const char*> ptrs;
    ptrs.reserve(inst.items.size() + 1);
    for (size_t i = 0; i < inst.items.size(); ++i) {
      keys.push_back(std::to_string(i) + ":" + std::to_string(inst.templateEpoch));
      ptrs.push_back(keys.back().c_str());
    }
    ptrs.push_back(nullptr);
    gtk_string_list_splice(inst.stringList, 0, oldCount, ptrs.data());
  }

  void applyTheme(GtkCollectionInstance& inst) {
    GdkDisplay* display = gdk_display_get_default();
    if (!display) return;
    if (!inst.cssProvider) {
      inst.cssProvider = gtk_css_provider_new();
      gtk_style_context_add_provider_for_display(
        display, GTK_STYLE_PROVIDER(inst.cssProvider), GTK_STYLE_PROVIDER_PRIORITY_APPLICATION
      );
    }
    std::string bg = inst.hasCustomBg
      ? parseArgbUint(inst.customBgArgb).toCss()
      : (inst.darkMode ? "rgba(30,34,42,1.0)" : "rgba(255,255,255,1.0)");
    std::string fg = inst.darkMode ? "rgba(238,242,247,1.0)" : "rgba(24,28,36,1.0)";
    std::string border = inst.darkMode ? "rgba(62,70,84,1.0)" : "rgba(209,213,219,1.0)";
    float halfGap = inst.itemSpacing * 0.5f;

    std::ostringstream css;
    css << "scrolledwindow." << inst.cssClass << " { background-color: " << bg
        << "; border: 1px solid " << border << "; border-radius: 6px; }\n"
        << "listview." << inst.cssClass << ", gridview." << inst.cssClass
        << " { background-color: " << bg << "; color: " << fg
        << "; padding-top: " << inst.contentInsetTop << "px"
        << "; padding-bottom: " << inst.contentInsetBottom << "px; }\n"
        << "listview." << inst.cssClass << " > row, gridview." << inst.cssClass << " > child"
        << " { color: " << fg << "; padding: " << halfGap << "px " << (inst.usingGrid ? halfGap : 0.0f) << "px;";
    if (inst.rowHeight > 1.0f) {
      css << " min-height: " << inst.rowHeight << "px;";
    }
    css << " }\n";
    css << buildTemplatesCss(inst.cssClass, inst.templates);
    loadCssString(inst.cssProvider, css.str());
  }

  ns::desktop::NsDesktopEngine* engine_ = nullptr;
  ns::desktop::NsPluginValueEventFn eventCallback_;
  std::unordered_map<uint32_t, std::unique_ptr<GtkCollectionInstance>> instances_;
};

} // namespace ns::collectionview

using ns::collectionview::NsGtk4CollectionViewPlugin;

// Zero-manifest plugin registration macro discovered by @ns-experiment/vite-plugin
NS_REGISTER_WIDGET_PLUGIN("ns/CollectionView", NsGtk4CollectionViewPlugin)
