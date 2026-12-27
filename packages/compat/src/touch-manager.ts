/**
 * `@nativescript/core/ui/gestures/touch-manager`-compatible `TouchManager`,
 * `TouchAnimationTypes`, `TouchControlHandler`, and view touch-animation properties.
 *
 * Matches `@nativescript/core@9.2.2` semantics: per-view symbol-keyed wiring state
 * (zero global leaks, idempotent across reloads, independent down/up tracking),
 * automatic cleanup on `disposeNativeView`, and `View.prototype.onLoaded` hook via
 * `ensureViewTouchManagerSupport()`.
 */

import { Animation, type AnimationDefinition } from './animation.js';
import {
  GestureEvents,
  GestureStateTypes,
  GestureTypes,
  type GestureEventDataWithState,
  type TouchGestureEventData,
} from './gestures.js';
import type { EventData } from './observable.js';
import { Property, booleanConverter } from './properties.js';
import { View } from './view.js';

export type TouchAnimationFn = (view: View) => void;

export type TouchAnimationOptions = {
  up?: TouchAnimationFn | AnimationDefinition | undefined;
  down?: TouchAnimationFn | AnimationDefinition | undefined;
};

export enum TouchAnimationTypes {
  up = 'up',
  down = 'down',
}

export type VisionHoverEffect = 'automatic' | 'highlight' | 'lift';
export type VisionHoverShape = 'circle' | 'rect';
export type VisionHoverOptions = {
  effect: VisionHoverEffect;
  shape?: VisionHoverShape | undefined;
  shapeCornerRadius?: number | undefined;
};

export interface TouchAnimationEntry {
  view: View;
  animation: Animation;
  type: TouchAnimationTypes;
}

interface ViewTouchState {
  down?: boolean;
  up?: boolean;
  gesture?: boolean;
  disposeHook?: boolean;
  handler?: any;
  nativeDown?: boolean;
  nativeUp?: boolean;
}

const touchStateSymbol = Symbol('touchState');

function getTouchState(view: View): ViewTouchState {
  const holder = view as unknown as Record<symbol, ViewTouchState | undefined>;
  let state = holder[touchStateSymbol];
  if (!state) {
    state = {};
    holder[touchStateSymbol] = state;
  }
  return state;
}

function isObjectValue(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object';
}

function isFunctionValue(value: unknown): value is (...args: any[]) => unknown {
  return typeof value === 'function';
}

function isApplePlatform(): boolean {
  const g = globalThis as Record<string, unknown>;
  return Boolean(g.__APPLE__);
}

function isVisionOsPlatform(): boolean {
  const g = globalThis as Record<string, unknown>;
  return Boolean(g.__VISIONOS__);
}

/**
 * Manage interactivity in your apps easily with TouchManager.
 * Store reusable down/up animation settings for touches as well as optionally enable
 * automatic tap (down/up) animations for your app.
 */
export class TouchManager {
  /**
   * Enable animations for all tap bindings in the UI.
   */
  static enableGlobalTapAnimations = false;

  /**
   * (visionOS Only) Enable hoverStyle for all tap bindings in the UI.
   */
  static enableGlobalHoverWhereTap = false;

  /**
   * Define reusable hover styles keyed by name to use throughout your UI.
   */
  static visionHoverOptions: Record<string, VisionHoverOptions> = {};

  /**
   * Used internally - defines reusable UIHoverStyle instances on visionOS.
   */
  static visionHoverStyleCache: Record<string, any> = {};

  /**
   * Define reusable touch animations to use on views with `touchAnimation` defined
   * or with `enableGlobalTapAnimations` on.
   */
  static animations: TouchAnimationOptions | undefined = undefined;

  /**
   * @deprecated No longer populated. The native touch handler (iOS only) is kept with
   * its view and released with it.
   */
  static touchHandlers: Array<{ view: View; handler: any }> = [];

