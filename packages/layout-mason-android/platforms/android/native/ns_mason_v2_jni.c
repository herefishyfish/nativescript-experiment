#include <jni.h>
#include <stdint.h>
#include <stddef.h>
#include <stdlib.h>
#include <string.h>

#include "ns_mason_v2.h"

/* Extended v2.1.0 Android batch drain & text-leaf flag exported from libns_mason_core.a */
extern int32_t ns_mason_drain_android_batch(
  ns_mason_engine_t *engine,
  const int32_t *ops_ptr,
  uint32_t op_count,
  const uint8_t *slab_ptr,
  uint32_t slab_len,
  uint32_t default_backend_id,
  uint32_t *out_visual_dirty_ids,
  uint32_t max_visual_dirty_ids,
  uint32_t *out_visual_dirty_count
);

/* Compile-time ABI layout verification matching NsMasonV2Native.kt direct ByteBuffer offsets */
_Static_assert(sizeof(ns_layout_rect_t) == 36, "ns_layout_rect_t size mismatch");
_Static_assert(sizeof(ns_border_spec_t) == 72, "ns_border_spec_t size mismatch");
_Static_assert(sizeof(ns_gradient_stop_t) == 12, "ns_gradient_stop_t size mismatch");
_Static_assert(sizeof(ns_gradient_t) == 116, "ns_gradient_t size mismatch");
_Static_assert(sizeof(ns_shadow_t) == 24, "ns_shadow_t size mismatch");
_Static_assert(sizeof(ns_filter_op_t) == 24, "ns_filter_op_t size mismatch");
_Static_assert(sizeof(ns_clip_path_t) == 168, "ns_clip_path_t size mismatch");
_Static_assert(sizeof(ns_transform_visual_t) == 44, "ns_transform_visual_t size mismatch");
_Static_assert(sizeof(ns_text_visual_t) == 104, "ns_text_visual_t size mismatch");
_Static_assert(sizeof(ns_visual_style_t) == 952, "ns_visual_style_t size mismatch");
_Static_assert(offsetof(ns_visual_style_t, border) == 44, "border offset mismatch");
_Static_assert(offsetof(ns_visual_style_t, gradients) == 116, "gradients offset mismatch");
_Static_assert(offsetof(ns_visual_style_t, box_shadows) == 348, "box_shadows offset mismatch");
_Static_assert(offsetof(ns_visual_style_t, filters) == 444, "filters offset mismatch");
_Static_assert(offsetof(ns_visual_style_t, backdrop_filters) == 588, "backdrop_filters offset mismatch");
_Static_assert(offsetof(ns_visual_style_t, clip_path) == 636, "clip_path offset mismatch");
_Static_assert(offsetof(ns_visual_style_t, transform) == 804, "transform offset mismatch");
_Static_assert(offsetof(ns_visual_style_t, text) == 848, "text offset mismatch");

/* ============================================================================
 * NativeScript Mason Core v2 — Zero-Allocation C11 Android JNI Bridge
 *
 * Bridges org.nativescript.experiment.mason.NsMasonV2Native to headless
 * Rust + Taffy libns_mason_core.a with:
 *   - 0 heap allocations on hot paths (style updates, layout, measure callbacks)
 *   - Direct ByteBuffer dirty-rect collection (36 bytes/rect, 1 JNI call/frame)
 *   - Primitive-packed jlong measure callback (width:f32 | height:f32<<32)
 *   - Direct SharedArrayBuffer ring drain (ns_mason_drain_ring)
 * ============================================================================ */

static jmethodID g_measure_mid = NULL;

typedef struct jni_measure_ctx {
  JNIEnv *env;
  jobject callback;
  jmethodID mid;
} jni_measure_ctx_t;

static inline ns_mason_engine_t *to_engine(jlong ptr) {
  return (ns_mason_engine_t *)(uintptr_t)ptr;
}

