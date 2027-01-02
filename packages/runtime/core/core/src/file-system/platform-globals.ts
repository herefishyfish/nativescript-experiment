/**
 * Quarantined, strictly typed discovery boundary for all `globalThis` native
 * host bridges and Node.js built-in modules used by `file-system`.
 *
 * ZERO `Record<string, any>` or unsafe `any` casts: every global property is
 * validated through `unknown` runtime type guards at discovery time.
 */

import type { FileSystemEntry } from './types.js';

export interface NodeFsStatsLike {
  isDirectory(): boolean;
  isFile(): boolean;
  size: number;
  mtime: Date;
}

export interface NodeFsDirentLike {
  name: string;
  isDirectory(): boolean;
}

export interface NodeFsModuleLike {
  existsSync?(p: string): boolean;
  statSync(p: string): NodeFsStatsLike;
  readFileSync(p: string): Uint8Array;
  writeFileSync?(p: string, data: Uint8Array | string, encoding?: string): void;
  appendFileSync?(p: string, data: Uint8Array | string, encoding?: string): void;
  mkdirSync?(p: string, opts?: { recursive?: boolean }): void;
  copyFileSync?(src: string, dest: string): void;
  renameSync?(oldPath: string, newPath: string): void;
  rmSync?(p: string, opts?: { recursive?: boolean; force?: boolean }): void;
  unlinkSync?(p: string): void;
  readdirSync(p: string, opts: { withFileTypes: true }): NodeFsDirentLike[];
}

export interface NodeOsModuleLike {
  homedir?(): string;
  tmpdir?(): string;
}

export interface AndroidFsHelperBridge {
  initKnownDirsJson?(ctx: unknown): string;
  statPacked(p: string): ArrayLike<number | bigint>;
  ensureDir?(p: string): unknown;
  ensureFile(p: string): unknown;
  readBytesDirect(p: string): unknown;
  writeBytesDirect(
    p: string,
    buf: Uint8Array | null,
    len: number,
    append?: boolean,
  ): boolean | void;
  readText?(p: string, encoding: string): string | null | undefined;
  writeText?(p: string, content: string, encoding: string): boolean | void;
  appendText?(p: string, content: string, encoding: string): boolean | void;
  copyFile(src: string, dst: string): boolean;
  rename(src: string, dst: string): boolean;
  deleteRecursive(p: string): unknown;
  clearFolder?(p: string): unknown;
  listEntriesJson(p: string): string | null | undefined;
}

export interface AndroidJavaFileInstance {
  exists(): boolean;
  isDirectory(): boolean;
  isFile(): boolean;
  mkdirs(): boolean;
  createNewFile(): boolean;
  length(): number;
  lastModified(): number;
  getAbsolutePath(): string;
  getName(): string;
  getParentFile(): AndroidJavaFileInstance | null;
  listFiles(): ArrayLike<AndroidJavaFileInstance> | null;
  renameTo(dest: AndroidJavaFileInstance): boolean;
  delete(): boolean;
}

export interface AndroidJavaFileCtor {
  new (path: string): AndroidJavaFileInstance;
  new (parent: AndroidJavaFileInstance, child: string): AndroidJavaFileInstance;
}

export interface AndroidFileInputStreamInstance {
  read(buf: unknown, offset: number, len: number): number;
  close(): void;
}

export interface AndroidFileInputStreamCtor {
  new (file: AndroidJavaFileInstance): AndroidFileInputStreamInstance;
}

export interface AndroidFileOutputStreamInstance {
  write(bytes: unknown): void;
  close(): void;
}

export interface AndroidFileOutputStreamCtor {
  new (file: AndroidJavaFileInstance, append: boolean): AndroidFileOutputStreamInstance;
}

export interface AndroidContextLike {
  getFilesDir?(): AndroidJavaFileInstance;
  getCacheDir?(): AndroidJavaFileInstance | null;
  getExternalFilesDir?(type: string | null): AndroidJavaFileInstance | null;
  getApplicationContext?(): AndroidContextLike | null;
}

export interface AndroidFsGlobals {
  fsHelper: AndroidFsHelperBridge | null;
  appContext: AndroidContextLike | null;
  javaFileCtor: AndroidJavaFileCtor | null;
  fileInputStreamCtor: AndroidFileInputStreamCtor | null;
  fileOutputStreamCtor: AndroidFileOutputStreamCtor | null;
  hasAndroidNamespace: boolean;
}

