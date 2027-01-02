import { useEffect, useRef, useState } from 'react';
import {
  StyleProp,
  StyleUnit,
  getActiveWireRegistry,
  setStyleF32,
  syncWireRegistry,
} from '@ns-experiment/kernel';
import {
  ContentView,
  Image,
  Text,
  View,
  useNsReactHost,
  type NsReactInstance,
  type NsReactStyle,
} from '@ns-experiment/react';
import {
  IMAGE_VIEWER_WIDGET_NAME,
  ImageViewerController,
  VIDEO_PLAYER_WIDGET_NAME,
  VideoPlayerController,
  type MediaImageItem,
  type VideoPlayerProgressEvent,
  type VideoPlayerStateEvent,
} from '@ns-experiment/widget-media';

function isNativeMediaPluginRegistered(widgetName: string, platform: string | undefined): boolean {
  if (platform === 'windows' || platform === 'linux' || platform === 'macos') {
    const reg = getActiveWireRegistry();
    return Boolean(reg && Object.prototype.hasOwnProperty.call(reg.widgets, widgetName));
  }
  return true;
}

export interface NativeImageViewerProps {
  readonly images: readonly MediaImageItem[];
  readonly index: number;
  readonly backgroundColor?: string;
  readonly style?: NsReactStyle;
  readonly onPageChange?: (index: number) => void;
  readonly onToggleChrome?: (visible: boolean) => void;
  readonly onDismiss?: () => void;
  readonly onDragProgress?: (progress: number) => void;
}

export function NativeImageViewer({
  images,
  index,
  backgroundColor = '#000000',
  style,
  onPageChange,
  onToggleChrome,
  onDismiss,
  onDragProgress,
}: NativeImageViewerProps) {
  const host = useNsReactHost();
  const useNativeViewer = isNativeMediaPluginRegistered(IMAGE_VIEWER_WIDGET_NAME, host?.platform);
  const [chromeOpen, setChromeOpen] = useState(true);
  const containerRef = useRef<NsReactInstance | null>(null);
  const ctrlRef = useRef<ImageViewerController | null>(null);

  const pageCbRef = useRef(onPageChange);
  const chromeCbRef = useRef(onToggleChrome);
  const dismissCbRef = useRef(onDismiss);
  const dragCbRef = useRef(onDragProgress);
  pageCbRef.current = onPageChange;
  chromeCbRef.current = onToggleChrome;
  dismissCbRef.current = onDismiss;
  dragCbRef.current = onDragProgress;

  const initRef = useRef({ images, index, backgroundColor });

  useEffect(() => {
    if (!useNativeViewer) return;
    const parent = containerRef.current;
    if (!host || !parent) return;

    if (getActiveWireRegistry() === null) {
      syncWireRegistry();
    }

    const init = initRef.current;
    const ctrl = new ImageViewerController(host.kernel, {
      images: init.images,
      initialIndex: init.index,
      backgroundColor: init.backgroundColor,
    });

    ctrl
      .onPageChange((idx) => pageCbRef.current?.(idx))
      .onToggleChrome((vis) => chromeCbRef.current?.(vis))
      .onDismiss(() => dismissCbRef.current?.())
      .onDragProgress((p) => dragCbRef.current?.(p));

    setStyleF32(host.kernel, ctrl.nodeId, StyleProp.WIDTH, 100, StyleUnit.PERCENT);
    setStyleF32(host.kernel, ctrl.nodeId, StyleProp.HEIGHT, 100, StyleUnit.PERCENT);
    host.kernel.appendChild(parent.id, ctrl.nodeId);

    const unregister = host.registerNodeValueListener(ctrl.nodeId, (eventName, rawValue) => {
      ctrl.handleNativeEvent(eventName, rawValue);
    });

    ctrlRef.current = ctrl;
    host.flush();

    return () => {
      unregister();
      ctrlRef.current = null;
      try {
        host.kernel.removeChild(parent.id, ctrl.nodeId);
        ctrl.destroy(true);
        host.flush();
      } catch {
        // Ignore teardown races.
      }
    };
  }, [host, useNativeViewer]);

  const firstImages = useRef(true);
  useEffect(() => {
    if (!useNativeViewer) return;
    if (firstImages.current) {
      firstImages.current = false;
      return;
    }
    const ctrl = ctrlRef.current;
    if (!ctrl || !host) return;
    ctrl.setImages(images);
    host.flush();
  }, [host, images, useNativeViewer]);

  const firstIdx = useRef(true);
  useEffect(() => {
    if (!useNativeViewer) return;
    if (firstIdx.current) {
      firstIdx.current = false;
      return;
    }
    const ctrl = ctrlRef.current;
    if (!ctrl || !host) return;
    ctrl.setIndex(index);
    host.flush();
  }, [host, index, useNativeViewer]);

  if (!useNativeViewer) {
    const current = images[index] ?? images[0];
    return (
      <View
        onTap={() => {
          const next = !chromeOpen;
          setChromeOpen(next);
          chromeCbRef.current?.(next);
        }}
        style={{
          position: 'absolute',
          left: 0,
          top: 0,
          right: 0,
          bottom: 0,
          backgroundColor,
          alignItems: 'center',
          justifyContent: 'center',
          ...style,
        }}
      >
        {current ? (
          <Image
            src={current.fullsize || current.thumb || ''}
            stretch="aspectFit"
            style={{ width: '100%', height: '100%' }}
          />
        ) : (
          <Text text="No image available" style={{ fontSize: 14, color: '#CBD5E1' }} />
        )}
      </View>
    );
  }

  return (
    <ContentView
      ref={containerRef}
      style={{
        position: 'absolute',
        left: 0,
        top: 0,
        right: 0,
        bottom: 0,
        ...style,
      }}
    />
  );
}

