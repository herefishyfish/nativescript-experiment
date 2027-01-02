export interface WebFetchAndroidMetadata {
  readonly packageName: '@ns-experiment/web-fetch-android';
  readonly platform: 'android';
  readonly nativeBackend: 'okhttp';
  readonly okhttpDependency: 'com.squareup.okhttp3:okhttp:4.12.0';
  readonly bridgeClass: 'org.nativescript.experiment.webfetch.NsOkHttpFetchBridge';
  readonly transports: readonly ['okhttp-http2', 'okhttp-websocket'];
}

export const WEB_FETCH_ANDROID_METADATA: WebFetchAndroidMetadata = Object.freeze({
  packageName: '@ns-experiment/web-fetch-android',
  platform: 'android',
  nativeBackend: 'okhttp',
  okhttpDependency: 'com.squareup.okhttp3:okhttp:4.12.0',
  bridgeClass: 'org.nativescript.experiment.webfetch.NsOkHttpFetchBridge',
  transports: Object.freeze(['okhttp-http2', 'okhttp-websocket'] as const),
});

function resolvePackageRoot(): string {
  try {
    if (typeof import.meta.url === 'string' && import.meta.url.startsWith('file://')) {
      let pathname = decodeURIComponent(import.meta.url.replace(/^file:\/\/(?:localhost)?/i, ''));
      const isWinDrive = /^\/[A-Za-z]:\//.test(pathname);
      if (isWinDrive) {
        pathname = pathname.slice(1);
      }
      const normalized = pathname.replace(/\\/g, '/').replace(/\/+$/, '');
      const srcIdx = normalized.lastIndexOf('/');
      const rootIdx = srcIdx > 0 ? normalized.lastIndexOf('/', srcIdx - 1) : -1;
      if (rootIdx > 0) {
        const root = normalized.slice(0, rootIdx);
        return isWinDrive ? root.replace(/\//g, '\\') : root;
      }
    }
  } catch {
    // Non-file bundle runtime (e.g. Android V8 bundle)
  }
  return '.';
}

function joinLocalPath(base: string, ...segments: string[]): string {
  const sep = /^[A-Za-z]:\\/.test(base) ? '\\' : '/';
  return [base.replace(/[\\/]+$/, ''), ...segments].join(sep);
}

const PACKAGE_ROOT = resolvePackageRoot();

export function getWebFetchAndroidPackageRoot(): string {
  return PACKAGE_ROOT;
}

export function getWebFetchAndroidPlatformDir(): string {
  return joinLocalPath(PACKAGE_ROOT, 'platforms', 'android');
}

export function getWebFetchAndroidGradlePath(): string {
  return joinLocalPath(getWebFetchAndroidPlatformDir(), 'include.gradle');
}

export function getWebFetchAndroidOkHttpBridgePath(): string {
  return joinLocalPath(
    getWebFetchAndroidPlatformDir(),
    'src',
    'main',
    'java',
    'org',
    'nativescript',
    'experiment',
    'webfetch',
    'NsOkHttpFetchBridge.kt',
  );
}

export interface AndroidFetchAbortSignalLike {
  readonly aborted: boolean;
  readonly reason?: unknown;
  addEventListener(type: string, listener: () => void, options?: { once?: boolean }): void;
  removeEventListener(type: string, listener: () => void): void;
}

export interface AndroidFetchRequestLike {
  readonly url: string;
  readonly method: string;
  readonly headers: Iterable<[string, string]>;
  readonly body: Uint8Array | null;
  readonly redirect: 'follow' | 'error' | 'manual';
  readonly signal: AndroidFetchAbortSignalLike | null;
}

export interface AndroidFetchTransportResponse {
  status: number;
  statusText?: string | undefined;
  headers?: ReadonlyArray<readonly [string, string]> | undefined;
  body?: Uint8Array | string | ArrayBuffer | null | undefined;
  url?: string | undefined;
  redirected?: boolean | undefined;
}

export interface AndroidFetchTransport {
  send(request: AndroidFetchRequestLike): Promise<AndroidFetchTransportResponse>;
}

/** Structural alias matching core's platform fetch transport contract. */
export type PlatformFetchBackend = AndroidFetchTransport;

export type AndroidWebSocketData = string | ArrayBuffer | ArrayBufferView;

export interface AndroidWebSocketCallbacks {
  onOpen(protocol?: string, extensions?: string): void;
  onMessage(data: string | ArrayBuffer | Uint8Array): void;
  onError(error?: unknown): void;
  onClose(code: number, reason: string, wasClean: boolean): void;
}

export interface AndroidWebSocketConnection {
  send(data: AndroidWebSocketData): void;
  close(code?: number, reason?: string): void;
}

export type AndroidWebSocketTransportFactory = (
  url: string,
  protocols: readonly string[],
  callbacks: AndroidWebSocketCallbacks,
) => AndroidWebSocketConnection;

/** Structural alias matching core's platform WebSocket transport contract. */
export type PlatformWebSocketBackend = AndroidWebSocketTransportFactory;

/**
 * Raw binary payload accepted/returned across the NativeScript Android V8 bridge:
 * JS `Uint8Array` / `ArrayBuffer` / `ArrayBufferView` or Java `byte[]` (`ArrayLike<number>`).
 */
export type NsOkHttpByteArrayLike =
  | Uint8Array
  | ArrayBuffer
  | ArrayBufferView
  | ArrayLike<number>;

export interface NsOkHttpFetchCallbackHandlers {
  onResponse(
    requestId: number,
    status: number,
    statusText: string,
    finalUrl: string,
    redirected: boolean,
    headersJson: string,
    body: NsOkHttpByteArrayLike | null | undefined,
  ): void;
  onError(requestId: number, errorMessage: string, isCancelled: boolean): void;
}

export interface NsOkHttpWebSocketCallbackHandlers {
  onOpen(wsId: number, protocol: string, extensions: string): void;
  onTextMessage(wsId: number, text: string): void;
  onBinaryMessage(wsId: number, bytes: NsOkHttpByteArrayLike): void;
  onClosing?(wsId: number, code: number, reason: string): void;
  onClosed(wsId: number, code: number, reason: string): void;
  onFailure(wsId: number, errorMessage: string, statusCode: number): void;
}

export type NsOkHttpFetchCallbackConstructor = new (
  handlers: NsOkHttpFetchCallbackHandlers,
) => NsOkHttpFetchCallbackHandlers;

export type NsOkHttpWebSocketCallbackConstructor = new (
  handlers: NsOkHttpWebSocketCallbackHandlers,
) => NsOkHttpWebSocketCallbackHandlers;

export interface NsOkHttpBridgeLike {
  fetch(
    requestId: number,
    url: string,
    method: string,
    headersJson: string | null,
    body: NsOkHttpByteArrayLike | null,
    redirect: string,
    callback: NsOkHttpFetchCallbackHandlers,
  ): void;
  cancelRequest(requestId: number): boolean | void;
  wsConnect(
    id: number,
    url: string,
    protocols: readonly string[] | null,
    headersJson: string | null,
    callback: NsOkHttpWebSocketCallbackHandlers,
  ): void;
  wsSendText(id: number, text: string): boolean | void;
  wsSendBinary(id: number, bytes: NsOkHttpByteArrayLike): boolean | void;
  wsClose(id: number, code: number, reason: string | null): boolean | void;
}

export interface ResolvedAndroidOkHttpBridge {
  readonly bridge: NsOkHttpBridgeLike;
  readonly FetchCallbackCtor?: NsOkHttpFetchCallbackConstructor | undefined;
  readonly WebSocketCallbackCtor?: NsOkHttpWebSocketCallbackConstructor | undefined;
}

export interface AndroidOkHttpBridgeRuntimeOptions {
  readonly FetchCallbackCtor?: NsOkHttpFetchCallbackConstructor | undefined;
  readonly WebSocketCallbackCtor?: NsOkHttpWebSocketCallbackConstructor | undefined;
  readonly useNativeArrays?: boolean | undefined;
}

export interface AndroidFetchBackendOptions extends AndroidOkHttpBridgeRuntimeOptions {
  readonly bridge?: NsOkHttpBridgeLike | undefined;
  readonly globalObject?: object | undefined;
}

export interface AndroidFetchBackend {
  readonly fetchTransport: PlatformFetchBackend;
  readonly webSocketTransport: PlatformWebSocketBackend;
  readonly bridge: NsOkHttpBridgeLike;
}

export interface AndroidWebFetchPlatformRegistrar {
  registerPlatformFetchTransport(transport: AndroidFetchTransport | undefined): void;
  registerPlatformWebSocketTransport(factory: AndroidWebSocketTransportFactory | undefined): void;
}

/** Backwards-compatible registrar shape using legacy fallback method names. */
export interface AndroidWebFetchFallbackRegistrar {
  registerNativeFetchFallback(transport: AndroidFetchTransport | undefined): void;
  registerNativeWebSocketFallback(factory: AndroidWebSocketTransportFactory | undefined): void;
}

const NULL_BODY_STATUSES = new Set([101, 204, 205, 304]);
const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308]);

