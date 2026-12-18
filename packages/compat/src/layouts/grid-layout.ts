/**
 * `@nativescript/core`-compatible `GridLayout` + `ItemSpec`.
 * Backed by `org.nativescript.experiment.NsGridLayout` on Android and pure-TS layout headlessly.
 */

import { Property } from '../properties.js';
import {
  View,
  columnProperty,
  columnSpanProperty,
  resolveDimensionPx,
  rowProperty,
  rowSpanProperty,
  type ViewBase,
} from '../view.js';
import { getAndroidExperimentNamespace } from './android-legacy.js';
import { LayoutBase } from './layout-base.js';
import { alignChildX, alignChildY, clampMinMax, isViewCollapsed } from './layout-utils.js';

export type GridUnitType = 'pixel' | 'star' | 'auto';

export class ItemSpec {
  readonly value: number;
  readonly gridUnitType: GridUnitType;
  actualLength = 0;

  constructor(value = 1, gridUnitType: GridUnitType = 'star') {
    this.gridUnitType = gridUnitType;
    this.value =
      gridUnitType === 'auto' ? 0 : Number.isFinite(value) && value >= 0 ? value : 1;
  }

  get isAbsolute(): boolean {
    return this.gridUnitType === 'pixel';
  }

  get isAuto(): boolean {
    return this.gridUnitType === 'auto';
  }

  get isStar(): boolean {
    return this.gridUnitType === 'star';
  }

  toSpecString(): string {
    if (this.gridUnitType === 'auto') {
      return 'auto';
    }
    if (this.gridUnitType === 'star') {
      return this.value === 1 ? '*' : `${this.value}*`;
    }
    return String(this.value);
  }

  static equals(a: ItemSpec, b: ItemSpec): boolean {
    return a.gridUnitType === b.gridUnitType && a.value === b.value;
  }
}

export function parseItemSpecToken(token: string): ItemSpec {
  const trimmed = token.trim().toLowerCase();
  if (trimmed === '' || trimmed === '*') {
    return new ItemSpec(1, 'star');
  }
  if (trimmed === 'auto') {
    return new ItemSpec(0, 'auto');
  }
  if (trimmed.endsWith('*')) {
    const numStr = trimmed.slice(0, -1).trim();
    const weight = numStr === '' ? 1 : Number.parseFloat(numStr);
    return new ItemSpec(Number.isFinite(weight) && weight > 0 ? weight : 1, 'star');
  }
  const px = Number.parseFloat(trimmed.replace(/(dip|px|dp)$/, ''));
  return new ItemSpec(Number.isFinite(px) && px >= 0 ? px : 0, 'pixel');
}

export function parseItemSpecs(specString: string): ItemSpec[] {
  const trimmed = specString.trim();
  if (trimmed === '') {
    return [];
  }
  return trimmed
    .split(',')
    .map((part) => part.trim())
    .filter((part) => part.length > 0)
    .map(parseItemSpecToken);
}

export const rowsProperty = new Property<GridLayout, string>({
  name: 'rows',
  defaultValue: '',
  affectsLayout: true,
  valueChanged(target, _oldValue, newValue) {
    target._setRowsFromString(newValue ?? '');
  },
});

export const columnsProperty = new Property<GridLayout, string>({
  name: 'columns',
  defaultValue: '',
  affectsLayout: true,
  valueChanged(target, _oldValue, newValue) {
    target._setColumnsFromString(newValue ?? '');
  },
});

export { rowProperty, columnProperty, rowSpanProperty, columnSpanProperty };

interface GridCellEntry {
  child: View;
  row: number;
  col: number;
  rowSpan: number;
  colSpan: number;
}

export class GridLayout extends LayoutBase {
  declare rows: string;
  declare columns: string;

  private _rows: ItemSpec[] = [];
  private _columns: ItemSpec[] = [];

  static getRow(view: View): number {
    return view.row;
  }

