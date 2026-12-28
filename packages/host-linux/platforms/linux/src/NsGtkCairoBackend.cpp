#include "NsDesktopEngine.h"
#include "NsPlatformBackend.h"

#include <cairo.h>
#include <gdk-pixbuf/gdk-pixbuf.h>
#include <gdk/gdkkeysyms.h>
#include <gtk/gtk.h>
#include <pango/pangocairo.h>

#include <algorithm>
#include <chrono>
#include <cmath>
#include <cstdint>
#include <cstring>
#include <memory>
#include <string>
#include <unordered_map>
#include <vector>

namespace ns::desktop {

namespace {

constexpr double kPi = 3.14159265358979323846;
constexpr const char* kDefaultLinuxFontFamily = "Ubuntu Sans, Ubuntu, DejaVu Sans, Sans";

bool gGtkInitialized = false;
bool gGtkInitOk = false;

float clamp01(float v) {
  return v < 0.0f ? 0.0f : (v > 1.0f ? 1.0f : v);
}

struct CairoSurfacePtr {
  cairo_surface_t* ptr = nullptr;

  CairoSurfacePtr() = default;
  explicit CairoSurfacePtr(cairo_surface_t* s) : ptr(s) {}
  ~CairoSurfacePtr() { reset(); }

  CairoSurfacePtr(const CairoSurfacePtr&) = delete;
  CairoSurfacePtr& operator=(const CairoSurfacePtr&) = delete;

  CairoSurfacePtr(CairoSurfacePtr&& other) noexcept : ptr(other.ptr) {
    other.ptr = nullptr;
  }
  CairoSurfacePtr& operator=(CairoSurfacePtr&& other) noexcept {
    if (this != &other) {
      reset();
      ptr = other.ptr;
      other.ptr = nullptr;
    }
    return *this;
  }

  void reset(cairo_surface_t* next = nullptr) {
    if (ptr) cairo_surface_destroy(ptr);
    ptr = next;
  }

