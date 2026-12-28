import { Http } from '@ns-experiment/core';
import type {
  BskyAuthor,
  BskyEmbedView,
  BskyFacet,
  BskyFeedGenerator,
  BskyNotification,
  BskyPost,
  BskySession,
  BskyThreadNode,
} from '../models/bluesky.js';
import { appStore } from './store.js';

const PUBLIC_API = 'https://public.api.bsky.app/xrpc';
const DEFAULT_PDS = 'https://bsky.social';

async function xrpcGet<T>(
  endpoint: string,
  params: Record<string, string | number | undefined> = {},
  session?: BskySession | null,
): Promise<T> {
  const base = session ? `${session.service.replace(/\/$/, '')}/xrpc` : PUBLIC_API;
  const queryParts: string[] = [];
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== '') {
      queryParts.push(`${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`);
    }
  }
  const url = `${base}/${endpoint}${queryParts.length ? `?${queryParts.join('&')}` : ''}`;
  const headers: Record<string, string> = { Accept: 'application/json' };
  if (session?.accessJwt) {
    headers.Authorization = `Bearer ${session.accessJwt}`;
  }
  const res = await Http.request({ url, method: 'GET', headers, timeout: 12000 });
  if (res.statusCode < 200 || res.statusCode >= 300 || !res.content) {
    throw new Error(`ATProto GET ${endpoint} failed (${res.statusCode})`);
  }
  return res.content.toJSON() as T;
}

async function xrpcPost<T>(
  endpoint: string,
  body: Record<string, unknown>,
  session?: BskySession | null,
  serviceOverride?: string,
): Promise<T> {
  const base = `${(serviceOverride || session?.service || DEFAULT_PDS).replace(/\/$/, '')}/xrpc`;
  const headers: Record<string, string> = {
    Accept: 'application/json',
    'Content-Type': 'application/json',
  };
  if (session?.accessJwt) {
    headers.Authorization = `Bearer ${session.accessJwt}`;
  }
  const res = await Http.request({
    url: `${base}/${endpoint}`,
    method: 'POST',
    headers,
    content: JSON.stringify(body),
    timeout: 12000,
  });
  if (res.statusCode < 200 || res.statusCode >= 300 || !res.content) {
    let msg = `ATProto POST ${endpoint} failed (${res.statusCode})`;
    try {
      const errJson = res.content?.toJSON() as { message?: string } | undefined;
      if (errJson?.message) msg = errJson.message;
    } catch {}
    throw new Error(msg);
  }
  return res.content.toJSON() as T;
}

function mapAuthor(raw: any): BskyAuthor {
  return {
    did: String(raw?.did ?? ''),
    handle: String(raw?.handle ?? 'unknown.bsky.social'),
    displayName: raw?.displayName ? String(raw.displayName) : undefined,
    avatar: raw?.avatar ? String(raw.avatar) : undefined,
    banner: raw?.banner ? String(raw.banner) : undefined,
    description: raw?.description ? String(raw.description) : undefined,
    followersCount: typeof raw?.followersCount === 'number' ? raw.followersCount : undefined,
    followsCount: typeof raw?.followsCount === 'number' ? raw.followsCount : undefined,
    postsCount: typeof raw?.postsCount === 'number' ? raw.postsCount : undefined,
    viewer: raw?.viewer,
  };
}

