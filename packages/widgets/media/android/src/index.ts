export const ANDROID_IMAGE_VIEWER_WIDGET_NAME = 'ns/ImageViewer' as const;
export const ANDROID_VIDEO_PLAYER_WIDGET_NAME = 'ns/VideoPlayer' as const;

export const ANDROID_MEDIA_PLUGIN_CLASSES = [
  'org.nativescript.experiment.media.NsImageViewerPlugin',
  'org.nativescript.experiment.media.NsVideoPlayerPlugin',
] as const;

export interface MediaAndroidMetadata {
  readonly packageName: '@ns-experiment/widget-media-android';
  readonly platform: 'android';
  readonly widgetNames: readonly [
    typeof ANDROID_IMAGE_VIEWER_WIDGET_NAME,
    typeof ANDROID_VIDEO_PLAYER_WIDGET_NAME,
  ];
  readonly pluginClasses: typeof ANDROID_MEDIA_PLUGIN_CLASSES;
}

export const MEDIA_ANDROID_METADATA: MediaAndroidMetadata = Object.freeze({
  packageName: '@ns-experiment/widget-media-android',
  platform: 'android',
  widgetNames: [ANDROID_IMAGE_VIEWER_WIDGET_NAME, ANDROID_VIDEO_PLAYER_WIDGET_NAME] as const,
  pluginClasses: ANDROID_MEDIA_PLUGIN_CLASSES,
});

function resolvePackageRoot(): string {
  try {
    if (typeof import.meta.url === 'string' && import.meta.url.startsWith('file://')) {
      let pathname = decodeURIComponent(import.meta.url.replace(/^file:\/\/(?:localhost)?/i, ''));
      const isWinDrive = /^\/[A-Za-z]:\//.test(pathname);
      if (isWinDrive) {
        pathname = pathname.slice(1);
      }
      const normalized = pathname.replace(/\\/g, '/').replace(/\/+$/, '');
      const srcIdx = normalized.lastIndexOf('/');
      const rootIdx = srcIdx > 0 ? normalized.lastIndexOf('/', srcIdx - 1) : -1;
      if (rootIdx > 0) {
        const root = normalized.slice(0, rootIdx);
        return isWinDrive ? root.replace(/\//g, '\\') : root;
      }
    }
  } catch {
    // Non-file bundle runtime (e.g. Android V8 bundle)
  }
  return '.';
}

function joinLocalPath(base: string, ...segments: string[]): string {
  const sep = /^[A-Za-z]:\\/.test(base) ? '\\' : '/';
  return [base.replace(/[\\/]+$/, ''), ...segments].join(sep);
}

const PACKAGE_ROOT = resolvePackageRoot();

export function getMediaAndroidPackageRoot(): string {
  return PACKAGE_ROOT;
}

export function getMediaAndroidPlatformDir(): string {
  return joinLocalPath(PACKAGE_ROOT, 'platforms', 'android');
}
