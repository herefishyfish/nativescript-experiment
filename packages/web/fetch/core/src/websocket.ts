/**
 * WHATWG WebSocket core implementation with platform-first transport resolution
 * and pure-JS state/validation fast paths.
 *
 * Transport resolution order:
 * 1. Explicit override (`setWebSocketTransport`) — for tests & custom transports.
 * 2. Registered native platform transport (`registerPlatformWebSocketTransport`) —
 *    preferred over host globals whenever a native platform transport is registered.
 * 3. JS/host runtime fallback (`globalThis.WebSocket`) — used when no native
 *    platform transport is registered (Web browser, Node/Vitest, headless).
 *
 * URL/subprotocol validation, readyState transitions, bufferedAmount tracking,
 * and event dispatch stay in pure JS; FFI is crossed only for socket I/O frames.
 */
import { resolveAutoAndroidWebSocketTransport } from './android-auto.js';

export type WebSocketData = string | ArrayBuffer | ArrayBufferView;

export interface WebSocketEvent {
  readonly type: string;
  readonly target: WebSocket;
}

export interface WebSocketMessageEvent extends WebSocketEvent {
  readonly data: string | ArrayBuffer | Uint8Array;
}

export interface WebSocketCloseEvent extends WebSocketEvent {
  readonly code: number;
  readonly reason: string;
  readonly wasClean: boolean;
}

export interface WebSocketTransportCallbacks {
  onOpen(protocol?: string, extensions?: string): void;
  onMessage(data: string | ArrayBuffer | Uint8Array): void;
  onError(error?: unknown): void;
  onClose(code: number, reason: string, wasClean: boolean): void;
}

export interface WebSocketTransportConnection {
  send(data: WebSocketData): void;
  close(code?: number, reason?: string): void;
}

export type WebSocketTransportFactory = (
  url: string,
  protocols: readonly string[],
  callbacks: WebSocketTransportCallbacks,
) => WebSocketTransportConnection;

let activeWsTransportFactory: WebSocketTransportFactory | undefined;
let platformWsTransportFactory: WebSocketTransportFactory | undefined;

export function setWebSocketTransport(factory: WebSocketTransportFactory | undefined): void {
  activeWsTransportFactory = factory;
}

export function getWebSocketTransport(): WebSocketTransportFactory | undefined {
  return activeWsTransportFactory;
}

export function registerPlatformWebSocketTransport(
  factory: WebSocketTransportFactory | undefined,
): void {
  platformWsTransportFactory = factory;
}

export function getPlatformWebSocketTransport(): WebSocketTransportFactory | undefined {
  return platformWsTransportFactory;
}

/** Backwards-compatible alias for {@link registerPlatformWebSocketTransport}. */
export function registerNativeWebSocketFallback(
  factory: WebSocketTransportFactory | undefined,
): void {
  registerPlatformWebSocketTransport(factory);
}

/** Backwards-compatible alias for {@link getPlatformWebSocketTransport}. */
export function getNativeWebSocketFallback(): WebSocketTransportFactory | undefined {
  return getPlatformWebSocketTransport();
}

interface HostWebSocketEventLike {
  readonly data?: unknown;
  readonly code?: number;
  readonly reason?: string;
  readonly wasClean?: boolean;
}

interface HostWebSocketInstance {
  readonly protocol?: string;
  readonly extensions?: string;
  binaryType: 'blob' | 'arraybuffer';
  onopen: ((ev: HostWebSocketEventLike) => void) | null;
  onmessage: ((ev: HostWebSocketEventLike) => void) | null;
  onerror: ((ev: HostWebSocketEventLike) => void) | null;
  onclose: ((ev: HostWebSocketEventLike) => void) | null;
  send(data: string | ArrayBuffer | ArrayBufferView): void;
  close(code?: number, reason?: string): void;
}

type HostWebSocketConstructor = new (
  url: string,
  protocols?: string | string[],
) => HostWebSocketInstance;

