#include <cairo.h>
#include <gtk/gtk.h>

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

namespace ns::canvas {

namespace {

constexpr uint32_t kCnv1Magic = 0x31564E43u; // "CNV1"
constexpr uint16_t kCnv1Version = 1u;
constexpr size_t kCnv1HeaderBytes = 16u;
constexpr double kPi = 3.14159265358979323846;

// Canonical 1-based CanvasProp IDs matching packages/widgets/canvas/core/src/index.ts
enum CanvasPropId : uint16_t {
  PROP_WIDTH = 1,
  PROP_HEIGHT = 2,
  PROP_PIXEL_RATIO = 3,
  PROP_CONTEXT_TYPE = 4,
  PROP_REQUEST_FRAME = 5,
  PROP_COMMANDS = 6,
};

enum Cnv1Op : uint8_t {
  OP_CLEAR = 0x01,
  OP_SET_FILL_COLOR = 0x02,
  OP_SET_STROKE_COLOR = 0x03,
  OP_SET_LINE_WIDTH = 0x04,
  OP_SET_GLOBAL_ALPHA = 0x05,
  OP_SAVE = 0x06,
  OP_RESTORE = 0x07,
  OP_TRANSLATE = 0x08,
  OP_SCALE = 0x09,
  OP_ROTATE = 0x0A,
  OP_CLIP_RECT = 0x0B,
  OP_FILL_RECT = 0x0C,
  OP_STROKE_RECT = 0x0D,
  OP_FILL_ROUNDED_RECT = 0x0E,
  OP_FILL_CIRCLE = 0x0F,
  OP_STROKE_CIRCLE = 0x10,
  OP_DRAW_LINE = 0x11,
  OP_BEGIN_PATH = 0x12,
  OP_MOVE_TO = 0x13,
  OP_LINE_TO = 0x14,
  OP_QUAD_TO = 0x15,
  OP_CUBIC_TO = 0x16,
  OP_CLOSE_PATH = 0x17,
  OP_FILL_PATH = 0x18,
  OP_STROKE_PATH = 0x19,
};

inline uint16_t readU16LE(const uint8_t* p) {
  return static_cast<uint16_t>(static_cast<uint16_t>(p[0]) | (static_cast<uint16_t>(p[1]) << 8));
}

inline uint32_t readU32LE(const uint8_t* p) {
  return static_cast<uint32_t>(p[0])
       | (static_cast<uint32_t>(p[1]) << 8)
       | (static_cast<uint32_t>(p[2]) << 16)
       | (static_cast<uint32_t>(p[3]) << 24);
}

inline float readF32LE(const uint8_t* p) {
  uint32_t bits = readU32LE(p);
  float val = 0.0f;
  std::memcpy(&val, &bits, sizeof(float));
  return val;
}

inline float bitsToFloat(uint32_t bits) {
  float val = 0.0f;
  std::memcpy(&val, &bits, sizeof(float));
  return val;
}

inline void setCairoRgba(cairo_t* cr, uint32_t rgba, double globalAlpha) {
  double r = static_cast<double>((rgba >> 24) & 0xFFu) / 255.0;
  double g = static_cast<double>((rgba >> 16) & 0xFFu) / 255.0;
  double b = static_cast<double>((rgba >> 8) & 0xFFu) / 255.0;
  double a = (static_cast<double>(rgba & 0xFFu) / 255.0) * std::clamp(globalAlpha, 0.0, 1.0);
  cairo_set_source_rgba(cr, r, g, b, a);
}

std::vector<uint8_t> decodeBase64(const uint8_t* data, size_t len) {
  static constexpr int8_t kTable[256] = {
    -1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,
    -1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,
    -1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,62,-1,-1,-1,63,
    52,53,54,55,56,57,58,59,60,61,-1,-1,-1,-1,-1,-1,
    -1, 0, 1, 2, 3, 4, 5, 6, 7, 8, 9,10,11,12,13,14,
    15,16,17,18,19,20,21,22,23,24,25,-1,-1,-1,-1,-1,
    -1,26,27,28,29,30,31,32,33,34,35,36,37,38,39,40,
    41,42,43,44,45,46,47,48,49,50,51,-1,-1,-1,-1,-1,
    -1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,
    -1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,
    -1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,
    -1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,
    -1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,
    -1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,
    -1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,
    -1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,
  };
  std::vector<uint8_t> out;
  out.reserve((len * 3u) / 4u);
  int val = 0;
  int valb = -8;
  for (size_t i = 0; i < len; ++i) {
    int8_t d = kTable[data[i]];
    if (d == -1) {
      if (data[i] == '=') break;
      continue;
    }
    val = (val << 6) + d;
    valb += 6;
    if (valb >= 0) {
      out.push_back(static_cast<uint8_t>((val >> valb) & 0xFF));
      valb -= 8;
    }
  }
  return out;
}

struct CairoDrawState {
  uint32_t fillRgba = 0x000000FFu;
  uint32_t strokeRgba = 0x000000FFu;
  double lineWidth = 1.0;
  double globalAlpha = 1.0;
};

} // namespace

/**
 * Decodes and renders a single packed `CNV1` (`0x31564E43`) binary command buffer
 * directly into a Cairo context (`cairo_t*`). Exported for both `GtkDrawingArea`
 * and offscreen Cairo pixel tests.
 */
bool renderCnv1ToCairo(
  cairo_t* cr,
  const uint8_t* data,
  size_t len,
  int width,
  int height
) {
  (void)width;
  (void)height;
  if (!cr || !data || len < kCnv1HeaderBytes) return false;
  if (readU32LE(data) != kCnv1Magic) return false;
  if (readU16LE(data + 4) != kCnv1Version) return false;

  uint32_t expectedCount = readU32LE(data + 8);
  uint32_t byteLength = readU32LE(data + 12);
  if (byteLength < kCnv1HeaderBytes || byteLength > len) return false;

  cairo_save(cr);
  cairo_set_line_width(cr, 1.0);
  cairo_set_line_cap(cr, CAIRO_LINE_CAP_ROUND);
  cairo_set_line_join(cr, CAIRO_LINE_JOIN_ROUND);
  cairo_set_fill_rule(cr, CAIRO_FILL_RULE_WINDING);

  std::vector<CairoDrawState> stack;
  stack.reserve(16);
  stack.push_back(CairoDrawState{});

  size_t offset = kCnv1HeaderBytes;
  uint32_t executed = 0u;
  bool ok = true;

  while (offset < byteLength && ok) {
    uint8_t op = data[offset++];
    CairoDrawState& st = stack.back();

    switch (static_cast<Cnv1Op>(op)) {
      case OP_CLEAR: {
        if (offset + 4u > byteLength) { ok = false; break; }
        uint32_t rgba = readU32LE(data + offset);
        offset += 4u;
        cairo_save(cr);
        cairo_identity_matrix(cr);
        cairo_reset_clip(cr);
        cairo_set_operator(cr, CAIRO_OPERATOR_SOURCE);
        setCairoRgba(cr, rgba, 1.0);
        cairo_paint(cr);
        cairo_restore(cr);
        break;
      }
      case OP_SET_FILL_COLOR: {
        if (offset + 4u > byteLength) { ok = false; break; }
        st.fillRgba = readU32LE(data + offset);
        offset += 4u;
        break;
      }
      case OP_SET_STROKE_COLOR: {
        if (offset + 4u > byteLength) { ok = false; break; }
        st.strokeRgba = readU32LE(data + offset);
        offset += 4u;
        break;
      }
      case OP_SET_LINE_WIDTH: {
        if (offset + 4u > byteLength) { ok = false; break; }
        st.lineWidth = std::max(0.0, static_cast<double>(readF32LE(data + offset)));
        cairo_set_line_width(cr, st.lineWidth);
        offset += 4u;
        break;
      }
      case OP_SET_GLOBAL_ALPHA: {
        if (offset + 4u > byteLength) { ok = false; break; }
        st.globalAlpha = std::clamp(static_cast<double>(readF32LE(data + offset)), 0.0, 1.0);
        offset += 4u;
        break;
      }
      case OP_SAVE: {
        cairo_save(cr);
        stack.push_back(st);
        break;
      }
      case OP_RESTORE: {
        if (stack.size() <= 1u) { ok = false; break; }
        stack.pop_back();
        cairo_restore(cr);
        break;
      }
      case OP_TRANSLATE: {
        if (offset + 8u > byteLength) { ok = false; break; }
        double tx = static_cast<double>(readF32LE(data + offset));
        double ty = static_cast<double>(readF32LE(data + offset + 4u));
        offset += 8u;
        cairo_translate(cr, tx, ty);
        break;
      }
      case OP_SCALE: {
        if (offset + 8u > byteLength) { ok = false; break; }
        double sx = static_cast<double>(readF32LE(data + offset));
        double sy = static_cast<double>(readF32LE(data + offset + 4u));
        offset += 8u;
        cairo_scale(cr, sx, sy);
        break;
      }
      case OP_ROTATE: {
        if (offset + 4u > byteLength) { ok = false; break; }
        double rad = static_cast<double>(readF32LE(data + offset));
        offset += 4u;
        cairo_rotate(cr, rad);
        break;
      }
      case OP_CLIP_RECT: {
        if (offset + 16u > byteLength) { ok = false; break; }
        double x = static_cast<double>(readF32LE(data + offset));
        double y = static_cast<double>(readF32LE(data + offset + 4u));
        double w = static_cast<double>(readF32LE(data + offset + 8u));
        double h = static_cast<double>(readF32LE(data + offset + 12u));
        offset += 16u;
        cairo_new_path(cr);
        cairo_rectangle(cr, x, y, w, h);
        cairo_clip(cr);
        break;
      }
      case OP_FILL_RECT: {
        if (offset + 16u > byteLength) { ok = false; break; }
        double x = static_cast<double>(readF32LE(data + offset));
        double y = static_cast<double>(readF32LE(data + offset + 4u));
        double w = static_cast<double>(readF32LE(data + offset + 8u));
        double h = static_cast<double>(readF32LE(data + offset + 12u));
        offset += 16u;
        cairo_new_path(cr);
        cairo_rectangle(cr, x, y, w, h);
        setCairoRgba(cr, st.fillRgba, st.globalAlpha);
        cairo_fill(cr);
        break;
      }
      case OP_STROKE_RECT: {
        if (offset + 16u > byteLength) { ok = false; break; }
        double x = static_cast<double>(readF32LE(data + offset));
        double y = static_cast<double>(readF32LE(data + offset + 4u));
        double w = static_cast<double>(readF32LE(data + offset + 8u));
        double h = static_cast<double>(readF32LE(data + offset + 12u));
        offset += 16u;
        cairo_new_path(cr);
        cairo_rectangle(cr, x, y, w, h);
        setCairoRgba(cr, st.strokeRgba, st.globalAlpha);
        cairo_set_line_width(cr, st.lineWidth);
        cairo_stroke(cr);
        break;
      }
      case OP_FILL_ROUNDED_RECT: {
        if (offset + 20u > byteLength) { ok = false; break; }
        double x = static_cast<double>(readF32LE(data + offset));
        double y = static_cast<double>(readF32LE(data + offset + 4u));
        double w = static_cast<double>(readF32LE(data + offset + 8u));
        double h = static_cast<double>(readF32LE(data + offset + 12u));
        double r = std::clamp(
          static_cast<double>(readF32LE(data + offset + 16u)),
          0.0,
          std::min(w * 0.5, h * 0.5)
        );
        offset += 20u;
        if (w > 0.0 && h > 0.0) {
          cairo_new_path(cr);
          cairo_arc(cr, x + w - r, y + r, r, -0.5 * kPi, 0.0);
          cairo_arc(cr, x + w - r, y + h - r, r, 0.0, 0.5 * kPi);
          cairo_arc(cr, x + r, y + h - r, r, 0.5 * kPi, kPi);
          cairo_arc(cr, x + r, y + r, r, kPi, 1.5 * kPi);
          cairo_close_path(cr);
          setCairoRgba(cr, st.fillRgba, st.globalAlpha);
          cairo_fill(cr);
        }
        break;
      }
      case OP_FILL_CIRCLE: {
        if (offset + 12u > byteLength) { ok = false; break; }
        double cx = static_cast<double>(readF32LE(data + offset));
        double cy = static_cast<double>(readF32LE(data + offset + 4u));
        double r = std::max(0.0, static_cast<double>(readF32LE(data + offset + 8u)));
        offset += 12u;
        if (r > 0.0) {
          cairo_new_path(cr);
          cairo_arc(cr, cx, cy, r, 0.0, 2.0 * kPi);
          setCairoRgba(cr, st.fillRgba, st.globalAlpha);
          cairo_fill(cr);
        }
        break;
      }
      case OP_STROKE_CIRCLE: {
        if (offset + 12u > byteLength) { ok = false; break; }
        double cx = static_cast<double>(readF32LE(data + offset));
        double cy = static_cast<double>(readF32LE(data + offset + 4u));
        double r = std::max(0.0, static_cast<double>(readF32LE(data + offset + 8u)));
        offset += 12u;
        if (r > 0.0) {
          cairo_new_path(cr);
          cairo_arc(cr, cx, cy, r, 0.0, 2.0 * kPi);
          setCairoRgba(cr, st.strokeRgba, st.globalAlpha);
          cairo_set_line_width(cr, st.lineWidth);
          cairo_stroke(cr);
        }
        break;
      }
      case OP_DRAW_LINE: {
        if (offset + 16u > byteLength) { ok = false; break; }
        double x1 = static_cast<double>(readF32LE(data + offset));
        double y1 = static_cast<double>(readF32LE(data + offset + 4u));
        double x2 = static_cast<double>(readF32LE(data + offset + 8u));
        double y2 = static_cast<double>(readF32LE(data + offset + 12u));
        offset += 16u;
        cairo_new_path(cr);
        cairo_move_to(cr, x1, y1);
        cairo_line_to(cr, x2, y2);
        setCairoRgba(cr, st.strokeRgba, st.globalAlpha);
        cairo_set_line_width(cr, st.lineWidth);
        cairo_stroke(cr);
        break;
      }
      case OP_BEGIN_PATH:
        cairo_new_path(cr);
        break;
      case OP_MOVE_TO: {
        if (offset + 8u > byteLength) { ok = false; break; }
        double x = static_cast<double>(readF32LE(data + offset));
        double y = static_cast<double>(readF32LE(data + offset + 4u));
        offset += 8u;
        cairo_move_to(cr, x, y);
        break;
      }
      case OP_LINE_TO: {
        if (offset + 8u > byteLength) { ok = false; break; }
        double x = static_cast<double>(readF32LE(data + offset));
        double y = static_cast<double>(readF32LE(data + offset + 4u));
        offset += 8u;
        cairo_line_to(cr, x, y);
        break;
      }
      case OP_QUAD_TO: {
        if (offset + 16u > byteLength) { ok = false; break; }
        double cx = static_cast<double>(readF32LE(data + offset));
        double cy = static_cast<double>(readF32LE(data + offset + 4u));
        double x = static_cast<double>(readF32LE(data + offset + 8u));
        double y = static_cast<double>(readF32LE(data + offset + 12u));
        offset += 16u;
        double x0 = cx;
        double y0 = cy;
        if (cairo_has_current_point(cr)) {
          cairo_get_current_point(cr, &x0, &y0);
        } else {
          cairo_move_to(cr, cx, cy);
        }
        double c1x = x0 + (2.0 / 3.0) * (cx - x0);
        double c1y = y0 + (2.0 / 3.0) * (cy - y0);
        double c2x = x + (2.0 / 3.0) * (cx - x);
        double c2y = y + (2.0 / 3.0) * (cy - y);
        cairo_curve_to(cr, c1x, c1y, c2x, c2y, x, y);
        break;
      }
      case OP_CUBIC_TO: {
        if (offset + 24u > byteLength) { ok = false; break; }
        double c1x = static_cast<double>(readF32LE(data + offset));
        double c1y = static_cast<double>(readF32LE(data + offset + 4u));
        double c2x = static_cast<double>(readF32LE(data + offset + 8u));
        double c2y = static_cast<double>(readF32LE(data + offset + 12u));
        double x = static_cast<double>(readF32LE(data + offset + 16u));
        double y = static_cast<double>(readF32LE(data + offset + 20u));
        offset += 24u;
        cairo_curve_to(cr, c1x, c1y, c2x, c2y, x, y);
        break;
      }
      case OP_CLOSE_PATH:
        cairo_close_path(cr);
        break;
      case OP_FILL_PATH:
        setCairoRgba(cr, st.fillRgba, st.globalAlpha);
        cairo_fill_preserve(cr);
        break;
      case OP_STROKE_PATH:
        setCairoRgba(cr, st.strokeRgba, st.globalAlpha);
        cairo_set_line_width(cr, st.lineWidth);
        cairo_stroke_preserve(cr);
        break;
      default:
        ok = false;
        break;
    }
    if (ok) executed += 1u;
  }

  while (stack.size() > 1u) {
    stack.pop_back();
    cairo_restore(cr);
  }
  cairo_restore(cr);
  return ok && executed == expectedCount;
}

/**
 * Real GTK4 (`GtkDrawingArea`) + Cairo (`cairo_t`) native platform-view plugin
 * implementing `"ns/Canvas"` decoding the canonical `CNV1` binary protocol in one crossing per frame.
 */
class NsGtk4CanvasPlugin final : public ns::desktop::NsDesktopWidgetPlugin {
public:
  struct GtkCanvasInstance {
    uint32_t nodeId = 0;
    GtkWidget* drawingArea = nullptr;
    float logicalWidth = 300.0f;
    float logicalHeight = 150.0f;
    float pixelRatio = 1.0f;
    int32_t contextType = 0;
    std::vector<uint8_t> latestCommands;
  };

