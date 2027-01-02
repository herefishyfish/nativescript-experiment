#include "NsWinUIMediaHelpers.h"

#include "NsDesktopEngine.h"
#include "NsPlatformBackend.h"

#include <atomic>
#include <cmath>
#include <memory>
#include <sstream>
#include <thread>
#include <unordered_map>

namespace ns::media {

using namespace ns::media::detail;

// ============================================================================
// ns/VideoPlayer — WinUI 3 MediaPlayerElement + Windows::Media::Playback::MediaPlayer
// ============================================================================

class NsWinUIVideoPlayerPlugin final : public ns::desktop::NsDesktopWidgetPlugin {
public:
  NsWinUIVideoPlayerPlugin() = default;
  ~NsWinUIVideoPlayerPlugin() override = default;

  std::string qualifiedName() const override { return "ns/VideoPlayer"; }

  std::vector<std::string> propNames() const override {
    return {
      "src", "poster", "aspectRatio", "autoplay", "loop", "muted",
      "playing", "seekMs", "dismissible", "controlsVisible",
      "volume", "playbackRate", "controls", "fit",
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
    try {
      muxc::MediaPlayerElement element;
      element.AreTransportControlsEnabled(true);
      element.Stretch(muxm::Stretch::Uniform);
      element.AutoPlay(false);

      wmp::MediaPlayer player;
      player.AutoPlay(false);
      player.IsLoopingEnabled(false);
      player.IsMuted(false);
      player.Volume(1.0);
      element.SetMediaPlayer(player);

      auto inst = std::make_shared<VideoInstance>();
      inst->nodeId = nodeId;
      inst->element = element;
      inst->player = player;
      inst->dispatcher = mud::DispatcherQueue::GetForCurrentThread();
      inst->darkMode = engine_ ? engine_->isDarkMode() : true;
      element.RequestedTheme(inst->darkMode ? mux::ElementTheme::Dark : mux::ElementTheme::Light);

      std::weak_ptr<VideoInstance> weak = inst;
      inst->openedToken = player.MediaOpened(
        [this, weak](wmp::MediaPlayer const&, wf::IInspectable const&) {
          dispatchUi(weak, [this](VideoInstance& v) {
            v.ready = true;
            emitEvent(v.nodeId, "ready", "1");
            emitState(v, {});
          });
        }
      );
      inst->endedToken = player.MediaEnded(
        [this, weak](wmp::MediaPlayer const&, wf::IInspectable const&) {
          dispatchUi(weak, [this](VideoInstance& v) {
            v.isPlaying = false;
            emitEvent(v.nodeId, "ended", "1");
            emitState(v, {});
          });
        }
      );
      inst->failedToken = player.MediaFailed(
        [this, weak](wmp::MediaPlayer const&, wmp::MediaPlayerFailedEventArgs const& args) {
          std::string msg = wideToUtf8(std::wstring(args.ErrorMessage().c_str()));
          if (msg.empty()) msg = "Media playback error";
          dispatchUi(weak, [this, msg](VideoInstance& v) {
            v.isPlaying = false;
            emitEvent(v.nodeId, "error", msg);
            emitState(v, msg);
          });
        }
      );

      auto session = player.PlaybackSession();
      inst->stateToken = session.PlaybackStateChanged(
        [this, weak](wmp::MediaPlaybackSession const& s, wf::IInspectable const&) {
          auto st = s.PlaybackState();
          dispatchUi(weak, [this, st](VideoInstance& v) {
            v.buffering = (st == wmp::MediaPlaybackState::Buffering ||
                           st == wmp::MediaPlaybackState::Opening);
            bool nowPlaying = (st == wmp::MediaPlaybackState::Playing);
            if (nowPlaying != v.isPlaying) {
              v.isPlaying = nowPlaying;
              emitEvent(v.nodeId, nowPlaying ? "playing" : "paused", nowPlaying ? "1" : "0");
            }
            emitState(v, {});
          });
        }
      );
      inst->posToken = session.PositionChanged(
        [this, weak](wmp::MediaPlaybackSession const& s, wf::IInspectable const&) {
          uint64_t now = monotonicMs();
          auto posMs = std::chrono::duration_cast<std::chrono::milliseconds>(s.Position()).count();
          auto durMs = std::chrono::duration_cast<std::chrono::milliseconds>(s.NaturalDuration()).count();
          dispatchUi(weak, [this, now, posMs, durMs](VideoInstance& v) {
            if (now - v.lastProgressMs < 200u) return;
            v.lastProgressMs = now;
            int64_t p = std::max<int64_t>(0, posMs);
            int64_t d = std::max<int64_t>(0, durMs);
            v.positionMs = p;
            v.durationMs = d;
            std::string csv = std::to_string(p) + "," + std::to_string(d) + "," + std::to_string(p);
            emitEvent(v.nodeId, "timeUpdate", std::to_string(p));
            emitEvent(v.nodeId, "progress", csv);
          });
        }
      );

      void* abiPtr = winrt::get_abi(inst->element);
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
    inst.alive.store(false);
    try {
      if (inst.player) {
        if (inst.openedToken.value) inst.player.MediaOpened(inst.openedToken);
        if (inst.endedToken.value) inst.player.MediaEnded(inst.endedToken);
        if (inst.failedToken.value) inst.player.MediaFailed(inst.failedToken);
        auto session = inst.player.PlaybackSession();
        if (session) {
          if (inst.stateToken.value) session.PlaybackStateChanged(inst.stateToken);
          if (inst.posToken.value) session.PositionChanged(inst.posToken);
        }
        inst.player.Pause();
        if (inst.element) inst.element.SetMediaPlayer(nullptr);
        inst.player.Source(nullptr);
        inst.player.Close();
        inst.player = nullptr;
      }
      inst.element = nullptr;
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
    if (it == instances_.end() || !it->second->player || !it->second->element) return;
    auto& inst = *it->second;

    try {
      switch (propId) {
        case VP_SRC: {
          std::string src = slabToString(slabData, slabLen);
          if (src == inst.src) break;
          inst.src = src;
          inst.ready = false;
          if (src.empty()) {
            inst.player.Pause();
            inst.player.Source(nullptr);
            break;
          }
          std::wstring uriStr = normalizeMediaUri(src);
          if (!uriStr.empty()) {
            wf::Uri uri{ winrt::hstring(uriStr) };
            inst.player.Source(wmc::MediaSource::CreateFromUri(uri));
            if (inst.autoplay) inst.player.Play();
          }
          break;
        }
        case VP_POSTER: {
          std::string poster = slabToString(slabData, slabLen);
          if (poster.empty()) {
            inst.element.PosterSource(nullptr);
          } else {
            std::wstring uriStr = normalizeMediaUri(poster);
            if (!uriStr.empty()) {
              wf::Uri uri{ winrt::hstring(uriStr) };
              inst.element.PosterSource(muxmi::BitmapImage(uri));
            }
          }
          break;
        }
        case VP_ASPECT_RATIO: {
          float r = bitsToFloat(arg0);
          inst.aspectRatio = (std::isfinite(r) && r > 0.05f) ? r : 0.0f;
          break;
        }
        case VP_AUTOPLAY:
          inst.autoplay = (arg0 != 0u);
          inst.player.AutoPlay(inst.autoplay);
          inst.element.AutoPlay(inst.autoplay);
          if (inst.autoplay && !inst.src.empty()) inst.player.Play();
          break;
        case VP_LOOP:
          inst.loop = (arg0 != 0u);
          inst.player.IsLoopingEnabled(inst.loop);
          break;
        case VP_MUTED:
          inst.muted = (arg0 != 0u);
          inst.player.IsMuted(inst.muted);
          break;
        case VP_PLAYING:
          if (arg0 != 0u) inst.player.Play();
          else inst.player.Pause();
          break;
        case VP_SEEK_MS: {
          int64_t ms = std::max<int64_t>(0, static_cast<int32_t>(arg0));
          inst.player.PlaybackSession().Position(std::chrono::milliseconds(ms));
          break;
        }
        case VP_DISMISSIBLE:
          inst.dismissible = (arg0 != 0u);
          break;
        case VP_CONTROLS_VISIBLE:
        case VP_CONTROLS:
          inst.controlsVisible = (arg0 != 0u);
          inst.element.AreTransportControlsEnabled(inst.controlsVisible);
          break;
        case VP_VOLUME: {
          float vol = bitsToFloat(arg0);
          if (std::isfinite(vol)) {
            inst.player.Volume(static_cast<double>(std::clamp(vol, 0.0f, 1.0f)));
          }
          break;
        }
        case VP_PLAYBACK_RATE: {
          float rate = bitsToFloat(arg0);
          if (std::isfinite(rate) && rate > 0.0f) {
            inst.player.PlaybackSession().PlaybackRate(
              static_cast<double>(std::clamp(rate, 0.1f, 8.0f))
            );
          }
          break;
        }
        case VP_FIT: {
          std::string fitStr = slabToString(slabData, slabLen);
          muxm::Stretch st = muxm::Stretch::Uniform;
          if (fitStr == "cover" || (fitStr.empty() && arg0 == 1u)) st = muxm::Stretch::UniformToFill;
          else if (fitStr == "fill" || (fitStr.empty() && arg0 == 2u)) st = muxm::Stretch::Fill;
          else if (fitStr == "none" || (fitStr.empty() && arg0 == 3u)) st = muxm::Stretch::None;
          inst.element.Stretch(st);
          break;
        }
        default:
          break;
      }
    } catch (const winrt::hresult_error& e) {
      emitEvent(nodeId, "error", wideToUtf8(std::wstring(e.message().c_str())));
    } catch (...) {}
  }

  void onDarkModeChanged(
    uint32_t nodeId,
    ns::desktop::NsNativeViewHandle /*handle*/,
    bool dark
  ) override {
    auto it = instances_.find(nodeId);
    if (it == instances_.end() || !it->second->element) return;
    it->second->darkMode = dark;
    try {
      it->second->element.RequestedTheme(dark ? mux::ElementTheme::Dark : mux::ElementTheme::Light);
    } catch (...) {}
  }

  ns_measure_size_t measure(
    uint32_t nodeId,
    ns::desktop::NsNativeViewHandle /*handle*/,
    float knownW,
    float knownH,
    float availW,
    float /*availH*/
  ) override {
    float ratio = 16.0f / 9.0f;
    auto it = instances_.find(nodeId);
    if (it != instances_.end() && it->second->aspectRatio > 0.05f) {
      ratio = it->second->aspectRatio;
    }
    float w = knownW >= 0.0f ? knownW : (availW > 0.0f ? availW : 320.0f);
    float h = knownH >= 0.0f ? knownH : std::max(120.0f, w / ratio);
    return { w, h };
  }

private:
  struct VideoInstance {
    uint32_t nodeId = 0;
    std::atomic<bool> alive{ true };
    muxc::MediaPlayerElement element{ nullptr };
    wmp::MediaPlayer player{ nullptr };
    mud::DispatcherQueue dispatcher{ nullptr };
    winrt::event_token openedToken{};
    winrt::event_token endedToken{};
    winrt::event_token failedToken{};
    winrt::event_token stateToken{};
    winrt::event_token posToken{};
    std::string src;
    float aspectRatio = 0.0f;
    bool autoplay = false;
    bool loop = false;
    bool muted = false;
    bool dismissible = true;
    bool controlsVisible = true;
    bool darkMode = true;
    bool ready = false;
    bool buffering = false;
    bool isPlaying = false;
    int64_t durationMs = 0;
    int64_t positionMs = 0;
    uint64_t lastProgressMs = 0;
  };

  template <typename Fn>
  void dispatchUi(std::weak_ptr<VideoInstance> weak, Fn&& fn) {
    auto sp = weak.lock();
    if (!sp || !sp->alive.load()) return;
    if (sp->dispatcher) {
      sp->dispatcher.TryEnqueue([weak, f = std::forward<Fn>(fn)]() mutable {
        auto locked = weak.lock();
        if (locked && locked->alive.load()) f(*locked);
      });
    } else {
      fn(*sp);
    }
  }

  void emitEvent(uint32_t nodeId, const std::string& name, const std::string& val) {
    if (eventCallback_) eventCallback_(nodeId, name, val);
  }

  void emitState(const VideoInstance& v, const std::string& err) {
    std::ostringstream oss;
    oss << "{\"playing\":" << (v.isPlaying ? "true" : "false")
        << ",\"buffering\":" << (v.buffering ? "true" : "false")
        << ",\"ready\":" << (v.ready ? "true" : "false")
        << ",\"muted\":" << (v.muted ? "true" : "false")
        << ",\"durationMs\":" << v.durationMs
        << ",\"positionMs\":" << v.positionMs;
    if (!err.empty()) oss << ",\"error\":\"" << escapeJson(err) << "\"";
    oss << "}";
    emitEvent(v.nodeId, "state", oss.str());
  }

  ns::desktop::NsDesktopEngine* engine_ = nullptr;
  ns::desktop::NsPluginValueEventFn eventCallback_;
  std::unordered_map<uint32_t, std::shared_ptr<VideoInstance>> instances_;
};

// ============================================================================
// ns/ImageViewer — WinUI 3 ScrollViewer (ZoomMode::Enabled) + Async WIC/WinHTTP
// ============================================================================

class NsWinUIImageViewerPlugin final : public ns::desktop::NsDesktopWidgetPlugin {
public:
  NsWinUIImageViewerPlugin() = default;
  ~NsWinUIImageViewerPlugin() override = default;

  std::string qualifiedName() const override { return "ns/ImageViewer"; }

  std::vector<std::string> propNames() const override {
    return {
      "imagesJson", "initialIndex", "backgroundColor",
      "src", "minZoom", "maxZoom", "zoom",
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
    try {
      muxc::ScrollViewer sv;
      sv.ZoomMode(muxc::ZoomMode::Enabled);
      sv.MinZoomFactor(1.0f);
      sv.MaxZoomFactor(5.0f);
      sv.HorizontalScrollMode(muxc::ScrollMode::Auto);
      sv.VerticalScrollMode(muxc::ScrollMode::Auto);
      sv.HorizontalScrollBarVisibility(muxc::ScrollBarVisibility::Auto);
      sv.VerticalScrollBarVisibility(muxc::ScrollBarVisibility::Auto);
      sv.Background(muxm::SolidColorBrush(winrt::Windows::UI::Color{ 255, 0, 0, 0 }));

      muxc::Image img;
      img.Stretch(muxm::Stretch::Uniform);
      img.HorizontalAlignment(mux::HorizontalAlignment::Center);
      img.VerticalAlignment(mux::VerticalAlignment::Center);
      sv.Content(img);

      auto inst = std::make_shared<ImageInstance>();
      inst->nodeId = nodeId;
      inst->scrollViewer = sv;
      inst->image = img;
      inst->dispatcher = mud::DispatcherQueue::GetForCurrentThread();
      inst->darkMode = engine_ ? engine_->isDarkMode() : true;
      sv.RequestedTheme(inst->darkMode ? mux::ElementTheme::Dark : mux::ElementTheme::Light);

      std::weak_ptr<ImageInstance> weak = inst;
      inst->doubleTapToken = sv.DoubleTapped(
        [weak](wf::IInspectable const&, muxi::DoubleTappedRoutedEventArgs const& args) {
          auto locked = weak.lock();
          if (!locked || !locked->alive.load() || !locked->scrollViewer) return;
          float cur = locked->scrollViewer.ZoomFactor();
          float target = (cur > locked->minZoom + 0.05f)
            ? locked->minZoom
            : std::min(locked->maxZoom, 2.0f);
          locked->scrollViewer.ChangeView(
            wf::IReference<double>(0.0),
            wf::IReference<double>(0.0),
            wf::IReference<float>(target)
          );
          args.Handled(true);
        }
      );

      inst->wheelToken = sv.PointerWheelChanged(
        [weak](wf::IInspectable const&, muxi::PointerRoutedEventArgs const& args) {
          auto locked = weak.lock();
          if (!locked || !locked->alive.load() || !locked->scrollViewer) return;
          int32_t delta = args.GetCurrentPoint(locked->scrollViewer).Properties().MouseWheelDelta();
          if (delta == 0) return;
          float cur = locked->scrollViewer.ZoomFactor();
          float factor = delta > 0 ? 1.15f : (1.0f / 1.15f);
          float next = std::clamp(cur * factor, locked->minZoom, locked->maxZoom);
          locked->scrollViewer.ChangeView(nullptr, nullptr, wf::IReference<float>(next));
          args.Handled(true);
        }
      );

      inst->tapToken = sv.Tapped(
        [this, weak](wf::IInspectable const&, muxi::TappedRoutedEventArgs const&) {
          auto locked = weak.lock();
          if (!locked || !locked->alive.load()) return;
          locked->chromeVisible = !locked->chromeVisible;
          if (eventCallback_) {
            eventCallback_(locked->nodeId, "toggleChrome", locked->chromeVisible ? "1" : "0");
          }
        }
      );

      void* abiPtr = winrt::get_abi(inst->scrollViewer);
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
    inst.alive.store(false);
    inst.loadGen.fetch_add(1);
    try {
      if (inst.scrollViewer) {
        if (inst.doubleTapToken.value) inst.scrollViewer.DoubleTapped(inst.doubleTapToken);
        if (inst.wheelToken.value) inst.scrollViewer.PointerWheelChanged(inst.wheelToken);
        if (inst.tapToken.value) inst.scrollViewer.Tapped(inst.tapToken);
        inst.scrollViewer.Content(nullptr);
        inst.scrollViewer = nullptr;
      }
      inst.image = nullptr;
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
    if (it == instances_.end() || !it->second->scrollViewer) return;
    auto& inst = *it->second;

    try {
      switch (propId) {
        case IP_IMAGES_JSON: {
          inst.items = parseImagesJson(slabToString(slabData, slabLen));
          if (!inst.items.empty()) {
            inst.currentIndex = std::clamp(
              inst.currentIndex, 0, static_cast<int>(inst.items.size()) - 1
            );
            loadCurrentImage(it->second);
          } else if (inst.image) {
            inst.image.Source(nullptr);
          }
          break;
        }
        case IP_INITIAL_INDEX: {
          int nextIdx = std::max(0, static_cast<int32_t>(arg0));
          inst.currentIndex = inst.items.empty()
            ? nextIdx
            : std::clamp(nextIdx, 0, static_cast<int>(inst.items.size()) - 1);
          if (!inst.items.empty()) {
            loadCurrentImage(it->second);
            if (eventCallback_) {
              eventCallback_(nodeId, "pageChange", std::to_string(inst.currentIndex));
            }
          }
          break;
        }
        case IP_BACKGROUND_COLOR:
          inst.scrollViewer.Background(muxm::SolidColorBrush(argbToWinColor(arg0)));
          break;
        case IP_SRC: {
          std::string src = slabToString(slabData, slabLen);
          inst.items.clear();
          if (!src.empty()) {
            inst.items.push_back(GalleryEntry{ src, {} });
            inst.currentIndex = 0;
            loadCurrentImage(it->second);
          } else if (inst.image) {
            inst.image.Source(nullptr);
          }
          break;
        }
        case IP_MIN_ZOOM: {
          float z = bitsToFloat(arg0);
          if (std::isfinite(z) && z >= 0.1f) {
            inst.minZoom = std::min(z, inst.maxZoom);
            inst.scrollViewer.MinZoomFactor(inst.minZoom);
          }
          break;
        }
        case IP_MAX_ZOOM: {
          float z = bitsToFloat(arg0);
          if (std::isfinite(z) && z >= 1.0f) {
            inst.maxZoom = std::max(z, inst.minZoom);
            inst.scrollViewer.MaxZoomFactor(inst.maxZoom);
          }
          break;
        }
        case IP_ZOOM: {
          float z = bitsToFloat(arg0);
          if (std::isfinite(z)) {
            float clamped = std::clamp(z, inst.minZoom, inst.maxZoom);
            inst.scrollViewer.ChangeView(nullptr, nullptr, wf::IReference<float>(clamped));
          }
          break;
        }
        default:
          break;
      }
    } catch (...) {}
  }

  void onFrameApplied(
    uint32_t nodeId,
    ns::desktop::NsNativeViewHandle /*handle*/,
    float widthDip,
    float heightDip
  ) override {
    auto it = instances_.find(nodeId);
    if (it == instances_.end() || !it->second->image) return;
    if (widthDip > 0.0f && heightDip > 0.0f) {
      try {
        it->second->image.Width(static_cast<double>(widthDip));
        it->second->image.Height(static_cast<double>(heightDip));
      } catch (...) {}
    }
  }

  void onDarkModeChanged(
    uint32_t nodeId,
    ns::desktop::NsNativeViewHandle /*handle*/,
    bool dark
  ) override {
    auto it = instances_.find(nodeId);
    if (it == instances_.end() || !it->second->scrollViewer) return;
    it->second->darkMode = dark;
    try {
      it->second->scrollViewer.RequestedTheme(
        dark ? mux::ElementTheme::Dark : mux::ElementTheme::Light
      );
    } catch (...) {}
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
      knownW >= 0.0f ? knownW : (availW > 0.0f ? availW : 320.0f),
      knownH >= 0.0f ? knownH : (availH > 0.0f ? availH : 240.0f),
    };
  }

private:
  struct ImageInstance {
    uint32_t nodeId = 0;
    std::atomic<bool> alive{ true };
    std::atomic<uint64_t> loadGen{ 0 };
    muxc::ScrollViewer scrollViewer{ nullptr };
    muxc::Image image{ nullptr };
    mud::DispatcherQueue dispatcher{ nullptr };
    winrt::event_token doubleTapToken{};
    winrt::event_token wheelToken{};
    winrt::event_token tapToken{};
    std::vector<GalleryEntry> items;
    int currentIndex = 0;
    float minZoom = 1.0f;
    float maxZoom = 5.0f;
    bool chromeVisible = true;
    bool darkMode = true;
  };

  void loadCurrentImage(const std::shared_ptr<ImageInstance>& inst) {
    if (!inst || inst->items.empty()) return;
    const auto& item = inst->items[static_cast<size_t>(inst->currentIndex)];
    std::string url = item.fullsize.empty() ? item.thumb : item.fullsize;
    if (url.empty()) return;

    uint64_t gen = inst->loadGen.fetch_add(1) + 1;
    try {
      inst->scrollViewer.ChangeView(
        wf::IReference<double>(0.0),
        wf::IReference<double>(0.0),
        wf::IReference<float>(inst->minZoom)
      );
    } catch (...) {}

    std::weak_ptr<ImageInstance> weak = inst;
    std::thread([weak, url, gen]() {
      HRESULT hrCom = CoInitializeEx(nullptr, COINIT_MULTITHREADED);
      auto pixels = std::make_shared<DecodedPixels>();
      bool ok = decodeSourceWithWic(url, *pixels);
      if (SUCCEEDED(hrCom)) CoUninitialize();
      if (!ok || pixels->bgra.empty()) return;

      auto sp = weak.lock();
      if (!sp || !sp->alive.load() || sp->loadGen.load() != gen) return;
      if (sp->dispatcher) {
        sp->dispatcher.TryEnqueue([weak, pixels, gen]() {
          auto locked = weak.lock();
          if (!locked || !locked->alive.load() || locked->loadGen.load() != gen || !locked->image) {
            return;
          }
          try {
            locked->image.Source(createWriteableBitmap(*pixels));
          } catch (...) {}
        });
      }
    }).detach();
  }

  ns::desktop::NsDesktopEngine* engine_ = nullptr;
  ns::desktop::NsPluginValueEventFn eventCallback_;
  std::unordered_map<uint32_t, std::shared_ptr<ImageInstance>> instances_;
};

void nsRegisterPlugin(ns::desktop::NsDesktopPluginRegistry& registry) {
  registry.registerPlugin(std::make_shared<NsWinUIVideoPlayerPlugin>());
  registry.registerPlugin(std::make_shared<NsWinUIImageViewerPlugin>());
}

} // namespace ns::media

using ns::media::NsWinUIImageViewerPlugin;
using ns::media::NsWinUIVideoPlayerPlugin;

// Zero-manifest plugin registration macros discovered by @ns-experiment/vite-plugin
NS_REGISTER_WIDGET_PLUGIN("ns/VideoPlayer", NsWinUIVideoPlayerPlugin)
NS_REGISTER_WIDGET_PLUGIN("ns/ImageViewer", NsWinUIImageViewerPlugin)
