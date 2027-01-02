/**
 * WHATWG Fetch core implementation with platform-first transport resolution and
 * pure-JS zero-crossing fast paths.
 *
 * Transport resolution order (highest to lowest precedence):
 * 1. Explicit override (`setFetchTransport`) — for tests and custom transports.
 * 2. Registered native platform transport (`registerPlatformFetchTransport`) —
 *    preferred whenever a native platform package (Android NDK, iOS URLSession,
 *    Windows WinHTTP, Linux libcurl) is installed and registered.
 * 3. JS/host runtime fallback (`globalThis.fetch`) — used when no native
 *    platform transport is registered (Web browser, Node/Vitest, headless).
 *
 * Pure-JS zero-crossing policy:
 * `Headers`, `Request`, `Response`, URL/method/header normalization, body
 * cloning, and `bodyUsed` state remain strictly in JS so callers only cross the
 * native FFI boundary for actual network I/O (`transport.send`).
 */
import { resolveAutoAndroidFetchTransport } from './android-auto.js';
import { Headers, type HeadersInit } from './headers.js';

export type BodyInit = string | Uint8Array | ArrayBuffer | ArrayBufferView | null;

export interface FetchAbortSignalLike {
  readonly aborted: boolean;
  readonly reason?: unknown;
  addEventListener(type: string, listener: () => void, options?: { once?: boolean }): void;
  removeEventListener(type: string, listener: () => void): void;
}

export interface RequestInit {
  method?: string | undefined;
  headers?: HeadersInit | undefined;
  body?: BodyInit | undefined;
  signal?: FetchAbortSignalLike | null | undefined;
  redirect?: 'follow' | 'error' | 'manual' | undefined;
  mode?: 'cors' | 'no-cors' | 'same-origin' | 'navigate' | undefined;
  credentials?: 'omit' | 'same-origin' | 'include' | undefined;
  cache?: string | undefined;
  referrer?: string | undefined;
}

export interface ResponseInit {
  status?: number | undefined;
  statusText?: string | undefined;
  headers?: HeadersInit | undefined;
}

export interface FetchTransportResponse {
  status: number;
  statusText?: string | undefined;
  headers?: HeadersInit | undefined;
  body?: Uint8Array | string | ArrayBuffer | null | undefined;
  url?: string | undefined;
  redirected?: boolean | undefined;
}

export interface FetchTransport {
  send(request: Request): Promise<FetchTransportResponse>;
}

const STANDARD_METHODS = new Set(['DELETE', 'GET', 'HEAD', 'OPTIONS', 'POST', 'PUT']);
const NULL_BODY_STATUSES = new Set([101, 204, 205, 304]);
const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308]);

function encodeUtf8(str: string): Uint8Array {
  if (typeof globalThis.TextEncoder === 'function') {
    return new globalThis.TextEncoder().encode(str);
  }
  const bytes: number[] = [];
  for (let i = 0; i < str.length; i++) {
    const code = str.charCodeAt(i);
    if (code < 0x80) bytes.push(code);
    else if (code < 0x800) bytes.push(0xc0 | (code >> 6), 0x80 | (code & 0x3f));
    else bytes.push(0xe0 | (code >> 12), 0x80 | ((code >> 6) & 0x3f), 0x80 | (code & 0x3f));
  }
  return new Uint8Array(bytes);
}

function decodeUtf8(bytes: Uint8Array): string {
  if (typeof globalThis.TextDecoder === 'function') {
    return new globalThis.TextDecoder().decode(bytes);
  }
  let out = '';
  for (let i = 0; i < bytes.length; i++) {
    out += String.fromCharCode(bytes[i]!);
  }
  return out;
}

function normalizeBody(body: BodyInit | undefined): Uint8Array | null {
  if (body === undefined || body === null) {
    return null;
  }
  if (typeof body === 'string') {
    return encodeUtf8(body);
  }
  if (body instanceof Uint8Array) {
    return body.slice();
  }
  if (body instanceof ArrayBuffer) {
    return new Uint8Array(body.slice(0));
  }
  if (ArrayBuffer.isView(body)) {
    return new Uint8Array(body.buffer.slice(body.byteOffset, body.byteOffset + body.byteLength));
  }
  return encodeUtf8(String(body));
}