static ns_measure_size_t jni_measure_trampoline(
  void *user_ctx,
  uint32_t node_id,
  float known_width,
  float known_height,
  float available_width,
  float available_height
) {
  jni_measure_ctx_t *ctx = (jni_measure_ctx_t *)user_ctx;
  if (ctx == NULL || ctx->env == NULL || ctx->callback == NULL || ctx->mid == NULL) {
    ns_measure_size_t zero = {0.0f, 0.0f};
    return zero;
  }
  JNIEnv *env = ctx->env;
  jlong packed = (*env)->CallLongMethod(
    env,
    ctx->callback,
    ctx->mid,
    (jint)node_id,
    (jfloat)known_width,
    (jfloat)known_height,
    (jfloat)available_width,
    (jfloat)available_height
  );
  if ((*env)->ExceptionCheck(env)) {
    (*env)->ExceptionClear(env);
    ns_measure_size_t zero = {0.0f, 0.0f};
    return zero;
  }
  uint64_t bits = (uint64_t)packed;
  uint32_t w_bits = (uint32_t)(bits & 0xFFFFFFFFu);
  uint32_t h_bits = (uint32_t)((bits >> 32) & 0xFFFFFFFFu);
  ns_measure_size_t out;
  memcpy(&out.width, &w_bits, sizeof(float));
  memcpy(&out.height, &h_bits, sizeof(float));
  return out;
}

static jmethodID resolve_measure_mid(JNIEnv *env, jobject callback) {
  if (g_measure_mid != NULL) {
    return g_measure_mid;
  }
  jclass iface = (*env)->FindClass(env, "org/nativescript/experiment/mason/NsMasonMeasureCallback");
  if (iface != NULL) {
    jmethodID mid = (*env)->GetMethodID(env, iface, "measureNode", "(IFFFF)J");
    (*env)->DeleteLocalRef(env, iface);
    if (mid != NULL) {
      g_measure_mid = mid;
      return mid;
    }
  }
  if ((*env)->ExceptionCheck(env)) {
    (*env)->ExceptionClear(env);
  }
  if (callback != NULL) {
    jclass cls = (*env)->GetObjectClass(env, callback);
    if (cls != NULL) {
      jmethodID mid = (*env)->GetMethodID(env, cls, "measureNode", "(IFFFF)J");
      (*env)->DeleteLocalRef(env, cls);
      if ((*env)->ExceptionCheck(env)) {
        (*env)->ExceptionClear(env);
        return NULL;
      }
      return mid;
    }
  }
  return NULL;
}

JNIEXPORT jint JNICALL
Java_org_nativescript_experiment_mason_NsMasonV2Native_nativeVersion(
  JNIEnv *env,
  jobject thiz
) {
  (void)env;
  (void)thiz;
  return (jint)ns_mason_version();
}

JNIEXPORT jlong JNICALL
Java_org_nativescript_experiment_mason_NsMasonV2Native_nativeCreate(
  JNIEnv *env,
  jobject thiz,
  jint initial_cap
) {
  (void)env;
  (void)thiz;
  uint32_t cap = initial_cap > 0 ? (uint32_t)initial_cap : 64u;
  ns_mason_engine_t *engine = ns_mason_create(cap);
  return (jlong)(uintptr_t)engine;
}

JNIEXPORT void JNICALL
Java_org_nativescript_experiment_mason_NsMasonV2Native_nativeDestroy(
  JNIEnv *env,
  jobject thiz,
  jlong ptr
) {
  (void)env;
  (void)thiz;
  ns_mason_engine_t *engine = to_engine(ptr);
  if (engine != NULL) {
    ns_mason_destroy(engine);
  }
}

JNIEXPORT jint JNICALL
Java_org_nativescript_experiment_mason_NsMasonV2Native_nativeCreateNode(
  JNIEnv *env,
  jobject thiz,
  jlong ptr,
  jint node_id,
  jint layout_mode,
  jint flags
) {
  (void)env;
  (void)thiz;
  ns_mason_engine_t *engine = to_engine(ptr);
  if (engine == NULL) return NS_MASON_ERR_NULL_PTR;
  return (jint)ns_mason_create_node(
    engine,
    (uint32_t)node_id,
    (uint8_t)(layout_mode & 0xFF),
    (uint32_t)flags
  );
}

JNIEXPORT jint JNICALL
Java_org_nativescript_experiment_mason_NsMasonV2Native_nativeDestroyNode(
  JNIEnv *env,
  jobject thiz,
  jlong ptr,
  jint node_id
) {
  (void)env;
  (void)thiz;
  ns_mason_engine_t *engine = to_engine(ptr);
  if (engine == NULL) return NS_MASON_ERR_NULL_PTR;
  return (jint)ns_mason_destroy_node(engine, (uint32_t)node_id);
}

