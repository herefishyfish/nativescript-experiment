import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it, vi } from 'vitest';
import {
  CommandProducer,
  CommandRingBuffer,
  CommandRingReader,
  EdgeMask,
  Opcode,
  StyleUnit,
  WidgetOpcode,
  createKernel,
  decodeSlabUtf8,
  toNodeId,
  u32ToF32,
  type CommandSink,
  type DecodedCommand,
  type NodeId,
} from '@ns-experiment/kernel';
import {
  MASON_ABI_MAJOR,
  MASON_ABI_MINOR,
  MASON_ABI_PATCH,
  MASON_AVAIL_MAX_CONTENT,
  MASON_AVAIL_MIN_CONTENT,
  MASON_BORDER_SPEC_BYTES,
  MASON_CLIP_PATH_BYTES,
  MASON_DIM_INDEFINITE,
  MASON_FILTER_OP_BYTES,
  MASON_GRADIENT_BYTES,
  MASON_GRADIENT_STOP_BYTES,
  MASON_MAX_BACKDROP_FILTERS,
  MASON_MAX_BOX_SHADOWS,
  MASON_MAX_CLIP_POINTS,
  MASON_MAX_FILTERS,
  MASON_MAX_GRADIENT_LAYERS,
  MASON_MAX_GRADIENT_STOPS,
  MASON_MAX_TEXT_SHADOWS,
  MASON_MEASURE_SIZE_BYTES,
  MASON_NON_FLATTENABLE_MASK,
  MASON_RECT_BYTES,
  MASON_RECT_WORDS,
  MASON_RING_OP_APPLY_CSS_BLOCK,
  MASON_RING_OP_LAYOUT_SET_STR,
  MASON_SHADOW_BYTES,
  MASON_STATS_BYTES,
  MASON_STATS_WORDS,
  MASON_TEXT_VISUAL_BYTES,
  MASON_TRANSFORM_VISUAL_BYTES,
  MASON_VERSION,
  MASON_VIEW_PROP_GRID_COLS_SPEC,
  MASON_VIEW_PROP_GRID_ROWS_SPEC,
  MASON_VISUAL_STYLE_BYTES,
  MasonAlignContent,
  MasonWireAlignItems,
  MasonAlignSelf,
  MasonBgClip,
  MasonBgSize,
  MasonBlendMode,
  MasonBorderStyle,
  MasonBoxSizing,
  MasonClear,
  MasonClipPathKind,
  MasonCursor,
  MasonDirection,
  MasonWireDisplay,
  MasonDock,
  MasonEdgeMask,
  MasonFilterKind,
  MasonFlatteningTree,
  MasonWireFlexDirection,
  MasonWireFlexWrap,
  MasonFloat,
  MasonFontStyle,
  MasonFontVariantNumeric,
  MasonGradientKind,
  MasonGridAutoFlow,
  MasonWireJustifyContent,
  MasonLayoutMode,
  MasonListStylePos,
  MasonListStyleType,
  MasonMobileAlign,
  MasonNodeFlags,
  MasonObjectFit,
  MasonOrientation,
  MasonOverflow,
  MasonPointerEvents,
  MasonPositionType,
  MasonRectFlags,
  MasonStatus,
  MasonStyleProp,
  MasonTextAlign,
  MasonTextDecoLine,
  MasonTextDecoStyle,
  MasonTextOverflow,
  MasonTextTransform,
  MasonTextWrap,
  MasonUnit,
  MasonVerticalAlign,
  MasonVisibility,
  MasonVisualFlags,
  MasonWhiteSpace,
  MasonWritingMode,
  applyCssBlock,
  applyWebStyleToKernel,
  buildFlattenedTree,
  canFlattenNodeFlags,
  computeMasonStatsMetrics,
  decodeDirtyRects,
  decodeMasonStats,
  decodeVisualStyle,
  encodeDirtyRects,
  encodeMasonStats,
  forEachDirtyRect,
  isCollapsedRect,
  isDirtyRect,
  isFlattenedRect,
  parseMasonStats,
  setAspectRatio,
  setBoxSizing,
  setClear,
  setDirection,
  setFloat,
  setGridArea,
  setGridAutoColumns,
  setGridAutoFlow,
  setGridAutoRows,
  setGridPlacement,
  setGridTemplateAreas,
  setGridTemplateColumns,
  setGridTemplateRows,
  setLayoutMode,
  setLayoutOnlyHint,
  setLogicalInsets,
  setLogicalMargins,
  setLogicalPaddings,
  setOverflow,
  setPosition,
  setPositionFixed,
  setPositionSticky,
  setStyleStr,
  setWebDisplay,
  setWritingMode,
  setZIndex,
  type MasonCommandSink,
  type MasonRect,
  type MasonStats,
} from '../src/index.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const HEADER_PATH = path.resolve(__dirname, '../native/ns_mason.h');

/* ============================================================================
 * Minimal C11 header parser for zero-drift verification against `ns_mason.h`
 * ============================================================================ */

function stripCComments(src: string): string {
  return src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '');
}

function evalCExpr(raw: string): number {
  const cleaned = raw
    .trim()
    .replace(/\b(0x[0-9a-fA-F]+|\d+)[uUlL]+\b/g, '$1')
    .replace(/(-?\d+(?:\.\d+)?)f\b/gi, '$1');

  if (!/^[0-9a-fA-FxX\s()+\-|<<>>.]+$/.test(cleaned)) {
    throw new Error(`Unsupported C constant expression in ns_mason.h: "${raw}"`);
  }
  return Number(new Function(`return (${cleaned});`)());
}

function parseHeaderDefines(headerSrc: string): Map<string, number> {
  const clean = stripCComments(headerSrc);
  const defines = new Map<string, number>();
  const re = /^[ \t]*#define[ \t]+(NS_MASON_[A-Z0-9_]+)[ \t]+([^\r\n]+)$/gm;
  let match: RegExpExecArray | null;
  while ((match = re.exec(clean)) !== null) {
    const name = match[1]!;
    const expr = match[2]!.trim();
    if (!expr) continue;
    defines.set(name, evalCExpr(expr));
  }
  return defines;
}

function parseHeaderEnums(headerSrc: string): Map<string, Map<string, number>> {
  const clean = stripCComments(headerSrc);
  const enums = new Map<string, Map<string, number>>();
  const enumRe = /typedef\s+enum\s+([a-z0-9_]+)\s*\{([^}]*)\}\s*([a-z0-9_]+)\s*;/g;
  let match: RegExpExecArray | null;
  while ((match = enumRe.exec(clean)) !== null) {
    const typedefName = match[3]!;
    const body = match[2]!;
    const entries = new Map<string, number>();
    let nextVal = 0;
    for (const part of body.split(',')) {
      const trimmed = part.trim();
      if (!trimmed) continue;
      const eqIdx = trimmed.indexOf('=');
      if (eqIdx !== -1) {
        const key = trimmed.slice(0, eqIdx).trim();
        const val = evalCExpr(trimmed.slice(eqIdx + 1));
        entries.set(key, val);
        nextVal = val + 1;
      } else {
        entries.set(trimmed, nextVal);
        nextVal++;
      }
    }
    enums.set(typedefName, entries);
  }
  return enums;
}

