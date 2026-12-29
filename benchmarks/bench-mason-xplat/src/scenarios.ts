import {
  AlignItems,
  DisplayMode,
  EdgeMask,
  FlexDirection,
  FlexWrap,
  LayoutBackendId,
  StyleProp,
  StyleUnit,
  WidgetOpcode,
  appendChild,
  applyCssBlock,
  createNode,
  destroyNode,
  encodeCreateNodeFlags,
  insertBefore,
  removeChild,
  setHostBgColor,
  setHostClip,
  setStyleEdgesF32,
  setStyleF32,
  setStyleI32,
  setStyleStr,
  setWidgetProp,
  setWidgetPropF32,
  setWidgetStringProp,
  type Kernel,
  type NodeId,
} from '@ns-experiment/kernel';
import type {
  Card,
  CardsData,
  ChainData,
  DashboardData,
  ScenarioFixture,
  TextFlowData,
  Tile,
  TilesData,
  TreeData,
  TreeNode,
} from './shared/generate';
import { colors, fontSizes, palette, paletteLight } from './shared/tokens';

export const MASON_CREATE_FLAGS = encodeCreateNodeFlags(LayoutBackendId.MASON);

// Built-in widget prop IDs matching NsMasonBackend.kt
const VIEW_PROP_CORNER_RADIUS = 1;
const VIEW_PROP_BORDER_WIDTH = 2;
const VIEW_PROP_BORDER_COLOR = 3;

const TEXT_PROP_TEXT = 1;
const TEXT_PROP_FONT_SIZE = 2;
const TEXT_PROP_COLOR = 3;
const TEXT_PROP_MAX_LINES = 5;
const TEXT_PROP_BOLD = 6;

const ALIGN_CONTENT_FLEX_START = 1;

export function hexToRgba(hex: string): number {
  const raw = hex.startsWith('#') ? hex.slice(1) : hex;
  const rgb = Number.parseInt(raw, 16) >>> 0;
  return (((rgb & 0xffffff) << 8) | 0xff) >>> 0;
}

export const RGBA_BG = hexToRgba(colors.bg);
export const RGBA_SURFACE = hexToRgba(colors.surface);
export const RGBA_BORDER = hexToRgba(colors.border);
export const RGBA_TEXT = hexToRgba(colors.text);
export const RGBA_MUTED = hexToRgba(colors.muted);
export const RGBA_ACCENT = hexToRgba(colors.accent);
export const RGBA_POSITIVE = hexToRgba(colors.positive);
export const RGBA_NEGATIVE = hexToRgba(colors.negative);
export const RGBA_WHITE = 0xffffffff >>> 0;

const RGBA_PALETTE = palette.map(hexToRgba);
const RGBA_PALETTE_LIGHT = paletteLight.map(hexToRgba);

// Matches Tokens.lineHeight(size) = Math.round(size * 1.4) in xplat-benchmarks
const LINE_HEIGHT_BY_SIZE = [17, 20, 22, 28] as const;

export interface Built {
  root: NodeId;
  sentinel: NodeId;
  placement: 'scroll' | 'fill';
  inspectTarget?: NodeId;
  mutate?(name: string): void;
  destroyAll(): void;
}

interface NodeTracker {
  view(): NodeId;
  text(): NodeId;
  track(id: NodeId): NodeId;
  destroyAll(): void;
}

function createTracker(k: Kernel): NodeTracker {
  const ids: NodeId[] = [];
  return {
    view() {
      const id = createNode(k, WidgetOpcode.VIEW, MASON_CREATE_FLAGS);
      ids.push(id);
      return id;
    },
    text() {
      const id = createNode(k, WidgetOpcode.TEXT, MASON_CREATE_FLAGS);
      ids.push(id);
      return id;
    },
    track(id: NodeId) {
      ids.push(id);
      return id;
    },
    destroyAll() {
      for (let i = ids.length - 1; i >= 0; i--) {
        destroyNode(k, ids[i]!);
      }
      ids.length = 0;
    },
  };
}

function setFlex1(k: Kernel, id: NodeId): void {
  setStyleF32(k, id, StyleProp.FLEX_GROW, 1, StyleUnit.POINTS);
  setStyleF32(k, id, StyleProp.FLEX_SHRINK, 1, StyleUnit.POINTS);
  setStyleF32(k, id, StyleProp.FLEX_BASIS, 0, StyleUnit.POINTS);
  setStyleF32(k, id, StyleProp.MIN_WIDTH, 0, StyleUnit.POINTS);
}

