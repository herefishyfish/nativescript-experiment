/**
 * `@nativescript/core`-compatible `FlexboxLayout`.
 * Backed by `org.nativescript.experiment.NsFlexboxLayout` on Android and pure-TS
 * MeasureSpec Flexbox solver headlessly. Zero MasonKit dependency.
 */

import type { UnsetValue } from '../../properties.js';
import {
  View,
  alignContentProperty,
  alignItemsProperty,
  flexDirectionProperty,
  flexWrapProperty,
  justifyContentProperty,
  type AlignContentValue,
  type AlignItemsValue,
  type AlignSelfValue,
  type FlexDirectionValue,
  type FlexWrapValue,
  type JustifyContentValue,
  type LengthValue,
  type ViewBase,
} from '../../view.js';
import {
  StandardLayoutI32Prop,
  StandardSabOpcode,
  markSabBuiltin,
} from '../../sab-android.js';
import { LayoutBase } from '../layout-base.js';
import { layoutFlexbox } from './layout.js';
import { measureFlexbox } from './measure-lines.js';
import {
  createAndroidFlexboxNativeView,
  setNativeAlignContent,
  setNativeAlignItems,
  setNativeFlexDirection,
  setNativeFlexWrap,
  setNativeJustifyContent,
  syncAndroidFlexboxChild,
  syncAndroidFlexboxContainerProps,
  type AndroidFlexboxNativeView,
} from './native-sync.js';
import {
  createFlexboxSolverState,
  getFlexBaseline,
  getFlexWrapBefore,
  setFlexWrapBefore,
  type FlexboxSolverHost,
  type FlexboxSolverState,
} from './types.js';

export class FlexboxLayout extends LayoutBase {
  private readonly _solverState: FlexboxSolverState = createFlexboxSolverState();

  static getOrder(view: View): number {
    return view.order;
  }

  static setOrder(view: View, value: number): void {
    view.order = value;
  }

  static getFlexGrow(view: View): number {
    return view.flexGrow;
  }

  static setFlexGrow(view: View, value: number): void {
    view.flexGrow = value;
  }

  static getFlexShrink(view: View): number {
    return view.flexShrink;
  }

  static setFlexShrink(view: View, value: number): void {
    view.flexShrink = value;
  }

  static getFlexBasis(view: View): LengthValue {
    return view.flexBasis;
  }

  static setFlexBasis(view: View, value: LengthValue): void {
    view.flexBasis = value;
  }

  static getAlignSelf(view: View): AlignSelfValue {
    return view.alignSelf;
  }

  static setAlignSelf(view: View, value: AlignSelfValue): void {
    view.alignSelf = value;
  }

  static getFlexWrapBefore(view: View): boolean {
    return getFlexWrapBefore(view);
  }

  static setFlexWrapBefore(view: View, value: boolean): void {
    setFlexWrapBefore(view, value);
  }

  static getBaseline(child: View): number {
    return getFlexBaseline(child);
  }

  override createNativeView(): unknown {
    if (this.kernelHost === null && this._context != null) {
      const nativeView = createAndroidFlexboxNativeView(this._context);
      if (nativeView !== undefined) {
        return nativeView;
      }
    }
    return super.createNativeView();
  }

  override initNativeView(): void {
    super.initNativeView();
    if (this._sabNodeId !== 0 && !this._sabHosted) {
      return;
    }
    syncAndroidFlexboxContainerProps(this);
  }

  [flexDirectionProperty.setNative](value: FlexDirectionValue): void {
    if (this.kernelHost !== null && this.nodeId !== 0) {
      super[flexDirectionProperty.setNative](value);
      return;
    }
    setNativeFlexDirection(this, value);
  }

  [flexWrapProperty.setNative](value: FlexWrapValue): void {
    if (this.kernelHost !== null && this.nodeId !== 0) {
      super[flexWrapProperty.setNative](value);
      return;
    }
    setNativeFlexWrap(this, value);
  }

  [justifyContentProperty.setNative](value: JustifyContentValue): void {
    if (this.kernelHost !== null && this.nodeId !== 0) {
      super[justifyContentProperty.setNative](value);
      return;
    }
    setNativeJustifyContent(this, value);
  }

