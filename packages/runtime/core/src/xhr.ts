/**
 * `@nativescript/core/xhr`-compatible `XMLHttpRequest`, `FormData`, `Blob`,
 * `File`, and `FileReader` backed by `packages/runtime/core/src/http.ts` (`fetch`).
 */

import {
  request,
  type HttpContent,
  type HttpRequestOptions,
  type HttpResponse,
} from './http.js';
import { Trace } from './trace/index.js';

const XMLHttpRequestResponseType = {
  empty: '',
  text: 'text',
  json: 'json',
  blob: 'blob',
  arraybuffer: 'arraybuffer',
} as const;

const HTTP_STATUS_TEXT: Record<number, string> = {
  100: 'Continue',
  101: 'Switching Protocols',
  200: 'OK',
  201: 'Created',
  202: 'Accepted',
  203: 'Non - Authoritative Information',
  204: 'No Content',
  205: 'Reset Content',
  206: 'Partial Content',
  300: 'Multiple Choices',
  301: 'Moved Permanently',
  302: 'Found',
  303: 'See Other',
  304: 'Not Modified',
  305: 'Use Proxy',
  307: 'Temporary Redirect',
  308: 'Permanent Redirect',
  400: 'Bad Request',
  401: 'Unauthorized',
  402: 'Payment Required',
  403: 'Forbidden',
  404: 'Not Found',
  405: 'Method Not Allowed',
  406: 'Not Acceptable',
  407: 'Proxy Authentication Required',
  408: 'Request Timeout',
  409: 'Conflict',
  410: 'Gone',
  411: 'Length Required',
  412: 'Precondition Failed',
  413: 'Request Entity Too Large',
  414: 'Request - URI Too Long',
  415: 'Unsupported Media Type',
  416: 'Requested Range Not Satisfiable',
  417: 'Expectation Failed',
  500: 'Internal Server Error',
  501: 'Not Implemented',
  502: 'Bad Gateway',
  503: 'Service Unavailable',
  504: 'Gateway Timeout',
  505: 'HTTP Version Not Supported',
};

const XHR_SUPPORTED_EVENTS = new Set([
  'abort',
  'error',
  'load',
  'loadend',
  'loadstart',
  'progress',
  'readystatechange',
]);

type XhrEventHandler = (...args: unknown[]) => void;

export interface XhrLikeResponse {
  statusCode: number;
  headers?: Record<string, string | string[]> | undefined;
  content?:
    | Partial<HttpContent>
    | {
        raw?: unknown;
        toString: () => string;
        toJSON?: () => unknown;
        toArrayBuffer?: () => ArrayBuffer;
      }
    | undefined;
}

export class NSFormData {
  private readonly _entries: Array<[string, unknown]> = [];

  public append(name: string, value: unknown): void {
    this._entries.push([String(name), value]);
  }

  public delete(name: string): void {
    const key = String(name);
    for (let i = this._entries.length - 1; i >= 0; i--) {
      if (this._entries[i]![0] === key) {
        this._entries.splice(i, 1);
      }
    }
  }

  public get(name: string): unknown {
    const key = String(name);
    const found = this._entries.find(([k]) => k === key);
    return found ? found[1] : null;
  }

  public getAll(name: string): unknown[] {
    const key = String(name);
    return this._entries.filter(([k]) => k === key).map(([, v]) => v);
  }

  public has(name: string): boolean {
    const key = String(name);
    return this._entries.some(([k]) => k === key);
  }

  public set(name: string, value: unknown): void {
    this.delete(name);
    this.append(name, value);
  }

  public forEach(callback: (value: unknown, key: string, parent: NSFormData) => void): void {
    for (const [k, v] of this._entries) {
      callback(v, k, this);
    }
  }

  public entries(): IterableIterator<[string, unknown]> {
    return this._entries[Symbol.iterator]();
  }

  public toString(): string {
    return this._entries
      .map(([name, value]) => `${encodeURIComponent(name)}=${encodeURIComponent(String(value))}`)
      .join('&');
  }
}

