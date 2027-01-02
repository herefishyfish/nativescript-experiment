import {
  destroyNode,
  type CommandSink,
  type DynamicCommandTarget,
  type NodeId,
} from '@ns-experiment/kernel';
import {
  ImageViewerWidget,
  VideoPlayerWidget,
  parseVideoProgressPayload,
  parseVideoStatePayload,
  type MediaImageItem,
  type VideoPlayerProgressEvent,
  type VideoPlayerStateEvent,
} from './protocol.js';

export interface ImageViewerOptions {
  readonly images?: readonly MediaImageItem[] | undefined;
  readonly initialIndex?: number | undefined;
  readonly backgroundColor?: string | undefined;
}

export type MediaCommandTarget = DynamicCommandTarget & CommandSink<NodeId>;

export class ImageViewerController {
  readonly nodeId: NodeId;
  private readonly target: MediaCommandTarget;
  private destroyed = false;

  private pageChangeCb: ((index: number) => void) | undefined;
  private toggleChromeCb: ((visible: boolean) => void) | undefined;
  private dismissCb: (() => void) | undefined;
  private dragProgressCb: ((progress: number) => void) | undefined;

  constructor(target: MediaCommandTarget, options: ImageViewerOptions = {}) {
    this.target = target;
    this.nodeId = ImageViewerWidget.create(target);
    if (options.backgroundColor !== undefined) {
      this.setBackgroundColor(options.backgroundColor);
    }
    if (options.images !== undefined) {
      this.setImages(options.images);
    }
    if (options.initialIndex !== undefined) {
      this.setIndex(options.initialIndex);
    }
  }

  private assertAlive(): void {
    if (this.destroyed) {
      throw new Error(`ImageViewerController(nodeId=${this.nodeId}) has been destroyed.`);
    }
  }

  setImages(images: readonly MediaImageItem[]): this {
    this.assertAlive();
    ImageViewerWidget.set(this.target, this.nodeId, 'imagesJson', images);
    return this;
  }

  setIndex(index: number): this {
    this.assertAlive();
    ImageViewerWidget.set(this.target, this.nodeId, 'initialIndex', Math.max(0, Math.trunc(index)));
    return this;
  }

  setBackgroundColor(color: string): this {
    this.assertAlive();
    ImageViewerWidget.set(this.target, this.nodeId, 'backgroundColor', color);
    return this;
  }

  onPageChange(cb: ((index: number) => void) | undefined): this {
    this.pageChangeCb = cb;
    return this;
  }

  onToggleChrome(cb: ((visible: boolean) => void) | undefined): this {
    this.toggleChromeCb = cb;
    return this;
  }

  onDismiss(cb: (() => void) | undefined): this {
    this.dismissCb = cb;
    return this;
  }

  onDragProgress(cb: ((progress: number) => void) | undefined): this {
    this.dragProgressCb = cb;
    return this;
  }

  handleNativeEvent(eventName: string, rawValue: string): boolean {
    if (this.destroyed) return false;
    switch (eventName) {
      case 'pageChange': {
        const idx = Number.parseInt(rawValue, 10);
        if (Number.isFinite(idx) && idx >= 0) {
          this.pageChangeCb?.(idx);
        }
        return true;
      }
      case 'toggleChrome': {
        this.toggleChromeCb?.(rawValue !== '0');
        return true;
      }
      case 'dismiss': {
        this.dismissCb?.();
        return true;
      }
      case 'dragProgress': {
        const p = Number(rawValue);
        if (Number.isFinite(p)) {
          this.dragProgressCb?.(Math.max(0, Math.min(1, p)));
        }
        return true;
      }
      default:
        return false;
    }
  }

  destroy(destroyNativeNode = false): void {
    if (this.destroyed) return;
    this.destroyed = true;
    this.pageChangeCb = undefined;
    this.toggleChromeCb = undefined;
    this.dismissCb = undefined;
    this.dragProgressCb = undefined;
    if (destroyNativeNode) {
      destroyNode(this.target, this.nodeId);
    }
  }
}

export interface VideoPlayerOptions {
  readonly src?: string | undefined;
  readonly poster?: string | undefined;
  readonly aspectRatio?: number | undefined;
  readonly autoplay?: boolean | undefined;
  readonly loop?: boolean | undefined;
  readonly muted?: boolean | undefined;
  readonly playing?: boolean | undefined;
  readonly dismissible?: boolean | undefined;
  readonly controlsVisible?: boolean | undefined;
}

export class VideoPlayerController {
  readonly nodeId: NodeId;
  private readonly target: MediaCommandTarget;
  private destroyed = false;

  private stateCb: ((event: VideoPlayerStateEvent) => void) | undefined;
  private progressCb: ((event: VideoPlayerProgressEvent) => void) | undefined;
  private toggleChromeCb: ((visible: boolean) => void) | undefined;
  private dismissCb: (() => void) | undefined;
  private dragProgressCb: ((progress: number) => void) | undefined;

