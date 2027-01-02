/**
 * Lazy zero-boilerplate auto-resolver for Android's `NsOkHttpFetchBridge`
 * (`globalThis.org.nativescript.experiment.webfetch.NsOkHttpFetchBridge`).
 *
 * Activated automatically when no explicit override or platform transport has
 * been registered and the Android OkHttp bridge is present on `globalThis`.
 */
import type { FetchTransport, FetchTransportResponse, Request } from './fetch.js';
import type {
  WebSocketData,
  WebSocketTransportCallbacks,
  WebSocketTransportConnection,
  WebSocketTransportFactory,
} from './websocket.js';

type ByteArrayLike = Uint8Array | ArrayBuffer | ArrayBufferView | ArrayLike<number>;

interface AutoFetchCallbackHandlers {
  onResponse(
    requestId: number,
    status: number,
    statusText: string,
    finalUrl: string,
    redirected: boolean,
    headersJson: string,
    body: ByteArrayLike | null | undefined,
  ): void;
  onError(requestId: number, errorMessage: string, isCancelled: boolean): void;
}

interface AutoWsCallbackHandlers {
  onOpen(wsId: number, protocol: string, extensions: string): void;
  onTextMessage(wsId: number, text: string): void;
  onBinaryMessage(wsId: number, bytes: ByteArrayLike): void;
  onClosing?(wsId: number, code: number, reason: string): void;
  onClosed(wsId: number, code: number, reason: string): void;
  onFailure(wsId: number, errorMessage: string, statusCode: number): void;
}

type FetchCallbackCtor = new (handlers: AutoFetchCallbackHandlers) => AutoFetchCallbackHandlers;
type WsCallbackCtor = new (handlers: AutoWsCallbackHandlers) => AutoWsCallbackHandlers;

interface AutoOkHttpBridge {
  fetch(
    requestId: number,
    url: string,
    method: string,
    headersJson: string | null,
    body: ByteArrayLike | null,
    redirect: string,
    callback: AutoFetchCallbackHandlers,
  ): void;
  cancelRequest(requestId: number): boolean | void;
  wsConnect(
    id: number,
    url: string,
    protocols: readonly string[] | null,
    headersJson: string | null,
    callback: AutoWsCallbackHandlers,
  ): void;
  wsSendText(id: number, text: string): boolean | void;
  wsSendBinary(id: number, bytes: ByteArrayLike): boolean | void;
  wsClose(id: number, code: number, reason: string | null): boolean | void;
}

const NULL_BODY_STATUSES = new Set([101, 204, 205, 304]);
const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308]);
const pendingFetchCallbacks = new Map<number, AutoFetchCallbackHandlers>();
const pendingWsCallbacks = new Map<number, AutoWsCallbackHandlers>();

let nextReqId = 1;
let nextWsId = 1;

let cachedBridge: AutoOkHttpBridge | undefined;
let cachedFetchTransport: FetchTransport | undefined;
let cachedWsTransport: WebSocketTransportFactory | undefined;

function isRecord(value: unknown): value is Record<string, unknown> {
  return (typeof value === 'object' && value !== null) || typeof value === 'function';
}

function isArrayLikeNumber(value: unknown): value is ArrayLike<number> {
  if (!isRecord(value)) return false;
  const len = Reflect.get(value, 'length');
  return typeof len === 'number' && Number.isFinite(len) && len >= 0;
}

function isOkHttpBridge(value: unknown): value is AutoOkHttpBridge {
  if (!isRecord(value)) return false;
  return (
    typeof Reflect.get(value, 'fetch') === 'function' &&
    typeof Reflect.get(value, 'cancelRequest') === 'function' &&
    typeof Reflect.get(value, 'wsConnect') === 'function' &&
    typeof Reflect.get(value, 'wsSendText') === 'function' &&
    typeof Reflect.get(value, 'wsSendBinary') === 'function' &&
    typeof Reflect.get(value, 'wsClose') === 'function'
  );
}

function readNested(root: unknown, segments: readonly string[]): unknown {
  let current: unknown = root;
  for (const seg of segments) {
    if (!isRecord(current)) return undefined;
    try {
      current = Reflect.get(current, seg);
    } catch {
      return undefined;
    }
  }
  return current;
}

