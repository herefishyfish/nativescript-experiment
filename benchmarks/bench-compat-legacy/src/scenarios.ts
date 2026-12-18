import {
  FlexboxLayout,
  GridLayout,
  Label,
  StackLayout,
  View,
  colorToAndroidArgb,
  type ViewBase,
} from '@ns-experiment/compat';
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

declare const android: any;

export interface Built {
  root: View;
  sentinel: View;
  placement: 'scroll' | 'fill';
  mutate?(name: string): void;
  cleanup?(): void;
  inspectTarget?: View;
}

type NativeInitHook = (nativeView: any, density: number) => void;

const ARGB_SURFACE = colorToAndroidArgb(colors.surface);
const ARGB_BORDER = colorToAndroidArgb(colors.border);
const ARGB_PALETTE = palette.map((c) => colorToAndroidArgb(c));
const ARGB_PALETTE_LIGHT = paletteLight.map((c) => colorToAndroidArgb(c));

function px(dp: number, density: number): number {
  return Math.round(dp * density);
}

function makeEdgeDrawable(
  fillArgb: number,
  borderArgb: number,
  leftDp: number,
  topDp: number,
  rightDp: number,
  bottomDp: number,
  density: number,
  topBorderArgb?: number,
): any {
  const DrawableClass = android.graphics.drawable.Drawable;
  const ColorDrawable = android.graphics.drawable.ColorDrawable;
  const l = leftDp > 0 ? Math.max(1, px(leftDp, density)) : 0;
  const t = topDp > 0 ? Math.max(1, px(topDp, density)) : 0;
  const r = rightDp > 0 ? Math.max(1, px(rightDp, density)) : 0;
  const b = bottomDp > 0 ? Math.max(1, px(bottomDp, density)) : 0;

  if (topBorderArgb !== undefined && t > 0) {
    const layers = Array.create(DrawableClass, 3);
    layers[0] = new ColorDrawable(topBorderArgb);
    layers[1] = new ColorDrawable(borderArgb);
    layers[2] = new ColorDrawable(fillArgb);
    const ld = new android.graphics.drawable.LayerDrawable(layers);
    ld.setLayerInset(1, 0, t, 0, 0);
    ld.setLayerInset(2, l, t, r, b);
    return ld;
  }

  const layers = Array.create(DrawableClass, 2);
  layers[0] = new ColorDrawable(borderArgb);
  layers[1] = new ColorDrawable(fillArgb);
  const ld = new android.graphics.drawable.LayerDrawable(layers);
  ld.setLayerInset(1, l, t, r, b);
  return ld;
}

class StyledStack extends StackLayout {
  _nativeInit?: NativeInitHook;

  override initNativeView(): void {
    super.initNativeView();
    if (this._nativeInit && this.nativeViewProtected) {
      this._nativeInit(this.nativeViewProtected, this._getAndroidDensity());
    }
  }
}

class StyledGrid extends GridLayout {
  _nativeInit?: NativeInitHook;

  override initNativeView(): void {
    super.initNativeView();
    if (this._nativeInit && this.nativeViewProtected) {
      this._nativeInit(this.nativeViewProtected, this._getAndroidDensity());
    }
  }
}

class StyledLabel extends Label {
  _nativeInit?: NativeInitHook;

  override initNativeView(): void {
    super.initNativeView();
    const tv = this.nativeViewProtected as any;
    if (!tv) return;
    if (typeof tv.setIncludeFontPadding === 'function') {
      tv.setIncludeFontPadding(false);
    }
    if (this._nativeInit) {
      this._nativeInit(tv, this._getAndroidDensity());
    }
  }
}

