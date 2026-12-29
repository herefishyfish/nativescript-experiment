/*
 * @ns-experiment/demo — Android NDK C11 Node-API (N-API v8) & 1-call JNI batch bridge.
 *
 * Links the pure C11 @ns-experiment micro-kernel (`native/kernel/src/ns_kernel.c`)
 * against @nativescript/android@9.1.3's native Node-API runtime (`NapiRuntime.h`)
 * and drives pluggable Android layout/view backends (`NsLayoutBackend`) hosted by
 * `org.nativescript.experiment.NsAndroidRuntime` in:
 *   - 1 N-API call (`ns_kernel_flush`) from V8 -> C11, AND
 *   - 1 zero-copy DirectByteBuffer JNI call (`executeBatch`) from C11 -> Kotlin!
 */

#define NAPI_VERSION 8
#include <NapiRuntime.h>
#include <node_api.h>

#include <android/log.h>
#include <jni.h>
#include <stdbool.h>
#include <stddef.h>
#include <stdint.h>
#include <stdlib.h>
#include <string.h>

#include "ns_kernel.h"

#define NS_LOG_TAG "NS_EXPERIMENT_ANDROID_VERIFY"
#define NS_LOGI(...) __android_log_print(ANDROID_LOG_INFO, NS_LOG_TAG, __VA_ARGS__)
#define NS_LOGE(...) __android_log_print(ANDROID_LOG_ERROR, NS_LOG_TAG, __VA_ARGS__)

/* Packed 24-byte (6 x int32) host/layout/widget batch opcodes drained in 1 JNI call */
typedef enum ns_android_batch_op {
  NS_BATCH_CREATE_VIEW      = 1,
  NS_BATCH_DESTROY_VIEW     = 2,
  NS_BATCH_ATTACH_CHILD     = 3,
  NS_BATCH_DETACH_CHILD     = 4,
  NS_BATCH_HOST_OP          = 5,
  NS_BATCH_HOST_OP_SLAB     = 6,
  NS_BATCH_WIDGET_PROP      = 7,
  NS_BATCH_WIDGET_STR       = 8,
  NS_BATCH_LAYOUT_F32       = 9,
  NS_BATCH_LAYOUT_I32       = 10,
  NS_BATCH_LAYOUT_EDGES_F32 = 11,
  NS_BATCH_LAYOUT_RESET     = 12,
  NS_BATCH_LAYOUT_COMPUTE   = 13,
  NS_BATCH_SET_ROOT         = 14,
  NS_BATCH_CREATE_DYNAMIC   = 15,
  NS_BATCH_LAYOUT_STR       = 16,
  NS_BATCH_APPLY_CSS_BLOCK  = 17
} ns_android_batch_op_t;

#define NS_BATCH_WORDS_PER_OP 6u
#define NS_BATCH_BYTES_PER_OP (NS_BATCH_WORDS_PER_OP * sizeof(int32_t))
#define NS_BATCH_INIT_OP_CAP  8192u
#define NS_BATCH_INIT_SLAB_CAP (256u * 1024u)

typedef struct ns_android_batch_buf {
  int32_t *ops;
  uint32_t op_count;
  uint32_t op_cap;

  uint8_t *slab;
  uint32_t slab_len;
  uint32_t slab_cap;

  bool direct_bufs_stale;
} ns_android_batch_buf_t;

typedef struct ns_android_jni_bridge {
  JavaVM *jvm;
  jobject runtime_ref;       /* GlobalRef to org.nativescript.experiment.NsAndroidRuntime */
  jfloatArray rect_scratch;  /* GlobalRef to reusable float[4] for get_rect queries */
  jobject ops_direct_buf;    /* GlobalRef to DirectByteBuffer wrapping g_batch.ops */
  jobject slab_direct_buf;   /* GlobalRef to DirectByteBuffer wrapping g_batch.slab */

  /* 2 cached JNI methods total: 1 batch flush + 1 sync rect read */
  jmethodID m_execute_batch;
  jmethodID m_layout_get_rect;
} ns_android_jni_bridge_t;

typedef struct ns_android_kernel_box {
  ns_kernel_t *kernel;
  bool attach_to_ui_root;
  ns_node_id_t last_root_id;
} ns_android_kernel_box_t;

static ns_android_jni_bridge_t g_bridge = {0};
static ns_android_batch_buf_t g_batch = {0};

static JNIEnv *ns_get_jni_env(void) {
  if (g_bridge.jvm == NULL) {
    return NULL;
  }
  JNIEnv *env = NULL;
  jint rc = (*g_bridge.jvm)->GetEnv(g_bridge.jvm, (void **)&env, JNI_VERSION_1_6);
  if (rc == JNI_EDETACHED) {
    if ((*g_bridge.jvm)->AttachCurrentThread(g_bridge.jvm, &env, NULL) != JNI_OK) {
      return NULL;
    }
  } else if (rc != JNI_OK) {
    return NULL;
  }
  return env;
}

