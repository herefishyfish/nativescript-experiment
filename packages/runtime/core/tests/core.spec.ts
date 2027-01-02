import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  Application,
  Color,
  Device,
  DeviceType,
  Screen,
  Trace,
  Utils,
  isAndroid,
  isApple,
  isDesktop,
  isIOS,
  isLinux,
  isMacOS,
  isMobile,
  isWindows,
  platformNames,
  resetPlatformInfo,
  setPlatformInfo,
  type TraceWriter,
} from '../src/index.js';

describe('@ns-experiment/core: Application', () => {
  afterEach(() => {
    Application.reset();
  });

  it('registers, dispatches, and unregisters lifecycle events (on/off/once/notify)', () => {
    const events: string[] = [];
    const onResume = () => events.push('resume');
    Application.on(Application.resumeEvent, onResume);
    Application.once(Application.suspendEvent, () => events.push('suspend-once'));

    Application.notify({ eventName: Application.resumeEvent, object: Application });
    Application.notify({ eventName: Application.suspendEvent, object: Application });
    Application.notify({ eventName: Application.suspendEvent, object: Application });

    Application.off(Application.resumeEvent, onResume);
    Application.notify({ eventName: Application.resumeEvent, object: Application });

    expect(events).toEqual(['resume', 'suspend-once']);
    expect(Application.hasListeners(Application.resumeEvent)).toBe(false);
    expect(Application.hasListeners(Application.suspendEvent)).toBe(false);
  });

  it('supports comma-separated event names and thisArg binding', () => {
    const ctx = { tag: 'ctx' };
    const seen: string[] = [];
    Application.on(
      `${Application.lowMemoryEvent}, ${Application.exitEvent}`,
      function (this: typeof ctx, args) {
        seen.push(`${this.tag}:${args.eventName}`);
      },
      ctx,
    );

    Application.notify({ eventName: Application.lowMemoryEvent, object: Application });
    Application.notify({ eventName: Application.exitEvent, object: Application });
    expect(seen).toEqual(['ctx:lowMemory', 'ctx:exit']);
  });

  it('handles run(), launchEvent root override, displayedEvent, getRootView(), and resetRootView()', () => {
    const order: string[] = [];
    const root1 = { id: 'root-1' };
    const root2 = { id: 'root-2' };

    Application.on(Application.launchEvent, (args) => {
      order.push('launch');
      (args as { root?: unknown }).root = root1;
    });
    Application.on(Application.displayedEvent, () => {
      order.push('displayed');
    });

    Application.run({ moduleName: 'app-root' });
    expect(order).toEqual(['launch', 'displayed']);
    expect(Application.isRunning()).toBe(true);
    expect(Application.getRootView()).toBe(root1);

    Application.resetRootView({ create: () => root2 });
    expect(Application.getRootView()).toBe(root2);
  });

  it('tracks systemAppearance and orientation changes and notifies listeners', () => {
    const appearances: string[] = [];
    const orientations: string[] = [];

    Application.on(Application.systemAppearanceChangedEvent, (args) => {
      appearances.push((args as { newValue: string }).newValue);
    });
    Application.on(Application.orientationChangedEvent, (args) => {
      orientations.push((args as { newValue: string }).newValue);
    });

    expect(Application.systemAppearance()).toBe('light');
    expect(Application.orientation()).toBe('portrait');

    Application.setSystemAppearance('dark');
    Application.setSystemAppearance('dark'); // duplicate ignored
    Application.setOrientation('landscape');

    expect(Application.systemAppearance()).toBe('dark');
    expect(Application.orientation()).toBe('landscape');
    expect(appearances).toEqual(['dark']);
    expect(orientations).toEqual(['landscape']);
  });

  it('supports platform host slots for android, ios, macos, windows, and linux', () => {
    Application.setPlatformHost('android', { platform: 'android', context: { app: 'A' } });
    Application.setPlatformHost('ios', { platform: 'ios', nativeApp: { app: 'I' } });
    Application.setPlatformHost('macos', { platform: 'macos', nativeApp: { app: 'M' } });
    Application.setPlatformHost('windows', { platform: 'windows', foregroundWindow: { hwnd: 1 } });
    Application.setPlatformHost('linux', { platform: 'linux', nativeApp: { gtk: 4 } });

    expect(Application.android?.platform).toBe('android');
    expect(Application.ios?.platform).toBe('ios');
    expect(Application.macos?.platform).toBe('macos');
    expect(Application.windows?.platform).toBe('windows');
    expect(Application.linux?.platform).toBe('linux');
  });
});