  /**
   * Cached `Animation` instances created from `AnimationDefinition` touch animations
   * for cancelling in-progress animations and reusing instances per view/type.
   */
  static touchAnimationDefinitions: TouchAnimationEntry[] = [];

  /**
   * Adds touch animations to a view based upon its `touchAnimation` property or
   * `TouchManager.animations`. Safe to call across multiple `onLoaded` cycles.
   */
  static addAnimations(view: View): void {
    if (!view) {
      return;
    }
    const viewTouchAnim = isObjectValue(view.touchAnimation)
      ? (view.touchAnimation as TouchAnimationOptions)
      : undefined;
    const handleDown = viewTouchAnim?.down || TouchManager.animations?.down;
    const handleUp = viewTouchAnim?.up || TouchManager.animations?.up;

    const state = getTouchState(view);
    const wireDown = Boolean(handleDown) && !state.down;
    const wireUp = Boolean(handleUp) && !state.up;
    if (wireDown) {
      state.down = true;
    }
    if (wireUp) {
      state.up = true;
    }

    const iosView = view.ios as
      | { addTargetActionForControlEvents?: (...args: any[]) => void }
      | undefined;

    if (isApplePlatform()) {
      if (iosView?.addTargetActionForControlEvents) {
        if (!state.handler && TouchControlHandler) {
          state.handler = TouchControlHandler.initWithOwner(new WeakRef(view));
        }
        if (handleDown && !state.nativeDown && state.handler) {
          state.nativeDown = true;
          iosView.addTargetActionForControlEvents(state.handler, GestureEvents.touchDown, 1 | 16);
        }
        if (handleUp && !state.nativeUp && state.handler) {
          state.nativeUp = true;
          iosView.addTargetActionForControlEvents(
            state.handler,
            GestureEvents.touchUp,
            32 | 256 | 64 | 128,
          );
        }
        if (wireDown) {
          view.on(GestureEvents.touchDown, () => {
            TouchManager.startAnimationForType(view, TouchAnimationTypes.down);
          });
        }
        if (wireUp) {
          view.on(GestureEvents.touchUp, () => {
            TouchManager.startAnimationForType(view, TouchAnimationTypes.up);
          });
        }
      } else if ((state.down || state.up) && !state.gesture) {
        state.gesture = true;
        view.on(GestureEvents.gestureAttached, (args: any) => {
          if (args?.type === GestureTypes.longPress && args.ios) {
            args.ios.minimumPressDuration = args.object?.touchDelay || 0;
          }
        });
        view.on(GestureTypes[GestureTypes.longPress], (args: GestureEventDataWithState) => {
          switch (args.state) {
            case GestureStateTypes.began:
              if (state.down) {
                TouchManager.startAnimationForType(args.view ?? view, TouchAnimationTypes.down);
              }
              break;
            case GestureStateTypes.cancelled:
            case GestureStateTypes.ended:
              if (state.up) {
                TouchManager.startAnimationForType(args.view ?? view, TouchAnimationTypes.up);
              }
              break;
          }
        });
      }
    } else {
      if ((state.down || state.up) && !state.gesture) {
        state.gesture = true;
        view.on(GestureTypes[GestureTypes.touch], (args: TouchGestureEventData) => {
          switch (args.action) {
            case 'down':
              if (state.down) {
                view.notify({
                  eventName: GestureEvents.touchDown,
                  object: view,
                  data: args.android,
                } as EventData & { data: unknown });
              }
              break;
            case 'up':
            case 'cancel':
              if (state.up) {
                view.notify({
                  eventName: GestureEvents.touchUp,
                  object: view,
                  data: args.android,
                } as EventData & { data: unknown });
              }
              break;
          }
        });
      }
      if (wireDown) {
        view.on(GestureEvents.touchDown, () => {
          TouchManager.startAnimationForType(view, TouchAnimationTypes.down);
        });
      }
      if (wireUp) {
        view.on(GestureEvents.touchUp, () => {
          TouchManager.startAnimationForType(view, TouchAnimationTypes.up);
        });
      }
    }

    if (state.disposeHook) {
      return;
    }
    state.disposeHook = true;
    view.on('disposeNativeView', (args: EventData) => {
      state.handler = undefined;
      state.nativeDown = false;
      state.nativeUp = false;
      TouchManager.touchAnimationDefinitions = (
        TouchManager.touchAnimationDefinitions ?? []
      ).filter((d) => d.view !== args.object);
    });
  }