export interface NativeSyncFsBridge {
  readonly documentsPath: string;
  readonly externalDocumentsPath?: string | undefined;
  readonly tempPath: string;
  readonly currentAppPath: string;
  exists(targetPath: string): boolean;
  isFolder(targetPath: string): boolean;
  isFile(targetPath: string): boolean;
  ensureFolder(folderPath: string): void;
  ensureFile(filePath: string): void;
  readBytes(filePath: string): Uint8Array | ArrayBuffer | null | undefined;
  writeBytes(filePath: string, data: Uint8Array): void;
  appendBytes(filePath: string, data: Uint8Array): void;
  readText?(filePath: string, encoding?: string): string;
  writeText?(filePath: string, content: string, encoding?: string): void;
  appendText?(filePath: string, content: string, encoding?: string): void;
  copyFile(srcPath: string, destPath: string): void;
  rename(oldPath: string, newPath: string): void;
  remove(targetPath: string): void;
  clearFolder(folderPath: string): void;
  listEntries(folderPath: string): FileSystemEntry[];
  getSize(filePath: string): number;
  getLastModified(targetPath: string): Date | number;
}

export interface WindowsStorageKnownPaths {
  documentsPath: string;
  tempPath: string;
  currentAppPath: string;
}

export interface WindowsFsGlobals {
  syncBridge: NativeSyncFsBridge | null;
  hasWinRTStorage: boolean;
  winRTPaths: WindowsStorageKnownPaths | null;
}

function isObjectRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && (typeof value === 'object' || typeof value === 'function');
}

function getProp(obj: unknown, key: string): unknown {
  if (!isObjectRecord(obj)) {
    return undefined;
  }
  return obj[key];
}

function isNativeSyncFsBridge(value: unknown): value is NativeSyncFsBridge {
  if (!isObjectRecord(value)) {
    return false;
  }
  return (
    typeof value['documentsPath'] === 'string' &&
    typeof value['tempPath'] === 'string' &&
    typeof value['currentAppPath'] === 'string' &&
    typeof value['exists'] === 'function' &&
    typeof value['readBytes'] === 'function' &&
    typeof value['writeBytes'] === 'function'
  );
}

function isNodeFsModule(value: unknown): value is NodeFsModuleLike {
  return (
    isObjectRecord(value) &&
    typeof value['statSync'] === 'function' &&
    typeof value['readFileSync'] === 'function' &&
    typeof value['readdirSync'] === 'function'
  );
}

function isNodeOsModule(value: unknown): value is NodeOsModuleLike {
  return (
    isObjectRecord(value) &&
    (value['homedir'] === undefined || typeof value['homedir'] === 'function') &&
    (value['tmpdir'] === undefined || typeof value['tmpdir'] === 'function')
  );
}

function isAndroidFsHelperBridge(value: unknown): value is AndroidFsHelperBridge {
  return isObjectRecord(value) && typeof value['readBytesDirect'] === 'function';
}

function isAndroidContextLike(value: unknown): value is AndroidContextLike {
  return isObjectRecord(value);
}

function isAndroidJavaFileCtor(value: unknown): value is AndroidJavaFileCtor {
  return typeof value === 'function';
}

function isAndroidFileInputStreamCtor(value: unknown): value is AndroidFileInputStreamCtor {
  return typeof value === 'function';
}

function isAndroidFileOutputStreamCtor(value: unknown): value is AndroidFileOutputStreamCtor {
  return typeof value === 'function';
}

export function getNodeFs(): NodeFsModuleLike | null {
  const proc = getProp(globalThis, 'process');
  const getBuiltinModule = getProp(proc, 'getBuiltinModule');
  if (typeof getBuiltinModule === 'function') {
    const mod = (getBuiltinModule as (id: string) => unknown).call(proc, 'node:fs');
    if (isNodeFsModule(mod)) {
      return mod;
    }
  }
  return null;
}

