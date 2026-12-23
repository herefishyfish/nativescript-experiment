/*
 * @ns-experiment/host-linux — Pure C11 GTK4 desktop host implementing
 * `ns_host_vtable_t` over `GtkFixed`, `GtkLabel`, and `GtkPicture`.
 *
 * Define `NS_HAS_GTK4` when linking against `gtk4` (`pkg-config --cflags --libs gtk4`).
 * Without `NS_HAS_GTK4`, compiles cleanly as pure ISO C11 with zero warnings.
 */

#include "ns_gtk4_host.h"

#include <math.h>
#include <stdbool.h>
#include <stdlib.h>
#include <string.h>

#ifdef NS_HAS_GTK4
#include <gtk/gtk.h>
#endif

typedef struct ns_gtk4_slot {
  bool alive;
  uint8_t widget_opcode;
  ns_node_id_t parent_id;
  ns_rect_t frame;
  uint32_t bg_rgba;
  float opacity;
  uint32_t visibility;
  bool clip_overflow;
  float translate_x;
  float translate_y;
  float scale_x;
  float scale_y;
  float rotate_z;
  float rotate_x;
  float rotate_y;
  float origin_x;
  float origin_y;
#ifdef NS_HAS_GTK4
  GtkWidget *widget;
#endif
} ns_gtk4_slot_t;

struct ns_gtk4_host {
  void *root_fixed_widget;
  ns_gtk4_slot_t *slots;
  uint32_t capacity;
};

static bool gtk4_ensure_slot(ns_gtk4_host_t *host, ns_node_id_t node_id) {
  if (node_id == NS_NODE_ID_NULL) {
    return false;
  }
  if (node_id < host->capacity) {
    return true;
  }
  uint32_t new_cap = host->capacity == 0u ? 64u : host->capacity;
  while (new_cap <= node_id) {
    new_cap *= 2u;
  }
  ns_gtk4_slot_t *grown =
    (ns_gtk4_slot_t *)realloc(host->slots, (size_t)new_cap * sizeof(ns_gtk4_slot_t));
  if (grown == NULL) {
    return false;
  }
  memset(grown + host->capacity, 0,
         (size_t)(new_cap - host->capacity) * sizeof(ns_gtk4_slot_t));
  host->slots = grown;
  host->capacity = new_cap;
  return true;
}

static ns_gtk4_slot_t *gtk4_get_slot(ns_gtk4_host_t *host, ns_node_id_t node_id) {
  if (host == NULL || node_id == NS_NODE_ID_NULL || node_id >= host->capacity) {
    return NULL;
  }
  ns_gtk4_slot_t *slot = &host->slots[node_id];
  return slot->alive ? slot : NULL;
}

static void gtk4_create_view(void *ctx, ns_node_id_t node_id,
                             uint8_t widget_opcode, uint32_t flags) {
  (void)flags;
  ns_gtk4_host_t *host = (ns_gtk4_host_t *)ctx;
  if (host == NULL || !gtk4_ensure_slot(host, node_id)) {
    return;
  }
  ns_gtk4_slot_t *slot = &host->slots[node_id];
  memset(slot, 0, sizeof(*slot));
  slot->alive = true;
  slot->widget_opcode = widget_opcode;
  slot->opacity = 1.0f;
  slot->visibility = NS_VISIBILITY_VISIBLE;
  slot->scale_x = 1.0f;
  slot->scale_y = 1.0f;
  slot->origin_x = 0.5f;
  slot->origin_y = 0.5f;

#ifdef NS_HAS_GTK4
  if (widget_opcode == NS_OP_WIDGET_TEXT) {
    slot->widget = gtk_label_new("");
    gtk_label_set_xalign(GTK_LABEL(slot->widget), 0.0f);
  } else if (widget_opcode == NS_OP_WIDGET_IMAGE) {
    slot->widget = gtk_picture_new();
  } else {
    slot->widget = gtk_fixed_new();
  }
  if (slot->widget != NULL) {
    g_object_ref_sink(slot->widget);
  }
#endif
}

static void gtk4_destroy_view(void *ctx, ns_node_id_t node_id) {
  ns_gtk4_host_t *host = (ns_gtk4_host_t *)ctx;
  ns_gtk4_slot_t *slot = gtk4_get_slot(host, node_id);
  if (slot == NULL) {
    return;
  }
#ifdef NS_HAS_GTK4
  if (slot->widget != NULL) {
    GtkWidget *parent = gtk_widget_get_parent(slot->widget);
    if (parent != NULL && GTK_IS_FIXED(parent)) {
      gtk_fixed_remove(GTK_FIXED(parent), slot->widget);
    }
    g_object_unref(slot->widget);
    slot->widget = NULL;
  }
#endif
  slot->alive = false;
  slot->parent_id = NS_NODE_ID_NULL;
}

