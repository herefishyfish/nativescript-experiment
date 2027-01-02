import type { PlayableTrack } from '../models/podcast.js';

export type AudioBackendKind = 'android-media-player' | 'desktop-playback' | 'headless-timer';

export interface AudioPlaybackCallbacks {
  readonly onProgress?: (positionSec: number, durationSec: number, elapsedSec?: number) => void;
  readonly onStateChange?: (playing: boolean) => void;
  readonly onEnded?: () => void;
  readonly onError?: (message: string) => void;
}

interface AndroidMediaPlayerLike {
  reset(): void;
  setDataSource(url: string): void;
  prepareAsync?(): void;
  prepare?(): void;
  start(): void;
  pause(): void;
  stop(): void;
  release(): void;
  seekTo(msec: number): void;
  getCurrentPosition(): number;
  getDuration(): number;
  isPlaying(): boolean;
  setPlaybackParams?(params: unknown): void;
  getPlaybackParams?(): { setSpeed(speed: number): unknown };
  setOnPreparedListener?(listener: unknown): void;
  setOnCompletionListener?(listener: unknown): void;
  setOnErrorListener?(listener: unknown): void;
}

interface AndroidMediaGlobal {
  android?: {
    media?: {
      MediaPlayer?: (new () => AndroidMediaPlayerLike) & {
        OnPreparedListener?: new (impl: { onPrepared(mp: AndroidMediaPlayerLike): void }) => unknown;
        OnCompletionListener?: new (impl: { onCompletion(mp: AndroidMediaPlayerLike): void }) => unknown;
      };
    };
  };
}

/**
 * Dual-mode audio playback controller:
 * - On Android V8 runtime (`globalThis.android.media.MediaPlayer` present), drives native
 *   `android.media.MediaPlayer` (streaming MP3/AAC/M4A, deferred seekTo after prepareAsync,
 *   PlaybackParams speed 0.5x-2.0x) with zero unprepared-state native warnings.
 * - In headless Node/Vitest environments (or when `forceHeadless` is set), runs a deterministic
 *   timer-driven playback engine supporting both real interval ticks and explicit `tick(deltaSec)`.
 */
export class AudioPlaybackController {
  readonly backend: AudioBackendKind;
  private readonly callbacks: AudioPlaybackCallbacks;
  private nativePlayer: AndroidMediaPlayerLike | null = null;
  private nativePrepared = false;
  private pendingNativeSeekSec: number | null = null;
  private track: PlayableTrack | null = null;
  private playing = false;
  private positionSec = 0;
  private durationSec = 0;
  private playbackRate = 1.0;
  private timerHandle: ReturnType<typeof setInterval> | null = null;
  private readonly autoTickMs: number;
  private destroyed = false;

  constructor(
    callbacks: AudioPlaybackCallbacks = {},
    options: { forceHeadless?: boolean; desktopPlayback?: boolean; autoTickMs?: number } = {},
  ) {
    this.callbacks = callbacks;
    this.autoTickMs = options.autoTickMs ?? 500;

    const g = globalThis as unknown as AndroidMediaGlobal;
    const MediaPlayerCtor =
      !options.forceHeadless && !options.desktopPlayback ? g.android?.media?.MediaPlayer : undefined;
    if (MediaPlayerCtor) {
      this.backend = 'android-media-player';
      try {
        this.nativePlayer = new MediaPlayerCtor();
      } catch {
        this.nativePlayer = null;
      }
    } else if (options.desktopPlayback && !options.forceHeadless) {
      this.backend = 'desktop-playback';
    } else {
      this.backend = 'headless-timer';
    }
  }

  get currentTrack(): PlayableTrack | null {
    return this.track;
  }

  get isPlaying(): boolean {
    return this.playing;
  }

  get currentPositionSec(): number {
    return this.positionSec;
  }

  get currentDurationSec(): number {
    return this.durationSec;
  }

  get currentPlaybackRate(): number {
    return this.playbackRate;
  }