export function getNodeOs(): NodeOsModuleLike | null {
  const proc = getProp(globalThis, 'process');
  const getBuiltinModule = getProp(proc, 'getBuiltinModule');
  if (typeof getBuiltinModule === 'function') {
    const mod = (getBuiltinModule as (id: string) => unknown).call(proc, 'node:os');
    if (isNodeOsModule(mod)) {
      return mod;
    }
  }
  return null;
}

export function getProcessCwd(): string | null {
  const proc = getProp(globalThis, 'process');
  const cwdFn = getProp(proc, 'cwd');
  if (typeof cwdFn === 'function') {
    try {
      const dir = (cwdFn as () => unknown).call(proc);
      if (typeof dir === 'string' && dir.length > 0) {
        return dir;
      }
    } catch {
      return null;
    }
  }
  return null;
}

export function getProcessPlatform(): string | null {
  const proc = getProp(globalThis, 'process');
  const platform = getProp(proc, 'platform');
  return typeof platform === 'string' ? platform : null;
}

/**
 * Returns true ONLY in explicit headless / automated test environments where
 * ephemeral RAM storage is intentionally expected by default.
 */
export function isExplicitHeadlessOrTestRuntime(): boolean {
  if (getProp(globalThis, '__NS_HEADLESS_FS__') === true) {
    return true;
  }
  if (getProp(globalThis, '__VITEST_WORKER__') !== undefined) {
    return true;
  }
  const proc = getProp(globalThis, 'process');
  const env = getProp(proc, 'env');
  if (isObjectRecord(env)) {
    if (
      env['VITEST'] !== undefined ||
      env['JEST_WORKER_ID'] !== undefined ||
      env['NODE_ENV'] === 'test' ||
      env['NS_HEADLESS_FS'] === '1' ||
      env['NS_HEADLESS_FS'] === 'true'
    ) {
      return true;
    }
  }
  return false;
}

export function getAndroidFsGlobals(): AndroidFsGlobals {
  const org = getProp(globalThis, 'org');
  const ns = getProp(org, 'nativescript');
  const exp = getProp(ns, 'experiment');
  const rawHelper = getProp(exp, 'NsFileSystemHelper');
  const fsHelper = isAndroidFsHelperBridge(rawHelper) ? rawHelper : null;

  const com = getProp(globalThis, 'com');
  const tns = getProp(com, 'tns');
  const nsApp = getProp(tns, 'NativeScriptApplication');
  const getInstance = getProp(nsApp, 'getInstance');
  let appContext: AndroidContextLike | null = null;
  if (typeof getInstance === 'function') {
    const app = (getInstance as () => unknown).call(nsApp);
    if (isObjectRecord(app)) {
      const getAppCtx = getProp(app, 'getApplicationContext');
      const ctx = typeof getAppCtx === 'function' ? (getAppCtx as () => unknown).call(app) : app;
      if (isAndroidContextLike(ctx)) {
        appContext = ctx;
      }
    }
  }

  const java = getProp(globalThis, 'java');
  const javaIo = getProp(java, 'io');
  const rawJavaFile = getProp(javaIo, 'File');
  const rawFis = getProp(javaIo, 'FileInputStream');
  const rawFos = getProp(javaIo, 'FileOutputStream');
  const hasAndroidNamespace = getProp(globalThis, 'android') !== undefined;

  return {
    fsHelper,
    appContext,
    javaFileCtor: isAndroidJavaFileCtor(rawJavaFile) ? rawJavaFile : null,
    fileInputStreamCtor: isAndroidFileInputStreamCtor(rawFis) ? rawFis : null,
    fileOutputStreamCtor: isAndroidFileOutputStreamCtor(rawFos) ? rawFos : null,
    hasAndroidNamespace,
  };
}