static void ns_clear_jni_exception(JNIEnv *env, const char *where) {
  if ((*env)->ExceptionCheck(env)) {
    NS_LOGE("JNI exception in %s", where);
    (*env)->ExceptionDescribe(env);
    (*env)->ExceptionClear(env);
  }
}

/* ============================================================================
 * Native batch accumulator (zero JNI calls during ns_kernel_flush)
 * ============================================================================ */

static bool ns_batch_ensure_init(void) {
  if (g_batch.ops == NULL) {
    g_batch.ops = (int32_t *)malloc((size_t)NS_BATCH_INIT_OP_CAP * NS_BATCH_BYTES_PER_OP);
    if (g_batch.ops == NULL) {
      return false;
    }
    g_batch.op_cap = NS_BATCH_INIT_OP_CAP;
    g_batch.direct_bufs_stale = true;
  }
  if (g_batch.slab == NULL) {
    g_batch.slab = (uint8_t *)malloc((size_t)NS_BATCH_INIT_SLAB_CAP);
    if (g_batch.slab == NULL) {
      return false;
    }
    g_batch.slab_cap = NS_BATCH_INIT_SLAB_CAP;
    g_batch.direct_bufs_stale = true;
  }
  return true;
}

static void ns_batch_reset(void) {
  (void)ns_batch_ensure_init();
  g_batch.op_count = 0u;
  g_batch.slab_len = 0u;
}

static void ns_batch_push(int32_t tag, int32_t a0, int32_t a1, int32_t a2,
                          int32_t a3, int32_t a4) {
  if (!ns_batch_ensure_init()) {
    return;
  }
  if (g_batch.op_count >= g_batch.op_cap) {
    uint32_t next_cap = g_batch.op_cap * 2u;
    int32_t *next_ops =
        (int32_t *)realloc(g_batch.ops, (size_t)next_cap * NS_BATCH_BYTES_PER_OP);
    if (next_ops == NULL) {
      return;
    }
    g_batch.ops = next_ops;
    g_batch.op_cap = next_cap;
    g_batch.direct_bufs_stale = true;
  }
  int32_t *dst = g_batch.ops + ((size_t)g_batch.op_count * NS_BATCH_WORDS_PER_OP);
  dst[0] = tag;
  dst[1] = a0;
  dst[2] = a1;
  dst[3] = a2;
  dst[4] = a3;
  dst[5] = a4;
  g_batch.op_count++;
}

static uint32_t ns_batch_append_slab(const uint8_t *data, uint32_t len) {
  if (!ns_batch_ensure_init() || len == 0u || data == NULL) {
    return g_batch.slab_len;
  }
  if (len > (UINT32_MAX - g_batch.slab_len)) {
    return 0u;
  }
  uint32_t needed = g_batch.slab_len + len;
  if (needed > g_batch.slab_cap) {
    uint32_t next_cap = g_batch.slab_cap;
    while (next_cap < needed) {
      next_cap *= 2u;
    }
    uint8_t *next_slab = (uint8_t *)realloc(g_batch.slab, (size_t)next_cap);
    if (next_slab == NULL) {
      return 0u;
    }
    g_batch.slab = next_slab;
    g_batch.slab_cap = next_cap;
    g_batch.direct_bufs_stale = true;
  }
  uint32_t offset = g_batch.slab_len;
  memcpy(g_batch.slab + offset, data, (size_t)len);
  g_batch.slab_len += len;
  return offset;
}

static bool ns_bridge_refresh_direct_bufs(JNIEnv *env) {
  if (!g_batch.direct_bufs_stale &&
      g_bridge.ops_direct_buf != NULL &&
      g_bridge.slab_direct_buf != NULL) {
    return true;
  }
  if (!ns_batch_ensure_init()) {
    return false;
  }
  if (g_bridge.ops_direct_buf != NULL) {
    (*env)->DeleteGlobalRef(env, g_bridge.ops_direct_buf);
    g_bridge.ops_direct_buf = NULL;
  }
  if (g_bridge.slab_direct_buf != NULL) {
    (*env)->DeleteGlobalRef(env, g_bridge.slab_direct_buf);
    g_bridge.slab_direct_buf = NULL;
  }

  jobject local_ops = (*env)->NewDirectByteBuffer(
      env, g_batch.ops, (jlong)((size_t)g_batch.op_cap * NS_BATCH_BYTES_PER_OP));
  jobject local_slab = (*env)->NewDirectByteBuffer(
      env, g_batch.slab, (jlong)g_batch.slab_cap);
  if (local_ops == NULL || local_slab == NULL) {
    if (local_ops != NULL) (*env)->DeleteLocalRef(env, local_ops);
    if (local_slab != NULL) (*env)->DeleteLocalRef(env, local_slab);
    ns_clear_jni_exception(env, "NewDirectByteBuffer");
    return false;
  }
  g_bridge.ops_direct_buf = (*env)->NewGlobalRef(env, local_ops);
  g_bridge.slab_direct_buf = (*env)->NewGlobalRef(env, local_slab);
  (*env)->DeleteLocalRef(env, local_ops);
  (*env)->DeleteLocalRef(env, local_slab);
  if (g_bridge.ops_direct_buf == NULL || g_bridge.slab_direct_buf == NULL) {
    return false;
  }
  g_batch.direct_bufs_stale = false;
  return true;
}

