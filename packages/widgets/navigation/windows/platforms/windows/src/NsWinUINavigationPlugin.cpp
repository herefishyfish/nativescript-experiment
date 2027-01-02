#include "NsDesktopEngine.h"
#include "NsPlatformBackend.h"
#include "NsWinUIActionBar.h"
#include "NsWinUINavigationJson.h"

#include <algorithm>
#include <chrono>
#include <cstdint>
#include <memory>
#include <sstream>
#include <string>
#include <unordered_map>
#include <utility>
#include <vector>

namespace ns::navigation {

namespace {

namespace mux = winrt::Microsoft::UI::Xaml;
namespace muxc = winrt::Microsoft::UI::Xaml::Controls;
namespace muxm = winrt::Microsoft::UI::Xaml::Media;
namespace muxma = winrt::Microsoft::UI::Xaml::Media::Animation;

enum FragmentHostPropId : uint16_t {
  FH_PROP_COMMAND_JSON = 1,
  FH_PROP_BACKGROUND_COLOR = 2,
  FH_PROP_BG_COLOR_ALIAS = 3,
};

void detachUIElementFromParent(mux::UIElement const& elem) {
  if (!elem) return;
  try {
    auto parent = muxm::VisualTreeHelper::GetParent(elem);
    if (!parent) return;
    if (auto panel = parent.try_as<muxc::Panel>()) {
      uint32_t idx = 0;
      if (panel.Children().IndexOf(elem, idx)) panel.Children().RemoveAt(idx);
    } else if (auto border = parent.try_as<muxc::Border>()) {
      border.Child(nullptr);
    } else if (auto cc = parent.try_as<muxc::ContentControl>()) {
      cc.Content(nullptr);
    }
  } catch (...) {}
}

struct WinUIPageEntry {
  std::string key;
  uint32_t contentNodeId = 0;
  mux::UIElement element{ nullptr };
  bool managedPlaceholder = false;
};

struct WinUIAnimatingOutPage {
  WinUIPageEntry entry;
  muxma::Storyboard storyboard{ nullptr };
  winrt::event_token completedToken{};
};

struct WinUIFragmentHostInstance {
  uint32_t nodeId = 0;
  muxc::Grid hostGrid{ nullptr };
  std::vector<WinUIPageEntry> stack;
  std::vector<WinUIAnimatingOutPage> animatingOut;
  muxma::Storyboard activeEnterStoryboard{ nullptr };
  winrt::event_token activeEnterToken{};
  uint64_t transitionGeneration = 0;
  bool darkMode = true;
  bool hasCustomBg = false;
  uint32_t customBgArgb = 0u;
  float widthDip = 360.0f;
  float heightDip = 640.0f;
};

} // namespace

/**
 * Real WinUI 3 (`Grid` page stack + generation-guarded `Storyboard` slide/fade/none
 * transitions) native widget plugin for `"ns/FragmentHost"`.
 * Supports `setRoot`, `push`, `pop`, `replace`, `popToRoot`, `setStack`, `clearHistory`,
 * emitting `"activeChanged"`, `"popped"`, and `"destroyed"`.
 */
class NsWinUIFragmentHostPlugin final : public ns::desktop::NsDesktopWidgetPlugin {
public:
  NsWinUIFragmentHostPlugin() = default;
  ~NsWinUIFragmentHostPlugin() override = default;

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
    try {
      muxc::Grid grid;
      grid.HorizontalAlignment(mux::HorizontalAlignment::Stretch);
      grid.VerticalAlignment(mux::VerticalAlignment::Stretch);

      auto inst = std::make_unique<WinUIFragmentHostInstance>();
      inst->nodeId = nodeId;
      inst->hostGrid = grid;
      inst->darkMode = engine_ ? engine_->isDarkMode() : true;
      applyTheme(*inst);

      void* abiPtr = winrt::get_abi(inst->hostGrid);
      instances_[nodeId] = std::move(inst);
      return reinterpret_cast<ns::desktop::NsNativeViewHandle>(abiPtr);
    } catch (...) {
      return 0;
    }
  }