function makeSimpleText(
  k: Kernel,
  t: NodeTracker,
  value: string,
  fontSize: number,
  colorRgba: number,
  bold = false,
): NodeId {
  const id = t.text();
  setWidgetStringProp(k, id, WidgetOpcode.TEXT, TEXT_PROP_TEXT, value);
  setWidgetPropF32(k, id, WidgetOpcode.TEXT, TEXT_PROP_FONT_SIZE, fontSize);
  setWidgetProp(k, id, WidgetOpcode.TEXT, TEXT_PROP_COLOR, colorRgba);
  if (bold) {
    setWidgetProp(k, id, WidgetOpcode.TEXT, TEXT_PROP_BOLD, 1);
  }
  return id;
}

function makeSentinel(k: Kernel, t: NodeTracker): NodeId {
  const s = t.view();
  setStyleF32(k, s, StyleProp.HEIGHT, 1, StyleUnit.POINTS);
  setStyleF32(k, s, StyleProp.FLEX_SHRINK, 0, StyleUnit.POINTS);
  // Non-zero background materializes a real 1dp Android View that is never flattened,
  // matching native-android-mason and bench-compat-legacy sentinel timing.
  setHostBgColor(k, s, RGBA_BG);
  return s;
}

function wrap(k: Kernel, t: NodeTracker, content: NodeId, inspectTarget?: NodeId): Built {
  const s = makeSentinel(k, t);
  const root = t.view();
  setStyleF32(k, root, StyleProp.WIDTH, 100, StyleUnit.PERCENT);
  setStyleF32(k, root, StyleProp.FLEX_SHRINK, 0, StyleUnit.POINTS);
  appendChild(k, root, content);
  appendChild(k, root, s);
  return {
    root,
    sentinel: s,
    placement: 'scroll',
    inspectTarget: inspectTarget ?? content,
    destroyAll: () => t.destroyAll(),
  };
}

// 1. nested-chain
function chain(k: Kernel, d: ChainData): Built {
  const t = createTracker(k);
  const leaf = makeSimpleText(k, t, d.label, 12, RGBA_TEXT, false);
  setStyleEdgesF32(k, leaf, StyleProp.PADDING, 4, EdgeMask.ALL);

  let inner: NodeId = leaf;
  for (let level = d.depth - 1; level >= 0; level--) {
    const c = level % palette.length;
    const box = t.view();
    setStyleEdgesF32(k, box, StyleProp.PADDING, 1, EdgeMask.TOP | EdgeMask.BOTTOM | EdgeMask.LEFT);
    applyCssBlock(k, box, `background-color: ${paletteLight[c]!}; border-left: 1px solid ${palette[c]!}`);
    appendChild(k, box, inner);
    inner = box;
  }
  return wrap(k, t, inner);
}

// 2. tree-fanout, relayout-resize, relayout-style
interface InnerNodeRef {
  nodeId: NodeId;
  borderColorRgba: number;
}

