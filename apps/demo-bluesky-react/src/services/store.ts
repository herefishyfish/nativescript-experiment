import { ApplicationSettings } from '@ns-experiment/core';
import type { BskyPost, BskySession, ThemeMode } from '../models/bluesky.js';

const KEY_SESSION = 'bsky_react.session';
const KEY_THEME = 'bsky_react.theme';
const KEY_COMPACT = 'bsky_react.compact';
const KEY_BOOKMARKS = 'bsky_react.bookmarks';
const KEY_HIDDEN = 'bsky_react.hidden';

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = ApplicationSettings.getString(key, '');
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function writeJson(key: string, value: unknown): void {
  try {
    ApplicationSettings.setString(key, JSON.stringify(value));
  } catch {
    // Ignore storage unavailability in headless tests.
  }
}

class BlueskyStore {
  session: BskySession | null = readJson<BskySession | null>(KEY_SESSION, null);
  theme: ThemeMode = (ApplicationSettings.getString(KEY_THEME, 'dim') as ThemeMode) || 'dim';
  compactMode: boolean = ApplicationSettings.getBoolean(KEY_COMPACT, false);
  private likedOverrides = new Map<string, boolean>();
  private repostedOverrides = new Map<string, boolean>();
  private followOverrides = new Map<string, boolean>();
  private bookmarks = new Set<string>(readJson<string[]>(KEY_BOOKMARKS, []));
  private hidden = new Set<string>(readJson<string[]>(KEY_HIDDEN, []));
  private localPosts: BskyPost[] = [];

  setSession(next: BskySession | null): void {
    this.session = next;
    writeJson(KEY_SESSION, next);
  }

  setTheme(mode: ThemeMode): void {
    this.theme = mode;
    try {
      ApplicationSettings.setString(KEY_THEME, mode);
    } catch {}
  }

  setCompactMode(compact: boolean): void {
    this.compactMode = compact;
    try {
      ApplicationSettings.setBoolean(KEY_COMPACT, compact);
    } catch {}
  }

  recordLike(uri: string, liked: boolean): void {
    this.likedOverrides.set(uri, liked);
  }

  recordRepost(uri: string, reposted: boolean): void {
    this.repostedOverrides.set(uri, reposted);
  }

  toggleBookmark(uri: string): boolean {
    const next = !this.bookmarks.has(uri);
    if (next) this.bookmarks.add(uri);
    else this.bookmarks.delete(uri);
    writeJson(KEY_BOOKMARKS, Array.from(this.bookmarks));
    return next;
  }

  hidePost(uri: string): void {
    this.hidden.add(uri);
    writeJson(KEY_HIDDEN, Array.from(this.hidden));
  }

  unhidePost(uri: string): void {
    this.hidden.delete(uri);
    writeJson(KEY_HIDDEN, Array.from(this.hidden));
  }

  isHidden(uri: string): boolean {
    return this.hidden.has(uri);
  }

  recordFollow(did: string, following: boolean): void {
    this.followOverrides.set(did, following);
  }

  getFollowOverride(did: string): boolean | undefined {
    return this.followOverrides.get(did);
  }

  addLocalPost(post: BskyPost): void {
    this.localPosts = [post, ...this.localPosts];
  }

  getLocalPosts(): BskyPost[] {
    return this.localPosts;
  }

  applyOverrides(post: BskyPost): BskyPost {
    const liked = this.likedOverrides.get(post.uri);
    if (liked !== undefined) post.liked = liked;
    const reposted = this.repostedOverrides.get(post.uri);
    if (reposted !== undefined) post.reposted = reposted;
    post.bookmarked = this.bookmarks.has(post.uri);
    return post;
  }
}

export const appStore = new BlueskyStore();