JNIEXPORT jint JNICALL
Java_org_nativescript_experiment_mason_NsMasonV2Native_nativeAppendChild(
  JNIEnv *env,
  jobject thiz,
  jlong ptr,
  jint parent_id,
  jint child_id
) {
  (void)env;
  (void)thiz;
  ns_mason_engine_t *engine = to_engine(ptr);
  if (engine == NULL) return NS_MASON_ERR_NULL_PTR;
  return (jint)ns_mason_append_child(engine, (uint32_t)parent_id, (uint32_t)child_id);
}

JNIEXPORT jint JNICALL
Java_org_nativescript_experiment_mason_NsMasonV2Native_nativeInsertBefore(
  JNIEnv *env,
  jobject thiz,
  jlong ptr,
  jint parent_id,
  jint child_id,
  jint ref_child_id
) {
  (void)env;
  (void)thiz;
  ns_mason_engine_t *engine = to_engine(ptr);
  if (engine == NULL) return NS_MASON_ERR_NULL_PTR;
  return (jint)ns_mason_insert_before(
    engine,
    (uint32_t)parent_id,
    (uint32_t)child_id,
    (uint32_t)ref_child_id
  );
}

JNIEXPORT jint JNICALL
Java_org_nativescript_experiment_mason_NsMasonV2Native_nativeRemoveChild(
  JNIEnv *env,
  jobject thiz,
  jlong ptr,
  jint parent_id,
  jint child_id
) {
  (void)env;
  (void)thiz;
  ns_mason_engine_t *engine = to_engine(ptr);
  if (engine == NULL) return NS_MASON_ERR_NULL_PTR;
  return (jint)ns_mason_remove_child(engine, (uint32_t)parent_id, (uint32_t)child_id);
}

JNIEXPORT jint JNICALL
Java_org_nativescript_experiment_mason_NsMasonV2Native_nativeSetStyleF32(
  JNIEnv *env,
  jobject thiz,
  jlong ptr,
  jint node_id,
  jint prop_id,
  jfloat value,
  jint unit
) {
  (void)env;
  (void)thiz;
  ns_mason_engine_t *engine = to_engine(ptr);
  if (engine == NULL) return NS_MASON_ERR_NULL_PTR;
  return (jint)ns_mason_set_style_f32(
    engine,
    (uint32_t)node_id,
    (uint16_t)(prop_id & 0xFFFF),
    (float)value,
    (uint32_t)unit
  );
}

JNIEXPORT jint JNICALL
Java_org_nativescript_experiment_mason_NsMasonV2Native_nativeSetStyleI32(
  JNIEnv *env,
  jobject thiz,
  jlong ptr,
  jint node_id,
  jint prop_id,
  jint value
) {
  (void)env;
  (void)thiz;
  ns_mason_engine_t *engine = to_engine(ptr);
  if (engine == NULL) return NS_MASON_ERR_NULL_PTR;
  return (jint)ns_mason_set_style_i32(
    engine,
    (uint32_t)node_id,
    (uint16_t)(prop_id & 0xFFFF),
    (int32_t)value
  );
}

JNIEXPORT jint JNICALL
Java_org_nativescript_experiment_mason_NsMasonV2Native_nativeSetEdgeF32(
  JNIEnv *env,
  jobject thiz,
  jlong ptr,
  jint node_id,
  jint prop_id,
  jint edge_mask,
  jfloat value,
  jint unit
) {
  (void)env;
  (void)thiz;
  ns_mason_engine_t *engine = to_engine(ptr);
  if (engine == NULL) return NS_MASON_ERR_NULL_PTR;
  return (jint)ns_mason_set_edge_f32(
    engine,
    (uint32_t)node_id,
    (uint16_t)(prop_id & 0xFFFF),
    (uint32_t)edge_mask,
    (float)value,
    (uint32_t)unit
  );
}