  cairo_surface_t* get() const { return ptr; }
  explicit operator bool() const { return ptr != nullptr; }
};

void applyCrispFontOptions(cairo_t* cr) {
  if (!cr) return;
  cairo_set_antialias(cr, CAIRO_ANTIALIAS_DEFAULT);
  cairo_font_options_t* fopts = cairo_font_options_create();
  cairo_font_options_set_antialias(fopts, CAIRO_ANTIALIAS_GRAY);
  cairo_font_options_set_hint_style(fopts, CAIRO_HINT_STYLE_SLIGHT);
  cairo_font_options_set_hint_metrics(fopts, CAIRO_HINT_METRICS_ON);
  cairo_set_font_options(cr, fopts);
  cairo_font_options_destroy(fopts);
}

void setCairoColor(cairo_t* cr, NsColorRgba rgba, float opacityMul) {
  double r = static_cast<double>(rgba.r()) / 255.0;
  double g = static_cast<double>(rgba.g()) / 255.0;
  double b = static_cast<double>(rgba.b()) / 255.0;
  double a = (static_cast<double>(rgba.a()) / 255.0) * static_cast<double>(clamp01(opacityMul));
  cairo_set_source_rgba(cr, r, g, b, a);
}

void addRoundedRectPath(cairo_t* cr, double x, double y, double w, double h, double rx, double ry) {
  if (w <= 0.0 || h <= 0.0) return;
  double rad = std::min(std::min(rx, ry), std::min(w, h) * 0.5);
  if (rad <= 0.05) {
    cairo_rectangle(cr, x, y, w, h);
    return;
  }
  cairo_new_sub_path(cr);
  cairo_arc(cr, x + w - rad, y + rad, rad, -kPi * 0.5, 0.0);
  cairo_arc(cr, x + w - rad, y + h - rad, rad, 0.0, kPi * 0.5);
  cairo_arc(cr, x + rad, y + h - rad, rad, kPi * 0.5, kPi);
  cairo_arc(cr, x + rad, y + rad, rad, kPi, kPi * 1.5);
  cairo_close_path(cr);
}

PangoLayout* createConfiguredPangoLayout(
  cairo_t* cr,
  const std::string& text,
  const NsTextStyle& style,
  float maxWidth
) {
  if (!cr) return nullptr;
  PangoLayout* layout = pango_cairo_create_layout(cr);
  if (!layout) return nullptr;

  PangoFontDescription* desc = pango_font_description_new();
  const char* fam = style.fontFamily.empty() ? kDefaultLinuxFontFamily : style.fontFamily.c_str();
  pango_font_description_set_family(desc, fam);

  // Absolute pixel size aligns CSS/DIP fontSize 1:1 with DirectWrite
  double pxSize = style.fontSize > 0.0f ? static_cast<double>(style.fontSize) : 14.0;
  pango_font_description_set_absolute_size(desc, pxSize * static_cast<double>(PANGO_SCALE));

  int weight = std::clamp(style.fontWeight > 0 ? style.fontWeight : 400, 100, 900);
  pango_font_description_set_weight(desc, static_cast<PangoWeight>(weight));
  pango_font_description_set_style(desc, style.italic ? PANGO_STYLE_ITALIC : PANGO_STYLE_NORMAL);
  pango_layout_set_font_description(layout, desc);
  pango_font_description_free(desc);

  if (style.textAlign == 1) {
    pango_layout_set_alignment(layout, PANGO_ALIGN_CENTER);
  } else if (style.textAlign == 2) {
    pango_layout_set_alignment(layout, PANGO_ALIGN_RIGHT);
  } else {
    pango_layout_set_alignment(layout, PANGO_ALIGN_LEFT);
  }

  if (maxWidth > 0.0f && std::isfinite(maxWidth)) {
    pango_layout_set_width(layout, static_cast<int>(std::ceil(maxWidth * static_cast<float>(PANGO_SCALE))));
    if (style.textWrap) {
      pango_layout_set_wrap(layout, PANGO_WRAP_WORD_CHAR);
      if (style.maxLines > 0) {
        pango_layout_set_height(layout, -style.maxLines);
        pango_layout_set_ellipsize(layout, PANGO_ELLIPSIZE_END);
      }
    } else {
      pango_layout_set_single_paragraph_mode(layout, TRUE);
      pango_layout_set_ellipsize(layout, PANGO_ELLIPSIZE_END);
    }
  } else {
    pango_layout_set_width(layout, -1);
  }

  pango_layout_set_text(layout, text.data(), static_cast<int>(text.size()));
  return layout;
}

bool decodeBase64DataUri(const std::string& uri, std::vector<uint8_t>& out) {
  size_t comma = uri.find(',');
  if (comma == std::string::npos) return false;
  static const int8_t kDec[128] = {
    -1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,
    -1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,62,-1,-1,-1,63,52,53,54,55,56,57,58,59,60,61,-1,-1,-1,-1,-1,-1,
    -1, 0, 1, 2, 3, 4, 5, 6, 7, 8, 9,10,11,12,13,14,15,16,17,18,19,20,21,22,23,24,25,-1,-1,-1,-1,-1,
    -1,26,27,28,29,30,31,32,33,34,35,36,37,38,39,40,41,42,43,44,45,46,47,48,49,50,51,-1,-1,-1,-1,-1
  };
  uint32_t buf = 0;
  int bits = 0;
  for (size_t i = comma + 1; i < uri.size(); ++i) {
    unsigned char c = static_cast<unsigned char>(uri[i]);
    if (c >= 128) continue;
    int8_t v = kDec[c];
    if (v < 0) continue;
    buf = (buf << 6) | static_cast<uint32_t>(v);
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      out.push_back(static_cast<uint8_t>((buf >> bits) & 0xffu));
    }
  }
  return !out.empty();
}

cairo_surface_t* surfaceFromPixbuf(GdkPixbuf* pb) {
  if (!pb) return nullptr;
  int w = gdk_pixbuf_get_width(pb);
  int h = gdk_pixbuf_get_height(pb);
  int nch = gdk_pixbuf_get_n_channels(pb);
  int rowstride = gdk_pixbuf_get_rowstride(pb);
  const guchar* srcPixels = gdk_pixbuf_get_pixels(pb);
  if (w <= 0 || h <= 0 || !srcPixels) return nullptr;

  cairo_surface_t* surf = cairo_image_surface_create(CAIRO_FORMAT_ARGB32, w, h);
  if (cairo_surface_status(surf) != CAIRO_STATUS_SUCCESS) {
    cairo_surface_destroy(surf);
    return nullptr;
  }
  cairo_surface_flush(surf);
  uint8_t* dstData = cairo_image_surface_get_data(surf);
  int dstStride = cairo_image_surface_get_stride(surf);

  for (int y = 0; y < h; ++y) {
    const guchar* srow = srcPixels + y * rowstride;
    uint32_t* drow = reinterpret_cast<uint32_t*>(dstData + y * dstStride);
    for (int x = 0; x < w; ++x) {
      uint32_t r = srow[x * nch + 0];
      uint32_t g = srow[x * nch + 1];
      uint32_t b = srow[x * nch + 2];
      uint32_t a = (nch >= 4) ? srow[x * nch + 3] : 255u;
      // Cairo ARGB32 uses native-endian premultiplied ARGB
      uint32_t pr = (r * a + 127u) / 255u;
      uint32_t pg = (g * a + 127u) / 255u;
      uint32_t pb_ = (b * a + 127u) / 255u;
      drow[x] = (a << 24) | (pr << 16) | (pg << 8) | pb_;
    }
  }
  cairo_surface_mark_dirty(surf);
  return surf;
}

struct PngMemReader {
  const uint8_t* data;
  size_t size;
  size_t offset;
};

cairo_status_t readPngFromMemory(void* closure, unsigned char* data, unsigned int length) {
  auto* r = static_cast<PngMemReader*>(closure);
  if (!r || r->offset + length > r->size) return CAIRO_STATUS_READ_ERROR;
  std::memcpy(data, r->data + r->offset, length);
  r->offset += length;
  return CAIRO_STATUS_SUCCESS;
}

cairo_surface_t* decodeImageSurface(const std::string& src) {
  if (src.empty()) return nullptr;
  cairo_surface_t* surf = nullptr;

  if (src.rfind("data:", 0) == 0) {
    std::vector<uint8_t> bytes;
    if (decodeBase64DataUri(src, bytes)) {
      // Fast path: Cairo PNG stream reader
      if (bytes.size() >= 8 && bytes[0] == 0x89 && bytes[1] == 'P' && bytes[2] == 'N' && bytes[3] == 'G') {
        PngMemReader reader{bytes.data(), bytes.size(), 0};
        cairo_surface_t* pngSurf = cairo_image_surface_create_from_png_stream(readPngFromMemory, &reader);
        if (pngSurf && cairo_surface_status(pngSurf) == CAIRO_STATUS_SUCCESS) {
          surf = pngSurf;
        } else if (pngSurf) {
          cairo_surface_destroy(pngSurf);
        }
      }
      // Fallback: GdkPixbufLoader (JPEG, WebP, GIF, etc.)
      if (!surf) {
        GdkPixbufLoader* loader = gdk_pixbuf_loader_new();
        if (loader) {
          if (gdk_pixbuf_loader_write(loader, bytes.data(), bytes.size(), nullptr)) {
            gdk_pixbuf_loader_close(loader, nullptr);
            GdkPixbuf* pb = gdk_pixbuf_loader_get_pixbuf(loader);
            if (pb) surf = surfaceFromPixbuf(pb);
          }
          g_object_unref(loader);
        }
      }
    }
  } else {
    std::string filePath = src;
    if (filePath.rfind("file://", 0) == 0) filePath = filePath.substr(7);

    cairo_surface_t* pngSurf = cairo_image_surface_create_from_png(filePath.c_str());
    if (pngSurf && cairo_surface_status(pngSurf) == CAIRO_STATUS_SUCCESS) {
      surf = pngSurf;
    } else {
      if (pngSurf) cairo_surface_destroy(pngSurf);
      GError* err = nullptr;
      GdkPixbuf* pb = gdk_pixbuf_new_from_file(filePath.c_str(), &err);
      if (pb) {
        surf = surfaceFromPixbuf(pb);
        g_object_unref(pb);
      }
      if (err) g_error_free(err);
    }
  }

  return surf;
}

class CairoImageCache {
public:
  cairo_surface_t* get(const std::string& src) {
    if (src.empty()) return nullptr;
    auto it = cache_.find(src);
    if (it != cache_.end()) {
      return it->second.get();
    }
    CairoSurfacePtr decoded(decodeImageSurface(src));
    cairo_surface_t* raw = decoded.get();
    cache_.emplace(src, std::move(decoded));
    return raw;
  }