  load(track: PlayableTrack, autoPlay = true, initialPositionSec?: number): void {
    if (this.destroyed) return;
    this.stopTimer();
    this.track = track;
    this.durationSec = track.isLive ? 0 : Math.max(1, track.durationSec);
    const clampedInitialPos =
      !track.isLive && initialPositionSec !== undefined && Number.isFinite(initialPositionSec)
        ? Math.max(0, Math.min(this.durationSec, initialPositionSec))
        : 0;
    this.positionSec = clampedInitialPos;
    this.playing = false;
    this.nativePrepared = false;
    this.pendingNativeSeekSec = clampedInitialPos > 0 ? clampedInitialPos : null;

    if (this.nativePlayer) {
      try {
        this.nativePlayer.reset();
        this.nativePlayer.setDataSource(track.audioUrl);
        const g = globalThis as unknown as AndroidMediaGlobal;
        const PreparedCtor = g.android?.media?.MediaPlayer?.OnPreparedListener;
        const CompletionCtor = g.android?.media?.MediaPlayer?.OnCompletionListener;

        if (PreparedCtor && this.nativePlayer.setOnPreparedListener && this.nativePlayer.prepareAsync) {
          this.nativePlayer.setOnPreparedListener(
            new PreparedCtor({
              onPrepared: (mp) => {
                if (this.destroyed || this.track !== track) return;
                this.nativePrepared = true;
                const durMs = mp.getDuration();
                if (!track.isLive && durMs > 0) {
                  this.durationSec = Math.round(durMs / 1000);
                }
                if (this.pendingNativeSeekSec !== null && !track.isLive) {
                  const targetSec = Math.max(0, Math.min(this.durationSec, this.pendingNativeSeekSec));
                  this.positionSec = targetSec;
                  try {
                    mp.seekTo(Math.round(targetSec * 1000));
                  } catch {
                    // Ignore seek errors on live/unseekable streams
                  }
                  this.pendingNativeSeekSec = null;
                }
                this.applyNativeSpeed(this.playbackRate);
                if (this.playing) {
                  mp.start();
                  this.callbacks.onStateChange?.(true);
                  this.startTimer();
                }
                this.callbacks.onProgress?.(this.positionSec, this.durationSec);
              },
            }),
          );
          if (CompletionCtor && this.nativePlayer.setOnCompletionListener) {
            this.nativePlayer.setOnCompletionListener(
              new CompletionCtor({
                onCompletion: () => {
                  if (this.destroyed || this.track !== track) return;
                  this.playing = false;
                  this.stopTimer();
                  this.callbacks.onStateChange?.(false);
                  this.callbacks.onEnded?.();
                },
              }),
            );
          }
          if (autoPlay) {
            this.playing = true;
            this.callbacks.onStateChange?.(true);
          }
          this.callbacks.onProgress?.(this.positionSec, this.durationSec);
          this.nativePlayer.prepareAsync();
          return;
        }
        this.nativePlayer.prepare?.();
        this.nativePrepared = true;
        if (this.pendingNativeSeekSec !== null && !track.isLive) {
          const targetSec = Math.max(0, Math.min(this.durationSec, this.pendingNativeSeekSec));
          this.positionSec = targetSec;
          try {
            this.nativePlayer.seekTo(Math.round(targetSec * 1000));
          } catch {
            // Ignore seek errors on live/unseekable streams
          }
          this.pendingNativeSeekSec = null;
        }
      } catch (err) {
        this.callbacks.onError?.(err instanceof Error ? err.message : String(err));
      }
    }

    this.callbacks.onProgress?.(this.positionSec, this.durationSec);
    if (autoPlay) {
      this.play();
    }
  }

  play(): void {
    if (this.destroyed || !this.track) return;
    if (this.nativePlayer && this.nativePrepared) {
      try {
        this.applyNativeSpeed(this.playbackRate);
        this.nativePlayer.start();
      } catch {
        // Fallback to headless state
      }
    }
    this.playing = true;
    this.callbacks.onStateChange?.(true);
    this.startTimer();
  }