function readWinRTKnownPaths(): WindowsStorageKnownPaths | null {
  const windows = getProp(globalThis, 'Windows');
  const storage = getProp(windows, 'Storage');
  if (!isObjectRecord(storage)) {
    return null;
  }

  let documentsPath = '/documents';
  try {
    const appData = getProp(storage, 'ApplicationData');
    const current = getProp(appData, 'Current');
    const localFolder = getProp(current, 'LocalFolder');
    const p = getProp(localFolder, 'Path');
    if (typeof p === 'string' && p.length > 0) {
      documentsPath = p;
    } else {
      const userDataPaths = getProp(storage, 'UserDataPaths');
      const getDefault = getProp(userDataPaths, 'GetDefault');
      const def = typeof getDefault === 'function' ? (getDefault as () => unknown).call(userDataPaths) : null;
      const localAppData = getProp(def, 'LocalAppData');
      if (typeof localAppData === 'string' && localAppData.length > 0) {
        const sys = getProp(windows, 'System');
        const diag = getProp(sys, 'Diagnostics');
        const pdi = getProp(diag, 'ProcessDiagnosticInfo');
        const getCurrent = getProp(pdi, 'GetForCurrentProcess');
        const curProc = typeof getCurrent === 'function' ? (getCurrent as () => unknown).call(pdi) : null;
        const exeRaw = getProp(curProc, 'ExecutableFileName');
        const exe = (typeof exeRaw === 'string' ? exeRaw : 'NativeScriptApp').replace(/\.exe$/i, '');
        documentsPath = `${localAppData}\\${exe}`;
      }
    }
  } catch {
    // Keep safe default
  }

  let tempPath = '/temp';
  try {
    const appData = getProp(storage, 'ApplicationData');
    const current = getProp(appData, 'Current');
    const tempFolder = getProp(current, 'TemporaryFolder');
    const p = getProp(tempFolder, 'Path');
    if (typeof p === 'string' && p.length > 0) {
      tempPath = p;
    } else {
      const userDataPaths = getProp(storage, 'UserDataPaths');
      const getDefault = getProp(userDataPaths, 'GetDefault');
      const def = typeof getDefault === 'function' ? (getDefault as () => unknown).call(userDataPaths) : null;
      const localAppData = getProp(def, 'LocalAppData');
      if (typeof localAppData === 'string' && localAppData.length > 0) {
        tempPath = `${localAppData}\\Temp`;
      }
    }
  } catch {
    // Keep safe default
  }

  let currentAppPath = '/app';
  try {
    const appModel = getProp(windows, 'ApplicationModel');
    const pkg = getProp(appModel, 'Package');
    const current = getProp(pkg, 'Current');
    const installed = getProp(current, 'InstalledLocation');
    const p = getProp(installed, 'Path');
    if (typeof p === 'string' && p.length > 0) {
      currentAppPath = `${p}\\app`;
    } else {
      const dirname = getProp(globalThis, '__dirname');
      if (typeof dirname === 'string' && dirname.length > 0) {
        currentAppPath = dirname;
      }
    }
  } catch {
    const dirname = getProp(globalThis, '__dirname');
    if (typeof dirname === 'string' && dirname.length > 0) {
      currentAppPath = dirname;
    }
  }

  return { documentsPath, tempPath, currentAppPath };
}

export function getWindowsFsGlobals(): WindowsFsGlobals {
  const directWinFs = getProp(globalThis, '__nsWinFs');
  const nsObj = getProp(globalThis, 'NativeScript');
  const nsFs = getProp(nsObj, 'FileSystem');
  const syncBridge = isNativeSyncFsBridge(directWinFs)
    ? directWinFs
    : isNativeSyncFsBridge(nsFs)
      ? nsFs
      : null;

  const windows = getProp(globalThis, 'Windows');
  const storage = getProp(windows, 'Storage');
  const hasWinRTStorage =
    isObjectRecord(storage) &&
    getProp(storage, 'StorageFolder') !== undefined &&
    getProp(storage, 'StorageFile') !== undefined;

  return {
    syncBridge,
    hasWinRTStorage,
    winRTPaths: hasWinRTStorage ? readWinRTKnownPaths() : null,
  };
}

export function getPosixFsBridge(): NativeSyncFsBridge | null {
  const raw = getProp(globalThis, '__nsPosixFs');
  return isNativeSyncFsBridge(raw) ? raw : null;
}

export function getAndroidFsBridge(): NativeSyncFsBridge | null {
  const raw = getProp(globalThis, '__nsAndroidFs');
  return isNativeSyncFsBridge(raw) ? raw : null;
}

export function createJavaByteArray(len: number): Int8Array | Record<number, number> {
  const createFn = getProp(Array, 'create');
  if (typeof createFn === 'function') {
    return (createFn as (type: string, size: number) => Record<number, number>).call(
      Array,
      'byte',
      len,
    );
  }
  return new Int8Array(len);
}
