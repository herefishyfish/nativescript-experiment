import {
  cvBadge,
  cvBox,
  cvCol,
  cvImage,
  cvRow,
  cvText,
  defineCollectionTemplate,
  type CollectionTemplateDefinition,
  type CollectionTemplateNode,
} from '@ns-experiment/widget-collection-view';
import type {
  BskyAuthor,
  BskyFeedGenerator,
  BskyNotification,
  BskyPost,
} from '../models/bluesky.js';
import {
  avatarColorForHandle,
  formatCount,
  formatRelativeTime,
  safeInitial,
  type ThemePalette,
} from '../services/theme.js';

export interface PostCvItem {
  _template: 'post-text' | 'post-media';
  uri: string;
  cardBg: string;
  indentDp: number;
  avatarBg: string;
  avatarInitial: string;
  avatarUrl: string;
  hasAvatar: boolean;
  showThreadLine: boolean;
  hasBanner: boolean;
  hasBannerIcon: boolean;
  bannerText: string;
  displayName: string;
  handleText: string;
  timeText: string;
  bodyText: string;
  hasBody: boolean;
  hasSinglePhoto: boolean;
  photo0Url: string;
  photo0Alt: boolean;
  hasMultiPhoto: boolean;
  hasMultiRow2: boolean;
  m0Url: string;
  m0Vis: boolean;
  m0Alt: boolean;
  m1Url: string;
  m1Vis: boolean;
  m1Alt: boolean;
  m2Url: string;
  m2Vis: boolean;
  m2Alt: boolean;
  m3Url: string;
  m3Vis: boolean;
  m3Alt: boolean;
  hasVideo: boolean;
  videoThumbUrl: string;
  videoHasThumb: boolean;
  videoAlt: boolean;
  hasQuote: boolean;
  qAvatarBg: string;
  qAvatarUrl: string;
  qHasAvatar: boolean;
  qAuthorText: string;
  qBodyText: string;
  hasExt: boolean;
  extThumbUrl: string;
  extHasThumb: boolean;
  extDomainText: string;
  extTitleText: string;
  extDescText: string;
  extHasDesc: boolean;
  replyCountText: string;
  repostCountText: string;
  repostTint: string;
  likeIcon: string;
  likeCountText: string;
  likeTint: string;
  bookmarkIcon: string;
  bookmarkTint: string;
}

export interface AnchorStatsCvItem {
  _template: 'anchorStats';
  statsText: string;
}

export interface ActorCvItem {
  _template: 'actor';
  actorHandle: string;
  actorDid: string;
  avatarBg: string;
  avatarInitial: string;
  avatarUrl: string;
  hasAvatar: boolean;
  displayName: string;
  handleText: string;
  bioText: string;
  hasBio: boolean;
}

export interface FeedCvItem {
  _template: 'feed';
  feedUri: string;
  displayName: string;
  metaText: string;
  descText: string;
  hasDesc: boolean;
}

export interface NotifCvItem {
  _template: 'notif';
  authorHandle: string;
  authorDid: string;
  cardBg: string;
  iconSrc: string;
  iconTint: string;
  headlineText: string;
  quoteText: string;
  hasQuote: boolean;
}

export type ThreadCvItem = PostCvItem | AnchorStatsCvItem;
export type SearchCvItem = PostCvItem | ActorCvItem | FeedCvItem;

