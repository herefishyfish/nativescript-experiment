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
  StyleProp,
  StyleUnit,
  applyStyleSlab,
  compileCssToStyleSlab,
  compileTailwindClasses,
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

  it('has sideEffects: false and zero custom ns manifest', () => {
    const pkg = JSON.parse(
      readFileSync(resolve(import.meta.dirname, '..', 'package.json'), 'utf8'),
    ) as Record<string, unknown>;
    expect('ns' in pkg).toBe(false);
    expect(pkg['sideEffects']).toBe(false);
  });
});