  bool measure(const std::string& src, float& outWidth, float& outHeight) {
    cairo_surface_t* surf = get(src);
    if (!surf) return false;
    outWidth = static_cast<float>(cairo_image_surface_get_width(surf));
    outHeight = static_cast<float>(cairo_image_surface_get_height(surf));
    return outWidth > 0.0f && outHeight > 0.0f;
  }

  void clear() { cache_.clear(); }

private:
  std::unordered_map<std::string, CairoSurfacePtr> cache_;
};

/* ============================================================================
 * PangoCairo NsTextMeasurer Implementation
 * ============================================================================ */

class PangoCairoTextMeasurer final : public NsTextMeasurer {
public:
  PangoCairoTextMeasurer() = default;
  ~PangoCairoTextMeasurer() override { release(); }

  PangoCairoTextMeasurer(const PangoCairoTextMeasurer&) = delete;
  PangoCairoTextMeasurer& operator=(const PangoCairoTextMeasurer&) = delete;

  void release() {
    if (cr_) {
      cairo_destroy(cr_);
      cr_ = nullptr;
    }
    if (surface_) {
      cairo_surface_destroy(surface_);
      surface_ = nullptr;
    }
  }

  NsTextMetrics measureText(
    const std::string& text,
    const NsTextStyle& style,
    float maxWidth
  ) override {
    ensureContext();
    float fs = style.fontSize > 0.0f ? style.fontSize : 14.0f;
    NsTextMetrics m{0.0f, std::ceil(fs * 1.25f)};
    if (!cr_) {
      m.width = std::max(1.0f, static_cast<float>(utf8::countCodepoints(text))) * fs * 0.56f;
      m.height = fs * 1.35f;
      return m;
    }

    bool wrap = style.textWrap && std::isfinite(maxWidth) && maxWidth > 0.0f;
    PangoLayout* layout = createConfiguredPangoLayout(cr_, text, style, wrap ? maxWidth : -1.0f);
    if (!layout) return m;

    PangoRectangle logical{};
    pango_layout_get_extents(layout, nullptr, &logical);
    m.width = std::ceil(static_cast<float>(logical.width) / static_cast<float>(PANGO_SCALE));
    m.height = std::max(
      std::ceil(static_cast<float>(logical.height) / static_cast<float>(PANGO_SCALE)),
      std::ceil(fs * 1.25f)
    );
    g_object_unref(layout);
    return m;
  }

  float measureCaretX(
    const std::string& text,
    size_t utf8BytePos,
    const NsTextStyle& style,
    float maxWidth
  ) override {
    if (utf8BytePos == 0 || text.empty()) return 0.0f;
    ensureContext();
    if (!cr_) {
      return NsTextMeasurer::measureCaretX(text, utf8BytePos, style, maxWidth);
    }

    PangoLayout* layout = createConfiguredPangoLayout(cr_, text, style, maxWidth);
    if (!layout) return 0.0f;

    int byteIndex = static_cast<int>(std::min(utf8BytePos, text.size()));
    PangoRectangle strongPos{};
    pango_layout_get_cursor_pos(layout, byteIndex, &strongPos, nullptr);
    float caretX = static_cast<float>(strongPos.x) / static_cast<float>(PANGO_SCALE);
    g_object_unref(layout);
    return caretX;
  }

private:
  void ensureContext() {
    if (cr_) return;
    surface_ = cairo_image_surface_create(CAIRO_FORMAT_ARGB32, 1, 1);
    cr_ = cairo_create(surface_);
    applyCrispFontOptions(cr_);
  }

