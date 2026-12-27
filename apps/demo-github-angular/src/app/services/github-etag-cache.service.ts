import { HttpHeaders } from '@angular/common/http';
import { Injectable, computed, signal } from '@angular/core';

export interface EtagCacheEntry {
  readonly etag: string;
  readonly body: unknown;
  readonly headers: HttpHeaders;
  readonly cachedAt: number;
}

@Injectable({ providedIn: 'root' })
export class GitHubEtagCacheService {
  private readonly entries = new Map<string, EtagCacheEntry>();
  private activeAuthScope: string | null = null;

  readonly entryCount = signal(0);
  readonly cacheHits304 = signal(0);
  readonly cacheMisses = signal(0);
  readonly lastEvent = signal('No cached requests yet');

  readonly summary = computed(
    () => `ETag cache: ${this.entryCount()} entries • ${this.cacheHits304()} 304 hits`,
  );

  syncAuthScope(authScope: string): void {
    if (this.activeAuthScope !== null && this.activeAuthScope !== authScope) {
      this.clear();
    }
    this.activeAuthScope = authScope;
  }

  get(url: string): EtagCacheEntry | undefined {
    return this.entries.get(url);
  }

  set(url: string, etag: string, body: unknown, headers: HttpHeaders): void {
    this.entries.set(url, {
      etag,
      body,
      headers,
      cachedAt: Date.now(),
    });
    this.entryCount.set(this.entries.size);
    this.cacheMisses.update((n) => n + 1);
    this.lastEvent.set(`Stored ETag ${etag} for ${url}`);
  }

  recordHit304(url: string, etag: string): void {
    this.cacheHits304.update((n) => n + 1);
    this.lastEvent.set(`304 Not Modified (${etag}) served from cache for ${url}`);
  }

  invalidatePrefix(prefix: string): void {
    const normalized = prefix.replace(/\/+$/, '');
    let changed = false;
    for (const key of [...this.entries.keys()]) {
      if (
        key === normalized ||
        key.startsWith(`${normalized}/`) ||
        key.startsWith(`${normalized}?`) ||
        key.startsWith(`${normalized}#`)
      ) {
        this.entries.delete(key);
        changed = true;
      }
    }
    if (changed) {
      this.entryCount.set(this.entries.size);
      this.lastEvent.set(`Invalidated cache prefix ${normalized}`);
    }
  }

  clear(): void {
    this.entries.clear();
    this.activeAuthScope = null;
    this.entryCount.set(0);
    this.cacheHits304.set(0);
    this.cacheMisses.set(0);
    this.lastEvent.set('ETag cache cleared');
  }
}
