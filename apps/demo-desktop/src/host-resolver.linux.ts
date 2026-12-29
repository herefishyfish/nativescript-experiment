import { LINUX_HOST_DESCRIPTOR } from '@ns-experiment/host-linux';
import type { ResolvedOsHost } from './host-resolver.js';

export async function resolveOsDesktopHost(): Promise<ResolvedOsHost> {
  return {
    descriptor: LINUX_HOST_DESCRIPTOR,
    osName: 'Linux',
    themeVariant: 'adwaita',
    nativeControlsLabel: 'GTK4 Native Widgets',
  };
}
