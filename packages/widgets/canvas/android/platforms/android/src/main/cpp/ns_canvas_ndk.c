#include "ns_canvas_ndk.h"

#include <math.h>
#include <stdlib.h>
#include <string.h>

static uint16_t read_u16_le(const uint8_t* p) {
  return (uint16_t)((uint16_t)p[0] | ((uint16_t)p[1] << 8));
}

static uint32_t read_u32_le(const uint8_t* p) {
  return (uint32_t)p[0]
       | ((uint32_t)p[1] << 8)
       | ((uint32_t)p[2] << 16)
       | ((uint32_t)p[3] << 24);
}

static float read_f32_le(const uint8_t* p) {
  uint32_t bits = read_u32_le(p);
  float val = 0.0f;
  memcpy(&val, &bits, sizeof(float));
  return val;
}

static float clampf(float v, float lo, float hi) {
  if (v < lo) return lo;
  if (v > hi) return hi;
  return v;
}

static int32_t clamp_i32(int32_t v, int32_t lo, int32_t hi) {
  if (v < lo) return lo;
  if (v > hi) return hi;
  return v;
}

static NsCanvasAffine affine_identity(void) {
  NsCanvasAffine m = { 1.0f, 0.0f, 0.0f, 1.0f, 0.0f, 0.0f };
  return m;
}

static NsCanvasAffine affine_mul(const NsCanvasAffine* lhs, const NsCanvasAffine* rhs) {
  NsCanvasAffine out;
  out.a = lhs->a * rhs->a + lhs->c * rhs->b;
  out.b = lhs->b * rhs->a + lhs->d * rhs->b;
  out.c = lhs->a * rhs->c + lhs->c * rhs->d;
  out.d = lhs->b * rhs->c + lhs->d * rhs->d;
  out.tx = lhs->a * rhs->tx + lhs->c * rhs->ty + lhs->tx;
  out.ty = lhs->b * rhs->tx + lhs->d * rhs->ty + lhs->ty;
  return out;
}

static bool affine_invert(const NsCanvasAffine* m, NsCanvasAffine* inv) {
  float det = m->a * m->d - m->b * m->c;
  if (fabsf(det) < 1e-8f) return false;
  float idet = 1.0f / det;
  inv->a = m->d * idet;
  inv->b = -m->b * idet;
  inv->c = -m->c * idet;
  inv->d = m->a * idet;
  inv->tx = (m->c * m->ty - m->d * m->tx) * idet;
  inv->ty = (m->b * m->tx - m->a * m->ty) * idet;
  return true;
}

static bool affine_is_axis_aligned(const NsCanvasAffine* m) {
  return fabsf(m->b) < 1e-6f && fabsf(m->c) < 1e-6f && m->a > 0.0f && m->d > 0.0f;
}

NsCanvasVec2 ns_canvas_transform_pt(const NsCanvasAffine* m, float x, float y) {
  NsCanvasVec2 out;
  out.x = m->a * x + m->c * y + m->tx;
  out.y = m->b * x + m->d * y + m->ty;
  return out;
}

float ns_canvas_matrix_scale(const NsCanvasAffine* m) {
  float sx = sqrtf(m->a * m->a + m->b * m->b);
  float sy = sqrtf(m->c * m->c + m->d * m->d);
  return 0.5f * (sx + sy);
}

void ns_canvas_blend_pixel(
  uint8_t* dst,
  uint8_t sr,
  uint8_t sg,
  uint8_t sb,
  uint8_t effectiveAlpha
) {
  if (effectiveAlpha == 0u) return;
  if (effectiveAlpha == 255u) {
    dst[0] = sr;
    dst[1] = sg;
    dst[2] = sb;
    dst[3] = 255u;
    return;
  }
  uint32_t ea = (uint32_t)effectiveAlpha;
  uint32_t inv = 255u - ea;
  uint32_t psR = ((uint32_t)sr * ea + 127u) / 255u;
  uint32_t psG = ((uint32_t)sg * ea + 127u) / 255u;
  uint32_t psB = ((uint32_t)sb * ea + 127u) / 255u;
  uint32_t outR = psR + ((uint32_t)dst[0] * inv + 127u) / 255u;
  uint32_t outG = psG + ((uint32_t)dst[1] * inv + 127u) / 255u;
  uint32_t outB = psB + ((uint32_t)dst[2] * inv + 127u) / 255u;
  uint32_t outA = ea + ((uint32_t)dst[3] * inv + 127u) / 255u;
  dst[0] = (uint8_t)(outR > 255u ? 255u : outR);
  dst[1] = (uint8_t)(outG > 255u ? 255u : outG);
  dst[2] = (uint8_t)(outB > 255u ? 255u : outB);
  dst[3] = (uint8_t)(outA > 255u ? 255u : outA);
}

