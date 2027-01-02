import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  CommandProducer,
  CommandRingBuffer,
  CommandRingReader,
  Opcode,
  WidgetOpcode,
  decodeSlabUtf8,
  resetWireRegistry,
  syncWireRegistry,
  u32ToF32,
  type DecodedCommand,
} from '@ns-experiment/kernel';
import {
  IMAGE_VIEWER_WIDGET_NAME,
  ImageViewerController,
  ImageViewerWidget,
  VIDEO_PLAYER_WIDGET_NAME,
  VideoPlayerController,
  VideoPlayerWidget,
  parseVideoProgressPayload,
  parseVideoStatePayload,
} from '../src/index.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const pkgRoot = path.resolve(__dirname, '..');
const androidPkgRoot = path.resolve(pkgRoot, '..', 'android');

interface CapturedCommand extends DecodedCommand {
  readonly payloadText?: string | undefined;
}

function drainAll(ring: CommandRingBuffer): CapturedCommand[] {
  const out: CapturedCommand[] = [];
  CommandRingReader.attach(ring).drain((cmd) => {
    out.push({
      opcode: cmd.opcode,
      flags: cmd.flags,
      propId: cmd.propId,
      nodeId: cmd.nodeId,
      arg0: cmd.arg0,
      arg1: cmd.arg1,
      ...(cmd.slabBytes !== undefined
        ? { slabBytes: cmd.slabBytes, payloadText: decodeSlabUtf8(cmd.slabBytes) }
        : {}),
    });
  });
  return out;
}

function createTestProducer(): { ring: CommandRingBuffer; producer: CommandProducer } {
  const ring = CommandRingBuffer.create({ capacity: 1024, slabCapacity: 128 * 1024 });
  const producer = new CommandProducer(ring);
  return { ring, producer };
}