function tree(k: Kernel, d: TreeData): Built {
  const t = createTracker(k);
  const innerNodes: InnerNodeRef[] = [];

  const buildNode = (n: TreeNode, inRow: boolean): NodeId => {
    if (!n.children.length) {
      const leaf = t.view();
      setStyleF32(k, leaf, StyleProp.HEIGHT, 12, StyleUnit.POINTS);
      setHostBgColor(k, leaf, RGBA_PALETTE[n.color]!);
      if (inRow) setFlex1(k, leaf);
      return leaf;
    }

    const box = t.view();
    setStyleEdgesF32(k, box, StyleProp.PADDING, 1, EdgeMask.ALL);
    setWidgetPropF32(k, box, WidgetOpcode.VIEW, VIEW_PROP_BORDER_WIDTH, 1);
    setWidgetProp(k, box, WidgetOpcode.VIEW, VIEW_PROP_BORDER_COLOR, RGBA_PALETTE[n.color]!);
    setHostBgColor(k, box, RGBA_PALETTE_LIGHT[n.color]!);
    if (n.dir === 'row') {
      setStyleI32(k, box, StyleProp.FLEX_DIRECTION, FlexDirection.ROW);
    }
    if (inRow) setFlex1(k, box);

    innerNodes.push({ nodeId: box, borderColorRgba: RGBA_PALETTE[n.color]! });
    const childInRow = n.dir === 'row';
    for (let i = 0; i < n.children.length; i++) {
      appendChild(k, box, buildNode(n.children[i]!, childInRow));
    }
    return box;
  };

  const s = makeSentinel(k, t);
  const frame = t.view();
  setStyleF32(k, frame, StyleProp.WIDTH, 100, StyleUnit.PERCENT);
  setStyleF32(k, frame, StyleProp.FLEX_SHRINK, 0, StyleUnit.POINTS);
  appendChild(k, frame, buildNode(d.root, false));
  appendChild(k, frame, s);

  const outer = t.view();
  setStyleF32(k, outer, StyleProp.WIDTH, 100, StyleUnit.PERCENT);
  setStyleF32(k, outer, StyleProp.FLEX_SHRINK, 0, StyleUnit.POINTS);
  setStyleI32(k, outer, StyleProp.ALIGN_ITEMS, AlignItems.FLEX_START);
  appendChild(k, outer, frame);

  const restyle = (on: boolean) => {
    const pad = on ? 3 : 1;
    for (let i = 0; i < innerNodes.length; i++) {
      const ref = innerNodes[i]!;
      setStyleEdgesF32(k, ref.nodeId, StyleProp.PADDING, pad, EdgeMask.ALL);
      setWidgetProp(
        k,
        ref.nodeId,
        WidgetOpcode.VIEW,
        VIEW_PROP_BORDER_COLOR,
        on ? RGBA_ACCENT : ref.borderColorRgba,
      );
    }
  };

  return {
    root: outer,
    sentinel: s,
    placement: 'scroll',
    inspectTarget: frame,
    mutate(name: string) {
      switch (name) {
        case 'shrink':
          setStyleF32(k, frame, StyleProp.WIDTH, 80, StyleUnit.PERCENT);
          break;
        case 'grow':
          setStyleF32(k, frame, StyleProp.WIDTH, 100, StyleUnit.PERCENT);
          break;
        case 'restyle':
          restyle(true);
          break;
        case 'restore':
          restyle(false);
          break;
      }
    },
    destroyAll: () => t.destroyAll(),
  };
}

// 3. flex-wrap-tiles & insert-remove
interface TileHandle {
  box: NodeId;
  title: NodeId;
  subtitle: NodeId;
}

function makeTile(k: Kernel, tile: Tile, track?: NodeTracker): TileHandle {
  const box = createNode(k, WidgetOpcode.VIEW, MASON_CREATE_FLAGS);
  setStyleF32(k, box, StyleProp.WIDTH, 88, StyleUnit.POINTS);
  setStyleEdgesF32(k, box, StyleProp.MARGIN, 4, EdgeMask.ALL);
  setStyleEdgesF32(k, box, StyleProp.PADDING, 8, EdgeMask.ALL);
  setHostBgColor(k, box, RGBA_PALETTE_LIGHT[tile.color]!);
  setWidgetPropF32(k, box, WidgetOpcode.VIEW, VIEW_PROP_CORNER_RADIUS, 8);

  const title = createNode(k, WidgetOpcode.TEXT, MASON_CREATE_FLAGS);
  setWidgetStringProp(k, title, WidgetOpcode.TEXT, TEXT_PROP_TEXT, tile.title);
  setWidgetPropF32(k, title, WidgetOpcode.TEXT, TEXT_PROP_FONT_SIZE, 14);
  setWidgetProp(k, title, WidgetOpcode.TEXT, TEXT_PROP_COLOR, RGBA_TEXT);
  setWidgetProp(k, title, WidgetOpcode.TEXT, TEXT_PROP_BOLD, 1);

  const subtitle = createNode(k, WidgetOpcode.TEXT, MASON_CREATE_FLAGS);
  setWidgetStringProp(k, subtitle, WidgetOpcode.TEXT, TEXT_PROP_TEXT, tile.subtitle);
  setWidgetPropF32(k, subtitle, WidgetOpcode.TEXT, TEXT_PROP_FONT_SIZE, 12);
  setWidgetProp(k, subtitle, WidgetOpcode.TEXT, TEXT_PROP_COLOR, RGBA_MUTED);

  appendChild(k, box, title);
  appendChild(k, box, subtitle);

  if (track) {
    track.track(box);
    track.track(title);
    track.track(subtitle);
  }
  return { box, title, subtitle };
}

