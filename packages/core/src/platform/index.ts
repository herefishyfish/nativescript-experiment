export const platformNames = {
  android: 'Android',
  ios: 'iOS',
  visionos: 'visionOS',
  tvos: 'tvOS',
  macos: 'macOS',
  windows: 'Windows',
  linux: 'Linux',
} as const;

export type PlatformName = (typeof platformNames)[keyof typeof platformNames];

export const DeviceType = {
  Phone: 'Phone',
  Tablet: 'Tablet',
  Desktop: 'Desktop',
} as const;

export type DeviceTypeName = (typeof DeviceType)[keyof typeof DeviceType];

export interface DeviceInfo {
  readonly manufacturer: string;
  readonly model: string;
  readonly os: string;
  readonly osVersion: string;
  readonly sdkVersion: string;
  readonly deviceType: DeviceTypeName | string;
  readonly uuid: string;
  readonly language: string;
  readonly region: string;
}

export interface ScreenMetrics {
  readonly widthPixels: number;
  readonly heightPixels: number;
  readonly scale: number;
  readonly widthDIPs: number;
  readonly heightDIPs: number;
}

export interface PlatformInfoInput {
  device?: Partial<{
    manufacturer: string;
    model: string;
    os: string;
    osVersion: string;
    sdkVersion: string;
    deviceType: DeviceTypeName | string;
    uuid: string;
    language: string;
    region: string;
  }>;
  screen?: Partial<{
    widthPixels: number;
    heightPixels: number;
    scale: number;
    widthDIPs: number;
    heightDIPs: number;
  }>;
}

interface MutableDeviceState {
  manufacturer: string;
  model: string;
  os: string;
  osVersion: string;
  sdkVersion: string;
  deviceType: DeviceTypeName | string;
  uuid: string;
  language: string;
  region: string;
}

interface MutableScreenState {
  widthPixels: number;
  heightPixels: number;
  scale: number;
  widthDIPsOverride: number | undefined;
  heightDIPsOverride: number | undefined;
}

function detectHostOs(): PlatformName {
  const g = globalThis as Record<string, unknown>;
  if (g['__ANDROID__'] === true) {
    return platformNames.android;
  }
  if (g['__TVOS__'] === true) {
    return platformNames.tvos;
  }
  if (g['__VISIONOS__'] === true) {
    return platformNames.visionos;
  }
  if (g['__IOS__'] === true) {
    return platformNames.ios;
  }
  if (g['__MACOS__'] === true) {
    return platformNames.macos;
  }
  if (g['__WINDOWS__'] === true) {
    return platformNames.windows;
  }
  if (
    typeof (g['Microsoft'] as { UI?: { Xaml?: unknown } } | undefined)?.UI?.Xaml !== 'undefined'
  ) {
    return platformNames.windows;
  }
  if (g['__LINUX__'] === true) {
    return platformNames.linux;
  }

  const proc = (globalThis as { process?: { platform?: string } }).process;
  switch (proc?.platform) {
    case 'darwin':
      return platformNames.macos;
    case 'win32':
      return platformNames.windows;
    case 'android':
      return platformNames.android;
    case 'linux':
      return platformNames.linux;
    default:
      return platformNames.linux;
  }
}

function detectDefaultLocale(): { language: string; region: string } {
  try {
    const resolved = Intl.DateTimeFormat().resolvedOptions().locale;
    if (resolved) {
      const parts = resolved.split(/[-_]/);
      const language = parts[0] || 'en';
      const region = parts[1]?.toUpperCase() || 'US';
      return { language: `${language}-${region}`, region };
    }
  } catch {
    // Fallback when Intl is unavailable
  }
  return { language: 'en-US', region: 'US' };
}

function isAppleOsName(os: string): boolean {
  const n = os.toLowerCase();
  return n === 'ios' || n === 'macos' || n === 'darwin' || n === 'tvos' || n === 'visionos';
}

function createDefaultDeviceState(): MutableDeviceState {
  const os = detectHostOs();
  const isNativeDeviceOs =
    os === platformNames.ios ||
    os === platformNames.android ||
    os === platformNames.tvos ||
    os === platformNames.visionos;
  const locale = detectDefaultLocale();
  const proc = (globalThis as { process?: { version?: string; arch?: string } }).process;
  return {
    manufacturer: isAppleOsName(os) ? 'Apple' : 'Generic',
    model: isNativeDeviceOs ? `${os} Device` : `${os} (${proc?.arch ?? 'unknown'})`,
    os,
    osVersion: proc?.version ?? '1.0.0',
    sdkVersion: '1.0.0',
    deviceType: isNativeDeviceOs ? DeviceType.Phone : DeviceType.Desktop,
    uuid: '00000000-0000-4000-8000-000000000000',
    language: locale.language,
    region: locale.region,
  };
}