  cairo_surface_t* surface_ = nullptr;
  cairo_t* cr_ = nullptr;
};

/* ============================================================================
 * Cairo + PangoCairo + GdkPixbuf NsCanvas2D Implementation
 * ============================================================================ */

class CairoCanvas2D final : public NsCanvas2D {
public:
  CairoCanvas2D(cairo_t* cr, float vpW, float vpH, CairoImageCache& imageCache, bool darkMode)
    : cr_(cr), vpW_(vpW), vpH_(vpH), imageCache_(imageCache), darkMode_(darkMode) {
    cairo_save(cr_);
    applyCrispFontOptions(cr_);
    cairo_get_matrix(cr_, &baseMatrix_);
    opacityStack_.push_back(1.0f);
  }

  ~CairoCanvas2D() override {
    cairo_restore(cr_);
  }

  void clear(NsColorRgba rgba) override {
    cairo_save(cr_);
    cairo_set_matrix(cr_, &baseMatrix_);
    setCairoColor(cr_, rgba, 1.0f);
    cairo_rectangle(cr_, 0.0, 0.0, static_cast<double>(vpW_), static_cast<double>(vpH_));
    cairo_fill(cr_);
    cairo_restore(cr_);
  }

  void fillRoundedRect(
    float x, float y, float w, float h, float rx, float ry, NsColorRgba rgba
  ) override {
    if (w <= 0.0f || h <= 0.0f) return;
    setCairoColor(cr_, rgba, currentOpacity());
    addRoundedRectPath(cr_, x, y, w, h, rx, ry);
    cairo_fill(cr_);
  }

  void strokeRoundedRect(
    float x, float y, float w, float h, float rx, float ry, float width, NsColorRgba rgba
  ) override {
    if (w <= 0.0f || h <= 0.0f || width <= 0.0f) return;
    setCairoColor(cr_, rgba, currentOpacity());
    cairo_set_line_width(cr_, static_cast<double>(width));
    addRoundedRectPath(cr_, x, y, w, h, rx, ry);
    cairo_stroke(cr_);
  }

  void fillCircle(float cx, float cy, float r, NsColorRgba rgba) override {
    if (r <= 0.0f) return;
    setCairoColor(cr_, rgba, currentOpacity());
    cairo_new_sub_path(cr_);
    cairo_arc(cr_, cx, cy, r, 0.0, 2.0 * kPi);
    cairo_fill(cr_);
  }

  void strokeCircle(float cx, float cy, float r, float width, NsColorRgba rgba) override {
    if (r <= 0.0f || width <= 0.0f) return;
    setCairoColor(cr_, rgba, currentOpacity());
    cairo_set_line_width(cr_, static_cast<double>(width));
    cairo_new_sub_path(cr_);
    cairo_arc(cr_, cx, cy, r, 0.0, 2.0 * kPi);
    cairo_stroke(cr_);
  }

  void strokeArc(
    float cx, float cy, float r, float startRad, float sweepRad, float width, NsColorRgba rgba
  ) override {
    if (r <= 0.0f || width <= 0.0f) return;
    setCairoColor(cr_, rgba, currentOpacity());
    cairo_set_line_width(cr_, static_cast<double>(width));
    cairo_set_line_cap(cr_, CAIRO_LINE_CAP_ROUND);
    cairo_new_sub_path(cr_);
    cairo_arc(cr_, cx, cy, r, startRad, startRad + sweepRad);
    cairo_stroke(cr_);
    cairo_set_line_cap(cr_, CAIRO_LINE_CAP_BUTT);
  }

  void drawText(
    const std::string& text,
    float x,
    float y,
    float w,
    float h,
    const NsTextStyle& style,
    NsColorRgba rgba
  ) override {
    if (text.empty() || w <= 0.0f || h <= 0.0f) return;
    PangoLayout* layout = createConfiguredPangoLayout(cr_, text, style, w);
    if (!layout) return;

    PangoRectangle logical{};
    pango_layout_get_extents(layout, nullptr, &logical);
    double textH = static_cast<double>(logical.height) / static_cast<double>(PANGO_SCALE);
    if (textH <= 0.0) {
      double fs = style.fontSize > 0.0f ? static_cast<double>(style.fontSize) : 14.0;
      textH = fs * 1.25;
    }

    double ty = static_cast<double>(y);
    if (style.verticalAlign == 2) {
      ty = static_cast<double>(y) + std::max(0.0, static_cast<double>(h) - textH);
    } else if (style.verticalAlign == 1) {
      ty = static_cast<double>(y) + (static_cast<double>(h) - textH) * 0.5;
    }

    setCairoColor(cr_, rgba, currentOpacity());
    cairo_move_to(cr_, static_cast<double>(x), ty);
    pango_cairo_show_layout(cr_, layout);
    g_object_unref(layout);
  }

