#ifndef NS_WINUI_HOST_H
#define NS_WINUI_HOST_H

#include <stdint.h>
#include "ns_kernel.h"

#ifdef __cplusplus
extern "C" {
#endif

typedef struct ns_winui_host ns_winui_host_t;

ns_winui_host_t *ns_winui_host_create(void *root_canvas_abi);
void ns_winui_host_destroy(ns_winui_host_t *host);
const ns_host_vtable_t *ns_winui_host_vtable(void);

void ns_winui_host_dispatch_widget(
  ns_winui_host_t *host,
  uint8_t opcode,
  uint16_t prop_id,
  ns_node_id_t node_id,
  uint32_t arg0,
  uint32_t arg1,
  const uint8_t *slab_data,
  uint32_t slab_len
);

#ifdef __cplusplus
}
#endif

#endif /* NS_WINUI_HOST_H */
