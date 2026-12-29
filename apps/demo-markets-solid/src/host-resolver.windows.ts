import { WINDOWS_DESKTOP_HOST_DESCRIPTOR } from '@ns-experiment/host-windows';
import type { ResolvedDesktopHost } from './host-resolver.js';

export async function resolveOsDesktopHost(): Promise<ResolvedDesktopHost> {
  return {
    descriptor: WINDOWS_DESKTOP_HOST_DESCRIPTOR,
    osName: 'Windows',
    nativeControlsLabel: 'WinUI 3 Native Controls',
  };
}