function tiles(k: Kernel, d: TilesData): Built {
  const t = createTracker(k);
  const container = t.view();
  setStyleI32(k, container, StyleProp.FLEX_DIRECTION, FlexDirection.ROW);
  setStyleI32(k, container, StyleProp.FLEX_WRAP, FlexWrap.WRAP);
  setStyleI32(k, container, StyleProp.ALIGN_ITEMS, AlignItems.STRETCH);
  setStyleI32(k, container, StyleProp.ALIGN_CONTENT, ALIGN_CONTENT_FLEX_START);
  setStyleEdgesF32(k, container, StyleProp.PADDING, 4, EdgeMask.ALL);

  let firstTileId: NodeId | null = null;
  for (let i = 0; i < d.tiles.length; i++) {
    const h = makeTile(k, d.tiles[i]!, t);
    if (i === 0) firstTileId = h.box;
    appendChild(k, container, h.box);
  }

  const built = wrap(k, t, container, container);
  let inserted: TileHandle[] = [];

  built.mutate = (name: string) => {
    if (name === 'insert' && inserted.length === 0) {
      inserted = new Array<TileHandle>(d.insert.length);
      for (let i = 0; i < d.insert.length; i++) {
        const h = makeTile(k, d.insert[i]!);
        inserted[i] = h;
        if (firstTileId !== null) {
          insertBefore(k, container, h.box, firstTileId);
        } else {
          appendChild(k, container, h.box);
        }
      }
    } else if (name === 'remove' && inserted.length > 0) {
      for (let i = 0; i < inserted.length; i++) {
        const h = inserted[i]!;
        removeChild(k, container, h.box);
        destroyNode(k, h.subtitle);
        destroyNode(k, h.title);
        destroyNode(k, h.box);
      }
      inserted = [];
    }
  };

  const baseDestroy = built.destroyAll;
  built.destroyAll = () => {
    for (let i = 0; i < inserted.length; i++) {
      const h = inserted[i]!;
      destroyNode(k, h.subtitle);
      destroyNode(k, h.title);
      destroyNode(k, h.box);
    }
    inserted = [];
    baseDestroy();
  };

  return built;
}

