import {
  MEASURE_AT_MOST,
  MEASURE_EXACTLY,
  MEASURE_UNSPECIFIED,
  View,
  makeMeasureSpec,
} from '../../view.js';
import { ItemSpec } from './item-spec.js';
import type { GridLayout } from './grid-layout-class.js';

export class GridMeasureSpecs {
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

export class GridItemGroup {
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

function distributeAutoTrackSpace(
  tracks: readonly GridItemGroup[],
  start: number,
  span: number,
  autoCount: number,
  gap: number,
  childMeasured: number,
): void {
  const end = start + span;
  let remainingSpace = childMeasured - (span - 1) * gap;
  for (let i = start; i < end; i++) {
    remainingSpace -= tracks[i]!.length;
  }
  if (remainingSpace > 0) {
    const growSize = remainingSpace / autoCount;
    for (let i = start; i < end; i++) {
      const group = tracks[i]!;
      if (group.getIsAuto()) {
        group.length += growSize;
      }
    }
  }
}

function sumSpanTrackLength(
  tracks: readonly GridItemGroup[],
  start: number,
  span: number,
  gap: number,
): number {
  let total = (span - 1) * gap;
  const end = start + span;
  for (let i = start; i < end; i++) {
    total += tracks[i]!.length;
  }
  return total;
}

export class GridMeasureHelper {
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

    if (measureSpec.autoColumnsCount > 0) {
      distributeAutoTrackSpace(
        this.columns,
        measureSpec.getColumnIndex(),
        measureSpec.getColumnSpan(),
        measureSpec.autoColumnsCount,
        this.colGap,
        childSize.measuredWidth,
      );
    }

    if (!isFakeMeasure && measureSpec.autoRowsCount > 0) {
      distributeAutoTrackSpace(
        this.rows,
        measureSpec.getRowIndex(),
        measureSpec.getRowSpan(),
        measureSpec.autoRowsCount,
        this.rowGap,
        childSize.measuredHeight,
      );
    }

    this.itemMeasured(measureSpec, isFakeMeasure);
  }

  private measureChildFixedColumns(measureSpec: GridMeasureSpecs): void {
    const measureWidth = sumSpanTrackLength(
      this.columns,
      measureSpec.getColumnIndex(),
      measureSpec.getColumnSpan(),
      this.colGap,
    );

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

    this.updateMinColumnStarValueIfNeeded(measureSpec, childSize.measuredWidth);

    if (measureSpec.autoRowsCount > 0) {
      distributeAutoTrackSpace(
        this.rows,
        measureSpec.getRowIndex(),
        measureSpec.getRowSpan(),
        measureSpec.autoRowsCount,
        this.rowGap,
        childSize.measuredHeight,
      );
    }

    this.itemMeasured(measureSpec, false);
  }

  private measureChildFixedRows(measureSpec: GridMeasureSpecs): void {
    const measureHeight = sumSpanTrackLength(
      this.rows,
      measureSpec.getRowIndex(),
      measureSpec.getRowSpan(),
      this.rowGap,
    );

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

    if (measureSpec.autoColumnsCount > 0) {
      distributeAutoTrackSpace(
        this.columns,
        measureSpec.getColumnIndex(),
        measureSpec.getColumnSpan(),
        measureSpec.autoColumnsCount,
        this.colGap,
        childSize.measuredWidth,
      );
    }

    this.updateMinRowStarValueIfNeeded(measureSpec, childSize.measuredHeight);
    this.itemMeasured(measureSpec, false);
  }

  private measureChildFixedColumnsAndRows(measureSpec: GridMeasureSpecs): void {
    const measureWidth = sumSpanTrackLength(
      this.columns,
      measureSpec.getColumnIndex(),
      measureSpec.getColumnSpan(),
      this.colGap,
    );
    const measureHeight = sumSpanTrackLength(
      this.rows,
      measureSpec.getRowIndex(),
      measureSpec.getRowSpan(),
      this.rowGap,
    );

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
