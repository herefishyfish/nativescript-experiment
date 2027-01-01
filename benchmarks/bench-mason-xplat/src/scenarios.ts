import { MasonBatchEncoder, MasonBatchNodeKind } from '@ns-experiment/layout-mason';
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
import {
  DIM,
  MAlignContent,
  MAlignItems,
  MDisplay,
  MFlexDirection,
  MFlexWrap,
  MasonStyleWriter,
  hexToArgb,
} from './style-writer';

export const ARGB_BG = hexToArgb(colors.bg);
export const ARGB_SURFACE = hexToArgb(colors.surface);
export const ARGB_BORDER = hexToArgb(colors.border);
export const ARGB_TEXT = hexToArgb(colors.text);
export const ARGB_MUTED = hexToArgb(colors.muted);
export const ARGB_ACCENT = hexToArgb(colors.accent);
export const ARGB_POSITIVE = hexToArgb(colors.positive);
export const ARGB_NEGATIVE = hexToArgb(colors.negative);
export const ARGB_WHITE = 0xffffffff | 0;

const ARGB_PALETTE = palette.map(hexToArgb);
const ARGB_PALETTE_LIGHT = paletteLight.map(hexToArgb);

// Matches Tokens.lineHeight(size) = Math.round(size * 1.4) in xplat-benchmarks
const LINE_HEIGHT_BY_SIZE = [17, 20, 22, 28] as const;

export interface BatchBuildCtx {
  readonly enc: MasonBatchEncoder;
  readonly sw: MasonStyleWriter;
  allocId(): number;
}

export interface Built {
  root: number;
  sentinel: number;
  placement: 'scroll' | 'fill';
  inspectTarget?: number;
  /** Variant-4 cards in styled-cards that need `view.setAlpha(0.85f)` after batch exec. */
  alphaNodes?: number[];
  mutate?(name: string): void;
  destroyAll(): void;
}

interface NodeTracker {
  view(): number;
  text(): number;
  track(id: number): number;
  destroyAll(): void;
}

function createTracker(ctx: BatchBuildCtx): NodeTracker {
  const ids: number[] = [];
  return {
    view() {
      const id = ctx.allocId();
      ctx.enc.createNode(id, MasonBatchNodeKind.View);
      ids.push(id);
      return id;
    },
    text() {
      const id = ctx.allocId();
      ctx.enc.createNode(id, MasonBatchNodeKind.Text);
      ids.push(id);
      return id;
    },
    track(id: number) {
      ids.push(id);
      return id;
    },
    destroyAll() {
      const enc = ctx.enc;
      for (let i = ids.length - 1; i >= 0; i--) {
        enc.destroyNode(ids[i]!);
      }
      ids.length = 0;
    },
  };
}

function makeSimpleText(
  ctx: BatchBuildCtx,
  t: NodeTracker,
  value: string,
  fontSize: number,
  colorArgb: number,
  bold = false,
): number {
  const id = t.text();
  ctx.sw.begin(id).font(fontSize, colorArgb, bold).commit();
  ctx.enc.setText(id, value);
  return id;
}

function makeSentinel(ctx: BatchBuildCtx, t: NodeTracker): number {
  const s = t.view();
  ctx.sw.begin(s).boxLayout().heightDp(1).flexShrink0().bgColor(ARGB_BG).commit();
  return s;
}

function wrap(
  ctx: BatchBuildCtx,
  t: NodeTracker,
  content: number,
  inspectTarget?: number,
  alphaNodes?: number[],
): Built {
  const s = makeSentinel(ctx, t);
  const root = t.view();
  ctx.sw
    .begin(root)
    .boxLayout()
    .size(DIM.Percent, 1, DIM.Auto, 0)
    .flexShrink0()
    .commit();
  ctx.enc.insertChild(root, content, -1);
  ctx.enc.insertChild(root, s, -1);
  return {
    root,
    sentinel: s,
    placement: 'scroll',
    inspectTarget: inspectTarget ?? content,
    alphaNodes,
    destroyAll: () => t.destroyAll(),
  };
}

