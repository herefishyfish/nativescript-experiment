import { Injectable, signal } from '@angular/core';
import {
  ImageCacheIt,
  formatCacheBytes,
  type ImageCacheStats,
} from '@ns-experiment/image-cache';

@Injectable({ providedIn: 'root' })
export class ImagePrefetchService {
  private autoMmEnabled = false;
  readonly prefetchedCount = signal(0);
  readonly cacheStatsSummary = signal('ImageCacheIt ready (auto memory management)');

  init(): void {
    if (this.autoMmEnabled) return;
    this.autoMmEnabled = true;
    try {
      if (ImageCacheIt.isAvailable()) {
        ImageCacheIt.enableAutoMM();
      }
    } catch {
      // Safe fallback in headless Node/Vitest environments
    }
    this.refreshStats();
  }

  prefetchAvatars(urls: readonly string[], sizeDp = 56): void {
    const unique = [...new Set(urls.filter((u) => typeof u === 'string' && u.startsWith('http')))];
    if (unique.length === 0) return;
    this.prefetchedCount.update((n) => n + unique.length);
    try {
      if (ImageCacheIt.isAvailable()) {
        ImageCacheIt.prefetch(unique, { width: sizeDp, height: sizeDp });
      }
    } catch {
      // Ignore in headless test environment
    }
    this.refreshStats();
  }

  async refreshStats(): Promise<ImageCacheStats | null> {
    try {
      if (ImageCacheIt.isAvailable()) {
        const stats = await ImageCacheIt.getStats();
        this.cacheStatsSummary.set(
          `Glide disk: ${formatCacheBytes(stats.diskBytes)} · ${stats.diskFiles} files · ${this.prefetchedCount()} prefetched`,
        );
        return stats;
      }
    } catch {
      // Headless fallback
    }
    this.cacheStatsSummary.set(
      `ImageCacheIt (headless): ${this.prefetchedCount()} avatars queued`,
    );
    return null;
  }

  async clearCache(): Promise<void> {
    try {
      if (ImageCacheIt.isAvailable()) {
        await ImageCacheIt.clear();
      }
    } catch {
      // Ignore in headless environment
    }
    this.prefetchedCount.set(0);
    await this.refreshStats();
  }
}