function parseAllStructLayouts(
  headerSrc: string,
  defines: Map<string, number>,
): Map<string, { size: number; align: number }> {
  const clean = stripCComments(headerSrc);
  const layouts = new Map<string, { size: number; align: number }>();
  const re = /typedef\s+struct\s+[a-z0-9_]+\s*\{([^}]*)\}\s*([a-z0-9_]+)\s*;/g;

  const resolveType = (cType: string): { size: number; align: number } => {
    switch (cType) {
      case 'uint8_t':
      case 'int8_t':
        return { size: 1, align: 1 };
      case 'uint16_t':
      case 'int16_t':
        return { size: 2, align: 2 };
      case 'uint32_t':
      case 'int32_t':
      case 'float':
        return { size: 4, align: 4 };
      case 'uint64_t':
      case 'int64_t':
      case 'double':
        return { size: 8, align: 8 };
      default: {
        const nested = layouts.get(cType);
        if (nested) return nested;
        throw new Error(`Unsupported C field type: ${cType}`);
      }
    }
  };

  let match: RegExpExecArray | null;
  while ((match = re.exec(clean)) !== null) {
    const body = match[1]!;
    const typedefName = match[2]!;
    let offset = 0;
    let maxAlign = 1;
    for (const line of body.split(';')) {
      const trimmed = line.trim();
      if (!trimmed) continue;
      const parts = trimmed.split(/\s+/);
      const { size, align } = resolveType(parts[0]!);
      let count = 1;
      const fieldSpec = parts.slice(1).join('');
      const arrRe = /\[([^\]]+)\]/g;
      let arrMatch: RegExpExecArray | null;
      while ((arrMatch = arrRe.exec(fieldSpec)) !== null) {
        const rawDim = arrMatch[1]!.trim();
        const dim = defines.has(rawDim) ? defines.get(rawDim)! : evalCExpr(rawDim);
        count *= dim;
      }
      if (align > maxAlign) maxAlign = align;
      offset = Math.ceil(offset / align) * align + size * count;
    }
    layouts.set(typedefName, { size: Math.ceil(offset / maxAlign) * maxAlign, align: maxAlign });
  }
  return layouts;
}

function extractTsNumericEnum(enumObj: Record<string, string | number>): Map<string, number> {
  const out = new Map<string, number>();
  for (const [k, v] of Object.entries(enumObj)) {
    if (typeof v === 'number') {
      out.set(k, v);
    }
  }
  return out;
}

function assertEnumMatchesHeader(
  headerEnums: Map<string, Map<string, number>>,
  cTypedefName: string,
  cPrefix: string,
  tsEnum: Record<string, string | number>,
): void {
  const cEntries = headerEnums.get(cTypedefName);
  expect(cEntries, `Expected C enum ${cTypedefName} in ns_mason.h`).toBeDefined();
  const tsEntries = extractTsNumericEnum(tsEnum);

  expect(tsEntries.size, `${cTypedefName} member count mismatch`).toBe(cEntries!.size);
  for (const [cName, cVal] of cEntries!) {
    expect(cName.startsWith(cPrefix), `${cName} should start with ${cPrefix}`).toBe(true);
    const tsName = cName.slice(cPrefix.length);
    expect(tsEntries.has(tsName), `Missing TS member ${tsName} for ${cName}`).toBe(true);
    expect(tsEntries.get(tsName), `Value mismatch for ${cName} vs ${tsName}`).toBe(cVal);
  }
}

/* ============================================================================
 * 1. Zero-Drift C Header vs TypeScript ABI Verification
 * ============================================================================ */