static void android_commit_batch(bool attach_to_ui_root) {
  if (g_batch.op_count == 0u) {
    return;
  }
  JNIEnv *env = ns_get_jni_env();
  if (env == NULL || g_bridge.runtime_ref == NULL || g_bridge.m_execute_batch == NULL) {
    return;
  }
  if (!ns_bridge_refresh_direct_bufs(env)) {
    return;
  }
  (*env)->CallVoidMethod(env, g_bridge.runtime_ref, g_bridge.m_execute_batch,
                         g_bridge.ops_direct_buf, (jint)g_batch.op_count,
                         g_bridge.slab_direct_buf, (jint)g_batch.slab_len,
                         attach_to_ui_root ? JNI_TRUE : JNI_FALSE);
  ns_clear_jni_exception(env, "executeBatch");
}

/* ============================================================================
 * Host vtable callbacks (pure C11 memory writes into g_batch — ZERO JNI calls!)
 * ============================================================================ */

static void android_host_create_view(void *ctx, ns_node_id_t node_id,
                                     uint8_t widget_opcode, uint32_t flags) {
  (void)ctx;
  ns_batch_push(NS_BATCH_CREATE_VIEW, (int32_t)node_id, (int32_t)widget_opcode,
                (int32_t)flags, 0, 0);
}

static void android_host_destroy_view(void *ctx, ns_node_id_t node_id) {
  (void)ctx;
  ns_batch_push(NS_BATCH_DESTROY_VIEW, (int32_t)node_id, 0, 0, 0, 0);
}

static void android_host_attach_child(void *ctx, ns_node_id_t parent_id,
                                      ns_node_id_t child_id, uint32_t index) {
  (void)ctx;
  ns_batch_push(NS_BATCH_ATTACH_CHILD, (int32_t)parent_id, (int32_t)child_id,
                (int32_t)index, 0, 0);
}

static void android_host_detach_child(void *ctx, ns_node_id_t parent_id,
                                      ns_node_id_t child_id) {
  (void)ctx;
  ns_batch_push(NS_BATCH_DETACH_CHILD, (int32_t)parent_id, (int32_t)child_id,
                0, 0, 0);
}

static void android_host_dispatch_op(void *ctx, uint8_t opcode, uint16_t prop_id,
                                     ns_node_id_t node_id, uint32_t arg0,
                                     uint32_t arg1) {
  (void)ctx;
  ns_batch_push(NS_BATCH_HOST_OP, (int32_t)opcode, (int32_t)prop_id,
                (int32_t)node_id, (int32_t)arg0, (int32_t)arg1);
}

static void android_host_dispatch_op_slab(void *ctx, uint8_t opcode, uint16_t prop_id,
                                          ns_node_id_t node_id, const uint8_t *slab_data,
                                          uint32_t slab_len) {
  (void)ctx;
  uint32_t off = ns_batch_append_slab(slab_data, slab_len);
  ns_batch_push(NS_BATCH_HOST_OP_SLAB, (int32_t)opcode, (int32_t)prop_id,
                (int32_t)node_id, (int32_t)off, (int32_t)slab_len);
}

static void android_host_create_dynamic_view(void *ctx, ns_node_id_t node_id,
                                             uint16_t widget_type_id,
                                             uint32_t backend_id,
                                             uint32_t create_flags) {
  (void)ctx;
  ns_batch_push(NS_BATCH_CREATE_DYNAMIC, (int32_t)node_id,
                (int32_t)widget_type_id, (int32_t)backend_id,
                (int32_t)create_flags, 0);
}

