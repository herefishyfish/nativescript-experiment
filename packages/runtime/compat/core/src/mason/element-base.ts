/**
 * Shared base classes (`MasonElementBase`, `MasonContainerBase`, `MasonTextInputBase`)
 * consolidating geometry, pointer capture, focus/blur, event-mask sync, and native
 * lifecycle hooks across all Mason view classes.
 */

import type { CompatKernelHost } from '../kernel-host.js';
import { LayoutBase } from '../layouts/layout-base.js';
import { queueMasonCssSync, syncMasonViewCssNow } from '../mason-css.js';
import type { EventData, EventHandler } from '../observable.js';
import {
  BACKEND_MASON,
  MasonInputProp,
  MasonSabOpcode,
  markSabBuiltin,
  type StandardSabSession,
} from '../sab-android.js';
import { View, type ViewBase } from '../view.js';
import { defineAriaProperties } from '../web/aria.js';
import { measureMasonBoundingRect, type MasonDOMRect } from './dom-geometry.js';
import {
  dispatchMasonPointerEvent,
  masonBlurView,
  masonFocusView,
  masonHasPointerCapture,
  masonReleasePointerCapture,
  masonSetPointerCapture,
  syncMasonAdapterEventMask,
  syncMasonPseudoState,
} from './events.js';
import {
  attachMasonChildToNativeTree,
  getMasonActualSize,
  removeMasonChildFromNativeTree,
  resolveLazyMasonNativeView,
  setupMasonViewUI,
  tearDownMasonAdapter,
} from './lifecycle.js';
import {
  getMasonBinding,
  type MasonPointerEvent,
  type MasonPointerEventPayload,
} from './types.js';

/** Shared base for all leaf Mason elements (`MasonText`, `MasonImage`, `MasonInput`, `MasonTextArea`, `MasonBr`). */
export class MasonElementBase extends View {
  override readonly isMason = true;
  override _sabBackendId = BACKEND_MASON;

  // W3C ARIA & tabIndex properties installed via `defineAriaProperties(MasonElementBase.prototype)`
  declare role: string | null;
  declare ariaLabel: string | null;
  declare ariaLabelledBy: string | null;
  declare ariaHidden: string | null;
  declare ariaDisabled: string | null;
  declare ariaChecked: string | null;
  declare ariaSelected: string | null;
  declare ariaExpanded: string | null;
  declare ariaLive: string | null;
  declare ariaValueNow: string | null;
  declare ariaValueMin: string | null;
  declare ariaValueMax: string | null;
  declare ariaValueText: string | null;
  declare ariaPressed: string | null;
  declare ariaDescription: string | null;
  declare ariaDescribedBy: string | null;
  declare tabIndex: number | null;

  override _onMasonStylePropChanged = (propName: string): void => {
    queueMasonCssSync(this, propName);
  };

  get clientWidth(): number {
    return this.getBoundingClientRect().width;
  }

  get clientHeight(): number {
    return this.getBoundingClientRect().height;
  }

  getBoundingClientRect(): MasonDOMRect {
    return measureMasonBoundingRect(this);
  }

  setPointerCapture(pointerId: number): boolean {
    return masonSetPointerCapture(this, pointerId);
  }

  releasePointerCapture(pointerId: number): void {
    masonReleasePointerCapture(this, pointerId);
  }

  hasPointerCapture(pointerId: number): boolean {
    return masonHasPointerCapture(this, pointerId);
  }

  focus(): void {
    masonFocusView(this);
  }

  blur(): void {
    masonBlurView(this);
  }

  dispatchPointerEvent(eventName: string, payload?: MasonPointerEventPayload): MasonPointerEvent {
    return dispatchMasonPointerEvent(this, eventName, payload);
  }

  override addEventListener<T extends EventData = EventData>(
    arg: string,
    callback: EventHandler<T>,
    thisArg?: unknown,
    once?: boolean,
  ): void {
    const normalized = arg === 'click' ? 'tap' : arg;
    super.addEventListener(normalized, callback, thisArg, once);
    syncMasonAdapterEventMask(this);
  }