export interface NativeVideoPlayerProps {
  readonly src: string;
  readonly poster?: string;
  readonly aspectRatio?: number;
  readonly autoplay?: boolean;
  readonly loop?: boolean;
  readonly muted?: boolean;
  readonly dismissible?: boolean;
  readonly controlsVisible?: boolean;
  readonly style?: NsReactStyle;
  readonly onState?: (event: VideoPlayerStateEvent) => void;
  readonly onProgress?: (event: VideoPlayerProgressEvent) => void;
  readonly onToggleChrome?: (visible: boolean) => void;
  readonly onDismiss?: () => void;
  readonly onDragProgress?: (progress: number) => void;
}

export function NativeVideoPlayer({
  src,
  poster,
  aspectRatio,
  autoplay = true,
  loop = true,
  muted = false,
  dismissible = true,
  controlsVisible = true,
  style,
  onState,
  onProgress,
  onToggleChrome,
  onDismiss,
  onDragProgress,
}: NativeVideoPlayerProps) {
  const host = useNsReactHost();
  const useNativePlayer = isNativeMediaPluginRegistered(VIDEO_PLAYER_WIDGET_NAME, host?.platform);
  const [desktopPlaying, setDesktopPlaying] = useState(autoplay);
  const [desktopChromeOpen, setDesktopChromeOpen] = useState(controlsVisible);
  const containerRef = useRef<NsReactInstance | null>(null);
  const ctrlRef = useRef<VideoPlayerController | null>(null);

  const stateCbRef = useRef(onState);
  const progressCbRef = useRef(onProgress);
  const chromeCbRef = useRef(onToggleChrome);
  const dismissCbRef = useRef(onDismiss);
  const dragCbRef = useRef(onDragProgress);
  stateCbRef.current = onState;
  progressCbRef.current = onProgress;
  chromeCbRef.current = onToggleChrome;
  dismissCbRef.current = onDismiss;
  dragCbRef.current = onDragProgress;

  const initRef = useRef({
    src,
    poster,
    aspectRatio,
    autoplay,
    loop,
    muted,
    dismissible,
    controlsVisible,
  });

  useEffect(() => {
    if (!useNativePlayer) {
      stateCbRef.current?.({
        playing: desktopPlaying,
        buffering: false,
        ready: true,
        muted,
        positionMs: 0,
        durationMs: 0,
      });
      return;
    }
    const parent = containerRef.current;
    if (!host || !parent) return;

    if (getActiveWireRegistry() === null) {
      syncWireRegistry();
    }

    const init = initRef.current;
    const ctrl = new VideoPlayerController(host.kernel, {
      src: init.src,
      poster: init.poster,
      aspectRatio: init.aspectRatio,
      autoplay: init.autoplay,
      loop: init.loop,
      muted: init.muted,
      dismissible: init.dismissible,
      controlsVisible: init.controlsVisible,
    });

    ctrl
      .onState((ev) => stateCbRef.current?.(ev))
      .onProgress((ev) => progressCbRef.current?.(ev))
      .onToggleChrome((vis) => chromeCbRef.current?.(vis))
      .onDismiss(() => dismissCbRef.current?.())
      .onDragProgress((p) => dragCbRef.current?.(p));

    setStyleF32(host.kernel, ctrl.nodeId, StyleProp.WIDTH, 100, StyleUnit.PERCENT);
    setStyleF32(host.kernel, ctrl.nodeId, StyleProp.HEIGHT, 100, StyleUnit.PERCENT);
    host.kernel.appendChild(parent.id, ctrl.nodeId);

    const unregister = host.registerNodeValueListener(ctrl.nodeId, (eventName, rawValue) => {
      ctrl.handleNativeEvent(eventName, rawValue);
    });

    ctrlRef.current = ctrl;
    host.flush();

    return () => {
      unregister();
      ctrlRef.current = null;
      try {
        host.kernel.removeChild(parent.id, ctrl.nodeId);
        ctrl.destroy(true);
        host.flush();
      } catch {
        // Ignore teardown races.
      }
    };
  }, [host, useNativePlayer, desktopPlaying, muted]);

  const firstSrc = useRef(true);
  useEffect(() => {
    if (!useNativePlayer) return;
    if (firstSrc.current) {
      firstSrc.current = false;
      return;
    }
    const ctrl = ctrlRef.current;
    if (!ctrl || !host) return;
    ctrl.setSrc(src);
    if (poster !== undefined) ctrl.setPoster(poster);
    if (aspectRatio !== undefined) ctrl.setAspectRatio(aspectRatio);
    host.flush();
  }, [aspectRatio, host, poster, src, useNativePlayer]);

  if (!useNativePlayer) {
    return (
      <View
        onTap={() => {
          const next = !desktopChromeOpen;
          setDesktopChromeOpen(next);
          chromeCbRef.current?.(next);
        }}
        style={{
          position: 'absolute',
          left: 0,
          top: 0,
          right: 0,
          bottom: 0,
          backgroundColor: '#000000',
          alignItems: 'center',
          justifyContent: 'center',
          ...style,
        }}
      >
        {poster ? (
          <Image src={poster} stretch="aspectFit" style={{ width: '100%', height: '100%' }} />
        ) : null}
        <View
          onTap={() => setDesktopPlaying((p) => !p)}
          style={{
            position: 'absolute',
            paddingTop: 10,
            paddingBottom: 10,
            paddingLeft: 18,
            paddingRight: 18,
            borderRadius: 20,
            backgroundColor: '#AA0F172A',
          }}
        >
          <Text
            text={desktopPlaying ? 'Pause Video (Desktop Preview)' : 'Play Video (Desktop Preview)'}
            style={{ fontSize: 13, fontWeight: 'bold', color: '#FFFFFF' }}
          />
        </View>
      </View>
    );
  }

  return (
    <ContentView
      ref={containerRef}
      style={{
        position: 'absolute',
        left: 0,
        top: 0,
        right: 0,
        bottom: 0,
        ...style,
      }}
    />
  );
}