static const ns_host_vtable_t g_android_host_vtable = {
  .create_view         = android_host_create_view,
  .destroy_view        = android_host_destroy_view,
  .attach_child        = android_host_attach_child,
  .detach_child        = android_host_detach_child,
  .apply_frame         = NULL,
  .dispatch_op         = android_host_dispatch_op,
  .dispatch_op_slab    = android_host_dispatch_op_slab,
  .create_dynamic_view = android_host_create_dynamic_view,
};

/* ============================================================================
 * Generic widget dispatch callback (all widget opcodes 0xA0..0xFF)
 * ============================================================================ */

static void android_widget_dispatch(void *ctx, uint8_t opcode, uint16_t prop_id,
                                    ns_node_id_t node_id, uint32_t arg0,
                                    uint32_t arg1, const uint8_t *slab_data,
                                    uint32_t slab_len) {
  (void)ctx;
  if (slab_data != NULL) {
    uint32_t off = ns_batch_append_slab(slab_data, slab_len);
    ns_batch_push(NS_BATCH_WIDGET_STR, (int32_t)opcode, (int32_t)node_id,
                  (int32_t)prop_id, (int32_t)off, (int32_t)slab_len);
  } else {
    ns_batch_push(NS_BATCH_WIDGET_PROP, (int32_t)opcode, (int32_t)node_id,
                  (int32_t)prop_id, (int32_t)arg0, (int32_t)arg1);
  }
}

/* ============================================================================
 * Layout vtable callbacks (pure C11 memory writes into g_batch — ZERO JNI calls!)
 * ============================================================================ */

static void android_layout_set_style_f32(void *ctx, ns_node_id_t node_id,
                                         uint16_t prop_id, float value,
                                         uint32_t unit) {
  (void)ctx;
  ns_batch_push(NS_BATCH_LAYOUT_F32, (int32_t)node_id, (int32_t)prop_id,
                (int32_t)ns_f32_to_bits(value), (int32_t)unit, 0);
}

static void android_layout_set_style_i32(void *ctx, ns_node_id_t node_id,
                                         uint16_t prop_id, int32_t value) {
  (void)ctx;
  ns_batch_push(NS_BATCH_LAYOUT_I32, (int32_t)node_id, (int32_t)prop_id,
                value, 0, 0);
}

static void android_layout_set_style_edges_f32(void *ctx, ns_node_id_t node_id,
                                               uint16_t prop_id, float value,
                                               uint32_t edge_mask) {
  (void)ctx;
  ns_batch_push(NS_BATCH_LAYOUT_EDGES_F32, (int32_t)node_id, (int32_t)prop_id,
                (int32_t)ns_f32_to_bits(value), (int32_t)edge_mask, 0);
}

static void android_layout_reset_style(void *ctx, ns_node_id_t node_id) {
  (void)ctx;
  ns_batch_push(NS_BATCH_LAYOUT_RESET, (int32_t)node_id, 0, 0, 0, 0);
}

static void android_layout_compute(void *ctx, ns_node_id_t root_id,
                                   float available_width,
                                   float available_height) {
  (void)ctx;
  ns_batch_push(NS_BATCH_LAYOUT_COMPUTE, (int32_t)root_id,
                (int32_t)ns_f32_to_bits(available_width),
                (int32_t)ns_f32_to_bits(available_height), 0, 0);
}

static void android_layout_set_style_str(void *ctx, ns_node_id_t node_id,
                                         uint16_t prop_id,
                                         const uint8_t *slab_data,
                                         uint32_t slab_len) {
  (void)ctx;
  uint32_t off = ns_batch_append_slab(slab_data, slab_len);
  ns_batch_push(NS_BATCH_LAYOUT_STR, (int32_t)node_id, (int32_t)prop_id,
                (int32_t)off, (int32_t)slab_len, 0);
}

static void android_layout_apply_css_block(void *ctx, ns_node_id_t node_id,
                                           const uint8_t *slab_data,
                                           uint32_t slab_len) {
  (void)ctx;
  uint32_t off = ns_batch_append_slab(slab_data, slab_len);
  ns_batch_push(NS_BATCH_APPLY_CSS_BLOCK, (int32_t)node_id, (int32_t)off,
                (int32_t)slab_len, 0, 0);
}