  override removeEventListener<T extends EventData = EventData>(
    arg: string,
    callback?: EventHandler<T>,
    thisArg?: unknown,
  ): void {
    const normalized = arg === 'click' ? 'tap' : arg;
    super.removeEventListener(normalized, callback as EventHandler<EventData> | undefined, thisArg);
    syncMasonAdapterEventMask(this);
  }

  protected _getMasonSetupOpcode(): number {
    return this._standardSabOpcode;
  }

  override _setupUI(context?: CompatKernelHost<number> | null, atIndex?: number): void {
    setupMasonViewUI(this, this._getMasonSetupOpcode(), context, atIndex, (ctx, idx) =>
      super._setupUI(ctx, idx),
    );
  }

  override _tearDownUI(force?: boolean): void {
    tearDownMasonAdapter(this);
    super._tearDownUI(force);
  }

  protected override _resolveLazyNativeView(): unknown {
    return resolveLazyMasonNativeView(this);
  }

  override getActualSize(): { width: number; height: number } {
    return getMasonActualSize(this, () => super.getActualSize());
  }
}

MasonElementBase.prototype._onMasonCssStateChanged = function (this: View): void {
  syncMasonAdapterEventMask(this);
};
markSabBuiltin(MasonElementBase.prototype.createNativeView);
markSabBuiltin(MasonElementBase.prototype.initNativeView);
defineAriaProperties(MasonElementBase.prototype);

/** Shared base for all container Mason elements (`MasonView`, `MasonScroll`). */
export class MasonContainerBase extends LayoutBase {
  override readonly isMason = true;
  override _sabBackendId = BACKEND_MASON;

  // W3C ARIA & tabIndex properties installed via `defineAriaProperties(MasonContainerBase.prototype)`
  declare role: string | null;
  declare ariaLabel: string | null;
  declare ariaLabelledBy: string | null;
  declare ariaHidden: string | null;
  declare ariaDisabled: string | null;
  declare ariaChecked: string | null;
  declare ariaSelected: string | null;
  declare ariaExpanded: string | null;
  declare ariaLive: string | null;
  declare ariaValueNow: string | null;
  declare ariaValueMin: string | null;
  declare ariaValueMax: string | null;
  declare ariaValueText: string | null;
  declare ariaPressed: string | null;
  declare ariaDescription: string | null;
  declare ariaDescribedBy: string | null;
  declare tabIndex: number | null;

  override _onMasonStylePropChanged = (propName: string): void => {
    queueMasonCssSync(this, propName);
  };

  get clientWidth(): number {
    return this.getBoundingClientRect().width;
  }

  get clientHeight(): number {
    return this.getBoundingClientRect().height;
  }

  getBoundingClientRect(): MasonDOMRect {
    return measureMasonBoundingRect(this);
  }

  setPointerCapture(pointerId: number): boolean {
    return masonSetPointerCapture(this, pointerId);
  }

  releasePointerCapture(pointerId: number): void {
    masonReleasePointerCapture(this, pointerId);
  }

  hasPointerCapture(pointerId: number): boolean {
    return masonHasPointerCapture(this, pointerId);
  }

  focus(): void {
    masonFocusView(this);
  }

  blur(): void {
    masonBlurView(this);
  }

  dispatchPointerEvent(eventName: string, payload?: MasonPointerEventPayload): MasonPointerEvent {
    return dispatchMasonPointerEvent(this, eventName, payload);
  }

  override addEventListener<T extends EventData = EventData>(
    arg: string,
    callback: EventHandler<T>,
    thisArg?: unknown,
    once?: boolean,
  ): void {
    const normalized = arg === 'click' ? 'tap' : arg;
    super.addEventListener(normalized, callback, thisArg, once);
    syncMasonAdapterEventMask(this);
  }

  override removeEventListener<T extends EventData = EventData>(
    arg: string,
    callback?: EventHandler<T>,
    thisArg?: unknown,
  ): void {
    const normalized = arg === 'click' ? 'tap' : arg;
    super.removeEventListener(normalized, callback as EventHandler<EventData> | undefined, thisArg);
    syncMasonAdapterEventMask(this);
  }