static uint8_t effective_alpha(uint32_t rgba, float globalAlpha, float coverage) {
  uint8_t sa = (uint8_t)(rgba & 0xFFu);
  float a = ((float)sa) * clampf(globalAlpha, 0.0f, 1.0f) * clampf(coverage, 0.0f, 1.0f);
  int32_t ia = (int32_t)(a + 0.5f);
  return (uint8_t)clamp_i32(ia, 0, 255);
}

static uint64_t raster_clear(NsCanvasSurface* s, uint32_t rgba) {
  uint8_t r = (uint8_t)((rgba >> 24) & 0xFFu);
  uint8_t g = (uint8_t)((rgba >> 16) & 0xFFu);
  uint8_t b = (uint8_t)((rgba >> 8) & 0xFFu);
  uint8_t a = (uint8_t)(rgba & 0xFFu);
  uint8_t pr = (uint8_t)(((uint32_t)r * a + 127u) / 255u);
  uint8_t pg = (uint8_t)(((uint32_t)g * a + 127u) / 255u);
  uint8_t pb = (uint8_t)(((uint32_t)b * a + 127u) / 255u);
  uint8_t px[4] = { pr, pg, pb, a };
  uint32_t packed = 0u;
  memcpy(&packed, px, 4u);

  for (int32_t y = 0; y < s->height; ++y) {
    uint8_t* row = s->pixels + (size_t)y * (size_t)s->strideBytes;
    if (((uintptr_t)row & 3u) == 0u) {
      uint32_t* row32 = (uint32_t*)(void*)row;
      for (int32_t x = 0; x < s->width; ++x) {
        row32[x] = packed;
      }
    } else {
      for (int32_t x = 0; x < s->width; ++x) {
        memcpy(row + (size_t)x * 4u, px, 4u);
      }
    }
  }
  return (uint64_t)s->width * (uint64_t)s->height;
}

static uint64_t raster_fill_rect_aligned(
  NsCanvasSurface* s,
  const NsCanvasClipRect* clip,
  float rx,
  float ry,
  float rw,
  float rh,
  uint32_t rgba,
  float globalAlpha
) {
  if (rw <= 0.0f || rh <= 0.0f) return 0u;
  uint8_t ea = effective_alpha(rgba, globalAlpha, 1.0f);
  if (ea == 0u) return 0u;

  int32_t x0 = clamp_i32((int32_t)floorf(rx + 0.5f), clip->x0, clip->x1);
  int32_t y0 = clamp_i32((int32_t)floorf(ry + 0.5f), clip->y0, clip->y1);
  int32_t x1 = clamp_i32((int32_t)floorf(rx + rw + 0.5f), clip->x0, clip->x1);
  int32_t y1 = clamp_i32((int32_t)floorf(ry + rh + 0.5f), clip->y0, clip->y1);
  if (x1 <= x0 || y1 <= y0) return 0u;

  uint8_t sr = (uint8_t)((rgba >> 24) & 0xFFu);
  uint8_t sg = (uint8_t)((rgba >> 16) & 0xFFu);
  uint8_t sb = (uint8_t)((rgba >> 8) & 0xFFu);

  if (ea == 255u) {
    uint8_t px[4] = { sr, sg, sb, 255u };
    uint32_t packed = 0u;
    memcpy(&packed, px, 4u);
    for (int32_t y = y0; y < y1; ++y) {
      uint8_t* row = s->pixels + (size_t)y * (size_t)s->strideBytes;
      if (((uintptr_t)row & 3u) == 0u) {
        uint32_t* row32 = (uint32_t*)(void*)row;
        for (int32_t x = x0; x < x1; ++x) {
          row32[x] = packed;
        }
      } else {
        for (int32_t x = x0; x < x1; ++x) {
          memcpy(row + (size_t)x * 4u, px, 4u);
        }
      }
    }
  } else {
    for (int32_t y = y0; y < y1; ++y) {
      uint8_t* row = s->pixels + (size_t)y * (size_t)s->strideBytes;
      for (int32_t x = x0; x < x1; ++x) {
        ns_canvas_blend_pixel(row + (size_t)x * 4u, sr, sg, sb, ea);
      }
    }
  }
  return (uint64_t)(x1 - x0) * (uint64_t)(y1 - y0);
}

