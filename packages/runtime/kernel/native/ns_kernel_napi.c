/*
 * @ns-experiment/kernel — Node-API (N-API v8) C11 native bridge.
 *
 * Exposes zero-copy SAB command ring flush and synchronous rect queries over
 * the pure C11 `ns_kernel_t` micro-kernel (`native/kernel/include/ns_kernel.h`).
 *
 * Exports:
 *   ns_kernel_create()                           -> External<ns_kernel_t*>
 *   ns_kernel_destroy(handle)                    -> undefined
 *   ns_kernel_flush(handle, sabOrUint8Array)     -> uint32 (commands drained)
 *   ns_kernel_get_rect(handle, nodeId, outF32?)  -> Float32Array | { x, y, width, height }
 */

#define NAPI_VERSION 8
#include <node_api.h>

#include <stdint.h>
#include <stddef.h>
#include <stdbool.h>
#include <stdlib.h>

#include "ns_kernel.h"

typedef struct ns_napi_kernel_box {
  ns_kernel_t *kernel;
} ns_napi_kernel_box_t;

static void ns_napi_kernel_finalize(napi_env env, void *finalize_data, void *finalize_hint) {
  (void)env;
  (void)finalize_hint;
  ns_napi_kernel_box_t *box = (ns_napi_kernel_box_t *)finalize_data;
  if (box != NULL) {
    if (box->kernel != NULL) {
      ns_kernel_destroy(box->kernel);
      box->kernel = NULL;
    }
    free(box);
  }
}

static bool ns_napi_unwrap_box(napi_env env, napi_value value, ns_napi_kernel_box_t **out_box) {
  void *raw = NULL;
  napi_status status = napi_get_value_external(env, value, &raw);
  if (status != napi_ok || raw == NULL) {
    napi_throw_type_error(env, "ERR_NS_KERNEL_HANDLE", "Expected valid ns_kernel external handle");
    return false;
  }
  *out_box = (ns_napi_kernel_box_t *)raw;
  return true;
}

