/**
 * `@nativescript/core/ui/layouts/root-layout`-compatible `RootLayout`, `RootLayoutBase`,
 * `getRootLayout`, `getRootLayoutById`, shade cover defaults, and animation orchestration.
 *
 * Works identically headlessly in Node/Vitest and on Android (both legacy Android views
 * and SAB-backed views via `@ns-experiment/compat`'s dual-mode `Animation`).
 */

import {
  Animation,
  isCancelError,
  type AnimationCurveInput,
  type AnimationDefinition,
} from '../animation.js';
import { CoreTypes } from '../core-types.js';
import { LinearGradient } from '../css/linear-gradient.js';
import { View, type ViewBase } from '../view.js';
import { GridLayout } from './grid-layout.js';

export interface TransitionAnimation {
  translateX?: number | undefined;
  translateY?: number | undefined;
  scaleX?: number | undefined;
  scaleY?: number | undefined;
  rotate?: number | undefined;
  opacity?: number | undefined;
  duration?: number | undefined;
  curve?: AnimationCurveInput | undefined;
}

export interface ShadeCoverOptions {
  opacity?: number | undefined;
  color?: string | undefined;
  tapToClose?: boolean | undefined;
  animation?: { enterFrom?: TransitionAnimation | undefined; exitTo?: TransitionAnimation | undefined } | undefined;
  ignoreShadeRestore?: boolean | undefined;
}

export interface RootLayoutOptions {
  shadeCover?: ShadeCoverOptions | undefined;
  animation?: { enterFrom?: TransitionAnimation | undefined; exitTo?: TransitionAnimation | undefined } | undefined;
}

interface PopupViewEntry {
  view: View;
  options: RootLayoutOptions;
}

export const defaultTransitionAnimation: TransitionAnimation = {
  translateX: 0,
  translateY: 0,
  scaleX: 1,
  scaleY: 1,
  rotate: 0,
  opacity: 1,
  duration: 300,
  curve: CoreTypes.AnimationCurve.easeIn,
};

export const defaultShadeCoverTransitionAnimation: TransitionAnimation = {
  ...defaultTransitionAnimation,
  opacity: 0,
};

export const defaultShadeCoverOptions: ShadeCoverOptions = {
  opacity: 0.5,
  color: '#000000',
  tapToClose: true,
  animation: {
    enterFrom: defaultShadeCoverTransitionAnimation,
    exitTo: defaultShadeCoverTransitionAnimation,
  },
  ignoreShadeRestore: false,
};

const rootLayoutStack: RootLayout[] = [];

export function _findRootLayoutById(id: string): RootLayout | undefined {
  return rootLayoutStack.find((rl) => Boolean(rl.id) && rl.id === id);
}
export function _pushIntoRootLayoutStack(rootLayout: RootLayout): void {
  if (!rootLayoutStack.includes(rootLayout)) rootLayoutStack.push(rootLayout);
}
export function _removeFromRootLayoutStack(rootLayout: RootLayout): void {
  const index = rootLayoutStack.indexOf(rootLayout);
  if (index > -1) rootLayoutStack.splice(index, 1);
}
export function _geRootLayoutFromStack(index: number): RootLayout | null {
  return rootLayoutStack.length > index ? (rootLayoutStack[index] ?? null) : null;
}
export function getRootLayout(): RootLayout | null {
  return _geRootLayoutFromStack(0);
}
export function getRootLayoutById(id: string): RootLayout | undefined {
  return _findRootLayoutById(id);
}

