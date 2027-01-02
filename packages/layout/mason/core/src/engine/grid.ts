import { DisplayMode, PositionType } from '@ns-experiment/kernel';
import {
  clampSize,
  resolveDimension,
  type LayoutCallbacks,
  type MasonNodeRecord,
  type MeasureOutput,
} from './types.js';

export function parseGridTracks(
  template: string | null,
  innerW: number,
  columnGap: number,
): number[] {
  const raw = (template ?? 'repeat(3, 1fr)').trim();
  const expanded = raw.replace(
    /repeat\(\s*(\d+)\s*,\s*([^)]+)\)/gi,
    (_m, countStr: string, expr: string) => {
      const n = Math.max(1, Math.min(12, Number.parseInt(countStr, 10) || 1));
      return Array.from({ length: n }, () => expr.trim()).join(' ');
    },
  );
  const tokens = expanded.split(/\s+/).filter(Boolean);
  if (tokens.length === 0) {
    return [innerW];
  }
  const fixed: Array<number | null> = [];
  const frs: number[] = [];
  let fixedSum = 0;
  let frSum = 0;
  for (const tok of tokens) {
    if (tok.endsWith('fr')) {
      const f = Math.max(0.01, Number.parseFloat(tok) || 1);
      fixed.push(null);
      frs.push(f);
      frSum += f;
    } else {
      const px = Number.parseFloat(tok);
      if (Number.isFinite(px) && px > 0) {
        fixed.push(px);
        frs.push(0);
        fixedSum += px;
      } else {
        fixed.push(null);
        frs.push(1);
        frSum += 1;
      }
    }
  }
  const totalGap = tokens.length > 1 ? columnGap * (tokens.length - 1) : 0;
  const freeW = Math.max(0, innerW - fixedSum - totalGap);
  return tokens.map((_, i) => {
    if (fixed[i] !== null) return fixed[i]!;
    return frSum > 0 ? (freeW * (frs[i] ?? 1)) / frSum : 0;
  });
}

export function measureGridContainer(
  node: MasonNodeRecord,
  knownWidth: number | null,
  knownHeight: number | null,
  availWidth: number,
  availHeight: number,
  childAvailW: number,
  childAvailH: number,
  padX: number,
  padY: number,
  ctx: LayoutCallbacks,
): MeasureOutput {
  const s = node.style;
  const tracks = parseGridTracks(
    node.gridTemplateColumns,
    Number.isFinite(childAvailW) ? childAvailW : 300,
    s.columnGap,
  );
  const colCount = Math.max(1, tracks.length);
  let rowMaxH = 0;
  let totalH = 0;
  let colIdx = 0;
  let rowCount = 0;
  for (const childId of node.children) {
    const child = ctx.getNode(childId);
    if (
      !child ||
      child.style.display === DisplayMode.NONE ||
      child.style.positionType === PositionType.ABSOLUTE
    ) {
      continue;
    }
    const trackW = tracks[colIdx % colCount] ?? 100;
    const ch = resolveDimension(child.style.height, childAvailH);
    const measured = ctx.measureNode(child, trackW, ch, trackW, childAvailH);
    const itemH = measured.height + child.style.margin.top + child.style.margin.bottom;
    if (itemH > rowMaxH) rowMaxH = itemH;
    colIdx++;
    if (colIdx % colCount === 0) {
      totalH += rowMaxH;
      rowCount++;
      rowMaxH = 0;
    }
  }
  if (colIdx % colCount !== 0) {
    totalH += rowMaxH;
    rowCount++;
  }
  if (rowCount > 1) {
    totalH += s.rowGap * (rowCount - 1);
  }
  const gridW =
    tracks.reduce((acc, t) => acc + t, 0) + (colCount > 1 ? s.columnGap * (colCount - 1) : 0);
  return {
    width: clampSize(knownWidth ?? gridW + padX, s.minWidth, s.maxWidth, availWidth),
    height: clampSize(knownHeight ?? totalH + padY, s.minHeight, s.maxHeight, availHeight),
  };
}

export function layoutGridContainer(
  container: MasonNodeRecord,
  padLeft: number,
  padTop: number,
  innerW: number,
  innerH: number,
  ctx: LayoutCallbacks,
): void {
  const s = container.style;
  const tracks = parseGridTracks(container.gridTemplateColumns, innerW, s.columnGap);
  const colCount = Math.max(1, tracks.length);
  const colOffsets: number[] = [];
  let cx = padLeft;
  for (let i = 0; i < colCount; i++) {
    colOffsets.push(cx);
    cx += (tracks[i] ?? 0) + s.columnGap;
  }

  const gridItems: MasonNodeRecord[] = [];
  const absNodes: MasonNodeRecord[] = [];
  for (const childId of container.children) {
    const child = ctx.getNode(childId);
    if (!child) continue;
    if (child.style.display === DisplayMode.NONE) {
      ctx.zeroSubtree(child);
      continue;
    }
    if (child.style.positionType === PositionType.ABSOLUTE) {
      absNodes.push(child);
      continue;
    }
    gridItems.push(child);
  }

  let cursorY = padTop;
  for (let start = 0; start < gridItems.length; start += colCount) {
    const rowSlice = gridItems.slice(start, start + colCount);
    let rowHeight = 0;
    const measuredRow: Array<{ node: MasonNodeRecord; w: number; h: number; col: number }> = [];
    for (let c = 0; c < rowSlice.length; c++) {
      const item = rowSlice[c]!;
      const trackW = tracks[c] ?? 0;
      const cellW = Math.max(0, trackW - item.style.margin.left - item.style.margin.right);
      const explicitH = resolveDimension(item.style.height, innerH);
      const measured = ctx.measureNode(item, cellW, explicitH, cellW, innerH);
      const cellH = explicitH ?? Math.max(measured.height, 44);
      measuredRow.push({ node: item, w: cellW, h: cellH, col: c });
      const fullH = cellH + item.style.margin.top + item.style.margin.bottom;
      if (fullH > rowHeight) rowHeight = fullH;
    }
    for (const entry of measuredRow) {
      const x = (colOffsets[entry.col] ?? padLeft) + entry.node.style.margin.left;
      const y = cursorY + entry.node.style.margin.top;
      entry.node.rect.x = x;
      entry.node.rect.y = y;
      entry.node.rect.width = entry.w;
      entry.node.rect.height = entry.h;
      ctx.layoutChildren(entry.node, entry.w, entry.h);
    }
    cursorY += rowHeight + s.rowGap;
  }

  for (const abs of absNodes) {
    const cs = abs.style;
    const absW = resolveDimension(cs.width, innerW);
    const absH = resolveDimension(cs.height, innerH);
    const measured = ctx.measureNode(abs, absW, absH, innerW, innerH);
    abs.rect.x = padLeft + (cs.inset.left ?? 0) + cs.margin.left;
    abs.rect.y = padTop + (cs.inset.top ?? 0) + cs.margin.top;
    abs.rect.width = clampSize(absW ?? measured.width, cs.minWidth, cs.maxWidth, innerW);
    abs.rect.height = clampSize(absH ?? measured.height, cs.minHeight, cs.maxHeight, innerH);
    ctx.layoutChildren(abs, abs.rect.width, abs.rect.height);
  }
}