  void drawImage(
    const std::string& src,
    float x,
    float y,
    float w,
    float h,
    int stretch,
    float cornerRadius
  ) override {
    if (w <= 0.0f || h <= 0.0f) return;
    cairo_surface_t* surf = imageCache_.get(src);
    if (!surf) {
      NsColorRgba placeholder(darkMode_ ? 0x2a2a32ffu : 0xe5e7ebffu);
      fillRoundedRect(x, y, w, h, std::max(cornerRadius, 4.0f), std::max(cornerRadius, 4.0f), placeholder);
      return;
    }

    double sw = static_cast<double>(cairo_image_surface_get_width(surf));
    double sh = static_cast<double>(cairo_image_surface_get_height(surf));
    if (sw <= 0.0 || sh <= 0.0) return;

    double dx = static_cast<double>(x);
    double dy = static_cast<double>(y);
    double dw = static_cast<double>(w);
    double dh = static_cast<double>(h);
    if (stretch == 0) { // none
      dw = sw;
      dh = sh;
    } else if (stretch == 1) { // aspectFit
      double s = std::min(static_cast<double>(w) / sw, static_cast<double>(h) / sh);
      dw = sw * s;
      dh = sh * s;
      dx = static_cast<double>(x) + (static_cast<double>(w) - dw) * 0.5;
      dy = static_cast<double>(y) + (static_cast<double>(h) - dh) * 0.5;
    } else if (stretch == 2) { // aspectFill
      double s = std::max(static_cast<double>(w) / sw, static_cast<double>(h) / sh);
      dw = sw * s;
      dh = sh * s;
      dx = static_cast<double>(x) + (static_cast<double>(w) - dw) * 0.5;
      dy = static_cast<double>(y) + (static_cast<double>(h) - dh) * 0.5;
    }

    cairo_save(cr_);
    addRoundedRectPath(cr_, x, y, w, h, cornerRadius, cornerRadius);
    cairo_clip(cr_);
    cairo_translate(cr_, dx, dy);
    cairo_scale(cr_, dw / sw, dh / sh);
    cairo_set_source_surface(cr_, surf, 0.0, 0.0);
    cairo_pattern_set_extend(cairo_get_source(cr_), CAIRO_EXTEND_PAD);
    cairo_paint_with_alpha(cr_, static_cast<double>(currentOpacity()));
    cairo_restore(cr_);
  }

  void pushClip(float x, float y, float w, float h, float radius) override {
    cairo_save(cr_);
    addRoundedRectPath(cr_, x, y, std::max(0.0f, w), std::max(0.0f, h), radius, radius);
    cairo_clip(cr_);
  }

  void popClip() override {
    cairo_restore(cr_);
  }

  void pushTransform(
    float tx, float ty, float sx, float sy, float rotDeg, float ox, float oy
  ) override {
    cairo_matrix_t prev{};
    cairo_get_matrix(cr_, &prev);
    matrixStack_.push_back(prev);

    NsMat2D local = NsMat2D::fromTransform(tx, ty, sx, sy, rotDeg, ox, oy);
    cairo_matrix_t m{};
    cairo_matrix_init(&m, local.xx, local.yx, local.xy, local.yy, local.x0, local.y0);
    cairo_transform(cr_, &m);
  }

  void popTransform() override {
    if (matrixStack_.empty()) return;
    cairo_matrix_t prev = matrixStack_.back();
    matrixStack_.pop_back();
    cairo_set_matrix(cr_, &prev);
  }

  void pushOpacity(float alpha) override {
    opacityStack_.push_back(currentOpacity() * clamp01(alpha));
  }

  void popOpacity() override {
    if (opacityStack_.size() > 1) {
      opacityStack_.pop_back();
    }
  }

private:
  float currentOpacity() const {
    return opacityStack_.empty() ? 1.0f : opacityStack_.back();
  }

  cairo_t* cr_;
  float vpW_;
  float vpH_;
  CairoImageCache& imageCache_;
  bool darkMode_;
  cairo_matrix_t baseMatrix_{};
  std::vector<cairo_matrix_t> matrixStack_;
  std::vector<float> opacityStack_;
};

/* ============================================================================
 * GTK4 NsDesktopWindowBackend Implementation
 * ============================================================================ */

class GtkCairoWindowBackend final : public NsDesktopWindowBackend {
public:
  explicit GtkCairoWindowBackend(NsDesktopEngine* engine) : engine_(engine) {}

  ~GtkCairoWindowBackend() override {
    destroyWindow();
  }