function makeText(
  value: string,
  size: number,
  color: string = colors.text,
  opts?: {
    bold?: boolean;
    lineExtraDp?: number;
    letterSpacingEm?: number;
    maxLines?: number;
    bgColor?: string;
    borderRadius?: number;
    padding?: string | number;
    margin?: string | number;
    vAlign?: 'top' | 'middle' | 'bottom' | 'stretch';
  },
): StyledLabel {
  const lbl = new StyledLabel();
  lbl.text = value;
  lbl.fontSize = size;
  lbl.color = color;
  lbl.textWrap = true;
  if (opts?.bold) lbl.fontWeight = 'bold';
  if (opts?.maxLines) lbl.maxLines = opts.maxLines;
  if (opts?.bgColor !== undefined) lbl.backgroundColor = opts.bgColor;
  if (opts?.borderRadius) lbl.borderRadius = opts.borderRadius;
  if (opts?.padding !== undefined) lbl.padding = opts.padding;
  if (opts?.margin !== undefined) lbl.margin = opts.margin;
  if (opts?.vAlign) lbl.verticalAlignment = opts.vAlign;

  const lineExtraDp = opts?.lineExtraDp ?? 0;
  const letterSpacingEm = opts?.letterSpacingEm ?? 0;
  const clamp = (opts?.maxLines ?? 0) > 0;

  if (lineExtraDp > 0 || letterSpacingEm > 0 || clamp) {
    lbl._nativeInit = (tv, density) => {
      if (lineExtraDp > 0) tv.setLineSpacing(lineExtraDp * density, 1.0);
      if (letterSpacingEm > 0) tv.setLetterSpacing(letterSpacingEm);
      if (clamp) tv.setEllipsize(android.text.TextUtils.TruncateAt.END);
    };
  }
  return lbl;
}

function makeSentinel(): StackLayout {
  const s = new StackLayout();
  s.height = 1;
  s.backgroundColor = colors.bg;
  return s;
}

function wrap(content: View, inspectTarget?: View): Built {
  const s = makeSentinel();
  const root = new StackLayout();
  root.addChild(content);
  root.addChild(s);
  return { root, sentinel: s, placement: 'scroll', inspectTarget: inspectTarget ?? content };
}

function place<T extends View>(v: T, row: number, col: number, rowSpan = 1, colSpan = 1): T {
  GridLayout.setRow(v, row);
  GridLayout.setColumn(v, col);
  if (rowSpan > 1) GridLayout.setRowSpan(v, rowSpan);
  if (colSpan > 1) GridLayout.setColumnSpan(v, colSpan);
  return v;
}

// 1. nested-chain
function chain(d: ChainData): Built {
  let inner: View = makeText(d.label, 12, colors.text, { padding: 4 });
  for (let level = d.depth - 1; level >= 0; level--) {
    const c = level % palette.length;
    const fillArgb = ARGB_PALETTE_LIGHT[c]!;
    const borderArgb = ARGB_PALETTE[c]!;
    const box = new StyledStack();
    // 1dp left border + (1, 0, 1, 1) dp padding => top=1, right=0, bottom=1, left=2
    box.padding = '1 0 1 2';
    box._nativeInit = (v, density) => {
      v.setBackground(makeEdgeDrawable(fillArgb, borderArgb, 1, 0, 0, 0, density));
    };
    box.addChild(inner);
    inner = box;
  }
  return wrap(inner);
}

// 2. tree-fanout, relayout-resize, relayout-style
interface InnerNodeRef {
  view: View;
  borderColor: string;
}