class BlobInternalAccessor {
  public static getBuffer(blob: NSBlob): Uint8Array {
    return blob._getBuffer();
  }
}

export class NSBlob {
  public static readonly InternalAccessor = BlobInternalAccessor;

  private readonly _buffer: Uint8Array;
  private readonly _size: number;
  private readonly _type: string;

  public readonly [Symbol.toStringTag]: string = 'Blob';

  public get size(): number {
    return this._size;
  }

  public get type(): string {
    return this._type;
  }

  constructor(
    chunks: Array<ArrayBuffer | ArrayBufferView | NSBlob | string> = [],
    opts: { type?: string } = {},
  ) {
    const dataChunks: Uint8Array[] = [];
    const encoder = new TextEncoder();
    for (const chunk of chunks) {
      if (chunk instanceof NSBlob) {
        dataChunks.push(chunk._buffer);
      } else if (typeof chunk === 'string') {
        dataChunks.push(encoder.encode(chunk));
      } else if (chunk instanceof ArrayBuffer) {
        dataChunks.push(new Uint8Array(chunk.slice(0)));
      } else if (ArrayBuffer.isView(chunk)) {
        dataChunks.push(
          new Uint8Array(chunk.buffer.slice(chunk.byteOffset, chunk.byteOffset + chunk.byteLength)),
        );
      } else {
        dataChunks.push(encoder.encode(String(chunk)));
      }
    }

    const totalSize = dataChunks.reduce((acc, c) => acc + c.byteLength, 0);
    const merged = new Uint8Array(totalSize);
    let offset = 0;
    for (const c of dataChunks) {
      merged.set(c, offset);
      offset += c.byteLength;
    }

    this._buffer = merged;
    this._size = merged.byteLength;

    const rawType = opts.type ?? '';
    this._type = /[^\u0020-\u007E]/.test(rawType) ? '' : rawType.toLowerCase();
  }

  /** @internal */
  public _getBuffer(): Uint8Array {
    return this._buffer;
  }

  public arrayBuffer(): Promise<ArrayBuffer> {
    const copy = new Uint8Array(this._buffer.byteLength);
    copy.set(this._buffer);
    return Promise.resolve(copy.buffer);
  }

  public text(): Promise<string> {
    return Promise.resolve(new TextDecoder().decode(this._buffer));
  }

  public slice(start?: number, end?: number, type?: string): NSBlob {
    const sliced = this._buffer.slice(start ?? 0, end ?? this._buffer.length);
    return new NSBlob([sliced], type !== undefined ? { type } : {});
  }

  public toString(): string {
    return '[object Blob]';
  }
}

export class NSFile extends NSBlob {
  private readonly _name: string;
  private readonly _lastModified: number;

  public override readonly [Symbol.toStringTag]: string = 'File';

  public get name(): string {
    return this._name;
  }

  public get lastModified(): number {
    return this._lastModified;
  }

  constructor(
    chunks: Array<ArrayBuffer | ArrayBufferView | NSBlob | string>,
    name: string,
    opts: { type?: string; lastModified?: number } = {},
  ) {
    super(chunks, opts);
    this._name = name.replace(/\//g, ':');
    this._lastModified = opts.lastModified ? new Date(opts.lastModified).valueOf() : Date.now();
  }

  public override toString(): string {
    return '[object File]';
  }
}

export class NSFileReader {
  public static readonly EMPTY = 0;
  public static readonly LOADING = 1;
  public static readonly DONE = 2;

  public readonly EMPTY = 0;
  public readonly LOADING = 1;
  public readonly DONE = 2;

  public onabort: XhrEventHandler | null = null;
  public onerror: XhrEventHandler | null = null;
  public onload: XhrEventHandler | null = null;
  public onloadend: XhrEventHandler | null = null;
  public onloadstart: XhrEventHandler | null = null;
  public onprogress: XhrEventHandler | null = null;