static NsCanvasStatus raster_fill_rect(
  NsCanvasSurface* s,
  const NsCanvasState* st,
  float x,
  float y,
  float w,
  float h,
  uint64_t* ioPixels
) {
  if (w <= 0.0f || h <= 0.0f) return NS_CANVAS_OK;
  if (affine_is_axis_aligned(&st->mat)) {
    float dx = st->mat.a * x + st->mat.tx;
    float dy = st->mat.d * y + st->mat.ty;
    float dw = st->mat.a * w;
    float dh = st->mat.d * h;
    *ioPixels += raster_fill_rect_aligned(
      s, &st->clip, dx, dy, dw, dh, st->fillRgba, st->globalAlpha
    );
    return NS_CANVAS_OK;
  }
  NsCanvasPath rectPath;
  ns_canvas_path_init(&rectPath);
  bool ok = ns_canvas_path_move_to(&rectPath, &st->mat, x, y)
         && ns_canvas_path_line_to(&rectPath, &st->mat, x + w, y)
         && ns_canvas_path_line_to(&rectPath, &st->mat, x + w, y + h)
         && ns_canvas_path_line_to(&rectPath, &st->mat, x, y + h);
  if (!ok) {
    ns_canvas_path_free(&rectPath);
    return NS_CANVAS_ERR_OOM;
  }
  ns_canvas_path_close(&rectPath);
  NsCanvasStatus status = ns_canvas_path_fill(s, st, &rectPath, ioPixels);
  ns_canvas_path_free(&rectPath);
  return status;
}

static uint64_t raster_stroke_rect(
  NsCanvasSurface* s,
  const NsCanvasState* st,
  float x,
  float y,
  float w,
  float h
) {
  if (w <= 0.0f || h <= 0.0f || st->lineWidth <= 0.0f) return 0u;
  NsCanvasVec2 p0 = ns_canvas_transform_pt(&st->mat, x, y);
  NsCanvasVec2 p1 = ns_canvas_transform_pt(&st->mat, x + w, y);
  NsCanvasVec2 p2 = ns_canvas_transform_pt(&st->mat, x + w, y + h);
  NsCanvasVec2 p3 = ns_canvas_transform_pt(&st->mat, x, y + h);
  float sw = st->lineWidth * ns_canvas_matrix_scale(&st->mat);
  uint64_t touched = 0u;
  touched += ns_canvas_draw_line_device(s, &st->clip, p0.x, p0.y, p1.x, p1.y, sw, st->strokeRgba, st->globalAlpha);
  touched += ns_canvas_draw_line_device(s, &st->clip, p1.x, p1.y, p2.x, p2.y, sw, st->strokeRgba, st->globalAlpha);
  touched += ns_canvas_draw_line_device(s, &st->clip, p2.x, p2.y, p3.x, p3.y, sw, st->strokeRgba, st->globalAlpha);
  touched += ns_canvas_draw_line_device(s, &st->clip, p3.x, p3.y, p0.x, p0.y, sw, st->strokeRgba, st->globalAlpha);
  return touched;
}

static void compute_transformed_bounds(
  const NsCanvasAffine* m,
  float minX,
  float minY,
  float maxX,
  float maxY,
  float pad,
  const NsCanvasClipRect* clip,
  int32_t* outX0,
  int32_t* outY0,
  int32_t* outX1,
  int32_t* outY1
) {
  NsCanvasVec2 c0 = ns_canvas_transform_pt(m, minX, minY);
  NsCanvasVec2 c1 = ns_canvas_transform_pt(m, maxX, minY);
  NsCanvasVec2 c2 = ns_canvas_transform_pt(m, maxX, maxY);
  NsCanvasVec2 c3 = ns_canvas_transform_pt(m, minX, maxY);
  float loX = fminf(fminf(c0.x, c1.x), fminf(c2.x, c3.x)) - pad;
  float hiX = fmaxf(fmaxf(c0.x, c1.x), fmaxf(c2.x, c3.x)) + pad;
  float loY = fminf(fminf(c0.y, c1.y), fminf(c2.y, c3.y)) - pad;
  float hiY = fmaxf(fmaxf(c0.y, c1.y), fmaxf(c2.y, c3.y)) + pad;
  *outX0 = clamp_i32((int32_t)floorf(loX), clip->x0, clip->x1);
  *outY0 = clamp_i32((int32_t)floorf(loY), clip->y0, clip->y1);
  *outX1 = clamp_i32((int32_t)ceilf(hiX), clip->x0, clip->x1);
  *outY1 = clamp_i32((int32_t)ceilf(hiY), clip->y0, clip->y1);
}

