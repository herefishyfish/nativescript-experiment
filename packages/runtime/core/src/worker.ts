/**
 * Standards-compliant Web `Worker` polyfill for headless Node.js runtimes,
 * backed by `node:worker_threads` loaded lazily via `process.getBuiltinModule`
 * (zero static `node:*` imports so Android/iOS/browser bundles stay clean).
 *
 * Resolves `URL` (`file://...`) and filesystem paths (including extensionless
 * `.ts`/`.mts`/`.js`/`.mjs`/`.cjs` worker scripts), installs Web Worker globals
 * (`self`, `postMessage`, `close`, `onmessage`, `addEventListener`,
 * `removeEventListener`) inside the worker thread, and unrefs `parentPort`
 * automatically when a fire-and-forget worker script does not listen for
 * incoming messages.
 */

export interface WorkerMessageEvent<T = unknown> {
  readonly type: 'message';
  readonly data: T;
  readonly target: NSWorker;
}

export interface WorkerErrorEvent {
  readonly type: 'error';
  readonly message: string;
  readonly error: unknown;
  readonly filename: string;
  readonly lineno: number;
  readonly colno: number;
  readonly target: NSWorker;
}

export type WorkerListener = (event: WorkerMessageEvent | WorkerErrorEvent) => void;

interface NodeFsLike {
  existsSync(filePath: string): boolean;
}

interface NodePathLike {
  resolve(...paths: string[]): string;
}

interface NodeUrlLike {
  fileURLToPath(url: string | URL): string;
}

interface NodeWorkerInstance {
  on(event: 'message', listener: (data: unknown) => void): this;
  on(event: 'error', listener: (err: Error) => void): this;
  on(event: 'messageerror', listener: (err: Error) => void): this;
  postMessage(data: unknown, transferList?: unknown[]): void;
  terminate(): Promise<number>;
}

interface NodeWorkerThreadsLike {
  Worker: new (
    filename: string,
    options?: { eval?: boolean; workerData?: unknown },
  ) => NodeWorkerInstance;
}

function loadNodeBuiltin<T>(id: string): T | null {
  const proc = (
    globalThis as {
      process?: {
        getBuiltinModule?: (moduleId: string) => unknown;
      };
    }
  ).process;
  if (typeof proc?.getBuiltinModule === 'function') {
    const mod = proc.getBuiltinModule(id);
    if (mod) {
      return mod as T;
    }
  }
  return null;
}

const EXTENSION_CANDIDATES = ['', '.js', '.mjs', '.cjs', '.ts', '.mts'] as const;

function resolveWorkerScriptPath(scriptURL: string | URL): string {
  const nodeUrl = loadNodeBuiltin<NodeUrlLike>('node:url');
  const nodePath = loadNodeBuiltin<NodePathLike>('node:path');
  const nodeFs = loadNodeBuiltin<NodeFsLike>('node:fs');

  let raw: string;
  if (scriptURL instanceof URL) {
    raw =
      scriptURL.protocol === 'file:' && nodeUrl
        ? nodeUrl.fileURLToPath(scriptURL)
        : scriptURL.href;
  } else {
    const str = String(scriptURL);
    if (str.startsWith('file://') && nodeUrl) {
      raw = nodeUrl.fileURLToPath(str);
    } else if (nodePath) {
      raw = nodePath.resolve(str);
    } else {
      raw = str;
    }
  }

  if (nodeFs) {
    for (const ext of EXTENSION_CANDIDATES) {
      const candidate = `${raw}${ext}`;
      if (nodeFs.existsSync(candidate)) {
        return candidate;
      }
    }
  }
  return raw;
}

const WORKER_BOOTSTRAP_SCRIPT = `
'use strict';
const { parentPort, workerData } = require('node:worker_threads');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const nodeModule = require('node:module');

const scriptPath = workerData.scriptPath;
const listeners = new Map();
let onMessageHandler = null;
let onErrorHandler = null;
let hasIncomingListener = false;

function updatePortRef() {
  const msgListeners = listeners.get('message');
  hasIncomingListener = typeof onMessageHandler === 'function' || (Array.isArray(msgListeners) && msgListeners.length > 0);
  if (hasIncomingListener) {
    parentPort.ref();
  }
}

Object.defineProperty(globalThis, 'self', {
  value: globalThis,
  configurable: true,
  writable: true,
});

Object.defineProperty(globalThis, 'onmessage', {
  get() {
    return onMessageHandler;
  },
  set(fn) {
    onMessageHandler = typeof fn === 'function' ? fn : null;
    updatePortRef();
  },
  configurable: true,
});

Object.defineProperty(globalThis, 'onerror', {
  get() {
    return onErrorHandler;
  },
  set(fn) {
    onErrorHandler = typeof fn === 'function' ? fn : null;
  },
  configurable: true,
});

globalThis.postMessage = function postMessage(data, transfer) {
  if (Array.isArray(transfer)) {
    parentPort.postMessage(data, transfer);
  } else {
    parentPort.postMessage(data);
  }
};

globalThis.close = function close() {
  parentPort.close();
  process.exit(0);
};

globalThis.addEventListener = function addEventListener(type, fn) {
  if (typeof fn !== 'function') return;
  const list = listeners.get(type) || [];
  list.push(fn);
  listeners.set(type, list);
  updatePortRef();
};

globalThis.removeEventListener = function removeEventListener(type, fn) {
  const list = listeners.get(type);
  if (!list) return;
  listeners.set(type, list.filter((h) => h !== fn));
  updatePortRef();
};

parentPort.on('message', (data) => {
  const ev = { type: 'message', data, target: globalThis };
  try {
    if (typeof onMessageHandler === 'function') {
      onMessageHandler(ev);
    }
    const list = listeners.get('message');
    if (list) {
      for (const fn of [...list]) {
        fn(ev);
      }
    }
  } catch (err) {
    if (typeof onErrorHandler === 'function') {
      onErrorHandler({ type: 'error', message: err && err.message ? err.message : String(err), error: err });
    } else {
      throw err;
    }
  }
});

let source = fs.readFileSync(scriptPath, 'utf8');
if (/\\.(?:ts|mts)$/i.test(scriptPath) && typeof nodeModule.stripTypeScriptTypes === 'function') {
  source = nodeModule.stripTypeScriptTypes(source);
}

const scriptRequire = nodeModule.createRequire(scriptPath);
const wrapper = vm.compileFunction(
  source,
  ['require', 'module', 'exports', '__filename', '__dirname'],
  { filename: scriptPath },
);
const localModule = { exports: {} };
wrapper(scriptRequire, localModule, localModule.exports, scriptPath, path.dirname(scriptPath));

if (!hasIncomingListener) {
  parentPort.unref();
}
`;