  private _readyState = 0;
  private _result: string | ArrayBuffer | null = null;
  private readonly _listeners = new Map<string, XhrEventHandler[]>();

  public readonly [Symbol.toStringTag] = 'FileReader';

  public get readyState(): number {
    return this._readyState;
  }

  public get result(): string | ArrayBuffer | null {
    return this._result;
  }

  private _emit(eventName: string, ...args: unknown[]): void {
    const prop = (this as unknown as Record<string, unknown>)[`on${eventName}`];
    if (typeof prop === 'function') {
      (prop as XhrEventHandler)(...args);
    }
    const handlers = this._listeners.get(eventName);
    if (handlers) {
      for (const handler of [...handlers]) {
        handler(...args);
      }
    }
  }

  public addEventListener(eventName: string, handler: XhrEventHandler): void {
    if (!['abort', 'error', 'load', 'loadend', 'loadstart', 'progress'].includes(eventName)) {
      throw new Error(`Event not supported: ${eventName}`);
    }
    const handlers = this._listeners.get(eventName) ?? [];
    handlers.push(handler);
    this._listeners.set(eventName, handlers);
  }

  public removeEventListener(eventName: string, toDetach: XhrEventHandler): void {
    const handlers = this._listeners.get(eventName);
    if (!handlers) {
      return;
    }
    this._listeners.set(
      eventName,
      handlers.filter((h) => h !== toDetach),
    );
  }

  private _readBlob(blob: unknown, kind: string, transform: (bytes: Uint8Array, mime: string) => string | ArrayBuffer): void {
    const isBlobLike =
      blob instanceof NSBlob ||
      (typeof globalThis.Blob === 'function' && blob instanceof globalThis.Blob);
    if (!isBlobLike) {
      throw new TypeError(
        `Failed to execute '${kind}' on 'FileReader': parameter 1 is not of type 'Blob'.`,
      );
    }

    this._readyState = this.LOADING;
    this._result = '';

    const getBytes = async (): Promise<Uint8Array> => {
      if (blob instanceof NSBlob) {
        return NSBlob.InternalAccessor.getBuffer(blob);
      }
      const ab = await (blob as Blob).arrayBuffer();
      return new Uint8Array(ab);
    };

    const mime = (blob as { type?: string }).type ?? '';
    void getBytes().then(
      (bytes) => {
        this._result = transform(bytes, mime);
        this._readyState = this.DONE;
        this._emit('load');
        this._emit('loadend');
      },
      (err) => {
        this._readyState = this.DONE;
        this._emit('error', err);
        this._emit('loadend');
      },
    );
  }

  public readAsDataURL(blob: NSBlob | Blob): void {
    this._readBlob(blob, 'readAsDataURL', (bytes, mime) => {
      const b64 =
        typeof Buffer !== 'undefined'
          ? Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength).toString('base64')
          : globalThis.btoa(String.fromCharCode(...bytes));
      return `data:${mime};base64,${b64}`;
    });
  }

  public readAsText(blob: NSBlob | Blob): void {
    this._readBlob(blob, 'readAsText', (bytes) => new TextDecoder().decode(bytes));
  }

  public readAsArrayBuffer(blob: NSBlob | Blob): void {
    this._readBlob(blob, 'readAsArrayBuffer', (bytes) => {
      const copy = new Uint8Array(bytes.byteLength);
      copy.set(bytes);
      return copy.buffer;
    });
  }

  public abort(): void {
    this._readyState = this.DONE;
    this._emit('abort');
    this._emit('loadend');
  }

  public toString(): string {
    return '[object FileReader]';
  }
}

export class XMLHttpRequest {
  public static readonly UNSENT = 0;
  public static readonly OPENED = 1;
  public static readonly HEADERS_RECEIVED = 2;
  public static readonly LOADING = 3;
  public static readonly DONE = 4;

  public readonly UNSENT = 0;
  public readonly OPENED = 1;
  public readonly HEADERS_RECEIVED = 2;
  public readonly LOADING = 3;
  public readonly DONE = 4;

