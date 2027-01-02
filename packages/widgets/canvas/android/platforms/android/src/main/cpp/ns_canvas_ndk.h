#ifndef NS_CANVAS_NDK_H
#define NS_CANVAS_NDK_H

#include <stdbool.h>
#include <stddef.h>
#include <stdint.h>

#ifdef __ANDROID__
#include <android/native_window.h>
#endif

#ifdef __cplusplus
extern "C" {
#endif

/* Canonical CNV1 ("CNV1" little-endian) binary 2D draw-command protocol. */
#define NS_CNV1_MAGIC 0x31564E43u
#define NS_CNV1_VERSION 1u
#define NS_CNV1_HEADER_BYTES 16u
#define NS_CANVAS_MAX_STACK 32u

typedef enum NsCanvasOp {
  NS_CANVAS_OP_CLEAR = 0x01,
  NS_CANVAS_OP_SET_FILL_COLOR = 0x02,
  NS_CANVAS_OP_SET_STROKE_COLOR = 0x03,
  NS_CANVAS_OP_SET_LINE_WIDTH = 0x04,
  NS_CANVAS_OP_SET_GLOBAL_ALPHA = 0x05,
  NS_CANVAS_OP_SAVE = 0x06,
  NS_CANVAS_OP_RESTORE = 0x07,
  NS_CANVAS_OP_TRANSLATE = 0x08,
  NS_CANVAS_OP_SCALE = 0x09,
  NS_CANVAS_OP_ROTATE = 0x0A,
  NS_CANVAS_OP_CLIP_RECT = 0x0B,
  NS_CANVAS_OP_FILL_RECT = 0x0C,
  NS_CANVAS_OP_STROKE_RECT = 0x0D,
  NS_CANVAS_OP_FILL_ROUNDED_RECT = 0x0E,
  NS_CANVAS_OP_FILL_CIRCLE = 0x0F,
  NS_CANVAS_OP_STROKE_CIRCLE = 0x10,
  NS_CANVAS_OP_DRAW_LINE = 0x11,
  NS_CANVAS_OP_BEGIN_PATH = 0x12,
  NS_CANVAS_OP_MOVE_TO = 0x13,
  NS_CANVAS_OP_LINE_TO = 0x14,
  NS_CANVAS_OP_QUAD_TO = 0x15,
  NS_CANVAS_OP_CUBIC_TO = 0x16,
  NS_CANVAS_OP_CLOSE_PATH = 0x17,
  NS_CANVAS_OP_FILL_PATH = 0x18,
  NS_CANVAS_OP_STROKE_PATH = 0x19
} NsCanvasOp;

typedef enum NsCanvasStatus {
  NS_CANVAS_OK = 0,
  NS_CANVAS_ERR_NULL = 1,
  NS_CANVAS_ERR_INVALID_MAGIC = 2,
  NS_CANVAS_ERR_UNSUPPORTED_VERSION = 3,
  NS_CANVAS_ERR_TRUNCATED = 4,
  NS_CANVAS_ERR_UNKNOWN_OP = 5,
  NS_CANVAS_ERR_STACK_OVERFLOW = 6,
  NS_CANVAS_ERR_STACK_UNDERFLOW = 7,
  NS_CANVAS_ERR_OOM = 8,
  NS_CANVAS_ERR_SURFACE = 9
} NsCanvasStatus;

/**
 * Premultiplied RGBA8888 pixel surface ([R, G, B, A] byte order per pixel).
 * Stride must be >= width * 4.
 */
typedef struct NsCanvasSurface {
  uint8_t* pixels;
  int32_t width;
  int32_t height;
  int32_t strideBytes;
} NsCanvasSurface;

typedef struct NsCanvasStats {
  uint32_t commandsExecuted;
  uint64_t pixelsTouched;
} NsCanvasStats;

/** 2D affine matrix: x' = a*x + c*y + tx, y' = b*x + d*y + ty. */
typedef struct NsCanvasAffine {
  float a;
  float b;
  float c;
  float d;
  float tx;
  float ty;
} NsCanvasAffine;

typedef struct NsCanvasClipRect {
  int32_t x0;
  int32_t y0;
  int32_t x1;
  int32_t y1;
} NsCanvasClipRect;

typedef struct NsCanvasState {
  NsCanvasAffine mat;
  NsCanvasClipRect clip;
  uint32_t fillRgba;
  uint32_t strokeRgba;
  float lineWidth;
  float globalAlpha;
} NsCanvasState;

typedef struct NsCanvasVec2 {
  float x;
  float y;
} NsCanvasVec2;

typedef struct NsCanvasSubpath {
  size_t startIndex;
  size_t count;
  bool closed;
} NsCanvasSubpath;

typedef struct NsCanvasPath {
  NsCanvasVec2* points;
  size_t pointCount;
  size_t pointCapacity;
  NsCanvasSubpath* subpaths;
  size_t subpathCount;
  size_t subpathCapacity;
  bool hasCurrent;
  float curX;
  float curY;
} NsCanvasPath;

/**
 * Decodes and rasterizes one packed CNV1 binary command buffer into `surface`.
 * Zero JNI, zero heap leaks, strictly bounds-checked.
 */
NsCanvasStatus ns_canvas_execute(
  NsCanvasSurface* surface,
  const uint8_t* buffer,
  size_t byteLen,
  NsCanvasStats* outStats
);

/**
 * Fast row-wise blit from a source RGBA8888 surface into a destination pixel buffer
 * (e.g. locked ANativeWindow_Buffer or GPU upload staging buffer).
 */
NsCanvasStatus ns_canvas_blit_rgba(
  const NsCanvasSurface* src,
  uint8_t* dstPixels,
  int32_t dstWidth,
  int32_t dstHeight,
  int32_t dstStrideBytes
);

#ifdef __ANDROID__
/**
 * Zero-JNI Android NDK render entrypoint: locks `ANativeWindow` directly,
 * executes the CNV1 command buffer into its RGBA_8888 backing buffer, and posts.
 */
NsCanvasStatus ns_canvas_render_to_native_window(
  ANativeWindow* window,
  const uint8_t* buffer,
  size_t byteLen,
  NsCanvasStats* outStats
);
#endif

/* Internal rasterizer & path helpers shared between ns_canvas_ndk.c and ns_canvas_ndk_paths.c */
NsCanvasVec2 ns_canvas_transform_pt(const NsCanvasAffine* m, float x, float y);
float ns_canvas_matrix_scale(const NsCanvasAffine* m);
void ns_canvas_blend_pixel(
  uint8_t* dst,
  uint8_t sr,
  uint8_t sg,
  uint8_t sb,
  uint8_t effectiveAlpha
);
uint64_t ns_canvas_draw_line_device(
  NsCanvasSurface* surface,
  const NsCanvasClipRect* clip,
  float x1,
  float y1,
  float x2,
  float y2,
  float strokeWidth,
  uint32_t rgba,
  float globalAlpha
);

void ns_canvas_path_init(NsCanvasPath* path);
void ns_canvas_path_free(NsCanvasPath* path);
void ns_canvas_path_reset(NsCanvasPath* path);
bool ns_canvas_path_move_to(NsCanvasPath* path, const NsCanvasAffine* m, float x, float y);
bool ns_canvas_path_line_to(NsCanvasPath* path, const NsCanvasAffine* m, float x, float y);
bool ns_canvas_path_quad_to(
  NsCanvasPath* path,
  const NsCanvasAffine* m,
  float cx,
  float cy,
  float x,
  float y
);
bool ns_canvas_path_cubic_to(
  NsCanvasPath* path,
  const NsCanvasAffine* m,
  float c1x,
  float c1y,
  float c2x,
  float c2y,
  float x,
  float y
);
void ns_canvas_path_close(NsCanvasPath* path);
NsCanvasStatus ns_canvas_path_fill(
  NsCanvasSurface* surface,
  const NsCanvasState* state,
  const NsCanvasPath* path,
  uint64_t* ioPixelsTouched
);
uint64_t ns_canvas_path_stroke(
  NsCanvasSurface* surface,
  const NsCanvasState* state,
  const NsCanvasPath* path
);

#ifdef __cplusplus
}
#endif

#endif /* NS_CANVAS_NDK_H */
