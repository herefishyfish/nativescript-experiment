#ifndef NS_MASON_V2_LINUX_H
#define NS_MASON_V2_LINUX_H

#include <stddef.h>
#include <stdint.h>

#ifdef __cplusplus
extern "C" {
#endif

#if defined(__GNUC__) || defined(__clang__)
#  define NS_MASON_LINUX_API __attribute__((visibility("default")))
#else
#  define NS_MASON_LINUX_API
#endif

/* ============================================================================
 * NativeScript Mason v2 Linux GTK4 Shared Library C ABI (`libns_mason_v2_gtk4.so`)
 *
 * Drives 100% real GTK4 widgets (`GtkFixed`, `GtkLabel`, `GtkPicture`,
 * `GtkScrolledWindow`, `GtkEntry`, `GtkTextView`, `GtkButton`) backed by
 * headless Rust `ns-mason-core` (`libns_mason_core.a`).
 * ============================================================================ */

/* Shared node opcodes (aligned with @ns-experiment/compat MasonV2HostAdapter) */
#define NS_MASON_LINUX_OP_VIEW     0xA0u
#define NS_MASON_LINUX_OP_TEXT     0xA1u
#define NS_MASON_LINUX_OP_IMAGE    0xA2u
#define NS_MASON_LINUX_OP_SCROLL   0xA3u
#define NS_MASON_LINUX_OP_INPUT    0xA4u
#define NS_MASON_LINUX_OP_TEXTAREA 0xA5u
#define NS_MASON_LINUX_OP_BUTTON   0xAAu

/* Event enable bitmask (aligned with @ns-experiment/compat MasonV2HostAdapter) */
#define NS_MASON_LINUX_EVENT_TAP         (1u << 0) /* 1   - tap/click */
#define NS_MASON_LINUX_EVENT_POINTER      (1u << 1) /* 2   - pointerdown/up/cancel */
#define NS_MASON_LINUX_EVENT_HOVER        (1u << 2) /* 4   - pointerenter/pointerleave */
#define NS_MASON_LINUX_EVENT_WHEEL        (1u << 3) /* 8   - wheel */
#define NS_MASON_LINUX_EVENT_CONTEXTMENU  (1u << 4) /* 16  - contextmenu */
#define NS_MASON_LINUX_EVENT_SCROLL       (1u << 5) /* 32  - scroll */
#define NS_MASON_LINUX_EVENT_INPUT        (1u << 6) /* 64  - textChange/returnPress */
#define NS_MASON_LINUX_EVENT_FOCUS        (1u << 7) /* 128 - focus/blur */
#define NS_MASON_LINUX_EVENT_LAYOUT       (1u << 8) /* 256 - layoutChanged */
#define NS_MASON_LINUX_EVENT_POINTER_MOVE (1u << 9) /* 512 - pointermove */

typedef struct NsMasonLinuxEngine NsMasonLinuxEngine;

typedef struct NsMasonLinuxRect {
  float x;
  float y;
  float width;
  float height;
} NsMasonLinuxRect;

typedef void (*NsMasonLinuxEventCb)(
  uint32_t node_id,
  const char *event_type,
  const char *payload_json,
  void *user_data
);

/* Lifecycle */
NS_MASON_LINUX_API NsMasonLinuxEngine *ns_mason_linux_create(void);
NS_MASON_LINUX_API void ns_mason_linux_destroy(NsMasonLinuxEngine *engine);

/* Node / Widget Creation & Adoption */
NS_MASON_LINUX_API uint32_t ns_mason_linux_create_node(NsMasonLinuxEngine *engine, uint32_t opcode);
NS_MASON_LINUX_API uint32_t ns_mason_linux_adopt_widget(NsMasonLinuxEngine *engine, void *gtk_widget);
NS_MASON_LINUX_API void ns_mason_linux_destroy_node(NsMasonLinuxEngine *engine, uint32_t node_id);
NS_MASON_LINUX_API void *ns_mason_linux_get_widget(NsMasonLinuxEngine *engine, uint32_t node_id);

/* Tree Hierarchy */
NS_MASON_LINUX_API void ns_mason_linux_append_child(NsMasonLinuxEngine *engine, uint32_t parent_id, uint32_t child_id);
NS_MASON_LINUX_API void ns_mason_linux_insert_child(NsMasonLinuxEngine *engine, uint32_t parent_id, uint32_t child_id, int32_t index);
NS_MASON_LINUX_API void ns_mason_linux_remove_child(NsMasonLinuxEngine *engine, uint32_t parent_id, uint32_t child_id);
NS_MASON_LINUX_API void ns_mason_linux_set_root(NsMasonLinuxEngine *engine, uint32_t node_id);

/* Layout & CSS Styling */
NS_MASON_LINUX_API void ns_mason_linux_mark_dirty(NsMasonLinuxEngine *engine, uint32_t node_id);
NS_MASON_LINUX_API void ns_mason_linux_layout_root(NsMasonLinuxEngine *engine, uint32_t root_id, float width, float height);
NS_MASON_LINUX_API void ns_mason_linux_apply_css_block(NsMasonLinuxEngine *engine, uint32_t node_id, const char *css_block);
NS_MASON_LINUX_API void ns_mason_linux_set_opacity(NsMasonLinuxEngine *engine, uint32_t node_id, float opacity);
NS_MASON_LINUX_API void ns_mason_linux_set_clip(NsMasonLinuxEngine *engine, uint32_t node_id, int32_t clip);
NS_MASON_LINUX_API void ns_mason_linux_set_transform(NsMasonLinuxEngine *engine, uint32_t node_id, float tx, float ty, float sx, float sy, float rot_deg);

/* Text & Typography */
NS_MASON_LINUX_API void ns_mason_linux_set_text(NsMasonLinuxEngine *engine, uint32_t node_id, const char *text);
NS_MASON_LINUX_API void ns_mason_linux_set_font_family(NsMasonLinuxEngine *engine, uint32_t node_id, const char *font_family);
NS_MASON_LINUX_API int32_t ns_mason_linux_register_font_dir(const char *dir_path);

/* Image */
NS_MASON_LINUX_API void ns_mason_linux_set_image_src(NsMasonLinuxEngine *engine, uint32_t node_id, const char *src);
NS_MASON_LINUX_API void ns_mason_linux_set_image_stretch(NsMasonLinuxEngine *engine, uint32_t node_id, const char *stretch);

/* Scroll */
NS_MASON_LINUX_API void ns_mason_linux_set_scroll_options(NsMasonLinuxEngine *engine, uint32_t node_id, const char *orientation, int32_t show_indicator);
NS_MASON_LINUX_API void ns_mason_linux_scroll_to(NsMasonLinuxEngine *engine, uint32_t node_id, float x, float y, int32_t animated);
NS_MASON_LINUX_API void ns_mason_linux_get_scroll_offset(NsMasonLinuxEngine *engine, uint32_t node_id, float *out_x, float *out_y);

/* Input / TextArea & Focus */
NS_MASON_LINUX_API void ns_mason_linux_set_input_props(NsMasonLinuxEngine *engine, uint32_t node_id, const char *text, const char *hint, int32_t editable, int32_t secure, int32_t multiline, int32_t rows);
NS_MASON_LINUX_API void ns_mason_linux_set_input_text(NsMasonLinuxEngine *engine, uint32_t node_id, const char *text);
NS_MASON_LINUX_API void ns_mason_linux_set_input_hint(NsMasonLinuxEngine *engine, uint32_t node_id, const char *hint);
NS_MASON_LINUX_API void ns_mason_linux_focus_node(NsMasonLinuxEngine *engine, uint32_t node_id);
NS_MASON_LINUX_API void ns_mason_linux_blur_node(NsMasonLinuxEngine *engine, uint32_t node_id);

/* Geometry & Events */
NS_MASON_LINUX_API int32_t ns_mason_linux_get_rect(NsMasonLinuxEngine *engine, uint32_t node_id, NsMasonLinuxRect *out_rect);
NS_MASON_LINUX_API int32_t ns_mason_linux_set_pointer_capture(NsMasonLinuxEngine *engine, uint32_t node_id, int32_t pointer_id);
NS_MASON_LINUX_API void ns_mason_linux_release_pointer_capture(NsMasonLinuxEngine *engine, uint32_t node_id, int32_t pointer_id);
NS_MASON_LINUX_API void ns_mason_linux_set_event_callback(NsMasonLinuxEngine *engine, NsMasonLinuxEventCb cb, void *user_data);
NS_MASON_LINUX_API void ns_mason_linux_enable_events(NsMasonLinuxEngine *engine, uint32_t node_id, uint32_t event_mask);

#ifdef __cplusplus
}
#endif

#endif /* NS_MASON_V2_LINUX_H */
