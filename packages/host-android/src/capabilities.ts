import {
  ANDROID_MASON_CAPABILITIES,
  defineHostCapabilities,
  type HostCapabilities,
} from '@ns-experiment/host';

/**
 * Declared visual CSS and platform capabilities for `@ns-experiment/host-android`
 * (real Android `View`/`ViewGroup`/`TextView` views + `NsMasonViews.kt` + `NsCssDrawable.kt`).
 *
 * Verified automatically against the real Kotlin source by
 * `packages/host/tests/capabilities-sync.spec.ts`.
 */
export const ANDROID_HOST_CAPABILITIES: HostCapabilities = defineHostCapabilities({
  platform: 'android',
  tier1: 'full',
  css: {
    'background-color': 'supported',
    'background-image': 'supported',
    'background-clip': 'unsupported',
    'background-size': 'unsupported',
    'border': 'supported',
    'border-style': 'supported',
    'border-radius': 'supported',
    'opacity': 'supported',
    'visibility': 'supported',

    'box-shadow': 'supported',
    'text-shadow': 'supported',
    'clip-path': 'supported',
    'filter': 'supported',
    'backdrop-filter': 'unsupported',
    'transform': 'supported',
    'transform-origin': 'supported',
    'mix-blend-mode': 'unsupported',

    'color': 'supported',
    'font-size': 'supported',
    'font-weight': 'supported',
    'font-style': 'supported',
    'font-stretch': 'unsupported',
    'font-variant-numeric': 'partial',
    'line-height': 'supported',
    'letter-spacing': 'supported',
    'word-spacing': 'unsupported',
    'text-align': 'supported',
    'text-decoration': 'supported',
    'text-transform': 'supported',
    'text-overflow': 'supported',
    'white-space': 'partial',
    'text-wrap': 'partial',
    'text-indent': 'unsupported',
    'line-clamp': 'supported',
    'caret-color': 'unsupported',

    'object-fit': 'supported',
    'object-position': 'supported',
    'pointer-events': 'supported',
    'cursor': 'unsupported',
    'list-style': 'unsupported',
  },
  extensions: {
    fragmentHost: true,
    materialElevation: true,
    nativeToolbar: true,
    talkBackDelegate: true,
  },
  notes: {
    'backdrop-filter': 'Parsed by ns-mason-core; Android RenderEffect backdrop blur not wired yet',
    'mix-blend-mode': 'Parsed by ns-mason-core; Android BlendMode layer not wired yet',
    'font-variant-numeric': 'Mapped via TextView.fontFeatureSettings (tnum)',
    'white-space': 'Maps nowrap/pre/normal wrapping modes on TextView',
    'text-wrap': 'Maps nowrap/wrap on TextView',
    'cursor': 'Touch-first mobile platform',
  },
});

export { ANDROID_MASON_CAPABILITIES };
export const HOST_CAPABILITIES = ANDROID_HOST_CAPABILITIES;
