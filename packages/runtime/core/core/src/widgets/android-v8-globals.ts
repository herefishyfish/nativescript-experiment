/**
 * Installs Android V8 runtime globals when missing, primarily polyfilling
 * `globalThis.fetch` directly onto `org.nativescript.experiment.NsHttpHelper.requestDirect`
 * (zero per-byte JNI loops) so standard Fetch API callers work cleanly on Android V8.
 */

export interface InstallAndroidV8GlobalsOptions {
  /** Reinstall even if `globalThis.fetch` already exists. Default: `false`. */
  readonly force?: boolean | undefined;
  /** Default HTTP request timeout in milliseconds. Default: `15000`. */
  readonly defaultTimeoutMs?: number | undefined;
}

const pendingFetchCallbacks = new Set<unknown>();

class SimpleHeaders {
  private readonly map = new Map<string, string>();

  constructor(init?: Record<string, unknown> | Iterable<[string, string]>) {
    if (!init) return;
    if (Symbol.iterator in Object(init)) {
      for (const [k, v] of init as Iterable<[string, string]>) {
        this.append(k, String(v));
      }
    } else if (typeof init === 'object') {
      for (const [k, v] of Object.entries(init as Record<string, unknown>)) {
        if (v === undefined || v === null) continue;
        if (Array.isArray(v)) {
          this.set(k, v.map((item) => String(item)).join(', '));
        } else {
          this.set(k, String(v));
        }
      }
    }
  }

  append(name: string, value: string): void {
    const key = name.toLowerCase();
    const existing = this.map.get(key);
    this.map.set(key, existing !== undefined ? `${existing}, ${value}` : value);
  }

  set(name: string, value: string): void {
    this.map.set(name.toLowerCase(), value);
  }

  get(name: string): string | null {
    return this.map.get(name.toLowerCase()) ?? null;
  }

  has(name: string): boolean {
    return this.map.has(name.toLowerCase());
  }

  delete(name: string): void {
    this.map.delete(name.toLowerCase());
  }

  forEach(cb: (value: string, key: string) => void): void {
    for (const [k, v] of this.map) {
      cb(v, k);
    }
  }

  entries(): IterableIterator<[string, string]> {
    return this.map.entries();
  }

  keys(): IterableIterator<string> {
    return this.map.keys();
  }

  values(): IterableIterator<string> {
    return this.map.values();
  }

  [Symbol.iterator](): IterableIterator<[string, string]> {
    return this.map.entries();
  }
}

function normalizeRequestHeaders(headers: unknown): Record<string, string> | undefined {
  if (!headers) return undefined;
  const out: Record<string, string> = {};
  const maybeForEach = headers as { forEach?: (cb: (val: string, key: string) => void) => void };
  if (typeof maybeForEach.forEach === 'function') {
    maybeForEach.forEach((value, key) => {
      out[key] = String(value);
    });
  } else if (Array.isArray(headers)) {
    for (const pair of headers) {
      if (Array.isArray(pair) && pair.length >= 2) {
        out[String(pair[0])] = String(pair[1]);
      }
    }
  } else if (typeof headers === 'object') {
    for (const [k, v] of Object.entries(headers as Record<string, unknown>)) {
      if (v === undefined || v === null) continue;
      out[k] = Array.isArray(v) ? v.map((item) => String(item)).join(', ') : String(v);
    }
  }
  return Object.keys(out).length > 0 ? out : undefined;
}

function encodeRequestBody(body: unknown): Uint8Array | null {
  if (body === undefined || body === null) return null;
  if (typeof body === 'string') {
    const encoded = new TextEncoder().encode(body);
    return encoded.byteLength > 0 ? encoded : null;
  }
  if (body instanceof Uint8Array) {
    if (body.byteLength === 0) return null;
    return body.byteOffset === 0 && body.byteLength === body.buffer.byteLength
      ? body
      : body.slice();
  }
  if (body instanceof ArrayBuffer) {
    return body.byteLength > 0 ? new Uint8Array(body).slice() : null;
  }
  if (ArrayBuffer.isView(body)) {
    if (body.byteLength === 0) return null;
    const out = new Uint8Array(body.byteLength);
    out.set(new Uint8Array(body.buffer, body.byteOffset, body.byteLength));
    return out;
  }
  const str = String(body);
  return str.length > 0 ? new TextEncoder().encode(str) : null;
}

