import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  Application,
  Color,
  Device,
  Utils,
  createDevApi,
  installDevApi,
  isApple,
  isIOS,
  isTvOS,
  isVisionOS,
  knownFolders,
  notifyExit,
  openURLEvent,
  platformNames,
  resetPlatformInfo,
  setPlatformInfo,
  uninstallDevApi,
  type DevApiWindowLike,
} from '@ns-experiment/core';
import {
  ActionBar,
  ActionItem,
  Animation,
  AnimationCurve,
  CoreTypes,
  CssScope,
  Label,
  NavigationButton,
  StackLayout,
  View,
  actionItemAccessibilityIdentifierProperty,
  actionItemAccessibilityLabelProperty,
  addTaggedAdditionalCSS,
  applyCss,
  clearMediaQueryCache,
  clearTaggedAdditionalCSS,
  createCancelError,
  getPhysicalTextAlignment,
  getTextAlignmentDirection,
  isCancelError,
  parseCss,
  parseLayerImport,
  replaceTaggedAdditionalCSS,
  setAnimationClock,
  setColorConstructor,
  setCssFileLoader,
  stepCompatAnimations,
  type AnimationClock,
  type ExternalColorConstructor,
} from '../src/index.js';

function createManualClock(): AnimationClock {
  let now = 0;
  let nextId = 1;
  return {
    now: () => now,
    schedule: () => nextId++,
    cancel: () => {},
  };
}

beforeEach(() => {
  setAnimationClock(createManualClock());
  setColorConstructor(Color as unknown as ExternalColorConstructor);
  clearMediaQueryCache();
});

afterEach(() => {
  Animation.rejectOnCancel = false;
  setAnimationClock(null);
  setColorConstructor(null);
  setCssFileLoader(null);
  clearMediaQueryCache();
  clearTaggedAdditionalCSS();
  resetPlatformInfo();
  Application.reset();
  uninstallDevApi();
});

describe('NativeScript 9.2.2 Parity: Animation static rejectOnCancel, CancelError, & Teardown', () => {
  it('supports static Animation.rejectOnCancel, explicit definition false override, and AbortError', async () => {
    const err = createCancelError();
    expect(err).toBeInstanceOf(Error);
    expect(err.name).toBe('AbortError');
    expect(isCancelError(err)).toBe(true);
    expect(isCancelError(new Error('other'))).toBe(false);
    expect(isCancelError(null)).toBe(false);

    Animation.rejectOnCancel = true;
    const box = new View();
    box.opacity = 1;

    const anim = new Animation([{ target: box, opacity: 0, duration: 200, curve: AnimationCurve.linear }]);
    expect(anim.rejectOnCancel).toBe(true);
    const p = anim.play();
    stepCompatAnimations(50);
    anim.cancel();

    let caught: unknown;
    try {
      await p;
    } catch (e) {
      caught = e;
    }
    expect(isCancelError(caught)).toBe(true);

    // Explicit per-definition rejectOnCancel: false overrides static true
    const optOut = new Animation([
      { target: box, opacity: 0.5, duration: 200, curve: AnimationCurve.linear, rejectOnCancel: false },
    ]);
    expect(optOut.rejectOnCancel).toBe(false);
    const p2 = optOut.play();
    stepCompatAnimations(40);
    optOut.cancel();
    await expect(p2).resolves.toBeUndefined();
  });

  it('stops single and multi-step sequential animations during View._tearDownUI without leaking step 2', async () => {
    Animation.rejectOnCancel = true;
    const box = new View();
    box.opacity = 1;
    box.translateX = 0;

    const seq = new Animation(
      [
        { target: box, opacity: 0.25, duration: 200, curve: AnimationCurve.linear },
        { target: box, translate: { x: 100, y: 0 }, duration: 200, curve: AnimationCurve.linear },
      ],
      true,
    );
    const p = seq.play();
    stepCompatAnimations(50);

    box._tearDownUI(true);
    await expect(p).resolves.toBeUndefined();
    expect(seq.isPlaying).toBe(false);
    expect(box.opacity).toBeCloseTo(0.25, 5);

    // Advancing clock must NOT run leaked step 2
    stepCompatAnimations(500);
    expect(box.translateX).toBe(0);
  });
});