static void gtk4_attach_child(void *ctx, ns_node_id_t parent_id,
                              ns_node_id_t child_id, uint32_t index) {
  (void)index;
  ns_gtk4_host_t *host = (ns_gtk4_host_t *)ctx;
  ns_gtk4_slot_t *parent = gtk4_get_slot(host, parent_id);
  ns_gtk4_slot_t *child = gtk4_get_slot(host, child_id);
  if (parent == NULL || child == NULL) {
    return;
  }
  child->parent_id = parent_id;
#ifdef NS_HAS_GTK4
  if (parent->widget != NULL && child->widget != NULL && GTK_IS_FIXED(parent->widget)) {
    GtkWidget *prev = gtk_widget_get_parent(child->widget);
    if (prev != NULL && GTK_IS_FIXED(prev)) {
      gtk_fixed_remove(GTK_FIXED(prev), child->widget);
    }
    gtk_fixed_put(GTK_FIXED(parent->widget), child->widget,
                  (double)child->frame.x, (double)child->frame.y);
  }
#endif
}

static void gtk4_detach_child(void *ctx, ns_node_id_t parent_id, ns_node_id_t child_id) {
  ns_gtk4_host_t *host = (ns_gtk4_host_t *)ctx;
  ns_gtk4_slot_t *parent = gtk4_get_slot(host, parent_id);
  ns_gtk4_slot_t *child = gtk4_get_slot(host, child_id);
  if (parent == NULL || child == NULL) {
    return;
  }
  child->parent_id = NS_NODE_ID_NULL;
#ifdef NS_HAS_GTK4
  if (parent->widget != NULL && child->widget != NULL && GTK_IS_FIXED(parent->widget)) {
    gtk_fixed_remove(GTK_FIXED(parent->widget), child->widget);
  }
#endif
}

static void gtk4_apply_frame(void *ctx, ns_node_id_t node_id, const ns_rect_t *rect) {
  ns_gtk4_host_t *host = (ns_gtk4_host_t *)ctx;
  ns_gtk4_slot_t *slot = gtk4_get_slot(host, node_id);
  if (slot == NULL || rect == NULL) {
    return;
  }
  slot->frame = *rect;
#ifdef NS_HAS_GTK4
  if (slot->widget != NULL) {
    gtk_widget_set_size_request(slot->widget, (int)rect->width, (int)rect->height);
    GtkWidget *parent = gtk_widget_get_parent(slot->widget);
    if (parent != NULL && GTK_IS_FIXED(parent)) {
      gtk_fixed_move(GTK_FIXED(parent), slot->widget, (double)rect->x, (double)rect->y);
    }
  }
#endif
}

static void gtk4_dispatch_op(void *ctx, uint8_t opcode, uint16_t prop_id,
                             ns_node_id_t node_id, uint32_t arg0, uint32_t arg1) {
  (void)arg1;
  ns_gtk4_host_t *host = (ns_gtk4_host_t *)ctx;
  ns_gtk4_slot_t *slot = gtk4_get_slot(host, node_id);
  if (slot == NULL) {
    return;
  }
  switch (opcode) {
    case NS_OP_HOST_SET_BG_COLOR:
      slot->bg_rgba = arg0;
      break;
    case NS_OP_HOST_SET_OPACITY:
      slot->opacity = ns_bits_to_f32(arg0);
#ifdef NS_HAS_GTK4
      if (slot->widget != NULL) {
        gtk_widget_set_opacity(slot->widget, (double)slot->opacity);
      }
#endif
      break;
    case NS_OP_HOST_SET_VISIBILITY:
      slot->visibility = arg0;
#ifdef NS_HAS_GTK4
      if (slot->widget != NULL) {
        gtk_widget_set_visible(slot->widget, arg0 == NS_VISIBILITY_VISIBLE);
      }
#endif
      break;
    case NS_OP_HOST_SET_CLIP:
      slot->clip_overflow = (arg0 != 0u);
#ifdef NS_HAS_GTK4
      if (slot->widget != NULL) {
        gtk_widget_set_overflow(
          slot->widget,
          slot->clip_overflow ? GTK_OVERFLOW_HIDDEN : GTK_OVERFLOW_VISIBLE
        );
      }
#endif
      break;
    case NS_OP_HOST_SET_TRANSFORM: {
      const float val = ns_bits_to_f32(arg0);
      if (prop_id != NS_TRANSFORM_RESET && !isfinite(val)) {
        break;
      }
      switch (prop_id) {
        case NS_TRANSFORM_TRANSLATE_X: slot->translate_x = val; break;
        case NS_TRANSFORM_TRANSLATE_Y: slot->translate_y = val; break;
        case NS_TRANSFORM_SCALE_X:     slot->scale_x = val; break;
        case NS_TRANSFORM_SCALE_Y:     slot->scale_y = val; break;
        case NS_TRANSFORM_ROTATE:      slot->rotate_z = val; break;
        case NS_TRANSFORM_ROTATE_X:    slot->rotate_x = val; break;
        case NS_TRANSFORM_ROTATE_Y:    slot->rotate_y = val; break;
        case NS_TRANSFORM_ORIGIN_X:    slot->origin_x = val; break;
        case NS_TRANSFORM_ORIGIN_Y:    slot->origin_y = val; break;
        case NS_TRANSFORM_RESET:
          slot->translate_x = 0.0f;
          slot->translate_y = 0.0f;
          slot->scale_x = 1.0f;
          slot->scale_y = 1.0f;
          slot->rotate_z = 0.0f;
          slot->rotate_x = 0.0f;
          slot->rotate_y = 0.0f;
          slot->origin_x = 0.5f;
          slot->origin_y = 0.5f;
          break;
        default:
          break;
      }
      break;
    }
    default:
      break;
  }
}