function decodeDirectBuffer(buf: unknown): Uint8Array {
  if (!buf) return new Uint8Array(0);
  if (buf instanceof Uint8Array) return buf.slice();
  if (buf instanceof ArrayBuffer) return new Uint8Array(buf).slice();
  const abFrom: unknown = Reflect.get(ArrayBuffer, 'from');
  if (typeof abFrom === 'function') {
    try {
      const ab: unknown = Reflect.apply(abFrom, ArrayBuffer, [buf]);
      if (ab instanceof ArrayBuffer) {
        return new Uint8Array(ab).slice();
      }
    } catch {
      // Fall through to ByteBuffer element copy
    }
  }
  const bb = buf as {
    remaining?: () => number;
    limit?: () => number;
    get?: (idx: number) => number;
  };
  const len =
    typeof bb.remaining === 'function'
      ? Number(bb.remaining())
      : typeof bb.limit === 'function'
        ? Number(bb.limit())
        : 0;
  const out = new Uint8Array(len);
  if (typeof bb.get === 'function') {
    for (let i = 0; i < len; i++) {
      out[i] = Number(bb.get(i)) & 0xff;
    }
  }
  return out;
}

interface SimpleHeadersLike {
  append(name: string, value: string): void;
  set(name: string, value: string): void;
  get(name: string): string | null;
  has(name: string): boolean;
  delete(name: string): void;
  forEach(cb: (value: string, key: string) => void): void;
  entries(): IterableIterator<[string, string]>;
  keys(): IterableIterator<string>;
  values(): IterableIterator<string>;
  [Symbol.iterator](): IterableIterator<[string, string]>;
}

interface AndroidFetchResponseLike {
  readonly ok: boolean;
  readonly status: number;
  readonly statusText: string;
  readonly url: string;
  readonly redirected: boolean;
  readonly type: 'basic';
  readonly headers: SimpleHeadersLike;
  readonly bodyUsed: boolean;
  readonly body: null;
  text(): Promise<string>;
  json(): Promise<unknown>;
  arrayBuffer(): Promise<ArrayBuffer>;
  bytes(): Promise<Uint8Array>;
  clone(): AndroidFetchResponseLike;
}

function buildFetchResponse(
  url: string,
  status: number,
  headersObj: Record<string, unknown> | undefined,
  rawBytes: Uint8Array,
): AndroidFetchResponseLike {
  const headers: SimpleHeadersLike =
    typeof globalThis.Headers === 'function' ? new globalThis.Headers() : new SimpleHeaders();
  if (headersObj) {
    for (const [k, v] of Object.entries(headersObj)) {
      if (v === undefined || v === null) continue;
      if (Array.isArray(v)) {
        for (const item of v) headers.append(k, String(item));
      } else {
        headers.set(k, String(v));
      }
    }
  }

  let cachedText: string | null = null;
  const getText = (): string => {
    if (cachedText === null) {
      cachedText = new TextDecoder('utf-8').decode(rawBytes);
    }
    return cachedText;
  };

  const response: AndroidFetchResponseLike = {
    ok: status >= 200 && status < 300,
    status,
    statusText: status >= 200 && status < 300 ? 'OK' : '',
    url,
    redirected: false,
    type: 'basic' as const,
    headers,
    bodyUsed: false,
    body: null,
    async text(): Promise<string> {
      return getText();
    },
    async json(): Promise<unknown> {
      return JSON.parse(getText());
    },
    async arrayBuffer(): Promise<ArrayBuffer> {
      const copy = new Uint8Array(rawBytes.byteLength);
      copy.set(rawBytes);
      return copy.buffer;
    },
    async bytes(): Promise<Uint8Array> {
      return rawBytes.slice();
    },
    clone(): AndroidFetchResponseLike {
      return buildFetchResponse(url, status, headersObj, rawBytes.slice());
    },
  };

  return response;
}

const NULL_BODY_STATUSES = new Set([101, 204, 205, 304]);
let nextOkHttpRequestId = 1;

interface OkHttpBridgeLike {
  fetch(
    requestId: number,
    url: string,
    method: string,
    headersJson: string | null,
    body: Uint8Array | null,
    redirect: string,
    callback: unknown,
  ): void;
  cancelRequest(requestId: number): boolean | void;
}

interface OkHttpFetchCbHandlers {
  onResponse(
    requestId: number,
    status: number,
    statusText: string,
    finalUrl: string,
    redirected: boolean,
    headersJson: string,
    body: unknown,
  ): void;
  onError(requestId: number, errorMessage: string, isCancelled: boolean): void;
}

