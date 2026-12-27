import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Image,
  Text,
  View,
  useNsReactHost,
  useOptionalNavigation,
  type NsReactInstance,
} from '@ns-experiment/react';
import {
  SPRING_BOUNCY,
  SPRING_SCREEN,
  SPRING_SHEET,
  animateBatch,
  animateInstance,
} from '../services/animations.js';
import type {
  CollectionItemActionEvent,
  CollectionItemTapEvent,
  CollectionScrollEvent,
} from '@ns-experiment/widget-collection-view';
import {
  NativeCollectionView,
  type NativeCollectionViewHandle,
} from '../components/NativeCollectionView.js';
import { NativeActivityIndicator, RichPostText } from '../components/NativeWidgets.js';
import {
  buildPostTemplates,
  toPostCvItem,
  type PostCvItem,
} from '../components/collection-templates.js';
import type { BskyAuthor, BskyImageEmbed, BskyPost } from '../models/bluesky.js';
import {
  fetchAuthorFeed,
  fetchProfile,
  toggleLikeRemote,
  toggleRepostRemote,
} from '../services/atproto.js';
import { buildFallbackFeed, getFallbackAuthors } from '../services/fixtures.js';
import { prefetchPostImages } from '../services/image-prefetch.js';
import { appStore } from '../services/store.js';
import {
  avatarColorForHandle,
  formatCount,
  safeInitial,
  type ThemePalette,
} from '../services/theme.js';

type ProfileFilter = 'posts_no_replies' | 'posts_with_replies' | 'posts_with_media';

const FILTER_TABS: readonly { key: ProfileFilter; label: string }[] = [
  { key: 'posts_no_replies', label: 'Posts' },
  { key: 'posts_with_replies', label: 'Replies' },
  { key: 'posts_with_media', label: 'Media' },
];

export interface ProfileViewProps {
  readonly actor: string;
  readonly palette: ThemePalette;
  readonly compact: boolean;
  readonly showBackHeader?: boolean;
  readonly onBack?: () => void;
  readonly onOpenThread: (post: BskyPost) => void;
  readonly onOpenProfile?: (actor: string) => void;
  readonly onOpenHashtag?: (hashtag: string) => void;
  readonly onOpenLightbox: (images: BskyImageEmbed[], index: number) => void;
  readonly onOpenCompose: (opts: { replyTo?: BskyPost; quoteTo?: BskyPost }) => void;
  readonly onOpenRepostSheet: (post: BskyPost, onToggleRepost: () => void) => void;
  readonly onOpenMoreSheet: (post: BskyPost, onToggleBookmark: () => void) => void;
  readonly onToast: (msg: string) => void;
  readonly collectionRef?: React.RefObject<NativeCollectionViewHandle<PostCvItem> | null>;
}

const BANNER_EXPANDED_H = 104;
const BANNER_COLLAPSED_H = 58;
const COLLAPSE_SCROLL_THRESHOLD_DP = 52;
const EXPAND_SCROLL_THRESHOLD_DP = 12;
const COLLAPSE_TOGGLE_COOLDOWN_MS = 320;

function estimateExpandedBioHeight(description: string | undefined): number {
  const text = description?.trim() ?? '';
  if (!text) return 128;
  const lineBreaks = (text.match(/\n/g) ?? []).length;
  const estLines = Math.min(3, Math.max(1, Math.ceil(text.length / 44) + lineBreaks));
  return 128 + 8 + estLines * 20;
}

