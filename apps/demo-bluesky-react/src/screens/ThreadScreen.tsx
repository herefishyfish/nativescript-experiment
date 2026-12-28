import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Image,
  Text,
  TextField,
  View,
  useNsReactHost,
  useOptionalNavigation,
  type NsReactInstance,
} from '@ns-experiment/react';
import { attachDoubleTap } from '@ns-experiment/widget-gestures';
import {
  SPRING_BOUNCY,
  SPRING_SCREEN,
  animateInstance,
  useNativePulse,
} from '../services/animations.js';
import type {
  CollectionItemActionEvent,
  CollectionItemTapEvent,
} from '@ns-experiment/widget-collection-view';
import {
  NativeCollectionView,
  type NativeCollectionViewHandle,
} from '../components/NativeCollectionView.js';
import { NativeActivityIndicator, RichPostText } from '../components/NativeWidgets.js';
import {
  buildThreadTemplates,
  toAnchorStatsCvItem,
  toPostCvItem,
  type ThreadCvItem,
} from '../components/collection-templates.js';
import type { BskyImageEmbed, BskyPost, BskyThreadNode, BskyVideoEmbed } from '../models/bluesky.js';
import {
  fetchPostThread,
  publishPost,
  toggleLikeRemote,
  toggleRepostRemote,
} from '../services/atproto.js';
import { buildFallbackThread } from '../services/fixtures.js';
import { prefetchPostImages } from '../services/image-prefetch.js';
import { appStore } from '../services/store.js';
import {
  avatarColorForHandle,
  formatCount,
  formatRelativeTime,
  safeInitial,
  type ThemePalette,
} from '../services/theme.js';

type ThreadRow =
  | { kind: 'node'; node: BskyThreadNode; showThreadLine: boolean }
  | { kind: 'anchorStats'; post: BskyPost };

export interface ThreadScreenProps {
  readonly post: BskyPost;
  readonly palette: ThemePalette;
  readonly compact: boolean;
  readonly onBack: () => void;
  readonly onOpenThread: (post: BskyPost) => void;
  readonly onOpenProfile: (actor: string) => void;
  readonly onOpenHashtag?: (hashtag: string) => void;
  readonly onOpenLightbox: (images: BskyImageEmbed[], index: number) => void;
  readonly onOpenVideo?: (video: BskyVideoEmbed, post?: BskyPost) => void;
  readonly onOpenCompose: (opts: { replyTo?: BskyPost; quoteTo?: BskyPost }) => void;
  readonly onOpenRepostSheet: (post: BskyPost, onToggleRepost: () => void) => void;
  readonly onOpenMoreSheet: (post: BskyPost, onToggleBookmark: () => void) => void;
  readonly onTriggerBurst?: (kind: 'like' | 'repost') => void;
  readonly onToast: (msg: string) => void;
}

