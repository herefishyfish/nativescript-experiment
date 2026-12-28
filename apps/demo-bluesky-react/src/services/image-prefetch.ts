import { ImageCacheIt } from '@ns-experiment/image-cache';
import type { BskyPost } from '../models/bluesky.js';

/**
 * Pre-warms Glide's persistent disk + memory cache for upcoming post avatars
 * and embedded thumbnails so rows pop in immediately while scrolling.
 */
export function prefetchPostImages(posts: readonly BskyPost[], limit = 32): void {
  if (!ImageCacheIt.isAvailable() || posts.length === 0) return;

  const avatarUrls: string[] = [];
  const mediaUrls: string[] = [];
  const count = Math.min(posts.length, limit);

  for (let i = 0; i < count; i++) {
    const post = posts[i]!;
    if (post.author.avatar) avatarUrls.push(post.author.avatar);
    const quoteAvatar = post.embed?.quote?.author.avatar;
    if (quoteAvatar) avatarUrls.push(quoteAvatar);
    const images = post.embed?.images;
    if (images && images.length > 0) {
      for (let j = 0; j < Math.min(images.length, 4); j++) {
        const img = images[j];
        if (img?.thumb) mediaUrls.push(img.thumb);
      }
    }
    const videoThumb = post.embed?.video?.thumbnail;
    if (videoThumb) {
      mediaUrls.push(videoThumb);
    }
    const extThumb = post.embed?.external?.thumb;
    if (extThumb) {
      mediaUrls.push(extThumb);
    }
  }

  if (avatarUrls.length > 0) {
    ImageCacheIt.prefetch(avatarUrls, { width: 42, height: 42 });
  }
  if (mediaUrls.length > 0) {
    ImageCacheIt.prefetch(mediaUrls, { width: 320, height: 220 });
  }
}