describe('Mason C header (ns_mason.h) 1-to-1 ABI parity', () => {
  const headerSrc = fs.readFileSync(HEADER_PATH, 'utf8');
  const defines = parseHeaderDefines(headerSrc);
  const enums = parseHeaderEnums(headerSrc);
  const structLayouts = parseAllStructLayouts(headerSrc, defines);

  it('matches every #define ABI version, sentinel, capacity, and ring opcode constant', () => {
    expect(defines.get('NS_MASON_ABI_MAJOR')).toBe(MASON_ABI_MAJOR);
    expect(defines.get('NS_MASON_ABI_MINOR')).toBe(MASON_ABI_MINOR);
    expect(defines.get('NS_MASON_ABI_PATCH')).toBe(MASON_ABI_PATCH);
    expect(MASON_VERSION).toBe(0x00020100);

    expect(defines.get('NS_MASON_DIM_INDEFINITE')).toBe(MASON_DIM_INDEFINITE);
    expect(defines.get('NS_MASON_AVAIL_MAX_CONTENT')).toBe(MASON_AVAIL_MAX_CONTENT);
    expect(defines.get('NS_MASON_AVAIL_MIN_CONTENT')).toBe(MASON_AVAIL_MIN_CONTENT);
    expect(defines.get('NS_MASON_RING_OP_LAYOUT_SET_STR')).toBe(MASON_RING_OP_LAYOUT_SET_STR);
    expect(defines.get('NS_MASON_RING_OP_APPLY_CSS_BLOCK')).toBe(MASON_RING_OP_APPLY_CSS_BLOCK);

    expect(defines.get('NS_MASON_MAX_GRADIENT_LAYERS')).toBe(MASON_MAX_GRADIENT_LAYERS);
    expect(defines.get('NS_MASON_MAX_GRADIENT_STOPS')).toBe(MASON_MAX_GRADIENT_STOPS);
    expect(defines.get('NS_MASON_MAX_BOX_SHADOWS')).toBe(MASON_MAX_BOX_SHADOWS);
    expect(defines.get('NS_MASON_MAX_TEXT_SHADOWS')).toBe(MASON_MAX_TEXT_SHADOWS);
    expect(defines.get('NS_MASON_MAX_FILTERS')).toBe(MASON_MAX_FILTERS);
    expect(defines.get('NS_MASON_MAX_BACKDROP_FILTERS')).toBe(MASON_MAX_BACKDROP_FILTERS);
    expect(defines.get('NS_MASON_MAX_CLIP_POINTS')).toBe(MASON_MAX_CLIP_POINTS);
    expect(defines.size).toBe(15);
  });

  it('bijectively matches every typedef enum in ns_mason.h', () => {
    assertEnumMatchesHeader(enums, 'ns_mason_status_t', 'NS_MASON_', MasonStatus);
    assertEnumMatchesHeader(enums, 'ns_mason_layout_mode_t', 'NS_MASON_LAYOUT_', MasonLayoutMode);
    assertEnumMatchesHeader(enums, 'ns_mason_node_flags_t', 'NS_MASON_NODE_', MasonNodeFlags);
    assertEnumMatchesHeader(enums, 'ns_mason_rect_flags_t', 'NS_MASON_RECT_', MasonRectFlags);
    assertEnumMatchesHeader(enums, 'ns_mason_unit_t', 'NS_MASON_UNIT_', MasonUnit);
    assertEnumMatchesHeader(enums, 'ns_mason_edge_mask_t', 'NS_MASON_EDGE_', MasonEdgeMask);
    assertEnumMatchesHeader(enums, 'ns_mason_prop_t', 'NS_MASON_PROP_', MasonStyleProp);
    assertEnumMatchesHeader(enums, 'ns_mason_display_t', 'NS_MASON_DISPLAY_', MasonWireDisplay);
    assertEnumMatchesHeader(enums, 'ns_mason_flex_direction_t', 'NS_MASON_FLEX_', MasonWireFlexDirection);
    assertEnumMatchesHeader(enums, 'ns_mason_flex_wrap_t', 'NS_MASON_FLEX_', MasonWireFlexWrap);
    assertEnumMatchesHeader(enums, 'ns_mason_justify_content_t', 'NS_MASON_JUSTIFY_', MasonWireJustifyContent);
    assertEnumMatchesHeader(enums, 'ns_mason_align_items_t', 'NS_MASON_ALIGN_ITEMS_', MasonWireAlignItems);
    assertEnumMatchesHeader(enums, 'ns_mason_align_self_t', 'NS_MASON_ALIGN_SELF_', MasonAlignSelf);
    assertEnumMatchesHeader(enums, 'ns_mason_align_content_t', 'NS_MASON_ALIGN_CONTENT_', MasonAlignContent);
    assertEnumMatchesHeader(enums, 'ns_mason_position_type_t', 'NS_MASON_POSITION_', MasonPositionType);
    assertEnumMatchesHeader(enums, 'ns_mason_grid_auto_flow_t', 'NS_MASON_GRID_FLOW_', MasonGridAutoFlow);
    assertEnumMatchesHeader(enums, 'ns_mason_overflow_t', 'NS_MASON_OVERFLOW_', MasonOverflow);
    assertEnumMatchesHeader(enums, 'ns_mason_box_sizing_t', 'NS_MASON_BOX_SIZING_', MasonBoxSizing);
    assertEnumMatchesHeader(enums, 'ns_mason_dock_t', 'NS_MASON_DOCK_', MasonDock);
    assertEnumMatchesHeader(enums, 'ns_mason_orientation_t', 'NS_MASON_ORIENTATION_', MasonOrientation);
    assertEnumMatchesHeader(enums, 'ns_mason_mobile_align_t', 'NS_MASON_MOBILE_ALIGN_', MasonMobileAlign);

    // v2.1.0 CSS visual, layout & typography enums
    assertEnumMatchesHeader(enums, 'ns_mason_direction_t', 'NS_MASON_DIR_', MasonDirection);
    assertEnumMatchesHeader(enums, 'ns_mason_writing_mode_t', 'NS_MASON_WRITING_', MasonWritingMode);
    assertEnumMatchesHeader(enums, 'ns_mason_float_t', 'NS_MASON_FLOAT_', MasonFloat);
    assertEnumMatchesHeader(enums, 'ns_mason_clear_t', 'NS_MASON_CLEAR_', MasonClear);
    assertEnumMatchesHeader(enums, 'ns_mason_border_style_t', 'NS_MASON_BORDER_', MasonBorderStyle);
    assertEnumMatchesHeader(enums, 'ns_mason_gradient_kind_t', 'NS_MASON_GRADIENT_', MasonGradientKind);
    assertEnumMatchesHeader(enums, 'ns_mason_bg_clip_t', 'NS_MASON_BG_CLIP_', MasonBgClip);
    assertEnumMatchesHeader(enums, 'ns_mason_bg_size_t', 'NS_MASON_BG_SIZE_', MasonBgSize);
    assertEnumMatchesHeader(enums, 'ns_mason_filter_kind_t', 'NS_MASON_FILTER_', MasonFilterKind);
    assertEnumMatchesHeader(enums, 'ns_mason_clip_path_kind_t', 'NS_MASON_CLIP_', MasonClipPathKind);
    assertEnumMatchesHeader(enums, 'ns_mason_font_style_t', 'NS_MASON_FONT_STYLE_', MasonFontStyle);
    assertEnumMatchesHeader(enums, 'ns_mason_text_align_t', 'NS_MASON_TEXT_ALIGN_', MasonTextAlign);
    assertEnumMatchesHeader(enums, 'ns_mason_text_deco_line_t', 'NS_MASON_TEXT_DECO_', MasonTextDecoLine);
    assertEnumMatchesHeader(enums, 'ns_mason_text_deco_style_t', 'NS_MASON_TEXT_DECO_', MasonTextDecoStyle);
    assertEnumMatchesHeader(enums, 'ns_mason_text_transform_t', 'NS_MASON_TEXT_TRANSFORM_', MasonTextTransform);
    assertEnumMatchesHeader(enums, 'ns_mason_text_overflow_t', 'NS_MASON_TEXT_OVERFLOW_', MasonTextOverflow);
    assertEnumMatchesHeader(enums, 'ns_mason_white_space_t', 'NS_MASON_WHITE_SPACE_', MasonWhiteSpace);
    assertEnumMatchesHeader(enums, 'ns_mason_text_wrap_t', 'NS_MASON_TEXT_WRAP_', MasonTextWrap);
    assertEnumMatchesHeader(enums, 'ns_mason_vertical_align_t', 'NS_MASON_VERTICAL_ALIGN_', MasonVerticalAlign);
    assertEnumMatchesHeader(enums, 'ns_mason_font_variant_numeric_t', 'NS_MASON_FVN_', MasonFontVariantNumeric);
    assertEnumMatchesHeader(enums, 'ns_mason_visibility_t', 'NS_MASON_VISIBILITY_', MasonVisibility);
    assertEnumMatchesHeader(enums, 'ns_mason_object_fit_t', 'NS_MASON_OBJECT_FIT_', MasonObjectFit);
    assertEnumMatchesHeader(enums, 'ns_mason_pointer_events_t', 'NS_MASON_POINTER_EVENTS_', MasonPointerEvents);
    assertEnumMatchesHeader(enums, 'ns_mason_cursor_t', 'NS_MASON_CURSOR_', MasonCursor);
    assertEnumMatchesHeader(enums, 'ns_mason_blend_mode_t', 'NS_MASON_BLEND_', MasonBlendMode);
    assertEnumMatchesHeader(enums, 'ns_mason_list_style_type_t', 'NS_MASON_LIST_', MasonListStyleType);
    assertEnumMatchesHeader(enums, 'ns_mason_list_style_pos_t', 'NS_MASON_LIST_POS_', MasonListStylePos);
    assertEnumMatchesHeader(enums, 'ns_mason_visual_flags_t', 'NS_MASON_VISUAL_', MasonVisualFlags);

    // Ensure every enum declared in ns_mason.h is covered above!
    expect(enums.size).toBe(49);
  });

  it('matches exact C struct sizes for all v2.0 and v2.1.0 flat structs', () => {
    expect(structLayouts.get('ns_layout_rect_t')?.size).toBe(MASON_RECT_BYTES);
    expect(MASON_RECT_BYTES).toBe(MASON_RECT_WORDS * 4);

    expect(structLayouts.get('ns_mason_stats_t')?.size).toBe(MASON_STATS_BYTES);
    expect(MASON_STATS_BYTES).toBe(MASON_STATS_WORDS * 4);

    expect(structLayouts.get('ns_measure_size_t')?.size).toBe(MASON_MEASURE_SIZE_BYTES);

    expect(structLayouts.get('ns_border_spec_t')?.size).toBe(MASON_BORDER_SPEC_BYTES);
    expect(structLayouts.get('ns_gradient_stop_t')?.size).toBe(MASON_GRADIENT_STOP_BYTES);
    expect(structLayouts.get('ns_gradient_t')?.size).toBe(MASON_GRADIENT_BYTES);
    expect(structLayouts.get('ns_shadow_t')?.size).toBe(MASON_SHADOW_BYTES);
    expect(structLayouts.get('ns_filter_op_t')?.size).toBe(MASON_FILTER_OP_BYTES);
    expect(structLayouts.get('ns_clip_path_t')?.size).toBe(MASON_CLIP_PATH_BYTES);
    expect(structLayouts.get('ns_transform_visual_t')?.size).toBe(MASON_TRANSFORM_VISUAL_BYTES);
    expect(structLayouts.get('ns_text_visual_t')?.size).toBe(MASON_TEXT_VISUAL_BYTES);
    expect(structLayouts.get('ns_visual_style_t')?.size).toBe(MASON_VISUAL_STYLE_BYTES);
    expect(structLayouts.size).toBe(12);
  });
});