function tree(d: TreeData): Built {
  const innerNodes: InnerNodeRef[] = [];

  const buildNode = (n: TreeNode): View => {
    if (!n.children.length) {
      const leaf = new StackLayout();
      leaf.height = 12;
      leaf.backgroundColor = palette[n.color]!;
      return leaf;
    }

    const bgColor = paletteLight[n.color]!;
    const borderColor = palette[n.color]!;

    if (n.dir === 'column') {
      const col = new StackLayout();
      col.padding = 2; // 1dp padding + 1dp border
      col.backgroundColor = bgColor;
      col.borderWidth = 1;
      col.borderColor = borderColor;
      innerNodes.push({ view: col, borderColor });
      for (const c of n.children) col.addChild(buildNode(c));
      return col;
    }

    const grid = new GridLayout();
    grid.padding = 2; // 1dp padding + 1dp border
    grid.columns = n.children.map(() => '*').join(',');
    grid.rows = '*';
    grid.backgroundColor = bgColor;
    grid.borderWidth = 1;
    grid.borderColor = borderColor;
    innerNodes.push({ view: grid, borderColor });
    for (let i = 0; i < n.children.length; i++) {
      const child = buildNode(n.children[i]!);
      GridLayout.setColumn(child, i);
      grid.addChild(child);
    }
    return grid;
  };

  const s = makeSentinel();
  const frame = new StackLayout();
  frame.width = '100%';
  frame.horizontalAlignment = 'left';
  frame.addChild(buildNode(d.root));
  frame.addChild(s);

  // Outer StackLayout hosts `frame` inside `NsStackLayout` so `frame.width = '80%'` / `'100%'`
  // resolves natively via Kotlin `NsLegacyLayoutParams.widthPercent`.
  const outer = new StackLayout();
  outer.addChild(frame);

  const restyle = (on: boolean) => {
    const pad = on ? 4 : 2; // (3dp + 1dp border) vs (1dp + 1dp border)
    for (let i = 0; i < innerNodes.length; i++) {
      const n = innerNodes[i]!;
      n.view.padding = pad;
      n.view.borderColor = on ? colors.accent : n.borderColor;
    }
  };

  return {
    root: outer,
    sentinel: s,
    placement: 'scroll',
    inspectTarget: frame,
    mutate(name) {
      switch (name) {
        case 'shrink':
          frame.width = '80%';
          break;
        case 'grow':
          frame.width = '100%';
          break;
        case 'restyle':
          restyle(true);
          break;
        case 'restore':
          restyle(false);
          break;
      }
    },
  };
}

// 3. flex-wrap-tiles & insert-remove
function makeTile(t: Tile): StackLayout {
  const box = new StackLayout();
  box.width = 88;
  box.margin = 4;
  box.padding = 8;
  box.backgroundColor = paletteLight[t.color]!;
  box.borderRadius = 8;
  box.addChild(makeText(t.title, 14, colors.text, { bold: true }));
  box.addChild(makeText(t.subtitle, 12, colors.muted));
  return box;
}

function tiles(d: TilesData): Built {
  const container = new FlexboxLayout();
  container.flexDirection = 'row';
  container.flexWrap = 'wrap';
  container.alignItems = 'stretch';
  container.alignContent = 'flex-start';
  container.padding = 4;
  for (let i = 0; i < d.tiles.length; i++) {
    container.addChild(makeTile(d.tiles[i]!));
  }

  const built = wrap(container, container);
  let inserted: ViewBase[] = [];
  built.mutate = (name) => {
    if (name === 'insert') {
      inserted = d.insert.map(makeTile);
      for (let i = 0; i < inserted.length; i++) {
        container.insertChild(inserted[i]!, i);
      }
    } else if (name === 'remove') {
      for (let i = 0; i < inserted.length; i++) {
        container.removeChild(inserted[i]!);
      }
      inserted = [];
    }
  };
  return built;
}

