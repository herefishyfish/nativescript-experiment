/**
 * `@nativescript/core/http`-compatible HTTP client backed by global `fetch`.
 *
 * Supports `request`, `requestInternal`, `getString`, `getJSON` (including
 * JSONP), `getFile`, `getImage`, `getBinary`, `addHeader`, timeouts via
 * `AbortController`, `dontFollowRedirects`, and `FormData` / `ArrayBuffer` /
 * `TypedArray` bodies.
 */

import { File, knownFolders, path as fsPath } from './file-system/index.js';
import { ImageSource } from './image-source.js';

export type Headers = { [key: string]: string | string[] };

export enum HttpResponseEncoding {
  UTF8 = 0,
  GBK = 1,
}

export interface HttpRequestOptions {
  url: string;
  method?: string | undefined;
  headers?: Record<string, unknown> | undefined;
  content?: string | FormData | ArrayBuffer | ArrayBufferView | undefined;
  timeout?: number | undefined;
  dontFollowRedirects?: boolean | undefined;
}

export interface BaseHttpContent {
  raw: Uint8Array;
  requestURL: string;
  toNativeImage: () => Promise<ImageSource>;
  toNativeString: (encoding?: HttpResponseEncoding) => string;
}

export interface HttpContentHandler {
  toArrayBuffer: () => ArrayBuffer;
  toString: (encoding?: HttpResponseEncoding) => string;
  toJSON: (encoding?: HttpResponseEncoding) => unknown;
  toImage: () => Promise<ImageSource>;
  toFile: (destinationFilePath?: string) => File;
}

export interface HttpContent extends HttpContentHandler, BaseHttpContent {}

export interface HttpResponse<T = HttpContent> {
  statusCode: number;
  headers: Headers;
  content?: T | undefined;
}

export function addHeader(headers: Headers, key: string, value: string): void {
  const existing = headers[key];
  if (existing === undefined) {
    headers[key] = value;
  } else if (Array.isArray(existing)) {
    existing.push(value);
  } else {
    headers[key] = [existing, value];
  }
}

export function getFilenameFromUrl(url: string): string {
  const questionMarkPos = url.indexOf('?');
  const hashPos = url.indexOf('#');
  let endPos = url.length;
  if (questionMarkPos !== -1 && questionMarkPos < endPos) {
    endPos = questionMarkPos;
  }
  if (hashPos !== -1 && hashPos < endPos) {
    endPos = hashPos;
  }
  const cleanUrl = url.substring(0, endPos);
  const slashPos = cleanUrl.lastIndexOf('/') + 1;
  const actualFileName = cleanUrl.substring(slashPos);

  const safeName = actualFileName || 'download';
  return fsPath.join(knownFolders.documents().path, safeName);
}

export function parseJSON(source: string): unknown {
  const src = source.trim();
  const lastIndex = src.lastIndexOf(')');

  if (lastIndex === src.length - 1 && lastIndex > 0) {
    const openIndex = src.indexOf('(');
    if (openIndex !== -1 && openIndex < lastIndex) {
      return JSON.parse(src.substring(openIndex + 1, lastIndex));
    }
  }

  return JSON.parse(src);
}

function decodeBytes(bytes: Uint8Array, encoding?: HttpResponseEncoding): string {
  const label = encoding === HttpResponseEncoding.GBK ? 'gbk' : 'utf-8';
  try {
    return new TextDecoder(label).decode(bytes);
  } catch {
    return new TextDecoder('utf-8').decode(bytes);
  }
}

function findHeaderKeyCaseInsensitive(
  headers: Record<string, string> | undefined,
  name: string,
): string | undefined {
  if (!headers) {
    return undefined;
  }
  const lower = name.toLowerCase();
  for (const key of Object.keys(headers)) {
    if (key.toLowerCase() === lower) {
      return key;
    }
  }
  return undefined;
}

function serializeFormDataAsUrlEncoded(formData: FormData): string {
  const params = new URLSearchParams();
  formData.forEach((value, key) => {
    params.append(key, typeof value === 'string' ? value : value.name);
  });
  return params.toString();
}