describe('NativeScript 9.2.2 Parity: CSS @import layer(...) & replaceTaggedAdditionalCSS', () => {
  it('strictly parses valid @import layer() forms and drops malformed/multi-layer imports in parseCss', () => {
    expect(parseLayerImport('"reset.css" layer(reset)')).toEqual({
      url: 'reset.css',
      layer: ['reset'],
    });
    expect(parseLayerImport('url("buttons.css") layer(components.buttons)')).toEqual({
      url: 'buttons.css',
      layer: ['components', 'buttons'],
    });
    expect(parseLayerImport("'anon.css' layer")).toEqual({
      url: 'anon.css',
      anonymousLayer: true,
    });
    expect(parseLayerImport('"plain.css"')).toEqual({ url: 'plain.css' });

    // Malformed forms must return undefined
    expect(parseLayerImport('"bad.css" layer(a, b)')).toBeUndefined();
    expect(parseLayerImport('"bad.css" layer(a..b)')).toBeUndefined();
    expect(parseLayerImport('"bad.css" layer(.a)')).toBeUndefined();
    expect(parseLayerImport('"bad.css" layer (reset)')).toBeUndefined();
    expect(parseLayerImport('"bad.css" layer(a) trailing')).toBeUndefined();

    // End-to-end: parseCss drops rejected @import instead of escalating it to unlayered CSS
    const ast = parseCss('@import "bad.css" layer(a, b); Label { font-size: 14; }');
    expect(ast.stylesheet.rules).toHaveLength(1);
    expect(ast.stylesheet.rules[0]!.type).toBe('rule');
  });

  it('applies top-level @import inside its layer and ignores nested @import inside @media', () => {
    setCssFileLoader((url) => {
      if (url === 'reset.css') return '#hero.title { color: #ff0000; font-size: 10; }';
      if (url === 'theme.css') return 'Label { color: #00aa55; font-size: 20; }';
      if (url === 'nested.css') return 'Label { color: #999999; }';
      return null;
    });

    const root = new StackLayout();
    const lbl = new Label();
    lbl.id = 'hero';
    lbl.className = 'title';
    root.addChild(lbl);

    applyCss(
      root,
      `
      @layer reset, theme;
      @import "theme.css" layer(theme);
      @import url("reset.css") layer(reset);
      @media (min-width: 9999px) {
        @import "nested.css" layer(theme);
      }
      `,
    );

    expect(lbl.style.color?.hex).toBe('#00AA55');
    expect(lbl.fontSize).toBe(20);
  });

  it('replaces tagged additional CSS at its unified cascade position across layers and rules', () => {
    // First tag initially declares only a layer (no rules); second tag adds rules.
    addTaggedAdditionalCSS('@layer base, override;', 'tag-first');
    addTaggedAdditionalCSS('Label { color: #222222; }', 'tag-second');

    const root = new StackLayout();
    const lbl = new Label();
    root.addChild(lbl);

    const scope = new CssScope('');
    scope.apply(root);
    expect(lbl.style.color?.hex).toBe('#222222');

    // Replacing tag-first with rules keeps tag-first BEFORE tag-second in cascade order
    expect(
      replaceTaggedAdditionalCSS('@layer base, override; Label { color: #ff0000; font-size: 24; }', 'tag-first'),
    ).toBe(true);
    scope.apply(root);
    expect(lbl.style.color?.hex).toBe('#222222');
    expect(lbl.fontSize).toBe(24);

    // Replacing with empty CSS removes the tag cleanly
    expect(replaceTaggedAdditionalCSS('', 'tag-first')).toBe(true);
    scope.apply(root);
    expect(lbl.style.color?.hex).toBe('#222222');
  });
});

describe('NativeScript 9.2.2 Parity: Logical TextAlignment start/end & RTL', () => {
  it('normalizes casing/whitespace, maps logical alignment for LTR/RTL, and re-applies on direction change', () => {
    expect(CoreTypes.TextAlignment.isValid('start')).toBe(true);
    expect(CoreTypes.TextAlignment.isValid('end')).toBe(true);
    expect(getPhysicalTextAlignment(' START ', 'RTL')).toBe('right');
    expect(getPhysicalTextAlignment('end', 'rtl')).toBe('left');
    expect(getPhysicalTextAlignment('start', 'ltr')).toBe('left');
    expect(getPhysicalTextAlignment('end', 'ltr')).toBe('right');
    expect(getPhysicalTextAlignment('center', 'rtl')).toBe('center');

    const gravities: number[] = [];
    const lbl = new Label();
    lbl.setNativeView({
      getGravity: () => 0,
      setGravity: (g: number) => gravities.push(g),
      setTextAlignment: () => {},
      setJustificationMode: () => {},
    });
    lbl.textAlignment = 'start';
    expect(getTextAlignmentDirection(lbl)).toBe('ltr');
    // LTR start -> LEFT (3)
    expect(gravities.at(-1)).toBe(3);

    lbl.direction = 'rtl';
    expect(getTextAlignmentDirection(lbl)).toBe('rtl');
    // RTL start -> RIGHT (5)
    expect(gravities.at(-1)).toBe(5);
  });
});