// 1. nested-chain
function chain(ctx: BatchBuildCtx, d: ChainData): Built {
  const t = createTracker(ctx);
  const leaf = t.text();
  ctx.sw.begin(leaf).font(12, ARGB_TEXT, false).padAll(4).commit();
  ctx.enc.setText(leaf, d.label);

  let inner = leaf;
  for (let level = d.depth - 1; level >= 0; level--) {
    const c = level % palette.length;
    const box = t.view();
    ctx.sw
      .begin(box)
      .boxLayout()
      .pad(1, 0, 1, 1)
      .borders(0, 0, 0, 1, ARGB_PALETTE[c]!)
      .bgColor(ARGB_PALETTE_LIGHT[c]!)
      .commit();
    ctx.enc.insertChild(box, inner, -1);
    inner = box;
  }
  return wrap(ctx, t, inner);
}

// 2. tree-fanout, relayout-resize, relayout-style
interface InnerNodeRef {
  nodeId: number;
  borderColorArgb: number;
}

function tree(ctx: BatchBuildCtx, d: TreeData): Built {
  const t = createTracker(ctx);
  const innerNodes: InnerNodeRef[] = [];

  const buildNode = (n: TreeNode, inRow: boolean): number => {
    if (!n.children.length) {
      const leaf = t.view();
      const sw = ctx.sw.begin(leaf).boxLayout().heightDp(12).bgColor(ARGB_PALETTE[n.color]!);
      if (inRow) sw.flex1();
      sw.commit();
      return leaf;
    }

    const isRow = n.dir === 'row';
    const box = t.view();
    const sw = ctx.sw
      .begin(box)
      .boxLayout(MDisplay.Flex, isRow ? MFlexDirection.Row : MFlexDirection.Column)
      .padAll(1)
      .borders(1, 1, 1, 1, ARGB_PALETTE[n.color]!)
      .bgColor(ARGB_PALETTE_LIGHT[n.color]!);
    if (inRow) sw.flex1();
    sw.commit();

    innerNodes.push({ nodeId: box, borderColorArgb: ARGB_PALETTE[n.color]! });
    for (let i = 0; i < n.children.length; i++) {
      ctx.enc.insertChild(box, buildNode(n.children[i]!, isRow), -1);
    }
    return box;
  };

  const s = makeSentinel(ctx, t);
  const frame = t.view();
  ctx.sw
    .begin(frame)
    .boxLayout()
    .size(DIM.Percent, 1, DIM.Auto, 0)
    .flexShrink0()
    .commit();
  ctx.enc.insertChild(frame, buildNode(d.root, false), -1);
  ctx.enc.insertChild(frame, s, -1);

  const outer = t.view();
  ctx.sw
    .begin(outer)
    .boxLayout(MDisplay.Flex, MFlexDirection.Column, MFlexWrap.NoWrap, false, MAlignItems.FlexStart)
    .size(DIM.Percent, 1, DIM.Auto, 0)
    .flexShrink0()
    .commit();
  ctx.enc.insertChild(outer, frame, -1);

  const restyle = (on: boolean) => {
    const pad = on ? 3 : 1;
    const sw = ctx.sw;
    for (let i = 0; i < innerNodes.length; i++) {
      const ref = innerNodes[i]!;
      sw.begin(ref.nodeId)
        .padAll(pad)
        .borderColorAll(on ? ARGB_ACCENT : ref.borderColorArgb)
        .commit();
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
          ctx.sw.begin(frame).widthPercent(0.8).commit();
          break;
        case 'grow':
          ctx.sw.begin(frame).widthPercent(1).commit();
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
  box: number;
  title: number;
  subtitle: number;
}

function makeTile(ctx: BatchBuildCtx, tile: Tile, track?: NodeTracker): TileHandle {
  const box = ctx.allocId();
  ctx.enc.createNode(box, MasonBatchNodeKind.View);
  ctx.sw
    .begin(box)
    .boxLayout()
    .widthDp(88)
    .marginAll(4)
    .padAll(8)
    .radius(8)
    .bgColor(ARGB_PALETTE_LIGHT[tile.color]!)
    .commit();

  const title = ctx.allocId();
  ctx.enc.createNode(title, MasonBatchNodeKind.Text);
  ctx.sw.begin(title).font(14, ARGB_TEXT, true).commit();
  ctx.enc.setText(title, tile.title);

  const subtitle = ctx.allocId();
  ctx.enc.createNode(subtitle, MasonBatchNodeKind.Text);
  ctx.sw.begin(subtitle).font(12, ARGB_MUTED, false).commit();
  ctx.enc.setText(subtitle, tile.subtitle);

  ctx.enc.insertChild(box, title, -1);
  ctx.enc.insertChild(box, subtitle, -1);

  if (track) {
    track.track(box);
    track.track(title);
    track.track(subtitle);
  }
  return { box, title, subtitle };
}

function tiles(ctx: BatchBuildCtx, d: TilesData): Built {
  const t = createTracker(ctx);
  const container = t.view();
  ctx.sw
    .begin(container)
    .boxLayout(
      MDisplay.Flex,
      MFlexDirection.Row,
      MFlexWrap.Wrap,
      false,
      MAlignItems.Stretch,
      MAlignContent.FlexStart,
    )
    .padAll(4)
    .commit();

  for (let i = 0; i < d.tiles.length; i++) {
    const h = makeTile(ctx, d.tiles[i]!, t);
    ctx.enc.insertChild(container, h.box, -1);
  }

  const built = wrap(ctx, t, container, container);
  let inserted: TileHandle[] = [];

  built.mutate = (name: string) => {
    if (name === 'insert' && inserted.length === 0) {
      inserted = new Array<TileHandle>(d.insert.length);
      for (let i = 0; i < d.insert.length; i++) {
        const h = makeTile(ctx, d.insert[i]!);
        inserted[i] = h;
        ctx.enc.insertChild(container, h.box, i);
      }
    } else if (name === 'remove' && inserted.length > 0) {
      for (let i = inserted.length - 1; i >= 0; i--) {
        const h = inserted[i]!;
        ctx.enc.removeChild(container, h.box);
        ctx.enc.destroyNode(h.subtitle);
        ctx.enc.destroyNode(h.title);
        ctx.enc.destroyNode(h.box);
      }
      inserted = [];
    }
  };

  const baseDestroy = built.destroyAll;
  built.destroyAll = () => {
    for (let i = inserted.length - 1; i >= 0; i--) {
      const h = inserted[i]!;
      ctx.enc.destroyNode(h.subtitle);
      ctx.enc.destroyNode(h.title);
      ctx.enc.destroyNode(h.box);
    }
    inserted = [];
    baseDestroy();
  };

  return built;
}

// 4. grid-dashboard (real CSS Grid with grid-template-areas in MasonKit)
function dashboard(ctx: BatchBuildCtx, d: DashboardData): Built {
  const t = createTracker(ctx);

  // Header
  const header = t.view();
  ctx.sw
    .begin(header)
    .boxLayout(MDisplay.Flex, MFlexDirection.Row, MFlexWrap.NoWrap, false, MAlignItems.Center)
    .pad(0, 12, 0, 12)
    .bgColor(ARGB_SURFACE)
    .borders(0, 0, 1, 0, ARGB_BORDER)
    .commit();
  ctx.enc.applyCssDecls(header, 'grid-area: header');

  const titleNode = t.text();
  ctx.sw.begin(titleNode).flex1().font(16, ARGB_TEXT, true).commit();
  ctx.enc.setText(titleNode, d.title);
  ctx.enc.insertChild(header, titleNode, -1);

  for (let i = 0; i < d.pills.length; i++) {
    const pill = t.text();
    ctx.sw
      .begin(pill)
      .margin(0, 0, 0, 4)
      .pad(4, 8, 4, 8)
      .radius(999)
      .bgColor(ARGB_BG)
      .font(12, ARGB_TEXT, false)
      .commit();
    ctx.enc.setText(pill, d.pills[i]!);
    ctx.enc.insertChild(header, pill, -1);
  }

  // Nav sidebar
  const nav = t.view();
  ctx.sw
    .begin(nav)
    .boxLayout()
    .pad(8, 0, 8, 0)
    .bgColor(ARGB_SURFACE)
    .borders(0, 1, 0, 0, ARGB_BORDER)
    .commit();
  ctx.enc.applyCssDecls(nav, 'grid-area: nav');

  for (let i = 0; i < d.nav.length; i++) {
    const n = d.nav[i]!;
    const item = t.text();
    const sw = ctx.sw
      .begin(item)
      .pad(8, 12, 8, 12)
      .font(12, n.active ? ARGB_ACCENT : ARGB_MUTED, n.active);
    if (n.active) sw.bgColor(ARGB_PALETTE_LIGHT[4]!);
    sw.commit();
    ctx.enc.setText(item, n.label);
    ctx.enc.insertChild(nav, item, -1);
  }

  // Stats 2-column CSS Grid
  const stats = t.view();
  ctx.sw.begin(stats).boxLayout(MDisplay.Grid).padAll(4).commit();
  ctx.enc.applyCssDecls(stats, 'grid-area: stats; grid-template-columns: 1fr 1fr');

  for (let i = 0; i < d.stats.length; i++) {
    const s = d.stats[i]!;
    const bars = t.view();
    ctx.sw
      .begin(bars)
      .boxLayout(MDisplay.Flex, MFlexDirection.Row, MFlexWrap.NoWrap, false, MAlignItems.FlexEnd)
      .heightDp(40)
      .margin(4, 0, 0, 0)
      .commit();

    for (let b = 0; b < s.bars.length; b++) {
      const bar = t.view();
      ctx.sw
        .begin(bar)
        .boxLayout()
        .flex1()
        .heightDp(s.bars[b]!)
        .margin(0, 1, 0, 1)
        .radius(2)
        .bgColor(ARGB_ACCENT)
        .commit();
      ctx.enc.insertChild(bars, bar, -1);
    }

    const card = t.view();
    ctx.sw
      .begin(card)
      .boxLayout()
      .marginAll(4)
      .padAll(8)
      .radius(8)
      .bgColor(ARGB_SURFACE)
      .borders(1, 1, 1, 1, ARGB_BORDER)
      .commit();

    ctx.enc.insertChild(card, makeSimpleText(ctx, t, s.label, 12, ARGB_MUTED, false), -1);
    ctx.enc.insertChild(card, makeSimpleText(ctx, t, s.value, 20, ARGB_TEXT, true), -1);
    ctx.enc.insertChild(
      card,
      makeSimpleText(ctx, t, s.delta, 12, s.up ? ARGB_POSITIVE : ARGB_NEGATIVE, false),
      -1,
    );
    ctx.enc.insertChild(card, bars, -1);
    ctx.enc.insertChild(stats, card, -1);
  }

  // Table
  const makeRow = (cells: number[]): number => {
    const r = t.view();
    ctx.sw
      .begin(r)
      .boxLayout(MDisplay.Grid, MFlexDirection.Column, MFlexWrap.NoWrap, false, MAlignItems.Center)
      .pad(6, 0, 6, 0)
      .borders(0, 0, 1, 0, ARGB_BORDER)
      .commit();
    ctx.enc.applyCssDecls(r, 'grid-template-columns: 2fr 1fr 1fr 1fr');
    for (let i = 0; i < cells.length; i++) {
      ctx.enc.insertChild(r, cells[i]!, -1);
    }
    return r;
  };

  const table = t.view();
  ctx.sw.begin(table).boxLayout().pad(4, 8, 4, 8).commit();
  ctx.enc.applyCssDecls(table, 'grid-area: table');

  ctx.enc.insertChild(
    table,
    makeRow(d.columns.map((c) => makeSimpleText(ctx, t, c, 12, ARGB_TEXT, true))),
    -1,
  );

  for (let i = 0; i < d.rows.length; i++) {
    const r = d.rows[i]!;
    const nameCell = t.view();
    ctx.sw
      .begin(nameCell)
      .boxLayout(MDisplay.Flex, MFlexDirection.Row, MFlexWrap.NoWrap, false, MAlignItems.Center)
      .commit();

    const dot = t.view();
    ctx.sw
      .begin(dot)
      .boxLayout()
      .size(DIM.Points, 8, DIM.Points, 8)
      .flexShrink0()
      .margin(0, 6, 0, 0)
      .radius(4)
      .bgColor(ARGB_PALETTE[r.color]!)
      .commit();

    const nameText = makeSimpleText(ctx, t, r.name, 12, ARGB_TEXT, false);

    ctx.enc.insertChild(nameCell, dot, -1);
    ctx.enc.insertChild(nameCell, nameText, -1);

    const cells: number[] = [nameCell];
    for (let j = 0; j < r.cells.length; j++) {
      cells.push(makeSimpleText(ctx, t, r.cells[j]!, 12, ARGB_TEXT, false));
    }
    ctx.enc.insertChild(table, makeRow(cells), -1);
  }

  // Root CSS Grid dashboard
  const dash = t.view();
  ctx.sw.begin(dash).boxLayout(MDisplay.Grid).commit();
  ctx.enc.applyCssDecls(
    dash,
    'grid-template-columns: 96px 1fr 1fr; grid-template-rows: 56px auto auto; grid-template-areas: "header header header" "nav stats stats" "nav table table"',
  );
  ctx.enc.insertChild(dash, header, -1);
  ctx.enc.insertChild(dash, nav, -1);
  ctx.enc.insertChild(dash, stats, -1);
  ctx.enc.insertChild(dash, table, -1);

  return wrap(ctx, t, dash);
}

// 5. text-flow
function textFlow(ctx: BatchBuildCtx, d: TextFlowData): Built {
  const t = createTracker(ctx);
  const container = t.view();
  ctx.sw.begin(container).boxLayout().padAll(12).commit();

  for (let i = 0; i < d.paragraphs.length; i++) {
    const p = d.paragraphs[i]!;
    const sz = fontSizes[p.size]!;
    const lh = LINE_HEIGHT_BY_SIZE[p.size]!;
    const lbl = t.text();
    const sw = ctx.sw
      .begin(lbl)
      .margin(0, 0, 8, 0)
      .font(sz, ARGB_TEXT, p.bold)
      .lineHeightDip(lh);
    if (p.spacing) sw.letterSpacingDp(0.5);
    if (p.clamp) sw.lineClamp(2);
    sw.commit();
    ctx.enc.setText(lbl, p.text);
    ctx.enc.insertChild(container, lbl, -1);
  }

  return wrap(ctx, t, container);
}

// 6. styled-cards & scroll-plain
function makeCard(
  ctx: BatchBuildCtx,
  t: NodeTracker,
  c: Card,
  alphaNodes: number[],
): number {
  const whiteText = c.variant === 2;

  const chips = t.view();
  ctx.sw
    .begin(chips)
    .boxLayout(MDisplay.Flex, MFlexDirection.Row)
    .margin(8, 0, 0, 0)
    .commit();

  const chipBg = ARGB_PALETTE_LIGHT[c.color]!;
  for (let i = 0; i < c.chips.length; i++) {
    const chip = t.text();
    ctx.sw
      .begin(chip)
      .pad(2, 8, 2, 8)
      .margin(0, 4, 0, 0)
      .radius(999)
      .bgColor(chipBg)
      .font(12, ARGB_TEXT, false)
      .commit();
    ctx.enc.setText(chip, c.chips[i]!);
    ctx.enc.insertChild(chips, chip, -1);
  }

  const inner = t.view();
  ctx.sw.begin(inner).boxLayout().padAll(12).commit();
  ctx.enc.insertChild(
    inner,
    makeSimpleText(ctx, t, c.title, 16, whiteText ? ARGB_WHITE : ARGB_TEXT, true),
    -1,
  );

  const body = t.text();
  ctx.sw
    .begin(body)
    .margin(4, 0, 0, 0)
    .font(14, whiteText ? ARGB_WHITE : ARGB_MUTED, false)
    .lineHeightDip(20)
    .commit();
  ctx.enc.setText(body, c.body);
  ctx.enc.insertChild(inner, body, -1);
  ctx.enc.insertChild(inner, chips, -1);

  const outer = t.view();
  switch (c.variant) {
    case 0:
      ctx.sw.begin(outer).boxLayout().marginAll(8).bgColor(ARGB_SURFACE).radius(12).commit();
      ctx.enc.applyCssDecls(outer, 'box-shadow: 0 2px 6px rgba(0, 0, 0, 0.2)');
      break;
    case 1:
      ctx.sw
        .begin(outer)
        .boxLayout()
        .marginAll(8)
        .bgColor(ARGB_SURFACE)
        .radius(16, 0, 16, 0)
        .borders(2, 2, 2, 2, ARGB_PALETTE[c.color]!)
        .commit();
      break;
    case 2:
      ctx.sw.begin(outer).boxLayout().marginAll(8).bgColor(ARGB_SURFACE).radius(8).commit();
      ctx.enc.applyCssDecls(
        outer,
        `background-image: linear-gradient(135deg, ${palette[c.color]!}, ${palette[c.color2]!})`,
      );
      break;
    case 3:
      ctx.sw
        .begin(outer)
        .boxLayout()
        .marginAll(8)
        .bgColor(ARGB_SURFACE)
        .borders(4, 1, 1, 1, ARGB_PALETTE[c.color]!, ARGB_BORDER, ARGB_BORDER, ARGB_BORDER)
        .commit();
      break;
    case 4:
      ctx.sw
        .begin(outer)
        .boxLayout()
        .marginAll(8)
        .bgColor(ARGB_SURFACE)
        .radius(8)
        .borders(1, 1, 1, 1, ARGB_BORDER)
        .commit();
      ctx.enc.applyCssDecls(outer, 'transform: rotate(-1deg) scale(0.98)');
      alphaNodes.push(outer);
      break;
    default: {
      ctx.sw
        .begin(outer)
        .boxLayout(MDisplay.Flex, MFlexDirection.Column, MFlexWrap.NoWrap, true)
        .marginAll(8)
        .bgColor(ARGB_SURFACE)
        .radius(12)
        .commit();
      const band = t.view();
      ctx.sw.begin(band).boxLayout().heightDp(24).bgColor(ARGB_PALETTE[c.color]!).commit();
      ctx.enc.insertChild(outer, band, -1);
      break;
    }
  }

  ctx.enc.insertChild(outer, inner, -1);
  return outer;
}

function cards(ctx: BatchBuildCtx, d: CardsData): Built {
  const t = createTracker(ctx);
  const alphaNodes: number[] = [];
  const container = t.view();
  ctx.sw.begin(container).boxLayout().padAll(4).commit();
  for (let i = 0; i < d.cards.length; i++) {
    ctx.enc.insertChild(container, makeCard(ctx, t, d.cards[i]!, alphaNodes), -1);
  }
  return wrap(ctx, t, container, container, alphaNodes.length > 0 ? alphaNodes : undefined);
}

export function buildScenario(ctx: BatchBuildCtx, f: ScenarioFixture): Built {
  switch (f.fixture) {
    case 'nested-chain':
      return chain(ctx, f.data as ChainData);
    case 'tree-fanout':
      return tree(ctx, f.data as TreeData);
    case 'flex-wrap-tiles':
      return tiles(ctx, f.data as TilesData);
    case 'grid-dashboard':
      return dashboard(ctx, f.data as DashboardData);
    case 'text-flow':
      return textFlow(ctx, f.data as TextFlowData);
    case 'styled-cards':
    case 'scroll-plain':
      return cards(ctx, f.data as CardsData);
    default:
      throw new Error(`Unsupported scenario fixture in bench-mason-xplat: ${f.fixture}`);
  }
}
