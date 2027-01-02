import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  AlignItems,
  DisplayMode,
  EdgeMask,
  FlexDirection,
  HostVisibility,
  JustifyContent,
  SlabOpKind,
  StyleProp,
  StyleUnit,
  TransformProp,
  applyStyleSlab,
  compileCssToStyleSlab,
  compileCssTransitionMetadata,
  compileTailwindClasses,
  compileTransitionClasses,
  parseCssColorToRgba,
  type StyleCommandSink,
} from '../src/index.js';

function createRecordingStyleSink() {
  const ops: Array<Record<string, unknown>> = [];
  const sink: StyleCommandSink<number> = {
    setStyleF32(nodeId, propId, value, unit) {
      ops.push({ kind: 'f32', nodeId, propId, value, unit });
    },
    setStyleI32(nodeId, propId, value) {
      ops.push({ kind: 'i32', nodeId, propId, value });
    },
    setStyleEdgesF32(nodeId, propId, value, edgeMask) {
      ops.push({ kind: 'edges', nodeId, propId, value, edgeMask });
    },
    setHostBgColor(nodeId, rgba) {
      ops.push({ kind: 'bg', nodeId, rgba });
    },
    setHostOpacity(nodeId, opacity) {
      ops.push({ kind: 'opacity', nodeId, opacity });
    },
    setHostVisibility(nodeId, visibility) {
      ops.push({ kind: 'visibility', nodeId, visibility });
    },
    setHostClip(nodeId, clip) {
      ops.push({ kind: 'clip', nodeId, clip });
    },
    setHostTransform(nodeId, propId, value, unit) {
      ops.push({ kind: 'transform', nodeId, propId, value, unit });
    },
  };
  return { sink, ops };
}

