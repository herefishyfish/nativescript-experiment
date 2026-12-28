#ifndef WIN32_LEAN_AND_MEAN
#define WIN32_LEAN_AND_MEAN
#endif
#ifndef NOMINMAX
#define NOMINMAX
#endif

#include <windows.h>
#include <windowsx.h>
#include <d2d1.h>
#include <dwrite.h>
#include <wincodec.h>
#include <dwmapi.h>
#include <wrl/client.h>

#include "NsDesktopEngine.h"

#include <algorithm>
#include <cmath>
#include <cstdint>
#include <cstring>
#include <memory>
#include <string>
#include <unordered_map>
#include <vector>

#ifndef DWMWA_USE_IMMERSIVE_DARK_MODE
#define DWMWA_USE_IMMERSIVE_DARK_MODE 20
#endif

namespace ns::desktop {

namespace {

using Microsoft::WRL::ComPtr;

constexpr const wchar_t* kWindowClassName = L"NativeScriptNextWin32D2DHost";
constexpr float kPiF = 3.14159265358979323846f;
bool gWindowClassRegistered = false;

float clamp01(float v) {
  return v < 0.0f ? 0.0f : (v > 1.0f ? 1.0f : v);
}

std::wstring utf8ToWide(const char* data, size_t len) {
  if (!data || len == 0) return {};
  int needed = MultiByteToWideChar(CP_UTF8, 0, data, static_cast<int>(len), nullptr, 0);
  if (needed <= 0) return {};
  std::wstring out(static_cast<size_t>(needed), L'\0');
  MultiByteToWideChar(CP_UTF8, 0, data, static_cast<int>(len), &out[0], needed);
  return out;
}

std::wstring utf8ToWide(const std::string& s) {
  return utf8ToWide(s.data(), s.size());
}

D2D1_COLOR_F toD2DColor(NsColorRgba rgba, float opacityMul = 1.0f) {
  return D2D1::ColorF(rgba.rf(), rgba.gf(), rgba.bf(), rgba.af() * clamp01(opacityMul));
}

bool decodeBase64DataUri(const std::wstring& uri, std::vector<uint8_t>& out) {
  size_t comma = uri.find(L',');
  if (comma == std::wstring::npos) return false;
  static const int8_t kDec[128] = {
    -1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,
    -1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,62,-1,-1,-1,63,52,53,54,55,56,57,58,59,60,61,-1,-1,-1,-1,-1,-1,
    -1, 0, 1, 2, 3, 4, 5, 6, 7, 8, 9,10,11,12,13,14,15,16,17,18,19,20,21,22,23,24,25,-1,-1,-1,-1,-1,
    -1,26,27,28,29,30,31,32,33,34,35,36,37,38,39,40,41,42,43,44,45,46,47,48,49,50,51,-1,-1,-1,-1,-1
  };
  uint32_t buf = 0;
  int bits = 0;
  for (size_t i = comma + 1; i < uri.size(); ++i) {
    wchar_t c = uri[i];
    if (c <= 0 || c >= 128) continue;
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

/* ============================================================================
 * DirectWrite Text Measurer (NsTextMeasurer)
 * ============================================================================ */

class NsDirectWriteTextMeasurer final : public NsTextMeasurer {
public:
  void setFactory(IDWriteFactory* factory) { dwriteFactory_ = factory; }

  ComPtr<IDWriteTextFormat> createTextFormat(const NsTextStyle& style) const {
    ComPtr<IDWriteTextFormat> fmt;
    if (!dwriteFactory_) return fmt;

    DWRITE_FONT_WEIGHT weight = DWRITE_FONT_WEIGHT_NORMAL;
    if (style.fontWeight >= 700) weight = DWRITE_FONT_WEIGHT_BOLD;
    else if (style.fontWeight >= 600) weight = DWRITE_FONT_WEIGHT_SEMI_BOLD;
    else if (style.fontWeight >= 500) weight = DWRITE_FONT_WEIGHT_MEDIUM;
    else if (style.fontWeight > 0 && style.fontWeight <= 300) weight = DWRITE_FONT_WEIGHT_LIGHT;

    std::wstring wFamily = style.fontFamily.empty()
      ? std::wstring(L"Segoe UI Variable Text")
      : utf8ToWide(style.fontFamily);
    float fontSize = style.fontSize > 0.0f ? style.fontSize : 14.0f;
    DWRITE_FONT_STYLE fontStyle = style.italic ? DWRITE_FONT_STYLE_ITALIC : DWRITE_FONT_STYLE_NORMAL;

    HRESULT hr = dwriteFactory_->CreateTextFormat(
      wFamily.c_str(), nullptr, weight, fontStyle, DWRITE_FONT_STRETCH_NORMAL, fontSize, L"en-US", &fmt
    );
    if (FAILED(hr) || !fmt) {
      dwriteFactory_->CreateTextFormat(
        L"Segoe UI", nullptr, weight, fontStyle, DWRITE_FONT_STRETCH_NORMAL, fontSize, L"en-US", &fmt
      );
    }
    if (!fmt) return fmt;

    if (style.textAlign == 1) fmt->SetTextAlignment(DWRITE_TEXT_ALIGNMENT_CENTER);
    else if (style.textAlign == 2) fmt->SetTextAlignment(DWRITE_TEXT_ALIGNMENT_TRAILING);
    else fmt->SetTextAlignment(DWRITE_TEXT_ALIGNMENT_LEADING);

    if (style.verticalAlign == 0) fmt->SetParagraphAlignment(DWRITE_PARAGRAPH_ALIGNMENT_NEAR);
    else if (style.verticalAlign == 2) fmt->SetParagraphAlignment(DWRITE_PARAGRAPH_ALIGNMENT_FAR);
    else fmt->SetParagraphAlignment(DWRITE_PARAGRAPH_ALIGNMENT_CENTER);

    fmt->SetWordWrapping(style.textWrap ? DWRITE_WORD_WRAPPING_WRAP : DWRITE_WORD_WRAPPING_NO_WRAP);
    if (!style.textWrap) {
      DWRITE_TRIMMING trim{DWRITE_TRIMMING_GRANULARITY_CHARACTER, 0, 0};
      ComPtr<IDWriteInlineObject> ellipsis;
      if (SUCCEEDED(dwriteFactory_->CreateEllipsisTrimmingSign(fmt.Get(), &ellipsis))) {
        fmt->SetTrimming(&trim, ellipsis.Get());
      }
    }
    return fmt;
  }

  NsTextMetrics measureText(
    const std::string& text,
    const NsTextStyle& style,
    float maxWidth
  ) override {
    NsTextMetrics m{0.0f, 0.0f};
    if (!dwriteFactory_) {
      float fs = style.fontSize > 0.0f ? style.fontSize : 14.0f;
      m.width = std::max(1.0f, static_cast<float>(utf8::countCodepoints(text))) * fs * 0.56f;
      m.height = fs * 1.35f;
      return m;
    }

    std::wstring wText = utf8ToWide(text);
    bool wrap = style.textWrap && std::isfinite(maxWidth) && maxWidth > 0.0f;
    float layoutW = wrap ? maxWidth : 100000.0f;

    NsTextStyle measureStyle = style;
    measureStyle.textWrap = wrap;
    measureStyle.verticalAlign = 0;

    auto fmt = createTextFormat(measureStyle);
    if (!fmt) return m;

    ComPtr<IDWriteTextLayout> layout;
    HRESULT hr = dwriteFactory_->CreateTextLayout(
      wText.c_str(), static_cast<UINT32>(wText.size()), fmt.Get(), layoutW, 100000.0f, &layout
    );
    if (FAILED(hr) || !layout) return m;

    DWRITE_TEXT_METRICS tm{};
    if (SUCCEEDED(layout->GetMetrics(&tm))) {
      m.width = std::ceil(tm.widthIncludingTrailingWhitespace);
      m.height = std::ceil(tm.height);
      if (style.maxLines > 0 && tm.lineCount > static_cast<UINT32>(style.maxLines) && tm.lineCount > 0) {
        float perLine = tm.height / static_cast<float>(tm.lineCount);
        m.height = std::ceil(perLine * static_cast<float>(style.maxLines));
      }
    }
    return m;
  }

  float measureCaretX(
    const std::string& text,
    size_t utf8BytePos,
    const NsTextStyle& style,
    float maxWidth
  ) override {
    if (!dwriteFactory_ || text.empty() || utf8BytePos == 0) return 0.0f;
    std::wstring wText = utf8ToWide(text);
    size_t clampedBytes = std::min(utf8BytePos, text.size());
    std::wstring wPrefix = utf8ToWide(text.data(), clampedBytes);

    auto fmt = createTextFormat(style);
    if (!fmt) return 0.0f;

    float layoutW = (std::isfinite(maxWidth) && maxWidth > 0.0f) ? maxWidth : 100000.0f;
    ComPtr<IDWriteTextLayout> layout;
    HRESULT hr = dwriteFactory_->CreateTextLayout(
      wText.c_str(), static_cast<UINT32>(wText.size()), fmt.Get(), layoutW, 100000.0f, &layout
    );
    if (FAILED(hr) || !layout) return 0.0f;

    FLOAT hx = 0.0f, hy = 0.0f;
    DWRITE_HIT_TEST_METRICS hm{};
    UINT32 pos = static_cast<UINT32>(std::min(wPrefix.size(), wText.size()));
    if (SUCCEEDED(layout->HitTestTextPosition(pos, FALSE, &hx, &hy, &hm))) {
      return hx;
    }
    return 0.0f;
  }

private:
  IDWriteFactory* dwriteFactory_ = nullptr;
};

/* ============================================================================
 * WIC Image Decoder & Per-Target D2D Bitmap Cache
 * ============================================================================ */

struct CachedWicImage {
  ComPtr<IWICBitmapSource> wicBitmap;
  ComPtr<ID2D1Bitmap> d2dBitmap;
  float naturalW = 0.0f;
  float naturalH = 0.0f;
  bool attempted = false;
};

class WicImageCache {
public:
  void setFactory(IWICImagingFactory* factory) { wicFactory_ = factory; }

  void invalidateD2DBitmaps() {
    for (auto& kv : entries_) {
      kv.second.d2dBitmap.Reset();
    }
  }

  void clear() {
    entries_.clear();
  }

  CachedWicImage* getOrLoad(const std::string& src) {
    if (src.empty() || !wicFactory_) return nullptr;
    auto& entry = entries_[src];
    if (entry.attempted) {
      return entry.wicBitmap ? &entry : nullptr;
    }
    entry.attempted = true;

    std::wstring wSrc = utf8ToWide(src);
    ComPtr<IWICBitmapDecoder> decoder;
    HRESULT hr = E_FAIL;

    if (wSrc.rfind(L"data:", 0) == 0) {
      std::vector<uint8_t> bytes;
      if (decodeBase64DataUri(wSrc, bytes)) {
        HGLOBAL hMem = GlobalAlloc(GMEM_MOVEABLE, bytes.size());
        if (hMem) {
          void* ptr = GlobalLock(hMem);
          if (ptr) {
            std::memcpy(ptr, bytes.data(), bytes.size());
            GlobalUnlock(hMem);
            ComPtr<IStream> stream;
            if (SUCCEEDED(CreateStreamOnHGlobal(hMem, TRUE, &stream))) {
              hr = wicFactory_->CreateDecoderFromStream(
                stream.Get(), nullptr, WICDecodeMetadataCacheOnLoad, &decoder
              );
            } else {
              GlobalFree(hMem);
            }
          } else {
            GlobalFree(hMem);
          }
        }
      }
    } else {
      std::wstring path = wSrc;
      if (path.rfind(L"file:///", 0) == 0) path = path.substr(8);
      else if (path.rfind(L"file://", 0) == 0) path = path.substr(7);
      hr = wicFactory_->CreateDecoderFromFilename(
        path.c_str(), nullptr, GENERIC_READ, WICDecodeMetadataCacheOnLoad, &decoder
      );
    }

    if (FAILED(hr) || !decoder) return nullptr;
    ComPtr<IWICBitmapFrameDecode> frame;
    if (FAILED(decoder->GetFrame(0, &frame)) || !frame) return nullptr;

    ComPtr<IWICFormatConverter> converter;
    if (FAILED(wicFactory_->CreateFormatConverter(&converter)) || !converter) return nullptr;
    if (FAILED(converter->Initialize(
          frame.Get(), GUID_WICPixelFormat32bppPBGRA, WICBitmapDitherTypeNone,
          nullptr, 0.0, WICBitmapPaletteTypeCustom))) {
      return nullptr;
    }

    UINT w = 0, h = 0;
    if (SUCCEEDED(converter->GetSize(&w, &h))) {
      entry.naturalW = static_cast<float>(w);
      entry.naturalH = static_cast<float>(h);
    }
    entry.wicBitmap = converter;
    return &entry;
  }

  bool measureImage(const std::string& src, float& outW, float& outH) {
    CachedWicImage* entry = getOrLoad(src);
    if (!entry || entry->naturalW <= 0.0f || entry->naturalH <= 0.0f) return false;
    outW = entry->naturalW;
    outH = entry->naturalH;
    return true;
  }

private:
  IWICImagingFactory* wicFactory_ = nullptr;
  std::unordered_map<std::string, CachedWicImage> entries_;
};

/* ============================================================================
 * Direct2D + DirectWrite + WIC Canvas (NsCanvas2D)
 * ============================================================================ */

class NsDirect2DCanvas final : public NsCanvas2D {
public:
  NsDirect2DCanvas(
    ID2D1Factory* d2dFactory,
    IDWriteFactory* dwriteFactory,
    ID2D1RenderTarget* rt,
    ID2D1SolidColorBrush* brush,
    const NsDirectWriteTextMeasurer& measurer,
    WicImageCache& imageCache,
    bool isOffscreen,
    bool darkMode
  )
    : d2dFactory_(d2dFactory),
      dwriteFactory_(dwriteFactory),
      rt_(rt),
      brush_(brush),
      measurer_(measurer),
      imageCache_(imageCache),
      isOffscreen_(isOffscreen),
      darkMode_(darkMode) {
    transformStack_.push_back(D2D1::Matrix3x2F::Identity());
    opacityStack_.push_back(1.0f);
    rt_->SetTransform(D2D1::Matrix3x2F::Identity());
  }

  void clear(NsColorRgba rgba) override {
    rt_->SetTransform(D2D1::Matrix3x2F::Identity());
    rt_->Clear(toD2DColor(rgba, 1.0f));
    rt_->SetTransform(transformStack_.back());
  }

  void fillRoundedRect(
    float x, float y, float w, float h, float rx, float ry, NsColorRgba rgba
  ) override {
    if (w <= 0.0f || h <= 0.0f) return;
    brush_->SetColor(toD2DColor(rgba, currentOpacity()));
    D2D1_RECT_F rect = D2D1::RectF(x, y, x + w, y + h);
    if (rx > 0.0f || ry > 0.0f) {
      rt_->FillRoundedRectangle(D2D1::RoundedRect(rect, rx, ry), brush_);
    } else {
      rt_->FillRectangle(rect, brush_);
    }
  }

  void strokeRoundedRect(
    float x, float y, float w, float h, float rx, float ry, float width, NsColorRgba rgba
  ) override {
    if (width <= 0.0f || w < 0.0f || h < 0.0f) return;
    brush_->SetColor(toD2DColor(rgba, currentOpacity()));
    D2D1_RECT_F rect = D2D1::RectF(x, y, x + w, y + h);
    if (rx > 0.0f || ry > 0.0f) {
      rt_->DrawRoundedRectangle(D2D1::RoundedRect(rect, rx, ry), brush_, width);
    } else {
      rt_->DrawRectangle(rect, brush_, width);
    }
  }

  void fillCircle(float cx, float cy, float r, NsColorRgba rgba) override {
    if (r <= 0.0f) return;
    brush_->SetColor(toD2DColor(rgba, currentOpacity()));
    rt_->FillEllipse(D2D1::Ellipse(D2D1::Point2F(cx, cy), r, r), brush_);
  }

  void strokeCircle(float cx, float cy, float r, float width, NsColorRgba rgba) override {
    if (r <= 0.0f || width <= 0.0f) return;
    brush_->SetColor(toD2DColor(rgba, currentOpacity()));
    rt_->DrawEllipse(D2D1::Ellipse(D2D1::Point2F(cx, cy), r, r), brush_, width);
  }

  void strokeArc(
    float cx, float cy, float r, float startRad, float sweepRad, float width, NsColorRgba rgba
  ) override {
    if (!d2dFactory_ || r <= 0.0f || width <= 0.0f || std::fabs(sweepRad) <= 1e-4f) return;

    ComPtr<ID2D1PathGeometry> path;
    if (FAILED(d2dFactory_->CreatePathGeometry(&path)) || !path) return;
    ComPtr<ID2D1GeometrySink> sink;
    if (FAILED(path->Open(&sink)) || !sink) return;

    D2D1_POINT_2F p0 = D2D1::Point2F(cx + r * std::cos(startRad), cy + r * std::sin(startRad));
    D2D1_POINT_2F p1 = D2D1::Point2F(
      cx + r * std::cos(startRad + sweepRad),
      cy + r * std::sin(startRad + sweepRad)
    );
    D2D1_ARC_SIZE arcSize = (std::fabs(sweepRad) > kPiF) ? D2D1_ARC_SIZE_LARGE : D2D1_ARC_SIZE_SMALL;
    D2D1_SWEEP_DIRECTION dir = (sweepRad >= 0.0f)
      ? D2D1_SWEEP_DIRECTION_CLOCKWISE
      : D2D1_SWEEP_DIRECTION_COUNTER_CLOCKWISE;

    sink->BeginFigure(p0, D2D1_FIGURE_BEGIN_HOLLOW);
    sink->AddArc(D2D1::ArcSegment(p1, D2D1::SizeF(r, r), 0.0f, dir, arcSize));
    sink->EndFigure(D2D1_FIGURE_END_OPEN);
    sink->Close();

    ComPtr<ID2D1StrokeStyle> strokeStyle;
    D2D1_STROKE_STYLE_PROPERTIES sp = D2D1::StrokeStyleProperties(
      D2D1_CAP_STYLE_ROUND, D2D1_CAP_STYLE_ROUND, D2D1_CAP_STYLE_ROUND
    );
    d2dFactory_->CreateStrokeStyle(sp, nullptr, 0, &strokeStyle);

    brush_->SetColor(toD2DColor(rgba, currentOpacity()));
    rt_->DrawGeometry(path.Get(), brush_, width, strokeStyle.Get());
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
    if (!dwriteFactory_ || text.empty() || w <= 0.0f || h <= 0.0f) return;

    auto fmt = measurer_.createTextFormat(style);
    if (!fmt) return;

    std::wstring wText = utf8ToWide(text);
    ComPtr<IDWriteTextLayout> layout;
    HRESULT hr = dwriteFactory_->CreateTextLayout(
      wText.c_str(), static_cast<UINT32>(wText.size()), fmt.Get(), w, h, &layout
    );
    if (FAILED(hr) || !layout) return;

    brush_->SetColor(toD2DColor(rgba, currentOpacity()));
    rt_->DrawTextLayout(
      D2D1::Point2F(x, y),
      layout.Get(),
      brush_,
      D2D1_DRAW_TEXT_OPTIONS_ENABLE_COLOR_FONT
    );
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
    CachedWicImage* entry = imageCache_.getOrLoad(src);
    if (!entry || !entry->wicBitmap) {
      fillRoundedRect(x, y, w, h, cornerRadius > 0.0f ? cornerRadius : 4.0f,
                      cornerRadius > 0.0f ? cornerRadius : 4.0f,
                      NsColorRgba(darkMode_ ? 0x2a2a30ffu : 0xe5e7ebffu));
      return;
    }

    ComPtr<ID2D1Bitmap> bmp;
    if (!isOffscreen_ && entry->d2dBitmap) {
      bmp = entry->d2dBitmap;
    } else if (SUCCEEDED(rt_->CreateBitmapFromWicBitmap(entry->wicBitmap.Get(), nullptr, &bmp))) {
      if (!isOffscreen_) entry->d2dBitmap = bmp;
    }
    if (!bmp) return;

    D2D1_SIZE_F sz = bmp->GetSize();
    D2D1_RECT_F dest = D2D1::RectF(x, y, x + w, y + h);
    if (stretch == 0) {
      dest = D2D1::RectF(x, y, x + sz.width, y + sz.height);
    } else if (stretch == 1 && sz.width > 0.0f && sz.height > 0.0f) {
      float s = std::min(w / sz.width, h / sz.height);
      float dw = sz.width * s, dh = sz.height * s;
      float dx = x + (w - dw) * 0.5f, dy = y + (h - dh) * 0.5f;
      dest = D2D1::RectF(dx, dy, dx + dw, dy + dh);
    } else if (stretch == 2 && sz.width > 0.0f && sz.height > 0.0f) {
      float s = std::max(w / sz.width, h / sz.height);
      float dw = sz.width * s, dh = sz.height * s;
      float dx = x + (w - dw) * 0.5f, dy = y + (h - dh) * 0.5f;
      dest = D2D1::RectF(dx, dy, dx + dw, dy + dh);
    }

    pushClip(x, y, w, h, cornerRadius);
    rt_->DrawBitmap(bmp.Get(), dest, currentOpacity(), D2D1_BITMAP_INTERPOLATION_MODE_LINEAR);
    popClip();
  }

  void pushClip(float x, float y, float w, float h, float radius) override {
    D2D1_RECT_F bounds = D2D1::RectF(x, y, x + std::max(0.0f, w), y + std::max(0.0f, h));
    ClipEntry entry{};
    if (radius > 0.0f && d2dFactory_) {
      if (SUCCEEDED(d2dFactory_->CreateRoundedRectangleGeometry(
            D2D1::RoundedRect(bounds, radius, radius), &entry.geom)) &&
          SUCCEEDED(rt_->CreateLayer(nullptr, &entry.layer))) {
        rt_->PushLayer(D2D1::LayerParameters(bounds, entry.geom.Get()), entry.layer.Get());
        entry.usedLayer = true;
      }
    }
    if (!entry.usedLayer) {
      rt_->PushAxisAlignedClip(bounds, D2D1_ANTIALIAS_MODE_PER_PRIMITIVE);
    }
    clipStack_.push_back(std::move(entry));
  }

  void popClip() override {
    if (clipStack_.empty()) return;
    if (clipStack_.back().usedLayer) {
      rt_->PopLayer();
    } else {
      rt_->PopAxisAlignedClip();
    }
    clipStack_.pop_back();
  }

  void pushTransform(
    float tx, float ty, float sx, float sy, float rotDeg, float ox, float oy
  ) override {
    D2D1::Matrix3x2F local = (sx == 1.0f && sy == 1.0f && rotDeg == 0.0f)
      ? D2D1::Matrix3x2F::Translation(tx, ty)
      : (D2D1::Matrix3x2F::Translation(-ox, -oy) *
         D2D1::Matrix3x2F::Scale(sx, sy) *
         D2D1::Matrix3x2F::Rotation(rotDeg) *
         D2D1::Matrix3x2F::Translation(tx + ox, ty + oy));

    D2D1::Matrix3x2F combined = local * transformStack_.back();
    transformStack_.push_back(combined);
    rt_->SetTransform(combined);
  }

  void popTransform() override {
    if (transformStack_.size() > 1) {
      transformStack_.pop_back();
    }
    rt_->SetTransform(transformStack_.back());
  }

  void pushOpacity(float alpha) override {
    opacityStack_.push_back(opacityStack_.back() * clamp01(alpha));
  }

  void popOpacity() override {
    if (opacityStack_.size() > 1) {
      opacityStack_.pop_back();
    }
  }

private:
  struct ClipEntry {
    bool usedLayer = false;
    ComPtr<ID2D1Layer> layer;
    ComPtr<ID2D1RoundedRectangleGeometry> geom;
  };

  float currentOpacity() const { return opacityStack_.back(); }

  ID2D1Factory* d2dFactory_;
  IDWriteFactory* dwriteFactory_;
  ID2D1RenderTarget* rt_;
  ID2D1SolidColorBrush* brush_;
  const NsDirectWriteTextMeasurer& measurer_;
  WicImageCache& imageCache_;
  bool isOffscreen_;
  bool darkMode_;

  std::vector<D2D1::Matrix3x2F> transformStack_;
  std::vector<float> opacityStack_;
  std::vector<ClipEntry> clipStack_;
};

/* ============================================================================
 * Win32 + Direct2D + DirectWrite + WIC Window Backend (NsDesktopWindowBackend)
 * ============================================================================ */

class NsWin32WindowBackend final : public NsDesktopWindowBackend {
public:
  explicit NsWin32WindowBackend(NsDesktopEngine* engine) : engine_(engine) {}

  ~NsWin32WindowBackend() override {
    destroyWindow();
  }

  bool createWindow(const NsWindowCreateOptions& opts, std::string& errOut) override {
    if (hwnd_) {
      errOut = "Window already created";
      return false;
    }

    SetProcessDpiAwarenessContext(DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2);

    if (!ensureFactories(errOut)) {
      return false;
    }

    HINSTANCE hInst = GetModuleHandleW(nullptr);
    if (!gWindowClassRegistered) {
      WNDCLASSEXW wc{};
      wc.cbSize = sizeof(WNDCLASSEXW);
      wc.style = CS_HREDRAW | CS_VREDRAW | CS_DBLCLKS;
      wc.lpfnWndProc = staticWndProc;
      wc.hInstance = hInst;
      wc.hCursor = LoadCursorW(nullptr, IDC_ARROW);
      wc.hbrBackground = nullptr;
      wc.lpszClassName = kWindowClassName;
      if (!RegisterClassExW(&wc)) {
        DWORD err = GetLastError();
        if (err != ERROR_CLASS_ALREADY_EXISTS) {
          errOut = "RegisterClassExW failed";
          return false;
        }
      }
      gWindowClassRegistered = true;
    }

    minWidth_ = std::max(240, opts.minWidth);
    minHeight_ = std::max(180, opts.minHeight);
    darkMode_ = opts.darkMode;
    clientWidthDip_ = static_cast<float>(std::max(160, opts.width));
    clientHeightDip_ = static_cast<float>(std::max(120, opts.height));

    UINT sysDpi = GetDpiForSystem();
    dpiScale_ = (sysDpi > 0) ? (static_cast<float>(sysDpi) / 96.0f) : 1.0f;

    RECT rc{
      0, 0,
      static_cast<LONG>(std::round(clientWidthDip_ * dpiScale_)),
      static_cast<LONG>(std::round(clientHeightDip_ * dpiScale_))
    };
    AdjustWindowRectExForDpi(&rc, WS_OVERLAPPEDWINDOW, FALSE, 0, sysDpi > 0 ? sysDpi : 96u);

    std::wstring wTitle = utf8ToWide(opts.title);
    hwnd_ = CreateWindowExW(
      0,
      kWindowClassName,
      wTitle.c_str(),
      WS_OVERLAPPEDWINDOW,
      CW_USEDEFAULT,
      CW_USEDEFAULT,
      rc.right - rc.left,
      rc.bottom - rc.top,
      nullptr,
      nullptr,
      hInst,
      this
    );
    if (!hwnd_) {
      errOut = "CreateWindowExW failed";
      return false;
    }

    UINT winDpi = GetDpiForWindow(hwnd_);
    if (winDpi > 0) {
      dpiScale_ = static_cast<float>(winDpi) / 96.0f;
    }
    applyDwmDarkMode();

    RECT adj{
      0, 0,
      static_cast<LONG>(std::round(clientWidthDip_ * dpiScale_)),
      static_cast<LONG>(std::round(clientHeightDip_ * dpiScale_))
    };
    AdjustWindowRectExForDpi(&adj, WS_OVERLAPPEDWINDOW, FALSE, 0, winDpi > 0 ? winDpi : 96u);
    SetWindowPos(
      hwnd_, nullptr, 0, 0, adj.right - adj.left, adj.bottom - adj.top,
      SWP_NOMOVE | SWP_NOZORDER | SWP_NOACTIVATE
    );

    RECT actualClient{};
    if (GetClientRect(hwnd_, &actualClient) && actualClient.right > 0 && actualClient.bottom > 0) {
      clientWidthDip_ = static_cast<float>(actualClient.right) / dpiScale_;
      clientHeightDip_ = static_cast<float>(actualClient.bottom) / dpiScale_;
    }

    open_ = true;

    if (!opts.hidden) {
      ShowWindow(hwnd_, SW_SHOW);
      UpdateWindow(hwnd_);
    }

    ensureRenderTarget();
    return true;
  }

  void destroyWindow() override {
    open_ = false;
    discardRenderTarget();
    imageCache_.clear();

    if (hwnd_) {
      HWND h = hwnd_;
      hwnd_ = nullptr;
      SetWindowLongPtrW(h, GWLP_USERDATA, 0);
      DestroyWindow(h);
    }

    measurer_.setFactory(nullptr);
    imageCache_.setFactory(nullptr);
    wicFactory_.Reset();
    dwriteFactory_.Reset();
    d2dFactory_.Reset();

    if (comInitialized_) {
      CoUninitialize();
      comInitialized_ = false;
    }
  }

  bool isOpen() const override { return open_; }

  void setTitle(const std::string& title) override {
    if (!hwnd_) return;
    std::wstring w = utf8ToWide(title);
    SetWindowTextW(hwnd_, w.c_str());
  }

  void setDarkMode(bool dark) override {
    darkMode_ = dark;
    applyDwmDarkMode();
  }

  void resize(int width, int height) override {
    if (!hwnd_) return;
    int w = std::max(minWidth_, width);
    int h = std::max(minHeight_, height);
    UINT dpi = GetDpiForWindow(hwnd_);
    float scale = dpi > 0 ? static_cast<float>(dpi) / 96.0f : dpiScale_;
    RECT rc{
      0, 0,
      static_cast<LONG>(std::round(w * scale)),
      static_cast<LONG>(std::round(h * scale))
    };
    AdjustWindowRectExForDpi(&rc, WS_OVERLAPPEDWINDOW, FALSE, 0, dpi > 0 ? dpi : 96u);
    SetWindowPos(
      hwnd_, nullptr, 0, 0, rc.right - rc.left, rc.bottom - rc.top,
      SWP_NOMOVE | SWP_NOZORDER | SWP_NOACTIVATE
    );
    clientWidthDip_ = static_cast<float>(w);
    clientHeightDip_ = static_cast<float>(h);
  }

  bool pumpEvents() override {
    MSG msg{};
    while (PeekMessageW(&msg, nullptr, 0, 0, PM_REMOVE)) {
      if (msg.message == WM_QUIT) {
        open_ = false;
        break;
      }
      TranslateMessage(&msg);
      DispatchMessageW(&msg);
    }
    return open_;
  }

  void requestRedraw() override {
    if (hwnd_) {
      InvalidateRect(hwnd_, nullptr, FALSE);
    }
  }

  void renderWith(NsDesktopEngine& engine) override {
    if (!hwnd_ || !ensureRenderTarget() || !solidBrush_) return;

    renderTarget_->BeginDraw();
    NsDirect2DCanvas canvas(
      d2dFactory_.Get(),
      dwriteFactory_.Get(),
      renderTarget_.Get(),
      solidBrush_.Get(),
      measurer_,
      imageCache_,
      false,
      engine.isDarkMode()
    );
    engine.paintTree(canvas);
    HRESULT hr = renderTarget_->EndDraw();
    if (hr == D2DERR_RECREATE_TARGET) {
      discardRenderTarget();
    }
  }

  bool captureScreenshot(
    const std::string& pngPath, NsDesktopEngine& engine, std::string& errOut
  ) override {
    if (!ensureFactories(errOut)) return false;

    UINT pixW = std::max<UINT>(1u, static_cast<UINT>(std::round(clientWidthDip_ * dpiScale_)));
    UINT pixH = std::max<UINT>(1u, static_cast<UINT>(std::round(clientHeightDip_ * dpiScale_)));

    ComPtr<IWICBitmap> wicBitmap;
    HRESULT hr = wicFactory_->CreateBitmap(
      pixW, pixH, GUID_WICPixelFormat32bppPBGRA, WICBitmapCacheOnDemand, &wicBitmap
    );
    if (FAILED(hr) || !wicBitmap) {
      errOut = "CreateBitmap failed";
      return false;
    }

    D2D1_RENDER_TARGET_PROPERTIES rtProps = D2D1::RenderTargetProperties(
      D2D1_RENDER_TARGET_TYPE_DEFAULT,
      D2D1::PixelFormat(DXGI_FORMAT_B8G8R8A8_UNORM, D2D1_ALPHA_MODE_PREMULTIPLIED),
      96.0f * dpiScale_,
      96.0f * dpiScale_
    );

    ComPtr<ID2D1RenderTarget> wicRT;
    hr = d2dFactory_->CreateWicBitmapRenderTarget(wicBitmap.Get(), rtProps, &wicRT);
    if (FAILED(hr) || !wicRT) {
      errOut = "CreateWicBitmapRenderTarget failed";
      return false;
    }

    wicRT->SetAntialiasMode(D2D1_ANTIALIAS_MODE_PER_PRIMITIVE);
    wicRT->SetTextAntialiasMode(D2D1_TEXT_ANTIALIAS_MODE_GRAYSCALE);

    ComPtr<ID2D1SolidColorBrush> offscreenBrush;
    hr = wicRT->CreateSolidColorBrush(D2D1::ColorF(D2D1::ColorF::White), &offscreenBrush);
    if (FAILED(hr) || !offscreenBrush) {
      errOut = "CreateSolidColorBrush failed";
      return false;
    }

    wicRT->BeginDraw();
    NsDirect2DCanvas canvas(
      d2dFactory_.Get(),
      dwriteFactory_.Get(),
      wicRT.Get(),
      offscreenBrush.Get(),
      measurer_,
      imageCache_,
      true,
      engine.isDarkMode()
    );
    engine.paintTree(canvas);
    hr = wicRT->EndDraw();
    if (FAILED(hr)) {
      errOut = "Offscreen EndDraw failed";
      return false;
    }

    std::wstring wPath = utf8ToWide(pngPath);
    ComPtr<IWICStream> stream;
    hr = wicFactory_->CreateStream(&stream);
    if (FAILED(hr) || !stream) {
      errOut = "CreateStream failed";
      return false;
    }
    hr = stream->InitializeFromFilename(wPath.c_str(), GENERIC_WRITE);
    if (FAILED(hr)) {
      errOut = "Failed to open PNG path for writing: " + pngPath;
      return false;
    }

    ComPtr<IWICBitmapEncoder> encoder;
    hr = wicFactory_->CreateEncoder(GUID_ContainerFormatPng, nullptr, &encoder);
    if (FAILED(hr) || !encoder) { errOut = "CreateEncoder(PNG) failed"; return false; }
    hr = encoder->Initialize(stream.Get(), WICBitmapEncoderNoCache);
    if (FAILED(hr)) { errOut = "Encoder Initialize failed"; return false; }

    ComPtr<IWICBitmapFrameEncode> frame;
    hr = encoder->CreateNewFrame(&frame, nullptr);
    if (FAILED(hr) || !frame) { errOut = "CreateNewFrame failed"; return false; }
    hr = frame->Initialize(nullptr);
    if (FAILED(hr)) { errOut = "Frame Initialize failed"; return false; }
    hr = frame->SetSize(pixW, pixH);
    if (FAILED(hr)) { errOut = "Frame SetSize failed"; return false; }
    WICPixelFormatGUID fmt = GUID_WICPixelFormat32bppBGRA;
    frame->SetPixelFormat(&fmt);
    hr = frame->WriteSource(wicBitmap.Get(), nullptr);
    if (FAILED(hr)) { errOut = "Frame WriteSource failed"; return false; }
    hr = frame->Commit();
    if (FAILED(hr)) { errOut = "Frame Commit failed"; return false; }
    hr = encoder->Commit();
    if (FAILED(hr)) { errOut = "Encoder Commit failed"; return false; }

    return true;
  }

  float getDpiScale() const override { return dpiScale_; }
  std::string getDisplayBackend() const override { return "win32-d2d"; }
  float getWidth() const override { return clientWidthDip_; }
  float getHeight() const override { return clientHeightDip_; }
  NsTextMeasurer& textMeasurer() override { return measurer_; }
  NsThemeStyle getThemeStyle() const override { return NsThemeStyle::Fluent; }

  void setCursor(NsCursorKind cursor) override {
    currentCursor_ = cursor;
    applyCurrentCursor();
  }

  void setPointerCapture(bool capture) override {
    if (!hwnd_) return;
    if (capture) SetCapture(hwnd_);
    else ReleaseCapture();
  }

  bool measureImage(const std::string& src, float& outWidth, float& outHeight) override {
    return imageCache_.measureImage(src, outWidth, outHeight);
  }

private:
  bool ensureFactories(std::string& errOut) {
    if (!comInitialized_) {
      HRESULT hr = CoInitializeEx(nullptr, COINIT_APARTMENTTHREADED);
      if (SUCCEEDED(hr) || hr == RPC_E_CHANGED_MODE) {
        comInitialized_ = (hr != RPC_E_CHANGED_MODE);
      }
    }

    if (!d2dFactory_) {
      D2D1_FACTORY_OPTIONS opts{};
      HRESULT hr = D2D1CreateFactory(
        D2D1_FACTORY_TYPE_SINGLE_THREADED,
        __uuidof(ID2D1Factory),
        &opts,
        reinterpret_cast<void**>(d2dFactory_.GetAddressOf())
      );
      if (FAILED(hr)) {
        errOut = "D2D1CreateFactory failed";
        return false;
      }
    }

    if (!dwriteFactory_) {
      HRESULT hr = DWriteCreateFactory(
        DWRITE_FACTORY_TYPE_SHARED,
        __uuidof(IDWriteFactory),
        reinterpret_cast<IUnknown**>(dwriteFactory_.GetAddressOf())
      );
      if (FAILED(hr)) {
        errOut = "DWriteCreateFactory failed";
        return false;
      }
      measurer_.setFactory(dwriteFactory_.Get());
    }

    if (!wicFactory_) {
      HRESULT hr = CoCreateInstance(
        CLSID_WICImagingFactory,
        nullptr,
        CLSCTX_INPROC_SERVER,
        IID_PPV_ARGS(&wicFactory_)
      );
      if (FAILED(hr)) {
        errOut = "CoCreateInstance(CLSID_WICImagingFactory) failed";
        return false;
      }
      imageCache_.setFactory(wicFactory_.Get());
    }

    return true;
  }

  bool ensureRenderTarget() {
    if (renderTarget_) return true;
    if (!hwnd_ || !d2dFactory_) return false;

    RECT rc{};
    GetClientRect(hwnd_, &rc);
    UINT32 pw = std::max<UINT32>(1u, static_cast<UINT32>(rc.right - rc.left));
    UINT32 ph = std::max<UINT32>(1u, static_cast<UINT32>(rc.bottom - rc.top));

    D2D1_RENDER_TARGET_PROPERTIES rtProps = D2D1::RenderTargetProperties(
      D2D1_RENDER_TARGET_TYPE_DEFAULT,
      D2D1::PixelFormat(DXGI_FORMAT_B8G8R8A8_UNORM, D2D1_ALPHA_MODE_PREMULTIPLIED),
      96.0f * dpiScale_,
      96.0f * dpiScale_
    );
    D2D1_HWND_RENDER_TARGET_PROPERTIES hwndProps = D2D1::HwndRenderTargetProperties(
      hwnd_,
      D2D1::SizeU(pw, ph),
      D2D1_PRESENT_OPTIONS_IMMEDIATELY
    );

    HRESULT hr = d2dFactory_->CreateHwndRenderTarget(rtProps, hwndProps, &renderTarget_);
    if (FAILED(hr) || !renderTarget_) return false;

    renderTarget_->SetAntialiasMode(D2D1_ANTIALIAS_MODE_PER_PRIMITIVE);
    renderTarget_->SetTextAntialiasMode(D2D1_TEXT_ANTIALIAS_MODE_GRAYSCALE);
    renderTarget_->CreateSolidColorBrush(D2D1::ColorF(D2D1::ColorF::White), &solidBrush_);

    imageCache_.invalidateD2DBitmaps();
    return true;
  }

  void discardRenderTarget() {
    imageCache_.invalidateD2DBitmaps();
    solidBrush_.Reset();
    renderTarget_.Reset();
  }

  void applyDwmDarkMode() {
    if (!hwnd_) return;
    BOOL dark = darkMode_ ? TRUE : FALSE;
    HRESULT hr = DwmSetWindowAttribute(hwnd_, DWMWA_USE_IMMERSIVE_DARK_MODE, &dark, sizeof(dark));
    if (FAILED(hr)) {
      DwmSetWindowAttribute(hwnd_, 19, &dark, sizeof(dark));
    }
  }

  void applyCurrentCursor() {
    LPCWSTR id = IDC_ARROW;
    if (currentCursor_ == NsCursorKind::Text) id = IDC_IBEAM;
    else if (currentCursor_ == NsCursorKind::Pointer) id = IDC_HAND;
    SetCursor(LoadCursorW(nullptr, id));
  }

  static LRESULT CALLBACK staticWndProc(HWND hwnd, UINT msg, WPARAM wParam, LPARAM lParam) {
    NsWin32WindowBackend* self = nullptr;
    if (msg == WM_NCCREATE) {
      auto* cs = reinterpret_cast<CREATESTRUCTW*>(lParam);
      self = reinterpret_cast<NsWin32WindowBackend*>(cs->lpCreateParams);
      SetWindowLongPtrW(hwnd, GWLP_USERDATA, reinterpret_cast<LONG_PTR>(self));
      self->hwnd_ = hwnd;
    } else {
      self = reinterpret_cast<NsWin32WindowBackend*>(GetWindowLongPtrW(hwnd, GWLP_USERDATA));
    }
    if (self) return self->handleMessage(msg, wParam, lParam);
    return DefWindowProcW(hwnd, msg, wParam, lParam);
  }

  LRESULT handleMessage(UINT msg, WPARAM wParam, LPARAM lParam) {
    switch (msg) {
      case WM_ERASEBKGND:
        return 1;

      case WM_PAINT: {
        PAINTSTRUCT ps{};
        BeginPaint(hwnd_, &ps);
        if (engine_) engine_->render();
        EndPaint(hwnd_, &ps);
        return 0;
      }

      case WM_GETMINMAXINFO: {
        auto* mmi = reinterpret_cast<MINMAXINFO*>(lParam);
        mmi->ptMinTrackSize.x = static_cast<LONG>(std::round(minWidth_ * dpiScale_));
        mmi->ptMinTrackSize.y = static_cast<LONG>(std::round(minHeight_ * dpiScale_));
        return 0;
      }

      case WM_SIZE: {
        UINT pw = LOWORD(lParam);
        UINT ph = HIWORD(lParam);
        if (pw > 0 && ph > 0) {
          if (renderTarget_) {
            renderTarget_->Resize(D2D1::SizeU(pw, ph));
          }
          clientWidthDip_ = static_cast<float>(pw) / dpiScale_;
          clientHeightDip_ = static_cast<float>(ph) / dpiScale_;
          if (engine_) {
            engine_->onResize(clientWidthDip_, clientHeightDip_);
          }
        }
        return 0;
      }

      case WM_DPICHANGED: {
        UINT newDpi = HIWORD(wParam);
        if (newDpi > 0) {
          dpiScale_ = static_cast<float>(newDpi) / 96.0f;
          if (renderTarget_) {
            renderTarget_->SetDpi(96.0f * dpiScale_, 96.0f * dpiScale_);
          }
        }
        auto* suggested = reinterpret_cast<const RECT*>(lParam);
        if (suggested) {
          SetWindowPos(
            hwnd_, nullptr, suggested->left, suggested->top,
            suggested->right - suggested->left, suggested->bottom - suggested->top,
            SWP_NOZORDER | SWP_NOACTIVATE
          );
        }
        RECT actualClient{};
        if (GetClientRect(hwnd_, &actualClient) && actualClient.right > 0 && actualClient.bottom > 0) {
          clientWidthDip_ = static_cast<float>(actualClient.right) / dpiScale_;
          clientHeightDip_ = static_cast<float>(actualClient.bottom) / dpiScale_;
          if (engine_) {
            engine_->onResize(clientWidthDip_, clientHeightDip_);
          }
        }
        return 0;
      }

      case WM_MOUSEMOVE: {
        if (!trackingMouseLeave_) {
          TRACKMOUSEEVENT tme{sizeof(TRACKMOUSEEVENT), TME_LEAVE, hwnd_, 0};
          TrackMouseEvent(&tme);
          trackingMouseLeave_ = true;
        }
        if (engine_) {
          float x = static_cast<float>(GET_X_LPARAM(lParam)) / dpiScale_;
          float y = static_cast<float>(GET_Y_LPARAM(lParam)) / dpiScale_;
          engine_->onPointerMove(x, y);
        }
        return 0;
      }

      case WM_MOUSELEAVE:
        trackingMouseLeave_ = false;
        if (engine_) engine_->onPointerLeave();
        return 0;

      case WM_SETCURSOR:
        if (LOWORD(lParam) == HTCLIENT) {
          applyCurrentCursor();
          return TRUE;
        }
        break;

      case WM_LBUTTONDOWN: {
        SetFocus(hwnd_);
        if (engine_) {
          float x = static_cast<float>(GET_X_LPARAM(lParam)) / dpiScale_;
          float y = static_cast<float>(GET_Y_LPARAM(lParam)) / dpiScale_;
          engine_->onPointerDown(x, y);
        }
        return 0;
      }

      case WM_LBUTTONUP: {
        if (engine_) {
          float x = static_cast<float>(GET_X_LPARAM(lParam)) / dpiScale_;
          float y = static_cast<float>(GET_Y_LPARAM(lParam)) / dpiScale_;
          engine_->onPointerUp(x, y);
        }
        return 0;
      }

      case WM_MOUSEWHEEL: {
        if (engine_) {
          POINT pt{GET_X_LPARAM(lParam), GET_Y_LPARAM(lParam)};
          ScreenToClient(hwnd_, &pt);
          float x = static_cast<float>(pt.x) / dpiScale_;
          float y = static_cast<float>(pt.y) / dpiScale_;
          float delta = static_cast<float>(GET_WHEEL_DELTA_WPARAM(wParam)) / 120.0f * 48.0f;
          engine_->onWheel(x, y, delta, 0.0f);
        }
        return 0;
      }

      case WM_MOUSEHWHEEL: {
        if (engine_) {
          POINT pt{GET_X_LPARAM(lParam), GET_Y_LPARAM(lParam)};
          ScreenToClient(hwnd_, &pt);
          float x = static_cast<float>(pt.x) / dpiScale_;
          float y = static_cast<float>(pt.y) / dpiScale_;
          float delta = static_cast<float>(GET_WHEEL_DELTA_WPARAM(wParam)) / 120.0f * 48.0f;
          engine_->onWheel(x, y, 0.0f, -delta);
        }
        return 0;
      }

      case WM_CHAR: {
        wchar_t ch = static_cast<wchar_t>(wParam);
        if (ch >= 0xd800 && ch <= 0xdbff) {
          highSurrogate_ = ch;
        } else if (ch >= 0xdc00 && ch <= 0xdfff) {
          if (highSurrogate_ != 0 && engine_) {
            uint32_t cp = 0x10000u +
              ((static_cast<uint32_t>(highSurrogate_ - 0xd800) << 10) |
               static_cast<uint32_t>(ch - 0xdc00));
            engine_->onCharInput(cp);
          }
          highSurrogate_ = 0;
        } else {
          highSurrogate_ = 0;
          if (engine_) engine_->onCharInput(static_cast<uint32_t>(ch));
        }
        return 0;
      }

      case WM_KEYDOWN:
        if (engine_) engine_->onKeyDown(static_cast<uint32_t>(wParam));
        return 0;

      case WM_CLOSE:
        open_ = false;
        if (engine_) engine_->onCloseRequested();
        DestroyWindow(hwnd_);
        return 0;

      case WM_DESTROY:
        open_ = false;
        hwnd_ = nullptr;
        return 0;

      default:
        break;
    }
    return DefWindowProcW(hwnd_, msg, wParam, lParam);
  }

  NsDesktopEngine* engine_ = nullptr;
  HWND hwnd_ = nullptr;
  bool comInitialized_ = false;
  bool open_ = false;
  bool darkMode_ = true;
  bool trackingMouseLeave_ = false;
  wchar_t highSurrogate_ = 0;

  int minWidth_ = 480;
  int minHeight_ = 360;
  float clientWidthDip_ = 1200.0f;
  float clientHeightDip_ = 800.0f;
  float dpiScale_ = 1.0f;
  NsCursorKind currentCursor_ = NsCursorKind::Default;

  NsDirectWriteTextMeasurer measurer_;
  WicImageCache imageCache_;

  ComPtr<ID2D1Factory> d2dFactory_;
  ComPtr<IDWriteFactory> dwriteFactory_;
  ComPtr<IWICImagingFactory> wicFactory_;
  ComPtr<ID2D1HwndRenderTarget> renderTarget_;
  ComPtr<ID2D1SolidColorBrush> solidBrush_;
};

} // namespace

std::unique_ptr<NsDesktopWindowBackend> nsCreatePlatformWindowBackend(NsDesktopEngine* engine) {
  return std::make_unique<NsWin32WindowBackend>(engine);
}

} // namespace ns::desktop