static uint64_t raster_fill_rounded_rect(
  NsCanvasSurface* s,
  const NsCanvasState* st,
  float x,
  float y,
  float w,
  float h,
  float radius
) {
  if (w <= 0.0f || h <= 0.0f) return 0u;
  NsCanvasAffine inv;
  if (!affine_invert(&st->mat, &inv)) return 0u;

  float halfW = 0.5f * w;
  float halfH = 0.5f * h;
  float r = clampf(radius, 0.0f, fminf(halfW, halfH));
  float cx = x + halfW;
  float cy = y + halfH;
  float bx = halfW - r;
  float by = halfH - r;
  float pxScale = ns_canvas_matrix_scale(&st->mat);
  if (pxScale < 1e-4f) return 0u;

  int32_t x0, y0, x1, y1;
  compute_transformed_bounds(&st->mat, x, y, x + w, y + h, 2.0f, &st->clip, &x0, &y0, &x1, &y1);
  if (x1 <= x0 || y1 <= y0) return 0u;

  uint8_t sr = (uint8_t)((st->fillRgba >> 24) & 0xFFu);
  uint8_t sg = (uint8_t)((st->fillRgba >> 16) & 0xFFu);
  uint8_t sb = (uint8_t)((st->fillRgba >> 8) & 0xFFu);
  uint64_t touched = 0u;

  for (int32_t py = y0; py < y1; ++py) {
    uint8_t* row = s->pixels + (size_t)py * (size_t)s->strideBytes;
    float fy = (float)py + 0.5f;
    for (int32_t px = x0; px < x1; ++px) {
      float fx = (float)px + 0.5f;
      NsCanvasVec2 local = ns_canvas_transform_pt(&inv, fx, fy);
      float qx = fabsf(local.x - cx) - bx;
      float qy = fabsf(local.y - cy) - by;
      float ox = qx > 0.0f ? qx : 0.0f;
      float oy = qy > 0.0f ? qy : 0.0f;
      float inside = fminf(fmaxf(qx, qy), 0.0f);
      float sdf = (sqrtf(ox * ox + oy * oy) + inside - r) * pxScale;
      float cov = clampf(0.5f - sdf, 0.0f, 1.0f);
      uint8_t ea = effective_alpha(st->fillRgba, st->globalAlpha, cov);
      if (ea > 0u) {
        ns_canvas_blend_pixel(row + (size_t)px * 4u, sr, sg, sb, ea);
        touched += 1u;
      }
    }
  }
  return touched;
}

