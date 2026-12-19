import type {
  BskyAuthor,
  BskyFeedGenerator,
  BskyNotification,
  BskyPost,
  BskyThreadNode,
} from '../models/bluesky.js';

const FALLBACK_AUTHORS: BskyAuthor[] = [
  {
    did: 'did:plc:z72i7hdynmk6r22z27h6tvur',
    handle: 'bsky.app',
    displayName: 'Bluesky',
    description: 'Official Bluesky account. Open social web on ATProto.',
    followersCount: 18400000,
    followsCount: 12,
    postsCount: 540,
  },
  {
    did: 'did:plc:demo001',
    handle: 'nativescript.org',
    displayName: 'NativeScript',
    description: 'Native Android & iOS apps powered by React 19 + C11 SAB micro-kernel.',
    followersCount: 42300,
    followsCount: 185,
    postsCount: 912,
  },
  {
    did: 'did:plc:demo002',
    handle: 'react.dev',
    displayName: 'React',
    description: 'The library for web and native user interfaces.',
    followersCount: 310000,
    followsCount: 40,
    postsCount: 410,
  },
];

export function getFallbackAuthors(): BskyAuthor[] {
  return FALLBACK_AUTHORS;
}

export function getFallbackFeeds(): BskyFeedGenerator[] {
  return [
    {
      uri: 'at://did:plc:z72i7hdynmk6r22z27h6tvur/app.bsky.feed.generator/whats-hot',
      displayName: 'Discover',
      description: 'Trending content from your personal network and across Bluesky.',
      creatorHandle: 'bsky.app',
      likeCount: 58420,
    },
    {
      uri: 'at://did:plc:jfhpnnst6flqway4eaeqzj2a/app.bsky.feed.generator/for-science',
      displayName: 'Science',
      description: 'Curated science posts from researchers and communicators.',
      creatorHandle: 'bossett.social',
      likeCount: 22180,
    },
  ];
}

export function getFallbackNotifications(): BskyNotification[] {
  const now = Date.now();
  return [
    {
      uri: 'at://demo/notif/1',
      cid: 'n1',
      author: FALLBACK_AUTHORS[1]!,
      reason: 'like',
      isRead: false,
      indexedAt: new Date(now - 6 * 60_000).toISOString(),
      recordText: 'React 19 direct-to-SAB + zero-opcode NsCollectionView hitting 0.00% jank at 90Hz!',
    },
    {
      uri: 'at://demo/notif/2',
      cid: 'n2',
      author: FALLBACK_AUTHORS[2]!,
      reason: 'repost',
      isRead: false,
      indexedAt: new Date(now - 24 * 60_000).toISOString(),
      recordText: 'Built Bluesky as a React 19 demo app on @ns-experiment/react.',
    },
    {
      uri: 'at://demo/notif/3',
      cid: 'n3',
      author: FALLBACK_AUTHORS[0]!,
      reason: 'follow',
      isRead: false,
      indexedAt: new Date(now - 95 * 60_000).toISOString(),
    },
  ];
}

export function buildFallbackFeed(count = 20): BskyPost[] {
  const now = Date.now();
  const posts: BskyPost[] = [];
  for (let i = 0; i < count; i++) {
    const author = FALLBACK_AUTHORS[i % FALLBACK_AUTHORS.length]!;
    posts.push({
      uri: `at://fallback/app.bsky.feed.post/${i}`,
      cid: `cid-${i}`,
      author,
      text: `Offline sample post #${i + 1} running on React 19 direct-to-SAB + zero-opcode ns/CollectionView.`,
      createdAt: new Date(now - (i + 1) * 18 * 60_000).toISOString(),
      replyCount: (i * 3) % 40,
      repostCount: (i * 7) % 120,
      likeCount: (i * 19 + 5) % 800,
      quoteCount: i % 5,
      liked: false,
      reposted: false,
      bookmarked: false,
    });
  }
  return posts;
}

export function buildFallbackThread(anchor: BskyPost, count = 12): BskyThreadNode[] {
  const now = Date.now();
  const nodes: BskyThreadNode[] = [{ post: anchor, depth: 0, isAnchor: true }];
  for (let i = 0; i < count; i++) {
    const author = FALLBACK_AUTHORS[(i + 1) % FALLBACK_AUTHORS.length]!;
    nodes.push({
      post: {
        uri: `at://fallback/reply/${i}`,
        cid: `rcid-${i}`,
        author,
        text: `Sample reply #${i + 1} in this thread (depth ${(i % 3) + 1}).`,
        createdAt: new Date(now - (i + 1) * 7 * 60_000).toISOString(),
        replyCount: i % 4,
        repostCount: i % 9,
        likeCount: (i * 5 + 2) % 90,
        quoteCount: 0,
        liked: false,
        reposted: false,
        bookmarked: false,
      },
      depth: (i % 3) + 1,
    });
  }
  return nodes;
}