function createDefaultScreenState(): MutableScreenState {
  return {
    widthPixels: 1920,
    heightPixels: 1080,
    scale: 1,
    widthDIPsOverride: undefined,
    heightDIPsOverride: undefined,
  };
}

const deviceState: MutableDeviceState = createDefaultDeviceState();
const screenState: MutableScreenState = createDefaultScreenState();

export let isIOS = false;
export let isAndroid = false;
export let isVisionOS = false;
export let isTvOS = false;
export let isMacOS = false;
export let isWindows = false;
export let isLinux = false;
export let isDesktop = false;
export let isMobile = false;
export let isApple = false;

function syncPlatformFlags(): void {
  const normalized = deviceState.os.toLowerCase();
  isVisionOS = normalized === 'visionos';
  isTvOS = normalized === 'tvos';
  isIOS = normalized === 'ios' || isVisionOS || isTvOS;
  isAndroid = normalized === 'android';
  isMacOS = normalized === 'macos' || normalized === 'darwin';
  isWindows = normalized === 'windows' || normalized === 'win32';
  isLinux = normalized === 'linux';
  isApple = isIOS || isMacOS;
  isMobile = isIOS || isAndroid;
  isDesktop = isMacOS || isWindows || isLinux;
}

syncPlatformFlags();

export const Device: DeviceInfo = {
  get manufacturer(): string {
    return deviceState.manufacturer;
  },
  get model(): string {
    return deviceState.model;
  },
  get os(): string {
    return deviceState.os;
  },
  get osVersion(): string {
    return deviceState.osVersion;
  },
  get sdkVersion(): string {
    return deviceState.sdkVersion;
  },
  get deviceType(): DeviceTypeName | string {
    return deviceState.deviceType;
  },
  get uuid(): string {
    return deviceState.uuid;
  },
  get language(): string {
    return deviceState.language;
  },
  get region(): string {
    return deviceState.region;
  },
};

const mainScreenMetrics: ScreenMetrics = {
  get widthPixels(): number {
    return screenState.widthPixels;
  },
  get heightPixels(): number {
    return screenState.heightPixels;
  },
  get scale(): number {
    return screenState.scale;
  },
  get widthDIPs(): number {
    if (screenState.widthDIPsOverride !== undefined) {
      return screenState.widthDIPsOverride;
    }
    return screenState.scale > 0 ? screenState.widthPixels / screenState.scale : screenState.widthPixels;
  },
  get heightDIPs(): number {
    if (screenState.heightDIPsOverride !== undefined) {
      return screenState.heightDIPsOverride;
    }
    return screenState.scale > 0 ? screenState.heightPixels / screenState.scale : screenState.heightPixels;
  },
};

export const Screen: { readonly mainScreen: ScreenMetrics } = {
  get mainScreen(): ScreenMetrics {
    return mainScreenMetrics;
  },
};

export function setPlatformInfo(info: PlatformInfoInput): void {
  if (info.device) {
    if (info.device.manufacturer !== undefined) deviceState.manufacturer = info.device.manufacturer;
    if (info.device.model !== undefined) deviceState.model = info.device.model;
    if (info.device.os !== undefined) deviceState.os = info.device.os;
    if (info.device.osVersion !== undefined) deviceState.osVersion = info.device.osVersion;
    if (info.device.sdkVersion !== undefined) deviceState.sdkVersion = info.device.sdkVersion;
    if (info.device.deviceType !== undefined) deviceState.deviceType = info.device.deviceType;
    if (info.device.uuid !== undefined) deviceState.uuid = info.device.uuid;
    if (info.device.language !== undefined) deviceState.language = info.device.language;
    if (info.device.region !== undefined) deviceState.region = info.device.region;
    syncPlatformFlags();
  }

  if (info.screen) {
    if (info.screen.scale !== undefined) {
      if (info.screen.scale <= 0 || !Number.isFinite(info.screen.scale)) {
        throw new RangeError('Screen scale must be a positive finite number.');
      }
      screenState.scale = info.screen.scale;
    }
    if (info.screen.widthPixels !== undefined) {
      screenState.widthPixels = info.screen.widthPixels;
      if (info.screen.widthDIPs === undefined) {
        screenState.widthDIPsOverride = undefined;
      }
    }
    if (info.screen.heightPixels !== undefined) {
      screenState.heightPixels = info.screen.heightPixels;
      if (info.screen.heightDIPs === undefined) {
        screenState.heightDIPsOverride = undefined;
      }
    }
    if (info.screen.widthDIPs !== undefined) {
      screenState.widthDIPsOverride = info.screen.widthDIPs;
    }
    if (info.screen.heightDIPs !== undefined) {
      screenState.heightDIPsOverride = info.screen.heightDIPs;
    }
  }
}

export function resetPlatformInfo(): void {
  Object.assign(deviceState, createDefaultDeviceState());
  Object.assign(screenState, createDefaultScreenState());
  syncPlatformFlags();
}
