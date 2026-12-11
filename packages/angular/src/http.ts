import {
  HttpBackend,
  HttpErrorResponse,
  HttpEventType,
  HttpHeaders,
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

      const body =
        req.method === 'GET' || req.method === 'HEAD' || req.body === null || req.body === undefined
          ? undefined
          : typeof req.body === 'string'
            ? req.body
            : JSON.stringify(req.body);

      observer.next({ type: HttpEventType.Sent });

      const init: RequestInit = {
        method: req.method,
        headers,
      };
      if (body !== undefined) {
        init.body = body;
      }

      let cancelled = false;
      fetchFn(req.urlWithParams, init)
        .then(async (res) => {
          if (cancelled) return;
          const responseHeaders = new HttpHeaders(
            typeof res.headers?.forEach === 'function'
              ? (() => {
                  const map: Record<string, string> = {};
                  res.headers.forEach((v, k) => {
                    map[k] = v;
                  });
                  return map;
                })()
              : {},
          );
          const rawText = await res.text();
          let parsed: unknown = rawText;
          if (req.responseType === 'json' && rawText.length > 0) {
            try {
              parsed = JSON.parse(rawText);
            } catch {
              parsed = rawText;
            }
          }
          if (res.ok) {
            observer.next(
              new HttpResponse({
                body: parsed,
                headers: responseHeaders,
                status: res.status,
                statusText: res.statusText,
                url: res.url || req.urlWithParams,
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
                url: res.url || req.urlWithParams,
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
