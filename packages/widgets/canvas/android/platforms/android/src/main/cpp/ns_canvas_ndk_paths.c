#include "ns_canvas_ndk.h"

#include <math.h>
#include <stdlib.h>
#include <string.h>

#define NS_PATH_SUBSAMPLE_Y 4
#define NS_PATH_MAX_FLATTEN_DEPTH 10
#define NS_PATH_FLATNESS_TOL_SQ 0.0625f /* 0.25 px tolerance */

typedef struct NsPathEdge {
  float x0;
  float y0;
  float x1;
  float y1;
  int32_t dir; /* +1 downward, -1 upward */
} NsPathEdge;

typedef struct NsScanHit {
  float x;
  int32_t dir;
} NsScanHit;

static bool reserve_points(NsCanvasPath* path, size_t extra) {
  size_t need = path->pointCount + extra;
  if (need <= path->pointCapacity) return true;
  size_t nextCap = path->pointCapacity == 0u ? 64u : path->pointCapacity * 2u;
  while (nextCap < need) nextCap *= 2u;
  NsCanvasVec2* next = (NsCanvasVec2*)realloc(path->points, nextCap * sizeof(NsCanvasVec2));
  if (!next) return false;
  path->points = next;
  path->pointCapacity = nextCap;
  return true;
}

static bool reserve_subpaths(NsCanvasPath* path, size_t extra) {
  size_t need = path->subpathCount + extra;
  if (need <= path->subpathCapacity) return true;
  size_t nextCap = path->subpathCapacity == 0u ? 8u : path->subpathCapacity * 2u;
  while (nextCap < need) nextCap *= 2u;
  NsCanvasSubpath* next = (NsCanvasSubpath*)realloc(
    path->subpaths, nextCap * sizeof(NsCanvasSubpath)
  );
  if (!next) return false;
  path->subpaths = next;
  path->subpathCapacity = nextCap;
  return true;
}

static bool push_device_point(NsCanvasPath* path, float dx, float dy) {
  if (!reserve_points(path, 1u)) return false;
  path->points[path->pointCount].x = dx;
  path->points[path->pointCount].y = dy;
  path->pointCount += 1u;
  if (path->subpathCount > 0u) {
    path->subpaths[path->subpathCount - 1u].count += 1u;
  }
  path->hasCurrent = true;
  path->curX = dx;
  path->curY = dy;
  return true;
}

void ns_canvas_path_init(NsCanvasPath* path) {
  path->points = NULL;
  path->pointCount = 0u;
  path->pointCapacity = 0u;
  path->subpaths = NULL;
  path->subpathCount = 0u;
  path->subpathCapacity = 0u;
  path->hasCurrent = false;
  path->curX = 0.0f;
  path->curY = 0.0f;
}

void ns_canvas_path_free(NsCanvasPath* path) {
  free(path->points);
  free(path->subpaths);
  ns_canvas_path_init(path);
}

void ns_canvas_path_reset(NsCanvasPath* path) {
  path->pointCount = 0u;
  path->subpathCount = 0u;
  path->hasCurrent = false;
  path->curX = 0.0f;
  path->curY = 0.0f;
}

bool ns_canvas_path_move_to(NsCanvasPath* path, const NsCanvasAffine* m, float x, float y) {
  if (!reserve_subpaths(path, 1u)) return false;
  NsCanvasVec2 p = ns_canvas_transform_pt(m, x, y);
  NsCanvasSubpath* sp = &path->subpaths[path->subpathCount];
  sp->startIndex = path->pointCount;
  sp->count = 0u;
  sp->closed = false;
  path->subpathCount += 1u;
  return push_device_point(path, p.x, p.y);
}

bool ns_canvas_path_line_to(NsCanvasPath* path, const NsCanvasAffine* m, float x, float y) {
  if (!path->hasCurrent || path->subpathCount == 0u) {
    return ns_canvas_path_move_to(path, m, x, y);
  }
  NsCanvasVec2 p = ns_canvas_transform_pt(m, x, y);
  return push_device_point(path, p.x, p.y);
}