  static setRow(view: View, value: number): void {
    view.row = value;
  }

  static getColumn(view: View): number {
    return view.col;
  }

  static setColumn(view: View, value: number): void {
    view.col = value;
  }

  static getRowSpan(view: View): number {
    return view.rowSpan;
  }

  static setRowSpan(view: View, value: number): void {
    view.rowSpan = value;
  }

  static getColumnSpan(view: View): number {
    return view.colSpan;
  }

  static setColumnSpan(view: View, value: number): void {
    view.colSpan = value;
  }

  override createNativeView(): unknown {
    if (this.kernelHost === null && this._context != null) {
      const Ctor = getAndroidExperimentNamespace()?.NsGridLayout;
      if (typeof Ctor === 'function') {
        return new Ctor(this._context);
      }
    }
    return super.createNativeView();
  }

  private _syncAndroidSpecs(): void {
    const native = this.nativeViewProtected as
      | { setRows?: (s: string) => void; setColumns?: (s: string) => void }
      | undefined;
    if (!native) return;
    if (typeof native.setRows === 'function' && this._rows.length > 0) {
      native.setRows(this._rows.map((s) => s.toSpecString()).join(','));
    }
    if (typeof native.setColumns === 'function' && this._columns.length > 0) {
      native.setColumns(this._columns.map((s) => s.toSpecString()).join(','));
    }
  }

  private _syncChildAndroidCell(child: ViewBase): void {
    if (!(child instanceof View)) return;
    const native = this.nativeViewProtected as
      | { setChildCell?: (c: unknown, r: number, col: number, rs: number, cs: number) => void }
      | undefined;
    if (native && typeof native.setChildCell === 'function' && child.nativeViewProtected !== undefined) {
      native.setChildCell(child.nativeViewProtected, child.row, child.col, child.rowSpan, child.colSpan);
    }
  }

  override initNativeView(): void {
    super.initNativeView();
    this._syncAndroidSpecs();
  }

  [rowsProperty.setNative](value: string): void {
    const native = this.nativeViewProtected as { setRows?: (s: string) => void } | undefined;
    native?.setRows?.(value ?? '');
  }

  [columnsProperty.setNative](value: string): void {
    const native = this.nativeViewProtected as { setColumns?: (s: string) => void } | undefined;
    native?.setColumns?.(value ?? '');
  }

  protected override _syncChildNativeLayoutParams(child: ViewBase): void {
    super._syncChildNativeLayoutParams(child);
    this._syncChildAndroidCell(child);
  }

  override _onChildLayoutPropChanged(child: ViewBase): void {
    this._syncChildAndroidCell(child);
    this.requestLayout();
  }

  _setRowsFromString(spec: string): void {
    this._rows = parseItemSpecs(spec);
  }

  _setColumnsFromString(spec: string): void {
    this._columns = parseItemSpecs(spec);
  }

  addRow(itemSpec: ItemSpec): void {
    this._rows.push(itemSpec);
    this._syncAndroidSpecs();
    this.requestLayout();
  }

  addColumn(itemSpec: ItemSpec): void {
    this._columns.push(itemSpec);
    this._syncAndroidSpecs();
    this.requestLayout();
  }

  removeRow(itemSpec: ItemSpec): void {
    const idx = this._rows.indexOf(itemSpec);
    if (idx !== -1) {
      this._rows.splice(idx, 1);
      this._syncAndroidSpecs();
      this.requestLayout();
    }
  }

  removeColumn(itemSpec: ItemSpec): void {
    const idx = this._columns.indexOf(itemSpec);
    if (idx !== -1) {
      this._columns.splice(idx, 1);
      this._syncAndroidSpecs();
      this.requestLayout();
    }
  }

  removeRows(): void {
    this._rows.length = 0;
    this._syncAndroidSpecs();
    this.requestLayout();
  }

  removeColumns(): void {
    this._columns.length = 0;
    this._syncAndroidSpecs();
    this.requestLayout();
  }