function createAbortError(reason?: unknown): Error {
  if (reason !== undefined) {
    return reason instanceof Error ? reason : new Error(String(reason));
  }
  const err = new Error('The operation was aborted.');
  err.name = 'AbortError';
  return err;
}

class BodyMixin {
  protected _bodyBytes: Uint8Array | null;
  protected _bodyUsed = false;

  constructor(bodyBytes: Uint8Array | null) {
    this._bodyBytes = bodyBytes;
  }

  get body(): Uint8Array | null {
    return this._bodyBytes;
  }

  get bodyUsed(): boolean {
    return this._bodyUsed;
  }

  protected _consumeBytes(): Uint8Array {
    if (this._bodyUsed) {
      throw new TypeError('Body has already been consumed.');
    }
    this._bodyUsed = true;
    return this._bodyBytes ? this._bodyBytes.slice() : new Uint8Array(0);
  }

  async bytes(): Promise<Uint8Array> {
    return this._consumeBytes();
  }

  async arrayBuffer(): Promise<ArrayBuffer> {
    const bytes = this._consumeBytes();
    return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
  }

  async text(): Promise<string> {
    return decodeUtf8(this._consumeBytes());
  }

  async json(): Promise<unknown> {
    return JSON.parse(await this.text());
  }
}

export class Request extends BodyMixin {
  readonly url: string;
  readonly method: string;
  readonly headers: Headers;
  readonly signal: FetchAbortSignalLike | null;
  readonly redirect: 'follow' | 'error' | 'manual';
  readonly mode: 'cors' | 'no-cors' | 'same-origin' | 'navigate';
  readonly credentials: 'omit' | 'same-origin' | 'include';
  readonly cache: string;
  readonly referrer: string;

  constructor(input: string | URL | Request, init: RequestInit = {}) {
    const baseRequest = input instanceof Request ? input : null;
    const rawMethod = init.method ?? baseRequest?.method ?? 'GET';
    const upper = rawMethod.toUpperCase();
    const method = STANDARD_METHODS.has(upper) ? upper : rawMethod;

    const hasBodyInit = init.body !== undefined && init.body !== null;
    if ((method === 'GET' || method === 'HEAD') && hasBodyInit) {
      throw new TypeError(`Request with ${method} method cannot have body.`);
    }

    const bodyBytes =
      init.body !== undefined
        ? normalizeBody(init.body)
        : baseRequest?._bodyBytes
          ? baseRequest._bodyBytes.slice()
          : null;

    super(bodyBytes);

    this.url = baseRequest ? baseRequest.url : String(input);
    this.method = method;
    this.headers = new Headers(init.headers ?? baseRequest?.headers);
    if (typeof init.body === 'string' && !this.headers.has('content-type')) {
      this.headers.set('content-type', 'text/plain;charset=UTF-8');
    }
    this.signal = init.signal !== undefined ? init.signal : (baseRequest?.signal ?? null);
    this.redirect = init.redirect ?? baseRequest?.redirect ?? 'follow';
    this.mode = init.mode ?? baseRequest?.mode ?? 'cors';
    this.credentials = init.credentials ?? baseRequest?.credentials ?? 'same-origin';
    this.cache = init.cache ?? baseRequest?.cache ?? 'default';
    this.referrer = init.referrer ?? baseRequest?.referrer ?? 'about:client';
  }

  clone(): Request {
    if (this._bodyUsed) {
      throw new TypeError('Cannot clone a Request whose body has already been used.');
    }
    return new Request(this.url, {
      method: this.method,
      headers: this.headers,
      body: this._bodyBytes ? this._bodyBytes.slice() : null,
      signal: this.signal,
      redirect: this.redirect,
      mode: this.mode,
      credentials: this.credentials,
      cache: this.cache,
      referrer: this.referrer,
    });
  }
}

