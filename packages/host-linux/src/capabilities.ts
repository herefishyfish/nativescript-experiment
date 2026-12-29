import { defineHostCapabilities, type HostCapabilities } from '@ns-experiment/host';

/**
 * Declared visual CSS and platform capabilities for `@ns-experiment/host-linux`
 * (real GTK4 `GtkWidget*` platform views styled via `GtkCssProvider` in `NsGtk4Backend.cpp`).
 *
 * Verified automatically against `NsGtk4Backend.cpp` by
 * `packages/host/tests/capabilities-sync.spec.ts`.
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

export const HOST_CAPABILITIES = LINUX_HOST_CAPABILITIES;
