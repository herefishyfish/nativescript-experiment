import {
  View,
  mapJustifyContent,
  resolveDimensionPx,
  type AlignContentValue,
  type AlignItemsValue,
  type FlexDirectionValue,
  type FlexWrapValue,
  type JustifyContentValue,
  type ViewBase,
} from '../../view.js';
import {
  StandardLayoutF32Prop,
  StandardLayoutI32Prop,
  mapStandardSabAlignContent,
  mapStandardSabAlignItems,
  mapStandardSabAlignSelf,
  mapStandardSabFlexDirection,
  mapStandardSabFlexWrap,
  mapStandardSabJustifyContent,
  type StandardSabSession,
} from '../../sab-android.js';
import {
  dipToAndroidPx,
  getAndroidExperimentNamespace,
  mapAndroidAlignContent,
  mapAndroidAlignItems,
  mapAndroidAlignSelf,
  mapAndroidFlexDirection,
  mapAndroidFlexWrap,
} from '../android-legacy.js';
import { getFlexWrapBefore } from './types.js';

export interface AndroidFlexboxNativeView {
  applyContainerProps?: (
    dir: number,
    wrap: number,
    justify: number,
    alignItems: number,
    alignContent: number,
  ) => void;
  setFlexDirection?: (d: number) => void;
  setFlexWrap?: (w: number) => void;
  setJustifyContent?: (j: number) => void;
  setAlignItems?: (a: number) => void;
  setAlignContent?: (a: number) => void;
  applyChildFlexAll?: (
    c: unknown,
    grow: number,
    shrink: number,
    alignSelf: number,
    order: number,
    basisPx: number,
    basisPercent: number,
    wrapBefore: boolean,
  ) => void;
  setChildFlex?: (c: unknown, grow: number, shrink: number, alignSelf: number) => void;
  setChildOrder?: (c: unknown, order: number) => void;
  setChildFlexBasis?: (c: unknown, basisPx: number) => void;
}

export interface FlexboxNativeTarget {
  readonly kernelHost: unknown;
  readonly _context: unknown;
  readonly _nativeView: unknown;
  readonly _sabNodeId: number;
  readonly _sabSession: StandardSabSession | null;
  readonly _sabHosted: boolean;
  readonly flexDirection: FlexDirectionValue;
  readonly flexWrap: FlexWrapValue;
  readonly justifyContent: JustifyContentValue;
  readonly alignItems: AlignItemsValue;
  readonly alignContent: AlignContentValue;
}

export function createAndroidFlexboxNativeView(context: unknown): unknown {
  const Ctor = getAndroidExperimentNamespace()?.NsFlexboxLayout;
  if (typeof Ctor === 'function') {
    return new Ctor(context);
  }
  return undefined;
}

export function syncAndroidFlexboxContainerProps(target: FlexboxNativeTarget): void {
  if (target.kernelHost !== null || (target._sabNodeId !== 0 && !target._sabHosted)) return;
  const native = target._nativeView as AndroidFlexboxNativeView | undefined;
  if (!native) return;
  const dir = mapAndroidFlexDirection(target.flexDirection);
  const wrap = mapAndroidFlexWrap(target.flexWrap);
  const justify = mapJustifyContent(target.justifyContent);
  const alignItems = mapAndroidAlignItems(target.alignItems);
  const alignContent = mapAndroidAlignContent(target.alignContent);
  if (typeof native.applyContainerProps === 'function') {
    native.applyContainerProps(dir, wrap, justify, alignItems, alignContent);
    return;
  }
  native.setFlexDirection?.(dir);
  native.setFlexWrap?.(wrap);
  native.setJustifyContent?.(justify);
  native.setAlignItems?.(alignItems);
  native.setAlignContent?.(alignContent);
}

