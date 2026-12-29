import { LINUX_HOST_DESCRIPTOR } from '@ns-experiment/host-linux';
import type { ResolvedDesktopHost } from './host-resolver.js';

export async function resolveOsDesktopHost(): Promise<ResolvedDesktopHost> {
  return {
    descriptor: LINUX_HOST_DESCRIPTOR,
    osName: 'Linux',
    nativeControlsLabel: 'GTK4 Native Widgets',
  };
}
