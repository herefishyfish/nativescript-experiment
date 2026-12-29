/**
 * `@nativescript/core/globals`-compatible global helpers, module registry,
 * decorators, `System.import`, `zonedCallback`, `moduleMerge`, `WeakRef.prototype.get`,
 * `btoa`/`atob`, timers, `XMLHttpRequest`, and `Worker` polyfill installation.
 */

import { clearInterval, clearTimeout, setInterval, setTimeout } from './timer.js';
import { NSWorker } from './worker.js';
import { NSBlob, NSFile, NSFileReader, NSFormData, XMLHttpRequest } from './xhr.js';

export type ModuleLoader = (name?: string) => unknown;

export interface BundlerContext {
  keys(): string[];
  (key: string): unknown;
}

export interface ExtensionMap {
  [originalFileExtension: string]: string;
}

interface RegisteredModuleEntry {
  moduleId: string;
  loader: ModuleLoader;
}

interface GlobalRuntimeHost {
  __nsModuleRegistry?: Map<string, RegisteredModuleEntry>;
  moduleResolvers?: Array<(name: string) => unknown>;
  registerModule?: (name: string, loader: ModuleLoader) => void;
  _unregisterModule?: (name: string) => void;
  registerBundlerModules?: (context: BundlerContext, extensionMap?: ExtensionMap) => void;
  moduleExists?: (name: string) => boolean;
  getRegisteredModules?: () => string[];
  loadModule?: (name: string, isExtension?: boolean) => unknown;
  moduleMerge?: (sourceExports: Record<string, unknown>, destExports: Record<string, unknown>) => void;
  zonedCallback?: <T extends (...args: never[]) => unknown>(callback: T) => T;
  zone?: { bind<T extends (...args: never[]) => unknown>(cb: T): T };
  Zone?: { current?: { wrap<T extends (...args: never[]) => unknown>(cb: T): T } };
  System?: { import(modulePath: string): Promise<unknown> };
  Deprecated?: typeof Deprecated;
  Experimental?: typeof Experimental;
  NativeClass?: typeof NativeClass;
  require?: (id: string) => unknown;
  btoa?: (data: string) => string;
  atob?: (data: string) => string;
  setTimeout?: unknown;
  clearTimeout?: unknown;
  setInterval?: unknown;
  clearInterval?: unknown;
  XMLHttpRequest?: typeof XMLHttpRequest;
  FormData?: unknown;
  Blob?: unknown;
  File?: unknown;
  FileReader?: unknown;
  Worker?: unknown;
}

const DEFAULT_EXTENSION_MAP: ExtensionMap = {
  '.js': '.js',
  '.ts': '.js',
  '.kt': '.js',
  '.css': '.css',
  '.scss': '.css',
  '.less': '.css',
  '.sass': '.css',
  '.xml': '.xml',
};

function getGlobal(): GlobalRuntimeHost {
  return globalThis as unknown as GlobalRuntimeHost;
}

function getModuleRegistry(): Map<string, RegisteredModuleEntry> {
  const g = getGlobal();
  if (!g.__nsModuleRegistry) {
    g.__nsModuleRegistry = new Map<string, RegisteredModuleEntry>();
  }
  return g.__nsModuleRegistry;
}

export function registerModule(name: string, loader: ModuleLoader): void {
  getModuleRegistry().set(name, { moduleId: name, loader });
}

export function _unregisterModule(name: string): void {
  getModuleRegistry().delete(name);
}

export function moduleExists(name: string): boolean {
  return getModuleRegistry().has(name);
}

export function getRegisteredModules(): string[] {
  return Array.from(getModuleRegistry().keys());
}

export function loadModule(name: string): unknown {
  const registry = getModuleRegistry();
  const entry = registry.get(name);
  if (entry) {
    const result = entry.loader(name);
    if (
      result &&
      typeof result === 'object' &&
      typeof (result as { enableAutoAccept?: unknown }).enableAutoAccept === 'function'
    ) {
      (result as { enableAutoAccept: () => void }).enableAutoAccept();
    }
    return result;
  }

  const g = getGlobal();
  if (Array.isArray(g.moduleResolvers)) {
    for (const resolver of g.moduleResolvers) {
      if (typeof resolver !== 'function') {
        continue;
      }
      try {
        const resolved = resolver(name);
        if (resolved) {
          registry.set(name, { moduleId: name, loader: () => resolved });
          return resolved;
        }
      } catch {
        // Try next resolver
      }
    }
  }

  return null;
}

