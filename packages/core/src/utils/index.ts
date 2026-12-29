import '../globals.js';
import { Application } from '../application/index.js';
import { knownFolders, path as fsPath } from '../file-system/index.js';
import {
  Device,
  Screen,
  isAndroid,
  isApple,
  isDesktop,
  isIOS,
  isLinux,
  isMacOS,
  isMobile,
  isWindows,
} from '../platform/index.js';
import {
  clearInterval,
  clearTimeout,
  setInterval,
  setTimeout,
} from '../timer.js';

export { clearInterval, clearTimeout, setInterval, setTimeout };

export const FILE_PREFIX = 'file:///';
export const FONT_PREFIX = 'font://';
export const RESOURCE_PREFIX = 'res://';
export const SYSTEM_PREFIX = 'sys://';

export function isNullOrUndefined(value: unknown): value is null | undefined {
  return value === undefined || value === null;
}

export function isDefined(value: unknown): boolean {
  return value !== undefined;
}

export function isUndefined(value: unknown): value is undefined {
  return value === undefined;
}

export function isObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object';
}

export function isString(value: unknown): value is string {
  return typeof value === 'string' || value instanceof String;
}

export function isNumber(value: unknown): value is number {
  return typeof value === 'number' || value instanceof Number;
}

export function isBoolean(value: unknown): value is boolean {
  return typeof value === 'boolean' || value instanceof Boolean;
}

export function isFunction(value: unknown): value is (...args: never[]) => unknown {
  return typeof value === 'function';
}

export function getClass(object: unknown): string {
  return Object.prototype.toString.call(object).replace(/^\[object\s(.*)\]$/, '$1');
}

export function isFileOrResourcePath(path: unknown): boolean {
  if (!isString(path)) {
    return false;
  }
  const str = String(path);
  return (
    str.startsWith('~/') ||
    str.startsWith('/') ||
    str.startsWith(FILE_PREFIX) ||
    str.startsWith(RESOURCE_PREFIX) ||
    str.startsWith(SYSTEM_PREFIX)
  );
}

export function isDataURI(uri: unknown): boolean {
  if (!isString(uri)) {
    return false;
  }
  const firstSegment = String(uri).trim().split(',')[0];
  return Boolean(
    firstSegment &&
      firstSegment.startsWith('data:') &&
      firstSegment.includes('base64'),
  );
}

export function isFontIconURI(uri: unknown): boolean {
  if (!isString(uri)) {
    return false;
  }
  const firstSegment = String(uri).trim().split('//')[0];
  return Boolean(firstSegment && firstSegment.startsWith('font:'));
}

export function escapeRegexSymbols(source: string): string {
  return source.replace(/[-/\\^$*+?.()|[\]{}]/g, '\\$&');
}

export function convertString(value: unknown): unknown {
  if (!isString(value)) {
    return value;
  }
  const str = String(value);
  if (str.trim() === '') {
    return value;
  }

  const asNumber = +str;
  if (!Number.isNaN(asNumber)) {
    return asNumber;
  }

  const lowered = str.toLowerCase();
  if (lowered === 'true') {
    return true;
  }
  if (lowered === 'false') {
    return false;
  }
  return value;
}

// MeasureSpec constants matching Android / @nativescript/core layout helper
const MODE_SHIFT = 30;
const MODE_MASK = 0x3 << MODE_SHIFT;
const UNSPECIFIED = 0 << MODE_SHIFT;
const EXACTLY = 1 << MODE_SHIFT;
const AT_MOST = 2 << MODE_SHIFT;

