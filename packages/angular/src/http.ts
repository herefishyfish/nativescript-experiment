import {
  HttpBackend,
  HttpErrorResponse,
  HttpEventType,
  HttpHeaders,
  HttpParams,
  HttpResponse,
  provideHttpClient,
  type HttpEvent,
  type HttpFeature,
  type HttpFeatureKind,
  type HttpRequest,
} from '@angular/common/http';
import {
  makeEnvironmentProviders,
  type EnvironmentProviders,
} from '@angular/core';
import { Http } from '@ns-experiment/core';
import { Observable, type Subscriber } from 'rxjs';

const DEFAULT_NATIVE_HTTP_TIMEOUT_MS = 15000;
const pendingNativeCallbacks = new Set<unknown>();

interface NsAndroidHttpDirectCallbackCtor {
  new (impl: {
    onResponse(
      statusCode: number,
      headersJson: string | null,
      bodyBuf: unknown,
      bodyUtf8: string | null,
      error: string | null,
    ): void;
  }): unknown;
}

interface NsAndroidHttpHelperLike {
  requestDirect?: (
    method: string,
    urlString: string,
    headersJson: string | null,
    bodyBuf: Uint8Array | null,
    bodyLen: number,
    timeoutMs: number,
    followRedirects: boolean,
    decodeUtf8: boolean,
    callback: unknown,
  ) => void;
}

function encodeUtf8(str: string): Uint8Array {
  if (typeof globalThis.TextEncoder === 'function') {
    return new globalThis.TextEncoder().encode(str);
  }
  const out: number[] = [];
  for (let i = 0; i < str.length; i++) {
    let code = str.charCodeAt(i);
    if (code >= 0xd800 && code <= 0xdbff && i + 1 < str.length) {
      const next = str.charCodeAt(i + 1);
      if (next >= 0xdc00 && next <= 0xdfff) {
        code = ((code - 0xd800) << 10) + (next - 0xdc00) + 0x10000;
        i++;
      }
    }
    if (code < 0x80) {
      out.push(code);
    } else if (code < 0x800) {
      out.push(0xc0 | (code >> 6), 0x80 | (code & 0x3f));
    } else if (code < 0x10000) {
      out.push(0xe0 | (code >> 12), 0x80 | ((code >> 6) & 0x3f), 0x80 | (code & 0x3f));
    } else {
      out.push(
        0xf0 | (code >> 18),
        0x80 | ((code >> 12) & 0x3f),
        0x80 | ((code >> 6) & 0x3f),
        0x80 | (code & 0x3f),
      );
    }
  }
  return new Uint8Array(out);
}

function serializeRequestBody(req: HttpRequest<unknown>): RequestInit['body'] | undefined {
  if (
    req.method === 'GET' ||
    req.method === 'HEAD' ||
    req.body === null ||
    req.body === undefined
  ) {
    return undefined;
  }
  const { body } = req;
  if (typeof body === 'string') {
    return body;
  }
  if (
    body instanceof HttpParams ||
    (typeof URLSearchParams !== 'undefined' && body instanceof URLSearchParams)
  ) {
    return body.toString();
  }
  if (
    (typeof FormData !== 'undefined' && body instanceof FormData) ||
    (typeof Blob !== 'undefined' && body instanceof Blob) ||
    body instanceof ArrayBuffer ||
    ArrayBuffer.isView(body)
  ) {
    return body as RequestInit['body'];
  }
  return JSON.stringify(body);
}

function toDirectBodyBytes(body: RequestInit['body'] | undefined): Uint8Array | null {
  if (body === undefined || body === null) return null;
  let bytes: Uint8Array;
  if (typeof body === 'string') {
    bytes = encodeUtf8(body);
  } else if (body instanceof Uint8Array) {
    bytes = body;
  } else if (body instanceof ArrayBuffer) {
    bytes = new Uint8Array(body);
  } else if (ArrayBuffer.isView(body)) {
    bytes = new Uint8Array(body.buffer, body.byteOffset, body.byteLength);
  } else {
    bytes = encodeUtf8(String(body));
  }
  if (bytes.byteLength === 0) return null;
  return bytes.byteOffset === 0 && bytes.byteLength === bytes.buffer.byteLength
    ? bytes
    : bytes.slice();
}

