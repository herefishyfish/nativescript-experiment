import { useCallback, useEffect, useMemo, useRef, useState, type MutableRefObject } from 'react';
import {
  Image,
  NavBackCoordinator,
  NavigationStack,
  Scroll,
  Switch,
  Text,
  TextField,
  View,
  useNavigation,
  useNsReactHost,
  type NavBackInterceptor,
  type NavBackRegistrationOptions,
  type NavStackEntry,
  type NavigationContextValue,
  type NsReactInstance,
} from '@ns-experiment/react';
import { CelebrationFx, type CelebrationBurst } from './components/CelebrationFx.js';
import {
  SPRING_BOUNCY,
  SPRING_SNAPPY,
  animateBatch,
  animateInstance,
  useNativePulse,
} from './services/animations.js';
import {
  ImageCacheIt,
  formatCacheBytes,
  type ImageCacheStats,
} from '@ns-experiment/image-cache';
import type {
  CollectionItemActionEvent,
  CollectionItemTapEvent,
} from '@ns-experiment/widget-collection-view';
import {
  NativeCollectionView,
  type NativeCollectionViewHandle,
} from './components/NativeCollectionView.js';
import { NativeActivityIndicator } from './components/NativeWidgets.js';
import {
  ActionSheetOverlay,
  LightboxOverlay,
  SnackbarOverlay,
  VideoLightboxOverlay,
  buildRepostSheetActions,
  type SheetAction,
  type ToastState,
} from './components/Overlays.js';
import {
  buildNotifTemplates,
  buildPostTemplates,
  buildSearchTemplates,
  toActorCvItem,
  toFeedCvItem,
  toNotifCvItem,
  toPostCvItem,
  type NotifCvItem,
  type PostCvItem,
  type SearchCvItem,
} from './components/collection-templates.js';
import {
  DEFAULT_FEEDS,
  type BskyAuthor,
  type BskyFeedGenerator,
  type BskyImageEmbed,
  type BskyNotification,
  type BskyPost,
  type BskyVideoEmbed,
  type FeedTabDef,
  type ThemeMode,
} from './models/bluesky.js';
import { ComposeScreen } from './screens/ComposeScreen.js';
import { ProfileView } from './screens/ProfileView.js';
import { ThreadScreen } from './screens/ThreadScreen.js';
import {
  fetchFeed,
  fetchNotifications,
  fetchSuggestedFeeds,
  fetchTimeline,
  searchActors,
  searchPosts,
  signInWithAppPassword,
  toggleLikeRemote,
  toggleRepostRemote,
} from './services/atproto.js';
import {
  buildFallbackFeed,
  getFallbackAuthors,
  getFallbackFeeds,
  getFallbackNotifications,
} from './services/fixtures.js';
import { prefetchPostImages } from './services/image-prefetch.js';
import { appStore } from './services/store.js';
import { avatarColorForHandle, getPalette, safeInitial, type ThemePalette } from './services/theme.js';

type TabKey = 'home' | 'search' | 'alerts' | 'profile' | 'settings';
type SearchMode = 'posts' | 'people' | 'feeds';

type SearchRowItem =
  | { kind: 'post'; post: BskyPost; loadRemoteImages: boolean }
  | { kind: 'actor'; actor: BskyAuthor }
  | { kind: 'feed'; feed: BskyFeedGenerator };

type BlueskyRouteParams =
  | { readonly kind: 'tabs' }
  | { readonly kind: 'thread'; readonly post: BskyPost }
  | { readonly kind: 'profile'; readonly actor: string }
  | { readonly kind: 'compose'; readonly replyTo?: BskyPost; readonly quoteTo?: BskyPost };

const INITIAL_TABS_PARAMS: BlueskyRouteParams = { kind: 'tabs' };

const TRENDING_TOPICS = ['#nativescript', '#android', '#react', 'science', 'art', 'bsky.app'];
const THEME_MODES: readonly { mode: ThemeMode; label: string }[] = [
  { mode: 'light', label: 'Light' },
  { mode: 'dim', label: 'Dim' },
  { mode: 'dark', label: 'Dark' },
];
const BOTTOM_TABS: readonly { key: TabKey; label: string; icon: string }[] = [
  { key: 'home', label: 'Home', icon: 'res://ic_home' },
  { key: 'search', label: 'Search', icon: 'res://ic_search' },
  { key: 'alerts', label: 'Alerts', icon: 'res://ic_bell' },
  { key: 'profile', label: 'Profile', icon: 'res://ic_person' },
  { key: 'settings', label: 'Settings', icon: 'res://ic_settings' },
];

interface BlueskyTabsScreenProps {
  readonly themeMode: ThemeMode;
  readonly onChangeThemeMode: (mode: ThemeMode) => void;
  readonly compact: boolean;
  readonly onChangeCompact: (next: boolean) => void;
  readonly palette: ThemePalette;
  readonly sessionHandle: string | null;
  readonly onChangeSessionHandle: (handle: string | null) => void;
  readonly onOpenLightbox: (images: readonly BskyImageEmbed[], index: number) => void;
  readonly onOpenVideo: (video: BskyVideoEmbed, post?: BskyPost) => void;
  readonly onOpenRepostSheet: (post: BskyPost, onToggleRepost: () => void) => void;
  readonly onOpenMoreSheet: (
    post: BskyPost,
    onToggleBookmark: () => void,
    allowHide?: boolean,
  ) => void;
  readonly onShowToast: (message: string, actionText?: string, onAction?: () => void) => void;
  readonly onTriggerBurst: (kind: 'like' | 'repost') => void;
  readonly syncFeedRef: MutableRefObject<(() => void) | null>;
  readonly prependDraftsRef: MutableRefObject<(() => void) | null>;
  readonly openHashtagRef: MutableRefObject<((hashtag: string) => void) | null>;
}

