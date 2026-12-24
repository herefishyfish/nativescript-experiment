import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Text,
  View,
  useNsReactHost,
  useOptionalNavigation,
  type NsReactInstance,
} from '@ns-experiment/react';
import { NativeTextView, RichPostText } from '../components/NativeWidgets.js';
import type { BskyPost } from '../models/bluesky.js';
import { SPRING_BOUNCY, SPRING_SHEET, animateInstance } from '../services/animations.js';
import { publishPost } from '../services/atproto.js';
import { appStore } from '../services/store.js';
import type { ThemePalette } from '../services/theme.js';

export interface ComposeScreenProps {
  readonly palette: ThemePalette;
  readonly replyTo?: BskyPost;
  readonly quoteTo?: BskyPost;
  readonly onCancel: () => void;
  readonly onPublished: (post: BskyPost, remote: boolean) => void;
  readonly onToast: (msg: string) => void;
}

export function ComposeScreen({
  palette,
  replyTo,
  quoteTo,
  onCancel,
  onPublished,
  onToast,
}: ComposeScreenProps) {
  const host = useNsReactHost();
  const nav = useOptionalNavigation();
  const rootRef = useRef<NsReactInstance | null>(null);
  const postBtnRef = useRef<NsReactInstance | null>(null);
  const closingRef = useRef(false);
  const [text, setText] = useState('');
  const [posting, setPosting] = useState(false);

  const remaining = 300 - text.length;
  const canPost = text.trim().length > 0 && remaining >= 0 && !posting;

  // When hosted inside <NavigationStack>, native modal Fragment / NSA1 transition owns screen motion.
  useEffect(() => {
    if (!host || nav) return;
    const h = animateInstance(host, rootRef.current, {
      ...SPRING_SHEET,
      fill: 'forwards',
      from: { translateY: 220, opacity: 0 },
      to: { translateY: 0, opacity: 1 },
    });
    return () => {
      h?.cancel({ commit: true });
      host.kernel.flush();
    };
  }, [host, nav]);

  useEffect(() => {
    if (!host || !canPost) return;
    animateInstance(host, postBtnRef.current, {
      ...SPRING_BOUNCY,
      fill: 'forwards',
      from: { scaleX: 0.86, scaleY: 0.86 },
      to: { scaleX: 1, scaleY: 1 },
    });
  }, [host, canPost]);

  const handleAnimatedCancel = useCallback(() => {
    if (closingRef.current) return;
    closingRef.current = true;
    if (!host || nav) {
      onCancel();
      return;
    }
    animateInstance(host, rootRef.current, {
      kind: 'timing',
      durationMs: 165,
      curve: 'easeIn',
      fill: 'forwards',
      from: { translateY: 0, opacity: 1 },
      to: { translateY: 240, opacity: 0 },
    });
    setTimeout(onCancel, 170);
  }, [host, nav, onCancel]);

  const handlePublish = useCallback(async () => {
    const body = text.trim();
    if (!body || remaining < 0 || posting) return;
    setPosting(true);
    try {
      const session = appStore.session;
      let uri = `at://local/app.bsky.feed.post/${Date.now()}`;
      let cid = `local-${Date.now()}`;
      let remote = false;
      if (session) {
        const res = await publishPost(session, body, replyTo, quoteTo);
        uri = res.uri;
        cid = res.cid;
        remote = true;
      }
      const created: BskyPost = {
        uri,
        cid,
        author: {
          did: session?.did || 'did:plc:guest',
          handle: session?.handle || 'guest.bsky.social',
          displayName: session?.handle || 'You (Preview)',
        },
        text: body,
        createdAt: new Date().toISOString(),
        replyCount: 0,
        repostCount: 0,
        likeCount: 0,
        quoteCount: 0,
        liked: false,
        reposted: false,
        bookmarked: false,
        replyParentAuthor: replyTo?.author.handle,
        embed: quoteTo
          ? {
              quote: {
                uri: quoteTo.uri,
                cid: quoteTo.cid,
                author: quoteTo.author,
                text: quoteTo.text,
                createdAt: quoteTo.createdAt,
              },
            }
          : undefined,
      };
      appStore.addLocalPost(created);
      onPublished(created, remote);
    } catch (err) {
      onToast(`Post failed: ${String((err as Error)?.message ?? err)}`);
    } finally {
      setPosting(false);
    }
  }, [onPublished, onToast, posting, quoteTo, remaining, replyTo, text]);

  return (
    <View ref={rootRef} style={{ flex: 1, width: '100%', flexDirection: 'column', backgroundColor: palette.bg }}>
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          paddingTop: 12,
          paddingBottom: 12,
          paddingLeft: 16,
          paddingRight: 16,
        }}
      >
        <View onTap={handleAnimatedCancel} style={{ paddingTop: 6, paddingBottom: 6, paddingRight: 12 }}>
          <Text text="Cancel" style={{ fontSize: 15, color: palette.textSecondary }} />
        </View>
        <Text
          text={replyTo ? 'Reply' : quoteTo ? 'Quote Post' : 'New Post'}
          style={{ fontSize: 16, fontWeight: 'bold', color: palette.textPrimary }}
        />
        <View
          ref={postBtnRef}
          onTap={() => {
            void handlePublish();
          }}
          style={{
            backgroundColor: palette.accent,
            borderRadius: 18,
            paddingTop: 7,
            paddingBottom: 7,
            paddingLeft: 16,
            paddingRight: 16,
            opacity: canPost ? 1 : 0.45,
          }}
        >
          <Text text={posting ? '...' : 'Post'} style={{ fontSize: 14, fontWeight: 'bold', color: '#FFFFFF' }} />
        </View>
      </View>
      <View style={{ width: '100%', height: 1, backgroundColor: palette.border }} />

      {replyTo ? (
        <View
          style={{
            margin: 14,
            padding: 12,
            borderRadius: 12,
            backgroundColor: palette.surface,
            borderWidth: 1,
            borderColor: palette.border,
          }}
        >
          <Text
            text={`Replying to @${replyTo.author.handle}`}
            style={{ fontSize: 12, fontWeight: 'bold', color: palette.accent }}
          />
          <RichPostText
            text={replyTo.text}
            palette={palette}
            style={{ fontSize: 13, color: palette.textSecondary, marginTop: 4, maxLines: 3 }}
          />
        </View>
      ) : null}

      <View style={{ flex: 1, padding: 14 }}>
        <NativeTextView
          testID="compose-native-textview"
          text={text}
          hint={replyTo ? 'Write your reply...' : "What's up?"}
          textColor={palette.textPrimary}
          hintColor={palette.textMuted}
          backgroundColor={palette.surface}
          cornerRadius={12}
          fontSize={16}
          minLines={6}
          maxLines={12}
          maxLength={320}
          onTextChange={setText}
          style={{
            width: '100%',
            height: 190,
            borderRadius: 12,
            borderWidth: 1,
            borderColor: palette.border,
          }}
        />
        {quoteTo ? (
          <View
            style={{
              marginTop: 12,
              padding: 12,
              borderRadius: 12,
              backgroundColor: palette.surface,
              borderWidth: 1,
              borderColor: palette.border,
            }}
          >
            <Text
              text={`${quoteTo.author.displayName || quoteTo.author.handle} @${quoteTo.author.handle}`}
              style={{ fontSize: 13, fontWeight: 'bold', color: palette.textPrimary }}
            />
            <RichPostText
              text={quoteTo.text}
              palette={palette}
              style={{ fontSize: 13, color: palette.textSecondary, marginTop: 4, maxLines: 3 }}
            />
          </View>
        ) : null}
      </View>

      <View style={{ width: '100%', height: 1, backgroundColor: palette.border }} />
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          paddingTop: 10,
          paddingBottom: 12,
          paddingLeft: 16,
          paddingRight: 16,
        }}
      >
        <Text
          text={appStore.session ? `Posting as @${appStore.session.handle}` : 'Preview mode (sign in under Settings to publish live)'}
          style={{ fontSize: 12, color: palette.textSecondary, flex: 1 }}
        />
        <Text
          text={String(remaining)}
          style={{
            fontSize: 14,
            fontWeight: 'bold',
            color: remaining < 0 ? palette.danger : remaining < 30 ? '#F59E0B' : palette.textSecondary,
            marginLeft: 12,
          }}
        />
      </View>
    </View>
  );
}