static bool flatten_quad(
  NsCanvasPath* path,
  float x0,
  float y0,
  float cx,
  float cy,
  float x1,
  float y1,
  int depth
) {
  float mx = 0.5f * (x0 + x1);
  float my = 0.5f * (y0 + y1);
  float dx = cx - mx;
  float dy = cy - my;
  if (depth >= NS_PATH_MAX_FLATTEN_DEPTH || (dx * dx + dy * dy) <= NS_PATH_FLATNESS_TOL_SQ) {
    return push_device_point(path, x1, y1);
  }
  float q0x = 0.5f * (x0 + cx);
  float q0y = 0.5f * (y0 + cy);
  float q1x = 0.5f * (cx + x1);
  float q1y = 0.5f * (cy + y1);
  float rx = 0.5f * (q0x + q1x);
  float ry = 0.5f * (q0y + q1y);
  return flatten_quad(path, x0, y0, q0x, q0y, rx, ry, depth + 1)
      && flatten_quad(path, rx, ry, q1x, q1y, x1, y1, depth + 1);
}

bool ns_canvas_path_quad_to(
  NsCanvasPath* path,
  const NsCanvasAffine* m,
  float cx,
  float cy,
  float x,
  float y
) {
  if (!path->hasCurrent || path->subpathCount == 0u) {
    if (!ns_canvas_path_move_to(path, m, cx, cy)) return false;
  }
  NsCanvasVec2 c = ns_canvas_transform_pt(m, cx, cy);
  NsCanvasVec2 p = ns_canvas_transform_pt(m, x, y);
  return flatten_quad(path, path->curX, path->curY, c.x, c.y, p.x, p.y, 0);
}

static bool flatten_cubic(
  NsCanvasPath* path,
  float x0,
  float y0,
  float c1x,
  float c1y,
  float c2x,
  float c2y,
  float x1,
  float y1,
  int depth
) {
  float ux = 3.0f * c1x - 2.0f * x0 - x1;
  float uy = 3.0f * c1y - 2.0f * y0 - y1;
  float vx = 3.0f * c2x - 2.0f * x1 - x0;
  float vy = 3.0f * c2y - 2.0f * y1 - y0;
  float errSq = fmaxf(ux * ux + uy * uy, vx * vx + vy * vy) / 16.0f;
  if (depth >= NS_PATH_MAX_FLATTEN_DEPTH || errSq <= NS_PATH_FLATNESS_TOL_SQ) {
    return push_device_point(path, x1, y1);
  }
  float m01x = 0.5f * (x0 + c1x), m01y = 0.5f * (y0 + c1y);
  float m12x = 0.5f * (c1x + c2x), m12y = 0.5f * (c1y + c2y);
  float m23x = 0.5f * (c2x + x1), m23y = 0.5f * (c2y + y1);
  float m012x = 0.5f * (m01x + m12x), m012y = 0.5f * (m01y + m12y);
  float m123x = 0.5f * (m12x + m23x), m123y = 0.5f * (m12y + m23y);
  float midx = 0.5f * (m012x + m123x), midy = 0.5f * (m012y + m123y);
  return flatten_cubic(path, x0, y0, m01x, m01y, m012x, m012y, midx, midy, depth + 1)
      && flatten_cubic(path, midx, midy, m123x, m123y, m23x, m23y, x1, y1, depth + 1);
}

bool ns_canvas_path_cubic_to(
  NsCanvasPath* path,
  const NsCanvasAffine* m,
  float c1x,
  float c1y,
  float c2x,
  float c2y,
  float x,
  float y
) {
  if (!path->hasCurrent || path->subpathCount == 0u) {
    if (!ns_canvas_path_move_to(path, m, c1x, c1y)) return false;
  }
  NsCanvasVec2 p1 = ns_canvas_transform_pt(m, c1x, c1y);
  NsCanvasVec2 p2 = ns_canvas_transform_pt(m, c2x, c2y);
  NsCanvasVec2 p3 = ns_canvas_transform_pt(m, x, y);
  return flatten_cubic(
    path, path->curX, path->curY, p1.x, p1.y, p2.x, p2.y, p3.x, p3.y, 0
  );
}