  bool createWindow(const NsWindowCreateOptions& opts, std::string& errOut) override {
    if (open_) {
      errOut = "Window already created";
      return false;
    }

    minWidth_ = std::max(240, opts.minWidth);
    minHeight_ = std::max(180, opts.minHeight);
    darkMode_ = opts.darkMode;
    hidden_ = opts.hidden;
    clientWidthDip_ = static_cast<float>(std::max(160, opts.width));
    clientHeightDip_ = static_cast<float>(std::max(120, opts.height));
    requestedWidthDip_ = clientWidthDip_;
    requestedHeightDip_ = clientHeightDip_;
    createdAtMs_ = monotonicMs();

    if (!gGtkInitialized) {
      gGtkInitialized = true;
      // Default GSK_RENDERER=cairo when unset to avoid noisy Mesa/Zink EGL probing on WSLg
      g_setenv("GSK_RENDERER", "cairo", FALSE);
      gGtkInitOk = (gtk_init_check() != FALSE);
    }
    gtkAvailable_ = gGtkInitOk;

    if (gtkAvailable_) {
      GdkDisplay* display = gdk_display_get_default();
      if (display) {
        const char* typeName = g_type_name(G_OBJECT_TYPE(display));
        if (typeName && std::strstr(typeName, "Wayland") != nullptr) {
          displayBackend_ = "wayland";
        } else if (typeName && std::strstr(typeName, "X11") != nullptr) {
          displayBackend_ = "x11";
        } else if (typeName) {
          displayBackend_ = typeName;
        }
      }

      applyGtkDarkMode();

      window_ = gtk_window_new();
      if (!window_) {
        errOut = "gtk_window_new() failed";
        return false;
      }

      gtk_window_set_title(GTK_WINDOW(window_), opts.title.c_str());
      gtk_window_set_default_size(
        GTK_WINDOW(window_),
        static_cast<int>(std::round(clientWidthDip_)),
        static_cast<int>(std::round(clientHeightDip_))
      );
      gtk_window_set_resizable(GTK_WINDOW(window_), TRUE);

      drawingArea_ = gtk_drawing_area_new();
      gtk_widget_set_size_request(drawingArea_, minWidth_, minHeight_);
      gtk_widget_set_hexpand(drawingArea_, TRUE);
      gtk_widget_set_vexpand(drawingArea_, TRUE);
      gtk_widget_set_focusable(drawingArea_, TRUE);
      gtk_drawing_area_set_draw_func(GTK_DRAWING_AREA(drawingArea_), staticDrawFunc, this, nullptr);
      gtk_window_set_child(GTK_WINDOW(window_), drawingArea_);

      g_signal_connect(window_, "close-request", G_CALLBACK(staticCloseRequestCb), this);
      g_signal_connect(window_, "destroy", G_CALLBACK(staticDestroyCb), this);
      g_signal_connect(drawingArea_, "resize", G_CALLBACK(staticResizeCb), this);

      // GTK4 Event Controllers
      GtkGesture* click = gtk_gesture_click_new();
      gtk_gesture_single_set_button(GTK_GESTURE_SINGLE(click), GDK_BUTTON_PRIMARY);
      g_signal_connect(click, "pressed", G_CALLBACK(staticClickPressedCb), this);
      g_signal_connect(click, "released", G_CALLBACK(staticClickReleasedCb), this);
      gtk_widget_add_controller(drawingArea_, GTK_EVENT_CONTROLLER(click));

      GtkEventController* motion = gtk_event_controller_motion_new();
      g_signal_connect(motion, "motion", G_CALLBACK(staticMotionCb), this);
      g_signal_connect(motion, "leave", G_CALLBACK(staticLeaveCb), this);
      gtk_widget_add_controller(drawingArea_, motion);

      GtkEventController* scroll = gtk_event_controller_scroll_new(GTK_EVENT_CONTROLLER_SCROLL_BOTH_AXES);
      g_signal_connect(scroll, "scroll", G_CALLBACK(staticScrollCb), this);
      gtk_widget_add_controller(drawingArea_, scroll);

      GtkEventController* key = gtk_event_controller_key_new();
      g_signal_connect(key, "key-pressed", G_CALLBACK(staticKeyPressedCb), this);
      gtk_widget_add_controller(window_, key);

      int scale = gtk_widget_get_scale_factor(window_);
      if (scale > 0) dpiScale_ = static_cast<float>(scale);

      if (!hidden_) {
        gtk_window_present(GTK_WINDOW(window_));
        for (int i = 0; i < 32 && g_main_context_iteration(nullptr, FALSE); ++i) {}
      }
    } else {
      displayBackend_ = "offscreen";
    }

    open_ = true;
    return true;
  }

  void destroyWindow() override {
    if (destroying_) return;
    destroying_ = true;
    open_ = false;

    if (drawingArea_) {
      gtk_drawing_area_set_draw_func(GTK_DRAWING_AREA(drawingArea_), nullptr, nullptr, nullptr);
      g_signal_handlers_disconnect_by_data(drawingArea_, this);
      drawingArea_ = nullptr;
    }
    if (window_) {
      GtkWidget* win = window_;
      window_ = nullptr;
      g_signal_handlers_disconnect_by_data(win, this);
      gtk_window_destroy(GTK_WINDOW(win));
      for (int i = 0; i < 16 && g_main_context_iteration(nullptr, FALSE); ++i) {}
    }

    imageCache_.clear();
    measurer_.release();
    destroying_ = false;
  }

  bool isOpen() const override { return open_; }

  void setTitle(const std::string& title) override {
    if (window_) {
      gtk_window_set_title(GTK_WINDOW(window_), title.c_str());
    }
  }

  void setDarkMode(bool dark) override {
    darkMode_ = dark;
    applyGtkDarkMode();
  }

  void resize(int width, int height) override {
    int w = std::max(minWidth_, width);
    int h = std::max(minHeight_, height);
    clientWidthDip_ = static_cast<float>(w);
    clientHeightDip_ = static_cast<float>(h);
    requestedWidthDip_ = clientWidthDip_;
    requestedHeightDip_ = clientHeightDip_;
    if (window_) {
      gtk_window_set_default_size(GTK_WINDOW(window_), w, h);
    }
  }

  bool pumpEvents() override {
    if (gtkAvailable_) {
      int maxIter = 64;
      while (maxIter-- > 0 && g_main_context_iteration(nullptr, FALSE)) {}
    }
    return open_;
  }

  void requestRedraw() override {
    if (drawingArea_) {
      gtk_widget_queue_draw(drawingArea_);
    }
  }

  void renderWith(NsDesktopEngine& /*engine*/) override {
    if (drawingArea_) {
      gtk_widget_queue_draw(drawingArea_);
      for (int i = 0; i < 8 && g_main_context_iteration(nullptr, FALSE); ++i) {}
    }
  }

