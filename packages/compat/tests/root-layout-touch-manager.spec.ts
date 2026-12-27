import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  Animation,
  Builder,
  GestureEvents,
  GestureTypes,
  GridLayout,
  Label,
  LinearGradient,
  RootLayout,
  StackLayout,
  TouchAnimationTypes,
  TouchManager,
  View,
  defaultShadeCoverOptions,
  getRootLayout,
  getRootLayoutById,
} from '../src/index.js';

function resetTouchManager(): void {
  TouchManager.enableGlobalTapAnimations = false;
  TouchManager.enableGlobalHoverWhereTap = false;
  TouchManager.animations = undefined;
  TouchManager.touchAnimationDefinitions = [];
  TouchManager.visionHoverOptions = {};
  TouchManager.visionHoverStyleCache = {};
}

describe('RootLayout (@nativescript/core 9.2.2 compat)', () => {
  const createdRoots: RootLayout[] = [];

  function createLoadedRoot(id?: string): RootLayout {
    const root = new RootLayout();
    if (id) {
      root.id = id;
    }
    root.onLoaded();
    createdRoots.push(root);
    return root;
  }

  afterEach(() => {
    Animation.rejectOnCancel = false;
    while (createdRoots.length > 0) {
      const root = createdRoots.pop()!;
      root.onUnloaded();
      root.disposeNativeView();
    }
    resetTouchManager();
  });

  it('registers and unregisters via getRootLayout() and getRootLayoutById()', () => {
    expect(getRootLayout()).toBeNull();
    expect(getRootLayoutById('primary')).toBeUndefined();

    const first = createLoadedRoot('primary');
    const second = createLoadedRoot('secondary');

    expect(getRootLayout()).toBe(first);
    expect(getRootLayoutById('primary')).toBe(first);
    expect(getRootLayoutById('secondary')).toBe(second);
    expect(getRootLayoutById('missing')).toBeUndefined();

    first.onUnloaded();
    expect(getRootLayout()).toBe(second);
    expect(getRootLayoutById('primary')).toBeUndefined();

    // Native lifecycle registration works even without onLoaded()
    const nativeOnly = new RootLayout();
    nativeOnly.id = 'native-only';
    nativeOnly.initNativeView();
    createdRoots.push(nativeOnly);
    expect(getRootLayoutById('native-only')).toBe(nativeOnly);
    nativeOnly.disposeNativeView();
    expect(getRootLayoutById('native-only')).toBeUndefined();
  });

  it('parses <RootLayout> via XML Builder', () => {
    const parsed = Builder.parse('<RootLayout id="xmlRoot"><Label text="Base" /></RootLayout>');
    expect(parsed).toBeInstanceOf(RootLayout);
    expect(parsed.id).toBe('xmlRoot');
    expect(parsed.getChildrenCount()).toBe(1);
  });

  it('validates arguments on open, close, and bringToFront', async () => {
    const root = createLoadedRoot();
    const popup = new Label();

    await expect(root.open(null as unknown as View)).rejects.toThrow(/Invalid open view/);
    await expect(root.close(null as unknown as View)).rejects.toThrow(/Invalid close view/);
    await expect(root.close(popup)).rejects.toThrow(/not found/);
    await expect(root.bringToFront(null as unknown as View)).rejects.toThrow(/Invalid bringToFront view/);
    await expect(root.bringToFront(popup)).rejects.toThrow(/not a child/);

    await root.open(popup, { animation: { enterFrom: { duration: 0 } } });
    await expect(root.open(popup)).rejects.toThrow(/already been added/);
    await expect(root.bringToFront(popup)).rejects.toThrow(/already the topmost/);
  });

  it('opens and closes popups with animations, events, and topmost tracking', async () => {
    const root = createLoadedRoot();
    const baseContent = new StackLayout();
    root.addChild(baseContent);

    const popup = new Label();
    const events: string[] = [];
    popup.on('opened', () => events.push('opened'));
    popup.on('closed', () => events.push('closed'));

    await root.open(popup, {
      animation: {
        enterFrom: { opacity: 0, translateY: 80, scaleX: 0.9, scaleY: 0.9, rotate: 5, duration: 15 },
        exitTo: { opacity: 0, translateY: 100, duration: 15 },
      },
    });

    expect(events).toEqual(['opened']);
    expect(root.topmost()).toBe(popup);
    expect(popup.opacity).toBe(1);
    expect(popup.translateY).toBe(0);
    expect(popup.scaleX).toBe(1);
    expect(popup.scaleY).toBe(1);
    expect(popup.rotate).toBe(0);
    expect(root.getChildIndex(popup)).toBe(1);

    await root.close(popup);
    expect(events).toEqual(['opened', 'closed']);
    expect(root.topmost()).toBeNull();
    expect(root.getChildIndex(popup)).toBe(-1);
    expect(root.getChildrenCount()).toBe(1);
  });

  it('manages shade cover layering, gradient/solid colors, restoration, ignoreShadeRestore, and tapToClose', async () => {
    const root = createLoadedRoot();
    const base = new GridLayout();
    root.addChild(base);

    const popup1 = new Label();
    const popup2 = new Label();

    await root.open(popup1, {
      shadeCover: {
        color: '#112233',
        opacity: 0.4,
        tapToClose: true,
        animation: { enterFrom: { duration: 0 }, exitTo: { duration: 0 } },
      },
      animation: { enterFrom: { duration: 0 }, exitTo: { duration: 0 } },
    });

    const shade = root.getShadeCover();
    expect(shade).not.toBeNull();
    // Shade cover sits above base content (0) and right below first popup (2)
    expect(root.getChildIndex(base)).toBe(0);
    expect(root.getChildIndex(shade!)).toBe(1);
    expect(root.getChildIndex(popup1)).toBe(2);
    expect(shade!.opacity).toBeCloseTo(0.4, 3);

    // Second popup reuses the single shade cover and updates it to a linear-gradient
    await root.open(popup2, {
      shadeCover: {
        color: 'linear-gradient(to bottom, #000000, #333333)',
        opacity: 0.75,
        tapToClose: false,
        animation: { enterFrom: { duration: 0 }, exitTo: { duration: 0 } },
      },
      animation: { enterFrom: { duration: 0 }, exitTo: { duration: 0 } },
    });

    expect(root.getShadeCover()).toBe(shade);
    expect(shade!.backgroundImage).toBeInstanceOf(LinearGradient);
    expect(shade!.opacity).toBeCloseTo(0.75, 3);

    // tapToClose is false, so tapping shade cover does not close popups
    shade!.notify({ eventName: 'tap', object: shade! });
    await new Promise((r) => setTimeout(r, 10));
    expect(root.topmost()).toBe(popup2);

    // Closing popup2 restores popup1's shade cover options (including tapToClose: true)
    await root.close(popup2);
    expect(root.getShadeCover()).toBe(shade);
    expect(shade!.backgroundImage).toBeUndefined();
    expect(shade!.opacity).toBeCloseTo(0.4, 3);

    // Tapping shade cover now triggers closeAll()
    shade!.notify({ eventName: 'tap', object: shade! });
    await new Promise((r) => setTimeout(r, 20));
    expect(root.topmost()).toBeNull();
    expect(root.getShadeCover()).toBeNull();
    expect(defaultShadeCoverOptions.opacity).toBe(0.5);
  });

  it('respects ignoreShadeRestore and supports closeAll and _onLivesync', async () => {
    const root = createLoadedRoot();
    const p1 = new Label();
    const p2 = new Label();

    expect(root._onLivesync()).toBe(false);

    await root.open(p1, {
      shadeCover: { opacity: 0.3, animation: { enterFrom: { duration: 0 }, exitTo: { duration: 0 } } },
      animation: { enterFrom: { duration: 0 }, exitTo: { duration: 0 } },
    });
    await root.open(p2, {
      shadeCover: {
        opacity: 0.7,
        ignoreShadeRestore: true,
        animation: { enterFrom: { duration: 0 }, exitTo: { duration: 0 } },
      },
      animation: { enterFrom: { duration: 0 }, exitTo: { duration: 0 } },
    });

    await root.close(p2);
    // Because ignoreShadeRestore is true, closing p2 closes the shade cover even though p1 remains
    expect(root.getShadeCover()).toBeNull();
    expect(root.topmost()).toBe(p1);

    expect(root._onLivesync()).toBe(true);
    await new Promise((r) => setTimeout(r, 15));
    expect(root.topmost()).toBeNull();
  });

  it('brings a popup to front (unanimated and animated) and calls native bringToFront', async () => {
    const root = createLoadedRoot();
    const p1 = new Label();
    const p2 = new Label();
    const nativeBringToFront = vi.fn();
    p1.nativeViewProtected = { bringToFront: nativeBringToFront };

    await root.open(p1, {
      animation: {
        enterFrom: { opacity: 0, duration: 10 },
        exitTo: { opacity: 0, duration: 10 },
      },
    });
    await root.open(p2, {
      animation: {
        enterFrom: { opacity: 0, duration: 10 },
        exitTo: { opacity: 0, duration: 10 },
      },
    });

    expect(root.topmost()).toBe(p2);
    await root.bringToFront(p1, false);
    expect(root.topmost()).toBe(p1);
    expect(root.getChildIndex(p1)).toBe(root.getChildrenCount() - 1);
    expect(nativeBringToFront).toHaveBeenCalledTimes(1);

    await root.bringToFront(p2, true);
    expect(root.topmost()).toBe(p2);
    expect(p2.opacity).toBe(1);
  });

  it('settles open/close cleanly under Animation.rejectOnCancel = true (9.2.2 regressions)', async () => {
    Animation.rejectOnCancel = true;
    const root = createLoadedRoot();
    const host = new GridLayout();
    host.addChild(root);
    host.onLoaded();

    // 1. Closing while opening settles both
    const p1 = new Label();
    const opened1 = root.open(p1, {
      animation: {
        enterFrom: { opacity: 0, translateY: 100, duration: 150 },
        exitTo: { opacity: 0, translateY: 100, duration: 20 },
      },
    });
    await new Promise((r) => setTimeout(r, 25));
    await Promise.all([opened1, root.close(p1)]);
    expect(root.getChildIndex(p1)).toBe(-1);

    // 2. Removing popup mid-exit-animation finishes close
    const p2 = new Label();
    await root.open(p2, {
      animation: {
        enterFrom: { opacity: 0, duration: 10 },
        exitTo: { opacity: 0, duration: 120 },
      },
    });
    const closed2 = root.close(p2);
    root.removeChild(p2);
    await closed2;
    expect(root.getChildIndex(p2)).toBe(-1);

    // 3. Tearing down RootLayout mid-exit-animation removes popup and finishes close
    const p3 = new Label();
    await root.open(p3, {
      animation: {
        enterFrom: { opacity: 0, duration: 10 },
        exitTo: { opacity: 0, duration: 120 },
      },
    });
    const closed3 = root.close(p3);
    host.removeChild(root);
    await closed3;
    expect(root.getChildIndex(p3)).toBe(-1);
  });

  it('attaches Android OnTouchListener to block pass-through taps when Android globals exist', () => {
    const g = globalThis as Record<string, any>;
    const prevAndroid = g.android;
    const setOnTouchListener = vi.fn();
    g.android = {
      view: {
        View: {
          OnTouchListener: class MockOnTouchListener {
            impl: { onTouch: () => boolean };
            constructor(impl: { onTouch: () => boolean }) {
              this.impl = impl;
            }
          },
        },
      },
    };
    try {
      const root = createLoadedRoot();
      const child = new Label();
      child.nativeViewProtected = { setOnTouchListener };
      root.insertChild(child, 0);
      expect(setOnTouchListener).toHaveBeenCalledTimes(1);
      const listenerArg = setOnTouchListener.mock.calls[0]![0];
      expect(listenerArg.impl.onTouch()).toBe(true);
    } finally {
      g.android = prevAndroid;
    }
  });
});