describe('NativeScript 9.2.2 Parity: Platform, Utils, Application, ActionItem A11y, & dev-api', () => {
  it('exposes isTvOS, isVisionOS, isIOS compatibility, and Apple manufacturer on tvOS/visionOS', () => {
    expect(platformNames.tvos).toBe('tvOS');
    expect(platformNames.visionos).toBe('visionOS');

    setPlatformInfo({ device: { os: platformNames.tvos } });
    expect(isTvOS).toBe(true);
    expect(isVisionOS).toBe(false);
    expect(isIOS).toBe(true);
    expect(isApple).toBe(true);

    setPlatformInfo({ device: { os: platformNames.visionos } });
    expect(isVisionOS).toBe(true);
    expect(isTvOS).toBe(false);
    expect(isIOS).toBe(true);
    expect(isApple).toBe(true);

    // Default detection with __TVOS__ + __IOS__ both true prefers tvOS and sets manufacturer Apple
    const g = globalThis as Record<string, unknown>;
    g['__IOS__'] = true;
    g['__TVOS__'] = true;
    try {
      resetPlatformInfo();
      expect(Device.os).toBe('tvOS');
      expect(Device.manufacturer).toBe('Apple');
      expect(isTvOS).toBe(true);
      expect(isIOS).toBe(true);
    } finally {
      delete g['__IOS__'];
      delete g['__TVOS__'];
    }
  });

  it('resolves local paths safely, rejects traversal escapes, and compares semver with build metadata', () => {
    const appPath = knownFolders.currentApp().path;
    expect(Utils.appRelativePath('~/assets/logo.png')).toBe('assets/logo.png');
    expect(Utils.appRelativePath('~/a/../assets/logo.png')).toBe('assets/logo.png');
    expect(Utils.appRelativePath('~/../../etc/passwd')).toBeNull();
    expect(Utils.appRelativePath('app:///styles/../assets/logo.png?v=1')).toBe('assets/logo.png');
    expect(Utils.appRelativePath('app:///%2e%2e%2f%2e%2e%2fetc/passwd')).toBeNull();
    expect(Utils.appRelativePath('app:///..%5c..%5cWindows/cmd.exe')).toBeNull();
    expect(Utils.appRelativePath('app://localhost/foo.css')).toBe('foo.css');
    expect(Utils.appRelativePath('app://remote/foo.css')).toBeNull();

    expect(Utils.fileUrlToPath('file:///tmp/a%20b/../c.txt#frag')).toBe('/tmp/c.txt');
    expect(Utils.fileUrlToPath('file://LOCALHOST/tmp/ok.txt')).toBe('/tmp/ok.txt');
    expect(Utils.fileUrlToPath('file:///tmp/a%00b.txt')).toBeNull();
    expect(Utils.fileUrlToPath('file://evil.example/tmp/no.txt')).toBeNull();
    expect(Utils.resolveFilePath('/abs/file.png')).toBe('/abs/file.png');
    expect(Utils.resolveFilePath('~/img.png')).toContain(appPath);
    expect(Utils.resolveFilePath('~/../../etc/passwd')).toBeNull();

    expect(Utils.isVersionAtLeast('9.2.0+build.1', 9, 1, 2)).toBe(true);
    expect(Utils.isVersionAtLeast('9.1.2', 9, 1, 2)).toBe(true);
    expect(Utils.isVersionAtLeast('9.1.2-next.1', 9, 1, 2)).toBe(false);
    expect(Utils.isVersionAtLeast('9.1.1', 9, 1, 2)).toBe(false);
    expect(Utils.isVersionAtLeast(null, 9, 1, 2)).toBe(false);
  });

  it('supports Application.openURLEvent and Application.notifyExit() without clobbering eventName', () => {
    expect(openURLEvent).toBe('openURL');
    expect(Application.openURLEvent).toBe('openURL');

    const exitEvents: Array<{ eventName: string; object: unknown }> = [];
    Application.on(Application.exitEvent, (args) => exitEvents.push(args));
    notifyExit({ eventName: 'spoofed', ios: { marker: 1 } });
    expect(exitEvents).toHaveLength(1);
    expect(exitEvents[0]!.eventName).toBe(Application.exitEvent);
    expect(exitEvents[0]!.object).toBe(Application);
    expect(Application.hasLaunched()).toBe(false);
  });

  it('wires ActionItem & NavigationButton accessibility descriptions into ActionBar.update()', () => {
    const bar = new ActionBar();
    const item = new ActionItem();
    const nav = new NavigationButton();
    bar.actionItems.addItem(item);
    bar.navigationButton = nav;

    expect(actionItemAccessibilityLabelProperty.name).toBe('accessibilityLabel');
    expect(actionItemAccessibilityIdentifierProperty.name).toBe('accessibilityIdentifier');

    const menuDescriptions: string[] = [];
    let navContentDesc: string | null = null;
    (bar as unknown as { _nativeView: unknown })._nativeView = {
      getMenu: () => ({
        clear: () => {},
        add: () => ({
          setShowAsAction: () => {},
          setContentDescription: (d: string) => menuDescriptions.push(d),
        }),
      }),
      setNavigationIcon: () => {},
      setNavigationContentDescription: (d: string | null) => {
        navContentDesc = d;
      },
    };

    item.automationText = 'save-btn';
    expect(item.accessibilityIdentifier).toBe('save-btn');
    expect(menuDescriptions.at(-1)).toBe('save-btn');

    item.text = 'Save';
    expect(menuDescriptions.at(-1)).toBe('Save');

    item.accessibilityLabel = 'Save document';
    expect(menuDescriptions.at(-1)).toBe('Save document');

    nav.accessibilityLabel = 'Go back';
    expect(navContentDesc).toBe('Go back');
  });

  it('manages dev-api window subscriptions without double-subscribing and cleans up on unsubscribe', () => {
    const root = new StackLayout();
    root.bindingContext = { user: 'alice' };
    Application.setRootView(root);

    const winListeners = new Map<string, Set<(args: { window?: DevApiWindowLike }) => void>>();
    const mockWin: DevApiWindowLike = {
      role: 'application',
      isPrimary: true,
      rootView: root,
      on(evt, cb) {
        let s = winListeners.get(evt);
        if (!s) {
          s = new Set();
          winListeners.set(evt, s);
        }
        s.add(cb);
      },
      off(evt, cb) {
        winListeners.get(evt)?.delete(cb);
      },
    };

    const appListeners = new Map<string, Set<(args: any) => void>>();
    const mockApp = {
      getRootView: () => root,
      getWindows: () => [mockWin],
      on: (evt: string, cb: (args: any) => void) => {
        let s = appListeners.get(evt);
        if (!s) {
          s = new Set();
          appListeners.set(evt, s);
        }
        s.add(cb);
      },
      off: (evt: string, cb?: (args: any) => void) => {
        if (cb) appListeners.get(evt)?.delete(cb);
      },
    };

    const api = createDevApi(mockApp);
    expect(api.apiVersion).toBe(1);
    expect(api.getBindingContext(root)).toEqual({ user: 'alice' });
    expect(api.getWindows()).toHaveLength(1);

    let loadedCount = 0;
    const unsub = api.on('contentLoaded', () => {
      loadedCount++;
    });

    // Re-emitting windowOpen for the already-watched window must not double-subscribe
    for (const cb of appListeners.get('windowOpen') ?? []) {
      cb({ window: mockWin });
    }
    expect(winListeners.get('contentLoaded')?.size).toBe(1);

    for (const cb of winListeners.get('contentLoaded') ?? []) {
      cb({ window: mockWin });
    }
    expect(loadedCount).toBe(1);

    unsub();
    expect(winListeners.get('contentLoaded')?.size).toBe(0);
    expect(appListeners.get('windowOpen')?.size).toBe(0);

    installDevApi(Application);
    expect((globalThis as Record<string, unknown>)['nscore']).toBeDefined();
    uninstallDevApi();
    expect((globalThis as Record<string, unknown>)['nscore']).toBeUndefined();
  });
});