// 4. grid-dashboard (real CSS Grid with grid-template-areas in Rust ns-mason-core v2.1.0)
function dashboard(k: Kernel, d: DashboardData): Built {
  const t = createTracker(k);

  // Header
  const header = t.view();
  setStyleStr(k, header, StyleProp.GRID_AREA, 'header');
  setStyleI32(k, header, StyleProp.FLEX_DIRECTION, FlexDirection.ROW);
  setStyleI32(k, header, StyleProp.ALIGN_ITEMS, AlignItems.CENTER);
  setStyleEdgesF32(k, header, StyleProp.PADDING, 12, EdgeMask.HORIZONTAL);
  applyCssBlock(k, header, `background-color: ${colors.surface}; border-bottom: 1px solid ${colors.border}`);

  const titleNode = makeSimpleText(k, t, d.title, 16, RGBA_TEXT, true);
  setFlex1(k, titleNode);
  appendChild(k, header, titleNode);

  for (let i = 0; i < d.pills.length; i++) {
    const pill = makeSimpleText(k, t, d.pills[i]!, 12, RGBA_TEXT, false);
    setStyleEdgesF32(k, pill, StyleProp.MARGIN, 4, EdgeMask.LEFT);
    setStyleEdgesF32(k, pill, StyleProp.PADDING, 4, EdgeMask.VERTICAL);
    setStyleEdgesF32(k, pill, StyleProp.PADDING, 8, EdgeMask.HORIZONTAL);
    applyCssBlock(k, pill, `background-color: ${colors.bg}; border-radius: 999px`);
    appendChild(k, header, pill);
  }

  // Nav sidebar
  const nav = t.view();
  setStyleStr(k, nav, StyleProp.GRID_AREA, 'nav');
  setStyleEdgesF32(k, nav, StyleProp.PADDING, 8, EdgeMask.VERTICAL);
  applyCssBlock(k, nav, `background-color: ${colors.surface}; border-right: 1px solid ${colors.border}`);
  for (let i = 0; i < d.nav.length; i++) {
    const n = d.nav[i]!;
    const item = makeSimpleText(k, t, n.label, 12, n.active ? RGBA_ACCENT : RGBA_MUTED, n.active);
    setStyleEdgesF32(k, item, StyleProp.PADDING, 8, EdgeMask.VERTICAL);
    setStyleEdgesF32(k, item, StyleProp.PADDING, 12, EdgeMask.HORIZONTAL);
    if (n.active) {
      setHostBgColor(k, item, RGBA_PALETTE_LIGHT[4]!);
    }
    appendChild(k, nav, item);
  }

  // Stats 2-column CSS Grid (layout-only -> flattened!)
  const stats = t.view();
  setStyleStr(k, stats, StyleProp.GRID_AREA, 'stats');
  setStyleI32(k, stats, StyleProp.DISPLAY, DisplayMode.GRID);
  setStyleStr(k, stats, StyleProp.GRID_TEMPLATE_COLS, '1fr 1fr');
  setStyleEdgesF32(k, stats, StyleProp.PADDING, 4, EdgeMask.ALL);

  for (let i = 0; i < d.stats.length; i++) {
    const s = d.stats[i]!;
    const bars = t.view(); // layout-only -> flattened!
    setStyleI32(k, bars, StyleProp.FLEX_DIRECTION, FlexDirection.ROW);
    setStyleI32(k, bars, StyleProp.ALIGN_ITEMS, AlignItems.FLEX_END);
    setStyleF32(k, bars, StyleProp.HEIGHT, 40, StyleUnit.POINTS);
    setStyleEdgesF32(k, bars, StyleProp.MARGIN, 4, EdgeMask.TOP);

    for (let b = 0; b < s.bars.length; b++) {
      const bar = t.view();
      setFlex1(k, bar);
      setStyleF32(k, bar, StyleProp.HEIGHT, s.bars[b]!, StyleUnit.POINTS);
      setStyleEdgesF32(k, bar, StyleProp.MARGIN, 1, EdgeMask.HORIZONTAL);
      setHostBgColor(k, bar, RGBA_ACCENT);
      setWidgetPropF32(k, bar, WidgetOpcode.VIEW, VIEW_PROP_CORNER_RADIUS, 2);
      appendChild(k, bars, bar);
    }

    const card = t.view();
    setStyleEdgesF32(k, card, StyleProp.MARGIN, 4, EdgeMask.ALL);
    setStyleEdgesF32(k, card, StyleProp.PADDING, 8, EdgeMask.ALL);
    setHostBgColor(k, card, RGBA_SURFACE);
    setWidgetPropF32(k, card, WidgetOpcode.VIEW, VIEW_PROP_CORNER_RADIUS, 8);
    setWidgetPropF32(k, card, WidgetOpcode.VIEW, VIEW_PROP_BORDER_WIDTH, 1);
    setWidgetProp(k, card, WidgetOpcode.VIEW, VIEW_PROP_BORDER_COLOR, RGBA_BORDER);

    appendChild(k, card, makeSimpleText(k, t, s.label, 12, RGBA_MUTED, false));
    appendChild(k, card, makeSimpleText(k, t, s.value, 20, RGBA_TEXT, true));
    appendChild(k, card, makeSimpleText(k, t, s.delta, 12, s.up ? RGBA_POSITIVE : RGBA_NEGATIVE, false));
    appendChild(k, card, bars);
    appendChild(k, stats, card);
  }

  // Table (layout-only -> flattened!)
  const makeRow = (cells: NodeId[]): NodeId => {
    const r = t.view();
    setStyleI32(k, r, StyleProp.DISPLAY, DisplayMode.GRID);
    setStyleStr(k, r, StyleProp.GRID_TEMPLATE_COLS, '2fr 1fr 1fr 1fr');
    setStyleI32(k, r, StyleProp.ALIGN_ITEMS, AlignItems.CENTER);
    setStyleEdgesF32(k, r, StyleProp.PADDING, 6, EdgeMask.VERTICAL);
    applyCssBlock(k, r, `border-bottom: 1px solid ${colors.border}`);
    for (let i = 0; i < cells.length; i++) {
      appendChild(k, r, cells[i]!);
    }
    return r;
  };

  const table = t.view();
  setStyleStr(k, table, StyleProp.GRID_AREA, 'table');
  setStyleEdgesF32(k, table, StyleProp.PADDING, 4, EdgeMask.VERTICAL);
  setStyleEdgesF32(k, table, StyleProp.PADDING, 8, EdgeMask.HORIZONTAL);

  appendChild(
    k,
    table,
    makeRow(d.columns.map((c) => makeSimpleText(k, t, c, 12, RGBA_TEXT, true))),
  );

  for (let i = 0; i < d.rows.length; i++) {
    const r = d.rows[i]!;
    const nameCell = t.view(); // layout-only -> flattened!
    setStyleI32(k, nameCell, StyleProp.FLEX_DIRECTION, FlexDirection.ROW);
    setStyleI32(k, nameCell, StyleProp.ALIGN_ITEMS, AlignItems.CENTER);

    const dot = t.view();
    setStyleF32(k, dot, StyleProp.WIDTH, 8, StyleUnit.POINTS);
    setStyleF32(k, dot, StyleProp.HEIGHT, 8, StyleUnit.POINTS);
    setStyleF32(k, dot, StyleProp.FLEX_SHRINK, 0, StyleUnit.POINTS);
    setStyleEdgesF32(k, dot, StyleProp.MARGIN, 6, EdgeMask.RIGHT);
    setHostBgColor(k, dot, RGBA_PALETTE[r.color]!);
    setWidgetPropF32(k, dot, WidgetOpcode.VIEW, VIEW_PROP_CORNER_RADIUS, 4);

    const nameText = makeSimpleText(k, t, r.name, 12, RGBA_TEXT, false);
    setStyleF32(k, nameText, StyleProp.FLEX_SHRINK, 1, StyleUnit.POINTS);
    setStyleF32(k, nameText, StyleProp.MIN_WIDTH, 0, StyleUnit.POINTS);

    appendChild(k, nameCell, dot);
    appendChild(k, nameCell, nameText);

    appendChild(
      k,
      table,
      makeRow([nameCell, ...r.cells.map((c) => makeSimpleText(k, t, c, 12, RGBA_TEXT, false))]),
    );
  }

  // Root CSS Grid dashboard (layout-only -> flattened!)
  const dash = t.view();
  setStyleI32(k, dash, StyleProp.DISPLAY, DisplayMode.GRID);
  setStyleStr(k, dash, StyleProp.GRID_TEMPLATE_COLS, '96px 1fr 1fr');
  setStyleStr(k, dash, StyleProp.GRID_TEMPLATE_ROWS, '56px auto auto');
  setStyleStr(
    k,
    dash,
    StyleProp.GRID_TEMPLATE_AREAS,
    '"header header header" "nav stats stats" "nav table table"',
  );
  appendChild(k, dash, header);
  appendChild(k, dash, nav);
  appendChild(k, dash, stats);
  appendChild(k, dash, table);

  return wrap(k, t, dash);
}