static ns_result_t android_layout_get_rect(void *ctx, ns_node_id_t node_id,
                                           ns_rect_t *out_rect) {
  (void)ctx;
  if (out_rect == NULL) {
    return NS_ERR_INVALID_ARG;
  }
  JNIEnv *env = ns_get_jni_env();
  if (env == NULL || g_bridge.runtime_ref == NULL || g_bridge.m_layout_get_rect == NULL ||
      g_bridge.rect_scratch == NULL) {
    out_rect->x = 0.0f;
    out_rect->y = 0.0f;
    out_rect->width = 0.0f;
    out_rect->height = 0.0f;
    return NS_ERR_NOT_FOUND;
  }
  jboolean ok = (*env)->CallBooleanMethod(env, g_bridge.runtime_ref,
                                          g_bridge.m_layout_get_rect,
                                          (jint)node_id, g_bridge.rect_scratch);
  if ((*env)->ExceptionCheck(env)) {
    ns_clear_jni_exception(env, "layoutGetRect");
    return NS_ERR_NOT_FOUND;
  }
  jfloat vals[4] = {0.0f, 0.0f, 0.0f, 0.0f};
  (*env)->GetFloatArrayRegion(env, g_bridge.rect_scratch, 0, 4, vals);

  out_rect->x = vals[0];
  out_rect->y = vals[1];
  out_rect->width = vals[2];
  out_rect->height = vals[3];
  return ok ? NS_OK : NS_ERR_NOT_FOUND;
}

static const ns_layout_vtable_t g_android_layout_vtable = {
  .create_node         = NULL,
  .destroy_node        = NULL,
  .add_child           = NULL,
  .insert_child        = NULL,
  .remove_child        = NULL,
  .set_style_f32       = android_layout_set_style_f32,
  .set_style_i32       = android_layout_set_style_i32,
  .set_style_edges_f32 = android_layout_set_style_edges_f32,
  .reset_style         = android_layout_reset_style,
  .compute_layout      = android_layout_compute,
  .get_rect            = NULL,
  .set_style_str       = android_layout_set_style_str,
  .apply_css_block     = android_layout_apply_css_block,
};

/* ============================================================================
 * Node-API (N-API v8) zero-copy SAB ring bindings
 * ============================================================================ */

static void ns_android_destroy_kernel_batched(ns_android_kernel_box_t *box) {
  if (box == NULL || box->kernel == NULL) {
    return;
  }
  ns_batch_reset();
  ns_kernel_destroy(box->kernel);
  box->kernel = NULL;
  box->last_root_id = NS_NODE_ID_NULL;
  android_commit_batch(false);
}

static void ns_android_kernel_finalize(napi_env env, void *finalize_data,
                                       void *finalize_hint) {
  (void)env;
  (void)finalize_hint;
  ns_android_kernel_box_t *box = (ns_android_kernel_box_t *)finalize_data;
  if (box != NULL) {
    ns_android_destroy_kernel_batched(box);
    free(box);
  }
}

static bool ns_unwrap_kernel_box(napi_env env, napi_value value,
                                 ns_android_kernel_box_t **out_box) {
  void *raw = NULL;
  if (napi_get_value_external(env, value, &raw) != napi_ok || raw == NULL) {
    napi_throw_type_error(env, "ERR_NS_KERNEL_HANDLE",
                          "Expected valid ns_kernel external handle");
    return false;
  }
  *out_box = (ns_android_kernel_box_t *)raw;
  return true;
}

static bool ns_extract_ring_bytes(napi_env env, napi_value arg,
                                  void **out_data, size_t *out_len) {
  bool is_typedarray = false;
  if (napi_is_typedarray(env, arg, &is_typedarray) == napi_ok && is_typedarray) {
    napi_typedarray_type ta_type;
    size_t elem_len = 0u;
    void *data = NULL;
    napi_value arraybuffer = NULL;
    size_t byte_offset = 0u;
    if (napi_get_typedarray_info(env, arg, &ta_type, &elem_len, &data,
                                 &arraybuffer, &byte_offset) == napi_ok) {
      size_t elem_size = 1u;
      switch (ta_type) {
        case napi_int16_array:
        case napi_uint16_array:
          elem_size = 2u;
          break;
        case napi_int32_array:
        case napi_uint32_array:
        case napi_float32_array:
          elem_size = 4u;
          break;
        case napi_float64_array:
        case napi_bigint64_array:
        case napi_biguint64_array:
          elem_size = 8u;
          break;
        default:
          elem_size = 1u;
          break;
      }
      *out_data = data;
      *out_len = elem_len * elem_size;
      return true;
    }
  }

  bool is_arraybuffer = false;
  if (napi_is_arraybuffer(env, arg, &is_arraybuffer) == napi_ok && is_arraybuffer) {
    if (napi_get_arraybuffer_info(env, arg, out_data, out_len) == napi_ok) {
      return true;
    }
  }

  /* SharedArrayBuffer fallback: V8 Node-API exposes raw backing store directly. */
  if (napi_get_arraybuffer_info(env, arg, out_data, out_len) == napi_ok &&
      *out_data != NULL) {
    return true;
  }

  napi_throw_type_error(
      env, "ERR_NS_KERNEL_BUFFER",
      "Expected SharedArrayBuffer, ArrayBuffer, or TypedArray for command ring");
  return false;
}