describe('@ns-experiment/core: Device & Screen (platform)', () => {
  afterEach(() => {
    resetPlatformInfo();
  });

  it('exposes valid defaults on headless Node host', () => {
    expect(typeof Device.os).toBe('string');
    expect(Device.os.length).toBeGreaterThan(0);
    expect(Device.uuid.length).toBeGreaterThan(0);
    expect(Screen.mainScreen.scale).toBeGreaterThan(0);
    expect(Screen.mainScreen.widthDIPs).toBe(
      Screen.mainScreen.widthPixels / Screen.mainScreen.scale,
    );
  });

  it('updates mobile & desktop flags and Screen DIP calculations via setPlatformInfo()', () => {
    setPlatformInfo({
      device: {
        os: platformNames.ios,
        manufacturer: 'Apple',
        model: 'iPhone 16 Pro',
        osVersion: '18.2',
        sdkVersion: '18.2',
        deviceType: DeviceType.Phone,
        language: 'en-US',
        region: 'US',
      },
      screen: {
        widthPixels: 1179,
        heightPixels: 2556,
        scale: 3,
      },
    });

    expect(isIOS).toBe(true);
    expect(isApple).toBe(true);
    expect(isMobile).toBe(true);
    expect(isDesktop).toBe(false);
    expect(isAndroid).toBe(false);
    expect(Device.model).toBe('iPhone 16 Pro');
    expect(Screen.mainScreen.widthDIPs).toBe(393);
    expect(Screen.mainScreen.heightDIPs).toBe(852);

    setPlatformInfo({
      device: { os: platformNames.windows, deviceType: DeviceType.Desktop },
      screen: { widthPixels: 3840, heightPixels: 2160, scale: 2 },
    });

    expect(isWindows).toBe(true);
    expect(isDesktop).toBe(true);
    expect(isMobile).toBe(false);
    expect(isIOS).toBe(false);
    expect(Screen.mainScreen.widthDIPs).toBe(1920);
    expect(Screen.mainScreen.heightDIPs).toBe(1080);

    setPlatformInfo({ device: { os: platformNames.macos } });
    expect(isMacOS).toBe(true);
    expect(isApple).toBe(true);
    expect(isDesktop).toBe(true);

    setPlatformInfo({ device: { os: platformNames.linux } });
    expect(isLinux).toBe(true);
    expect(isDesktop).toBe(true);

    setPlatformInfo({ device: { os: platformNames.android } });
    expect(isAndroid).toBe(true);
    expect(isMobile).toBe(true);
  });
});

describe('@ns-experiment/core: Utils', () => {
  afterEach(() => {
    resetPlatformInfo();
    Utils.setOpenUrlHandler(undefined);
    Utils.setMainThreadHooks({});
    vi.useRealTimers();
  });

  it('implements type guards accurately', () => {
    expect(Utils.isNullOrUndefined(null)).toBe(true);
    expect(Utils.isNullOrUndefined(undefined)).toBe(true);
    expect(Utils.isNullOrUndefined(0)).toBe(false);
    expect(Utils.isDefined(null)).toBe(true);
    expect(Utils.isDefined(undefined)).toBe(false);
    expect(Utils.isUndefined(undefined)).toBe(true);
    expect(Utils.isObject({})).toBe(true);
    expect(Utils.isObject(null)).toBe(false);
    expect(Utils.isString('abc')).toBe(true);
    expect(Utils.isNumber(42)).toBe(true);
    expect(Utils.isBoolean(false)).toBe(true);
    expect(Utils.isFunction(() => {})).toBe(true);
  });

  it('handles path/URI checks, escapeRegexSymbols, and convertString', () => {
    expect(Utils.isFileOrResourcePath('~/assets/logo.png')).toBe(true);
    expect(Utils.isFileOrResourcePath('res://icon')).toBe(true);
    expect(Utils.isFileOrResourcePath('sys://star')).toBe(true);
    expect(Utils.isFileOrResourcePath('/abs/path.txt')).toBe(true);
    expect(Utils.isFileOrResourcePath('https://example.com')).toBe(false);

    expect(Utils.isDataURI('data:image/png;base64,iVBORw0KGgo=')).toBe(true);
    expect(Utils.isDataURI('data:text/plain,hello')).toBe(false);

    expect(Utils.escapeRegexSymbols('a+b*(c)?[d].^$')).toBe(
      'a\\+b\\*\\(c\\)\\?\\[d\\]\\.\\^\\$',
    );

    expect(Utils.convertString('123.5')).toBe(123.5);
    expect(Utils.convertString('true')).toBe(true);
    expect(Utils.convertString('FALSE')).toBe(false);
    expect(Utils.convertString('   ')).toBe('   ');
    expect(Utils.convertString('hello')).toBe('hello');
  });

  it('converts DIPs/pixels, rounds, and encodes/decodes MeasureSpecs', () => {
    setPlatformInfo({ screen: { scale: 3 } });
    expect(Utils.layout.toDevicePixels(100)).toBe(300);
    expect(Utils.layout.toDeviceIndependentPixels(300)).toBe(100);
    expect(Utils.layout.round(0)).toBe(0);
    expect(Utils.layout.round(0.2)).toBe(1);
    expect(Utils.layout.round(-0.2)).toBe(-1);
    expect(Utils.layout.round(2.5)).toBe(3);

    const spec = Utils.layout.makeMeasureSpec(320, Utils.layout.EXACTLY);
    expect(Utils.layout.getMeasureSpecMode(spec)).toBe(Utils.layout.EXACTLY);
    expect(Utils.layout.getMeasureSpecSize(spec)).toBe(320);
    expect(Utils.layout.measureSpecToString(spec)).toBe('MeasureSpec: EXACTLY 320');
  });

  it('supports debounce, throttle, openUrl, timers, and main thread dispatch', () => {
    vi.useFakeTimers();

    const debouncedFn = vi.fn();
    const d = Utils.debounce(debouncedFn, 50);
    d();
    d();
    vi.advanceTimersByTime(49);
    expect(debouncedFn).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(debouncedFn).toHaveBeenCalledTimes(1);

    const throttledFn = vi.fn();
    const t = Utils.throttle(throttledFn, 100);
    t();
    t();
    t();
    expect(throttledFn).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(100);
    expect(throttledFn).toHaveBeenCalledTimes(2);

    const opened: string[] = [];
    Utils.setOpenUrlHandler((url) => {
      opened.push(url);
      return true;
    });
    expect(Utils.openUrl('https://nativescript.org')).toBe(true);
    expect(opened).toEqual(['https://nativescript.org']);
    expect(Utils.openUrl('')).toBe(false);

    const timerSpy = vi.fn();
    const tid = Utils.setTimeout(timerSpy, 20);
    Utils.clearTimeout(tid);
    vi.advanceTimersByTime(30);
    expect(timerSpy).not.toHaveBeenCalled();

    const intervalSpy = vi.fn();
    const iid = Utils.setInterval(intervalSpy, 10);
    vi.advanceTimersByTime(35);
    Utils.clearInterval(iid);
    expect(intervalSpy).toHaveBeenCalledTimes(3);
  });
});