const pendingFetchCallbacks = new Map<number, NsOkHttpFetchCallbackHandlers>();
const pendingWsCallbacks = new Map<number, NsOkHttpWebSocketCallbackHandlers>();

let nextAndroidRequestId = 1;
let nextAndroidWsId = 1;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function isArrayLikeNumber(value: unknown): value is ArrayLike<number> {
  if (!isRecord(value)) return false;
  const len = value['length'];
  return typeof len === 'number' && Number.isFinite(len) && len >= 0;
}

function isNsOkHttpBridgeLike(value: unknown): value is NsOkHttpBridgeLike {
  if (!isRecord(value)) return false;
  return (
    typeof value['fetch'] === 'function' &&
    typeof value['cancelRequest'] === 'function' &&
    typeof value['wsConnect'] === 'function' &&
    typeof value['wsSendText'] === 'function' &&
    typeof value['wsSendBinary'] === 'function' &&
    typeof value['wsClose'] === 'function'
  );
}

function readNestedProperty(root: unknown, segments: readonly string[]): unknown {
  let current: unknown = root;
  for (const segment of segments) {
    if (!isRecord(current)) return undefined;
    current = Reflect.get(current, segment);
  }
  return current;
}

function isFetchCallbackConstructor(value: unknown): value is NsOkHttpFetchCallbackConstructor {
  return typeof value === 'function';
}