  constructor(target: MediaCommandTarget, options: VideoPlayerOptions = {}) {
    this.target = target;
    this.nodeId = VideoPlayerWidget.create(target);
    if (options.autoplay !== undefined) this.setAutoplay(options.autoplay);
    if (options.loop !== undefined) this.setLoop(options.loop);
    if (options.muted !== undefined) this.setMuted(options.muted);
    if (options.dismissible !== undefined) this.setDismissible(options.dismissible);
    if (options.controlsVisible !== undefined) this.setControlsVisible(options.controlsVisible);
    if (options.aspectRatio !== undefined) this.setAspectRatio(options.aspectRatio);
    if (options.poster !== undefined) this.setPoster(options.poster);
    if (options.src !== undefined) this.setSrc(options.src);
    if (options.playing !== undefined) this.setPlaying(options.playing);
  }

  private assertAlive(): void {
    if (this.destroyed) {
      throw new Error(`VideoPlayerController(nodeId=${this.nodeId}) has been destroyed.`);
    }
  }

  setSrc(src: string): this {
    this.assertAlive();
    VideoPlayerWidget.set(this.target, this.nodeId, 'src', src);
    return this;
  }

  setPoster(poster: string): this {
    this.assertAlive();
    VideoPlayerWidget.set(this.target, this.nodeId, 'poster', poster);
    return this;
  }

  setAspectRatio(ratio: number): this {
    this.assertAlive();
    VideoPlayerWidget.set(this.target, this.nodeId, 'aspectRatio', Number.isFinite(ratio) && ratio > 0 ? ratio : 0);
    return this;
  }

  setAutoplay(autoplay: boolean): this {
    this.assertAlive();
    VideoPlayerWidget.set(this.target, this.nodeId, 'autoplay', autoplay);
    return this;
  }

  setLoop(loop: boolean): this {
    this.assertAlive();
    VideoPlayerWidget.set(this.target, this.nodeId, 'loop', loop);
    return this;
  }

  setMuted(muted: boolean): this {
    this.assertAlive();
    VideoPlayerWidget.set(this.target, this.nodeId, 'muted', muted);
    return this;
  }

  setPlaying(playing: boolean): this {
    this.assertAlive();
    VideoPlayerWidget.set(this.target, this.nodeId, 'playing', playing);
    return this;
  }

  seekTo(ms: number): this {
    this.assertAlive();
    VideoPlayerWidget.set(this.target, this.nodeId, 'seekMs', Math.max(0, Math.round(ms)));
    return this;
  }

  setDismissible(dismissible: boolean): this {
    this.assertAlive();
    VideoPlayerWidget.set(this.target, this.nodeId, 'dismissible', dismissible);
    return this;
  }

  setControlsVisible(visible: boolean): this {
    this.assertAlive();
    VideoPlayerWidget.set(this.target, this.nodeId, 'controlsVisible', visible);
    return this;
  }

  onState(cb: ((event: VideoPlayerStateEvent) => void) | undefined): this {
    this.stateCb = cb;
    return this;
  }

  onProgress(cb: ((event: VideoPlayerProgressEvent) => void) | undefined): this {
    this.progressCb = cb;
    return this;
  }

  onToggleChrome(cb: ((visible: boolean) => void) | undefined): this {
    this.toggleChromeCb = cb;
    return this;
  }

  onDismiss(cb: (() => void) | undefined): this {
    this.dismissCb = cb;
    return this;
  }

  onDragProgress(cb: ((progress: number) => void) | undefined): this {
    this.dragProgressCb = cb;
    return this;
  }

  handleNativeEvent(eventName: string, rawValue: string): boolean {
    if (this.destroyed) return false;
    switch (eventName) {
      case 'state':
        this.stateCb?.(parseVideoStatePayload(rawValue));
        return true;
      case 'progress':
        this.progressCb?.(parseVideoProgressPayload(rawValue));
        return true;
      case 'toggleChrome':
        this.toggleChromeCb?.(rawValue !== '0');
        return true;
      case 'dismiss':
        this.dismissCb?.();
        return true;
      case 'dragProgress': {
        const p = Number(rawValue);
        if (Number.isFinite(p)) {
          this.dragProgressCb?.(Math.max(0, Math.min(1, p)));
        }
        return true;
      }
      default:
        return false;
    }
  }

  destroy(destroyNativeNode = false): void {
    if (this.destroyed) return;
    this.destroyed = true;
    this.stateCb = undefined;
    this.progressCb = undefined;
    this.toggleChromeCb = undefined;
    this.dismissCb = undefined;
    this.dragProgressCb = undefined;
    if (destroyNativeNode) {
      destroyNode(this.target, this.nodeId);
    }
  }
}