describe('@ns-experiment/widget-media', () => {
  beforeEach(() => {
    resetWireRegistry({ keepSchemas: true });
    syncWireRegistry();
  });

  it('matches every ImageViewer and VideoPlayer TS prop 1-to-1 with Kotlin plugin handlers', () => {
    const imgKt = readFileSync(
      path.join(
        androidPkgRoot,
        'platforms',
        'android',
        'src',
        'main',
        'java',
        'org',
        'nativescript',
        'experiment',
        'media',
        'NsImageViewerPlugin.kt',
      ),
      'utf8',
    );
    const vidKt = readFileSync(
      path.join(
        androidPkgRoot,
        'platforms',
        'android',
        'src',
        'main',
        'java',
        'org',
        'nativescript',
        'experiment',
        'media',
        'NsVideoPlayerPlugin.kt',
      ),
      'utf8',
    );
    const extractProps = (src: string) =>
      [...src.matchAll(/on(?:Str|I32|I32Pair|Bool|F32|Color|RgbaColor)Prop\(\s*"([^"]+)"\s*\)/g)]
        .map((m) => m[1]!)
        .sort();

    expect(extractProps(imgKt)).toEqual(Object.keys(ImageViewerWidget.schema.props).sort());
    expect(extractProps(vidKt)).toEqual(Object.keys(VideoPlayerWidget.schema.props).sort());

    const spi = readFileSync(
      path.join(
        androidPkgRoot,
        'platforms',
        'android',
        'src',
        'main',
        'resources',
        'META-INF',
        'services',
        'org.nativescript.experiment.NsWidgetPlugin',
      ),
      'utf8',
    )
      .trim()
      .split(/\r?\n/)
      .map((l) => l.trim());
    expect(spi).toEqual([
      'org.nativescript.experiment.media.NsImageViewerPlugin',
      'org.nativescript.experiment.media.NsVideoPlayerPlugin',
    ]);
  });

  it('emits ImageViewer commands and routes pageChange / toggleChrome / dismiss events', () => {
    const { ring, producer } = createTestProducer();
    const images = [
      { fullsize: 'https://cdn.example/1-full.jpg', thumb: 'https://cdn.example/1-thumb.jpg', alt: 'First' },
      { fullsize: 'https://cdn.example/2-full.jpg', thumb: 'https://cdn.example/2-thumb.jpg' },
    ];
    const ctrl = new ImageViewerController(producer, {
      images,
      initialIndex: 1,
      backgroundColor: '#000000',
    });

    const cmds = drainAll(ring);
    expect(cmds[0]!.opcode).toBe(Opcode.CREATE_DYNAMIC);
    expect(IMAGE_VIEWER_WIDGET_NAME).toBe('ns/ImageViewer');

    const byProp = new Map(cmds.slice(1).map((c) => [c.propId, c]));
    expect(JSON.parse(byProp.get(ImageViewerWidget.propIds.imagesJson)!.payloadText!)).toEqual(images);
    expect(byProp.get(ImageViewerWidget.propIds.initialIndex)?.arg0).toBe(1);
    expect(byProp.get(ImageViewerWidget.propIds.backgroundColor)?.arg0).toBe(0xff000000 >>> 0);

    const pages: number[] = [];
    const chromes: boolean[] = [];
    let dismissed = 0;
    const drags: number[] = [];

    ctrl
      .onPageChange((idx) => pages.push(idx))
      .onToggleChrome((vis) => chromes.push(vis))
      .onDismiss(() => {
        dismissed += 1;
      })
      .onDragProgress((p) => drags.push(p));

    expect(ctrl.handleNativeEvent('pageChange', '0')).toBe(true);
    expect(ctrl.handleNativeEvent('toggleChrome', '0')).toBe(true);
    expect(ctrl.handleNativeEvent('dragProgress', '0.45')).toBe(true);
    expect(ctrl.handleNativeEvent('dismiss', '1')).toBe(true);
    expect(pages).toEqual([0]);
    expect(chromes).toEqual([false]);
    expect(drags).toEqual([0.45]);
    expect(dismissed).toBe(1);

    ctrl.destroy(true);
    const destroyCmds = drainAll(ring);
    expect(destroyCmds).toHaveLength(1);
    expect(destroyCmds[0]!.opcode).toBe(Opcode.DESTROY_NODE);
  });

  it('emits VideoPlayer commands and parses HLS playback state and progress', () => {
    const { ring, producer } = createTestProducer();
    const ctrl = new VideoPlayerController(producer, {
      src: 'https://video.bsky.app/watch/did%3Aplc%3A123/playlist.m3u8',
      poster: 'https://video.bsky.app/watch/did%3Aplc%3A123/thumbnail.jpg',
      aspectRatio: 16 / 9,
      autoplay: true,
      loop: true,
      muted: false,
      dismissible: true,
      controlsVisible: true,
    });

    const cmds = drainAll(ring);
    expect(cmds[0]!.opcode).toBe(Opcode.CREATE_DYNAMIC);
    expect(VIDEO_PLAYER_WIDGET_NAME).toBe('ns/VideoPlayer');
    const byProp = new Map(cmds.slice(1).map((c) => [c.propId, c]));
    expect(byProp.get(VideoPlayerWidget.propIds.src)?.payloadText).toContain('playlist.m3u8');
    expect(byProp.get(VideoPlayerWidget.propIds.poster)?.payloadText).toContain('thumbnail.jpg');
    expect(u32ToF32(byProp.get(VideoPlayerWidget.propIds.aspectRatio)!.arg0)).toBeCloseTo(16 / 9, 3);
    expect(byProp.get(VideoPlayerWidget.propIds.autoplay)?.arg0).toBe(1);
    expect(byProp.get(VideoPlayerWidget.propIds.loop)?.arg0).toBe(1);
    expect(byProp.get(VideoPlayerWidget.propIds.muted)?.arg0).toBe(0);

    ctrl.setMuted(true).setPlaying(false).seekTo(4200);
    const mutCmds = drainAll(ring);
    expect(mutCmds).toHaveLength(3);
    expect(mutCmds[0]!.opcode).toBe(WidgetOpcode.DYNAMIC);
    expect(mutCmds[2]!.arg0).toBe(4200);

    expect(
      parseVideoStatePayload(
        '{"playing":true,"buffering":false,"ready":true,"muted":false,"durationMs":15000,"positionMs":3200}',
      ),
    ).toEqual({
      playing: true,
      buffering: false,
      ready: true,
      muted: false,
      durationMs: 15000,
      positionMs: 3200,
    });
    expect(parseVideoProgressPayload('3200,15000,9000')).toEqual({
      positionMs: 3200,
      durationMs: 15000,
      bufferedMs: 9000,
    });

    ctrl.destroy(true);
  });
});