static napi_value ns_android_create_kernel_external(napi_env env,
                                                    bool attach_to_ui_root) {
  ns_android_kernel_box_t *box =
      (ns_android_kernel_box_t *)calloc(1u, sizeof(ns_android_kernel_box_t));
  if (box == NULL) {
    napi_throw_error(env, "ERR_NS_KERNEL_OOM",
                     "Failed to allocate Android kernel handle");
    return NULL;
  }

  box->attach_to_ui_root = attach_to_ui_root;
  box->last_root_id = NS_NODE_ID_NULL;

  ns_kernel_config_t cfg = {
    .initial_node_capacity = 256u,
    .layout_vtable = (g_bridge.runtime_ref != NULL) ? &g_android_layout_vtable : NULL,
    .layout_ctx    = NULL,
    .host_vtable   = (g_bridge.runtime_ref != NULL) ? &g_android_host_vtable : NULL,
    .host_ctx      = NULL,
  };

  box->kernel = ns_kernel_create(&cfg);
  if (box->kernel == NULL) {
    free(box);
    napi_throw_error(env, "ERR_NS_KERNEL_CREATE", "ns_kernel_create() failed");
    return NULL;
  }

  if (g_bridge.runtime_ref != NULL) {
    for (uint32_t op = (uint32_t)NS_OPCODE_WIDGET_MIN;
         op <= (uint32_t)NS_OPCODE_WIDGET_MAX; op++) {
      (void)ns_kernel_register_widget(box->kernel, (uint8_t)op,
                                      android_widget_dispatch, NULL);
    }
  }

  napi_value external = NULL;
  if (napi_create_external(env, box, ns_android_kernel_finalize, NULL,
                           &external) != napi_ok) {
    ns_kernel_destroy(box->kernel);
    free(box);
    napi_throw_error(env, "ERR_NS_KERNEL_EXT",
                     "Failed to wrap ns_kernel_t as napi_external");
    return NULL;
  }
  return external;
}

static napi_value napi_ns_kernel_create(napi_env env, napi_callback_info info) {
  size_t argc = 1u;
  napi_value argv[1];
  bool attach_to_ui_root = false;
  if (napi_get_cb_info(env, info, &argc, argv, NULL, NULL) == napi_ok && argc >= 1u) {
    bool parsed = false;
    if (napi_get_value_bool(env, argv[0], &parsed) == napi_ok) {
      attach_to_ui_root = parsed;
    }
  }
  return ns_android_create_kernel_external(env, attach_to_ui_root);
}

static napi_value napi_ns_kernel_create_ui(napi_env env, napi_callback_info info) {
  (void)info;
  return ns_android_create_kernel_external(env, true);
}

static napi_value napi_ns_kernel_destroy(napi_env env, napi_callback_info info) {
  size_t argc = 1u;
  napi_value argv[1];
  if (napi_get_cb_info(env, info, &argc, argv, NULL, NULL) != napi_ok || argc < 1u) {
    napi_throw_type_error(env, "ERR_NS_KERNEL_ARGS",
                          "ns_kernel_destroy(handle) requires 1 argument");
    return NULL;
  }
  ns_android_kernel_box_t *box = NULL;
  if (!ns_unwrap_kernel_box(env, argv[0], &box)) {
    return NULL;
  }
  ns_android_destroy_kernel_batched(box);
  napi_value undef = NULL;
  napi_get_undefined(env, &undef);
  return undef;
}

static napi_value napi_ns_kernel_flush(napi_env env, napi_callback_info info) {
  size_t argc = 2u;
  napi_value argv[2];
  if (napi_get_cb_info(env, info, &argc, argv, NULL, NULL) != napi_ok || argc < 2u) {
    napi_throw_type_error(env, "ERR_NS_KERNEL_ARGS",
                          "ns_kernel_flush(handle, ringBuffer) requires 2 arguments");
    return NULL;
  }
  ns_android_kernel_box_t *box = NULL;
  if (!ns_unwrap_kernel_box(env, argv[0], &box)) {
    return NULL;
  }
  if (box->kernel == NULL) {
    napi_value zero = NULL;
    napi_create_uint32(env, 0u, &zero);
    return zero;
  }

  void *data = NULL;
  size_t byte_len = 0u;
  if (!ns_extract_ring_bytes(env, argv[1], &data, &byte_len)) {
    return NULL;
  }

  ns_cmd_ring_t ring;
  if (ns_cmd_ring_attach(&ring, data, byte_len) != NS_OK) {
    napi_throw_error(env, "ERR_NS_RING_ATTACH",
                     "Invalid or corrupted ns_cmd_ring_t header");
    return NULL;
  }

  /* Drain entire SAB ring in pure C11 with ZERO per-op JNI calls */
  ns_batch_reset();
  uint32_t drained = ns_kernel_flush(box->kernel, &ring);

  if (box->attach_to_ui_root) {
    ns_node_id_t cur_root = ns_kernel_get_root(box->kernel);
    if (cur_root != box->last_root_id) {
      box->last_root_id = cur_root;
      if (cur_root != NS_NODE_ID_NULL) {
        ns_batch_push(NS_BATCH_SET_ROOT, (int32_t)cur_root, 0, 0, 0, 0);
      }
    }
  }

  /* Execute the whole frame batch in ONE zero-copy DirectByteBuffer JNI call */
  android_commit_batch(box->attach_to_ui_root);

  napi_value result = NULL;
  napi_create_uint32(env, drained, &result);
  return result;
}