function isWebSocketCallbackConstructor(
  value: unknown,
): value is NsOkHttpWebSocketCallbackConstructor {
  return typeof value === 'function';
}

/**
 * Resolves `org.nativescript.experiment.webfetch.NsOkHttpFetchBridge` and optional
 * Java interface constructors from the Android V8 global namespace.
 * Returns `undefined` on non-Android runtimes (Node, Web, iOS, desktop).
 */
export function resolveAndroidOkHttpBridge(
  globalObject: object = globalThis,
): ResolvedAndroidOkHttpBridge | undefined {
  const ns = readNestedProperty(globalObject, ['org', 'nativescript', 'experiment', 'webfetch']);
  if (!isRecord(ns)) return undefined;

  const bridgeCandidate = ns['NsOkHttpFetchBridge'];
  if (!isNsOkHttpBridgeLike(bridgeCandidate)) {
    return undefined;
  }

  const fetchCbCandidate = ns['NsOkHttpFetchCallback'];
  const wsCbCandidate = ns['NsOkHttpWebSocketCallback'];

  return {
    bridge: bridgeCandidate,
    FetchCallbackCtor: isFetchCallbackConstructor(fetchCbCandidate) ? fetchCbCandidate : undefined,
    WebSocketCallbackCtor: isWebSocketCallbackConstructor(wsCbCandidate)
      ? wsCbCandidate
      : undefined,
  };
}

function createAbortError(reason?: unknown): Error {
  if (reason !== undefined) {
    return reason instanceof Error ? reason : new Error(String(reason));
  }
  const err = new Error('The operation was aborted.');
  err.name = 'AbortError';
  return err;
}

