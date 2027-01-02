#include "../ns_canvas_ndk.h"

#include <assert.h>
#include <math.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <time.h>

typedef struct Cnv1Buf {
  uint8_t data[4096];
  size_t len;
  uint32_t count;
} Cnv1Buf;

static void write_u16_le(uint8_t* p, uint16_t v) {
  p[0] = (uint8_t)(v & 0xFFu);
  p[1] = (uint8_t)((v >> 8) & 0xFFu);
}

static void write_u32_le(uint8_t* p, uint32_t v) {
  p[0] = (uint8_t)(v & 0xFFu);
  p[1] = (uint8_t)((v >> 8) & 0xFFu);
  p[2] = (uint8_t)((v >> 16) & 0xFFu);
  p[3] = (uint8_t)((v >> 24) & 0xFFu);
}

static void write_f32_le(uint8_t* p, float f) {
  uint32_t bits = 0u;
  memcpy(&bits, &f, sizeof(float));
  write_u32_le(p, bits);
}

static void cnv_reset(Cnv1Buf* b) {
  b->len = NS_CNV1_HEADER_BYTES;
  b->count = 0u;
}

static void cnv_finish(Cnv1Buf* b) {
  write_u32_le(b->data + 0, NS_CNV1_MAGIC);
  write_u16_le(b->data + 4, NS_CNV1_VERSION);
  write_u16_le(b->data + 6, 0u);
  write_u32_le(b->data + 8, b->count);
  write_u32_le(b->data + 12, (uint32_t)b->len);
}

static void cnv_op0(Cnv1Buf* b, uint8_t op) {
  b->data[b->len++] = op;
  b->count += 1u;
}

static void cnv_u32(Cnv1Buf* b, uint8_t op, uint32_t v) {
  b->data[b->len++] = op;
  write_u32_le(b->data + b->len, v);
  b->len += 4u;
  b->count += 1u;
}

static void cnv_f1(Cnv1Buf* b, uint8_t op, float a) {
  b->data[b->len++] = op;
  write_f32_le(b->data + b->len, a);
  b->len += 4u;
  b->count += 1u;
}

static void cnv_f2(Cnv1Buf* b, uint8_t op, float a, float c) {
  b->data[b->len++] = op;
  write_f32_le(b->data + b->len, a);
  write_f32_le(b->data + b->len + 4u, c);
  b->len += 8u;
  b->count += 1u;
}

static void cnv_f3(Cnv1Buf* b, uint8_t op, float a, float c, float d) {
  b->data[b->len++] = op;
  write_f32_le(b->data + b->len, a);
  write_f32_le(b->data + b->len + 4u, c);
  write_f32_le(b->data + b->len + 8u, d);
  b->len += 12u;
  b->count += 1u;
}

static void cnv_f4(Cnv1Buf* b, uint8_t op, float a, float c, float d, float e) {
  b->data[b->len++] = op;
  write_f32_le(b->data + b->len, a);
  write_f32_le(b->data + b->len + 4u, c);
  write_f32_le(b->data + b->len + 8u, d);
  write_f32_le(b->data + b->len + 12u, e);
  b->len += 16u;
  b->count += 1u;
}

static void cnv_f5(Cnv1Buf* b, uint8_t op, float a, float c, float d, float e, float f) {
  b->data[b->len++] = op;
  write_f32_le(b->data + b->len, a);
  write_f32_le(b->data + b->len + 4u, c);
  write_f32_le(b->data + b->len + 8u, d);
  write_f32_le(b->data + b->len + 12u, e);
  write_f32_le(b->data + b->len + 16u, f);
  b->len += 20u;
  b->count += 1u;
}

static void cnv_f6(Cnv1Buf* b, uint8_t op, float a, float c, float d, float e, float f, float g) {
  b->data[b->len++] = op;
  write_f32_le(b->data + b->len, a);
  write_f32_le(b->data + b->len + 4u, c);
  write_f32_le(b->data + b->len + 8u, d);
  write_f32_le(b->data + b->len + 12u, e);
  write_f32_le(b->data + b->len + 16u, f);
  write_f32_le(b->data + b->len + 20u, g);
  b->len += 24u;
  b->count += 1u;
}

static const uint8_t* px_at(const NsCanvasSurface* s, int32_t x, int32_t y) {
  return s->pixels + (size_t)y * (size_t)s->strideBytes + (size_t)x * 4u;
}

static void expect_px(const NsCanvasSurface* s, int32_t x, int32_t y, uint8_t r, uint8_t g, uint8_t b, uint8_t a) {
  const uint8_t* p = px_at(s, x, y);
  if (p[0] != r || p[1] != g || p[2] != b || p[3] != a) {
    fprintf(stderr, "Pixel mismatch at (%d,%d): got (%u,%u,%u,%u), expected (%u,%u,%u,%u)\n",
            x, y, p[0], p[1], p[2], p[3], r, g, b, a);
    exit(1);
  }
}

