import {
  LINUX_MASON_CAPABILITIES,
  defineHostCapabilities,
  type HostCapabilities,
} from '@ns-experiment/host';

/**
 * Declared visual CSS and platform capabilities for `@ns-experiment/host-linux`
 * backed by the active Mason v2 GTK4 native backend
 * (`packages/layout-mason-linux/native/ns_mason_v2_gtk4.c` — real GTK4 `GtkWidget*`
 * styled via `GtkCssProvider` + Pango attributes).
 *
 * Verified bidirectionally against `ns_mason_v2_gtk4.c` by
 * `packages/host/tests/capabilities-sync.spec.ts`.
 *
 * For modular MasonKit (`1.0.0-rc.17+` `crates/mason-linux` GTK4/GSK renderer),
 * use `LINUX_MASON_CAPABILITIES`.
 */
export const LINUX_HOST_CAPABILITIES: HostCapabilities = defineHostCapabilities({
  platform: 'linux',
  tier1: 'full',
  css: {
    'background-color': 'supported',
    'background-image': 'partial',
    'background-clip': 'unsupported',
    'background-size': 'unsupported',
    'border': 'supported',
    'border-style': 'supported',
    'border-radius': 'supported',
    'opacity': 'supported',
    'visibility': 'supported',

    'box-shadow': 'supported',
    'text-shadow': 'supported',
    'clip-path': 'unsupported',
    'filter': 'supported',
    'backdrop-filter': 'unsupported',
    'transform': 'supported',
    'transform-origin': 'unsupported',
    'mix-blend-mode': 'unsupported',

    'color': 'supported',
    'font-size': 'supported',
    'font-weight': 'supported',
    'font-style': 'supported',
    'font-stretch': 'supported',
    'font-variant-numeric': 'supported',
    'line-height': 'supported',
    'letter-spacing': 'supported',
    'word-spacing': 'unsupported',
    'text-align': 'supported',
    'text-decoration': 'supported',
    'text-transform': 'supported',
    'text-overflow': 'supported',
    'white-space': 'partial',
    'text-wrap': 'supported',
    'text-indent': 'unsupported',
    'line-clamp': 'supported',
    'caret-color': 'unsupported',

    'object-fit': 'supported',
    'object-position': 'unsupported',
    'pointer-events': 'supported',
    'cursor': 'supported',
    'list-style': 'unsupported',
  },
  extensions: {
    gtk4CssProvider: true,
    gtk4Accessible: true,
    adwaitaDarkMode: true,
    pangoTypography: true,
    fragmentHost: false,
  },
  notes: {
    'background-image':
      'Supports CSS linear-gradient() and radial-gradient() (including repeating) via GtkCssProvider; conic-gradient() and url() require modular MasonKit (LINUX_MASON_CAPABILITIES)',
    'filter':
      'Supports blur, brightness, contrast, grayscale, hue-rotate, invert, opacity, saturate, sepia, and drop-shadow via GtkCssProvider',
    'transform': '2D affine matrix() and translate/rotate/scale transforms via GtkCssProvider',
    'font-variant-numeric':
      'OpenType Pango font features (tnum, lnum, onum, zero, ordn) via pango_attr_font_features_new',
    'white-space': 'Maps nowrap and pre wrapping modes via gtk_label_set_wrap(FALSE)',
    'caret-color':
      'Entry/TextView caret follows text color; explicit CSS caret-color is not wired yet',
    'pointer-events': 'Maps pointer-events: none via gtk_widget_set_can_target(FALSE)',
    'cursor': 'Maps CSS cursor keywords via gdk_cursor_new_from_name + gtk_widget_set_cursor',
  },
});

/**
 * Legacy C++ desktop-addon GTK4 capability profile (`NsGtk4Backend.cpp`).
 * Kept explicitly separate from `LINUX_HOST_CAPABILITIES` (`ns_mason_v2_gtk4.c`)
 * and `LINUX_MASON_CAPABILITIES` (modular `crates/mason-linux`).
 */
export const LINUX_DESKTOP_HOST_CAPABILITIES: HostCapabilities = defineHostCapabilities({
  platform: 'linux',
  tier1: 'full',
  css: {
    'background-color': 'supported',
    'background-image': 'partial',
    'background-clip': 'unsupported',
    'background-size': 'unsupported',
    'border': 'supported',
    'border-style': 'supported',
    'border-radius': 'supported',
    'opacity': 'supported',
    'visibility': 'supported',

    'box-shadow': 'supported',
    'text-shadow': 'unsupported',
    'clip-path': 'unsupported',
    'filter': 'unsupported',
    'backdrop-filter': 'unsupported',
    'transform': 'partial',
    'transform-origin': 'unsupported',
    'mix-blend-mode': 'unsupported',

    'color': 'supported',
    'font-size': 'supported',
    'font-weight': 'supported',
    'font-style': 'supported',
    'font-stretch': 'unsupported',
    'font-variant-numeric': 'unsupported',
    'line-height': 'unsupported',
    'letter-spacing': 'unsupported',
    'word-spacing': 'unsupported',
    'text-align': 'supported',
    'text-decoration': 'unsupported',
    'text-transform': 'unsupported',
    'text-overflow': 'partial',
    'white-space': 'unsupported',
    'text-wrap': 'supported',
    'text-indent': 'unsupported',
    'line-clamp': 'supported',
    'caret-color': 'unsupported',

    'object-fit': 'supported',
    'object-position': 'unsupported',
    'pointer-events': 'unsupported',
    'cursor': 'unsupported',
    'list-style': 'unsupported',
  },
  extensions: {
    gtk4CssProvider: true,
    gtk4Accessible: true,
    adwaitaDarkMode: true,
    fragmentHost: false,
  },
  notes: {
    'background-image': 'Supports CSS linear-gradient() via GtkCssProvider; radial/conic not emitted yet',
    'transform': 'Supports rotate(), scale(), and translate via GtkCssProvider + GtkFixed',
    'text-overflow': 'Applies PANGO_ELLIPSIZE_END when line-clamp / maxLines is set',
  },
});

export { LINUX_MASON_CAPABILITIES };
export const HOST_CAPABILITIES = LINUX_HOST_CAPABILITIES;