// 4. grid-dashboard
function dashboard(d: DashboardData): Built {
  const grid = new GridLayout();
  grid.columns = '96,*,*';
  grid.rows = '56,auto,auto';

  const header = new StyledGrid();
  header.columns = `*${',auto'.repeat(d.pills.length)}`;
  header.rows = '*';
  header.padding = '0 12 1 12';
  header._nativeInit = (v, density) => {
    v.setBackground(makeEdgeDrawable(ARGB_SURFACE, ARGB_BORDER, 0, 0, 0, 1, density));
  };
  header.addChild(place(makeText(d.title, 16, colors.text, { bold: true, vAlign: 'middle' }), 0, 0));
  d.pills.forEach((p, i) => {
    const pill = makeText(p, 12, colors.text, {
      padding: '4 8',
      margin: '0 0 0 4',
      vAlign: 'middle',
      bgColor: colors.bg,
      borderRadius: 999,
    });
    header.addChild(place(pill, 0, i + 1));
  });
  grid.addChild(place(header, 0, 0, 1, 3));

  const nav = new StyledStack();
  nav.padding = '8 1 8 0';
  nav._nativeInit = (v, density) => {
    v.setBackground(makeEdgeDrawable(ARGB_SURFACE, ARGB_BORDER, 0, 0, 1, 0, density));
  };
  for (const n of d.nav) {
    const item = makeText(n.label, 12, n.active ? colors.accent : colors.muted, {
      bold: n.active,
      padding: '8 12',
    });
    if (n.active) item.backgroundColor = paletteLight[4]!;
    nav.addChild(item);
  }
  grid.addChild(place(nav, 1, 0, 2, 1));

  const statRowCount = Math.ceil(d.stats.length / 2);
  const stats = new GridLayout();
  stats.columns = '*,*';
  stats.rows = Array(statRowCount).fill('auto').join(',');
  stats.padding = 4;

  d.stats.forEach((s, i) => {
    const bars = new GridLayout();
    bars.columns = s.bars.map(() => '*').join(',');
    bars.rows = '*';
    bars.height = 40;
    bars.marginTop = 4;
    s.bars.forEach((barH, b) => {
      const bar = new StackLayout();
      bar.height = barH;
      bar.margin = '0 1';
      bar.verticalAlignment = 'bottom';
      bar.backgroundColor = colors.accent;
      bar.borderRadius = 2;
      bars.addChild(place(bar, 0, b));
    });

    const card = new StackLayout();
    card.margin = 4;
    card.padding = 9; // 8dp + 1dp border
    card.backgroundColor = colors.surface;
    card.borderRadius = 8;
    card.borderWidth = 1;
    card.borderColor = colors.border;
    card.addChild(makeText(s.label, 12, colors.muted));
    card.addChild(makeText(s.value, 20, colors.text, { bold: true }));
    card.addChild(makeText(s.delta, 12, s.up ? colors.positive : colors.negative));
    card.addChild(bars);
    stats.addChild(place(card, Math.floor(i / 2), i % 2));
  });
  grid.addChild(place(stats, 1, 1, 1, 2));

  const makeRow = (cells: View[], isHead: boolean): GridLayout => {
    const r = new StyledGrid();
    r.columns = '2*,*,*,*';
    r.rows = 'auto';
    r.padding = '6 0 7 0'; // 6dp vertical + 1dp bottom border
    r._nativeInit = (v, density) => {
      v.setBackground(makeEdgeDrawable(0, ARGB_BORDER, 0, 0, 0, 1, density));
    };
    cells.forEach((c, i) => r.addChild(place(c, 0, i)));
    if (isHead) {
      // cells already bold
    }
    return r;
  };

  const table = new StackLayout();
  table.padding = '4 8';
  table.addChild(
    makeRow(
      d.columns.map((c) => makeText(c, 12, colors.text, { bold: true, vAlign: 'middle' })),
      true,
    ),
  );
  for (const r of d.rows) {
    const nameCell = new StackLayout();
    nameCell.orientation = 'horizontal';
    nameCell.verticalAlignment = 'middle';
    const dot = new StackLayout();
    dot.width = 8;
    dot.height = 8;
    dot.marginRight = 6;
    dot.verticalAlignment = 'middle';
    dot.backgroundColor = palette[r.color]!;
    dot.borderRadius = 4;
    nameCell.addChild(dot);
    nameCell.addChild(makeText(r.name, 12, colors.text, { vAlign: 'middle' }));
    table.addChild(
      makeRow(
        [nameCell, ...r.cells.map((c) => makeText(c, 12, colors.text, { vAlign: 'middle' }))],
        false,
      ),
    );
  }
  grid.addChild(place(table, 2, 1, 1, 2));

  return wrap(grid);
}

// 5. text-flow
const LINE_EXTRA_BY_SIZE = [2, 3, 3, 4] as const;

function textFlow(d: TextFlowData): Built {
  const container = new StackLayout();
  container.padding = 12;
  for (const p of d.paragraphs) {
    const sz = fontSizes[p.size]!;
    const lbl = makeText(p.text, sz, colors.text, {
      bold: p.bold,
      lineExtraDp: LINE_EXTRA_BY_SIZE[p.size],
      letterSpacingEm: p.spacing ? p.spacing / sz : 0,
      maxLines: p.clamp ? 2 : 0,
      margin: '0 0 8 0',
    });
    container.addChild(lbl);
  }
  return wrap(container);
}

