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
  const abFrom = (ArrayBuffer as unknown as { from?: (src: unknown) => ArrayBuffer }).from;
  if (typeof abFrom === 'function') {
    try {
      const ab = abFrom(buf);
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

function buildFetchResponse(
  url: string,
  status: number,
  headersObj: Record<string, unknown> | undefined,
  rawBytes: Uint8Array,
): Response {
  const HeadersCtor =
    typeof globalThis.Headers === 'function'
      ? globalThis.Headers
      : (SimpleHeaders as unknown as typeof Headers);
  const headers = new HeadersCtor();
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

  const response = {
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
    clone(): Response {
      return buildFetchResponse(url, status, headersObj, rawBytes.slice());
    },
  };

  return response as unknown as Response;
}

/**
 * Polyfills Android V8 globals (`globalThis.fetch` via `NsHttpHelper.requestDirect`,
 * plus `performance.now` and `Headers` if absent).
 *
 * Returns `true` if the Android V8 `fetch` polyfill was installed, or `false` if a native
 * `fetch` was already present or `NsHttpHelper.requestDirect` is unavailable (e.g. headless Node).
 */
export function installAndroidV8Globals(options: InstallAndroidV8GlobalsOptions = {}): boolean {
  const g = globalThis as Record<string, any>;

  if (typeof g['performance'] === 'undefined') {
    g['performance'] = { now: () => Date.now() };
  }
  if (typeof g['Headers'] !== 'function') {
    g['Headers'] = SimpleHeaders;
  }

  if (typeof g['fetch'] === 'function' && !options.force) {
    return false;
  }

  const helper = g['org']?.nativescript?.experiment?.NsHttpHelper;
  const DirectCallbackCtor = g['org']?.nativescript?.experiment?.NsHttpDirectCallback;
  if (
    !helper ||
    typeof helper.requestDirect !== 'function' ||
    typeof DirectCallbackCtor !== 'function'
  ) {
    return false;
  }

  const defaultTimeoutMs =
    typeof options.defaultTimeoutMs === 'number' && options.defaultTimeoutMs > 0
      ? Math.round(options.defaultTimeoutMs)
      : 15000;

  const androidFetch = (
    input: string | URL | { url: string; method?: string; headers?: unknown; body?: unknown },
    init?: RequestInit,
  ): Promise<Response> => {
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

    return new Promise<Response>((resolve, reject) => {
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
        helper.requestDirect(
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
        helper.requestDirect(method, url, headersJson, bodyBuf, bodyLen, defaultTimeoutMs, cb);
      }
    });
  };

  g['fetch'] = androidFetch;
  return true;
}