function toNativeByteArray(bytes: Uint8Array, useNativeArrays: boolean): NsOkHttpByteArrayLike {
  if (useNativeArrays) {
    const arrayCreate = Reflect.get(Array, 'create');
    if (typeof arrayCreate === 'function') {
      const created: unknown = Reflect.apply(arrayCreate, Array, ['byte', bytes.byteLength]);
      if (isRecord(created) && isArrayLikeNumber(created)) {
        for (let i = 0; i < bytes.byteLength; i++) {
          const unsigned = bytes[i] ?? 0;
          Reflect.set(created, i, unsigned > 127 ? unsigned - 256 : unsigned);
        }
        return created;
      }
    }
  }
  return bytes.slice();
}

function toNativeStringArray(
  items: readonly string[],
  useNativeArrays: boolean,
): readonly string[] {
  if (useNativeArrays) {
    const arrayCreate = Reflect.get(Array, 'create');
    if (typeof arrayCreate === 'function') {
      const created: unknown = Reflect.apply(arrayCreate, Array, ['java.lang.String', items.length]);
      if (Array.isArray(created)) {
        for (let i = 0; i < items.length; i++) {
          Reflect.set(created, i, items[i] ?? '');
        }
        return created;
      }
    }
  }
  return Array.from(items);
}

function fromNativeByteArray(raw: NsOkHttpByteArrayLike | null | undefined): Uint8Array | null {
  if (raw === null || raw === undefined) {
    return null;
  }
  if (raw instanceof Uint8Array) {
    return raw.slice();
  }
  if (raw instanceof ArrayBuffer) {
    return new Uint8Array(raw.slice(0));
  }
  if (ArrayBuffer.isView(raw)) {
    return new Uint8Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength));
  }
  if (isArrayLikeNumber(raw)) {
    const len = raw.length;
    const out = new Uint8Array(len);
    for (let i = 0; i < len; i++) {
      out[i] = Number(raw[i]) & 0xff;
    }
    return out;
  }
  return null;
}

function normalizeBinaryWebSocketData(data: ArrayBuffer | ArrayBufferView): Uint8Array {
  if (data instanceof Uint8Array) {
    return data.slice();
  }
  if (data instanceof ArrayBuffer) {
    return new Uint8Array(data.slice(0));
  }
  return new Uint8Array(data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength));
}

function serializeRequestHeaders(headers: Iterable<[string, string]>): string | null {
  const pairs: Array<[string, string]> = [];
  for (const entry of headers) {
    pairs.push([entry[0], entry[1]]);
  }
  return pairs.length > 0 ? JSON.stringify(pairs) : null;
}

function parseResponseHeaders(headersJson: string | null | undefined): Array<readonly [string, string]> {
  if (!headersJson) return [];
  try {
    const parsed: unknown = JSON.parse(headersJson);
    const out: Array<readonly [string, string]> = [];
    if (Array.isArray(parsed)) {
      for (const item of parsed) {
        if (Array.isArray(item) && item.length >= 2) {
          out.push([String(item[0]), String(item[1])]);
        }
      }
      return out;
    }
    if (isRecord(parsed)) {
      for (const [key, value] of Object.entries(parsed)) {
        if (value === undefined || value === null) continue;
        if (Array.isArray(value)) {
          for (const item of value) {
            out.push([key, String(item)]);
          }
        } else {
          out.push([key, String(value)]);
        }
      }
    }
    return out;
  } catch {
    return [];
  }
}