function BlueskyTabsScreen({
  themeMode,
  onChangeThemeMode,
  compact,
  onChangeCompact,
  palette,
  sessionHandle,
  onChangeSessionHandle,
  onOpenLightbox,
  onOpenVideo,
  onOpenRepostSheet,
  onOpenMoreSheet,
  onShowToast,
  onTriggerBurst,
  syncFeedRef,
  prependDraftsRef,
  openHashtagRef,
}: BlueskyTabsScreenProps) {
  const host = useNsReactHost();
  const nav = useNavigation<BlueskyRouteParams>();

  const [activeTab, setActiveTab] = useState<TabKey>('home');
  const activeTabRef = useRef<TabKey>(activeTab);
  activeTabRef.current = activeTab;

  // Native Choreographer animation refs
  const logoRef = useRef<NsReactInstance | null>(null);
  const fabRef = useRef<NsReactInstance | null>(null);
  const feedListWrapRef = useRef<NsReactInstance | null>(null);
  const feedLoadingRef = useRef<NsReactInstance | null>(null);
  const feedUnderlineRefs = useRef<Record<string, NsReactInstance | null>>({});
  const tabPillRefs = useRef<Record<string, NsReactInstance | null>>({});
  const tabPaneRefs = useRef<Record<string, NsReactInstance | null>>({});
  const unreadBadgeRef = useRef<NsReactInstance | null>(null);

  // Home feed state
  const feedCvRef = useRef<NativeCollectionViewHandle<PostCvItem>>(null);
  const loadedPostsRef = useRef<BskyPost[]>([]);
  const visibleFeedRef = useRef<BskyPost[]>([]);
  const cursorRef = useRef<string | undefined>(undefined);
  const loadingMoreRef = useRef(false);
  const feedOfflineRef = useRef(false);
  const feedRequestSeqRef = useRef(0);
  const feedCacheRef = useRef(new Map<string, { posts: BskyPost[]; cursor?: string; offline: boolean }>());
  const [activeFeed, setActiveFeed] = useState<FeedTabDef>(DEFAULT_FEEDS[0]!);
  const [feedLoading, setFeedLoading] = useState(true);
  const [feedBanner, setFeedBanner] = useState<string>('');

  // Search state
  const searchCvRef = useRef<NativeCollectionViewHandle<SearchCvItem>>(null);
  const searchRowsRef = useRef<SearchRowItem[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchMode, setSearchMode] = useState<SearchMode>('posts');
  const [searchStatus, setSearchStatus] = useState('Tap a trending topic or search Bluesky');
  const [searchLoading, setSearchLoading] = useState(false);

  // Alerts state
  const notifCvRef = useRef<NativeCollectionViewHandle<NotifCvItem>>(null);
  const notifRowsRef = useRef<BskyNotification[]>([]);
  const notifLoadedRef = useRef(false);
  const [unreadCount, setUnreadCount] = useState<number>(
    () => getFallbackNotifications().filter((n) => !n.isRead).length,
  );

  // Own profile state
  const myProfileCvRef = useRef<NativeCollectionViewHandle<PostCvItem>>(null);
  const [profileTabMounted, setProfileTabMounted] = useState(false);

  // Settings sign-in form state
  const [loginService, setLoginService] = useState('https://bsky.social');
  const [loginHandle, setLoginHandle] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [signingIn, setSigningIn] = useState(false);

  // Image cache diagnostics state
  const [cacheStats, setCacheStats] = useState<ImageCacheStats | null>(null);
  const [clearingCache, setClearingCache] = useState(false);

  const refreshCacheStats = useCallback(async () => {
    const next = await ImageCacheIt.getStats();
    setCacheStats(next);
  }, []);

  useEffect(() => {
    if (activeTab === 'settings') {
      void refreshCacheStats();
    }
  }, [activeTab, refreshCacheStats]);

  // Native templates (compiled ONCE per theme/compact mode change)
  const postTemplates = useMemo(() => buildPostTemplates(palette, compact), [palette, compact]);
  const searchTemplates = useMemo(() => buildSearchTemplates(palette, compact), [palette, compact]);
  const notifTemplates = useMemo(() => buildNotifTemplates(palette), [palette]);

  // Navigation helpers backed by <NavigationStack> (AndroidX Fragments / NSA1 fallback)
  const pushThread = useCallback(
    (post: BskyPost) => {
      nav.push('thread', { kind: 'thread', post }, { transition: 'shared-axis-x' });
    },
    [nav.push],
  );

  const pushProfile = useCallback(
    (actor: string) => {
      nav.push('profile', { kind: 'profile', actor }, { transition: 'shared-axis-x' });
    },
    [nav.push],
  );

  const pushCompose = useCallback(
    (opts: { replyTo?: BskyPost; quoteTo?: BskyPost } = {}) => {
      nav.push('compose', { kind: 'compose', ...opts }, { transition: 'modal' });
    },
    [nav.push],
  );

  // Return to Home tab on hardware Back ONLY when at root depth (yields to FragmentManager when depth > 1)
  useEffect(() => {
    return nav.registerBackInterceptor(
      () => {
        if (activeTabRef.current !== 'home' && nav.controller.depth <= 1) {
          setActiveTab('home');
          return true;
        }
        return false;
      },
      {
        priority: -10,
        isActive: () => activeTabRef.current !== 'home' && nav.controller.depth <= 1,
      },
    );
  }, [nav.controller, nav.registerBackInterceptor]);

  useEffect(() => {
    nav.backCoordinator.syncHost();
  }, [activeTab, nav.backCoordinator]);

  // Feed helpers
  const toFeedItem = useCallback(
    (p: BskyPost) => toPostCvItem(p, palette, { loadRemoteImages: !feedOfflineRef.current }),
    [palette],
  );

  const syncFeedList = useCallback(() => {
    const visible = loadedPostsRef.current.filter((p) => !appStore.isHidden(p.uri));
    visibleFeedRef.current = visible;
    feedCvRef.current?.setItems(visible.map(toFeedItem));
  }, [toFeedItem]);

  useEffect(() => {
    syncFeedRef.current = syncFeedList;
    prependDraftsRef.current = () => {
      const drafts = appStore.getLocalPosts();
      const seen = new Set(loadedPostsRef.current.map((p) => p.uri));
      const fresh = drafts.filter((d) => !seen.has(d.uri));
      if (fresh.length > 0) {
        loadedPostsRef.current = [...fresh, ...loadedPostsRef.current];
        syncFeedList();
      }
    };
    return () => {
      syncFeedRef.current = null;
      prependDraftsRef.current = null;
    };
  }, [prependDraftsRef, syncFeedList, syncFeedRef]);

  const loadFeed = useCallback(
    async (feed: FeedTabDef, append: boolean, backgroundPrefetch = false) => {
      if (append && (loadingMoreRef.current || !cursorRef.current)) return;
      loadingMoreRef.current = append;
      const reqSeq = append ? feedRequestSeqRef.current : ++feedRequestSeqRef.current;

      if (!append) {
        cursorRef.current = undefined;
        const cached = feedCacheRef.current.get(feed.id);
        if (cached && cached.posts.length > 0) {
          feedOfflineRef.current = cached.offline;
          cursorRef.current = cached.cursor;
          loadedPostsRef.current = cached.posts;
          syncFeedList();
          setFeedLoading(false);
        } else {
          setFeedLoading(true);
        }
        setFeedBanner('');
      }

      const pageLimit = append ? 40 : 50;
      let fetched: BskyPost[] = [];
      let nextCursor: string | undefined;
      let offline = false;
      try {
        if (feed.requiresAuth) {
          if (appStore.session) {
            const res = await fetchTimeline(appStore.session, pageLimit, append ? cursorRef.current : undefined);
            fetched = res.posts;
            nextCursor = res.cursor;
          } else {
            const res = await fetchFeed(
              DEFAULT_FEEDS[0]!.feedUri!,
              pageLimit,
              append ? cursorRef.current : undefined,
            );
            fetched = res.posts;
            nextCursor = res.cursor;
          }
        } else if (feed.feedUri) {
          const res = await fetchFeed(feed.feedUri, pageLimit, append ? cursorRef.current : undefined);
          fetched = res.posts;
          nextCursor = res.cursor;
        }
      } catch {
        if (append) {
          loadingMoreRef.current = false;
          return;
        }
        offline = true;
        fetched = buildFallbackFeed(30);
        nextCursor = undefined;
      } finally {
        if (append) {
          loadingMoreRef.current = false;
        }
        if (reqSeq === feedRequestSeqRef.current) {
          setFeedLoading(false);
        }
      }

      // Drop stale responses if user switched feeds while request was in flight
      if (reqSeq !== feedRequestSeqRef.current) return;

      feedOfflineRef.current = offline;
      cursorRef.current = nextCursor;

      if (append) {
        const seen = new Set(loadedPostsRef.current.map((p) => p.uri));
        const unique = fetched.filter((p) => !seen.has(p.uri));
        if (unique.length > 0) {
          loadedPostsRef.current = [...loadedPostsRef.current, ...unique];
          feedCacheRef.current.set(feed.id, {
            posts: loadedPostsRef.current,
            cursor: nextCursor,
            offline,
          });
          const visNew = unique.filter((p) => !appStore.isHidden(p.uri));
          if (visNew.length > 0) {
            visibleFeedRef.current = [...visibleFeedRef.current, ...visNew];
            feedCvRef.current?.appendItems(visNew.map(toFeedItem));
            if (!offline) prefetchPostImages(visNew, 30);
          }
        }
      } else {
        const drafts = appStore.getLocalPosts();
        loadedPostsRef.current = [...drafts, ...fetched];
        feedCacheRef.current.set(feed.id, {
          posts: loadedPostsRef.current,
          cursor: nextCursor,
          offline,
        });
        syncFeedList();
        if (!offline) {
          prefetchPostImages(fetched, 35);
          // Eagerly prefetch page 2 in the background so scrolling never hits a loading stall
          if (nextCursor && !backgroundPrefetch) {
            void loadFeed(feed, true, true);
          }
        }
      }

      if (offline) {
        setFeedBanner('Offline mode — showing sample Bluesky posts');
      } else if (feed.requiresAuth && !appStore.session) {
        setFeedBanner('Sign in under Settings for your Following feed (showing Discover)');
      } else {
        setFeedBanner('');
      }
    },
    [syncFeedList, toFeedItem],
  );

  useEffect(() => {
    void loadFeed(activeFeed, false);
  }, [activeFeed, loadFeed]);

  // Animate Compose FAB pop-in whenever returning to Home tab at root depth
  useEffect(() => {
    if (!host || activeTab !== 'home' || nav.depth > 1) return;
    animateInstance(host, fabRef.current, {
      ...SPRING_BOUNCY,
      delayMs: 60,
      fill: 'both',
      from: { scaleX: 0.45, scaleY: 0.45, rotate: -45, opacity: 0 },
      to: { scaleX: 1, scaleY: 1, rotate: 0, opacity: 1 },
    });
  }, [host, activeTab, nav.depth]);

  // Animate feed tab active underline + subtle feed glide on feed switch
  useEffect(() => {
    if (!host || activeTab !== 'home') return;
    animateBatch(host, [
      {
        instance: feedUnderlineRefs.current[activeFeed.id],
        spec: {
          ...SPRING_BOUNCY,
          fill: 'forwards',
          from: { scaleX: 0.15, opacity: 0.3 },
          to: { scaleX: 1, opacity: 1 },
        },
      },
      {
        instance: feedListWrapRef.current,
        spec: {
          ...SPRING_SNAPPY,
          fill: 'forwards',
          from: { translateY: 14, opacity: 0.5 },
          to: { translateY: 0, opacity: 1 },
        },
      },
    ]);
  }, [host, activeFeed.id, activeTab]);

  // Animate bottom nav active pill spring & active tab pane entrance
  useEffect(() => {
    if (!host) return;
    animateBatch(host, [
      {
        instance: tabPillRefs.current[activeTab],
        spec: {
          ...SPRING_BOUNCY,
          fill: 'forwards',
          from: { scaleX: 0.65, scaleY: 0.78, translateY: 3 },
          to: { scaleX: 1, scaleY: 1, translateY: 0 },
        },
      },
      {
        instance: tabPaneRefs.current[activeTab],
        spec: {
          ...SPRING_SNAPPY,
          fill: 'forwards',
          from: { translateY: 12, opacity: 0.45 },
          to: { translateY: 0, opacity: 1 },
        },
      },
    ]);
  }, [host, activeTab]);

  useNativePulse(feedLoadingRef, feedLoading, 0.45, 1.0, 620);
  useNativePulse(unreadBadgeRef, unreadCount > 0, 0.6, 1.0, 850);

  // Re-skin existing list rows when theme changes
  useEffect(() => {
    if (visibleFeedRef.current.length > 0) {
      feedCvRef.current?.setItems(visibleFeedRef.current.map(toFeedItem));
    }
    if (notifRowsRef.current.length > 0) {
      notifCvRef.current?.setItems(notifRowsRef.current.map((n) => toNotifCvItem(n, palette)));
    }
  }, [palette, toFeedItem]);

  const handlePostAction = useCallback(
    (post: BskyPost, action: string, patch: () => void, allowHide: boolean) => {
      switch (action) {
        case 'profile':
          pushProfile(post.author.handle || post.author.did);
          return;
        case 'photo0':
        case 'photo1':
        case 'photo2':
        case 'photo3': {
          const photoIdx = Number(action.slice(5)) || 0;
          const imgs = post.embed?.images;
          if (imgs && imgs.length > photoIdx) {
            onOpenLightbox(imgs, photoIdx);
          } else {
            pushThread(post);
          }
          return;
        }
        case 'video': {
          const video = post.embed?.video;
          if (video) {
            onOpenVideo(video, post);
          } else {
            pushThread(post);
          }
          return;
        }
        case 'reply':
          pushCompose({ replyTo: post });
          return;
        case 'like': {
          const next = !post.liked;
          post.liked = next;
          post.likeCount = Math.max(0, post.likeCount + (next ? 1 : -1));
          appStore.recordLike(post.uri, next);
          patch();
          if (next) onTriggerBurst('like');
          if (appStore.session) {
            void toggleLikeRemote(appStore.session, post, next)
              .then((uri) => {
                post.likeUri = uri;
              })
              .catch(() => {});
          }
          return;
        }
        case 'repost': {
          const doRepost = () => {
            const next = !post.reposted;
            post.reposted = next;
            post.repostCount = Math.max(0, post.repostCount + (next ? 1 : -1));
            appStore.recordRepost(post.uri, next);
            patch();
            if (next) onTriggerBurst('repost');
            onShowToast(next ? 'Reposted to your feed' : 'Removed repost');
            if (appStore.session) {
              void toggleRepostRemote(appStore.session, post, next)
                .then((uri) => {
                  post.repostUri = uri;
                })
                .catch(() => {});
            }
          };
          onOpenRepostSheet(post, doRepost);
          return;
        }
        case 'bookmark': {
          const saved = appStore.toggleBookmark(post.uri);
          post.bookmarked = saved;
          patch();
          onShowToast(saved ? 'Saved to bookmarks' : 'Removed bookmark');
          return;
        }
        case 'more': {
          onOpenMoreSheet(
            post,
            () => {
              const saved = appStore.toggleBookmark(post.uri);
              post.bookmarked = saved;
              patch();
              onShowToast(saved ? 'Saved to bookmarks' : 'Removed bookmark');
            },
            allowHide,
          );
          return;
        }
      }
    },
    [
      onOpenLightbox,
      onOpenVideo,
      onOpenMoreSheet,
      onOpenRepostSheet,
      onShowToast,
      onTriggerBurst,
      pushCompose,
      pushProfile,
      pushThread,
    ],
  );

  // Home CollectionView handlers
  const handleFeedTap = useCallback(
    (ev: CollectionItemTapEvent<PostCvItem>) => {
      const post = visibleFeedRef.current[ev.index];
      if (post) pushThread(post);
    },
    [pushThread],
  );

  const handleFeedAction = useCallback(
    (ev: CollectionItemActionEvent<PostCvItem>) => {
      const post = visibleFeedRef.current[ev.index];
      if (!post) return;
      const idx = ev.index;
      handlePostAction(
        post,
        ev.action,
        () => feedCvRef.current?.updateItem(idx, toFeedItem(post)),
        true,
      );
    },
    [handlePostAction, toFeedItem],
  );

  const handleLoadMore = useCallback(() => {
    void loadFeed(activeFeed, true);
  }, [activeFeed, loadFeed]);

  // Search execution
  const runSearch = useCallback(
    async (queryOverride?: string, modeOverride?: SearchMode) => {
      const q = (queryOverride ?? searchQuery).trim();
      const mode = modeOverride ?? searchMode;

      if (mode === 'feeds') {
        setSearchLoading(true);
        setSearchStatus('Loading suggested Bluesky feeds...');
        let feeds: BskyFeedGenerator[] = [];
        try {
          feeds = await fetchSuggestedFeeds(20);
        } catch {
          feeds = getFallbackFeeds();
        } finally {
          setSearchLoading(false);
        }
        if (q) {
          const ql = q.toLowerCase();
          feeds = feeds.filter(
            (f) => f.displayName.toLowerCase().includes(ql) || (f.description || '').toLowerCase().includes(ql),
          );
        }
        searchRowsRef.current = feeds.map((feed) => ({ kind: 'feed', feed }));
        searchCvRef.current?.setItems(feeds.map(toFeedCvItem));
        setSearchStatus(`${feeds.length} Bluesky feed(s) — tap any feed to open`);
        return;
      }

      if (!q) {
        setSearchStatus('Tap a trending topic above or enter a search query');
        return;
      }

      setSearchLoading(true);
      setSearchStatus(`Searching ${mode} for "${q}"...`);

      if (mode === 'people') {
        let actors: BskyAuthor[] = [];
        try {
          actors = await searchActors(q, 20);
        } catch {
          actors = getFallbackAuthors();
        } finally {
          setSearchLoading(false);
        }
        searchRowsRef.current = actors.map((actor) => ({ kind: 'actor', actor }));
        searchCvRef.current?.setItems(actors.map(toActorCvItem));
        setSearchStatus(`${actors.length} account(s) found`);
        return;
      }

      let posts: BskyPost[] = [];
      let offline = false;
      try {
        const res = await searchPosts(q, 'top', 25);
        posts = res.posts;
      } catch {
        offline = true;
        posts = buildFallbackFeed(12);
      } finally {
        setSearchLoading(false);
      }
      searchRowsRef.current = posts.map((post) => ({ kind: 'post', post, loadRemoteImages: !offline }));
      searchCvRef.current?.setItems(
        posts.map((post) => toPostCvItem(post, palette, { loadRemoteImages: !offline })),
      );
      if (!offline) prefetchPostImages(posts, 15);
      setSearchStatus(`${posts.length} post(s) for "${q}"`);
    },
    [palette, searchMode, searchQuery],
  );

  useEffect(() => {
    openHashtagRef.current = (hashtag: string) => {
      setActiveTab('search');
      setSearchMode('posts');
      setSearchQuery(hashtag);
      void runSearch(hashtag, 'posts');
    };
    return () => {
      openHashtagRef.current = null;
    };
  }, [openHashtagRef, runSearch]);

  const handleSearchTap = useCallback(
    (ev: CollectionItemTapEvent<SearchCvItem>) => {
      const row = searchRowsRef.current[ev.index];
      if (!row) return;
      if (row.kind === 'post') pushThread(row.post);
      else if (row.kind === 'actor') pushProfile(row.actor.handle || row.actor.did);
      else {
        setActiveFeed({ id: row.feed.uri, label: row.feed.displayName, feedUri: row.feed.uri });
        setActiveTab('home');
        onShowToast(`Switched to ${row.feed.displayName}`);
      }
    },
    [onShowToast, pushProfile, pushThread],
  );

  const handleSearchAction = useCallback(
    (ev: CollectionItemActionEvent<SearchCvItem>) => {
      const row = searchRowsRef.current[ev.index];
      if (!row || row.kind !== 'post') return;
      const idx = ev.index;
      handlePostAction(
        row.post,
        ev.action,
        () =>
          searchCvRef.current?.updateItem(
            idx,
            toPostCvItem(row.post, palette, { loadRemoteImages: row.loadRemoteImages }),
          ),
        false,
      );
    },
    [handlePostAction, palette],
  );

  // Alerts loader
  const loadAlerts = useCallback(async () => {
    let list: BskyNotification[] = [];
    if (appStore.session) {
      try {
        list = await fetchNotifications(appStore.session, 25);
      } catch {
        list = getFallbackNotifications();
      }
    } else {
      list = getFallbackNotifications();
    }
    notifRowsRef.current = list;
    notifCvRef.current?.setItems(list.map((n) => toNotifCvItem(n, palette)));
  }, [palette]);

  const handleTabPress = useCallback(
    (tab: TabKey) => {
      if (tab === activeTab) {
        if (tab === 'home') feedCvRef.current?.scrollToIndex(0, true);
        else if (tab === 'search') searchCvRef.current?.scrollToIndex(0, true);
        else if (tab === 'alerts') notifCvRef.current?.scrollToIndex(0, true);
        else if (tab === 'profile') myProfileCvRef.current?.scrollToIndex(0, true);
        return;
      }
      setActiveTab(tab);
      if (tab === 'alerts') {
        setUnreadCount(0);
        if (!notifLoadedRef.current) {
          notifLoadedRef.current = true;
          void loadAlerts();
        }
      } else if (tab === 'profile' && !profileTabMounted) {
        setProfileTabMounted(true);
      }
    },
    [activeTab, loadAlerts, profileTabMounted],
  );

  // Auth handlers
  const handleSignIn = useCallback(async () => {
    if (!loginHandle.trim() || !loginPassword || signingIn) {
      onShowToast('Enter handle and App Password');
      return;
    }
    setSigningIn(true);
    try {
      const sess = await signInWithAppPassword(loginHandle, loginPassword, loginService);
      appStore.setSession(sess);
      onChangeSessionHandle(sess.handle);
      setLoginPassword('');
      notifLoadedRef.current = false;
      onShowToast(`Signed in as @${sess.handle}`);
    } catch (err) {
      onShowToast(`Sign-in failed: ${String((err as Error)?.message ?? err)}`);
    } finally {
      setSigningIn(false);
    }
  }, [loginHandle, loginPassword, loginService, onChangeSessionHandle, onShowToast, signingIn]);

  const handleSignOut = useCallback(() => {
    appStore.setSession(null);
    onChangeSessionHandle(null);
    notifLoadedRef.current = false;
    onShowToast('Signed out of Bluesky');
  }, [onChangeSessionHandle, onShowToast]);

  const currentActorHandle = sessionHandle || 'bsky.app';
  const tabTitleMap: Record<TabKey, string> = {
    home: 'Bluesky',
    search: 'Search',
    alerts: 'Notifications',
    profile: 'Profile',
    settings: 'Settings',
  };

  return (
    <View
      testID="bluesky-tabs-shell"
      style={{
        flex: 1,
        width: '100%',
        height: '100%',
        flexDirection: 'column',
        backgroundColor: palette.bg,
      }}
    >
        {/* Top Header */}
        <View
          style={{
            flexShrink: 0,
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-between',
            height: 52,
            paddingLeft: 14,
            paddingRight: 14,
            backgroundColor: palette.bg,
          }}
        >
          {activeTab === 'home' ? (
            <>
              <View
                onTap={() => handleTabPress('profile')}
                style={{
                  width: 30,
                  height: 30,
                  borderRadius: 15,
                  backgroundColor: avatarColorForHandle(currentActorHandle),
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <Text
                  text={safeInitial(currentActorHandle, currentActorHandle)}
                  style={{ fontSize: 13, fontWeight: 'bold', color: '#FFFFFF' }}
                />
              </View>
              <View
                ref={logoRef}
                onTap={() => {
                  animateInstance(host, logoRef.current, {
                    kind: 'keyframes',
                    durationMs: 460,
                    fill: 'forwards',
                    keyframes: [
                      { offset: 0, rotate: 0, scaleX: 1, scaleY: 1 },
                      { offset: 0.4, rotate: 180, scaleX: 1.28, scaleY: 1.28 },
                      { offset: 1, rotate: 360, scaleX: 1, scaleY: 1 },
                    ],
                  });
                  feedCvRef.current?.scrollToIndex(0, true);
                }}
                style={{ padding: 6 }}
              >
                <Image src="res://ic_bluesky" stretch="aspectFit" style={{ width: 28, height: 28 }} />
              </View>
              <View
                onTap={() => {
                  setSearchMode('feeds');
                  setActiveTab('search');
                  void runSearch('', 'feeds');
                }}
                style={{
                  width: 34,
                  height: 34,
                  borderRadius: 17,
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <Image
                  src="res://ic_hash"
                  stretch="aspectFit"
                  tintColor={palette.textSecondary}
                  style={{ width: 20, height: 20 }}
                />
              </View>
            </>
          ) : (
            <Text
              text={tabTitleMap[activeTab]}
              style={{ fontSize: 20, fontWeight: 'bold', color: palette.textPrimary }}
            />
          )}
        </View>

        {/* TAB 1: HOME */}
        <View
          ref={(el) => {
            tabPaneRefs.current.home = el;
          }}
          style={{
            flexGrow: 1,
            flexShrink: 1,
            flexBasis: 0,
            height: 0,
            width: '100%',
            flexDirection: 'column',
            display: activeTab === 'home' ? 'flex' : 'none',
          }}
        >
          {/* Horizontal Feed Tabs */}
          <View style={{ flexShrink: 0, width: '100%', height: 42, backgroundColor: palette.bg }}>
            <Scroll orientation="horizontal" style={{ width: '100%', height: 42 }}>
              <View
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  paddingLeft: 8,
                  paddingRight: 8,
                  height: 42,
                }}
              >
                {DEFAULT_FEEDS.map((feed) => {
                  const isActive = feed.id === activeFeed.id;
                  return (
                    <View
                      key={feed.id}
                      onTap={() => {
                        if (feed.id === activeFeed.id) {
                          void loadFeed(feed, false);
                        } else {
                          setActiveFeed(feed);
                        }
                      }}
                      style={{
                        flexDirection: 'column',
                        alignItems: 'center',
                        justifyContent: 'center',
                        paddingLeft: 14,
                        paddingRight: 14,
                        height: 42,
                      }}
                    >
                      <Text
                        text={feed.label}
                        style={{
                          fontSize: 15,
                          fontWeight: 'bold',
                          color: isActive ? palette.textPrimary : palette.textSecondary,
                        }}
                      />
                      <View
                        ref={(el) => {
                          feedUnderlineRefs.current[feed.id] = el;
                        }}
                        style={{
                          width: '100%',
                          height: 3,
                          marginTop: 5,
                          borderRadius: 2,
                          backgroundColor: isActive ? palette.accent : 'transparent',
                        }}
                      />
                    </View>
                  );
                })}
              </View>
            </Scroll>
          </View>
          <View style={{ flexShrink: 0, width: '100%', height: 1, backgroundColor: palette.border }} />

          {feedBanner ? (
            <View
              style={{
                flexShrink: 0,
                paddingTop: 6,
                paddingBottom: 6,
                paddingLeft: 14,
                paddingRight: 14,
                backgroundColor: palette.surface,
              }}
            >
              <Text
                text={feedBanner}
                style={{ fontSize: 12, color: palette.textSecondary, textAlign: 'center' }}
              />
            </View>
          ) : null}

          <View ref={feedListWrapRef} style={{ flexGrow: 1, flexShrink: 1, flexBasis: 0, height: 0, width: '100%' }}>
            <NativeCollectionView
              ref={feedCvRef}
              templates={postTemplates}
              backgroundColor={palette.bg}
              loadMoreThreshold={18}
              recyclePoolSize={32}
              onItemTap={handleFeedTap}
              onItemAction={handleFeedAction}
              onLoadMore={handleLoadMore}
            />

            {feedLoading ? (
              <View style={{ position: 'absolute', left: 0, top: 20, right: 0, alignItems: 'center' }}>
                <View
                  ref={feedLoadingRef}
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: 8,
                    backgroundColor: palette.surface,
                    borderRadius: 16,
                    borderWidth: 1,
                    borderColor: palette.border,
                    paddingTop: 6,
                    paddingBottom: 6,
                    paddingLeft: 14,
                    paddingRight: 14,
                  }}
                >
                  <NativeActivityIndicator busy={true} color={palette.accent} size={16} />
                  <Text text="Loading feed..." style={{ fontSize: 13, color: palette.textSecondary }} />
                </View>
              </View>
            ) : null}

            {/* Floating Compose FAB */}
            <View
              ref={fabRef}
              onTap={() => {
                animateInstance(host, fabRef.current, {
                  kind: 'keyframes',
                  durationMs: 260,
                  fill: 'forwards',
                  keyframes: [
                    { offset: 0, scaleX: 1, scaleY: 1, rotate: 0 },
                    { offset: 0.4, scaleX: 0.82, scaleY: 0.82, rotate: -18 },
                    { offset: 1, scaleX: 1.08, scaleY: 1.08, rotate: 0 },
                  ],
                });
                pushCompose();
              }}
              style={{
                position: 'absolute',
                right: 18,
                bottom: 18,
                width: 56,
                height: 56,
                borderRadius: 28,
                backgroundColor: palette.accent,
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Image
                src="res://ic_compose"
                stretch="aspectFit"
                tintColor="#FFFFFF"
                style={{ width: 24, height: 24 }}
              />
            </View>
          </View>
        </View>

        {/* TAB 2: SEARCH */}
        <View
          ref={(el) => {
            tabPaneRefs.current.search = el;
          }}
          style={{
            flexGrow: 1,
            flexShrink: 1,
            flexBasis: 0,
            height: 0,
            width: '100%',
            flexDirection: 'column',
            display: activeTab === 'search' ? 'flex' : 'none',
          }}
        >
          <View
            style={{
              flexShrink: 0,
              flexDirection: 'row',
              alignItems: 'center',
              gap: 8,
              paddingTop: 4,
              paddingBottom: 8,
              paddingLeft: 14,
              paddingRight: 14,
            }}
          >
            <TextField
              text={searchQuery}
              hint="Search posts, people, or feeds"
              hintColor={palette.textMuted}
              onTextChange={(ev) => setSearchQuery(String(ev.value ?? ''))}
              onReturnPress={() => {
                void runSearch();
              }}
              style={{
                flex: 1,
                height: 40,
                backgroundColor: palette.surface,
                color: palette.textPrimary,
                borderRadius: 20,
                borderWidth: 1,
                borderColor: palette.border,
                paddingLeft: 14,
                paddingRight: 14,
                fontSize: 14,
              }}
            />
            <View
              onTap={() => {
                void runSearch();
              }}
              style={{
                backgroundColor: palette.accent,
                borderRadius: 18,
                paddingTop: 9,
                paddingBottom: 9,
                paddingLeft: 16,
                paddingRight: 16,
              }}
            >
              <Text text="Search" style={{ fontSize: 13, fontWeight: 'bold', color: '#FFFFFF' }} />
            </View>
          </View>

          <View style={{ flexShrink: 0, width: '100%', height: 36 }}>
            <Scroll orientation="horizontal" style={{ width: '100%', height: 36 }}>
              <View
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: 8,
                  paddingLeft: 14,
                  paddingRight: 14,
                  height: 36,
                }}
              >
                {TRENDING_TOPICS.map((topic) => (
                  <View
                    key={topic}
                    onTap={() => {
                      setSearchQuery(topic);
                      setSearchMode('posts');
                      void runSearch(topic, 'posts');
                    }}
                    style={{
                      backgroundColor: palette.surface,
                      borderColor: palette.border,
                      borderWidth: 1,
                      borderRadius: 15,
                      paddingTop: 5,
                      paddingBottom: 5,
                      paddingLeft: 12,
                      paddingRight: 12,
                    }}
                  >
                    <Text text={topic} style={{ fontSize: 12, fontWeight: 'bold', color: palette.textPrimary }} />
                  </View>
                ))}
              </View>
            </Scroll>
          </View>

          <View
            style={{
              flexShrink: 0,
              flexDirection: 'row',
              gap: 6,
              paddingTop: 6,
              paddingBottom: 8,
              paddingLeft: 14,
              paddingRight: 14,
            }}
          >
            {(['posts', 'people', 'feeds'] as const).map((m) => {
              const active = m === searchMode;
              return (
                <View
                  key={m}
                  onTap={() => {
                    setSearchMode(m);
                    void runSearch(searchQuery, m);
                  }}
                  style={{
                    flex: 1,
                    alignItems: 'center',
                    paddingTop: 7,
                    paddingBottom: 7,
                    borderRadius: 16,
                    backgroundColor: active ? palette.accent : palette.surface,
                  }}
                >
                  <Text
                    text={m === 'posts' ? 'Posts' : m === 'people' ? 'People' : 'Feeds'}
                    style={{ fontSize: 13, fontWeight: 'bold', color: active ? '#FFFFFF' : palette.textSecondary }}
                  />
                </View>
              );
            })}
          </View>

          <View
            style={{
              flexShrink: 0,
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 6,
              paddingBottom: 6,
            }}
          >
            {searchLoading ? (
              <NativeActivityIndicator busy={true} color={palette.accent} size={14} />
            ) : null}
            <Text
              text={searchLoading ? 'Searching...' : searchStatus}
              style={{ fontSize: 12, color: palette.textSecondary, textAlign: 'center' }}
            />
          </View>
          <View style={{ flexShrink: 0, width: '100%', height: 1, backgroundColor: palette.border }} />

          <NativeCollectionView
            ref={searchCvRef}
            templates={searchTemplates}
            backgroundColor={palette.bg}
            recyclePoolSize={20}
            onItemTap={handleSearchTap}
            onItemAction={handleSearchAction}
          />
        </View>

        {/* TAB 3: ALERTS */}
        <View
          ref={(el) => {
            tabPaneRefs.current.alerts = el;
          }}
          style={{
            flexGrow: 1,
            flexShrink: 1,
            flexBasis: 0,
            height: 0,
            width: '100%',
            flexDirection: 'column',
            display: activeTab === 'alerts' ? 'flex' : 'none',
          }}
        >
          <View
            style={{
              flexShrink: 0,
              margin: 12,
              padding: 14,
              borderRadius: 12,
              backgroundColor: palette.surface,
              borderWidth: 1,
              borderColor: palette.border,
            }}
          >
            <Text text="Activity & Alerts" style={{ fontSize: 15, fontWeight: 'bold', color: palette.textPrimary }} />
            <Text
              text={
                sessionHandle
                  ? `Showing live activity for @${sessionHandle}`
                  : 'Sign in with a Bluesky App Password in Settings for live notifications, or preview activity below.'
              }
              style={{ fontSize: 12, color: palette.textSecondary, marginTop: 4, textWrap: true }}
            />
          </View>
          <View style={{ width: '100%', height: 1, backgroundColor: palette.border }} />
          <NativeCollectionView
            ref={notifCvRef}
            templates={notifTemplates}
            backgroundColor={palette.bg}
            recyclePoolSize={16}
            onItemTap={(ev) => {
              const n = notifRowsRef.current[ev.index];
              if (n) pushProfile(n.author.handle || n.author.did);
            }}
          />
        </View>

        {/* TAB 4: OWN PROFILE */}
        <View
          ref={(el) => {
            tabPaneRefs.current.profile = el;
          }}
          style={{
            flexGrow: 1,
            flexShrink: 1,
            flexBasis: 0,
            height: 0,
            width: '100%',
            display: activeTab === 'profile' ? 'flex' : 'none',
          }}
        >
          {profileTabMounted ? (
            <ProfileView
              actor={currentActorHandle}
              palette={palette}
              compact={compact}
              collectionRef={myProfileCvRef}
              onOpenThread={pushThread}
              onOpenProfile={pushProfile}
              onOpenHashtag={(tag) => {
                setActiveTab('search');
                setSearchMode('posts');
                setSearchQuery(tag);
                void runSearch(tag, 'posts');
              }}
              onOpenLightbox={onOpenLightbox}
              onOpenVideo={onOpenVideo}
              onOpenCompose={pushCompose}
              onOpenRepostSheet={onOpenRepostSheet}
              onOpenMoreSheet={(post, toggleBm) => onOpenMoreSheet(post, toggleBm, false)}
              onToast={(msg) => onShowToast(msg)}
            />
          ) : null}
        </View>

        {/* TAB 5: SETTINGS */}
        <View
          ref={(el) => {
            tabPaneRefs.current.settings = el;
          }}
          style={{
            flexGrow: 1,
            flexShrink: 1,
            flexBasis: 0,
            height: 0,
            width: '100%',
            display: activeTab === 'settings' ? 'flex' : 'none',
          }}
        >
          <Scroll orientation="vertical" style={{ flex: 1, width: '100%' }}>
            <View style={{ padding: 14, gap: 14 }}>
              {/* Account Card */}
              <Text text="ACCOUNT" style={{ fontSize: 12, fontWeight: 'bold', color: palette.textMuted }} />
              <View
                style={{
                  padding: 16,
                  borderRadius: 14,
                  backgroundColor: palette.surface,
                  borderWidth: 1,
                  borderColor: palette.border,
                  gap: 10,
                }}
              >
                <Text text="Bluesky Sign In" style={{ fontSize: 16, fontWeight: 'bold', color: palette.textPrimary }} />
                <Text
                  text={
                    sessionHandle
                      ? `Signed in as @${sessionHandle}`
                      : 'Not signed in (browsing public.api.bsky.app)'
                  }
                  style={{ fontSize: 13, color: palette.textSecondary }}
                />
                <TextField
                  text={loginService}
                  hint="PDS Service URL"
                  hintColor={palette.textMuted}
                  onTextChange={(ev) => setLoginService(String(ev.value ?? ''))}
                  style={{
                    height: 42,
                    backgroundColor: palette.bg,
                    color: palette.textPrimary,
                    borderRadius: 10,
                    borderWidth: 1,
                    borderColor: palette.border,
                    paddingLeft: 12,
                    paddingRight: 12,
                    fontSize: 14,
                  }}
                />
                <TextField
                  text={loginHandle}
                  hint="Handle (e.g. alice.bsky.social)"
                  hintColor={palette.textMuted}
                  onTextChange={(ev) => setLoginHandle(String(ev.value ?? ''))}
                  style={{
                    height: 42,
                    backgroundColor: palette.bg,
                    color: palette.textPrimary,
                    borderRadius: 10,
                    borderWidth: 1,
                    borderColor: palette.border,
                    paddingLeft: 12,
                    paddingRight: 12,
                    fontSize: 14,
                  }}
                />
                <TextField
                  text={loginPassword}
                  hint="App Password"
                  hintColor={palette.textMuted}
                  secure={true}
                  onTextChange={(ev) => setLoginPassword(String(ev.value ?? ''))}
                  style={{
                    height: 42,
                    backgroundColor: palette.bg,
                    color: palette.textPrimary,
                    borderRadius: 10,
                    borderWidth: 1,
                    borderColor: palette.border,
                    paddingLeft: 12,
                    paddingRight: 12,
                    fontSize: 14,
                  }}
                />
                <View style={{ flexDirection: 'row', gap: 10 }}>
                  <View
                    onTap={() => {
                      void handleSignIn();
                    }}
                    style={{
                      flex: 1,
                      alignItems: 'center',
                      paddingTop: 10,
                      paddingBottom: 10,
                      borderRadius: 10,
                      backgroundColor: palette.accent,
                    }}
                  >
                    <Text text={signingIn ? '...' : 'Sign In'} style={{ fontSize: 14, fontWeight: 'bold', color: '#FFFFFF' }} />
                  </View>
                  <View
                    onTap={handleSignOut}
                    style={{
                      flex: 1,
                      alignItems: 'center',
                      paddingTop: 10,
                      paddingBottom: 10,
                      borderRadius: 10,
                      borderWidth: 1,
                      borderColor: palette.border,
                    }}
                  >
                    <Text text="Sign Out" style={{ fontSize: 14, fontWeight: 'bold', color: palette.textPrimary }} />
                  </View>
                </View>
              </View>

              {/* Appearance Card */}
              <Text text="APPEARANCE" style={{ fontSize: 12, fontWeight: 'bold', color: palette.textMuted }} />
              <View
                style={{
                  padding: 16,
                  borderRadius: 14,
                  backgroundColor: palette.surface,
                  borderWidth: 1,
                  borderColor: palette.border,
                  gap: 12,
                }}
              >
                <Text text="Color Mode" style={{ fontSize: 15, fontWeight: 'bold', color: palette.textPrimary }} />
                <View style={{ flexDirection: 'row', gap: 8 }}>
                  {THEME_MODES.map((m) => {
                    const active = m.mode === themeMode;
                    return (
                      <View
                        key={m.mode}
                        onTap={() => {
                          appStore.setTheme(m.mode);
                          onChangeThemeMode(m.mode);
                        }}
                        style={{
                          flex: 1,
                          alignItems: 'center',
                          paddingTop: 9,
                          paddingBottom: 9,
                          borderRadius: 10,
                          backgroundColor: active ? palette.accent : palette.bg,
                          borderWidth: 1,
                          borderColor: active ? palette.accent : palette.border,
                        }}
                      >
                        <Text
                          text={m.label}
                          style={{ fontSize: 13, fontWeight: 'bold', color: active ? '#FFFFFF' : palette.textPrimary }}
                        />
                      </View>
                    );
                  })}
                </View>

                <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 4 }}>
                  <View style={{ flex: 1, paddingRight: 12 }}>
                    <Text text="Compact Post Density" style={{ fontSize: 15, fontWeight: 'bold', color: palette.textPrimary }} />
                    <Text text="Tighter spacing for faster scanning" style={{ fontSize: 12, color: palette.textSecondary, marginTop: 2 }} />
                  </View>
                  <Switch
                    checked={compact}
                    color={palette.accent}
                    style={{ width: 52, height: 32, flexShrink: 0 }}
                    onCheckedChange={(ev) => {
                      const next = Boolean(ev.value);
                      appStore.setCompactMode(next);
                      onChangeCompact(next);
                    }}
                  />
                </View>
              </View>

              {/* Image Cache Card */}
              <Text text="IMAGE CACHE" style={{ fontSize: 12, fontWeight: 'bold', color: palette.textMuted }} />
              <View
                style={{
                  padding: 16,
                  borderRadius: 14,
                  backgroundColor: palette.surface,
                  borderWidth: 1,
                  borderColor: palette.border,
                  gap: 10,
                }}
              >
                <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                  <Text
                    text={
                      (cacheStats?.engine ?? ImageCacheIt.getActiveEngine()) === 'glide'
                        ? 'Glide Disk + Memory Cache'
                        : 'Built-in Memory Cache'
                    }
                    style={{ fontSize: 15, fontWeight: 'bold', color: palette.textPrimary }}
                  />
                  <Text
                    text={cacheStats ? formatCacheBytes(cacheStats.diskBytes) : '...'}
                    style={{ fontSize: 14, fontWeight: 'bold', color: palette.accent }}
                  />
                </View>
                <Text
                  text={
                    cacheStats
                      ? `Disk files: ${cacheStats.diskFiles} · Memory hits: ${cacheStats.memoryHits} · Disk hits: ${cacheStats.diskHits}\nNetwork loads: ${cacheStats.networkLoads} · Prefetched: ${cacheStats.prefetchCount}`
                      : 'Loading cache stats...'
                  }
                  style={{ fontSize: 12, color: palette.textSecondary, textWrap: true }}
                />
                <View style={{ flexDirection: 'row', gap: 10 }}>
                  <View
                    onTap={() => {
                      void refreshCacheStats();
                    }}
                    style={{
                      flex: 1,
                      alignItems: 'center',
                      paddingTop: 9,
                      paddingBottom: 9,
                      borderRadius: 10,
                      borderWidth: 1,
                      borderColor: palette.border,
                    }}
                  >
                    <Text text="Refresh Stats" style={{ fontSize: 13, fontWeight: 'bold', color: palette.textPrimary }} />
                  </View>
                  <View
                    onTap={() => {
                      if (clearingCache) return;
                      setClearingCache(true);
                      void ImageCacheIt.clear()
                        .then(() => refreshCacheStats())
                        .then(() => onShowToast('Image cache cleared'))
                        .finally(() => setClearingCache(false));
                    }}
                    style={{
                      flex: 1,
                      alignItems: 'center',
                      paddingTop: 9,
                      paddingBottom: 9,
                      borderRadius: 10,
                      backgroundColor: palette.bg,
                      borderWidth: 1,
                      borderColor: palette.border,
                    }}
                  >
                    <Text
                      text={clearingCache ? 'Clearing...' : 'Clear Cache'}
                      style={{ fontSize: 13, fontWeight: 'bold', color: palette.danger }}
                    />
                  </View>
                </View>
              </View>

              {/* Runtime Diagnostics */}
              <Text text="ENGINE" style={{ fontSize: 12, fontWeight: 'bold', color: palette.textMuted }} />
              <View
                style={{
                  padding: 16,
                  borderRadius: 14,
                  backgroundColor: palette.surface,
                  borderWidth: 1,
                  borderColor: palette.border,
                  gap: 6,
                }}
              >
                <Text text="React 19 Direct-to-SAB" style={{ fontSize: 15, fontWeight: 'bold', color: palette.textPrimary }} />
                <Text
                  text={`Renderer: @ns-experiment/react (React 19 + C11 SAB)\nBackend: NsMasonKitBackend (Modular MasonKit + Rust Taffy)\nNavigation: ${nav.isFragmentBacked ? 'ns/FragmentHost (AndroidX Fragments)' : 'NSA1 Stack'}\nWidgets: ns/CollectionView · ns/TextView · ns/ActivityIndicator · FormattedString · 0xA8 Gestures\nImage cache: @ns-experiment/image-cache (${ImageCacheIt.getActiveEngine()})\nN-API UI: ${host?.isNativeNapiBackend ? 'active' : 'fallback'} · Active nodes: ${host?.activeNodeCount ?? 0}`}
                  style={{ fontSize: 12, color: palette.textSecondary, textWrap: true }}
                />
              </View>
            </View>
          </Scroll>
        </View>

        {/* Bottom Navigation Bar */}
        <View style={{ flexShrink: 0, width: '100%', height: 1, backgroundColor: palette.border }} />
        <View
          style={{
            flexShrink: 0,
            flexDirection: 'row',
            alignItems: 'center',
            height: 60,
            backgroundColor: palette.bg,
            paddingLeft: 4,
            paddingRight: 4,
          }}
        >
          {BOTTOM_TABS.map((t) => {
            const active = t.key === activeTab;
            const tint = active ? palette.accent : palette.textSecondary;
            return (
              <View
                key={t.key}
                testID={`tab-${t.key}`}
                onTap={() => handleTabPress(t.key)}
                style={{
                  flex: 1,
                  height: 60,
                  flexDirection: 'column',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 2,
                }}
              >
                <View
                  ref={(el) => {
                    tabPillRefs.current[t.key] = el;
                  }}
                  style={{
                    width: 48,
                    height: 28,
                    borderRadius: 14,
                    backgroundColor: active ? palette.accentSoft : 'transparent',
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <Image src={t.icon} stretch="aspectFit" tintColor={tint} style={{ width: 20, height: 20 }} />
                  {t.key === 'alerts' && unreadCount > 0 ? (
                    <View
                      ref={unreadBadgeRef}
                      style={{
                        position: 'absolute',
                        right: 6,
                        top: 2,
                        minWidth: 15,
                        height: 15,
                        borderRadius: 8,
                        backgroundColor: palette.accent,
                        alignItems: 'center',
                        justifyContent: 'center',
                        paddingLeft: 4,
                        paddingRight: 4,
                      }}
                    >
                      <Text text={String(unreadCount)} style={{ fontSize: 9, fontWeight: 'bold', color: '#FFFFFF' }} />
                    </View>
                  ) : null}
                </View>
                <Text
                  text={t.label}
                  style={{
                    fontSize: 11,
                    fontWeight: active ? 'bold' : 'normal',
                    color: tint,
                  }}
                />
              </View>
            );
          })}
        </View>
      </View>
  );
}