type OkHttpFetchCbCtor = new (handlers: OkHttpFetchCbHandlers) => unknown;

interface AndroidCryptoBridgeLike {
  getRandomValues(length: number): unknown;
}

function isOkHttpBridge(value: unknown): value is OkHttpBridgeLike {
  return (
    isObjectOrFn(value) &&
    typeof Reflect.get(value, 'fetch') === 'function' &&
    typeof Reflect.get(value, 'cancelRequest') === 'function'
  );
}

function isAndroidCryptoBridge(value: unknown): value is AndroidCryptoBridgeLike {
  return isObjectOrFn(value) && typeof Reflect.get(value, 'getRandomValues') === 'function';
}

function isObjectOrFn(value: unknown): value is Record<string, unknown> {
  return (typeof value === 'object' && value !== null) || typeof value === 'function';
}

function readPath(root: unknown, segments: readonly string[]): unknown {
  let cur: unknown = root;
  for (const seg of segments) {
    if (!isObjectOrFn(cur)) return undefined;
    try {
      cur = Reflect.get(cur, seg);
    } catch {
      return undefined;
    }
  }
  return cur;
}

function decodeByteArrayLike(raw: unknown): Uint8Array | null {
  if (raw === null || raw === undefined) return null;
  if (raw instanceof Uint8Array) return raw.slice();
  if (raw instanceof ArrayBuffer) return new Uint8Array(raw.slice(0));
  if (ArrayBuffer.isView(raw)) {
    return new Uint8Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength));
  }
  if (isObjectOrFn(raw)) {
    const len = Reflect.get(raw, 'length');
    if (typeof len === 'number' && Number.isFinite(len) && len >= 0) {
      const out = new Uint8Array(len);
      for (let i = 0; i < len; i++) {
        out[i] = Number(Reflect.get(raw, String(i))) & 0xff;
      }
      return out;
    }
  }
  return null;
}

function installOkHttpGlobalFetch(
  g: Record<string, unknown>,
  bridge: OkHttpBridgeLike,
  FetchCbCtor: OkHttpFetchCbCtor | undefined,
): void {
  const androidOkHttpFetch = (
    input: string | URL | { url: string; method?: string; headers?: unknown; body?: unknown },
    init?: RequestInit,
  ): Promise<AndroidFetchResponseLike> => {
    const url =
      typeof input === 'string'
        ? input
        : input instanceof URL
          ? input.toString()
          : String(input?.url ?? '');
    if (!url) {
      return Promise.reject(new TypeError('fetch() requires a non-empty URL'));
    }
    const reqObj = typeof input === 'object' && !(input instanceof URL) ? input : undefined;
    const method = (init?.method ?? reqObj?.method ?? 'GET').toUpperCase();
    const headers = normalizeRequestHeaders(init?.headers ?? reqObj?.headers);
    const headersJson = headers ? JSON.stringify(headers) : null;
    const bodyBuf =
      method !== 'GET' && method !== 'HEAD' ? encodeRequestBody(init?.body ?? reqObj?.body) : null;
    const redirect = init?.redirect ?? 'follow';
    const signal = init?.signal;

    if (signal?.aborted) {
      return Promise.reject(new Error('The operation was aborted.'));
    }

    const requestId = nextOkHttpRequestId++;
    return new Promise<AndroidFetchResponseLike>((resolve, reject) => {
      let settled = false;
      const cleanup = (cbRef: unknown): void => {
        pendingFetchCallbacks.delete(cbRef);
        signal?.removeEventListener('abort', onAbort);
      };
      const onAbort = (): void => {
        if (settled) return;
        settled = true;
        cleanup(cb);
        try {
          bridge.cancelRequest(requestId);
        } catch {
          // Best-effort cancellation.
        }
        reject(new Error('The operation was aborted.'));
      };

      const handlers: OkHttpFetchCbHandlers = {
        onResponse(_id, status, _statusText, finalUrl, _redirected, resHeadersJson, rawBody) {
          cleanup(cb);
          if (settled) return;
          settled = true;
          let parsedHeaders: Record<string, unknown> | undefined;
          if (resHeadersJson) {
            try {
              const raw: unknown = JSON.parse(String(resHeadersJson));
              if (Array.isArray(raw)) {
                const map: Record<string, string[]> = {};
                for (const pair of raw) {
                  if (Array.isArray(pair) && pair.length >= 2) {
                    const k = String(pair[0]);
                    const list = map[k] ?? (map[k] = []);
                    list.push(String(pair[1]));
                  }
                }
                parsedHeaders = map;
              } else if (isObjectOrFn(raw)) {
                parsedHeaders = raw;
              }
            } catch {
              parsedHeaders = undefined;
            }
          }
          const statusCode = Number(status);
          const bytes =
            method === 'HEAD' || NULL_BODY_STATUSES.has(statusCode)
              ? new Uint8Array(0)
              : (decodeByteArrayLike(rawBody) ?? new Uint8Array(0));
          resolve(buildFetchResponse(finalUrl || url, statusCode, parsedHeaders, bytes));
        },
        onError(_id, errorMessage, isCancelled) {
          cleanup(cb);
          if (settled) return;
          settled = true;
          if (isCancelled) {
            const abortErr = new Error(errorMessage || 'The operation was aborted.');
            abortErr.name = 'AbortError';
            reject(abortErr);
            return;
          }
          reject(new TypeError(errorMessage || 'OkHttp request failed.'));
        },
      };

      const cb: unknown = FetchCbCtor ? new FetchCbCtor(handlers) : handlers;
      pendingFetchCallbacks.add(cb);
      signal?.addEventListener('abort', onAbort, { once: true });
      bridge.fetch(requestId, url, method, headersJson, bodyBuf, redirect, cb);
    });
  };
  g['fetch'] = androidOkHttpFetch;
}