  bool captureScreenshot(
    const std::string& pngPath, NsDesktopEngine& engine, std::string& errOut
  ) override {
    float vpW = engine.clientWidth() > 0.0f ? engine.clientWidth() : clientWidthDip_;
    float vpH = engine.clientHeight() > 0.0f ? engine.clientHeight() : clientHeightDip_;
    int pixW = std::max(1, static_cast<int>(std::round(vpW * dpiScale_)));
    int pixH = std::max(1, static_cast<int>(std::round(vpH * dpiScale_)));

    cairo_surface_t* surface = cairo_image_surface_create(CAIRO_FORMAT_ARGB32, pixW, pixH);
    if (!surface || cairo_surface_status(surface) != CAIRO_STATUS_SUCCESS) {
      if (surface) cairo_surface_destroy(surface);
      errOut = "cairo_image_surface_create failed";
      return false;
    }

    cairo_t* cr = cairo_create(surface);
    cairo_scale(cr, static_cast<double>(dpiScale_), static_cast<double>(dpiScale_));
    {
      CairoCanvas2D canvas(cr, vpW, vpH, imageCache_, engine.isDarkMode());
      engine.paintTree(canvas);
    }
    cairo_destroy(cr);

    cairo_status_t st = cairo_surface_write_to_png(surface, pngPath.c_str());
    cairo_surface_destroy(surface);

    if (st != CAIRO_STATUS_SUCCESS) {
      errOut = std::string("cairo_surface_write_to_png failed: ") +
               cairo_status_to_string(st) + " (" + pngPath + ")";
      return false;
    }
    return true;
  }

  float getDpiScale() const override { return dpiScale_; }
  std::string getDisplayBackend() const override { return displayBackend_; }
  float getWidth() const override { return clientWidthDip_; }
  float getHeight() const override { return clientHeightDip_; }
  NsTextMeasurer& textMeasurer() override { return measurer_; }

  NsThemeStyle getThemeStyle() const override { return NsThemeStyle::Adwaita; }

  void setCursor(NsCursorKind cursor) override {
    if (!drawingArea_) return;
    const char* name = "default";
    if (cursor == NsCursorKind::Text) name = "text";
    else if (cursor == NsCursorKind::Pointer) name = "pointer";
    if (lastCursorName_ != name) {
      lastCursorName_ = name;
      gtk_widget_set_cursor_from_name(drawingArea_, name);
    }
  }

  bool measureImage(const std::string& src, float& outWidth, float& outHeight) override {
    return imageCache_.measure(src, outWidth, outHeight);
  }

private:
  void applyGtkDarkMode() {
    if (!gtkAvailable_) return;
    GtkSettings* settings = gtk_settings_get_default();
    if (settings) {
      g_object_set(settings, "gtk-application-prefer-dark-theme", darkMode_ ? TRUE : FALSE, nullptr);
    }
  }

  static uint64_t monotonicMs() {
    using namespace std::chrono;
    return static_cast<uint64_t>(
      duration_cast<milliseconds>(steady_clock::now().time_since_epoch()).count());
  }

  /**
   * WSLg Weston RDP/RAIL occasionally delivers a transient 640x480 fallback xdg_toplevel
   * configure (~640x443 client area) right after window presentation before the client's
   * default size is honored. Ignore that transient shrink and re-assert the requested size.
   */
  bool isTransientWslgFallbackConfigure(int width, int height) {
    if (displayBackend_ != "wayland") return false;
    if (requestedWidthDip_ <= 640.0f) return false;
    if (width != 640 || height > 480) return false;
    if (monotonicMs() - createdAtMs_ > 1500ULL) return false;
    if (window_) {
      gtk_window_set_default_size(
        GTK_WINDOW(window_),
        static_cast<int>(std::round(requestedWidthDip_)),
        static_cast<int>(std::round(requestedHeightDip_))
      );
      gtk_widget_queue_resize(window_);
    }
    return true;
  }

  static void staticDrawFunc(
    GtkDrawingArea* /*area*/, cairo_t* cr, int width, int height, gpointer userData
  ) {
    auto* self = static_cast<GtkCairoWindowBackend*>(userData);
    if (!self || self->destroying_ || !self->engine_) return;
    if (width > 0 && height > 0 && !self->isTransientWslgFallbackConfigure(width, height)) {
      float fw = static_cast<float>(width);
      float fh = static_cast<float>(height);
      if (std::fabs(fw - self->clientWidthDip_) > 0.5f ||
          std::fabs(fh - self->clientHeightDip_) > 0.5f) {
        self->clientWidthDip_ = fw;
        self->clientHeightDip_ = fh;
        self->engine_->onResize(fw, fh);
      }
    }
    CairoCanvas2D canvas(
      cr, self->clientWidthDip_, self->clientHeightDip_, self->imageCache_, self->engine_->isDarkMode()
    );
    self->engine_->paintTree(canvas);
  }

  static void staticResizeCb(
    GtkDrawingArea* area, int width, int height, gpointer userData
  ) {
    auto* self = static_cast<GtkCairoWindowBackend*>(userData);
    if (!self || self->destroying_ || !self->engine_ || width <= 0 || height <= 0) return;

    int scale = gtk_widget_get_scale_factor(GTK_WIDGET(area));
    if (scale > 0) self->dpiScale_ = static_cast<float>(scale);

    if (self->isTransientWslgFallbackConfigure(width, height)) {
      return;
    }

    float fw = static_cast<float>(width);
    float fh = static_cast<float>(height);
    if (std::fabs(fw - self->clientWidthDip_) > 0.5f ||
        std::fabs(fh - self->clientHeightDip_) > 0.5f) {
      self->clientWidthDip_ = fw;
      self->clientHeightDip_ = fh;
      self->engine_->onResize(fw, fh);
    }
  }