static napi_value napi_ns_kernel_get_rect(napi_env env, napi_callback_info info) {
  size_t argc = 3u;
  napi_value argv[3];
  if (napi_get_cb_info(env, info, &argc, argv, NULL, NULL) != napi_ok || argc < 2u) {
    napi_throw_type_error(env, "ERR_NS_KERNEL_ARGS",
                          "ns_kernel_get_rect(handle, nodeId, [outFloat32Array]) requires >= 2 args");
    return NULL;
  }
  ns_android_kernel_box_t *box = NULL;
  if (!ns_unwrap_kernel_box(env, argv[0], &box)) {
    return NULL;
  }

  uint32_t node_id = 0u;
  if (napi_get_value_uint32(env, argv[1], &node_id) != napi_ok) {
    napi_throw_type_error(env, "ERR_NS_NODE_ID", "nodeId must be a uint32");
    return NULL;
  }

  ns_rect_t rect = {0.0f, 0.0f, 0.0f, 0.0f};
  if (g_bridge.runtime_ref != NULL) {
    (void)android_layout_get_rect(NULL, node_id, &rect);
  } else if (box->kernel != NULL) {
    (void)ns_kernel_get_rect(box->kernel, node_id, &rect);
  }

  if (argc >= 3u) {
    bool is_ta = false;
    if (napi_is_typedarray(env, argv[2], &is_ta) == napi_ok && is_ta) {
      napi_typedarray_type ta_type;
      size_t elem_len = 0u;
      void *ta_data = NULL;
      napi_value ab = NULL;
      size_t byte_offset = 0u;
      if (napi_get_typedarray_info(env, argv[2], &ta_type, &elem_len, &ta_data,
                                   &ab, &byte_offset) == napi_ok &&
          ta_type == napi_float32_array && elem_len >= 4u && ta_data != NULL) {
        float *out = (float *)ta_data;
        out[0] = rect.x;
        out[1] = rect.y;
        out[2] = rect.width;
        out[3] = rect.height;
        return argv[2];
      }
    }
  }

  napi_value obj = NULL;
  napi_create_object(env, &obj);
  napi_value vx = NULL, vy = NULL, vw = NULL, vh = NULL;
  napi_create_double(env, (double)rect.x, &vx);
  napi_create_double(env, (double)rect.y, &vy);
  napi_create_double(env, (double)rect.width, &vw);
  napi_create_double(env, (double)rect.height, &vh);
  napi_set_named_property(env, obj, "x", vx);
  napi_set_named_property(env, obj, "y", vy);
  napi_set_named_property(env, obj, "width", vw);
  napi_set_named_property(env, obj, "height", vh);
  return obj;
}

static napi_value napi_ns_kernel_abi_version(napi_env env, napi_callback_info info) {
  (void)info;
  napi_value ver = NULL;
  napi_create_uint32(env, ns_kernel_abi_version(), &ver);
  return ver;
}

static napi_value ns_android_define_exports(napi_env env, napi_value target) {
  napi_property_descriptor props[] = {
    {"ns_kernel_create",      NULL, napi_ns_kernel_create,      NULL, NULL, NULL, napi_default, NULL},
    {"ns_kernel_create_ui",   NULL, napi_ns_kernel_create_ui,   NULL, NULL, NULL, napi_default, NULL},
    {"ns_kernel_destroy",     NULL, napi_ns_kernel_destroy,     NULL, NULL, NULL, napi_default, NULL},
    {"ns_kernel_flush",       NULL, napi_ns_kernel_flush,       NULL, NULL, NULL, napi_default, NULL},
    {"ns_kernel_get_rect",    NULL, napi_ns_kernel_get_rect,    NULL, NULL, NULL, napi_default, NULL},
    {"ns_kernel_abi_version", NULL, napi_ns_kernel_abi_version, NULL, NULL, NULL, napi_default, NULL},
  };
  (void)napi_define_properties(env, target, sizeof(props) / sizeof(props[0]), props);
  return target;
}