static const ns_host_vtable_t g_gtk4_vtable = {
  gtk4_create_view,
  gtk4_destroy_view,
  gtk4_attach_child,
  gtk4_detach_child,
  gtk4_apply_frame,
  gtk4_dispatch_op,
  NULL,
  NULL
};

ns_gtk4_host_t *ns_gtk4_host_create(void *root_fixed_widget, uint32_t initial_capacity) {
  uint32_t cap = initial_capacity < 64u ? 64u : initial_capacity;
  ns_gtk4_host_t *host = (ns_gtk4_host_t *)calloc(1u, sizeof(ns_gtk4_host_t));
  if (host == NULL) {
    return NULL;
  }
  host->slots = (ns_gtk4_slot_t *)calloc((size_t)cap, sizeof(ns_gtk4_slot_t));
  if (host->slots == NULL) {
    free(host);
    return NULL;
  }
  host->root_fixed_widget = root_fixed_widget;
  host->capacity = cap;
  return host;
}

void ns_gtk4_host_destroy(ns_gtk4_host_t *host) {
  if (host == NULL) {
    return;
  }
  for (uint32_t i = 1u; i < host->capacity; ++i) {
    if (host->slots[i].alive) {
      gtk4_destroy_view(host, (ns_node_id_t)i);
    }
  }
  free(host->slots);
  free(host);
}

const ns_host_vtable_t *ns_gtk4_host_vtable(void) {
  return &g_gtk4_vtable;
}

void ns_gtk4_host_dispatch_widget(
  ns_gtk4_host_t *host,
  uint8_t opcode,
  uint16_t prop_id,
  ns_node_id_t node_id,
  uint32_t arg0,
  uint32_t arg1,
  const uint8_t *slab_data,
  uint32_t slab_len
) {
  (void)arg0;
  (void)arg1;
  ns_gtk4_slot_t *slot = gtk4_get_slot(host, node_id);
  if (slot == NULL) {
    return;
  }
#ifdef NS_HAS_GTK4
  if (opcode == NS_OP_WIDGET_TEXT && prop_id == 1u &&
      slab_data != NULL && slot->widget != NULL && GTK_IS_LABEL(slot->widget)) {
    char *copy = (char *)malloc((size_t)slab_len + 1u);
    if (copy != NULL) {
      memcpy(copy, slab_data, slab_len);
      copy[slab_len] = '\0';
      gtk_label_set_text(GTK_LABEL(slot->widget), copy);
      free(copy);
    }
  } else if (opcode == NS_OP_WIDGET_IMAGE && prop_id == 1u &&
             slab_data != NULL && slot->widget != NULL && GTK_IS_PICTURE(slot->widget)) {
    char *copy = (char *)malloc((size_t)slab_len + 1u);
    if (copy != NULL) {
      memcpy(copy, slab_data, slab_len);
      copy[slab_len] = '\0';
      gtk_picture_set_filename(GTK_PICTURE(slot->widget), copy);
      free(copy);
    }
  }
#else
  (void)opcode;
  (void)prop_id;
  (void)slab_data;
  (void)slab_len;
#endif
}