  pause(): void {
    if (this.destroyed) return;
    if (this.nativePlayer && this.nativePrepared) {
      try {
        if (this.nativePlayer.isPlaying()) {
          this.nativePlayer.pause();
        }
      } catch {
        // Ignore native pause errors
      }
    }
    this.playing = false;
    this.stopTimer();
    this.callbacks.onStateChange?.(false);
  }

  togglePlayPause(): boolean {
    if (this.playing) {
      this.pause();
    } else {
      this.play();
    }
    return this.playing;
  }

  seekTo(seconds: number): void {
    if (this.destroyed || !this.track || this.track.isLive) return;
    const clamped = Math.max(0, Math.min(this.durationSec, seconds));
    this.positionSec = clamped;
    if (this.nativePlayer) {
      if (this.nativePrepared) {
        try {
          this.nativePlayer.seekTo(Math.round(clamped * 1000));
        } catch {
          // Ignore seek failure
        }
      } else {
        this.pendingNativeSeekSec = clamped;
      }
    }
    this.callbacks.onProgress?.(this.positionSec, this.durationSec);
  }

  setPlaybackRate(rate: number): number {
    const clamped = Math.round(Math.max(0.5, Math.min(2.0, rate)) * 100) / 100;
    this.playbackRate = clamped;
    if (this.nativePrepared) {
      this.applyNativeSpeed(clamped);
    }
    return clamped;
  }

  tick(deltaSec: number): void {
    if (this.destroyed || !this.playing || !this.track) return;
    const elapsedSec = Number.isFinite(deltaSec) && deltaSec > 0 ? deltaSec : 0;
    if (this.nativePlayer && this.nativePrepared) {
      try {
        const posMs = this.nativePlayer.getCurrentPosition();
        if (Number.isFinite(posMs) && posMs >= 0) {
          this.positionSec = Math.round(posMs / 1000);
          this.callbacks.onProgress?.(this.positionSec, this.durationSec, elapsedSec);
          return;
        }
      } catch {
        // Fall through to deterministic clock
      }
    }

    if (this.track.isLive) {
      this.positionSec += deltaSec;
      this.callbacks.onProgress?.(this.positionSec, 0, elapsedSec);
      return;
    }

    const nextPos = this.positionSec + deltaSec * this.playbackRate;
    if (nextPos >= this.durationSec) {
      this.positionSec = this.durationSec;
      this.playing = false;
      this.stopTimer();
      this.callbacks.onProgress?.(this.positionSec, this.durationSec, elapsedSec);
      this.callbacks.onStateChange?.(false);
      this.callbacks.onEnded?.();
      return;
    }
    this.positionSec = nextPos;
    this.callbacks.onProgress?.(this.positionSec, this.durationSec, elapsedSec);
  }

  destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    this.stopTimer();
    this.playing = false;
    this.nativePrepared = false;
    this.pendingNativeSeekSec = null;
    if (this.nativePlayer) {
      try {
        this.nativePlayer.setOnPreparedListener?.(null);
        this.nativePlayer.setOnCompletionListener?.(null);
        this.nativePlayer.setOnErrorListener?.(null);
      } catch {
        // Ignore listener teardown errors
      }
      try {
        this.nativePlayer.stop();
      } catch {
        // Ignore stop errors on unprepared player
      }
      try {
        this.nativePlayer.release();
      } catch {
        // Ignore release errors
      }
      this.nativePlayer = null;
    }
  }

  private applyNativeSpeed(rate: number): void {
    if (!this.nativePlayer?.getPlaybackParams || !this.nativePlayer.setPlaybackParams) return;
    try {
      const params = this.nativePlayer.getPlaybackParams();
      this.nativePlayer.setPlaybackParams(params.setSpeed(rate));
    } catch {
      // Older API level or unprepared player
    }
  }

  private startTimer(): void {
    if (this.timerHandle !== null || this.autoTickMs <= 0) return;
    this.timerHandle = setInterval(() => {
      this.tick(this.autoTickMs / 1000);
    }, this.autoTickMs);
  }

  private stopTimer(): void {
    if (this.timerHandle !== null) {
      clearInterval(this.timerHandle);
      this.timerHandle = null;
    }
  }
}
