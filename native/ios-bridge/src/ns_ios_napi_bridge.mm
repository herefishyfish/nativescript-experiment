/*
 * @ns-experiment/ios-runtime — iOS C11/ObjC++ Node-API v8 batch bridge.
 *
 * Links the pure C11 @ns-experiment micro-kernel (`native/kernel/src/ns_kernel.c`)
 * against `@nativescript/ios`'s Node-API v8 runtime (`node_api.h`) when present,
 * and drives `NsIosRuntime` via direct C function pointers registered at init:
 *   - 1 N-API call (`ns_kernel_flush`) from JS -> C
 *   - 1 direct C callback (`ns_ios_batch_executor_fn`) from C -> Swift
 *
 * Compiles cleanly with or without `<node_api.h>` / Objective-C so SPM macOS
 * builds and host C++ tests work without `NativeScript.xcframework`.
 */

#include "NsIosBridge.h"

#include <atomic>
#include <stdbool.h>
#include <stddef.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

#if NS_IOS_HAS_NAPI
#  include <stdarg.h>
#  if defined(__APPLE__)
#    include <os/log.h>
#    define NS_IOS_LOGI(...) os_log_info(OS_LOG_DEFAULT, __VA_ARGS__)
#    define NS_IOS_LOGE(...) os_log_error(OS_LOG_DEFAULT, __VA_ARGS__)
#  else
static inline void ns_ios_logf(FILE *stream, const char *fmt, ...) {
  fputs("[NS_IOS_BRIDGE] ", stream);
  va_list ap;
  va_start(ap, fmt);
  vfprintf(stream, fmt, ap);
  va_end(ap);
  fputc('\n', stream);
}
#    define NS_IOS_LOGI(...) ns_ios_logf(stdout, __VA_ARGS__)
#    define NS_IOS_LOGE(...) ns_ios_logf(stderr, __VA_ARGS__)
#  endif
#endif

#if defined(__APPLE__)
#  include <dlfcn.h>
#endif

#if NS_IOS_HAS_NAPI && defined(__has_include)
#  if __has_include(<NapiRuntime.h>)
#    include <NapiRuntime.h>
#    define NS_IOS_HAS_NAPI_RUNTIME_HEADER 1
#  else
#    define NS_IOS_HAS_NAPI_RUNTIME_HEADER 0
#  endif
#else
#  define NS_IOS_HAS_NAPI_RUNTIME_HEADER 0
#endif

typedef struct ns_ios_batch_buf {
  int32_t *ops;
  uint32_t op_count;
  uint32_t op_cap;

  uint8_t *slab;
  uint32_t slab_len;
  uint32_t slab_cap;
} ns_ios_batch_buf_t;

typedef struct ns_ios_kernel_box {
  ns_kernel_t *kernel;
  bool attach_to_ui_root;
  ns_node_id_t last_root_id;
} ns_ios_kernel_box_t;

static std::atomic<ns_ios_batch_executor_fn> g_executor{nullptr};
static std::atomic<ns_ios_rect_reader_fn> g_rect_reader{nullptr};
static ns_ios_batch_buf_t g_batch = {nullptr, 0u, 0u, nullptr, 0u, 0u};

/* ============================================================================
 * Callback registration
 * ============================================================================ */

extern "C" void ns_ios_register_batch_executor(ns_ios_batch_executor_fn executor) {
  g_executor.store(executor, std::memory_order_release);
}

extern "C" void ns_ios_register_rect_reader(ns_ios_rect_reader_fn reader) {
  g_rect_reader.store(reader, std::memory_order_release);
}

extern "C" int ns_ios_has_batch_executor(void) {
  return g_executor.load(std::memory_order_acquire) != nullptr ? 1 : 0;
}

extern "C" int ns_ios_has_rect_reader(void) {
  return g_rect_reader.load(std::memory_order_acquire) != nullptr ? 1 : 0;
}

/* ============================================================================
 * Batch accumulator (zero ObjC/Swift calls during ns_kernel_flush)
 * ============================================================================ */