static void test_validation_and_basic_ops(void) {
  uint8_t pixels[64 * 64 * 4];
  NsCanvasSurface s = { pixels, 64, 64, 64 * 4 };
  uint8_t bad[16] = { 0 };
  assert(ns_canvas_execute(&s, bad, sizeof(bad), NULL) == NS_CANVAS_ERR_INVALID_MAGIC);
  assert(ns_canvas_execute(&s, bad, 4u, NULL) == NS_CANVAS_ERR_TRUNCATED);

  Cnv1Buf b;
  cnv_reset(&b);
  cnv_u32(&b, NS_CANVAS_OP_CLEAR, 0x102030FFu);
  cnv_u32(&b, NS_CANVAS_OP_SET_FILL_COLOR, 0xFF0000FFu);
  cnv_f4(&b, NS_CANVAS_OP_FILL_RECT, 10.0f, 12.0f, 20.0f, 16.0f);
  cnv_u32(&b, NS_CANVAS_OP_SET_STROKE_COLOR, 0x00FF00FFu);
  cnv_f1(&b, NS_CANVAS_OP_SET_LINE_WIDTH, 2.0f);
  cnv_f4(&b, NS_CANVAS_OP_STROKE_RECT, 40.0f, 10.0f, 16.0f, 16.0f);
  cnv_finish(&b);

  NsCanvasStats stats = { 0u, 0u };
  assert(ns_canvas_execute(&s, b.data, b.len, &stats) == NS_CANVAS_OK);
  assert(stats.commandsExecuted == 6u);

  expect_px(&s, 2, 2, 0x10, 0x20, 0x30, 0xFF);
  expect_px(&s, 15, 18, 0xFF, 0x00, 0x00, 0xFF);
  expect_px(&s, 9, 18, 0x10, 0x20, 0x30, 0xFF);
  /* Top edge of stroked rect at (48, 10) is green */
  const uint8_t* sp = px_at(&s, 48, 10);
  assert(sp[1] > 200u && sp[0] < 50u);
  /* Interior of stroked rect at (48, 18) remains background */
  expect_px(&s, 48, 18, 0x10, 0x20, 0x30, 0xFF);
}

static void test_clip_transform_and_alpha(void) {
  uint8_t pixels[64 * 64 * 4];
  NsCanvasSurface s = { pixels, 64, 64, 64 * 4 };

  Cnv1Buf b;
  cnv_reset(&b);
  cnv_u32(&b, NS_CANVAS_OP_CLEAR, 0x0000FFFFu); /* opaque blue */
  cnv_op0(&b, NS_CANVAS_OP_SAVE);
  cnv_f2(&b, NS_CANVAS_OP_TRANSLATE, 10.0f, 10.0f);
  cnv_f2(&b, NS_CANVAS_OP_SCALE, 2.0f, 2.0f);
  cnv_f4(&b, NS_CANVAS_OP_CLIP_RECT, 0.0f, 0.0f, 10.0f, 10.0f); /* device [10..30, 10..30] */
  cnv_u32(&b, NS_CANVAS_OP_SET_FILL_COLOR, 0xFF000080u); /* 50% red (a=128) */
  cnv_f4(&b, NS_CANVAS_OP_FILL_RECT, 0.0f, 0.0f, 25.0f, 25.0f); /* clipped to [10..30] */
  cnv_op0(&b, NS_CANVAS_OP_RESTORE);
  /* After restore, global alpha = 0.5 + opaque green over blue at (45, 45) */
  cnv_f1(&b, NS_CANVAS_OP_SET_GLOBAL_ALPHA, 0.5f);
  cnv_u32(&b, NS_CANVAS_OP_SET_FILL_COLOR, 0x00FF00FFu);
  cnv_f4(&b, NS_CANVAS_OP_FILL_RECT, 40.0f, 40.0f, 12.0f, 12.0f);
  cnv_finish(&b);

  assert(ns_canvas_execute(&s, b.data, b.len, NULL) == NS_CANVAS_OK);
  /* Inside clip: premul SrcOver 50% red (a=128) over opaque blue -> (128, 0, 127, 255) */
  expect_px(&s, 20, 20, 128u, 0u, 127u, 255u);
  /* Outside clip (32, 20) stays pure blue */
  expect_px(&s, 32, 20, 0u, 0u, 255u, 255u);
  /* Restored clip + globalAlpha 0.5 green over blue at (45, 45) -> (0, 128, 127, 255) */
  expect_px(&s, 45, 45, 0u, 128u, 127u, 255u);

  /* Rotation test: rotate 90 deg around (32, 32) */
  cnv_reset(&b);
  cnv_u32(&b, NS_CANVAS_OP_CLEAR, 0x000000FFu);
  cnv_f2(&b, NS_CANVAS_OP_TRANSLATE, 32.0f, 32.0f);
  cnv_f1(&b, NS_CANVAS_OP_ROTATE, 1.5707963f);
  cnv_u32(&b, NS_CANVAS_OP_SET_FILL_COLOR, 0xFFFFFFFFu);
  cnv_f4(&b, NS_CANVAS_OP_FILL_RECT, 0.0f, -4.0f, 20.0f, 8.0f);
  cnv_finish(&b);
  assert(ns_canvas_execute(&s, b.data, b.len, NULL) == NS_CANVAS_OK);
  /* After +90 deg rotation, +x maps to +y -> (32, 42) is white, (42, 32) is black */
  expect_px(&s, 32, 42, 255u, 255u, 255u, 255u);
  expect_px(&s, 42, 32, 0u, 0u, 0u, 255u);
}

