/*
 * NativeScript Mason v2 Linux GTK4 Native Backend (`libns_mason_v2_gtk4.so`)
 *
 * 100% real GTK4 widgets (`GtkFixed`, `GtkLabel`, `GtkPicture`,
 * `GtkScrolledWindow`, `GtkEntry`, `GtkTextView`, `GtkButton`) driven by
 * our headless Rust `ns-mason-core` (`libns_mason_core.a`).
 *
 * Zero custom Cairo/Skia widget painting; zero `@triniwiz/nativescript-masonkit`.
 */

#include "ns_mason_v2_linux.h"
#include "ns_mason_v2.h"

extern int32_t ns_mason_apply_css_block_ex(
  ns_mason_engine_t *engine,
  uint32_t node_id,
  const char *css_utf8,
  size_t css_len
);

#include <fontconfig/fontconfig.h>
#include <gdk/gdk.h>
#include <gtk/gtk.h>
#include <pango/pango.h>
#include <pango/pangocairo.h>
#include <pango/pangofc-fontmap.h>

#include <ctype.h>
#include <math.h>
#include <stdbool.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

/* ============================================================================
 * Internal Data Structures
 * ============================================================================ */

static const char *kDefaultFontFamily = "Ubuntu Sans, Ubuntu, DejaVu Sans, Sans";
static uint32_t g_next_engine_tag = 1u;

typedef struct NsMasonNode {
  NsMasonLinuxEngine *engine;
  uint32_t id;
  uint32_t opcode;
  uint32_t parent_id;
  gboolean is_adopted;

  GtkWidget *widget;
  GtkWidget *container; /* GtkFixed receiving children (widget itself, Scroll inner GtkFixed, or lazy Button GtkFixed) */
  GtkCssProvider *css_provider;
  char css_class[48];
  GArray *children; /* element type: uint32_t */

  /* Layout frame (parent-relative as computed by ns-mason-core) */
  float x;
  float y;
  float width;
  float height;
  int req_w;
  int req_h;
  gboolean has_layout;

  /* Visual & CSS state */
  gboolean has_visual;
  ns_visual_style_t visual;
  gboolean css_dirty;
  gboolean css_clips;
  gboolean has_css_clips;
  gboolean has_css_width;
  gboolean has_css_height;

  gboolean has_explicit_opacity;
  float explicit_opacity;

  gboolean has_explicit_clip;
  gboolean explicit_clip;

  gboolean has_explicit_transform;
  float tf_tx;
  float tf_ty;
  float tf_sx;
  float tf_sy;
  float tf_rot;

  /* Text / Font state */
  char *text;
  char *hint;
  char *font_family;          /* explicit setter via ns_mason_linux_set_font_family */
  char *css_font_family;      /* parsed from apply_css_block */
  gboolean font_family_explicit_wins;

  /* Image state */
  char *image_src;
  float image_nat_w;
  float image_nat_h;

  /* Scroll state */
  int scroll_orientation; /* 0 = vertical, 1 = horizontal, 2 = both */
  gboolean scroll_show_indicator;
  int scroll_content_w;
  int scroll_content_h;
  gboolean children_reordered_by_z;

  /* Input / TextArea state */
  gboolean input_editable;
  gboolean input_secure;
  gboolean input_multiline;
  int input_rows;

  /* Event controllers & guards */
  uint32_t event_mask;
  gboolean suppress_signals;
  gboolean pointer_pressed;
  GtkGesture *click_gesture;
  GtkEventController *motion_ctrl;
  gboolean motion_move_connected;
  GtkEventController *scroll_ctrl;
  GtkEventController *focus_ctrl;
  gboolean button_clicked_connected;
  gboolean input_signals_connected;
  gboolean scroll_signals_connected;
} NsMasonNode;

struct NsMasonLinuxEngine {
  ns_mason_engine_t *core;
  GHashTable *nodes;            /* GUINT_TO_POINTER(id) -> NsMasonNode* */
  GHashTable *pointer_captures; /* GINT_TO_POINTER(pointer_id) -> GUINT_TO_POINTER(node_id) */
  uint32_t engine_tag;
  uint32_t next_node_id;
  uint32_t root_id;
  guint root_tick_id;
  float last_root_w;
  float last_root_h;

  GdkDisplay *display;
  gboolean gtk_ready;
  gboolean destroying;

  NsMasonLinuxEventCb event_cb;
  void *event_user_data;

  ns_layout_rect_t *rect_buf;
  uint32_t rect_cap;
  uint32_t *zorder_buf;
  uint32_t zorder_cap;
};

/* Forward declarations */
static void rebuild_node_css(NsMasonNode *node);
static void apply_label_pango_and_text(NsMasonNode *node);
static void sync_scroll_adjustments(NsMasonNode *node);
static ns_measure_size_t mason_measure_cb(
  void *user_ctx,
  uint32_t node_id,
  float known_width,
  float known_height,
  float available_width,
  float available_height
);

/* ============================================================================
 * Small Utility Helpers
 * ============================================================================ */

static float clamp_f(float v, float lo, float hi) {
  if (v < lo) return lo;
  if (v > hi) return hi;
  return v;
}

static NsMasonNode *find_node(NsMasonLinuxEngine *engine, uint32_t node_id) {
  if (!engine || node_id == 0u || !engine->nodes) return NULL;
  return (NsMasonNode *)g_hash_table_lookup(engine->nodes, GUINT_TO_POINTER(node_id));
}

static void append_rgba_css(GString *out, uint32_t rgba) {
  unsigned r = (rgba >> 24) & 0xffu;
  unsigned g = (rgba >> 16) & 0xffu;
  unsigned b = (rgba >> 8) & 0xffu;
  unsigned a = rgba & 0xffu;
  g_string_append_printf(out, "rgba(%u,%u,%u,%.4f)", r, g, b, (double)a / 255.0);
}

static const char *border_style_name(uint8_t s) {
  switch (s) {
    case NS_MASON_BORDER_SOLID:  return "solid";
    case NS_MASON_BORDER_DASHED: return "dashed";
    case NS_MASON_BORDER_DOTTED: return "dotted";
    case NS_MASON_BORDER_DOUBLE: return "double";
    case NS_MASON_BORDER_GROOVE: return "groove";
    case NS_MASON_BORDER_RIDGE:  return "ridge";
    case NS_MASON_BORDER_INSET:  return "inset";
    case NS_MASON_BORDER_OUTSET: return "outset";
    default:                     return "none";
  }
}

static const char *cursor_name_from_enum(uint8_t c) {
  switch (c) {
    case NS_MASON_CURSOR_DEFAULT:     return "default";
    case NS_MASON_CURSOR_POINTER:     return "pointer";
    case NS_MASON_CURSOR_TEXT:        return "text";
    case NS_MASON_CURSOR_MOVE:        return "move";
    case NS_MASON_CURSOR_NOT_ALLOWED: return "not-allowed";
    case NS_MASON_CURSOR_GRAB:        return "grab";
    case NS_MASON_CURSOR_GRABBING:    return "grabbing";
    case NS_MASON_CURSOR_CROSSHAIR:   return "crosshair";
    case NS_MASON_CURSOR_WAIT:        return "wait";
    case NS_MASON_CURSOR_HELP:        return "help";
    case NS_MASON_CURSOR_EW_RESIZE:   return "ew-resize";
    case NS_MASON_CURSOR_NS_RESIZE:   return "ns-resize";
    case NS_MASON_CURSOR_NESW_RESIZE: return "nesw-resize";
    case NS_MASON_CURSOR_NWSE_RESIZE: return "nwse-resize";
    case NS_MASON_CURSOR_ZOOM_IN:     return "zoom-in";
    case NS_MASON_CURSOR_ZOOM_OUT:    return "zoom-out";
    case NS_MASON_CURSOR_NONE:        return "none";
    default:                          return NULL;
  }
}

static void load_css_provider_str(GtkCssProvider *provider, const char *css, gsize len) {
  if (!provider || !css) return;
#if GTK_CHECK_VERSION(4, 12, 0)
  (void)len;
  gtk_css_provider_load_from_string(provider, css);
#else
  gtk_css_provider_load_from_data(provider, css, (gssize)len);
#endif
}

static void unparent_widget_safe(GtkWidget *w) {
  if (!w) return;
  GtkWidget *parent = gtk_widget_get_parent(w);
  if (!parent) return;
  if (GTK_IS_FIXED(parent)) {
    gtk_fixed_remove(GTK_FIXED(parent), w);
  } else if (GTK_IS_BUTTON(parent)) {
    gtk_button_set_child(GTK_BUTTON(parent), NULL);
  } else if (GTK_IS_SCROLLED_WINDOW(parent)) {
    gtk_scrolled_window_set_child(GTK_SCROLLED_WINDOW(parent), NULL);
  } else {
    gtk_widget_unparent(w);
  }
}

static void append_json_escaped(GString *out, const char *s) {
  if (!s) return;
  for (const unsigned char *p = (const unsigned char *)s; *p != '\0'; ++p) {
    unsigned char ch = *p;
    switch (ch) {
      case '"':  g_string_append(out, "\\\""); break;
      case '\\': g_string_append(out, "\\\\"); break;
      case '\b': g_string_append(out, "\\b"); break;
      case '\f': g_string_append(out, "\\f"); break;
      case '\n': g_string_append(out, "\\n"); break;
      case '\r': g_string_append(out, "\\r"); break;
      case '\t': g_string_append(out, "\\t"); break;
      default:
        if (ch < 0x20u) {
          g_string_append_printf(out, "\\u%04x", (unsigned)ch);
        } else {
          g_string_append_c(out, (char)ch);
        }
        break;
    }
  }
}

static void emit_event(NsMasonLinuxEngine *engine, uint32_t node_id, const char *event_type, const char *payload_json) {
  if (!engine || engine->destroying || !engine->event_cb || !event_type) return;
  engine->event_cb(node_id, event_type, payload_json ? payload_json : "{}", engine->event_user_data);
}

static int map_gdk_button_to_w3c(guint gdk_button) {
  /* GDK: 1=left, 2=middle, 3=right -> W3C: 0=left, 1=middle, 2=right */
  if (gdk_button == GDK_BUTTON_PRIMARY) return 0;
  if (gdk_button == GDK_BUTTON_MIDDLE) return 1;
  if (gdk_button == GDK_BUTTON_SECONDARY) return 2;
  return gdk_button > 0u ? (int)(gdk_button - 1u) : 0;
}

static int map_gdk_state_to_buttons(GdkModifierType state) {
  int mask = 0;
  if (state & GDK_BUTTON1_MASK) mask |= 1;
  if (state & GDK_BUTTON3_MASK) mask |= 2;
  if (state & GDK_BUTTON2_MASK) mask |= 4;
  return mask;
}

static void compute_client_coords(NsMasonNode *node, double local_x, double local_y, double *out_cx, double *out_cy) {
  if (!node || !node->engine) {
    *out_cx = local_x;
    *out_cy = local_y;
    return;
  }
  NsMasonNode *root = find_node(node->engine, node->engine->root_id);
  if (root && root->widget && node->widget &&
      gtk_widget_get_root(node->widget) == gtk_widget_get_root(root->widget) &&
      gtk_widget_get_root(node->widget) != NULL) {
    graphene_point_t src = GRAPHENE_POINT_INIT((float)local_x, (float)local_y);
    graphene_point_t dst = GRAPHENE_POINT_INIT(0.0f, 0.0f);
    if (gtk_widget_compute_point(node->widget, root->widget, &src, &dst)) {
      *out_cx = (double)dst.x;
      *out_cy = (double)dst.y;
      return;
    }
  }
  /* Fallback: accumulate layout coords up ancestor chain */
  NsMasonLinuxRect rc = {0.0f, 0.0f, 0.0f, 0.0f};
  if (ns_mason_linux_get_rect(node->engine, node->id, &rc) > 0) {
    *out_cx = (double)rc.x + local_x;
    *out_cy = (double)rc.y + local_y;
  } else {
    *out_cx = local_x;
    *out_cy = local_y;
  }
}

static void emit_pointer_payload(
  NsMasonNode *node,
  const char *event_type,
  int pointer_id,
  double offset_x,
  double offset_y,
  int button,
  int buttons,
  double delta_x,
  double delta_y,
  GdkModifierType mods
) {
  if (!node || !node->engine || !node->engine->event_cb) return;
  double client_x = offset_x;
  double client_y = offset_y;
  compute_client_coords(node, offset_x, offset_y, &client_x, &client_y);

  const char *ctrl = (mods & GDK_CONTROL_MASK) ? "true" : "false";
  const char *shift = (mods & GDK_SHIFT_MASK) ? "true" : "false";
  const char *alt = (mods & GDK_ALT_MASK) ? "true" : "false";
  const char *meta = (mods & (GDK_META_MASK | GDK_SUPER_MASK)) ? "true" : "false";

  char buf[384];
  g_snprintf(
    buf, sizeof(buf),
    "{\"pointerId\":%d,\"clientX\":%.2f,\"clientY\":%.2f,"
    "\"offsetX\":%.2f,\"offsetY\":%.2f,"
    "\"button\":%d,\"buttons\":%d,"
    "\"deltaX\":%.2f,\"deltaY\":%.2f,"
    "\"ctrlKey\":%s,\"shiftKey\":%s,\"altKey\":%s,\"metaKey\":%s}",
    pointer_id, client_x, client_y,
    offset_x, offset_y,
    button, buttons,
    delta_x, delta_y,
    ctrl, shift, alt, meta
  );
  emit_event(node->engine, node->id, event_type, buf);
}

/* ============================================================================
 * Base64 Data URI Decoding (for GtkPicture data: URLs)
 * ============================================================================ */

static gboolean decode_base64_data_uri(const char *uri, uint8_t **out_data, size_t *out_len) {
  const char *comma = strchr(uri, ',');
  if (!comma || comma[1] == '\0') return FALSE;
  gsize decoded_len = 0;
  guchar *decoded = g_base64_decode(comma + 1, &decoded_len);
  if (!decoded || decoded_len == 0) {
    g_free(decoded);
    return FALSE;
  }
  *out_data = (uint8_t *)decoded;
  *out_len = (size_t)decoded_len;
  return TRUE;
}

/* ============================================================================
 * Lightweight CSS Block Side-Scanner (font-family & overflow)
 *
 * `ns_mason_apply_css_block` parses all layout + visual properties into Rust
 * Taffy + `NsVisualStyle`. Because `NsVisualStyle` is fixed-size `#[repr(C)]`,
 * `font-family` (heap string) and `overflow` (Taffy layout field) are extracted
 * here so GTK4 `GtkLabel` / `GtkCssProvider` / `gtk_widget_set_overflow` stay
 * 100% faithful to W3C CSS blocks.
 * ============================================================================ */

static const char *skip_ws_and_comments(const char *p) {
  while (*p != '\0') {
    while (*p != '\0' && isspace((unsigned char)*p)) ++p;
    if (p[0] == '/' && p[1] == '*') {
      p += 2;
      while (*p != '\0' && !(p[0] == '*' && p[1] == '/')) ++p;
      if (p[0] == '*' && p[1] == '/') p += 2;
    } else {
      break;
    }
  }
  return p;
}

static void trim_span(const char **start, const char **end) {
  while (*start < *end && isspace((unsigned char)**start)) ++(*start);
  while (*end > *start && isspace((unsigned char)*(*end - 1))) --(*end);
}

static void strip_important(const char *start, const char **end) {
  const char *e = *end;
  trim_span(&start, &e);
  if ((size_t)(e - start) >= 10u && g_ascii_strncasecmp(e - 10, "!important", 10) == 0) {
    e -= 10;
    trim_span(&start, &e);
    *end = e;
  }
}

static gboolean span_ieq(const char *s, const char *e, const char *lit) {
  size_t len = strlen(lit);
  if ((size_t)(e - s) != len) return FALSE;
  return g_ascii_strncasecmp(s, lit, len) == 0;
}

static gboolean value_triggers_clip(const char *vs, const char *ve) {
  return span_ieq(vs, ve, "hidden") || span_ieq(vs, ve, "clip") ||
         span_ieq(vs, ve, "scroll") || span_ieq(vs, ve, "auto");
}

/* ============================================================================
 * Bundled Fontconfig Loader & Multi-Family CSS/Pango Font Resolution
 * ============================================================================ */

typedef struct NsBundledFontEntry {
  char *path;
  char *stem_key;
  char *fc_family;
  char *fc_specific_family;
  char *fc_family_key;
  int css_weight;
  gboolean is_italic;
} NsBundledFontEntry;

static GMutex g_font_mutex;
static GPtrArray *g_bundled_fonts = NULL;    /* NsBundledFontEntry* */
static GHashTable *g_registered_paths = NULL; /* canonical path -> GINT_TO_POINTER(1) */
static gboolean g_default_fonts_scanned = FALSE;
static char *g_cached_exe_dir = NULL;

static const char *get_executable_dir(void) {
  if (g_cached_exe_dir != NULL) {
    return g_cached_exe_dir;
  }
  char *exe_path = g_file_read_link("/proc/self/exe", NULL);
  if (exe_path && exe_path[0] != '\0') {
    g_cached_exe_dir = g_path_get_dirname(exe_path);
    g_free(exe_path);
  } else {
    g_free(exe_path);
    g_cached_exe_dir = g_get_current_dir();
  }
  return g_cached_exe_dir;
}

static char *normalize_font_key(const char *name) {
  if (!name) return g_strdup("");
  size_t len = strlen(name);
  GString *out = g_string_sized_new(len);
  for (size_t i = 0; i < len; ++i) {
    unsigned char ch = (unsigned char)name[i];
    if (isalnum(ch)) {
      g_string_append_c(out, (char)tolower(ch));
    }
  }
  return g_string_free(out, FALSE);
}