  static startAnimationForType(view: View, type: TouchAnimationTypes): void {
    if (!view) {
      return;
    }

    const animate = (definition: AnimationDefinition | TouchAnimationFn | undefined): void => {
      if (!definition) {
        return;
      }
      if (isFunctionValue(definition)) {
        definition(view);
        return;
      }

      if (!TouchManager.touchAnimationDefinitions) {
        TouchManager.touchAnimationDefinitions = [];
      }

      let touchAnimation: Animation | undefined;
      for (const d of TouchManager.touchAnimationDefinitions) {
        if (d.view === view && d.animation) {
          d.animation.cancel();
          if (d.type === type) {
            touchAnimation = d.animation;
          }
        }
      }

      if (!touchAnimation) {
        touchAnimation = new Animation([
          {
            target: view,
            ...definition,
          },
        ]);
        TouchManager.touchAnimationDefinitions.push({
          view,
          type,
          animation: touchAnimation,
        });
      }
      touchAnimation.play().catch(() => {});
    };

    // Always prefer instance-defined touchAnimation over global TouchManager.animations
    if (isObjectValue(view.touchAnimation) && (view.touchAnimation as TouchAnimationOptions)[type]) {
      animate((view.touchAnimation as TouchAnimationOptions)[type]);
    } else if (TouchManager.animations?.[type]) {
      animate(TouchManager.animations[type]);
    }
  }

  /**
   * Adds visionOS hover styles to views based upon their `visionHoverStyle` property.
   */
  static addHoverStyle(view: View): void {
    const iosView = view?.ios as Record<string, any> | undefined;
    if (!isVisionOsPlatform() || !iosView) {
      return;
    }

    if (!TouchManager.visionHoverOptions) {
      TouchManager.visionHoverOptions = {};
    }
    if (!TouchManager.visionHoverOptions['default']) {
      TouchManager.visionHoverOptions['default'] = { effect: 'automatic' };
    }
    if (!TouchManager.visionHoverStyleCache) {
      TouchManager.visionHoverStyleCache = {};
    }

    const g = globalThis as Record<string, any>;
    const createHoverStyleFromOptions = (options: VisionHoverOptions): any => {
      let effect: any;
      switch (options.effect) {
        case 'automatic':
          effect = g.UIHoverAutomaticEffect?.effect?.();
          break;
        case 'highlight':
          effect = g.UIHoverHighlightEffect?.effect?.();
          break;
        case 'lift':
          effect = g.UIHoverLiftEffect?.effect?.();
          break;
      }
      let shape: any;
      switch (options.shape) {
        case 'circle':
          shape = g.UIShape?.circleShape;
          break;
        case 'rect':
          shape = options.shapeCornerRadius
            ? g.UIShape?.rectShapeWithCornerRadius?.(options.shapeCornerRadius)
            : g.UIShape?.rectShape;
          break;
      }
      return g.UIHoverStyle?.styleWithEffectShape?.(effect, shape);
    };

    if (!TouchManager.visionHoverStyleCache['default']) {
      TouchManager.visionHoverStyleCache['default'] = createHoverStyleFromOptions(
        TouchManager.visionHoverOptions['default'] ?? { effect: 'automatic' },
      );
    }

    if (typeof view.visionHoverStyle === 'string') {
      iosView.hoverStyle =
        TouchManager.visionHoverStyleCache[view.visionHoverStyle] ||
        TouchManager.visionHoverStyleCache['default'];
    } else {
      iosView.hoverStyle = TouchManager.visionHoverStyleCache['default'];
    }
  }
}