describe('@ns-experiment/styles', () => {
  it('compiles CSS rules into binary numeric StyleSlabs and replays them with zero string parsing', () => {
    const slabs = compileCssToStyleSlab(`
      .card {
        display: flex;
        flex-direction: column;
        justify-content: space-between;
        align-items: center;
        width: 100%;
        height: 240px;
        padding: 16px 8px;
        margin-top: 12px;
        gap: 6px;
        background-color: #1e293b;
        opacity: 0.75;
        overflow: hidden;
      }
    `);

    const card = slabs['.card'];
    expect(card).toBeDefined();
    expect(card!.words).toBeInstanceOf(Uint32Array);
    expect(card!.count).toBe(13);

    const { sink, ops } = createRecordingStyleSink();
    applyStyleSlab(sink, 10, card!);

    expect(ops).toEqual([
      { kind: 'i32', nodeId: 10, propId: StyleProp.DISPLAY, value: DisplayMode.FLEX },
      { kind: 'i32', nodeId: 10, propId: StyleProp.FLEX_DIRECTION, value: FlexDirection.COLUMN },
      { kind: 'i32', nodeId: 10, propId: StyleProp.JUSTIFY_CONTENT, value: JustifyContent.SPACE_BETWEEN },
      { kind: 'i32', nodeId: 10, propId: StyleProp.ALIGN_ITEMS, value: AlignItems.CENTER },
      { kind: 'f32', nodeId: 10, propId: StyleProp.WIDTH, value: 100, unit: StyleUnit.PERCENT },
      { kind: 'f32', nodeId: 10, propId: StyleProp.HEIGHT, value: 240, unit: StyleUnit.POINTS },
      { kind: 'edges', nodeId: 10, propId: StyleProp.PADDING, value: 16, edgeMask: EdgeMask.VERTICAL },
      { kind: 'edges', nodeId: 10, propId: StyleProp.PADDING, value: 8, edgeMask: EdgeMask.HORIZONTAL },
      { kind: 'edges', nodeId: 10, propId: StyleProp.MARGIN, value: 12, edgeMask: EdgeMask.TOP },
      { kind: 'f32', nodeId: 10, propId: StyleProp.GAP, value: 6, unit: StyleUnit.POINTS },
      { kind: 'bg', nodeId: 10, rgba: 0x1e293bff },
      { kind: 'opacity', nodeId: 10, opacity: 0.75 },
      { kind: 'clip', nodeId: 10, clip: true },
    ]);
  });

  it('compiles Tailwind utility classes directly into packed StyleSlabs', () => {
    const slab = compileTailwindClasses(
      'flex flex-row items-center justify-between w-full h-[64px] px-4 py-2 gap-3 bg-slate-900 opacity-50 invisible overflow-hidden',
    );

    const { sink, ops } = createRecordingStyleSink();
    applyStyleSlab(sink, 4, slab);

    expect(ops).toEqual([
      { kind: 'i32', nodeId: 4, propId: StyleProp.DISPLAY, value: DisplayMode.FLEX },
      { kind: 'i32', nodeId: 4, propId: StyleProp.FLEX_DIRECTION, value: FlexDirection.ROW },
      { kind: 'i32', nodeId: 4, propId: StyleProp.ALIGN_ITEMS, value: AlignItems.CENTER },
      { kind: 'i32', nodeId: 4, propId: StyleProp.JUSTIFY_CONTENT, value: JustifyContent.SPACE_BETWEEN },
      { kind: 'f32', nodeId: 4, propId: StyleProp.WIDTH, value: 100, unit: StyleUnit.PERCENT },
      { kind: 'f32', nodeId: 4, propId: StyleProp.HEIGHT, value: 64, unit: StyleUnit.POINTS },
      { kind: 'edges', nodeId: 4, propId: StyleProp.PADDING, value: 16, edgeMask: EdgeMask.HORIZONTAL },
      { kind: 'edges', nodeId: 4, propId: StyleProp.PADDING, value: 8, edgeMask: EdgeMask.VERTICAL },
      { kind: 'f32', nodeId: 4, propId: StyleProp.GAP, value: 12, unit: StyleUnit.POINTS },
      { kind: 'bg', nodeId: 4, rgba: 0x0f172aff },
      { kind: 'opacity', nodeId: 4, opacity: 0.5 },
      { kind: 'visibility', nodeId: 4, visibility: HostVisibility.HIDDEN },
      { kind: 'clip', nodeId: 4, clip: true },
    ]);
  });

  it('parses CSS hex, rgba(), and named colors into 0xRRGGBBAA uint32', () => {
    expect(parseCssColorToRgba('#f0a')).toBe(0xff00aaff);
    expect(parseCssColorToRgba('#11223344')).toBe(0x11223344);
    expect(parseCssColorToRgba('rgba(255, 128, 0, 0.5)')).toBe(0xff800080);
    expect(parseCssColorToRgba('transparent')).toBe(0x00000000);
  });

  it('lowers CSS transform and Tailwind transform utilities into HOST_TRANSFORM slab ops', () => {
    expect(SlabOpKind.HOST_TRANSFORM).toBe(8);

    const cssSlabs = compileCssToStyleSlab(`
      .moved {
        transform: translate(12px, 25%) scale(1.5, 0.5) rotate(0.25turn);
      }
      .reset {
        transform: none;
      }
    `);
    const { sink, ops } = createRecordingStyleSink();
    applyStyleSlab(sink, 3, cssSlabs['.moved']!);
    applyStyleSlab(sink, 3, cssSlabs['.reset']!);

    expect(ops).toEqual([
      { kind: 'transform', nodeId: 3, propId: TransformProp.TRANSLATE_X, value: 12, unit: StyleUnit.POINTS },
      { kind: 'transform', nodeId: 3, propId: TransformProp.TRANSLATE_Y, value: 25, unit: StyleUnit.PERCENT },
      { kind: 'transform', nodeId: 3, propId: TransformProp.SCALE_X, value: 1.5, unit: 0 },
      { kind: 'transform', nodeId: 3, propId: TransformProp.SCALE_Y, value: 0.5, unit: 0 },
      { kind: 'transform', nodeId: 3, propId: TransformProp.ROTATE, value: 90, unit: 0 },
      { kind: 'transform', nodeId: 3, propId: TransformProp.RESET, value: 0, unit: 0 },
    ]);

    const tw = compileTailwindClasses('translate-x-4 -translate-y-2 scale-110 -rotate-45 translate-x-px');
    const twSink = createRecordingStyleSink();
    applyStyleSlab(twSink.sink, 5, tw);
    expect(twSink.ops).toEqual([
      { kind: 'transform', nodeId: 5, propId: TransformProp.TRANSLATE_X, value: 16, unit: StyleUnit.POINTS },
      { kind: 'transform', nodeId: 5, propId: TransformProp.TRANSLATE_Y, value: -8, unit: StyleUnit.POINTS },
      { kind: 'transform', nodeId: 5, propId: TransformProp.SCALE_X, value: 1.100000023841858, unit: 0 },
      { kind: 'transform', nodeId: 5, propId: TransformProp.SCALE_Y, value: 1.100000023841858, unit: 0 },
      { kind: 'transform', nodeId: 5, propId: TransformProp.ROTATE, value: -45, unit: 0 },
      { kind: 'transform', nodeId: 5, propId: TransformProp.TRANSLATE_X, value: 1, unit: StyleUnit.POINTS },
    ]);
  });

  it('compiles Tailwind transition classes and CSS transition metadata at build time', () => {
    expect(
      compileTransitionClasses('transition-transform duration-300 delay-100 ease-out'),
    ).toEqual([
      {
        properties: ['transform'],
        durationMs: 300,
        delayMs: 100,
        curve: 'easeOut',
      },
    ]);
    expect(
      compileTransitionClasses('transition-opacity ease-[cubic-bezier(0.2,0,0,1)]'),
    ).toEqual([
      {
        properties: ['opacity'],
        durationMs: 150,
        delayMs: 0,
        curve: { kind: 'cubicBezier', x1: 0.2, y1: 0, x2: 0, y2: 1 },
      },
    ]);
    expect(compileTransitionClasses('transition-all duration-200 transition-none')).toEqual([]);

    const meta = compileCssTransitionMetadata(`
      .btn {
        transition: opacity 250ms ease-in-out 50ms, transform 0.3s cubic-bezier(0.4, 0, 0.2, 1);
      }
      .step {
        transition-property: opacity, transform;
        transition-duration: 200ms, 400ms;
        transition-delay: 25ms;
        transition-timing-function: steps(4, start);
      }
      .static {
        display: flex;
      }
    `);

    expect(meta['.static']).toBeUndefined();
    expect(meta['.btn']).toEqual([
      { properties: ['opacity'], durationMs: 250, delayMs: 50, curve: 'easeInOut' },
      {
        properties: ['transform'],
        durationMs: 300,
        delayMs: 0,
        curve: { kind: 'cubicBezier', x1: 0.4, y1: 0, x2: 0.2, y2: 1 },
      },
    ]);
    expect(meta['.step']).toEqual([
      {
        properties: ['opacity'],
        durationMs: 200,
        delayMs: 25,
        curve: { kind: 'steps', count: 4, jumpEnd: false },
      },
      {
        properties: ['transform'],
        durationMs: 400,
        delayMs: 25,
        curve: { kind: 'steps', count: 4, jumpEnd: false },
      },
    ]);
  });

  it('has sideEffects: false and zero custom ns manifest', () => {
    const pkg = JSON.parse(
      readFileSync(resolve(import.meta.dirname, '..', 'package.json'), 'utf8'),
    ) as Record<string, unknown>;
    expect('ns' in pkg).toBe(false);
    expect(pkg['sideEffects']).toBe(false);
  });
});
