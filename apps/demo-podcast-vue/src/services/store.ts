import { computed, inject, reactive, ref, type InjectionKey } from 'vue';
import {
  episodeToTrack,
  stationToTrack,
  type AppSettings,
  type Episode,
  type PlayableTrack,
  type PodcastShow,
  type RadioStation,
} from '../models/podcast.js';
import { AudioPlaybackController, type AudioBackendKind } from './audio-engine.js';
import {
  BROWSE_CATEGORIES,
  FIXTURE_EPISODES_BY_SHOW,
  FIXTURE_RADIO_STATIONS,
  FIXTURE_SHOWS,
  getAllFixtureEpisodes,
} from './fixtures.js';
import { initPodcastImageCache, prefetchPodcastArtwork } from './image-prefetch.js';
import {
  fetchLiveRadioStations,
  fetchShowEpisodes,
  fetchTrendingPodcasts,
  searchPodcasts,
  type PodcastApiOptions,
} from './podcast-api.js';
import { getThemePalette, type ThemeMode, type ThemePalette } from './theme.js';

export interface CelebrationBurstState {
  readonly id: number;
  readonly kind: 'favorite' | 'subscribe';
  readonly accent: string;
}

export interface ToastMessageState {
  readonly id: number;
  readonly message: string;
  readonly actionText?: string | undefined;
  readonly onAction?: (() => void) | undefined;
}

export interface CreatePodcastStoreOptions {
  readonly offlineOnly?: boolean | undefined;
  readonly autoTickMs?: number | undefined;
  readonly forceHeadlessAudio?: boolean | undefined;
  readonly desktopPlayback?: boolean | undefined;
  readonly initialTheme?: ThemeMode | undefined;
}