export class NSWorker {
  public onmessage: ((event: WorkerMessageEvent) => void) | null = null;
  public onerror: ((event: WorkerErrorEvent) => void) | null = null;
  public onmessageerror: ((event: WorkerMessageEvent) => void) | null = null;

  private readonly _scriptPath: string;
  private readonly _listeners = new Map<string, WorkerListener[]>();
  private _nodeWorker: NodeWorkerInstance | null = null;
  private _terminated = false;

  constructor(scriptURL: string | URL) {
    this._scriptPath = resolveWorkerScriptPath(scriptURL);

    const nodeFs = loadNodeBuiltin<NodeFsLike>('node:fs');
    const workerThreads = loadNodeBuiltin<NodeWorkerThreadsLike>('node:worker_threads');

    if (!workerThreads) {
      const unsupportedErr = new Error('Worker is not supported in this runtime environment.');
      queueMicrotask(() => {
        if (!this._terminated) {
          this._dispatchError(unsupportedErr);
        }
      });
      return;
    }

    if (nodeFs && !nodeFs.existsSync(this._scriptPath)) {
      const missingErr = new Error(`Worker script not found: ${this._scriptPath}`);
      queueMicrotask(() => {
        if (!this._terminated) {
          this._dispatchError(missingErr);
        }
      });
      return;
    }

    const worker = new workerThreads.Worker(WORKER_BOOTSTRAP_SCRIPT, {
      eval: true,
      workerData: { scriptPath: this._scriptPath },
    });
    this._nodeWorker = worker;

    worker.on('message', (data: unknown) => {
      if (this._terminated) {
        return;
      }
      const event: WorkerMessageEvent = {
        type: 'message',
        data,
        target: this,
      };
      if (typeof this.onmessage === 'function') {
        this.onmessage(event);
      }
      const list = this._listeners.get('message');
      if (list) {
        for (const fn of [...list]) {
          fn(event);
        }
      }
    });

    worker.on('error', (err: Error) => {
      if (this._terminated) {
        return;
      }
      this._dispatchError(err);
    });

    worker.on('messageerror', (err: Error) => {
      if (this._terminated) {
        return;
      }
      const event: WorkerMessageEvent = {
        type: 'message',
        data: err,
        target: this,
      };
      if (typeof this.onmessageerror === 'function') {
        this.onmessageerror(event);
      }
    });
  }

  private _dispatchError(err: unknown): void {
    const errorObj = err instanceof Error ? err : new Error(String(err));
    const event: WorkerErrorEvent = {
      type: 'error',
      message: errorObj.message,
      error: errorObj,
      filename: this._scriptPath,
      lineno: 0,
      colno: 0,
      target: this,
    };
    if (typeof this.onerror === 'function') {
      this.onerror(event);
    }
    const list = this._listeners.get('error');
    if (list) {
      for (const fn of [...list]) {
        fn(event);
      }
    }
  }

  public postMessage(data: unknown, transfer?: unknown[]): void {
    if (this._terminated || !this._nodeWorker) {
      return;
    }
    if (Array.isArray(transfer)) {
      this._nodeWorker.postMessage(data, transfer);
    } else {
      this._nodeWorker.postMessage(data);
    }
  }

  public terminate(): void {
    if (this._terminated) {
      return;
    }
    this._terminated = true;
    if (this._nodeWorker) {
      void this._nodeWorker.terminate();
      this._nodeWorker = null;
    }
  }

  public addEventListener(type: string, listener: WorkerListener): void {
    const list = this._listeners.get(type) ?? [];
    list.push(listener);
    this._listeners.set(type, list);
  }

  public removeEventListener(type: string, listener: WorkerListener): void {
    const list = this._listeners.get(type);
    if (!list) {
      return;
    }
    this._listeners.set(
      type,
      list.filter((fn) => fn !== listener),
    );
  }
}

export { NSWorker as Worker };