static int map_fc_weight_to_css(int fc_weight, const char *stem_key) {
  int css_w = 400;
  if (fc_weight > 0) {
    int ot = FcWeightToOpenType(fc_weight);
    if (ot >= 100 && ot <= 950) {
      css_w = ot;
    } else if (fc_weight <= FC_WEIGHT_THIN) {
      css_w = 100;
    } else if (fc_weight <= FC_WEIGHT_EXTRALIGHT) {
      css_w = 200;
    } else if (fc_weight <= FC_WEIGHT_LIGHT) {
      css_w = 300;
    } else if (fc_weight <= FC_WEIGHT_REGULAR) {
      css_w = 400;
    } else if (fc_weight <= FC_WEIGHT_MEDIUM) {
      css_w = 500;
    } else if (fc_weight <= FC_WEIGHT_SEMIBOLD) {
      css_w = 600;
    } else if (fc_weight <= FC_WEIGHT_BOLD) {
      css_w = 700;
    } else if (fc_weight <= FC_WEIGHT_EXTRABOLD) {
      css_w = 800;
    } else {
      css_w = 900;
    }
  }
  if (stem_key && css_w == 400) {
    if (strstr(stem_key, "900") != NULL || strstr(stem_key, "solid") != NULL ||
        strstr(stem_key, "black") != NULL || strstr(stem_key, "heavy") != NULL) {
      css_w = 900;
    } else if (strstr(stem_key, "700") != NULL || strstr(stem_key, "bold") != NULL) {
      css_w = 700;
    } else if (strstr(stem_key, "300") != NULL || strstr(stem_key, "light") != NULL) {
      css_w = 300;
    }
  }
  return css_w;
}

static gboolean has_font_extension(const char *filename) {
  if (!filename) return FALSE;
  const char *dot = strrchr(filename, '.');
  if (!dot) return FALSE;
  return g_ascii_strcasecmp(dot, ".ttf") == 0 || g_ascii_strcasecmp(dot, ".otf") == 0;
}

static gboolean register_font_file_locked(const char *file_path) {
  if (!file_path || !g_file_test(file_path, G_FILE_TEST_IS_REGULAR)) return FALSE;

  char *canon = g_canonicalize_filename(file_path, NULL);
  if (!canon) return FALSE;

  if (!g_bundled_fonts) {
    g_bundled_fonts = g_ptr_array_new();
  }
  if (!g_registered_paths) {
    g_registered_paths = g_hash_table_new_full(g_str_hash, g_str_equal, g_free, NULL);
  }
  if (g_hash_table_contains(g_registered_paths, canon)) {
    g_free(canon);
    return FALSE;
  }

  FcInit();
  if (!FcConfigAppFontAddFile(NULL, (const FcChar8 *)canon)) {
    g_free(canon);
    return FALSE;
  }

  g_hash_table_insert(g_registered_paths, g_strdup(canon), GINT_TO_POINTER(1));

  char *base = g_path_get_basename(canon);
  char *dot = strrchr(base, '.');
  if (dot) *dot = '\0';
  char *stem_key = normalize_font_key(base);

  FcFontSet *fset = FcFontSetCreate();
  if (fset) {
    FcFreeTypeQueryAll((const FcChar8 *)canon, (unsigned int)-1, NULL, NULL, fset);
  }

  if (fset && fset->nfont > 0) {
    for (int i = 0; i < fset->nfont; ++i) {
      FcPattern *pat = fset->fonts[i];
      FcChar8 *fam0 = NULL;
      FcChar8 *fam_last = NULL;
      if (FcPatternGetString(pat, FC_FAMILY, 0, &fam0) != FcResultMatch || !fam0) {
        continue;
      }
      fam_last = fam0;
      for (int idx = 1; idx < 8; ++idx) {
        FcChar8 *fnext = NULL;
        if (FcPatternGetString(pat, FC_FAMILY, idx, &fnext) == FcResultMatch && fnext) {
          fam_last = fnext;
        } else {
          break;
        }
      }
      int fc_weight = FC_WEIGHT_REGULAR;
      int fc_slant = FC_SLANT_ROMAN;
      FcPatternGetInteger(pat, FC_WEIGHT, 0, &fc_weight);
      FcPatternGetInteger(pat, FC_SLANT, 0, &fc_slant);

      NsBundledFontEntry *entry = g_new0(NsBundledFontEntry, 1);
      entry->path = g_strdup(canon);
      entry->stem_key = g_strdup(stem_key);
      entry->fc_family = g_strdup((const char *)fam0);
      entry->fc_specific_family = (fam_last != fam0) ? g_strdup((const char *)fam_last) : NULL;
      entry->fc_family_key = normalize_font_key((const char *)fam0);
      entry->css_weight = map_fc_weight_to_css(fc_weight, stem_key);
      entry->is_italic = (fc_slant >= FC_SLANT_ITALIC);
      g_ptr_array_add(g_bundled_fonts, entry);
    }
  } else {
    NsBundledFontEntry *entry = g_new0(NsBundledFontEntry, 1);
    entry->path = g_strdup(canon);
    entry->stem_key = g_strdup(stem_key);
    entry->fc_family = g_strdup(base);
    entry->fc_family_key = normalize_font_key(base);
    entry->css_weight = map_fc_weight_to_css(FC_WEIGHT_REGULAR, stem_key);
    entry->is_italic = (strstr(stem_key, "italic") != NULL);
    g_ptr_array_add(g_bundled_fonts, entry);
  }

  if (fset) FcFontSetDestroy(fset);
  g_free(stem_key);
  g_free(base);
  g_free(canon);
  return TRUE;
}

static int32_t register_font_dir_locked(const char *dir_path) {
  if (!dir_path || dir_path[0] == '\0' || !g_file_test(dir_path, G_FILE_TEST_IS_DIR)) {
    return 0;
  }
  GDir *dir = g_dir_open(dir_path, 0, NULL);
  if (!dir) return 0;

  int32_t added = 0;
  const char *name = NULL;
  while ((name = g_dir_read_name(dir)) != NULL) {
    if (!has_font_extension(name)) continue;
    char *full = g_build_filename(dir_path, name, NULL);
    if (register_font_file_locked(full)) {
      added++;
    }
    g_free(full);
  }
  g_dir_close(dir);
  return added;
}

static void notify_pango_fonts_changed(void) {
  PangoFontMap *fm = pango_cairo_font_map_get_default();
  if (fm && PANGO_IS_FC_FONT_MAP(fm)) {
    pango_fc_font_map_config_changed(PANGO_FC_FONT_MAP(fm));
  }
}

static void ensure_bundled_fonts_loaded(void) {
  g_mutex_lock(&g_font_mutex);
  if (g_default_fonts_scanned) {
    g_mutex_unlock(&g_font_mutex);
    return;
  }
  g_default_fonts_scanned = TRUE;

  int32_t total_added = 0;

  /* 1. Explicit NS_MASON_FONT_DIR env override (supports ':'-separated paths) */
  const char *env_dirs = g_getenv("NS_MASON_FONT_DIR");
  if (env_dirs && env_dirs[0] != '\0') {
    char **parts = g_strsplit(env_dirs, ":", -1);
    for (int i = 0; parts && parts[i] != NULL; ++i) {
      if (parts[i][0] != '\0') {
        total_added += register_font_dir_locked(parts[i]);
      }
    }
    g_strfreev(parts);
  }

  /* 2. Executable directory candidates */
  const char *exe_dir = get_executable_dir();
  static const char *kSubdirs[] = { "app/fonts", "fonts", "assets/fonts", "src/fonts" };
  if (exe_dir && exe_dir[0] != '\0') {
    for (size_t i = 0; i < G_N_ELEMENTS(kSubdirs); ++i) {
      char *cand = g_build_filename(exe_dir, kSubdirs[i], NULL);
      total_added += register_font_dir_locked(cand);
      g_free(cand);
    }
  }

  /* 3. Current working directory candidates (if distinct from exe_dir) */
  char *cwd = g_get_current_dir();
  if (cwd && (!exe_dir || strcmp(cwd, exe_dir) != 0)) {
    for (size_t i = 0; i < G_N_ELEMENTS(kSubdirs); ++i) {
      char *cand = g_build_filename(cwd, kSubdirs[i], NULL);
      total_added += register_font_dir_locked(cand);
      g_free(cand);
    }
  }
  g_free(cwd);

  g_mutex_unlock(&g_font_mutex);

  if (total_added > 0) {
    notify_pango_fonts_changed();
  }
}

NS_MASON_LINUX_API int32_t ns_mason_linux_register_font_dir(const char *dir_path) {
  if (!dir_path || dir_path[0] == '\0') return -1;
  g_mutex_lock(&g_font_mutex);
  int32_t added = register_font_dir_locked(dir_path);
  g_mutex_unlock(&g_font_mutex);
  if (added > 0) {
    notify_pango_fonts_changed();
  }
  return added;
}

static gboolean is_css_generic_family(const char *name) {
  if (!name) return FALSE;
  return g_ascii_strcasecmp(name, "sans-serif") == 0 ||
         g_ascii_strcasecmp(name, "serif") == 0 ||
         g_ascii_strcasecmp(name, "monospace") == 0 ||
         g_ascii_strcasecmp(name, "cursive") == 0 ||
         g_ascii_strcasecmp(name, "fantasy") == 0 ||
         g_ascii_strcasecmp(name, "system-ui") == 0 ||
         g_ascii_strcasecmp(name, "ui-sans-serif") == 0 ||
         g_ascii_strcasecmp(name, "ui-serif") == 0 ||
         g_ascii_strcasecmp(name, "ui-monospace") == 0 ||
         g_ascii_strcasecmp(name, "sans") == 0;
}

static gboolean str_array_contains_icase(GPtrArray *arr, const char *s) {
  if (!arr || !s) return FALSE;
  for (guint i = 0; i < arr->len; ++i) {
    const char *existing = (const char *)g_ptr_array_index(arr, i);
    if (existing && g_ascii_strcasecmp(existing, s) == 0) return TRUE;
  }
  return FALSE;
}

static void add_unique_family(GPtrArray *out, const char *name) {
  if (!out || !name || name[0] == '\0') return;
  if (!str_array_contains_icase(out, name)) {
    g_ptr_array_add(out, g_strdup(name));
  }
}

static const NsBundledFontEntry *find_bundled_by_stem_locked(const char *key) {
  if (!g_bundled_fonts || !key || key[0] == '\0') return NULL;
  for (guint i = 0; i < g_bundled_fonts->len; ++i) {
    const NsBundledFontEntry *e = (const NsBundledFontEntry *)g_ptr_array_index(g_bundled_fonts, i);
    if (e && e->stem_key && strcmp(e->stem_key, key) == 0) {
      return e;
    }
  }
  return NULL;
}

static const NsBundledFontEntry *find_bundled_by_family_locked(const char *key, int target_weight, gboolean target_italic) {
  if (!g_bundled_fonts || !key || key[0] == '\0') return NULL;
  const NsBundledFontEntry *best = NULL;
  int best_score = 1000000;
  for (guint i = 0; i < g_bundled_fonts->len; ++i) {
    const NsBundledFontEntry *e = (const NsBundledFontEntry *)g_ptr_array_index(g_bundled_fonts, i);
    if (!e || !e->fc_family_key) continue;
    gboolean match = (strcmp(e->fc_family_key, key) == 0);
    if (!match && e->fc_specific_family) {
      char *spec_key = normalize_font_key(e->fc_specific_family);
      match = (strcmp(spec_key, key) == 0);
      g_free(spec_key);
    }
    if (!match) continue;
    int score = abs(e->css_weight - target_weight) + (e->is_italic != target_italic ? 500 : 0);
    if (score < best_score) {
      best_score = score;
      best = e;
    }
  }
  return best;
}

static void resolve_single_family_token(
  const char *token,
  int css_weight,
  gboolean is_italic,
  GPtrArray *resolved
) {
  if (!token || token[0] == '\0') return;
  if (is_css_generic_family(token)) {
    add_unique_family(resolved, token);
    return;
  }

  char *key = normalize_font_key(token);
  g_mutex_lock(&g_font_mutex);

  /* 1. Direct filename stem match (e.g. "fa-solid-900", "la-solid-900", "OpenSans-Bold") */
  const NsBundledFontEntry *by_stem = find_bundled_by_stem_locked(key);
  if (by_stem) {
    if (by_stem->fc_specific_family && by_stem->fc_specific_family[0] != '\0') {
      add_unique_family(resolved, by_stem->fc_specific_family);
    }
    if (by_stem->fc_family && by_stem->fc_family[0] != '\0') {
      add_unique_family(resolved, by_stem->fc_family);
    }
    g_mutex_unlock(&g_font_mutex);
    g_free(key);
    return;
  }

  /* 2. Direct Fontconfig family name match */
  const NsBundledFontEntry *by_fam = find_bundled_by_family_locked(key, css_weight, is_italic);
  if (by_fam && by_fam->fc_family && by_fam->fc_family[0] != '\0') {
    add_unique_family(resolved, by_fam->fc_family);
    g_mutex_unlock(&g_font_mutex);
    g_free(key);
    return;
  }

  /* 3. Standard Line Awesome aliases (Line Awesome TTFs store stem as internal FC_FAMILY) */
  if (strcmp(key, "lineawesomefree") == 0) {
    const NsBundledFontEntry *la = (css_weight >= 700)
      ? find_bundled_by_stem_locked("lasolid900")
      : find_bundled_by_stem_locked("laregular400");
    if (!la) la = find_bundled_by_stem_locked("lasolid900");
    if (!la) la = find_bundled_by_stem_locked("laregular400");
    if (la && la->fc_family) {
      add_unique_family(resolved, la->fc_family);
    }
  } else if (strcmp(key, "lineawesomebrands") == 0) {
    const NsBundledFontEntry *lab = find_bundled_by_stem_locked("labrands400");
    if (lab && lab->fc_family) {
      add_unique_family(resolved, lab->fc_family);
    }
  }

  g_mutex_unlock(&g_font_mutex);
  g_free(key);

  /* Preserve original unquoted family name as fallback for system/Fontconfig resolution */
  add_unique_family(resolved, token);
}

static char *unquote_font_token(const char *start, const char *end) {
  while (start < end && isspace((unsigned char)*start)) ++start;
  while (end > start && isspace((unsigned char)*(end - 1))) --end;
  if (start >= end) return NULL;

  char q = '\0';
  if ((end - start) >= 2 &&
      ((start[0] == '\'' && end[-1] == '\'') || (start[0] == '"' && end[-1] == '"'))) {
    q = start[0];
    start++;
    end--;
  }

  GString *out = g_string_sized_new((gsize)(end - start));
  for (const char *p = start; p < end; ++p) {
    if (*p == '\\' && (p + 1) < end && (p[1] == '\'' || p[1] == '"' || p[1] == '\\')) {
      ++p;
    } else if (q == '\0' && (*p == '\'' || *p == '"')) {
      /* Strip stray unmatched quotes if any */
      continue;
    }
    g_string_append_c(out, *p);
  }

  const char *ts = out->str;
  const char *te = out->str + out->len;
  while (ts < te && isspace((unsigned char)*ts)) ++ts;
  while (te > ts && isspace((unsigned char)*(te - 1))) --te;
  char *result = (te > ts) ? g_strndup(ts, (gsize)(te - ts)) : NULL;
  g_string_free(out, TRUE);
  return result;
}

static void resolve_font_family_lists(
  const char *raw_css_list,
  int css_weight,
  gboolean is_italic,
  char **out_pango_csv,
  char **out_gtk_css
) {
  if (out_pango_csv) *out_pango_csv = NULL;
  if (out_gtk_css) *out_gtk_css = NULL;
  if (!raw_css_list || raw_css_list[0] == '\0') return;

  GPtrArray *resolved = g_ptr_array_new_with_free_func(g_free);

  const char *p = raw_css_list;
  while (*p != '\0') {
    const char *tok_start = p;
    char quote = '\0';
    while (*p != '\0') {
      char ch = *p;
      if (quote != '\0') {
        if (ch == quote && (p == tok_start || p[-1] != '\\')) quote = '\0';
      } else if (ch == '\'' || ch == '"') {
        quote = ch;
      } else if (ch == ',') {
        break;
      }
      ++p;
    }
    const char *tok_end = p;
    if (*p == ',') ++p;

    char *clean = unquote_font_token(tok_start, tok_end);
    if (clean && clean[0] != '\0') {
      resolve_single_family_token(clean, css_weight, is_italic, resolved);
    }
    g_free(clean);
  }

  if (resolved->len == 0u) {
    g_ptr_array_free(resolved, TRUE);
    return;
  }

  gboolean has_generic = FALSE;
  for (guint i = 0; i < resolved->len; ++i) {
    if (is_css_generic_family((const char *)g_ptr_array_index(resolved, i))) {
      has_generic = TRUE;
      break;
    }
  }

  if (out_pango_csv) {
    GString *ps = g_string_sized_new(64);
    for (guint i = 0; i < resolved->len; ++i) {
      if (i > 0u) g_string_append(ps, ", ");
      g_string_append(ps, (const char *)g_ptr_array_index(resolved, i));
    }
    *out_pango_csv = g_string_free(ps, FALSE);
  }

  if (out_gtk_css) {
    GString *cs = g_string_sized_new(64);
    for (guint i = 0; i < resolved->len; ++i) {
      const char *fam = (const char *)g_ptr_array_index(resolved, i);
      if (i > 0u) g_string_append(cs, ", ");
      if (is_css_generic_family(fam)) {
        g_string_append(cs, fam);
      } else {
        g_string_append_c(cs, '"');
        for (const char *c = fam; *c != '\0'; ++c) {
          if (*c == '"' || *c == '\\') g_string_append_c(cs, '\\');
          g_string_append_c(cs, *c);
        }
        g_string_append_c(cs, '"');
      }
    }
    if (!has_generic) {
      g_string_append(cs, ", sans-serif");
    }
    *out_gtk_css = g_string_free(cs, FALSE);
  }

  g_ptr_array_free(resolved, TRUE);
}

static const char *get_effective_font_family(const NsMasonNode *node) {
  if (!node) return NULL;
  if (node->font_family_explicit_wins && node->font_family && node->font_family[0] != '\0') {
    return node->font_family;
  }
  if (node->css_font_family && node->css_font_family[0] != '\0') {
    return node->css_font_family;
  }
  if (node->font_family && node->font_family[0] != '\0') {
    return node->font_family;
  }
  return NULL;
}