static void test_shapes_and_paths(void) {
  uint8_t pixels[128 * 128 * 4];
  NsCanvasSurface s = { pixels, 128, 128, 128 * 4 };

  Cnv1Buf b;
  cnv_reset(&b);
  cnv_u32(&b, NS_CANVAS_OP_CLEAR, 0x000000FFu);
  /* Rounded rect at [10..50, 10..40] r=10 */
  cnv_u32(&b, NS_CANVAS_OP_SET_FILL_COLOR, 0xFF8800FFu);
  cnv_f5(&b, NS_CANVAS_OP_FILL_ROUNDED_RECT, 10.0f, 10.0f, 40.0f, 30.0f, 10.0f);
  /* Filled circle at (90, 30) r=16 */
  cnv_u32(&b, NS_CANVAS_OP_SET_FILL_COLOR, 0x00CCFFFFu);
  cnv_f3(&b, NS_CANVAS_OP_FILL_CIRCLE, 90.0f, 30.0f, 16.0f);
  /* Stroked circle at (90, 90) r=16, width=3 */
  cnv_u32(&b, NS_CANVAS_OP_SET_STROKE_COLOR, 0xFFFF00FFu);
  cnv_f1(&b, NS_CANVAS_OP_SET_LINE_WIDTH, 3.0f);
  cnv_f3(&b, NS_CANVAS_OP_STROKE_CIRCLE, 90.0f, 90.0f, 16.0f);
  /* Antialiased diagonal line */
  cnv_u32(&b, NS_CANVAS_OP_SET_STROKE_COLOR, 0xFF00FFFFu);
  cnv_f1(&b, NS_CANVAS_OP_SET_LINE_WIDTH, 2.0f);
  cnv_f4(&b, NS_CANVAS_OP_DRAW_LINE, 10.0f, 60.0f, 50.0f, 100.0f);
  /* Curved path (moveTo + lineTo + quadTo + cubicTo + close + fill + stroke) */
  cnv_u32(&b, NS_CANVAS_OP_SET_FILL_COLOR, 0x22DD44FFu);
  cnv_u32(&b, NS_CANVAS_OP_SET_STROKE_COLOR, 0xFFFFFFFFu);
  cnv_f1(&b, NS_CANVAS_OP_SET_LINE_WIDTH, 1.5f);
  cnv_op0(&b, NS_CANVAS_OP_BEGIN_PATH);
  cnv_f2(&b, NS_CANVAS_OP_MOVE_TO, 10.0f, 118.0f);
  cnv_f2(&b, NS_CANVAS_OP_LINE_TO, 30.0f, 95.0f);
  cnv_f4(&b, NS_CANVAS_OP_QUAD_TO, 45.0f, 95.0f, 55.0f, 118.0f);
  cnv_f6(&b, NS_CANVAS_OP_CUBIC_TO, 40.0f, 124.0f, 25.0f, 124.0f, 10.0f, 118.0f);
  cnv_op0(&b, NS_CANVAS_OP_CLOSE_PATH);
  cnv_op0(&b, NS_CANVAS_OP_FILL_PATH);
  cnv_op0(&b, NS_CANVAS_OP_STROKE_PATH);
  cnv_finish(&b);

  assert(ns_canvas_execute(&s, b.data, b.len, NULL) == NS_CANVAS_OK);

  /* Rounded rect center opaque, top-left outer corner (10,10) stays black due to r=10 */
  expect_px(&s, 30, 25, 0xFF, 0x88, 0x00, 0xFF);
  expect_px(&s, 10, 10, 0x00, 0x00, 0x00, 0xFF);

  /* Circle center opaque, diagonal boundary pixel (101,41) antialiased (dist=16.26), outside black */
  expect_px(&s, 90, 30, 0x00, 0xCC, 0xFF, 0xFF);
  expect_px(&s, 90, 10, 0x00, 0x00, 0x00, 0xFF);
  const uint8_t* edgePx = px_at(&s, 101, 41);
  assert(edgePx[2] > 0u && edgePx[2] < 255u); /* AA edge coverage */

  /* Stroked circle center black, ring yellow */
  expect_px(&s, 90, 90, 0x00, 0x00, 0x00, 0xFF);
  const uint8_t* ringPx = px_at(&s, 106, 90);
  assert(ringPx[0] > 200u && ringPx[1] > 200u);

  /* Diagonal line midpoint (30, 80) magenta */
  const uint8_t* linePx = px_at(&s, 30, 80);
  assert(linePx[0] > 220u && linePx[2] > 220u);

  /* Filled curved path interior (32, 110) green */
  expect_px(&s, 32, 110, 0x22, 0xDD, 0x44, 0xFF);

  /* Blit test with padded destination stride */
  uint8_t dst[64 * 80 * 4];
  memset(dst, 0, sizeof(dst));
  assert(ns_canvas_blit_rgba(&s, dst, 64, 64, 80 * 4) == NS_CANVAS_OK);
  assert(dst[25 * 80 * 4 + 30 * 4 + 0] == 0xFFu);
  assert(dst[25 * 80 * 4 + 30 * 4 + 1] == 0x88u);
}