export const layout = {
  MODE_SHIFT,
  MODE_MASK,
  UNSPECIFIED,
  EXACTLY,
  AT_MOST,

  getDisplayDensity(): number {
    return Screen.mainScreen.scale;
  },

  toDevicePixels(value: number): number {
    return value * Screen.mainScreen.scale;
  },

  toDeviceIndependentPixels(value: number): number {
    const scale = Screen.mainScreen.scale;
    return scale > 0 ? value / scale : value;
  },

  round(value: number): number {
    const res = Math.floor(value + 0.5);
    if (res !== 0) {
      return res;
    }
    if (value === 0) {
      return 0;
    }
    return value > 0 ? 1 : -1;
  },

  makeMeasureSpec(size: number, mode: number): number {
    return (Math.round(Math.max(0, size)) & ~MODE_MASK) | (mode & MODE_MASK);
  },

  getMeasureSpecMode(spec: number): number {
    return spec & MODE_MASK;
  },

  getMeasureSpecSize(spec: number): number {
    return spec & ~MODE_MASK;
  },

  getMode(mode: number): 'Exact' | 'AtMost' | 'Unspecified' {
    switch (mode) {
      case EXACTLY:
        return 'Exact';
      case AT_MOST:
        return 'AtMost';
      default:
        return 'Unspecified';
    }
  },

  measureSpecToString(measureSpec: number): string {
    const mode = layout.getMeasureSpecMode(measureSpec);
    const size = layout.getMeasureSpecSize(measureSpec);
    const label =
      mode === EXACTLY
        ? 'EXACTLY'
        : mode === AT_MOST
          ? 'AT_MOST'
          : 'UNSPECIFIED';
    return `MeasureSpec: ${label} ${size}`;
  },

  hasRtlSupport(): boolean {
    const g = globalThis as Record<string, any>;
    if (!g.android) {
      return true;
    }
    try {
      const ctx = Application.android?.context ?? Application.android?.nativeApp;
      const appInfo = (ctx as { getApplicationInfo?: () => { flags?: number } } | undefined)?.getApplicationInfo?.();
      const flag = Number(g.android?.content?.pm?.ApplicationInfo?.FLAG_SUPPORTS_RTL ?? 0x400000);
      if (appInfo && typeof appInfo.flags === 'number') {
        return (appInfo.flags & flag) === flag;
      }
    } catch {
      // Fall through to default true when native context is unavailable
    }
    return true;
  },
} as const;

export interface DebouncedFunction<T extends (...args: never[]) => unknown> {
  (...args: Parameters<T>): void;
  cancel(): void;
}

export function debounce<T extends (...args: never[]) => unknown>(
  fn: T,
  delayMs: number,
): DebouncedFunction<T> {
  let timerId: ReturnType<typeof globalThis.setTimeout> | undefined;
  const debounced = function (this: unknown, ...args: Parameters<T>): void {
    if (timerId !== undefined) {
      globalThis.clearTimeout(timerId);
    }
    timerId = globalThis.setTimeout(() => {
      timerId = undefined;
      fn.apply(this, args);
    }, delayMs);
  } as DebouncedFunction<T>;

  debounced.cancel = (): void => {
    if (timerId !== undefined) {
      globalThis.clearTimeout(timerId);
      timerId = undefined;
    }
  };

  return debounced;
}

export interface ThrottledFunction<T extends (...args: never[]) => unknown> {
  (...args: Parameters<T>): void;
  cancel(): void;
}

export function throttle<T extends (...args: never[]) => unknown>(
  fn: T,
  intervalMs: number,
): ThrottledFunction<T> {
  let lastCallTime = 0;
  let timerId: ReturnType<typeof globalThis.setTimeout> | undefined;
  let pendingArgs: Parameters<T> | undefined;
  let pendingThis: unknown;

  const throttled = function (this: unknown, ...args: Parameters<T>): void {
    const now = Date.now();
    const remaining = intervalMs - (now - lastCallTime);
    if (remaining <= 0 || lastCallTime === 0) {
      if (timerId !== undefined) {
        globalThis.clearTimeout(timerId);
        timerId = undefined;
      }
      lastCallTime = now;
      pendingArgs = undefined;
      fn.apply(this, args);
    } else {
      pendingArgs = args;
      pendingThis = this;
      if (timerId === undefined) {
        timerId = globalThis.setTimeout(() => {
          timerId = undefined;
          lastCallTime = Date.now();
          if (pendingArgs !== undefined) {
            const toCall = pendingArgs;
            const ctx = pendingThis;
            pendingArgs = undefined;
            pendingThis = undefined;
            fn.apply(ctx, toCall);
          }
        }, remaining);
      }
    }
  } as ThrottledFunction<T>;

  throttled.cancel = (): void => {
    if (timerId !== undefined) {
      globalThis.clearTimeout(timerId);
      timerId = undefined;
    }
    pendingArgs = undefined;
    pendingThis = undefined;
  };

  return throttled;
}