export let TouchControlHandler:
  | {
      initWithOwner: (owner: WeakRef<View>) => any;
    }
  | undefined;

export const touchAnimationProperty = new Property<View, boolean | TouchAnimationOptions>({
  name: 'touchAnimation',
  valueConverter(value: unknown): boolean | TouchAnimationOptions {
    if (isObjectValue(value)) {
      return value as TouchAnimationOptions;
    }
    return booleanConverter(String(value));
  },
});

export const ignoreTouchAnimationProperty = new Property<View, boolean>({
  name: 'ignoreTouchAnimation',
  defaultValue: false,
  valueConverter: booleanConverter,
});

export const touchDelayProperty = new Property<View, number>({
  name: 'touchDelay',
  valueConverter: (v: string) => Number.parseFloat(v),
});

export const visionHoverStyleProperty = new Property<View, string>({
  name: 'visionHoverStyle',
});

export const visionIgnoreHoverStyleProperty = new Property<View, boolean>({
  name: 'visionIgnoreHoverStyle',
  defaultValue: false,
  valueConverter: booleanConverter,
});

let viewTouchManagerSupportInstalled = false;

/**
 * Idempotently registers touch-animation properties and hooks `View.prototype.onLoaded`
 * and `View.prototype.disposeNativeView` so `TouchManager.enableGlobalTapAnimations`
 * and per-view `touchAnimation` work seamlessly without modifying `view.ts`.
 */
export function ensureViewTouchManagerSupport(): void {
  if (viewTouchManagerSupportInstalled) {
    return;
  }
  viewTouchManagerSupportInstalled = true;

  touchAnimationProperty.register(View);
  ignoreTouchAnimationProperty.register(View);
  touchDelayProperty.register(View);
  visionHoverStyleProperty.register(View);
  visionIgnoreHoverStyleProperty.register(View);

  const proto = View.prototype as unknown as Record<string, unknown>;

  const baseOnLoaded = proto['onLoaded'] as ((this: View) => void) | undefined;
  proto['onLoaded'] = function viewTouchManagerOnLoaded(this: View): void {
    if (!this.isLoaded) {
      const hasTap =
        this.hasListeners('tap') ||
        this.hasListeners('tapChange') ||
        Boolean(this.getGestureObservers?.(GestureTypes.tap)?.length);
      const enableTapAnimations = TouchManager.enableGlobalTapAnimations && hasTap;
      if (!this.ignoreTouchAnimation && (this.touchAnimation || enableTapAnimations)) {
        TouchManager.addAnimations(this);
      }
      if (isVisionOsPlatform()) {
        const enableHoverStyle = TouchManager.enableGlobalHoverWhereTap && hasTap;
        if (!this.visionIgnoreHoverStyle && (this.visionHoverStyle || enableHoverStyle)) {
          TouchManager.addHoverStyle(this);
        }
      }
    }
    if (typeof baseOnLoaded === 'function') {
      baseOnLoaded.call(this);
    }
  };

  const baseDisposeNativeView = proto['disposeNativeView'] as ((this: View) => void) | undefined;
  proto['disposeNativeView'] = function viewTouchManagerDisposeNativeView(this: View): void {
    if (this.hasListeners('disposeNativeView')) {
      this.notify({ eventName: 'disposeNativeView', object: this });
    }
    if (typeof baseDisposeNativeView === 'function') {
      baseDisposeNativeView.call(this);
    }
  };
}

ensureViewTouchManagerSupport();

declare module './view.js' {
  interface View {
    touchAnimation?: boolean | TouchAnimationOptions | undefined;
    ignoreTouchAnimation?: boolean | undefined;
    touchDelay?: number | undefined;
    visionHoverStyle?: string | undefined;
    visionIgnoreHoverStyle?: boolean | undefined;
  }
}
