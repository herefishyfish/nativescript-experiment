#ifndef NS_IOS_BRIDGE_H
#define NS_IOS_BRIDGE_H

#include <stddef.h>
#include <stdint.h>

#include "ns_kernel.h"

#ifndef NS_IOS_HAS_NAPI
#  if defined(__has_include)
#    if __has_include(<node_api.h>)
#      define NS_IOS_HAS_NAPI 1
#    else
#      define NS_IOS_HAS_NAPI 0
#    endif
#  else
#    define NS_IOS_HAS_NAPI 0
#  endif
#endif

#if NS_IOS_HAS_NAPI
#  ifndef NAPI_VERSION
#    define NAPI_VERSION 8
#  endif
#  include <node_api.h>
#endif

#ifdef __cplusplus
extern "C" {
#endif

/* Packed 24-byte (6 x int32_t) batch opcodes drained in 1 C -> Swift call. */
typedef enum ns_ios_batch_op {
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
  NS_BATCH_CREATE_DYNAMIC   = 15
} ns_ios_batch_op_t;

#define NS_BATCH_WORDS_PER_OP  6u
#define NS_BATCH_BYTES_PER_OP  (NS_BATCH_WORDS_PER_OP * sizeof(int32_t))
#define NS_BATCH_INIT_OP_CAP   8192u
#define NS_BATCH_INIT_SLAB_CAP (256u * 1024u)

/*
 * Direct C function pointers registered by NsIosRuntime.shared at init.
 * Zero JNI, zero ObjC reflection on the hot path.
 */
typedef void (*ns_ios_batch_executor_fn)(
    const int32_t *ops,
    uint32_t op_count,
    const uint8_t *slab,
    uint32_t slab_len,
    int is_ui_root);

typedef int (*ns_ios_rect_reader_fn)(
    uint32_t node_id,
    float out_rect[4]);

void ns_ios_register_batch_executor(ns_ios_batch_executor_fn executor);
void ns_ios_register_rect_reader(ns_ios_rect_reader_fn reader);
int ns_ios_has_batch_executor(void);
int ns_ios_has_rect_reader(void);

/* Kernel vtable hooks feeding the C batch accumulator. */
const ns_host_vtable_t *ns_ios_get_host_vtable(void);
const ns_layout_vtable_t *ns_ios_get_layout_vtable(void);
ns_widget_dispatch_fn ns_ios_get_widget_dispatch_fn(void);

void ns_ios_batch_reset(void);
void ns_ios_batch_commit(int is_ui_root);
uint32_t ns_ios_batch_op_count(void);
uint32_t ns_ios_batch_slab_len(void);

#if NS_IOS_HAS_NAPI
/* Installs globalThis.__nsExperimentNativeKernel onto the provided napi_env. */
int ns_ios_install_napi_bindings(napi_env env);
#endif

/* Swift/ObjC-friendly entrypoint avoiding direct <node_api.h> imports. */
int ns_ios_install_napi_bindings_raw(void *env);

/* Attempts runtime discovery of NativeScriptNapiEnv() and installs bindings. */
int ns_ios_register_napi_module(void);

#ifdef __cplusplus
}
#endif

#endif /* NS_IOS_BRIDGE_H */