export function registerBundlerModules(
  context: BundlerContext,
  extensionMap: ExtensionMap = {},
): void {
  const g = getGlobal();
  const reg = typeof g.registerModule === 'function' ? g.registerModule : registerModule;
  const exists = typeof g.moduleExists === 'function' ? g.moduleExists : moduleExists;

  const registerWithName = (nickName: string, moduleId: string): void => {
    reg(nickName, () => context(moduleId));
  };

  for (const moduleId of context.keys()) {
    const extDotIndex = moduleId.lastIndexOf('.');
    const base = extDotIndex !== -1 ? moduleId.substring(0, extDotIndex) : moduleId;
    const originalExt = extDotIndex !== -1 ? moduleId.substring(extDotIndex) : '';
    const registerExt =
      extensionMap[originalExt] || DEFAULT_EXTENSION_MAP[originalExt] || originalExt;

    const isSourceFile = originalExt !== registerExt;
    const registerName = base + registerExt;

    if (registerName.startsWith('./') && registerName.endsWith('.js')) {
      const jsNickNames = [
        registerName.substring(2, registerName.length - 3),
        registerName.substring(0, registerName.length - 3),
        registerName.substring(2),
      ];
      for (const jsNickName of jsNickNames) {
        if (isSourceFile || !exists(jsNickName)) {
          registerWithName(jsNickName, moduleId);
        }
      }
    } else if (registerName.startsWith('./')) {
      const moduleNickName = registerName.substring(2);
      if (!exists(moduleNickName)) {
        registerWithName(moduleNickName, moduleId);
      }
    }

    if (isSourceFile || !exists(registerName)) {
      registerWithName(registerName, moduleId);
    }
  }
}

export function moduleMerge(
  sourceExports: Record<string, unknown>,
  destExports: Record<string, unknown>,
): void {
  for (const key in sourceExports) {
    destExports[key] = sourceExports[key];
  }
}

export function zonedCallback<T extends (...args: never[]) => unknown>(callback: T): T {
  const g = getGlobal();
  if (g.zone && typeof g.zone.bind === 'function') {
    return g.zone.bind(callback);
  }
  if (g.Zone?.current && typeof g.Zone.current.wrap === 'function') {
    return g.Zone.current.wrap(callback);
  }
  return callback;
}

export const System = {
  import(modulePath: string): Promise<unknown> {
    return new Promise((resolve, reject) => {
      try {
        const g = getGlobal();
        if (typeof g.moduleExists === 'function' && g.moduleExists(modulePath) && typeof g.loadModule === 'function') {
          resolve(g.loadModule(modulePath));
          return;
        }
        if (typeof g.require === 'function') {
          resolve(g.require(modulePath));
          return;
        }
        import(/* webpackIgnore: true */ modulePath).then(resolve, reject);
      } catch (err) {
        reject(err);
      }
    });
  },
};

export function NativeClass<T>(target: T): T {
  return target;
}

export function Deprecated(
  target: object | ((...args: never[]) => unknown),
  key?: string | symbol,
  descriptor?: PropertyDescriptor,
): unknown {
  if (descriptor && typeof descriptor.value === 'function') {
    const originalMethod = descriptor.value as (...args: unknown[]) => unknown;
    descriptor.value = function (this: unknown, ...args: unknown[]): unknown {
      console.log(`${String(key)} is deprecated`);
      return originalMethod.apply(this, args);
    };
    return descriptor;
  }
  const name = (target as { name?: string } | null | undefined)?.name || String(target);
  console.log(`${name} is deprecated`);
  return target;
}