function toHttpHeaders(raw: Record<string, unknown> | undefined | null): HttpHeaders {
  if (!raw || typeof raw !== 'object') {
    return new HttpHeaders();
  }
  const headerMap: Record<string, string | string[]> = {};
  for (const [k, v] of Object.entries(raw)) {
    if (Array.isArray(v)) {
      headerMap[k] = v.map((item) => String(item));
    } else if (v !== undefined && v !== null) {
      headerMap[k] = String(v);
    }
  }
  return new HttpHeaders(headerMap);
}

function emitParsedResponse(
  observer: Subscriber<HttpEvent<unknown>>,
  req: HttpRequest<unknown>,
  status: number,
  statusText: string,
  responseHeaders: HttpHeaders,
  rawText: string,
  url: string,
): void {
  const ok = status >= 200 && status < 300;
  let parsed: unknown = rawText;
  if (req.responseType === 'json') {
    if (rawText.length === 0) {
      parsed = null;
    } else {
      try {
        parsed = JSON.parse(rawText);
      } catch (parseError) {
        if (ok) {
          observer.error(
            new HttpErrorResponse({
              error: { error: parseError, text: rawText },
              headers: responseHeaders,
              status,
              statusText,
              url,
            }),
          );
          return;
        }
        parsed = rawText;
      }
    }
  }

  if (ok) {
    observer.next(
      new HttpResponse({
        body: parsed,
        headers: responseHeaders,
        status,
        statusText,
        url,
      }),
    );
    observer.complete();
  } else {
    observer.error(
      new HttpErrorResponse({
        error: parsed,
        headers: responseHeaders,
        status,
        statusText,
        url,
      }),
    );
  }
}

/**
 * Zero-DOM `HttpBackend` powered by `globalThis.fetch` when available, with
 * native Android V8 fallback via `org.nativescript.experiment.NsHttpHelper`
 * (`requestDirect` zero-copy UTF-8) and `@ns-experiment/core` `Http.request`.
 */