function extractDomain(url: string): string {
  try {
    return url.replace(/^https?:\/\//i, '').split('/')[0] || url;
  } catch {
    return url;
  }
}

export function toPostCvItem(
  post: BskyPost,
  palette: ThemePalette,
  opts: {
    indentLevel?: number;
    isAnchor?: boolean;
    showThreadLine?: boolean;
    loadRemoteImages?: boolean;
  } = {},
): PostCvItem {
  const loadRemoteImages = opts.loadRemoteImages !== false;
  const imgs = loadRemoteImages && post.embed?.images ? post.embed.images.slice(0, 4) : [];
  const video = post.embed?.video;
  const quote = post.embed?.quote;
  const ext = post.embed?.external;
  const hasMedia = imgs.length > 0 || Boolean(video) || Boolean(quote) || Boolean(ext);

  const indentPx = Math.min(3, Math.max(0, opts.indentLevel ?? 0)) * 16;
  const rel = formatRelativeTime(post.createdAt);
  const avatarUrl = loadRemoteImages && post.author.avatar ? post.author.avatar : '';
  const hasBanner = Boolean(post.repostedBy || post.replyParentAuthor);
  const bannerText = post.repostedBy
    ? `Reposted by ${post.repostedBy}`
    : post.replyParentAuthor
      ? `Reply to @${post.replyParentAuthor}`
      : '';

  const qRel = quote ? formatRelativeTime(quote.createdAt) : '';
  const qAvatarUrl = loadRemoteImages && quote?.author.avatar ? quote.author.avatar : '';
  const extThumbUrl = loadRemoteImages && ext?.thumb ? ext.thumb : '';
  const videoThumbUrl = loadRemoteImages && video?.thumbnail ? video.thumbnail : '';

  return {
    _template: hasMedia ? 'post-media' : 'post-text',
    uri: post.uri,
    cardBg: opts.isAnchor ? palette.surface : palette.bg,
    indentDp: 12 + indentPx,
    avatarBg: avatarColorForHandle(post.author.handle),
    avatarInitial: safeInitial(post.author.displayName, post.author.handle),
    avatarUrl,
    hasAvatar: avatarUrl.length > 0,
    showThreadLine: Boolean(opts.showThreadLine),
    hasBanner,
    hasBannerIcon: Boolean(post.repostedBy),
    bannerText,
    displayName: post.author.displayName || post.author.handle,
    handleText: `@${post.author.handle}`,
    timeText: rel ? `· ${rel}` : '',
    bodyText: post.text || '',
    hasBody: Boolean(post.text && post.text.length > 0),
    hasSinglePhoto: imgs.length === 1,
    photo0Url: imgs.length === 1 ? imgs[0]!.thumb : '',
    photo0Alt: imgs.length === 1 && Boolean(imgs[0]!.alt && imgs[0]!.alt.trim().length > 0),
    hasMultiPhoto: imgs.length >= 2,
    hasMultiRow2: imgs.length >= 3,
    m0Url: imgs.length >= 2 ? (imgs[0]?.thumb ?? '') : '',
    m0Vis: imgs.length >= 2,
    m0Alt: imgs.length >= 2 && Boolean(imgs[0]?.alt?.trim()),
    m1Url: imgs.length >= 2 ? (imgs[1]?.thumb ?? '') : '',
    m1Vis: imgs.length >= 2,
    m1Alt: imgs.length >= 2 && Boolean(imgs[1]?.alt?.trim()),
    m2Url: imgs.length >= 3 ? (imgs[2]?.thumb ?? '') : '',
    m2Vis: imgs.length >= 3,
    m2Alt: imgs.length >= 3 && Boolean(imgs[2]?.alt?.trim()),
    m3Url: imgs.length >= 4 ? (imgs[3]?.thumb ?? '') : '',
    m3Vis: imgs.length >= 4,
    m3Alt: imgs.length >= 4 && Boolean(imgs[3]?.alt?.trim()),
    hasVideo: Boolean(video?.playlist),
    videoThumbUrl,
    videoHasThumb: videoThumbUrl.length > 0,
    videoAlt: Boolean(video?.alt && video.alt.trim().length > 0),
    hasQuote: Boolean(quote),
    qAvatarBg: quote ? avatarColorForHandle(quote.author.handle) : palette.surfaceElevated,
    qAvatarUrl,
    qHasAvatar: qAvatarUrl.length > 0,
    qAuthorText: quote
      ? `${quote.author.displayName || quote.author.handle}  @${quote.author.handle}${qRel ? ` · ${qRel}` : ''}`
      : '',
    qBodyText: quote?.text || '',
    hasExt: Boolean(ext),
    extThumbUrl,
    extHasThumb: extThumbUrl.length > 0,
    extDomainText: ext ? extractDomain(ext.uri) : '',
    extTitleText: ext ? ext.title || ext.uri : '',
    extDescText: ext?.description || '',
    extHasDesc: Boolean(ext?.description),
    replyCountText: formatCount(post.replyCount) || '',
    repostCountText: formatCount(post.repostCount) || '',
    repostTint: post.reposted ? palette.repost : palette.textSecondary,
    likeIcon: post.liked ? 'res://ic_heart_filled' : 'res://ic_heart',
    likeCountText: formatCount(post.likeCount) || '',
    likeTint: post.liked ? palette.like : palette.textSecondary,
    bookmarkIcon: post.bookmarked ? 'res://ic_bookmark_filled' : 'res://ic_bookmark',
    bookmarkTint: post.bookmarked ? palette.accent : palette.textSecondary,
  };
}

export function toAnchorStatsCvItem(post: BskyPost): AnchorStatsCvItem {
  return {
    _template: 'anchorStats',
    statsText: `${post.replyCount} Replies  ·  ${post.repostCount} Reposts  ·  ${post.likeCount} Likes  ·  ${post.quoteCount} Quotes`,
  };
}

export function toActorCvItem(actor: BskyAuthor): ActorCvItem {
  const avatarUrl = actor.avatar || '';
  return {
    _template: 'actor',
    actorHandle: actor.handle,
    actorDid: actor.did,
    avatarBg: avatarColorForHandle(actor.handle),
    avatarInitial: safeInitial(actor.displayName, actor.handle),
    avatarUrl,
    hasAvatar: avatarUrl.length > 0,
    displayName: actor.displayName || actor.handle,
    handleText: `@${actor.handle}`,
    bioText: actor.description || '',
    hasBio: Boolean(actor.description),
  };
}

export function toFeedCvItem(feed: BskyFeedGenerator): FeedCvItem {
  return {
    _template: 'feed',
    feedUri: feed.uri,
    displayName: feed.displayName,
    metaText: `Feed by @${feed.creatorHandle}  ·  ${formatCount(feed.likeCount) || '0'} likes`,
    descText: feed.description || '',
    hasDesc: Boolean(feed.description),
  };
}

export function toNotifCvItem(n: BskyNotification, palette: ThemePalette): NotifCvItem {
  const reasonMeta: Record<string, { icon: string; tint: string; verb: string }> = {
    like: { icon: 'res://ic_heart_filled', tint: palette.like, verb: 'liked your post' },
    repost: { icon: 'res://ic_repost', tint: palette.repost, verb: 'reposted your post' },
    follow: { icon: 'res://ic_person', tint: palette.accent, verb: 'followed you' },
    reply: { icon: 'res://ic_reply', tint: palette.accent, verb: 'replied to you' },
    mention: { icon: 'res://ic_reply', tint: palette.accent, verb: 'mentioned you' },
    quote: { icon: 'res://ic_quote', tint: palette.accent, verb: 'quoted your post' },
  };
  const meta = reasonMeta[n.reason] || {
    icon: 'res://ic_bell',
    tint: palette.accent,
    verb: n.reason,
  };
  return {
    _template: 'notif',
    authorHandle: n.author.handle,
    authorDid: n.author.did,
    cardBg: n.isRead ? palette.bg : palette.accentSoft,
    iconSrc: meta.icon,
    iconTint: meta.tint,
    headlineText: `${n.author.displayName || n.author.handle} ${meta.verb} · ${formatRelativeTime(n.indexedAt)}`,
    quoteText: n.recordText || '',
    hasQuote: Boolean(n.recordText),
  };
}

function buildPhotoTileNode(
  urlField: string,
  altField: string,
  visField: string | undefined,
  height: number,
  radius: number,
  tapAction: string,
  palette: ThemePalette,
  weight?: number,
): CollectionTemplateNode {
  return cvBox(
    {
      width: weight ? undefined : 'match',
      weight,
      height,
      cornerRadius: radius,
      borderWidth: 1,
      borderColor: palette.border,
      bgColor: palette.surfaceElevated,
      visibleBind: visField,
      tapAction,
    },
    cvImage({
      bind: urlField,
      width: 'match',
      height: 'match',
      scaleType: 'centerCrop',
      cornerRadius: radius,
    }),
    cvBadge({
      text: 'ALT',
      visibleBind: altField,
      hideWhenEmpty: false,
      fontSize: 10,
      bold: true,
      color: '#FFFFFF',
      bgColor: '#B3000000',
      cornerRadius: 4,
      padding: [2, 5],
      margin: 8,
      alignSelf: 'bottom-start',
    }),
  );
}

function buildPostCardRoot(
  palette: ThemePalette,
  compact: boolean,
  includeMedia: boolean,
): CollectionTemplateNode {
  const avatarSize = compact ? 36 : 42;
  const radius = Math.floor(avatarSize / 2);

  const contentChildren: CollectionTemplateNode[] = [
    cvRow(
      {
        width: 'match',
        visibleBind: 'hasBanner',
        alignItems: 'center',
        gap: 5,
        marginBottom: 2,
      },
      cvImage({
        src: 'res://ic_repost',
        visibleBind: 'hasBannerIcon',
        width: 14,
        height: 14,
        tintColor: palette.textMuted,
        scaleType: 'aspectFit',
      }),
      cvText({
        bind: 'bannerText',
        fontSize: 12,
        bold: true,
        color: palette.textMuted,
        maxLines: 1,
        ellipsize: 'end',
      }),
    ),
    cvRow(
      {
        width: 'match',
        alignItems: 'center',
        gap: 5,
        tapAction: 'profile',
      },
      cvText({
        bind: 'displayName',
        fontSize: 15,
        bold: true,
        color: palette.textPrimary,
        maxLines: 1,
        ellipsize: 'end',
      }),
      cvText({
        bind: 'handleText',
        fontSize: 14,
        color: palette.textSecondary,
        weight: 1,
        maxLines: 1,
        ellipsize: 'end',
      }),
      cvText({
        bind: 'timeText',
        fontSize: 13,
        color: palette.textMuted,
        maxLines: 1,
      }),
    ),
    cvText({
      bind: 'bodyText',
      visibleBind: 'hasBody',
      width: 'match',
      fontSize: 15,
      color: palette.textPrimary,
      marginTop: 2,
      marginBottom: 4,
    }),
  ];

  if (includeMedia) {
    contentChildren.push(
      buildPhotoTileNode('photo0Url', 'photo0Alt', 'hasSinglePhoto', 216, 12, 'photo0', palette),
    );
    contentChildren.push(
      cvCol(
        {
          width: 'match',
          visibleBind: 'hasMultiPhoto',
          gap: 4,
          marginTop: 2,
          marginBottom: 4,
        },
        cvRow(
          { width: 'match', gap: 4 },
          buildPhotoTileNode('m0Url', 'm0Alt', 'm0Vis', 140, 10, 'photo0', palette, 1),
          buildPhotoTileNode('m1Url', 'm1Alt', 'm1Vis', 140, 10, 'photo1', palette, 1),
        ),
        cvRow(
          { width: 'match', visibleBind: 'hasMultiRow2', gap: 4 },
          buildPhotoTileNode('m2Url', 'm2Alt', 'm2Vis', 132, 10, 'photo2', palette, 1),
          buildPhotoTileNode('m3Url', 'm3Alt', 'm3Vis', 132, 10, 'photo3', palette, 1),
        ),
      ),
    );
    contentChildren.push(
      cvBox(
        {
          width: 'match',
          height: 224,
          cornerRadius: 12,
          borderWidth: 1,
          borderColor: palette.border,
          bgColor: '#0F172A',
          visibleBind: 'hasVideo',
          marginTop: 2,
          marginBottom: 4,
          tapAction: 'video',
        },
        cvImage({
          bind: 'videoThumbUrl',
          visibleBind: 'videoHasThumb',
          width: 'match',
          height: 'match',
          scaleType: 'centerCrop',
          cornerRadius: 12,
        }),
        cvBox(
          {
            width: 56,
            height: 56,
            cornerRadius: 28,
            bgColor: '#B8000000',
            borderWidth: 2,
            borderColor: '#CCFFFFFF',
            alignSelf: 'center',
          },
          cvImage({
            src: 'res://ic_play',
            width: 28,
            height: 28,
            tintColor: '#FFFFFF',
            scaleType: 'aspectFit',
            alignSelf: 'center',
          }),
        ),
        cvBadge({
          text: 'VIDEO',
          hideWhenEmpty: false,
          fontSize: 10,
          bold: true,
          color: '#FFFFFF',
          bgColor: '#C4000000',
          cornerRadius: 4,
          padding: [2, 6],
          margin: 8,
          alignSelf: 'bottom-end',
        }),
        cvBadge({
          text: 'ALT',
          visibleBind: 'videoAlt',
          hideWhenEmpty: false,
          fontSize: 10,
          bold: true,
          color: '#FFFFFF',
          bgColor: '#B3000000',
          cornerRadius: 4,
          padding: [2, 5],
          margin: 8,
          alignSelf: 'bottom-start',
        }),
      ),
    );
    contentChildren.push(
      cvCol(
        {
          width: 'match',
          visibleBind: 'hasQuote',
          padding: 12,
          marginTop: 2,
          marginBottom: 4,
          cornerRadius: 12,
          borderWidth: 1,
          borderColor: palette.border,
          bgColor: palette.surface,
          gap: 4,
        },
        cvRow(
          { width: 'match', alignItems: 'center', gap: 6 },
          cvBox(
            { width: 18, height: 18, cornerRadius: 9, bgBind: 'qAvatarBg' },
            cvImage({
              bind: 'qAvatarUrl',
              visibleBind: 'qHasAvatar',
              width: 18,
              height: 18,
              cornerRadius: 9,
              scaleType: 'centerCrop',
            }),
          ),
          cvText({
            bind: 'qAuthorText',
            fontSize: 13,
            bold: true,
            color: palette.textPrimary,
            weight: 1,
            maxLines: 1,
            ellipsize: 'end',
          }),
        ),
        cvText({
          bind: 'qBodyText',
          width: 'match',
          fontSize: 14,
          color: palette.textSecondary,
          maxLines: 4,
          ellipsize: 'end',
        }),
      ),
    );
    contentChildren.push(
      cvCol(
        {
          width: 'match',
          visibleBind: 'hasExt',
          marginTop: 2,
          marginBottom: 4,
          cornerRadius: 12,
          borderWidth: 1,
          borderColor: palette.border,
          bgColor: palette.surface,
        },
        cvImage({
          bind: 'extThumbUrl',
          visibleBind: 'extHasThumb',
          width: 'match',
          height: 156,
          scaleType: 'centerCrop',
          placeholderColor: palette.surfaceElevated,
        }),
        cvCol(
          { width: 'match', padding: 12, gap: 3 },
          cvRow(
            { width: 'match', alignItems: 'center', gap: 4 },
            cvImage({
              src: 'res://ic_link',
              width: 13,
              height: 13,
              tintColor: palette.textMuted,
              scaleType: 'aspectFit',
            }),
            cvText({
              bind: 'extDomainText',
              fontSize: 11,
              color: palette.textMuted,
              maxLines: 1,
              ellipsize: 'end',
            }),
          ),
          cvText({
            bind: 'extTitleText',
            width: 'match',
            fontSize: 14,
            bold: true,
            color: palette.textPrimary,
            maxLines: 2,
            ellipsize: 'end',
          }),
          cvText({
            bind: 'extDescText',
            visibleBind: 'extHasDesc',
            width: 'match',
            fontSize: 12,
            color: palette.textSecondary,
            maxLines: 2,
            ellipsize: 'end',
          }),
        ),
      ),
    );
  }

  contentChildren.push(
    cvRow(
      { width: 'match', alignItems: 'center', marginTop: 2 },
      cvRow(
        { weight: 1, alignItems: 'center', gap: 5, paddingTop: 6, paddingBottom: 4, tapAction: 'reply' },
        cvImage({ src: 'res://ic_reply', width: 17, height: 17, tintColor: palette.textSecondary, scaleType: 'aspectFit' }),
        cvText({ bind: 'replyCountText', fontSize: 13, color: palette.textSecondary, maxLines: 1 }),
      ),
      cvRow(
        { weight: 1, alignItems: 'center', gap: 5, paddingTop: 6, paddingBottom: 4, tapAction: 'repost' },
        cvImage({ src: 'res://ic_repost', width: 17, height: 17, tintColor: palette.textSecondary, tintBind: 'repostTint', scaleType: 'aspectFit' }),
        cvText({ bind: 'repostCountText', fontSize: 13, color: palette.textSecondary, colorBind: 'repostTint', maxLines: 1 }),
      ),
      cvRow(
        { weight: 1, alignItems: 'center', gap: 5, paddingTop: 6, paddingBottom: 4, tapAction: 'like' },
        cvImage({ bind: 'likeIcon', src: 'res://ic_heart', width: 17, height: 17, tintColor: palette.textSecondary, tintBind: 'likeTint', scaleType: 'aspectFit' }),
        cvText({ bind: 'likeCountText', fontSize: 13, color: palette.textSecondary, colorBind: 'likeTint', maxLines: 1 }),
      ),
      cvBox(
        { width: 34, height: 28, tapAction: 'bookmark' },
        cvImage({ bind: 'bookmarkIcon', src: 'res://ic_bookmark', width: 17, height: 17, tintColor: palette.textSecondary, tintBind: 'bookmarkTint', scaleType: 'aspectFit', alignSelf: 'center' }),
      ),
      cvBox(
        { width: 34, height: 28, tapAction: 'more' },
        cvImage({ src: 'res://ic_more', width: 17, height: 17, tintColor: palette.textSecondary, scaleType: 'aspectFit', alignSelf: 'center' }),
      ),
    ),
  );

  return cvCol(
    { width: 'match', bgColor: palette.bg, bgBind: 'cardBg' },
    cvRow(
      {
        width: 'match',
        paddingTop: compact ? 9 : 12,
        paddingRight: 16,
        paddingBottom: compact ? 8 : 10,
        paddingLeft: 12,
        padLeftBind: 'indentDp',
        gap: 10,
      },
      cvCol(
        { width: avatarSize + 2, alignItems: 'center', gap: 6 },
        cvBox(
          {
            width: avatarSize,
            height: avatarSize,
            cornerRadius: radius,
            bgColor: palette.accent,
            bgBind: 'avatarBg',
            marginTop: 2,
            tapAction: 'profile',
          },
          cvText({
            bind: 'avatarInitial',
            width: 'match',
            height: 'match',
            fontSize: compact ? 14 : 16,
            bold: true,
            color: '#FFFFFF',
            align: 'center',
          }),
          cvImage({
            bind: 'avatarUrl',
            visibleBind: 'hasAvatar',
            width: avatarSize,
            height: avatarSize,
            cornerRadius: radius,
            scaleType: 'centerCrop',
          }),
        ),
        cvBox({
          width: 2,
          height: 28,
          bgColor: palette.border,
          visibleBind: 'showThreadLine',
        }),
      ),
      cvCol({ weight: 1, gap: 3 }, ...contentChildren),
    ),
    cvBox({ width: 'match', height: 1, bgColor: palette.border }),
  );
}

export function buildPostTemplates(
  palette: ThemePalette,
  compact = false,
): CollectionTemplateDefinition[] {
  return [
    defineCollectionTemplate('post-text', buildPostCardRoot(palette, compact, false)),
    defineCollectionTemplate('post-media', buildPostCardRoot(palette, compact, true)),
  ];
}

export function buildThreadTemplates(
  palette: ThemePalette,
  compact = false,
): CollectionTemplateDefinition[] {
  return [
    ...buildPostTemplates(palette, compact),
    defineCollectionTemplate(
      'anchorStats',
      cvCol(
        { width: 'match', bgColor: palette.surface },
        cvText({
          bind: 'statsText',
          width: 'match',
          paddingTop: 10,
          paddingBottom: 10,
          paddingLeft: 16,
          paddingRight: 16,
          fontSize: 13,
          bold: true,
          color: palette.textSecondary,
          maxLines: 1,
          ellipsize: 'end',
        }),
        cvBox({ width: 'match', height: 1, bgColor: palette.border }),
      ),
    ),
  ];
}

export function buildSearchTemplates(
  palette: ThemePalette,
  compact = false,
): CollectionTemplateDefinition[] {
  return [
    ...buildPostTemplates(palette, compact),
    defineCollectionTemplate(
      'actor',
      cvCol(
        { width: 'match', bgColor: palette.bg },
        cvRow(
          { width: 'match', paddingTop: 12, paddingBottom: 12, paddingLeft: 14, paddingRight: 16, gap: 10, alignItems: 'start' },
          cvBox(
            { width: 40, height: 40, cornerRadius: 20, bgColor: palette.accent, bgBind: 'avatarBg' },
            cvText({ bind: 'avatarInitial', width: 'match', height: 'match', fontSize: 15, bold: true, color: '#FFFFFF', align: 'center' }),
            cvImage({ bind: 'avatarUrl', visibleBind: 'hasAvatar', width: 40, height: 40, cornerRadius: 20, scaleType: 'centerCrop' }),
          ),
          cvCol(
            { weight: 1, gap: 2 },
            cvText({ bind: 'displayName', fontSize: 15, bold: true, color: palette.textPrimary, maxLines: 1, ellipsize: 'end' }),
            cvText({ bind: 'handleText', fontSize: 13, color: palette.textSecondary, maxLines: 1, ellipsize: 'end' }),
            cvText({ bind: 'bioText', visibleBind: 'hasBio', fontSize: 13, color: palette.textSecondary, maxLines: 2, ellipsize: 'end', marginTop: 2 }),
          ),
        ),
        cvBox({ width: 'match', height: 1, bgColor: palette.border }),
      ),
    ),
    defineCollectionTemplate(
      'feed',
      cvCol(
        { width: 'match', bgColor: palette.bg },
        cvCol(
          { width: 'match', paddingTop: 12, paddingBottom: 12, paddingLeft: 16, paddingRight: 16, gap: 3 },
          cvText({ bind: 'displayName', fontSize: 15, bold: true, color: palette.textPrimary, maxLines: 1, ellipsize: 'end' }),
          cvText({ bind: 'metaText', fontSize: 12, color: palette.textSecondary, maxLines: 1, ellipsize: 'end' }),
          cvText({ bind: 'descText', visibleBind: 'hasDesc', fontSize: 13, color: palette.textSecondary, maxLines: 2, ellipsize: 'end', marginTop: 2 }),
        ),
        cvBox({ width: 'match', height: 1, bgColor: palette.border }),
      ),
    ),
  ];
}

export function buildNotifTemplates(palette: ThemePalette): CollectionTemplateDefinition[] {
  return [
    defineCollectionTemplate(
      'notif',
      cvCol(
        { width: 'match', bgColor: palette.bg, bgBind: 'cardBg' },
        cvRow(
          { width: 'match', paddingTop: 12, paddingBottom: 12, paddingLeft: 16, paddingRight: 16, gap: 10, alignItems: 'start' },
          cvImage({ bind: 'iconSrc', tintBind: 'iconTint', width: 20, height: 20, marginTop: 2, scaleType: 'aspectFit' }),
          cvCol(
            { weight: 1, gap: 4 },
            cvText({ bind: 'headlineText', width: 'match', fontSize: 14, bold: true, color: palette.textPrimary, maxLines: 2, ellipsize: 'end' }),
            cvText({ bind: 'quoteText', visibleBind: 'hasQuote', width: 'match', fontSize: 13, color: palette.textSecondary, maxLines: 3, ellipsize: 'end' }),
          ),
        ),
        cvBox({ width: 'match', height: 1, bgColor: palette.border }),
      ),
    ),
  ];
}