export function createAndroidFetchTransport(
  bridge: NsOkHttpBridgeLike,
  options: AndroidOkHttpBridgeRuntimeOptions = {},
): PlatformFetchBackend {
  const useNativeArrays = options.useNativeArrays ?? true;
  const FetchCallbackCtor = options.FetchCallbackCtor;

  return {
    send(request: AndroidFetchRequestLike): Promise<AndroidFetchTransportResponse> {
      const signal = request.signal;
      if (signal?.aborted) {
        return Promise.reject(createAbortError(signal.reason));
      }

      const requestId = nextAndroidRequestId++;
      const headersJson = serializeRequestHeaders(request.headers);
      const bodyPayload =
        request.body !== null ? toNativeByteArray(request.body, useNativeArrays) : null;
      const upperMethod = request.method.toUpperCase();

      return new Promise<AndroidFetchTransportResponse>((resolve, reject) => {
        let settled = false;

        const cleanup = (): void => {
          pendingFetchCallbacks.delete(requestId);
          signal?.removeEventListener('abort', onAbort);
        };

        const onAbort = (): void => {
          if (settled) return;
          settled = true;
          cleanup();
          try {
            bridge.cancelRequest(requestId);
          } catch {
            // Best-effort native cancellation.
          }
          reject(createAbortError(signal?.reason));
        };

        const handlers: NsOkHttpFetchCallbackHandlers = {
          onResponse(
            _reqId: number,
            status: number,
            statusText: string,
            finalUrl: string,
            redirected: boolean,
            resHeadersJson: string,
            rawBody: NsOkHttpByteArrayLike | null | undefined,
          ): void {
            if (settled) return;
            settled = true;
            cleanup();

            const statusCode = Number(status);
            if (request.redirect === 'error' && REDIRECT_STATUSES.has(statusCode)) {
              reject(new TypeError(`Redirect mode is 'error' (HTTP ${statusCode})`));
              return;
            }

            const bodyBytes =
              upperMethod === 'HEAD' || NULL_BODY_STATUSES.has(statusCode)
                ? null
                : fromNativeByteArray(rawBody);

            resolve({
              status: statusCode,
              statusText: typeof statusText === 'string' ? statusText : '',
              headers: parseResponseHeaders(resHeadersJson),
              body: bodyBytes,
              url: finalUrl || request.url,
              redirected: Boolean(redirected),
            });
          },
          onError(_reqId: number, errorMessage: string, isCancelled: boolean): void {
            if (settled) return;
            settled = true;
            cleanup();

            if (isCancelled) {
              reject(createAbortError(signal?.aborted ? signal.reason : undefined));
              return;
            }
            reject(new TypeError(errorMessage || 'OkHttp request failed.'));
          },
        };

        const nativeCallback = FetchCallbackCtor ? new FetchCallbackCtor(handlers) : handlers;
        pendingFetchCallbacks.set(requestId, nativeCallback);
        signal?.addEventListener('abort', onAbort, { once: true });

        try {
          bridge.fetch(
            requestId,
            request.url,
            request.method,
            headersJson,
            bodyPayload,
            request.redirect,
            nativeCallback,
          );
        } catch (err) {
          if (settled) return;
          settled = true;
          cleanup();
          reject(err instanceof Error ? err : new TypeError(String(err)));
        }
      });
    },
  };
}

export function createAndroidWebSocketTransport(
  bridge: NsOkHttpBridgeLike,
  options: AndroidOkHttpBridgeRuntimeOptions = {},
): PlatformWebSocketBackend {
  const useNativeArrays = options.useNativeArrays ?? true;
  const WebSocketCallbackCtor = options.WebSocketCallbackCtor;

  return (
    url: string,
    protocols: readonly string[],
    callbacks: AndroidWebSocketCallbacks,
  ): AndroidWebSocketConnection => {
    const wsId = nextAndroidWsId++;
    let closed = false;

    const finalizeClose = (code: number, reason: string, wasClean: boolean): void => {
      if (closed) return;
      closed = true;
      pendingWsCallbacks.delete(wsId);
      callbacks.onClose(code, reason, wasClean);
    };

    const handlers: NsOkHttpWebSocketCallbackHandlers = {
      onOpen(_id: number, protocol: string, extensions: string): void {
        if (closed) return;
        callbacks.onOpen(protocol || '', extensions || '');
      },
      onTextMessage(_id: number, text: string): void {
        if (closed) return;
        callbacks.onMessage(String(text));
      },
      onBinaryMessage(_id: number, bytes: NsOkHttpByteArrayLike): void {
        if (closed) return;
        const decoded = fromNativeByteArray(bytes) ?? new Uint8Array(0);
        callbacks.onMessage(decoded);
      },
      onClosing(_id: number, _code: number, _reason: string): void {
        // Wait for OkHttp onClosed to deliver final close event.
      },
      onClosed(_id: number, code: number, reason: string): void {
        finalizeClose(Number(code), reason || '', true);
      },
      onFailure(_id: number, errorMessage: string, _statusCode: number): void {
        if (closed) return;
        callbacks.onError(new Error(errorMessage || 'OkHttp WebSocket failure.'));
        finalizeClose(1006, errorMessage || '', false);
      },
    };

    const nativeCallback = WebSocketCallbackCtor ? new WebSocketCallbackCtor(handlers) : handlers;
    pendingWsCallbacks.set(wsId, nativeCallback);

    const protocolArg =
      protocols.length > 0 ? toNativeStringArray(protocols, useNativeArrays) : null;

    try {
      bridge.wsConnect(wsId, url, protocolArg, null, nativeCallback);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      callbacks.onError(err instanceof Error ? err : new Error(msg));
      finalizeClose(1006, msg, false);
    }

    return {
      send(data: AndroidWebSocketData): void {
        if (closed) return;
        if (typeof data === 'string') {
          bridge.wsSendText(wsId, data);
          return;
        }
        const bytes = normalizeBinaryWebSocketData(data);
        bridge.wsSendBinary(wsId, toNativeByteArray(bytes, useNativeArrays));
      },
      close(code?: number, reason?: string): void {
        if (closed) return;
        bridge.wsClose(wsId, code ?? 1000, reason ?? null);
      },
    };
  };
}

