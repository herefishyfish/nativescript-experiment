import { ImageCacheIt } from '@ns-experiment/image-cache';
import type { PodcastShow, RadioStation } from '../models/podcast.js';

let initialized = false;

export function initPodcastImageCache(): void {
  if (initialized) return;
  initialized = true;
  if (ImageCacheIt.isAvailable()) {
    ImageCacheIt.enableAutoMM();
  }
}

/**
 * Pre-warms Glide's persistent disk + memory cache for upcoming 600px podcast artwork
 * and live radio station thumbnails so carousels and lists pop in instantly on scroll.
 */
export function prefetchPodcastArtwork(
  shows: readonly PodcastShow[],
  stations: readonly RadioStation[] = [],
): void {
  if (!ImageCacheIt.isAvailable()) return;

  const coverUrls: string[] = [];
  for (const show of shows) {
    if (show.artworkUrl && show.artworkUrl.startsWith('http')) {
      coverUrls.push(show.artworkUrl);
    }
  }
  const stationUrls: string[] = [];
  for (const st of stations) {
    if (st.artworkUrl && st.artworkUrl.startsWith('http')) {
      stationUrls.push(st.artworkUrl);
    }
  }

  if (coverUrls.length > 0) {
    ImageCacheIt.prefetch(coverUrls, { width: 300, height: 300 });
  }
  if (stationUrls.length > 0) {
    ImageCacheIt.prefetch(stationUrls, { width: 120, height: 120 });
  }
}

export function getImageCacheSummary(): { available: boolean; label: string } {
  const available = ImageCacheIt.isAvailable();
  if (!available) {
    return { available: false, label: 'Headless / No Native Glide' };
  }
  return { available: true, label: 'Glide AutoMM Active (Disk + RAM LRU)' };
}

export function clearPodcastImageCache(): void {
  if (ImageCacheIt.isAvailable()) {
    ImageCacheIt.clear();
  }
}