/* ============================================================================
 * 2. CSS Grid, Flexbox, Block, Hybrid Mobile & View-Flattening SAB Encoding
 * ============================================================================ */

function drainAll(ring: CommandRingBuffer): Array<DecodedCommand & { slabText?: string }> {
  const reader = CommandRingReader.attach(ring);
  const out: Array<DecodedCommand & { slabText?: string }> = [];
  reader.drain((cmd) => {
    out.push({
      ...cmd,
      ...(cmd.slabBytes ? { slabText: decodeSlabUtf8(cmd.slabBytes) } : {}),
    });
  });
  return out;
}

describe('Mason SAB command encoding (CSS Grid, Flexbox, Block, Hybrid Mobile, Flattening)', () => {
  it('encodes CSS Grid templates, auto tracks, auto-flow, and placements into the SAB ring', () => {
    const ring = CommandRingBuffer.create({ capacity: 64, slabCapacity: 4096 });
    const producer = new CommandProducer(ring);

    const grid = producer.createNode(WidgetOpcode.VIEW);
    const card = producer.createNode(WidgetOpcode.VIEW);

    setWebDisplay(producer, grid, 'grid');
    setGridTemplateColumns(producer, grid, 'repeat(3, minmax(120px, 1fr))');
    setGridTemplateRows(producer, grid, 'auto 1fr auto');
    setGridAutoColumns(producer, grid, '100px');
    setGridAutoRows(producer, grid, 'minmax(64px, auto)');
    setGridAutoFlow(producer, grid, 'row dense');
    setBoxSizing(producer, grid, 'content-box');
    setOverflow(producer, grid, 'hidden', 'scroll');

    setGridPlacement(producer, card, {
      column: '1 / span 2',
      row: '2 / 4',
      columnStart: 1,
      columnEnd: -1,
      columnSpan: 2,
      rowStart: 'span 2',
      rowEnd: 4,
      rowSpan: 3,
    });
    setAspectRatio(producer, card, 16 / 9);

    const cmds = drainAll(ring);
    const byProp = (nodeId: NodeId, propId: number) =>
      cmds.filter((c) => c.nodeId === nodeId && c.propId === propId);

    expect(byProp(grid, MasonStyleProp.DISPLAY)[0]).toMatchObject({
      opcode: Opcode.LAYOUT_SET_I32,
      arg0: MasonWireDisplay.GRID,
    });
    expect(byProp(grid, MasonStyleProp.GRID_TEMPLATE_COLS)[0]).toMatchObject({
      opcode: MASON_RING_OP_LAYOUT_SET_STR,
      slabText: 'repeat(3, minmax(120px, 1fr))',
    });
    expect(byProp(grid, MasonStyleProp.GRID_TEMPLATE_ROWS)[0]).toMatchObject({
      opcode: MASON_RING_OP_LAYOUT_SET_STR,
      slabText: 'auto 1fr auto',
    });
    expect(byProp(grid, MasonStyleProp.GRID_AUTO_COLS)[0]).toMatchObject({
      opcode: MASON_RING_OP_LAYOUT_SET_STR,
      slabText: '100px',
    });
    expect(byProp(grid, MasonStyleProp.GRID_AUTO_ROWS)[0]).toMatchObject({
      opcode: MASON_RING_OP_LAYOUT_SET_STR,
      slabText: 'minmax(64px, auto)',
    });
    expect(byProp(grid, MasonStyleProp.GRID_AUTO_FLOW)[0]).toMatchObject({
      opcode: Opcode.LAYOUT_SET_I32,
      arg0: MasonGridAutoFlow.ROW_DENSE,
    });
    expect(byProp(grid, MasonStyleProp.BOX_SIZING)[0]).toMatchObject({
      opcode: Opcode.LAYOUT_SET_I32,
      arg0: MasonBoxSizing.CONTENT_BOX,
    });
    expect(byProp(grid, MasonStyleProp.OVERFLOW_X)[0]).toMatchObject({
      opcode: Opcode.LAYOUT_SET_I32,
      arg0: MasonOverflow.HIDDEN,
    });
    expect(byProp(grid, MasonStyleProp.OVERFLOW_Y)[0]).toMatchObject({
      opcode: Opcode.LAYOUT_SET_I32,
      arg0: MasonOverflow.SCROLL,
    });

    expect(byProp(card, MasonStyleProp.GRID_COLUMN)[0]).toMatchObject({
      opcode: MASON_RING_OP_LAYOUT_SET_STR,
      slabText: '1 / span 2',
    });
    expect(byProp(card, MasonStyleProp.GRID_ROW_SHORTHAND)[0]).toMatchObject({
      opcode: MASON_RING_OP_LAYOUT_SET_STR,
      slabText: '2 / 4',
    });
    expect(byProp(card, MasonStyleProp.GRID_COL_START)[0]).toMatchObject({
      opcode: Opcode.LAYOUT_SET_I32,
      arg0: 1,
    });
    expect(byProp(card, MasonStyleProp.GRID_COL_END)[0]!.arg0 | 0).toBe(-1);
    expect(byProp(card, MasonStyleProp.GRID_COL_SPAN_EXACT)[0]).toMatchObject({
      opcode: Opcode.LAYOUT_SET_I32,
      arg0: 2,
    });
    expect(byProp(card, MasonStyleProp.GRID_ROW_START)[0]).toMatchObject({
      opcode: MASON_RING_OP_LAYOUT_SET_STR,
      slabText: 'span 2',
    });
    expect(byProp(card, MasonStyleProp.GRID_ROW_END)[0]).toMatchObject({
      opcode: Opcode.LAYOUT_SET_I32,
      arg0: 4,
    });
    expect(byProp(card, MasonStyleProp.GRID_ROW_SPAN_EXACT)[0]).toMatchObject({
      opcode: Opcode.LAYOUT_SET_I32,
      arg0: 3,
    });
    expect(u32ToF32(byProp(card, MasonStyleProp.ASPECT_RATIO)[0]!.arg0)).toBeCloseTo(16 / 9, 4);
  });

  it('encodes Hybrid Mobile modes, CSS Block, Flexbox, and View-Flattening hints via applyWebStyleToKernel', () => {
    const ring = CommandRingBuffer.create({ capacity: 128, slabCapacity: 4096 });
    const producer = new CommandProducer(ring);

    const wrapper = producer.createNode(WidgetOpcode.VIEW);
    const mobileStack = producer.createNode(WidgetOpcode.VIEW);
    const dockItem = producer.createNode(WidgetOpcode.VIEW);
    const blockCard = producer.createNode(WidgetOpcode.VIEW);

    // Pure layout-only CSS Grid wrapper
    applyWebStyleToKernel(producer, wrapper, {
      display: 'grid',
      layoutMode: 'css-grid',
      isLayoutOnly: true,
      gridTemplateColumns: '1fr 2fr 1fr',
      gap: 12,
      padding: { horizontal: 16, vertical: 8 },
      width: '100%',
      minHeight: '240px',
    });

    // Hybrid Mobile StackLayout inside the CSS Grid
    setLayoutMode(producer, mobileStack, 'mobile-stack');
    setLayoutOnlyHint(producer, mobileStack, false);
    applyWebStyleToKernel(producer, mobileStack, {
      orientation: 'horizontal',
      horizontalAlignment: 'center',
      verticalAlignment: 'end',
      wrapItemWidth: 96,
      wrapItemHeight: 48,
      flexOrder: 2,
      mobileGridRow: 1,
      mobileGridCol: 2,
      mobileGridRowSpan: 2,
      mobileGridColSpan: 3,
    });

    // Hybrid Mobile Dock item
    applyWebStyleToKernel(producer, dockItem, {
      layoutMode: MasonLayoutMode.MOBILE_DOCK,
      dock: 'bottom',
      stretchLastChild: false,
      absLeft: 24,
      absTop: 32,
    });

    // CSS Block + absolute inset + flexbox alignment props
    applyWebStyleToKernel(producer, blockCard, {
      display: 'block',
      position: 'absolute',
      top: 10,
      right: 12,
      width: { value: 50, unit: '%' },
      height: 'auto',
      margin: 8,
      border: { top: 2 },
      alignContent: 'space-between',
      justifyItems: 'center',
      justifySelf: 'end',
      scrollbarWidth: 6,
    });

    const cmds = drainAll(ring);
    const find = (nodeId: NodeId, propId: number) =>
      cmds.find((c) => c.nodeId === nodeId && c.propId === propId);

    expect(find(wrapper, MasonStyleProp.LAYOUT_MODE)?.arg0).toBe(MasonLayoutMode.CSS_GRID);
    expect(find(wrapper, MasonStyleProp.IS_LAYOUT_ONLY)?.arg0).toBe(1);
    expect(find(wrapper, MasonStyleProp.GRID_TEMPLATE_COLS)?.slabText).toBe('1fr 2fr 1fr');
    expect(u32ToF32(find(wrapper, MasonStyleProp.GAP)!.arg0)).toBe(12);
    expect(u32ToF32(find(wrapper, MasonStyleProp.WIDTH)!.arg0)).toBe(100);
    expect(find(wrapper, MasonStyleProp.WIDTH)?.arg1).toBe(StyleUnit.PERCENT);
    expect(u32ToF32(find(wrapper, MasonStyleProp.MIN_HEIGHT)!.arg0)).toBe(240);
    expect(find(wrapper, MasonStyleProp.MIN_HEIGHT)?.arg1).toBe(StyleUnit.POINTS);

    const padCmds = cmds.filter(
      (c) => c.nodeId === wrapper && c.propId === MasonStyleProp.PADDING,
    );
    expect(padCmds).toHaveLength(2);
    expect(padCmds[0]?.arg1).toBe(EdgeMask.HORIZONTAL);
    expect(u32ToF32(padCmds[0]!.arg0)).toBe(16);
    expect(padCmds[1]?.arg1).toBe(EdgeMask.VERTICAL);
    expect(u32ToF32(padCmds[1]!.arg0)).toBe(8);

    expect(find(mobileStack, MasonStyleProp.LAYOUT_MODE)?.arg0).toBe(
      MasonLayoutMode.MOBILE_STACK,
    );
    expect(find(mobileStack, MasonStyleProp.IS_LAYOUT_ONLY)?.arg0).toBe(0);
    expect(find(mobileStack, MasonStyleProp.ORIENTATION)?.arg0).toBe(
      MasonOrientation.HORIZONTAL,
    );
    expect(find(mobileStack, MasonStyleProp.HORIZONTAL_ALIGNMENT)?.arg0).toBe(
      MasonMobileAlign.CENTER,
    );
    expect(find(mobileStack, MasonStyleProp.VERTICAL_ALIGNMENT)?.arg0).toBe(
      MasonMobileAlign.END,
    );
    expect(u32ToF32(find(mobileStack, MasonStyleProp.WRAP_ITEM_WIDTH)!.arg0)).toBe(96);
    expect(u32ToF32(find(mobileStack, MasonStyleProp.WRAP_ITEM_HEIGHT)!.arg0)).toBe(48);
    expect(find(mobileStack, MasonStyleProp.FLEX_ORDER)?.arg0).toBe(2);
    expect(find(mobileStack, MasonStyleProp.GRID_ROW)?.arg0).toBe(1);
    expect(find(mobileStack, MasonStyleProp.GRID_COL)?.arg0).toBe(2);
    expect(find(mobileStack, MasonStyleProp.GRID_ROW_SPAN)?.arg0).toBe(2);
    expect(find(mobileStack, MasonStyleProp.GRID_COL_SPAN)?.arg0).toBe(3);

    expect(find(dockItem, MasonStyleProp.LAYOUT_MODE)?.arg0).toBe(MasonLayoutMode.MOBILE_DOCK);
    expect(find(dockItem, MasonStyleProp.DOCK)?.arg0).toBe(MasonDock.BOTTOM);
    expect(find(dockItem, MasonStyleProp.STRETCH_LAST_CHILD)?.arg0).toBe(0);
    expect(u32ToF32(find(dockItem, MasonStyleProp.ABS_LEFT)!.arg0)).toBe(24);
    expect(u32ToF32(find(dockItem, MasonStyleProp.ABS_TOP)!.arg0)).toBe(32);

    expect(find(blockCard, MasonStyleProp.DISPLAY)?.arg0).toBe(MasonWireDisplay.BLOCK);
    expect(find(blockCard, MasonStyleProp.POSITION_TYPE)?.arg0).toBe(
      MasonPositionType.ABSOLUTE,
    );
    expect(find(blockCard, MasonStyleProp.HEIGHT)?.arg1).toBe(StyleUnit.AUTO);
    expect(find(blockCard, MasonStyleProp.ALIGN_CONTENT)?.arg0).toBe(
      MasonAlignContent.SPACE_BETWEEN,
    );
    expect(find(blockCard, MasonStyleProp.JUSTIFY_ITEMS)?.arg0).toBe(MasonWireAlignItems.CENTER);
    expect(find(blockCard, MasonStyleProp.JUSTIFY_SELF)?.arg0).toBe(MasonAlignSelf.END);
    expect(u32ToF32(find(blockCard, MasonStyleProp.SCROLLBAR_WIDTH)!.arg0)).toBe(6);

    const insetCmds = cmds.filter(
      (c) => c.nodeId === blockCard && c.propId === MasonStyleProp.INSET,
    );
    expect(insetCmds).toHaveLength(2);
    expect(insetCmds[0]?.arg1).toBe(EdgeMask.TOP);
    expect(u32ToF32(insetCmds[0]!.arg0)).toBe(10);
    expect(insetCmds[1]?.arg1).toBe(EdgeMask.RIGHT);
    expect(u32ToF32(insetCmds[1]!.arg0)).toBe(12);
  });

  it('supports custom setStyleStr sinks, plain CommandSink fallbacks, and Kernel auto-flush on full ring', () => {
    const customCalls: Array<{ nodeId: number; propId: number; value: string }> = [];
    const customSink = {
      setStyleStr: (nodeId: NodeId, propId: number, value: string) => {
        customCalls.push({ nodeId, propId, value });
      },
      setWidgetStringProp: vi.fn(),
    } as unknown as MasonCommandSink<NodeId>;

    const id = toNodeId(7);
    setGridTemplateColumns(customSink, id, '200px 1fr');
    expect(customCalls).toEqual([
      { nodeId: 7, propId: MasonStyleProp.GRID_TEMPLATE_COLS, value: '200px 1fr' },
    ]);
    expect(customSink.setWidgetStringProp).not.toHaveBeenCalled();

    // Plain CommandSink without .ring or .setStyleStr falls back to View widget string props
    const widgetCalls: Array<{ nodeId: number; op: number; propId: number; value: string }> = [];
    const plainSink = {
      setWidgetStringProp: (nodeId: NodeId, op: number, propId: number, value: string) => {
        widgetCalls.push({ nodeId, op, propId, value });
      },
    } as unknown as CommandSink<NodeId>;

    setGridTemplateColumns(plainSink, id, '1fr 1fr');
    setGridTemplateRows(plainSink, id, '48px auto');
    setStyleStr(plainSink, id, MasonStyleProp.GRID_COLUMN, '1 / 3');
    expect(widgetCalls).toEqual([
      {
        nodeId: 7,
        op: WidgetOpcode.VIEW,
        propId: MASON_VIEW_PROP_GRID_COLS_SPEC,
        value: '1fr 1fr',
      },
      {
        nodeId: 7,
        op: WidgetOpcode.VIEW,
        propId: MASON_VIEW_PROP_GRID_ROWS_SPEC,
        value: '48px auto',
      },
      {
        nodeId: 7,
        op: WidgetOpcode.VIEW,
        propId: MasonStyleProp.GRID_COLUMN,
        value: '1 / 3',
      },
    ]);

    // Kernel with tiny ring auto-flushes instead of overflowing when emitting setStyleStr
    const kernel = createKernel({ capacity: 2, slabCapacity: 128 });
    const n = kernel.createNode(WidgetOpcode.VIEW);
    setGridTemplateColumns(kernel, n, 'repeat(4, 1fr)');
    setGridTemplateRows(kernel, n, 'auto 1fr');
    setGridAutoRows(kernel, n, '60px');
    expect(kernel.flush()).toBeGreaterThan(0);
  });
});