  public onreadystatechange: XhrEventHandler | null = null;
  public onabort: XhrEventHandler | null = null;
  public onerror: XhrEventHandler | null = null;
  public onload: XhrEventHandler | null = null;
  public onloadend: XhrEventHandler | null = null;
  public onloadstart: XhrEventHandler | null = null;
  public onprogress: XhrEventHandler | null = null;

  private _options: HttpRequestOptions | null = null;
  private _readyState: number = this.UNSENT;
  private _status = 0;
  private _response: unknown = '';
  private _responseTextReader: (() => string) | null = null;
  private _headers: Record<string, string | string[]> | null = null;
  /** @internal */
  public _errorFlag = false;
  private _sendFlag = false;
  private _responseType = '';
  private _overrideMimeType = '';
  private _requestSeq = 0;
  private readonly _listeners = new Map<string, XhrEventHandler[]>();

  public get upload(): this {
    return this;
  }

  public get readyState(): number {
    return this._readyState;
  }

  public get responseType(): string {
    return this._responseType;
  }

  public set responseType(value: string) {
    if (
      value === XMLHttpRequestResponseType.empty ||
      value === XMLHttpRequestResponseType.text ||
      value === XMLHttpRequestResponseType.json ||
      value === XMLHttpRequestResponseType.blob ||
      value === XMLHttpRequestResponseType.arraybuffer
    ) {
      this._responseType = value;
    } else {
      throw new Error(`Response type of '${value}' not supported.`);
    }
  }

  public get responseText(): string {
    if (
      this._responseType !== XMLHttpRequestResponseType.empty &&
      this._responseType !== XMLHttpRequestResponseType.text
    ) {
      throw new Error(
        "Failed to read the 'responseText' property from 'XMLHttpRequest': " +
          "The value is only accessible if the object's 'responseType' is '' or 'text' " +
          `(was '${this._responseType}').`,
      );
    }

    if (typeof this._responseTextReader === 'function') {
      return this._responseTextReader();
    }

    return '';
  }

  public get response(): unknown {
    if (
      this._responseType === XMLHttpRequestResponseType.empty ||
      this._responseType === XMLHttpRequestResponseType.text
    ) {
      if (this._readyState !== this.LOADING && this._readyState !== this.DONE) {
        return '';
      }
      return this._response;
    }
    if (this._readyState !== this.DONE) {
      return null;
    }
    return this._response;
  }

  public get status(): number {
    return this._status;
  }

  public get statusText(): string {
    if (this._readyState === this.UNSENT || this._readyState === this.OPENED || this._errorFlag) {
      return '';
    }
    return HTTP_STATUS_TEXT[this._status] ?? '';
  }

  private _emitEvent(eventName: string, ...args: unknown[]): void {
    const handlerProp = (this as unknown as Record<string, unknown>)[`on${eventName}`];
    if (typeof handlerProp === 'function') {
      (handlerProp as XhrEventHandler)(...args);
    }

    const handlers = this._listeners.get(eventName);
    if (handlers && handlers.length > 0) {
      for (const handler of [...handlers]) {
        handler(...args);
      }
    }
  }

  /** @internal */
  public _setReadyState(value: number): void {
    if (this._readyState !== value) {
      this._readyState = value;
      this._emitEvent('readystatechange');
    }

    if (this._readyState === this.DONE) {
      this._emitEvent('load');
      this._emitEvent('loadend');
    }
  }

  /** @internal */
  public _setRequestError(eventName: string, error?: unknown): void {
    this._readyState = this.DONE;
    this._response = error;

    this._emitEvent('readystatechange');
    this._emitEvent(eventName, error);
    this._emitEvent('loadend');
  }

