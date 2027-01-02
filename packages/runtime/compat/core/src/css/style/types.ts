/**
 * Shared types for `Style` and its modular property installers.
 */

import type { LengthType, PercentLengthType } from '../../core-types.js';
import type { ViewBase } from '../../view.js';
import type { LinearGradient } from '../linear-gradient.js';
import type { CssColorLike } from './color.js';

export interface BackgroundInternal {
  readonly color: CssColorLike | undefined;
  readonly image: string | LinearGradient | undefined;
  readonly repeat: string;
  readonly position: string;
  readonly size: string;
  readonly borderTopColor: CssColorLike | undefined;
  readonly borderRightColor: CssColorLike | undefined;
  readonly borderBottomColor: CssColorLike | undefined;
  readonly borderLeftColor: CssColorLike | undefined;
  readonly borderTopWidth: number;
  readonly borderRightWidth: number;
  readonly borderBottomWidth: number;
  readonly borderLeftWidth: number;
  readonly borderTopLeftRadius: number;
  readonly borderTopRightRadius: number;
  readonly borderBottomRightRadius: number;
  readonly borderBottomLeftRadius: number;
  readonly clipPath: string | undefined;
  hasBorderColor(): boolean;
  hasBorderWidth(): boolean;
  hasBorderRadius(): boolean;
  isEmpty(): boolean;
}

/**
 * Internal `Style` host interface consumed by property installer modules
 * (`properties-visual.ts`, `properties-layout.ts`, `properties-text.ts`)
 * so they remain completely decoupled from `style-class.ts`.
 */
export interface StyleInternalHost {
  readonly view: ViewBase | undefined;
  _isReapplyingCssVars: boolean;
  _clearVarExpr(propName: string): void;
  _clearPercentEdge(propName: string): void;
  _resolveCssVarInput(
    propName: string,
    cssName: string,
    value: unknown,
  ): { resolved: unknown; unresolved: boolean };
  _notifyChange(propName: string, newValue: unknown, oldValue: unknown): void;
  _getViewProp(propName: string): unknown;
  _batchViewUpdate<T>(fn: () => T): T;
  _setViewProp(propName: string, cssName: string, value: unknown): void;
  _readColor(propName: string, cssName?: string): CssColorLike | undefined;
  _writeColor(propName: string, cssName: string, value: unknown): void;
  _readMarginEdge(propName: string): PercentLengthType;
  _writeMarginEdge(propName: string, cssName: string, value: unknown): void;
  _readLengthEdge(propName: string): LengthType;
  _writeLengthEdge(propName: string, cssName: string, value: unknown): void;
  _applyShorthandLocal(cssName: string, value: unknown): void;
}
