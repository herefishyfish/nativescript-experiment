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
import { Observable } from 'rxjs';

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

/**
 * Zero-DOM `HttpBackend` powered by `globalThis.fetch` (never touches `XMLHttpRequest`).
 */
export class NsHttpBackend extends HttpBackend {
  override handle(req: HttpRequest<unknown>): Observable<HttpEvent<unknown>> {
    return new Observable<HttpEvent<unknown>>((observer) => {
      const fetchFn = (globalThis as { fetch?: typeof fetch }).fetch;
      if (typeof fetchFn !== 'function') {
        observer.error(
          new HttpErrorResponse({
            url: req.urlWithParams,
            status: 0,
            statusText: 'Native fetch unavailable in this runtime',
          }),
        );
        return;
      }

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

      observer.next({ type: HttpEventType.Sent });

      const AbortCtrl = (globalThis as { AbortController?: typeof AbortController }).AbortController;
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

      let cancelled = false;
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

          const url = res.url || req.urlWithParams;
          let parsed: unknown = rawText;
          if (req.responseType === 'json') {
            if (rawText.length === 0) {
              parsed = null;
            } else {
              try {
                parsed = JSON.parse(rawText);
              } catch (parseError) {
                if (res.ok) {
                  observer.error(
                    new HttpErrorResponse({
                      error: { error: parseError, text: rawText },
                      headers: responseHeaders,
                      status: res.status,
                      statusText: res.statusText,
                      url,
                    }),
                  );
                  return;
                }
                parsed = rawText;
              }
            }
          }

          if (res.ok) {
            observer.next(
              new HttpResponse({
                body: parsed,
                headers: responseHeaders,
                status: res.status,
                statusText: res.statusText,
                url,
              }),
            );
            observer.complete();
          } else {
            observer.error(
              new HttpErrorResponse({
                error: parsed,
                headers: responseHeaders,
                status: res.status,
                statusText: res.statusText,
                url,
              }),
            );
          }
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
