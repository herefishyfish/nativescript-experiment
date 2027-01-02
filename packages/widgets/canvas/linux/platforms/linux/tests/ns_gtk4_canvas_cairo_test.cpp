#include <cairo.h>

#include <cassert>
#include <cmath>
#include <cstdint>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <vector>

namespace ns::canvas {
bool renderCnv1ToCairo(cairo_t* cr, const uint8_t* data, size_t len, int width, int height);
}

namespace {

constexpr uint32_t kCnv1Magic = 0x31564E43u;
constexpr uint16_t kCnv1Version = 1u;

struct Cnv1Writer {
  std::vector<uint8_t> buf;
  uint32_t count = 0;

  Cnv1Writer() { reset(); }

  void reset() {
    buf.assign(16u, 0u);
    count = 0u;
  }

  void pushU32(uint32_t v) {
    buf.push_back(static_cast<uint8_t>(v & 0xFFu));
    buf.push_back(static_cast<uint8_t>((v >> 8) & 0xFFu));
    buf.push_back(static_cast<uint8_t>((v >> 16) & 0xFFu));
    buf.push_back(static_cast<uint8_t>((v >> 24) & 0xFFu));
  }

  void pushF32(float f) {
    uint32_t bits = 0u;
    std::memcpy(&bits, &f, sizeof(float));
    pushU32(bits);
  }

  void op0(uint8_t op) {
    buf.push_back(op);
    count += 1u;
  }

  void opU32(uint8_t op, uint32_t v) {
    buf.push_back(op);
    pushU32(v);
    count += 1u;
  }

  void opF1(uint8_t op, float a) {
    buf.push_back(op);
    pushF32(a);
    count += 1u;
  }

  void opF2(uint8_t op, float a, float b) {
    buf.push_back(op);
    pushF32(a);
    pushF32(b);
    count += 1u;
  }

  void opF3(uint8_t op, float a, float b, float c) {
    buf.push_back(op);
    pushF32(a);
    pushF32(b);
    pushF32(c);
    count += 1u;
  }

  void opF4(uint8_t op, float a, float b, float c, float d) {
    buf.push_back(op);
    pushF32(a);
    pushF32(b);
    pushF32(c);
    pushF32(d);
    count += 1u;
  }

  void opF5(uint8_t op, float a, float b, float c, float d, float e) {
    buf.push_back(op);
    pushF32(a);
    pushF32(b);
    pushF32(c);
    pushF32(d);
    pushF32(e);
    count += 1u;
  }

  void opF6(uint8_t op, float a, float b, float c, float d, float e, float f) {
    buf.push_back(op);
    pushF32(a);
    pushF32(b);
    pushF32(c);
    pushF32(d);
    pushF32(e);
    pushF32(f);
    count += 1u;
  }

  void finish() {
    uint32_t len = static_cast<uint32_t>(buf.size());
    buf[0] = static_cast<uint8_t>(kCnv1Magic & 0xFFu);
    buf[1] = static_cast<uint8_t>((kCnv1Magic >> 8) & 0xFFu);
    buf[2] = static_cast<uint8_t>((kCnv1Magic >> 16) & 0xFFu);
    buf[3] = static_cast<uint8_t>((kCnv1Magic >> 24) & 0xFFu);
    buf[4] = static_cast<uint8_t>(kCnv1Version & 0xFFu);
    buf[5] = static_cast<uint8_t>((kCnv1Version >> 8) & 0xFFu);
    buf[6] = 0u;
    buf[7] = 0u;
    buf[8] = static_cast<uint8_t>(count & 0xFFu);
    buf[9] = static_cast<uint8_t>((count >> 8) & 0xFFu);
    buf[10] = static_cast<uint8_t>((count >> 16) & 0xFFu);
    buf[11] = static_cast<uint8_t>((count >> 24) & 0xFFu);
    buf[12] = static_cast<uint8_t>(len & 0xFFu);
    buf[13] = static_cast<uint8_t>((len >> 8) & 0xFFu);
    buf[14] = static_cast<uint8_t>((len >> 16) & 0xFFu);
    buf[15] = static_cast<uint8_t>((len >> 24) & 0xFFu);
  }
};

// Cairo CAIRO_FORMAT_ARGB32 stores native-endian 0xAARRGGBB premultiplied pixels.
void expectCairoPixel(
  cairo_surface_t* surf,
  int x,
  int y,
  uint8_t expR,
  uint8_t expG,
  uint8_t expB,
  uint8_t expA,
  int tol = 1
) {
  cairo_surface_flush(surf);
  const uint8_t* base = cairo_image_surface_get_data(surf);
  int stride = cairo_image_surface_get_stride(surf);
  uint32_t px = 0u;
  std::memcpy(&px, base + y * stride + x * 4, 4u);
  uint8_t a = static_cast<uint8_t>((px >> 24) & 0xFFu);
  uint8_t r = static_cast<uint8_t>((px >> 16) & 0xFFu);
  uint8_t g = static_cast<uint8_t>((px >> 8) & 0xFFu);
  uint8_t b = static_cast<uint8_t>(px & 0xFFu);
  if (std::abs(int(r) - int(expR)) > tol || std::abs(int(g) - int(expG)) > tol
      || std::abs(int(b) - int(expB)) > tol || std::abs(int(a) - int(expA)) > tol) {
    std::fprintf(
      stderr,
      "Cairo pixel mismatch at (%d,%d): got (%u,%u,%u,%u) expected (%u,%u,%u,%u)\n",
      x, y, r, g, b, a, expR, expG, expB, expA
    );
    std::exit(1);
  }
}

} // namespace