function createAbortError(reason?: unknown): Error {
  if (reason !== undefined) {
    return reason instanceof Error ? reason : new Error(String(reason));
  }
  const err = new Error('The operation was aborted.');
  err.name = 'AbortError';
  return err;
}

function toNativeBytes(bytes: Uint8Array): ByteArrayLike {
  const arrayCreate = Reflect.get(Array, 'create');
  if (typeof arrayCreate === 'function') {
    const created: unknown = Reflect.apply(arrayCreate, Array, ['byte', bytes.byteLength]);
    if (isArrayLikeNumber(created)) {
      for (let i = 0; i < bytes.byteLength; i++) {
        const u = bytes[i] ?? 0;
        Reflect.set(created, i, u > 127 ? u - 256 : u);
      }
      return created;
    }
  }
  return bytes.slice();
}

function fromNativeBytes(raw: ByteArrayLike | null | undefined): Uint8Array | null {
  if (raw === null || raw === undefined) return null;
  if (raw instanceof Uint8Array) return raw.slice();
  if (raw instanceof ArrayBuffer) return new Uint8Array(raw.slice(0));
  if (ArrayBuffer.isView(raw)) {
    return new Uint8Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength));
  }
  if (isArrayLikeNumber(raw)) {
    const out = new Uint8Array(raw.length);
    for (let i = 0; i < raw.length; i++) {
      out[i] = Number(raw[i]) & 0xff;
    }
    return out;
  }
  return null;
}

function parseHeaders(headersJson: string | null | undefined): Array<[string, string]> {
  if (!headersJson) return [];
  try {
    const parsed: unknown = JSON.parse(headersJson);
    const out: Array<[string, string]> = [];
    if (Array.isArray(parsed)) {
      for (const item of parsed) {
        if (Array.isArray(item) && item.length >= 2) {
          out.push([String(item[0]), String(item[1])]);
        }
      }
      return out;
    }
    if (isRecord(parsed)) {
      for (const [key, val] of Object.entries(parsed)) {
        if (val === undefined || val === null) continue;
        if (Array.isArray(val)) {
          for (const entry of val) out.push([key, String(entry)]);
        } else {
          out.push([key, String(val)]);
        }
      }
    }
    return out;
  } catch {
    return [];
  }
}

function resolveAutoOkHttp(): {
  bridge: AutoOkHttpBridge;
  FetchCb?: FetchCallbackCtor;
  WsCb?: WsCallbackCtor;
} | undefined {
  const ns = readNested(globalThis, ['org', 'nativescript', 'experiment', 'webfetch']);
  if (!isRecord(ns)) return undefined;
  const bridge = Reflect.get(ns, 'NsOkHttpFetchBridge');
  if (!isOkHttpBridge(bridge)) return undefined;
  const fetchCb = Reflect.get(ns, 'NsOkHttpFetchCallback');
  const wsCb = Reflect.get(ns, 'NsOkHttpWebSocketCallback');
  return {
    bridge,
    ...(typeof fetchCb === 'function' ? { FetchCb: fetchCb as FetchCallbackCtor } : {}),
    ...(typeof wsCb === 'function' ? { WsCb: wsCb as WsCallbackCtor } : {}),
  };
}