static void scan_css_block_extras(NsMasonNode *node, const char *css_block) {
  if (!node || !css_block) return;

  /* Reset per-CSS-block tracked fields so removing a CSS property clears it cleanly */
  node->has_css_clips = FALSE;
  node->css_clips = FALSE;
  node->has_css_width = FALSE;
  node->has_css_height = FALSE;
  g_free(node->css_font_family);
  node->css_font_family = NULL;
  node->css_dirty = TRUE;

  const char *p = css_block;
  while (*p != '\0') {
    p = skip_ws_and_comments(p);
    if (*p == '\0') break;
    const char *decl_start = p;
    int depth = 0;
    char quote = '\0';
    while (*p != '\0') {
      char ch = *p;
      if (quote != '\0') {
        if (ch == quote && (p == decl_start || p[-1] != '\\')) quote = '\0';
      } else if (ch == '"' || ch == '\'') {
        quote = ch;
      } else if (ch == '(') {
        depth++;
      } else if (ch == ')') {
        if (depth > 0) depth--;
      } else if (ch == ';' && depth == 0) {
        break;
      }
      ++p;
    }
    const char *decl_end = p;
    if (*p == ';') ++p;

    const char *colon = NULL;
    for (const char *c = decl_start; c < decl_end; ++c) {
      if (*c == ':') { colon = c; break; }
    }
    if (!colon) continue;

    const char *ks = decl_start;
    const char *ke = colon;
    trim_span(&ks, &ke);

    const char *vs = colon + 1;
    const char *ve = decl_end;
    trim_span(&vs, &ve);
    strip_important(vs, &ve);
    if (vs >= ve) continue;

    if (span_ieq(ks, ke, "font-family")) {
      g_free(node->css_font_family);
      node->css_font_family = g_strndup(vs, (gsize)(ve - vs));
      node->font_family_explicit_wins = FALSE;
      node->css_dirty = TRUE;
    } else if (span_ieq(ks, ke, "overflow") || span_ieq(ks, ke, "overflow-x") || span_ieq(ks, ke, "overflow-y")) {
      /* May have two tokens e.g. "hidden visible" */
      gboolean clips = FALSE;
      const char *t = vs;
      while (t < ve) {
        while (t < ve && isspace((unsigned char)*t)) ++t;
        const char *ts = t;
        while (t < ve && !isspace((unsigned char)*t)) ++t;
        if (t > ts && value_triggers_clip(ts, t)) {
          clips = TRUE;
        }
      }
      node->has_css_clips = TRUE;
      node->css_clips = clips;
    } else if (span_ieq(ks, ke, "width")) {
      node->has_css_width = !span_ieq(vs, ve, "auto");
    } else if (span_ieq(ks, ke, "height")) {
      node->has_css_height = !span_ieq(vs, ve, "auto");
    }
  }
}

/* ============================================================================
 * Pango Typography & Text Transform (GtkLabel + Exact Pango Measure Callback)
 * ============================================================================ */

static char *transform_display_text(const char *raw, uint8_t text_transform) {
  if (!raw || raw[0] == '\0') return g_strdup("");
  switch (text_transform) {
    case NS_MASON_TEXT_TRANSFORM_UPPERCASE:
      return g_utf8_strup(raw, -1);
    case NS_MASON_TEXT_TRANSFORM_LOWERCASE:
      return g_utf8_strdown(raw, -1);
    case NS_MASON_TEXT_TRANSFORM_CAPITALIZE: {
      GString *out = g_string_sized_new(strlen(raw) + 8);
      gboolean new_word = TRUE;
      for (const char *p = raw; *p != '\0'; p = g_utf8_next_char(p)) {
        gunichar ch = g_utf8_get_char(p);
        if (g_unichar_isspace(ch)) {
          new_word = TRUE;
          g_string_append_unichar(out, ch);
        } else if (new_word) {
          new_word = FALSE;
          g_string_append_unichar(out, g_unichar_totitle(ch));
        } else {
          g_string_append_unichar(out, ch);
        }
      }
      return g_string_free(out, FALSE);
    }
    default:
      return g_strdup(raw);
  }
}

static PangoStretch map_font_stretch(uint8_t pct) {
  if (pct <= 55u) return PANGO_STRETCH_ULTRA_CONDENSED;
  if (pct <= 68u) return PANGO_STRETCH_EXTRA_CONDENSED;
  if (pct <= 81u) return PANGO_STRETCH_CONDENSED;
  if (pct <= 93u) return PANGO_STRETCH_SEMI_CONDENSED;
  if (pct <= 106u) return PANGO_STRETCH_NORMAL;
  if (pct <= 118u) return PANGO_STRETCH_SEMI_EXPANDED;
  if (pct <= 137u) return PANGO_STRETCH_EXPANDED;
  if (pct <= 175u) return PANGO_STRETCH_EXTRA_EXPANDED;
  return PANGO_STRETCH_ULTRA_EXPANDED;
}

static PangoAttrList *build_pango_attrs(const NsMasonNode *node) {
  PangoAttrList *attrs = pango_attr_list_new();
  const ns_text_visual_t *tv = node->has_visual ? &node->visual.text : NULL;
  const gboolean has_ts = node->has_visual &&
                          ((node->visual.visual_flags & NS_MASON_VISUAL_HAS_TEXT_STYLE) != 0u);

  int weight = (has_ts && tv->font_weight > 0u) ? (int)tv->font_weight : 400;
  if (weight < 100) weight = 100;
  if (weight > 900) weight = 900;
  gboolean is_italic = has_ts && (tv->font_style == NS_MASON_FONT_STYLE_ITALIC ||
                                  tv->font_style == NS_MASON_FONT_STYLE_OBLIQUE);

  const char *raw_fam = get_effective_font_family(node);
  char *resolved_pango_fam = NULL;
  if (raw_fam && raw_fam[0] != '\0') {
    resolve_font_family_lists(raw_fam, weight, is_italic, &resolved_pango_fam, NULL);
  }
  const char *fam = (resolved_pango_fam && resolved_pango_fam[0] != '\0')
    ? resolved_pango_fam
    : kDefaultFontFamily;
  pango_attr_list_insert(attrs, pango_attr_family_new(fam));
  g_free(resolved_pango_fam);

  float font_size = (has_ts && tv->font_size > 0.0f) ? tv->font_size : 16.0f;
  pango_attr_list_insert(attrs, pango_attr_size_new_absolute((int)lroundf(font_size * (float)PANGO_SCALE)));

  pango_attr_list_insert(attrs, pango_attr_weight_new((PangoWeight)weight));

  if (has_ts) {
    if (tv->font_style == NS_MASON_FONT_STYLE_ITALIC) {
      pango_attr_list_insert(attrs, pango_attr_style_new(PANGO_STYLE_ITALIC));
    } else if (tv->font_style == NS_MASON_FONT_STYLE_OBLIQUE) {
      pango_attr_list_insert(attrs, pango_attr_style_new(PANGO_STYLE_OBLIQUE));
    } else {
      pango_attr_list_insert(attrs, pango_attr_style_new(PANGO_STYLE_NORMAL));
    }

    if (tv->font_stretch > 0u && tv->font_stretch != 100u) {
      pango_attr_list_insert(attrs, pango_attr_stretch_new(map_font_stretch(tv->font_stretch)));
    }

    if ((tv->color & 0xffu) != 0u) {
      guint16 r = (guint16)(((tv->color >> 24) & 0xffu) * 257u);
      guint16 g = (guint16)(((tv->color >> 16) & 0xffu) * 257u);
      guint16 b = (guint16)(((tv->color >> 8) & 0xffu) * 257u);
      guint16 a = (guint16)((tv->color & 0xffu) * 257u);
      pango_attr_list_insert(attrs, pango_attr_foreground_new(r, g, b));
      if (a < 65535u) {
        pango_attr_list_insert(attrs, pango_attr_foreground_alpha_new(a));
      }
    }

    if (fabsf(tv->letter_spacing) > 0.001f) {
      pango_attr_list_insert(
        attrs, pango_attr_letter_spacing_new((int)lroundf(tv->letter_spacing * (float)PANGO_SCALE))
      );
    }

#if PANGO_VERSION_CHECK(1, 50, 0)
    if (tv->line_height > 0.0f) {
      if (tv->line_height_is_px) {
        pango_attr_list_insert(
          attrs, pango_attr_line_height_new_absolute((int)lroundf(tv->line_height * (float)PANGO_SCALE))
        );
      } else {
        pango_attr_list_insert(attrs, pango_attr_line_height_new((double)tv->line_height));
      }
    }
#endif

    if (tv->decoration_line & NS_MASON_TEXT_DECO_UNDERLINE) {
      PangoUnderline ul = PANGO_UNDERLINE_SINGLE;
      if (tv->decoration_style == NS_MASON_TEXT_DECO_DOUBLE) ul = PANGO_UNDERLINE_DOUBLE;
      else if (tv->decoration_style == NS_MASON_TEXT_DECO_WAVY) ul = PANGO_UNDERLINE_ERROR;
      pango_attr_list_insert(attrs, pango_attr_underline_new(ul));
      if ((tv->decoration_color & 0xffu) != 0u) {
        guint16 dr = (guint16)(((tv->decoration_color >> 24) & 0xffu) * 257u);
        guint16 dg = (guint16)(((tv->decoration_color >> 16) & 0xffu) * 257u);
        guint16 db = (guint16)(((tv->decoration_color >> 8) & 0xffu) * 257u);
        pango_attr_list_insert(attrs, pango_attr_underline_color_new(dr, dg, db));
      }
    }
    if (tv->decoration_line & NS_MASON_TEXT_DECO_LINE_THROUGH) {
      pango_attr_list_insert(attrs, pango_attr_strikethrough_new(TRUE));
      if ((tv->decoration_color & 0xffu) != 0u) {
        guint16 dr = (guint16)(((tv->decoration_color >> 24) & 0xffu) * 257u);
        guint16 dg = (guint16)(((tv->decoration_color >> 16) & 0xffu) * 257u);
        guint16 db = (guint16)(((tv->decoration_color >> 8) & 0xffu) * 257u);
        pango_attr_list_insert(attrs, pango_attr_strikethrough_color_new(dr, dg, db));
      }
    }
    if (tv->decoration_line & NS_MASON_TEXT_DECO_OVERLINE) {
      pango_attr_list_insert(attrs, pango_attr_overline_new(PANGO_OVERLINE_SINGLE));
    }

    if (tv->font_variant_numeric != NS_MASON_FVN_NORMAL) {
      GString *feat = g_string_new("");
      if (tv->font_variant_numeric & NS_MASON_FVN_TABULAR_NUMS) g_string_append(feat, "tnum=1,");
      if (tv->font_variant_numeric & NS_MASON_FVN_LINING_NUMS) g_string_append(feat, "lnum=1,");
      if (tv->font_variant_numeric & NS_MASON_FVN_OLDSTYLE_NUMS) g_string_append(feat, "onum=1,");
      if (tv->font_variant_numeric & NS_MASON_FVN_SLASHED_ZERO) g_string_append(feat, "zero=1,");
      if (tv->font_variant_numeric & NS_MASON_FVN_ORDINAL) g_string_append(feat, "ordn=1,");
      if (feat->len > 0) {
        g_string_truncate(feat, feat->len - 1);
        pango_attr_list_insert(attrs, pango_attr_font_features_new(feat->str));
      }
      g_string_free(feat, TRUE);
    }
  }

  return attrs;
}

static void apply_label_pango_and_text(NsMasonNode *node) {
  if (!node || !node->widget || !GTK_IS_LABEL(node->widget)) return;

  const gboolean has_ts = node->has_visual &&
                          ((node->visual.visual_flags & NS_MASON_VISUAL_HAS_TEXT_STYLE) != 0u);
  const ns_text_visual_t *tv = has_ts ? &node->visual.text : NULL;

  char *display_text = transform_display_text(
    node->text ? node->text : "",
    tv ? tv->text_transform : NS_MASON_TEXT_TRANSFORM_NONE
  );
  gtk_label_set_text(GTK_LABEL(node->widget), display_text);
  g_free(display_text);

  PangoAttrList *attrs = build_pango_attrs(node);
  gtk_label_set_attributes(GTK_LABEL(node->widget), attrs);
  pango_attr_list_unref(attrs);

  gboolean nowrap = tv && (tv->white_space == NS_MASON_WHITE_SPACE_NOWRAP ||
                           tv->white_space == NS_MASON_WHITE_SPACE_PRE ||
                           tv->text_wrap == NS_MASON_TEXT_WRAP_NOWRAP);
  gtk_label_set_wrap(GTK_LABEL(node->widget), nowrap ? FALSE : TRUE);
  gtk_label_set_wrap_mode(GTK_LABEL(node->widget), PANGO_WRAP_WORD_CHAR);

  int lines = (tv && tv->line_clamp > 0u) ? (int)tv->line_clamp : -1;
  gtk_label_set_lines(GTK_LABEL(node->widget), lines);

  gboolean ellipsize = (tv && (tv->text_overflow == NS_MASON_TEXT_OVERFLOW_ELLIPSIS || tv->line_clamp > 0u));
  gtk_label_set_ellipsize(GTK_LABEL(node->widget), ellipsize ? PANGO_ELLIPSIZE_END : PANGO_ELLIPSIZE_NONE);

  float xalign = 0.0f;
  GtkJustification just = GTK_JUSTIFY_LEFT;
  if (tv) {
    switch (tv->text_align) {
      case NS_MASON_TEXT_ALIGN_CENTER:
        xalign = 0.5f;
        just = GTK_JUSTIFY_CENTER;
        break;
      case NS_MASON_TEXT_ALIGN_RIGHT:
      case NS_MASON_TEXT_ALIGN_END:
        xalign = 1.0f;
        just = GTK_JUSTIFY_RIGHT;
        break;
      case NS_MASON_TEXT_ALIGN_JUSTIFY:
        xalign = 0.0f;
        just = GTK_JUSTIFY_FILL;
        break;
      default:
        break;
    }
  }
  gtk_label_set_xalign(GTK_LABEL(node->widget), xalign);
  gtk_label_set_justify(GTK_LABEL(node->widget), just);
}

/* ============================================================================
 * Rust `ns-mason-core` Measure Callback (Exact Pango + GTK4 Intrinsic Sizes)
 * ============================================================================ */

static ns_measure_size_t mason_measure_text_node(
  NsMasonNode *node,
  float known_w,
  float known_h,
  float avail_w
) {
  const gboolean has_ts = node->has_visual &&
                          ((node->visual.visual_flags & NS_MASON_VISUAL_HAS_TEXT_STYLE) != 0u);
  const ns_text_visual_t *tv = has_ts ? &node->visual.text : NULL;
  float fs = (tv && tv->font_size > 0.0f) ? tv->font_size : 16.0f;
  float min_line_h = ceilf(fs * 1.25f);
  if (tv && tv->line_height > 0.0f) {
    min_line_h = tv->line_height_is_px ? ceilf(tv->line_height) : ceilf(fs * tv->line_height);
  }

  const char *raw = node->text ? node->text : "";
  if (raw[0] == '\0') {
    ns_measure_size_t empty = {
      known_w >= 0.0f ? known_w : 0.0f,
      known_h >= 0.0f ? known_h : min_line_h
    };
    return empty;
  }

  char *display_text = transform_display_text(
    raw, tv ? tv->text_transform : NS_MASON_TEXT_TRANSFORM_NONE
  );

  PangoLayout *layout = gtk_widget_create_pango_layout(node->widget, display_text);
  g_free(display_text);
  if (!layout) {
    float approx_w = (float)g_utf8_strlen(raw, -1) * fs * 0.56f;
    ns_measure_size_t fb = {
      known_w >= 0.0f ? known_w : ceilf(approx_w),
      known_h >= 0.0f ? known_h : min_line_h
    };
    return fb;
  }

  PangoAttrList *attrs = build_pango_attrs(node);
  pango_layout_set_attributes(layout, attrs);
  pango_attr_list_unref(attrs);

  gboolean nowrap = tv && (tv->white_space == NS_MASON_WHITE_SPACE_NOWRAP ||
                           tv->white_space == NS_MASON_WHITE_SPACE_PRE ||
                           tv->text_wrap == NS_MASON_TEXT_WRAP_NOWRAP);

  float constraint_w = -1.0f;
  if (known_w >= 0.0f && isfinite(known_w)) {
    constraint_w = known_w;
  } else if (!nowrap && avail_w >= 0.0f && isfinite(avail_w)) {
    constraint_w = avail_w;
  } else if (!nowrap && avail_w <= NS_MASON_AVAIL_MIN_CONTENT + 0.5f) {
    constraint_w = 1.0f;
  }

  if (constraint_w > 0.0f) {
    pango_layout_set_width(layout, (int)ceilf(constraint_w * (float)PANGO_SCALE));
    pango_layout_set_wrap(layout, PANGO_WRAP_WORD_CHAR);
  } else {
    pango_layout_set_width(layout, -1);
  }

  if (tv && tv->line_clamp > 0u) {
    pango_layout_set_height(layout, -((int)tv->line_clamp));
    pango_layout_set_ellipsize(layout, PANGO_ELLIPSIZE_END);
  }

  PangoRectangle logical = {0, 0, 0, 0};
  pango_layout_get_extents(layout, NULL, &logical);
  g_object_unref(layout);

  float measured_w = ceilf((float)logical.width / (float)PANGO_SCALE);
  float measured_h = ceilf((float)logical.height / (float)PANGO_SCALE);
  if (measured_h < min_line_h) measured_h = min_line_h;
  if (constraint_w > 0.0f && !nowrap && measured_w > constraint_w) {
    measured_w = constraint_w;
  }

  ns_measure_size_t out = {
    known_w >= 0.0f ? known_w : measured_w,
    known_h >= 0.0f ? known_h : measured_h
  };
  return out;
}