void ns_canvas_path_close(NsCanvasPath* path) {
  if (path->subpathCount == 0u) return;
  NsCanvasSubpath* sp = &path->subpaths[path->subpathCount - 1u];
  sp->closed = true;
  if (sp->count > 0u) {
    NsCanvasVec2 first = path->points[sp->startIndex];
    path->curX = first.x;
    path->curY = first.y;
  }
}

static void sort_hits(NsScanHit* hits, size_t n) {
  for (size_t i = 1u; i < n; ++i) {
    NsScanHit key = hits[i];
    size_t j = i;
    while (j > 0u && hits[j - 1u].x > key.x) {
      hits[j] = hits[j - 1u];
      j -= 1u;
    }
    hits[j] = key;
  }
}

NsCanvasStatus ns_canvas_path_fill(
  NsCanvasSurface* surface,
  const NsCanvasState* state,
  const NsCanvasPath* path,
  uint64_t* ioPixelsTouched
) {
  if (path->subpathCount == 0u || path->pointCount < 3u) return NS_CANVAS_OK;

  size_t maxEdges = path->pointCount + path->subpathCount;
  NsPathEdge* edges = (NsPathEdge*)malloc(maxEdges * sizeof(NsPathEdge));
  if (!edges) return NS_CANVAS_ERR_OOM;

  size_t edgeCount = 0u;
  float minY = (float)state->clip.y1;
  float maxY = (float)state->clip.y0;

  for (size_t s = 0u; s < path->subpathCount; ++s) {
    const NsCanvasSubpath* sp = &path->subpaths[s];
    if (sp->count < 2u) continue;
    for (size_t i = 0u; i < sp->count; ++i) {
      size_t j = (i + 1u) % sp->count;
      NsCanvasVec2 a = path->points[sp->startIndex + i];
      NsCanvasVec2 b = path->points[sp->startIndex + j];
      if (fabsf(a.y - b.y) < 1e-6f) continue;
      NsPathEdge e;
      if (a.y < b.y) {
        e.x0 = a.x; e.y0 = a.y; e.x1 = b.x; e.y1 = b.y; e.dir = 1;
      } else {
        e.x0 = b.x; e.y0 = b.y; e.x1 = a.x; e.y1 = a.y; e.dir = -1;
      }
      if (e.y0 < minY) minY = e.y0;
      if (e.y1 > maxY) maxY = e.y1;
      edges[edgeCount++] = e;
    }
  }

  if (edgeCount == 0u) {
    free(edges);
    return NS_CANVAS_OK;
  }

  int32_t y0 = (int32_t)floorf(minY);
  int32_t y1 = (int32_t)ceilf(maxY);
  if (y0 < state->clip.y0) y0 = state->clip.y0;
  if (y1 > state->clip.y1) y1 = state->clip.y1;
  if (y1 <= y0 || state->clip.x1 <= state->clip.x0) {
    free(edges);
    return NS_CANVAS_OK;
  }

  int32_t spanW = state->clip.x1 - state->clip.x0;
  uint8_t* covRow = (uint8_t*)malloc((size_t)spanW);
  NsScanHit* hits = (NsScanHit*)malloc(edgeCount * sizeof(NsScanHit));
  if (!covRow || !hits) {
    free(covRow);
    free(hits);
    free(edges);
    return NS_CANVAS_ERR_OOM;
  }

  uint8_t sr = (uint8_t)((state->fillRgba >> 24) & 0xFFu);
  uint8_t sg = (uint8_t)((state->fillRgba >> 16) & 0xFFu);
  uint8_t sb = (uint8_t)((state->fillRgba >> 8) & 0xFFu);
  uint8_t sa = (uint8_t)(state->fillRgba & 0xFFu);
  float baseAlpha = (float)sa * (state->globalAlpha < 0.0f ? 0.0f : (state->globalAlpha > 1.0f ? 1.0f : state->globalAlpha));
  uint64_t touched = 0u;

  for (int32_t py = y0; py < y1; ++py) {
    memset(covRow, 0, (size_t)spanW);
    for (int32_t sub = 0; sub < NS_PATH_SUBSAMPLE_Y; ++sub) {
      float sy = (float)py + ((float)sub + 0.5f) / (float)NS_PATH_SUBSAMPLE_Y;
      size_t hitCount = 0u;
      for (size_t i = 0u; i < edgeCount; ++i) {
        const NsPathEdge* e = &edges[i];
        if (sy >= e->y0 && sy < e->y1) {
          float t = (sy - e->y0) / (e->y1 - e->y0);
          hits[hitCount].x = e->x0 + t * (e->x1 - e->x0);
          hits[hitCount].dir = e->dir;
          hitCount += 1u;
        }
      }
      if (hitCount < 2u) continue;
      sort_hits(hits, hitCount);

      int32_t winding = 0;
      for (size_t i = 0u; i + 1u < hitCount; ++i) {
        winding += hits[i].dir;
        if (winding != 0) {
          float xf0 = hits[i].x;
          float xf1 = hits[i + 1u].x;
          int32_t ix0 = (int32_t)floorf(xf0 + 0.5f);
          int32_t ix1 = (int32_t)floorf(xf1 + 0.5f);
          if (ix0 < state->clip.x0) ix0 = state->clip.x0;
          if (ix1 > state->clip.x1) ix1 = state->clip.x1;
          for (int32_t px = ix0; px < ix1; ++px) {
            covRow[px - state->clip.x0] += 1u;
          }
        }
      }
    }

    uint8_t* row = surface->pixels + (size_t)py * (size_t)surface->strideBytes;
    for (int32_t i = 0; i < spanW; ++i) {
      if (covRow[i] == 0u) continue;
      float cov = (float)covRow[i] / (float)NS_PATH_SUBSAMPLE_Y;
      int32_t eaInt = (int32_t)(baseAlpha * cov + 0.5f);
      uint8_t ea = (uint8_t)(eaInt < 0 ? 0 : (eaInt > 255 ? 255 : eaInt));
      if (ea > 0u) {
        ns_canvas_blend_pixel(row + (size_t)(state->clip.x0 + i) * 4u, sr, sg, sb, ea);
        touched += 1u;
      }
    }
  }

  free(covRow);
  free(hits);
  free(edges);
  if (ioPixelsTouched) *ioPixelsTouched += touched;
  return NS_CANVAS_OK;
}