static void run_throughput_benchmark(void) {
  const int32_t W = 512;
  const int32_t H = 512;
  const int32_t ITERATIONS = 100;
  uint8_t* pixels = (uint8_t*)malloc((size_t)W * (size_t)H * 4u);
  assert(pixels != NULL);
  NsCanvasSurface s = { pixels, W, H, W * 4 };

  Cnv1Buf b;
  cnv_reset(&b);
  cnv_u32(&b, NS_CANVAS_OP_CLEAR, 0x10141CFFu);
  cnv_u32(&b, NS_CANVAS_OP_SET_FILL_COLOR, 0x2563EBFFu);
  cnv_f4(&b, NS_CANVAS_OP_FILL_RECT, 16.0f, 16.0f, 220.0f, 160.0f);
  cnv_u32(&b, NS_CANVAS_OP_SET_FILL_COLOR, 0x10B981CCu);
  cnv_f5(&b, NS_CANVAS_OP_FILL_ROUNDED_RECT, 180.0f, 120.0f, 240.0f, 180.0f, 24.0f);
  cnv_u32(&b, NS_CANVAS_OP_SET_FILL_COLOR, 0xF59E0BFFu);
  cnv_f3(&b, NS_CANVAS_OP_FILL_CIRCLE, 360.0f, 360.0f, 90.0f);
  cnv_u32(&b, NS_CANVAS_OP_SET_STROKE_COLOR, 0xFFFFFFFFu);
  cnv_f1(&b, NS_CANVAS_OP_SET_LINE_WIDTH, 3.0f);
  cnv_f4(&b, NS_CANVAS_OP_DRAW_LINE, 20.0f, 480.0f, 490.0f, 40.0f);
  cnv_finish(&b);

  uint64_t totalPixelsTouched = 0u;
  clock_t start = clock();
  for (int32_t i = 0; i < ITERATIONS; ++i) {
    NsCanvasStats st = { 0u, 0u };
    assert(ns_canvas_execute(&s, b.data, b.len, &st) == NS_CANVAS_OK);
    totalPixelsTouched += st.pixelsTouched;
  }
  clock_t end = clock();
  double elapsedSec = (double)(end - start) / (double)CLOCKS_PER_SEC;
  if (elapsedSec < 1e-6) elapsedSec = 1e-6;
  double mpixPerSec = ((double)totalPixelsTouched / 1e6) / elapsedSec;
  double frameMpixPerSec = ((double)W * (double)H * (double)ITERATIONS / 1e6) / elapsedSec;
  printf(
    "[ns_canvas_ndk_test] PASS | %dx%d x %d frames | %.2f ms | %.1f Mpixels/sec (blended) | %.1f Mpixels/sec (framebuffer)\n",
    W, H, ITERATIONS, elapsedSec * 1000.0, mpixPerSec, frameMpixPerSec
  );
  free(pixels);
}

int main(void) {
  test_validation_and_basic_ops();
  test_clip_transform_and_alpha();
  test_shapes_and_paths();
  run_throughput_benchmark();
  return 0;
}