static ns_measure_size_t mason_measure_cb(
  void *user_ctx,
  uint32_t node_id,
  float known_width,
  float known_height,
  float available_width,
  float available_height
) {
  (void)node_id;
  (void)available_height;
  NsMasonNode *node = (NsMasonNode *)user_ctx;
  if (known_width >= 0.0f && known_height >= 0.0f) {
    ns_measure_size_t exact = {known_width, known_height};
    return exact;
  }
  if (!node || !node->widget) {
    ns_measure_size_t zero = {
      known_width >= 0.0f ? known_width : 0.0f,
      known_height >= 0.0f ? known_height : 0.0f
    };
    return zero;
  }

  if (node->css_dirty) {
    rebuild_node_css(node);
  }

  /* 1. Text (`GtkLabel`) — exact Pango measurement */
  if (GTK_IS_LABEL(node->widget)) {
    return mason_measure_text_node(node, known_width, known_height, available_width);
  }

  /* 2. Image (`GtkPicture`) — decoded GdkTexture natural size with aspect ratio preservation */
  if (GTK_IS_PICTURE(node->widget)) {
    float nw = node->image_nat_w > 0.0f ? node->image_nat_w : 0.0f;
    float nh = node->image_nat_h > 0.0f ? node->image_nat_h : 0.0f;
    float rw = known_width >= 0.0f ? known_width : nw;
    float rh = known_height >= 0.0f ? known_height : nh;
    if (nw > 0.0f && nh > 0.0f) {
      if (known_width >= 0.0f && known_height < 0.0f) {
        rh = known_width * (nh / nw);
      } else if (known_height >= 0.0f && known_width < 0.0f) {
        rw = known_height * (nw / nh);
      }
    }
    ns_measure_size_t sz = {rw, rh};
    return sz;
  }

  /* 3. Other real GTK4 widgets (`GtkEntry`, `GtkTextView`, `GtkButton`, adopted widgets) */
  int saved_w = node->req_w;
  int saved_h = node->req_h;
  if (saved_w >= 0 || saved_h >= 0) {
    gtk_widget_set_size_request(node->widget, -1, -1);
  }

  int min_w = 0, nat_w = 0, min_h = 0, nat_h = 0;
  gtk_widget_measure(node->widget, GTK_ORIENTATION_HORIZONTAL, -1, &min_w, &nat_w, NULL, NULL);
  int for_w = (known_width > 0.0f && isfinite(known_width)) ? (int)ceilf(known_width) : -1;
  gtk_widget_measure(node->widget, GTK_ORIENTATION_VERTICAL, for_w, &min_h, &nat_h, NULL, NULL);

  if (saved_w >= 0 || saved_h >= 0) {
    gtk_widget_set_size_request(node->widget, saved_w, saved_h);
  }

  float rw = (float)(nat_w > min_w ? nat_w : min_w);
  float rh = (float)(nat_h > min_h ? nat_h : min_h);

  if (GTK_IS_ENTRY(node->widget)) {
    if (rw < 140.0f) rw = 140.0f;
    if (rh < 34.0f) rh = 34.0f;
  } else if (GTK_IS_TEXT_VIEW(node->widget)) {
    int rows = node->input_rows > 0 ? node->input_rows : 3;
    float min_rows_h = (float)rows * 22.0f + 12.0f;
    if (rw < 180.0f) rw = 180.0f;
    if (rh < min_rows_h) rh = min_rows_h;
  } else if (GTK_IS_BUTTON(node->widget)) {
    if (rw < 44.0f) rw = 44.0f;
    if (rh < 32.0f) rh = 32.0f;
  }

  ns_measure_size_t out = {
    known_width >= 0.0f ? known_width : rw,
    known_height >= 0.0f ? known_height : rh
  };
  return out;
}

/* ============================================================================
 * Per-Node Scoped GtkCssProvider Generation (Real GTK4 CSS Engine)
 * ============================================================================ */

static void append_gradient_css(GString *rules, const ns_gradient_t *g) {
  if (!g || g->stop_count < 2u) return;
  if (g->kind == NS_MASON_GRADIENT_LINEAR) {
    g_string_append_printf(
      rules, "%slinear-gradient(%.2fdeg",
      g->repeating ? "repeating-" : "",
      (double)g->angle_deg
    );
  } else if (g->kind == NS_MASON_GRADIENT_RADIAL) {
    g_string_append_printf(
      rules, "%sradial-gradient(%s at %.2f%s %.2f%s",
      g->repeating ? "repeating-" : "",
      g->shape ? "circle" : "ellipse",
      (double)(g->center_is_pct[0] ? g->center_x * 100.0f : g->center_x),
      g->center_is_pct[0] ? "%" : "px",
      (double)(g->center_is_pct[1] ? g->center_y * 100.0f : g->center_y),
      g->center_is_pct[1] ? "%" : "px"
    );
  } else {
    return;
  }

  uint8_t count = g->stop_count;
  if (count > NS_MASON_MAX_GRADIENT_STOPS) count = NS_MASON_MAX_GRADIENT_STOPS;
  for (uint8_t i = 0; i < count; ++i) {
    g_string_append(rules, ", ");
    append_rgba_css(rules, g->stops[i].color_rgba);
    if (g->stops[i].has_position) {
      if (g->stops[i].position_is_px) {
        g_string_append_printf(rules, " %.2fpx", (double)g->stops[i].position);
      } else {
        g_string_append_printf(rules, " %.2f%%", (double)(g->stops[i].position * 100.0f));
      }
    }
  }
  g_string_append_c(rules, ')');
}

static void rebuild_node_css(NsMasonNode *node) {
  if (!node || !node->engine || !node->widget) return;
  node->css_dirty = FALSE;
  if (!node->engine->display) return;

  GString *rules = g_string_sized_new(256);
  GString *extra = g_string_new("");

  const gboolean has_vis = node->has_visual;
  const ns_visual_style_t *v = has_vis ? &node->visual : NULL;
  const gboolean has_bg_flag = has_vis && ((v->visual_flags & NS_MASON_VISUAL_HAS_BG_COLOR) != 0u);
  const gboolean has_bg_opaque = has_bg_flag && ((v->background_color & 0xffu) != 0u);
  const gboolean has_ts = has_vis && ((v->visual_flags & NS_MASON_VISUAL_HAS_TEXT_STYLE) != 0u);
  const gboolean has_any_shadow = has_vis && ((v->visual_flags & NS_MASON_VISUAL_HAS_BOX_SHADOW) != 0u) && v->box_shadow_count > 0u;
  gboolean has_any_border = FALSE;

  /* Background color (honor alpha==0 / transparent so Adwaita theme boxes don't leak through) */
  if (has_bg_flag) {
    if (has_bg_opaque) {
      g_string_append(rules, "background-image: none; background-color: ");
      append_rgba_css(rules, v->background_color);
      g_string_append(rules, "; ");
    } else {
      g_string_append(rules, "background-image: none; background-color: transparent; ");
    }
  }

  /* Gradients */
  if (has_vis && (v->visual_flags & NS_MASON_VISUAL_HAS_GRADIENT) != 0u && v->gradient_count > 0u) {
    gboolean wrote = FALSE;
    uint8_t gcount = v->gradient_count;
    if (gcount > NS_MASON_MAX_GRADIENT_LAYERS) gcount = NS_MASON_MAX_GRADIENT_LAYERS;
    for (uint8_t i = 0; i < gcount; ++i) {
      if (v->gradients[i].kind == NS_MASON_GRADIENT_LINEAR || v->gradients[i].kind == NS_MASON_GRADIENT_RADIAL) {
        if (!wrote) {
          g_string_append(rules, "background-image: ");
          wrote = TRUE;
        } else {
          g_string_append(rules, ", ");
        }
        append_gradient_css(rules, &v->gradients[i]);
      }
    }
    if (wrote) g_string_append(rules, "; ");
  }

  /* Per-side borders */
  if (has_vis && (v->visual_flags & NS_MASON_VISUAL_HAS_BORDER) != 0u) {
    static const char *kSides[4] = {"top", "right", "bottom", "left"};
    for (int i = 0; i < 4; ++i) {
      if (v->border.width[i] > 0.0f && v->border.style[i] != NS_MASON_BORDER_NONE) {
        has_any_border = TRUE;
        g_string_append_printf(
          rules, "border-%s: %.2fpx %s ",
          kSides[i], (double)v->border.width[i], border_style_name(v->border.style[i])
        );
        append_rgba_css(rules, v->border.color[i]);
        g_string_append(rules, "; ");
      }
    }
  }

  /* Per-corner border-radius */
  if (has_vis && (v->visual_flags & NS_MASON_VISUAL_HAS_RADIUS) != 0u) {
    const ns_border_spec_t *b = &v->border;
    g_string_append_printf(
      rules, "border-radius: %.2f%s %.2f%s %.2f%s %.2f%s; ",
      (double)b->radius_x[0], b->radius_is_percent[0] ? "%" : "px",
      (double)b->radius_x[1], b->radius_is_percent[1] ? "%" : "px",
      (double)b->radius_x[2], b->radius_is_percent[2] ? "%" : "px",
      (double)b->radius_x[3], b->radius_is_percent[3] ? "%" : "px"
    );
  }

  /* Box shadows */
  if (has_vis && (v->visual_flags & NS_MASON_VISUAL_HAS_BOX_SHADOW) != 0u && v->box_shadow_count > 0u) {
    g_string_append(rules, "box-shadow: ");
    uint8_t sc = v->box_shadow_count;
    if (sc > NS_MASON_MAX_BOX_SHADOWS) sc = NS_MASON_MAX_BOX_SHADOWS;
    for (uint8_t i = 0; i < sc; ++i) {
      const ns_shadow_t *sh = &v->box_shadows[i];
      if (i > 0u) g_string_append(rules, ", ");
      if (sh->inset) g_string_append(rules, "inset ");
      g_string_append_printf(
        rules, "%.2fpx %.2fpx %.2fpx %.2fpx ",
        (double)sh->offset_x, (double)sh->offset_y, (double)sh->blur, (double)sh->spread
      );
      append_rgba_css(rules, sh->color_rgba);
    }
    g_string_append(rules, "; ");
  }

  /* Typography CSS (applies to GtkEntry, GtkTextView, GtkButton, GtkLabel) */
  if (has_vis && (v->visual_flags & NS_MASON_VISUAL_HAS_TEXT_STYLE) != 0u) {
    const ns_text_visual_t *tv = &v->text;
    if ((tv->color & 0xffu) != 0u) {
      g_string_append(rules, "color: ");
      append_rgba_css(rules, tv->color);
      g_string_append(rules, "; ");
    }
    if (tv->font_size > 0.0f) {
      g_string_append_printf(rules, "font-size: %.2fpx; ", (double)tv->font_size);
    }
    if (tv->font_weight > 0u) {
      g_string_append_printf(rules, "font-weight: %u; ", (unsigned)tv->font_weight);
    }
    if (tv->font_style == NS_MASON_FONT_STYLE_ITALIC) {
      g_string_append(rules, "font-style: italic; ");
    } else if (tv->font_style == NS_MASON_FONT_STYLE_OBLIQUE) {
      g_string_append(rules, "font-style: oblique; ");
    }
    if (fabsf(tv->letter_spacing) > 0.001f) {
      g_string_append_printf(rules, "letter-spacing: %.2fpx; ", (double)tv->letter_spacing);
    }
    if (tv->text_shadow_count > 0u) {
      g_string_append(rules, "text-shadow: ");
      uint8_t tsc = tv->text_shadow_count;
      if (tsc > NS_MASON_MAX_TEXT_SHADOWS) tsc = NS_MASON_MAX_TEXT_SHADOWS;
      for (uint8_t i = 0; i < tsc; ++i) {
        const ns_shadow_t *ts = &tv->text_shadows[i];
        if (i > 0u) g_string_append(rules, ", ");
        g_string_append_printf(
          rules, "%.2fpx %.2fpx %.2fpx ",
          (double)ts->offset_x, (double)ts->offset_y, (double)ts->blur
        );
        append_rgba_css(rules, ts->color_rgba);
      }
      g_string_append(rules, "; ");
    }
  }
  const char *eff_font_fam = get_effective_font_family(node);
  char *resolved_gtk_font_css = NULL;
  if (eff_font_fam && eff_font_fam[0] != '\0') {
    int fweight = (has_ts && v->text.font_weight > 0u) ? (int)v->text.font_weight : 400;
    gboolean fitalic = has_ts && (v->text.font_style == NS_MASON_FONT_STYLE_ITALIC ||
                                  v->text.font_style == NS_MASON_FONT_STYLE_OBLIQUE);
    resolve_font_family_lists(eff_font_fam, fweight, fitalic, NULL, &resolved_gtk_font_css);
    if (resolved_gtk_font_css && resolved_gtk_font_css[0] != '\0') {
      g_string_append_printf(rules, "font-family: %s; ", resolved_gtk_font_css);
    }
  }

  /* CSS 2D Transform (explicit setter takes precedence over CSS block) */
  if (node->has_explicit_transform) {
    g_string_append_printf(
      rules, "transform: translate(%.2fpx, %.2fpx) rotate(%.2fdeg) scale(%.4f, %.4f); ",
      (double)node->tf_tx, (double)node->tf_ty,
      (double)node->tf_rot,
      (double)node->tf_sx, (double)node->tf_sy
    );
  } else if (has_vis && (v->visual_flags & NS_MASON_VISUAL_HAS_TRANSFORM) != 0u && v->transform.has_transform) {
    const float *m = v->transform.matrix;
    float tx = m[4] + v->transform.translate_pct_x * node->width;
    float ty = m[5] + v->transform.translate_pct_y * node->height;
    g_string_append_printf(
      rules, "transform: matrix(%.4f, %.4f, %.4f, %.4f, %.2f, %.2f); ",
      (double)m[0], (double)m[1], (double)m[2], (double)m[3], (double)tx, (double)ty
    );
  }

  /* CSS filter */
  if (has_vis && (v->visual_flags & NS_MASON_VISUAL_HAS_FILTER) != 0u && v->filter_count > 0u) {
    GString *fstr = g_string_new("");
    uint8_t fc = v->filter_count;
    if (fc > NS_MASON_MAX_FILTERS) fc = NS_MASON_MAX_FILTERS;
    for (uint8_t i = 0; i < fc; ++i) {
      const ns_filter_op_t *f = &v->filters[i];
      switch (f->kind) {
        case NS_MASON_FILTER_BLUR:
          g_string_append_printf(fstr, "blur(%.2fpx) ", (double)f->value);
          break;
        case NS_MASON_FILTER_BRIGHTNESS:
          g_string_append_printf(fstr, "brightness(%.3f) ", (double)f->value);
          break;
        case NS_MASON_FILTER_CONTRAST:
          g_string_append_printf(fstr, "contrast(%.3f) ", (double)f->value);
          break;
        case NS_MASON_FILTER_GRAYSCALE:
          g_string_append_printf(fstr, "grayscale(%.3f) ", (double)f->value);
          break;
        case NS_MASON_FILTER_HUE_ROTATE:
          g_string_append_printf(fstr, "hue-rotate(%.2fdeg) ", (double)f->value);
          break;
        case NS_MASON_FILTER_INVERT:
          g_string_append_printf(fstr, "invert(%.3f) ", (double)f->value);
          break;
        case NS_MASON_FILTER_OPACITY:
          g_string_append_printf(fstr, "opacity(%.3f) ", (double)f->value);
          break;
        case NS_MASON_FILTER_SATURATE:
          g_string_append_printf(fstr, "saturate(%.3f) ", (double)f->value);
          break;
        case NS_MASON_FILTER_SEPIA:
          g_string_append_printf(fstr, "sepia(%.3f) ", (double)f->value);
          break;
        case NS_MASON_FILTER_DROP_SHADOW:
          g_string_append_printf(
            fstr, "drop-shadow(%.2fpx %.2fpx %.2fpx ",
            (double)f->aux_x, (double)f->aux_y, (double)f->aux_blur
          );
          append_rgba_css(fstr, f->color_rgba);
          g_string_append(fstr, ") ");
          break;
        default:
          break;
      }
    }
    if (fstr->len > 0) {
      g_string_append_printf(rules, "filter: %s; ", fstr->str);
    }
    g_string_free(fstr, TRUE);
  }

  /* Widget-specific Adwaita overrides so exact Mason dimensions & dark/transparent inputs work cleanly */
  if (GTK_IS_BUTTON(node->widget)) {
    g_string_append(rules, "min-width: 0; min-height: 0; ");
  } else if (GTK_IS_ENTRY(node->widget)) {
    gboolean strip_chrome = has_bg_flag || !has_any_border;
    g_string_append(rules, "min-width: 0; min-height: 0; outline: none; ");
    if (strip_chrome) {
      if (!has_bg_flag) {
        g_string_append(rules, "background-image: none; background-color: transparent; ");
      }
      if (!has_any_border) {
        g_string_append(rules, "border: none; ");
      }
      if (!has_any_shadow) {
        g_string_append(rules, "box-shadow: none; ");
      }
      g_string_append(rules, "padding: 0; ");
    }

    if (!has_any_shadow) {
      g_string_append_printf(
        extra,
        ".%s:focus, .%s:focus-within { outline: none; box-shadow: none; }\n",
        node->css_class, node->css_class
      );
    }

    g_string_append_printf(
      extra,
      ".%s text { min-width: 0; min-height: 0; background-image: none; background-color: transparent; "
      "border: none; box-shadow: none; outline: none; padding: 0; ",
      node->css_class
    );
    if (has_ts) {
      if ((v->text.color & 0xffu) != 0u) {
        g_string_append(extra, "color: ");
        append_rgba_css(extra, v->text.color);
        g_string_append(extra, "; caret-color: ");
        append_rgba_css(extra, v->text.color);
        g_string_append(extra, "; ");
      }
      if (v->text.font_size > 0.0f) {
        g_string_append_printf(extra, "font-size: %.2fpx; ", (double)v->text.font_size);
      }
      if (v->text.font_weight > 0u) {
        g_string_append_printf(extra, "font-weight: %u; ", (unsigned)v->text.font_weight);
      }
    }
    if (resolved_gtk_font_css && resolved_gtk_font_css[0] != '\0') {
      g_string_append_printf(extra, "font-family: %s; ", resolved_gtk_font_css);
    }
    g_string_append(extra, "}\n");

    if (has_ts && (v->text.color & 0xffu) != 0u) {
      unsigned pr = (v->text.color >> 24) & 0xffu;
      unsigned pg = (v->text.color >> 16) & 0xffu;
      unsigned pb = (v->text.color >> 8) & 0xffu;
      double pa = ((double)(v->text.color & 0xffu) / 255.0) * 0.55;
      g_string_append_printf(
        extra,
        ".%s text placeholder, .%s placeholder { color: rgba(%u,%u,%u,%.4f); opacity: 1; }\n",
        node->css_class, node->css_class, pr, pg, pb, pa
      );
    }
  } else if (GTK_IS_TEXT_VIEW(node->widget)) {
    gboolean strip_chrome = has_bg_flag || !has_any_border;
    g_string_append(rules, "min-width: 0; min-height: 0; outline: none; ");
    if (strip_chrome) {
      if (!has_bg_flag) {
        g_string_append(rules, "background-image: none; background-color: transparent; ");
      }
      if (!has_any_border) {
        g_string_append(rules, "border: none; ");
      }
      if (!has_any_shadow) {
        g_string_append(rules, "box-shadow: none; ");
      }
      g_string_append(rules, "padding: 0; ");
    }

    g_string_append_printf(extra, ".%s text { background-image: none; background-color: ", node->css_class);
    if (has_bg_opaque) {
      append_rgba_css(extra, v->background_color);
    } else {
      g_string_append(extra, "transparent");
    }
    g_string_append(extra, "; ");
    if (has_ts) {
      if ((v->text.color & 0xffu) != 0u) {
        g_string_append(extra, "color: ");
        append_rgba_css(extra, v->text.color);
        g_string_append(extra, "; caret-color: ");
        append_rgba_css(extra, v->text.color);
        g_string_append(extra, "; ");
      }
      if (v->text.font_size > 0.0f) {
        g_string_append_printf(extra, "font-size: %.2fpx; ", (double)v->text.font_size);
      }
      if (v->text.font_weight > 0u) {
        g_string_append_printf(extra, "font-weight: %u; ", (unsigned)v->text.font_weight);
      }
    }
    if (resolved_gtk_font_css && resolved_gtk_font_css[0] != '\0') {
      g_string_append_printf(extra, "font-family: %s; ", resolved_gtk_font_css);
    }
    g_string_append(extra, "}\n");
  }

  g_free(resolved_gtk_font_css);

  if (rules->len == 0 && extra->len == 0) {
    if (node->css_provider) {
      load_css_provider_str(node->css_provider, "", 0);
    }
    g_string_free(rules, TRUE);
    g_string_free(extra, TRUE);
    return;
  }

  if (!node->css_provider) {
    node->css_provider = gtk_css_provider_new();
    gtk_style_context_add_provider_for_display(
      node->engine->display,
      GTK_STYLE_PROVIDER(node->css_provider),
      GTK_STYLE_PROVIDER_PRIORITY_USER
    );
  }

  GString *full = g_string_sized_new(rules->len + extra->len + 64);
  if (rules->len > 0) {
    g_string_append_printf(full, ".%s { %s}\n", node->css_class, rules->str);
  }
  if (extra->len > 0) {
    g_string_append(full, extra->str);
  }
  load_css_provider_str(node->css_provider, full->str, full->len);

  g_string_free(full, TRUE);
  g_string_free(rules, TRUE);
  g_string_free(extra, TRUE);
}

