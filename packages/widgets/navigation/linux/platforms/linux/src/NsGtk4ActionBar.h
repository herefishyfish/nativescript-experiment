#pragma once

#include "NsDesktopEngine.h"
#include "NsGtk4NavigationJson.h"
#include "NsPlatformBackend.h"

#include <algorithm>
#include <cmath>
#include <cstdint>
#include <memory>
#include <sstream>
#include <string>
#include <unordered_map>
#include <utility>
#include <vector>

namespace ns::navigation {

/**
 * Real GTK4 (`GtkHeaderBar`) native widget plugin for `"ns/ActionBar"`.
 * Emits `"backTap"` and `"actionTap"` value events back to the desktop engine.
 */
class NsGtk4ActionBarPlugin final : public ns::desktop::NsDesktopWidgetPlugin {
public:
  enum PropId : uint16_t {
    AB_PROP_TITLE = 1,
    AB_PROP_SUBTITLE = 2,
    AB_PROP_BACKGROUND_COLOR = 3,
    AB_PROP_TINT_COLOR = 4,
    AB_PROP_SHOW_BACK_BUTTON = 5,
    AB_PROP_ACTIONS_JSON = 6,
    AB_PROP_ELEVATION = 7,
    AB_PROP_SHOW_BACK_ALIAS = 8,
    AB_PROP_BG_COLOR_ALIAS = 9,
    AB_PROP_FG_COLOR_ALIAS = 10,
  };

  NsGtk4ActionBarPlugin() = default;
  ~NsGtk4ActionBarPlugin() override = default;

  std::string qualifiedName() const override { return "ns/ActionBar"; }

  std::vector<std::string> propNames() const override {
    return {
      "title",
      "subtitle",
      "backgroundColor",
      "tintColor",
      "showBackButton",
      "actionsJson",
      "elevation",
      "showBack",
      "bgColor",
      "fgColor",
    };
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
    GtkWidget* header = gtk_header_bar_new();
    if (!header) return 0;
    gtk_header_bar_set_show_title_buttons(GTK_HEADER_BAR(header), FALSE);

    GtkWidget* backBtn = gtk_button_new_from_icon_name("go-previous-symbolic");
    gtk_widget_set_visible(backBtn, FALSE);
    gtk_widget_add_css_class(backBtn, "flat");
    gtk_header_bar_pack_start(GTK_HEADER_BAR(header), backBtn);

    GtkWidget* titleBox = gtk_box_new(GTK_ORIENTATION_VERTICAL, 1);
    gtk_widget_set_valign(titleBox, GTK_ALIGN_CENTER);

    GtkWidget* titleLbl = gtk_label_new("");
    gtk_label_set_ellipsize(GTK_LABEL(titleLbl), PANGO_ELLIPSIZE_END);
    gtk_widget_add_css_class(titleLbl, "title");
    gtk_box_append(GTK_BOX(titleBox), titleLbl);

    GtkWidget* subtitleLbl = gtk_label_new("");
    gtk_label_set_ellipsize(GTK_LABEL(subtitleLbl), PANGO_ELLIPSIZE_END);
    gtk_widget_add_css_class(subtitleLbl, "subtitle");
    gtk_widget_set_visible(subtitleLbl, FALSE);
    gtk_box_append(GTK_BOX(titleBox), subtitleLbl);

    gtk_header_bar_set_title_widget(GTK_HEADER_BAR(header), titleBox);

    auto inst = std::make_unique<Instance>();
    inst->owner = this;
    inst->nodeId = nodeId;
    inst->headerBar = header;
    inst->backButton = backBtn;
    inst->titleBox = titleBox;
    inst->titleLabel = titleLbl;
    inst->subtitleLabel = subtitleLbl;
    inst->darkMode = engine_ ? engine_->isDarkMode() : true;
    inst->cssClass = "ns-ab-" + std::to_string(nodeId);

    gtk_widget_add_css_class(header, inst->cssClass.c_str());
    g_signal_connect(backBtn, "clicked", G_CALLBACK(staticBackClickedCb), inst.get());

    applyTheme(*inst);
    instances_[nodeId] = std::move(inst);
    return reinterpret_cast<ns::desktop::NsNativeViewHandle>(header);
  }