  getRows(): ItemSpec[] {
    return this._rows.slice();
  }

  getColumns(): ItemSpec[] {
    return this._columns.slice();
  }

  private _solveTracks(innerW: number, innerH: number): {
    rowSpecs: ItemSpec[];
    colSpecs: ItemSpec[];
    rowSizes: number[];
    colSizes: number[];
    rowGap: number;
    colGap: number;
    entries: GridCellEntry[];
  } {
    const rowSpecs = this._rows.length > 0 ? this._rows : [new ItemSpec(1, 'star')];
    const colSpecs = this._columns.length > 0 ? this._columns : [new ItemSpec(1, 'star')];

    const rowCount = rowSpecs.length;
    const colCount = colSpecs.length;
    const rowGap = this.rowGap || this.gap || 0;
    const colGap = this.columnGap || this.gap || 0;

    const entries: GridCellEntry[] = [];
    for (const child of this._children) {
      if (!(child instanceof View)) continue;
      if (isViewCollapsed(child)) {
        child._zeroSubtreeRects();
        continue;
      }
      const r = Math.max(0, Math.min(child.row, rowCount - 1));
      const c = Math.max(0, Math.min(child.col, colCount - 1));
      const rSpan = Math.max(1, Math.min(child.rowSpan, rowCount - r));
      const cSpan = Math.max(1, Math.min(child.colSpan, colCount - c));
      entries.push({ child, row: r, col: c, rowSpan: rSpan, colSpan: cSpan });
    }

    const colSizes = new Array<number>(colCount).fill(0);
    const rowSizes = new Array<number>(rowCount).fill(0);

    // 1. Pixel tracks
    for (let c = 0; c < colCount; c++) {
      if (colSpecs[c]!.isAbsolute) colSizes[c] = colSpecs[c]!.value;
    }
    for (let r = 0; r < rowCount; r++) {
      if (rowSpecs[r]!.isAbsolute) rowSizes[r] = rowSpecs[r]!.value;
    }

    // 2. Auto columns (single-span first, then multi-span all-auto)
    for (const entry of entries) {
      if (entry.colSpan === 1 && colSpecs[entry.col]!.isAuto) {
        const knownH =
          entry.rowSpan === 1 && rowSpecs[entry.row]!.isAbsolute
            ? Math.max(0, rowSizes[entry.row]! - entry.child.marginTop - entry.child.marginBottom)
            : Number.NaN;
        const measured = entry.child._measure(Number.NaN, knownH);
        const outerW = measured.width + entry.child.marginLeft + entry.child.marginRight;
        if (outerW > colSizes[entry.col]!) colSizes[entry.col] = outerW;
      }
    }
    for (const entry of entries) {
      if (entry.colSpan > 1) {
        const autoCols: number[] = [];
        let spannedW = (entry.colSpan - 1) * colGap;
        for (let c = entry.col; c < entry.col + entry.colSpan; c++) {
          spannedW += colSizes[c]!;
          if (colSpecs[c]!.isAuto) autoCols.push(c);
        }
        if (autoCols.length > 0 && autoCols.length === entry.colSpan) {
          const measured = entry.child._measure(Number.NaN, Number.NaN);
          const outerW = measured.width + entry.child.marginLeft + entry.child.marginRight;
          if (outerW > spannedW) {
            const extra = (outerW - spannedW) / autoCols.length;
            for (const c of autoCols) colSizes[c] = colSizes[c]! + extra;
          }
        }
      }
    }

    // 3. Star columns
    const totalColGaps = colCount > 1 ? colGap * (colCount - 1) : 0;
    let fixedAndAutoW = totalColGaps;
    let totalColStars = 0;
    for (let c = 0; c < colCount; c++) {
      if (colSpecs[c]!.isStar) totalColStars += colSpecs[c]!.value;
      else fixedAndAutoW += colSizes[c]!;
    }
    if (Number.isFinite(innerW)) {
      const freeW = Math.max(0, innerW - fixedAndAutoW);
      if (totalColStars > 0) {
        for (let c = 0; c < colCount; c++) {
          if (colSpecs[c]!.isStar) colSizes[c] = (freeW * colSpecs[c]!.value) / totalColStars;
        }
      }
    } else if (totalColStars > 0) {
      // Unconstrained width measurement: size star columns to fit their content
      for (const entry of entries) {
        if (entry.colSpan === 1 && colSpecs[entry.col]!.isStar) {
          const measured = entry.child._measure(Number.NaN, Number.NaN);
          const outerW = measured.width + entry.child.marginLeft + entry.child.marginRight;
          if (outerW > colSizes[entry.col]!) colSizes[entry.col] = outerW;
        }
      }
    }

    // 4. Auto rows (columns are now resolved)
    for (const entry of entries) {
      if (entry.rowSpan === 1 && rowSpecs[entry.row]!.isAuto) {
        let spanW = (entry.colSpan - 1) * colGap;
        for (let c = entry.col; c < entry.col + entry.colSpan; c++) spanW += colSizes[c]!;
        const availCellW = Math.max(0, spanW - entry.child.marginLeft - entry.child.marginRight);
        const measured = entry.child._measure(availCellW, Number.NaN);
        const outerH = measured.height + entry.child.marginTop + entry.child.marginBottom;
        if (outerH > rowSizes[entry.row]!) rowSizes[entry.row] = outerH;
      }
    }
    for (const entry of entries) {
      if (entry.rowSpan > 1) {
        const autoRows: number[] = [];
        let spannedH = (entry.rowSpan - 1) * rowGap;
        for (let r = entry.row; r < entry.row + entry.rowSpan; r++) {
          spannedH += rowSizes[r]!;
          if (rowSpecs[r]!.isAuto) autoRows.push(r);
        }
        if (autoRows.length > 0 && autoRows.length === entry.rowSpan) {
          let spanW = (entry.colSpan - 1) * colGap;
          for (let c = entry.col; c < entry.col + entry.colSpan; c++) spanW += colSizes[c]!;
          const availCellW = Math.max(0, spanW - entry.child.marginLeft - entry.child.marginRight);
          const measured = entry.child._measure(availCellW, Number.NaN);
          const outerH = measured.height + entry.child.marginTop + entry.child.marginBottom;
          if (outerH > spannedH) {
            const extra = (outerH - spannedH) / autoRows.length;
            for (const r of autoRows) rowSizes[r] = rowSizes[r]! + extra;
          }
        }
      }
    }

    // 5. Star rows
    const totalRowGaps = rowCount > 1 ? rowGap * (rowCount - 1) : 0;
    let fixedAndAutoH = totalRowGaps;
    let totalRowStars = 0;
    for (let r = 0; r < rowCount; r++) {
      if (rowSpecs[r]!.isStar) totalRowStars += rowSpecs[r]!.value;
      else fixedAndAutoH += rowSizes[r]!;
    }
    if (Number.isFinite(innerH)) {
      const freeH = Math.max(0, innerH - fixedAndAutoH);
      if (totalRowStars > 0) {
        for (let r = 0; r < rowCount; r++) {
          if (rowSpecs[r]!.isStar) rowSizes[r] = (freeH * rowSpecs[r]!.value) / totalRowStars;
        }
      }
    } else if (totalRowStars > 0) {
      for (const entry of entries) {
        if (entry.rowSpan === 1 && rowSpecs[entry.row]!.isStar) {
          let spanW = (entry.colSpan - 1) * colGap;
          for (let c = entry.col; c < entry.col + entry.colSpan; c++) spanW += colSizes[c]!;
          const availCellW = Math.max(0, spanW - entry.child.marginLeft - entry.child.marginRight);
          const measured = entry.child._measure(availCellW, Number.NaN);
          const outerH = measured.height + entry.child.marginTop + entry.child.marginBottom;
          if (outerH > rowSizes[entry.row]!) rowSizes[entry.row] = outerH;
        }
      }
    }

    return { rowSpecs, colSpecs, rowSizes, colSizes, rowGap, colGap, entries };
  }

