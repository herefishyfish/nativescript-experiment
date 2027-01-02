#include "NsDesktopEngine.h"
#include "NsGtk4ActionBar.h"
#include "NsGtk4NavigationJson.h"
#include "NsPlatformBackend.h"

#include <algorithm>
#include <cstdint>
#include <memory>
#include <sstream>
#include <string>
#include <unordered_map>
#include <utility>
#include <vector>

namespace ns::navigation {

namespace {

enum FragmentHostPropId : uint16_t {
  FH_PROP_COMMAND_JSON = 1,
  FH_PROP_BACKGROUND_COLOR = 2,
  FH_PROP_BG_COLOR_ALIAS = 3,
};

} // namespace

/**
 * Real GTK4 (`GtkStack`) native widget plugin for `"ns/FragmentHost"`.
 * Uses native `GTK_STACK_TRANSITION_TYPE_SLIDE_LEFT_RIGHT`, `CROSSFADE`, and `NONE`,
 * supporting `setRoot`, `push`, `pop`, `replace`, `popToRoot`, `setStack`, `clearHistory`,
 * and emitting `"activeChanged"`, `"popped"`, and `"destroyed"`.
 */
class NsGtk4FragmentHostPlugin final : public ns::desktop::NsDesktopWidgetPlugin {
public:
  struct GtkPageEntry {
    std::string key;
    uint32_t contentNodeId = 0;
    GtkWidget* widget = nullptr;
    bool managedPlaceholder = false;
  };

  struct GtkFragmentHostInstance {
    NsGtk4FragmentHostPlugin* owner = nullptr;
    uint32_t nodeId = 0;
    GtkWidget* stackWidget = nullptr;
    GtkCssProvider* cssProvider = nullptr;
    std::string cssClass;
    std::vector<GtkPageEntry> stack;
    std::vector<GtkPageEntry> pendingRemoval;
    uint64_t transitionGeneration = 0;
    bool darkMode = true;
    bool hasCustomBg = false;
    uint32_t customBgArgb = 0u;
  };

  NsGtk4FragmentHostPlugin() = default;
  ~NsGtk4FragmentHostPlugin() override = default;

  std::string qualifiedName() const override { return "ns/FragmentHost"; }

  std::vector<std::string> propNames() const override {
    return { "commandJson", "backgroundColor", "bgColor" };
  }

  void setEngine(ns::desktop::NsDesktopEngine* engine) override { engine_ = engine; }

  void setEventCallback(ns::desktop::NsPluginValueEventFn callback) override {
    eventCallback_ = std::move(callback);
  }

  ns::desktop::NsNativeViewHandle createView(
    uint32_t nodeId,
    ns::desktop::NsNativeViewHandle /*parentHandle*/,
    uint32_t /*createFlags*/
  ) override {
    GtkWidget* stack = gtk_stack_new();
    if (!stack) return 0;

    gtk_stack_set_hhomogeneous(GTK_STACK(stack), TRUE);
    gtk_stack_set_vhomogeneous(GTK_STACK(stack), TRUE);
    gtk_stack_set_transition_type(GTK_STACK(stack), GTK_STACK_TRANSITION_TYPE_SLIDE_LEFT_RIGHT);
    gtk_stack_set_transition_duration(GTK_STACK(stack), 240);

    auto inst = std::make_unique<GtkFragmentHostInstance>();
    inst->owner = this;
    inst->nodeId = nodeId;
    inst->stackWidget = stack;
    inst->darkMode = engine_ ? engine_->isDarkMode() : true;
    inst->cssClass = "ns-fh-" + std::to_string(nodeId);

    gtk_widget_add_css_class(stack, inst->cssClass.c_str());
    g_signal_connect(
      stack, "notify::transition-running", G_CALLBACK(staticTransitionRunningCb), inst.get()
    );

    applyTheme(*inst);
    instances_[nodeId] = std::move(inst);
    return reinterpret_cast<ns::desktop::NsNativeViewHandle>(stack);
  }