export type OpenUrlHandler = (url: string) => boolean;
export type MainThreadDispatcher = (fn: () => void) => void;
export type MainThreadChecker = () => boolean;

let openUrlHandler: OpenUrlHandler | undefined;
let mainThreadDispatcher: MainThreadDispatcher | undefined;
let uiThreadDispatcher: MainThreadDispatcher | undefined;
let mainThreadChecker: MainThreadChecker | undefined;

export function setOpenUrlHandler(handler: OpenUrlHandler | undefined): void {
  openUrlHandler = handler;
}

export function openUrl(url: string): boolean {
  if (!isString(url) || url.trim() === '') {
    return false;
  }
  if (openUrlHandler) {
    return openUrlHandler(url);
  }
  const g = globalThis as { __nsOpenUrl?: OpenUrlHandler };
  if (typeof g.__nsOpenUrl === 'function') {
    return g.__nsOpenUrl(url);
  }
  return false;
}

export const ios = {
  get MajorVersion(): number {
    if (!isIOS) {
      return 0;
    }
    const parsed = Number.parseInt(Device.osVersion, 10);
    return Number.isFinite(parsed) ? parsed : 0;
  },

  getter<T>(thisArg: T, property: unknown): unknown {
    if (typeof property === 'function') {
      return (property as (this: T) => unknown).call(thisArg);
    }
    return property;
  },

  collections: {
    jsArrayToNSArray<T>(arr: readonly T[]): readonly T[] {
      return arr;
    },
    nsArrayToJSArray<T>(arr: readonly T[] | null | undefined): T[] {
      return arr ? Array.from(arr) : [];
    },
  },
};

interface NsAndroidUtilsLike {
  getResourceId?(ctx: unknown, name: string, defType: string | null): number;
  getPaletteColor?(ctx: unknown, name: string): number | null;
  setSoftInputVisible?(view: unknown, visible: boolean): void;
  dismissSoftInputForActivity?(activity: unknown): void;
}

interface AndroidRuntimeGlobals {
  org?: {
    nativescript?: {
      experiment?: {
        NsAndroidUtils?: NsAndroidUtilsLike;
      };
    };
  };
  com?: {
    tns?: {
      NativeScriptApplication?: {
        getInstance?(): {
          getApplicationContext?(): unknown;
        } | null;
      };
    };
  };
}

let cachedResContext: unknown = undefined;
let cachedResourcesObj:
  | { getIdentifier?(n: string, t: string | null, p: string | null): number }
  | undefined = undefined;
let cachedPackageName: string | undefined = undefined;
const cachedResourceIds = new Map<string, number>();

function getNsAndroidUtils(): NsAndroidUtilsLike | undefined {
  const g = globalThis as unknown as AndroidRuntimeGlobals;
  return g.org?.nativescript?.experiment?.NsAndroidUtils;
}

function syncResourceContextCache(ctx: unknown): void {
  if (ctx !== cachedResContext) {
    cachedResContext = ctx;
    cachedResourcesObj = undefined;
    cachedPackageName = undefined;
    cachedResourceIds.clear();
  }
}