/**
 * Creates the Android OkHttp fetch + WebSocket backend when either an injected
 * bridge or `org.nativescript.experiment.webfetch.NsOkHttpFetchBridge` is present.
 * Returns `undefined` cleanly on non-Android environments so JS fallbacks apply.
 */
export function createAndroidFetchBackend(
  options: AndroidFetchBackendOptions = {},
): AndroidFetchBackend | undefined {
  let bridge: NsOkHttpBridgeLike | undefined = options.bridge;
  let FetchCallbackCtor = options.FetchCallbackCtor;
  let WebSocketCallbackCtor = options.WebSocketCallbackCtor;

  if (bridge === undefined) {
    const resolved = resolveAndroidOkHttpBridge(options.globalObject ?? globalThis);
    if (resolved === undefined) {
      return undefined;
    }
    bridge = resolved.bridge;
    FetchCallbackCtor = FetchCallbackCtor ?? resolved.FetchCallbackCtor;
    WebSocketCallbackCtor = WebSocketCallbackCtor ?? resolved.WebSocketCallbackCtor;
  }

  const runtimeOptions: AndroidOkHttpBridgeRuntimeOptions = {
    FetchCallbackCtor,
    WebSocketCallbackCtor,
    useNativeArrays: options.useNativeArrays,
  };

  return {
    bridge,
    fetchTransport: createAndroidFetchTransport(bridge, runtimeOptions),
    webSocketTransport: createAndroidWebSocketTransport(bridge, runtimeOptions),
  };
}

/**
 * Registers the Android OkHttp fetch and WebSocket transports as platform-first
 * backends whenever `NsOkHttpFetchBridge` (or an injected mock bridge) is present.
 * Returns `undefined` without overriding host JS fallbacks when unavailable.
 */
export function registerAndroidFetchBackend(
  registrar: AndroidWebFetchPlatformRegistrar,
  options: AndroidFetchBackendOptions = {},
): AndroidFetchBackend | undefined {
  const backend = createAndroidFetchBackend(options);
  if (backend === undefined) {
    return undefined;
  }
  registrar.registerPlatformFetchTransport(backend.fetchTransport);
  registrar.registerPlatformWebSocketTransport(backend.webSocketTransport);
  return backend;
}

/**
 * Platform-first installer matching sibling `@ns-experiment/web-fetch-*` packages.
 */
export function installAndroidWebFetchPlatform(
  registrar: AndroidWebFetchPlatformRegistrar,
  options: AndroidFetchBackendOptions = {},
): AndroidFetchBackend | undefined {
  return registerAndroidFetchBackend(registrar, options);
}

/** Backwards-compatible alias for {@link registerAndroidFetchBackend}. */
export function installAndroidWebFetchFallback(
  registrar: AndroidWebFetchFallbackRegistrar,
  options: AndroidFetchBackendOptions = {},
): AndroidFetchBackend | undefined {
  const backend = createAndroidFetchBackend(options);
  if (backend === undefined) {
    return undefined;
  }
  registrar.registerNativeFetchFallback(backend.fetchTransport);
  registrar.registerNativeWebSocketFallback(backend.webSocketTransport);
  return backend;
}
