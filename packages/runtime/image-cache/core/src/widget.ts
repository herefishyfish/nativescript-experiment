import type { ImageCacheItProps, ImageCacheLoadEvent } from './types.js';

/** Wave 12 dynamic widget qualified name registered by `NsImageCacheWidgetPlugin`. */
export const IMAGE_CACHE_IT_WIDGET = 'ns/ImageCacheIt' as const;

/** Desktop dynamic widget qualified name registered by WinUI / GTK4 image cache plugins. */
export const IMAGE_CACHE_DESKTOP_WIDGET = 'ns/ImageCache' as const;

export interface DynamicCachedImagePropMap {
  readonly src: string;
  readonly placeHolder?: string;
  readonly errorHolder?: string;
  readonly fallback?: string;
  readonly stretch?: string;
  readonly transition?: string;
  readonly decodeWidth?: number;
  readonly decodeHeight?: number;
  readonly tintColor?: string;
  readonly backgroundColor?: string;
  readonly borderRadius?: number;
}

interface MutableCachedImagePropMap {
  src: string;
  placeHolder?: string;
  errorHolder?: string;
  fallback?: string;
  stretch?: string;
  transition?: string;
  decodeWidth?: number;
  decodeHeight?: number;
  tintColor?: string;
  backgroundColor?: string;
  borderRadius?: number;
}

/**
 * Normalizes `ImageCacheItProps` into the wire prop map accepted by the
 * `ns/ImageCacheIt` / `ns/ImageCache` native dynamic widget.
 */
export function buildCachedImageProps(props: ImageCacheItProps): DynamicCachedImagePropMap {
  const out: MutableCachedImagePropMap = {
    src: props.src,
  };
  if (props.placeHolder !== undefined) out.placeHolder = props.placeHolder;
  if (props.errorHolder !== undefined) out.errorHolder = props.errorHolder;
  if (props.fallback !== undefined) out.fallback = props.fallback;
  if (props.stretch !== undefined) out.stretch = props.stretch;
  if (props.transition !== undefined) out.transition = props.transition;
  if (props.decodeWidth !== undefined) out.decodeWidth = Math.max(0, Math.round(props.decodeWidth));
  if (props.decodeHeight !== undefined) {
    out.decodeHeight = Math.max(0, Math.round(props.decodeHeight));
  }
  if (props.tintColor !== undefined) out.tintColor = props.tintColor;
  if (props.backgroundColor !== undefined) out.backgroundColor = props.backgroundColor;
  if (props.borderRadius !== undefined) out.borderRadius = Math.max(0, props.borderRadius);
  return out;
}

/**
 * Parses JSON payloads emitted by `ns/ImageCacheIt` `"loadStart"`, `"loadEnd"`,
 * and `"loadError"` value events.
 */
export function parseCachedImageEvent(raw: string): ImageCacheLoadEvent {
  try {
    const parsed = JSON.parse(raw) as Partial<ImageCacheLoadEvent>;
    const ev: { src: string; source?: 'memory' | 'disk' | 'network' | 'local'; error?: string } = {
      src: typeof parsed.src === 'string' ? parsed.src : '',
    };
    if (
      parsed.source === 'memory' ||
      parsed.source === 'disk' ||
      parsed.source === 'network' ||
      parsed.source === 'local'
    ) {
      ev.source = parsed.source;
    }
    if (typeof parsed.error === 'string') {
      ev.error = parsed.error;
    }
    return ev;
  } catch {
    return { src: '', error: raw };
  }
}
