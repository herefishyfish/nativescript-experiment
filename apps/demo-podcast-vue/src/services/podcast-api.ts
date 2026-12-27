import type { Episode, PodcastShow, RadioStation } from '../models/podcast.js';
import {
  FIXTURE_EPISODES_BY_SHOW,
  FIXTURE_RADIO_STATIONS,
  FIXTURE_SHOWS,
} from './fixtures.js';

export interface PodcastApiOptions {
  readonly offlineOnly?: boolean | undefined;
  readonly fetchImpl?: typeof fetch | undefined;
  readonly timeoutMs?: number | undefined;
}

interface ItunesResult {
  collectionId?: number;
  collectionName?: string;
  artistName?: string;
  primaryGenreName?: string;
  artworkUrl600?: string;
  artworkUrl100?: string;
  feedUrl?: string;
  trackCount?: number;
}

interface RadioBrowserStation {
  stationuuid?: string;
  name?: string;
  tags?: string;
  countrycode?: string;
  bitrate?: number;
  url_resolved?: string;
  url?: string;
  favicon?: string;
}

const ACCENT_PALETTE = ['#38BDF8', '#A855F7', '#10B981', '#F59E0B', '#F43F5E', '#EC4899'];

function pickAccent(seed: string): string {
  let hash = 0;
  for (let i = 0; i < seed.length; i++) {
    hash = ((hash << 5) - hash + seed.charCodeAt(i)) | 0;
  }
  return ACCENT_PALETTE[Math.abs(hash) % ACCENT_PALETTE.length]!;
}

function normalizeCategory(raw: string | undefined): string {
  const s = (raw ?? 'technology').toLowerCase();
  if (s.includes('tech') || s.includes('business')) return 'technology';
  if (s.includes('design') || s.includes('art')) return 'design';
  if (s.includes('science') || s.includes('health')) return 'science';
  if (s.includes('crime') || s.includes('security')) return 'security';
  if (s.includes('comedy')) return 'comedy';
  if (s.includes('news') || s.includes('society')) return 'news';
  return 'technology';
}