function mapEmbed(rawEmbed: any): BskyEmbedView | undefined {
  if (!rawEmbed || typeof rawEmbed !== 'object') return undefined;
  const type = String(rawEmbed.$type ?? '');
  const out: BskyEmbedView = {};

  if (type.includes('images#view') && Array.isArray(rawEmbed.images)) {
    out.images = rawEmbed.images.map((img: any) => ({
      thumb: String(img.thumb ?? ''),
      fullsize: String(img.fullsize ?? img.thumb ?? ''),
      alt: String(img.alt ?? ''),
      aspectRatio: img.aspectRatio,
    }));
  } else if (type.includes('video#view') && rawEmbed.playlist) {
    out.video = {
      cid: String(rawEmbed.cid ?? ''),
      playlist: String(rawEmbed.playlist ?? ''),
      thumbnail: rawEmbed.thumbnail ? String(rawEmbed.thumbnail) : undefined,
      alt: rawEmbed.alt ? String(rawEmbed.alt) : undefined,
      aspectRatio: rawEmbed.aspectRatio,
    };
  } else if (type.includes('external#view') && rawEmbed.external) {
    out.external = {
      uri: String(rawEmbed.external.uri ?? ''),
      title: String(rawEmbed.external.title ?? ''),
      description: String(rawEmbed.external.description ?? ''),
      thumb: rawEmbed.external.thumb ? String(rawEmbed.external.thumb) : undefined,
    };
  } else if (type.includes('record#view') && rawEmbed.record?.author) {
    out.quote = {
      uri: String(rawEmbed.record.uri ?? ''),
      cid: String(rawEmbed.record.cid ?? ''),
      author: mapAuthor(rawEmbed.record.author),
      text: String(rawEmbed.record.value?.text ?? ''),
      createdAt: String(rawEmbed.record.value?.createdAt ?? rawEmbed.record.indexedAt ?? ''),
    };
  } else if (type.includes('recordWithMedia#view')) {
    const media = mapEmbed(rawEmbed.media);
    if (media?.images) out.images = media.images;
    if (media?.video) out.video = media.video;
    if (media?.external) out.external = media.external;
    if (rawEmbed.record?.record?.author) {
      out.quote = {
        uri: String(rawEmbed.record.record.uri ?? ''),
        cid: String(rawEmbed.record.record.cid ?? ''),
        author: mapAuthor(rawEmbed.record.record.author),
        text: String(rawEmbed.record.record.value?.text ?? ''),
        createdAt: String(
          rawEmbed.record.record.value?.createdAt ?? rawEmbed.record.record.indexedAt ?? '',
        ),
      };
    }
  }

  return out.images || out.video || out.external || out.quote ? out : undefined;
}

function mapPostView(rawPost: any, reason?: any, reply?: any): BskyPost {
  const record = rawPost?.record ?? {};
  const post: BskyPost = {
    uri: String(rawPost?.uri ?? ''),
    cid: String(rawPost?.cid ?? ''),
    author: mapAuthor(rawPost?.author),
    text: String(record?.text ?? ''),
    createdAt: String(record?.createdAt ?? rawPost?.indexedAt ?? ''),
    facets: Array.isArray(record?.facets) ? record.facets : undefined,
    embed: mapEmbed(rawPost?.embed),
    replyCount: Number(rawPost?.replyCount ?? 0),
    repostCount: Number(rawPost?.repostCount ?? 0),
    likeCount: Number(rawPost?.likeCount ?? 0),
    quoteCount: Number(rawPost?.quoteCount ?? 0),
    liked: Boolean(rawPost?.viewer?.like),
    likeUri: rawPost?.viewer?.like ? String(rawPost.viewer.like) : undefined,
    reposted: Boolean(rawPost?.viewer?.repost),
    repostUri: rawPost?.viewer?.repost ? String(rawPost.viewer.repost) : undefined,
    bookmarked: false,
    repostedBy:
      reason?.$type?.includes('reasonRepost') && reason?.by
        ? String(reason.by.displayName || reason.by.handle || '')
        : undefined,
    replyParentAuthor: reply?.parent?.author?.handle
      ? String(reply.parent.author.handle)
      : undefined,
  };
  return appStore.applyOverrides(post);
}

export async function fetchFeed(
  feedUri: string,
  limit = 25,
  cursor?: string,
): Promise<{ posts: BskyPost[]; cursor?: string }> {
  const data = await xrpcGet<{ feed?: any[]; cursor?: string }>('app.bsky.feed.getFeed', {
    feed: feedUri,
    limit,
    cursor,
  });
  const posts = (data.feed ?? [])
    .filter((item) => item?.post)
    .map((item) => mapPostView(item.post, item.reason, item.reply));
  return { posts, cursor: data.cursor };
}

export async function fetchTimeline(
  session: BskySession,
  limit = 25,
  cursor?: string,
): Promise<{ posts: BskyPost[]; cursor?: string }> {
  const data = await xrpcGet<{ feed?: any[]; cursor?: string }>(
    'app.bsky.feed.getTimeline',
    { limit, cursor },
    session,
  );
  const posts = (data.feed ?? [])
    .filter((item) => item?.post)
    .map((item) => mapPostView(item.post, item.reason, item.reply));
  return { posts, cursor: data.cursor };
}