JNIEXPORT jint JNICALL
Java_org_nativescript_experiment_mason_NsMasonV2Native_nativeSetStyleStr(
  JNIEnv *env,
  jobject thiz,
  jlong ptr,
  jint node_id,
  jint prop_id,
  jstring value
) {
  (void)thiz;
  ns_mason_engine_t *engine = to_engine(ptr);
  if (engine == NULL) return NS_MASON_ERR_NULL_PTR;
  if (value == NULL) {
    return (jint)ns_mason_set_style_str(
      engine,
      (uint32_t)node_id,
      (uint16_t)(prop_id & 0xFFFF),
      "",
      0u
    );
  }
  const char *utf8 = (*env)->GetStringUTFChars(env, value, NULL);
  if (utf8 == NULL) {
    return NS_MASON_ERR_NULL_PTR;
  }
  jsize utf8_len = (*env)->GetStringUTFLength(env, value);
  int32_t rc = ns_mason_set_style_str(
    engine,
    (uint32_t)node_id,
    (uint16_t)(prop_id & 0xFFFF),
    utf8,
    utf8_len > 0 ? (size_t)utf8_len : 0u
  );
  (*env)->ReleaseStringUTFChars(env, value, utf8);
  return (jint)rc;
}

JNIEXPORT jint JNICALL
Java_org_nativescript_experiment_mason_NsMasonV2Native_nativeSetNodeFlags(
  JNIEnv *env,
  jobject thiz,
  jlong ptr,
  jint node_id,
  jint set_mask,
  jint clear_mask
) {
  (void)env;
  (void)thiz;
  ns_mason_engine_t *engine = to_engine(ptr);
  if (engine == NULL) return NS_MASON_ERR_NULL_PTR;
  return (jint)ns_mason_set_node_flags(
    engine,
    (uint32_t)node_id,
    (uint32_t)set_mask,
    (uint32_t)clear_mask
  );
}

JNIEXPORT jint JNICALL
Java_org_nativescript_experiment_mason_NsMasonV2Native_nativeMarkDirty(
  JNIEnv *env,
  jobject thiz,
  jlong ptr,
  jint node_id
) {
  (void)env;
  (void)thiz;
  ns_mason_engine_t *engine = to_engine(ptr);
  if (engine == NULL) return NS_MASON_ERR_NULL_PTR;
  return (jint)ns_mason_mark_dirty(engine, (uint32_t)node_id);
}

JNIEXPORT jint JNICALL
Java_org_nativescript_experiment_mason_NsMasonV2Native_nativeDrainRing(
  JNIEnv *env,
  jobject thiz,
  jlong ptr,
  jobject direct_byte_buffer,
  jint byte_len
) {
  (void)thiz;
  ns_mason_engine_t *engine = to_engine(ptr);
  if (engine == NULL || direct_byte_buffer == NULL || byte_len <= 0) {
    return NS_MASON_ERR_NULL_PTR;
  }
  uint8_t *ring_ptr = (uint8_t *)(*env)->GetDirectBufferAddress(env, direct_byte_buffer);
  jlong cap = (*env)->GetDirectBufferCapacity(env, direct_byte_buffer);
  if (ring_ptr == NULL || cap <= 0) {
    return NS_MASON_ERR_INVALID_RING;
  }
  size_t len = (jlong)byte_len <= cap ? (size_t)byte_len : (size_t)cap;
  return (jint)ns_mason_drain_ring(engine, ring_ptr, len);
}

