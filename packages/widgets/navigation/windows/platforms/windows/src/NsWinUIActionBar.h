#pragma once

#include "NsDesktopEngine.h"
#include "NsPlatformBackend.h"
#include "NsWinUINavigationJson.h"

#include <algorithm>
#include <cstdint>
#include <memory>
#include <string>
#include <unordered_map>
#include <utility>
#include <vector>

namespace ns::navigation {

/**
 * Real WinUI 3 (`Grid` + `CommandBar`) native widget plugin for `"ns/ActionBar"`.
 * Emits `"backTap"` and `"actionTap"` value events back to the desktop engine.
 */
class NsWinUIActionBarPlugin final : public ns::desktop::NsDesktopWidgetPlugin {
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

  NsWinUIActionBarPlugin() = default;
  ~NsWinUIActionBarPlugin() override = default;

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
    namespace mux = winrt::Microsoft::UI::Xaml;
    namespace muxc = winrt::Microsoft::UI::Xaml::Controls;
    namespace muxm = winrt::Microsoft::UI::Xaml::Media;
    try {
      muxc::Grid root;
      root.Height(56.0);
      root.Padding({ 8.0, 4.0, 8.0, 4.0 });

      muxc::ColumnDefinition colBack;
      colBack.Width(mux::GridLengthHelper::Auto());
      muxc::ColumnDefinition colTitle;
      colTitle.Width({ 1.0, mux::GridUnitType::Star });
      muxc::ColumnDefinition colActions;
      colActions.Width(mux::GridLengthHelper::Auto());
      root.ColumnDefinitions().Append(colBack);
      root.ColumnDefinitions().Append(colTitle);
      root.ColumnDefinitions().Append(colActions);

      muxc::Button backBtn;
      backBtn.Content(winrt::box_value(L"\u2190"));
      backBtn.FontSize(18.0);
      backBtn.MinWidth(40.0);
      backBtn.MinHeight(40.0);
      backBtn.Margin({ 0.0, 0.0, 8.0, 0.0 });
      backBtn.Background(muxm::SolidColorBrush({ 0, 0, 0, 0 }));
      backBtn.BorderThickness({ 0.0, 0.0, 0.0, 0.0 });
      backBtn.Visibility(mux::Visibility::Collapsed);
      muxc::Grid::SetColumn(backBtn, 0);
      root.Children().Append(backBtn);

      muxc::StackPanel titlePanel;
      titlePanel.Orientation(muxc::Orientation::Vertical);
      titlePanel.VerticalAlignment(mux::VerticalAlignment::Center);
      titlePanel.Spacing(1.0);

      muxc::TextBlock titleTb;
      titleTb.FontSize(17.0);
      titleTb.FontWeight(winrt::Windows::UI::Text::FontWeight{ 600 });
      titleTb.TextTrimming(mux::TextTrimming::CharacterEllipsis);
      titlePanel.Children().Append(titleTb);

      muxc::TextBlock subtitleTb;
      subtitleTb.FontSize(12.0);
      subtitleTb.Visibility(mux::Visibility::Collapsed);
      subtitleTb.TextTrimming(mux::TextTrimming::CharacterEllipsis);
      titlePanel.Children().Append(subtitleTb);

      muxc::Grid::SetColumn(titlePanel, 1);
      root.Children().Append(titlePanel);

      muxc::CommandBar cmdBar;
      cmdBar.DefaultLabelPosition(muxc::CommandBarDefaultLabelPosition::Right);
      cmdBar.Background(muxm::SolidColorBrush({ 0, 0, 0, 0 }));
      cmdBar.VerticalAlignment(mux::VerticalAlignment::Center);
      cmdBar.OverflowButtonVisibility(muxc::CommandBarOverflowButtonVisibility::Auto);
      muxc::Grid::SetColumn(cmdBar, 2);
      root.Children().Append(cmdBar);

      auto inst = std::make_unique<Instance>();
      inst->nodeId = nodeId;
      inst->rootGrid = root;
      inst->backButton = backBtn;
      inst->titlePanel = titlePanel;
      inst->titleBlock = titleTb;
      inst->subtitleBlock = subtitleTb;
      inst->commandBar = cmdBar;
      inst->darkMode = engine_ ? engine_->isDarkMode() : true;

      inst->backClickToken = backBtn.Click(
        [this, nodeId](winrt::Windows::Foundation::IInspectable const&, mux::RoutedEventArgs const&) {
          if (eventCallback_) eventCallback_(nodeId, "backTap", "back");
        }
      );

      applyColors(*inst);
      void* abiPtr = winrt::get_abi(inst->rootGrid);
      instances_[nodeId] = std::move(inst);
      return reinterpret_cast<ns::desktop::NsNativeViewHandle>(abiPtr);
    } catch (...) {
      return 0;
    }
  }