function resolveHostWebSocket(): HostWebSocketConstructor | undefined {
  const candidate = (globalThis as { WebSocket?: HostWebSocketConstructor }).WebSocket;
  if (typeof candidate !== 'function' || Object.is(candidate, WebSocket)) {
    return undefined;
  }
  return candidate;
}

function normalizeHostWsPayload(data: unknown): string | ArrayBuffer | Uint8Array {
  if (typeof data === 'string' || data instanceof ArrayBuffer || data instanceof Uint8Array) {
    return data;
  }
  if (ArrayBuffer.isView(data)) {
    return new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
  }
  return String(data);
}

function createHostWebSocketConnection(
  HostWs: HostWebSocketConstructor,
  url: string,
  protocols: readonly string[],
  callbacks: WebSocketTransportCallbacks,
): WebSocketTransportConnection {
  const instance = protocols.length > 0 ? new HostWs(url, Array.from(protocols)) : new HostWs(url);
  instance.binaryType = 'arraybuffer';
  instance.onopen = () => {
    callbacks.onOpen(instance.protocol ?? '', instance.extensions ?? '');
  };
  instance.onmessage = (ev) => {
    callbacks.onMessage(normalizeHostWsPayload(ev.data));
  };
  instance.onerror = (ev) => {
    callbacks.onError(ev);
  };
  instance.onclose = (ev) => {
    callbacks.onClose(
      typeof ev.code === 'number' ? ev.code : 1006,
      typeof ev.reason === 'string' ? ev.reason : '',
      Boolean(ev.wasClean),
    );
  };
  return {
    send(data: WebSocketData): void {
      instance.send(data);
    },
    close(code?: number, reason?: string): void {
      instance.close(code, reason);
    },
  };
}

type WsListener = (event: WebSocketEvent) => void;

export class WebSocket {
  static readonly CONNECTING = 0;
  static readonly OPEN = 1;
  static readonly CLOSING = 2;
  static readonly CLOSED = 3;

  readonly CONNECTING = WebSocket.CONNECTING;
  readonly OPEN = WebSocket.OPEN;
  readonly CLOSING = WebSocket.CLOSING;
  readonly CLOSED = WebSocket.CLOSED;

  readonly url: string;
  binaryType: 'blob' | 'arraybuffer' = 'arraybuffer';

  onopen: ((ev: WebSocketEvent) => void) | null = null;
  onmessage: ((ev: WebSocketMessageEvent) => void) | null = null;
  onerror: ((ev: WebSocketEvent) => void) | null = null;
  onclose: ((ev: WebSocketCloseEvent) => void) | null = null;

  private _readyState: number = WebSocket.CONNECTING;
  private _protocol = '';
  private _extensions = '';
  private _bufferedAmount = 0;
  private readonly _listeners = new Map<string, Set<WsListener>>();
  private readonly _connection: WebSocketTransportConnection;

