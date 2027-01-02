#include "NsGtk4MediaHelpers.h"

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
// ns/VideoPlayer — GTK4 GtkVideo + GtkMediaFile
// ============================================================================

class NsGtk4VideoPlayerPlugin final : public ns::desktop::NsDesktopWidgetPlugin {
public:
  NsGtk4VideoPlayerPlugin() = default;
  ~NsGtk4VideoPlayerPlugin() override = default;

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
    GtkWidget* video = gtk_video_new();
    if (!video) return 0;

    auto inst = std::make_unique<VideoInstance>();
    inst->owner = this;
    inst->nodeId = nodeId;
    inst->video = video;
    inst->cssClass = "ns-video-" + std::to_string(nodeId);
    gtk_widget_add_css_class(video, inst->cssClass.c_str());
    gtk_video_set_autoplay(GTK_VIDEO(video), FALSE);
    gtk_video_set_loop(GTK_VIDEO(video), FALSE);
    ensureCss(*inst);

    instances_[nodeId] = std::move(inst);
    return reinterpret_cast<ns::desktop::NsNativeViewHandle>(video);
  }

  void destroyView(uint32_t nodeId, ns::desktop::NsNativeViewHandle /*handle*/) override {
    auto it = instances_.find(nodeId);
    if (it == instances_.end()) return;
    auto& inst = *it->second;
    detachMediaStream(inst);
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
    if (it == instances_.end() || !it->second->video) return;
    auto& inst = *it->second;

    switch (propId) {
      case VP_SRC: {
        std::string src = slabToString(slabData, slabLen);
        if (src == inst.src) break;
        inst.src = src;
        inst.ready = false;
        detachMediaStream(inst);
        if (src.empty()) {
          gtk_video_set_media_stream(GTK_VIDEO(inst.video), nullptr);
          break;
        }
        GFile* file = createGFileForSource(src);
        if (!file) break;
        GtkMediaStream* stream = gtk_media_file_new_for_file(file);
        g_object_unref(file);
        if (!stream) break;
        inst.stream = stream;
        gtk_media_stream_set_loop(stream, inst.loop ? TRUE : FALSE);
        gtk_media_stream_set_muted(stream, inst.muted ? TRUE : FALSE);
        gtk_media_stream_set_volume(stream, static_cast<double>(inst.volume));
        g_signal_connect(stream, "notify::prepared", G_CALLBACK(onPreparedCb), &inst);
        g_signal_connect(stream, "notify::playing", G_CALLBACK(onPlayingCb), &inst);
        g_signal_connect(stream, "notify::ended", G_CALLBACK(onEndedCb), &inst);
        g_signal_connect(stream, "notify::error", G_CALLBACK(onErrorCb), &inst);
        g_signal_connect(stream, "notify::timestamp", G_CALLBACK(onTimestampCb), &inst);
        gtk_video_set_media_stream(GTK_VIDEO(inst.video), stream);
        if (inst.autoplay) gtk_media_stream_play(stream);
        break;
      }
      case VP_POSTER:
        inst.poster = slabToString(slabData, slabLen);
        break;
      case VP_ASPECT_RATIO: {
        float r = bitsToFloat(arg0);
        inst.aspectRatio = (std::isfinite(r) && r > 0.05f) ? r : 0.0f;
        break;
      }
      case VP_AUTOPLAY:
        inst.autoplay = (arg0 != 0u);
        gtk_video_set_autoplay(GTK_VIDEO(inst.video), inst.autoplay ? TRUE : FALSE);
        if (inst.autoplay && inst.stream) gtk_media_stream_play(inst.stream);
        break;
      case VP_LOOP:
        inst.loop = (arg0 != 0u);
        gtk_video_set_loop(GTK_VIDEO(inst.video), inst.loop ? TRUE : FALSE);
        if (inst.stream) gtk_media_stream_set_loop(inst.stream, inst.loop ? TRUE : FALSE);
        break;
      case VP_MUTED:
        inst.muted = (arg0 != 0u);
        if (inst.stream) gtk_media_stream_set_muted(inst.stream, inst.muted ? TRUE : FALSE);
        break;
      case VP_PLAYING:
        if (inst.stream) {
          if (arg0 != 0u) gtk_media_stream_play(inst.stream);
          else gtk_media_stream_pause(inst.stream);
        }
        break;
      case VP_SEEK_MS:
        if (inst.stream) {
          gint64 us = static_cast<gint64>(std::max<int32_t>(0, static_cast<int32_t>(arg0))) * 1000;
          gtk_media_stream_seek(inst.stream, us);
        }
        break;
      case VP_DISMISSIBLE:
        inst.dismissible = (arg0 != 0u);
        break;
      case VP_CONTROLS_VISIBLE:
      case VP_CONTROLS:
        inst.controlsVisible = (arg0 != 0u);
        if (inst.controlsVisible) gtk_widget_remove_css_class(inst.video, "ns-video-no-controls");
        else gtk_widget_add_css_class(inst.video, "ns-video-no-controls");
        break;
      case VP_VOLUME: {
        float vol = bitsToFloat(arg0);
        if (std::isfinite(vol)) {
          inst.volume = std::clamp(vol, 0.0f, 1.0f);
          if (inst.stream) gtk_media_stream_set_volume(inst.stream, static_cast<double>(inst.volume));
        }
        break;
      }
      case VP_PLAYBACK_RATE:
      case VP_FIT:
      default:
        break;
    }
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
    NsGtk4VideoPlayerPlugin* owner = nullptr;
    uint32_t nodeId = 0;
    GtkWidget* video = nullptr;
    GtkMediaStream* stream = nullptr;
    GtkCssProvider* cssProvider = nullptr;
    std::string cssClass;
    std::string src;
    std::string poster;
    float aspectRatio = 0.0f;
    float volume = 1.0f;
    bool autoplay = false;
    bool loop = false;
    bool muted = false;
    bool dismissible = true;
    bool controlsVisible = true;
    bool ready = false;
    bool isPlaying = false;
    uint64_t lastProgressMs = 0;
  };

  void ensureCss(VideoInstance& inst) {
    GdkDisplay* display = gdk_display_get_default();
    if (!display) return;
    inst.cssProvider = gtk_css_provider_new();
    gtk_style_context_add_provider_for_display(
      display, GTK_STYLE_PROVIDER(inst.cssProvider), GTK_STYLE_PROVIDER_PRIORITY_APPLICATION
    );
    std::string css =
      "video." + inst.cssClass + " { background-color: #000000; }\n"
      "video." + inst.cssClass + ".ns-video-no-controls controls, "
      "video." + inst.cssClass + ".ns-video-no-controls revealer { opacity: 0; }\n";
    loadCssString(inst.cssProvider, css);
  }

  void detachMediaStream(VideoInstance& inst) {
    if (!inst.stream) return;
    g_signal_handlers_disconnect_by_data(inst.stream, &inst);
    gtk_media_stream_pause(inst.stream);
    if (inst.video) gtk_video_set_media_stream(GTK_VIDEO(inst.video), nullptr);
    g_object_unref(inst.stream);
    inst.stream = nullptr;
  }

  void emitState(const VideoInstance& inst, const std::string& err) {
    if (!eventCallback_) return;
    int64_t posMs = inst.stream ? std::max<int64_t>(0, gtk_media_stream_get_timestamp(inst.stream) / 1000) : 0;
    int64_t durMs = inst.stream ? std::max<int64_t>(0, gtk_media_stream_get_duration(inst.stream) / 1000) : 0;
    std::ostringstream oss;
    oss << "{\"playing\":" << (inst.isPlaying ? "true" : "false")
        << ",\"buffering\":false"
        << ",\"ready\":" << (inst.ready ? "true" : "false")
        << ",\"muted\":" << (inst.muted ? "true" : "false")
        << ",\"durationMs\":" << durMs
        << ",\"positionMs\":" << posMs;
    if (!err.empty()) oss << ",\"error\":\"" << escapeJson(err) << "\"";
    oss << "}";
    eventCallback_(inst.nodeId, "state", oss.str());
  }

  static void onPreparedCb(GObject* /*obj*/, GParamSpec* /*pspec*/, gpointer userData) {
    auto* inst = static_cast<VideoInstance*>(userData);
    if (!inst || !inst->owner || !inst->stream) return;
    if (gtk_media_stream_is_prepared(inst->stream)) {
      inst->ready = true;
      if (inst->owner->eventCallback_) inst->owner->eventCallback_(inst->nodeId, "ready", "1");
      inst->owner->emitState(*inst, {});
    }
  }

  static void onPlayingCb(GObject* /*obj*/, GParamSpec* /*pspec*/, gpointer userData) {
    auto* inst = static_cast<VideoInstance*>(userData);
    if (!inst || !inst->owner || !inst->stream) return;
    bool playing = gtk_media_stream_get_playing(inst->stream) != FALSE;
    inst->isPlaying = playing;
    if (inst->owner->eventCallback_) {
      inst->owner->eventCallback_(inst->nodeId, playing ? "playing" : "paused", playing ? "1" : "0");
    }
    inst->owner->emitState(*inst, {});
  }

  static void onEndedCb(GObject* /*obj*/, GParamSpec* /*pspec*/, gpointer userData) {
    auto* inst = static_cast<VideoInstance*>(userData);
    if (!inst || !inst->owner || !inst->stream) return;
    if (gtk_media_stream_get_ended(inst->stream)) {
      inst->isPlaying = false;
      if (inst->owner->eventCallback_) inst->owner->eventCallback_(inst->nodeId, "ended", "1");
      inst->owner->emitState(*inst, {});
    }
  }

  static void onErrorCb(GObject* /*obj*/, GParamSpec* /*pspec*/, gpointer userData) {
    auto* inst = static_cast<VideoInstance*>(userData);
    if (!inst || !inst->owner || !inst->stream) return;
    const GError* err = gtk_media_stream_get_error(inst->stream);
    if (!err) return;
    std::string msg = err->message ? err->message : "Video playback error";
    inst->isPlaying = false;
    if (inst->owner->eventCallback_) inst->owner->eventCallback_(inst->nodeId, "error", msg);
    inst->owner->emitState(*inst, msg);
  }

  static void onTimestampCb(GObject* /*obj*/, GParamSpec* /*pspec*/, gpointer userData) {
    auto* inst = static_cast<VideoInstance*>(userData);
    if (!inst || !inst->owner || !inst->stream || !inst->owner->eventCallback_) return;
    uint64_t now = monotonicMs();
    if (now - inst->lastProgressMs < 200u) return;
    inst->lastProgressMs = now;
    int64_t posMs = std::max<int64_t>(0, gtk_media_stream_get_timestamp(inst->stream) / 1000);
    int64_t durMs = std::max<int64_t>(0, gtk_media_stream_get_duration(inst->stream) / 1000);
    std::string csv = std::to_string(posMs) + "," + std::to_string(durMs) + "," + std::to_string(posMs);
    inst->owner->eventCallback_(inst->nodeId, "timeUpdate", std::to_string(posMs));
    inst->owner->eventCallback_(inst->nodeId, "progress", csv);
  }

  ns::desktop::NsDesktopEngine* engine_ = nullptr;
  ns::desktop::NsPluginValueEventFn eventCallback_;
  std::unordered_map<uint32_t, std::unique_ptr<VideoInstance>> instances_;
};