export function Experimental(
  target: object | ((...args: never[]) => unknown),
  key?: string | symbol,
  descriptor?: PropertyDescriptor,
): unknown {
  if (descriptor && typeof descriptor.value === 'function') {
    const originalMethod = descriptor.value as (...args: unknown[]) => unknown;
    descriptor.value = function (this: unknown, ...args: unknown[]): unknown {
      console.log(`${String(key)} is experimental`);
      return originalMethod.apply(this, args);
    };
    return descriptor;
  }
  const name = (target as { name?: string } | null | undefined)?.name || String(target);
  console.log(`${name} is experimental`);
  return target;
}

export function btoa(data: string): string {
  if (typeof Buffer !== 'undefined') {
    return Buffer.from(String(data), 'latin1').toString('base64');
  }
  throw new Error('btoa is not supported in this runtime');
}

export function atob(data: string): string {
  if (typeof Buffer !== 'undefined') {
    return Buffer.from(String(data), 'base64').toString('latin1');
  }
  throw new Error('atob is not supported in this runtime');
}

export function installGlobals(): void {
  const g = getGlobal();

  if (!Array.isArray(g.moduleResolvers)) {
    g.moduleResolvers = typeof g.require === 'function' ? [g.require] : [];
  }

  // Preserve pre-installed module loader hooks (e.g. from test harnesses or bundlers)
  if (typeof g.registerModule !== 'function') {
    g.registerModule = registerModule;
  }
  if (typeof g._unregisterModule !== 'function') {
    g._unregisterModule = _unregisterModule;
  }
  if (typeof g.moduleExists !== 'function') {
    g.moduleExists = moduleExists;
  }
  if (typeof g.getRegisteredModules !== 'function') {
    g.getRegisteredModules = getRegisteredModules;
  }
  if (typeof g.loadModule !== 'function') {
    g.loadModule = loadModule;
  }
  if (typeof g.registerBundlerModules !== 'function') {
    g.registerBundlerModules = registerBundlerModules;
  }

  if (typeof g.moduleMerge !== 'function') {
    g.moduleMerge = moduleMerge;
  }
  if (typeof g.zonedCallback !== 'function') {
    g.zonedCallback = zonedCallback;
  }
  if (!g.System || typeof g.System.import !== 'function') {
    g.System = System;
  }
  if (typeof g.Deprecated !== 'function') {
    g.Deprecated = Deprecated;
  }
  if (typeof g.Experimental !== 'function') {
    g.Experimental = Experimental;
  }
  if (typeof g.NativeClass !== 'function') {
    g.NativeClass = NativeClass;
  }

  // NativeScript WeakRef.prototype.get alias for ES2021 WeakRef.prototype.deref
  if (
    typeof WeakRef === 'function' &&
    typeof (WeakRef.prototype as { get?: unknown }).get !== 'function'
  ) {
    Object.defineProperty(WeakRef.prototype, 'get', {
      value: WeakRef.prototype.deref,
      configurable: true,
      writable: true,
    });
  }

  if (typeof g.btoa !== 'function') {
    g.btoa = btoa;
  }
  if (typeof g.atob !== 'function') {
    g.atob = atob;
  }

  if (typeof g.setTimeout !== 'function') {
    g.setTimeout = setTimeout;
  }
  if (typeof g.clearTimeout !== 'function') {
    g.clearTimeout = clearTimeout;
  }
  if (typeof g.setInterval !== 'function') {
    g.setInterval = setInterval;
  }
  if (typeof g.clearInterval !== 'function') {
    g.clearInterval = clearInterval;
  }

  if (typeof g.XMLHttpRequest !== 'function') {
    g.XMLHttpRequest = XMLHttpRequest;
  }
  if (typeof g.FormData !== 'function') {
    g.FormData = NSFormData;
  }
  if (typeof g.Blob !== 'function') {
    g.Blob = NSBlob;
  }
  if (typeof g.File !== 'function') {
    g.File = NSFile;
  }
  if (typeof g.FileReader !== 'function') {
    g.FileReader = NSFileReader;
  }
  if (typeof g.Worker !== 'function') {
    g.Worker = NSWorker;
  }
}

installGlobals();

export {
  NSBlob as Blob,
  NSFile as File,
  NSFileReader as FileReader,
  NSFormData as FormData,
  NSWorker as Worker,
  XMLHttpRequest,
  clearInterval,
  clearTimeout,
  setInterval,
  setTimeout,
};
