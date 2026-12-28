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
  SPRING_SCREEN,
  animateInstance,
} from '../services/animations.js';
import type {
  CollectionItemActionEvent,
  CollectionItemTapEvent,
  CollectionScrollLinkBinding,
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
import type { BskyAuthor, BskyImageEmbed, BskyPost, BskyVideoEmbed } from '../models/bluesky.js';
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
  readonly onOpenVideo?: (video: BskyVideoEmbed, post?: BskyPost) => void;
  readonly onOpenCompose: (opts: { replyTo?: BskyPost; quoteTo?: BskyPost }) => void;
  readonly onOpenRepostSheet: (post: BskyPost, onToggleRepost: () => void) => void;
  readonly onOpenMoreSheet: (post: BskyPost, onToggleBookmark: () => void) => void;
  readonly onToast: (msg: string) => void;
  readonly collectionRef?: React.RefObject<NativeCollectionViewHandle<PostCvItem> | null>;
}

const BANNER_EXPANDED_H = 104;
const BANNER_COLLAPSED_H = 58;
const BANNER_COLLAPSE_DELTA = BANNER_EXPANDED_H - BANNER_COLLAPSED_H;
const FILTER_BAR_H = 46;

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
  onOpenVideo,
  onOpenCompose,
  onOpenRepostSheet,
  onOpenMoreSheet,
  onToast,
  collectionRef,
}: ProfileViewProps) {
  const host = useNsReactHost();
  const nav = useOptionalNavigation();
  const rootRef = useRef<NsReactInstance | null>(null);
  const bannerClipRef = useRef<NsReactInstance | null>(null);
  const bannerImgRef = useRef<NsReactInstance | null>(null);
  const bannerScrimRef = useRef<NsReactInstance | null>(null);
  const compactBarRef = useRef<NsReactInstance | null>(null);
  const bioRef = useRef<NsReactInstance | null>(null);
  const filterBarWrapRef = useRef<NsReactInstance | null>(null);
  const avatarRingRef = useRef<NsReactInstance | null>(null);
  const followBtnRef = useRef<NsReactInstance | null>(null);
  const closingRef = useRef(false);
  const internalRef = useRef<NativeCollectionViewHandle<PostCvItem>>(null);
  const cvRef = collectionRef ?? internalRef;
  const postsRef = useRef<BskyPost[]>([]);
  const cursorRef = useRef<string | undefined>(undefined);
  const loadingMoreRef = useRef(false);
  const feedReqSeqRef = useRef(0);
  const offlineRef = useRef(false);
  const paletteRef = useRef(palette);
  paletteRef.current = palette;

  const [profile, setProfile] = useState<BskyAuthor | null>(null);
  const [filter, setFilter] = useState<ProfileFilter>('posts_no_replies');
  const [following, setFollowing] = useState(false);
  const [loading, setLoading] = useState(true);

  const expandedBioHeight = useMemo(
    () => estimateExpandedBioHeight(profile?.description),
    [profile?.description],
  );
  const headerTotalHeight = BANNER_EXPANDED_H + expandedBioHeight + FILTER_BAR_H;
  const collapseRangeDp = BANNER_COLLAPSE_DELTA + expandedBioHeight;

  // Bind every header element directly to the native RecyclerView scroll offset on the Android UI thread
  // (1:1 finger-locked 90Hz transforms with 0 JS round-trips and 0 layout passes during scroll).
  useEffect(() => {
    const links: CollectionScrollLinkBinding[] = [];
    const pushLink = (
      inst: NsReactInstance | null,
      binding: Omit<CollectionScrollLinkBinding, 'targetNodeId'>,
    ) => {
      if (inst && inst.id) {
        links.push({ targetNodeId: Number(inst.id), ...binding });
      }
    };

    pushLink(bioRef.current, {
      inputStartDp: 0,
      inputEndDp: collapseRangeDp,
      translateY: [0, -collapseRangeDp],
    });
    pushLink(bioRef.current, {
      inputStartDp: 0,
      inputEndDp: Math.max(1, collapseRangeDp * 0.68),
      opacity: [1, 0],
    });
    pushLink(filterBarWrapRef.current, {
      inputStartDp: 0,
      inputEndDp: collapseRangeDp,
      translateY: [0, -collapseRangeDp],
    });
    pushLink(bannerClipRef.current, {
      inputStartDp: 0,
      inputEndDp: collapseRangeDp,
      translateY: [0, -BANNER_COLLAPSE_DELTA],
    });
    pushLink(bannerImgRef.current, {
      inputStartDp: 0,
      inputEndDp: collapseRangeDp,
      translateY: [0, 22],
      scaleX: [1, 1.1],
      scaleY: [1, 1.1],
    });
    pushLink(bannerScrimRef.current, {
      inputStartDp: 0,
      inputEndDp: collapseRangeDp,
      opacity: [0, 0.62],
    });
    pushLink(compactBarRef.current, {
      inputStartDp: collapseRangeDp * 0.55,
      inputEndDp: collapseRangeDp,
      opacity: [0, 1],
      translateY: [10, 0],
    });
    pushLink(avatarRingRef.current, {
      inputStartDp: 0,
      inputEndDp: collapseRangeDp,
      scaleX: [1, 0.48],
      scaleY: [1, 0.48],
      translateX: [0, -22],
      translateY: [0, -76],
    });

    if (links.length > 0) {
      cvRef.current?.setScrollLinks(links);
    }
  }, [collapseRangeDp, cvRef, profile?.banner]);

  const handleCompactHeaderTap = useCallback(() => {
    cvRef.current?.scrollToIndex(0, true);
  }, [cvRef]);

  useEffect(() => {
    cvRef.current?.scrollToIndex(0, false);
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
  }, [host, nav, showBackHeader, actor, cvRef]);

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

  const loadProfileFeed = useCallback(
    async (append: boolean, backgroundPrefetch = false) => {
      if (append && (loadingMoreRef.current || !cursorRef.current)) return;
      loadingMoreRef.current = append;
      const reqSeq = append ? feedReqSeqRef.current : ++feedReqSeqRef.current;

      if (!append) {
        cursorRef.current = undefined;
        setLoading(true);
      }

      const limit = append ? 35 : 40;
      let posts: BskyPost[] = [];
      let nextCursor: string | undefined;
      let offline = false;
      try {
        const res = await fetchAuthorFeed(actor, filter, limit, append ? cursorRef.current : undefined);
        posts = res.posts;
        nextCursor = res.cursor;
      } catch {
        if (append) {
          loadingMoreRef.current = false;
          return;
        }
        offline = true;
        posts = buildFallbackFeed(16);
        nextCursor = undefined;
      } finally {
        if (append) {
          loadingMoreRef.current = false;
        }
        if (reqSeq === feedReqSeqRef.current) {
          setLoading(false);
        }
      }

      if (reqSeq !== feedReqSeqRef.current) return;
      offlineRef.current = offline;
      cursorRef.current = nextCursor;

      if (append) {
        const seen = new Set(postsRef.current.map((p) => p.uri));
        const unique = posts.filter((p) => !seen.has(p.uri));
        if (unique.length > 0) {
          postsRef.current = [...postsRef.current, ...unique];
          cvRef.current?.appendItems(
            unique.map((p) => toPostCvItem(p, paletteRef.current, { loadRemoteImages: !offline })),
          );
          if (!offline) prefetchPostImages(unique, 28);
        }
      } else {
        postsRef.current = posts;
        cvRef.current?.setItems(
          posts.map((p) => toPostCvItem(p, paletteRef.current, { loadRemoteImages: !offline })),
        );
        if (!offline) {
          prefetchPostImages(posts, 30);
          if (nextCursor && !backgroundPrefetch) {
            void loadProfileFeed(true, true);
          }
        }
      }
    },
    [actor, cvRef, filter],
  );

  useEffect(() => {
    void loadProfileFeed(false);
  }, [loadProfileFeed]);

  // Re-skin existing rows on theme change without hitting the network again
  useEffect(() => {
    if (postsRef.current.length > 0) {
      cvRef.current?.setItems(
        postsRef.current.map((p) => toPostCvItem(p, palette, { loadRemoteImages: !offlineRef.current })),
      );
    }
  }, [cvRef, palette]);

  const handleLoadMore = useCallback(() => {
    void loadProfileFeed(true);
  }, [loadProfileFeed]);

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
        case 'video': {
          const vid = target.embed?.video;
          if (vid) onOpenVideo?.(vid, target);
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
    [cvRef, onOpenCompose, onOpenLightbox, onOpenMoreSheet, onOpenRepostSheet, onOpenVideo, onToast, palette],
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

      {/* Unified Scroll Canvas: full-height RecyclerView with clipToPadding=false + 1:1 UI-thread scroll-linked header */}
      <View style={{ flex: 1, width: '100%', flexDirection: 'column', overflow: 'hidden', backgroundColor: palette.bg }}>
        {/* Full-bleed Author Feed — top padding reserves exact header height and scrolls away 1:1 with items */}
        <NativeCollectionView
          ref={cvRef}
          templates={templates}
          backgroundColor={palette.bg}
          contentInsetTop={headerTotalHeight}
          loadMoreThreshold={14}
          recyclePoolSize={28}
          onItemTap={handleItemTap}
          onItemAction={handleItemAction}
          onLoadMore={handleLoadMore}
        />

        {loading ? (
          <View
            style={{
              position: 'absolute',
              left: 0,
              top: headerTotalHeight + 18,
              right: 0,
              alignItems: 'center',
            }}
          >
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

        {/* Bio + Stats Block — translates 1:1 with RecyclerView item 0 and fades smoothly behind sticky banner */}
        <View
          ref={bioRef}
          style={{
            position: 'absolute',
            left: 0,
            top: BANNER_EXPANDED_H,
            right: 0,
            height: expandedBioHeight,
            overflow: 'hidden',
            backgroundColor: palette.bg,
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

        {/* Sticky Segmented Filter Bar — moves 1:1 with list and pins flush at y=58dp below collapsed banner */}
        <View
          ref={filterBarWrapRef}
          style={{
            position: 'absolute',
            left: 0,
            top: BANNER_EXPANDED_H + expandedBioHeight,
            right: 0,
            height: FILTER_BAR_H,
            flexDirection: 'column',
            justifyContent: 'space-between',
            backgroundColor: palette.bg,
          }}
        >
          <View
            style={{
              flex: 1,
              flexDirection: 'row',
              alignItems: 'center',
              paddingTop: 4,
              paddingBottom: 7,
              paddingLeft: 14,
              paddingRight: 14,
              gap: 6,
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
          <View style={{ width: '100%', height: 1, backgroundColor: palette.border }} />
        </View>

        {/* Sticky Top Banner Overlay (rendered last so it always paints cleanly over bio & scrolling posts) */}
        <View
          ref={bannerClipRef}
          onTap={handleCompactHeaderTap}
          style={{
            position: 'absolute',
            left: 0,
            top: 0,
            right: 0,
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

          <View
            ref={compactBarRef}
            style={{
              position: 'absolute',
              left: 0,
              right: 0,
              bottom: 0,
              height: BANNER_COLLAPSED_H,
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
          </View>
        </View>

        {/* Overlapping Circular Avatar Ring — scales 1 -> 0.48 and docks inside shrunk 58dp banner 1:1 with scroll */}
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
    </View>
  );
}