  void destroyView(uint32_t nodeId, ns::desktop::NsNativeViewHandle /*handle*/) override {
    auto it = instances_.find(nodeId);
    if (it == instances_.end()) return;
    try {
      auto& inst = *it->second;
      if (inst.backButton && inst.backClickToken.value) {
        inst.backButton.Click(inst.backClickToken);
      }
      clearActions(inst);
      inst.rootGrid = nullptr;
    } catch (...) {}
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
    namespace mux = winrt::Microsoft::UI::Xaml;
    auto it = instances_.find(nodeId);
    if (it == instances_.end() || !it->second->rootGrid) return;
    auto& inst = *it->second;

    try {
      switch (propId) {
        case AB_PROP_TITLE: {
          std::string s = (slabData && slabLen > 0)
            ? std::string(reinterpret_cast<const char*>(slabData), slabLen)
            : std::string();
          inst.titleBlock.Text(winui_detail::utf8ToHstring(s));
          break;
        }
        case AB_PROP_SUBTITLE: {
          std::string s = (slabData && slabLen > 0)
            ? std::string(reinterpret_cast<const char*>(slabData), slabLen)
            : std::string();
          inst.subtitleBlock.Text(winui_detail::utf8ToHstring(s));
          inst.subtitleBlock.Visibility(s.empty() ? mux::Visibility::Collapsed : mux::Visibility::Visible);
          break;
        }
        case AB_PROP_BACKGROUND_COLOR:
        case AB_PROP_BG_COLOR_ALIAS: {
          inst.customBgArgb = arg0;
          inst.hasCustomBg = true;
          applyColors(inst);
          break;
        }
        case AB_PROP_TINT_COLOR:
        case AB_PROP_FG_COLOR_ALIAS: {
          inst.customFgArgb = arg0;
          inst.hasCustomFg = true;
          applyColors(inst);
          break;
        }
        case AB_PROP_SHOW_BACK_BUTTON:
        case AB_PROP_SHOW_BACK_ALIAS: {
          inst.showBack = (arg0 != 0u);
          inst.backButton.Visibility(inst.showBack ? mux::Visibility::Visible : mux::Visibility::Collapsed);
          break;
        }
        case AB_PROP_ACTIONS_JSON:
          rebuildActions(inst, slabData, slabLen);
          break;
        default:
          break;
      }
    } catch (...) {}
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
    applyColors(*it->second);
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
      if (inst.actions[idx].enabled) {
        eventCallback_(nodeId, "actionTap", inst.actions[idx].id);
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
  struct ActionItemRecord {
    std::string id;
    std::string title;
    bool enabled = true;
    std::string showAsAction = "always";
    winrt::Microsoft::UI::Xaml::Controls::AppBarButton button{ nullptr };
    winrt::event_token clickToken{};
  };

  struct Instance {
    uint32_t nodeId = 0;
    winrt::Microsoft::UI::Xaml::Controls::Grid rootGrid{ nullptr };
    winrt::Microsoft::UI::Xaml::Controls::Button backButton{ nullptr };
    winrt::Microsoft::UI::Xaml::Controls::StackPanel titlePanel{ nullptr };
    winrt::Microsoft::UI::Xaml::Controls::TextBlock titleBlock{ nullptr };
    winrt::Microsoft::UI::Xaml::Controls::TextBlock subtitleBlock{ nullptr };
    winrt::Microsoft::UI::Xaml::Controls::CommandBar commandBar{ nullptr };
    winrt::event_token backClickToken{};
    std::vector<ActionItemRecord> actions;
    bool showBack = false;
    bool darkMode = true;
    bool hasCustomBg = false;
    bool hasCustomFg = false;
    uint32_t customBgArgb = 0xFF1E293Bu;
    uint32_t customFgArgb = 0xFFFFFFFFu;
    float lastWidthDip = 360.0f;
  };

  winrt::Windows::UI::Color effectiveFg(const Instance& inst) const {
    if (inst.hasCustomFg) return winui_detail::argbToWinColor(inst.customFgArgb);
    return inst.darkMode
      ? winrt::Windows::UI::Color{ 255, 248, 250, 252 }
      : winrt::Windows::UI::Color{ 255, 15, 23, 42 };
  }

  void applyColors(Instance& inst) {
    namespace mux = winrt::Microsoft::UI::Xaml;
    namespace muxm = winrt::Microsoft::UI::Xaml::Media;
    if (!inst.rootGrid) return;
    try {
      inst.rootGrid.RequestedTheme(inst.darkMode ? mux::ElementTheme::Dark : mux::ElementTheme::Light);
      auto bg = inst.hasCustomBg
        ? winui_detail::argbToWinColor(inst.customBgArgb)
        : (inst.darkMode
            ? winrt::Windows::UI::Color{ 255, 30, 41, 59 }
            : winrt::Windows::UI::Color{ 255, 241, 245, 249 });
      auto fg = effectiveFg(inst);
      inst.rootGrid.Background(muxm::SolidColorBrush(bg));
      inst.titleBlock.Foreground(muxm::SolidColorBrush(fg));
      inst.subtitleBlock.Foreground(muxm::SolidColorBrush(winui_detail::withAlphaFactor(fg, 0.78f)));
      inst.backButton.Foreground(muxm::SolidColorBrush(fg));
      for (auto& act : inst.actions) {
        if (act.button) {
          act.button.Foreground(
            muxm::SolidColorBrush(act.enabled ? fg : winui_detail::withAlphaFactor(fg, 0.45f))
          );
        }
      }
    } catch (...) {}
  }

  void clearActions(Instance& inst) {
    for (auto& act : inst.actions) {
      if (act.button && act.clickToken.value) act.button.Click(act.clickToken);
    }
    inst.actions.clear();
    if (inst.commandBar) {
      inst.commandBar.PrimaryCommands().Clear();
      inst.commandBar.SecondaryCommands().Clear();
    }
  }

  void rebuildActions(Instance& inst, const uint8_t* slabData, uint32_t slabLen) {
    namespace mux = winrt::Microsoft::UI::Xaml;
    namespace muxc = winrt::Microsoft::UI::Xaml::Controls;
    namespace muxm = winrt::Microsoft::UI::Xaml::Media;
    clearActions(inst);
    if (!slabData || slabLen == 0 || !inst.commandBar) return;

    winui_detail::JsonValue arr;
    winui_detail::MiniJsonParser parser(reinterpret_cast<const char*>(slabData), slabLen);
    if (!parser.parse(arr) || arr.type != winui_detail::JsonValue::Type::Array) return;

    auto fg = effectiveFg(inst);
    for (size_t i = 0; i < arr.arrVal.size(); ++i) {
      const auto& obj = arr.arrVal[i];
      if (obj.type != winui_detail::JsonValue::Type::Object) continue;
      ActionItemRecord rec{};
      rec.id = obj.getString("id");
      if (rec.id.empty()) rec.id = "action-" + std::to_string(i);
      rec.title = obj.getString("title", rec.id);
      rec.enabled = obj.getBool("enabled", true);
      rec.showAsAction = obj.getString("showAsAction", "always");

      muxc::AppBarButton btn;
      btn.Label(winui_detail::utf8ToHstring(rec.title));
      btn.IsEnabled(rec.enabled);
      btn.Foreground(
        muxm::SolidColorBrush(rec.enabled ? fg : winui_detail::withAlphaFactor(fg, 0.45f))
      );
      std::string capturedId = rec.id;
      uint32_t capturedNodeId = inst.nodeId;
      rec.clickToken = btn.Click(
        [this, capturedNodeId, capturedId](
          winrt::Windows::Foundation::IInspectable const&,
          mux::RoutedEventArgs const&
        ) {
          if (eventCallback_) eventCallback_(capturedNodeId, "actionTap", capturedId);
        }
      );
      if (rec.showAsAction == "never") {
        inst.commandBar.SecondaryCommands().Append(btn);
      } else {
        inst.commandBar.PrimaryCommands().Append(btn);
      }
      rec.button = btn;
      inst.actions.push_back(std::move(rec));
    }
  }

  ns::desktop::NsDesktopEngine* engine_ = nullptr;
  ns::desktop::NsPluginValueEventFn eventCallback_;
  std::unordered_map<uint32_t, std::unique_ptr<Instance>> instances_;
};

} // namespace ns::navigation
