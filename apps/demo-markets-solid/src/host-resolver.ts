import type { DesktopHostDescriptor } from '@ns-experiment/host';

export interface ResolvedDesktopHost {
  readonly descriptor: DesktopHostDescriptor;
  readonly osName: string;
  readonly nativeControlsLabel: string;
}

/**
 * Runtime Node.js desktop host loader for `@ns-experiment/demo-markets-solid`.
 * Selects `@ns-experiment/host-windows` on `win32` and `@ns-experiment/host-linux`
 * on `linux`. Under Vite bundling with platform-suffixed resolution,
 * `host-resolver.windows.ts` or `host-resolver.linux.ts` can also be chosen statically.
 */
export async function resolveOsDesktopHost(): Promise<ResolvedDesktopHost> {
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
    nativeControlsLabel: isWin ? 'WinUI 3 Native Controls' : 'GTK4 Native Widgets',
  };
}