JNIEXPORT jint JNICALL
Java_org_nativescript_experiment_mason_NsMasonV2Native_nativeDrainAndroidBatch(
  JNIEnv *env,
  jobject thiz,
  jlong ptr,
  jobject ops_direct_buf,
  jint op_count,
  jobject slab_direct_buf,
  jint slab_len,
  jint default_backend_id,
  jintArray out_visual_dirty_ids,
  jintArray out_visual_dirty_count
) {
  (void)thiz;
  ns_mason_engine_t *engine = to_engine(ptr);
  if (engine == NULL || ops_direct_buf == NULL || op_count <= 0) {
    return 0;
  }
  const int32_t *ops_ptr = (const int32_t *)(*env)->GetDirectBufferAddress(env, ops_direct_buf);
  jlong ops_cap = (*env)->GetDirectBufferCapacity(env, ops_direct_buf);
  if (ops_ptr == NULL || ops_cap < (jlong)op_count * 24) {
    return NS_MASON_ERR_INVALID_RING;
  }
  const uint8_t *slab_ptr = NULL;
  uint32_t safe_slab_len = 0u;
  if (slab_direct_buf != NULL && slab_len > 0) {
    slab_ptr = (const uint8_t *)(*env)->GetDirectBufferAddress(env, slab_direct_buf);
    jlong slab_cap = (*env)->GetDirectBufferCapacity(env, slab_direct_buf);
    if (slab_ptr != NULL && slab_cap > 0) {
      safe_slab_len = (jlong)slab_len <= slab_cap ? (uint32_t)slab_len : (uint32_t)slab_cap;
    } else {
      slab_ptr = NULL;
    }
  }

  uint32_t stack_vis[512];
  uint32_t *vis_buf = stack_vis;
  uint32_t vis_cap = 0u;
  int vis_heap = 0;
  if (out_visual_dirty_ids != NULL) {
    jsize len = (*env)->GetArrayLength(env, out_visual_dirty_ids);
    if (len > 0) {
      vis_cap = (uint32_t)len;
      if (vis_cap > 512u) {
        vis_buf = (uint32_t *)malloc((size_t)vis_cap * sizeof(uint32_t));
        if (vis_buf == NULL) {
          vis_buf = stack_vis;
          vis_cap = 512u;
        } else {
          vis_heap = 1;
        }
      }
    }
  }

  uint32_t vis_count = 0u;
  int32_t processed = ns_mason_drain_android_batch(
    engine,
    ops_ptr,
    (uint32_t)op_count,
    slab_ptr,
    safe_slab_len,
    (uint32_t)default_backend_id,
    vis_cap > 0u ? vis_buf : NULL,
    vis_cap,
    &vis_count
  );

  if (out_visual_dirty_count != NULL && (*env)->GetArrayLength(env, out_visual_dirty_count) >= 1) {
    jint cnt = (jint)vis_count;
    (*env)->SetIntArrayRegion(env, out_visual_dirty_count, 0, 1, &cnt);
  }
  if (out_visual_dirty_ids != NULL && vis_count > 0u && vis_cap > 0u) {
    jsize written = (jsize)(vis_count < vis_cap ? vis_count : vis_cap);
    (*env)->SetIntArrayRegion(env, out_visual_dirty_ids, 0, written, (const jint *)vis_buf);
  }
  if (vis_heap) {
    free(vis_buf);
  }
  return (jint)processed;
}

JNIEXPORT jint JNICALL
Java_org_nativescript_experiment_mason_NsMasonV2Native_nativeComputeAndCollect(
  JNIEnv *env,
  jobject thiz,
  jlong ptr,
  jint root_id,
  jfloat avail_w,
  jfloat avail_h,
  jobject direct_out_rect_buf,
  jint max_rects,
  jintArray out_stats_ints,
  jobject measure_callback_obj
) {
  (void)thiz;
  ns_mason_engine_t *engine = to_engine(ptr);
  if (engine == NULL) return NS_MASON_ERR_NULL_PTR;

  ns_layout_rect_t *out_rects = NULL;
  uint32_t safe_max_rects = 0u;
  if (direct_out_rect_buf != NULL && max_rects > 0) {
    void *addr = (*env)->GetDirectBufferAddress(env, direct_out_rect_buf);
    jlong cap = (*env)->GetDirectBufferCapacity(env, direct_out_rect_buf);
    if (addr != NULL && cap >= (jlong)sizeof(ns_layout_rect_t)) {
      jlong fit = cap / (jlong)sizeof(ns_layout_rect_t);
      jlong req = (jlong)max_rects;
      out_rects = (ns_layout_rect_t *)addr;
      safe_max_rects = (uint32_t)(req < fit ? req : fit);
    }
  }

  jni_measure_ctx_t measure_ctx;
  int installed_cb = 0;
  if (measure_callback_obj != NULL) {
    jmethodID mid = resolve_measure_mid(env, measure_callback_obj);
    if (mid != NULL) {
      measure_ctx.env = env;
      measure_ctx.callback = measure_callback_obj;
      measure_ctx.mid = mid;
      ns_mason_set_measure_callback(engine, 0u, jni_measure_trampoline, &measure_ctx);
      installed_cb = 1;
    }
  }

  int32_t dirty_count = ns_mason_compute_and_collect(
    engine,
    (uint32_t)root_id,
    (float)avail_w,
    (float)avail_h,
    out_rects,
    safe_max_rects
  );

  if (installed_cb) {
    ns_mason_set_measure_callback(engine, 0u, NULL, NULL);
  }

  if (out_stats_ints != NULL) {
    jsize len = (*env)->GetArrayLength(env, out_stats_ints);
    if (len >= 6) {
      ns_mason_stats_t stats;
      if (ns_mason_get_stats(engine, &stats) == NS_MASON_OK) {
        jint tmp[6];
        tmp[0] = (jint)stats.node_count;
        tmp[1] = (jint)stats.dirty_rect_count;
        tmp[2] = (jint)stats.measure_calls;
        tmp[3] = (jint)stats.measure_cache_hits;
        tmp[4] = (jint)stats.flattened_nodes;
        tmp[5] = (jint)stats.layout_us;
        (*env)->SetIntArrayRegion(env, out_stats_ints, 0, 6, tmp);
      }
    }
  }

  return (jint)dirty_count;
}