export class NsHttpBackend extends HttpBackend {
  override handle(req: HttpRequest<unknown>): Observable<HttpEvent<unknown>> {
    return new Observable<HttpEvent<unknown>>((observer) => {
      const headers: Record<string, string> = {};
      for (const key of req.headers.keys()) {
        const vals = req.headers.getAll(key);
        if (vals) headers[key] = vals.join(', ');
      }
      if (!req.headers.has('Accept')) {
        headers['Accept'] = 'application/json, text/plain, */*';
      }
      if (!req.headers.has('Content-Type') && req.body !== null && req.body !== undefined) {
        const detected = req.detectContentTypeHeader();
        if (detected) {
          headers['Content-Type'] = detected;
        }
      }

      const body = serializeRequestBody(req);
      let cancelled = false;

      const fetchFn = (globalThis as { fetch?: typeof fetch }).fetch;
      if (typeof fetchFn === 'function') {
        observer.next({ type: HttpEventType.Sent });

        const AbortCtrl = (globalThis as { AbortController?: typeof AbortController })
          .AbortController;
        const abortController = typeof AbortCtrl === 'function' ? new AbortCtrl() : null;

        const init: RequestInit = {
          method: req.method,
          headers,
        };
        if (body !== undefined) {
          init.body = body;
        }
        if (abortController) {
          init.signal = abortController.signal;
        }

        fetchFn(req.urlWithParams, init)
          .then(async (res) => {
            if (cancelled) return;
            const headerMap: Record<string, string> = {};
            if (typeof res.headers?.forEach === 'function') {
              res.headers.forEach((v, k) => {
                headerMap[k] = v;
              });
            }
            const responseHeaders = new HttpHeaders(headerMap);
            const rawText = typeof res.text === 'function' ? await res.text() : '';
            if (cancelled) return;

            emitParsedResponse(
              observer,
              req,
              res.status,
              res.statusText,
              responseHeaders,
              rawText,
              res.url || req.urlWithParams,
            );
          })
          .catch((err) => {
            if (cancelled) return;
            observer.error(
              new HttpErrorResponse({
                error: err,
                status: 0,
                statusText: err instanceof Error ? err.message : String(err),
                url: req.urlWithParams,
              }),
            );
          });

        return () => {
          cancelled = true;
          abortController?.abort();
        };
      }

      // Android V8 fast path: 1-call zero-copy UTF-8 NsHttpHelper.requestDirect
      const g = globalThis as Record<string, any>;
      const helper = g['org']?.nativescript?.experiment?.NsHttpHelper as
        | NsAndroidHttpHelperLike
        | undefined;
      const DirectCallbackCtor = g['org']?.nativescript?.experiment?.NsHttpDirectCallback as
        | NsAndroidHttpDirectCallbackCtor
        | undefined;

      if (
        helper &&
        typeof helper.requestDirect === 'function' &&
        typeof DirectCallbackCtor === 'function'
      ) {
        observer.next({ type: HttpEventType.Sent });

        const headersJson = Object.keys(headers).length > 0 ? JSON.stringify(headers) : null;
        const bodyBuf =
          req.method !== 'GET' && req.method !== 'HEAD' ? toDirectBodyBytes(body) : null;
        const bodyLen = bodyBuf ? bodyBuf.byteLength : 0;
        const decodeUtf8 = req.responseType === 'json' || req.responseType === 'text';

        const cb = new DirectCallbackCtor({
          onResponse(
            statusCode: number,
            resHeadersJson: string | null,
            _resBodyBuf: unknown,
            resBodyUtf8: string | null,
            error: string | null,
          ) {
            pendingNativeCallbacks.delete(cb);
            if (cancelled) return;
            if (error) {
              observer.error(
                new HttpErrorResponse({
                  error: new Error(String(error)),
                  status: 0,
                  statusText: String(error),
                  url: req.urlWithParams,
                }),
              );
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
            const responseHeaders = toHttpHeaders(parsedHeaders);
            const rawText =
              resBodyUtf8 !== null && resBodyUtf8 !== undefined ? String(resBodyUtf8) : '';
            emitParsedResponse(
              observer,
              req,
              Number(statusCode),
              '',
              responseHeaders,
              rawText,
              req.urlWithParams,
            );
          },
        });
        pendingNativeCallbacks.add(cb);

        try {
          helper.requestDirect(
            req.method,
            req.urlWithParams,
            headersJson,
            bodyBuf,
            bodyLen,
            DEFAULT_NATIVE_HTTP_TIMEOUT_MS,
            true,
            decodeUtf8,
            cb,
          );
        } catch (err) {
          pendingNativeCallbacks.delete(cb);
          if (!cancelled) {
            observer.error(
              new HttpErrorResponse({
                error: err,
                status: 0,
                statusText: err instanceof Error ? err.message : String(err),
                url: req.urlWithParams,
              }),
            );
          }
        }

        return () => {
          cancelled = true;
        };
      }

      // Secondary fallback: @ns-experiment/core Http.request (supports legacy NsHttpHelper.request)
      observer.next({ type: HttpEventType.Sent });
      Http.request({
        url: req.urlWithParams,
        method: req.method,
        headers,
        content: body as Parameters<typeof Http.request>[0]['content'],
        timeout: DEFAULT_NATIVE_HTTP_TIMEOUT_MS,
      })
        .then((res) => {
          if (cancelled) return;
          const responseHeaders = toHttpHeaders(res.headers as Record<string, unknown>);
          const rawText = res.content ? res.content.toString() : '';
          emitParsedResponse(
            observer,
            req,
            res.statusCode,
            '',
            responseHeaders,
            rawText,
            req.urlWithParams,
          );
        })
        .catch((err) => {
          if (cancelled) return;
          observer.error(
            new HttpErrorResponse({
              error: err,
              status: 0,
              statusText: err instanceof Error ? err.message : String(err),
              url: req.urlWithParams,
            }),
          );
        });

      return () => {
        cancelled = true;
      };
    });
  }
}

/**
 * Provides Angular's real `HttpClient` (`provideHttpClient`) backed by
 * `NsHttpBackend` with zero browser `XMLHttpRequest` / DOM globals.
 */
export function provideNativeScriptHttpClient(
  ...features: HttpFeature<HttpFeatureKind>[]
): EnvironmentProviders {
  return makeEnvironmentProviders([
    provideHttpClient(...features),
    { provide: HttpBackend, useFactory: () => new NsHttpBackend() },
  ]);
}