function installAndroidGlobalCrypto(
  g: Record<string, unknown>,
  bridge: AndroidCryptoBridgeLike,
): void {
  const hexTable = Array.from({ length: 256 }, (_, i) => i.toString(16).padStart(2, '0'));
  g['crypto'] = {
    getRandomValues<T extends ArrayBufferView>(array: T): T {
      const bytes = decodeByteArrayLike(bridge.getRandomValues(array.byteLength));
      if (!bytes || bytes.byteLength !== array.byteLength) {
        throw new Error('Android NsAndroidCryptoBridge.getRandomValues length mismatch.');
      }
      new Uint8Array(array.buffer, array.byteOffset, array.byteLength).set(bytes);
      return array;
    },
    randomUUID(): string {
      const bytes = decodeByteArrayLike(bridge.getRandomValues(16));
      if (!bytes || bytes.byteLength !== 16) {
        throw new Error('Android NsAndroidCryptoBridge.getRandomValues(16) failed.');
      }
      bytes[6] = ((bytes[6] ?? 0) & 0x0f) | 0x40;
      bytes[8] = ((bytes[8] ?? 0) & 0x3f) | 0x80;
      const h = (i: number): string => hexTable[bytes[i] ?? 0] ?? '00';
      return `${h(0)}${h(1)}${h(2)}${h(3)}-${h(4)}${h(5)}-${h(6)}${h(7)}-${h(8)}${h(9)}-${h(10)}${h(11)}${h(12)}${h(13)}${h(14)}${h(15)}`;
    },
  };
}

/**
 * Polyfills Android V8 globals (`globalThis.fetch` via `NsOkHttpFetchBridge` when present
 * or `NsHttpHelper.requestDirect` fallback, `globalThis.crypto` via `NsAndroidCryptoBridge`,
 * plus `performance.now` and `Headers` if absent).
 *
 * Returns `true` if the Android V8 `fetch` polyfill was installed, or `false` if a native
 * `fetch` was already present or no Android HTTP bridge is available (e.g. headless Node).
 */