static void apply_widget_clip_state(NsMasonNode *node) {
  if (!node || !node->widget) return;
  gboolean clips = FALSE;
  if (node->has_explicit_clip) {
    clips = node->explicit_clip;
  } else if (node->has_css_clips) {
    clips = node->css_clips;
  } else if (GTK_IS_LABEL(node->widget) || GTK_IS_PICTURE(node->widget)) {
    clips = TRUE;
  } else if (node->has_visual && (node->visual.visual_flags & NS_MASON_VISUAL_HAS_RADIUS) != 0u) {
    /* Rounded corners clip cleanly in GTK4 when overflow hidden is set if desired; keep CSS clip rule */
    clips = FALSE;
  }
  gtk_widget_set_overflow(node->widget, clips ? GTK_OVERFLOW_HIDDEN : GTK_OVERFLOW_VISIBLE);
}

/* ============================================================================
 * Scroll Synchronization
 * ============================================================================ */

static void sync_scroll_adjustments(NsMasonNode *node) {
  if (!node || !node->widget || !GTK_IS_SCROLLED_WINDOW(node->widget)) return;
  float max_x = 0.0f;
  float max_y = 0.0f;
  if (node->children) {
    for (guint i = 0; i < node->children->len; ++i) {
      uint32_t cid = g_array_index(node->children, uint32_t, i);
      NsMasonNode *child = find_node(node->engine, cid);
      if (!child) continue;
      float cx = child->x + child->width;
      float cy = child->y + child->height;
      if (cx > max_x) max_x = cx;
      if (cy > max_y) max_y = cy;
    }
  }
  if (node->container) {
    int cw = (int)ceilf(max_x > 1.0f ? max_x : 1.0f);
    int ch = (int)ceilf(max_y > 1.0f ? max_y : 1.0f);
    if (cw != node->scroll_content_w || ch != node->scroll_content_h) {
      node->scroll_content_w = cw;
      node->scroll_content_h = ch;
      gtk_widget_set_size_request(node->container, cw, ch);
    }
  }

  /*
   * Do NOT fight GtkViewport's own GtkAdjustment configuration once the widget
   * has a live GTK allocation (width > 0 && height > 0). Only seed adjustments
   * before first allocation (e.g. headless / pre-frame scroll_to calls).
   */
  if (gtk_widget_get_width(node->widget) > 0 && gtk_widget_get_height(node->widget) > 0) {
    return;
  }

  double page_w = (double)(node->width > 1.0f ? node->width : 1.0f);
  double page_h = (double)(node->height > 1.0f ? node->height : 1.0f);
  double upper_w = (double)max_x > page_w ? (double)max_x : page_w;
  double upper_h = (double)max_y > page_h ? (double)max_y : page_h;

  GtkAdjustment *hadj = gtk_scrolled_window_get_hadjustment(GTK_SCROLLED_WINDOW(node->widget));
  GtkAdjustment *vadj = gtk_scrolled_window_get_vadjustment(GTK_SCROLLED_WINDOW(node->widget));
  node->suppress_signals = TRUE;
  if (hadj) {
    double cur = gtk_adjustment_get_value(hadj);
    double limit = upper_w - page_w;
    if (limit < 0.0) limit = 0.0;
    if (cur > limit) cur = limit;
    if (cur < 0.0) cur = 0.0;
    gtk_adjustment_configure(hadj, cur, 0.0, upper_w, 20.0, page_w * 0.9, page_w);
  }
  if (vadj) {
    double cur = gtk_adjustment_get_value(vadj);
    double limit = upper_h - page_h;
    if (limit < 0.0) limit = 0.0;
    if (cur > limit) cur = limit;
    if (cur < 0.0) cur = 0.0;
    gtk_adjustment_configure(vadj, cur, 0.0, upper_h, 20.0, page_h * 0.9, page_h);
  }
  node->suppress_signals = FALSE;
}

/* ============================================================================
 * GTK4 Event Signal Handlers
 * ============================================================================ */

static void on_click_pressed(GtkGestureClick *gesture, int n_press, double x, double y, gpointer user_data) {
  (void)n_press;
  NsMasonNode *node = (NsMasonNode *)user_data;
  if (!node || !node->engine || node->engine->destroying) return;

  node->pointer_pressed = TRUE;
  guint gdk_btn = gtk_gesture_single_get_current_button(GTK_GESTURE_SINGLE(gesture));
  int w3c_btn = map_gdk_button_to_w3c(gdk_btn);
  GdkModifierType state = gtk_event_controller_get_current_event_state(GTK_EVENT_CONTROLLER(gesture));
  int buttons = map_gdk_state_to_buttons(state);
  if (w3c_btn == 0) buttons |= 1;
  else if (w3c_btn == 2) buttons |= 2;
  else if (w3c_btn == 1) buttons |= 4;

  if (node->event_mask & NS_MASON_LINUX_EVENT_POINTER) {
    emit_pointer_payload(node, "pointerdown", 1, x, y, w3c_btn, buttons, 0.0, 0.0, state);
  }
}

static void on_click_released(GtkGestureClick *gesture, int n_press, double x, double y, gpointer user_data) {
  (void)n_press;
  NsMasonNode *node = (NsMasonNode *)user_data;
  if (!node || !node->engine || node->engine->destroying) return;

  gboolean was_pressed = node->pointer_pressed;
  node->pointer_pressed = FALSE;
  guint gdk_btn = gtk_gesture_single_get_current_button(GTK_GESTURE_SINGLE(gesture));
  int w3c_btn = map_gdk_button_to_w3c(gdk_btn);
  GdkModifierType state = gtk_event_controller_get_current_event_state(GTK_EVENT_CONTROLLER(gesture));
  int buttons = map_gdk_state_to_buttons(state);

  if (node->event_mask & NS_MASON_LINUX_EVENT_POINTER) {
    emit_pointer_payload(node, "pointerup", 1, x, y, w3c_btn, buttons, 0.0, 0.0, state);
  }
  if (w3c_btn == 2 && (node->event_mask & NS_MASON_LINUX_EVENT_CONTEXTMENU)) {
    emit_pointer_payload(node, "contextmenu", 1, x, y, 2, buttons, 0.0, 0.0, state);
  } else if (was_pressed && w3c_btn == 0 &&
             (node->event_mask & NS_MASON_LINUX_EVENT_TAP) &&
             !GTK_IS_BUTTON(node->widget)) {
    /* GtkButton emits tap exclusively from its native "clicked" signal (avoiding double tap). */
    emit_pointer_payload(node, "tap", 1, x, y, 0, buttons, 0.0, 0.0, state);
  }
}

static void on_click_cancel(GtkGesture *gesture, GdkEventSequence *seq, gpointer user_data) {
  (void)seq;
  NsMasonNode *node = (NsMasonNode *)user_data;
  if (!node || !node->engine || node->engine->destroying) return;
  node->pointer_pressed = FALSE;
  if (node->event_mask & NS_MASON_LINUX_EVENT_POINTER) {
    GdkModifierType state = gtk_event_controller_get_current_event_state(GTK_EVENT_CONTROLLER(gesture));
    emit_pointer_payload(node, "pointercancel", 1, 0.0, 0.0, 0, 0, 0.0, 0.0, state);
  }
}

static void on_motion_enter(GtkEventControllerMotion *ctrl, double x, double y, gpointer user_data) {
  NsMasonNode *node = (NsMasonNode *)user_data;
  if (!node || !node->engine || node->engine->destroying) return;
  if (node->event_mask & NS_MASON_LINUX_EVENT_HOVER) {
    GdkModifierType state = gtk_event_controller_get_current_event_state(GTK_EVENT_CONTROLLER(ctrl));
    emit_pointer_payload(node, "pointerenter", 1, x, y, 0, map_gdk_state_to_buttons(state), 0.0, 0.0, state);
  }
}

static void on_motion_leave(GtkEventControllerMotion *ctrl, gpointer user_data) {
  NsMasonNode *node = (NsMasonNode *)user_data;
  if (!node || !node->engine || node->engine->destroying) return;
  if (node->event_mask & NS_MASON_LINUX_EVENT_HOVER) {
    GdkModifierType state = gtk_event_controller_get_current_event_state(GTK_EVENT_CONTROLLER(ctrl));
    emit_pointer_payload(node, "pointerleave", 1, 0.0, 0.0, 0, map_gdk_state_to_buttons(state), 0.0, 0.0, state);
  }
}

static void on_motion_move(GtkEventControllerMotion *ctrl, double x, double y, gpointer user_data) {
  NsMasonNode *node = (NsMasonNode *)user_data;
  if (!node || !node->engine || node->engine->destroying) return;

  /* Respect active pointer capture for pointerId=1 */
  NsMasonNode *target = node;
  if (node->engine->pointer_captures) {
    gpointer cap = g_hash_table_lookup(node->engine->pointer_captures, GINT_TO_POINTER(1));
    if (cap) {
      NsMasonNode *cap_node = find_node(node->engine, GPOINTER_TO_UINT(cap));
      if (cap_node) target = cap_node;
    }
  }
  if (target->event_mask & NS_MASON_LINUX_EVENT_POINTER_MOVE) {
    GdkModifierType state = gtk_event_controller_get_current_event_state(GTK_EVENT_CONTROLLER(ctrl));
    emit_pointer_payload(target, "pointermove", 1, x, y, 0, map_gdk_state_to_buttons(state), 0.0, 0.0, state);
  }
}

static gboolean on_wheel_scroll(GtkEventControllerScroll *ctrl, double dx, double dy, gpointer user_data) {
  NsMasonNode *node = (NsMasonNode *)user_data;
  if (!node || !node->engine || node->engine->destroying) return FALSE;
  if (node->event_mask & NS_MASON_LINUX_EVENT_WHEEL) {
    GdkModifierType state = gtk_event_controller_get_current_event_state(GTK_EVENT_CONTROLLER(ctrl));
    double scale = 40.0;
#if GTK_CHECK_VERSION(4, 8, 0)
    if (gtk_event_controller_scroll_get_unit(ctrl) == GDK_SCROLL_UNIT_SURFACE) {
      scale = 1.0;
    }
#endif
    emit_pointer_payload(
      node, "wheel", 1, 0.0, 0.0, 0, map_gdk_state_to_buttons(state),
      dx * scale, dy * scale, state
    );
  }
  /* Always propagate so GtkScrolledWindow keeps native smooth wheel scrolling */
  return GDK_EVENT_PROPAGATE;
}

static void on_focus_enter(GtkEventControllerFocus *ctrl, gpointer user_data) {
  (void)ctrl;
  NsMasonNode *node = (NsMasonNode *)user_data;
  if (!node || !node->engine || node->engine->destroying) return;
  if (node->event_mask & NS_MASON_LINUX_EVENT_FOCUS) {
    emit_event(node->engine, node->id, "focus", "{}");
  }
}

static void on_focus_leave(GtkEventControllerFocus *ctrl, gpointer user_data) {
  (void)ctrl;
  NsMasonNode *node = (NsMasonNode *)user_data;
  if (!node || !node->engine || node->engine->destroying) return;
  if (node->event_mask & NS_MASON_LINUX_EVENT_FOCUS) {
    emit_event(node->engine, node->id, "blur", "{}");
  }
}

static void on_button_clicked(GtkButton *btn, gpointer user_data) {
  (void)btn;
  NsMasonNode *node = (NsMasonNode *)user_data;
  if (!node || !node->engine || node->engine->destroying) return;
  if (node->event_mask & NS_MASON_LINUX_EVENT_TAP) {
    double cx = (double)node->width * 0.5;
    double cy = (double)node->height * 0.5;
    emit_pointer_payload(node, "tap", 1, cx, cy, 0, 0, 0.0, 0.0, (GdkModifierType)0);
  }
}

static void on_entry_changed(GtkEditable *editable, gpointer user_data) {
  NsMasonNode *node = (NsMasonNode *)user_data;
  if (!node || !node->engine || node->engine->destroying || node->suppress_signals) return;
  const char *txt = gtk_editable_get_text(editable);
  g_free(node->text);
  node->text = g_strdup(txt ? txt : "");
  if (node->event_mask & NS_MASON_LINUX_EVENT_INPUT) {
    GString *js = g_string_new("{\"value\":\"");
    append_json_escaped(js, node->text);
    g_string_append(js, "\"}");
    emit_event(node->engine, node->id, "textChange", js->str);
    g_string_free(js, TRUE);
  }
}

static void on_entry_activate(GtkEntry *entry, gpointer user_data) {
  (void)entry;
  NsMasonNode *node = (NsMasonNode *)user_data;
  if (!node || !node->engine || node->engine->destroying || node->suppress_signals) return;
  if (node->event_mask & NS_MASON_LINUX_EVENT_INPUT) {
    const char *txt = gtk_editable_get_text(GTK_EDITABLE(entry));
    GString *js = g_string_new("{\"value\":\"");
    append_json_escaped(js, txt ? txt : "");
    g_string_append(js, "\"}");
    emit_event(node->engine, node->id, "returnPress", js->str);
    g_string_free(js, TRUE);
  }
}

static void on_text_buffer_changed(GtkTextBuffer *buf, gpointer user_data) {
  NsMasonNode *node = (NsMasonNode *)user_data;
  if (!node || !node->engine || node->engine->destroying || node->suppress_signals) return;
  GtkTextIter start, end;
  gtk_text_buffer_get_bounds(buf, &start, &end);
  char *raw = gtk_text_buffer_get_text(buf, &start, &end, FALSE);
  g_free(node->text);
  node->text = g_strdup(raw ? raw : "");
  g_free(raw);
  if (node->event_mask & NS_MASON_LINUX_EVENT_INPUT) {
    GString *js = g_string_new("{\"value\":\"");
    append_json_escaped(js, node->text);
    g_string_append(js, "\"}");
    emit_event(node->engine, node->id, "textChange", js->str);
    g_string_free(js, TRUE);
  }
}

static void on_scroll_adj_changed(GtkAdjustment *adj, gpointer user_data) {
  (void)adj;
  NsMasonNode *node = (NsMasonNode *)user_data;
  if (!node || !node->engine || node->engine->destroying || node->suppress_signals) return;
  if (!node->widget || !GTK_IS_SCROLLED_WINDOW(node->widget)) return;
  if (node->event_mask & NS_MASON_LINUX_EVENT_SCROLL) {
    GtkAdjustment *hadj = gtk_scrolled_window_get_hadjustment(GTK_SCROLLED_WINDOW(node->widget));
    GtkAdjustment *vadj = gtk_scrolled_window_get_vadjustment(GTK_SCROLLED_WINDOW(node->widget));
    double sx = hadj ? gtk_adjustment_get_value(hadj) : 0.0;
    double sy = vadj ? gtk_adjustment_get_value(vadj) : 0.0;
    char buf[96];
    g_snprintf(buf, sizeof(buf), "{\"scrollX\":%.2f,\"scrollY\":%.2f}", sx, sy);
    emit_event(node->engine, node->id, "scroll", buf);
  }
}

/* Automatic root relayout tick when hosted inside a resizable GtkWindow */
static gboolean on_root_tick(GtkWidget *widget, GdkFrameClock *clock, gpointer user_data) {
  (void)clock;
  NsMasonLinuxEngine *engine = (NsMasonLinuxEngine *)user_data;
  if (!engine || engine->destroying || engine->root_id == 0u) return G_SOURCE_REMOVE;
  int w = gtk_widget_get_width(widget);
  int h = gtk_widget_get_height(widget);
  if (w > 0 && h > 0) {
    float fw = (float)w;
    float fh = (float)h;
    if (fabsf(fw - engine->last_root_w) > 0.5f || fabsf(fh - engine->last_root_h) > 0.5f) {
      ns_mason_linux_layout_root(engine, engine->root_id, fw, fh);
    }
  }
  return G_SOURCE_CONTINUE;
}

/* ============================================================================
 * Node Cleanup Helper
 * ============================================================================ */