export function ProfileView({
  actor,
  palette,
  compact,
  showBackHeader = false,
  onBack,
  onOpenThread,
  onOpenProfile,
  onOpenHashtag,
  onOpenLightbox,
  onOpenCompose,
  onOpenRepostSheet,
  onOpenMoreSheet,
  onToast,
  collectionRef,
}: ProfileViewProps) {
  const host = useNsReactHost();
  const nav = useOptionalNavigation();
  const rootRef = useRef<NsReactInstance | null>(null);
  const bannerRef = useRef<NsReactInstance | null>(null);
  const bannerImgRef = useRef<NsReactInstance | null>(null);
  const bannerScrimRef = useRef<NsReactInstance | null>(null);
  const compactBarRef = useRef<NsReactInstance | null>(null);
  const bioRef = useRef<NsReactInstance | null>(null);
  const avatarRingRef = useRef<NsReactInstance | null>(null);
  const followBtnRef = useRef<NsReactInstance | null>(null);
  const closingRef = useRef(false);
  const headerCollapsedRef = useRef(false);
  const lastHeaderToggleMsRef = useRef(0);
  const internalRef = useRef<NativeCollectionViewHandle<PostCvItem>>(null);
  const cvRef = collectionRef ?? internalRef;
  const postsRef = useRef<BskyPost[]>([]);
  const offlineRef = useRef(false);

  const [profile, setProfile] = useState<BskyAuthor | null>(null);
  const [filter, setFilter] = useState<ProfileFilter>('posts_no_replies');
  const [following, setFollowing] = useState(false);
  const [loading, setLoading] = useState(true);

  const expandedBioHeight = useMemo(
    () => estimateExpandedBioHeight(profile?.description),
    [profile?.description],
  );
  const expandedBioHeightRef = useRef(expandedBioHeight);
  expandedBioHeightRef.current = expandedBioHeight;

  const setHeaderCollapsed = useCallback(
    (nextCollapsed: boolean, force = false) => {
      if (!force && headerCollapsedRef.current === nextCollapsed) return;
      headerCollapsedRef.current = nextCollapsed;
      lastHeaderToggleMsRef.current = Date.now();
      if (!host) return;

      const targetBioH = nextCollapsed ? 0 : expandedBioHeightRef.current;
      animateBatch(host, [
        {
          instance: bannerRef.current,
          spec: {
            ...SPRING_SHEET,
            fill: 'forwards',
            to: { height: nextCollapsed ? BANNER_COLLAPSED_H : BANNER_EXPANDED_H },
          },
        },
        {
          instance: bannerImgRef.current,
          spec: {
            ...SPRING_SHEET,
            fill: 'forwards',
            to: {
              scaleX: nextCollapsed ? 1.12 : 1,
              scaleY: nextCollapsed ? 1.12 : 1,
              translateY: nextCollapsed ? -12 : 0,
            },
          },
        },
        {
          instance: bannerScrimRef.current,
          spec: {
            kind: 'timing',
            durationMs: nextCollapsed ? 220 : 180,
            curve: 'easeOut',
            fill: 'forwards',
            to: { opacity: nextCollapsed ? 0.62 : 0 },
          },
        },
        {
          instance: compactBarRef.current,
          spec: {
            ...SPRING_SHEET,
            delayMs: nextCollapsed ? 50 : 0,
            fill: 'forwards',
            to: {
              opacity: nextCollapsed ? 1 : 0,
              translateY: nextCollapsed ? 0 : 12,
            },
          },
        },
        {
          instance: bioRef.current,
          spec: {
            ...SPRING_SHEET,
            fill: 'forwards',
            to: {
              height: targetBioH,
              opacity: nextCollapsed ? 0 : 1,
              translateY: nextCollapsed ? -16 : 0,
            },
          },
        },
        {
          instance: avatarRingRef.current,
          spec: {
            ...SPRING_SHEET,
            fill: 'forwards',
            to: {
              scaleX: nextCollapsed ? 0.48 : 1,
              scaleY: nextCollapsed ? 0.48 : 1,
              translateX: nextCollapsed ? -22 : 0,
              translateY: nextCollapsed ? -76 : 0,
            },
          },
        },
      ]);
    },
    [host],
  );

  const handleFeedScroll = useCallback(
    (ev: CollectionScrollEvent) => {
      const now = Date.now();
      if (now - lastHeaderToggleMsRef.current < COLLAPSE_TOGGLE_COOLDOWN_MS) return;
      if (!headerCollapsedRef.current && ev.offsetY >= COLLAPSE_SCROLL_THRESHOLD_DP) {
        // Avoid collapsing on very short lists where enlarging the viewport immediately resets offsetY to 0.
        if (postsRef.current.length >= 4 || ev.offsetY >= 120) {
          setHeaderCollapsed(true);
        }
      } else if (headerCollapsedRef.current && ev.offsetY <= EXPAND_SCROLL_THRESHOLD_DP) {
        setHeaderCollapsed(false);
      }
    },
    [setHeaderCollapsed],
  );

  const handleCompactHeaderTap = useCallback(() => {
    if (!headerCollapsedRef.current) return;
    cvRef.current?.scrollToIndex(0, true);
    setHeaderCollapsed(false);
  }, [cvRef, setHeaderCollapsed]);

  useEffect(() => {
    if (!host) return;
    // When hosted inside <NavigationStack>, native Fragment / NSA1 stack transitions own screen motion.
    if (showBackHeader && !nav) {
      animateInstance(host, rootRef.current, {
        ...SPRING_SCREEN,
        fill: 'forwards',
        from: { translateX: 140, scaleX: 0.96, scaleY: 0.96, opacity: 0 },
        to: { translateX: 0, scaleX: 1, scaleY: 1, opacity: 1 },
      });
    }
    // Reset header to expanded when switching actors
    headerCollapsedRef.current = false;
    animateInstance(host, avatarRingRef.current, {
      ...SPRING_BOUNCY,
      delayMs: showBackHeader ? 70 : 0,
      fill: 'both',
      from: { scaleX: 0.55, scaleY: 0.55, translateX: 0, translateY: 0, opacity: 0 },
      to: { scaleX: 1, scaleY: 1, translateX: 0, translateY: 0, opacity: 1 },
    });
  }, [host, nav, showBackHeader, actor]);

  const handleAnimatedBack = useCallback(() => {
    if (!onBack || closingRef.current) return;
    closingRef.current = true;
    if (!host || nav) {
      onBack();
      return;
    }
    animateInstance(host, rootRef.current, {
      kind: 'timing',
      durationMs: 150,
      curve: 'easeIn',
      fill: 'forwards',
      from: { translateX: 0, opacity: 1 },
      to: { translateX: 160, opacity: 0 },
    });
    setTimeout(onBack, 155);
  }, [host, nav, onBack]);

  const templates = useMemo(() => buildPostTemplates(palette, compact), [palette, compact]);

  useEffect(() => {
    let active = true;
    void (async () => {
      let fetched: BskyAuthor;
      try {
        fetched = await fetchProfile(actor, appStore.session);
      } catch {
        fetched =
          getFallbackAuthors().find((a) => a.handle === actor || a.did === actor) ??
          getFallbackAuthors()[0]!;
      }
      if (!active) return;
      setProfile(fetched);
      const override = appStore.getFollowOverride(fetched.did);
      setFollowing(override !== undefined ? override : Boolean(fetched.viewer?.following));
    })();
    return () => {
      active = false;
    };
  }, [actor]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    void (async () => {
      let posts: BskyPost[] = [];
      offlineRef.current = false;
      try {
        const res = await fetchAuthorFeed(actor, filter, 20);
        posts = res.posts;
      } catch {
        offlineRef.current = true;
        posts = buildFallbackFeed(10);
      } finally {
        if (active) setLoading(false);
      }
      if (!active) return;
      postsRef.current = posts;
      cvRef.current?.setItems(
        posts.map((p) => toPostCvItem(p, palette, { loadRemoteImages: !offlineRef.current })),
      );
      if (!offlineRef.current) {
        prefetchPostImages(posts, 15);
      }
    })();
    return () => {
      active = false;
    };
  }, [actor, filter, palette, cvRef]);

  const handleToggleFollow = useCallback(() => {
    if (!profile) return;
    const next = !following;
    setFollowing(next);
    appStore.recordFollow(profile.did, next);
    onToast(next ? `Following @${profile.handle}` : `Unfollowed @${profile.handle}`);
  }, [following, onToast, profile]);

  const handleItemTap = useCallback(
    (ev: CollectionItemTapEvent<PostCvItem>) => {
      const post = postsRef.current[ev.index];
      if (post) onOpenThread(post);
    },
    [onOpenThread],
  );

  const handleItemAction = useCallback(
    (ev: CollectionItemActionEvent<PostCvItem>) => {
      const target = postsRef.current[ev.index];
      if (!target) return;
      const idx = ev.index;
      const patch = () =>
        cvRef.current?.updateItem(
          idx,
          toPostCvItem(target, palette, { loadRemoteImages: !offlineRef.current }),
        );

      switch (ev.action) {
        case 'photo0':
        case 'photo1':
        case 'photo2':
        case 'photo3': {
          const photoIdx = Number(ev.action.slice(5)) || 0;
          const imgs = target.embed?.images;
          if (imgs && imgs.length > photoIdx) onOpenLightbox(imgs, photoIdx);
          return;
        }
        case 'reply':
          onOpenCompose({ replyTo: target });
          return;
        case 'like': {
          const next = !target.liked;
          target.liked = next;
          target.likeCount = Math.max(0, target.likeCount + (next ? 1 : -1));
          appStore.recordLike(target.uri, next);
          patch();
          if (appStore.session) {
            void toggleLikeRemote(appStore.session, target, next).catch(() => {});
          }
          return;
        }
        case 'repost': {
          const doRepost = () => {
            const next = !target.reposted;
            target.reposted = next;
            target.repostCount = Math.max(0, target.repostCount + (next ? 1 : -1));
            appStore.recordRepost(target.uri, next);
            patch();
            onToast(next ? 'Reposted' : 'Removed repost');
            if (appStore.session) {
              void toggleRepostRemote(appStore.session, target, next).catch(() => {});
            }
          };
          onOpenRepostSheet(target, doRepost);
          return;
        }
        case 'bookmark': {
          const saved = appStore.toggleBookmark(target.uri);
          target.bookmarked = saved;
          patch();
          onToast(saved ? 'Saved to bookmarks' : 'Removed bookmark');
          return;
        }
        case 'more': {
          onOpenMoreSheet(target, () => {
            const saved = appStore.toggleBookmark(target.uri);
            target.bookmarked = saved;
            patch();
            onToast(saved ? 'Saved to bookmarks' : 'Removed bookmark');
          });
          return;
        }
      }
    },
    [cvRef, onOpenCompose, onOpenLightbox, onOpenMoreSheet, onOpenRepostSheet, onToast, palette],
  );

  const handle = profile?.handle || actor;
  const displayName = profile?.displayName || handle;
  const statsText = `${formatCount(profile?.followersCount ?? 0) || '0'} followers  ·  ${formatCount(profile?.followsCount ?? 0) || '0'} following  ·  ${formatCount(profile?.postsCount ?? 0) || '0'} posts`;

  return (
    <View ref={rootRef} style={{ flex: 1, width: '100%', flexDirection: 'column', backgroundColor: palette.bg }}>
      {showBackHeader ? (
        <>
          <View
            style={{
              flexShrink: 0,
              height: 54,
              flexDirection: 'row',
              alignItems: 'center',
              paddingTop: 8,
              paddingBottom: 8,
              paddingLeft: 12,
              paddingRight: 14,
              backgroundColor: palette.bg,
            }}
          >
            <View
              onTap={handleAnimatedBack}
              style={{ width: 38, height: 38, alignItems: 'center', justifyContent: 'center', borderRadius: 19 }}
            >
              <Image src="res://ic_back" stretch="aspectFit" tintColor={palette.textPrimary} style={{ width: 22, height: 22 }} />
            </View>
            <Text
              text={displayName}
              style={{ flex: 1, fontSize: 18, fontWeight: 'bold', color: palette.textPrimary, marginLeft: 8 }}
            />
          </View>
          <View style={{ width: '100%', height: 1, backgroundColor: palette.border }} />
        </>
      ) : null}

      {/* Collapsible Hero Banner + Bio + Overlapping Avatar */}
      <View style={{ flexShrink: 0, width: '100%', backgroundColor: palette.bg }}>
        {/* Banner shrinks smoothly 104dp -> 58dp on scroll */}
        <View
          ref={bannerRef}
          onTap={handleCompactHeaderTap}
          style={{
            width: '100%',
            height: BANNER_EXPANDED_H,
            backgroundColor: '#0F2D4F',
            overflow: 'hidden',
          }}
        >
          {profile?.banner ? (
            <Image
              ref={bannerImgRef}
              src={profile.banner}
              stretch="aspectFill"
              style={{ position: 'absolute', left: 0, top: 0, right: 0, bottom: 0 }}
            />
          ) : null}

          {/* Dark contrast scrim that fades in as banner collapses */}
          <View
            ref={bannerScrimRef}
            style={{
              position: 'absolute',
              left: 0,
              top: 0,
              right: 0,
              bottom: 0,
              backgroundColor: '#0B1220',
              opacity: 0,
            }}
          />

          {/* Compact sticky profile bar that slides in next to the docked circular avatar */}
          <View
            ref={compactBarRef}
            style={{
              position: 'absolute',
              left: 0,
              top: 0,
              right: 0,
              bottom: 0,
              flexDirection: 'row',
              alignItems: 'center',
              paddingLeft: 62,
              paddingRight: 14,
              opacity: 0,
            }}
          >
            <View style={{ flex: 1, flexDirection: 'column' }}>
              <Text
                text={displayName}
                style={{ fontSize: 15, fontWeight: 'bold', color: '#FFFFFF', maxLines: 1 }}
              />
              <Text
                text={`@${handle}  ·  ${formatCount(profile?.followersCount ?? 0) || '0'} followers`}
                style={{ fontSize: 12, color: '#CBD5E1', marginTop: 1, maxLines: 1 }}
              />
            </View>
            {showBackHeader ? (
              <View
                onTap={() => {
                  if (!headerCollapsedRef.current) return;
                  handleToggleFollow();
                }}
                style={{
                  backgroundColor: following ? palette.surfaceElevated : palette.accent,
                  borderRadius: 14,
                  paddingTop: 5,
                  paddingBottom: 5,
                  paddingLeft: 12,
                  paddingRight: 12,
                  marginLeft: 8,
                }}
              >
                <Text
                  text={following ? 'Following ✓' : 'Follow'}
                  style={{
                    fontSize: 12,
                    fontWeight: 'bold',
                    color: following ? palette.textPrimary : '#FFFFFF',
                  }}
                />
              </View>
            ) : null}
          </View>
        </View>

        {/* Collapsible Bio + Stats Block (springs height -> 0 on scroll) */}
        <View
          ref={bioRef}
          style={{
            width: '100%',
            height: expandedBioHeight,
            overflow: 'hidden',
          }}
        >
          <View
            style={{
              flexDirection: 'row',
              justifyContent: 'flex-end',
              paddingTop: 8,
              paddingRight: 16,
              paddingLeft: 104,
              minHeight: 42,
            }}
          >
            {showBackHeader ? (
              <View
                ref={followBtnRef}
                onTap={() => {
                  animateInstance(host, followBtnRef.current, {
                    kind: 'keyframes',
                    durationMs: 280,
                    fill: 'forwards',
                    keyframes: [
                      { offset: 0, scaleX: 1, scaleY: 1 },
                      { offset: 0.35, scaleX: 0.85, scaleY: 0.85 },
                      { offset: 0.72, scaleX: 1.12, scaleY: 1.12 },
                      { offset: 1, scaleX: 1, scaleY: 1 },
                    ],
                  });
                  handleToggleFollow();
                }}
                style={{
                  backgroundColor: following ? palette.surfaceElevated : palette.accent,
                  borderRadius: 18,
                  paddingTop: 7,
                  paddingBottom: 7,
                  paddingLeft: 18,
                  paddingRight: 18,
                }}
              >
                <Text
                  text={following ? 'Following ✓' : 'Follow'}
                  style={{ fontSize: 13, fontWeight: 'bold', color: following ? palette.textPrimary : '#FFFFFF' }}
                />
              </View>
            ) : null}
          </View>

          <View style={{ paddingLeft: 16, paddingRight: 16, paddingBottom: 10 }}>
            <Text text={displayName} style={{ fontSize: 20, fontWeight: 'bold', color: palette.textPrimary, maxLines: 1 }} />
            <Text text={`@${handle}`} style={{ fontSize: 14, color: palette.textSecondary, marginTop: 2, maxLines: 1 }} />
            {profile?.description ? (
              <RichPostText
                text={profile.description}
                palette={palette}
                style={{ fontSize: 13, color: palette.textPrimary, marginTop: 6, maxLines: 3 }}
                onMentionTap={(handle) => onOpenProfile?.(handle)}
                onHashtagTap={(tag) => onOpenHashtag?.(tag)}
                onUrlTap={(url) => onToast(`Link: ${url}`)}
              />
            ) : null}
            <Text text={statsText} style={{ fontSize: 13, fontWeight: 'bold', color: palette.textSecondary, marginTop: 6, maxLines: 1 }} />
          </View>
        </View>

        {/* Overlapping Circular Avatar Ring (scales 1 -> 0.48 and docks inside shrunk 58dp banner) */}
        <View
          ref={avatarRingRef}
          onTap={handleCompactHeaderTap}
          style={{
            position: 'absolute',
            left: 16,
            top: 66,
            width: 78,
            height: 78,
            borderRadius: 39,
            backgroundColor: palette.bg,
            padding: 3,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <View
            style={{
              width: 72,
              height: 72,
              borderRadius: 36,
              backgroundColor: avatarColorForHandle(handle),
              alignItems: 'center',
              justifyContent: 'center',
              overflow: 'hidden',
            }}
          >
            {profile?.avatar ? (
              <Image
                src={profile.avatar}
                stretch="aspectFill"
                style={{ width: 72, height: 72, borderRadius: 36 }}
              />
            ) : (
              <Text
                text={safeInitial(displayName, handle)}
                style={{ fontSize: 26, fontWeight: 'bold', color: '#FFFFFF' }}
              />
            )}
          </View>
        </View>
      </View>

      {/* Segmented Filter Bar */}
      <View
        style={{
          flexShrink: 0,
          flexDirection: 'row',
          paddingTop: 4,
          paddingBottom: 8,
          paddingLeft: 14,
          paddingRight: 14,
          gap: 6,
          backgroundColor: palette.bg,
        }}
      >
        {FILTER_TABS.map((t) => {
          const active = t.key === filter;
          return (
            <View
              key={t.key}
              onTap={() => {
                if (t.key !== filter) {
                  setFilter(t.key);
                  cvRef.current?.scrollToIndex(0, false);
                  setHeaderCollapsed(false);
                }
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
                text={t.label}
                style={{ fontSize: 13, fontWeight: 'bold', color: active ? '#FFFFFF' : palette.textSecondary }}
              />
            </View>
          );
        })}
      </View>
      <View style={{ flexShrink: 0, width: '100%', height: 1, backgroundColor: palette.border }} />

      {/* Author Feed */}
      <View style={{ flexGrow: 1, flexShrink: 1, flexBasis: 0, height: 0, width: '100%' }}>
        <NativeCollectionView
          ref={cvRef}
          templates={templates}
          backgroundColor={palette.bg}
          recyclePoolSize={18}
          scrollThrottleMs={24}
          onItemTap={handleItemTap}
          onItemAction={handleItemAction}
          onScroll={handleFeedScroll}
        />
        {loading ? (
          <View style={{ position: 'absolute', left: 0, top: 20, right: 0, alignItems: 'center' }}>
            <View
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
              <Text text="Loading posts..." style={{ fontSize: 13, color: palette.textSecondary }} />
            </View>
          </View>
        ) : null}
      </View>
    </View>
  );
}