// ============================================================================
// ns/ImageViewer — GTK4 GtkPicture + GtkGestureZoom + GtkGestureDrag + GskTransform
// ============================================================================

class NsGtk4ImageViewerPlugin final : public ns::desktop::NsDesktopWidgetPlugin {
public:
  NsGtk4ImageViewerPlugin() = default;
  ~NsGtk4ImageViewerPlugin() override = default;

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
    GtkWidget* root = gtk_fixed_new();
    GtkWidget* picture = gtk_picture_new();
    if (!root || !picture) return 0;

    gtk_widget_set_overflow(root, GTK_OVERFLOW_HIDDEN);
    gtk_picture_set_can_shrink(GTK_PICTURE(picture), TRUE);
#if GTK_CHECK_VERSION(4, 8, 0)
    gtk_picture_set_content_fit(GTK_PICTURE(picture), GTK_CONTENT_FIT_CONTAIN);
#endif
    gtk_fixed_put(GTK_FIXED(root), picture, 0.0, 0.0);

    auto inst = std::make_shared<ImageInstance>();
    inst->owner = this;
    inst->nodeId = nodeId;
    inst->root = root;
    inst->picture = picture;
    inst->cssClass = "ns-imgv-" + std::to_string(nodeId);
    gtk_widget_add_css_class(root, inst->cssClass.c_str());

