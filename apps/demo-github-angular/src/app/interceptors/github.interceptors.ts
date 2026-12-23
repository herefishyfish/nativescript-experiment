import {
  HttpErrorResponse,
  HttpResponse,
  type HttpInterceptorFn,
} from '@angular/common/http';
import { inject } from '@angular/core';
import { catchError, of, tap, throwError } from 'rxjs';
import { GitHubEtagCacheService } from '../services/github-etag-cache.service';
import { GitHubRateLimitService } from '../services/github-rate-limit.service';
import { GitHubSettingsService } from '../services/github-settings.service';

function isAllowedGitHubApiUrl(reqUrlRaw: string, baseUrlRaw: string): boolean {
  try {
    const reqUrl = new URL(reqUrlRaw);
    const base = new URL(baseUrlRaw);
    if (reqUrl.origin !== base.origin) {
      return false;
    }
    const basePath = base.pathname.replace(/\/+$/, '') || '/';
    return (
      basePath === '/' ||
      reqUrl.pathname === basePath ||
      reqUrl.pathname.startsWith(`${basePath}/`)
    );
  } catch {
    return false;
  }
}

function computeAuthScope(token: string): string {
  const trimmed = token.trim();
  if (trimmed.length === 0) return 'anon';
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < trimmed.length; i++) {
    const c = trimmed.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 0x01000193);
    h2 = Math.imul(h2 ^ c, 0x85ebca6b);
  }
  return `pat:${trimmed.length}:${(h1 >>> 0).toString(16)}:${(h2 >>> 0).toString(16)}`;
}

/**
 * Attaches GitHub REST API headers and optional PAT Bearer authorization from Settings.
 */
export const githubAuthInterceptor: HttpInterceptorFn = (req, next) => {
  const settings = inject(GitHubSettingsService);
  const baseUrl = settings.apiBaseUrl();
  if (!isAllowedGitHubApiUrl(req.url, baseUrl)) {
    return next(req);
  }

  const headers: Record<string, string> = {
    Accept: 'application/vnd.github+json',
    'X-GitHub-Api-Version': '2022-11-28',
  };

  const pat = settings.token().trim();
  if (pat.length > 0) {
    headers['Authorization'] = `Bearer ${pat}`;
  }

  return next(req.clone({ setHeaders: headers }));
};

/**
 * Parses `x-ratelimit-*` headers from every GitHub HTTP response (including 304/4xx errors)
 * into reactive Angular Signals on `GitHubRateLimitService`.
 */
export const githubRateLimitInterceptor: HttpInterceptorFn = (req, next) => {
  const rateLimit = inject(GitHubRateLimitService);
  return next(req).pipe(
    tap((event) => {
      if (event instanceof HttpResponse) {
        rateLimit.recordResponse(event.status, event.headers);
      }
    }),
    catchError((err: unknown) => {
      if (err instanceof HttpErrorResponse) {
        rateLimit.recordResponse(err.status, err.headers);
      }
      return throwError(() => err);
    }),
  );
};

/**
 * Conditional ETag (`If-None-Match` / HTTP `304 Not Modified`) caching interceptor.
 *
 * - Adds `If-None-Match` on cached `GET` requests when ETag caching is enabled.
 * - Stores `ETag` + response body on `200 OK` responses.
 * - Rehydrates cached body transparently on `304 Not Modified`.
 * - Invalidates matching repo cache prefixes on `POST`/`PATCH`/`PUT`/`DELETE`.
 */
export const githubEtagCacheInterceptor: HttpInterceptorFn = (req, next) => {
  const settings = inject(GitHubSettingsService);
  const cache = inject(GitHubEtagCacheService);
  cache.syncAuthScope(computeAuthScope(settings.token()));

  if (req.method !== 'GET') {
    const repoPrefixMatch = /^(https?:\/\/[^/]+\/repos\/[^/]+\/[^/?#]+)(?:\/|\?|#|$)/.exec(
      req.url,
    );
    if (repoPrefixMatch?.[1]) {
      cache.invalidatePrefix(repoPrefixMatch[1]);
    }
    return next(req);
  }

  if (!settings.etagEnabled()) {
    return next(req);
  }

  const cacheKey = req.urlWithParams;
  const cached = cache.get(cacheKey);
  const outgoing =
    cached && !req.headers.has('If-None-Match')
      ? req.clone({ setHeaders: { 'If-None-Match': cached.etag } })
      : req;

  return next(outgoing).pipe(
    tap((event) => {
      if (event instanceof HttpResponse && event.status === 200) {
        const etag = event.headers.get('etag');
        if (etag) {
          cache.set(cacheKey, etag, event.body, event.headers);
        }
      }
    }),
    catchError((err: unknown) => {
      if (err instanceof HttpErrorResponse && err.status === 304 && cached) {
        cache.recordHit304(cacheKey, cached.etag);
        return of(
          new HttpResponse({
            body: cached.body,
            headers: err.headers.keys().length > 0 ? err.headers : cached.headers,
            status: 200,
            statusText: 'OK (304 Not Modified Cache)',
            url: err.url ?? cacheKey,
          }),
        );
      }
      return throwError(() => err);
    }),
  );
};
