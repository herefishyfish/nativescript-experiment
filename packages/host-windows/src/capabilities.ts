import { defineHostCapabilities, type HostCapabilities } from '@ns-experiment/host';

/**
 * Declared visual CSS and platform capabilities for `@ns-experiment/host-windows`
 * (real Win32 ComCtl32 v6 child `HWND` platform views in `NsWin32Backend.cpp`).
 *
 * Verified automatically against `NsWin32Backend.cpp` by
 * `packages/host/tests/capabilities-sync.spec.ts`.
 */
export const WINDOWS_HOST_CAPABILITIES: HostCapabilities = defineHostCapabilities({
  platform: 'windows',
  tier1: 'full',
  css: {
    'background-color': 'supported',
    'background-image': 'unsupported',
    'background-clip': 'unsupported',
    'background-size': 'unsupported',
    'border': 'partial',
    'border-style': 'unsupported',
    'border-radius': 'partial',
    'opacity': 'partial',
    'visibility': 'supported',

    'box-shadow': 'unsupported',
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
    'text-overflow': 'unsupported',
    'white-space': 'unsupported',
    'text-wrap': 'supported',
    'text-indent': 'unsupported',
    'line-clamp': 'unsupported',
    'caret-color': 'unsupported',

    'object-fit': 'unsupported',
    'object-position': 'unsupported',
    'pointer-events': 'unsupported',
    'cursor': 'unsupported',
    'list-style': 'unsupported',
  },
  extensions: {
    dwmDarkMode: true,
    comCtl32VisualStyles: true,
    win32AccPropServices: true,
    fragmentHost: false,
  },
  notes: {
    'border': 'Uniform solid border (side 0 width and color) on Win32 HWND containers',
    'border-radius': 'Uniform corner radius via VP_CORNER_RADIUS',
    'opacity': 'Applied via WS_EX_LAYERED / SetLayeredWindowAttributes on host opacity ops',
    'transform': 'Translation via OP_HOST_SET_TRANSFORM and NSA1 animations; no CSS skew/rotate on HWNDs',
    'box-shadow': 'Win32 child HWNDs do not render per-control CSS drop shadows',
  },
});

export const HOST_CAPABILITIES = WINDOWS_HOST_CAPABILITIES;