uint64_t ns_canvas_path_stroke(
  NsCanvasSurface* surface,
  const NsCanvasState* state,
  const NsCanvasPath* path
) {
  if (state->lineWidth <= 0.0f) return 0u;
  float sw = state->lineWidth * ns_canvas_matrix_scale(&state->mat);
  uint64_t touched = 0u;
  for (size_t s = 0u; s < path->subpathCount; ++s) {
    const NsCanvasSubpath* sp = &path->subpaths[s];
    if (sp->count < 2u) continue;
    for (size_t i = 0u; i + 1u < sp->count; ++i) {
      NsCanvasVec2 a = path->points[sp->startIndex + i];
      NsCanvasVec2 b = path->points[sp->startIndex + i + 1u];
      touched += ns_canvas_draw_line_device(
        surface, &state->clip, a.x, a.y, b.x, b.y, sw, state->strokeRgba, state->globalAlpha
      );
    }
    if (sp->closed) {
      NsCanvasVec2 a = path->points[sp->startIndex + sp->count - 1u];
      NsCanvasVec2 b = path->points[sp->startIndex];
      touched += ns_canvas_draw_line_device(
        surface, &state->clip, a.x, a.y, b.x, b.y, sw, state->strokeRgba, state->globalAlpha
      );
    }
  }
  return touched;
}