static void free_node_resources(NsMasonNode *node) {
  if (!node) return;
  NsMasonLinuxEngine *engine = node->engine;

  if (engine && engine->root_id == node->id) {
    if (engine->root_tick_id != 0u && node->widget) {
      gtk_widget_remove_tick_callback(node->widget, engine->root_tick_id);
    }
    engine->root_tick_id = 0u;
    engine->root_id = 0u;
  }

  if (node->css_provider) {
    if (engine && engine->display) {
      gtk_style_context_remove_provider_for_display(
        engine->display, GTK_STYLE_PROVIDER(node->css_provider)
      );
    }
    g_object_unref(node->css_provider);
    node->css_provider = NULL;
  }

  if (node->widget) {
    g_signal_handlers_disconnect_by_data(node->widget, node);
    if (GTK_IS_TEXT_VIEW(node->widget)) {
      GtkTextBuffer *buf = gtk_text_view_get_buffer(GTK_TEXT_VIEW(node->widget));
      if (buf) g_signal_handlers_disconnect_by_data(buf, node);
    } else if (GTK_IS_SCROLLED_WINDOW(node->widget)) {
      GtkAdjustment *hadj = gtk_scrolled_window_get_hadjustment(GTK_SCROLLED_WINDOW(node->widget));
      GtkAdjustment *vadj = gtk_scrolled_window_get_vadjustment(GTK_SCROLLED_WINDOW(node->widget));
      if (hadj) g_signal_handlers_disconnect_by_data(hadj, node);
      if (vadj) g_signal_handlers_disconnect_by_data(vadj, node);
    }
    if (node->click_gesture) g_signal_handlers_disconnect_by_data(node->click_gesture, node);
    if (node->motion_ctrl) g_signal_handlers_disconnect_by_data(node->motion_ctrl, node);
    if (node->scroll_ctrl) g_signal_handlers_disconnect_by_data(node->scroll_ctrl, node);
    if (node->focus_ctrl) g_signal_handlers_disconnect_by_data(node->focus_ctrl, node);

    unparent_widget_safe(node->widget);
    g_object_unref(node->widget);
    node->widget = NULL;
    node->container = NULL;
  }

  if (node->children) {
    g_array_free(node->children, TRUE);
    node->children = NULL;
  }

  g_free(node->text);
  g_free(node->hint);
  g_free(node->font_family);
  g_free(node->css_font_family);
  g_free(node->image_src);
  g_free(node);
}

/* ============================================================================
 * Public C ABI Implementation (33 Exported Functions)
 * ============================================================================ */

NS_MASON_LINUX_API NsMasonLinuxEngine *ns_mason_linux_create(void) {
  NsMasonLinuxEngine *engine = g_new0(NsMasonLinuxEngine, 1);
  if (!engine) return NULL;

  ensure_bundled_fonts_loaded();

  if (!gtk_is_initialized()) {
    if (g_getenv("GSK_RENDERER") == NULL) {
      g_setenv("GSK_RENDERER", "cairo", FALSE);
    }
    engine->gtk_ready = gtk_init_check();
  } else {
    engine->gtk_ready = TRUE;
  }

  engine->display = gdk_display_get_default();
  engine->core = ns_mason_create(256u);
  if (!engine->core) {
    g_free(engine);
    return NULL;
  }
  ns_mason_set_viewport_basis(engine->core, 1280.0f, 800.0f, 16.0f, 1.0f);

  engine->nodes = g_hash_table_new(g_direct_hash, g_direct_equal);
  engine->pointer_captures = g_hash_table_new(g_direct_hash, g_direct_equal);
  engine->engine_tag = g_next_engine_tag++;
  engine->next_node_id = 1u;
  engine->rect_cap = 256u;
  engine->rect_buf = g_new0(ns_layout_rect_t, engine->rect_cap);
  engine->zorder_cap = 64u;
  engine->zorder_buf = g_new0(uint32_t, engine->zorder_cap);
  return engine;
}

NS_MASON_LINUX_API void ns_mason_linux_destroy(NsMasonLinuxEngine *engine) {
  if (!engine) return;
  engine->destroying = TRUE;

  if (engine->nodes) {
    GList *vals = g_hash_table_get_values(engine->nodes);
    g_hash_table_remove_all(engine->nodes);
    for (GList *it = vals; it != NULL; it = it->next) {
      free_node_resources((NsMasonNode *)it->data);
    }
    g_list_free(vals);
    g_hash_table_destroy(engine->nodes);
    engine->nodes = NULL;
  }

  if (engine->pointer_captures) {
    g_hash_table_destroy(engine->pointer_captures);
    engine->pointer_captures = NULL;
  }

  if (engine->core) {
    ns_mason_destroy(engine->core);
    engine->core = NULL;
  }

  g_free(engine->rect_buf);
  g_free(engine->zorder_buf);
  g_free(engine);
}

NS_MASON_LINUX_API uint32_t ns_mason_linux_create_node(NsMasonLinuxEngine *engine, uint32_t opcode) {
  if (!engine || !engine->core || !engine->gtk_ready) return 0u;

  uint32_t id = engine->next_node_id++;
  if (id == 0u) id = engine->next_node_id++;

  GtkWidget *widget = NULL;
  GtkWidget *container = NULL;
  uint32_t flags = NS_MASON_NODE_HAS_PAINT;
  gboolean needs_measure = FALSE;

  switch (opcode) {
    case NS_MASON_LINUX_OP_TEXT:
      widget = gtk_label_new("");
      gtk_label_set_xalign(GTK_LABEL(widget), 0.0f);
      gtk_label_set_yalign(GTK_LABEL(widget), 0.5f);
      gtk_label_set_wrap(GTK_LABEL(widget), TRUE);
      gtk_label_set_wrap_mode(GTK_LABEL(widget), PANGO_WRAP_WORD_CHAR);
      gtk_widget_set_overflow(widget, GTK_OVERFLOW_HIDDEN);
      flags |= NS_MASON_NODE_CUSTOM_MEASURE;
      needs_measure = TRUE;
      break;

    case NS_MASON_LINUX_OP_IMAGE:
      widget = gtk_picture_new();
      gtk_picture_set_can_shrink(GTK_PICTURE(widget), TRUE);
      gtk_picture_set_content_fit(GTK_PICTURE(widget), GTK_CONTENT_FIT_CONTAIN);
      gtk_widget_set_overflow(widget, GTK_OVERFLOW_HIDDEN);
      flags |= NS_MASON_NODE_CUSTOM_MEASURE;
      needs_measure = TRUE;
      break;

    case NS_MASON_LINUX_OP_SCROLL:
      widget = gtk_scrolled_window_new();
      gtk_scrolled_window_set_policy(GTK_SCROLLED_WINDOW(widget), GTK_POLICY_NEVER, GTK_POLICY_AUTOMATIC);
      gtk_scrolled_window_set_propagate_natural_width(GTK_SCROLLED_WINDOW(widget), FALSE);
      gtk_scrolled_window_set_propagate_natural_height(GTK_SCROLLED_WINDOW(widget), FALSE);
      gtk_scrolled_window_set_overlay_scrolling(GTK_SCROLLED_WINDOW(widget), TRUE);
      container = gtk_fixed_new();
      gtk_scrolled_window_set_child(GTK_SCROLLED_WINDOW(widget), container);
      flags |= NS_MASON_NODE_CLIPS;
      break;

    case NS_MASON_LINUX_OP_INPUT:
      widget = gtk_entry_new();
      flags |= NS_MASON_NODE_INTERACTIVE | NS_MASON_NODE_CUSTOM_MEASURE;
      needs_measure = TRUE;
      break;

    case NS_MASON_LINUX_OP_TEXTAREA:
      widget = gtk_text_view_new();
      gtk_text_view_set_wrap_mode(GTK_TEXT_VIEW(widget), GTK_WRAP_WORD_CHAR);
      flags |= NS_MASON_NODE_INTERACTIVE | NS_MASON_NODE_CUSTOM_MEASURE;
      needs_measure = TRUE;
      break;

    case NS_MASON_LINUX_OP_BUTTON:
      widget = gtk_button_new();
      flags |= NS_MASON_NODE_INTERACTIVE | NS_MASON_NODE_CUSTOM_MEASURE;
      needs_measure = TRUE;
      break;

    case NS_MASON_LINUX_OP_VIEW:
    default:
      widget = gtk_fixed_new();
      container = widget;
      break;
  }

  if (!widget) return 0u;
  g_object_ref_sink(widget);

  NsMasonNode *node = g_new0(NsMasonNode, 1);
  node->engine = engine;
  node->id = id;
  node->opcode = opcode;
  node->widget = widget;
  node->container = container;
  node->req_w = -1;
  node->req_h = -1;
  node->explicit_opacity = 1.0f;
  node->scroll_show_indicator = TRUE;
  node->input_editable = TRUE;
  node->input_multiline = (opcode == NS_MASON_LINUX_OP_TEXTAREA);
  node->input_rows = 3;
  node->children = g_array_new(FALSE, FALSE, sizeof(uint32_t));
  g_snprintf(node->css_class, sizeof(node->css_class), "ns-mv2-%u-%u", engine->engine_tag, id);
  gtk_widget_add_css_class(widget, node->css_class);

  uint8_t layout_mode = NS_MASON_LAYOUT_CSS_FLEX;

  if (ns_mason_create_node(engine->core, id, layout_mode, flags) != NS_MASON_OK) {
    free_node_resources(node);
    return 0u;
  }

  if (opcode == NS_MASON_LINUX_OP_SCROLL) {
    ns_mason_set_style_i32(engine->core, id, NS_MASON_PROP_FLEX_DIRECTION, NS_MASON_FLEX_COLUMN);
    ns_mason_set_style_i32(engine->core, id, NS_MASON_PROP_ORIENTATION, NS_MASON_ORIENTATION_VERTICAL);
    ns_mason_set_style_i32(engine->core, id, NS_MASON_PROP_OVERFLOW_X, NS_MASON_OVERFLOW_HIDDEN);
    ns_mason_set_style_i32(engine->core, id, NS_MASON_PROP_OVERFLOW_Y, NS_MASON_OVERFLOW_SCROLL);
  }

  if (needs_measure) {
    ns_mason_set_measure_callback(engine->core, id, mason_measure_cb, node);
  }

  g_hash_table_insert(engine->nodes, GUINT_TO_POINTER(id), node);
  return id;
}

NS_MASON_LINUX_API uint32_t ns_mason_linux_adopt_widget(NsMasonLinuxEngine *engine, void *gtk_widget) {
  if (!engine || !engine->core || !gtk_widget || !GTK_IS_WIDGET(gtk_widget)) return 0u;

  uint32_t id = engine->next_node_id++;
  if (id == 0u) id = engine->next_node_id++;

  GtkWidget *w = GTK_WIDGET(gtk_widget);
  g_object_ref_sink(w);

  NsMasonNode *node = g_new0(NsMasonNode, 1);
  node->engine = engine;
  node->id = id;
  node->opcode = 0u;
  node->is_adopted = TRUE;
  node->widget = w;
  node->container = GTK_IS_FIXED(w) ? w : NULL;
  node->req_w = -1;
  node->req_h = -1;
  node->explicit_opacity = 1.0f;
  node->children = g_array_new(FALSE, FALSE, sizeof(uint32_t));
  g_snprintf(node->css_class, sizeof(node->css_class), "ns-mv2-%u-%u", engine->engine_tag, id);
  gtk_widget_add_css_class(w, node->css_class);

  uint32_t flags = NS_MASON_NODE_HAS_PAINT | NS_MASON_NODE_CUSTOM_MEASURE;
  if (ns_mason_create_node(engine->core, id, NS_MASON_LAYOUT_CSS_FLEX, flags) != NS_MASON_OK) {
    free_node_resources(node);
    return 0u;
  }
  ns_mason_set_measure_callback(engine->core, id, mason_measure_cb, node);

  g_hash_table_insert(engine->nodes, GUINT_TO_POINTER(id), node);
  return id;
}

NS_MASON_LINUX_API void ns_mason_linux_destroy_node(NsMasonLinuxEngine *engine, uint32_t node_id) {
  NsMasonNode *node = find_node(engine, node_id);
  if (!node) return;

  /* Detach from parent's child list */
  if (node->parent_id != 0u) {
    ns_mason_linux_remove_child(engine, node->parent_id, node_id);
  }

  /* Clear parent pointers of any remaining children */
  if (node->children) {
    for (guint i = 0; i < node->children->len; ++i) {
      uint32_t cid = g_array_index(node->children, uint32_t, i);
      NsMasonNode *child = find_node(engine, cid);
      if (child) {
        child->parent_id = 0u;
        if (child->widget) unparent_widget_safe(child->widget);
      }
    }
  }

  /* Clear any pointer captures held by this node */
  if (engine->pointer_captures) {
    GHashTableIter iter;
    gpointer key, val;
    g_hash_table_iter_init(&iter, engine->pointer_captures);
    while (g_hash_table_iter_next(&iter, &key, &val)) {
      if (GPOINTER_TO_UINT(val) == node_id) {
        g_hash_table_iter_remove(&iter);
      }
    }
  }

  ns_mason_destroy_node(engine->core, node_id);
  g_hash_table_remove(engine->nodes, GUINT_TO_POINTER(node_id));
  free_node_resources(node);
}

NS_MASON_LINUX_API void *ns_mason_linux_get_widget(NsMasonLinuxEngine *engine, uint32_t node_id) {
  NsMasonNode *node = find_node(engine, node_id);
  return node ? (void *)node->widget : NULL;
}

static void remove_id_from_garray(GArray *arr, uint32_t target) {
  if (!arr) return;
  for (guint i = 0; i < arr->len; ++i) {
    if (g_array_index(arr, uint32_t, i) == target) {
      g_array_remove_index(arr, i);
      return;
    }
  }
}

static GtkWidget *ensure_parent_container(NsMasonNode *parent) {
  if (!parent) return NULL;
  if (parent->container) return parent->container;
  /* Allow <button> to host arbitrary Mason child trees inside a real GtkButton */
  if (parent->opcode == NS_MASON_LINUX_OP_BUTTON && parent->widget && GTK_IS_BUTTON(parent->widget)) {
    parent->container = gtk_fixed_new();
    gtk_button_set_child(GTK_BUTTON(parent->widget), parent->container);
    ns_mason_set_measure_callback(parent->engine->core, parent->id, NULL, NULL);
    return parent->container;
  }
  return NULL;
}

NS_MASON_LINUX_API void ns_mason_linux_insert_child(
  NsMasonLinuxEngine *engine,
  uint32_t parent_id,
  uint32_t child_id,
  int32_t index
) {
  NsMasonNode *parent = find_node(engine, parent_id);
  NsMasonNode *child = find_node(engine, child_id);
  if (!parent || !child || parent_id == child_id) return;

  GtkWidget *target_fixed = ensure_parent_container(parent);
  if (!target_fixed || !GTK_IS_FIXED(target_fixed)) return;

  if (child->parent_id != 0u) {
    ns_mason_linux_remove_child(engine, child->parent_id, child_id);
  }

  if (index < 0 || (guint)index >= parent->children->len) {
    ns_mason_append_child(engine->core, parent_id, child_id);
    g_array_append_val(parent->children, child_id);
  } else {
    uint32_t ref_id = g_array_index(parent->children, uint32_t, (guint)index);
    ns_mason_insert_before(engine->core, parent_id, child_id, ref_id);
    g_array_insert_val(parent->children, (guint)index, child_id);
  }

  child->parent_id = parent_id;
  if (child->widget) {
    unparent_widget_safe(child->widget);
    gtk_fixed_put(GTK_FIXED(target_fixed), child->widget, (double)child->x, (double)child->y);
  }
}

NS_MASON_LINUX_API void ns_mason_linux_append_child(
  NsMasonLinuxEngine *engine,
  uint32_t parent_id,
  uint32_t child_id
) {
  ns_mason_linux_insert_child(engine, parent_id, child_id, -1);
}

NS_MASON_LINUX_API void ns_mason_linux_remove_child(
  NsMasonLinuxEngine *engine,
  uint32_t parent_id,
  uint32_t child_id
) {
  NsMasonNode *parent = find_node(engine, parent_id);
  NsMasonNode *child = find_node(engine, child_id);
  if (!parent || !child) return;

  ns_mason_remove_child(engine->core, parent_id, child_id);
  remove_id_from_garray(parent->children, child_id);
  if (child->parent_id == parent_id) {
    child->parent_id = 0u;
  }
  if (child->widget) {
    unparent_widget_safe(child->widget);
  }
}

NS_MASON_LINUX_API void ns_mason_linux_set_root(NsMasonLinuxEngine *engine, uint32_t node_id) {
  if (!engine || !engine->core) return;

  if (engine->root_id != 0u && engine->root_id != node_id) {
    NsMasonNode *old_root = find_node(engine, engine->root_id);
    if (old_root && old_root->widget && engine->root_tick_id != 0u) {
      gtk_widget_remove_tick_callback(old_root->widget, engine->root_tick_id);
    }
    ns_mason_set_node_flags(engine->core, engine->root_id, 0u, NS_MASON_NODE_IS_ROOT);
    engine->root_tick_id = 0u;
  }

  engine->root_id = node_id;
  engine->last_root_w = 0.0f;
  engine->last_root_h = 0.0f;

  NsMasonNode *root = find_node(engine, node_id);
  if (root && root->widget) {
    ns_mason_set_node_flags(engine->core, node_id, NS_MASON_NODE_IS_ROOT, 0u);
    engine->root_tick_id = gtk_widget_add_tick_callback(root->widget, on_root_tick, engine, NULL);
  }
}

NS_MASON_LINUX_API void ns_mason_linux_mark_dirty(NsMasonLinuxEngine *engine, uint32_t node_id) {
  if (!engine || !engine->core || node_id == 0u) return;
  ns_mason_mark_dirty(engine->core, node_id);
}

static void sync_subtree_scroll_and_zorder(NsMasonLinuxEngine *engine, uint32_t node_id) {
  NsMasonNode *node = find_node(engine, node_id);
  if (!node) return;

  if (node->css_dirty) {
    rebuild_node_css(node);
  }

  if (node->children && node->children->len > 0u) {
    /* Reorder in GtkFixed paint order when any child has z-index OR when resetting back to 0 */
    gboolean has_z = FALSE;
    for (guint i = 0; i < node->children->len; ++i) {
      uint32_t cid = g_array_index(node->children, uint32_t, i);
      NsMasonNode *child = find_node(engine, cid);
      if (child && child->has_visual && (child->visual.visual_flags & NS_MASON_VISUAL_HAS_Z_INDEX) != 0u) {
        has_z = TRUE;
        break;
      }
    }
    if ((has_z || node->children_reordered_by_z) && node->container && GTK_IS_FIXED(node->container)) {
      uint32_t need = node->children->len;
      if (need > engine->zorder_cap) {
        engine->zorder_cap = need * 2u;
        engine->zorder_buf = g_renew(uint32_t, engine->zorder_buf, engine->zorder_cap);
      }
      int32_t count = ns_mason_get_paint_order(engine->core, node_id, engine->zorder_buf, engine->zorder_cap);
      GtkWidget *prev = NULL;
      for (int32_t i = 0; i < count; ++i) {
        NsMasonNode *ch = find_node(engine, engine->zorder_buf[i]);
        if (ch && ch->widget && gtk_widget_get_parent(ch->widget) == node->container) {
          gtk_widget_insert_after(ch->widget, node->container, prev);
          prev = ch->widget;
        }
      }
      node->children_reordered_by_z = has_z;
    }

    for (guint i = 0; i < node->children->len; ++i) {
      uint32_t cid = g_array_index(node->children, uint32_t, i);
      sync_subtree_scroll_and_zorder(engine, cid);
    }
  }

  if (node->widget && GTK_IS_SCROLLED_WINDOW(node->widget)) {
    sync_scroll_adjustments(node);
  }
}