static bool ns_napi_extract_ring_memory(
  napi_env env,
  napi_value arg,
  void **out_data,
  size_t *out_len
) {
  bool is_typedarray = false;
  if (napi_is_typedarray(env, arg, &is_typedarray) == napi_ok && is_typedarray) {
    napi_typedarray_type ta_type;
    size_t elem_len = 0;
    void *data = NULL;
    napi_value arraybuffer = NULL;
    size_t byte_offset = 0;
    if (napi_get_typedarray_info(
          env, arg, &ta_type, &elem_len, &data, &arraybuffer, &byte_offset) == napi_ok) {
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

  bool is_buffer = false;
  if (napi_is_buffer(env, arg, &is_buffer) == napi_ok && is_buffer) {
    if (napi_get_buffer_info(env, arg, out_data, out_len) == napi_ok) {
      return true;
    }
  }

  /* SharedArrayBuffer fallback: attempt napi_get_arraybuffer_info directly. */
  if (napi_get_arraybuffer_info(env, arg, out_data, out_len) == napi_ok && *out_data != NULL) {
    return true;
  }

  napi_throw_type_error(
    env,
    "ERR_NS_KERNEL_BUFFER",
    "Expected SharedArrayBuffer, ArrayBuffer, or TypedArray for command ring"
  );
  return false;
}

static napi_value napi_ns_kernel_create(napi_env env, napi_callback_info info) {
  (void)info;

  ns_napi_kernel_box_t *box = (ns_napi_kernel_box_t *)calloc(1u, sizeof(ns_napi_kernel_box_t));
  if (box == NULL) {
    napi_throw_error(env, "ERR_NS_KERNEL_OOM", "Failed to allocate kernel handle box");
    return NULL;
  }

  box->kernel = ns_kernel_create(NULL);
  if (box->kernel == NULL) {
    free(box);
    napi_throw_error(env, "ERR_NS_KERNEL_CREATE", "ns_kernel_create() returned NULL");
    return NULL;
  }

  napi_value external = NULL;
  napi_status status = napi_create_external(env, box, ns_napi_kernel_finalize, NULL, &external);
  if (status != napi_ok) {
    ns_kernel_destroy(box->kernel);
    free(box);
    napi_throw_error(env, "ERR_NS_KERNEL_EXT", "Failed to wrap ns_kernel_t as napi_external");
    return NULL;
  }

  return external;
}

static napi_value napi_ns_kernel_destroy(napi_env env, napi_callback_info info) {
  size_t argc = 1u;
  napi_value argv[1];
  if (napi_get_cb_info(env, info, &argc, argv, NULL, NULL) != napi_ok || argc < 1u) {
    napi_throw_type_error(env, "ERR_NS_KERNEL_ARGS", "ns_kernel_destroy(handle) requires 1 argument");
    return NULL;
  }

  ns_napi_kernel_box_t *box = NULL;
  if (!ns_napi_unwrap_box(env, argv[0], &box)) {
    return NULL;
  }

  if (box->kernel != NULL) {
    ns_kernel_destroy(box->kernel);
    box->kernel = NULL;
  }

  napi_value undef = NULL;
  napi_get_undefined(env, &undef);
  return undef;
}

static napi_value napi_ns_kernel_flush(napi_env env, napi_callback_info info) {
  size_t argc = 2u;
  napi_value argv[2];
  if (napi_get_cb_info(env, info, &argc, argv, NULL, NULL) != napi_ok || argc < 2u) {
    napi_throw_type_error(
      env,
      "ERR_NS_KERNEL_ARGS",
      "ns_kernel_flush(handle, ringBuffer) requires 2 arguments"
    );
    return NULL;
  }

  ns_napi_kernel_box_t *box = NULL;
  if (!ns_napi_unwrap_box(env, argv[0], &box)) {
    return NULL;
  }
  if (box->kernel == NULL) {
    napi_value zero = NULL;
    napi_create_uint32(env, 0u, &zero);
    return zero;
  }

  void *data = NULL;
  size_t byte_len = 0u;
  if (!ns_napi_extract_ring_memory(env, argv[1], &data, &byte_len)) {
    return NULL;
  }

  ns_cmd_ring_t ring;
  if (ns_cmd_ring_attach(&ring, data, byte_len) != NS_OK) {
    napi_throw_error(env, "ERR_NS_RING_ATTACH", "Invalid or corrupted ns_cmd_ring_t header");
    return NULL;
  }

  uint32_t drained = (uint32_t)ns_kernel_flush(box->kernel, &ring);
  napi_value result = NULL;
  napi_create_uint32(env, drained, &result);
  return result;
}

static napi_value napi_ns_kernel_get_rect(napi_env env, napi_callback_info info) {
  size_t argc = 3u;
  napi_value argv[3];
  if (napi_get_cb_info(env, info, &argc, argv, NULL, NULL) != napi_ok || argc < 2u) {
    napi_throw_type_error(
      env,
      "ERR_NS_KERNEL_ARGS",
      "ns_kernel_get_rect(handle, nodeId[, outFloat32Array]) requires 2 or 3 arguments"
    );
    return NULL;
  }

  ns_napi_kernel_box_t *box = NULL;
  if (!ns_napi_unwrap_box(env, argv[0], &box)) {
    return NULL;
  }

  uint32_t raw_id = 0u;
  if (napi_get_value_uint32(env, argv[1], &raw_id) != napi_ok) {
    napi_throw_type_error(env, "ERR_NS_NODE_ID", "nodeId must be an unsigned 32-bit integer");
    return NULL;
  }

  ns_rect_t rect = { 0.0f, 0.0f, 0.0f, 0.0f };
  if (box->kernel != NULL) {
    (void)ns_kernel_get_rect(box->kernel, (ns_node_id_t)raw_id, &rect);
  }

  /* Fast path: write directly into caller-provided Float32Array(4) with zero heap allocation. */
  if (argc >= 3u) {
    bool is_ta = false;
    if (napi_is_typedarray(env, argv[2], &is_ta) == napi_ok && is_ta) {
      napi_typedarray_type ta_type;
      size_t elem_len = 0u;
      void *ta_data = NULL;
      napi_value ab = NULL;
      size_t byte_offset = 0u;
      if (napi_get_typedarray_info(
            env, argv[2], &ta_type, &elem_len, &ta_data, &ab, &byte_offset) == napi_ok &&
          ta_type == napi_float32_array &&
          elem_len >= 4u &&
          ta_data != NULL) {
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

static napi_value ns_kernel_napi_init(napi_env env, napi_value exports) {
  napi_property_descriptor props[] = {
    { "ns_kernel_create",   NULL, napi_ns_kernel_create,   NULL, NULL, NULL, napi_default, NULL },
    { "ns_kernel_destroy",  NULL, napi_ns_kernel_destroy,  NULL, NULL, NULL, napi_default, NULL },
    { "ns_kernel_flush",    NULL, napi_ns_kernel_flush,    NULL, NULL, NULL, napi_default, NULL },
    { "ns_kernel_get_rect", NULL, napi_ns_kernel_get_rect, NULL, NULL, NULL, napi_default, NULL },
  };
  napi_define_properties(env, exports, sizeof(props) / sizeof(props[0]), props);
  return exports;
}

NAPI_MODULE(NODE_GYP_MODULE_NAME, ns_kernel_napi_init)
