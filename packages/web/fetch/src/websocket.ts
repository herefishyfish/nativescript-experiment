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

export function setWebSocketTransport(factory: WebSocketTransportFactory | undefined): void {
  activeWsTransportFactory = factory;
}

export function getWebSocketTransport(): WebSocketTransportFactory | undefined {
  return activeWsTransportFactory;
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

    if (activeWsTransportFactory) {
      this._connection = activeWsTransportFactory(urlStr, protoList, callbacks);
    } else {
      throw new TypeError(
        'No WebSocketTransport registered. Call setWebSocketTransport() with a platform transport adapter.',
      );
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