NS_MASON_LINUX_API void ns_mason_linux_layout_root(
  NsMasonLinuxEngine *engine,
  uint32_t root_id,
  float width,
  float height
) {
  if (!engine || !engine->core) return;
  uint32_t target_root = root_id != 0u ? root_id : engine->root_id;
  NsMasonNode *root = find_node(engine, target_root);
  if (!root) return;

  engine->last_root_w = width;
  engine->last_root_h = height;

  if (!root->has_css_width && isfinite(width) && width > 0.0f) {
    ns_mason_set_style_f32(engine->core, target_root, NS_MASON_PROP_WIDTH, width, NS_MASON_UNIT_POINTS);
  }
  if (!root->has_css_height && isfinite(height) && height > 0.0f) {
    ns_mason_set_style_f32(engine->core, target_root, NS_MASON_PROP_HEIGHT, height, NS_MASON_UNIT_POINTS);
  }

  float scale = 1.0f;
  if (root->widget) {
    int sf = gtk_widget_get_scale_factor(root->widget);
    if (sf > 0) scale = (float)sf;
  }
  ns_mason_set_viewport_basis(engine->core, width, height, 16.0f, scale);

  int32_t dirty = ns_mason_compute_and_collect(
    engine->core, target_root, width, height, engine->rect_buf, engine->rect_cap
  );
  if (dirty < 0) return;

  if ((uint32_t)dirty > engine->rect_cap) {
    engine->rect_cap = (uint32_t)dirty + 64u;
    engine->rect_buf = g_renew(ns_layout_rect_t, engine->rect_buf, engine->rect_cap);
    dirty = ns_mason_compute_and_collect(
      engine->core, target_root, width, height, engine->rect_buf, engine->rect_cap
    );
    if (dirty < 0) return;
  }

  typedef struct LayoutChangedEntry {
    uint32_t id;
    float x;
    float y;
    float width;
    float height;
  } LayoutChangedEntry;
  GArray *layout_events = NULL;

  for (int32_t i = 0; i < dirty; ++i) {
    const ns_layout_rect_t *r = &engine->rect_buf[i];
    NsMasonNode *node = find_node(engine, r->node_id);
    if (!node || !node->widget) continue;

    gboolean had_layout = node->has_layout;
    float prev_w = node->width;
    float prev_h = node->height;

    node->x = r->x;
    node->y = r->y;
    node->width = r->width;
    node->height = r->height;
    node->has_layout = TRUE;

    gboolean collapsed = ((r->flags & NS_MASON_RECT_COLLAPSED) != 0u) ||
                         (node->has_visual && node->visual.visibility == NS_MASON_VISIBILITY_COLLAPSE);
    gtk_widget_set_visible(node->widget, collapsed ? FALSE : TRUE);

    int iw = (int)lroundf(r->width > 0.0f ? r->width : 0.0f);
    int ih = (int)lroundf(r->height > 0.0f ? r->height : 0.0f);
    node->req_w = iw;
    node->req_h = ih;
    gtk_widget_set_size_request(node->widget, iw, ih);

    GtkWidget *parent_w = gtk_widget_get_parent(node->widget);
    if (parent_w && GTK_IS_FIXED(parent_w)) {
      gtk_fixed_move(
        GTK_FIXED(parent_w),
        node->widget,
        (double)lroundf(r->x),
        (double)lroundf(r->y)
      );
    }

    /* Percentage transform translations depend on final box width/height */
    if (node->has_visual &&
        (node->visual.visual_flags & NS_MASON_VISUAL_HAS_TRANSFORM) != 0u &&
        (fabsf(node->visual.transform.translate_pct_x) > 1e-5f ||
         fabsf(node->visual.transform.translate_pct_y) > 1e-5f)) {
      node->css_dirty = TRUE;
    }

    /* Record layoutChanged event when arranged size changes */
    if ((node->event_mask & NS_MASON_LINUX_EVENT_LAYOUT) != 0u &&
        (!had_layout || fabsf(r->width - prev_w) > 0.5f || fabsf(r->height - prev_h) > 0.5f)) {
      if (!layout_events) {
        layout_events = g_array_new(FALSE, FALSE, sizeof(LayoutChangedEntry));
      }
      LayoutChangedEntry ev = { r->node_id, r->x, r->y, r->width, r->height };
      g_array_append_val(layout_events, ev);
    }
  }

  sync_subtree_scroll_and_zorder(engine, target_root);

  if (layout_events) {
    for (guint i = 0; i < layout_events->len; ++i) {
      if (engine->destroying) break;
      const LayoutChangedEntry *ev = &g_array_index(layout_events, LayoutChangedEntry, i);
      if (!find_node(engine, ev->id)) continue;
      char buf[160];
      g_snprintf(
        buf, sizeof(buf),
        "{\"x\":%.2f,\"y\":%.2f,\"width\":%.2f,\"height\":%.2f}",
        (double)ev->x, (double)ev->y, (double)ev->width, (double)ev->height
      );
      emit_event(engine, ev->id, "layoutChanged", buf);
    }
    g_array_free(layout_events, TRUE);
  }
}

NS_MASON_LINUX_API void ns_mason_linux_apply_css_block(
  NsMasonLinuxEngine *engine,
  uint32_t node_id,
  const char *css_block
) {
  NsMasonNode *node = find_node(engine, node_id);
  if (!node || !css_block) return;

  char *prev_css_font = node->css_font_family ? g_strdup(node->css_font_family) : NULL;
  size_t len = strlen(css_block);
  int32_t layout_changed = ns_mason_apply_css_block_ex(engine->core, node_id, css_block, len);
  scan_css_block_extras(node, css_block);
  gboolean font_family_changed = (g_strcmp0(prev_css_font, node->css_font_family) != 0);
  g_free(prev_css_font);

  ns_visual_style_t vis;
  memset(&vis, 0, sizeof(vis));
  if (ns_mason_get_visual_style(engine->core, node_id, &vis) == NS_MASON_OK) {
    node->has_visual = TRUE;
    node->visual = vis;

    /* Opacity & visibility */
    float eff_opacity = node->has_explicit_opacity
      ? node->explicit_opacity
      : ((vis.visual_flags & NS_MASON_VISUAL_HAS_OPACITY) != 0u ? clamp_f(vis.opacity, 0.0f, 1.0f) : 1.0f);

    if (vis.visibility == NS_MASON_VISIBILITY_COLLAPSE) {
      gtk_widget_set_visible(node->widget, FALSE);
    } else if (vis.visibility == NS_MASON_VISIBILITY_HIDDEN) {
      gtk_widget_set_visible(node->widget, TRUE);
      gtk_widget_set_opacity(node->widget, 0.0);
    } else {
      gtk_widget_set_visible(node->widget, TRUE);
      gtk_widget_set_opacity(node->widget, (double)eff_opacity);
    }

    /* pointer-events */
    gtk_widget_set_can_target(
      node->widget,
      vis.pointer_events == NS_MASON_POINTER_EVENTS_NONE ? FALSE : TRUE
    );

    /* cursor */
    const char *cname = cursor_name_from_enum(vis.cursor);
    if (cname) {
      GdkCursor *cursor = gdk_cursor_new_from_name(cname, NULL);
      gtk_widget_set_cursor(node->widget, cursor);
      if (cursor) g_object_unref(cursor);
    } else {
      gtk_widget_set_cursor(node->widget, NULL);
    }

    /* object-fit on GtkPicture */
    if (GTK_IS_PICTURE(node->widget)) {
      GtkContentFit fit = GTK_CONTENT_FIT_CONTAIN;
      switch (vis.object_fit) {
        case NS_MASON_OBJECT_FIT_FILL:       fit = GTK_CONTENT_FIT_FILL; break;
        case NS_MASON_OBJECT_FIT_COVER:      fit = GTK_CONTENT_FIT_COVER; break;
        case NS_MASON_OBJECT_FIT_SCALE_DOWN: fit = GTK_CONTENT_FIT_SCALE_DOWN; break;
        case NS_MASON_OBJECT_FIT_CONTAIN:
        case NS_MASON_OBJECT_FIT_NONE:
        default:                             fit = GTK_CONTENT_FIT_CONTAIN; break;
      }
      gtk_picture_set_content_fit(GTK_PICTURE(node->widget), fit);
    }

    /* Text Pango attributes & re-measure dirtying only when layout/typography actually changed */
    if (GTK_IS_LABEL(node->widget)) {
      apply_label_pango_and_text(node);
      if (layout_changed > 0 || font_family_changed) {
        ns_mason_mark_dirty(engine->core, node_id);
      }
    }
  }

  apply_widget_clip_state(node);
  node->css_dirty = TRUE;
  rebuild_node_css(node);
}

NS_MASON_LINUX_API void ns_mason_linux_set_opacity(
  NsMasonLinuxEngine *engine,
  uint32_t node_id,
  float opacity
) {
  NsMasonNode *node = find_node(engine, node_id);
  if (!node || !node->widget) return;
  node->has_explicit_opacity = TRUE;
  node->explicit_opacity = clamp_f(opacity, 0.0f, 1.0f);
  if (!node->has_visual || node->visual.visibility != NS_MASON_VISIBILITY_HIDDEN) {
    gtk_widget_set_opacity(node->widget, (double)node->explicit_opacity);
  }
}

NS_MASON_LINUX_API void ns_mason_linux_set_clip(
  NsMasonLinuxEngine *engine,
  uint32_t node_id,
  int32_t clip
) {
  NsMasonNode *node = find_node(engine, node_id);
  if (!node || !node->widget) return;
  node->has_explicit_clip = TRUE;
  node->explicit_clip = (clip != 0);
  apply_widget_clip_state(node);
}

NS_MASON_LINUX_API void ns_mason_linux_set_transform(
  NsMasonLinuxEngine *engine,
  uint32_t node_id,
  float tx,
  float ty,
  float sx,
  float sy,
  float rot_deg
) {
  NsMasonNode *node = find_node(engine, node_id);
  if (!node || !node->widget) return;
  gboolean is_identity = fabsf(tx) < 1e-4f && fabsf(ty) < 1e-4f &&
                         fabsf(sx - 1.0f) < 1e-4f && fabsf(sy - 1.0f) < 1e-4f &&
                         fabsf(rot_deg) < 1e-4f;
  node->has_explicit_transform = !is_identity;
  node->tf_tx = tx;
  node->tf_ty = ty;
  node->tf_sx = sx;
  node->tf_sy = sy;
  node->tf_rot = rot_deg;
  node->css_dirty = TRUE;
  rebuild_node_css(node);
}

NS_MASON_LINUX_API void ns_mason_linux_set_text(
  NsMasonLinuxEngine *engine,
  uint32_t node_id,
  const char *text
) {
  NsMasonNode *node = find_node(engine, node_id);
  if (!node || !node->widget) return;

  const char *safe = text ? text : "";
  if (node->text && strcmp(node->text, safe) == 0) {
    return;
  }
  g_free(node->text);
  node->text = g_strdup(safe);

  if (GTK_IS_LABEL(node->widget)) {
    apply_label_pango_and_text(node);
    ns_mason_mark_dirty(engine->core, node_id);
  } else if (GTK_IS_BUTTON(node->widget)) {
    if (!node->container) {
      gtk_button_set_label(GTK_BUTTON(node->widget), safe);
      ns_mason_mark_dirty(engine->core, node_id);
    }
  } else if (GTK_IS_EDITABLE(node->widget)) {
    ns_mason_linux_set_input_text(engine, node_id, safe);
  } else if (GTK_IS_TEXT_VIEW(node->widget)) {
    ns_mason_linux_set_input_text(engine, node_id, safe);
  }
}

NS_MASON_LINUX_API void ns_mason_linux_set_font_family(
  NsMasonLinuxEngine *engine,
  uint32_t node_id,
  const char *font_family
) {
  NsMasonNode *node = find_node(engine, node_id);
  if (!node || !node->widget) return;
  g_free(node->font_family);
  node->font_family = (font_family && font_family[0] != '\0') ? g_strdup(font_family) : NULL;
  node->font_family_explicit_wins = (node->font_family != NULL);

  if (GTK_IS_LABEL(node->widget)) {
    apply_label_pango_and_text(node);
    ns_mason_mark_dirty(engine->core, node_id);
  }
  node->css_dirty = TRUE;
  rebuild_node_css(node);
}

static char *resolve_image_file_path(const char *src) {
  if (!src || src[0] == '\0') return NULL;

  /* 1. file:// URI -> decode percent-encoding (%20, UTF-8) via GLib */
  if (g_str_has_prefix(src, "file://")) {
    GError *uri_err = NULL;
    char *decoded = g_filename_from_uri(src, NULL, &uri_err);
    if (uri_err) g_error_free(uri_err);
    if (decoded) return decoded;
    char *unesc = g_uri_unescape_string(src + 7, NULL);
    return unesc ? unesc : g_strdup(src + 7);
  }

  /* 2. NativeScript ~/ app-root relative path */
  if (src[0] == '~' && (src[1] == '/' || src[1] == '\\')) {
    const char *rel = src + 2;
    const char *exe_dir = get_executable_dir();
    char *cwd = g_get_current_dir();
    char *cands[5] = {
      exe_dir ? g_build_filename(exe_dir, "app", rel, NULL) : NULL,
      exe_dir ? g_build_filename(exe_dir, rel, NULL) : NULL,
      cwd ? g_build_filename(cwd, "app", rel, NULL) : NULL,
      cwd ? g_build_filename(cwd, rel, NULL) : NULL,
      cwd ? g_build_filename(cwd, "src", rel, NULL) : NULL,
    };
    char *picked = NULL;
    for (size_t i = 0; i < G_N_ELEMENTS(cands); ++i) {
      if (cands[i] && g_file_test(cands[i], G_FILE_TEST_EXISTS)) {
        picked = g_strdup(cands[i]);
        break;
      }
    }
    if (!picked) {
      picked = cands[0] ? g_strdup(cands[0]) : g_strdup(rel);
    }
    for (size_t i = 0; i < G_N_ELEMENTS(cands); ++i) g_free(cands[i]);
    g_free(cwd);
    return picked;
  }

  /* 3. Absolute path */
  if (g_path_is_absolute(src)) {
    return g_strdup(src);
  }

  /* 4. Relative path: check direct path, then app/exe dirs */
  if (g_file_test(src, G_FILE_TEST_EXISTS)) {
    return g_strdup(src);
  }
  const char *exe_dir = get_executable_dir();
  char *cwd = g_get_current_dir();
  char *cands[3] = {
    exe_dir ? g_build_filename(exe_dir, "app", src, NULL) : NULL,
    exe_dir ? g_build_filename(exe_dir, src, NULL) : NULL,
    cwd ? g_build_filename(cwd, "app", src, NULL) : NULL,
  };
  char *picked = NULL;
  for (size_t i = 0; i < G_N_ELEMENTS(cands); ++i) {
    if (cands[i] && g_file_test(cands[i], G_FILE_TEST_EXISTS)) {
      picked = g_strdup(cands[i]);
      break;
    }
  }
  if (!picked) picked = g_strdup(src);
  for (size_t i = 0; i < G_N_ELEMENTS(cands); ++i) g_free(cands[i]);
  g_free(cwd);
  return picked;
}

NS_MASON_LINUX_API void ns_mason_linux_set_image_src(
  NsMasonLinuxEngine *engine,
  uint32_t node_id,
  const char *src
) {
  NsMasonNode *node = find_node(engine, node_id);
  if (!node || !node->widget || !GTK_IS_PICTURE(node->widget)) return;

  g_free(node->image_src);
  node->image_src = src ? g_strdup(src) : NULL;
  node->image_nat_w = 0.0f;
  node->image_nat_h = 0.0f;

  if (!src || src[0] == '\0') {
    gtk_picture_set_paintable(GTK_PICTURE(node->widget), NULL);
    ns_mason_mark_dirty(engine->core, node_id);
    return;
  }

  GdkTexture *texture = NULL;
  GError *err = NULL;

  if (g_str_has_prefix(src, "data:")) {
    uint8_t *bytes = NULL;
    size_t len = 0;
    if (decode_base64_data_uri(src, &bytes, &len)) {
      GBytes *gb = g_bytes_new_take(bytes, len);
      texture = gdk_texture_new_from_bytes(gb, &err);
      g_bytes_unref(gb);
    }
  } else {
    char *resolved_path = resolve_image_file_path(src);
    if (resolved_path) {
      texture = gdk_texture_new_from_filename(resolved_path, &err);
      g_free(resolved_path);
    }
  }

  if (err) {
    g_error_free(err);
  }

  if (texture) {
    node->image_nat_w = (float)gdk_texture_get_width(texture);
    node->image_nat_h = (float)gdk_texture_get_height(texture);
    gtk_picture_set_paintable(GTK_PICTURE(node->widget), GDK_PAINTABLE(texture));
    g_object_unref(texture);
  } else {
    gtk_picture_set_paintable(GTK_PICTURE(node->widget), NULL);
  }
  ns_mason_mark_dirty(engine->core, node_id);
}

NS_MASON_LINUX_API void ns_mason_linux_set_image_stretch(
  NsMasonLinuxEngine *engine,
  uint32_t node_id,
  const char *stretch
) {
  NsMasonNode *node = find_node(engine, node_id);
  if (!node || !node->widget || !GTK_IS_PICTURE(node->widget) || !stretch) return;

  GtkContentFit fit = GTK_CONTENT_FIT_CONTAIN;
  if (g_ascii_strcasecmp(stretch, "fill") == 0) {
    fit = GTK_CONTENT_FIT_FILL;
  } else if (g_ascii_strcasecmp(stretch, "aspectFill") == 0 || g_ascii_strcasecmp(stretch, "cover") == 0) {
    fit = GTK_CONTENT_FIT_COVER;
  } else if (g_ascii_strcasecmp(stretch, "none") == 0 ||
             g_ascii_strcasecmp(stretch, "scale-down") == 0 ||
             g_ascii_strcasecmp(stretch, "scaleDown") == 0) {
    fit = GTK_CONTENT_FIT_SCALE_DOWN;
  } else {
    fit = GTK_CONTENT_FIT_CONTAIN;
  }
  gtk_picture_set_content_fit(GTK_PICTURE(node->widget), fit);
}