export function syncAndroidFlexboxChild(
  parent: FlexboxNativeTarget,
  child: ViewBase,
  onlyIfNonDefault = false,
  changedProp?: string,
): void {
  if (parent.kernelHost !== null || !(child instanceof View)) return;
  if (child._sabNodeId !== 0 && child._sabSession !== null) {
    const session = child._sabSession;
    const cid = child._sabNodeId;
    if (changedProp !== undefined) {
      switch (changedProp) {
        case 'flexGrow':
          session.setLayoutF32(cid, StandardLayoutF32Prop.FLEX_GROW, child.flexGrow);
          return;
        case 'flexShrink':
          session.setLayoutF32(cid, StandardLayoutF32Prop.FLEX_SHRINK, child.flexShrink);
          return;
        case 'flexBasis':
          session.setLengthF32(cid, StandardLayoutF32Prop.FLEX_BASIS, child.flexBasis);
          return;
        case 'alignSelf':
          session.setLayoutI32(cid, StandardLayoutI32Prop.ALIGN_SELF, mapStandardSabAlignSelf(child.alignSelf));
          return;
        case 'order':
          session.setLayoutI32(cid, StandardLayoutI32Prop.FLEX_ORDER, child.order);
          return;
        case 'flexWrapBefore':
          session.setLayoutI32(
            cid,
            StandardLayoutI32Prop.FLEX_WRAP_BEFORE,
            getFlexWrapBefore(child) ? 1 : 0,
          );
          return;
        default:
          break;
      }
    }
    if (!onlyIfNonDefault) {
      session.setLayoutF32(cid, StandardLayoutF32Prop.FLEX_GROW, child.flexGrow);
      session.setLayoutF32(cid, StandardLayoutF32Prop.FLEX_SHRINK, child.flexShrink);
      session.setLengthF32(cid, StandardLayoutF32Prop.FLEX_BASIS, child.flexBasis);
      session.setLayoutI32(cid, StandardLayoutI32Prop.ALIGN_SELF, mapStandardSabAlignSelf(child.alignSelf));
    }
    if (!onlyIfNonDefault || child.order !== 0) {
      session.setLayoutI32(cid, StandardLayoutI32Prop.FLEX_ORDER, child.order);
    }
    const wrapBefore = getFlexWrapBefore(child);
    if (!onlyIfNonDefault || wrapBefore) {
      session.setLayoutI32(cid, StandardLayoutI32Prop.FLEX_WRAP_BEFORE, wrapBefore ? 1 : 0);
    }
    return;
  }

  const native = parent._nativeView as AndroidFlexboxNativeView | undefined;
  if (!native || child._nativeView === undefined) return;
  const basisDip = resolveDimensionPx(child.flexBasis, Number.NaN);
  const basisPx = basisDip !== null ? dipToAndroidPx(basisDip, parent._context) : -1;
  if (typeof native.applyChildFlexAll === 'function') {
    let basisPercent = -1;
    const rawBasis = child.flexBasis;
    if (typeof rawBasis === 'string' && rawBasis.trim().endsWith('%')) {
      const pct = Number.parseFloat(rawBasis.trim().slice(0, -1));
      if (Number.isFinite(pct) && pct >= 0) {
        basisPercent = pct / 100;
      }
    }
    native.applyChildFlexAll(
      child._nativeView,
      child.flexGrow,
      child.flexShrink,
      mapAndroidAlignSelf(child.alignSelf),
      child.order,
      basisPercent >= 0 ? -1 : basisPx,
      basisPercent,
      getFlexWrapBefore(child),
    );
    return;
  }
  native.setChildFlex?.(
    child._nativeView,
    child.flexGrow,
    child.flexShrink,
    mapAndroidAlignSelf(child.alignSelf),
  );
  native.setChildOrder?.(child._nativeView, child.order);
  native.setChildFlexBasis?.(child._nativeView, basisPx);
}

export function setNativeFlexDirection(target: FlexboxNativeTarget, value: FlexDirectionValue): void {
  if (target._sabNodeId !== 0 && target._sabSession !== null && !target._sabHosted) {
    target._sabSession.setLayoutI32(
      target._sabNodeId,
      StandardLayoutI32Prop.FLEX_DIRECTION,
      mapStandardSabFlexDirection(value),
    );
    return;
  }
  const native = target._nativeView as AndroidFlexboxNativeView | undefined;
  native?.setFlexDirection?.(mapAndroidFlexDirection(value));
}

export function setNativeFlexWrap(target: FlexboxNativeTarget, value: FlexWrapValue): void {
  if (target._sabNodeId !== 0 && target._sabSession !== null && !target._sabHosted) {
    target._sabSession.setLayoutI32(
      target._sabNodeId,
      StandardLayoutI32Prop.FLEX_WRAP,
      mapStandardSabFlexWrap(value),
    );
    return;
  }
  const native = target._nativeView as AndroidFlexboxNativeView | undefined;
  native?.setFlexWrap?.(mapAndroidFlexWrap(value));
}

export function setNativeJustifyContent(target: FlexboxNativeTarget, value: JustifyContentValue): void {
  if (target._sabNodeId !== 0 && target._sabSession !== null && !target._sabHosted) {
    target._sabSession.setLayoutI32(
      target._sabNodeId,
      StandardLayoutI32Prop.JUSTIFY_CONTENT,
      mapStandardSabJustifyContent(value),
    );
    return;
  }
  const native = target._nativeView as AndroidFlexboxNativeView | undefined;
  native?.setJustifyContent?.(mapJustifyContent(value));
}

export function setNativeAlignItems(target: FlexboxNativeTarget, value: AlignItemsValue): void {
  if (target._sabNodeId !== 0 && target._sabSession !== null && !target._sabHosted) {
    target._sabSession.setLayoutI32(
      target._sabNodeId,
      StandardLayoutI32Prop.ALIGN_ITEMS,
      mapStandardSabAlignItems(value),
    );
    return;
  }
  const native = target._nativeView as AndroidFlexboxNativeView | undefined;
  native?.setAlignItems?.(mapAndroidAlignItems(value));
}

export function setNativeAlignContent(target: FlexboxNativeTarget, value: AlignContentValue): void {
  if (target._sabNodeId !== 0 && target._sabSession !== null && !target._sabHosted) {
    target._sabSession.setLayoutI32(
      target._sabNodeId,
      StandardLayoutI32Prop.ALIGN_CONTENT,
      mapStandardSabAlignContent(value),
    );
    return;
  }
  const native = target._nativeView as AndroidFlexboxNativeView | undefined;
  native?.setAlignContent?.(mapAndroidAlignContent(value));
}