  /** @internal */
  public _loadResponse(r: HttpResponse<HttpContent> | XhrLikeResponse): void {
    this._status = r.statusCode;
    this._headers = r.headers ?? {};
    this._setReadyState(this.HEADERS_RECEIVED);
    this._setReadyState(this.LOADING);

    const content = r.content;
    const contentToString = content?.toString;
    this._responseTextReader =
      content && typeof contentToString === 'function'
        ? () => contentToString.call(content)
        : () => '';

    const contentType = this.getResponseHeader('Content-Type');
    const mimeType = (contentType && contentType.toLowerCase()) || 'text/xml';
    const finalMimeType = this._overrideMimeType || mimeType;

    if (this._responseType === XMLHttpRequestResponseType.json) {
      if (content && typeof content.toJSON === 'function') {
        this._response = content.toJSON();
      } else {
        const rawText = this._responseTextReader();
        this._response = rawText ? JSON.parse(rawText) : null;
      }
    } else if (
      this._responseType === XMLHttpRequestResponseType.text ||
      this._responseType === XMLHttpRequestResponseType.empty
    ) {
      this._response = this.responseText;
    } else if (this._responseType === XMLHttpRequestResponseType.arraybuffer) {
      if (content && typeof content.toArrayBuffer === 'function') {
        this._response = content.toArrayBuffer();
      } else {
        const bytes = new TextEncoder().encode(this._responseTextReader());
        this._response = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
      }
    } else if (this._responseType === XMLHttpRequestResponseType.blob) {
      const ab =
        content && typeof content.toArrayBuffer === 'function'
          ? content.toArrayBuffer()
          : new TextEncoder().encode(this._responseTextReader()).buffer;
      const BlobCtor = typeof globalThis.Blob === 'function' ? globalThis.Blob : NSBlob;
      this._response = new BlobCtor([ab], { type: finalMimeType });
    }

    this._emitEvent('progress');
    this._sendFlag = false;
    this._setReadyState(this.DONE);
  }

  public addEventListener(eventName: string, handler: XhrEventHandler): void {
    if (!XHR_SUPPORTED_EVENTS.has(eventName)) {
      if (Trace.isEnabled()) {
        Trace.write(
          `XHR Event not supported: ${eventName}`,
          Trace.categories.Debug,
          Trace.messageType.warn,
        );
      }
    }
    const handlers = this._listeners.get(eventName) ?? [];
    handlers.push(handler);
    this._listeners.set(eventName, handlers);
  }

  public removeEventListener(eventName: string, toDetach: XhrEventHandler): void {
    const handlers = this._listeners.get(eventName);
    if (!handlers) {
      return;
    }
    this._listeners.set(
      eventName,
      handlers.filter((h) => h !== toDetach),
    );
  }

  public open(
    method: string,
    url: string,
    _async?: boolean,
    user?: string,
    password?: string,
  ): void {
    if (typeof method === 'string' && typeof url === 'string') {
      this._requestSeq++;
      this._errorFlag = false;
      this._sendFlag = false;
      const headers: Record<string, string> = {};
      if (typeof user === 'string') {
        headers['user'] = user;
      }
      if (typeof password === 'string') {
        headers['password'] = password;
      }
      this._options = {
        url,
        method: method.toUpperCase(),
        headers,
      };
      this._setReadyState(this.OPENED);
    }
  }

  public abort(): void {
    this._requestSeq++;
    this._response = null;
    this._responseTextReader = null;
    this._headers = null;
    this._status = 0;

    if (
      (this._readyState === this.OPENED && this._sendFlag) ||
      this._readyState === this.HEADERS_RECEIVED ||
      this._readyState === this.LOADING
    ) {
      this._errorFlag = true;
      this._sendFlag = false;
      this._setRequestError('abort');
    }

    if (this._readyState === this.DONE) {
      this._readyState = this.UNSENT;
    }
  }