function normalizeRequestBody(
  content: HttpRequestOptions['content'],
  headers?: Record<string, string>,
): RequestInit['body'] | undefined {
  if (content === undefined || content === null) {
    return undefined;
  }
  if (typeof content === 'string') {
    return content;
  }
  if (typeof FormData !== 'undefined' && content instanceof FormData) {
    const contentTypeKey = findHeaderKeyCaseInsensitive(headers, 'content-type');
    const contentTypeVal = contentTypeKey ? headers![contentTypeKey]!.toLowerCase() : '';
    if (contentTypeVal.includes('application/x-www-form-urlencoded')) {
      return serializeFormDataAsUrlEncoded(content);
    }
    if (
      contentTypeKey &&
      contentTypeVal.startsWith('multipart/form-data') &&
      !contentTypeVal.includes('boundary=')
    ) {
      // Allow fetch to generate the multipart boundary automatically
      delete headers![contentTypeKey];
    }
    return content;
  }
  if (content instanceof ArrayBuffer) {
    return content;
  }
  if (ArrayBuffer.isView(content)) {
    // Copy exact subarray range so padded TypedArray views only transmit their slice
    const slice = new Uint8Array(content.byteLength);
    slice.set(new Uint8Array(content.buffer, content.byteOffset, content.byteLength));
    return slice;
  }
  return String(content);
}

function buildFetchHeaders(
  input: Record<string, unknown> | undefined,
): Record<string, string> | undefined {
  if (!input) {
    return undefined;
  }
  const out: Record<string, string> = {};
  for (const [key, rawValue] of Object.entries(input)) {
    if (rawValue === undefined || rawValue === null) {
      continue;
    }
    if (Array.isArray(rawValue)) {
      out[key] = rawValue.map((v) => String(v)).join(', ');
    } else {
      out[key] = String(rawValue);
    }
  }
  return out;
}

function wrapCaseInsensitiveHeaders(target: Headers): Headers {
  const findKey = (prop: string): string | undefined => {
    if (Object.prototype.hasOwnProperty.call(target, prop)) {
      return prop;
    }
    const lower = prop.toLowerCase();
    for (const key of Object.keys(target)) {
      if (key.toLowerCase() === lower) {
        return key;
      }
    }
    return undefined;
  };

  return new Proxy(target, {
    get(obj, prop, receiver) {
      if (typeof prop === 'string') {
        const matched = findKey(prop);
        if (matched !== undefined) {
          return obj[matched];
        }
      }
      return Reflect.get(obj, prop, receiver);
    },
    has(obj, prop) {
      if (typeof prop === 'string') {
        return findKey(prop) !== undefined || prop in obj;
      }
      return Reflect.has(obj, prop);
    },
    set(obj, prop, value, receiver) {
      if (typeof prop === 'string') {
        const matched = findKey(prop);
        obj[matched ?? prop] = value as string | string[];
        return true;
      }
      return Reflect.set(obj, prop, value, receiver);
    },
    deleteProperty(obj, prop) {
      if (typeof prop === 'string') {
        const matched = findKey(prop);
        if (matched !== undefined) {
          return delete obj[matched];
        }
      }
      return Reflect.deleteProperty(obj, prop);
    },
  });
}

function collectResponseHeaders(rawHeaders: unknown): Headers {
  const result: Headers = {};
  if (!rawHeaders) {
    return wrapCaseInsensitiveHeaders(result);
  }

  const headersLike = rawHeaders as {
    forEach?: (cb: (value: string, key: string) => void) => void;
    getSetCookie?: () => string[];
  };

  if (typeof headersLike.forEach === 'function') {
    headersLike.forEach((value, key) => {
      if (key.toLowerCase() === 'set-cookie' && typeof headersLike.getSetCookie === 'function') {
        return;
      }
      addHeader(result, key, value);
    });
    if (typeof headersLike.getSetCookie === 'function') {
      for (const cookie of headersLike.getSetCookie()) {
        addHeader(result, 'set-cookie', cookie);
      }
    }
    return wrapCaseInsensitiveHeaders(result);
  }

  if (typeof rawHeaders === 'object') {
    for (const [key, val] of Object.entries(rawHeaders as Record<string, unknown>)) {
      if (Array.isArray(val)) {
        for (const item of val) {
          addHeader(result, key, String(item));
        }
      } else if (val !== undefined && val !== null) {
        addHeader(result, key, String(val));
      }
    }
  }

  return wrapCaseInsensitiveHeaders(result);
}