JNIEXPORT jboolean JNICALL
Java_org_nativescript_experiment_mason_NsMasonV2Native_nativeGetRect(
  JNIEnv *env,
  jobject thiz,
  jlong ptr,
  jint node_id,
  jfloatArray out_floats
) {
  (void)thiz;
  ns_mason_engine_t *engine = to_engine(ptr);
  if (engine == NULL || out_floats == NULL) return JNI_FALSE;
  ns_layout_rect_t rect;
  if (ns_mason_get_rect(engine, (uint32_t)node_id, &rect) != NS_MASON_OK) {
    return JNI_FALSE;
  }
  jsize len = (*env)->GetArrayLength(env, out_floats);
  if (len < 4) return JNI_FALSE;
  jfloat tmp[6] = {rect.x, rect.y, rect.width, rect.height, rect.flat_x, rect.flat_y};
  (*env)->SetFloatArrayRegion(env, out_floats, 0, len >= 6 ? 6 : 4, tmp);
  return JNI_TRUE;
}

JNIEXPORT jint JNICALL
Java_org_nativescript_experiment_mason_NsMasonV2Native_nativeGetStats(
  JNIEnv *env,
  jobject thiz,
  jlong ptr,
  jintArray out_stats_ints
) {
  (void)thiz;
  ns_mason_engine_t *engine = to_engine(ptr);
  if (engine == NULL || out_stats_ints == NULL) return NS_MASON_ERR_NULL_PTR;
  jsize len = (*env)->GetArrayLength(env, out_stats_ints);
  if (len < 6) return NS_MASON_ERR_INVALID_ARG;
  ns_mason_stats_t stats;
  int32_t rc = ns_mason_get_stats(engine, &stats);
  if (rc == NS_MASON_OK) {
    jint tmp[6];
    tmp[0] = (jint)stats.node_count;
    tmp[1] = (jint)stats.dirty_rect_count;
    tmp[2] = (jint)stats.measure_calls;
    tmp[3] = (jint)stats.measure_cache_hits;
    tmp[4] = (jint)stats.flattened_nodes;
    tmp[5] = (jint)stats.layout_us;
    (*env)->SetIntArrayRegion(env, out_stats_ints, 0, 6, tmp);
  }
  return (jint)rc;
}

/* ============================================================================
 * CSS v2.1.0 Engine JNI Bridges (Viewport, CSS Block, Visual Style, Z-Order)
 * ============================================================================ */

JNIEXPORT jint JNICALL
Java_org_nativescript_experiment_mason_NsMasonV2Native_nativeSetViewportBasis(
  JNIEnv *env,
  jobject thiz,
  jlong ptr,
  jfloat vw,
  jfloat vh,
  jfloat root_font_px,
  jfloat dpi_scale
) {
  (void)env;
  (void)thiz;
  ns_mason_engine_t *engine = to_engine(ptr);
  if (engine == NULL) return NS_MASON_ERR_NULL_PTR;
  return (jint)ns_mason_set_viewport_basis(
    engine,
    (float)vw,
    (float)vh,
    (float)root_font_px,
    (float)dpi_scale
  );
}