  NsGtk4CanvasPlugin() = default;
  ~NsGtk4CanvasPlugin() override = default;

  std::string qualifiedName() const override {
    return "ns/Canvas";
  }

  std::vector<std::string> propNames() const override {
    return {
      "width",
      "height",
      "pixelRatio",
      "contextType",
      "requestFrame",
      "commands",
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
    GtkWidget* area = gtk_drawing_area_new();
    if (!area) return 0;

    auto inst = std::make_unique<GtkCanvasInstance>();
    inst->nodeId = nodeId;
    inst->drawingArea = area;
    GtkCanvasInstance* rawPtr = inst.get();

    gtk_drawing_area_set_draw_func(
      GTK_DRAWING_AREA(area),
      &NsGtk4CanvasPlugin::onDraw,
      rawPtr,
      nullptr
    );

    instances_[nodeId] = std::move(inst);
    return reinterpret_cast<ns::desktop::NsNativeViewHandle>(area);
  }

  void destroyView(uint32_t nodeId, ns::desktop::NsNativeViewHandle /*handle*/) override {
    auto it = instances_.find(nodeId);
    if (it != instances_.end()) {
      if (it->second->drawingArea) {
        gtk_drawing_area_set_draw_func(
          GTK_DRAWING_AREA(it->second->drawingArea), nullptr, nullptr, nullptr
        );
      }
      instances_.erase(it);
    }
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

    switch (static_cast<CanvasPropId>(propId)) {
      case PROP_WIDTH:
        inst.logicalWidth = std::max(1.0f, bitsToFloat(arg0));
        if (inst.drawingArea) {
          gtk_drawing_area_set_content_width(
            GTK_DRAWING_AREA(inst.drawingArea), static_cast<int>(std::lround(inst.logicalWidth))
          );
        }
        break;
      case PROP_HEIGHT:
        inst.logicalHeight = std::max(1.0f, bitsToFloat(arg0));
        if (inst.drawingArea) {
          gtk_drawing_area_set_content_height(
            GTK_DRAWING_AREA(inst.drawingArea), static_cast<int>(std::lround(inst.logicalHeight))
          );
        }
        break;
      case PROP_PIXEL_RATIO:
        inst.pixelRatio = std::clamp(bitsToFloat(arg0), 0.5f, 4.0f);
        break;
      case PROP_CONTEXT_TYPE:
        inst.contextType = static_cast<int32_t>(arg0);
        break;
      case PROP_REQUEST_FRAME:
        if (inst.drawingArea) {
          gtk_widget_queue_draw(inst.drawingArea);
        }
        break;
      case PROP_COMMANDS:
        if (slabData && slabLen >= kCnv1HeaderBytes && readU32LE(slabData) == kCnv1Magic) {
          inst.latestCommands.assign(slabData, slabData + slabLen);
          if (inst.drawingArea) gtk_widget_queue_draw(inst.drawingArea);
        } else if (slabData && slabLen > 0u) {
          std::vector<uint8_t> decoded = decodeBase64(slabData, slabLen);
          if (decoded.size() >= kCnv1HeaderBytes && readU32LE(decoded.data()) == kCnv1Magic) {
            inst.latestCommands = std::move(decoded);
            if (inst.drawingArea) gtk_widget_queue_draw(inst.drawingArea);
          }
        }
        break;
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
    if (widthDip > 0.0f) it->second->logicalWidth = widthDip;
    if (heightDip > 0.0f) it->second->logicalHeight = heightDip;
    if (it->second->drawingArea && !it->second->latestCommands.empty()) {
      gtk_widget_queue_draw(it->second->drawingArea);
    }
  }

  ns_measure_size_t measure(
    uint32_t nodeId,
    ns::desktop::NsNativeViewHandle /*handle*/,
    float knownW,
    float knownH,
    float availW,
    float availH
  ) override {
    float defW = availW > 0.0f ? availW : 300.0f;
    float defH = availH > 0.0f ? availH : 150.0f;
    auto it = instances_.find(nodeId);
    if (it != instances_.end()) {
      if (it->second->logicalWidth > 0.0f) defW = it->second->logicalWidth;
      if (it->second->logicalHeight > 0.0f) defH = it->second->logicalHeight;
    }
    return {
      knownW >= 0.0f ? knownW : defW,
      knownH >= 0.0f ? knownH : defH,
    };
  }

private:
  static void onDraw(
    GtkDrawingArea* /*area*/,
    cairo_t* cr,
    int width,
    int height,
    gpointer userData
  ) {
    auto* inst = static_cast<GtkCanvasInstance*>(userData);
    if (!inst || inst->latestCommands.empty()) return;
    renderCnv1ToCairo(
      cr, inst->latestCommands.data(), inst->latestCommands.size(), width, height
    );
  }

  ns::desktop::NsDesktopEngine* engine_ = nullptr;
  ns::desktop::NsPluginValueEventFn eventCallback_;
  std::unordered_map<uint32_t, std::unique_ptr<GtkCanvasInstance>> instances_;
};

} // namespace ns::canvas

using ns::canvas::NsGtk4CanvasPlugin;

// Zero-manifest plugin registration macro discovered by @ns-experiment/vite-plugin
NS_REGISTER_WIDGET_PLUGIN("ns/Canvas", NsGtk4CanvasPlugin)
