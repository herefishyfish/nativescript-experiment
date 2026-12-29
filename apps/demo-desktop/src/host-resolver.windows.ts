import { WINDOWS_DESKTOP_HOST_DESCRIPTOR } from '@ns-experiment/host-windows';
import type { ResolvedOsHost } from './host-resolver.js';

export async function resolveOsDesktopHost(): Promise<ResolvedOsHost> {
  return {
    descriptor: WINDOWS_DESKTOP_HOST_DESCRIPTOR,
    osName: 'Windows',
    themeVariant: 'fluent',
    nativeControlsLabel: 'WinUI 3 Native Controls',
  };
}