  void destroyView(uint32_t nodeId, ns::desktop::NsNativeViewHandle /*handle*/) override {
    auto it = instances_.find(nodeId);
    if (it == instances_.end()) return;
    auto& inst = *it->second;

    if (inst.backButton) g_signal_handlers_disconnect_by_data(inst.backButton, &inst);
    clearActions(inst);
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

    switch (propId) {
      case AB_PROP_TITLE: {
        std::string s = (slabData && slabLen > 0)
          ? std::string(reinterpret_cast<const char*>(slabData), slabLen)
          : std::string();
        if (inst.titleLabel) gtk_label_set_text(GTK_LABEL(inst.titleLabel), s.c_str());
        break;
      }
      case AB_PROP_SUBTITLE: {
        std::string s = (slabData && slabLen > 0)
          ? std::string(reinterpret_cast<const char*>(slabData), slabLen)
          : std::string();
        if (inst.subtitleLabel) {
          gtk_label_set_text(GTK_LABEL(inst.subtitleLabel), s.c_str());
          gtk_widget_set_visible(inst.subtitleLabel, s.empty() ? FALSE : TRUE);
        }
        break;
      }
      case AB_PROP_BACKGROUND_COLOR:
      case AB_PROP_BG_COLOR_ALIAS:
        inst.customBgArgb = arg0;
        inst.hasCustomBg = true;
        applyTheme(inst);
        break;
      case AB_PROP_TINT_COLOR:
      case AB_PROP_FG_COLOR_ALIAS:
        inst.customFgArgb = arg0;
        inst.hasCustomFg = true;
        applyTheme(inst);
        break;
      case AB_PROP_SHOW_BACK_BUTTON:
      case AB_PROP_SHOW_BACK_ALIAS:
        inst.showBack = (arg0 != 0u);
        if (inst.backButton) gtk_widget_set_visible(inst.backButton, inst.showBack ? TRUE : FALSE);
        break;
      case AB_PROP_ACTIONS_JSON:
        rebuildActions(inst, slabData, slabLen);
        break;
      case AB_PROP_ELEVATION: {
        float ev = gtk_detail::bitsToFloat(arg0);
        inst.elevation = (std::isfinite(ev) && ev >= 0.0f) ? ev : 0.0f;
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
    if (it != instances_.end()) it->second->lastWidthDip = std::max(1.0f, widthDip);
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
    float /*localY*/
  ) override {
    auto it = instances_.find(nodeId);
    if (it == instances_.end() || !eventCallback_) return false;
    const auto& inst = *it->second;
    if (inst.showBack && localX <= 48.0f) {
      eventCallback_(nodeId, "backTap", "back");
      return true;
    }
    if (!inst.actions.empty() && localX >= inst.lastWidthDip - 160.0f) {
      size_t idx = std::min(
        inst.actions.size() - 1,
        static_cast<size_t>(std::max(0.0f, (localX - (inst.lastWidthDip - 160.0f)) / 64.0f))
      );
      if (inst.actions[idx]->enabled) {
        eventCallback_(nodeId, "actionTap", inst.actions[idx]->id);
        return true;
      }
    }
    return false;
  }

  ns_measure_size_t measure(
    uint32_t /*nodeId*/,
    ns::desktop::NsNativeViewHandle /*handle*/,
    float knownW,
    float knownH,
    float availW,
    float /*availH*/
  ) override {
    return {
      knownW >= 0.0f ? knownW : (availW > 0.0f ? availW : 360.0f),
      knownH >= 0.0f ? knownH : 56.0f,
    };
  }

private:
  struct ActionButtonRecord {
    NsGtk4ActionBarPlugin* owner = nullptr;
    uint32_t nodeId = 0;
    std::string id;
    bool enabled = true;
    GtkWidget* button = nullptr;
  };

  struct Instance {
    NsGtk4ActionBarPlugin* owner = nullptr;
    uint32_t nodeId = 0;
    GtkWidget* headerBar = nullptr;
    GtkWidget* backButton = nullptr;
    GtkWidget* titleBox = nullptr;
    GtkWidget* titleLabel = nullptr;
    GtkWidget* subtitleLabel = nullptr;
    GtkCssProvider* cssProvider = nullptr;
    std::string cssClass;
    std::vector<std::unique_ptr<ActionButtonRecord>> actions;
    bool showBack = false;
    bool darkMode = true;
    bool hasCustomBg = false;
    bool hasCustomFg = false;
    uint32_t customBgArgb = 0xFF1E293Bu;
    uint32_t customFgArgb = 0xFFFFFFFFu;
    float elevation = 4.0f;
    float lastWidthDip = 360.0f;
  };

  static void staticBackClickedCb(GtkButton* /*button*/, gpointer userData) {
    auto* inst = static_cast<Instance*>(userData);
    if (!inst || !inst->owner || !inst->owner->eventCallback_) return;
    inst->owner->eventCallback_(inst->nodeId, "backTap", "back");
  }

  static void staticActionClickedCb(GtkButton* /*button*/, gpointer userData) {
    auto* rec = static_cast<ActionButtonRecord*>(userData);
    if (!rec || !rec->owner || !rec->owner->eventCallback_ || !rec->enabled) return;
    rec->owner->eventCallback_(rec->nodeId, "actionTap", rec->id);
  }

  void clearActions(Instance& inst) {
    for (auto& rec : inst.actions) {
      if (rec->button) {
        g_signal_handlers_disconnect_by_data(rec->button, rec.get());
        if (inst.headerBar && gtk_widget_get_parent(rec->button) == inst.headerBar) {
          gtk_header_bar_remove(GTK_HEADER_BAR(inst.headerBar), rec->button);
        }
        rec->button = nullptr;
      }
    }
    inst.actions.clear();
  }

  void rebuildActions(Instance& inst, const uint8_t* slabData, uint32_t slabLen) {
    clearActions(inst);
    if (!slabData || slabLen == 0 || !inst.headerBar) return;

    gtk_detail::JsonValue arr;
    gtk_detail::MiniJsonParser parser(reinterpret_cast<const char*>(slabData), slabLen);
    if (!parser.parse(arr) || arr.type != gtk_detail::JsonValue::Type::Array) return;

    for (size_t i = 0; i < arr.arrVal.size(); ++i) {
      const auto& obj = arr.arrVal[i];
      if (obj.type != gtk_detail::JsonValue::Type::Object) continue;
      auto rec = std::make_unique<ActionButtonRecord>();
      rec->owner = this;
      rec->nodeId = inst.nodeId;
      rec->id = obj.getString("id");
      if (rec->id.empty()) rec->id = "action-" + std::to_string(i);
      std::string title = obj.getString("title", rec->id);
      rec->enabled = obj.getBool("enabled", true);

      GtkWidget* btn = gtk_button_new_with_label(title.c_str());
      gtk_widget_add_css_class(btn, "flat");
      gtk_widget_set_sensitive(btn, rec->enabled ? TRUE : FALSE);
      g_signal_connect(btn, "clicked", G_CALLBACK(staticActionClickedCb), rec.get());
      gtk_header_bar_pack_end(GTK_HEADER_BAR(inst.headerBar), btn);

      rec->button = btn;
      inst.actions.push_back(std::move(rec));
    }
  }

  void applyTheme(Instance& inst) {
    GdkDisplay* display = gdk_display_get_default();
    if (!display) return;
    if (!inst.cssProvider) {
      inst.cssProvider = gtk_css_provider_new();
      gtk_style_context_add_provider_for_display(
        display, GTK_STYLE_PROVIDER(inst.cssProvider), GTK_STYLE_PROVIDER_PRIORITY_APPLICATION
      );
    }
    std::string bg = inst.hasCustomBg
      ? gtk_detail::argbToCssRgba(inst.customBgArgb)
      : (inst.darkMode ? "rgba(30,41,59,1.0)" : "rgba(241,245,249,1.0)");
    std::string fg = inst.hasCustomFg
      ? gtk_detail::argbToCssRgba(inst.customFgArgb)
      : (inst.darkMode ? "rgba(248,250,252,1.0)" : "rgba(15,23,42,1.0)");
    std::string subFg = inst.hasCustomFg
      ? gtk_detail::argbToCssRgba(inst.customFgArgb, 0.78f)
      : (inst.darkMode ? "rgba(203,213,225,0.85)" : "rgba(71,85,105,0.85)");

    std::ostringstream css;
    css << "headerbar." << inst.cssClass
        << " { background-color: " << bg << "; background-image: none; color: " << fg
        << "; min-height: 52px; border-bottom: 1px solid rgba(148,163,184,0.2);";
    if (inst.elevation > 0.0f) {
      css << " box-shadow: 0 2px " << static_cast<int>(std::lround(inst.elevation * 2.0f))
          << "px rgba(0,0,0,0.22);";
    }
    css << " }\nheaderbar." << inst.cssClass << " label.title { color: " << fg
        << "; font-weight: 600; font-size: 16px; }\nheaderbar." << inst.cssClass
        << " label.subtitle { color: " << subFg << "; font-size: 12px; }\nheaderbar."
        << inst.cssClass << " button { color: " << fg << "; }\n";
    gtk_detail::loadCssString(inst.cssProvider, css.str());
  }

  ns::desktop::NsDesktopEngine* engine_ = nullptr;
  ns::desktop::NsPluginValueEventFn eventCallback_;
  std::unordered_map<uint32_t, std::unique_ptr<Instance>> instances_;
};

} // namespace ns::navigation