static uint64_t raster_circle_sdf(
  NsCanvasSurface* s,
  const NsCanvasState* st,
  float cx,
  float cy,
  float radius,
  bool isStroke
) {
  if (radius <= 0.0f) return 0u;
  if (isStroke && st->lineWidth <= 0.0f) return 0u;
  NsCanvasAffine inv;
  if (!affine_invert(&st->mat, &inv)) return 0u;

  float pxScale = ns_canvas_matrix_scale(&st->mat);
  if (pxScale < 1e-4f) return 0u;
  float halfStroke = isStroke ? (0.5f * st->lineWidth) : 0.0f;
  float padLocal = radius + halfStroke;

  int32_t x0, y0, x1, y1;
  compute_transformed_bounds(
    &st->mat,
    cx - padLocal,
    cy - padLocal,
    cx + padLocal,
    cy + padLocal,
    2.0f,
    &st->clip,
    &x0,
    &y0,
    &x1,
    &y1
  );
  if (x1 <= x0 || y1 <= y0) return 0u;

  uint32_t rgba = isStroke ? st->strokeRgba : st->fillRgba;
  uint8_t sr = (uint8_t)((rgba >> 24) & 0xFFu);
  uint8_t sg = (uint8_t)((rgba >> 16) & 0xFFu);
  uint8_t sb = (uint8_t)((rgba >> 8) & 0xFFu);
  uint64_t touched = 0u;

  for (int32_t py = y0; py < y1; ++py) {
    uint8_t* row = s->pixels + (size_t)py * (size_t)s->strideBytes;
    float fy = (float)py + 0.5f;
    for (int32_t px = x0; px < x1; ++px) {
      float fx = (float)px + 0.5f;
      NsCanvasVec2 local = ns_canvas_transform_pt(&inv, fx, fy);
      float dx = local.x - cx;
      float dy = local.y - cy;
      float dist = sqrtf(dx * dx + dy * dy);
      float sdf = isStroke
        ? (fabsf(dist - radius) - halfStroke) * pxScale
        : (dist - radius) * pxScale;
      float cov = clampf(0.5f - sdf, 0.0f, 1.0f);
      uint8_t ea = effective_alpha(rgba, st->globalAlpha, cov);
      if (ea > 0u) {
        ns_canvas_blend_pixel(row + (size_t)px * 4u, sr, sg, sb, ea);
        touched += 1u;
      }
    }
  }
  return touched;
}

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
) {
  if (strokeWidth <= 0.0f) return 0u;
  float halfW = 0.5f * strokeWidth;
  float pad = halfW + 1.5f;
  int32_t bx0 = clamp_i32((int32_t)floorf(fminf(x1, x2) - pad), clip->x0, clip->x1);
  int32_t by0 = clamp_i32((int32_t)floorf(fminf(y1, y2) - pad), clip->y0, clip->y1);
  int32_t bx1 = clamp_i32((int32_t)ceilf(fmaxf(x1, x2) + pad), clip->x0, clip->x1);
  int32_t by1 = clamp_i32((int32_t)ceilf(fmaxf(y1, y2) + pad), clip->y0, clip->y1);
  if (bx1 <= bx0 || by1 <= by0) return 0u;

  float vx = x2 - x1;
  float vy = y2 - y1;
  float lenSq = vx * vx + vy * vy;
  uint8_t sr = (uint8_t)((rgba >> 24) & 0xFFu);
  uint8_t sg = (uint8_t)((rgba >> 16) & 0xFFu);
  uint8_t sb = (uint8_t)((rgba >> 8) & 0xFFu);
  uint64_t touched = 0u;

  for (int32_t py = by0; py < by1; ++py) {
    uint8_t* row = surface->pixels + (size_t)py * (size_t)surface->strideBytes;
    float fy = (float)py + 0.5f;
    for (int32_t px = bx0; px < bx1; ++px) {
      float fx = (float)px + 0.5f;
      float wx = fx - x1;
      float wy = fy - y1;
      float t = (lenSq > 1e-8f) ? clampf((wx * vx + wy * vy) / lenSq, 0.0f, 1.0f) : 0.0f;
      float dx = wx - t * vx;
      float dy = wy - t * vy;
      float sdf = sqrtf(dx * dx + dy * dy) - halfW;
      float cov = clampf(0.5f - sdf, 0.0f, 1.0f);
      uint8_t ea = effective_alpha(rgba, globalAlpha, cov);
      if (ea > 0u) {
        ns_canvas_blend_pixel(row + (size_t)px * 4u, sr, sg, sb, ea);
        touched += 1u;
      }
    }
  }
  return touched;
}