  [alignItemsProperty.setNative](value: AlignItemsValue): void {
    if (this.kernelHost !== null && this.nodeId !== 0) {
      super[alignItemsProperty.setNative](value);
      return;
    }
    setNativeAlignItems(this, value);
  }

  [alignContentProperty.setNative](value: AlignContentValue): void {
    setNativeAlignContent(this, value);
  }

  protected override _syncChildNativeLayoutParams(child: ViewBase): void {
    super._syncChildNativeLayoutParams(child);
    syncAndroidFlexboxChild(this, child, true);
  }

  override _onChildLayoutPropChanged(child: ViewBase, propName?: string): void {
    syncAndroidFlexboxChild(this, child, false, propName);
    this.requestLayout();
  }

  private _asSolverHost(): FlexboxSolverHost {
    return {
      flexDirection: this.flexDirection,
      flexWrap: this.flexWrap,
      justifyContent: this.justifyContent,
      alignItems: this.alignItems,
      alignContent: this.alignContent,
      direction: this.direction,
      gap: this.gap,
      rowGap: this.rowGap,
      columnGap: this.columnGap,
      effectivePaddingLeft: this.effectivePaddingLeft,
      effectivePaddingRight: this.effectivePaddingRight,
      effectivePaddingTop: this.effectivePaddingTop,
      effectivePaddingBottom: this.effectivePaddingBottom,
      effectiveBorderLeftWidth: this.effectiveBorderLeftWidth,
      effectiveBorderRightWidth: this.effectiveBorderRightWidth,
      effectiveBorderTopWidth: this.effectiveBorderTopWidth,
      effectiveBorderBottomWidth: this.effectiveBorderBottomWidth,
      currentWidthMeasureSpec: this._currentWidthMeasureSpec,
      currentHeightMeasureSpec: this._currentHeightMeasureSpec,
      children: this._children,
      getSafeAreaInsets: () => this.getSafeAreaInsets(),
      setMeasuredDimension: (w, h) => this.setMeasuredDimension(w, h),
    };
  }

  override onMeasure(widthMeasureSpec: number, heightMeasureSpec: number): void {
    measureFlexbox(this._asSolverHost(), this._solverState, widthMeasureSpec, heightMeasureSpec);
  }

  override onLayout(left: number, top: number, right: number, bottom: number): void {
    layoutFlexbox(this._asSolverHost(), this._solverState, left, top, right, bottom);
  }
}

// FlexboxLayout defaults `flexDirection` to `'row'` when unset, preserving CssProperty precedence
// even when CSS explicitly sets `'column'` (which matches `View`'s default value).
const viewFlexDirDesc = Object.getOwnPropertyDescriptor(View.prototype, 'flexDirection');
if (viewFlexDirDesc) {
  Object.defineProperty(FlexboxLayout.prototype, 'flexDirection', {
    configurable: true,
    enumerable: true,
    get(this: FlexboxLayout): FlexDirectionValue {
      if (
        !flexDirectionProperty.isSet(this) &&
        !flexDirectionProperty.isLocalValueSet(this) &&
        !flexDirectionProperty.isCssValueSet(this)
      ) {
        return 'row';
      }
      return viewFlexDirDesc.get!.call(this) as FlexDirectionValue;
    },
    set(this: FlexboxLayout, value: FlexDirectionValue | UnsetValue): void {
      viewFlexDirDesc.set!.call(this, value);
      if (
        !flexDirectionProperty.isSet(this) &&
        !flexDirectionProperty.isLocalValueSet(this) &&
        !flexDirectionProperty.isCssValueSet(this)
      ) {
        if (this._sabNodeId !== 0 && this._sabSession !== null && !this._sabHosted) {
          this._sabSession.setLayoutI32(this._sabNodeId, StandardLayoutI32Prop.FLEX_DIRECTION, 0);
          return;
        }
        const native = this._nativeView as AndroidFlexboxNativeView | undefined;
        native?.setFlexDirection?.(0);
      }
    },
  });
}

FlexboxLayout.prototype._standardSabOpcode = StandardSabOpcode.FLEXBOX_LAYOUT;
markSabBuiltin(FlexboxLayout.prototype.createNativeView);
markSabBuiltin(FlexboxLayout.prototype.initNativeView);
