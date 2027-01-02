import { defineHostCapabilities, type HostCapabilities } from './capabilities.js';

/**
 * Declared visual CSS and platform capabilities for modern browser Web targets
 * (`@nativescript/core/mason-v2/web` + standard DOM/CSSOM layout and painting).
 *
 * Verified alongside Android, Windows, and Linux host capability matrices by
 * `packages/hosts/host/tests/capabilities-sync.spec.ts`.
 */
export const WEB_HOST_CAPABILITIES: HostCapabilities = defineHostCapabilities({
  platform: 'web',
  tier1: 'full',
  css: {
    // Core paint & borders
    'background-color': 'supported',
    'background-image': 'supported',
    'background-clip': 'supported',
    'background-size': 'supported',
    'border': 'supported',
    'border-style': 'supported',
    'border-radius': 'supported',
    'opacity': 'supported',
    'visibility': 'supported',

    // Shadows, clipping, filters, transforms, blending
    'box-shadow': 'supported',
    'text-shadow': 'supported',
    'clip-path': 'supported',
    'filter': 'supported',
    'backdrop-filter': 'supported',
    'transform': 'supported',
    'transform-origin': 'supported',
    'mix-blend-mode': 'supported',

    // Typography
    'color': 'supported',
    'font-size': 'supported',
    'font-weight': 'supported',
    'font-style': 'supported',
    'font-stretch': 'supported',
    'font-variant-numeric': 'supported',
    'line-height': 'supported',
    'letter-spacing': 'supported',
    'word-spacing': 'supported',
    'text-align': 'supported',
    'text-decoration': 'supported',
    'text-transform': 'supported',
    'text-overflow': 'supported',
    'white-space': 'supported',
    'text-wrap': 'supported',
    'text-indent': 'supported',
    'line-clamp': 'supported',
    'caret-color': 'supported',

    // Replaced elements & interaction
    'object-fit': 'supported',
    'object-position': 'supported',
    'pointer-events': 'supported',
    'cursor': 'supported',
    'list-style': 'supported',
  },
  extensions: {
    cssGrid: true,
    containerQueries: true,
    keyframes: true,
    colorMix: true,
    backdropFilter: true,
    pseudoElements: true,
  },
});
