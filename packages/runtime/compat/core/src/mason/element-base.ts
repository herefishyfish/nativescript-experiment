/**
 * Shared base classes (`MasonElementBase`, `MasonContainerBase`, `MasonTextInputBase`)
 * backed by ONE canonical `installMasonElementPrototype` installer + `MasonElementBehavior`
 * interface consolidating geometry, pointer capture, focus/blur, event-mask sync,
 * ARIA properties, and native lifecycle hooks.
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

/** Shared W3C ARIA, geometry, pointer-capture, and event surface for all Mason views. */
export interface MasonElementBehavior {
  readonly isMason: true;
  role: string | null;
  ariaLabel: string | null;
  ariaLabelledBy: string | null;
  ariaHidden: string | null;
  ariaDisabled: string | null;
  ariaChecked: string | null;
  ariaSelected: string | null;
  ariaExpanded: string | null;
  ariaLive: string | null;
  ariaValueNow: string | null;
  ariaValueMin: string | null;
  ariaValueMax: string | null;
  ariaValueText: string | null;
  ariaPressed: string | null;
  ariaDescription: string | null;
  ariaDescribedBy: string | null;
  tabIndex: number | null;
  readonly clientWidth: number;
  readonly clientHeight: number;
  getBoundingClientRect(): MasonDOMRect;
  setPointerCapture(pointerId: number): boolean;
  releasePointerCapture(pointerId: number): void;
  hasPointerCapture(pointerId: number): boolean;
  focus(): void;
  blur(): void;
  dispatchPointerEvent(eventName: string, payload?: MasonPointerEventPayload): MasonPointerEvent;
}

interface MasonOpcodeProvider {
  _getMasonSetupOpcode?: () => number;
}

/**
 * Install all shared Mason element getters, lifecycle overrides, CSS state hooks,
 * SAB built-in markers, and W3C ARIA properties onto a Mason base class prototype.
 */
function installMasonElementPrototype(
  targetProto: View & MasonElementBehavior,
  superProto: View,
): void {
  Object.defineProperties(targetProto, {
    clientWidth: {
      configurable: true,
      get(this: MasonElementBehavior): number {
        return this.getBoundingClientRect().width;
      },
    },
    clientHeight: {
      configurable: true,
      get(this: MasonElementBehavior): number {
        return this.getBoundingClientRect().height;
      },
    },
    getBoundingClientRect: {
      configurable: true,
      writable: true,
      value(this: View): MasonDOMRect {
        return measureMasonBoundingRect(this);
      },
    },
    setPointerCapture: {
      configurable: true,
      writable: true,
      value(this: View, pointerId: number): boolean {
        return masonSetPointerCapture(this, pointerId);
      },
    },
    releasePointerCapture: {
      configurable: true,
      writable: true,
      value(this: View, pointerId: number): void {
        masonReleasePointerCapture(this, pointerId);
      },
    },
    hasPointerCapture: {
      configurable: true,
      writable: true,
      value(this: View, pointerId: number): boolean {
        return masonHasPointerCapture(this, pointerId);
      },
    },
    focus: {
      configurable: true,
      writable: true,
      value(this: View): void {
        masonFocusView(this);
      },
    },
    blur: {
      configurable: true,
      writable: true,
      value(this: View): void {
        masonBlurView(this);
      },
    },
    dispatchPointerEvent: {
      configurable: true,
      writable: true,
      value(
        this: View,
        eventName: string,
        payload?: MasonPointerEventPayload,
      ): MasonPointerEvent {
        return dispatchMasonPointerEvent(this, eventName, payload);
      },
    },
    addEventListener: {
      configurable: true,
      writable: true,
      value<T extends EventData = EventData>(
        this: View,
        arg: string,
        callback: EventHandler<T>,
        thisArg?: unknown,
        once?: boolean,
      ): void {
        const normalized = arg === 'click' ? 'tap' : arg;
        superProto.addEventListener.call(
          this,
          normalized,
          callback as EventHandler<EventData>,
          thisArg,
          once,
        );
        syncMasonAdapterEventMask(this);
      },
    },
    removeEventListener: {
      configurable: true,
      writable: true,
      value<T extends EventData = EventData>(
        this: View,
        arg: string,
        callback?: EventHandler<T>,
        thisArg?: unknown,
      ): void {
        const normalized = arg === 'click' ? 'tap' : arg;
        superProto.removeEventListener.call(
          this,
          normalized,
          callback as EventHandler<EventData> | undefined,
          thisArg,
        );
        syncMasonAdapterEventMask(this);
      },
    },
    _setupUI: {
      configurable: true,
      writable: true,
      value(this: View, context?: CompatKernelHost<number> | null, atIndex?: number): void {
        const provider = this as View & MasonOpcodeProvider;
        const opcode =
          typeof provider._getMasonSetupOpcode === 'function'
            ? provider._getMasonSetupOpcode()
            : this._standardSabOpcode;
        setupMasonViewUI(this, opcode, context, atIndex, (ctx, idx) =>
          superProto._setupUI.call(this, ctx, idx),
        );
      },
    },
    _tearDownUI: {
      configurable: true,
      writable: true,
      value(this: View, force?: boolean): void {
        tearDownMasonAdapter(this);
        superProto._tearDownUI.call(this, force);
      },
    },
    _resolveLazyNativeView: {
      configurable: true,
      writable: true,
      value(this: View): unknown {
        return resolveLazyMasonNativeView(this);
      },
    },
    getActualSize: {
      configurable: true,
      writable: true,
      value(this: View): { width: number; height: number } {
        return getMasonActualSize(this, () => superProto.getActualSize.call(this));
      },
    },
    _onCssStateChanged: {
      configurable: true,
      writable: true,
      value(this: View): void {
        syncMasonAdapterEventMask(this);
      },
    },
  });

  markSabBuiltin(targetProto.createNativeView);
  markSabBuiltin(targetProto.initNativeView);
  defineAriaProperties(targetProto);
}

/** Shared base for all leaf Mason elements (`MasonText`, `MasonImage`, `MasonInput`, `MasonTextArea`, `MasonBr`). */
export interface MasonElementBase extends MasonElementBehavior {}
export class MasonElementBase extends View {
  override readonly isMason = true as const;
  override _sabBackendId = BACKEND_MASON;

  override _onStylePropChanged = (propName: string): void => {
    queueMasonCssSync(this, propName);
  };

  protected _getMasonSetupOpcode(): number {
    return this._standardSabOpcode;
  }
}
installMasonElementPrototype(MasonElementBase.prototype, View.prototype);

/** Shared base for all container Mason elements (`MasonView`, `MasonScroll`). */
export interface MasonContainerBase extends MasonElementBehavior {}
export class MasonContainerBase extends LayoutBase {
  override readonly isMason = true as const;
  override _sabBackendId = BACKEND_MASON;

  override _onStylePropChanged = (propName: string): void => {
    queueMasonCssSync(this, propName);
  };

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
}
installMasonElementPrototype(MasonContainerBase.prototype, LayoutBase.prototype);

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