NsCanvasStatus ns_canvas_execute(
  NsCanvasSurface* surface,
  const uint8_t* buffer,
  size_t byteLen,
  NsCanvasStats* outStats
) {
  if (!surface || !surface->pixels || !buffer) return NS_CANVAS_ERR_NULL;
  if (surface->width <= 0 || surface->height <= 0 || surface->strideBytes < surface->width * 4) {
    return NS_CANVAS_ERR_SURFACE;
  }
  if (byteLen < NS_CNV1_HEADER_BYTES) return NS_CANVAS_ERR_TRUNCATED;

  uint32_t magic = read_u32_le(buffer + 0);
  if (magic != NS_CNV1_MAGIC) return NS_CANVAS_ERR_INVALID_MAGIC;

  uint16_t version = read_u16_le(buffer + 4);
  if (version != NS_CNV1_VERSION) return NS_CANVAS_ERR_UNSUPPORTED_VERSION;

  uint32_t expectedCount = read_u32_le(buffer + 8);
  uint32_t declaredLen = read_u32_le(buffer + 12);
  if (declaredLen < NS_CNV1_HEADER_BYTES || (size_t)declaredLen > byteLen) {
    return NS_CANVAS_ERR_TRUNCATED;
  }

  NsCanvasState stack[NS_CANVAS_MAX_STACK];
  uint32_t sp = 0u;
  stack[0].mat = affine_identity();
  stack[0].clip.x0 = 0;
  stack[0].clip.y0 = 0;
  stack[0].clip.x1 = surface->width;
  stack[0].clip.y1 = surface->height;
  stack[0].fillRgba = 0x000000FFu;
  stack[0].strokeRgba = 0x000000FFu;
  stack[0].lineWidth = 1.0f;
  stack[0].globalAlpha = 1.0f;

  NsCanvasPath path;
  ns_canvas_path_init(&path);

  size_t offset = NS_CNV1_HEADER_BYTES;
  uint32_t executed = 0u;
  uint64_t pixelsTouched = 0u;
  NsCanvasStatus status = NS_CANVAS_OK;

  while (offset < (size_t)declaredLen) {
    uint8_t op = buffer[offset++];
    NsCanvasState* st = &stack[sp];

    switch ((NsCanvasOp)op) {
      case NS_CANVAS_OP_CLEAR: {
        if (offset + 4u > (size_t)declaredLen) { status = NS_CANVAS_ERR_TRUNCATED; break; }
        uint32_t rgba = read_u32_le(buffer + offset);
        offset += 4u;
        pixelsTouched += raster_clear(surface, rgba);
        break;
      }
      case NS_CANVAS_OP_SET_FILL_COLOR: {
        if (offset + 4u > (size_t)declaredLen) { status = NS_CANVAS_ERR_TRUNCATED; break; }
        st->fillRgba = read_u32_le(buffer + offset);
        offset += 4u;
        break;
      }
      case NS_CANVAS_OP_SET_STROKE_COLOR: {
        if (offset + 4u > (size_t)declaredLen) { status = NS_CANVAS_ERR_TRUNCATED; break; }
        st->strokeRgba = read_u32_le(buffer + offset);
        offset += 4u;
        break;
      }
      case NS_CANVAS_OP_SET_LINE_WIDTH: {
        if (offset + 4u > (size_t)declaredLen) { status = NS_CANVAS_ERR_TRUNCATED; break; }
        st->lineWidth = fmaxf(0.0f, read_f32_le(buffer + offset));
        offset += 4u;
        break;
      }
      case NS_CANVAS_OP_SET_GLOBAL_ALPHA: {
        if (offset + 4u > (size_t)declaredLen) { status = NS_CANVAS_ERR_TRUNCATED; break; }
        st->globalAlpha = clampf(read_f32_le(buffer + offset), 0.0f, 1.0f);
        offset += 4u;
        break;
      }
      case NS_CANVAS_OP_SAVE: {
        if (sp + 1u >= NS_CANVAS_MAX_STACK) { status = NS_CANVAS_ERR_STACK_OVERFLOW; break; }
        stack[sp + 1u] = stack[sp];
        sp += 1u;
        break;
      }
      case NS_CANVAS_OP_RESTORE: {
        if (sp == 0u) { status = NS_CANVAS_ERR_STACK_UNDERFLOW; break; }
        sp -= 1u;
        break;
      }
      case NS_CANVAS_OP_TRANSLATE: {
        if (offset + 8u > (size_t)declaredLen) { status = NS_CANVAS_ERR_TRUNCATED; break; }
        NsCanvasAffine t = { 1.0f, 0.0f, 0.0f, 1.0f, read_f32_le(buffer + offset), read_f32_le(buffer + offset + 4u) };
        st->mat = affine_mul(&st->mat, &t);
        offset += 8u;
        break;
      }
      case NS_CANVAS_OP_SCALE: {
        if (offset + 8u > (size_t)declaredLen) { status = NS_CANVAS_ERR_TRUNCATED; break; }
        NsCanvasAffine sc = { read_f32_le(buffer + offset), 0.0f, 0.0f, read_f32_le(buffer + offset + 4u), 0.0f, 0.0f };
        st->mat = affine_mul(&st->mat, &sc);
        offset += 8u;
        break;
      }
      case NS_CANVAS_OP_ROTATE: {
        if (offset + 4u > (size_t)declaredLen) { status = NS_CANVAS_ERR_TRUNCATED; break; }
        float rad = read_f32_le(buffer + offset);
        float c = cosf(rad);
        float sn = sinf(rad);
        NsCanvasAffine r = { c, sn, -sn, c, 0.0f, 0.0f };
        st->mat = affine_mul(&st->mat, &r);
        offset += 4u;
        break;
      }
      case NS_CANVAS_OP_CLIP_RECT: {
        if (offset + 16u > (size_t)declaredLen) { status = NS_CANVAS_ERR_TRUNCATED; break; }
        float x = read_f32_le(buffer + offset);
        float y = read_f32_le(buffer + offset + 4u);
        float w = read_f32_le(buffer + offset + 8u);
        float h = read_f32_le(buffer + offset + 12u);
        offset += 16u;
        int32_t cx0, cy0, cx1, cy1;
        compute_transformed_bounds(&st->mat, x, y, x + w, y + h, 0.0f, &st->clip, &cx0, &cy0, &cx1, &cy1);
        st->clip.x0 = cx0;
        st->clip.y0 = cy0;
        st->clip.x1 = cx1;
        st->clip.y1 = cy1;
        break;
      }
      case NS_CANVAS_OP_FILL_RECT: {
        if (offset + 16u > (size_t)declaredLen) { status = NS_CANVAS_ERR_TRUNCATED; break; }
        float x = read_f32_le(buffer + offset);
        float y = read_f32_le(buffer + offset + 4u);
        float w = read_f32_le(buffer + offset + 8u);
        float h = read_f32_le(buffer + offset + 12u);
        offset += 16u;
        status = raster_fill_rect(surface, st, x, y, w, h, &pixelsTouched);
        break;
      }
      case NS_CANVAS_OP_STROKE_RECT: {
        if (offset + 16u > (size_t)declaredLen) { status = NS_CANVAS_ERR_TRUNCATED; break; }
        float x = read_f32_le(buffer + offset);
        float y = read_f32_le(buffer + offset + 4u);
        float w = read_f32_le(buffer + offset + 8u);
        float h = read_f32_le(buffer + offset + 12u);
        offset += 16u;
        pixelsTouched += raster_stroke_rect(surface, st, x, y, w, h);
        break;
      }
      case NS_CANVAS_OP_FILL_ROUNDED_RECT: {
        if (offset + 20u > (size_t)declaredLen) { status = NS_CANVAS_ERR_TRUNCATED; break; }
        float x = read_f32_le(buffer + offset);
        float y = read_f32_le(buffer + offset + 4u);
        float w = read_f32_le(buffer + offset + 8u);
        float h = read_f32_le(buffer + offset + 12u);
        float r = read_f32_le(buffer + offset + 16u);
        offset += 20u;
        pixelsTouched += raster_fill_rounded_rect(surface, st, x, y, w, h, r);
        break;
      }
      case NS_CANVAS_OP_FILL_CIRCLE: {
        if (offset + 12u > (size_t)declaredLen) { status = NS_CANVAS_ERR_TRUNCATED; break; }
        float cx = read_f32_le(buffer + offset);
        float cy = read_f32_le(buffer + offset + 4u);
        float r = read_f32_le(buffer + offset + 8u);
        offset += 12u;
        pixelsTouched += raster_circle_sdf(surface, st, cx, cy, r, false);
        break;
      }
      case NS_CANVAS_OP_STROKE_CIRCLE: {
        if (offset + 12u > (size_t)declaredLen) { status = NS_CANVAS_ERR_TRUNCATED; break; }
        float cx = read_f32_le(buffer + offset);
        float cy = read_f32_le(buffer + offset + 4u);
        float r = read_f32_le(buffer + offset + 8u);
        offset += 12u;
        pixelsTouched += raster_circle_sdf(surface, st, cx, cy, r, true);
        break;
      }
      case NS_CANVAS_OP_DRAW_LINE: {
        if (offset + 16u > (size_t)declaredLen) { status = NS_CANVAS_ERR_TRUNCATED; break; }
        NsCanvasVec2 p1 = ns_canvas_transform_pt(&st->mat, read_f32_le(buffer + offset), read_f32_le(buffer + offset + 4u));
        NsCanvasVec2 p2 = ns_canvas_transform_pt(&st->mat, read_f32_le(buffer + offset + 8u), read_f32_le(buffer + offset + 12u));
        offset += 16u;
        float sw = st->lineWidth * ns_canvas_matrix_scale(&st->mat);
        pixelsTouched += ns_canvas_draw_line_device(
          surface, &st->clip, p1.x, p1.y, p2.x, p2.y, sw, st->strokeRgba, st->globalAlpha
        );
        break;
      }
      case NS_CANVAS_OP_BEGIN_PATH:
        ns_canvas_path_reset(&path);
        break;
      case NS_CANVAS_OP_MOVE_TO: {
        if (offset + 8u > (size_t)declaredLen) { status = NS_CANVAS_ERR_TRUNCATED; break; }
        if (!ns_canvas_path_move_to(&path, &st->mat, read_f32_le(buffer + offset), read_f32_le(buffer + offset + 4u))) {
          status = NS_CANVAS_ERR_OOM;
        }
        offset += 8u;
        break;
      }
      case NS_CANVAS_OP_LINE_TO: {
        if (offset + 8u > (size_t)declaredLen) { status = NS_CANVAS_ERR_TRUNCATED; break; }
        if (!ns_canvas_path_line_to(&path, &st->mat, read_f32_le(buffer + offset), read_f32_le(buffer + offset + 4u))) {
          status = NS_CANVAS_ERR_OOM;
        }
        offset += 8u;
        break;
      }
      case NS_CANVAS_OP_QUAD_TO: {
        if (offset + 16u > (size_t)declaredLen) { status = NS_CANVAS_ERR_TRUNCATED; break; }
        if (!ns_canvas_path_quad_to(
              &path, &st->mat,
              read_f32_le(buffer + offset), read_f32_le(buffer + offset + 4u),
              read_f32_le(buffer + offset + 8u), read_f32_le(buffer + offset + 12u))) {
          status = NS_CANVAS_ERR_OOM;
        }
        offset += 16u;
        break;
      }
      case NS_CANVAS_OP_CUBIC_TO: {
        if (offset + 24u > (size_t)declaredLen) { status = NS_CANVAS_ERR_TRUNCATED; break; }
        if (!ns_canvas_path_cubic_to(
              &path, &st->mat,
              read_f32_le(buffer + offset), read_f32_le(buffer + offset + 4u),
              read_f32_le(buffer + offset + 8u), read_f32_le(buffer + offset + 12u),
              read_f32_le(buffer + offset + 16u), read_f32_le(buffer + offset + 20u))) {
          status = NS_CANVAS_ERR_OOM;
        }
        offset += 24u;
        break;
      }
      case NS_CANVAS_OP_CLOSE_PATH:
        ns_canvas_path_close(&path);
        break;
      case NS_CANVAS_OP_FILL_PATH:
        status = ns_canvas_path_fill(surface, st, &path, &pixelsTouched);
        break;
      case NS_CANVAS_OP_STROKE_PATH:
        pixelsTouched += ns_canvas_path_stroke(surface, st, &path);
        break;
      default:
        status = NS_CANVAS_ERR_UNKNOWN_OP;
        break;
    }

    if (status != NS_CANVAS_OK) break;
    executed += 1u;
  }

  ns_canvas_path_free(&path);

  if (status == NS_CANVAS_OK && executed != expectedCount) {
    status = NS_CANVAS_ERR_TRUNCATED;
  }
  if (outStats) {
    outStats->commandsExecuted = executed;
    outStats->pixelsTouched = pixelsTouched;
  }
  return status;
}