static bool ns_ios_batch_ensure_init(void) {
  if (g_batch.ops == nullptr) {
    g_batch.ops = (int32_t *)malloc((size_t)NS_BATCH_INIT_OP_CAP * NS_BATCH_BYTES_PER_OP);
    if (g_batch.ops == nullptr) {
      return false;
    }
    g_batch.op_cap = NS_BATCH_INIT_OP_CAP;
  }
  if (g_batch.slab == nullptr) {
    g_batch.slab = (uint8_t *)malloc((size_t)NS_BATCH_INIT_SLAB_CAP);
    if (g_batch.slab == nullptr) {
      return false;
    }
    g_batch.slab_cap = NS_BATCH_INIT_SLAB_CAP;
  }
  return true;
}

extern "C" void ns_ios_batch_reset(void) {
  (void)ns_ios_batch_ensure_init();
  g_batch.op_count = 0u;
  g_batch.slab_len = 0u;
}

extern "C" uint32_t ns_ios_batch_op_count(void) {
  return g_batch.op_count;
}

extern "C" uint32_t ns_ios_batch_slab_len(void) {
  return g_batch.slab_len;
}

static void ns_ios_batch_push(int32_t tag, int32_t a0, int32_t a1, int32_t a2,
                              int32_t a3, int32_t a4) {
  if (!ns_ios_batch_ensure_init()) {
    return;
  }
  if (g_batch.op_count >= g_batch.op_cap) {
    if (g_batch.op_cap > (UINT32_MAX / 2u)) {
      return;
    }
    uint32_t next_cap = g_batch.op_cap * 2u;
    size_t alloc_bytes = (size_t)next_cap * NS_BATCH_BYTES_PER_OP;
    int32_t *next_ops = (int32_t *)realloc(g_batch.ops, alloc_bytes);
    if (next_ops == nullptr) {
      return;
    }
    g_batch.ops = next_ops;
    g_batch.op_cap = next_cap;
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

static bool ns_ios_batch_append_slab(const uint8_t *data, uint32_t len, uint32_t *out_offset) {
  if (out_offset == nullptr || !ns_ios_batch_ensure_init()) {
    return false;
  }
  if (len == 0u || data == nullptr) {
    *out_offset = g_batch.slab_len;
    return true;
  }
  if (len > (UINT32_MAX - g_batch.slab_len)) {
    return false;
  }
  uint32_t needed = g_batch.slab_len + len;
  if (needed > g_batch.slab_cap) {
    uint32_t next_cap = g_batch.slab_cap;
    while (next_cap < needed) {
      if (next_cap > (UINT32_MAX / 2u)) {
        next_cap = needed;
        break;
      }
      next_cap *= 2u;
    }
    uint8_t *next_slab = (uint8_t *)realloc(g_batch.slab, (size_t)next_cap);
    if (next_slab == nullptr) {
      return false;
    }
    g_batch.slab = next_slab;
    g_batch.slab_cap = next_cap;
  }
  uint32_t offset = g_batch.slab_len;
  memcpy(g_batch.slab + offset, data, (size_t)len);
  g_batch.slab_len += len;
  *out_offset = offset;
  return true;
}

extern "C" void ns_ios_batch_commit(int is_ui_root) {
  if (g_batch.op_count == 0u) {
    return;
  }
  ns_ios_batch_executor_fn executor = g_executor.load(std::memory_order_acquire);
  if (executor == nullptr) {
    return;
  }
  executor(g_batch.ops, g_batch.op_count, g_batch.slab, g_batch.slab_len, is_ui_root ? 1 : 0);
}

/* ============================================================================
 * Host vtable callbacks (pure memory writes into g_batch)
 * ============================================================================ */

static void ios_host_create_view(void *ctx, ns_node_id_t node_id,
                                 uint8_t widget_opcode, uint32_t flags) {
  (void)ctx;
  ns_ios_batch_push(NS_BATCH_CREATE_VIEW, (int32_t)node_id, (int32_t)widget_opcode,
                    (int32_t)flags, 0, 0);
}

static void ios_host_destroy_view(void *ctx, ns_node_id_t node_id) {
  (void)ctx;
  ns_ios_batch_push(NS_BATCH_DESTROY_VIEW, (int32_t)node_id, 0, 0, 0, 0);
}

static void ios_host_attach_child(void *ctx, ns_node_id_t parent_id,
                                  ns_node_id_t child_id, uint32_t index) {
  (void)ctx;
  ns_ios_batch_push(NS_BATCH_ATTACH_CHILD, (int32_t)parent_id, (int32_t)child_id,
                    (int32_t)index, 0, 0);
}

static void ios_host_detach_child(void *ctx, ns_node_id_t parent_id,
                                  ns_node_id_t child_id) {
  (void)ctx;
  ns_ios_batch_push(NS_BATCH_DETACH_CHILD, (int32_t)parent_id, (int32_t)child_id,
                    0, 0, 0);
}

static void ios_host_dispatch_op(void *ctx, uint8_t opcode, uint16_t prop_id,
                                 ns_node_id_t node_id, uint32_t arg0,
                                 uint32_t arg1) {
  (void)ctx;
  ns_ios_batch_push(NS_BATCH_HOST_OP, (int32_t)opcode, (int32_t)prop_id,
                    (int32_t)node_id, (int32_t)arg0, (int32_t)arg1);
}

static void ios_host_dispatch_op_slab(void *ctx, uint8_t opcode, uint16_t prop_id,
                                      ns_node_id_t node_id, const uint8_t *slab_data,
                                      uint32_t slab_len) {
  (void)ctx;
  uint32_t off = 0u;
  if (!ns_ios_batch_append_slab(slab_data, slab_len, &off)) {
    return;
  }
  ns_ios_batch_push(NS_BATCH_HOST_OP_SLAB, (int32_t)opcode, (int32_t)prop_id,
                    (int32_t)node_id, (int32_t)off, (int32_t)slab_len);
}

static void ios_host_create_dynamic_view(void *ctx, ns_node_id_t node_id,
                                         uint16_t widget_type_id,
                                         uint32_t backend_id,
                                         uint32_t create_flags) {
  (void)ctx;
  ns_ios_batch_push(NS_BATCH_CREATE_DYNAMIC, (int32_t)node_id,
                    (int32_t)widget_type_id, (int32_t)backend_id,
                    (int32_t)create_flags, 0);
}

static const ns_host_vtable_t g_ios_host_vtable = {
  ios_host_create_view,
  ios_host_destroy_view,
  ios_host_attach_child,
  ios_host_detach_child,
  nullptr,
  ios_host_dispatch_op,
  ios_host_dispatch_op_slab,
  ios_host_create_dynamic_view,
};

/* ============================================================================
 * Generic widget dispatch callback (all widget opcodes 0xA0..0xFF)
 * ============================================================================ */

static void ios_widget_dispatch(void *ctx, uint8_t opcode, uint16_t prop_id,
                                ns_node_id_t node_id, uint32_t arg0,
                                uint32_t arg1, const uint8_t *slab_data,
                                uint32_t slab_len) {
  (void)ctx;
  if (slab_data != nullptr) {
    uint32_t off = 0u;
    if (!ns_ios_batch_append_slab(slab_data, slab_len, &off)) {
      return;
    }
    ns_ios_batch_push(NS_BATCH_WIDGET_STR, (int32_t)opcode, (int32_t)node_id,
                      (int32_t)prop_id, (int32_t)off, (int32_t)slab_len);
  } else {
    ns_ios_batch_push(NS_BATCH_WIDGET_PROP, (int32_t)opcode, (int32_t)node_id,
                      (int32_t)prop_id, (int32_t)arg0, (int32_t)arg1);
  }
}

/* ============================================================================
 * Layout vtable callbacks (pure memory writes into g_batch)
 * ============================================================================ */

static void ios_layout_set_style_f32(void *ctx, ns_node_id_t node_id,
                                     uint16_t prop_id, float value,
                                     uint32_t unit) {
  (void)ctx;
  ns_ios_batch_push(NS_BATCH_LAYOUT_F32, (int32_t)node_id, (int32_t)prop_id,
                    (int32_t)ns_f32_to_bits(value), (int32_t)unit, 0);
}

static void ios_layout_set_style_i32(void *ctx, ns_node_id_t node_id,
                                     uint16_t prop_id, int32_t value) {
  (void)ctx;
  ns_ios_batch_push(NS_BATCH_LAYOUT_I32, (int32_t)node_id, (int32_t)prop_id,
                    value, 0, 0);
}

static void ios_layout_set_style_edges_f32(void *ctx, ns_node_id_t node_id,
                                           uint16_t prop_id, float value,
                                           uint32_t edge_mask) {
  (void)ctx;
  ns_ios_batch_push(NS_BATCH_LAYOUT_EDGES_F32, (int32_t)node_id, (int32_t)prop_id,
                    (int32_t)ns_f32_to_bits(value), (int32_t)edge_mask, 0);
}

static void ios_layout_reset_style(void *ctx, ns_node_id_t node_id) {
  (void)ctx;
  ns_ios_batch_push(NS_BATCH_LAYOUT_RESET, (int32_t)node_id, 0, 0, 0, 0);
}

static void ios_layout_compute(void *ctx, ns_node_id_t root_id,
                               float available_width,
                               float available_height) {
  (void)ctx;
  ns_ios_batch_push(NS_BATCH_LAYOUT_COMPUTE, (int32_t)root_id,
                    (int32_t)ns_f32_to_bits(available_width),
                    (int32_t)ns_f32_to_bits(available_height), 0, 0);
}

#if NS_IOS_HAS_NAPI
static ns_result_t ios_layout_get_rect(void *ctx, ns_node_id_t node_id,
                                       ns_rect_t *out_rect) {
  (void)ctx;
  if (out_rect == nullptr) {
    return NS_ERR_INVALID_ARG;
  }
  ns_ios_rect_reader_fn reader = g_rect_reader.load(std::memory_order_acquire);
  if (reader == nullptr) {
    out_rect->x = 0.0f;
    out_rect->y = 0.0f;
    out_rect->width = 0.0f;
    out_rect->height = 0.0f;
    return NS_ERR_NOT_FOUND;
  }
  float vals[4] = {0.0f, 0.0f, 0.0f, 0.0f};
  int ok = reader((uint32_t)node_id, vals);
  out_rect->x = vals[0];
  out_rect->y = vals[1];
  out_rect->width = vals[2];
  out_rect->height = vals[3];
  return ok ? NS_OK : NS_ERR_NOT_FOUND;
}
#endif

static const ns_layout_vtable_t g_ios_layout_vtable = {
  nullptr,
  nullptr,
  nullptr,
  nullptr,
  nullptr,
  ios_layout_set_style_f32,
  ios_layout_set_style_i32,
  ios_layout_set_style_edges_f32,
  ios_layout_reset_style,
  ios_layout_compute,
  nullptr,
};

extern "C" const ns_host_vtable_t *ns_ios_get_host_vtable(void) {
  return &g_ios_host_vtable;
}

extern "C" const ns_layout_vtable_t *ns_ios_get_layout_vtable(void) {
  return &g_ios_layout_vtable;
}

extern "C" ns_widget_dispatch_fn ns_ios_get_widget_dispatch_fn(void) {
  return ios_widget_dispatch;
}

/* ============================================================================
 * Node-API (N-API v8) zero-copy SAB ring bindings
 * ============================================================================ */

#if NS_IOS_HAS_NAPI

static void ns_ios_destroy_kernel_batched(ns_ios_kernel_box_t *box) {
  if (box == nullptr || box->kernel == nullptr) {
    return;
  }
  ns_ios_batch_reset();
  ns_kernel_destroy(box->kernel);
  box->kernel = nullptr;
  box->last_root_id = NS_NODE_ID_NULL;
  ns_ios_batch_commit(0);
}

static void ns_ios_kernel_finalize(napi_env env, void *finalize_data,
                                   void *finalize_hint) {
  (void)env;
  (void)finalize_hint;
  ns_ios_kernel_box_t *box = (ns_ios_kernel_box_t *)finalize_data;
  if (box != nullptr) {
    ns_ios_destroy_kernel_batched(box);
    free(box);
  }
}

static bool ns_unwrap_kernel_box(napi_env env, napi_value value,
                                 ns_ios_kernel_box_t **out_box) {
  void *raw = nullptr;
  if (napi_get_value_external(env, value, &raw) != napi_ok || raw == nullptr) {
    napi_throw_type_error(env, "ERR_NS_KERNEL_HANDLE",
                          "Expected valid ns_kernel external handle");
    return false;
  }
  *out_box = (ns_ios_kernel_box_t *)raw;
  return true;
}

static bool ns_extract_ring_bytes(napi_env env, napi_value arg,
                                  void **out_data, size_t *out_len) {
  bool is_typedarray = false;
  if (napi_is_typedarray(env, arg, &is_typedarray) == napi_ok && is_typedarray) {
    napi_typedarray_type ta_type;
    size_t elem_len = 0u;
    void *data = nullptr;
    napi_value arraybuffer = nullptr;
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

  /* SharedArrayBuffer fallback: V8/Node-API exposes raw backing store directly. */
  if (napi_get_arraybuffer_info(env, arg, out_data, out_len) == napi_ok &&
      *out_data != nullptr) {
    return true;
  }

  napi_throw_type_error(
      env, "ERR_NS_KERNEL_BUFFER",
      "Expected SharedArrayBuffer, ArrayBuffer, or TypedArray for command ring");
  return false;
}

static napi_value ns_ios_create_kernel_external(napi_env env,
                                                bool attach_to_ui_root) {
  ns_ios_kernel_box_t *box =
      (ns_ios_kernel_box_t *)calloc(1u, sizeof(ns_ios_kernel_box_t));
  if (box == nullptr) {
    napi_throw_error(env, "ERR_NS_KERNEL_OOM",
                     "Failed to allocate iOS kernel handle");
    return nullptr;
  }

  box->attach_to_ui_root = attach_to_ui_root;
  box->last_root_id = NS_NODE_ID_NULL;

  bool has_executor = ns_ios_has_batch_executor() != 0;
  ns_kernel_config_t cfg = {
    256u,
    has_executor ? &g_ios_layout_vtable : nullptr,
    nullptr,
    has_executor ? &g_ios_host_vtable : nullptr,
    nullptr,
  };

  box->kernel = ns_kernel_create(&cfg);
  if (box->kernel == nullptr) {
    free(box);
    napi_throw_error(env, "ERR_NS_KERNEL_CREATE", "ns_kernel_create() failed");
    return nullptr;
  }

  if (has_executor) {
    for (uint32_t op = (uint32_t)NS_OPCODE_WIDGET_MIN;
         op <= (uint32_t)NS_OPCODE_WIDGET_MAX; op++) {
      (void)ns_kernel_register_widget(box->kernel, (uint8_t)op,
                                      ios_widget_dispatch, nullptr);
    }
  }

  napi_value external = nullptr;
  if (napi_create_external(env, box, ns_ios_kernel_finalize, nullptr,
                           &external) != napi_ok) {
    ns_kernel_destroy(box->kernel);
    free(box);
    napi_throw_error(env, "ERR_NS_KERNEL_EXT",
                     "Failed to wrap ns_kernel_t as napi_external");
    return nullptr;
  }
  return external;
}

static napi_value napi_ns_kernel_create(napi_env env, napi_callback_info info) {
  size_t argc = 1u;
  napi_value argv[1];
  bool attach_to_ui_root = false;
  if (napi_get_cb_info(env, info, &argc, argv, nullptr, nullptr) == napi_ok && argc >= 1u) {
    bool parsed = false;
    if (napi_get_value_bool(env, argv[0], &parsed) == napi_ok) {
      attach_to_ui_root = parsed;
    }
  }
  return ns_ios_create_kernel_external(env, attach_to_ui_root);
}

static napi_value napi_ns_kernel_create_ui(napi_env env, napi_callback_info info) {
  (void)info;
  return ns_ios_create_kernel_external(env, true);
}

static napi_value napi_ns_kernel_destroy(napi_env env, napi_callback_info info) {
  size_t argc = 1u;
  napi_value argv[1];
  if (napi_get_cb_info(env, info, &argc, argv, nullptr, nullptr) != napi_ok || argc < 1u) {
    napi_throw_type_error(env, "ERR_NS_KERNEL_ARGS",
                          "ns_kernel_destroy(handle) requires 1 argument");
    return nullptr;
  }
  ns_ios_kernel_box_t *box = nullptr;
  if (!ns_unwrap_kernel_box(env, argv[0], &box)) {
    return nullptr;
  }
  ns_ios_destroy_kernel_batched(box);
  napi_value undef = nullptr;
  napi_get_undefined(env, &undef);
  return undef;
}

static napi_value napi_ns_kernel_flush(napi_env env, napi_callback_info info) {
  size_t argc = 2u;
  napi_value argv[2];
  if (napi_get_cb_info(env, info, &argc, argv, nullptr, nullptr) != napi_ok || argc < 2u) {
    napi_throw_type_error(env, "ERR_NS_KERNEL_ARGS",
                          "ns_kernel_flush(handle, ringBuffer) requires 2 arguments");
    return nullptr;
  }
  ns_ios_kernel_box_t *box = nullptr;
  if (!ns_unwrap_kernel_box(env, argv[0], &box)) {
    return nullptr;
  }
  if (box->kernel == nullptr) {
    napi_value zero = nullptr;
    napi_create_uint32(env, 0u, &zero);
    return zero;
  }

  void *data = nullptr;
  size_t byte_len = 0u;
  if (!ns_extract_ring_bytes(env, argv[1], &data, &byte_len)) {
    return nullptr;
  }

  ns_cmd_ring_t ring;
  if (ns_cmd_ring_attach(&ring, data, byte_len) != NS_OK) {
    napi_throw_error(env, "ERR_NS_RING_ATTACH",
                     "Invalid or corrupted ns_cmd_ring_t header");
    return nullptr;
  }

  /* Drain entire SAB ring in pure C with zero per-op Swift/ObjC calls. */
  ns_ios_batch_reset();
  uint32_t drained = ns_kernel_flush(box->kernel, &ring);

  if (box->attach_to_ui_root) {
    ns_node_id_t cur_root = ns_kernel_get_root(box->kernel);
    if (cur_root != box->last_root_id) {
      box->last_root_id = cur_root;
      if (cur_root != NS_NODE_ID_NULL) {
        ns_ios_batch_push(NS_BATCH_SET_ROOT, (int32_t)cur_root, 0, 0, 0, 0);
      }
    }
  }

  /* Execute the whole frame batch in ONE direct C -> Swift callback. */
  ns_ios_batch_commit(box->attach_to_ui_root ? 1 : 0);

  napi_value result = nullptr;
  napi_create_uint32(env, drained, &result);
  return result;
}

static napi_value napi_ns_kernel_get_rect(napi_env env, napi_callback_info info) {
  size_t argc = 3u;
  napi_value argv[3];
  if (napi_get_cb_info(env, info, &argc, argv, nullptr, nullptr) != napi_ok || argc < 2u) {
    napi_throw_type_error(
        env, "ERR_NS_KERNEL_ARGS",
        "ns_kernel_get_rect(handle, nodeId, [outFloat32Array]) requires >= 2 args");
    return nullptr;
  }
  ns_ios_kernel_box_t *box = nullptr;
  if (!ns_unwrap_kernel_box(env, argv[0], &box)) {
    return nullptr;
  }

  uint32_t node_id = 0u;
  if (napi_get_value_uint32(env, argv[1], &node_id) != napi_ok) {
    napi_throw_type_error(env, "ERR_NS_NODE_ID", "nodeId must be a uint32");
    return nullptr;
  }

  ns_rect_t rect = {0.0f, 0.0f, 0.0f, 0.0f};
  if (ns_ios_has_rect_reader() != 0) {
    (void)ios_layout_get_rect(nullptr, node_id, &rect);
  } else if (box->kernel != nullptr) {
    (void)ns_kernel_get_rect(box->kernel, node_id, &rect);
  }

  if (argc >= 3u) {
    bool is_ta = false;
    if (napi_is_typedarray(env, argv[2], &is_ta) == napi_ok && is_ta) {
      napi_typedarray_type ta_type;
      size_t elem_len = 0u;
      void *ta_data = nullptr;
      napi_value ab = nullptr;
      size_t byte_offset = 0u;
      if (napi_get_typedarray_info(env, argv[2], &ta_type, &elem_len, &ta_data,
                                   &ab, &byte_offset) == napi_ok &&
          ta_type == napi_float32_array && elem_len >= 4u && ta_data != nullptr) {
        float *out = (float *)ta_data;
        out[0] = rect.x;
        out[1] = rect.y;
        out[2] = rect.width;
        out[3] = rect.height;
        return argv[2];
      }
    }
  }

  napi_value obj = nullptr;
  napi_create_object(env, &obj);
  napi_value vx = nullptr, vy = nullptr, vw = nullptr, vh = nullptr;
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
  napi_value ver = nullptr;
  napi_create_uint32(env, ns_kernel_abi_version(), &ver);
  return ver;
}

static napi_value ns_ios_define_exports(napi_env env, napi_value target) {
  napi_property_descriptor props[] = {
    {"ns_kernel_create",          nullptr, napi_ns_kernel_create,      nullptr, nullptr, nullptr, napi_default, nullptr},
    {"ns_kernel_create_ui",       nullptr, napi_ns_kernel_create_ui,   nullptr, nullptr, nullptr, napi_default, nullptr},
    {"ns_kernel_destroy",         nullptr, napi_ns_kernel_destroy,     nullptr, nullptr, nullptr, napi_default, nullptr},
    {"ns_kernel_flush",           nullptr, napi_ns_kernel_flush,       nullptr, nullptr, nullptr, napi_default, nullptr},
    {"ns_kernel_get_rect",        nullptr, napi_ns_kernel_get_rect,    nullptr, nullptr, nullptr, napi_default, nullptr},
    {"ns_kernel_layout_get_rect", nullptr, napi_ns_kernel_get_rect,    nullptr, nullptr, nullptr, napi_default, nullptr},
    {"ns_kernel_abi_version",     nullptr, napi_ns_kernel_abi_version, nullptr, nullptr, nullptr, napi_default, nullptr},
  };
  (void)napi_define_properties(env, target, sizeof(props) / sizeof(props[0]), props);
  return target;
}

#ifndef NS_IOS_NO_NAPI_MODULE_INIT
NAPI_MODULE_INIT() {
  return ns_ios_define_exports(env, exports);
}
#endif

extern "C" int ns_ios_install_napi_bindings(napi_env env) {
  if (env == nullptr) {
    return 0;
  }

  napi_handle_scope scope = nullptr;
  if (napi_open_handle_scope(env, &scope) != napi_ok) {
    NS_IOS_LOGE("napi_open_handle_scope failed");
    return 0;
  }

  napi_value global_obj = nullptr;
  napi_value bridge_obj = nullptr;
  bool ok = false;
  if (napi_get_global(env, &global_obj) == napi_ok &&
      napi_create_object(env, &bridge_obj) == napi_ok) {
    ns_ios_define_exports(env, bridge_obj);
    if (napi_set_named_property(env, global_obj, "__nsExperimentNativeKernel",
                                bridge_obj) == napi_ok) {
      ok = true;
      NS_IOS_LOGI("[NAPI_READY] Installed globalThis.__nsExperimentNativeKernel (abi=0x%06x)",
                  ns_kernel_abi_version());
    }
  }

  napi_close_handle_scope(env, scope);
  return ok ? 1 : 0;
}

extern "C" int ns_ios_install_napi_bindings_raw(void *env) {
  return ns_ios_install_napi_bindings((napi_env)env);
}

extern "C" int ns_ios_register_napi_module(void) {
  napi_env env = nullptr;
#if NS_IOS_HAS_NAPI_RUNTIME_HEADER
  env = NativeScriptNapiEnv();
#elif defined(__APPLE__)
  typedef napi_env (*ns_napi_env_fn)(void);
  ns_napi_env_fn fn = (ns_napi_env_fn)dlsym(RTLD_DEFAULT, "NativeScriptNapiEnv");
  if (fn != nullptr) {
    env = fn();
  }
#endif
  if (env == nullptr) {
    NS_IOS_LOGE("NativeScriptNapiEnv() unavailable on current thread");
    return 0;
  }
  return ns_ios_install_napi_bindings(env);
}

#else /* !NS_IOS_HAS_NAPI */

extern "C" int ns_ios_install_napi_bindings_raw(void *env) {
  (void)env;
  return 0;
}

extern "C" int ns_ios_register_napi_module(void) {
  return 0;
}

#endif /* NS_IOS_HAS_NAPI */