/* Standard Node-API module entrypoint (usable if loaded via addon dlopen). */
NAPI_MODULE_INIT() {
  return ns_android_define_exports(env, exports);
}

/* ============================================================================
 * JNI bootstrap: attaches NsAndroidRuntime & installs globalThis.__nsExperimentNativeKernel
 * directly onto @nativescript/android@9.1.3's thread-local napi_env.
 * ============================================================================ */

JNIEXPORT jboolean JNICALL
Java_org_nativescript_experiment_NsAndroidRuntime_nativeInstallNapiBindings(
    JNIEnv *jni_env, jobject runtime_obj) {
  if (jni_env == NULL || runtime_obj == NULL) {
    return JNI_FALSE;
  }

  if ((*jni_env)->GetJavaVM(jni_env, &g_bridge.jvm) != JNI_OK) {
    NS_LOGE("GetJavaVM failed");
    return JNI_FALSE;
  }

  if (g_bridge.runtime_ref != NULL) {
    (*jni_env)->DeleteGlobalRef(jni_env, g_bridge.runtime_ref);
    g_bridge.runtime_ref = NULL;
  }
  g_bridge.runtime_ref = (*jni_env)->NewGlobalRef(jni_env, runtime_obj);
  if (g_bridge.runtime_ref == NULL) {
    NS_LOGE("NewGlobalRef(NsAndroidRuntime) failed");
    return JNI_FALSE;
  }

  if (g_bridge.rect_scratch != NULL) {
    (*jni_env)->DeleteGlobalRef(jni_env, g_bridge.rect_scratch);
    g_bridge.rect_scratch = NULL;
  }
  jfloatArray local_scratch = (*jni_env)->NewFloatArray(jni_env, 4);
  if (local_scratch == NULL) {
    ns_clear_jni_exception(jni_env, "nativeInstallNapiBindings.NewFloatArray");
    return JNI_FALSE;
  }
  g_bridge.rect_scratch = (jfloatArray)(*jni_env)->NewGlobalRef(jni_env, local_scratch);
  (*jni_env)->DeleteLocalRef(jni_env, local_scratch);
  if (g_bridge.rect_scratch == NULL) {
    NS_LOGE("NewGlobalRef(rect_scratch) failed");
    return JNI_FALSE;
  }

  jclass cls = (*jni_env)->GetObjectClass(jni_env, runtime_obj);
  if (cls == NULL) {
    return JNI_FALSE;
  }

  g_bridge.m_execute_batch = (*jni_env)->GetMethodID(
      jni_env, cls, "executeBatch", "(Ljava/nio/ByteBuffer;ILjava/nio/ByteBuffer;IZ)V");
  g_bridge.m_layout_get_rect =
      (*jni_env)->GetMethodID(jni_env, cls, "layoutGetRect", "(I[F)Z");

  (*jni_env)->DeleteLocalRef(jni_env, cls);
  if ((*jni_env)->ExceptionCheck(jni_env) || g_bridge.m_execute_batch == NULL) {
    ns_clear_jni_exception(jni_env, "nativeInstallNapiBindings.GetMethodID");
    return JNI_FALSE;
  }

  /* Pre-allocate native batch & DirectByteBuffer GlobalRefs once at boot */
  g_batch.direct_bufs_stale = true;
  (void)ns_bridge_refresh_direct_bufs(jni_env);

  napi_env env = NativeScriptNapiEnv();
  if (env == NULL) {
    NS_LOGE("NativeScriptNapiEnv() returned NULL on current thread");
    return JNI_FALSE;
  }

  napi_handle_scope scope = NULL;
  if (napi_open_handle_scope(env, &scope) != napi_ok) {
    NS_LOGE("napi_open_handle_scope failed");
    return JNI_FALSE;
  }

  napi_value global_obj = NULL;
  napi_value bridge_obj = NULL;
  bool ok = false;
  if (napi_get_global(env, &global_obj) == napi_ok &&
      napi_create_object(env, &bridge_obj) == napi_ok) {
    ns_android_define_exports(env, bridge_obj);
    if (napi_set_named_property(env, global_obj, "__nsExperimentNativeKernel",
                                bridge_obj) == napi_ok) {
      ok = true;
      NS_LOGI("[NAPI_READY] Installed globalThis.__nsExperimentNativeKernel (abi=0x%06x, batch=1-jni, backends=modular)",
              ns_kernel_abi_version());
    }
  }

  napi_close_handle_scope(env, scope);
  return ok ? JNI_TRUE : JNI_FALSE;
}
