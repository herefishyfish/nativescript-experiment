#ifndef WIN32_LEAN_AND_MEAN
#define WIN32_LEAN_AND_MEAN
#endif
#ifndef NOMINMAX
#define NOMINMAX
#endif

#include <windows.h>
#include <d2d1.h>
#include <wincodec.h>
#include <wrl/client.h>

#ifdef GetCurrentTime
#undef GetCurrentTime
#endif

#include <winrt/base.h>
#include <winrt/Windows.Foundation.h>
#include <winrt/Windows.Storage.Streams.h>
#include <winrt/Microsoft.UI.Xaml.h>
#include <winrt/Microsoft.UI.Xaml.Controls.h>
#include <winrt/Microsoft.UI.Xaml.Media.h>
#include <winrt/Microsoft.UI.Xaml.Media.Imaging.h>
#include <robuffer.h>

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

namespace mux = winrt::Microsoft::UI::Xaml;
namespace muxc = winrt::Microsoft::UI::Xaml::Controls;
namespace muxm = winrt::Microsoft::UI::Xaml::Media;
namespace muxmi = winrt::Microsoft::UI::Xaml::Media::Imaging;
using Microsoft::WRL::ComPtr;

constexpr uint32_t kCnv1Magic = 0x31564E43u; // "CNV1"
constexpr uint16_t kCnv1Version = 1u;
constexpr size_t kCnv1HeaderBytes = 16u;
constexpr float kRadToDeg = 57.29577951308232f;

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

inline D2D1_COLOR_F rgbaToD2D(uint32_t rgba, float globalAlpha) {
  float r = static_cast<float>((rgba >> 24) & 0xFFu) / 255.0f;
  float g = static_cast<float>((rgba >> 16) & 0xFFu) / 255.0f;
  float b = static_cast<float>((rgba >> 8) & 0xFFu) / 255.0f;
  float a = (static_cast<float>(rgba & 0xFFu) / 255.0f) * std::clamp(globalAlpha, 0.0f, 1.0f);
  return D2D1::ColorF(r, g, b, a);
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

struct D2DState {
  D2D1::Matrix3x2F transform = D2D1::Matrix3x2F::Identity();
  uint32_t fillRgba = 0x000000FFu;
  uint32_t strokeRgba = 0x000000FFu;
  float lineWidth = 1.0f;
  float globalAlpha = 1.0f;
  uint32_t clipDepth = 0u;
};

struct PathBuilder {
  ComPtr<ID2D1PathGeometry> geometry;
  ComPtr<ID2D1GeometrySink> sink;
  bool figureOpen = false;
  bool finalized = false;

  void reset(ID2D1Factory* factory) {
    closeSinkIfNeeded();
    geometry.Reset();
    sink.Reset();
    figureOpen = false;
    finalized = false;
    if (factory && SUCCEEDED(factory->CreatePathGeometry(&geometry))) {
      if (SUCCEEDED(geometry->Open(&sink))) {
        sink->SetFillMode(D2D1_FILL_MODE_WINDING);
      }
    }
  }

  void moveTo(float x, float y) {
    if (!sink || finalized) return;
    if (figureOpen) {
      sink->EndFigure(D2D1_FIGURE_END_OPEN);
    }
    sink->BeginFigure(D2D1::Point2F(x, y), D2D1_FIGURE_BEGIN_FILLED);
    figureOpen = true;
  }

  void lineTo(float x, float y) {
    if (!sink || finalized) return;
    if (!figureOpen) {
      moveTo(x, y);
      return;
    }
    sink->AddLine(D2D1::Point2F(x, y));
  }

  void quadTo(float cx, float cy, float x, float y) {
    if (!sink || finalized) return;
    if (!figureOpen) moveTo(cx, cy);
    sink->AddQuadraticBezier(
      D2D1::QuadraticBezierSegment(D2D1::Point2F(cx, cy), D2D1::Point2F(x, y))
    );
  }

  void cubicTo(float c1x, float c1y, float c2x, float c2y, float x, float y) {
    if (!sink || finalized) return;
    if (!figureOpen) moveTo(c1x, c1y);
    sink->AddBezier(
      D2D1::BezierSegment(D2D1::Point2F(c1x, c1y), D2D1::Point2F(c2x, c2y), D2D1::Point2F(x, y))
    );
  }

  void closeSubpath() {
    if (!sink || finalized || !figureOpen) return;
    sink->EndFigure(D2D1_FIGURE_END_CLOSED);
    figureOpen = false;
  }

  ID2D1PathGeometry* finalize() {
    closeSinkIfNeeded();
    return geometry.Get();
  }

private:
  void closeSinkIfNeeded() {
    if (sink && !finalized) {
      if (figureOpen) {
        sink->EndFigure(D2D1_FIGURE_END_OPEN);
        figureOpen = false;
      }
      sink->Close();
      finalized = true;
    }
  }
};

struct WinUICanvasInstance {
  uint32_t nodeId = 0;
  muxc::Image imageControl{ nullptr };
  muxmi::WriteableBitmap writeableBitmap{ nullptr };
  ComPtr<IWICBitmap> wicBitmap;
  ComPtr<ID2D1RenderTarget> renderTarget;
  ComPtr<ID2D1SolidColorBrush> fillBrush;
  ComPtr<ID2D1SolidColorBrush> strokeBrush;

  float logicalWidth = 320.0f;
  float logicalHeight = 240.0f;
  float pixelRatio = 1.0f;
  uint32_t backingWidthPx = 0u;
  uint32_t backingHeightPx = 0u;
  int32_t contextType = 0;
  std::vector<uint8_t> latestCommands;
};

} // namespace

