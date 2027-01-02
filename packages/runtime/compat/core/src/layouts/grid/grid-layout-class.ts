/**
 * `@nativescript/core`-compatible `GridLayout`.
 * Backed by `org.nativescript.experiment.NsGridLayout` on Android and pure-TS
 * MeasureSpec grid solver headlessly.
 */

import { Property } from '../../properties.js';
import {
  MEASURE_EXACTLY,
  MEASURE_UNSPECIFIED,
  View,
  getMeasureSpecMode,
  getMeasureSpecSize,
  type ViewBase,
} from '../../view.js';
import {
  StandardSabOpcode,
  StandardWidgetProp,
  markSabBuiltin,
  type StandardSabSession,
} from '../../sab-android.js';
import { LayoutBase } from '../layout-base.js';
import { isViewCollapsed } from '../layout-utils.js';
import {
  ItemSpec,
  parseItemSpecs,
  validateItemSpec,
  validateViewArg,
} from './item-spec.js';
import { GridItemGroup, GridMeasureHelper, GridMeasureSpecs } from './measure-helper.js';
import {
  createAndroidGridNativeView,
  setNativeGridColumns,
  setNativeGridRows,
  syncAndroidGridChildCell,
  syncAndroidGridSpecs,
} from './native-sync.js';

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
      const nativeView = createAndroidGridNativeView(this._context);
      if (nativeView !== undefined) {
        return nativeView;
      }
    }
    return super.createNativeView();
  }

  private _syncAndroidSpecs(): void {
    if (this._suppressSpecSync) return;
    syncAndroidGridSpecs(this, this._rows, this._cols);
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

  override initNativeView(): void {
    super.initNativeView();
    if (this._sabNodeId !== 0 && !this._sabHosted) {
      return;
    }
    this._syncAndroidSpecs();
  }

  [rowsProperty.setNative](value: string): void {
    setNativeGridRows(this, value, this._rows, this._cols);
  }

  [columnsProperty.setNative](value: string): void {
    setNativeGridColumns(this, value, this._rows, this._cols);
  }

  protected override _syncChildNativeLayoutParams(child: ViewBase): void {
    super._syncChildNativeLayoutParams(child);
    syncAndroidGridChildCell(this, child, true);
  }

  override _onChildLayoutPropChanged(child: ViewBase): void {
    syncAndroidGridChildCell(this, child, false);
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
GridLayout.prototype._standardSabOpcode = StandardSabOpcode.GRID_LAYOUT;
markSabBuiltin(GridLayout.prototype.createNativeView);
markSabBuiltin(GridLayout.prototype.initNativeView);
