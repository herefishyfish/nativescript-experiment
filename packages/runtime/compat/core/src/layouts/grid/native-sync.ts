import { View, type ViewBase } from '../../view.js';
import {
  StandardSabOpcode,
  StandardWidgetProp,
  type StandardSabSession,
} from '../../sab-android.js';
import { getAndroidExperimentNamespace } from '../android-legacy.js';
import {
  isWindowsWinUIRuntime,
  syncWinUIGridChildCell,
  syncWinUIGridSpecs,
} from '../../windows-winui.js';
import type { ItemSpec } from './item-spec.js';

export interface AndroidGridNativeView {
  setSpecs?: (rows: string | null, cols: string | null) => void;
  setRows?: (s: string) => void;
  setColumns?: (s: string) => void;
  setChildCell?: (c: unknown, r: number, col: number, rs: number, cs: number) => void;
}

export interface GridNativeTarget {
  readonly _nativeView: unknown;
  readonly _sabNodeId: number;
  readonly _sabSession: StandardSabSession | null;
  readonly _sabHosted: boolean;
}

export function createAndroidGridNativeView(context: unknown): unknown {
  const Ctor = getAndroidExperimentNamespace()?.NsGridLayout;
  if (typeof Ctor === 'function') {
    return new Ctor(context);
  }
  return undefined;
}

export function syncAndroidGridSpecs(
  target: GridNativeTarget,
  rows: readonly ItemSpec[],
  cols: readonly ItemSpec[],
): void {
  if (target._sabNodeId !== 0 && target._sabSession !== null && !target._sabHosted) {
    if (rows.length > 0) {
      target._sabSession.setWidgetStr(
        target._sabNodeId,
        StandardSabOpcode.GRID_LAYOUT,
        StandardWidgetProp.GRID_ROWS_SPEC,
        rows.map((s) => s.toSpecString()).join(','),
      );
    }
    if (cols.length > 0) {
      target._sabSession.setWidgetStr(
        target._sabNodeId,
        StandardSabOpcode.GRID_LAYOUT,
        StandardWidgetProp.GRID_COLS_SPEC,
        cols.map((s) => s.toSpecString()).join(','),
      );
    }
    return;
  }

  const native = target._nativeView as AndroidGridNativeView | undefined;
  if (!native) return;
  if (isWindowsWinUIRuntime()) {
    syncWinUIGridSpecs(native, rows as ItemSpec[], cols as ItemSpec[]);
    return;
  }

  const rowsSpec = rows.length > 0 ? rows.map((s) => s.toSpecString()).join(',') : null;
  const colsSpec = cols.length > 0 ? cols.map((s) => s.toSpecString()).join(',') : null;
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

export function syncAndroidGridChildCell(
  target: GridNativeTarget,
  child: ViewBase,
  onlyIfNonDefault = false,
): void {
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
  const native = target._nativeView as AndroidGridNativeView | undefined;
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

export function setNativeGridRows(
  target: GridNativeTarget,
  value: string,
  rows: readonly ItemSpec[],
  cols: readonly ItemSpec[],
): void {
  if (target._sabNodeId !== 0 && target._sabSession !== null && !target._sabHosted) {
    target._sabSession.setWidgetStr(
      target._sabNodeId,
      StandardSabOpcode.GRID_LAYOUT,
      StandardWidgetProp.GRID_ROWS_SPEC,
      value ?? '',
    );
    return;
  }
  const native = target._nativeView as AndroidGridNativeView | undefined;
  if (isWindowsWinUIRuntime() && native) {
    syncWinUIGridSpecs(native, rows as ItemSpec[], cols as ItemSpec[]);
    return;
  }
  native?.setRows?.(value ?? '');
}

export function setNativeGridColumns(
  target: GridNativeTarget,
  value: string,
  rows: readonly ItemSpec[],
  cols: readonly ItemSpec[],
): void {
  if (target._sabNodeId !== 0 && target._sabSession !== null && !target._sabHosted) {
    target._sabSession.setWidgetStr(
      target._sabNodeId,
      StandardSabOpcode.GRID_LAYOUT,
      StandardWidgetProp.GRID_COLS_SPEC,
      value ?? '',
    );
    return;
  }
  const native = target._nativeView as AndroidGridNativeView | undefined;
  if (isWindowsWinUIRuntime() && native) {
    syncWinUIGridSpecs(native, rows as ItemSpec[], cols as ItemSpec[]);
    return;
  }
  native?.setColumns?.(value ?? '');
}