  protected override _measureContent(availW: number, availH: number): { width: number; height: number } {
    const { colSizes, rowSizes, colGap, rowGap } = this._solveTracks(availW, availH);
    const totalW =
      colSizes.reduce((acc, v) => acc + v, 0) + (colSizes.length > 1 ? colGap * (colSizes.length - 1) : 0);
    const totalH =
      rowSizes.reduce((acc, v) => acc + v, 0) + (rowSizes.length > 1 ? rowGap * (rowSizes.length - 1) : 0);
    return { width: totalW, height: totalH };
  }

  protected override _layoutChildren(width: number, height: number): void {
    const padL = this.paddingLeft;
    const padT = this.paddingTop;
    const innerW = Math.max(0, width - padL - this.paddingRight);
    const innerH = Math.max(0, height - padT - this.paddingBottom);

    const { rowSpecs, colSpecs, rowSizes, colSizes, rowGap, colGap, entries } =
      this._solveTracks(innerW, innerH);

    for (let c = 0; c < colSpecs.length; c++) colSpecs[c]!.actualLength = colSizes[c]!;
    for (let r = 0; r < rowSpecs.length; r++) rowSpecs[r]!.actualLength = rowSizes[r]!;

    const colOffsets = new Array<number>(colSizes.length).fill(0);
    let cx = padL;
    for (let c = 0; c < colSizes.length; c++) {
      colOffsets[c] = cx;
      cx += colSizes[c]! + colGap;
    }

    const rowOffsets = new Array<number>(rowSizes.length).fill(0);
    let cy = padT;
    for (let r = 0; r < rowSizes.length; r++) {
      rowOffsets[r] = cy;
      cy += rowSizes[r]! + rowGap;
    }

    for (const entry of entries) {
      const { child, row, col, rowSpan, colSpan } = entry;
      const cellX = colOffsets[col]!;
      const cellY = rowOffsets[row]!;

      let cellW = (colSpan - 1) * colGap;
      for (let c = col; c < col + colSpan; c++) cellW += colSizes[c]!;

      let cellH = (rowSpan - 1) * rowGap;
      for (let r = row; r < row + rowSpan; r++) cellH += rowSizes[r]!;

      const availCellW = Math.max(0, cellW - child.marginLeft - child.marginRight);
      const availCellH = Math.max(0, cellH - child.marginTop - child.marginBottom);

      const explicitW = resolveDimensionPx(child.width, availCellW);
      const explicitH = resolveDimensionPx(child.height, availCellH);

      const childW =
        explicitW !== null
          ? clampMinMax(explicitW, child.minWidth, child.maxWidth, availCellW)
          : child.horizontalAlignment === 'stretch'
            ? clampMinMax(availCellW, child.minWidth, child.maxWidth, availCellW)
            : Math.min(availCellW, child._measure(availCellW, availCellH).width);

      const childH =
        explicitH !== null
          ? clampMinMax(explicitH, child.minHeight, child.maxHeight, availCellH)
          : child.verticalAlignment === 'stretch'
            ? clampMinMax(availCellH, child.minHeight, child.maxHeight, availCellH)
            : Math.min(availCellH, child._measure(childW, availCellH).height);

      const x = alignChildX(cellX, cellW, childW, child.marginLeft, child.marginRight, child.horizontalAlignment);
      const y = alignChildY(cellY, cellH, childH, child.marginTop, child.marginBottom, child.verticalAlignment);
      child._arrange(x, y, childW, childH);
    }
  }
}

rowsProperty.register(GridLayout);
columnsProperty.register(GridLayout);