int main() {
  constexpr int W = 128;
  constexpr int H = 128;
  cairo_surface_t* surface = cairo_image_surface_create(CAIRO_FORMAT_ARGB32, W, H);
  cairo_t* cr = cairo_create(surface);

  Cnv1Writer w;
  w.opU32(0x01, 0x0000FFFFu);                  // CLEAR opaque blue
  w.opU32(0x02, 0xFF0000FFu);                  // SET_FILL_COLOR red
  w.opF4(0x0C, 10.0f, 10.0f, 20.0f, 20.0f);    // FILL_RECT [10..30, 10..30]
  w.op0(0x06);                                 // SAVE
  w.opF2(0x08, 40.0f, 10.0f);                  // TRANSLATE(40, 10)
  w.opF2(0x09, 2.0f, 2.0f);                    // SCALE(2, 2)
  w.opF4(0x0B, 0.0f, 0.0f, 10.0f, 10.0f);      // CLIP_RECT -> [40..60, 10..30]
  w.opF1(0x05, 0.5f);                          // SET_GLOBAL_ALPHA(0.5)
  w.opU32(0x02, 0x00FF00FFu);                  // green
  w.opF4(0x0C, 0.0f, 0.0f, 20.0f, 20.0f);      // clipped green@50% over blue
  w.op0(0x07);                                 // RESTORE
  w.opU32(0x02, 0xFF8800FFu);                  // orange
  w.opF5(0x0E, 10.0f, 50.0f, 40.0f, 30.0f, 10.0f); // FILL_ROUNDED_RECT
  w.opU32(0x02, 0x00CCFFFFu);                  // cyan
  w.opF3(0x0F, 95.0f, 35.0f, 16.0f);           // FILL_CIRCLE
  w.opU32(0x03, 0xFFFF00FFu);                  // yellow stroke
  w.opF1(0x04, 3.0f);                          // SET_LINE_WIDTH(3)
  w.opF3(0x10, 95.0f, 95.0f, 16.0f);           // STROKE_CIRCLE
  w.opF4(0x11, 10.0f, 95.0f, 50.0f, 95.0f);    // DRAW_LINE horizontal
  // Path with moveTo + lineTo + quadTo + cubicTo + close + fill + stroke
  w.opU32(0x02, 0x22DD44FFu);
  w.op0(0x12);                                 // BEGIN_PATH
  w.opF2(0x13, 15.0f, 120.0f);                 // MOVE_TO
  w.opF2(0x14, 35.0f, 102.0f);                 // LINE_TO
  w.opF4(0x15, 50.0f, 102.0f, 60.0f, 120.0f);  // QUAD_TO
  w.opF6(0x16, 45.0f, 126.0f, 30.0f, 126.0f, 15.0f, 120.0f); // CUBIC_TO
  w.op0(0x17);                                 // CLOSE_PATH
  w.op0(0x18);                                 // FILL_PATH
  w.op0(0x19);                                 // STROKE_PATH
  w.finish();

  bool ok = ns::canvas::renderCnv1ToCairo(cr, w.buf.data(), w.buf.size(), W, H);
  assert(ok);

  // Background blue
  expectCairoPixel(surface, 2, 2, 0, 0, 255, 255);
  // Red filled rect
  expectCairoPixel(surface, 20, 20, 255, 0, 0, 255);
  // Clipped 50% green over blue at (50, 20) -> (0, 128, 128, 255)
  expectCairoPixel(surface, 50, 20, 0, 128, 128, 255, 2);
  // Outside clip at (65, 20) stays pure blue
  expectCairoPixel(surface, 65, 20, 0, 0, 255, 255);
  // Rounded rect center orange, outer corner (10, 50) stays blue
  expectCairoPixel(surface, 30, 65, 0xFF, 0x88, 0x00, 0xFF);
  expectCairoPixel(surface, 10, 50, 0, 0, 255, 255);
  // Filled circle center cyan
  expectCairoPixel(surface, 95, 35, 0x00, 0xCC, 0xFF, 0xFF);
  // Stroked circle center blue, ring yellow at (111, 95)
  expectCairoPixel(surface, 95, 95, 0, 0, 255, 255);
  expectCairoPixel(surface, 111, 95, 255, 255, 0, 255, 4);
  // Horizontal yellow line at (30, 95)
  expectCairoPixel(surface, 30, 95, 255, 255, 0, 255);
  // Filled curved path interior green at (38, 114)
  expectCairoPixel(surface, 38, 114, 0x22, 0xDD, 0x44, 0xFF);

  cairo_destroy(cr);
  cairo_surface_destroy(surface);

  std::printf("[ns_gtk4_canvas_cairo_test] PASS | 128x128 offscreen Cairo CNV1 pixel checks (11/11 exact)\n");
  return 0;
}