/**
 * Real WinUI 3 + Direct2D (`ID2D1RenderTarget` + `ID2D1PathGeometry` + `ID2D1SolidColorBrush`)
 * + WIC (`IWICBitmap`) native plugin for `"ns/Canvas"` decoding the canonical `CNV1` binary protocol.
 */
class NsWinUICanvasPlugin final : public ns::desktop::NsDesktopWidgetPlugin {
public:
  NsWinUICanvasPlugin() {
    D2D1CreateFactory(D2D1_FACTORY_TYPE_SINGLE_THREADED, d2dFactory_.GetAddressOf());
    CoCreateInstance(
      CLSID_WICImagingFactory,
      nullptr,
      CLSCTX_INPROC_SERVER,
      IID_PPV_ARGS(&wicFactory_)
    );
  }

  ~NsWinUICanvasPlugin() override = default;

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
    try {
      muxc::Image img;
      img.Stretch(muxm::Stretch::Fill);

      auto inst = std::make_unique<WinUICanvasInstance>();
      inst->nodeId = nodeId;
      inst->imageControl = img;

      void* abiPtr = winrt::get_abi(inst->imageControl);
      instances_[nodeId] = std::move(inst);
      return reinterpret_cast<ns::desktop::NsNativeViewHandle>(abiPtr);
    } catch (...) {
      return 0;
    }
  }

  void destroyView(uint32_t nodeId, ns::desktop::NsNativeViewHandle /*handle*/) override {
    instances_.erase(nodeId);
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
        break;
      case PROP_HEIGHT:
        inst.logicalHeight = std::max(1.0f, bitsToFloat(arg0));
        break;
      case PROP_PIXEL_RATIO:
        inst.pixelRatio = std::clamp(bitsToFloat(arg0), 0.5f, 4.0f);
        break;
      case PROP_CONTEXT_TYPE:
        inst.contextType = static_cast<int32_t>(arg0);
        break;
      case PROP_REQUEST_FRAME:
        if (!inst.latestCommands.empty()) {
          renderAndPresent(inst);
        }
        break;
      case PROP_COMMANDS:
        if (slabData && slabLen >= kCnv1HeaderBytes && readU32LE(slabData) == kCnv1Magic) {
          inst.latestCommands.assign(slabData, slabData + slabLen);
          renderAndPresent(inst);
        } else if (slabData && slabLen > 0u) {
          std::vector<uint8_t> decoded = decodeBase64(slabData, slabLen);
          if (decoded.size() >= kCnv1HeaderBytes && readU32LE(decoded.data()) == kCnv1Magic) {
            inst.latestCommands = std::move(decoded);
            renderAndPresent(inst);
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
    auto& inst = *it->second;
    if (widthDip > 0.0f) inst.logicalWidth = widthDip;
    if (heightDip > 0.0f) inst.logicalHeight = heightDip;
    if (!inst.latestCommands.empty()) {
      renderAndPresent(inst);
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
  bool ensureBackingTarget(WinUICanvasInstance& inst) {
    if (!d2dFactory_ || !wicFactory_) return false;
    uint32_t wPx = std::max(1u, static_cast<uint32_t>(std::lround(inst.logicalWidth * inst.pixelRatio)));
    uint32_t hPx = std::max(1u, static_cast<uint32_t>(std::lround(inst.logicalHeight * inst.pixelRatio)));
    if (inst.renderTarget && inst.backingWidthPx == wPx && inst.backingHeightPx == hPx) {
      return true;
    }

    inst.fillBrush.Reset();
    inst.strokeBrush.Reset();
    inst.renderTarget.Reset();
    inst.wicBitmap.Reset();

    HRESULT hr = wicFactory_->CreateBitmap(
      wPx, hPx, GUID_WICPixelFormat32bppPBGRA, WICBitmapCacheOnDemand, &inst.wicBitmap
    );
    if (FAILED(hr) || !inst.wicBitmap) return false;

    D2D1_RENDER_TARGET_PROPERTIES props = D2D1::RenderTargetProperties(
      D2D1_RENDER_TARGET_TYPE_DEFAULT,
      D2D1::PixelFormat(DXGI_FORMAT_B8G8R8A8_UNORM, D2D1_ALPHA_MODE_PREMULTIPLIED),
      96.0f * inst.pixelRatio,
      96.0f * inst.pixelRatio
    );
    hr = d2dFactory_->CreateWicBitmapRenderTarget(inst.wicBitmap.Get(), props, &inst.renderTarget);
    if (FAILED(hr) || !inst.renderTarget) return false;

    inst.renderTarget->SetAntialiasMode(D2D1_ANTIALIAS_MODE_PER_PRIMITIVE);
    inst.renderTarget->CreateSolidColorBrush(D2D1::ColorF(D2D1::ColorF::Black), &inst.fillBrush);
    inst.renderTarget->CreateSolidColorBrush(D2D1::ColorF(D2D1::ColorF::Black), &inst.strokeBrush);
    inst.backingWidthPx = wPx;
    inst.backingHeightPx = hPx;
    return inst.fillBrush && inst.strokeBrush;
  }

  bool renderCnv1ToTarget(WinUICanvasInstance& inst, const uint8_t* data, size_t len) {
    if (!data || len < kCnv1HeaderBytes) return false;
    if (readU32LE(data) != kCnv1Magic) return false;
    if (readU16LE(data + 4) != kCnv1Version) return false;
    uint32_t expectedCount = readU32LE(data + 8);
    uint32_t byteLength = readU32LE(data + 12);
    if (byteLength < kCnv1HeaderBytes || byteLength > len) return false;

    ID2D1RenderTarget* rt = inst.renderTarget.Get();
    ID2D1SolidColorBrush* fillBrush = inst.fillBrush.Get();
    ID2D1SolidColorBrush* strokeBrush = inst.strokeBrush.Get();
    if (!rt || !fillBrush || !strokeBrush) return false;

    rt->BeginDraw();
    rt->SetTransform(D2D1::Matrix3x2F::Identity());

    std::vector<D2DState> stack;
    stack.reserve(16);
    stack.push_back(D2DState{});
    uint32_t activeClipDepth = 0u;

    auto syncBrushes = [&](const D2DState& s) {
      fillBrush->SetColor(rgbaToD2D(s.fillRgba, s.globalAlpha));
      strokeBrush->SetColor(rgbaToD2D(s.strokeRgba, s.globalAlpha));
    };
    syncBrushes(stack.back());

    PathBuilder pathBuilder;
    size_t offset = kCnv1HeaderBytes;
    uint32_t executed = 0u;
    bool ok = true;

    while (offset < byteLength && ok) {
      uint8_t op = data[offset++];
      D2DState& st = stack.back();

      switch (static_cast<Cnv1Op>(op)) {
        case OP_CLEAR: {
          if (offset + 4u > byteLength) { ok = false; break; }
          uint32_t rgba = readU32LE(data + offset);
          offset += 4u;
          rt->Clear(rgbaToD2D(rgba, 1.0f));
          break;
        }
        case OP_SET_FILL_COLOR: {
          if (offset + 4u > byteLength) { ok = false; break; }
          st.fillRgba = readU32LE(data + offset);
          offset += 4u;
          fillBrush->SetColor(rgbaToD2D(st.fillRgba, st.globalAlpha));
          break;
        }
        case OP_SET_STROKE_COLOR: {
          if (offset + 4u > byteLength) { ok = false; break; }
          st.strokeRgba = readU32LE(data + offset);
          offset += 4u;
          strokeBrush->SetColor(rgbaToD2D(st.strokeRgba, st.globalAlpha));
          break;
        }
        case OP_SET_LINE_WIDTH: {
          if (offset + 4u > byteLength) { ok = false; break; }
          st.lineWidth = std::max(0.0f, readF32LE(data + offset));
          offset += 4u;
          break;
        }
        case OP_SET_GLOBAL_ALPHA: {
          if (offset + 4u > byteLength) { ok = false; break; }
          st.globalAlpha = std::clamp(readF32LE(data + offset), 0.0f, 1.0f);
          offset += 4u;
          syncBrushes(st);
          break;
        }
        case OP_SAVE: {
          D2DState saved = st;
          saved.clipDepth = activeClipDepth;
          stack.push_back(saved);
          break;
        }
        case OP_RESTORE: {
          if (stack.size() <= 1u) { ok = false; break; }
          stack.pop_back();
          D2DState& restored = stack.back();
          while (activeClipDepth > restored.clipDepth) {
            rt->PopAxisAlignedClip();
            activeClipDepth -= 1u;
          }
          rt->SetTransform(restored.transform);
          syncBrushes(restored);
          break;
        }
        case OP_TRANSLATE: {
          if (offset + 8u > byteLength) { ok = false; break; }
          float tx = readF32LE(data + offset);
          float ty = readF32LE(data + offset + 4u);
          offset += 8u;
          st.transform = D2D1::Matrix3x2F::Translation(tx, ty) * st.transform;
          rt->SetTransform(st.transform);
          break;
        }
        case OP_SCALE: {
          if (offset + 8u > byteLength) { ok = false; break; }
          float sx = readF32LE(data + offset);
          float sy = readF32LE(data + offset + 4u);
          offset += 8u;
          st.transform = D2D1::Matrix3x2F::Scale(sx, sy) * st.transform;
          rt->SetTransform(st.transform);
          break;
        }
        case OP_ROTATE: {
          if (offset + 4u > byteLength) { ok = false; break; }
          float rad = readF32LE(data + offset);
          offset += 4u;
          st.transform = D2D1::Matrix3x2F::Rotation(rad * kRadToDeg) * st.transform;
          rt->SetTransform(st.transform);
          break;
        }
        case OP_CLIP_RECT: {
          if (offset + 16u > byteLength) { ok = false; break; }
          float x = readF32LE(data + offset);
          float y = readF32LE(data + offset + 4u);
          float w = readF32LE(data + offset + 8u);
          float h = readF32LE(data + offset + 12u);
          offset += 16u;
          rt->PushAxisAlignedClip(D2D1::RectF(x, y, x + w, y + h), D2D1_ANTIALIAS_MODE_PER_PRIMITIVE);
          activeClipDepth += 1u;
          break;
        }
        case OP_FILL_RECT: {
          if (offset + 16u > byteLength) { ok = false; break; }
          float x = readF32LE(data + offset);
          float y = readF32LE(data + offset + 4u);
          float w = readF32LE(data + offset + 8u);
          float h = readF32LE(data + offset + 12u);
          offset += 16u;
          rt->FillRectangle(D2D1::RectF(x, y, x + w, y + h), fillBrush);
          break;
        }
        case OP_STROKE_RECT: {
          if (offset + 16u > byteLength) { ok = false; break; }
          float x = readF32LE(data + offset);
          float y = readF32LE(data + offset + 4u);
          float w = readF32LE(data + offset + 8u);
          float h = readF32LE(data + offset + 12u);
          offset += 16u;
          rt->DrawRectangle(D2D1::RectF(x, y, x + w, y + h), strokeBrush, st.lineWidth);
          break;
        }
        case OP_FILL_ROUNDED_RECT: {
          if (offset + 20u > byteLength) { ok = false; break; }
          float x = readF32LE(data + offset);
          float y = readF32LE(data + offset + 4u);
          float w = readF32LE(data + offset + 8u);
          float h = readF32LE(data + offset + 12u);
          float r = std::clamp(readF32LE(data + offset + 16u), 0.0f, std::min(w * 0.5f, h * 0.5f));
          offset += 20u;
          rt->FillRoundedRectangle(D2D1::RoundedRect(D2D1::RectF(x, y, x + w, y + h), r, r), fillBrush);
          break;
        }
        case OP_FILL_CIRCLE: {
          if (offset + 12u > byteLength) { ok = false; break; }
          float cx = readF32LE(data + offset);
          float cy = readF32LE(data + offset + 4u);
          float r = std::max(0.0f, readF32LE(data + offset + 8u));
          offset += 12u;
          rt->FillEllipse(D2D1::Ellipse(D2D1::Point2F(cx, cy), r, r), fillBrush);
          break;
        }
        case OP_STROKE_CIRCLE: {
          if (offset + 12u > byteLength) { ok = false; break; }
          float cx = readF32LE(data + offset);
          float cy = readF32LE(data + offset + 4u);
          float r = std::max(0.0f, readF32LE(data + offset + 8u));
          offset += 12u;
          rt->DrawEllipse(D2D1::Ellipse(D2D1::Point2F(cx, cy), r, r), strokeBrush, st.lineWidth);
          break;
        }
        case OP_DRAW_LINE: {
          if (offset + 16u > byteLength) { ok = false; break; }
          float x1 = readF32LE(data + offset);
          float y1 = readF32LE(data + offset + 4u);
          float x2 = readF32LE(data + offset + 8u);
          float y2 = readF32LE(data + offset + 12u);
          offset += 16u;
          rt->DrawLine(D2D1::Point2F(x1, y1), D2D1::Point2F(x2, y2), strokeBrush, st.lineWidth);
          break;
        }
        case OP_BEGIN_PATH:
          pathBuilder.reset(d2dFactory_.Get());
          break;
        case OP_MOVE_TO: {
          if (offset + 8u > byteLength) { ok = false; break; }
          pathBuilder.moveTo(readF32LE(data + offset), readF32LE(data + offset + 4u));
          offset += 8u;
          break;
        }
        case OP_LINE_TO: {
          if (offset + 8u > byteLength) { ok = false; break; }
          pathBuilder.lineTo(readF32LE(data + offset), readF32LE(data + offset + 4u));
          offset += 8u;
          break;
        }
        case OP_QUAD_TO: {
          if (offset + 16u > byteLength) { ok = false; break; }
          pathBuilder.quadTo(
            readF32LE(data + offset), readF32LE(data + offset + 4u),
            readF32LE(data + offset + 8u), readF32LE(data + offset + 12u)
          );
          offset += 16u;
          break;
        }
        case OP_CUBIC_TO: {
          if (offset + 24u > byteLength) { ok = false; break; }
          pathBuilder.cubicTo(
            readF32LE(data + offset), readF32LE(data + offset + 4u),
            readF32LE(data + offset + 8u), readF32LE(data + offset + 12u),
            readF32LE(data + offset + 16u), readF32LE(data + offset + 20u)
          );
          offset += 24u;
          break;
        }
        case OP_CLOSE_PATH:
          pathBuilder.closeSubpath();
          break;
        case OP_FILL_PATH:
          if (ID2D1PathGeometry* g = pathBuilder.finalize()) {
            rt->FillGeometry(g, fillBrush);
          }
          break;
        case OP_STROKE_PATH:
          if (ID2D1PathGeometry* g = pathBuilder.finalize()) {
            rt->DrawGeometry(g, strokeBrush, st.lineWidth);
          }
          break;
        default:
          ok = false;
          break;
      }
      if (ok) executed += 1u;
    }

    while (activeClipDepth > 0u) {
      rt->PopAxisAlignedClip();
      activeClipDepth -= 1u;
    }

    HRESULT hr = rt->EndDraw();
    return SUCCEEDED(hr) && ok && executed == expectedCount;
  }

  void renderAndPresent(WinUICanvasInstance& inst) {
    if (!ensureBackingTarget(inst)) return;
    if (!renderCnv1ToTarget(inst, inst.latestCommands.data(), inst.latestCommands.size())) {
      return;
    }

    try {
      if (!inst.writeableBitmap
          || static_cast<uint32_t>(inst.writeableBitmap.PixelWidth()) != inst.backingWidthPx
          || static_cast<uint32_t>(inst.writeableBitmap.PixelHeight()) != inst.backingHeightPx) {
        inst.writeableBitmap = muxmi::WriteableBitmap(
          static_cast<int32_t>(inst.backingWidthPx),
          static_cast<int32_t>(inst.backingHeightPx)
        );
        if (inst.imageControl) {
          inst.imageControl.Source(inst.writeableBitmap);
        }
      }

      auto pixelBuffer = inst.writeableBitmap.PixelBuffer();
      auto byteAccess = pixelBuffer.as<::Windows::Storage::Streams::IBufferByteAccess>();
      uint8_t* dstBytes = nullptr;
      if (SUCCEEDED(byteAccess->Buffer(&dstBytes)) && dstBytes && inst.wicBitmap) {
        WICRect rc = {
          0, 0,
          static_cast<INT>(inst.backingWidthPx),
          static_cast<INT>(inst.backingHeightPx)
        };
        UINT stride = inst.backingWidthPx * 4u;
        UINT bufSize = stride * inst.backingHeightPx;
        inst.wicBitmap->CopyPixels(&rc, stride, bufSize, dstBytes);
        inst.writeableBitmap.Invalidate();
      }
    } catch (...) {}
  }

  ComPtr<ID2D1Factory> d2dFactory_;
  ComPtr<IWICImagingFactory> wicFactory_;
  ns::desktop::NsDesktopEngine* engine_ = nullptr;
  ns::desktop::NsPluginValueEventFn eventCallback_;
  std::unordered_map<uint32_t, std::unique_ptr<WinUICanvasInstance>> instances_;
};

} // namespace ns::canvas

using ns::canvas::NsWinUICanvasPlugin;

// Zero-manifest plugin registration macro discovered by @ns-experiment/vite-plugin
NS_REGISTER_WIDGET_PLUGIN("ns/Canvas", NsWinUICanvasPlugin)