export class Response extends BodyMixin {
  readonly status: number;
  readonly statusText: string;
  readonly headers: Headers;
  readonly url: string;
  readonly redirected: boolean;
  readonly type: 'basic' | 'cors' | 'default' | 'error' | 'opaque' | 'opaqueredirect';

  constructor(
    body?: BodyInit,
    init: ResponseInit & {
      url?: string | undefined;
      redirected?: boolean | undefined;
      type?: 'basic' | 'cors' | 'default' | 'error' | 'opaque' | 'opaqueredirect' | undefined;
    } = {},
  ) {
    const status = init.status ?? 200;
    const isErrorType = init.type === 'error';
    if (!isErrorType && (status < 200 || status > 599)) {
      throw new RangeError(`Failed to construct 'Response': status (${status}) must be in range 200..599.`);
    }
    if (NULL_BODY_STATUSES.has(status) && body !== undefined && body !== null) {
      throw new TypeError(`Response with null body status (${status}) cannot have a body.`);
    }

    const bytes = normalizeBody(body);
    super(bytes);

    this.status = status;
    this.statusText = init.statusText ?? '';
    this.headers = new Headers(init.headers);
    if (typeof body === 'string' && !this.headers.has('content-type')) {
      this.headers.set('content-type', 'text/plain;charset=UTF-8');
    }
    this.url = init.url ?? '';
    this.redirected = Boolean(init.redirected);
    this.type = init.type ?? 'default';
  }

  get ok(): boolean {
    return this.status >= 200 && this.status < 300;
  }

  clone(): Response {
    if (this._bodyUsed) {
      throw new TypeError('Cannot clone a Response whose body has already been used.');
    }
    return new Response(this._bodyBytes ? this._bodyBytes.slice() : null, {
      status: this.status,
      statusText: this.statusText,
      headers: this.headers,
      url: this.url,
      redirected: this.redirected,
      type: this.type,
    });
  }

  static json(data: unknown, init: ResponseInit = {}): Response {
    const serialized = JSON.stringify(data);
    if (serialized === undefined) {
      throw new TypeError('Value is not JSON serializable.');
    }
    const headers = new Headers(init.headers);
    if (!headers.has('content-type')) {
      headers.set('content-type', 'application/json');
    }
    return new Response(serialized, { ...init, headers });
  }

  static redirect(url: string | URL, status = 302): Response {
    if (!REDIRECT_STATUSES.has(status)) {
      throw new RangeError(`Invalid redirect status: ${status}`);
    }
    const headers = new Headers({ location: String(url) });
    return new Response(null, { status, headers });
  }

  static error(): Response {
    return new Response(null, { status: 0, statusText: '', type: 'error' });
  }
}

let activeFetchTransport: FetchTransport | undefined;
let platformFetchTransport: FetchTransport | undefined;

export function setFetchTransport(transport: FetchTransport | undefined): void {
  activeFetchTransport = transport;
}

export function getFetchTransport(): FetchTransport | undefined {
  return activeFetchTransport;
}

export function registerPlatformFetchTransport(transport: FetchTransport | undefined): void {
  platformFetchTransport = transport;
}

export function getPlatformFetchTransport(): FetchTransport | undefined {
  return platformFetchTransport;
}

/** Backwards-compatible alias for {@link registerPlatformFetchTransport}. */
export function registerNativeFetchFallback(transport: FetchTransport | undefined): void {
  registerPlatformFetchTransport(transport);
}

/** Backwards-compatible alias for {@link getPlatformFetchTransport}. */
export function getNativeFetchFallback(): FetchTransport | undefined {
  return getPlatformFetchTransport();
}

interface HostFetchLikeResponse {
  readonly status: number;
  readonly statusText: string;
  readonly url: string;
  readonly redirected: boolean;
  readonly headers: {
    forEach(cb: (value: string, key: string) => void): void;
  };
  arrayBuffer(): Promise<ArrayBuffer>;
}

