import { MACOS_MASON_CAPABILITIES, type HostCapabilities } from '@ns-experiment/host';

/**
 * Runtime CSS & layout capability manifest for `@ns-experiment/host-macos`
 * paired with modular MasonKit AppKit (`NsMasonBatchIOS.swift` / `MASON_BATCH_PROTOCOL v1`)
 * and `NsAppKitHost.swift`.
 */
export const MACOS_HOST_CAPABILITIES: HostCapabilities = Object.freeze({
  platform: 'macos',
  tier1: MACOS_MASON_CAPABILITIES.tier1,
  css: MACOS_MASON_CAPABILITIES.css,
  extensions: Object.freeze({
    ...MACOS_MASON_CAPABILITIES.extensions,
    appkitHost: true,
    masonModular: true,
    masonBatchProtocolV1: true,
  }),
});