export const android = {
  getApplication(): unknown {
    const g = globalThis as unknown as AndroidRuntimeGlobals;
    return (
      Application.android?.nativeApp ??
      g.com?.tns?.NativeScriptApplication?.getInstance?.() ??
      undefined
    );
  },

  getApplicationContext(): unknown {
    const g = globalThis as unknown as AndroidRuntimeGlobals;
    return (
      Application.android?.context ??
      g.com?.tns?.NativeScriptApplication?.getInstance?.()?.getApplicationContext?.() ??
      undefined
    );
  },

  getCurrentActivity(): unknown {
    return Application.android?.foregroundActivity ?? Application.android?.startActivity;
  },

  collections: {
    stringSetToStringArray(set: Iterable<string> | null | undefined): string[] {
      return set ? Array.from(set) : [];
    },
  },

  resources: {
    getId(name: string): number {
      const ctx = android.getApplicationContext() as
        | {
            getResources?(): {
              getIdentifier?(n: string, t: string | null, p: string | null): number;
            };
            getPackageName?(): string;
          }
        | undefined;
      if (!ctx) {
        return 0;
      }
      syncResourceContextCache(ctx);
      const cached = cachedResourceIds.get(name);
      if (cached !== undefined) {
        return cached;
      }

      const helper = getNsAndroidUtils();
      if (helper && typeof helper.getResourceId === 'function') {
        const id = Number(helper.getResourceId(ctx, name, 'id')) || 0;
        if (id !== 0) {
          cachedResourceIds.set(name, id);
        }
        return id;
      }

      const res = cachedResourcesObj ?? (cachedResourcesObj = ctx.getResources?.());
      if (!res || typeof res.getIdentifier !== 'function') {
        return 0;
      }
      const pkg = cachedPackageName ?? (cachedPackageName = ctx.getPackageName?.() ?? '');
      let id: number;
      if (name.startsWith(':')) {
        id = Number(res.getIdentifier(`${pkg}${name}`, null, null)) || 0;
      } else if (name.includes(':')) {
        id = Number(res.getIdentifier(name, null, null)) || 0;
      } else {
        id = Number(res.getIdentifier(name, 'id', pkg)) || 0;
      }
      if (id !== 0) {
        cachedResourceIds.set(name, id);
      }
      return id;
    },

    getDrawableId(name: string): number {
      return android.resources.getId(`:drawable/${name}`);
    },

    getStringId(name: string): number {
      return android.resources.getId(`:string/${name}`);
    },

    getPalleteColor(name: string, context?: unknown): number | undefined {
      const ctx = (context ?? android.getCurrentActivity() ?? android.getApplicationContext()) as
        | { getTheme?(): { resolveAttribute?(id: number, tv: unknown, resolve: boolean): boolean } }
        | undefined;
      if (!ctx) {
        return undefined;
      }
      const helper = getNsAndroidUtils();
      if (helper && typeof helper.getPaletteColor === 'function') {
        const color = helper.getPaletteColor(ctx, name);
        return color === null || color === undefined ? undefined : Number(color);
      }
      const g = globalThis as Record<string, any>;
      if (!ctx.getTheme || !g.android?.util?.TypedValue) {
        return undefined;
      }
      const attrId = android.resources.getId(`:attr/${name}`);
      if (!attrId) return undefined;
      const tv = new g.android.util.TypedValue();
      return ctx.getTheme().resolveAttribute?.(attrId, tv, true) ? Number(tv.data) : undefined;
    },
  },

  showSoftInput(nativeView: unknown): void {
    const helper = getNsAndroidUtils();
    if (nativeView && helper && typeof helper.setSoftInputVisible === 'function') {
      helper.setSoftInputVisible(nativeView, true);
      return;
    }
    const g = globalThis as Record<string, any>;
    const v = nativeView as { getContext?(): any } | undefined;
    const ctx = v?.getContext?.() ?? android.getApplicationContext();
    const imm = ctx?.getSystemService?.(g.android?.content?.Context?.INPUT_METHOD_SERVICE);
    if (imm && typeof imm.showSoftInput === 'function') {
      imm.showSoftInput(
        nativeView,
        g.android?.view?.inputmethod?.InputMethodManager?.SHOW_IMPLICIT ?? 1,
      );
    }
  },

  dismissSoftInput(nativeView?: unknown): void {
    const helper = getNsAndroidUtils();
    if (helper && typeof helper.setSoftInputVisible === 'function') {
      if (nativeView) {
        helper.setSoftInputVisible(nativeView, false);
        return;
      }
      const activity = android.getCurrentActivity();
      if (activity && typeof helper.dismissSoftInputForActivity === 'function') {
        helper.dismissSoftInputForActivity(activity);
        return;
      }
    }
    const g = globalThis as Record<string, any>;
    const v = nativeView as { getContext?(): any; getWindowToken?(): unknown } | undefined;
    const activity = android.getCurrentActivity() as
      | { getCurrentFocus?(): { getWindowToken?(): unknown } | null }
      | undefined;
    const target = v ?? activity?.getCurrentFocus?.();
    const ctx = v?.getContext?.() ?? android.getApplicationContext();
    const imm = ctx?.getSystemService?.(g.android?.content?.Context?.INPUT_METHOD_SERVICE);
    const token = target?.getWindowToken?.();
    if (imm && token && typeof imm.hideSoftInputFromWindow === 'function') {
      imm.hideSoftInputFromWindow(token, 0);
    }
  },
};