export async function fetchPostThread(uri: string, depth = 6): Promise<BskyThreadNode[]> {
  const data = await xrpcGet<{ thread?: any }>('app.bsky.feed.getPostThread', {
    uri,
    depth,
    parentHeight: 4,
  });
  const root = data.thread;
  if (!root || !root.post) return [];

  const nodes: BskyThreadNode[] = [];
  const parents: BskyPost[] = [];
  let curParent = root.parent;
  while (curParent && curParent.post) {
    parents.unshift(mapPostView(curParent.post));
    curParent = curParent.parent;
  }
  for (const p of parents) {
    nodes.push({ post: p, depth: 0, isParent: true });
  }
  nodes.push({ post: mapPostView(root.post), depth: 0, isAnchor: true });

  const walkReplies = (replies: any[], d: number) => {
    if (!Array.isArray(replies)) return;
    for (const r of replies) {
      if (!r?.post) continue;
      nodes.push({ post: mapPostView(r.post), depth: d });
      if (Array.isArray(r.replies) && r.replies.length > 0 && d < 4) {
        walkReplies(r.replies, d + 1);
      }
    }
  };
  walkReplies(root.replies, 1);
  return nodes;
}

export async function fetchProfile(
  actor: string,
  session?: BskySession | null,
): Promise<BskyAuthor> {
  const data = await xrpcGet<any>('app.bsky.actor.getProfile', { actor }, session);
  return mapAuthor(data);
}

export async function fetchAuthorFeed(
  actor: string,
  filter: 'posts_no_replies' | 'posts_with_replies' | 'posts_with_media' = 'posts_no_replies',
  limit = 25,
  cursor?: string,
): Promise<{ posts: BskyPost[]; cursor?: string }> {
  const data = await xrpcGet<{ feed?: any[]; cursor?: string }>('app.bsky.feed.getAuthorFeed', {
    actor,
    filter,
    limit,
    cursor,
  });
  const posts = (data.feed ?? [])
    .filter((item) => item?.post)
    .map((item) => mapPostView(item.post, item.reason, item.reply));
  return { posts, cursor: data.cursor };
}

export async function searchPosts(
  q: string,
  sort: 'top' | 'latest' = 'top',
  limit = 25,
  cursor?: string,
): Promise<{ posts: BskyPost[]; cursor?: string }> {
  const data = await xrpcGet<{ posts?: any[]; cursor?: string }>('app.bsky.feed.searchPosts', {
    q,
    sort,
    limit,
    cursor,
  });
  return { posts: (data.posts ?? []).map((p) => mapPostView(p)), cursor: data.cursor };
}

export async function searchActors(q: string, limit = 20): Promise<BskyAuthor[]> {
  const data = await xrpcGet<{ actors?: any[] }>('app.bsky.actor.searchActors', { q, limit });
  return (data.actors ?? []).map(mapAuthor);
}

export async function fetchSuggestedFeeds(limit = 15): Promise<BskyFeedGenerator[]> {
  const data = await xrpcGet<{ feeds?: any[] }>('app.bsky.feed.getSuggestedFeeds', { limit });
  return (data.feeds ?? []).map((f) => ({
    uri: String(f.uri ?? ''),
    displayName: String(f.displayName ?? 'Feed'),
    description: f.description ? String(f.description) : undefined,
    creatorHandle: String(f.creator?.handle ?? 'bsky.app'),
    likeCount: Number(f.likeCount ?? 0),
    avatar: f.avatar ? String(f.avatar) : undefined,
  }));
}

export async function fetchNotifications(
  session: BskySession,
  limit = 30,
): Promise<BskyNotification[]> {
  const data = await xrpcGet<{ notifications?: any[] }>(
    'app.bsky.notification.listNotifications',
    { limit },
    session,
  );
  return (data.notifications ?? []).map((n) => ({
    uri: String(n.uri ?? ''),
    cid: String(n.cid ?? ''),
    author: mapAuthor(n.author),
    reason: String(n.reason ?? 'like'),
    isRead: Boolean(n.isRead),
    indexedAt: String(n.indexedAt ?? ''),
    recordText: n.record?.text ? String(n.record.text) : undefined,
    reasonSubject: n.reasonSubject ? String(n.reasonSubject) : undefined,
  }));
}