JNIEXPORT jint JNICALL
Java_org_nativescript_experiment_mason_NsMasonV2Native_nativeApplyCssBlock(
  JNIEnv *env,
  jobject thiz,
  jlong ptr,
  jint node_id,
  jstring css_utf8
) {
  (void)thiz;
  ns_mason_engine_t *engine = to_engine(ptr);
  if (engine == NULL) return NS_MASON_ERR_NULL_PTR;
  if (css_utf8 == NULL) {
    return (jint)ns_mason_apply_css_block(engine, (uint32_t)node_id, "", 0u);
  }
  const char *utf8 = (*env)->GetStringUTFChars(env, css_utf8, NULL);
  if (utf8 == NULL) {
    return NS_MASON_ERR_NULL_PTR;
  }
  jsize utf8_len = (*env)->GetStringUTFLength(env, css_utf8);
  int32_t rc = ns_mason_apply_css_block(
    engine,
    (uint32_t)node_id,
    utf8,
    utf8_len > 0 ? (size_t)utf8_len : 0u
  );
  (*env)->ReleaseStringUTFChars(env, css_utf8, utf8);
  return (jint)rc;
}

JNIEXPORT jint JNICALL
Java_org_nativescript_experiment_mason_NsMasonV2Native_nativeGetVisualStyle(
  JNIEnv *env,
  jobject thiz,
  jlong ptr,
  jint node_id,
  jobject out_direct_byte_buffer
) {
  (void)thiz;
  ns_mason_engine_t *engine = to_engine(ptr);
  if (engine == NULL || out_direct_byte_buffer == NULL) {
    return NS_MASON_ERR_NULL_PTR;
  }
  void *addr = (*env)->GetDirectBufferAddress(env, out_direct_byte_buffer);
  jlong cap = (*env)->GetDirectBufferCapacity(env, out_direct_byte_buffer);
  if (addr == NULL || cap < (jlong)sizeof(ns_visual_style_t)) {
    return NS_MASON_ERR_INVALID_ARG;
  }
  return (jint)ns_mason_get_visual_style(
    engine,
    (uint32_t)node_id,
    (ns_visual_style_t *)addr
  );
}

JNIEXPORT jint JNICALL
Java_org_nativescript_experiment_mason_NsMasonV2Native_nativeGetPaintOrder(
  JNIEnv *env,
  jobject thiz,
  jlong ptr,
  jint parent_id,
  jintArray out_int_array
) {
  (void)thiz;
  ns_mason_engine_t *engine = to_engine(ptr);
  if (engine == NULL) return NS_MASON_ERR_NULL_PTR;
  if (out_int_array == NULL) {
    return (jint)ns_mason_get_paint_order(engine, (uint32_t)parent_id, NULL, 0u);
  }
  jsize len = (*env)->GetArrayLength(env, out_int_array);
  if (len <= 0) {
    return (jint)ns_mason_get_paint_order(engine, (uint32_t)parent_id, NULL, 0u);
  }

  uint32_t stack_ids[128];
  uint32_t *buf = stack_ids;
  int heap_alloc = 0;
  if (len > 128) {
    buf = (uint32_t *)malloc((size_t)len * sizeof(uint32_t));
    if (buf == NULL) {
      return NS_MASON_ERR_NULL_PTR;
    }
    heap_alloc = 1;
  }

  int32_t total = ns_mason_get_paint_order(
    engine,
    (uint32_t)parent_id,
    buf,
    (uint32_t)len
  );

  if (total > 0) {
    jsize written = total < (int32_t)len ? (jsize)total : len;
    if (!heap_alloc) {
      jint tmp[128];
      for (jsize i = 0; i < written; i++) {
        tmp[i] = (jint)buf[i];
      }
      (*env)->SetIntArrayRegion(env, out_int_array, 0, written, tmp);
    } else {
      jint *tmp = (jint *)malloc((size_t)written * sizeof(jint));
      if (tmp != NULL) {
        for (jsize i = 0; i < written; i++) {
          tmp[i] = (jint)buf[i];
        }
        (*env)->SetIntArrayRegion(env, out_int_array, 0, written, tmp);
        free(tmp);
      }
    }
  }

  if (heap_alloc) {
    free(buf);
  }
  return (jint)total;
}
