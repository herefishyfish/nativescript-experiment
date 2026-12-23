import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Image, Text, TextField, View, useNsReactHost, type NsReactInstance } from '@ns-experiment/react';
import { SPRING_SCREEN, animateInstance, useNativePulse } from '../services/animations.js';
import type {
  CollectionItemActionEvent,
  CollectionItemTapEvent,
} from '@ns-experiment/widget-collection-view';
import {
  NativeCollectionView,
  type NativeCollectionViewHandle,
} from '../components/NativeCollectionView.js';
import {
  buildThreadTemplates,
  toAnchorStatsCvItem,
  toPostCvItem,
  type ThreadCvItem,
} from '../components/collection-templates.js';
import type { BskyImageEmbed, BskyPost, BskyThreadNode } from '../models/bluesky.js';
import {
  fetchPostThread,
  publishPost,
  toggleLikeRemote,
  toggleRepostRemote,
} from '../services/atproto.js';
import { buildFallbackThread } from '../services/fixtures.js';
import { prefetchPostImages } from '../services/image-prefetch.js';
import { appStore } from '../services/store.js';
import type { ThemePalette } from '../services/theme.js';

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
  readonly onOpenLightbox: (images: BskyImageEmbed[], index: number) => void;
  readonly onOpenCompose: (opts: { replyTo?: BskyPost; quoteTo?: BskyPost }) => void;
  readonly onOpenRepostSheet: (post: BskyPost, onToggleRepost: () => void) => void;
  readonly onOpenMoreSheet: (post: BskyPost, onToggleBookmark: () => void) => void;
  readonly onToast: (msg: string) => void;
}

export function ThreadScreen({
  post: anchorPost,
  palette,
  compact,
  onBack,
  onOpenThread,
  onOpenProfile,
  onOpenLightbox,
  onOpenCompose,
  onOpenRepostSheet,
  onOpenMoreSheet,
  onToast,
}: ThreadScreenProps) {
  const host = useNsReactHost();
  const rootRef = useRef<NsReactInstance | null>(null);
  const loadingPillRef = useRef<NsReactInstance | null>(null);
  const closingRef = useRef(false);
  const cvRef = useRef<NativeCollectionViewHandle<ThreadCvItem>>(null);
  const rowsRef = useRef<ThreadRow[]>([]);
  const offlineRef = useRef(false);
  const [loading, setLoading] = useState(true);
  const [replyText, setReplyText] = useState('');
  const [sending, setSending] = useState(false);

  useEffect(() => {
    if (!host) return;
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
  }, [host]);

  useNativePulse(loadingPillRef, loading, 0.45, 1.0, 620);

  const handleAnimatedBack = useCallback(() => {
    if (closingRef.current) return;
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
      const nextNode = nodes[i + 1];
      const showThreadLine = Boolean(!node.isAnchor && nextNode && nextNode.depth > node.depth);
      built.push({ kind: 'node', node, showThreadLine });
      if (node.isAnchor) {
        built.push({ kind: 'anchorStats', post: node.post });
      }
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
    [onOpenCompose, onOpenLightbox, onOpenMoreSheet, onOpenProfile, onOpenRepostSheet, onToast, rowToCvItem],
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

      {/* Thread List */}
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