    GtkGesture* zoomGesture = gtk_gesture_zoom_new();
    g_signal_connect(zoomGesture, "begin", G_CALLBACK(onZoomBeginCb), inst.get());
    g_signal_connect(zoomGesture, "scale-changed", G_CALLBACK(onZoomChangedCb), inst.get());
    gtk_widget_add_controller(root, GTK_EVENT_CONTROLLER(zoomGesture));

    GtkGesture* dragGesture = gtk_gesture_drag_new();
    g_signal_connect(dragGesture, "drag-begin", G_CALLBACK(onDragBeginCb), inst.get());
    g_signal_connect(dragGesture, "drag-update", G_CALLBACK(onDragUpdateCb), inst.get());
    gtk_widget_add_controller(root, GTK_EVENT_CONTROLLER(dragGesture));

    GtkGesture* clickGesture = gtk_gesture_click_new();
    g_signal_connect(clickGesture, "pressed", G_CALLBACK(onClickPressedCb), inst.get());
    gtk_widget_add_controller(root, GTK_EVENT_CONTROLLER(clickGesture));

    GtkEventController* scrollCtrl = gtk_event_controller_scroll_new(
      GTK_EVENT_CONTROLLER_SCROLL_VERTICAL
    );
    g_signal_connect(scrollCtrl, "scroll", G_CALLBACK(onScrollZoomCb), inst.get());
    gtk_widget_add_controller(root, scrollCtrl);