export function installAndroidV8Globals(options: InstallAndroidV8GlobalsOptions = {}): boolean {
  const g = globalThis as Record<string, unknown>;

  if (typeof g['performance'] === 'undefined') {
    g['performance'] = { now: () => Date.now() };
  }
  if (typeof g['Headers'] !== 'function') {
    g['Headers'] = SimpleHeaders;
  }

  const cryptoBridgeCandidate = readPath(g, [
    'org',
    'nativescript',
    'experiment',
    'webcrypto',
    'NsAndroidCryptoBridge',
  ]);
  if (
    (typeof g['crypto'] === 'undefined' || options.force) &&
    isAndroidCryptoBridge(cryptoBridgeCandidate)
  ) {
    installAndroidGlobalCrypto(g, cryptoBridgeCandidate);
  }

  if (typeof g['fetch'] === 'function' && !options.force) {
    return false;
  }

  const okHttpBridge = readPath(g, [
    'org',
    'nativescript',
    'experiment',
    'webfetch',
    'NsOkHttpFetchBridge',
  ]);
  if (isOkHttpBridge(okHttpBridge)) {
    const fetchCbCtor = readPath(g, [
      'org',
      'nativescript',
      'experiment',
      'webfetch',
      'NsOkHttpFetchCallback',
    ]);
    installOkHttpGlobalFetch(
      g,
      okHttpBridge,
      typeof fetchCbCtor === 'function' ? (fetchCbCtor as OkHttpFetchCbCtor) : undefined,
    );
    return true;
  }

  const helper = readPath(g, ['org', 'nativescript', 'experiment', 'NsHttpHelper']) as
    | { requestDirect?: (...args: unknown[]) => void }
    | undefined;
  const DirectCallbackCtor = readPath(g, [
    'org',
    'nativescript',
    'experiment',
    'NsHttpDirectCallback',
  ]) as (new (impl: unknown) => unknown) | undefined;
  if (
    !helper ||
    typeof helper.requestDirect !== 'function' ||
    typeof DirectCallbackCtor !== 'function'
  ) {
    return false;
  }

  const requestDirect = helper.requestDirect;
  const defaultTimeoutMs =
    typeof options.defaultTimeoutMs === 'number' && options.defaultTimeoutMs > 0
      ? Math.round(options.defaultTimeoutMs)
      : 15000;

  const androidFetch = (
    input: string | URL | { url: string; method?: string; headers?: unknown; body?: unknown },
    init?: RequestInit,
  ): Promise<AndroidFetchResponseLike> => {
    const url =
      typeof input === 'string'
        ? input
        : input instanceof URL
          ? input.toString()
          : String(input?.url ?? '');

    if (!url) {
      return Promise.reject(new TypeError('fetch() requires a non-empty URL'));
    }

    const reqObj = typeof input === 'object' && !(input instanceof URL) ? input : undefined;
    const method = (init?.method ?? reqObj?.method ?? 'GET').toUpperCase();
    const headers = normalizeRequestHeaders(init?.headers ?? reqObj?.headers);
    const headersJson = headers ? JSON.stringify(headers) : null;
    const bodyBuf =
      method !== 'GET' && method !== 'HEAD' ? encodeRequestBody(init?.body ?? reqObj?.body) : null;
    const bodyLen = bodyBuf ? bodyBuf.byteLength : 0;
    const followRedirects = init?.redirect !== 'manual';
    const signal = init?.signal;

    if (signal?.aborted) {
      return Promise.reject(new Error('The operation was aborted.'));
    }

    return new Promise<AndroidFetchResponseLike>((resolve, reject) => {
      let settled = false;
      const onAbort = (): void => {
        if (settled) return;
        settled = true;
        reject(new Error('The operation was aborted.'));
      };
      signal?.addEventListener('abort', onAbort, { once: true });

      const cb = new DirectCallbackCtor({
        onResponse(
          statusCode: number,
          resHeadersJson: string | null,
          resBodyBuf: unknown,
          resBodyUtf8: string | null,
          error: string | null,
        ) {
          pendingFetchCallbacks.delete(cb);
          signal?.removeEventListener('abort', onAbort);
          if (settled) return;
          settled = true;

          if (error) {
            reject(new Error(String(error)));
            return;
          }

          let parsedHeaders: Record<string, unknown> | undefined;
          if (resHeadersJson) {
            try {
              parsedHeaders = JSON.parse(String(resHeadersJson)) as Record<string, unknown>;
            } catch {
              parsedHeaders = undefined;
            }
          }

          const rawBytes =
            resBodyUtf8 !== null && resBodyUtf8 !== undefined
              ? new TextEncoder().encode(String(resBodyUtf8))
              : decodeDirectBuffer(resBodyBuf);

          resolve(buildFetchResponse(url, Number(statusCode), parsedHeaders, rawBytes));
        },
      });

      pendingFetchCallbacks.add(cb);
      if (!followRedirects) {
        requestDirect.call(
          helper,
          method,
          url,
          headersJson,
          bodyBuf,
          bodyLen,
          defaultTimeoutMs,
          false,
          false,
          cb,
        );
      } else {
        requestDirect.call(helper, method, url, headersJson, bodyBuf, bodyLen, defaultTimeoutMs, cb);
      }
    });
  };

  g['fetch'] = androidFetch;
  return true;
}
