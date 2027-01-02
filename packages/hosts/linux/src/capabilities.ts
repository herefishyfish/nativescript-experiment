import {
  LINUX_MASON_CAPABILITIES,
  defineHostCapabilities,
  type HostCapabilities,
} from '@ns-experiment/host';

/**
 * Declared visual CSS and platform capabilities for `@ns-experiment/host-linux`
 * backed by the modular MasonKit GTK4 batch backend
 * (`packages/layout/mason/linux/platforms/linux/lib/x64/libmasonkit.so` — Rust
 * `crates/mason-linux` GTK4 / GSK / Pango renderer + `mason_linux_batch_*`).
 *
 * Aligned 1:1 with `LINUX_MASON_CAPABILITIES` (39/40 capabilities) and verified by
 * `packages/hosts/core/tests/capabilities-sync.spec.ts`.
 *
 * For the C++ GTK4 desktop host addon (`NsGtk4Backend.cpp`), use
 * `LINUX_DESKTOP_HOST_CAPABILITIES`.
 */
export const LINUX_HOST_CAPABILITIES: HostCapabilities = defineHostCapabilities({
  platform: 'linux',
  tier1: LINUX_MASON_CAPABILITIES.tier1,
  css: {
    ...LINUX_MASON_CAPABILITIES.css,
  },
  extensions: {
    ...LINUX_MASON_CAPABILITIES.extensions,
    adwaitaDarkMode: true,
    pangoTypography: true,
    fragmentHost: false,
  },
  ...(LINUX_MASON_CAPABILITIES.notes ? { notes: { ...LINUX_MASON_CAPABILITIES.notes } } : {}),
});

/**
 * C++ desktop-addon GTK4 capability profile (`NsGtk4Backend.cpp`).
 * Kept explicitly separate from `LINUX_HOST_CAPABILITIES` / `LINUX_MASON_CAPABILITIES`
 * (modular `crates/mason-linux` `libmasonkit.so`).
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
