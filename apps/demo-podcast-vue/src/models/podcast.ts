export interface PodcastCategory {
  readonly id: string;
  readonly name: string;
  readonly icon: string;
  readonly accentColor: string;
  readonly showCount: number;
}

export interface PodcastShow {
  readonly id: string;
  readonly title: string;
  readonly author: string;
  readonly category: string;
  readonly description: string;
  readonly artworkUrl: string;
  readonly feedUrl: string;
  readonly accentColor: string;
  readonly episodeCount: number;
  readonly rating: string;
}

export interface Episode {
  readonly id: string;
  readonly showId: string;
  readonly showTitle: string;
  readonly title: string;
  readonly description: string;
  readonly audioUrl: string;
  readonly artworkUrl: string;
  readonly durationSec: number;
  readonly publishedAt: string;
  readonly episodeNumber?: number | undefined;
  readonly isLive?: boolean | undefined;
  readonly accentColor?: string | undefined;
}

export interface RadioStation {
  readonly id: string;
  readonly name: string;
  readonly genre: string;
  readonly country: string;
  readonly bitrateKbps: number;
  readonly streamUrl: string;
  readonly artworkUrl: string;
  readonly accentColor: string;
  readonly nowPlaying: string;
}

export interface PlayableTrack {
  readonly id: string;
  readonly title: string;
  readonly subtitle: string;
  readonly artworkUrl: string;
  readonly audioUrl: string;
  readonly durationSec: number;
  readonly isLive: boolean;
  readonly showId?: string | undefined;
  readonly accentColor: string;
}

export interface AppSettings {
  autoDownload: boolean;
  sleepTimerEnabled: boolean;
  sleepTimerMinutes: number;
  defaultSpeed: number;
  offlineMode: boolean;
  streamQuality: 'standard' | 'high';
}

export function formatDuration(totalSec: number): string {
  const clamped = Math.max(0, Math.floor(Number.isFinite(totalSec) ? totalSec : 0));
  const hrs = Math.floor(clamped / 3600);
  const mins = Math.floor((clamped % 3600) / 60);
  const secs = clamped % 60;
  const pad = (n: number) => (n < 10 ? `0${n}` : `${n}`);
  if (hrs > 0) {
    return `${hrs}:${pad(mins)}:${pad(secs)}`;
  }
  return `${mins}:${pad(secs)}`;
}

export function episodeToTrack(episode: Episode): PlayableTrack {
  return {
    id: episode.id,
    title: episode.title,
    subtitle: episode.showTitle,
    artworkUrl: episode.artworkUrl,
    audioUrl: episode.audioUrl,
    durationSec: episode.durationSec,
    isLive: Boolean(episode.isLive),
    showId: episode.showId,
    accentColor: episode.accentColor ?? '#38BDF8',
  };
}

export function stationToTrack(station: RadioStation): PlayableTrack {
  return {
    id: `radio:${station.id}`,
    title: station.name,
    subtitle: `LIVE • ${station.genre} • ${station.bitrateKbps} kbps`,
    artworkUrl: station.artworkUrl,
    audioUrl: station.streamUrl,
    durationSec: 0,
    isLive: true,
    accentColor: station.accentColor,
  };
}
