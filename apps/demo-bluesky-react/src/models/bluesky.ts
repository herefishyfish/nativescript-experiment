export type ThemeMode = 'light' | 'dim' | 'dark';

export interface BskySession {
  service: string;
  did: string;
  handle: string;
  accessJwt: string;
  refreshJwt: string;
  email?: string;
}

export interface BskyAuthor {
  did: string;
  handle: string;
  displayName?: string;
  avatar?: string;
  banner?: string;
  description?: string;
  followersCount?: number;
  followsCount?: number;
  postsCount?: number;
  viewer?: {
    following?: string;
    followedBy?: string;
    muted?: boolean;
  };
}

export interface BskyFacet {
  index: { byteStart: number; byteEnd: number };
  features: Array<{
    $type: string;
    uri?: string;
    did?: string;
    tag?: string;
  }>;
}

export interface BskyImageEmbed {
  thumb: string;
  fullsize: string;
  alt: string;
  aspectRatio?: { width: number; height: number };
}

export interface BskyVideoEmbed {
  cid: string;
  playlist: string;
  thumbnail?: string;
  alt?: string;
  aspectRatio?: { width: number; height: number };
}

export interface BskyExternalEmbed {
  uri: string;
  title: string;
  description: string;
  thumb?: string;
}

export interface BskyQuotedPost {
  uri: string;
  cid: string;
  author: BskyAuthor;
  text: string;
  createdAt: string;
}

export interface BskyEmbedView {
  images?: BskyImageEmbed[];
  video?: BskyVideoEmbed;
  external?: BskyExternalEmbed;
  quote?: BskyQuotedPost;
}

export interface BskyPost {
  uri: string;
  cid: string;
  author: BskyAuthor;
  text: string;
  createdAt: string;
  facets?: BskyFacet[];
  embed?: BskyEmbedView;
  replyCount: number;
  repostCount: number;
  likeCount: number;
  quoteCount: number;
  liked: boolean;
  likeUri?: string;
  reposted: boolean;
  repostUri?: string;
  bookmarked: boolean;
  repostedBy?: string;
  replyParentAuthor?: string;
}

export interface BskyThreadNode {
  post: BskyPost;
  depth: number;
  isAnchor?: boolean;
  isParent?: boolean;
}

export interface BskyNotification {
  uri: string;
  cid: string;
  author: BskyAuthor;
  reason: 'like' | 'repost' | 'follow' | 'mention' | 'reply' | 'quote' | string;
  isRead: boolean;
  indexedAt: string;
  recordText?: string;
  reasonSubject?: string;
}

export interface BskyFeedGenerator {
  uri: string;
  displayName: string;
  description?: string;
  creatorHandle: string;
  likeCount: number;
  avatar?: string;
}

export interface FeedTabDef {
  id: string;
  label: string;
  feedUri?: string;
  requiresAuth?: boolean;
}

export const DEFAULT_FEEDS: readonly FeedTabDef[] = [
  {
    id: 'discover',
    label: 'Discover',
    feedUri: 'at://did:plc:z72i7hdynmk6r22z27h6tvur/app.bsky.feed.generator/whats-hot',
  },
  {
    id: 'following',
    label: 'Following',
    requiresAuth: true,
  },
  {
    id: 'science',
    label: 'Science',
    feedUri: 'at://did:plc:jfhpnnst6flqway4eaeqzj2a/app.bsky.feed.generator/for-science',
  },
  {
    id: 'dev',
    label: 'Tech & Dev',
    feedUri: 'at://did:plc:z72i7hdynmk6r22z27h6tvur/app.bsky.feed.generator/hot-classic',
  },
  {
    id: 'art',
    label: 'Art',
    feedUri: 'at://did:plc:y7crv2yh74s7qhmtx3mvbgv5/app.bsky.feed.generator/art-new',
  },
];
