import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Image, Text, View, useNsReactHost, type NsReactInstance } from '@ns-experiment/react';
import { SPRING_BOUNCY, SPRING_SCREEN, animateInstance } from '../services/animations.js';
import type {
  CollectionItemActionEvent,
  CollectionItemTapEvent,
} from '@ns-experiment/widget-collection-view';
import {
  NativeCollectionView,
  type NativeCollectionViewHandle,
} from '../components/NativeCollectionView.js';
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
  readonly onOpenLightbox: (images: BskyImageEmbed[], index: number) => void;
  readonly onOpenCompose: (opts: { replyTo?: BskyPost; quoteTo?: BskyPost }) => void;
  readonly onOpenRepostSheet: (post: BskyPost, onToggleRepost: () => void) => void;
  readonly onOpenMoreSheet: (post: BskyPost, onToggleBookmark: () => void) => void;
  readonly onToast: (msg: string) => void;
  readonly collectionRef?: React.RefObject<NativeCollectionViewHandle<PostCvItem> | null>;
}

export function ProfileView({
  actor,
  palette,
  compact,
  showBackHeader = false,
  onBack,
  onOpenThread,
  onOpenLightbox,
  onOpenCompose,
  onOpenRepostSheet,
  onOpenMoreSheet,
  onToast,
  collectionRef,
}: ProfileViewProps) {
  const host = useNsReactHost();
  const rootRef = useRef<NsReactInstance | null>(null);
  const avatarRingRef = useRef<NsReactInstance | null>(null);
  const followBtnRef = useRef<NsReactInstance | null>(null);
  const closingRef = useRef(false);
  const internalRef = useRef<NativeCollectionViewHandle<PostCvItem>>(null);
  const cvRef = collectionRef ?? internalRef;
  const postsRef = useRef<BskyPost[]>([]);
  const offlineRef = useRef(false);

  const [profile, setProfile] = useState<BskyAuthor | null>(null);
  const [filter, setFilter] = useState<ProfileFilter>('posts_no_replies');
  const [following, setFollowing] = useState(false);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!host) return;
    if (showBackHeader) {
      animateInstance(host, rootRef.current, {
        ...SPRING_SCREEN,
        fill: 'forwards',
        from: { translateX: 140, scaleX: 0.96, scaleY: 0.96, opacity: 0 },
        to: { translateX: 0, scaleX: 1, scaleY: 1, opacity: 1 },
      });
    }
    animateInstance(host, avatarRingRef.current, {
      ...SPRING_BOUNCY,
      delayMs: showBackHeader ? 70 : 0,
      fill: 'both',
      from: { scaleX: 0.55, scaleY: 0.55, opacity: 0 },
      to: { scaleX: 1, scaleY: 1, opacity: 1 },
    });
  }, [host, showBackHeader, actor]);

  const handleAnimatedBack = useCallback(() => {
    if (!onBack || closingRef.current) return;
    closingRef.current = true;
    if (!host) {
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
  }, [host, onBack]);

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

      {/* Hero Banner + Overlapping Avatar */}
      <View style={{ flexShrink: 0, width: '100%', backgroundColor: palette.bg }}>
        <View style={{ width: '100%', height: 104, backgroundColor: '#0F2D4F' }}>
          {profile?.banner ? (
            <Image src={profile.banner} stretch="aspectFill" style={{ width: '100%', height: 104 }} />
          ) : null}
        </View>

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
          <Text text={displayName} style={{ fontSize: 20, fontWeight: 'bold', color: palette.textPrimary }} />
          <Text text={`@${handle}`} style={{ fontSize: 14, color: palette.textSecondary, marginTop: 2 }} />
          {profile?.description ? (
            <Text
              text={profile.description}
              style={{ fontSize: 13, color: palette.textPrimary, marginTop: 6, textWrap: true, maxLines: 3 }}
            />
          ) : null}
          <Text text={statsText} style={{ fontSize: 13, fontWeight: 'bold', color: palette.textSecondary, marginTop: 6 }} />
        </View>

        {/* Overlapping Circular Avatar Ring */}
        <View
          ref={avatarRingRef}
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
              onTap={() => setFilter(t.key)}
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
          onItemTap={handleItemTap}
          onItemAction={handleItemAction}
        />
        {loading ? (
          <View style={{ position: 'absolute', left: 0, top: 20, right: 0, alignItems: 'center' }}>
            <Text text="Loading posts..." style={{ fontSize: 13, color: palette.textSecondary }} />
          </View>
        ) : null}
      </View>
    </View>
  );
}
