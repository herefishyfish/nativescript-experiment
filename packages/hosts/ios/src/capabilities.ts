import { IOS_MASON_CAPABILITIES, type HostCapabilities } from '@ns-experiment/host';

/**
 * Runtime CSS & layout capability manifest for `@ns-experiment/host-ios`
 * paired with modular MasonKit iOS (`NsMasonBatchIOS.swift` / `MASON_BATCH_PROTOCOL v1`)
 * and `@ns-experiment/compat-ios` (`NsStandardBackendIOS.swift`, `BACKEND_LEGACY = 1`).
 */
export const IOS_HOST_CAPABILITIES: HostCapabilities = Object.freeze({
  platform: 'ios',
  tier1: IOS_MASON_CAPABILITIES.tier1,
  css: IOS_MASON_CAPABILITIES.css,
  extensions: Object.freeze({
    ...IOS_MASON_CAPABILITIES.extensions,
    uikitHost: true,
    uikitLegacyCompat: true,
    masonModular: true,
    masonBatchProtocolV1: true,
  }),
});