  static gboolean staticCloseRequestCb(GtkWindow* /*win*/, gpointer userData) {
    auto* self = static_cast<GtkCairoWindowBackend*>(userData);
    if (!self || self->destroying_) return FALSE;
    self->open_ = false;
    if (self->engine_) {
      self->engine_->onCloseRequested();
    }
    return FALSE;
  }

  static void staticDestroyCb(GtkWidget* /*widget*/, gpointer userData) {
    auto* self = static_cast<GtkCairoWindowBackend*>(userData);
    if (!self) return;
    self->open_ = false;
    self->window_ = nullptr;
    self->drawingArea_ = nullptr;
  }

  static void staticClickPressedCb(
    GtkGestureClick* /*gesture*/, int /*nPress*/, double x, double y, gpointer userData
  ) {
    auto* self = static_cast<GtkCairoWindowBackend*>(userData);
    if (!self || self->destroying_ || !self->engine_) return;
    self->lastPointerX_ = static_cast<float>(x);
    self->lastPointerY_ = static_cast<float>(y);
    if (self->drawingArea_) {
      gtk_widget_grab_focus(self->drawingArea_);
    }
    self->engine_->onPointerDown(self->lastPointerX_, self->lastPointerY_);
  }

  static void staticClickReleasedCb(
    GtkGestureClick* /*gesture*/, int /*nPress*/, double x, double y, gpointer userData
  ) {
    auto* self = static_cast<GtkCairoWindowBackend*>(userData);
    if (!self || self->destroying_ || !self->engine_) return;
    self->lastPointerX_ = static_cast<float>(x);
    self->lastPointerY_ = static_cast<float>(y);
    self->engine_->onPointerUp(self->lastPointerX_, self->lastPointerY_);
  }

  static void staticMotionCb(
    GtkEventControllerMotion* /*ctrl*/, double x, double y, gpointer userData
  ) {
    auto* self = static_cast<GtkCairoWindowBackend*>(userData);
    if (!self || self->destroying_ || !self->engine_) return;
    self->lastPointerX_ = static_cast<float>(x);
    self->lastPointerY_ = static_cast<float>(y);
    self->engine_->onPointerMove(self->lastPointerX_, self->lastPointerY_);
  }

  static void staticLeaveCb(GtkEventControllerMotion* /*ctrl*/, gpointer userData) {
    auto* self = static_cast<GtkCairoWindowBackend*>(userData);
    if (!self || self->destroying_ || !self->engine_) return;
    self->engine_->onPointerLeave();
  }

  static gboolean staticScrollCb(
    GtkEventControllerScroll* /*ctrl*/, double dx, double dy, gpointer userData
  ) {
    auto* self = static_cast<GtkCairoWindowBackend*>(userData);
    if (!self || self->destroying_ || !self->engine_) return FALSE;
    // GTK4 reports +dy for scrolling down; NsDesktopEngine::onWheel expects -deltaY for scrolling down
    self->engine_->onWheel(
      self->lastPointerX_,
      self->lastPointerY_,
      static_cast<float>(-dy * 48.0),
      static_cast<float>(-dx * 48.0)
    );
    return TRUE;
  }

  static gboolean staticKeyPressedCb(
    GtkEventControllerKey* /*ctrl*/, guint keyval, guint /*keycode*/, GdkModifierType state, gpointer userData
  ) {
    auto* self = static_cast<GtkCairoWindowBackend*>(userData);
    if (!self || self->destroying_ || !self->engine_) return FALSE;
    if (!self->engine_->hasFocusedInput()) return FALSE;

    switch (keyval) {
      case GDK_KEY_BackSpace:
      case GDK_KEY_Delete:
      case GDK_KEY_Left:
      case GDK_KEY_Right:
      case GDK_KEY_Home:
      case GDK_KEY_End:
      case GDK_KEY_Escape:
      case GDK_KEY_Return:
      case GDK_KEY_KP_Enter:
        self->engine_->onKeyDown(static_cast<uint32_t>(keyval));
        return TRUE;
      default:
        break;
    }

    if ((state & (GDK_CONTROL_MASK | GDK_ALT_MASK | GDK_SUPER_MASK)) == 0) {
      guint32 uc = gdk_keyval_to_unicode(keyval);
      if (uc >= 32u && uc != 127u) {
        self->engine_->onCharInput(uc);
        return TRUE;
      }
    }
    return FALSE;
  }

  NsDesktopEngine* engine_ = nullptr;
  GtkWidget* window_ = nullptr;
  GtkWidget* drawingArea_ = nullptr;

  PangoCairoTextMeasurer measurer_;
  CairoImageCache imageCache_;

  bool gtkAvailable_ = false;
  bool open_ = false;
  bool hidden_ = false;
  bool darkMode_ = true;
  bool destroying_ = false;
  std::string displayBackend_ = "offscreen";
  std::string lastCursorName_;

  int minWidth_ = 480;
  int minHeight_ = 360;
  float clientWidthDip_ = 1200.0f;
  float clientHeightDip_ = 800.0f;
  float requestedWidthDip_ = 1200.0f;
  float requestedHeightDip_ = 800.0f;
  uint64_t createdAtMs_ = 0;
  float dpiScale_ = 1.0f;

  float lastPointerX_ = 0.0f;
  float lastPointerY_ = 0.0f;
};

} // namespace

std::unique_ptr<NsDesktopWindowBackend> nsCreatePlatformWindowBackend(NsDesktopEngine* engine) {
  return std::make_unique<GtkCairoWindowBackend>(engine);
}

} // namespace ns::desktop