export async function signInWithAppPassword(
  identifier: string,
  password: string,
  service = DEFAULT_PDS,
): Promise<BskySession> {
  const res = await xrpcPost<any>(
    'com.atproto.server.createSession',
    { identifier: identifier.trim(), password },
    null,
    service,
  );
  return {
    service: service.trim() || DEFAULT_PDS,
    did: String(res.did),
    handle: String(res.handle),
    accessJwt: String(res.accessJwt),
    refreshJwt: String(res.refreshJwt),
    email: res.email ? String(res.email) : undefined,
  };
}

function detectFacets(text: string): BskyFacet[] {
  const facets: BskyFacet[] = [];
  const utf8ByteOffset = (str: string, charIndex: number): number => {
    let bytes = 0;
    for (let i = 0; i < charIndex; i++) {
      const code = str.charCodeAt(i);
      if (code < 0x80) bytes += 1;
      else if (code < 0x800) bytes += 2;
      else if (code >= 0xd800 && code <= 0xdbff) {
        bytes += 4;
        i++;
      } else bytes += 3;
    }
    return bytes;
  };
  const tagRe = /(^|\s)(#[A-Za-z0-9_-]+)/g;
  let match: RegExpExecArray | null;
  while ((match = tagRe.exec(text)) !== null) {
    const start = match.index + match[1]!.length;
    const token = match[2]!;
    facets.push({
      index: { byteStart: utf8ByteOffset(text, start), byteEnd: utf8ByteOffset(text, start + token.length) },
      features: [{ $type: 'app.bsky.richtext.facet#tag', tag: token.slice(1) }],
    });
  }
  return facets;
}

export async function publishPost(
  session: BskySession,
  text: string,
  replyTarget?: BskyPost,
  quoteTarget?: BskyPost,
): Promise<{ uri: string; cid: string }> {
  const record: Record<string, unknown> = {
    $type: 'app.bsky.feed.post',
    text,
    createdAt: new Date().toISOString(),
  };
  const facets = detectFacets(text);
  if (facets.length > 0) record.facets = facets;
  if (replyTarget) {
    record.reply = {
      root: { uri: replyTarget.uri, cid: replyTarget.cid },
      parent: { uri: replyTarget.uri, cid: replyTarget.cid },
    };
  }
  if (quoteTarget) {
    record.embed = {
      $type: 'app.bsky.embed.record',
      record: { uri: quoteTarget.uri, cid: quoteTarget.cid },
    };
  }
  return xrpcPost<{ uri: string; cid: string }>(
    'com.atproto.repo.createRecord',
    { repo: session.did, collection: 'app.bsky.feed.post', record },
    session,
  );
}

export async function toggleLikeRemote(
  session: BskySession,
  post: BskyPost,
  like: boolean,
): Promise<string | undefined> {
  if (like) {
    const res = await xrpcPost<{ uri: string }>(
      'com.atproto.repo.createRecord',
      {
        repo: session.did,
        collection: 'app.bsky.feed.like',
        record: {
          $type: 'app.bsky.feed.like',
          subject: { uri: post.uri, cid: post.cid },
          createdAt: new Date().toISOString(),
        },
      },
      session,
    );
    return res.uri;
  }
  if (post.likeUri) {
    const rkey = post.likeUri.split('/').pop();
    if (rkey) {
      await xrpcPost(
        'com.atproto.repo.deleteRecord',
        { repo: session.did, collection: 'app.bsky.feed.like', rkey },
        session,
      );
    }
  }
  return undefined;
}

export async function toggleRepostRemote(
  session: BskySession,
  post: BskyPost,
  repost: boolean,
): Promise<string | undefined> {
  if (repost) {
    const res = await xrpcPost<{ uri: string }>(
      'com.atproto.repo.createRecord',
      {
        repo: session.did,
        collection: 'app.bsky.feed.repost',
        record: {
          $type: 'app.bsky.feed.repost',
          subject: { uri: post.uri, cid: post.cid },
          createdAt: new Date().toISOString(),
        },
      },
      session,
    );
    return res.uri;
  }
  if (post.repostUri) {
    const rkey = post.repostUri.split('/').pop();
    if (rkey) {
      await xrpcPost(
        'com.atproto.repo.deleteRecord',
        { repo: session.did, collection: 'app.bsky.feed.repost', rkey },
        session,
      );
    }
  }
  return undefined;
}