  override _setupUI(context?: CompatKernelHost<number> | null, atIndex?: number): void {
    setupMasonViewUI(this, this._standardSabOpcode, context, atIndex, (ctx, idx) =>
      super._setupUI(ctx, idx),
    );
  }

  override _addViewToNativeVisualTree(child: ViewBase, atIndex?: number): boolean {
    if (attachMasonChildToNativeTree(this, child, atIndex)) {
      return true;
    }
    return super._addViewToNativeVisualTree(child, atIndex);
  }

  override _removeViewFromNativeVisualTree(child: ViewBase): void {
    removeMasonChildFromNativeTree(this, child);
    super._removeViewFromNativeVisualTree(child);
  }

  protected override _syncSabOwnProps(session: StandardSabSession, nodeId: number): void {
    super._syncSabOwnProps(session, nodeId);
    syncMasonViewCssNow(this);
  }

  override _tearDownUI(force?: boolean): void {
    tearDownMasonAdapter(this);
    super._tearDownUI(force);
  }

  protected override _resolveLazyNativeView(): unknown {
    return resolveLazyMasonNativeView(this);
  }

  override getActualSize(): { width: number; height: number } {
    return getMasonActualSize(this, () => super.getActualSize());
  }
}

MasonContainerBase.prototype._onMasonCssStateChanged = function (this: View): void {
  syncMasonAdapterEventMask(this);
};
markSabBuiltin(MasonContainerBase.prototype.createNativeView);
markSabBuiltin(MasonContainerBase.prototype.initNativeView);
defineAriaProperties(MasonContainerBase.prototype);

/** Shared base for `MasonInput` and `MasonTextArea`. */
export abstract class MasonTextInputBase extends MasonElementBase {
  declare text: string;
  declare hint: string;
  declare editable: boolean;
  protected _readonly = false;

  protected abstract _syncInputNativeState(): void;

  get value(): string {
    return this.text;
  }

  set value(v: string) {
    this.text = v == null ? '' : String(v);
  }

  get placeholder(): string {
    return this.hint;
  }

  set placeholder(v: string) {
    this.hint = v == null ? '' : String(v);
  }

  get disabled(): boolean {
    return !this.isEnabled;
  }

  set disabled(v: boolean) {
    this.isEnabled = !v;
    syncMasonPseudoState(this);
    this._syncInputNativeState();
  }

  get readonly(): boolean {
    return this._readonly;
  }

  set readonly(v: boolean) {
    this._readonly = Boolean(v);
    this.editable = !this._readonly;
  }

  get readOnly(): boolean {
    return this._readonly;
  }

  set readOnly(v: boolean) {
    this.readonly = v;
  }

  protected _pushNativeInputText(value: string): void {
    const str = value ?? '';
    if (this._sabNodeId !== 0 && this._sabSession !== null) {
      this._sabSession.setWidgetStr(this._sabNodeId, MasonSabOpcode.INPUT, MasonInputProp.TEXT, str);
      return;
    }
    const b = getMasonBinding(this);
    if (b && b.nodeId !== 0) {
      b.adapter.setInputText(this, b.nodeId, str);
    }
  }

  protected _pushNativeInputHint(value: string): void {
    const str = value ?? '';
    if (this._sabNodeId !== 0 && this._sabSession !== null) {
      this._sabSession.setWidgetStr(this._sabNodeId, MasonSabOpcode.INPUT, MasonInputProp.HINT, str);
      return;
    }
    const b = getMasonBinding(this);
    if (b && b.nodeId !== 0) {
      b.adapter.setInputHint(this, b.nodeId, str);
    }
  }

  protected _handleInputTextEvent(eventName: string, value?: string): boolean {
    if (eventName === 'textChange' || eventName === 'input') {
      const next = value ?? '';
      if (this.text !== next) {
        this.text = next;
      } else {
        this.notify({ eventName: 'textChange', object: this, value: next });
      }
      this.notify({ eventName: 'input', object: this, value: next });
      return true;
    }
    return false;
  }
}