function isFiniteNum(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function hasGestureObservers(view: View): boolean {
  const candidate = view as unknown as { hasGestureObservers?: () => boolean };
  return typeof candidate.hasGestureObservers === 'function' ? candidate.hasGestureObservers() : false;
}

function applyTransformState(view: View, state: TransitionAnimation): void {
  view.translateX = state.translateX ?? 0;
  view.translateY = state.translateY ?? 0;
  view.scaleX = state.scaleX ?? 1;
  view.scaleY = state.scaleY ?? 1;
  view.rotate = state.rotate ?? 0;
  view.opacity = state.opacity ?? 1;
}

function buildTransitionDefinition(
  target: View,
  base: TransitionAnimation,
  override?: TransitionAnimation | null,
  extra?: Partial<AnimationDefinition>,
): AnimationDefinition {
  const merged = { ...base, ...(override || {}) };
  return {
    target,
    translate: {
      x: isFiniteNum(override?.translateX) ? override.translateX : (base.translateX ?? 0),
      y: isFiniteNum(override?.translateY) ? override.translateY : (base.translateY ?? 0),
    },
    scale: {
      x: isFiniteNum(override?.scaleX) ? override.scaleX : (base.scaleX ?? 1),
      y: isFiniteNum(override?.scaleY) ? override.scaleY : (base.scaleY ?? 1),
    },
    rotate: merged.rotate ?? 0,
    opacity: merged.opacity ?? 1,
    duration: isFiniteNum(merged.duration) ? merged.duration : (base.duration ?? 300),
    curve: merged.curve ?? base.curve,
    ...extra,
  };
}

export class RootLayoutBase extends GridLayout {
  private _shadeCover: View | null = null;
  private _popupViews: PopupViewEntry[] = [];
  private _activeAnimations = new Map<View, Animation>();
  private _cancelledAnimations = new WeakSet<Animation>();

  override initNativeView(): void {
    super.initNativeView();
    _pushIntoRootLayoutStack(this as unknown as RootLayout);
  }

  override disposeNativeView(): void {
    this._cancelAllActiveAnimations();
    super.disposeNativeView();
    _removeFromRootLayoutStack(this as unknown as RootLayout);
  }

  override onLoaded(): void {
    super.onLoaded();
    _pushIntoRootLayoutStack(this as unknown as RootLayout);
  }

  override onUnloaded(): void {
    this._cancelAllActiveAnimations();
    super.onUnloaded();
    if (!this._isAddedToNativeVisualTree) {
      _removeFromRootLayoutStack(this as unknown as RootLayout);
    }
  }

  _onLivesync(_context?: unknown): boolean {
    if (this._popupViews.length > 0) {
      void this.closeAll();
      return true;
    }
    return false;
  }

  /** Add any view instance to composite views like layers. */
  open(view: View, options: RootLayoutOptions = {}): Promise<void> {
    if (!(view instanceof View)) {
      return Promise.reject(new Error(`Invalid open view: ${String(view)}`));
    }
    if (this.hasChild(view)) {
      return Promise.reject(new Error(`View ${String(view)} has already been added to the root layout`));
    }

    const toOpen: Promise<void>[] = [];
    const enterAnimationDefinition = options.animation?.enterFrom ?? null;
    this._popupViews.push({ view, options });
    view.opacity = 0;
    this.insertChild(view, this.getChildrenCount());

    if (options.shadeCover) {
      toOpen.push(
        this._shadeCover
          ? this.updateShadeCover(this._shadeCover, options.shadeCover)
          : this.openShadeCover(options.shadeCover),
      );
    }

    toOpen.push(
      new Promise<void>((res, rej) => {
        setTimeout(() => {
          if (!this.hasChild(view)) {
            res();
            return;
          }
          this.applyInitialState(view, enterAnimationDefinition);
          this.playToEnd(view, this.getEnterAnimation(view, enterAnimationDefinition)).then(
            (finished) => {
              if (finished || this.getPopupIndex(view) > -1) {
                this.applyDefaultState(view);
                view.notify({ eventName: 'opened', object: view });
              }
              res();
            },
            (err) => rej(new Error(`Error playing enter animation: ${String(err)}`)),
          );
        });
      }),
    );

    return Promise.all(toOpen).then(() => undefined);
  }

  /** Remove any view instance from composite views, optionally overriding exitTo animation. */
  close(view: View, exitTo?: TransitionAnimation): Promise<void> {
    if (!(view instanceof View)) {
      return Promise.reject(new Error(`Invalid close view: ${String(view)}`));
    }
    if (!this.hasChild(view)) {
      return Promise.reject(new Error(`Unable to close popup. View ${String(view)} not found`));
    }

    const toClose: Promise<void>[] = [];
    const popupIndex = this.getPopupIndex(view);
    const poppedView = popupIndex > -1 ? this._popupViews[popupIndex] : undefined;
    const exitAnimationDefinition = exitTo || poppedView?.options?.animation?.exitTo;

    if (popupIndex > -1) {
      this._popupViews.splice(popupIndex, 1);
    }

    this._cancelActiveAnimation(view);

    if (exitAnimationDefinition) {
      toClose.push(
        this.playToEnd(view, this.getExitAnimation(view, exitAnimationDefinition)).then(
          () => undefined,
          (err) => {
            throw new Error(`Error playing exit animation: ${String(err)}`);
          },
        ),
      );
    }

    if (this._shadeCover) {
      const nextShadeCoverOpts =
        this._popupViews.length && !poppedView?.options?.shadeCover?.ignoreShadeRestore
          ? this._popupViews[this._popupViews.length - 1]?.options?.shadeCover
          : null;
      toClose.push(
        nextShadeCoverOpts
          ? this.updateShadeCover(this._shadeCover, nextShadeCoverOpts)
          : this.closeShadeCover(poppedView?.options?.shadeCover),
      );
    }

    return Promise.all(toClose).then(() => {
      view.notify({ eventName: 'closed', object: view });
      if (this.hasChild(view)) {
        this.removeChild(view);
      }
    });
  }

  closeAll(): Promise<void[]> {
    return Promise.all(this._popupViews.map((entry) => entry.view).map((v) => this.close(v)));
  }

  getShadeCover(): View | null {
    return this._shadeCover;
  }

  openShadeCover(options: ShadeCoverOptions = {}): Promise<void> {
    if (this._shadeCover) {
      return Promise.resolve();
    }
    const firstIdx = this._popupViews.length ? this.getChildIndex(this._popupViews[0]!.view) : -1;
    const indexToAdd = firstIdx > -1 ? firstIdx : this.getChildrenCount();

    return new Promise<void>((resolve) => {
      const shadeCover = this.createShadeCover();
      const effectiveOptions: ShadeCoverOptions = {
        tapToClose: defaultShadeCoverOptions.tapToClose,
        ...options,
      };
      let initialized = false;
      const initAndUpdate = (): void => {
        if (initialized) return;
        initialized = true;
        this._initShadeCover(shadeCover, effectiveOptions);
        this.updateShadeCover(shadeCover, effectiveOptions).then(
          () => resolve(),
          () => resolve(),
        );
      };

      shadeCover.on('loaded', initAndUpdate);
      this._shadeCover = shadeCover;
      this.insertChild(this._shadeCover, indexToAdd);
      if (!initialized && !this.isLoaded) {
        initAndUpdate();
      }
    });
  }

  closeShadeCover(shadeCoverOptions: ShadeCoverOptions = {}): Promise<void> {
    const shade = this._shadeCover;
    if (!shade) return Promise.resolve();
    const finalize = (): void => {
      if (this._shadeCover === shade) {
        this._shadeCover.off('loaded');
        if (this._shadeCover.parent) {
          this.removeChild(this._shadeCover);
        }
        this._shadeCover = null;
      }
      this._cleanupPlatformShadeCover();
    };
    return this._closeShadeCover(shade, shadeCoverOptions).then(finalize, finalize);
  }

  topmost(): View | null {
    return this._popupViews.length ? this._popupViews[this._popupViews.length - 1]!.view : null;
  }

  /** Brings the requested popup view to the front of its siblings. */
  bringToFront(view: View, animated = false): Promise<void> {
    if (!(view instanceof View)) {
      return Promise.reject(new Error(`Invalid bringToFront view: ${String(view)}`));
    }
    const popupIndex = this.hasChild(view) ? this.getPopupIndex(view) : -1;
    if (popupIndex < 0) {
      return Promise.reject(new Error(`View ${String(view)} is not a child of the root layout`));
    }
    if (popupIndex === this._popupViews.length - 1) {
      return Promise.reject(new Error(`View ${String(view)} is already the topmost view in the rootlayout`));
    }

    const currentView = this._popupViews[popupIndex]!;
    this._popupViews.splice(popupIndex, 1);
    this._popupViews.push(currentView);

    const syncShade = (): void => {
      if (currentView.options?.shadeCover && this._shadeCover) {
        void this.updateShadeCover(this._shadeCover, currentView.options.shadeCover);
      }
    };

    const exitAnimation = this.getViewExitState(view);
    if (!animated || !exitAnimation) {
      this._bringToFront(view);
      syncShade();
      return Promise.resolve();
    }

    return this.playToEnd(view, this.getExitAnimation(view, exitAnimation))
      .then((finished) => {
        if (!finished && this.getPopupIndex(view) === -1) return;
        this._bringToFront(view);
        const initialState = this.getViewInitialState(currentView.view);
        if (!initialState) {
          this.applyDefaultState(view);
          return;
        }
        this.applyInitialState(view, initialState);
        return this.playToEnd(view, this.getEnterAnimation(view, initialState)).then(
          (enterFinished) => {
            if (enterFinished || this.getPopupIndex(view) > -1) this.applyDefaultState(view);
          },
          (ex) => {
            throw new Error(`Error playing enter animation: ${String(ex)}`);
          },
        );
      })
      .then(
        () => syncShade(),
        (ex) => {
          this._bringToFront(view);
          throw ex instanceof Error ? ex : new Error(`Error playing exit animation: ${String(ex)}`);
        },
      );
  }

  protected _cancelActiveAnimation(view: View): void {
    const existing = this._activeAnimations.get(view);
    if (existing) {
      this._activeAnimations.delete(view);
      this._cancelledAnimations.add(existing);
      existing.cancel();
    }
  }

  protected _cancelAllActiveAnimations(): void {
    const entries = Array.from(this._activeAnimations.entries());
    this._activeAnimations.clear();
    for (const [, anim] of entries) {
      this._cancelledAnimations.add(anim);
      anim.cancel();
    }
  }

  protected playToEnd(target: View, animation: Animation): Promise<boolean> {
    this._cancelActiveAnimation(target);
    this._activeAnimations.set(target, animation);
    const cleanup = (): void => {
      if (this._activeAnimations.get(target) === animation) this._activeAnimations.delete(target);
    };
    return animation.play().then(
      () => {
        cleanup();
        return !this._cancelledAnimations.has(animation);
      },
      (err) => {
        cleanup();
        if (isCancelError(err) || this._cancelledAnimations.has(animation)) return false;
        throw err;
      },
    );
  }

  private getPopupIndex(view: View): number {
    return this._popupViews.findIndex((popupView) => popupView.view === view);
  }

  private getViewInitialState(view: View): TransitionAnimation | undefined {
    const idx = this.getPopupIndex(view);
    return idx === -1 ? undefined : this._popupViews[idx]?.options?.animation?.enterFrom;
  }

  private getViewExitState(view: View): TransitionAnimation | undefined {
    const idx = this.getPopupIndex(view);
    return idx === -1 ? undefined : this._popupViews[idx]?.options?.animation?.exitTo;
  }

  private applyInitialState(targetView: View, enterFrom?: TransitionAnimation | null): void {
    applyTransformState(targetView, { ...defaultTransitionAnimation, ...(enterFrom || {}) });
  }

  private applyDefaultState(targetView: View): void {
    applyTransformState(targetView, { translateX: 0, translateY: 0, scaleX: 1, scaleY: 1, rotate: 0, opacity: 1 });
  }

  private getEnterAnimation(targetView: View, enterFrom?: TransitionAnimation | null): Animation {
    const opts = { ...defaultTransitionAnimation, ...(enterFrom || {}) };
    return new Animation([
      {
        target: targetView,
        translate: { x: 0, y: 0 },
        scale: { x: 1, y: 1 },
        rotate: 0,
        opacity: 1,
        duration: opts.duration,
        curve: opts.curve,
      },
    ]);
  }

  private getExitAnimation(targetView: View, exitTo: TransitionAnimation): Animation {
    return new Animation([buildTransitionDefinition(targetView, defaultTransitionAnimation, exitTo)]);
  }

  private createShadeCover(): View {
    const shadeCover = new GridLayout();
    shadeCover.verticalAlignment = 'bottom';
    return shadeCover;
  }

  private updateShadeCover(shade: View, shadeOptions: ShadeCoverOptions = {}): Promise<void> {
    if (shadeOptions.tapToClose !== undefined && shadeOptions.tapToClose !== null) {
      shade.off('tap');
      if (shadeOptions.tapToClose) {
        shade.on('tap', () => {
          void this.closeAll();
        });
      }
    }
    return this._updateShadeCover(shade, shadeOptions);
  }

  private hasChild(view: View): boolean {
    return this.getChildIndex(view) >= 0;
  }

  protected _bringToFront(view: View): void {
    const idx = this._children.indexOf(view);
    if (idx > -1 && idx < this._children.length - 1) {
      this._children.splice(idx, 1);
      this._children.push(view);
    }
    (view.nativeViewProtected as { bringToFront?: () => void } | undefined)?.bringToFront?.();
  }

  protected _initShadeCover(view: View, shadeOption: ShadeCoverOptions): void {
    applyTransformState(view, {
      ...defaultShadeCoverOptions.animation!.enterFrom!,
      ...shadeOption?.animation?.enterFrom,
    });
  }

  protected _updateShadeCover(view: View, shadeOption: ShadeCoverOptions): Promise<void> {
    const options = { ...defaultShadeCoverOptions, ...shadeOption };
    const enterFrom = options.animation?.enterFrom;
    const isGradient = typeof options.color === 'string' && options.color.startsWith('linear-gradient');
    if (isGradient && options.color) {
      if (view.backgroundColor !== undefined) view.backgroundColor = undefined as unknown as string;
      view.backgroundImage = LinearGradient.parse(options.color) as unknown as string;
    } else if (view.backgroundImage !== undefined) {
      view.backgroundImage = undefined as unknown as string;
    }

    const def = buildTransitionDefinition(
      view,
      defaultShadeCoverOptions.animation!.enterFrom!,
      {
        translateX: 0,
        translateY: 0,
        scaleX: 1,
        scaleY: 1,
        rotate: 0,
        opacity: options.opacity ?? defaultShadeCoverOptions.opacity ?? 0.5,
        duration: enterFrom?.duration,
        curve: enterFrom?.curve,
      },
      !isGradient && options.color ? { backgroundColor: options.color } : undefined,
    );
    return this.playToEnd(view, new Animation([def])).then(() => undefined);
  }

  protected _closeShadeCover(view: View, shadeOptions: ShadeCoverOptions): Promise<void> {
    const def = buildTransitionDefinition(
      view,
      defaultShadeCoverOptions.animation!.exitTo!,
      shadeOptions?.animation?.exitTo,
    );
    return this.playToEnd(view, new Animation([def])).then(() => undefined);
  }

  protected _cleanupPlatformShadeCover(): void {
    // Platform-specific cleanup hook
  }
}

export class RootLayout extends RootLayoutBase {
  override insertChild(view: ViewBase, atIndex: number): void {
    super.insertChild(view, atIndex);
    if (view instanceof View && !hasGestureObservers(view)) {
      const nativeView = view.nativeViewProtected as
        | { setOnTouchListener?: (listener: unknown) => void }
        | undefined;
      const OnTouchListener = (globalThis as Record<string, any>).android?.view?.View?.OnTouchListener;
      if (nativeView?.setOnTouchListener && typeof OnTouchListener === 'function') {
        nativeView.setOnTouchListener(new OnTouchListener({ onTouch: () => true }));
      }
    }
  }

  override removeChild(view: ViewBase): void {
    if (view instanceof View) {
      this._cancelActiveAnimation(view);
      if (hasGestureObservers(view)) {
        (view.nativeViewProtected as { setOnTouchListener?: (l: unknown) => void } | undefined)?.setOnTouchListener?.(null);
      }
    }
    super.removeChild(view);
  }
}