const defaultContentHandler: HttpContentHandler = {
  toArrayBuffer(this: BaseHttpContent): ArrayBuffer {
    const copy = new Uint8Array(this.raw.byteLength);
    copy.set(this.raw);
    return copy.buffer;
  },
  toString(this: BaseHttpContent, encoding?: HttpResponseEncoding): string {
    const str = this.toNativeString(encoding);
    if (typeof str !== 'string') {
      throw new Error('Response content may not be converted to string');
    }
    return str;
  },
  toJSON(this: BaseHttpContent, encoding?: HttpResponseEncoding): unknown {
    return parseJSON(this.toNativeString(encoding));
  },
  toImage(this: BaseHttpContent): Promise<ImageSource> {
    return this.toNativeImage();
  },
  toFile(this: BaseHttpContent, destinationFilePath?: string): File {
    const targetPath = destinationFilePath || getFilenameFromUrl(this.requestURL);
    try {
      const file = File.fromPath(targetPath);
      file.writeSync(this.raw);
      return file;
    } catch {
      throw new Error(`Cannot save file with path: ${targetPath}.`);
    }
  },
};

const pendingAndroidHttpCallbacks = new Set<unknown>();

function byteBufferToUint8Array(buf: unknown): Uint8Array {
  if (!buf) {
    return new Uint8Array(0);
  }
  if (buf instanceof Uint8Array) {
    return buf.slice();
  }
  if (buf instanceof ArrayBuffer) {
    return new Uint8Array(buf).slice();
  }
  const abFrom = (ArrayBuffer as unknown as { from?: (src: unknown) => ArrayBuffer }).from;
  if (typeof abFrom === 'function') {
    try {
      const ab = abFrom(buf);
      if (ab instanceof ArrayBuffer) {
        return new Uint8Array(ab).slice();
      }
    } catch {
      // Fall through to ByteBuffer element-copy fallback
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

function toDirectInputBytes(u8: Uint8Array | undefined): Uint8Array | null {
  if (!u8 || u8.byteLength === 0) {
    return null;
  }
  return u8.byteOffset === 0 && u8.byteLength === u8.buffer.byteLength ? u8 : u8.slice();
}

async function requestViaAndroidHelper<T extends object>(
  options: HttpRequestOptions,
  method: string,
  headers: Record<string, string> | undefined,
  contentHandler?: T,
  preferUtf8 = false,
): Promise<HttpResponse<BaseHttpContent & T>> {
  const g = globalThis as Record<string, any>;
  const helper = g.org?.nativescript?.experiment?.NsHttpHelper;
  const DirectCallbackCtor = g.org?.nativescript?.experiment?.NsHttpDirectCallback;
  const timeoutMs =
    typeof options.timeout === 'number' && options.timeout > 0 ? Math.round(options.timeout) : 15000;
  const followRedirects = !options.dontFollowRedirects;

  // Fast 1-call single-API DirectByteBuffer / direct UTF-8 path (zero per-byte JNI loops)
  if (helper && typeof helper.requestDirect === 'function' && typeof DirectCallbackCtor === 'function') {
    let u8Body: Uint8Array | undefined;
    if (method !== 'GET' && method !== 'HEAD' && options.content !== undefined && options.content !== null) {
      const normalized = normalizeRequestBody(options.content, headers);
      if (typeof normalized === 'string') {
        u8Body = new TextEncoder().encode(normalized);
      } else if (normalized instanceof Uint8Array) {
        u8Body = normalized;
      } else if (normalized instanceof ArrayBuffer) {
        u8Body = new Uint8Array(normalized);
      }
    }

    const headersJson = headers && Object.keys(headers).length > 0 ? JSON.stringify(headers) : null;
    const bodyBuf = toDirectInputBytes(u8Body);
    const bodyLen = bodyBuf ? bodyBuf.byteLength : 0;

    const result = await new Promise<{
      statusCode: number;
      headersJson: string | null;
      rawBytes: Uint8Array | null;
      bodyUtf8: string | null;
    }>((resolve, reject) => {
      const cb = new DirectCallbackCtor({
        onResponse(
          statusCode: number,
          resHeadersJson: string | null,
          resBodyBuf: unknown,
          resBodyUtf8: string | null,
          error: string | null,
        ) {
          pendingAndroidHttpCallbacks.delete(cb);
          if (error) {
            reject(new Error(String(error)));
            return;
          }
          const utf8 = resBodyUtf8 !== null && resBodyUtf8 !== undefined ? String(resBodyUtf8) : null;
          const bytes = utf8 !== null ? null : byteBufferToUint8Array(resBodyBuf);
          resolve({
            statusCode: Number(statusCode),
            headersJson: resHeadersJson ? String(resHeadersJson) : null,
            rawBytes: bytes,
            bodyUtf8: utf8,
          });
        },
      });
      pendingAndroidHttpCallbacks.add(cb);
      if (!followRedirects || preferUtf8) {
        helper.requestDirect(
          method,
          options.url,
          headersJson,
          bodyBuf,
          bodyLen,
          timeoutMs,
          followRedirects,
          preferUtf8,
          cb,
        );
      } else {
        helper.requestDirect(method, options.url, headersJson, bodyBuf, bodyLen, timeoutMs, cb);
      }
    });

    let parsedHeaders: Record<string, unknown> | undefined;
    if (result.headersJson) {
      try {
        parsedHeaders = JSON.parse(result.headersJson) as Record<string, unknown>;
      } catch {
        parsedHeaders = undefined;
      }
    }

    let cachedRawBytes: Uint8Array | null = result.rawBytes;
    const getRawBytes = (): Uint8Array => {
      if (cachedRawBytes === null) {
        cachedRawBytes =
          result.bodyUtf8 !== null ? new TextEncoder().encode(result.bodyUtf8) : new Uint8Array(0);
      }
      return cachedRawBytes;
    };

    const baseContent: BaseHttpContent = {
      get raw(): Uint8Array {
        return getRawBytes();
      },
      requestURL: options.url,
      toNativeString(encoding?: HttpResponseEncoding): string {
        if (
          result.bodyUtf8 !== null &&
          (encoding === undefined || encoding === HttpResponseEncoding.UTF8)
        ) {
          return result.bodyUtf8;
        }
        return decodeBytes(getRawBytes(), encoding);
      },
      toNativeImage(): Promise<ImageSource> {
        const image = ImageSource.fromDataSync(getRawBytes());
        if (!image) {
          return Promise.reject(new Error('Response content may not be converted to an Image'));
        }
        return Promise.resolve(image);
      },
    };

    const content = contentHandler
      ? (Object.assign(baseContent, contentHandler) as BaseHttpContent & T)
      : (baseContent as BaseHttpContent & T);

    return {
      statusCode: result.statusCode,
      headers: collectResponseHeaders(parsedHeaders),
      content,
    };
  }

  const CallbackCtor = g.org?.nativescript?.experiment?.NsHttpResponseCallback;
  if (!helper || typeof helper.request !== 'function' || typeof CallbackCtor !== 'function') {
    throw new Error('Global fetch is not available.');
  }

  let headerKeys: unknown = null;
  let headerValues: unknown = null;
  if (headers) {
    const keys = Object.keys(headers);
    if (keys.length > 0 && typeof (Array as any).create === 'function') {
      const kArr = (Array as any).create('java.lang.String', keys.length);
      const vArr = (Array as any).create('java.lang.String', keys.length);
      for (let i = 0; i < keys.length; i++) {
        kArr[i] = keys[i];
        vArr[i] = headers[keys[i]!] ?? '';
      }
      headerKeys = kArr;
      headerValues = vArr;
    }
  }

  let bodyBytes: unknown = null;
  if (method !== 'GET' && method !== 'HEAD' && options.content !== undefined && options.content !== null) {
    const normalized = normalizeRequestBody(options.content, headers);
    let u8: Uint8Array | undefined;
    if (typeof normalized === 'string') {
      u8 = new TextEncoder().encode(normalized);
    } else if (normalized instanceof Uint8Array) {
      u8 = normalized;
    } else if (normalized instanceof ArrayBuffer) {
      u8 = new Uint8Array(normalized);
    }
    if (u8 && typeof (Array as any).create === 'function') {
      const jBytes = (Array as any).create('byte', u8.length);
      for (let i = 0; i < u8.length; i++) {
        jBytes[i] = u8[i]! > 127 ? u8[i]! - 256 : u8[i]!;
      }
      bodyBytes = jBytes;
    }
  }

  const result = await new Promise<{ statusCode: number; headersJson: string | null; rawBytes: Uint8Array }>(
    (resolve, reject) => {
      const cb = new CallbackCtor({
        onResponse(statusCode: number, headersJson: string | null, jBody: any, error: string | null) {
          pendingAndroidHttpCallbacks.delete(cb);
          if (error) {
            reject(new Error(String(error)));
            return;
          }
          const len = jBody ? Number(jBody.length) : 0;
          const bytes = new Uint8Array(len);
          for (let i = 0; i < len; i++) {
            bytes[i] = Number(jBody[i]) & 0xff;
          }
          resolve({ statusCode: Number(statusCode), headersJson: headersJson ? String(headersJson) : null, rawBytes: bytes });
        },
      });
      pendingAndroidHttpCallbacks.add(cb);
      helper.request(options.url, method, headerKeys, headerValues, bodyBytes, timeoutMs, followRedirects, cb);
    },
  );

  let parsedHeaders: Record<string, unknown> | undefined;
  if (result.headersJson) {
    try {
      parsedHeaders = JSON.parse(result.headersJson) as Record<string, unknown>;
    } catch {
      parsedHeaders = undefined;
    }
  }

  const rawBytes = result.rawBytes;
  const baseContent: BaseHttpContent = {
    raw: rawBytes,
    requestURL: options.url,
    toNativeString(encoding?: HttpResponseEncoding): string {
      return decodeBytes(rawBytes, encoding);
    },
    toNativeImage(): Promise<ImageSource> {
      const image = ImageSource.fromDataSync(rawBytes);
      if (!image) {
        return Promise.reject(new Error('Response content may not be converted to an Image'));
      }
      return Promise.resolve(image);
    },
  };

  const content = contentHandler
    ? (Object.assign(baseContent, contentHandler) as BaseHttpContent & T)
    : (baseContent as BaseHttpContent & T);

  return {
    statusCode: result.statusCode,
    headers: collectResponseHeaders(parsedHeaders),
    content,
  };
}

function requestInternalWithHint<T extends object = Record<string, never>>(
  options: HttpRequestOptions,
  contentHandler: T | undefined,
  preferUtf8: boolean,
): Promise<HttpResponse<BaseHttpContent & T>> {
  return requestInternalImpl(options, contentHandler, preferUtf8);
}

export async function requestInternal<T extends object = Record<string, never>>(
  options: HttpRequestOptions,
  contentHandler?: T,
): Promise<HttpResponse<BaseHttpContent & T>> {
  return requestInternalImpl(options, contentHandler, false);
}

async function requestInternalImpl<T extends object = Record<string, never>>(
  options: HttpRequestOptions,
  contentHandler: T | undefined,
  preferUtf8: boolean,
): Promise<HttpResponse<BaseHttpContent & T>> {
  if (!options || typeof options.url !== 'string' || options.url.trim() === '') {
    throw new Error('Request URL is required.');
  }

  const method = (typeof options.method === 'string' && options.method.trim()
    ? options.method.trim()
    : 'GET'
  ).toUpperCase();
  const headers = buildFetchHeaders(options.headers);

  const fetchFn = globalThis.fetch;
  if (typeof fetchFn !== 'function') {
    return requestViaAndroidHelper(options, method, headers, contentHandler, preferUtf8);
  }

  const init: RequestInit = {
    method,
    redirect: options.dontFollowRedirects ? 'manual' : 'follow',
  };

  if (method !== 'GET' && method !== 'HEAD') {
    const body = normalizeRequestBody(options.content, headers);
    if (body !== undefined) {
      init.body = body;
    }
  }
  if (headers && Object.keys(headers).length > 0) {
    init.headers = headers;
  }

  let timeoutId: ReturnType<typeof globalThis.setTimeout> | undefined;
  let timedOut = false;

  if (typeof options.timeout === 'number' && options.timeout > 0) {
    const controller = new AbortController();
    init.signal = controller.signal;
    timeoutId = globalThis.setTimeout(() => {
      timedOut = true;
      controller.abort(new Error(`Request timed out after ${options.timeout}ms`));
    }, options.timeout);
  }

  let response: Response;
  try {
    response = await fetchFn(options.url, init);
  } catch (err) {
    if (timedOut) {
      throw new Error(`Request timed out after ${options.timeout}ms`);
    }
    throw err instanceof Error ? err : new Error(String(err));
  } finally {
    if (timeoutId !== undefined) {
      globalThis.clearTimeout(timeoutId);
    }
  }

  let rawBytes: Uint8Array;
  if (method === 'HEAD') {
    rawBytes = new Uint8Array(0);
  } else if (typeof response.arrayBuffer === 'function') {
    const buf = await response.arrayBuffer();
    rawBytes = new Uint8Array(buf);
  } else if (typeof response.text === 'function') {
    rawBytes = new TextEncoder().encode(await response.text());
  } else {
    rawBytes = new Uint8Array(0);
  }

  const baseContent: BaseHttpContent = {
    raw: rawBytes,
    requestURL: options.url,
    toNativeString(encoding?: HttpResponseEncoding): string {
      return decodeBytes(rawBytes, encoding);
    },
    toNativeImage(): Promise<ImageSource> {
      const image = ImageSource.fromDataSync(rawBytes);
      if (!image) {
        return Promise.reject(new Error('Response content may not be converted to an Image'));
      }
      return Promise.resolve(image);
    },
  };

  const content = contentHandler
    ? (Object.assign(baseContent, contentHandler) as BaseHttpContent & T)
    : (baseContent as BaseHttpContent & T);

  return {
    statusCode: response.status,
    headers: collectResponseHeaders(response.headers),
    content,
  };
}

export function request(options: HttpRequestOptions): Promise<HttpResponse<HttpContent>> {
  return requestInternal<HttpContentHandler>(options, defaultContentHandler);
}

function toRequestOptions(arg: string | HttpRequestOptions): HttpRequestOptions {
  return typeof arg === 'string' ? { url: arg, method: 'GET' } : arg;
}

export async function getString(arg: string | HttpRequestOptions): Promise<string> {
  const response = await requestInternalWithHint<HttpContentHandler>(
    toRequestOptions(arg),
    defaultContentHandler,
    true,
  );
  if (!response.content) {
    throw new Error('Response content is empty.');
  }
  return response.content.toString();
}

export async function getJSON<T = unknown>(arg: string | HttpRequestOptions): Promise<T> {
  const response = await requestInternalWithHint<HttpContentHandler>(
    toRequestOptions(arg),
    defaultContentHandler,
    true,
  );
  if (!response.content) {
    throw new Error('Response content is empty.');
  }
  return response.content.toJSON() as T;
}

export async function getImage(arg: string | HttpRequestOptions): Promise<ImageSource> {
  const response = await request(toRequestOptions(arg));
  if (!response.content) {
    throw new Error('Response content is empty.');
  }
  return response.content.toImage();
}

export async function getFile(
  arg: string | HttpRequestOptions,
  destinationFilePath?: string,
): Promise<File> {
  const response = await request(toRequestOptions(arg));
  if (!response.content) {
    throw new Error('Response content is empty.');
  }
  return response.content.toFile(destinationFilePath);
}

export async function getBinary(arg: string | HttpRequestOptions): Promise<ArrayBuffer> {
  const response = await request(toRequestOptions(arg));
  if (!response.content) {
    throw new Error('Response content is empty.');
  }
  return response.content.toArrayBuffer();
}

export const Http = {
  request,
  requestInternal,
  getString,
  getJSON,
  getImage,
  getFile,
  getBinary,
  addHeader,
  HttpResponseEncoding,
} as const;
