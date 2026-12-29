/**
 * `@nativescript/core`-compatible `GridLayout` + `ItemSpec`.
 * Backed by `org.nativescript.experiment.NsGridLayout` on Android and pure-TS
 * MeasureSpec grid solver headlessly.
 */

import { Observable } from '../observable.js';
import { Property } from '../properties.js';
import {
  MEASURE_AT_MOST,
  MEASURE_EXACTLY,
  MEASURE_UNSPECIFIED,
  View,
  columnProperty,
  columnSpanProperty,
  getMeasureSpecMode,
  getMeasureSpecSize,
  makeMeasureSpec,
  rowProperty,
  rowSpanProperty,
  type ViewBase,
} from '../view.js';
import {
  StandardSabOpcode,
  StandardWidgetProp,
  markSabBuiltin,
  type StandardSabSession,
} from '../sab-android.js';
import { getAndroidExperimentNamespace } from './android-legacy.js';
import { LayoutBase } from './layout-base.js';
import { isViewCollapsed } from './layout-utils.js';
import {
  isWindowsWinUIRuntime,
  syncWinUIGridChildCell,
  syncWinUIGridSpecs,
} from '../windows-winui.js';

export type GridUnitType = 'pixel' | 'star' | 'auto';

function parseGridUnitType(value: string): GridUnitType {
  if (value === 'pixel' || value === 'star' || value === 'auto') {
    return value;
  }
  throw new Error(`Invalid GridUnitType value: ${String(value)}`);
}

function validateViewArg(element: View): View {
  if (!element) {
    throw new Error('element cannot be null or undefined.');
  }
  return element;
}

function validateItemSpec(itemSpec: ItemSpec): void {
  if (!itemSpec) {
    throw new Error('Value cannot be undefined.');
  }
  if (itemSpec.owner) {
    throw new Error('itemSpec is already added to GridLayout.');
  }
}

export class ItemSpec extends Observable {
  private _value: number;
  private _unitType: GridUnitType;

  owner: GridLayout | undefined = undefined;
  index = -1;
  _actualLength = 0;

  constructor();
  constructor(value: number, gridUnitType: GridUnitType);
  constructor(...args: unknown[]) {
    super();
    if (args.length === 0) {
      this._value = 1;
      this._unitType = 'star';
    } else if (args.length === 2) {
      const value = args[0];
      const type = args[1];
      if (typeof value === 'number' && typeof type === 'string') {
        if (value < 0 || Number.isNaN(value) || !Number.isFinite(value)) {
          throw new Error(`Value should not be negative, NaN or Infinity: ${value}`);
        }
        this._value = value;
        this._unitType = parseGridUnitType(type);
      } else {
        throw new Error('First argument should be number, second argument should be string.');
      }
    } else {
      throw new Error('ItemSpec expects 0 or 2 arguments');
    }
    this.index = -1;
  }

  static create(value: number, type: GridUnitType): ItemSpec {
    const spec = new ItemSpec();
    spec._value = value;
    spec._unitType = type;
    return spec;
  }

  get actualLength(): number {
    return this._actualLength;
  }

  set actualLength(value: number) {
    this._actualLength = value;
  }

  get gridUnitType(): GridUnitType {
    return this._unitType;
  }

  get isAbsolute(): boolean {
    return this._unitType === 'pixel';
  }

  get isAuto(): boolean {
    return this._unitType === 'auto';
  }

  get isStar(): boolean {
    return this._unitType === 'star';
  }

  get value(): number {
    return this._value;
  }

  toSpecString(): string {
    if (this._unitType === 'auto') {
      return 'auto';
    }
    if (this._unitType === 'star') {
      return this._value === 1 ? '*' : `${this._value}*`;
    }
    return String(this._value);
  }

  static equals(a: ItemSpec, b: ItemSpec): boolean {
    return (
      a.gridUnitType === b.gridUnitType &&
      a.value === b.value &&
      a.owner === b.owner &&
      a.index === b.index
    );
  }
}

export function parseItemSpecToken(token: string): ItemSpec {
  const trimmed = token.trim().toLowerCase();
  if (trimmed === '' || trimmed === '*') {
    return ItemSpec.create(1, 'star');
  }
  if (trimmed === 'auto') {
    return ItemSpec.create(1, 'auto');
  }
  if (trimmed.indexOf('*') !== -1) {
    const numStr = trimmed.replace('*', '').trim();
    const weight = numStr === '' ? 1 : Number.parseFloat(numStr);
    if (!Number.isFinite(weight) || weight < 0) {
      throw new Error(`Cannot parse item spec from string: ${token}`);
    }
    return ItemSpec.create(weight, 'star');
  }
  const px = Number.parseFloat(trimmed.replace(/(dip|px|dp)$/, ''));
  if (!Number.isFinite(px) || px < 0) {
    throw new Error(`Cannot parse item spec from string: ${token}`);
  }
  return ItemSpec.create(px, 'pixel');
}