export function ThreadScreen({
  post: anchorPost,
  palette,
  compact,
  onBack,
  onOpenThread,
  onOpenProfile,
  onOpenHashtag,
  onOpenLightbox,
  onOpenVideo,
  onOpenCompose,
  onOpenRepostSheet,
  onOpenMoreSheet,
  onTriggerBurst,
  onToast,
}: ThreadScreenProps) {
  const host = useNsReactHost();
  const nav = useOptionalNavigation();
  const rootRef = useRef<NsReactInstance | null>(null);
  const anchorCardRef = useRef<NsReactInstance | null>(null);
  const anchorLikeRef = useRef<NsReactInstance | null>(null);
  const loadingPillRef = useRef<NsReactInstance | null>(null);
  const closingRef = useRef(false);
  const cvRef = useRef<NativeCollectionViewHandle<ThreadCvItem>>(null);
  const rowsRef = useRef<ThreadRow[]>([]);
  const offlineRef = useRef(false);
  const [loading, setLoading] = useState(true);
  const [replyText, setReplyText] = useState('');
  const [sending, setSending] = useState(false);
  const [anchorLiked, setAnchorLiked] = useState(anchorPost.liked);
  const [anchorLikeCount, setAnchorLikeCount] = useState(anchorPost.likeCount);
  const [anchorReposted, setAnchorReposted] = useState(anchorPost.reposted);
  const [anchorRepostCount, setAnchorRepostCount] = useState(anchorPost.repostCount);
  const [anchorBookmarked, setAnchorBookmarked] = useState(anchorPost.bookmarked);

  const toggleAnchorLike = useCallback(
    (forceLike = false) => {
      const nextLiked = forceLike ? true : !anchorPost.liked;
      const changed = nextLiked !== anchorPost.liked;
      if (changed) {
        anchorPost.liked = nextLiked;
        anchorPost.likeCount = Math.max(0, anchorPost.likeCount + (nextLiked ? 1 : -1));
        appStore.recordLike(anchorPost.uri, nextLiked);
        setAnchorLiked(nextLiked);
        setAnchorLikeCount(anchorPost.likeCount);
        if (appStore.session) {
          void toggleLikeRemote(appStore.session, anchorPost, nextLiked)
            .then((uri) => {
              anchorPost.likeUri = uri;
            })
            .catch(() => {});
        }
      }
      if (nextLiked) {
        onTriggerBurst?.('like');
        animateInstance(host, anchorLikeRef.current, {
          ...SPRING_BOUNCY,
          fill: 'forwards',
          from: { scaleX: 1.45, scaleY: 1.45 },
          to: { scaleX: 1, scaleY: 1 },
        });
      }
    },
    [anchorPost, host, onTriggerBurst],
  );

  const toggleAnchorLikeRef = useRef(toggleAnchorLike);
  toggleAnchorLikeRef.current = toggleAnchorLike;

  // Attach real native 0xA8 doubleTap gesture onto the thread anchor card -> Like + CelebrationFx burst!
  useEffect(() => {
    const card = anchorCardRef.current;
    if (!host || !card) return;
    const dispose = attachDoubleTap(host, card.id, () => {
      toggleAnchorLikeRef.current(true);
    });
    host.hostConfig.flush();
    return () => {
      dispose();
      host.hostConfig.flush();
    };
  }, [host]);

  // When hosted inside <NavigationStack>, native Fragment / NSA1 stack transitions own screen motion.
  useEffect(() => {
    if (!host || nav) return;
    const h = animateInstance(host, rootRef.current, {
      ...SPRING_SCREEN,
      fill: 'forwards',
      from: { translateX: 140, scaleX: 0.96, scaleY: 0.96, opacity: 0 },
      to: { translateX: 0, scaleX: 1, scaleY: 1, opacity: 1 },
    });
    return () => {
      h?.cancel({ commit: true });
      host.kernel.flush();
    };
  }, [host, nav]);

  useNativePulse(loadingPillRef, loading, 0.45, 1.0, 620);

  const handleAnimatedBack = useCallback(() => {
    if (closingRef.current) return;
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

  const templates = useMemo(() => buildThreadTemplates(palette, compact), [palette, compact]);

  const rowToCvItem = useCallback(
    (row: ThreadRow): ThreadCvItem => {
      if (row.kind === 'anchorStats') {
        return toAnchorStatsCvItem(row.post);
      }
      return toPostCvItem(row.node.post, palette, {
        indentLevel: row.node.depth,
        isAnchor: row.node.isAnchor,
        showThreadLine: row.showThreadLine,
        loadRemoteImages: !offlineRef.current,
      });
    },
    [palette],
  );

  const loadThread = useCallback(async () => {
    setLoading(true);
    let nodes: BskyThreadNode[] = [];
    offlineRef.current = false;
    try {
      nodes = await fetchPostThread(anchorPost.uri, 6);
    } catch {
      offlineRef.current = true;
      nodes = buildFallbackThread(anchorPost, 12);
    } finally {
      setLoading(false);
    }
    if (nodes.length === 0) {
      nodes = [{ post: anchorPost, depth: 0, isAnchor: true }];
    }
    const built: ThreadRow[] = [];
    for (let i = 0; i < nodes.length; i++) {
      const node = nodes[i]!;
      if (node.isAnchor) {
        // Anchor post is rendered directly above the list with FormattedString rich text & 0xA8 doubleTap!
        continue;
      }
      const nextNode = nodes[i + 1];
      const showThreadLine = Boolean(nextNode && !nextNode.isAnchor && nextNode.depth > node.depth);
      built.push({ kind: 'node', node, showThreadLine });
    }
    rowsRef.current = built;
    cvRef.current?.setItems(built.map(rowToCvItem));
    if (!offlineRef.current) {
      prefetchPostImages(
        nodes.map((n) => n.post),
        20,
      );
    }
  }, [anchorPost, rowToCvItem]);

  useEffect(() => {
    void loadThread();
  }, [loadThread]);

  const handleItemTap = useCallback(
    (ev: CollectionItemTapEvent<ThreadCvItem>) => {
      const row = rowsRef.current[ev.index];
      if (!row || row.kind !== 'node') return;
      if (row.node.post.uri === anchorPost.uri) return;
      onOpenThread(row.node.post);
    },
    [anchorPost.uri, onOpenThread],
  );

  const handleItemAction = useCallback(
    (ev: CollectionItemActionEvent<ThreadCvItem>) => {
      const row = rowsRef.current[ev.index];
      if (!row || row.kind !== 'node') return;
      const target = row.node.post;
      const idx = ev.index;
      const patch = () => cvRef.current?.updateItem(idx, rowToCvItem(row));

      switch (ev.action) {
        case 'profile':
          onOpenProfile(target.author.handle || target.author.did);
          return;
        case 'photo0':
        case 'photo1':
        case 'photo2':
        case 'photo3': {
          const photoIdx = Number(ev.action.slice(5)) || 0;
          const imgs = target.embed?.images;
          if (imgs && imgs.length > photoIdx) {
            onOpenLightbox(imgs, photoIdx);
          }
          return;
        }
        case 'video': {
          const vid = target.embed?.video;
          if (vid) {
            onOpenVideo?.(vid, target);
          }
          return;
        }
        case 'reply':
          onOpenCompose({ replyTo: target });
          return;
        case 'like': {
          const nextLiked = !target.liked;
          target.liked = nextLiked;
          target.likeCount = Math.max(0, target.likeCount + (nextLiked ? 1 : -1));
          appStore.recordLike(target.uri, nextLiked);
          patch();
          if (appStore.session) {
            void toggleLikeRemote(appStore.session, target, nextLiked)
              .then((uri) => {
                target.likeUri = uri;
              })
              .catch(() => {});
          }
          return;
        }
        case 'repost': {
          const doRepost = () => {
            const nextReposted = !target.reposted;
            target.reposted = nextReposted;
            target.repostCount = Math.max(0, target.repostCount + (nextReposted ? 1 : -1));
            appStore.recordRepost(target.uri, nextReposted);
            patch();
            onToast(nextReposted ? 'Reposted to your feed' : 'Removed repost');
            if (appStore.session) {
              void toggleRepostRemote(appStore.session, target, nextReposted)
                .then((uri) => {
                  target.repostUri = uri;
                })
                .catch(() => {});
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
    [onOpenCompose, onOpenLightbox, onOpenMoreSheet, onOpenProfile, onOpenRepostSheet, onOpenVideo, onToast, rowToCvItem],
  );

  const handleQuickReply = useCallback(async () => {
    const text = replyText.trim();
    if (!text || sending) return;
    setSending(true);
    try {
      const session = appStore.session;
      if (session) {
        await publishPost(session, text, anchorPost);
      }
      const localReply: BskyPost = {
        uri: `at://local/app.bsky.feed.post/reply-${Date.now()}`,
        cid: `local-${Date.now()}`,
        author: {
          did: session?.did || 'did:plc:guest',
          handle: session?.handle || 'guest.bsky.social',
          displayName: session?.handle || 'You (Preview)',
        },
        text,
        createdAt: new Date().toISOString(),
        replyCount: 0,
        repostCount: 0,
        likeCount: 0,
        quoteCount: 0,
        liked: false,
        reposted: false,
        bookmarked: false,
      };
      const newRow: ThreadRow = {
        kind: 'node',
        node: { post: localReply, depth: 1, isAnchor: false },
        showThreadLine: false,
      };
      rowsRef.current = [...rowsRef.current, newRow];
      cvRef.current?.appendItems([rowToCvItem(newRow)]);
      setReplyText('');
      onToast(session ? 'Reply posted to Bluesky' : 'Reply added to preview thread');
    } catch (err) {
      onToast(`Reply failed: ${String((err as Error)?.message ?? err)}`);
    } finally {
      setSending(false);
    }
  }, [anchorPost, onToast, replyText, rowToCvItem, sending]);

  return (
    <View ref={rootRef} style={{ flex: 1, width: '100%', flexDirection: 'column', backgroundColor: palette.bg }}>
      {/* Header */}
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
          borderWidth: 0,
        }}
      >
        <View
          onTap={handleAnimatedBack}
          style={{ width: 38, height: 38, alignItems: 'center', justifyContent: 'center', borderRadius: 19 }}
        >
          <Image src="res://ic_back" stretch="aspectFit" tintColor={palette.textPrimary} style={{ width: 22, height: 22 }} />
        </View>
        <Text
          text="Post"
          style={{ flex: 1, fontSize: 19, fontWeight: 'bold', color: palette.textPrimary, marginLeft: 8 }}
        />
        <View
          onTap={() => onOpenCompose({ replyTo: anchorPost })}
          style={{
            backgroundColor: palette.accent,
            borderRadius: 18,
            paddingTop: 7,
            paddingBottom: 7,
            paddingLeft: 16,
            paddingRight: 16,
          }}
        >
          <Text text="Reply" style={{ fontSize: 13, fontWeight: 'bold', color: '#FFFFFF' }} />
        </View>
      </View>
      <View style={{ flexShrink: 0, width: '100%', height: 1, backgroundColor: palette.border }} />

      {/* Anchor Post Hero Card — FormattedString rich spans + native 0xA8 doubleTap Like */}
      <View
        ref={anchorCardRef}
        testID="thread-anchor-card"
        style={{
          flexShrink: 0,
          width: '100%',
          backgroundColor: palette.surface,
          paddingTop: 12,
          paddingBottom: 10,
          paddingLeft: 14,
          paddingRight: 14,
          flexDirection: 'column',
          gap: 8,
        }}
      >
        <View
          onTap={() => onOpenProfile(anchorPost.author.handle || anchorPost.author.did)}
          style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}
        >
          <View
            style={{
              width: 40,
              height: 40,
              borderRadius: 20,
              backgroundColor: avatarColorForHandle(anchorPost.author.handle),
              alignItems: 'center',
              justifyContent: 'center',
              overflow: 'hidden',
              flexShrink: 0,
            }}
          >
            {anchorPost.author.avatar ? (
              <Image
                src={anchorPost.author.avatar}
                stretch="aspectFill"
                style={{ width: 40, height: 40, borderRadius: 20 }}
              />
            ) : (
              <Text
                text={safeInitial(anchorPost.author.displayName, anchorPost.author.handle)}
                style={{ fontSize: 16, fontWeight: 'bold', color: '#FFFFFF' }}
              />
            )}
          </View>
          <View style={{ flex: 1, flexDirection: 'column' }}>
            <Text
              text={anchorPost.author.displayName || anchorPost.author.handle}
              style={{ fontSize: 15, fontWeight: 'bold', color: palette.textPrimary, maxLines: 1 }}
            />
            <Text
              text={`@${anchorPost.author.handle}${formatRelativeTime(anchorPost.createdAt) ? ` · ${formatRelativeTime(anchorPost.createdAt)}` : ''}`}
              style={{ fontSize: 12, color: palette.textSecondary, maxLines: 1 }}
            />
          </View>
        </View>

        {anchorPost.text ? (
          <RichPostText
            testID="thread-anchor-rich-text"
            text={anchorPost.text}
            palette={palette}
            style={{ fontSize: 16, color: palette.textPrimary, maxLines: 8 }}
            onMentionTap={(handle) => onOpenProfile(handle)}
            onHashtagTap={(tag) => onOpenHashtag?.(tag)}
            onUrlTap={(url) => onToast(`Link: ${url}`)}
          />
        ) : null}

        {anchorPost.embed?.images && anchorPost.embed.images.length > 0 ? (
          <View style={{ flexDirection: 'row', gap: 6, height: 112 }}>
            {anchorPost.embed.images.slice(0, 3).map((img, idx) => (
              <View
                key={`${img.thumb}-${idx}`}
                onTap={() => onOpenLightbox(anchorPost.embed!.images!, idx)}
                style={{
                  flex: 1,
                  height: 112,
                  borderRadius: 10,
                  overflow: 'hidden',
                  borderWidth: 1,
                  borderColor: palette.border,
                  backgroundColor: palette.surfaceElevated,
                }}
              >
                <Image
                  src={img.thumb || img.fullsize}
                  stretch="aspectFill"
                  style={{ width: '100%', height: '100%' }}
                />
              </View>
            ))}
          </View>
        ) : null}

        {anchorPost.embed?.video?.playlist ? (
          <View
            onTap={() => onOpenVideo?.(anchorPost.embed!.video!, anchorPost)}
            style={{
              height: 156,
              borderRadius: 12,
              overflow: 'hidden',
              borderWidth: 1,
              borderColor: palette.border,
              backgroundColor: '#0F172A',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            {anchorPost.embed.video.thumbnail ? (
              <Image
                src={anchorPost.embed.video.thumbnail}
                stretch="aspectFill"
                style={{ position: 'absolute', left: 0, top: 0, right: 0, bottom: 0 }}
              />
            ) : null}
            <View
              style={{
                width: 50,
                height: 50,
                borderRadius: 25,
                backgroundColor: '#B8000000',
                borderWidth: 2,
                borderColor: '#CCFFFFFF',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Image src="res://ic_play" stretch="aspectFit" tintColor="#FFFFFF" style={{ width: 24, height: 24 }} />
            </View>
          </View>
        ) : null}

        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-between',
            paddingTop: 4,
          }}
        >
          <Text
            text={`${formatCount(anchorPost.replyCount) || '0'} Replies · ${formatCount(anchorRepostCount) || '0'} Reposts · ${formatCount(anchorLikeCount) || '0'} Likes`}
            style={{ fontSize: 12, fontWeight: 'bold', color: palette.textSecondary, flex: 1 }}
          />
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
            <View
              onTap={() => onOpenCompose({ replyTo: anchorPost })}
              style={{ padding: 4 }}
            >
              <Image
                src="res://ic_reply"
                stretch="aspectFit"
                tintColor={palette.textSecondary}
                style={{ width: 18, height: 18 }}
              />
            </View>
            <View
              onTap={() => {
                const doRepost = () => {
                  const next = !anchorPost.reposted;
                  anchorPost.reposted = next;
                  anchorPost.repostCount = Math.max(0, anchorPost.repostCount + (next ? 1 : -1));
                  appStore.recordRepost(anchorPost.uri, next);
                  setAnchorReposted(next);
                  setAnchorRepostCount(anchorPost.repostCount);
                  if (next) onTriggerBurst?.('repost');
                  onToast(next ? 'Reposted to your feed' : 'Removed repost');
                  if (appStore.session) {
                    void toggleRepostRemote(appStore.session, anchorPost, next).catch(() => {});
                  }
                };
                onOpenRepostSheet(anchorPost, doRepost);
              }}
              style={{ padding: 4 }}
            >
              <Image
                src="res://ic_repost"
                stretch="aspectFit"
                tintColor={anchorReposted ? palette.repost : palette.textSecondary}
                style={{ width: 18, height: 18 }}
              />
            </View>
            <View
              ref={anchorLikeRef}
              onTap={() => toggleAnchorLike(false)}
              style={{ padding: 4 }}
            >
              <Image
                src={anchorLiked ? 'res://ic_heart_filled' : 'res://ic_heart'}
                stretch="aspectFit"
                tintColor={anchorLiked ? palette.like : palette.textSecondary}
                style={{ width: 18, height: 18 }}
              />
            </View>
            <View
              onTap={() => {
                const saved = appStore.toggleBookmark(anchorPost.uri);
                anchorPost.bookmarked = saved;
                setAnchorBookmarked(saved);
                onToast(saved ? 'Saved to bookmarks' : 'Removed bookmark');
              }}
              style={{ padding: 4 }}
            >
              <Image
                src={anchorBookmarked ? 'res://ic_bookmark_filled' : 'res://ic_bookmark'}
                stretch="aspectFit"
                tintColor={anchorBookmarked ? palette.accent : palette.textSecondary}
                style={{ width: 18, height: 18 }}
              />
            </View>
          </View>
        </View>
      </View>
      <View style={{ flexShrink: 0, width: '100%', height: 1, backgroundColor: palette.border }} />

      {/* Thread Replies List */}
      <View style={{ flexGrow: 1, flexShrink: 1, flexBasis: 0, height: 0, width: '100%' }}>
        <NativeCollectionView
          ref={cvRef}
          templates={templates}
          backgroundColor={palette.bg}
          recyclePoolSize={22}
          onItemTap={handleItemTap}
          onItemAction={handleItemAction}
        />
        {loading ? (
          <View
            style={{
              position: 'absolute',
              left: 0,
              top: 24,
              right: 0,
              alignItems: 'center',
            }}
          >
            <View
              ref={loadingPillRef}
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
              <Text text="Loading thread..." style={{ fontSize: 13, color: palette.textSecondary }} />
            </View>
          </View>
        ) : null}
      </View>

      {/* Quick Reply Bar */}
      <View style={{ flexShrink: 0, width: '100%', height: 1, backgroundColor: palette.border }} />
      <View
        style={{
          flexShrink: 0,
          height: 56,
          flexDirection: 'row',
          alignItems: 'center',
          gap: 10,
          paddingTop: 8,
          paddingBottom: 8,
          paddingLeft: 12,
          paddingRight: 12,
          backgroundColor: palette.bg,
        }}
      >
        <TextField
          text={replyText}
          hint="Write your reply..."
          hintColor={palette.textMuted}
          onTextChange={(ev) => setReplyText(String(ev.value ?? ''))}
          onReturnPress={() => {
            void handleQuickReply();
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
            void handleQuickReply();
          }}
          style={{
            backgroundColor: palette.accent,
            borderRadius: 18,
            paddingTop: 9,
            paddingBottom: 9,
            paddingLeft: 16,
            paddingRight: 16,
            opacity: replyText.trim().length > 0 && !sending ? 1 : 0.5,
          }}
        >
          <Text text={sending ? '...' : 'Reply'} style={{ fontSize: 13, fontWeight: 'bold', color: '#FFFFFF' }} />
        </View>
      </View>
    </View>
  );
}