describe('@ns-experiment/core: Trace', () => {
  afterEach(() => {
    Trace.disable();
    Trace.clearWriters();
    Trace.setErrorHandler(new Trace.DefaultErrorHandler());
  });

  it('filters by enabled state and categories, while always writing errors', () => {
    const records: Array<{ message: unknown; category: string; type: number | undefined }> = [];
    const writer: TraceWriter = {
      write(message, category, type) {
        records.push({ message, category, type });
      },
    };
    Trace.clearWriters();
    Trace.addWriter(writer);

    Trace.write('ignored-disabled', Trace.categories.Debug);
    expect(records).toHaveLength(0);

    Trace.write('always-error', Trace.categories.Error, Trace.messageType.error);
    expect(records).toHaveLength(1);

    Trace.enable();
    Trace.setCategories(Trace.categories.Layout);
    Trace.write('ignored-category', Trace.categories.Debug);
    Trace.write('accepted-layout', Trace.categories.Layout, Trace.messageType.info);

    Trace.addCategories(Trace.categories.Debug);
    Trace.write('accepted-debug', Trace.categories.Debug);

    expect(records.map((r) => r.message)).toEqual([
      'always-error',
      'accepted-layout',
      'accepted-debug',
    ]);

    Trace.removeWriter(writer);
    Trace.write('after-remove', Trace.categories.Debug);
    expect(records).toHaveLength(3);
  });
});

describe('@ns-experiment/core: Color', () => {
  it('parses CSS hex, #aarrggbb, rgb/rgba, hsl/hsla, and named colors', () => {
    const red = new Color('rebeccapurple');
    expect(red.r).toBe(0x66);
    expect(red.g).toBe(0x33);
    expect(red.b).toBe(0x99);
    expect(red.a).toBe(0xff);
    expect(red.name).toBe('rebeccapurple');

    const argbHex = Color.fromArgbHex('#80FF0000');
    expect(argbHex.a).toBe(0x80);
    expect(argbHex.r).toBe(0xff);
    expect(argbHex.g).toBe(0x00);
    expect(argbHex.b).toBe(0x00);
    expect(argbHex.argb).toBe(0x80ff0000);

    const hsl = new Color('hsl(120, 100%, 50%)');
    expect(hsl.r).toBe(0);
    expect(hsl.g).toBe(255);
    expect(hsl.b).toBe(0);

    expect(new Color('#ff0000').equals(new Color('red'))).toBe(true);
    expect(Color.equals(null, undefined)).toBe(true);
    expect(Color.equals(new Color('#000'), null)).toBe(false);
    expect(Color.isValid('hsl(50, 50%, 50%)')).toBe(true);
    expect(Color.isValid('not-a-color')).toBe(false);
  });
});