  void destroyView(uint32_t nodeId, ns::desktop::NsNativeViewHandle /*handle*/) override {
    auto it = instances_.find(nodeId);
    if (it == instances_.end()) return;
    auto& inst = *it->second;
    ++inst.transitionGeneration;

    if (inst.stackWidget) g_signal_handlers_disconnect_by_data(inst.stackWidget, &inst);
    flushPendingRemovals(inst, /*emitDestroyed=*/false);
    for (auto& page : inst.stack) removePageWidget(inst, page);
    inst.stack.clear();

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

    if (propId == FH_PROP_BACKGROUND_COLOR || propId == FH_PROP_BG_COLOR_ALIAS) {
      inst.customBgArgb = arg0;
      inst.hasCustomBg = true;
      applyTheme(inst);
      return;
    }
    if (propId == FH_PROP_COMMAND_JSON && slabData && slabLen > 0) {
      gtk_detail::JsonValue cmd;
      gtk_detail::MiniJsonParser parser(reinterpret_cast<const char*>(slabData), slabLen);
      if (parser.parse(cmd) && cmd.type == gtk_detail::JsonValue::Type::Object) {
        executeCommand(inst, cmd);
      }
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

  ns_measure_size_t measure(
    uint32_t /*nodeId*/,
    ns::desktop::NsNativeViewHandle /*handle*/,
    float knownW,
    float knownH,
    float availW,
    float availH
  ) override {
    return {
      knownW >= 0.0f ? knownW : (availW > 0.0f ? availW : 360.0f),
      knownH >= 0.0f ? knownH : (availH > 0.0f ? availH : 640.0f),
    };
  }

private:
  static GtkStackTransitionType resolveTransitionType(const std::string& transition, guint& outDurationMs) {
    if (transition == "none") {
      outDurationMs = 0;
      return GTK_STACK_TRANSITION_TYPE_NONE;
    }
    if (transition == "fade" || transition == "fade-through" || transition == "shared-axis-z") {
      outDurationMs = 200;
      return GTK_STACK_TRANSITION_TYPE_CROSSFADE;
    }
    outDurationMs = 240;
    return GTK_STACK_TRANSITION_TYPE_SLIDE_LEFT_RIGHT;
  }

  static void staticTransitionRunningCb(GObject* object, GParamSpec* /*pspec*/, gpointer userData) {
    auto* inst = static_cast<GtkFragmentHostInstance*>(userData);
    if (!inst || !inst->owner || !GTK_IS_STACK(object)) return;
    if (!gtk_stack_get_transition_running(GTK_STACK(object))) {
      inst->owner->flushPendingRemovals(*inst, /*emitDestroyed=*/true);
    }
  }

  GtkPageEntry createPageEntry(const std::string& key, uint32_t contentNodeId) {
    GtkPageEntry entry{};
    entry.key = key;
    entry.contentNodeId = contentNodeId;
    if (engine_ && contentNodeId > 0) {
      ns::desktop::NsNativeViewHandle raw = engine_->getNativeViewHandle(contentNodeId);
      if (raw != 0) {
        auto* widget = reinterpret_cast<GtkWidget*>(raw);
        if (GTK_IS_WIDGET(widget)) {
          gtk_detail::detachGtkWidgetFromParent(widget);
          entry.widget = widget;
          return entry;
        }
      }
    }
    entry.widget = gtk_box_new(GTK_ORIENTATION_VERTICAL, 0);
    entry.managedPlaceholder = true;
    return entry;
  }

  void attachPageWidget(GtkFragmentHostInstance& inst, GtkPageEntry& entry) {
    if (!inst.stackWidget || !entry.widget) return;
    if (GtkWidget* existing = gtk_stack_get_child_by_name(GTK_STACK(inst.stackWidget), entry.key.c_str())) {
      if (existing == entry.widget) return;
      gtk_stack_remove(GTK_STACK(inst.stackWidget), existing);
    }
    gtk_detail::detachGtkWidgetFromParent(entry.widget);
    gtk_stack_add_named(GTK_STACK(inst.stackWidget), entry.widget, entry.key.c_str());
  }

  void removePageWidget(GtkFragmentHostInstance& inst, const GtkPageEntry& entry) {
    if (!inst.stackWidget || !entry.widget) return;
    if (gtk_widget_get_parent(entry.widget) == inst.stackWidget) {
      gtk_stack_remove(GTK_STACK(inst.stackWidget), entry.widget);
    }
  }

  void flushPendingRemovals(GtkFragmentHostInstance& inst, bool emitDestroyed) {
    if (inst.pendingRemoval.empty()) return;
    auto stale = std::move(inst.pendingRemoval);
    inst.pendingRemoval.clear();
    for (const auto& entry : stale) {
      bool stillInStack = std::any_of(
        inst.stack.begin(), inst.stack.end(),
        [&](const GtkPageEntry& e) { return e.key == entry.key; }
      );
      if (!stillInStack) {
        removePageWidget(inst, entry);
        if (emitDestroyed) emitDestroyedEvent(inst, entry);
      }
    }
  }

  void showTopPage(GtkFragmentHostInstance& inst, const std::string& transition) {
    if (!inst.stackWidget || inst.stack.empty()) return;
    guint durationMs = 240;
    GtkStackTransitionType tt = resolveTransitionType(transition, durationMs);
    gtk_stack_set_transition_duration(GTK_STACK(inst.stackWidget), durationMs);
    gtk_stack_set_transition_type(GTK_STACK(inst.stackWidget), tt);
    gtk_stack_set_visible_child_full(GTK_STACK(inst.stackWidget), inst.stack.back().key.c_str(), tt);
  }

  void emitActiveChanged(const GtkFragmentHostInstance& inst) {
    if (!eventCallback_ || inst.stack.empty()) return;
    const auto& top = inst.stack.back();
    size_t backStackCount = inst.stack.size() > 1 ? inst.stack.size() - 1 : 0;
    std::ostringstream oss;
    oss << "{\"key\":\"" << gtk_detail::escapeJson(top.key) << "\",\"nodeId\":"
        << top.contentNodeId << ",\"backStackCount\":" << backStackCount << "}";
    eventCallback_(inst.nodeId, "activeChanged", oss.str());
  }

  void emitPopped(const GtkFragmentHostInstance& inst, const GtkPageEntry& poppedTop) {
    if (!eventCallback_) return;
    size_t backStackCount = inst.stack.size() > 1 ? inst.stack.size() - 1 : 0;
    std::ostringstream oss;
    oss << "{\"key\":\"" << gtk_detail::escapeJson(poppedTop.key) << "\",\"nodeId\":"
        << poppedTop.contentNodeId << ",\"remainingKeys\":[";
    for (size_t i = 0; i < inst.stack.size(); ++i) {
      if (i > 0) oss << ',';
      oss << '"' << gtk_detail::escapeJson(inst.stack[i].key) << '"';
    }
    oss << "],\"backStackCount\":" << backStackCount << "}";
    eventCallback_(inst.nodeId, "popped", oss.str());
  }

  void emitDestroyedEvent(const GtkFragmentHostInstance& inst, const GtkPageEntry& entry) {
    if (!eventCallback_) return;
    std::ostringstream oss;
    oss << "{\"key\":\"" << gtk_detail::escapeJson(entry.key) << "\",\"nodeId\":"
        << entry.contentNodeId << "}";
    eventCallback_(inst.nodeId, "destroyed", oss.str());
  }

  void executeCommand(GtkFragmentHostInstance& inst, const gtk_detail::JsonValue& cmd) {
    std::string op = cmd.getString("op");
    std::string transition = cmd.getString("transition", "slide");

    auto readNodeId = [](const gtk_detail::JsonValue& obj) -> uint32_t {
      int64_t nid = obj.getInt("nodeId", 0);
      if (nid <= 0) nid = obj.getInt("contentNodeId", 0);
      return nid > 0 ? static_cast<uint32_t>(nid) : 0u;
    };

    if (op == "setRoot") {
      std::string key = cmd.getString("key");
      if (key.empty()) return;
      ++inst.transitionGeneration;
      flushPendingRemovals(inst, true);
      auto dropped = std::move(inst.stack);
      inst.stack.clear();
      for (const auto& d : dropped) { removePageWidget(inst, d); emitDestroyedEvent(inst, d); }
      GtkPageEntry page = createPageEntry(key, readNodeId(cmd));
      attachPageWidget(inst, page);
      inst.stack.push_back(std::move(page));
      showTopPage(inst, "none");
      emitActiveChanged(inst);
      return;
    }

    if (op == "push") {
      std::string key = cmd.getString("key");
      if (key.empty()) return;
      ++inst.transitionGeneration;
      flushPendingRemovals(inst, true);
      bool hadPrev = !inst.stack.empty();
      GtkPageEntry page = createPageEntry(key, readNodeId(cmd));
      attachPageWidget(inst, page);
      inst.stack.push_back(std::move(page));
      showTopPage(inst, hadPrev ? transition : "none");
      emitActiveChanged(inst);
      return;
    }

    if (op == "pop" || op == "popToRoot") {
      if (inst.stack.size() <= 1) return;
      size_t maxPop = inst.stack.size() - 1;
      size_t steps = (op == "popToRoot")
        ? maxPop
        : std::clamp(static_cast<size_t>(std::max<int64_t>(1, cmd.getInt("count", 1))), size_t{ 1 }, maxPop);
      ++inst.transitionGeneration;
      flushPendingRemovals(inst, true);

      GtkPageEntry poppedTop = std::move(inst.stack.back());
      inst.stack.pop_back();
      for (size_t i = 1; i < steps && inst.stack.size() > 1; ++i) {
        GtkPageEntry skipped = std::move(inst.stack.back());
        inst.stack.pop_back();
        removePageWidget(inst, skipped);
        emitDestroyedEvent(inst, skipped);
      }

      showTopPage(inst, transition);
      emitPopped(inst, poppedTop);
      emitActiveChanged(inst);

      if (transition == "none" || !gtk_stack_get_transition_running(GTK_STACK(inst.stackWidget))) {
        removePageWidget(inst, poppedTop);
        emitDestroyedEvent(inst, poppedTop);
      } else {
        inst.pendingRemoval.push_back(std::move(poppedTop));
      }
      return;
    }

    if (op == "replace") {
      std::string key = cmd.getString("key");
      if (key.empty()) return;
      std::string replTrans = cmd.getString("transition", "fade");
      ++inst.transitionGeneration;
      flushPendingRemovals(inst, true);

      GtkPageEntry prev{};
      bool hadPrev = false;
      if (!inst.stack.empty()) {
        prev = std::move(inst.stack.back());
        inst.stack.pop_back();
        hadPrev = true;
      }
      GtkPageEntry page = createPageEntry(key, readNodeId(cmd));
      attachPageWidget(inst, page);
      inst.stack.push_back(std::move(page));
      showTopPage(inst, replTrans);
      emitActiveChanged(inst);

      if (hadPrev) {
        if (replTrans == "none" || !gtk_stack_get_transition_running(GTK_STACK(inst.stackWidget))) {
          removePageWidget(inst, prev);
          emitDestroyedEvent(inst, prev);
        } else {
          inst.pendingRemoval.push_back(std::move(prev));
        }
      }
      return;
    }

    if (op == "setStack") {
      const gtk_detail::JsonValue* arr = cmd.get("entries");
      if (!arr || arr->type != gtk_detail::JsonValue::Type::Array) arr = cmd.get("stack");
      if (!arr || arr->type != gtk_detail::JsonValue::Type::Array) return;

      ++inst.transitionGeneration;
      flushPendingRemovals(inst, true);
      auto dropped = std::move(inst.stack);
      inst.stack.clear();
      for (const auto& d : dropped) { removePageWidget(inst, d); emitDestroyedEvent(inst, d); }

      for (const auto& item : arr->arrVal) {
        if (item.type != gtk_detail::JsonValue::Type::Object) continue;
        std::string key = item.getString("key");
        if (key.empty()) continue;
        GtkPageEntry page = createPageEntry(key, readNodeId(item));
        attachPageWidget(inst, page);
        inst.stack.push_back(std::move(page));
      }
      showTopPage(inst, cmd.getString("transition", "none"));
      emitActiveChanged(inst);
      return;
    }

    if (op == "clearHistory") {
      bool keepActive = cmd.getBool("keepActive", true);
      ++inst.transitionGeneration;
      flushPendingRemovals(inst, true);
      if (keepActive && !inst.stack.empty()) {
        GtkPageEntry active = std::move(inst.stack.back());
        inst.stack.pop_back();
        for (const auto& old : inst.stack) { removePageWidget(inst, old); emitDestroyedEvent(inst, old); }
        inst.stack.clear();
        inst.stack.push_back(std::move(active));
        emitActiveChanged(inst);
      } else {
        auto all = std::move(inst.stack);
        inst.stack.clear();
        for (const auto& old : all) { removePageWidget(inst, old); emitDestroyedEvent(inst, old); }
      }
    }
  }

  void applyTheme(GtkFragmentHostInstance& inst) {
    if (!inst.hasCustomBg) return;
    GdkDisplay* display = gdk_display_get_default();
    if (!display) return;
    if (!inst.cssProvider) {
      inst.cssProvider = gtk_css_provider_new();
      gtk_style_context_add_provider_for_display(
        display, GTK_STYLE_PROVIDER(inst.cssProvider), GTK_STYLE_PROVIDER_PRIORITY_APPLICATION
      );
    }
    std::ostringstream css;
    css << "stack." << inst.cssClass << " { background-color: "
        << gtk_detail::argbToCssRgba(inst.customBgArgb) << "; }\n";
    gtk_detail::loadCssString(inst.cssProvider, css.str());
  }

  ns::desktop::NsDesktopEngine* engine_ = nullptr;
  ns::desktop::NsPluginValueEventFn eventCallback_;
  std::unordered_map<uint32_t, std::unique_ptr<GtkFragmentHostInstance>> instances_;
};

} // namespace ns::navigation

using ns::navigation::NsGtk4ActionBarPlugin;
using ns::navigation::NsGtk4FragmentHostPlugin;

NS_REGISTER_WIDGET_PLUGIN("ns/ActionBar", NsGtk4ActionBarPlugin)
NS_REGISTER_WIDGET_PLUGIN("ns/FragmentHost", NsGtk4FragmentHostPlugin)