  constructor(url: string | URL, protocols?: string | readonly string[]) {
    const urlStr = String(url);
    if (!/^wss?:\/\//i.test(urlStr)) {
      throw new SyntaxError(
        `Failed to construct 'WebSocket': The URL's scheme must be either 'ws' or 'wss'. Received "${urlStr}".`,
      );
    }

    const protoList =
      protocols === undefined
        ? []
        : typeof protocols === 'string'
          ? [protocols]
          : Array.from(protocols);

    const uniqueProtos = new Set<string>();
    for (const p of protoList) {
      if (!p || uniqueProtos.has(p)) {
        throw new SyntaxError(`Invalid or duplicate WebSocket subprotocol: "${p}"`);
      }
      uniqueProtos.add(p);
    }

    this.url = urlStr;

    const callbacks: WebSocketTransportCallbacks = {
      onOpen: (protocol = '', extensions = '') => {
        if (this._readyState !== WebSocket.CONNECTING) return;
        this._protocol = protocol;
        this._extensions = extensions;
        this._readyState = WebSocket.OPEN;
        const ev: WebSocketEvent = { type: 'open', target: this };
        this.onopen?.(ev);
        this._emit(ev);
      },
      onMessage: (data) => {
        if (this._readyState !== WebSocket.OPEN) return;
        const ev: WebSocketMessageEvent = { type: 'message', target: this, data };
        this.onmessage?.(ev);
        this._emit(ev);
      },
      onError: () => {
        const ev: WebSocketEvent = { type: 'error', target: this };
        this.onerror?.(ev);
        this._emit(ev);
      },
      onClose: (code, reason, wasClean) => {
        if (this._readyState === WebSocket.CLOSED) return;
        this._readyState = WebSocket.CLOSED;
        const ev: WebSocketCloseEvent = {
          type: 'close',
          target: this,
          code,
          reason,
          wasClean,
        };
        this.onclose?.(ev);
        this._emit(ev);
      },
    };

    if (activeWsTransportFactory !== undefined) {
      this._connection = activeWsTransportFactory(urlStr, protoList, callbacks);
    } else if (platformWsTransportFactory !== undefined) {
      this._connection = platformWsTransportFactory(urlStr, protoList, callbacks);
    } else {
      const autoAndroidWs = resolveAutoAndroidWebSocketTransport();
      if (autoAndroidWs !== undefined) {
        this._connection = autoAndroidWs(urlStr, protoList, callbacks);
      } else {
        const hostWs = resolveHostWebSocket();
        if (hostWs !== undefined) {
          this._connection = createHostWebSocketConnection(hostWs, urlStr, protoList, callbacks);
        } else {
          throw new TypeError(
            'No WebSocketTransport override, platform WebSocket transport, or host globalThis.WebSocket is available.',
          );
        }
      }
    }
  }

  get readyState(): number {
    return this._readyState;
  }

  get protocol(): string {
    return this._protocol;
  }

  get extensions(): string {
    return this._extensions;
  }

  get bufferedAmount(): number {
    return this._bufferedAmount;
  }

  addEventListener(type: string, listener: WsListener): void {
    let set = this._listeners.get(type);
    if (!set) {
      set = new Set();
      this._listeners.set(type, set);
    }
    set.add(listener);
  }

  removeEventListener(type: string, listener: WsListener): void {
    this._listeners.get(type)?.delete(listener);
  }

  send(data: WebSocketData): void {
    if (this._readyState === WebSocket.CONNECTING) {
      const err = new Error("Failed to execute 'send' on 'WebSocket': Still in CONNECTING state.");
      err.name = 'InvalidStateError';
      throw err;
    }
    if (this._readyState !== WebSocket.OPEN) {
      return;
    }
    const byteLen =
      typeof data === 'string'
        ? data.length
        : data instanceof ArrayBuffer
          ? data.byteLength
          : data.byteLength;
    this._bufferedAmount += byteLen;
    try {
      this._connection.send(data);
    } finally {
      this._bufferedAmount = Math.max(0, this._bufferedAmount - byteLen);
    }
  }

  close(code?: number, reason?: string): void {
    if (code !== undefined) {
      if (code !== 1000 && (code < 3000 || code > 4999)) {
        const err = new Error(
          `Failed to execute 'close' on 'WebSocket': The code must be either 1000, or between 3000 and 4999. ${code} is neither.`,
        );
        err.name = 'InvalidAccessError';
        throw err;
      }
    }
    if (this._readyState === WebSocket.CLOSING || this._readyState === WebSocket.CLOSED) {
      return;
    }
    this._readyState = WebSocket.CLOSING;
    this._connection.close(code, reason);
  }

  private _emit(event: WebSocketEvent): void {
    const set = this._listeners.get(event.type);
    if (!set) return;
    for (const listener of Array.from(set)) {
      listener(event);
    }
  }
}