// 5. text-flow
function textFlow(k: Kernel, d: TextFlowData): Built {
  const t = createTracker(k);
  const container = t.view(); // layout-only -> flattened!
  setStyleEdgesF32(k, container, StyleProp.PADDING, 12, EdgeMask.ALL);

  for (let i = 0; i < d.paragraphs.length; i++) {
    const p = d.paragraphs[i]!;
    const sz = fontSizes[p.size]!;
    const lh = LINE_HEIGHT_BY_SIZE[p.size]!;
    const lbl = t.text();
    setWidgetStringProp(k, lbl, WidgetOpcode.TEXT, TEXT_PROP_TEXT, p.text);
    setStyleEdgesF32(k, lbl, StyleProp.MARGIN, 8, EdgeMask.BOTTOM);
    let css = `font-size: ${sz}px; color: ${colors.text}; font-weight: ${p.bold ? 700 : 400}; line-height: ${lh}px`;
    if (p.spacing) css += '; letter-spacing: 0.5px';
    if (p.clamp) css += '; line-clamp: 2';
    applyCssBlock(k, lbl, css);
    appendChild(k, container, lbl);
  }

  return wrap(k, t, container);
}

// 6. styled-cards
function makeCard(k: Kernel, t: NodeTracker, c: Card): NodeId {
  const whiteText = c.variant === 2;
  const chips = t.view(); // layout-only -> flattened!
  setStyleI32(k, chips, StyleProp.FLEX_DIRECTION, FlexDirection.ROW);
  setStyleEdgesF32(k, chips, StyleProp.MARGIN, 8, EdgeMask.TOP);
  const chipBgCss = `background-color: ${paletteLight[c.color]!}; border-radius: 999px`;
  for (let i = 0; i < c.chips.length; i++) {
    const chip = makeSimpleText(k, t, c.chips[i]!, 12, RGBA_TEXT, false);
    setStyleEdgesF32(k, chip, StyleProp.PADDING, 2, EdgeMask.VERTICAL);
    setStyleEdgesF32(k, chip, StyleProp.PADDING, 8, EdgeMask.HORIZONTAL);
    setStyleEdgesF32(k, chip, StyleProp.MARGIN, 4, EdgeMask.RIGHT);
    applyCssBlock(k, chip, chipBgCss);
    appendChild(k, chips, chip);
  }

  const inner = t.view(); // layout-only -> flattened!
  setStyleEdgesF32(k, inner, StyleProp.PADDING, 12, EdgeMask.ALL);
  appendChild(k, inner, makeSimpleText(k, t, c.title, 16, whiteText ? RGBA_WHITE : RGBA_TEXT, true));

  const body = t.text();
  setWidgetStringProp(k, body, WidgetOpcode.TEXT, TEXT_PROP_TEXT, c.body);
  setStyleEdgesF32(k, body, StyleProp.MARGIN, 4, EdgeMask.TOP);
  applyCssBlock(
    k,
    body,
    `font-size: 14px; color: ${whiteText ? '#FFFFFF' : colors.muted}; line-height: 20px`,
  );
  appendChild(k, inner, body);
  appendChild(k, inner, chips);

  const outer = t.view();
  setStyleEdgesF32(k, outer, StyleProp.MARGIN, 8, EdgeMask.ALL);

  switch (c.variant) {
    case 0:
      applyCssBlock(
        k,
        outer,
        `background-color: ${colors.surface}; border-radius: 12px; box-shadow: 0 2px 6px rgba(0, 0, 0, 0.2)`,
      );
      break;
    case 1:
      applyCssBlock(
        k,
        outer,
        `background-color: ${colors.surface}; border-radius: 16px 0 16px 0; border: 2px solid ${palette[c.color]!}`,
      );
      break;
    case 2:
      applyCssBlock(
        k,
        outer,
        `border-radius: 8px; background-image: linear-gradient(135deg, ${palette[c.color]!}, ${palette[c.color2]!})`,
      );
      break;
    case 3:
      applyCssBlock(
        k,
        outer,
        `background-color: ${colors.surface}; border-top: 4px solid ${palette[c.color]!}; border-right: 1px solid ${colors.border}; border-bottom: 1px solid ${colors.border}; border-left: 1px solid ${colors.border}`,
      );
      break;
    case 4:
      applyCssBlock(
        k,
        outer,
        `background-color: ${colors.surface}; border-radius: 8px; border: 1px solid ${colors.border}; opacity: 0.85; transform: rotate(-1deg) scale(0.98)`,
      );
      break;
    default: {
      setHostBgColor(k, outer, RGBA_SURFACE);
      setWidgetPropF32(k, outer, WidgetOpcode.VIEW, VIEW_PROP_CORNER_RADIUS, 12);
      setHostClip(k, outer, true);
      const band = t.view();
      setStyleF32(k, band, StyleProp.HEIGHT, 24, StyleUnit.POINTS);
      setHostBgColor(k, band, RGBA_PALETTE[c.color]!);
      appendChild(k, outer, band);
      break;
    }
  }

  appendChild(k, outer, inner);
  return outer;
}