/* ============================================================================
 * 3. Flat Dirty-Rect Buffer Decoding, Stats Parsing & View-Flattening Tree
 * ============================================================================ */

describe('Mason binary dirty-rect decoder, stats parser, and view-flattening tree', () => {
  const sampleRects: MasonRect[] = [
    {
      nodeId: 1,
      flatParentId: 0,
      x: 0,
      y: 0,
      width: 400,
      height: 800,
      flatX: 0,
      flatY: 0,
      flags: MasonRectFlags.DIRTY,
    },
    {
      nodeId: 2,
      flatParentId: 1,
      x: 16,
      y: 24,
      width: 368,
      height: 120,
      flatX: 16,
      flatY: 24,
      flags: MasonRectFlags.FLATTENED | MasonRectFlags.DIRTY,
    },
    {
      nodeId: 3,
      flatParentId: 1,
      x: 12,
      y: 8,
      width: 160,
      height: 44,
      flatX: 28,
      flatY: 32,
      flags: MasonRectFlags.DIRTY,
    },
    {
      nodeId: 4,
      flatParentId: 1,
      x: 0,
      y: 0,
      width: 0,
      height: 0,
      flatX: 16,
      flatY: 24,
      flags: MasonRectFlags.COLLAPSED | MasonRectFlags.DIRTY,
    },
  ];

  it('decodes ns_layout_rect_t buffers from ArrayBuffer, Float32Array, Int32Array, SharedArrayBuffer, and byteOffset', () => {
    const ab = encodeDirtyRects(sampleRects);
    expect(ab.byteLength).toBe(sampleRects.length * MASON_RECT_BYTES);

    // ArrayBuffer
    expect(decodeDirtyRects(ab)).toEqual(sampleRects);

    // Float32Array view
    expect(decodeDirtyRects(new Float32Array(ab))).toEqual(sampleRects);

    // Int32Array view with explicit count clamping
    expect(decodeDirtyRects(new Int32Array(ab), 2)).toEqual(sampleRects.slice(0, 2));

    // SharedArrayBuffer with non-zero byteOffset (header prefix of 16 bytes)
    const sab = new SharedArrayBuffer(16 + sampleRects.length * MASON_RECT_BYTES);
    encodeDirtyRects(sampleRects, sab, 16);
    expect(decodeDirtyRects(sab, undefined, 16)).toEqual(sampleRects);

    // Subarray Uint8Array slice starting at rect index 1
    const subView = new Uint8Array(ab, MASON_RECT_BYTES, MASON_RECT_BYTES * 2);
    expect(decodeDirtyRects(subView)).toEqual(sampleRects.slice(1, 3));

    // Zero-allocation visitor
    const visitedIds: number[] = [];
    const visitedCount = forEachDirtyRect(new Float32Array(ab), (nodeId, _fp, _x, _y, _w, _h, flatX, flatY, flags) => {
      visitedIds.push(nodeId);
      if (nodeId === 3) {
        expect(flatX).toBe(28);
        expect(flatY).toBe(32);
        expect(isDirtyRect({ flags })).toBe(true);
        expect(isFlattenedRect({ flags })).toBe(false);
      }
    });
    expect(visitedCount).toBe(4);
    expect(visitedIds).toEqual([1, 2, 3, 4]);
  });

  it('decodes 32-byte ns_mason_stats_t including 64-bit counters and computes derived metrics', () => {
    const stats: MasonStats = {
      nodeCount: 1000,
      dirtyRectCount: 25,
      measureCalls: 0x1_0000_0005, // > 2^32 to verify 64-bit LE decoding
      measureCacheHits: 0x3_0000_000f, // 75% cache hit rate
      flattenedNodes: 200,
      layoutUs: 295,
    };

    const buf = encodeMasonStats(stats);
    expect(buf.byteLength).toBe(MASON_STATS_BYTES);

    expect(decodeMasonStats(buf)).toEqual(stats);
    expect(decodeMasonStats(new Uint32Array(buf))).toEqual(stats);
    expect(parseMasonStats(buf)).toEqual(stats);

    // Also parse 6-element flat Int32Array summary & snake_case objects
    const summaryI32 = new Int32Array([500, 5, 120, 360, 100, 95]);
    expect(parseMasonStats(summaryI32)).toEqual({
      nodeCount: 500,
      dirtyRectCount: 5,
      measureCalls: 120,
      measureCacheHits: 360,
      flattenedNodes: 100,
      layoutUs: 95,
    });

    const fromSnake = parseMasonStats({
      node_count: 500,
      dirty_rect_count: 5,
      measure_calls: 120,
      measure_cache_hits: 360,
      flattened_nodes: 100,
      layout_us: 95,
    });
    const metrics = computeMasonStatsMetrics(fromSnake);
    expect(metrics.measureCacheHitRate).toBeCloseTo(0.75, 6);
    expect(metrics.flatteningRatio).toBeCloseTo(0.2, 6);
    expect(metrics.dirtyRatio).toBeCloseTo(0.01, 6);
    expect(metrics.layoutMs).toBeCloseTo(0.095, 6);
  });

  it('evaluates node flattening eligibility flags accurately', () => {
    expect(canFlattenNodeFlags(MasonNodeFlags.LAYOUT_ONLY)).toBe(true);
    expect(canFlattenNodeFlags(MasonNodeFlags.NONE)).toBe(false);
    expect(canFlattenNodeFlags(MasonNodeFlags.LAYOUT_ONLY | MasonNodeFlags.HAS_PAINT)).toBe(
      false,
    );
    expect(canFlattenNodeFlags(MasonNodeFlags.LAYOUT_ONLY | MasonNodeFlags.CLIPS)).toBe(false);
    expect(canFlattenNodeFlags(MasonNodeFlags.LAYOUT_ONLY | MasonNodeFlags.INTERACTIVE)).toBe(
      false,
    );
    expect(canFlattenNodeFlags(MasonNodeFlags.LAYOUT_ONLY | MasonNodeFlags.IS_ROOT)).toBe(
      false,
    );
    expect(MASON_NON_FLATTENABLE_MASK & MasonNodeFlags.HAS_TRANSFORM).not.toBe(0);
    expect(MASON_NON_FLATTENABLE_MASK & MasonNodeFlags.HAS_OPACITY).not.toBe(0);
  });

  it('tracks incremental view-flattening tree mutations, reparenting, and root-relative positions', () => {
    const tree = buildFlattenedTree(sampleRects);

    expect(tree.size).toBe(4);
    expect(tree.getNativeNodes().map((r) => r.nodeId)).toEqual([1, 3, 4]);
    expect(tree.getFlattenedNodes().map((r) => r.nodeId)).toEqual([2]);
    expect(tree.getFlatChildren(0)).toEqual([1]);
    expect(tree.getFlatChildren(1)).toEqual([3, 4]);
    expect(isCollapsedRect(tree.getRect(4)!)).toBe(true);
    expect(tree.getRootRelativePosition(3)).toEqual({ x: 28, y: 32 });

    // Frame 2: container 2 gains background paint (un-flattens!), so child 3 reparents from 1 -> 2
    const frame2Buf = encodeDirtyRects([
      {
        nodeId: 2,
        flatParentId: 1,
        x: 16,
        y: 24,
        width: 368,
        height: 120,
        flatX: 16,
        flatY: 24,
        flags: MasonRectFlags.DIRTY,
      },
      {
        nodeId: 3,
        flatParentId: 2,
        x: 12,
        y: 8,
        width: 160,
        height: 44,
        flatX: 12,
        flatY: 8,
        flags: MasonRectFlags.DIRTY,
      },
    ]);

    const diff2 = tree.applyDirtyRectBuffer(frame2Buf);
    expect(diff2.reparented).toEqual([
      { nodeId: 2, previousFlatParentId: null, flatParentId: 1 },
      { nodeId: 3, previousFlatParentId: 1, flatParentId: 2 },
    ]);
    expect(diff2.frameUpdates).toEqual([
      { nodeId: 2, flatParentId: 1, x: 16, y: 24, width: 368, height: 120, collapsed: false },
      { nodeId: 3, flatParentId: 2, x: 12, y: 8, width: 160, height: 44, collapsed: false },
    ]);
    expect(tree.getFlatChildren(1)).toEqual([4, 2]);
    expect(tree.getFlatChildren(2)).toEqual([3]);
    expect(tree.getRootRelativePosition(3)).toEqual({ x: 28, y: 32 });

    // Frame 3: container 2 loses background paint and becomes flattened again
    const diff3 = tree.applyDirtyRects([
      {
        nodeId: 2,
        flatParentId: 1,
        x: 16,
        y: 24,
        width: 368,
        height: 120,
        flatX: 16,
        flatY: 24,
        flags: MasonRectFlags.FLATTENED | MasonRectFlags.DIRTY,
      },
      {
        nodeId: 3,
        flatParentId: 1,
        x: 12,
        y: 8,
        width: 160,
        height: 44,
        flatX: 28,
        flatY: 32,
        flags: MasonRectFlags.DIRTY,
      },
    ]);
    expect(diff3.newlyFlattened).toEqual([2]);
    expect(diff3.skippedFlattened).toEqual([2]);
    expect(diff3.reparented).toEqual([{ nodeId: 3, previousFlatParentId: 2, flatParentId: 1 }]);
    expect(tree.getFlatChildren(2)).toEqual([]);
    expect(tree.getFlatChildren(1)).toEqual([4, 3]);

    // Clean node removal
    expect(tree.removeNode(4)).toBe(true);
    expect(tree.getFlatChildren(1)).toEqual([3]);
    expect(tree.size).toBe(3);

    // Fresh tree directly from class constructor
    const fresh = new MasonFlatteningTree();
    expect(fresh.getRootRelativePosition(999)).toBeUndefined();
  });

  it('encodes v2.1.0 CSS block (0x25), grid areas, logical edges, direction, z-index, fixed/sticky, and decodes ns_visual_style_t', () => {
    const ring = CommandRingBuffer.create({ capacity: 128, slabCapacity: 8192 });
    const producer = new CommandProducer(ring);

    const grid = producer.createNode(WidgetOpcode.VIEW);
    const header = producer.createNode(WidgetOpcode.VIEW);
    const fab = producer.createNode(WidgetOpcode.VIEW);
    const stickyBar = producer.createNode(WidgetOpcode.VIEW);
    const richCard = producer.createNode(WidgetOpcode.VIEW);

    setWebDisplay(producer, grid, 'inline-grid');
    setGridTemplateAreas(producer, grid, ['header header', 'nav main']);
    setDirection(producer, grid, 'rtl');
    setWritingMode(producer, grid, 'vertical-rl');

    setGridArea(producer, header, 'header');
    setLogicalMargins(producer, header, { inlineStart: 12, block: '1rem' });
    setLogicalPaddings(producer, header, { inline: 16, blockEnd: 8 });
    setLogicalInsets(producer, header, { inlineEnd: 4 });
    setFloat(producer, header, 'inline-start');
    setClear(producer, header, 'both');
    setZIndex(producer, header, 10);

    setPositionFixed(producer, fab, { right: 16, bottom: 24 });
    setPositionSticky(producer, stickyBar, { top: 0 });
    setPosition(producer, grid, 'static');

    applyCssBlock(producer, fab, 'background: linear-gradient(135deg, oklch(0.7 0.2 260), #38bdf8); box-shadow: 0 8px 24px rgba(0 0 0 / 0.3)');

    applyWebStyleToKernel(producer, richCard, {
      display: 'flow-root',
      width: 'calc(100% - 32px)',
      height: 'min(200px, 50vh)',
      zIndex: 5,
      direction: 'rtl',
      gridArea: 'main',
      placeItems: 'center stretch',
      logicalPadding: { inlineStart: 20 },
      background: 'radial-gradient(circle, #fff, #000)',
      clipPath: 'inset(8px round 12px)',
      transform: 'rotate(5deg) scale(1.05)',
      textDecoration: 'underline wavy #ff0080',
      lineClamp: 2,
    });

    const cmds = drainAll(ring);
    const byNode = (id: NodeId) => cmds.filter((c) => c.nodeId === id);

    expect(byNode(grid).find((c) => c.propId === MasonStyleProp.DISPLAY)?.arg0).toBe(
      MasonWireDisplay.INLINE_GRID,
    );
    expect(byNode(grid).find((c) => c.propId === MasonStyleProp.GRID_TEMPLATE_AREAS)?.slabText).toBe(
      '"header header" "nav main"',
    );
    expect(byNode(grid).find((c) => c.propId === MasonStyleProp.DIRECTION)?.arg0).toBe(
      MasonDirection.RTL,
    );
    expect(byNode(grid).find((c) => c.propId === MasonStyleProp.WRITING_MODE)?.arg0).toBe(
      MasonWritingMode.VERTICAL_RL,
    );
    expect(byNode(grid).find((c) => c.propId === MasonStyleProp.POSITION_TYPE)?.arg0).toBe(
      MasonPositionType.STATIC,
    );

    expect(byNode(header).find((c) => c.propId === MasonStyleProp.GRID_AREA)?.slabText).toBe('header');
    expect(byNode(header).find((c) => c.propId === MasonStyleProp.Z_INDEX)?.arg0).toBe(10);
    expect(byNode(header).find((c) => c.propId === MasonStyleProp.FLOAT)?.arg0).toBe(
      MasonFloat.INLINE_START,
    );
    expect(byNode(header).find((c) => c.propId === MasonStyleProp.CLEAR)?.arg0).toBe(
      MasonClear.BOTH,
    );
    const headerCssBlocks = byNode(header).filter(
      (c) => c.opcode === MASON_RING_OP_APPLY_CSS_BLOCK,
    );
    expect(headerCssBlocks.map((c) => c.slabText)).toEqual([
      'margin-inline-start: 12px; margin-block: 1rem',
      'padding-inline: 16px; padding-block-end: 8px',
      'inset-inline-end: 4px',
    ]);

    expect(byNode(fab).find((c) => c.propId === MasonStyleProp.POSITION_TYPE)?.arg0).toBe(
      MasonPositionType.FIXED,
    );
    expect(byNode(fab).find((c) => c.opcode === MASON_RING_OP_APPLY_CSS_BLOCK)?.slabText).toContain(
      'linear-gradient(135deg, oklch(0.7 0.2 260), #38bdf8)',
    );
    expect(byNode(stickyBar).find((c) => c.propId === MasonStyleProp.POSITION_TYPE)?.arg0).toBe(
      MasonPositionType.STICKY,
    );

    // Rich card batches all dynamic/visual/logical props into a single 0x25 CSS block!
    const richCssBlocks = byNode(richCard).filter(
      (c) => c.opcode === MASON_RING_OP_APPLY_CSS_BLOCK,
    );
    expect(richCssBlocks).toHaveLength(1);
    expect(richCssBlocks[0]!.slabText).toContain('width: calc(100% - 32px)');
    expect(richCssBlocks[0]!.slabText).toContain('height: min(200px, 50vh)');
    expect(richCssBlocks[0]!.slabText).toContain('place-items: center stretch');
    expect(richCssBlocks[0]!.slabText).toContain('padding-inline-start: 20px');
    expect(richCssBlocks[0]!.slabText).toContain('clip-path: inset(8px round 12px)');
    expect(richCssBlocks[0]!.slabText).toContain('line-clamp: 2');

    // Decode a synthetic 952-byte ns_visual_style_t binary buffer
    const visBuf = new ArrayBuffer(MASON_VISUAL_STYLE_BYTES);
    const dv = new DataView(visBuf);
    dv.setUint32(0, MasonVisualFlags.HAS_BG_COLOR | MasonVisualFlags.HAS_Z_INDEX, true);
    dv.setUint32(4, 0x336699ff, true);
    dv.setFloat32(8, 0.75, true);
    dv.setInt32(12, -3, true);
    dv.setUint8(35, MasonDirection.RTL);
    dv.setUint8(38, 1); // 1 box shadow
    // box_shadows[0] at offset 348
    dv.setFloat32(348, 2, true);
    dv.setFloat32(352, 4, true);
    dv.setFloat32(356, 8, true);
    dv.setFloat32(360, 1, true);
    dv.setUint32(364, 0x00000080, true);
    dv.setUint8(368, 1); // inset
    // text at offset 848
    dv.setUint32(848, 0xffffffff, true);
    dv.setFloat32(852, 18, true);
    dv.setUint16(856, 700, true);
    dv.setUint8(892, MasonTextDecoLine.UNDERLINE | MasonTextDecoLine.LINE_THROUGH);

    const decoded = decodeVisualStyle(visBuf);
    expect(decoded.visualFlags).toBe(MasonVisualFlags.HAS_BG_COLOR | MasonVisualFlags.HAS_Z_INDEX);
    expect(decoded.backgroundColor).toBe(0x336699ff);
    expect(decoded.opacity).toBeCloseTo(0.75);
    expect(decoded.zIndex).toBe(-3);
    expect(decoded.direction).toBe(MasonDirection.RTL);
    expect(decoded.boxShadows).toEqual([
      { offsetX: 2, offsetY: 4, blur: 8, spread: 1, colorRgba: 0x00000080, inset: true },
    ]);
    expect(decoded.text.color).toBe(0xffffffff);
    expect(decoded.text.fontSize).toBe(18);
    expect(decoded.text.fontWeight).toBe(700);
    expect(decoded.text.decorationLine).toBe(
      MasonTextDecoLine.UNDERLINE | MasonTextDecoLine.LINE_THROUGH,
    );
  });
});
