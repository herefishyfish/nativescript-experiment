import {
  ANDROID_MASON_CAPABILITIES,
  defineHostCapabilities,
  type HostCapabilities,
} from '@ns-experiment/host';

/**
 * Declared visual CSS and platform capabilities for `@ns-experiment/host-android`
 * backed by the modular MasonKit Android batch backend
 * (`packages/layout/mason/android/platforms/android/java/org/nativescript/mason/NsMasonBatchAndroid.kt`
 * + `masonkit-release.aar` Canvas / RenderEffect / TextEngine).
 *
 * Aligned 1:1 with `ANDROID_MASON_CAPABILITIES` (39/40 capabilities) and verified by
 * `packages/hosts/core/tests/capabilities-sync.spec.ts`.
 */
export const ANDROID_HOST_CAPABILITIES: HostCapabilities = defineHostCapabilities({
  platform: 'android',
  tier1: ANDROID_MASON_CAPABILITIES.tier1,
  css: {
    ...ANDROID_MASON_CAPABILITIES.css,
  },
  extensions: {
    ...ANDROID_MASON_CAPABILITIES.extensions,
    fragmentHost: true,
    materialElevation: true,
    nativeToolbar: true,
    talkBackDelegate: true,
  },
  ...(ANDROID_MASON_CAPABILITIES.notes ? { notes: { ...ANDROID_MASON_CAPABILITIES.notes } } : {}),
});

export { ANDROID_MASON_CAPABILITIES };
export const HOST_CAPABILITIES = ANDROID_HOST_CAPABILITIES;
