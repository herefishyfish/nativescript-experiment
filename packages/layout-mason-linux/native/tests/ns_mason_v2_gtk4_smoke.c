/*
 * Live WSL2 GTK4 verification program (`ns_mason_v2_gtk4_smoke`)
 *
 * Links dynamically against `libns_mason_v2_gtk4.so` and verifies real GTK4
 * widgets (`GtkFixed`, `GtkLabel`, `GtkPicture`, `GtkScrolledWindow`,
 * `GtkEntry`, `GtkTextView`, `GtkButton`, adopted `GtkSwitch`), Rust
 * `ns-mason-core` flexbox + CSS Grid + Pango text measurement, `GtkCssProvider`
 * visual styling, scrolling, input events, pointer capture, and clean teardown.
 */

#include "ns_mason_v2_linux.h"

#include <gtk/gtk.h>
#include <math.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

#define CHECK(cond, msg)                                                       \
  do {                                                                         \
    if (!(cond)) {                                                             \
      fprintf(stderr, "[FAIL] %s:%d: %s\n", __FILE__, __LINE__, (msg));        \
      return 1;                                                                \
    }                                                                          \
  } while (0)

#define CHECK_NEAR(actual, expected, eps, msg)                                 \
  do {                                                                         \
    float _a = (actual);                                                       \
    float _e = (expected);                                                     \
    if (fabsf(_a - _e) > (eps)) {                                              \
      fprintf(stderr, "[FAIL] %s:%d: %s (actual=%.2f expected=%.2f)\n",        \
              __FILE__, __LINE__, (msg), (double)_a, (double)_e);              \
      return 1;                                                                \
    }                                                                          \
  } while (0)

typedef struct EventLog {
  int tap_count;
  int text_change_count;
  int return_press_count;
  int scroll_count;
  int layout_changed_count;
  char last_text_payload[256];
  char last_scroll_payload[256];
  char last_layout_payload[256];
} EventLog;

static void on_event(uint32_t node_id, const char *event_type, const char *payload_json, void *user_data) {
  EventLog *log = (EventLog *)user_data;
  (void)node_id;
  if (strcmp(event_type, "tap") == 0) {
    log->tap_count++;
  } else if (strcmp(event_type, "textChange") == 0) {
    log->text_change_count++;
    g_strlcpy(log->last_text_payload, payload_json ? payload_json : "", sizeof(log->last_text_payload));
  } else if (strcmp(event_type, "returnPress") == 0) {
    log->return_press_count++;
  } else if (strcmp(event_type, "scroll") == 0) {
    log->scroll_count++;
    g_strlcpy(log->last_scroll_payload, payload_json ? payload_json : "", sizeof(log->last_scroll_payload));
  } else if (strcmp(event_type, "layoutChanged") == 0) {
    log->layout_changed_count++;
    g_strlcpy(log->last_layout_payload, payload_json ? payload_json : "", sizeof(log->last_layout_payload));
  }
}

/* Valid 1x1 red PNG as base64 data URI */
static const char *kTinyPngDataUri =
  "data:image/png;base64,"
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";