    applyBackgroundCss(*inst);
    instances_[nodeId] = std::move(inst);
    return reinterpret_cast<ns::desktop::NsNativeViewHandle>(root);
  }

  void destroyView(uint32_t nodeId, ns::desktop::NsNativeViewHandle /*handle*/) override {
    auto it = instances_.find(nodeId);
    if (it == instances_.end()) return;
    auto& inst = *it->second;
    inst.alive.store(false);
    inst.loadGen.fetch_add(1);
    if (inst.cancellable) {
      g_cancellable_cancel(inst.cancellable);
      g_object_unref(inst.cancellable);
      inst.cancellable = nullptr;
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
    if (it == instances_.end() || !it->second->picture) return;
    auto& inst = *it->second;

    switch (propId) {
      case IP_IMAGES_JSON: {
        inst.items = parseImagesJson(slabToString(slabData, slabLen));
        if (!inst.items.empty()) {
          inst.currentIndex = std::clamp(
            inst.currentIndex, 0, static_cast<int>(inst.items.size()) - 1
          );
          loadCurrentImage(it->second);
        } else {
          gtk_picture_set_paintable(GTK_PICTURE(inst.picture), nullptr);
        }
        break;
      }
      case IP_INITIAL_INDEX: {
        int next = std::max(0, static_cast<int32_t>(arg0));
        inst.currentIndex = inst.items.empty()
          ? next
          : std::clamp(next, 0, static_cast<int>(inst.items.size()) - 1);
        if (!inst.items.empty()) {
          loadCurrentImage(it->second);
          if (eventCallback_) {
            eventCallback_(nodeId, "pageChange", std::to_string(inst.currentIndex));
          }
        }
        break;
      }
      case IP_BACKGROUND_COLOR:
        inst.bgArgb = arg0;
        applyBackgroundCss(inst);
        break;
      case IP_SRC: {
        std::string src = slabToString(slabData, slabLen);
        inst.items.clear();
        if (!src.empty()) {
          inst.items.push_back(GalleryEntry{ src, {} });
          inst.currentIndex = 0;
          loadCurrentImage(it->second);
        } else {
          gtk_picture_set_paintable(GTK_PICTURE(inst.picture), nullptr);
        }
        break;
      }
      case IP_MIN_ZOOM: {
        float z = bitsToFloat(arg0);
        if (std::isfinite(z) && z >= 0.1f) {
          inst.minZoom = std::min(z, inst.maxZoom);
          inst.zoom = std::clamp(inst.zoom, inst.minZoom, inst.maxZoom);
          applyTransform(inst);
        }
        break;
      }
      case IP_MAX_ZOOM: {
        float z = bitsToFloat(arg0);
        if (std::isfinite(z) && z >= 1.0f) {
          inst.maxZoom = std::max(z, inst.minZoom);
          inst.zoom = std::clamp(inst.zoom, inst.minZoom, inst.maxZoom);
          applyTransform(inst);
        }
        break;
      }
      case IP_ZOOM: {
        float z = bitsToFloat(arg0);
        if (std::isfinite(z)) {
          inst.zoom = std::clamp(z, inst.minZoom, inst.maxZoom);
          if (inst.zoom <= inst.minZoom + 0.01f) { inst.panX = 0.0f; inst.panY = 0.0f; }
          applyTransform(inst);
        }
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
    if (it == instances_.end() || !it->second->picture) return;
    auto& inst = *it->second;
    inst.viewportW = std::max(1.0f, widthDip);
    inst.viewportH = std::max(1.0f, heightDip);
    gtk_widget_set_size_request(
      inst.picture,
      static_cast<int>(std::round(inst.viewportW)),
      static_cast<int>(std::round(inst.viewportH))
    );
    applyTransform(inst);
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
    NsGtk4ImageViewerPlugin* owner = nullptr;
    uint32_t nodeId = 0;
    std::atomic<bool> alive{ true };
    std::atomic<uint64_t> loadGen{ 0 };
    GtkWidget* root = nullptr;
    GtkWidget* picture = nullptr;
    GtkCssProvider* cssProvider = nullptr;
    GCancellable* cancellable = nullptr;
    std::string cssClass;
    std::vector<GalleryEntry> items;
    int currentIndex = 0;
    uint32_t bgArgb = 0xff000000u;
    float viewportW = 320.0f;
    float viewportH = 240.0f;
    float minZoom = 1.0f;
    float maxZoom = 5.0f;
    float zoom = 1.0f;
    float zoomStart = 1.0f;
    float panX = 0.0f;
    float panY = 0.0f;
    float panStartX = 0.0f;
    float panStartY = 0.0f;
    bool chromeVisible = true;
  };

  struct IdleTextureDelivery {
    std::weak_ptr<ImageInstance> weak;
    uint64_t gen = 0;
    GdkTexture* texture = nullptr;
  };

  struct GioLoadCtx {
    std::weak_ptr<ImageInstance> weak;
    uint64_t gen = 0;
  };

  static void applyTransform(ImageInstance& inst) {
    if (!inst.root || !inst.picture) return;
    float maxPanX = std::max(0.0f, (inst.viewportW * (inst.zoom - 1.0f)) * 0.5f);
    float maxPanY = std::max(0.0f, (inst.viewportH * (inst.zoom - 1.0f)) * 0.5f);
    inst.panX = std::clamp(inst.panX, -maxPanX, maxPanX);
    inst.panY = std::clamp(inst.panY, -maxPanY, maxPanY);

    float cx = inst.viewportW * 0.5f;
    float cy = inst.viewportH * 0.5f;
    GskTransform* tr = gsk_transform_new();
    graphene_point_t toCenter = GRAPHENE_POINT_INIT(cx + inst.panX, cy + inst.panY);
    tr = gsk_transform_translate(tr, &toCenter);
    tr = gsk_transform_scale(tr, inst.zoom, inst.zoom);
    graphene_point_t fromCenter = GRAPHENE_POINT_INIT(-cx, -cy);
    tr = gsk_transform_translate(tr, &fromCenter);
    gtk_fixed_set_child_transform(GTK_FIXED(inst.root), inst.picture, tr);
    gsk_transform_unref(tr);
  }

  static void applyBackgroundCss(ImageInstance& inst) {
    GdkDisplay* display = gdk_display_get_default();
    if (!display) return;
    if (!inst.cssProvider) {
      inst.cssProvider = gtk_css_provider_new();
      gtk_style_context_add_provider_for_display(
        display, GTK_STYLE_PROVIDER(inst.cssProvider), GTK_STYLE_PROVIDER_PRIORITY_APPLICATION
      );
    }
    std::string css = "fixed." + inst.cssClass + " { background-color: " +
                      argbToCssRgba(inst.bgArgb) + "; }\n";
    loadCssString(inst.cssProvider, css);
  }

  static void onZoomBeginCb(GtkGesture* /*gesture*/, GdkEventSequence* /*seq*/, gpointer userData) {
    auto* inst = static_cast<ImageInstance*>(userData);
    if (inst) inst->zoomStart = inst->zoom;
  }

  static void onZoomChangedCb(GtkGestureZoom* /*gesture*/, gdouble scale, gpointer userData) {
    auto* inst = static_cast<ImageInstance*>(userData);
    if (!inst) return;
    inst->zoom = std::clamp(inst->zoomStart * static_cast<float>(scale), inst->minZoom, inst->maxZoom);
    applyTransform(*inst);
  }

  static void onDragBeginCb(
    GtkGestureDrag* /*gesture*/,
    gdouble /*startX*/,
    gdouble /*startY*/,
    gpointer userData
  ) {
    auto* inst = static_cast<ImageInstance*>(userData);
    if (!inst) return;
    inst->panStartX = inst->panX;
    inst->panStartY = inst->panY;
  }

  static void onDragUpdateCb(
    GtkGestureDrag* /*gesture*/,
    gdouble offsetX,
    gdouble offsetY,
    gpointer userData
  ) {
    auto* inst = static_cast<ImageInstance*>(userData);
    if (!inst || inst->zoom <= inst->minZoom + 0.01f) return;
    inst->panX = inst->panStartX + static_cast<float>(offsetX);
    inst->panY = inst->panStartY + static_cast<float>(offsetY);
    applyTransform(*inst);
  }

  static void onClickPressedCb(
    GtkGestureClick* /*gesture*/,
    gint nPress,
    gdouble /*x*/,
    gdouble /*y*/,
    gpointer userData
  ) {
    auto* inst = static_cast<ImageInstance*>(userData);
    if (!inst || !inst->alive.load()) return;
    if (nPress == 2) {
      if (inst->zoom > inst->minZoom + 0.05f) {
        inst->zoom = inst->minZoom;
        inst->panX = 0.0f;
        inst->panY = 0.0f;
      } else {
        inst->zoom = std::min(inst->maxZoom, 2.0f);
      }
      applyTransform(*inst);
    } else if (nPress == 1 && inst->owner && inst->owner->eventCallback_) {
      inst->chromeVisible = !inst->chromeVisible;
      inst->owner->eventCallback_(inst->nodeId, "toggleChrome", inst->chromeVisible ? "1" : "0");
    }
  }

  static gboolean onScrollZoomCb(
    GtkEventControllerScroll* /*ctrl*/,
    gdouble /*dx*/,
    gdouble dy,
    gpointer userData
  ) {
    auto* inst = static_cast<ImageInstance*>(userData);
    if (!inst || std::fabs(dy) < 1e-4) return FALSE;
    float factor = dy < 0.0 ? 1.15f : (1.0f / 1.15f);
    inst->zoom = std::clamp(inst->zoom * factor, inst->minZoom, inst->maxZoom);
    applyTransform(*inst);
    return TRUE;
  }

  static gboolean idleDeliverTextureCb(gpointer userData) {
    auto* msg = static_cast<IdleTextureDelivery*>(userData);
    if (msg) {
      auto locked = msg->weak.lock();
      if (locked && locked->alive.load() && locked->loadGen.load() == msg->gen &&
          locked->picture && msg->texture) {
        gtk_picture_set_paintable(GTK_PICTURE(locked->picture), GDK_PAINTABLE(msg->texture));
      }
      if (msg->texture) g_object_unref(msg->texture);
      delete msg;
    }
    return G_SOURCE_REMOVE;
  }

  static void onGioFileLoadedCb(GObject* sourceObj, GAsyncResult* res, gpointer userData) {
    std::unique_ptr<GioLoadCtx> ctx(static_cast<GioLoadCtx*>(userData));
    char* contents = nullptr;
    gsize length = 0;
    GError* err = nullptr;
    gboolean ok = g_file_load_contents_finish(G_FILE(sourceObj), res, &contents, &length, nullptr, &err);
    if (err) g_error_free(err);
    if (!ok || !contents || length == 0) {
      if (contents) g_free(contents);
      return;
    }
    auto locked = ctx->weak.lock();
    if (locked && locked->alive.load() && locked->loadGen.load() == ctx->gen && locked->picture) {
      GdkTexture* tex = decodeTextureFromBytes(reinterpret_cast<const uint8_t*>(contents), length);
      if (tex) {
        gtk_picture_set_paintable(GTK_PICTURE(locked->picture), GDK_PAINTABLE(tex));
        g_object_unref(tex);
      }
    }
    g_free(contents);
  }

  void loadCurrentImage(const std::shared_ptr<ImageInstance>& inst) {
    if (!inst || inst->items.empty()) return;
    const auto& item = inst->items[static_cast<size_t>(inst->currentIndex)];
    std::string url = item.fullsize.empty() ? item.thumb : item.fullsize;
    if (url.empty()) return;

    uint64_t gen = inst->loadGen.fetch_add(1) + 1;
    inst->zoom = inst->minZoom;
    inst->panX = 0.0f;
    inst->panY = 0.0f;
    applyTransform(*inst);

    if (inst->cancellable) {
      g_cancellable_cancel(inst->cancellable);
      g_object_unref(inst->cancellable);
      inst->cancellable = nullptr;
    }

    if (url.rfind("data:", 0) == 0) {
      size_t comma = url.find(',');
      if (comma != std::string::npos) {
        gsize outLen = 0;
        guchar* decoded = g_base64_decode(url.c_str() + comma + 1, &outLen);
        if (decoded) {
          GdkTexture* tex = decodeTextureFromBytes(decoded, outLen);
          g_free(decoded);
          if (tex) {
            gtk_picture_set_paintable(GTK_PICTURE(inst->picture), GDK_PAINTABLE(tex));
            g_object_unref(tex);
          }
        }
      }
      return;
    }

    if (isRemoteUri(url) && getCurlApi().ok) {
      std::weak_ptr<ImageInstance> weak = inst;
      std::thread([weak, url, gen]() {
        std::vector<uint8_t> bytes;
        if (!fetchHttpViaCurl(url, bytes)) return;
        GdkTexture* tex = decodeTextureFromBytes(bytes.data(), bytes.size());
        if (!tex) return;
        auto* delivery = new IdleTextureDelivery{ weak, gen, tex };
        g_idle_add(idleDeliverTextureCb, delivery);
      }).detach();
      return;
    }

    GFile* file = createGFileForSource(url);
    if (!file) return;
    inst->cancellable = g_cancellable_new();
    auto* ctx = new GioLoadCtx{ inst, gen };
    g_file_load_contents_async(file, inst->cancellable, onGioFileLoadedCb, ctx);
    g_object_unref(file);
  }

  ns::desktop::NsDesktopEngine* engine_ = nullptr;
  ns::desktop::NsPluginValueEventFn eventCallback_;
  std::unordered_map<uint32_t, std::shared_ptr<ImageInstance>> instances_;
};

void nsRegisterPlugin(ns::desktop::NsDesktopPluginRegistry& registry) {
  registry.registerPlugin(std::make_shared<NsGtk4VideoPlayerPlugin>());
  registry.registerPlugin(std::make_shared<NsGtk4ImageViewerPlugin>());
}

} // namespace ns::media

using ns::media::NsGtk4ImageViewerPlugin;
using ns::media::NsGtk4VideoPlayerPlugin;

// Zero-manifest plugin registration macros discovered by @ns-experiment/vite-plugin
NS_REGISTER_WIDGET_PLUGIN("ns/VideoPlayer", NsGtk4VideoPlayerPlugin)
NS_REGISTER_WIDGET_PLUGIN("ns/ImageViewer", NsGtk4ImageViewerPlugin)