describe('TouchManager (@nativescript/core 9.2.2 compat)', () => {
  afterEach(() => {
    resetTouchManager();
  });

  it('triggers global down/up function animations via touch events and is idempotent across reloads', () => {
    const calls: string[] = [];
    TouchManager.animations = {
      down: (v) => calls.push(`down:${v.id}`),
      up: (v) => calls.push(`up:${v.id}`),
    };

    const view = new Label();
    view.id = 'btn1';
    TouchManager.addAnimations(view);
    // Calling addAnimations again (e.g. on reload) must not double-wire handlers
    TouchManager.addAnimations(view);

    view.notify({ eventName: 'touch', object: view, action: 'down' });
    view.notify({ eventName: 'touch', object: view, action: 'up' });
    view.notify({ eventName: 'touch', object: view, action: 'cancel' });

    expect(calls).toEqual(['down:btn1', 'up:btn1', 'up:btn1']);
  });

  it('wires down and up directions independently when a direction is added on a later load', () => {
    const calls: string[] = [];
    const view = new Label();
    view.touchAnimation = {
      down: () => calls.push('down'),
    };
    TouchManager.addAnimations(view);

    view.notify({ eventName: 'touch', object: view, action: 'down' });
    view.notify({ eventName: 'touch', object: view, action: 'up' });
    expect(calls).toEqual(['down']);

    // Add `up` direction before second load and call addAnimations again
    view.touchAnimation = {
      down: () => calls.push('down'),
      up: () => calls.push('up'),
    };
    TouchManager.addAnimations(view);

    view.notify({ eventName: 'touch', object: view, action: 'down' });
    view.notify({ eventName: 'touch', object: view, action: 'up' });
    expect(calls).toEqual(['down', 'down', 'up']);
  });

  it('prefers instance touchAnimation over global TouchManager.animations and falls back per-direction', () => {
    const calls: string[] = [];
    TouchManager.animations = {
      down: () => calls.push('global-down'),
      up: () => calls.push('global-up'),
    };

    const view = new Label();
    view.touchAnimation = {
      down: () => calls.push('instance-down'),
    };
    TouchManager.addAnimations(view);

    view.notify({ eventName: 'touch', object: view, action: 'down' });
    view.notify({ eventName: 'touch', object: view, action: 'up' });
    expect(calls).toEqual(['instance-down', 'global-up']);
  });

  it('auto-wires views with tap listeners when enableGlobalTapAnimations is true unless ignored', () => {
    const calls: string[] = [];
    TouchManager.enableGlobalTapAnimations = true;
    TouchManager.animations = {
      down: (v) => calls.push(`down:${v.id}`),
      up: (v) => calls.push(`up:${v.id}`),
    };

    const tappable = new Label();
    tappable.id = 'tap-ok';
    tappable.on('tap', () => {});
    tappable.onLoaded();

    const ignored = new Label();
    ignored.id = 'tap-ignored';
    ignored.ignoreTouchAnimation = true;
    ignored.on('tap', () => {});
    ignored.onLoaded();

    const plain = new Label();
    plain.id = 'no-tap';
    plain.onLoaded();

    for (const v of [tappable, ignored, plain]) {
      v.notify({ eventName: 'touch', object: v, action: 'down' });
      v.notify({ eventName: 'touch', object: v, action: 'up' });
    }

    expect(calls).toEqual(['down:tap-ok', 'up:tap-ok']);
  });

  it('caches AnimationDefinition instances, cancels opposing animations, and cleans up on disposeNativeView', async () => {
    TouchManager.animations = {
      down: { scale: { x: 0.92, y: 0.92 }, opacity: 0.7, duration: 0 },
      up: { scale: { x: 1, y: 1 }, opacity: 1, duration: 0 },
    };

    const view = new Label();
    view.touchAnimation = true;
    view.onLoaded();

    const downEvents: string[] = [];
    view.on(GestureEvents.touchDown, () => downEvents.push('touchDown'));
    view.on(GestureEvents.touchUp, () => downEvents.push('touchUp'));

    view.notify({ eventName: 'touch', object: view, action: 'down' });
    expect(view.scaleX).toBeCloseTo(0.92, 3);
    expect(view.opacity).toBeCloseTo(0.7, 3);
    expect(TouchManager.touchAnimationDefinitions.length).toBe(1);
    const downEntry = TouchManager.touchAnimationDefinitions[0]!;
    expect(downEntry.type).toBe(TouchAnimationTypes.down);

    view.notify({ eventName: 'touch', object: view, action: 'up' });
    expect(view.scaleX).toBe(1);
    expect(view.opacity).toBe(1);
    expect(TouchManager.touchAnimationDefinitions.length).toBe(2);

    // Re-triggering down reuses the existing Animation instance instead of duplicating
    view.notify({ eventName: 'touch', object: view, action: 'down' });
    expect(TouchManager.touchAnimationDefinitions.length).toBe(2);
    expect(TouchManager.touchAnimationDefinitions[0]!.animation).toBe(downEntry.animation);
    expect(downEvents).toEqual(['touchDown', 'touchUp', 'touchDown']);

    // disposeNativeView removes cached definitions for that view
    view.disposeNativeView();
    expect(TouchManager.touchAnimationDefinitions).toEqual([]);
  });

  it('supports TouchManager.startAnimationForType directly and GestureTypes.tap observer detection', () => {
    const calls: string[] = [];
    TouchManager.enableGlobalTapAnimations = true;
    TouchManager.animations = {
      down: () => calls.push('down'),
    };

    const view = new Label();
    view.observe(GestureTypes.tap, () => {});
    view.onLoaded();
    view.notify({ eventName: 'touch', object: view, action: 'down' });
    TouchManager.startAnimationForType(view, TouchAnimationTypes.down);

    expect(calls).toEqual(['down', 'down']);
  });
});
