import { defineNativeWidget } from '@ns-experiment/kernel';

export const IMAGE_VIEWER_WIDGET_NAME = 'ns/ImageViewer' as const;
export const VIDEO_PLAYER_WIDGET_NAME = 'ns/VideoPlayer' as const;

export const IMAGE_VIEWER_EVENTS = ['pageChange', 'toggleChrome', 'dismiss', 'dragProgress'] as const;
export type ImageViewerEventName = (typeof IMAGE_VIEWER_EVENTS)[number];

export const VIDEO_PLAYER_EVENTS = ['state', 'progress', 'toggleChrome', 'dismiss', 'dragProgress'] as const;
export type VideoPlayerEventName = (typeof VIDEO_PLAYER_EVENTS)[number];

export interface MediaImageItem {
  readonly fullsize: string;
  readonly thumb?: string | undefined;
  readonly alt?: string | undefined;
  readonly aspectRatio?: { readonly width: number; readonly height: number } | undefined;
}

export interface VideoPlayerStateEvent {
  readonly playing: boolean;
  readonly buffering: boolean;
  readonly ready: boolean;
  readonly muted: boolean;
  readonly durationMs: number;
  readonly positionMs: number;
  readonly error?: string | undefined;
}

export interface VideoPlayerProgressEvent {
  readonly positionMs: number;
  readonly durationMs: number;
  readonly bufferedMs: number;
}

export const ImageViewerWidget = defineNativeWidget(IMAGE_VIEWER_WIDGET_NAME, {
  props: {
    imagesJson: 'json',
    initialIndex: 'i32',
    backgroundColor: 'color',
  },
  events: IMAGE_VIEWER_EVENTS,
});

export const VideoPlayerWidget = defineNativeWidget(VIDEO_PLAYER_WIDGET_NAME, {
  props: {
    src: 'str',
    poster: 'str',
    aspectRatio: 'f32',
    autoplay: 'bool',
    loop: 'bool',
    muted: 'bool',
    playing: 'bool',
    seekMs: 'i32',
    dismissible: 'bool',
    controlsVisible: 'bool',
  },
  events: VIDEO_PLAYER_EVENTS,
});

export function parseVideoStatePayload(raw: string): VideoPlayerStateEvent {
  try {
    const obj = JSON.parse(raw) as Partial<VideoPlayerStateEvent>;
    return {
      playing: Boolean(obj.playing),
      buffering: Boolean(obj.buffering),
      ready: Boolean(obj.ready),
      muted: Boolean(obj.muted),
      durationMs: typeof obj.durationMs === 'number' && Number.isFinite(obj.durationMs) ? obj.durationMs : 0,
      positionMs: typeof obj.positionMs === 'number' && Number.isFinite(obj.positionMs) ? obj.positionMs : 0,
      ...(typeof obj.error === 'string' && obj.error.length > 0 ? { error: obj.error } : {}),
    };
  } catch {
    return {
      playing: false,
      buffering: false,
      ready: false,
      muted: false,
      durationMs: 0,
      positionMs: 0,
    };
  }
}

export function parseVideoProgressPayload(raw: string): VideoPlayerProgressEvent {
  const parts = raw.split(',');
  const positionMs = Number(parts[0] ?? 0);
  const durationMs = Number(parts[1] ?? 0);
  const bufferedMs = Number(parts[2] ?? 0);
  return {
    positionMs: Number.isFinite(positionMs) && positionMs >= 0 ? positionMs : 0,
    durationMs: Number.isFinite(durationMs) && durationMs >= 0 ? durationMs : 0,
    bufferedMs: Number.isFinite(bufferedMs) && bufferedMs >= 0 ? bufferedMs : 0,
  };
}