// 6. styled-cards
function makeCard(c: Card): View {
  const whiteText = c.variant === 2;
  const c1Argb = ARGB_PALETTE[c.color]!;
  const c2Argb = ARGB_PALETTE[c.color2]!;

  const chips = new StackLayout();
  chips.orientation = 'horizontal';
  chips.marginTop = 8;
  for (const x of c.chips) {
    chips.addChild(
      makeText(x, 12, colors.text, {
        padding: '2 8',
        margin: '0 4 0 0',
        bgColor: paletteLight[c.color]!,
        borderRadius: 999,
      }),
    );
  }

  const inner = new StackLayout();
  inner.padding = 12;
  inner.addChild(makeText(c.title, 16, whiteText ? '#FFFFFF' : colors.text, { bold: true }));
  inner.addChild(
    makeText(c.body, 14, whiteText ? '#FFFFFF' : colors.muted, {
      lineExtraDp: 3,
      margin: '4 0 0 0',
    }),
  );
  inner.addChild(chips);

  const outer = new StyledStack();
  outer.margin = 8;

  switch (c.variant) {
    case 0:
      outer.backgroundColor = colors.surface;
      outer.borderRadius = 12;
      outer._nativeInit = (v, density) => {
        v.setElevation(3 * density);
      };
      break;
    case 1:
      outer.padding = 2;
      outer._nativeInit = (v, density) => {
        const gd = new android.graphics.drawable.GradientDrawable();
        gd.setColor(ARGB_SURFACE);
        const r = 16 * density;
        const radii = Array.create('float', 8);
        radii[0] = r;
        radii[1] = r;
        radii[2] = 0;
        radii[3] = 0;
        radii[4] = r;
        radii[5] = r;
        radii[6] = 0;
        radii[7] = 0;
        gd.setCornerRadii(radii);
        gd.setStroke(Math.max(1, px(2, density)), c1Argb);
        v.setBackground(gd);
      };
      break;
    case 2:
      outer._nativeInit = (v, density) => {
        const cols = Array.create('int', 2);
        cols[0] = c1Argb;
        cols[1] = c2Argb;
        const gd = new android.graphics.drawable.GradientDrawable(
          android.graphics.drawable.GradientDrawable.Orientation.TL_BR,
          cols,
        );
        gd.setCornerRadius(8 * density);
        v.setBackground(gd);
      };
      break;
    case 3:
      outer.padding = '4 1 1 1';
      outer._nativeInit = (v, density) => {
        v.setBackground(makeEdgeDrawable(ARGB_SURFACE, ARGB_BORDER, 1, 4, 1, 1, density, c1Argb));
      };
      break;
    case 4:
      outer.padding = 1;
      outer.opacity = 0.85;
      outer.backgroundColor = colors.surface;
      outer.borderRadius = 8;
      outer.borderWidth = 1;
      outer.borderColor = colors.border;
      outer._nativeInit = (v) => {
        v.setRotation(-1);
        v.setScaleX(0.98);
        v.setScaleY(0.98);
      };
      break;
    default: {
      outer.backgroundColor = colors.surface;
      outer.borderRadius = 12;
      outer._nativeInit = (v) => {
        v.setClipToOutline(true);
      };
      const band = new StackLayout();
      band.height = 24;
      band.backgroundColor = palette[c.color]!;
      outer.addChild(band);
      break;
    }
  }

  outer.addChild(inner);
  return outer;
}

function cards(d: CardsData): Built {
  const container = new StackLayout();
  container.padding = 4;
  for (const c of d.cards) container.addChild(makeCard(c));
  return wrap(container);
}

export function buildScenario(f: ScenarioFixture): Built {
  switch (f.fixture) {
    case 'nested-chain':
      return chain(f.data as ChainData);
    case 'tree-fanout':
      return tree(f.data as TreeData);
    case 'flex-wrap-tiles':
      return tiles(f.data as TilesData);
    case 'grid-dashboard':
      return dashboard(f.data as DashboardData);
    case 'text-flow':
      return textFlow(f.data as TextFlowData);
    case 'styled-cards':
    case 'scroll-plain':
      return cards(f.data as CardsData);
    default:
      throw new Error(`Unsupported scenario fixture in bench-compat-legacy: ${f.fixture}`);
  }
}