NS_MASON_LINUX_API void ns_mason_linux_set_scroll_options(
  NsMasonLinuxEngine *engine,
  uint32_t node_id,
  const char *orientation,
  int32_t show_indicator
) {
  NsMasonNode *node = find_node(engine, node_id);
  if (!node || !node->widget || !GTK_IS_SCROLLED_WINDOW(node->widget)) return;

  int orient = 0; /* vertical */
  if (orientation) {
    if (g_ascii_strcasecmp(orientation, "horizontal") == 0) orient = 1;
    else if (g_ascii_strcasecmp(orientation, "both") == 0) orient = 2;
  }
  node->scroll_orientation = orient;
  node->scroll_show_indicator = (show_indicator != 0);

  GtkPolicyType hpol = GTK_POLICY_NEVER;
  GtkPolicyType vpol = GTK_POLICY_NEVER;
  GtkPolicyType active = node->scroll_show_indicator ? GTK_POLICY_AUTOMATIC : GTK_POLICY_EXTERNAL;
  if (orient == 1) {
    hpol = active;
    ns_mason_set_style_i32(engine->core, node_id, NS_MASON_PROP_FLEX_DIRECTION, NS_MASON_FLEX_ROW);
    ns_mason_set_style_i32(engine->core, node_id, NS_MASON_PROP_ORIENTATION, NS_MASON_ORIENTATION_HORIZONTAL);
    ns_mason_set_style_i32(engine->core, node_id, NS_MASON_PROP_OVERFLOW_X, NS_MASON_OVERFLOW_SCROLL);
    ns_mason_set_style_i32(engine->core, node_id, NS_MASON_PROP_OVERFLOW_Y, NS_MASON_OVERFLOW_HIDDEN);
  } else if (orient == 2) {
    hpol = active;
    vpol = active;
    ns_mason_set_style_i32(engine->core, node_id, NS_MASON_PROP_FLEX_DIRECTION, NS_MASON_FLEX_COLUMN);
    ns_mason_set_style_i32(engine->core, node_id, NS_MASON_PROP_ORIENTATION, NS_MASON_ORIENTATION_VERTICAL);
    ns_mason_set_style_i32(engine->core, node_id, NS_MASON_PROP_OVERFLOW_X, NS_MASON_OVERFLOW_SCROLL);
    ns_mason_set_style_i32(engine->core, node_id, NS_MASON_PROP_OVERFLOW_Y, NS_MASON_OVERFLOW_SCROLL);
  } else {
    vpol = active;
    ns_mason_set_style_i32(engine->core, node_id, NS_MASON_PROP_FLEX_DIRECTION, NS_MASON_FLEX_COLUMN);
    ns_mason_set_style_i32(engine->core, node_id, NS_MASON_PROP_ORIENTATION, NS_MASON_ORIENTATION_VERTICAL);
    ns_mason_set_style_i32(engine->core, node_id, NS_MASON_PROP_OVERFLOW_X, NS_MASON_OVERFLOW_HIDDEN);
    ns_mason_set_style_i32(engine->core, node_id, NS_MASON_PROP_OVERFLOW_Y, NS_MASON_OVERFLOW_SCROLL);
  }
  gtk_scrolled_window_set_policy(GTK_SCROLLED_WINDOW(node->widget), hpol, vpol);
}

NS_MASON_LINUX_API void ns_mason_linux_scroll_to(
  NsMasonLinuxEngine *engine,
  uint32_t node_id,
  float x,
  float y,
  int32_t animated
) {
  (void)animated;
  NsMasonNode *node = find_node(engine, node_id);
  if (!node || !node->widget || !GTK_IS_SCROLLED_WINDOW(node->widget)) return;

  sync_scroll_adjustments(node);
  GtkAdjustment *hadj = gtk_scrolled_window_get_hadjustment(GTK_SCROLLED_WINDOW(node->widget));
  GtkAdjustment *vadj = gtk_scrolled_window_get_vadjustment(GTK_SCROLLED_WINDOW(node->widget));

  node->suppress_signals = TRUE;
  if (hadj) {
    double max_x = gtk_adjustment_get_upper(hadj) - gtk_adjustment_get_page_size(hadj);
    if (max_x < 0.0) max_x = 0.0;
    double tx = (double)(x > 0.0f ? x : 0.0f);
    if (tx > max_x) tx = max_x;
    gtk_adjustment_set_value(hadj, tx);
  }
  if (vadj) {
    double max_y = gtk_adjustment_get_upper(vadj) - gtk_adjustment_get_page_size(vadj);
    if (max_y < 0.0) max_y = 0.0;
    double ty = (double)(y > 0.0f ? y : 0.0f);
    if (ty > max_y) ty = max_y;
    gtk_adjustment_set_value(vadj, ty);
  }
  node->suppress_signals = FALSE;
}

NS_MASON_LINUX_API void ns_mason_linux_get_scroll_offset(
  NsMasonLinuxEngine *engine,
  uint32_t node_id,
  float *out_x,
  float *out_y
) {
  if (out_x) *out_x = 0.0f;
  if (out_y) *out_y = 0.0f;
  NsMasonNode *node = find_node(engine, node_id);
  if (!node || !node->widget || !GTK_IS_SCROLLED_WINDOW(node->widget)) return;

  GtkAdjustment *hadj = gtk_scrolled_window_get_hadjustment(GTK_SCROLLED_WINDOW(node->widget));
  GtkAdjustment *vadj = gtk_scrolled_window_get_vadjustment(GTK_SCROLLED_WINDOW(node->widget));
  if (out_x && hadj) *out_x = (float)gtk_adjustment_get_value(hadj);
  if (out_y && vadj) *out_y = (float)gtk_adjustment_get_value(vadj);
}

NS_MASON_LINUX_API void ns_mason_linux_set_input_text(
  NsMasonLinuxEngine *engine,
  uint32_t node_id,
  const char *text
) {
  NsMasonNode *node = find_node(engine, node_id);
  if (!node || !node->widget) return;

  const char *safe = text ? text : "";
  g_free(node->text);
  node->text = g_strdup(safe);

  if (GTK_IS_EDITABLE(node->widget)) {
    const char *cur = gtk_editable_get_text(GTK_EDITABLE(node->widget));
    if (!cur || strcmp(cur, safe) != 0) {
      node->suppress_signals = TRUE;
      gtk_editable_set_text(GTK_EDITABLE(node->widget), safe);
      node->suppress_signals = FALSE;
    }
  } else if (GTK_IS_TEXT_VIEW(node->widget)) {
    GtkTextBuffer *buf = gtk_text_view_get_buffer(GTK_TEXT_VIEW(node->widget));
    if (buf) {
      node->suppress_signals = TRUE;
      gtk_text_buffer_set_text(buf, safe, -1);
      node->suppress_signals = FALSE;
    }
  }
}

NS_MASON_LINUX_API void ns_mason_linux_set_input_hint(
  NsMasonLinuxEngine *engine,
  uint32_t node_id,
  const char *hint
) {
  NsMasonNode *node = find_node(engine, node_id);
  if (!node || !node->widget) return;

  const char *safe = hint ? hint : "";
  g_free(node->hint);
  node->hint = g_strdup(safe);

  if (GTK_IS_ENTRY(node->widget)) {
    gtk_entry_set_placeholder_text(GTK_ENTRY(node->widget), safe);
  }
}

NS_MASON_LINUX_API void ns_mason_linux_set_input_props(
  NsMasonLinuxEngine *engine,
  uint32_t node_id,
  const char *text,
  const char *hint,
  int32_t editable,
  int32_t secure,
  int32_t multiline,
  int32_t rows
) {
  NsMasonNode *node = find_node(engine, node_id);
  if (!node || !node->widget) return;

  node->input_editable = (editable != 0);
  node->input_secure = (secure != 0);
  node->input_multiline = (multiline != 0);
  if (rows > 0) node->input_rows = rows;

  if (text != NULL) {
    ns_mason_linux_set_input_text(engine, node_id, text);
  }
  if (hint != NULL) {
    ns_mason_linux_set_input_hint(engine, node_id, hint);
  }

  if (GTK_IS_ENTRY(node->widget)) {
    gtk_editable_set_editable(GTK_EDITABLE(node->widget), node->input_editable ? TRUE : FALSE);
    gtk_entry_set_visibility(GTK_ENTRY(node->widget), node->input_secure ? FALSE : TRUE);
    if (node->input_secure) {
      gtk_entry_set_invisible_char(GTK_ENTRY(node->widget), 0x2022u);
    }
  } else if (GTK_IS_TEXT_VIEW(node->widget)) {
    gtk_text_view_set_editable(GTK_TEXT_VIEW(node->widget), node->input_editable ? TRUE : FALSE);
    ns_mason_mark_dirty(engine->core, node_id);
  }
}

NS_MASON_LINUX_API void ns_mason_linux_focus_node(NsMasonLinuxEngine *engine, uint32_t node_id) {
  NsMasonNode *node = find_node(engine, node_id);
  if (!node || !node->widget) return;
  gtk_widget_set_focusable(node->widget, TRUE);
  gtk_widget_grab_focus(node->widget);
}

NS_MASON_LINUX_API void ns_mason_linux_blur_node(NsMasonLinuxEngine *engine, uint32_t node_id) {
  NsMasonNode *node = find_node(engine, node_id);
  if (!node || !node->widget) return;
  GtkRoot *root = gtk_widget_get_root(node->widget);
  if (root && GTK_IS_WINDOW(root)) {
    GtkWidget *cur = gtk_window_get_focus(GTK_WINDOW(root));
    if (cur == node->widget || (cur && gtk_widget_is_ancestor(cur, node->widget))) {
      gtk_window_set_focus(GTK_WINDOW(root), NULL);
    }
  }
}

NS_MASON_LINUX_API int32_t ns_mason_linux_get_rect(
  NsMasonLinuxEngine *engine,
  uint32_t node_id,
  NsMasonLinuxRect *out_rect
) {
  if (!engine || !engine->core || !out_rect) return 0;
  NsMasonNode *node = find_node(engine, node_id);
  if (!node) return 0;

  ns_layout_rect_t lr;
  memset(&lr, 0, sizeof(lr));
  if (ns_mason_get_rect(engine->core, node_id, &lr) != NS_MASON_OK) {
    return 0;
  }

  /* Accumulate root-relative coordinates (matching getBoundingClientRect) */
  float abs_x = lr.x;
  float abs_y = lr.y;
  uint32_t cur_parent = node->parent_id;
  int guard = 0;
  while (cur_parent != 0u && guard++ < 512) {
    NsMasonNode *p = find_node(engine, cur_parent);
    if (!p) break;
    if (p->widget && GTK_IS_SCROLLED_WINDOW(p->widget)) {
      GtkAdjustment *hadj = gtk_scrolled_window_get_hadjustment(GTK_SCROLLED_WINDOW(p->widget));
      GtkAdjustment *vadj = gtk_scrolled_window_get_vadjustment(GTK_SCROLLED_WINDOW(p->widget));
      if (hadj) abs_x -= (float)gtk_adjustment_get_value(hadj);
      if (vadj) abs_y -= (float)gtk_adjustment_get_value(vadj);
    }
    ns_layout_rect_t plr;
    memset(&plr, 0, sizeof(plr));
    if (ns_mason_get_rect(engine->core, cur_parent, &plr) == NS_MASON_OK) {
      abs_x += plr.x;
      abs_y += plr.y;
    }
    if (cur_parent == engine->root_id) break;
    cur_parent = p->parent_id;
  }

  out_rect->x = abs_x;
  out_rect->y = abs_y;
  out_rect->width = lr.width;
  out_rect->height = lr.height;
  return 1;
}

NS_MASON_LINUX_API int32_t ns_mason_linux_set_pointer_capture(
  NsMasonLinuxEngine *engine,
  uint32_t node_id,
  int32_t pointer_id
) {
  NsMasonNode *node = find_node(engine, node_id);
  if (!node || !engine->pointer_captures) return 0;
  g_hash_table_insert(
    engine->pointer_captures,
    GINT_TO_POINTER(pointer_id),
    GUINT_TO_POINTER(node_id)
  );
  return 1;
}

NS_MASON_LINUX_API void ns_mason_linux_release_pointer_capture(
  NsMasonLinuxEngine *engine,
  uint32_t node_id,
  int32_t pointer_id
) {
  if (!engine || !engine->pointer_captures) return;
  gpointer cur = g_hash_table_lookup(engine->pointer_captures, GINT_TO_POINTER(pointer_id));
  if (cur && (node_id == 0u || GPOINTER_TO_UINT(cur) == node_id)) {
    g_hash_table_remove(engine->pointer_captures, GINT_TO_POINTER(pointer_id));
  }
}

NS_MASON_LINUX_API void ns_mason_linux_set_event_callback(
  NsMasonLinuxEngine *engine,
  NsMasonLinuxEventCb cb,
  void *user_data
) {
  if (!engine) return;
  engine->event_cb = cb;
  engine->event_user_data = user_data;
}

NS_MASON_LINUX_API void ns_mason_linux_enable_events(
  NsMasonLinuxEngine *engine,
  uint32_t node_id,
  uint32_t event_mask
) {
  NsMasonNode *node = find_node(engine, node_id);
  if (!node || !node->widget) return;

  node->event_mask = event_mask;

  /* GtkButton tap uses native "clicked" signal exclusively (also handles keyboard activation) */
  if (GTK_IS_BUTTON(node->widget) && (event_mask & NS_MASON_LINUX_EVENT_TAP) != 0u &&
      !node->button_clicked_connected) {
    node->button_clicked_connected = TRUE;
    g_signal_connect(node->widget, "clicked", G_CALLBACK(on_button_clicked), node);
  }

  /* Click / Pointer / ContextMenu gesture (all mouse buttons: 0 -> listens to 1,2,3...) */
  const uint32_t click_bits =
    NS_MASON_LINUX_EVENT_TAP | NS_MASON_LINUX_EVENT_POINTER | NS_MASON_LINUX_EVENT_CONTEXTMENU;
  if ((event_mask & click_bits) != 0u && !node->click_gesture) {
    if (!GTK_IS_BUTTON(node->widget) ||
        (event_mask & (NS_MASON_LINUX_EVENT_POINTER | NS_MASON_LINUX_EVENT_CONTEXTMENU)) != 0u) {
      GtkGesture *g = gtk_gesture_click_new();
      gtk_gesture_single_set_button(GTK_GESTURE_SINGLE(g), 0u); /* ALL buttons! */
      g_signal_connect(g, "pressed", G_CALLBACK(on_click_pressed), node);
      g_signal_connect(g, "released", G_CALLBACK(on_click_released), node);
      g_signal_connect(g, "cancel", G_CALLBACK(on_click_cancel), node);
      gtk_widget_add_controller(node->widget, GTK_EVENT_CONTROLLER(g));
      node->click_gesture = g;
    }
  }

  /* Motion / Hover controller */
  if ((event_mask & (NS_MASON_LINUX_EVENT_POINTER_MOVE | NS_MASON_LINUX_EVENT_HOVER)) != 0u && !node->motion_ctrl) {
    GtkEventController *m = gtk_event_controller_motion_new();
    g_signal_connect(m, "enter", G_CALLBACK(on_motion_enter), node);
    g_signal_connect(m, "leave", G_CALLBACK(on_motion_leave), node);
    gtk_widget_add_controller(node->widget, m);
    node->motion_ctrl = m;
  }
  if ((event_mask & NS_MASON_LINUX_EVENT_POINTER_MOVE) != 0u && node->motion_ctrl && !node->motion_move_connected) {
    g_signal_connect(node->motion_ctrl, "motion", G_CALLBACK(on_motion_move), node);
    node->motion_move_connected = TRUE;
  }

  /* Wheel scroll controller */
  if ((event_mask & NS_MASON_LINUX_EVENT_WHEEL) != 0u && !node->scroll_ctrl) {
    GtkEventController *sc = gtk_event_controller_scroll_new(GTK_EVENT_CONTROLLER_SCROLL_BOTH_AXES);
    g_signal_connect(sc, "scroll", G_CALLBACK(on_wheel_scroll), node);
    gtk_widget_add_controller(node->widget, sc);
    node->scroll_ctrl = sc;
  }

  /* Focus / Blur controller */
  if ((event_mask & NS_MASON_LINUX_EVENT_FOCUS) != 0u && !node->focus_ctrl) {
    GtkEventController *fc = gtk_event_controller_focus_new();
    g_signal_connect(fc, "enter", G_CALLBACK(on_focus_enter), node);
    g_signal_connect(fc, "leave", G_CALLBACK(on_focus_leave), node);
    gtk_widget_add_controller(node->widget, fc);
    node->focus_ctrl = fc;
  }

  /* Input textChange / returnPress */
  if ((event_mask & NS_MASON_LINUX_EVENT_INPUT) != 0u && !node->input_signals_connected) {
    if (GTK_IS_ENTRY(node->widget)) {
      node->input_signals_connected = TRUE;
      g_signal_connect(node->widget, "changed", G_CALLBACK(on_entry_changed), node);
      g_signal_connect(node->widget, "activate", G_CALLBACK(on_entry_activate), node);
    } else if (GTK_IS_TEXT_VIEW(node->widget)) {
      GtkTextBuffer *buf = gtk_text_view_get_buffer(GTK_TEXT_VIEW(node->widget));
      if (buf) {
        node->input_signals_connected = TRUE;
        g_signal_connect(buf, "changed", G_CALLBACK(on_text_buffer_changed), node);
      }
    }
  }

  /* ScrollView adjustment value-changed */
  if ((event_mask & NS_MASON_LINUX_EVENT_SCROLL) != 0u &&
      !node->scroll_signals_connected &&
      GTK_IS_SCROLLED_WINDOW(node->widget)) {
    node->scroll_signals_connected = TRUE;
    GtkAdjustment *hadj = gtk_scrolled_window_get_hadjustment(GTK_SCROLLED_WINDOW(node->widget));
    GtkAdjustment *vadj = gtk_scrolled_window_get_vadjustment(GTK_SCROLLED_WINDOW(node->widget));
    if (hadj) g_signal_connect(hadj, "value-changed", G_CALLBACK(on_scroll_adj_changed), node);
    if (vadj) g_signal_connect(vadj, "value-changed", G_CALLBACK(on_scroll_adj_changed), node);
  }
}