export function getSdkVersion(): number {
  const parsed = Number.parseFloat(Device.sdkVersion);
  return Number.isFinite(parsed) ? parsed : 0;
}

export function setMainThreadHooks(hooks: {
  isMainThread?: MainThreadChecker | undefined;
  dispatchToMainThread?: MainThreadDispatcher | undefined;
  dispatchToUIThread?: MainThreadDispatcher | undefined;
}): void {
  mainThreadChecker = hooks.isMainThread;
  mainThreadDispatcher = hooks.dispatchToMainThread;
  uiThreadDispatcher = hooks.dispatchToUIThread;
}

export function isMainThread(): boolean {
  if (mainThreadChecker) {
    return mainThreadChecker();
  }
  const g = globalThis as { __nsIsMainThread?: MainThreadChecker };
  if (typeof g.__nsIsMainThread === 'function') {
    return g.__nsIsMainThread();
  }
  return true;
}

export function dispatchToMainThread(func: () => void): void {
  if (mainThreadDispatcher) {
    mainThreadDispatcher(func);
    return;
  }
  queueMicrotask(func);
}

export function dispatchToUIThread(func: () => void): void {
  if (uiThreadDispatcher) {
    uiThreadDispatcher(func);
    return;
  }
  dispatchToMainThread(func);
}

export function executeOnMainThread(func: () => void): void {
  if (isMainThread()) {
    func();
  } else {
    dispatchToMainThread(func);
  }
}

export function executeOnUIThread(func: () => void): void {
  dispatchToUIThread(func);
}

export function mainThreadify<T extends (...args: never[]) => unknown>(
  func: T,
): (...args: Parameters<T>) => void {
  return function (this: unknown, ...args: Parameters<T>): void {
    executeOnMainThread(() => {
      func.apply(this, args);
    });
  };
}

export function GC(): void {
  const g = globalThis as { gc?: () => void };
  if (typeof g.gc === 'function') {
    g.gc();
  }
}

const URL_SCHEME_RE = /^([a-zA-Z][a-zA-Z\d+.-]*):/;
const FORBIDDEN_ENCODED_PATH_RE = /%(?:00|2f|5c)/i;

function normalizeRelativeSegments(rawPath: string): string | null {
  if (rawPath.includes('\0') || rawPath.includes('\\')) {
    return null;
  }
  const segments = rawPath.split('/');
  const output: string[] = [];
  for (let index = 0; index < segments.length; index++) {
    const segment = segments[index]!;
    if (segment === '' || segment === '.') {
      continue;
    }
    if (segment === '..') {
      if (output.length === 0) {
        return null;
      }
      output.pop();
    } else {
      output.push(segment);
    }
  }
  return output.join('/');
}

function removeDotSegments(rawPath: string): string {
  const segments = rawPath.slice(1).split('/');
  const output: string[] = [];
  for (let index = 0; index < segments.length; index++) {
    const segment = segments[index]!;
    const dots = segment.replace(/%2e/gi, '.');
    const isLast = index === segments.length - 1;
    if (dots === '..') {
      output.pop();
    } else if (dots !== '.') {
      output.push(segment);
      continue;
    }
    if (isLast) {
      output.push('');
    }
  }
  return '/' + output.join('/');
}

function decodeLocalUrlPath(rawPath: string): string | null {
  if (FORBIDDEN_ENCODED_PATH_RE.test(rawPath) || rawPath.includes('\\')) {
    return null;
  }
  try {
    const decoded = decodeURIComponent(rawPath);
    if (decoded.includes('\0') || decoded.includes('\\')) {
      return null;
    }
    return decoded;
  } catch {
    return null;
  }
}