NsCanvasStatus ns_canvas_blit_rgba(
  const NsCanvasSurface* src,
  uint8_t* dstPixels,
  int32_t dstWidth,
  int32_t dstHeight,
  int32_t dstStrideBytes
) {
  if (!src || !src->pixels || !dstPixels) return NS_CANVAS_ERR_NULL;
  if (src->width <= 0 || src->height <= 0 || dstWidth <= 0 || dstHeight <= 0) {
    return NS_CANVAS_ERR_SURFACE;
  }
  int32_t copyW = src->width < dstWidth ? src->width : dstWidth;
  int32_t copyH = src->height < dstHeight ? src->height : dstHeight;
  size_t rowBytes = (size_t)copyW * 4u;
  if ((size_t)src->strideBytes < rowBytes || (size_t)dstStrideBytes < rowBytes) {
    return NS_CANVAS_ERR_SURFACE;
  }
  for (int32_t y = 0; y < copyH; ++y) {
    memcpy(
      dstPixels + (size_t)y * (size_t)dstStrideBytes,
      src->pixels + (size_t)y * (size_t)src->strideBytes,
      rowBytes
    );
  }
  return NS_CANVAS_OK;
}

#ifdef __ANDROID__
NsCanvasStatus ns_canvas_render_to_native_window(
  ANativeWindow* window,
  const uint8_t* buffer,
  size_t byteLen,
  NsCanvasStats* outStats
) {
  if (!window || !buffer) return NS_CANVAS_ERR_NULL;
  ANativeWindow_Buffer wb;
  if (ANativeWindow_lock(window, &wb, NULL) != 0) {
    return NS_CANVAS_ERR_SURFACE;
  }
  NsCanvasSurface surface;
  surface.pixels = (uint8_t*)wb.bits;
  surface.width = wb.width;
  surface.height = wb.height;
  surface.strideBytes = wb.stride * 4;
  NsCanvasStatus status = ns_canvas_execute(&surface, buffer, byteLen, outStats);
  ANativeWindow_unlockAndPost(window);
  return status;
}
#endif