export function createPodcastStore(options: CreatePodcastStoreOptions = {}) {
  initPodcastImageCache();

  const themeMode = ref<ThemeMode>(options.initialTheme ?? 'dark');
  const palette = computed<ThemePalette>(() => getThemePalette(themeMode.value));

  const shows = ref<PodcastShow[]>([...FIXTURE_SHOWS]);
  const episodesByShow = reactive<Record<string, Episode[]>>({});
  for (const [showId, list] of Object.entries(FIXTURE_EPISODES_BY_SHOW)) {
    episodesByShow[showId] = [...list];
  }
  const radioStations = ref<RadioStation[]>([...FIXTURE_RADIO_STATIONS]);
  const categories = BROWSE_CATEGORIES;

  const subscribedShowIds = ref<string[]>([
    'show-syntax',
    'show-darknet',
    'show-99pi',
    'show-waveform',
  ]);
  const favoriteTrackIds = ref<string[]>([]);

  const settings = reactive<AppSettings>({
    autoDownload: true,
    sleepTimerEnabled: false,
    sleepTimerMinutes: 30,
    defaultSpeed: 1.0,
    offlineMode: options.offlineOnly ?? false,
    streamQuality: 'high',
  });

  // Playback state
  const allFixtureEps = getAllFixtureEpisodes();
  const initialEp = allFixtureEps[0]!;
  const currentTrack = ref<PlayableTrack | null>(episodeToTrack(initialEp));
  const isPlaying = ref(false);
  const positionSec = ref(125);
  const durationSec = ref(initialEp.durationSec);
  const playbackRate = ref(1.0);
  const playerExpanded = ref(false);
  const sleepSheetOpen = ref(false);
  const sleepTimerRemainingSec = ref<number | null>(null);
  const lastAudioError = ref<string | null>(null);

  // Micro-interaction & toast overlays
  let nextBurstId = 1;
  let nextToastId = 1;
  let toastTimer: ReturnType<typeof setTimeout> | null = null;
  const celebrationBurst = ref<CelebrationBurstState | null>(null);
  const toast = ref<ToastMessageState | null>(null);

  const queue = ref<PlayableTrack[]>(
    allFixtureEps.slice(1, 5).map((ep) => episodeToTrack(ep)),
  );
  const history = ref<PlayableTrack[]>([]);

  // Live catalog & search state
  const searchResults = ref<PodcastShow[]>([...FIXTURE_SHOWS]);
  const searchSource = ref<'itunes' | 'offline'>('offline');
  const isSearching = ref(false);
  const isBootstrapping = ref(false);

  const activeAccent = computed<string>(
    () => currentTrack.value?.accentColor ?? palette.value.accent,
  );

  const audio = new AudioPlaybackController(
    {
      onProgress: (pos, dur, elapsedSec = 0) => {
        positionSec.value = Math.round(pos);
        durationSec.value = Math.round(dur);
        if (
          elapsedSec > 0 &&
          settings.sleepTimerEnabled &&
          sleepTimerRemainingSec.value !== null &&
          isPlaying.value
        ) {
          sleepTimerRemainingSec.value = Math.max(0, sleepTimerRemainingSec.value - elapsedSec);
          if (sleepTimerRemainingSec.value <= 0) {
            audio.pause();
            settings.sleepTimerEnabled = false;
            sleepTimerRemainingSec.value = null;
            showToast('Sleep timer paused playback');
          }
        }
      },
      onStateChange: (playing) => {
        isPlaying.value = playing;
      },
      onEnded: () => {
        nextTrack();
      },
      onError: (msg) => {
        lastAudioError.value = msg;
      },
    },
    {
      forceHeadless: options.forceHeadlessAudio ?? false,
      desktopPlayback: options.desktopPlayback ?? false,
      autoTickMs: options.autoTickMs ?? 0,
    },
  );

  // Prime initial track cleanly with deferred seek applied once MediaPlayer is prepared
  audio.load(currentTrack.value!, false, 125);

  const audioBackend: AudioBackendKind = audio.backend;

  const subscribedShows = computed(() =>
    shows.value.filter((s) => subscribedShowIds.value.includes(s.id)),
  );

  const subscribedEpisodes = computed(() => {
    const out: Episode[] = [];
    for (const showId of subscribedShowIds.value) {
      const eps = episodesByShow[showId];
      if (eps) out.push(...eps);
    }
    return out.sort((a, b) => b.publishedAt.localeCompare(a.publishedAt));
  });

  const progressRatio = computed(() => {
    if (!currentTrack.value || currentTrack.value.isLive || durationSec.value <= 0) {
      return 0;
    }
    return Math.max(0, Math.min(1, positionSec.value / durationSec.value));
  });

  function setThemeMode(mode: ThemeMode): void {
    themeMode.value = mode;
  }

  function toggleTheme(): ThemeMode {
    themeMode.value = themeMode.value === 'dark' ? 'light' : 'dark';
    return themeMode.value;
  }

  function triggerCelebration(kind: 'favorite' | 'subscribe', accent: string): void {
    celebrationBurst.value = { id: nextBurstId++, kind, accent };
  }

  function clearCelebration(id: number): void {
    if (celebrationBurst.value?.id === id) {
      celebrationBurst.value = null;
    }
  }

  function showToast(message: string, actionText?: string, onAction?: () => void): void {
    if (toastTimer) {
      clearTimeout(toastTimer);
      toastTimer = null;
    }
    const id = nextToastId++;
    toast.value = { id, message, actionText, onAction };
    toastTimer = setTimeout(() => {
      if (toast.value?.id === id) {
        toast.value = null;
      }
      toastTimer = null;
    }, 2600);
  }

  function dismissToast(): void {
    if (toastTimer) {
      clearTimeout(toastTimer);
      toastTimer = null;
    }
    toast.value = null;
  }

  function getShowById(showId: string): PodcastShow | undefined {
    return (
      shows.value.find((s) => s.id === showId) ??
      searchResults.value.find((s) => s.id === showId)
    );
  }

  function getEpisodesForShow(showId: string): Episode[] {
    return episodesByShow[showId] ?? [];
  }

  function getEpisodeById(showId: string, episodeId: string): Episode | undefined {
    return getEpisodesForShow(showId).find((e) => e.id === episodeId);
  }

  function isSubscribed(showId: string): boolean {
    return subscribedShowIds.value.includes(showId);
  }

  function toggleSubscription(show: PodcastShow | string): boolean {
    const showId = typeof show === 'string' ? show : show.id;
    const resolvedShow = typeof show === 'string' ? getShowById(show) : show;
    if (typeof show !== 'string' && !shows.value.some((s) => s.id === show.id)) {
      shows.value = [show, ...shows.value];
    }
    const idx = subscribedShowIds.value.indexOf(showId);
    if (idx !== -1) {
      subscribedShowIds.value = subscribedShowIds.value.filter((id) => id !== showId);
      showToast(`Unsubscribed from ${resolvedShow?.title ?? 'show'}`);
      return false;
    }
    subscribedShowIds.value = [...subscribedShowIds.value, showId];
    triggerCelebration('subscribe', resolvedShow?.accentColor ?? '#10B981');
    showToast(`Subscribed to ${resolvedShow?.title ?? 'show'}`);
    return true;
  }

  function isFavorite(trackId: string): boolean {
    return favoriteTrackIds.value.includes(trackId);
  }

  function toggleFavorite(track: PlayableTrack | null = currentTrack.value): boolean {
    if (!track) return false;
    if (favoriteTrackIds.value.includes(track.id)) {
      favoriteTrackIds.value = favoriteTrackIds.value.filter((id) => id !== track.id);
      showToast('Removed from favorites');
      return false;
    }
    favoriteTrackIds.value = [...favoriteTrackIds.value, track.id];
    triggerCelebration('favorite', '#F43F5E');
    showToast('Saved to favorites');
    return true;
  }

  function loadTrackIntoPlayer(
    track: PlayableTrack,
    autoPlay: boolean,
    initialPositionSec?: number,
  ): void {
    currentTrack.value = track;
    durationSec.value = track.isLive ? 0 : track.durationSec;
    positionSec.value =
      !track.isLive && initialPositionSec !== undefined
        ? Math.max(0, Math.min(track.durationSec, Math.round(initialPositionSec)))
        : 0;
    lastAudioError.value = null;
    audio.setPlaybackRate(playbackRate.value);
    audio.load(track, autoPlay, initialPositionSec);
    if (settings.sleepTimerEnabled && sleepTimerRemainingSec.value === null) {
      sleepTimerRemainingSec.value = settings.sleepTimerMinutes * 60;
    }
  }

  function playTrack(track: PlayableTrack, autoPlay = true): void {
    if (currentTrack.value && currentTrack.value.id !== track.id) {
      history.value = [currentTrack.value, ...history.value.slice(0, 19)];
    }
    loadTrackIntoPlayer(track, autoPlay);
  }

  function playEpisode(episode: Episode, autoPlay = true): void {
    playTrack(episodeToTrack(episode), autoPlay);
  }

  function playRadioStation(station: RadioStation, autoPlay = true): void {
    playTrack(stationToTrack(station), autoPlay);
    showToast(`Tuned to ${station.name}`);
  }

  function togglePlayPause(): boolean {
    if (!currentTrack.value) return false;
    return audio.togglePlayPause();
  }

  function seekTo(seconds: number): void {
    audio.seekTo(seconds);
    positionSec.value = Math.round(audio.currentPositionSec);
  }

  function skipBy(deltaSec: number): void {
    seekTo(positionSec.value + deltaSec);
  }

  function setPlaybackRate(rate: number): number {
    const applied = audio.setPlaybackRate(rate);
    playbackRate.value = applied;
    return applied;
  }

  function enqueue(episodeOrTrack: Episode | PlayableTrack): void {
    const track =
      'audioUrl' in episodeOrTrack && 'subtitle' in episodeOrTrack
        ? episodeOrTrack
        : episodeToTrack(episodeOrTrack);
    if (queue.value.some((t) => t.id === track.id)) {
      showToast('Already in Up Next queue');
      return;
    }
    queue.value = [...queue.value, track];
    showToast(`Queued "${track.title.slice(0, 28)}"`);
  }

  function playNext(episodeOrTrack: Episode | PlayableTrack): void {
    const track =
      'audioUrl' in episodeOrTrack && 'subtitle' in episodeOrTrack
        ? episodeOrTrack
        : episodeToTrack(episodeOrTrack);
    queue.value = [track, ...queue.value.filter((t) => t.id !== track.id)];
    showToast('Playing next');
  }

  function removeFromQueue(trackId: string): void {
    queue.value = queue.value.filter((t) => t.id !== trackId);
  }

  function moveQueueItem(fromIndex: number, toIndex: number): void {
    if (
      fromIndex < 0 ||
      fromIndex >= queue.value.length ||
      toIndex < 0 ||
      toIndex >= queue.value.length ||
      fromIndex === toIndex
    ) {
      return;
    }
    const copy = [...queue.value];
    const [item] = copy.splice(fromIndex, 1);
    copy.splice(toIndex, 0, item!);
    queue.value = copy;
  }

  function clearQueue(): void {
    queue.value = [];
    showToast('Queue cleared');
  }

  function nextTrack(): boolean {
    if (queue.value.length === 0) {
      audio.pause();
      return false;
    }
    const [next, ...rest] = queue.value;
    queue.value = rest;
    playTrack(next!, true);
    return true;
  }

  function previousTrack(): boolean {
    if (positionSec.value > 10 && currentTrack.value && !currentTrack.value.isLive) {
      seekTo(0);
      return true;
    }
    if (history.value.length === 0) {
      seekTo(0);
      return false;
    }
    const [prev, ...rest] = history.value;
    history.value = rest;
    if (currentTrack.value) {
      queue.value = [currentTrack.value, ...queue.value];
    }
    loadTrackIntoPlayer(prev!, true);
    return true;
  }

  function setSleepTimer(enabled: boolean, minutes = settings.sleepTimerMinutes): void {
    settings.sleepTimerEnabled = enabled;
    settings.sleepTimerMinutes = minutes;
    sleepTimerRemainingSec.value = enabled ? minutes * 60 : null;
    if (enabled) {
      showToast(`Sleep timer set for ${minutes}m`);
    }
  }

  function openPlayerSheet(): void {
    if (currentTrack.value) {
      playerExpanded.value = true;
    }
  }

  function closePlayerSheet(): void {
    sleepSheetOpen.value = false;
    playerExpanded.value = false;
  }

  function openSleepSheet(): void {
    sleepSheetOpen.value = true;
  }

  function closeSleepSheet(): void {
    sleepSheetOpen.value = false;
  }

  let searchRequestSeq = 0;

  async function bootstrapLiveCatalog(apiOptions?: PodcastApiOptions): Promise<void> {
    prefetchPodcastArtwork(shows.value, radioStations.value);
    if (settings.offlineMode && !apiOptions?.fetchImpl) {
      return;
    }
    isBootstrapping.value = true;
    try {
      const [trendingRes, radioRes] = await Promise.all([
        fetchTrendingPodcasts({ offlineOnly: settings.offlineMode, ...apiOptions }),
        fetchLiveRadioStations({ offlineOnly: settings.offlineMode, ...apiOptions }),
      ]);
      shows.value = trendingRes.shows;
      if (searchRequestSeq === 0) {
        searchResults.value = trendingRes.shows;
        searchSource.value = trendingRes.source;
      }
      radioStations.value = radioRes.stations;
      prefetchPodcastArtwork(shows.value, radioStations.value);
    } finally {
      isBootstrapping.value = false;
    }
  }

  async function runSearch(query: string, apiOptions?: PodcastApiOptions): Promise<PodcastShow[]> {
    const seq = ++searchRequestSeq;
    isSearching.value = true;
    try {
      const res = await searchPodcasts(query, {
        offlineOnly: settings.offlineMode,
        ...apiOptions,
      });
      if (seq !== searchRequestSeq) {
        return searchResults.value;
      }
      searchResults.value = res.shows;
      searchSource.value = res.source;
      prefetchPodcastArtwork(res.shows);
      return res.shows;
    } finally {
      if (seq === searchRequestSeq) {
        isSearching.value = false;
      }
    }
  }

  async function loadEpisodesForShow(
    show: PodcastShow,
    apiOptions?: PodcastApiOptions,
  ): Promise<Episode[]> {
    const res = await fetchShowEpisodes(show, {
      offlineOnly: settings.offlineMode,
      ...apiOptions,
    });
    episodesByShow[show.id] = res.episodes;
    return res.episodes;
  }

  async function refreshRadioStations(apiOptions?: PodcastApiOptions): Promise<RadioStation[]> {
    const res = await fetchLiveRadioStations({
      offlineOnly: settings.offlineMode,
      ...apiOptions,
    });
    radioStations.value = res.stations;
    prefetchPodcastArtwork([], res.stations);
    return res.stations;
  }

  function tickPlayback(deltaSec: number): void {
    audio.tick(deltaSec);
  }

  function destroy(): void {
    dismissToast();
    audio.destroy();
  }

  return {
    themeMode,
    palette,
    activeAccent,
    shows,
    episodesByShow,
    radioStations,
    categories,
    subscribedShowIds,
    subscribedShows,
    subscribedEpisodes,
    favoriteTrackIds,
    settings,
    currentTrack,
    isPlaying,
    positionSec,
    durationSec,
    playbackRate,
    progressRatio,
    playerExpanded,
    sleepSheetOpen,
    sleepTimerRemainingSec,
    lastAudioError,
    celebrationBurst,
    toast,
    queue,
    history,
    searchResults,
    searchSource,
    isSearching,
    isBootstrapping,
    audio,
    audioBackend,
    setThemeMode,
    toggleTheme,
    triggerCelebration,
    clearCelebration,
    showToast,
    dismissToast,
    getShowById,
    getEpisodesForShow,
    getEpisodeById,
    isSubscribed,
    toggleSubscription,
    isFavorite,
    toggleFavorite,
    playTrack,
    playEpisode,
    playRadioStation,
    togglePlayPause,
    seekTo,
    skipBy,
    setPlaybackRate,
    enqueue,
    playNext,
    removeFromQueue,
    moveQueueItem,
    clearQueue,
    nextTrack,
    previousTrack,
    setSleepTimer,
    openPlayerSheet,
    closePlayerSheet,
    openSleepSheet,
    closeSleepSheet,
    bootstrapLiveCatalog,
    runSearch,
    loadEpisodesForShow,
    refreshRadioStations,
    tickPlayback,
    destroy,
  };
}

export type PodcastStore = ReturnType<typeof createPodcastStore>;

export const PODCAST_STORE_KEY: InjectionKey<PodcastStore> = Symbol('PODCAST_STORE');

export function usePodcastStore(): PodcastStore {
  const store = inject(PODCAST_STORE_KEY, null);
  if (!store) {
    throw new Error('usePodcastStore() called outside a mounted PodcastApp with PODCAST_STORE_KEY');
  }
  return store;
}
