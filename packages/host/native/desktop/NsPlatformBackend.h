#pragma once

#include "NsDesktopTypes.h"

#include <memory>
#include <string>

namespace ns::desktop {

class NsDesktopEngine;

/**
 * SOLID text measurement abstraction implemented once per OS (DirectWrite on Windows,
 * PangoCairo on Linux, CoreText on macOS).
 */
class NsTextMeasurer {
public:
  virtual ~NsTextMeasurer() = default;

  /**
   * Measure UTF-8 `text` rendered with `style`.
   * If `style.textWrap` is true and `maxWidth > 0`, wrap at `maxWidth` DIPs.
   */
  virtual NsTextMetrics measureText(
    const std::string& text,
    const NsTextStyle& style,
    float maxWidth
  ) = 0;

  /**
   * Return the X offset in DIPs of the caret at UTF-8 byte index `utf8BytePos`.
   * Backends may override with native hit-testing (DirectWrite / Pango); the default
   * measures the prefix substring cleanly.
   */
  virtual float measureCaretX(
    const std::string& text,
    size_t utf8BytePos,
    const NsTextStyle& style,
    float /*maxWidth*/
  ) {
    if (utf8BytePos == 0 || text.empty()) return 0.0f;
    size_t clamped = std::min(utf8BytePos, text.size());
    NsTextStyle singleLine = style;
    singleLine.textWrap = false;
    singleLine.maxLines = 0;
    return measureText(text.substr(0, clamped), singleLine, -1.0f).width;
  }
};

/**
 * SOLID 2D vector + text + image canvas abstraction implemented once per OS
 * (Direct2D + DirectWrite + WIC on Windows, Cairo + PangoCairo + GdkPixbuf on Linux).
 *
 * State stack invariants:
 * - `pushOpacity(alpha)` multiplies onto an opacity stack starting at 1.0; every draw call
 *   multiplies its color/image alpha by the current top of the opacity stack.
 * - `pushTransform(tx, ty, sx, sy, rotDeg, ox, oy)` composes local transform
 *   `T(tx + ox, ty + oy) * R(rotDeg) * S(sx, sy) * T(-ox, -oy)` onto the current transform stack.
 * - `pushClip(x, y, w, h, radius)` clips subsequent draws to the rounded rectangle `(x, y, w, h, radius)`
 *   in current local coordinates until `popClip()`.
 */
class NsCanvas2D {
public:
  virtual ~NsCanvas2D() = default;

  virtual void clear(NsColorRgba rgba) = 0;

  virtual void fillRoundedRect(
    float x, float y, float w, float h, float rx, float ry, NsColorRgba rgba
  ) = 0;

  virtual void strokeRoundedRect(
    float x, float y, float w, float h, float rx, float ry, float width, NsColorRgba rgba
  ) = 0;

  virtual void fillCircle(float cx, float cy, float r, NsColorRgba rgba) = 0;

  /** Draw a rounded-cap circular arc from `startRad` sweeping `sweepRad` radians clockwise. */
  virtual void strokeArc(
    float cx, float cy, float r, float startRad, float sweepRad, float width, NsColorRgba rgba
  ) = 0;

  /** Draw a full 360-degree stroked circle (backends may override with DrawEllipse / cairo_arc). */
  virtual void strokeCircle(
    float cx, float cy, float r, float width, NsColorRgba rgba
  ) {
    constexpr float kPi = 3.14159265358979323846f;
    strokeArc(cx, cy, r, 0.0f, kPi, width, rgba);
    strokeArc(cx, cy, r, kPi, kPi, width, rgba);
  }

  virtual void drawText(
    const std::string& text,
    float x,
    float y,
    float w,
    float h,
    const NsTextStyle& style,
    NsColorRgba rgba
  ) = 0;

  virtual void drawImage(
    const std::string& src,
    float x,
    float y,
    float w,
    float h,
    int stretch,
    float cornerRadius
  ) = 0;

  virtual void pushClip(float x, float y, float w, float h, float radius) = 0;
  virtual void popClip() = 0;

  virtual void pushTransform(
    float tx, float ty, float sx, float sy, float rotDeg, float ox, float oy
  ) = 0;
  virtual void popTransform() = 0;

  virtual void pushOpacity(float alpha) = 0;
  virtual void popOpacity() = 0;
};

/**
 * SOLID OS windowing & presentation backend abstraction implemented once per OS.
 *
 * The backend forwards OS input/window events back into the owning `NsDesktopEngine` via:
 *   engine->onResize(w, h)
 *   engine->onCloseRequested()
 *   engine->onPointerMove(x, y)
 *   engine->onPointerLeave()
 *   engine->onPointerDown(x, y)
 *   engine->onPointerUp(x, y)
 *   engine->onWheel(x, y, deltaY, deltaX)
 *   engine->onCharInput(unicodeCp)
 *   engine->onKeyDown(keyCode)
 * and invokes `engine.paintTree(canvas)` inside `renderWith` / native paint callbacks / `captureScreenshot`.
 */
class NsDesktopWindowBackend {
public:
  virtual ~NsDesktopWindowBackend() = default;

  virtual bool createWindow(const NsWindowCreateOptions& opts, std::string& errOut) = 0;
  virtual void destroyWindow() = 0;
  virtual bool isOpen() const = 0;

  virtual void setTitle(const std::string& title) = 0;
  virtual void setDarkMode(bool dark) = 0;
  virtual void resize(int width, int height) = 0;

  /** Drain pending OS window messages non-blockingly. Returns false if the window closed. */
  virtual bool pumpEvents() = 0;
  virtual void requestRedraw() = 0;
  virtual void renderWith(NsDesktopEngine& engine) = 0;
  virtual bool captureScreenshot(
    const std::string& pngPath, NsDesktopEngine& engine, std::string& errOut
  ) = 0;

  virtual float getDpiScale() const = 0;
  virtual std::string getDisplayBackend() const = 0;
  virtual float getWidth() const = 0;
  virtual float getHeight() const = 0;

  virtual NsTextMeasurer& textMeasurer() = 0;

  // Optional platform hooks with sensible defaults
  virtual NsThemeStyle getThemeStyle() const { return NsThemeStyle::Fluent; }
  virtual void setCursor(NsCursorKind /*cursor*/) {}
  virtual void setPointerCapture(bool /*capture*/) {}
  virtual bool measureImage(const std::string& /*src*/, float& /*outWidth*/, float& /*outHeight*/) {
    return false;
  }
};

/**
 * Platform factory implemented exactly once by each OS host addon
 * (`NsWin32Backend.cpp` on Windows, `NsGtkCairoBackend.cpp` on Linux).
 */
std::unique_ptr<NsDesktopWindowBackend> nsCreatePlatformWindowBackend(NsDesktopEngine* engine);

} // namespace ns::desktop
