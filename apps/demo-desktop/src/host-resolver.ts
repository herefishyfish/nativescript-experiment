import type { DesktopHostDescriptor } from '@ns-experiment/host';
import type { DesktopThemeVariant } from './theme.js';

export interface ResolvedOsHost {
  readonly descriptor: DesktopHostDescriptor;
  readonly osName: string;
  readonly themeVariant: DesktopThemeVariant;
  readonly nativeControlsLabel: string;
}

/**
 * Runtime Node.js desktop host loader. Under Vite bundling, platform-suffixed
 * `host-resolver.windows.ts` and `host-resolver.linux.ts` are selected automatically
 * via `@ns-experiment/vite-plugin` zero-manifest suffix resolution.
 */
export async function resolveOsDesktopHost(): Promise<ResolvedOsHost> {
  const isWin = process.platform === 'win32';
  const isLinux = process.platform === 'linux';
  if (!isWin && !isLinux) {
    throw new Error(`Unsupported desktop OS platform: ${process.platform}`);
  }
  const pkgName = isWin ? '@ns-experiment/host-windows' : '@ns-experiment/host-linux';
  const mod = (await import(pkgName)) as Record<string, unknown>;
  const descriptor = (
    isWin ? mod['WINDOWS_DESKTOP_HOST_DESCRIPTOR'] : mod['LINUX_HOST_DESCRIPTOR']
  ) as DesktopHostDescriptor;
  return {
    descriptor,
    osName: isWin ? 'Windows' : 'Linux',
    themeVariant: isWin ? 'fluent' : 'adwaita',
    nativeControlsLabel: isWin ? 'WinUI 3 Native Controls' : 'GTK4 Native Widgets',
  };
}