export function App() {
  const host = useNsReactHost();

  // Global app state
  const [themeMode, setThemeMode] = useState<ThemeMode>(appStore.theme);
  const [compact, setCompact] = useState<boolean>(appStore.compactMode);
  const [sessionHandle, setSessionHandle] = useState<string | null>(appStore.session?.handle ?? null);

  // Overlays
  const [sheet, setSheet] = useState<{
    title: string;
    subtitle?: string;
    actions: readonly SheetAction[];
  } | null>(null);
  const [lightbox, setLightbox] = useState<{
    images: readonly BskyImageEmbed[];
    index: number;
  } | null>(null);
  const [videoLightbox, setVideoLightbox] = useState<{
    video: BskyVideoEmbed;
    authorName?: string;
    authorHandle?: string;
  } | null>(null);
  const [toast, setToast] = useState<ToastState | null>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [burst, setBurst] = useState<CelebrationBurst | null>(null);
  const burstSeqRef = useRef(0);

  // Shared navigation coordinator & refs bridging root tab shell and overlay sheets
  const navRef = useRef<NavigationContextValue<BlueskyRouteParams> | null>(null);
  const syncFeedRef = useRef<(() => void) | null>(null);
  const prependDraftsRef = useRef<(() => void) | null>(null);
  const openHashtagRef = useRef<((hashtag: string) => void) | null>(null);

  const backCoordinator = useMemo(() => new NavBackCoordinator(host), [host]);
  useEffect(() => {
    if (host) {
      backCoordinator.bindHost(host);
    }
    return () => {
      backCoordinator.dispose();
    };
  }, [backCoordinator, host]);

  const registerBackInterceptor = useCallback(
    (interceptor: NavBackInterceptor, options?: NavBackRegistrationOptions) =>
      backCoordinator.register(interceptor, options),
    [backCoordinator],
  );

  const triggerBurst = useCallback((kind: 'like' | 'repost') => {
    burstSeqRef.current += 1;
    setBurst({ id: burstSeqRef.current, kind });
  }, []);

  const palette = useMemo(() => getPalette(themeMode), [themeMode]);

  const showToast = useCallback((message: string, actionText?: string, onAction?: () => void) => {
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    setToast({ message, actionText, onAction });
    toastTimerRef.current = setTimeout(() => {
      setToast(null);
    }, 3000);
  }, []);

  useEffect(() => {
    ImageCacheIt.enableAutoMM();
    ImageCacheIt.configure({ transition: 'none' });
  }, []);

  const openLightbox = useCallback((images: readonly BskyImageEmbed[], index: number) => {
    setLightbox({ images, index });
  }, []);

  const openVideo = useCallback((video: BskyVideoEmbed, post?: BskyPost) => {
    setVideoLightbox({
      video,
      authorName: post?.author.displayName || post?.author.handle,
      authorHandle: post?.author.handle,
    });
  }, []);

  const pushThreadFromRef = useCallback((post: BskyPost) => {
    navRef.current?.push('thread', { kind: 'thread', post }, { transition: 'shared-axis-x' });
  }, []);

  const pushProfileFromRef = useCallback((actor: string) => {
    navRef.current?.push('profile', { kind: 'profile', actor }, { transition: 'shared-axis-x' });
  }, []);

  const pushComposeFromRef = useCallback(
    (opts: { replyTo?: BskyPost; quoteTo?: BskyPost } = {}) => {
      navRef.current?.push('compose', { kind: 'compose', ...opts }, { transition: 'modal' });
    },
    [],
  );

  // Shared sheet openers
  const openRepostSheet = useCallback(
    (post: BskyPost, onToggleRepost: () => void) => {
      setSheet({
        title: 'Repost or Quote',
        subtitle: `@${post.author.handle}`,
        actions: buildRepostSheetActions(post, palette, {
          onRepost: onToggleRepost,
          onQuote: () => pushComposeFromRef({ quoteTo: post }),
        }),
      });
    },
    [palette, pushComposeFromRef],
  );

  const openMoreSheet = useCallback(
    (post: BskyPost, onToggleBookmark: () => void, allowHide = false) => {
      const actions: SheetAction[] = [
        {
          label: 'View Thread',
          icon: 'res://ic_reply',
          onPress: () => pushThreadFromRef(post),
        },
        {
          label: `View @${post.author.handle}`,
          icon: 'res://ic_person',
          onPress: () => pushProfileFromRef(post.author.handle || post.author.did),
        },
        {
          label: post.bookmarked ? 'Remove Bookmark' : 'Save Bookmark',
          icon: post.bookmarked ? 'res://ic_bookmark_filled' : 'res://ic_bookmark',
          tint: palette.accent,
          onPress: onToggleBookmark,
        },
      ];
      if (allowHide) {
        actions.push({
          label: 'Hide Post',
          icon: 'res://ic_eye_off',
          tint: palette.danger,
          onPress: () => {
            appStore.hidePost(post.uri);
            syncFeedRef.current?.();
            showToast('Post hidden from feed', 'Undo', () => {
              appStore.unhidePost(post.uri);
              syncFeedRef.current?.();
            });
          },
        });
      }
      setSheet({
        title: post.author.displayName || post.author.handle,
        subtitle: `@${post.author.handle}`,
        actions,
      });
    },
    [palette, pushProfileFromRef, pushThreadFromRef, showToast],
  );

  const renderScreen = useCallback(
    (entry: NavStackEntry<BlueskyRouteParams>, nav: NavigationContextValue<BlueskyRouteParams>) => {
      navRef.current = nav;
      const params = entry.params;
      const pushThread = (post: BskyPost) => {
        nav.push('thread', { kind: 'thread', post }, { transition: 'shared-axis-x' });
      };
      const pushProfile = (actor: string) => {
        nav.push('profile', { kind: 'profile', actor }, { transition: 'shared-axis-x' });
      };
      const pushCompose = (opts: { replyTo?: BskyPost; quoteTo?: BskyPost } = {}) => {
        nav.push('compose', { kind: 'compose', ...opts }, { transition: 'modal' });
      };
      const popRoute = () => {
        nav.pop();
      };

      const openHashtag = (hashtag: string) => {
        nav.popToRoot();
        openHashtagRef.current?.(hashtag);
      };

      if (params.kind === 'thread') {
        return (
          <ThreadScreen
            post={params.post}
            palette={palette}
            compact={compact}
            onBack={popRoute}
            onOpenThread={pushThread}
            onOpenProfile={pushProfile}
            onOpenHashtag={openHashtag}
            onOpenLightbox={openLightbox}
            onOpenVideo={openVideo}
            onOpenCompose={pushCompose}
            onOpenRepostSheet={openRepostSheet}
            onOpenMoreSheet={(post, toggleBm) => openMoreSheet(post, toggleBm, false)}
            onTriggerBurst={triggerBurst}
            onToast={(msg) => showToast(msg)}
          />
        );
      }

      if (params.kind === 'profile') {
        return (
          <ProfileView
            actor={params.actor}
            palette={palette}
            compact={compact}
            showBackHeader={true}
            onBack={popRoute}
            onOpenThread={pushThread}
            onOpenProfile={pushProfile}
            onOpenHashtag={openHashtag}
            onOpenLightbox={openLightbox}
            onOpenVideo={openVideo}
            onOpenCompose={pushCompose}
            onOpenRepostSheet={openRepostSheet}
            onOpenMoreSheet={(post, toggleBm) => openMoreSheet(post, toggleBm, false)}
            onToast={(msg) => showToast(msg)}
          />
        );
      }

      if (params.kind === 'compose') {
        return (
          <ComposeScreen
            palette={palette}
            replyTo={params.replyTo}
            quoteTo={params.quoteTo}
            onCancel={popRoute}
            onPublished={(_post, remote) => {
              popRoute();
              prependDraftsRef.current?.();
              showToast(remote ? 'Posted to Bluesky' : 'Added preview post to feed');
            }}
            onToast={(msg) => showToast(msg)}
          />
        );
      }

      return (
        <BlueskyTabsScreen
          themeMode={themeMode}
          onChangeThemeMode={setThemeMode}
          compact={compact}
          onChangeCompact={setCompact}
          palette={palette}
          sessionHandle={sessionHandle}
          onChangeSessionHandle={setSessionHandle}
          onOpenLightbox={openLightbox}
          onOpenVideo={openVideo}
          onOpenRepostSheet={openRepostSheet}
          onOpenMoreSheet={openMoreSheet}
          onShowToast={showToast}
          onTriggerBurst={triggerBurst}
          syncFeedRef={syncFeedRef}
          prependDraftsRef={prependDraftsRef}
          openHashtagRef={openHashtagRef}
        />
      );
    },
    [
      compact,
      openLightbox,
      openVideo,
      openMoreSheet,
      openRepostSheet,
      palette,
      sessionHandle,
      showToast,
      themeMode,
      triggerBurst,
    ],
  );

  return (
    <View
      style={{
        flex: 1,
        width: '100%',
        height: '100%',
        position: 'relative',
        backgroundColor: palette.bg,
      }}
    >
      {/* Native AndroidX Fragment / 90Hz NSA1 Navigation Stack (root = 5-tab shell) */}
      <NavigationStack<BlueskyRouteParams>
        testID="bluesky-nav-stack"
        initialRoute="tabs"
        initialParams={INITIAL_TABS_PARAMS}
        backCoordinator={backCoordinator}
        defaultTransition="shared-axis-x"
        screenBackgroundColor={palette.bg}
        renderScreen={renderScreen}
      />

      {/* Overlays float strictly above <NavigationStack> / AndroidX FragmentContainerView */}
      {sheet ? (
        <ActionSheetOverlay
          title={sheet.title}
          subtitle={sheet.subtitle}
          actions={sheet.actions}
          palette={palette}
          registerBackInterceptor={registerBackInterceptor}
          onClose={() => setSheet(null)}
        />
      ) : null}

      {lightbox ? (
        <LightboxOverlay
          images={lightbox.images}
          index={lightbox.index}
          registerBackInterceptor={registerBackInterceptor}
          onChangeIndex={(next) => setLightbox((cur) => (cur ? { ...cur, index: next } : null))}
          onClose={() => setLightbox(null)}
        />
      ) : null}

      {videoLightbox ? (
        <VideoLightboxOverlay
          video={videoLightbox.video}
          authorName={videoLightbox.authorName}
          authorHandle={videoLightbox.authorHandle}
          registerBackInterceptor={registerBackInterceptor}
          onClose={() => setVideoLightbox(null)}
        />
      ) : null}

      {toast ? (
        <SnackbarOverlay toast={toast} palette={palette} onDismiss={() => setToast(null)} />
      ) : null}

      {burst ? (
        <CelebrationFx
          key={burst.id}
          burst={burst}
          onDone={(id) => setBurst((cur) => (cur && cur.id === id ? null : cur))}
        />
      ) : null}
    </View>
  );
}