export function parseItemSpecs(specString: string): ItemSpec[] {
  const trimmed = `${specString ?? ''}`.trim();
  if (trimmed === '') {
    return [];
  }
  const parts = trimmed.split(/[\s,]+/);
  const specs: ItemSpec[] = [];
  for (let i = 0; i < parts.length; i++) {
    const part = parts[i]!.trim();
    if (part.length > 0) {
      specs.push(parseItemSpecToken(part));
    }
  }
  return specs;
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

/* ============================================================================
 * Internal MeasureSpec Grid Solver (aligned with `@nativescript/core` MeasureHelper)
 * ============================================================================ */

class GridMeasureSpecs {
  private _columnSpan = 1;
  private _rowSpan = 1;

  pixelWidth = 0;
  pixelHeight = 0;

  starColumnsCount = 0;
  starRowsCount = 0;

  autoColumnsCount = 0;
  autoRowsCount = 0;

  measured = false;

  child: View;
  private column!: ItemSpec;
  private row!: ItemSpec;
  private columnIndex = 0;
  private rowIndex = 0;

  constructor(child: View) {
    this.child = child;
  }

  getSpanned(): boolean {
    return this._columnSpan > 1 || this._rowSpan > 1;
  }

  getIsStar(): boolean {
    return this.starRowsCount > 0 || this.starColumnsCount > 0;
  }

  getColumnSpan(): number {
    return this._columnSpan;
  }

  getRowSpan(): number {
    return this._rowSpan;
  }

  setRowSpan(value: number): void {
    this._rowSpan = Math.max(1, value);
  }

  setColumnSpan(value: number): void {
    this._columnSpan = Math.max(1, value);
  }

  getRowIndex(): number {
    return this.rowIndex;
  }

  getColumnIndex(): number {
    return this.columnIndex;
  }

  setRowIndex(value: number): void {
    this.rowIndex = value;
  }

  setColumnIndex(value: number): void {
    this.columnIndex = value;
  }

  getRow(): ItemSpec {
    return this.row;
  }

  getColumn(): ItemSpec {
    return this.column;
  }

  setRow(value: ItemSpec): void {
    this.row = value;
  }

  setColumn(value: ItemSpec): void {
    this.column = value;
  }
}

class GridItemGroup {
  length = 0;
  measuredCount = 0;
  rowOrColumn: ItemSpec;
  children: GridMeasureSpecs[] = [];

  measureToFix = 0;
  currentMeasureToFixCount = 0;
  private infinityLength = false;

  constructor(spec: ItemSpec) {
    this.rowOrColumn = spec;
  }

  setIsLengthInfinity(infinityLength: boolean): void {
    this.infinityLength = infinityLength;
  }

  init(): void {
    this.measuredCount = 0;
    this.measureToFix = 0;
    this.currentMeasureToFixCount = 0;
    this.length = this.rowOrColumn.isAbsolute ? this.rowOrColumn.value : 0;
  }

  getAllMeasured(): boolean {
    return this.measuredCount === this.children.length;
  }

  getCanBeFixed(): boolean {
    return this.currentMeasureToFixCount === this.measureToFix;
  }

  getIsAuto(): boolean {
    return this.rowOrColumn.isAuto || (this.rowOrColumn.isStar && this.infinityLength);
  }

  getIsStar(): boolean {
    return this.rowOrColumn.isStar && !this.infinityLength;
  }

  getIsAbsolute(): boolean {
    return this.rowOrColumn.isAbsolute;
  }
}

class GridMeasureHelper {
  readonly singleRow: ItemSpec;
  readonly singleColumn: ItemSpec;
  readonly grid: GridLayout;

  readonly infinity = makeMeasureSpec(0, MEASURE_UNSPECIFIED);
  rows: GridItemGroup[] = [];
  columns: GridItemGroup[] = [];

  width = 0;
  height = 0;
  rowGap = 0;
  colGap = 0;
  stretchedHorizontally = false;
  stretchedVertically = false;

  infinityWidth = false;
  infinityHeight = false;

  private minColumnStarValue = -1;
  private maxColumnStarValue = -1;

  private minRowStarValue = -1;
  private maxRowStarValue = -1;

  measuredWidth = 0;
  measuredHeight = 0;

  private fakeRowAdded = false;
  private fakeColumnAdded = false;

  private readonly singleRowGroup: GridItemGroup;
  private readonly singleColumnGroup: GridItemGroup;

  constructor(grid: GridLayout) {
    this.grid = grid;
    this.singleRow = new ItemSpec();
    this.singleColumn = new ItemSpec();
    this.singleRowGroup = new GridItemGroup(this.singleRow);
    this.singleColumnGroup = new GridItemGroup(this.singleColumn);
  }

  setInfinityWidth(value: boolean): void {
    this.infinityWidth = value;
    for (let i = 0; i < this.columns.length; i++) {
      this.columns[i]!.setIsLengthInfinity(value);
    }
  }

  setInfinityHeight(value: boolean): void {
    this.infinityHeight = value;
    for (let i = 0; i < this.rows.length; i++) {
      this.rows[i]!.setIsLengthInfinity(value);
    }
  }

  addMeasureSpec(measureSpec: GridMeasureSpecs): void {
    const colStart = measureSpec.getColumnIndex();
    const colEnd = colStart + measureSpec.getColumnSpan();
    for (let i = colStart; i < colEnd; i++) {
      const columnGroup = this.columns[i]!;
      if (columnGroup.getIsAuto()) {
        measureSpec.autoColumnsCount++;
      } else if (columnGroup.getIsStar()) {
        measureSpec.starColumnsCount += columnGroup.rowOrColumn.value;
      } else if (columnGroup.getIsAbsolute()) {
        measureSpec.pixelWidth += columnGroup.rowOrColumn.value;
      }
    }
    if (measureSpec.getColumnSpan() > 1 && this.colGap > 0) {
      measureSpec.pixelWidth += (measureSpec.getColumnSpan() - 1) * this.colGap;
    }

    if (measureSpec.autoColumnsCount > 0 && measureSpec.starColumnsCount === 0) {
      for (let i = colStart; i < colEnd; i++) {
        const columnGroup = this.columns[i]!;
        if (columnGroup.getIsAuto()) {
          columnGroup.measureToFix++;
        }
      }
    }

    const rowStart = measureSpec.getRowIndex();
    const rowEnd = rowStart + measureSpec.getRowSpan();
    for (let i = rowStart; i < rowEnd; i++) {
      const rowGroup = this.rows[i]!;
      if (rowGroup.getIsAuto()) {
        measureSpec.autoRowsCount++;
      } else if (rowGroup.getIsStar()) {
        measureSpec.starRowsCount += rowGroup.rowOrColumn.value;
      } else if (rowGroup.getIsAbsolute()) {
        measureSpec.pixelHeight += rowGroup.rowOrColumn.value;
      }
    }
    if (measureSpec.getRowSpan() > 1 && this.rowGap > 0) {
      measureSpec.pixelHeight += (measureSpec.getRowSpan() - 1) * this.rowGap;
    }

    if (measureSpec.autoRowsCount > 0 && measureSpec.starRowsCount === 0) {
      for (let i = rowStart; i < rowEnd; i++) {
        const rowGroup = this.rows[i]!;
        if (rowGroup.getIsAuto()) {
          rowGroup.measureToFix++;
        }
      }
    }

    this.columns[colStart]!.children.push(measureSpec);
    this.rows[rowStart]!.children.push(measureSpec);
  }

  clearMeasureSpecs(): void {
    for (let i = 0; i < this.columns.length; i++) {
      this.columns[i]!.children.length = 0;
    }
    for (let i = 0; i < this.rows.length; i++) {
      this.rows[i]!.children.length = 0;
    }
  }

  init(): void {
    if (this.rows.length === 0) {
      this.singleRowGroup.setIsLengthInfinity(this.infinityHeight);
      this.rows.push(this.singleRowGroup);
      this.fakeRowAdded = true;
    } else if (this.rows.length > 1 && this.fakeRowAdded) {
      this.rows.splice(0, 1);
      this.fakeRowAdded = false;
    }

    if (this.columns.length === 0) {
      this.fakeColumnAdded = true;
      this.singleColumnGroup.setIsLengthInfinity(this.infinityWidth);
      this.columns.push(this.singleColumnGroup);
    } else if (this.columns.length > 1 && this.fakeColumnAdded) {
      this.columns.splice(0, 1);
      this.fakeColumnAdded = false;
    }

    for (let i = 0; i < this.rows.length; i++) {
      this.rows[i]!.init();
    }
    for (let i = 0; i < this.columns.length; i++) {
      this.columns[i]!.init();
    }

    this.minColumnStarValue = -1;
    this.minRowStarValue = -1;
    this.maxColumnStarValue = -1;
    this.maxRowStarValue = -1;
  }

  private itemMeasured(measureSpec: GridMeasureSpecs, isFakeMeasure: boolean): void {
    if (!isFakeMeasure) {
      this.columns[measureSpec.getColumnIndex()]!.measuredCount++;
      this.rows[measureSpec.getRowIndex()]!.measuredCount++;
      measureSpec.measured = true;
    }

    if (measureSpec.autoColumnsCount > 0 && measureSpec.starColumnsCount === 0) {
      const end = measureSpec.getColumnIndex() + measureSpec.getColumnSpan();
      for (let i = measureSpec.getColumnIndex(); i < end; i++) {
        const columnGroup = this.columns[i]!;
        if (columnGroup.getIsAuto()) {
          columnGroup.currentMeasureToFixCount++;
        }
      }
    }

    if (measureSpec.autoRowsCount > 0 && measureSpec.starRowsCount === 0) {
      const end = measureSpec.getRowIndex() + measureSpec.getRowSpan();
      for (let i = measureSpec.getRowIndex(); i < end; i++) {
        const rowGroup = this.rows[i]!;
        if (rowGroup.getIsAuto()) {
          rowGroup.currentMeasureToFixCount++;
        }
      }
    }
  }

  private fixColumns(): void {
    const totalColGaps = this.columns.length > 1 ? this.colGap * (this.columns.length - 1) : 0;
    let currentColumnWidth = totalColGaps;
    let columnStarCount = 0;

    for (let i = 0; i < this.columns.length; i++) {
      const item = this.columns[i]!;
      if (item.rowOrColumn.isStar) {
        columnStarCount += item.rowOrColumn.value;
      } else {
        currentColumnWidth += item.length;
      }
    }

    const widthForStarColumns = Math.max(0, this.width - currentColumnWidth);
    this.maxColumnStarValue = columnStarCount > 0 ? widthForStarColumns / columnStarCount : 0;

    GridMeasureHelper.updateStarLength(this.columns, this.maxColumnStarValue);
  }

  private fixRows(): void {
    const totalRowGaps = this.rows.length > 1 ? this.rowGap * (this.rows.length - 1) : 0;
    let currentRowHeight = totalRowGaps;
    let rowStarCount = 0;

    for (let i = 0; i < this.rows.length; i++) {
      const item = this.rows[i]!;
      if (item.rowOrColumn.isStar) {
        rowStarCount += item.rowOrColumn.value;
      } else {
        currentRowHeight += item.length;
      }
    }

    const heightForStarRows = Math.max(0, this.height - currentRowHeight);
    this.maxRowStarValue = rowStarCount > 0 ? heightForStarRows / rowStarCount : 0;

    GridMeasureHelper.updateStarLength(this.rows, this.maxRowStarValue);
  }

  private static updateStarLength(list: GridItemGroup[], starValue: number): void {
    let offset = 0;
    let roundedOffset = 0;
    for (let i = 0; i < list.length; i++) {
      const item = list[i]!;
      if (item.getIsStar()) {
        offset += item.rowOrColumn.value * starValue;
        const actualLength = offset - roundedOffset;
        const roundedLength = Math.round(actualLength);
        item.length = roundedLength;
        roundedOffset += roundedLength;
      }
    }
  }

  private fakeMeasure(): void {
    for (let i = 0; i < this.columns.length; i++) {
      const columnGroup = this.columns[i]!;
      if (columnGroup.getAllMeasured()) continue;
      for (let j = 0; j < columnGroup.children.length; j++) {
        const measureSpec = columnGroup.children[j]!;
        if (
          measureSpec.starRowsCount > 0 &&
          measureSpec.autoColumnsCount > 0 &&
          measureSpec.starColumnsCount === 0
        ) {
          this.measureChild(measureSpec, true);
        }
      }
    }
  }

  private measureFixedColumnsNoStarRows(): void {
    for (let i = 0; i < this.columns.length; i++) {
      const columnGroup = this.columns[i]!;
      for (let j = 0; j < columnGroup.children.length; j++) {
        const measureSpec = columnGroup.children[j]!;
        if (measureSpec.starColumnsCount > 0 && measureSpec.starRowsCount === 0) {
          this.measureChildFixedColumns(measureSpec);
        }
      }
    }
  }

  private measureNoStarColumnsFixedRows(): void {
    for (let i = 0; i < this.columns.length; i++) {
      const columnGroup = this.columns[i]!;
      for (let j = 0; j < columnGroup.children.length; j++) {
        const measureSpec = columnGroup.children[j]!;
        if (measureSpec.starRowsCount > 0 && measureSpec.starColumnsCount === 0) {
          this.measureChildFixedRows(measureSpec);
        }
      }
    }
  }

  private static canFix(list: GridItemGroup[]): boolean {
    for (let i = 0; i < list.length; i++) {
      if (!list[i]!.getCanBeFixed()) {
        return false;
      }
    }
    return true;
  }

  private static getMeasureLength(list: GridItemGroup[], gap: number): number {
    let result = 0;
    for (let i = 0; i < list.length; i++) {
      result += list[i]!.length;
    }
    if (list.length > 1 && gap > 0) {
      result += gap * (list.length - 1);
    }
    return result;
  }

  measure(): void {
    const colLen = this.columns.length;
    // 1. Auto & pixel columns and rows (no spans)
    for (let i = 0; i < colLen; i++) {
      const columnGroup = this.columns[i]!;
      for (let j = 0; j < columnGroup.children.length; j++) {
        const measureSpec = columnGroup.children[j]!;
        if (measureSpec.getIsStar() || measureSpec.getSpanned()) continue;
        this.measureChild(measureSpec, false);
      }
    }

    // 2. Auto & pixel columns and rows (with spans)
    for (let i = 0; i < colLen; i++) {
      const columnGroup = this.columns[i]!;
      for (let j = 0; j < columnGroup.children.length; j++) {
        const measureSpec = columnGroup.children[j]!;
        if (measureSpec.getIsStar() || !measureSpec.getSpanned()) continue;
        this.measureChild(measureSpec, false);
      }
    }

    // 3. Fix stars
    const fixColumns = GridMeasureHelper.canFix(this.columns);
    const fixRows = GridMeasureHelper.canFix(this.rows);

    if (fixColumns) {
      this.fixColumns();
    }
    if (fixRows) {
      this.fixRows();
    }

    if (!fixColumns && !fixRows) {
      this.fakeMeasure();
      this.fixColumns();
      this.measureFixedColumnsNoStarRows();
      this.fixRows();
    } else if (fixColumns && !fixRows) {
      this.measureFixedColumnsNoStarRows();
      this.fixRows();
    } else if (!fixColumns && fixRows) {
      this.measureNoStarColumnsFixedRows();
      this.fixColumns();
    }

    // 4. Measure remaining elements
    for (let i = 0; i < colLen; i++) {
      const columnGroup = this.columns[i]!;
      for (let j = 0; j < columnGroup.children.length; j++) {
        const measureSpec = columnGroup.children[j]!;
        if (!measureSpec.measured) {
          this.measureChildFixedColumnsAndRows(measureSpec);
        }
      }
    }

    // 5. Shrink star tracks if not stretched and minStar < maxStar
    if (
      !this.stretchedHorizontally &&
      this.minColumnStarValue !== -1 &&
      this.minColumnStarValue < this.maxColumnStarValue
    ) {
      GridMeasureHelper.updateStarLength(this.columns, this.minColumnStarValue);
    }

    if (
      !this.stretchedVertically &&
      this.minRowStarValue !== -1 &&
      this.minRowStarValue < this.maxRowStarValue
    ) {
      GridMeasureHelper.updateStarLength(this.rows, this.minRowStarValue);
    }

    this.measuredWidth = GridMeasureHelper.getMeasureLength(this.columns, this.colGap);
    this.measuredHeight = GridMeasureHelper.getMeasureLength(this.rows, this.rowGap);
  }

  private measureChild(measureSpec: GridMeasureSpecs, isFakeMeasure: boolean): void {
    const widthMeasureSpec =
      measureSpec.autoColumnsCount > 0
        ? this.infinity
        : makeMeasureSpec(measureSpec.pixelWidth, MEASURE_EXACTLY);
    const heightMeasureSpec =
      isFakeMeasure || measureSpec.autoRowsCount > 0
        ? this.infinity
        : makeMeasureSpec(measureSpec.pixelHeight, MEASURE_EXACTLY);

    const childSize = View.measureChild(
      this.grid,
      measureSpec.child,
      widthMeasureSpec,
      heightMeasureSpec,
    );
    const childMeasuredWidth = childSize.measuredWidth;
    const childMeasuredHeight = childSize.measuredHeight;

    const columnSpanEnd = measureSpec.getColumnIndex() + measureSpec.getColumnSpan();
    const rowSpanEnd = measureSpec.getRowIndex() + measureSpec.getRowSpan();

    if (measureSpec.autoColumnsCount > 0) {
      let remainingSpace =
        childMeasuredWidth - (measureSpec.getColumnSpan() - 1) * this.colGap;
      for (let i = measureSpec.getColumnIndex(); i < columnSpanEnd; i++) {
        remainingSpace -= this.columns[i]!.length;
      }
      if (remainingSpace > 0) {
        const growSize = remainingSpace / measureSpec.autoColumnsCount;
        for (let i = measureSpec.getColumnIndex(); i < columnSpanEnd; i++) {
          const columnGroup = this.columns[i]!;
          if (columnGroup.getIsAuto()) {
            columnGroup.length += growSize;
          }
        }
      }
    }

    if (!isFakeMeasure && measureSpec.autoRowsCount > 0) {
      let remainingSpace =
        childMeasuredHeight - (measureSpec.getRowSpan() - 1) * this.rowGap;
      for (let i = measureSpec.getRowIndex(); i < rowSpanEnd; i++) {
        remainingSpace -= this.rows[i]!.length;
      }
      if (remainingSpace > 0) {
        const growSize = remainingSpace / measureSpec.autoRowsCount;
        for (let i = measureSpec.getRowIndex(); i < rowSpanEnd; i++) {
          const rowGroup = this.rows[i]!;
          if (rowGroup.getIsAuto()) {
            rowGroup.length += growSize;
          }
        }
      }
    }

    this.itemMeasured(measureSpec, isFakeMeasure);
  }

  private measureChildFixedColumns(measureSpec: GridMeasureSpecs): void {
    const columnIndex = measureSpec.getColumnIndex();
    const columnSpanEnd = columnIndex + measureSpec.getColumnSpan();
    const rowIndex = measureSpec.getRowIndex();
    const rowSpanEnd = rowIndex + measureSpec.getRowSpan();

    let measureWidth = (measureSpec.getColumnSpan() - 1) * this.colGap;
    for (let i = columnIndex; i < columnSpanEnd; i++) {
      measureWidth += this.columns[i]!.length;
    }

    const widthMeasureSpec = makeMeasureSpec(
      measureWidth,
      this.stretchedHorizontally ? MEASURE_EXACTLY : MEASURE_AT_MOST,
    );
    const heightMeasureSpec =
      measureSpec.autoRowsCount > 0
        ? this.infinity
        : makeMeasureSpec(measureSpec.pixelHeight, MEASURE_EXACTLY);

    const childSize = View.measureChild(
      this.grid,
      measureSpec.child,
      widthMeasureSpec,
      heightMeasureSpec,
    );
    const childMeasuredWidth = childSize.measuredWidth;
    const childMeasuredHeight = childSize.measuredHeight;

    this.updateMinColumnStarValueIfNeeded(measureSpec, childMeasuredWidth);

    if (measureSpec.autoRowsCount > 0) {
      let remainingSpace =
        childMeasuredHeight - (measureSpec.getRowSpan() - 1) * this.rowGap;
      for (let i = rowIndex; i < rowSpanEnd; i++) {
        remainingSpace -= this.rows[i]!.length;
      }
      if (remainingSpace > 0) {
        const growSize = remainingSpace / measureSpec.autoRowsCount;
        for (let i = rowIndex; i < rowSpanEnd; i++) {
          const rowGroup = this.rows[i]!;
          if (rowGroup.getIsAuto()) {
            rowGroup.length += growSize;
          }
        }
      }
    }

    this.itemMeasured(measureSpec, false);
  }

  private measureChildFixedRows(measureSpec: GridMeasureSpecs): void {
    const columnIndex = measureSpec.getColumnIndex();
    const columnSpanEnd = columnIndex + measureSpec.getColumnSpan();
    const rowIndex = measureSpec.getRowIndex();
    const rowSpanEnd = rowIndex + measureSpec.getRowSpan();

    let measureHeight = (measureSpec.getRowSpan() - 1) * this.rowGap;
    for (let i = rowIndex; i < rowSpanEnd; i++) {
      measureHeight += this.rows[i]!.length;
    }

    const widthMeasureSpec =
      measureSpec.autoColumnsCount > 0
        ? this.infinity
        : makeMeasureSpec(measureSpec.pixelWidth, MEASURE_EXACTLY);
    const heightMeasureSpec = makeMeasureSpec(
      measureHeight,
      this.stretchedVertically ? MEASURE_EXACTLY : MEASURE_AT_MOST,
    );

    const childSize = View.measureChild(
      this.grid,
      measureSpec.child,
      widthMeasureSpec,
      heightMeasureSpec,
    );
    const childMeasuredWidth = childSize.measuredWidth;
    const childMeasuredHeight = childSize.measuredHeight;

    if (measureSpec.autoColumnsCount > 0) {
      let remainingSpace =
        childMeasuredWidth - (measureSpec.getColumnSpan() - 1) * this.colGap;
      for (let i = columnIndex; i < columnSpanEnd; i++) {
        remainingSpace -= this.columns[i]!.length;
      }
      if (remainingSpace > 0) {
        const growSize = remainingSpace / measureSpec.autoColumnsCount;
        for (let i = columnIndex; i < columnSpanEnd; i++) {
          const columnGroup = this.columns[i]!;
          if (columnGroup.getIsAuto()) {
            columnGroup.length += growSize;
          }
        }
      }
    }

    this.updateMinRowStarValueIfNeeded(measureSpec, childMeasuredHeight);
    this.itemMeasured(measureSpec, false);
  }

  private measureChildFixedColumnsAndRows(measureSpec: GridMeasureSpecs): void {
    const columnIndex = measureSpec.getColumnIndex();
    const columnSpanEnd = columnIndex + measureSpec.getColumnSpan();
    const rowIndex = measureSpec.getRowIndex();
    const rowSpanEnd = rowIndex + measureSpec.getRowSpan();

    let measureWidth = (measureSpec.getColumnSpan() - 1) * this.colGap;
    for (let i = columnIndex; i < columnSpanEnd; i++) {
      measureWidth += this.columns[i]!.length;
    }

    let measureHeight = (measureSpec.getRowSpan() - 1) * this.rowGap;
    for (let i = rowIndex; i < rowSpanEnd; i++) {
      measureHeight += this.rows[i]!.length;
    }

    const widthMeasureSpec = makeMeasureSpec(
      measureWidth,
      measureSpec.starColumnsCount > 0 && !this.stretchedHorizontally
        ? MEASURE_AT_MOST
        : MEASURE_EXACTLY,
    );
    const heightMeasureSpec = makeMeasureSpec(
      measureHeight,
      measureSpec.starRowsCount > 0 && !this.stretchedVertically
        ? MEASURE_AT_MOST
        : MEASURE_EXACTLY,
    );

    const childSize = View.measureChild(
      this.grid,
      measureSpec.child,
      widthMeasureSpec,
      heightMeasureSpec,
    );

    this.updateMinColumnStarValueIfNeeded(measureSpec, childSize.measuredWidth);
    this.updateMinRowStarValueIfNeeded(measureSpec, childSize.measuredHeight);
    this.itemMeasured(measureSpec, false);
  }

  private updateMinRowStarValueIfNeeded(
    measureSpec: GridMeasureSpecs,
    childMeasuredHeight: number,
  ): void {
    if (!this.stretchedVertically && measureSpec.starRowsCount > 0) {
      let remainingSpace =
        childMeasuredHeight - (measureSpec.getRowSpan() - 1) * this.rowGap;
      const rowIndex = measureSpec.getRowIndex();
      const rowSpanEnd = rowIndex + measureSpec.getRowSpan();
      for (let i = rowIndex; i < rowSpanEnd; i++) {
        const rowGroup = this.rows[i]!;
        if (!rowGroup.getIsStar()) {
          remainingSpace -= rowGroup.length;
        }
      }
      if (remainingSpace > 0) {
        this.minRowStarValue = Math.max(
          remainingSpace / measureSpec.starRowsCount,
          this.minRowStarValue,
        );
      }
    }
  }

  private updateMinColumnStarValueIfNeeded(
    measureSpec: GridMeasureSpecs,
    childMeasuredWidth: number,
  ): void {
    if (!this.stretchedHorizontally && measureSpec.starColumnsCount > 0) {
      let remainingSpace =
        childMeasuredWidth - (measureSpec.getColumnSpan() - 1) * this.colGap;
      const columnIndex = measureSpec.getColumnIndex();
      const columnSpanEnd = columnIndex + measureSpec.getColumnSpan();
      for (let i = columnIndex; i < columnSpanEnd; i++) {
        const columnGroup = this.columns[i]!;
        if (!columnGroup.getIsStar()) {
          remainingSpace -= columnGroup.length;
        }
      }
      if (remainingSpace > 0) {
        this.minColumnStarValue = Math.max(
          remainingSpace / measureSpec.starColumnsCount,
          this.minColumnStarValue,
        );
      }
    }
  }
}

/* ============================================================================
 * GridLayout
 * ============================================================================ */

export class GridLayout extends LayoutBase {
  declare rows: string;
  declare columns: string;

  protected _rows: ItemSpec[] = [];
  protected _cols: ItemSpec[] = [];

  private readonly _helper: GridMeasureHelper;
  private readonly _columnOffsets: number[] = [];
  private readonly _rowOffsets: number[] = [];
  private readonly _specMap = new Map<View, GridMeasureSpecs>();
  private _suppressSpecSync = false;

  constructor() {
    super();
    this._helper = new GridMeasureHelper(this);
  }

  static getRow(view: View): number {
    return validateViewArg(view).row;
  }

  static setRow(view: View, value: number): void {
    validateViewArg(view).row = value;
  }

  static getColumn(view: View): number {
    return validateViewArg(view).col;
  }

  static setColumn(view: View, value: number): void {
    validateViewArg(view).col = value;
  }

  static getRowSpan(view: View): number {
    return validateViewArg(view).rowSpan;
  }

  static setRowSpan(view: View, value: number): void {
    validateViewArg(view).rowSpan = value;
  }

  static getColumnSpan(view: View): number {
    return validateViewArg(view).colSpan;
  }

  static setColumnSpan(view: View, value: number): void {
    validateViewArg(view).colSpan = value;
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
    if (this._suppressSpecSync) return;
    if (this._sabNodeId !== 0 && this._sabSession !== null && !this._sabHosted) {
      if (this._rows.length > 0) {
        this._sabSession.setWidgetStr(
          this._sabNodeId,
          StandardSabOpcode.GRID_LAYOUT,
          StandardWidgetProp.GRID_ROWS_SPEC,
          this._rows.map((s) => s.toSpecString()).join(','),
        );
      }
      if (this._cols.length > 0) {
        this._sabSession.setWidgetStr(
          this._sabNodeId,
          StandardSabOpcode.GRID_LAYOUT,
          StandardWidgetProp.GRID_COLS_SPEC,
          this._cols.map((s) => s.toSpecString()).join(','),
        );
      }
      return;
    }
    const native = this._nativeView as
      | {
          setSpecs?: (rows: string | null, cols: string | null) => void;
          setRows?: (s: string) => void;
          setColumns?: (s: string) => void;
        }
      | undefined;
    if (!native) return;
    if (isWindowsWinUIRuntime()) {
      syncWinUIGridSpecs(native, this._rows, this._cols);
      return;
    }
    const rowsSpec = this._rows.length > 0 ? this._rows.map((s) => s.toSpecString()).join(',') : null;
    const colsSpec = this._cols.length > 0 ? this._cols.map((s) => s.toSpecString()).join(',') : null;
    if (typeof native.setSpecs === 'function') {
      if (rowsSpec !== null || colsSpec !== null) {
        native.setSpecs(rowsSpec, colsSpec);
      }
      return;
    }
    if (typeof native.setRows === 'function' && rowsSpec !== null) {
      native.setRows(rowsSpec);
    }
    if (typeof native.setColumns === 'function' && colsSpec !== null) {
      native.setColumns(colsSpec);
    }
  }

  protected override _syncSabOwnProps(session: StandardSabSession, nodeId: number): void {
    super._syncSabOwnProps(session, nodeId);
    if (this._sabHosted) return;
    if (!rowsProperty.isSet(this) && this._rows.length > 0) {
      session.setWidgetStr(
        nodeId,
        StandardSabOpcode.GRID_LAYOUT,
        StandardWidgetProp.GRID_ROWS_SPEC,
        this._rows.map((s) => s.toSpecString()).join(','),
      );
    }
    if (!columnsProperty.isSet(this) && this._cols.length > 0) {
      session.setWidgetStr(
        nodeId,
        StandardSabOpcode.GRID_LAYOUT,
        StandardWidgetProp.GRID_COLS_SPEC,
        this._cols.map((s) => s.toSpecString()).join(','),
      );
    }
  }

  private _syncChildAndroidCell(child: ViewBase, onlyIfNonDefault = false): void {
    if (!(child instanceof View)) return;
    if (child._sabNodeId !== 0 && child._sabSession !== null) {
      const r = child.row;
      const c = child.col;
      const rs = child.rowSpan;
      const cs = child.colSpan;
      if (!onlyIfNonDefault || r !== 0 || c !== 0 || rs !== 1 || cs !== 1) {
        child._sabSession.setGridCell(
          child._sabNodeId,
          child._standardSabOpcode || StandardSabOpcode.CONTENT_VIEW,
          r,
          c,
          rs,
          cs,
        );
      }
      return;
    }
    const native = this._nativeView as
      | { setChildCell?: (c: unknown, r: number, col: number, rs: number, cs: number) => void }
      | undefined;
    if (isWindowsWinUIRuntime() && child._nativeView !== undefined) {
      syncWinUIGridChildCell(
        child._nativeView,
        child.row,
        child.col,
        child.rowSpan,
        child.colSpan,
      );
      return;
    }
    if (
      native &&
      typeof native.setChildCell === 'function' &&
      child._nativeView !== undefined
    ) {
      native.setChildCell(
        child._nativeView,
        child.row,
        child.col,
        child.rowSpan,
        child.colSpan,
      );
    }
  }

  override initNativeView(): void {
    super.initNativeView();
    if (this._sabNodeId !== 0 && !this._sabHosted) {
      return;
    }
    this._syncAndroidSpecs();
  }

  [rowsProperty.setNative](value: string): void {
    if (this._sabNodeId !== 0 && this._sabSession !== null && !this._sabHosted) {
      this._sabSession.setWidgetStr(
        this._sabNodeId,
        StandardSabOpcode.GRID_LAYOUT,
        StandardWidgetProp.GRID_ROWS_SPEC,
        value ?? '',
      );
      return;
    }
    const native = this._nativeView as { setRows?: (s: string) => void } | undefined;
    if (isWindowsWinUIRuntime() && native) {
      syncWinUIGridSpecs(native, this._rows, this._cols);
      return;
    }
    native?.setRows?.(value ?? '');
  }

  [columnsProperty.setNative](value: string): void {
    if (this._sabNodeId !== 0 && this._sabSession !== null && !this._sabHosted) {
      this._sabSession.setWidgetStr(
        this._sabNodeId,
        StandardSabOpcode.GRID_LAYOUT,
        StandardWidgetProp.GRID_COLS_SPEC,
        value ?? '',
      );
      return;
    }
    const native = this._nativeView as { setColumns?: (s: string) => void } | undefined;
    if (isWindowsWinUIRuntime() && native) {
      syncWinUIGridSpecs(native, this._rows, this._cols);
      return;
    }
    native?.setColumns?.(value ?? '');
  }

  protected override _syncChildNativeLayoutParams(child: ViewBase): void {
    super._syncChildNativeLayoutParams(child);
    this._syncChildAndroidCell(child, true);
  }

  override _onChildLayoutPropChanged(child: ViewBase): void {
    this._syncChildAndroidCell(child, false);
    this.requestLayout();
  }

  override removeChild(child: ViewBase): void {
    if (child instanceof View) {
      this._specMap.delete(child);
    }
    super.removeChild(child);
  }

  _setRowsFromString(spec: string): void {
    this._suppressSpecSync = true;
    try {
      this.removeRows();
      const specs = parseItemSpecs(spec);
      if (specs.length > 0) {
        this.addRows(specs);
      }
    } finally {
      this._suppressSpecSync = false;
    }
  }

  _setColumnsFromString(spec: string): void {
    this._suppressSpecSync = true;
    try {
      this.removeColumns();
      const specs = parseItemSpecs(spec);
      if (specs.length > 0) {
        this.addColumns(specs);
      }
    } finally {
      this._suppressSpecSync = false;
    }
  }

  _onRowAdded(itemSpec: ItemSpec): void {
    itemSpec.index = this._rows.length - 1;
    this._helper.rows.push(new GridItemGroup(itemSpec));
  }

  _onColumnAdded(itemSpec: ItemSpec): void {
    itemSpec.index = this._cols.length - 1;
    this._helper.columns.push(new GridItemGroup(itemSpec));
  }

  _onRowRemoved(_itemSpec: ItemSpec, index: number): void {
    if (index >= 0 && index < this._helper.rows.length) {
      this._helper.rows[index]!.children.length = 0;
      this._helper.rows.splice(index, 1);
    }
  }

  _onColumnRemoved(_itemSpec: ItemSpec, index: number): void {
    if (index >= 0 && index < this._helper.columns.length) {
      this._helper.columns[index]!.children.length = 0;
      this._helper.columns.splice(index, 1);
    }
  }

  private _addRowInternal(itemSpec: ItemSpec): void {
    validateItemSpec(itemSpec);
    itemSpec.owner = this;
    this._rows.push(itemSpec);
  }

  private _addColumnInternal(itemSpec: ItemSpec): void {
    validateItemSpec(itemSpec);
    itemSpec.owner = this;
    this._cols.push(itemSpec);
  }

  addRow(itemSpec: ItemSpec): void {
    this._addRowInternal(itemSpec);
    this._onRowAdded(itemSpec);
    this._syncAndroidSpecs();
    this.requestLayout();
  }

  addRows(itemSpecs: ItemSpec[]): void {
    for (let i = 0; i < itemSpecs.length; i++) {
      const itemSpec = itemSpecs[i]!;
      this._addRowInternal(itemSpec);
      this._onRowAdded(itemSpec);
    }
    this._syncAndroidSpecs();
    this.requestLayout();
  }

  addColumn(itemSpec: ItemSpec): void {
    this._addColumnInternal(itemSpec);
    this._onColumnAdded(itemSpec);
    this._syncAndroidSpecs();
    this.requestLayout();
  }

  addColumns(itemSpecs: ItemSpec[]): void {
    for (let i = 0; i < itemSpecs.length; i++) {
      const itemSpec = itemSpecs[i]!;
      this._addColumnInternal(itemSpec);
      this._onColumnAdded(itemSpec);
    }
    this._syncAndroidSpecs();
    this.requestLayout();
  }

  addChildAtCell(
    view: View,
    row: number,
    column: number,
    rowSpan?: number,
    columnSpan?: number,
  ): void {
    this.addChild(view);
    GridLayout.setRow(view, row);
    GridLayout.setColumn(view, column);
    if (rowSpan) {
      GridLayout.setRowSpan(view, rowSpan);
    }
    if (columnSpan) {
      GridLayout.setColumnSpan(view, columnSpan);
    }
  }

  removeRow(itemSpec: ItemSpec): void {
    if (!itemSpec) {
      throw new Error('Value is null.');
    }
    const index = this._rows.indexOf(itemSpec);
    if (itemSpec.owner !== this || index < 0) {
      throw new Error('Row is not child of this GridLayout');
    }
    itemSpec.index = -1;
    itemSpec.owner = undefined;
    this._rows.splice(index, 1);
    this._onRowRemoved(itemSpec, index);
    this._syncAndroidSpecs();
    this.requestLayout();
  }

  removeColumn(itemSpec: ItemSpec): void {
    if (!itemSpec) {
      throw new Error('Value is null.');
    }
    const index = this._cols.indexOf(itemSpec);
    if (itemSpec.owner !== this || index < 0) {
      throw new Error('Column is not child of this GridLayout');
    }
    itemSpec.index = -1;
    itemSpec.owner = undefined;
    this._cols.splice(index, 1);
    this._onColumnRemoved(itemSpec, index);
    this._syncAndroidSpecs();
    this.requestLayout();
  }

  removeRows(): void {
    for (let i = this._rows.length - 1; i >= 0; i--) {
      const rowSpec = this._rows[i]!;
      this._onRowRemoved(rowSpec, i);
      rowSpec.index = -1;
      rowSpec.owner = undefined;
    }
    this._rows.length = 0;
    this._syncAndroidSpecs();
    this.requestLayout();
  }

  removeColumns(): void {
    for (let i = this._cols.length - 1; i >= 0; i--) {
      const colSpec = this._cols[i]!;
      this._onColumnRemoved(colSpec, i);
      colSpec.index = -1;
      colSpec.owner = undefined;
    }
    this._cols.length = 0;
    this._syncAndroidSpecs();
    this.requestLayout();
  }

  getRows(): ItemSpec[] {
    return this._rows.slice();
  }

  getColumns(): ItemSpec[] {
    return this._cols.slice();
  }

  protected get columnsInternal(): ItemSpec[] {
    return this._cols;
  }

  protected get rowsInternal(): ItemSpec[] {
    return this._rows;
  }

  private _getColumnIndex(view: View): number {
    return Math.max(0, Math.min(GridLayout.getColumn(view), this._cols.length - 1));
  }

  private _getRowIndex(view: View): number {
    return Math.max(0, Math.min(GridLayout.getRow(view), this._rows.length - 1));
  }

  private _getColumnSpan(view: View, columnIndex: number): number {
    return Math.max(1, Math.min(GridLayout.getColumnSpan(view), this._cols.length - columnIndex));
  }

  private _getRowSpan(view: View, rowIndex: number): number {
    return Math.max(1, Math.min(GridLayout.getRowSpan(view), this._rows.length - rowIndex));
  }

  private _getColumnSpec(view: View): ItemSpec {
    return this._cols[this._getColumnIndex(view)] || this._helper.singleColumn;
  }

  private _getRowSpec(view: View): ItemSpec {
    return this._rows[this._getRowIndex(view)] || this._helper.singleRow;
  }

  private _updateMeasureSpecs(child: View, measureSpec: GridMeasureSpecs): void {
    const column = this._getColumnSpec(child);
    const columnIndex = this._getColumnIndex(child);
    const columnSpan = this._getColumnSpan(child, columnIndex);

    const row = this._getRowSpec(child);
    const rowIndex = this._getRowIndex(child);
    const rowSpan = this._getRowSpan(child, rowIndex);

    measureSpec.setColumn(column);
    measureSpec.setColumnIndex(columnIndex);
    measureSpec.setColumnSpan(columnSpan);

    measureSpec.setRow(row);
    measureSpec.setRowIndex(rowIndex);
    measureSpec.setRowSpan(rowSpan);

    measureSpec.autoColumnsCount = 0;
    measureSpec.autoRowsCount = 0;
    measureSpec.measured = false;
    measureSpec.pixelHeight = 0;
    measureSpec.pixelWidth = 0;
    measureSpec.starColumnsCount = 0;
    measureSpec.starRowsCount = 0;
  }

  override onMeasure(widthMeasureSpec: number, heightMeasureSpec: number): void {
    const width = getMeasureSpecSize(widthMeasureSpec);
    const widthMode = getMeasureSpecMode(widthMeasureSpec);
    const height = getMeasureSpecSize(heightMeasureSpec);
    const heightMode = getMeasureSpecMode(heightMeasureSpec);

    const padX =
      this.effectivePaddingLeft +
      this.effectivePaddingRight +
      this.effectiveBorderLeftWidth +
      this.effectiveBorderRightWidth;
    const padY =
      this.effectivePaddingTop +
      this.effectivePaddingBottom +
      this.effectiveBorderTopWidth +
      this.effectiveBorderBottomWidth;

    const infinityWidth = widthMode === MEASURE_UNSPECIFIED;
    const infinityHeight = heightMode === MEASURE_UNSPECIFIED;

    this._helper.width = Math.max(0, width - padX);
    this._helper.height = Math.max(0, height - padY);
    this._helper.rowGap = this.rowGap || this.gap || 0;
    this._helper.colGap = this.columnGap || this.gap || 0;

    this._helper.stretchedHorizontally =
      widthMode === MEASURE_EXACTLY || (this.horizontalAlignment === 'stretch' && !infinityWidth);
    this._helper.stretchedVertically =
      heightMode === MEASURE_EXACTLY || (this.verticalAlignment === 'stretch' && !infinityHeight);

    this._helper.setInfinityWidth(infinityWidth);
    this._helper.setInfinityHeight(infinityHeight);

    this._helper.clearMeasureSpecs();
    this._helper.init();

    for (let i = 0; i < this._children.length; i++) {
      const child = this._children[i];
      if (!(child instanceof View)) continue;
      if (isViewCollapsed(child)) {
        child._zeroSubtreeRects();
        continue;
      }
      let ms = this._specMap.get(child);
      if (!ms) {
        ms = new GridMeasureSpecs(child);
        this._specMap.set(child, ms);
      }
      this._updateMeasureSpecs(child, ms);
      this._helper.addMeasureSpec(ms);
    }

    this._helper.measure();

    let measureWidth = this._helper.measuredWidth + padX;
    let measureHeight = this._helper.measuredHeight + padY;

    measureWidth = Math.max(measureWidth, this.effectiveMinWidth);
    measureHeight = Math.max(measureHeight, this.effectiveMinHeight);
    measureWidth = Math.min(measureWidth, this.effectiveMaxWidth);
    measureHeight = Math.min(measureHeight, this.effectiveMaxHeight);

    const widthSizeAndState = View.resolveSizeAndState(measureWidth, width, widthMode, 0);
    const heightSizeAndState = View.resolveSizeAndState(measureHeight, height, heightMode, 0);
    this.setMeasuredDimension(widthSizeAndState, heightSizeAndState);
  }

  override onLayout(_left: number, _top: number, _right: number, _bottom: number): void {
    const insets = this.getSafeAreaInsets();
    const padL = this.effectiveBorderLeftWidth + this.effectivePaddingLeft + insets.left;
    const padT = this.effectiveBorderTopWidth + this.effectivePaddingTop + insets.top;

    const colGap = this._helper.colGap;
    const rowGap = this._helper.rowGap;

    this._columnOffsets.length = 0;
    this._rowOffsets.length = 0;
    this._columnOffsets.push(padL);
    this._rowOffsets.push(padT);

    let offset = padL;
    let roundedOffset = padL;
    for (let i = 0; i < this._helper.columns.length; i++) {
      const columnGroup = this._helper.columns[i]!;
      offset += columnGroup.length;
      const actualLength = offset - roundedOffset;
      const roundedLength = Math.round(actualLength);
      columnGroup.rowOrColumn._actualLength = roundedLength;
      roundedOffset += roundedLength;
      this._columnOffsets.push(roundedOffset);
      if (colGap > 0 && i < this._helper.columns.length - 1) {
        offset += colGap;
        roundedOffset += colGap;
      }
    }

    offset = padT;
    roundedOffset = padT;
    for (let i = 0; i < this._helper.rows.length; i++) {
      const rowGroup = this._helper.rows[i]!;
      offset += rowGroup.length;
      const actualLength = offset - roundedOffset;
      const roundedLength = Math.round(actualLength);
      rowGroup.rowOrColumn._actualLength = roundedLength;
      roundedOffset += roundedLength;
      this._rowOffsets.push(roundedOffset);
      if (rowGap > 0 && i < this._helper.rows.length - 1) {
        offset += rowGap;
        roundedOffset += rowGap;
      }
    }

    // Recompute exact track start/end tables when gap > 0
    for (let i = 0; i < this._helper.columns.length; i++) {
      const columnGroup = this._helper.columns[i]!;
      for (let j = 0; j < columnGroup.children.length; j++) {
        const ms = columnGroup.children[j]!;
        const cIdx = ms.getColumnIndex();
        const cEnd = cIdx + ms.getColumnSpan();
        const rIdx = ms.getRowIndex();
        const rEnd = rIdx + ms.getRowSpan();

        const childLeft = this._columnOffsets[cIdx]! + (colGap > 0 && cIdx > 0 ? colGap : 0);
        const childRight = this._columnOffsets[cEnd]!;
        const childTop = this._rowOffsets[rIdx]! + (rowGap > 0 && rIdx > 0 ? rowGap : 0);
        const childBottom = this._rowOffsets[rEnd]!;

        View.layoutChild(this, ms.child, childLeft, childTop, childRight, childBottom);
      }
    }
  }
}

rowsProperty.register(GridLayout);
columnsProperty.register(GridLayout);
(GridLayout.prototype as unknown as Record<string, unknown>)['_standardSabOpcode'] =
  StandardSabOpcode.GRID_LAYOUT;
markSabBuiltin(GridLayout.prototype.createNativeView);
markSabBuiltin(GridLayout.prototype.initNativeView);