  void destroyView(uint32_t nodeId, ns::desktop::NsNativeViewHandle /*handle*/) override {
    auto it = instances_.find(nodeId);
    if (it == instances_.end()) return;
    auto& inst = *it->second;
    ++inst.transitionGeneration;
    try {
      cancelActiveEnter(inst);
      flushAnimatingOut(inst, /*emitDestroyed=*/false);
      if (inst.hostGrid) {
        inst.hostGrid.Children().Clear();
        inst.hostGrid = nullptr;
      }
      inst.stack.clear();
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
    auto it = instances_.find(nodeId);
    if (it == instances_.end() || !it->second->hostGrid) return;
    auto& inst = *it->second;

    if (propId == FH_PROP_BACKGROUND_COLOR || propId == FH_PROP_BG_COLOR_ALIAS) {
      inst.customBgArgb = arg0;
      inst.hasCustomBg = true;
      applyTheme(inst);
      return;
    }
    if (propId == FH_PROP_COMMAND_JSON && slabData && slabLen > 0) {
      winui_detail::JsonValue cmd;
      winui_detail::MiniJsonParser parser(reinterpret_cast<const char*>(slabData), slabLen);
      if (parser.parse(cmd) && cmd.type == winui_detail::JsonValue::Type::Object) {
        executeCommand(inst, cmd);
      }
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
    it->second->widthDip = std::max(1.0f, widthDip);
    it->second->heightDip = std::max(1.0f, heightDip);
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
  void applyTheme(WinUIFragmentHostInstance& inst) {
    if (!inst.hostGrid) return;
    try {
      inst.hostGrid.RequestedTheme(inst.darkMode ? mux::ElementTheme::Dark : mux::ElementTheme::Light);
      if (inst.hasCustomBg) {
        inst.hostGrid.Background(muxm::SolidColorBrush(winui_detail::argbToWinColor(inst.customBgArgb)));
      }
    } catch (...) {}
  }

  WinUIPageEntry createPageEntry(const std::string& key, uint32_t contentNodeId) {
    WinUIPageEntry entry{};
    entry.key = key;
    entry.contentNodeId = contentNodeId;
    if (engine_ && contentNodeId > 0) {
      ns::desktop::NsNativeViewHandle raw = engine_->getNativeViewHandle(contentNodeId);
      if (raw != 0) {
        try {
          winrt::Windows::Foundation::IUnknown unk{ nullptr };
          winrt::copy_from_abi(unk, reinterpret_cast<void*>(raw));
          if (auto elem = unk.try_as<mux::UIElement>()) {
            detachUIElementFromParent(elem);
            entry.element = elem;
            return entry;
          }
        } catch (...) {}
      }
    }
    muxc::Grid placeholder;
    entry.element = placeholder;
    entry.managedPlaceholder = true;
    return entry;
  }

  void attachPageToHost(WinUIFragmentHostInstance& inst, WinUIPageEntry& entry) {
    if (!inst.hostGrid || !entry.element) return;
    uint32_t idx = 0;
    if (!inst.hostGrid.Children().IndexOf(entry.element, idx)) {
      detachUIElementFromParent(entry.element);
      inst.hostGrid.Children().Append(entry.element);
    }
    entry.element.Visibility(mux::Visibility::Visible);
    entry.element.Opacity(1.0);
    entry.element.RenderTransform(nullptr);
  }

  void removePageFromHost(WinUIFragmentHostInstance& inst, const WinUIPageEntry& entry) {
    if (!inst.hostGrid || !entry.element) return;
    uint32_t idx = 0;
    if (inst.hostGrid.Children().IndexOf(entry.element, idx)) {
      inst.hostGrid.Children().RemoveAt(idx);
    }
  }

  void cancelActiveEnter(WinUIFragmentHostInstance& inst) {
    if (inst.activeEnterStoryboard) {
      try {
        if (inst.activeEnterToken.value) {
          inst.activeEnterStoryboard.Completed(inst.activeEnterToken);
          inst.activeEnterToken = {};
        }
        inst.activeEnterStoryboard.Stop();
      } catch (...) {}
      inst.activeEnterStoryboard = nullptr;
    }
  }

  void flushAnimatingOut(WinUIFragmentHostInstance& inst, bool emitDestroyed) {
    if (inst.animatingOut.empty()) return;
    auto stale = std::move(inst.animatingOut);
    inst.animatingOut.clear();
    for (auto& outPage : stale) {
      try {
        if (outPage.storyboard) {
          if (outPage.completedToken.value) outPage.storyboard.Completed(outPage.completedToken);
          outPage.storyboard.Stop();
        }
        if (outPage.entry.element) {
          outPage.entry.element.Opacity(1.0);
          outPage.entry.element.RenderTransform(nullptr);
        }
        bool stillInStack = std::any_of(
          inst.stack.begin(), inst.stack.end(),
          [&](const WinUIPageEntry& e) { return e.key == outPage.entry.key; }
        );
        if (!stillInStack) {
          removePageFromHost(inst, outPage.entry);
          if (emitDestroyed) emitDestroyedEvent(inst, outPage.entry);
        }
      } catch (...) {}
    }
  }

  void syncVisibility(WinUIFragmentHostInstance& inst) {
    for (size_t i = 0; i < inst.stack.size(); ++i) {
      bool isTop = (i + 1 == inst.stack.size());
      if (inst.stack[i].element) {
        inst.stack[i].element.Visibility(isTop ? mux::Visibility::Visible : mux::Visibility::Collapsed);
        if (isTop) {
          inst.stack[i].element.Opacity(1.0);
          inst.stack[i].element.RenderTransform(nullptr);
        }
      }
    }
  }

  void emitActiveChanged(const WinUIFragmentHostInstance& inst) {
    if (!eventCallback_ || inst.stack.empty()) return;
    const auto& top = inst.stack.back();
    size_t backStackCount = inst.stack.size() > 1 ? inst.stack.size() - 1 : 0;
    std::ostringstream oss;
    oss << "{\"key\":\"" << winui_detail::escapeJson(top.key) << "\",\"nodeId\":"
        << top.contentNodeId << ",\"backStackCount\":" << backStackCount << "}";
    eventCallback_(inst.nodeId, "activeChanged", oss.str());
  }

  void emitPopped(const WinUIFragmentHostInstance& inst, const WinUIPageEntry& poppedTop) {
    if (!eventCallback_) return;
    size_t backStackCount = inst.stack.size() > 1 ? inst.stack.size() - 1 : 0;
    std::ostringstream oss;
    oss << "{\"key\":\"" << winui_detail::escapeJson(poppedTop.key) << "\",\"nodeId\":"
        << poppedTop.contentNodeId << ",\"remainingKeys\":[";
    for (size_t i = 0; i < inst.stack.size(); ++i) {
      if (i > 0) oss << ',';
      oss << '"' << winui_detail::escapeJson(inst.stack[i].key) << '"';
    }
    oss << "],\"backStackCount\":" << backStackCount << "}";
    eventCallback_(inst.nodeId, "popped", oss.str());
  }

  void emitDestroyedEvent(const WinUIFragmentHostInstance& inst, const WinUIPageEntry& entry) {
    if (!eventCallback_) return;
    std::ostringstream oss;
    oss << "{\"key\":\"" << winui_detail::escapeJson(entry.key) << "\",\"nodeId\":"
        << entry.contentNodeId << "}";
    eventCallback_(inst.nodeId, "destroyed", oss.str());
  }

  void animateEnter(
    WinUIFragmentHostInstance& inst,
    mux::UIElement const& elem,
    const std::string& transition,
    uint64_t gen
  ) {
    if (!elem || transition == "none") {
      syncVisibility(inst);
      return;
    }
    try {
      muxma::Storyboard sb;
      muxma::DoubleAnimation anim;
      muxma::CubicEase ease;
      ease.EasingMode(muxma::EasingMode::EaseOut);
      anim.EasingFunction(ease);

      if (transition == "fade" || transition == "fade-through" || transition == "shared-axis-z") {
        elem.Opacity(0.0);
        anim.From(0.0);
        anim.To(1.0);
        anim.Duration(mux::DurationHelper::FromTimeSpan(std::chrono::milliseconds(200)));
        muxma::Storyboard::SetTarget(anim, elem);
        muxma::Storyboard::SetTargetProperty(anim, L"Opacity");
      } else {
        muxm::TranslateTransform tx;
        bool modal = (transition == "modal");
        double startOffset = modal ? static_cast<double>(inst.heightDip) : static_cast<double>(inst.widthDip);
        if (modal) tx.Y(startOffset);
        else tx.X(startOffset);
        elem.RenderTransform(tx);
        anim.From(startOffset);
        anim.To(0.0);
        anim.Duration(mux::DurationHelper::FromTimeSpan(std::chrono::milliseconds(240)));
        muxma::Storyboard::SetTarget(anim, tx);
        muxma::Storyboard::SetTargetProperty(anim, modal ? L"Y" : L"X");
      }

      sb.Children().Append(anim);
      uint32_t capturedNodeId = inst.nodeId;
      inst.activeEnterToken = sb.Completed(
        [this, capturedNodeId, gen](
          winrt::Windows::Foundation::IInspectable const&,
          winrt::Windows::Foundation::IInspectable const&
        ) {
          auto it = instances_.find(capturedNodeId);
          if (it == instances_.end() || it->second->transitionGeneration != gen) return;
          it->second->activeEnterStoryboard = nullptr;
          it->second->activeEnterToken = {};
          syncVisibility(*it->second);
        }
      );
      inst.activeEnterStoryboard = sb;
      sb.Begin();
    } catch (...) {
      syncVisibility(inst);
    }
  }

  void animateExit(
    WinUIFragmentHostInstance& inst,
    WinUIPageEntry exiting,
    const std::string& transition,
    uint64_t gen
  ) {
    if (!exiting.element || transition == "none") {
      removePageFromHost(inst, exiting);
      syncVisibility(inst);
      emitDestroyedEvent(inst, exiting);
      return;
    }
    try {
      muxma::Storyboard sb;
      muxma::DoubleAnimation anim;
      muxma::CubicEase ease;
      ease.EasingMode(muxma::EasingMode::EaseIn);
      anim.EasingFunction(ease);

      if (transition == "fade" || transition == "fade-through" || transition == "shared-axis-z") {
        anim.From(1.0);
        anim.To(0.0);
        anim.Duration(mux::DurationHelper::FromTimeSpan(std::chrono::milliseconds(180)));
        muxma::Storyboard::SetTarget(anim, exiting.element);
        muxma::Storyboard::SetTargetProperty(anim, L"Opacity");
      } else {
        muxm::TranslateTransform tx;
        exiting.element.RenderTransform(tx);
        bool modal = (transition == "modal");
        double endOffset = modal ? static_cast<double>(inst.heightDip) : static_cast<double>(inst.widthDip);
        anim.From(0.0);
        anim.To(endOffset);
        anim.Duration(mux::DurationHelper::FromTimeSpan(std::chrono::milliseconds(220)));
        muxma::Storyboard::SetTarget(anim, tx);
        muxma::Storyboard::SetTargetProperty(anim, modal ? L"Y" : L"X");
      }

      sb.Children().Append(anim);
      std::string exitingKey = exiting.key;
      uint32_t capturedNodeId = inst.nodeId;
      auto token = sb.Completed(
        [this, capturedNodeId, gen, exitingKey](
          winrt::Windows::Foundation::IInspectable const&,
          winrt::Windows::Foundation::IInspectable const&
        ) {
          auto it = instances_.find(capturedNodeId);
          if (it == instances_.end()) return;
          auto& host = *it->second;
          for (auto oit = host.animatingOut.begin(); oit != host.animatingOut.end(); ++oit) {
            if (oit->entry.key == exitingKey) {
              WinUIPageEntry done = std::move(oit->entry);
              host.animatingOut.erase(oit);
              removePageFromHost(host, done);
              emitDestroyedEvent(host, done);
              break;
            }
          }
          if (host.transitionGeneration == gen) syncVisibility(host);
        }
      );

      WinUIAnimatingOutPage rec{};
      rec.entry = std::move(exiting);
      rec.storyboard = sb;
      rec.completedToken = token;
      inst.animatingOut.push_back(std::move(rec));
      sb.Begin();
    } catch (...) {
      removePageFromHost(inst, exiting);
      syncVisibility(inst);
      emitDestroyedEvent(inst, exiting);
    }
  }

  void executeCommand(WinUIFragmentHostInstance& inst, const winui_detail::JsonValue& cmd) {
    std::string op = cmd.getString("op");
    std::string transition = cmd.getString("transition", "slide");

    auto readNodeId = [](const winui_detail::JsonValue& obj) -> uint32_t {
      int64_t nid = obj.getInt("nodeId", 0);
      if (nid <= 0) nid = obj.getInt("contentNodeId", 0);
      return nid > 0 ? static_cast<uint32_t>(nid) : 0u;
    };

    if (op == "setRoot") {
      std::string key = cmd.getString("key");
      if (key.empty()) return;
      ++inst.transitionGeneration;
      cancelActiveEnter(inst);
      flushAnimatingOut(inst, true);
      auto dropped = std::move(inst.stack);
      inst.stack.clear();
      for (const auto& d : dropped) { removePageFromHost(inst, d); emitDestroyedEvent(inst, d); }
      WinUIPageEntry page = createPageEntry(key, readNodeId(cmd));
      attachPageToHost(inst, page);
      inst.stack.push_back(std::move(page));
      syncVisibility(inst);
      emitActiveChanged(inst);
      return;
    }

    if (op == "push") {
      std::string key = cmd.getString("key");
      if (key.empty()) return;
      uint64_t gen = ++inst.transitionGeneration;
      cancelActiveEnter(inst);
      flushAnimatingOut(inst, true);
      bool hadPrev = !inst.stack.empty();
      WinUIPageEntry page = createPageEntry(key, readNodeId(cmd));
      attachPageToHost(inst, page);
      mux::UIElement enterElem = page.element;
      inst.stack.push_back(std::move(page));
      if (hadPrev && transition != "none") animateEnter(inst, enterElem, transition, gen);
      else syncVisibility(inst);
      emitActiveChanged(inst);
      return;
    }

    if (op == "pop" || op == "popToRoot") {
      if (inst.stack.size() <= 1) return;
      size_t maxPop = inst.stack.size() - 1;
      size_t steps = (op == "popToRoot")
        ? maxPop
        : std::clamp(static_cast<size_t>(std::max<int64_t>(1, cmd.getInt("count", 1))), size_t{ 1 }, maxPop);
      uint64_t gen = ++inst.transitionGeneration;
      cancelActiveEnter(inst);
      flushAnimatingOut(inst, true);

      WinUIPageEntry poppedTop = std::move(inst.stack.back());
      inst.stack.pop_back();
      for (size_t i = 1; i < steps && inst.stack.size() > 1; ++i) {
        WinUIPageEntry skipped = std::move(inst.stack.back());
        inst.stack.pop_back();
        removePageFromHost(inst, skipped);
        emitDestroyedEvent(inst, skipped);
      }
      if (!inst.stack.empty() && inst.stack.back().element) {
        inst.stack.back().element.Visibility(mux::Visibility::Visible);
        inst.stack.back().element.Opacity(1.0);
        inst.stack.back().element.RenderTransform(nullptr);
      }
      emitPopped(inst, poppedTop);
      emitActiveChanged(inst);
      animateExit(inst, std::move(poppedTop), transition, gen);
      return;
    }

    if (op == "replace") {
      std::string key = cmd.getString("key");
      if (key.empty()) return;
      std::string replTrans = cmd.getString("transition", "fade");
      uint64_t gen = ++inst.transitionGeneration;
      cancelActiveEnter(inst);
      flushAnimatingOut(inst, true);

      if (!inst.stack.empty()) {
        WinUIPageEntry prev = std::move(inst.stack.back());
        inst.stack.pop_back();
        removePageFromHost(inst, prev);
        emitDestroyedEvent(inst, prev);
      }
      WinUIPageEntry page = createPageEntry(key, readNodeId(cmd));
      attachPageToHost(inst, page);
      mux::UIElement enterElem = page.element;
      inst.stack.push_back(std::move(page));
      animateEnter(inst, enterElem, replTrans, gen);
      emitActiveChanged(inst);
      return;
    }

    if (op == "setStack") {
      const winui_detail::JsonValue* arr = cmd.get("entries");
      if (!arr || arr->type != winui_detail::JsonValue::Type::Array) arr = cmd.get("stack");
      if (!arr || arr->type != winui_detail::JsonValue::Type::Array) return;

      uint64_t gen = ++inst.transitionGeneration;
      cancelActiveEnter(inst);
      flushAnimatingOut(inst, true);
      auto dropped = std::move(inst.stack);
      inst.stack.clear();
      for (const auto& d : dropped) { removePageFromHost(inst, d); emitDestroyedEvent(inst, d); }

      for (const auto& item : arr->arrVal) {
        if (item.type != winui_detail::JsonValue::Type::Object) continue;
        std::string key = item.getString("key");
        if (key.empty()) continue;
        WinUIPageEntry page = createPageEntry(key, readNodeId(item));
        attachPageToHost(inst, page);
        inst.stack.push_back(std::move(page));
      }
      std::string stackTrans = cmd.getString("transition", "none");
      if (!inst.stack.empty() && stackTrans != "none") {
        animateEnter(inst, inst.stack.back().element, stackTrans, gen);
      } else {
        syncVisibility(inst);
      }
      emitActiveChanged(inst);
      return;
    }

    if (op == "clearHistory") {
      bool keepActive = cmd.getBool("keepActive", true);
      ++inst.transitionGeneration;
      cancelActiveEnter(inst);
      flushAnimatingOut(inst, true);
      if (keepActive && !inst.stack.empty()) {
        WinUIPageEntry active = std::move(inst.stack.back());
        inst.stack.pop_back();
        for (const auto& old : inst.stack) { removePageFromHost(inst, old); emitDestroyedEvent(inst, old); }
        inst.stack.clear();
        inst.stack.push_back(std::move(active));
        syncVisibility(inst);
        emitActiveChanged(inst);
      } else {
        auto all = std::move(inst.stack);
        inst.stack.clear();
        for (const auto& old : all) { removePageFromHost(inst, old); emitDestroyedEvent(inst, old); }
      }
    }
  }

  ns::desktop::NsDesktopEngine* engine_ = nullptr;
  ns::desktop::NsPluginValueEventFn eventCallback_;
  std::unordered_map<uint32_t, std::unique_ptr<WinUIFragmentHostInstance>> instances_;
};

} // namespace ns::navigation

using ns::navigation::NsWinUIActionBarPlugin;
using ns::navigation::NsWinUIFragmentHostPlugin;

NS_REGISTER_WIDGET_PLUGIN("ns/ActionBar", NsWinUIActionBarPlugin)
NS_REGISTER_WIDGET_PLUGIN("ns/FragmentHost", NsWinUIFragmentHostPlugin)