int main(void) {
  EventLog events;
  memset(&events, 0, sizeof(events));

  NsMasonLinuxEngine *engine = ns_mason_linux_create();
  CHECK(engine != NULL, "ns_mason_linux_create() returned NULL");

  GdkDisplay *display = gdk_display_get_default();
  CHECK(display != NULL, "No default GdkDisplay available");
  printf("[smoke] GDK display backend: %s (GTK %u.%u.%u)\n",
         g_type_name(G_OBJECT_TYPE(display)),
         gtk_get_major_version(), gtk_get_minor_version(), gtk_get_micro_version());

  ns_mason_linux_set_event_callback(engine, on_event, &events);

  /* 1. Root flex column container */
  uint32_t root = ns_mason_linux_create_node(engine, NS_MASON_LINUX_OP_VIEW);
  CHECK(root > 0u, "root node creation failed");
  GtkWidget *root_w = (GtkWidget *)ns_mason_linux_get_widget(engine, root);
  CHECK(root_w != NULL && GTK_IS_FIXED(root_w), "root widget must be GtkFixed");
  ns_mason_linux_set_root(engine, root);
  ns_mason_linux_apply_css_block(
    engine, root,
    "display: flex; flex-direction: column; gap: 12px; padding: 16px; "
    "background-color: #1e1e24; border-radius: 8px; border: 1px solid #3a3a48; "
    "overflow: hidden;"
  );
  CHECK(gtk_widget_get_overflow(root_w) == GTK_OVERFLOW_HIDDEN, "overflow: hidden must set GTK_OVERFLOW_HIDDEN");

  /* 2. Header row: Image + Pango Label + Button */
  uint32_t header = ns_mason_linux_create_node(engine, NS_MASON_LINUX_OP_VIEW);
  ns_mason_linux_apply_css_block(
    engine, header,
    "display: flex; flex-direction: row; align-items: center; gap: 12px; width: 100%;"
  );
  ns_mason_linux_append_child(engine, root, header);

  uint32_t img = ns_mason_linux_create_node(engine, NS_MASON_LINUX_OP_IMAGE);
  GtkWidget *img_w = (GtkWidget *)ns_mason_linux_get_widget(engine, img);
  CHECK(GTK_IS_PICTURE(img_w), "image widget must be GtkPicture");
  ns_mason_linux_set_image_src(engine, img, kTinyPngDataUri);
  ns_mason_linux_set_image_stretch(engine, img, "aspectFill");
  CHECK(gtk_picture_get_content_fit(GTK_PICTURE(img_w)) == GTK_CONTENT_FIT_COVER, "image stretch aspectFill -> COVER");
  ns_mason_linux_apply_css_block(engine, img, "width: 48px; height: 48px; border-radius: 24px;");
  ns_mason_linux_append_child(engine, header, img);

  uint32_t title = ns_mason_linux_create_node(engine, NS_MASON_LINUX_OP_TEXT);
  GtkWidget *title_w = (GtkWidget *)ns_mason_linux_get_widget(engine, title);
  CHECK(GTK_IS_LABEL(title_w), "text widget must be GtkLabel");
  ns_mason_linux_set_text(engine, title, "NativeScript Mason v2 GTK4");
  ns_mason_linux_set_font_family(engine, title, "DejaVu Sans");
  ns_mason_linux_apply_css_block(
    engine, title,
    "color: #f4f4f8; font-size: 20px; font-weight: 700; letter-spacing: 0.5px; flex-grow: 1;"
  );
  CHECK(gtk_label_get_attributes(GTK_LABEL(title_w)) != NULL, "GtkLabel must have PangoAttrList");
  ns_mason_linux_append_child(engine, header, title);

  uint32_t btn = ns_mason_linux_create_node(engine, NS_MASON_LINUX_OP_BUTTON);
  GtkWidget *btn_w = (GtkWidget *)ns_mason_linux_get_widget(engine, btn);
  CHECK(GTK_IS_BUTTON(btn_w), "button widget must be GtkButton");
  ns_mason_linux_set_text(engine, btn, "Launch");
  ns_mason_linux_apply_css_block(
    engine, btn,
    "width: 110px; height: 36px; border-radius: 6px; "
    "background-image: linear-gradient(135deg, #5b8cff, #8c5bff);"
  );
  ns_mason_linux_enable_events(engine, btn, NS_MASON_LINUX_EVENT_TAP | NS_MASON_LINUX_EVENT_POINTER);
  ns_mason_linux_append_child(engine, header, btn);

  /* 3. CSS Grid 2-column container */
  uint32_t grid = ns_mason_linux_create_node(engine, NS_MASON_LINUX_OP_VIEW);
  ns_mason_linux_apply_css_block(
    engine, grid,
    "display: grid; grid-template-columns: repeat(2, 1fr); gap: 12px; width: 100%;"
  );
  ns_mason_linux_append_child(engine, root, grid);

  uint32_t card1 = ns_mason_linux_create_node(engine, NS_MASON_LINUX_OP_VIEW);
  uint32_t card2 = ns_mason_linux_create_node(engine, NS_MASON_LINUX_OP_VIEW);
  ns_mason_linux_apply_css_block(
    engine, card1,
    "height: 80px; background-color: #2b2b36; border-radius: 8px; opacity: 0.9;"
  );
  ns_mason_linux_apply_css_block(
    engine, card2,
    "height: 80px; background-color: #2b2b36; border-radius: 8px;"
  );
  /* Verify insert_child ordering: append card2 first, then insert card1 at index 0 */
  ns_mason_linux_append_child(engine, grid, card2);
  ns_mason_linux_insert_child(engine, grid, card1, 0);

  /* 4. Scroll container (`GtkScrolledWindow`) wrapping tall inner content */
  uint32_t scroll = ns_mason_linux_create_node(engine, NS_MASON_LINUX_OP_SCROLL);
  GtkWidget *scroll_w = (GtkWidget *)ns_mason_linux_get_widget(engine, scroll);
  CHECK(GTK_IS_SCROLLED_WINDOW(scroll_w), "scroll widget must be GtkScrolledWindow");
  ns_mason_linux_set_scroll_options(engine, scroll, "vertical", 1);
  ns_mason_linux_enable_events(engine, scroll, NS_MASON_LINUX_EVENT_SCROLL | NS_MASON_LINUX_EVENT_WHEEL);
  ns_mason_linux_apply_css_block(engine, scroll, "width: 100%; height: 120px;");
  ns_mason_linux_append_child(engine, root, scroll);

  uint32_t scroll_body = ns_mason_linux_create_node(engine, NS_MASON_LINUX_OP_VIEW);
  ns_mason_linux_apply_css_block(engine, scroll_body, "width: 100%; height: 360px; flex-shrink: 0; background-color: #24242f;");
  ns_mason_linux_append_child(engine, scroll, scroll_body);

  /* 5. Input (`GtkEntry`) + TextArea (`GtkTextView`) */
  uint32_t input = ns_mason_linux_create_node(engine, NS_MASON_LINUX_OP_INPUT);
  GtkWidget *input_w = (GtkWidget *)ns_mason_linux_get_widget(engine, input);
  CHECK(GTK_IS_ENTRY(input_w), "input widget must be GtkEntry");
  ns_mason_linux_set_input_props(engine, input, "secret", "Enter password", 1, 1, 0, 1);
  CHECK(gtk_entry_get_visibility(GTK_ENTRY(input_w)) == FALSE, "secure input must hide characters");
  CHECK(strcmp(gtk_entry_get_placeholder_text(GTK_ENTRY(input_w)), "Enter password") == 0, "placeholder mismatch");
  ns_mason_linux_enable_events(engine, input, NS_MASON_LINUX_EVENT_INPUT | NS_MASON_LINUX_EVENT_FOCUS);
  ns_mason_linux_apply_css_block(engine, input, "width: 100%; height: 38px;");
  ns_mason_linux_append_child(engine, root, input);

  uint32_t textarea = ns_mason_linux_create_node(engine, NS_MASON_LINUX_OP_TEXTAREA);
  GtkWidget *ta_w = (GtkWidget *)ns_mason_linux_get_widget(engine, textarea);
  CHECK(GTK_IS_TEXT_VIEW(ta_w), "textarea widget must be GtkTextView");
  ns_mason_linux_set_input_props(engine, textarea, "Line 1\nLine 2", "", 1, 0, 1, 3);
  ns_mason_linux_apply_css_block(engine, textarea, "width: 100%;");
  ns_mason_linux_append_child(engine, root, textarea);

  /* 6. Adopted foreign GTK4 widget (`GtkSwitch`) */
  GtkWidget *foreign_sw = gtk_switch_new();
  uint32_t adopted = ns_mason_linux_adopt_widget(engine, foreign_sw);
  CHECK(adopted > 0u, "adopt_widget failed");
  CHECK(ns_mason_linux_get_widget(engine, adopted) == (void *)foreign_sw, "adopted widget mismatch");
  ns_mason_linux_append_child(engine, root, adopted);

  /* Host root inside a real GTK4 window and realize it */
  GtkWidget *win = gtk_window_new();
  gtk_window_set_default_size(GTK_WINDOW(win), 640, 600);
  gtk_window_set_child(GTK_WINDOW(win), root_w);
  gtk_widget_realize(win);

  /* Run Rust Mason v2 layout! */
  ns_mason_linux_layout_root(engine, root, 640.0f, 600.0f);

  NsMasonLinuxRect r_root, r_img, r_title, r_btn, r_card1, r_card2, r_scroll, r_input, r_ta, r_sw;
  CHECK(ns_mason_linux_get_rect(engine, root, &r_root) == 1, "get_rect(root) failed");
  CHECK(ns_mason_linux_get_rect(engine, img, &r_img) == 1, "get_rect(img) failed");
  CHECK(ns_mason_linux_get_rect(engine, title, &r_title) == 1, "get_rect(title) failed");
  CHECK(ns_mason_linux_get_rect(engine, btn, &r_btn) == 1, "get_rect(btn) failed");
  CHECK(ns_mason_linux_get_rect(engine, card1, &r_card1) == 1, "get_rect(card1) failed");
  CHECK(ns_mason_linux_get_rect(engine, card2, &r_card2) == 1, "get_rect(card2) failed");
  CHECK(ns_mason_linux_get_rect(engine, scroll, &r_scroll) == 1, "get_rect(scroll) failed");
  CHECK(ns_mason_linux_get_rect(engine, input, &r_input) == 1, "get_rect(input) failed");
  CHECK(ns_mason_linux_get_rect(engine, textarea, &r_ta) == 1, "get_rect(textarea) failed");
  CHECK(ns_mason_linux_get_rect(engine, adopted, &r_sw) == 1, "get_rect(adopted) failed");

  printf("[smoke] root:     (%.1f, %.1f, %.1fx%.1f)\n", r_root.x, r_root.y, r_root.width, r_root.height);
  printf("[smoke] img:      (%.1f, %.1f, %.1fx%.1f)\n", r_img.x, r_img.y, r_img.width, r_img.height);
  printf("[smoke] title:    (%.1f, %.1f, %.1fx%.1f)\n", r_title.x, r_title.y, r_title.width, r_title.height);
  printf("[smoke] btn:      (%.1f, %.1f, %.1fx%.1f)\n", r_btn.x, r_btn.y, r_btn.width, r_btn.height);
  printf("[smoke] card1:    (%.1f, %.1f, %.1fx%.1f)\n", r_card1.x, r_card1.y, r_card1.width, r_card1.height);
  printf("[smoke] card2:    (%.1f, %.1f, %.1fx%.1f)\n", r_card2.x, r_card2.y, r_card2.width, r_card2.height);
  printf("[smoke] scroll:   (%.1f, %.1f, %.1fx%.1f)\n", r_scroll.x, r_scroll.y, r_scroll.width, r_scroll.height);
  printf("[smoke] input:    (%.1f, %.1f, %.1fx%.1f)\n", r_input.x, r_input.y, r_input.width, r_input.height);
  printf("[smoke] textarea: (%.1f, %.1f, %.1fx%.1f)\n", r_ta.x, r_ta.y, r_ta.width, r_ta.height);
  printf("[smoke] switch:   (%.1f, %.1f, %.1fx%.1f)\n", r_sw.x, r_sw.y, r_sw.width, r_sw.height);

  /* Inner width = 640 - 2*16 (padding) - 2*1 (border) = 606px */
  CHECK_NEAR(r_root.width, 640.0f, 1.0f, "root width");
  CHECK_NEAR(r_root.height, 600.0f, 1.0f, "root height");
  CHECK_NEAR(r_img.x, 17.0f, 1.0f, "img root-relative x = pad(16)+border(1)");
  CHECK_NEAR(r_img.width, 48.0f, 1.0f, "img width");
  CHECK_NEAR(r_img.height, 48.0f, 1.0f, "img height");
  CHECK(r_title.width > 100.0f && r_title.height >= 20.0f, "Pango measured GtkLabel must have positive dimensions");
  CHECK_NEAR(r_btn.width, 110.0f, 1.0f, "button width");
  CHECK_NEAR(r_btn.height, 36.0f, 1.0f, "button height");
  CHECK(r_btn.x > r_title.x + r_title.width, "button must be to the right of flex-grow title");

  /* 2-col CSS Grid: (606 - 12 gap) / 2 = 297px per column */
  CHECK_NEAR(r_card1.width, 297.0f, 1.5f, "grid card1 width");
  CHECK_NEAR(r_card2.width, 297.0f, 1.5f, "grid card2 width");
  CHECK_NEAR(r_card2.x - (r_card1.x + r_card1.width), 12.0f, 1.5f, "grid column gap = 12px");
  CHECK_NEAR(r_card1.y, r_card2.y, 1.0f, "grid cards on same row");
  CHECK_NEAR(gtk_widget_get_opacity(GTK_WIDGET(ns_mason_linux_get_widget(engine, card1))), 0.9f, 0.02f, "card1 opacity = 0.9");

  /* Scroll + adjustment + scroll event */
  CHECK_NEAR(r_scroll.height, 120.0f, 1.0f, "scroll height");
  ns_mason_linux_scroll_to(engine, scroll, 0.0f, 85.0f, 0);
  float sx = -1.0f, sy = -1.0f;
  ns_mason_linux_get_scroll_offset(engine, scroll, &sx, &sy);
  CHECK_NEAR(sy, 85.0f, 1.0f, "scroll_to y = 85");
  /* Trigger user-like adjustment change -> should fire scroll event */
  GtkAdjustment *vadj = gtk_scrolled_window_get_vadjustment(GTK_SCROLLED_WINDOW(scroll_w));
  gtk_adjustment_set_value(vadj, 120.0);
  CHECK(events.scroll_count >= 1, "scroll event callback did not fire");
  printf("[smoke] scroll event: count=%d payload=%s\n", events.scroll_count, events.last_scroll_payload);

  /* Input events + Button tap event */
  CHECK(r_input.height >= 34.0f, "input height");
  CHECK(r_ta.height >= 60.0f, "textarea 3-row height");
  CHECK(r_sw.width > 0.0f && r_sw.height > 0.0f, "adopted GtkSwitch must have non-zero size");

  int pos = 6;
  gtk_editable_insert_text(GTK_EDITABLE(input_w), "42", 2, &pos);
  CHECK(events.text_change_count >= 1, "input textChange event did not fire");
  CHECK(strstr(events.last_text_payload, "secret42") != NULL, "textChange payload missing updated value");
  g_signal_emit_by_name(input_w, "activate");
  CHECK(events.return_press_count == 1, "input returnPress event did not fire");
  g_signal_emit_by_name(btn_w, "clicked");
  CHECK(events.tap_count == 1, "button tap event did not fire");
  printf("[smoke] events: tap=%d textChange=%d(%s) returnPress=%d\n",
         events.tap_count, events.text_change_count, events.last_text_payload, events.return_press_count);

  /* Pointer capture + opacity + transform + clip setters */
  CHECK(ns_mason_linux_set_pointer_capture(engine, card1, 1) == 1, "set_pointer_capture failed");
  ns_mason_linux_release_pointer_capture(engine, card1, 1);
  ns_mason_linux_set_opacity(engine, card2, 0.5f);
  CHECK_NEAR(gtk_widget_get_opacity(GTK_WIDGET(ns_mason_linux_get_widget(engine, card2))), 0.5f, 0.02f, "set_opacity");
  ns_mason_linux_set_clip(engine, card2, 1);
  CHECK(gtk_widget_get_overflow(GTK_WIDGET(ns_mason_linux_get_widget(engine, card2))) == GTK_OVERFLOW_HIDDEN, "set_clip");
  ns_mason_linux_set_transform(engine, card2, 4.0f, 8.0f, 1.1f, 1.1f, 15.0f);

  /* 7. Regression checks for P0/P1 fixes */
  /* 7a. CSS block reset: removing overflow:hidden restores GTK_OVERFLOW_VISIBLE */
  uint32_t reset_box = ns_mason_linux_create_node(engine, NS_MASON_LINUX_OP_VIEW);
  GtkWidget *reset_w = (GtkWidget *)ns_mason_linux_get_widget(engine, reset_box);
  ns_mason_linux_apply_css_block(engine, reset_box, "overflow: hidden; font-family: 'la-solid-900', 'Line Awesome Free';");
  CHECK(gtk_widget_get_overflow(reset_w) == GTK_OVERFLOW_HIDDEN, "overflow: hidden must clip");
  ns_mason_linux_apply_css_block(engine, reset_box, "background-color: #111116;");
  CHECK(gtk_widget_get_overflow(reset_w) == GTK_OVERFLOW_VISIBLE, "removing overflow:hidden must restore GTK_OVERFLOW_VISIBLE");
  ns_mason_linux_destroy_node(engine, reset_box);

  /* 7b. z-index reset back to 0 restores DOM paint order */
  GtkWidget *card1_w = (GtkWidget *)ns_mason_linux_get_widget(engine, card1);
  GtkWidget *card2_w = (GtkWidget *)ns_mason_linux_get_widget(engine, card2);
  ns_mason_linux_apply_css_block(engine, card1, "height: 80px; z-index: 50;");
  ns_mason_linux_layout_root(engine, root, 640.0f, 600.0f);
  CHECK(gtk_widget_get_next_sibling(card2_w) == card1_w, "z-index: 50 must move card1 above card2");
  ns_mason_linux_apply_css_block(engine, card1, "height: 80px; z-index: 0;");
  ns_mason_linux_layout_root(engine, root, 640.0f, 600.0f);
  CHECK(gtk_widget_get_next_sibling(card1_w) == card2_w, "z-index: 0 must restore card1 before card2");

  /* 7c. layoutChanged (event_mask & 256) emitted on resize */
  ns_mason_linux_enable_events(engine, root, NS_MASON_LINUX_EVENT_LAYOUT);
  events.layout_changed_count = 0;
  ns_mason_linux_layout_root(engine, root, 720.0f, 620.0f);
  CHECK(events.layout_changed_count >= 1, "layoutChanged must fire when root resizes");
  CHECK(strstr(events.last_layout_payload, "\"width\":720.00") != NULL, "layoutChanged payload must report new width");
  printf("[smoke] layoutChanged: count=%d payload=%s\n", events.layout_changed_count, events.last_layout_payload);

  /* 7d. file:// URI percent-decoding (%20 spaces) on GtkPicture */
  const char *tmp_space_png = "/tmp/ns_mason_album cover_test.png";
  gsize png_len = 0;
  guchar *png_bytes = g_base64_decode(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
    &png_len
  );
  CHECK(png_bytes != NULL && g_file_set_contents(tmp_space_png, (const char *)png_bytes, (gssize)png_len, NULL),
        "failed to write temp PNG with space in path");
  g_free(png_bytes);
  uint32_t img_uri = ns_mason_linux_create_node(engine, NS_MASON_LINUX_OP_IMAGE);
  GtkWidget *img_uri_w = (GtkWidget *)ns_mason_linux_get_widget(engine, img_uri);
  ns_mason_linux_set_image_src(engine, img_uri, "file:///tmp/ns_mason_album%20cover_test.png");
  CHECK(gtk_picture_get_paintable(GTK_PICTURE(img_uri_w)) != NULL, "file:// URI with %20 must decode and load texture");
  ns_mason_linux_destroy_node(engine, img_uri);
  remove(tmp_space_png);

  /* 7e. Multi-family font-family parsing + transparent GtkEntry styling */
  uint32_t icon_lbl = ns_mason_linux_create_node(engine, NS_MASON_LINUX_OP_TEXT);
  ns_mason_linux_set_text(engine, icon_lbl, "\xef\x83\x89"); /* U+F0C9 */
  ns_mason_linux_apply_css_block(
    engine, icon_lbl,
    "font-family: 'la-solid-900', 'Line Awesome Free'; font-size: 18px; font-weight: 900; color: #f4f4f8;"
  );
  PangoAttrList *icon_attrs = gtk_label_get_attributes(GTK_LABEL(ns_mason_linux_get_widget(engine, icon_lbl)));
  CHECK(icon_attrs != NULL, "icon label must have Pango attributes");
  PangoAttrIterator *it = pango_attr_list_get_iterator(icon_attrs);
  PangoAttribute *fam_attr = pango_attr_iterator_get(it, PANGO_ATTR_FAMILY);
  CHECK(fam_attr != NULL, "icon label must have PANGO_ATTR_FAMILY");
  const char *resolved_fam = ((PangoAttrString *)fam_attr)->value;
  CHECK(strchr(resolved_fam, '\'') == NULL && strchr(resolved_fam, '"') == NULL,
        "resolved Pango font family must not contain stray quotes");
  printf("[smoke] resolved multi-family Pango family: %s\n", resolved_fam);
  pango_attr_iterator_destroy(it);
  ns_mason_linux_destroy_node(engine, icon_lbl);

  ns_mason_linux_apply_css_block(
    engine, input,
    "width: 100%; height: 32px; background-color: transparent; border: none; color: #f4f4f8; font-size: 13px;"
  );

  /* Clean teardown */
  gtk_window_destroy(GTK_WINDOW(win));
  ns_mason_linux_destroy(engine);
  printf("[smoke] ALL GTK4 MASON V2 CHECKS PASSED!\n");
  return 0;
}