function decodeXmlEntities(raw: string): string {
  return raw
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

function extractTagContent(block: string, tagName: string): string {
  const escaped = tagName.replace(':', '\\:');
  const re = new RegExp(`<${escaped}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${escaped}>`, 'i');
  const m = re.exec(block);
  return m?.[1] ? decodeXmlEntities(m[1]) : '';
}

function extractTagAttribute(block: string, tagName: string, attr: string): string {
  const escaped = tagName.replace(':', '\\:');
  const re = new RegExp(`<${escaped}\\s[^>]*\\b${attr}\\s*=\\s*["']([^"']+)["']`, 'i');
  const m = re.exec(block);
  return m?.[1]?.trim() ?? '';
}

/**
 * Parses `<itunes:duration>` in `HH:MM:SS`, `MM:SS`, or raw seconds into integer seconds.
 */
export function parseRssDuration(raw: string): number {
  const trimmed = raw.trim();
  if (!trimmed) return 1800;
  if (/^\d+$/.test(trimmed)) {
    return Number.parseInt(trimmed, 10);
  }
  const parts = trimmed.split(':').map((p) => Number.parseInt(p, 10));
  if (parts.some((n) => !Number.isFinite(n))) return 1800;
  if (parts.length === 3) {
    return parts[0]! * 3600 + parts[1]! * 60 + parts[2]!;
  }
  if (parts.length === 2) {
    return parts[0]! * 60 + parts[1]!;
  }
  return 1800;
}

/**
 * Zero-DOM RSS 2.0 + iTunes podcast XML feed parser.
 */
export function parseRssFeed(
  xml: string,
  showId: string,
  fallbackShowTitle = 'Podcast',
  fallbackArtwork = '',
  accentColor = '#38BDF8',
): Episode[] {
  const channelHeader = xml.split(/<item[\s>]/i)[0] ?? xml;
  const channelTitle = extractTagContent(channelHeader, 'title') || fallbackShowTitle;
  const channelArtwork =
    extractTagAttribute(channelHeader, 'itunes:image', 'href') || fallbackArtwork;

  const episodes: Episode[] = [];
  const itemRegex = /<item(?:\s[^>]*)?>([\s\S]*?)<\/item>/gi;
  let match: RegExpExecArray | null;
  let idx = 0;

  while ((match = itemRegex.exec(xml)) !== null) {
    const block = match[1] ?? '';
    const title = extractTagContent(block, 'title');
    const audioUrl = extractTagAttribute(block, 'enclosure', 'url');
    if (!title || !audioUrl) continue;

    const guid = extractTagContent(block, 'guid') || `${showId}-rss-${idx}`;
    const description =
      extractTagContent(block, 'description') || extractTagContent(block, 'itunes:summary');
    const durationRaw = extractTagContent(block, 'itunes:duration');
    const pubDateRaw = extractTagContent(block, 'pubDate');
    const itemArtwork = extractTagAttribute(block, 'itunes:image', 'href') || channelArtwork;

    let publishedAt = pubDateRaw;
    if (pubDateRaw) {
      const parsed = Date.parse(pubDateRaw);
      if (Number.isFinite(parsed)) {
        publishedAt = new Date(parsed).toISOString().slice(0, 10);
      }
    }

    episodes.push({
      id: guid,
      showId,
      showTitle: channelTitle,
      title,
      description: description || 'No episode notes available.',
      audioUrl,
      artworkUrl: itemArtwork,
      durationSec: parseRssDuration(durationRaw),
      publishedAt: publishedAt || '2026-12-20',
      accentColor,
    });
    idx++;
    if (idx >= 25) break;
  }

  return episodes;
}

async function fetchWithTimeout(
  url: string,
  fetchImpl: typeof fetch,
  timeoutMs: number,
): Promise<Response> {
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;
  try {
    return await fetchImpl(url, controller ? { signal: controller.signal } : undefined);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

function mapItunesShow(r: ItunesResult, index: number): PodcastShow {
  const id = `itunes-${r.collectionId ?? index}`;
  const title = r.collectionName ?? 'Untitled Show';
  return {
    id,
    title,
    author: r.artistName ?? 'Independent Creator',
    category: normalizeCategory(r.primaryGenreName),
    description: `${title} hosted by ${r.artistName ?? 'Independent Creator'} — ${r.trackCount ?? 0} episodes available via live Apple Podcasts RSS.`,
    artworkUrl: r.artworkUrl600 ?? r.artworkUrl100 ?? '',
    feedUrl: r.feedUrl ?? '',
    accentColor: pickAccent(id),
    episodeCount: r.trackCount ?? 0,
    rating: '4.8',
  };
}

function filterFixtureShows(query: string): PodcastShow[] {
  const q = query.trim().toLowerCase();
  if (!q) return [...FIXTURE_SHOWS];
  return FIXTURE_SHOWS.filter(
    (s) =>
      s.title.toLowerCase().includes(q) ||
      s.author.toLowerCase().includes(q) ||
      s.category.toLowerCase().includes(q) ||
      s.description.toLowerCase().includes(q),
  );
}

/**
 * Live-first startup fetch from Apple iTunes Search API returning real 600x600 artwork shows,
 * merged seamlessly with curated shows so Discover feels alive immediately.
 */
export async function fetchTrendingPodcasts(
  options: PodcastApiOptions = {},
): Promise<{ shows: PodcastShow[]; source: 'itunes' | 'offline' }> {
  const fetchFn = options.fetchImpl ?? (typeof fetch === 'function' ? fetch : undefined);
  if (options.offlineOnly || !fetchFn) {
    return { shows: [...FIXTURE_SHOWS], source: 'offline' };
  }

  try {
    const url =
      'https://itunes.apple.com/search?media=podcast&entity=podcast&limit=12&term=technology+design+science';
    const res = await fetchWithTimeout(url, fetchFn, options.timeoutMs ?? 4500);
    if (res.ok) {
      const data = (await res.json()) as { results?: ItunesResult[] };
      const liveShows = (data.results ?? [])
        .filter((r) => Boolean(r.collectionName && (r.artworkUrl600 || r.artworkUrl100)))
        .map(mapItunesShow);
      if (liveShows.length > 0) {
        // Keep curated top shows with full episode fixtures first, followed by fresh live iTunes picks
        const seen = new Set(FIXTURE_SHOWS.map((s) => s.title.toLowerCase()));
        const uniqueLive = liveShows.filter((s) => !seen.has(s.title.toLowerCase()));
        return {
          shows: [...FIXTURE_SHOWS, ...uniqueLive.slice(0, 8)],
          source: 'itunes',
        };
      }
    }
  } catch {
    // Graceful offline fallback
  }

  return { shows: [...FIXTURE_SHOWS], source: 'offline' };
}

/**
 * Searches podcasts via the public Apple iTunes Search API, automatically falling back
 * to rich deterministic offline fixtures when offline or in headless test environments.
 */
export async function searchPodcasts(
  query: string,
  options: PodcastApiOptions = {},
): Promise<{ shows: PodcastShow[]; source: 'itunes' | 'offline' }> {
  const trimmed = query.trim();
  const fetchFn = options.fetchImpl ?? (typeof fetch === 'function' ? fetch : undefined);

  if (options.offlineOnly || !trimmed || !fetchFn) {
    return { shows: filterFixtureShows(trimmed), source: 'offline' };
  }

  try {
    const url = `https://itunes.apple.com/search?media=podcast&entity=podcast&limit=15&term=${encodeURIComponent(trimmed)}`;
    const res = await fetchWithTimeout(url, fetchFn, options.timeoutMs ?? 4500);
    if (!res.ok) {
      return { shows: filterFixtureShows(trimmed), source: 'offline' };
    }
    const data = (await res.json()) as { results?: ItunesResult[] };
    const mapped = (data.results ?? [])
      .filter((r) => Boolean(r.collectionName))
      .map(mapItunesShow);

    if (mapped.length > 0) {
      return { shows: mapped, source: 'itunes' };
    }
  } catch {
    // Graceful offline fallback
  }

  return { shows: filterFixtureShows(trimmed), source: 'offline' };
}

/**
 * Fetches and parses a show's RSS feed, falling back cleanly to deterministic fixture episodes.
 */
export async function fetchShowEpisodes(
  show: PodcastShow,
  options: PodcastApiOptions = {},
): Promise<{ episodes: Episode[]; source: 'rss' | 'offline' }> {
  const fixtureEps = FIXTURE_EPISODES_BY_SHOW[show.id] ?? [];
  const fetchFn = options.fetchImpl ?? (typeof fetch === 'function' ? fetch : undefined);

  if (options.offlineOnly || !show.feedUrl || !fetchFn) {
    return { episodes: [...fixtureEps], source: 'offline' };
  }

  try {
    const res = await fetchWithTimeout(show.feedUrl, fetchFn, options.timeoutMs ?? 5000);
    if (res.ok) {
      const xml = await res.text();
      const parsed = parseRssFeed(xml, show.id, show.title, show.artworkUrl, show.accentColor);
      if (parsed.length > 0) {
        return { episodes: parsed, source: 'rss' };
      }
    }
  } catch {
    // Graceful offline fallback
  }

  return { episodes: [...fixtureEps], source: 'offline' };
}

/**
 * Loads live internet radio streams via Radio Browser API with verified SomaFM fallback.
 */
export async function fetchLiveRadioStations(
  options: PodcastApiOptions = {},
): Promise<{ stations: RadioStation[]; source: 'radio-browser' | 'offline' }> {
  const fetchFn = options.fetchImpl ?? (typeof fetch === 'function' ? fetch : undefined);

  if (options.offlineOnly || !fetchFn) {
    return { stations: [...FIXTURE_RADIO_STATIONS], source: 'offline' };
  }

  try {
    const url = 'https://de1.api.radio-browser.info/json/stations/topvote/10?hidebroken=true';
    const res = await fetchWithTimeout(url, fetchFn, options.timeoutMs ?? 4000);
    if (res.ok) {
      const rows = (await res.json()) as RadioBrowserStation[];
      const mapped: RadioStation[] = rows
        .filter((r) => Boolean(r.name && (r.url_resolved || r.url) && r.favicon))
        .slice(0, 6)
        .map((r, idx) => {
          const id = r.stationuuid ?? `rb-${idx}`;
          return {
            id,
            name: (r.name ?? 'Live Radio').trim(),
            genre: (r.tags ?? 'Live').split(',').slice(0, 2).join(' / ') || 'Live Radio',
            country: r.countrycode || 'INTL',
            bitrateKbps: r.bitrate && r.bitrate > 0 ? r.bitrate : 128,
            streamUrl: r.url_resolved || r.url || '',
            artworkUrl: r.favicon || FIXTURE_RADIO_STATIONS[0]!.artworkUrl,
            accentColor: pickAccent(id),
            nowPlaying: 'Live Broadcast Stream',
          };
        });
      if (mapped.length > 0) {
        return { stations: [...FIXTURE_RADIO_STATIONS, ...mapped], source: 'radio-browser' };
      }
    }
  } catch {
    // Graceful offline fallback
  }

  return { stations: [...FIXTURE_RADIO_STATIONS], source: 'offline' };
}