interface HostFetchInit {
  method: string;
  headers: Record<string, string>;
  redirect: string;
  body?: Uint8Array;
  signal?: AbortSignal;
}

type HostFetchFn = (url: string, init: HostFetchInit) => Promise<HostFetchLikeResponse>;

function resolveHostFetch(): HostFetchFn | undefined {
  const candidate = (globalThis as { fetch?: HostFetchFn }).fetch;
  if (typeof candidate !== 'function' || Object.is(candidate, fetch)) {
    return undefined;
  }
  return candidate;
}

async function runHostFetch(
  hostFetch: HostFetchFn,
  request: Request,
): Promise<FetchTransportResponse> {
  const headerEntries: Record<string, string> = {};
  for (const [k, v] of request.headers.entries()) {
    headerEntries[k] = v;
  }
  const hostInit: HostFetchInit = {
    method: request.method,
    headers: headerEntries,
    redirect: request.redirect,
  };
  if (request.body !== null) {
    hostInit.body = request.body.slice();
  }
  if (
    request.signal !== null &&
    typeof globalThis.AbortSignal === 'function' &&
    request.signal instanceof globalThis.AbortSignal
  ) {
    hostInit.signal = request.signal;
  }
  const hostRes = await hostFetch(request.url, hostInit);
  const buf = await hostRes.arrayBuffer();
  const resHeaders: Array<[string, string]> = [];
  hostRes.headers.forEach((value, key) => {
    resHeaders.push([key, value]);
  });
  return {
    status: hostRes.status,
    statusText: hostRes.statusText,
    headers: resHeaders,
    body: buf.byteLength > 0 ? new Uint8Array(buf) : null,
    url: hostRes.url,
    redirected: hostRes.redirected,
  };
}

function dispatchFetch(request: Request): Promise<FetchTransportResponse> {
  if (activeFetchTransport !== undefined) {
    return activeFetchTransport.send(request);
  }
  if (platformFetchTransport !== undefined) {
    return platformFetchTransport.send(request);
  }
  const autoAndroid = resolveAutoAndroidFetchTransport();
  if (autoAndroid !== undefined) {
    return autoAndroid.send(request);
  }
  const hostFetch = resolveHostFetch();
  if (hostFetch !== undefined) {
    return runHostFetch(hostFetch, request);
  }
  return Promise.reject(
    new TypeError(
      'No FetchTransport override, platform fetch transport, or host globalThis.fetch is available.',
    ),
  );
}

export async function fetch(
  input: string | URL | Request,
  init?: RequestInit,
): Promise<Response> {
  const request = input instanceof Request && init === undefined ? input : new Request(input, init);
  const signal = request.signal;

  if (signal?.aborted) {
    throw createAbortError(signal.reason);
  }

  const runPromise = dispatchFetch(request);

  if (!signal) {
    const raw = await runPromise;
    return new Response(raw.body ?? null, {
      status: raw.status,
      statusText: raw.statusText,
      headers: raw.headers,
      url: raw.url ?? request.url,
      redirected: raw.redirected,
    });
  }

  const raw = await new Promise<FetchTransportResponse>((resolve, reject) => {
    let settled = false;
    const onAbort = (): void => {
      if (settled) return;
      settled = true;
      reject(createAbortError(signal.reason));
    };
    signal.addEventListener('abort', onAbort, { once: true });

    runPromise.then(
      (res) => {
        if (settled) return;
        settled = true;
        signal.removeEventListener('abort', onAbort);
        resolve(res);
      },
      (err) => {
        if (settled) return;
        settled = true;
        signal.removeEventListener('abort', onAbort);
        reject(err);
      },
    );
  });

  return new Response(raw.body ?? null, {
    status: raw.status,
    statusText: raw.statusText,
    headers: raw.headers,
    url: raw.url ?? request.url,
    redirected: raw.redirected,
  });
}