  public send(data?: unknown): void {
    this._errorFlag = false;
    this._response = null;
    this._responseTextReader = null;
    this._headers = null;
    this._status = 0;

    if (this._readyState !== this.OPENED || this._sendFlag || !this._options) {
      throw new Error(
        "Failed to execute 'send' on 'XMLHttpRequest': The object's state must be OPENED.",
      );
    }

    const method = (this._options.method || 'GET').toUpperCase();
    const allowBody = method !== 'GET' && method !== 'HEAD';
    let pendingBlob: Blob | null = null;

    if (allowBody && data !== undefined && data !== null) {
      if (typeof data === 'string') {
        this._options.content = data;
      } else if (data instanceof NSFormData) {
        this._options.content = data.toString();
      } else if (typeof globalThis.FormData === 'function' && data instanceof globalThis.FormData) {
        this._options.content = data;
      } else if (data instanceof NSBlob) {
        if (data.type) {
          this.setRequestHeader('Content-Type', data.type);
        }
        this._options.content = NSBlob.InternalAccessor.getBuffer(data);
      } else if (typeof globalThis.Blob === 'function' && data instanceof globalThis.Blob) {
        if (data.type) {
          this.setRequestHeader('Content-Type', data.type);
        }
        pendingBlob = data;
      } else if (data instanceof ArrayBuffer) {
        this._options.content = data;
      } else if (ArrayBuffer.isView(data)) {
        this._options.content = new Uint8Array(
          data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength),
        );
      }
    } else {
      this._options.content = undefined;
    }

    this._sendFlag = true;
    const token = ++this._requestSeq;
    const optionsSnapshot: HttpRequestOptions = {
      ...this._options,
      headers: this._options.headers ? { ...this._options.headers } : undefined,
    };

    this._emitEvent('loadstart');

    const dispatch = async (): Promise<HttpResponse<HttpContent>> => {
      if (pendingBlob) {
        const ab = await pendingBlob.arrayBuffer();
        optionsSnapshot.content = new Uint8Array(ab);
      }
      return request(optionsSnapshot);
    };

    dispatch()
      .then((response) => {
        if (token === this._requestSeq && !this._errorFlag && this._sendFlag) {
          this._loadResponse(response);
        }
      })
      .catch((err) => {
        if (token === this._requestSeq && !this._errorFlag && this._sendFlag) {
          this._errorFlag = true;
          this._sendFlag = false;
          this._setRequestError('error', err);
        }
      });
  }

  public setRequestHeader(header: string, value: string): void {
    if (this._readyState !== this.OPENED || this._sendFlag || !this._options) {
      throw new Error(
        "Failed to execute 'setRequestHeader' on 'XMLHttpRequest': The object's state must be OPENED.",
      );
    }

    if (typeof header === 'string' && typeof value === 'string') {
      if (!this._options.headers) {
        this._options.headers = {};
      }
      this._options.headers[header] = value;
    }
  }

  public getAllResponseHeaders(): string {
    if (this._readyState < this.HEADERS_RECEIVED || this._errorFlag || !this._headers) {
      return '';
    }

    const lines: string[] = [];
    for (const [key, val] of Object.entries(this._headers)) {
      const formatted = Array.isArray(val) ? val.join(', ') : String(val);
      lines.push(`${key}: ${formatted}`);
    }
    return lines.join('\r\n');
  }

  public getResponseHeader(header: string): string | null {
    if (
      typeof header === 'string' &&
      this._readyState > this.OPENED &&
      this._headers &&
      !this._errorFlag
    ) {
      const target = header.toLowerCase();
      for (const [key, val] of Object.entries(this._headers)) {
        if (key.toLowerCase() === target) {
          return Array.isArray(val) ? val.join(', ') : String(val);
        }
      }
    }
    return null;
  }

  public overrideMimeType(mime: string): void {
    if (this._readyState === this.LOADING || this._readyState === this.DONE) {
      throw new Error(
        "Failed to execute 'overrideMimeType' on 'XMLHttpRequest': " +
          'MimeType cannot be overridden when the state is LOADING or DONE.',
      );
    }
    this._overrideMimeType = mime;
  }
}

export {
  NSBlob as Blob,
  NSFile as File,
  NSFileReader as FileReader,
  NSFormData as FormData,
};