function ensureCached(): void {
  const resolved = resolveAutoOkHttp();
  if (!resolved) {
    cachedBridge = undefined;
    cachedFetchTransport = undefined;
    cachedWsTransport = undefined;
    return;
  }
  if (Object.is(cachedBridge, resolved.bridge) && cachedFetchTransport && cachedWsTransport) {
    return;
  }
  const { bridge, FetchCb, WsCb } = resolved;
  cachedBridge = bridge;

  cachedFetchTransport = {
    send(request: Request): Promise<FetchTransportResponse> {
      const signal = request.signal;
      if (signal?.aborted) {
        return Promise.reject(createAbortError(signal.reason));
      }
      const reqId = nextReqId++;
      const pairs: Array<[string, string]> = [];
      for (const entry of request.headers.entries()) {
        pairs.push([entry[0], entry[1]]);
      }
      const headersJson = pairs.length > 0 ? JSON.stringify(pairs) : null;
      const bodyPayload = request.body !== null ? toNativeBytes(request.body) : null;
      const upperMethod = request.method.toUpperCase();

      return new Promise<FetchTransportResponse>((resolve, reject) => {
        let settled = false;
        const cleanup = (): void => {
          pendingFetchCallbacks.delete(reqId);
          signal?.removeEventListener('abort', onAbort);
        };
        const onAbort = (): void => {
          if (settled) return;
          settled = true;
          cleanup();
          try {
            bridge.cancelRequest(reqId);
          } catch {
            // Best-effort cancellation.
          }
          reject(createAbortError(signal?.reason));
        };
        const handlers: AutoFetchCallbackHandlers = {
          onResponse(_id, status, statusText, finalUrl, redirected, resHeadersJson, rawBody): void {
            if (settled) return;
            settled = true;
            cleanup();
            const statusCode = Number(status);
            if (request.redirect === 'error' && REDIRECT_STATUSES.has(statusCode)) {
              reject(new TypeError(`Redirect mode is 'error' (HTTP ${statusCode})`));
              return;
            }
            const body =
              upperMethod === 'HEAD' || NULL_BODY_STATUSES.has(statusCode)
                ? null
                : fromNativeBytes(rawBody);
            resolve({
              status: statusCode,
              statusText: typeof statusText === 'string' ? statusText : '',
              headers: parseHeaders(resHeadersJson),
              body,
              url: finalUrl || request.url,
              redirected: Boolean(redirected),
            });
          },
          onError(_id, errorMessage, isCancelled): void {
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
        const nativeCb = FetchCb ? new FetchCb(handlers) : handlers;
        pendingFetchCallbacks.set(reqId, nativeCb);
        signal?.addEventListener('abort', onAbort, { once: true });
        try {
          bridge.fetch(reqId, request.url, request.method, headersJson, bodyPayload, request.redirect, nativeCb);
        } catch (err) {
          if (settled) return;
          settled = true;
          cleanup();
          reject(err instanceof Error ? err : new TypeError(String(err)));
        }
      });
    },
  };

  cachedWsTransport = (
    url: string,
    protocols: readonly string[],
    callbacks: WebSocketTransportCallbacks,
  ): WebSocketTransportConnection => {
    const wsId = nextWsId++;
    let closed = false;
    const finalize = (code: number, reason: string, wasClean: boolean): void => {
      if (closed) return;
      closed = true;
      pendingWsCallbacks.delete(wsId);
      callbacks.onClose(code, reason, wasClean);
    };
    const handlers: AutoWsCallbackHandlers = {
      onOpen(_id, protocol, extensions): void {
        if (!closed) callbacks.onOpen(protocol || '', extensions || '');
      },
      onTextMessage(_id, text): void {
        if (!closed) callbacks.onMessage(String(text));
      },
      onBinaryMessage(_id, bytes): void {
        if (!closed) callbacks.onMessage(fromNativeBytes(bytes) ?? new Uint8Array(0));
      },
      onClosing(): void {
        // Wait for onClosed.
      },
      onClosed(_id, code, reason): void {
        finalize(Number(code), reason || '', true);
      },
      onFailure(_id, errorMessage): void {
        if (closed) return;
        callbacks.onError(new Error(errorMessage || 'OkHttp WebSocket failure.'));
        finalize(1006, errorMessage || '', false);
      },
    };
    const nativeCb = WsCb ? new WsCb(handlers) : handlers;
    pendingWsCallbacks.set(wsId, nativeCb);
    try {
      bridge.wsConnect(wsId, url, protocols.length > 0 ? Array.from(protocols) : null, null, nativeCb);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      callbacks.onError(err instanceof Error ? err : new Error(msg));
      finalize(1006, msg, false);
    }
    return {
      send(data: WebSocketData): void {
        if (closed) return;
        if (typeof data === 'string') {
          bridge.wsSendText(wsId, data);
          return;
        }
        const bytes =
          data instanceof Uint8Array
            ? data.slice()
            : data instanceof ArrayBuffer
              ? new Uint8Array(data.slice(0))
              : new Uint8Array(data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength));
        bridge.wsSendBinary(wsId, toNativeBytes(bytes));
      },
      close(code?: number, reason?: string): void {
        if (!closed) bridge.wsClose(wsId, code ?? 1000, reason ?? null);
      },
    };
  };
}

export function resolveAutoAndroidFetchTransport(): FetchTransport | undefined {
  ensureCached();
  return cachedFetchTransport;
}

export function resolveAutoAndroidWebSocketTransport(): WebSocketTransportFactory | undefined {
  ensureCached();
  return cachedWsTransport;
}