function cards(k: Kernel, d: CardsData): Built {
  const t = createTracker(k);
  const container = t.view(); // layout-only -> flattened!
  setStyleEdgesF32(k, container, StyleProp.PADDING, 4, EdgeMask.ALL);
  for (let i = 0; i < d.cards.length; i++) {
    appendChild(k, container, makeCard(k, t, d.cards[i]!));
  }
  return wrap(k, t, container);
}

export function buildScenario(k: Kernel, f: ScenarioFixture): Built {
  switch (f.fixture) {
    case 'nested-chain':
      return chain(k, f.data as ChainData);
    case 'tree-fanout':
      return tree(k, f.data as TreeData);
    case 'flex-wrap-tiles':
      return tiles(k, f.data as TilesData);
    case 'grid-dashboard':
      return dashboard(k, f.data as DashboardData);
    case 'text-flow':
      return textFlow(k, f.data as TextFlowData);
    case 'styled-cards':
    case 'scroll-plain':
      return cards(k, f.data as CardsData);
    default:
      throw new Error(`Unsupported scenario fixture in bench-mason-xplat: ${f.fixture}`);
  }
}

export { TEXT_PROP_BOLD, TEXT_PROP_COLOR, TEXT_PROP_FONT_SIZE, TEXT_PROP_MAX_LINES, TEXT_PROP_TEXT };