function parseLocalUrl(url: string): { scheme: 'app' | 'file'; path: string } | null {
  const match = URL_SCHEME_RE.exec(url);
  if (!match) {
    return null;
  }
  const scheme = match[1]!.toLowerCase();
  if (scheme !== 'app' && scheme !== 'file') {
    return null;
  }
  let rest = url.slice(match[0].length);
  const queryOrFragment = rest.search(/[?#]/);
  if (queryOrFragment !== -1) {
    rest = rest.slice(0, queryOrFragment);
  }
  if (rest.startsWith('//')) {
    const pathStart = rest.indexOf('/', 2);
    const host = pathStart === -1 ? rest.slice(2) : rest.slice(2, pathStart);
    if (host !== '' && (scheme === 'file' ? host.toLowerCase() : host) !== 'localhost') {
      return null;
    }
    rest = pathStart === -1 ? '' : rest.slice(pathStart);
  }
  if (!rest.startsWith('/')) {
    return null;
  }
  const decoded = decodeLocalUrlPath(rest);
  if (decoded === null) {
    return null;
  }
  return { scheme, path: removeDotSegments(decoded) };
}

export function appRelativePath(pathOrUrl: string): string | null {
  if (typeof pathOrUrl !== 'string') {
    return null;
  }
  if (pathOrUrl.startsWith('~/')) {
    return normalizeRelativeSegments(pathOrUrl.slice(2));
  }
  const parsed = parseLocalUrl(pathOrUrl);
  return parsed?.scheme === 'app' ? parsed.path.replace(/^\/+/, '') : null;
}

export function fileUrlToPath(url: string): string | null {
  if (typeof url !== 'string') {
    return null;
  }
  const parsed = parseLocalUrl(url);
  return parsed?.scheme === 'file' ? parsed.path : null;
}

export function resolveFilePath(pathOrUrl: string): string | null {
  if (typeof pathOrUrl !== 'string') {
    return null;
  }
  const appRelative = appRelativePath(pathOrUrl);
  if (appRelative !== null) {
    return fsPath.join(knownFolders.currentApp().path, appRelative);
  }
  if (pathOrUrl.startsWith('/')) {
    return pathOrUrl;
  }
  return fileUrlToPath(pathOrUrl);
}

const SEMVER_PATTERN = /^(\d+)\.(\d+)\.(\d+)(-[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?(?:\+[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?$/;

export function isVersionAtLeast(
  version: unknown,
  major: number,
  minor: number,
  patch: number,
): boolean {
  if (typeof version !== 'string') {
    return false;
  }
  const match = SEMVER_PATTERN.exec(version);
  if (!match) {
    return false;
  }
  const parts = [Number(match[1]), Number(match[2]), Number(match[3])];
  const target = [major, minor, patch];
  for (let i = 0; i < parts.length; i++) {
    if (parts[i] !== target[i]) {
      return parts[i]! > target[i]!;
    }
  }
  return match[4] === undefined;
}

export function runtimeCopiesTypedArraysToByteArrays(): boolean {
  const g = globalThis as { __runtimeVersion?: unknown };
  return isVersionAtLeast(g.__runtimeVersion, 9, 1, 2);
}

export function releaseNativeObject(object: unknown): void {
  const g = globalThis as { __releaseNativeCounterpart?: (obj: unknown) => void };
  if (object !== null && object !== undefined && typeof g.__releaseNativeCounterpart === 'function') {
    g.__releaseNativeCounterpart(object);
  }
}

export function queueMacrotask(task: () => void): void {
  if (typeof task !== 'function') {
    return;
  }
  const g = globalThis as unknown as {
    setImmediate?: (fn: () => void) => unknown;
  };
  if (typeof g.setImmediate === 'function') {
    g.setImmediate(task);
    return;
  }
  setTimeout(task, 0);
}

export function dataSerialize(data?: any, wrapPrimitives = false): any {
  const g = globalThis as Record<string, any>;
  if (data === null || data === undefined) {
    return null;
  }
  if (typeof g['java'] !== 'undefined') {
    const javaLang = g['java']?.lang;
    const javaUtil = g['java']?.util;
    if (typeof data === 'string') return data;
    if (typeof data === 'boolean') {
      return wrapPrimitives && javaLang?.Boolean ? new javaLang.Boolean(data) : data;
    }
    if (typeof data === 'number') {
      if (!wrapPrimitives) return data;
      if (Number.isInteger(data) && javaLang?.Integer) return new javaLang.Integer(data);
      if (javaLang?.Double) return new javaLang.Double(data);
      return data;
    }
    if (Array.isArray(data) && javaUtil?.ArrayList) {
      const list = new javaUtil.ArrayList();
      for (let i = 0; i < data.length; i++) {
        list.add(dataSerialize(data[i], true));
      }
      return list;
    }
    if (typeof data === 'object' && javaUtil?.HashMap) {
      const map = new javaUtil.HashMap();
      for (const key of Object.keys(data)) {
        map.put(key, dataSerialize(data[key], true));
      }
      return map;
    }
  }
  return data;
}

export function dataDeserialize(nativeData?: any): any {
  if (nativeData === null || nativeData === undefined) {
    return nativeData;
  }
  if (typeof nativeData !== 'object') {
    return nativeData;
  }
  const g = globalThis as Record<string, any>;
  if (typeof g['java'] !== 'undefined') {
    const javaUtil = g['java']?.util;
    const javaLang = g['java']?.lang;
    if (javaLang?.Boolean && nativeData instanceof javaLang.Boolean) {
      return Boolean(nativeData.booleanValue());
    }
    if (javaLang?.Number && nativeData instanceof javaLang.Number) {
      return Number(nativeData.doubleValue());
    }
    if (javaLang?.String && nativeData instanceof javaLang.String) {
      return String(nativeData);
    }
    if (javaUtil?.List && nativeData instanceof javaUtil.List) {
      const len = Number(nativeData.size());
      const out: any[] = [];
      for (let i = 0; i < len; i++) {
        out.push(dataDeserialize(nativeData.get(i)));
      }
      return out;
    }
    if (javaUtil?.Map && nativeData instanceof javaUtil.Map) {
      const out: Record<string, any> = {};
      const it = nativeData.keySet().iterator();
      while (it.hasNext()) {
        const k = String(it.next());
        out[k] = dataDeserialize(nativeData.get(k));
      }
      return out;
    }
  }
  return nativeData;
}

export const Utils = {
  FILE_PREFIX,
  FONT_PREFIX,
  RESOURCE_PREFIX,
  SYSTEM_PREFIX,
  get SDK_VERSION(): number {
    return getSdkVersion();
  },
  ios,
  android,
  platform: {
    get isAndroid() {
      return isAndroid;
    },
    get isIOS() {
      return isIOS;
    },
    get isWindows() {
      return isWindows;
    },
    get isLinux() {
      return isLinux;
    },
    get isMacOS() {
      return isMacOS;
    },
    get isDesktop() {
      return isDesktop;
    },
    get isMobile() {
      return isMobile;
    },
    get isApple() {
      return isApple;
    },
    Device,
    Screen,
  },
  isNullOrUndefined,
  isDefined,
  isUndefined,
  isObject,
  isString,
  isNumber,
  isBoolean,
  isFunction,
  getClass,
  isFileOrResourcePath,
  isDataURI,
  isFontIconURI,
  escapeRegexSymbols,
  convertString,
  layout,
  debounce,
  throttle,
  openUrl,
  setOpenUrlHandler,
  setInterval,
  clearInterval,
  setTimeout,
  clearTimeout,
  queueMacrotask,
  dataSerialize,
  dataDeserialize,
  setMainThreadHooks,
  isMainThread,
  dispatchToMainThread,
  dispatchToUIThread,
  executeOnMainThread,
  executeOnUIThread,
  mainThreadify,
  GC,
  releaseNativeObject,
  appRelativePath,
  fileUrlToPath,
  resolveFilePath,
  isVersionAtLeast,
  runtimeCopiesTypedArraysToByteArrays,
} as const;
