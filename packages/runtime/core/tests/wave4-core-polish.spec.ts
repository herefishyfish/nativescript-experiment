import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  Application,
  CacheMode,
  _resetRootView,
  addCss,
  forEachLoadedView,
  getAppMainEntry,
  getApplicationProperties,
  getAutoSystemAppearanceChanged,
  getCssFileName,
  getImageFetcher,
  getMainEntry,
  getNativeApp,
  getResources,
  getRootView,
  initImageCache,
  isAppInBackground,
  layoutDirection,
  loadAppCss,
  orientation,
  resetRootView,
  setAppInBackground,
  setAppMainEntry,
  setAutoSystemAppearanceChanged,
  setCssFileName,
  setImageFetcher,
  setNativeApp,
  setResources,
  setRootView,
  systemAppearance,
  type CssChangedEventData,
  type InitRootViewEventData,
  type LoadAppCSSEventData,
} from '../src/application/index.js';
import { Color } from '../src/color/index.js';
import {
  DialogStrings,
  Dialogs,
  action,
  alert,
  capitalizationType,
  confirm,
  inputType,
  isDialogOptions,
  login,
  parseLoginOptions,
  prompt,
  setDialogAdapter,
  type DialogAdapter,
  type LoginOptions,
  type PromptOptions,
} from '../src/dialogs.js';
import {
  File,
  Folder,
  knownFolders,
  path as fsPath,
  resetFileSystem,
} from '../src/file-system/index.js';
import {
  Http,
  addHeader,
  getFilenameFromUrl,
  request,
} from '../src/http.js';
import {
  ImageSource,
  decodeBase64,
  getScaledDimensions,
  resolveImageFilePath,
} from '../src/image-source.js';
import { Trace, type TraceWriter } from '../src/trace/index.js';

const SAMPLE_PNG_4X4_B64 =
  'iVBORw0KGgoAAAANSUhEUgAAAAQAAAAECAIAAAAmkwkpAAAAA3NCSVQICAjb4U/gAAAAFUlEQVQImWP8z4AAjAz/kTnIPGQAAG86AwGcuMlCAAAAAElFTkSuQmCC';

function makePngBytes(width: number, height: number): Uint8Array {
  const bytes = new Uint8Array(24);
  bytes.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], 0);
  bytes.set([0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52], 8);
  bytes[16] = (width >>> 24) & 0xff;
  bytes[17] = (width >>> 16) & 0xff;
  bytes[18] = (width >>> 8) & 0xff;
  bytes[19] = width & 0xff;
  bytes[20] = (height >>> 24) & 0xff;
  bytes[21] = (height >>> 16) & 0xff;
  bytes[22] = (height >>> 8) & 0xff;
  bytes[23] = height & 0xff;
  return bytes;
}

// ---------------------------------------------------------------------------
// 1. Http: case-insensitive response headers & FormData urlencoded handling
// ---------------------------------------------------------------------------

describe('Wave 4 Core Polish: Http', () => {
  beforeEach(() => {
    resetFileSystem();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('exposes response headers case-insensitively (both Content-Type and content-type)', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(JSON.stringify({ ok: true }), {
        status: 200,
        headers: {
          'Content-Type': 'application/json',
          'X-Custom-Header': 'ns-value',
        },
      }),
    );

    const response = await request({
      url: 'https://http-echo.nativescript.org/get',
      method: 'GET',
      headers: { 'Content-Type': 'application/json' },
    });

    expect(response.headers['Content-Type']).toBe('application/json');
    expect(response.headers['content-type']).toBe('application/json');
    expect(response.headers['CONTENT-TYPE']).toBe('application/json');
    expect('Content-Type' in response.headers).toBe(true);
    expect(response.headers['X-Custom-Header']).toBe('ns-value');
    expect(response.headers['x-custom-header']).toBe('ns-value');
    expect(typeof JSON.stringify(response)).toBe('string');

    // addHeader integrates cleanly with proxied response headers
    addHeader(response.headers, 'X-Custom-Header', 'second');
    expect(response.headers['x-custom-header']).toEqual(['ns-value', 'second']);
  });

  it('serializes FormData as URL-encoded body when Content-Type is application/x-www-form-urlencoded', async () => {
    let capturedBody: BodyInit | null | undefined;
    let capturedHeaders: HeadersInit | undefined;

    vi.spyOn(globalThis, 'fetch').mockImplementationOnce(async (_url, init) => {
      capturedBody = init?.body;
      capturedHeaders = init?.headers;
      const parsed = new URLSearchParams(typeof init?.body === 'string' ? init.body : '');
      return new Response(
        JSON.stringify({
          form: {
            MyVariableOne: parsed.get('MyVariableOne'),
            MyVariableTwo: parsed.get('MyVariableTwo'),
          },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    });

    const data = new FormData();
    data.append('MyVariableOne', 'ValueOne');
    data.append('MyVariableTwo', 'ValueTwo');

    const response = await Http.request({
      url: 'https://http-echo.nativescript.org/post',
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      content: data,
    });

    expect(typeof capturedBody).toBe('string');
    expect(capturedBody).toBe('MyVariableOne=ValueOne&MyVariableTwo=ValueTwo');
    expect((capturedHeaders as Record<string, string>)['Content-Type']).toBe(
      'application/x-www-form-urlencoded',
    );
    const json = response.content!.toJSON() as { form: Record<string, string> };
    expect(json.form['MyVariableOne']).toBe('ValueOne');
    expect(json.form['MyVariableTwo']).toBe('ValueTwo');
  });

  it('strips bare multipart/form-data Content-Type so fetch can generate a boundary', async () => {
    let capturedHeaders: Record<string, string> | undefined;
    let capturedBody: BodyInit | null | undefined;

    vi.spyOn(globalThis, 'fetch').mockImplementationOnce(async (_url, init) => {
      capturedHeaders = init?.headers as Record<string, string> | undefined;
      capturedBody = init?.body;
      return new Response('ok', { status: 200 });
    });

    const data = new FormData();
    data.append('field', 'val');

    await request({
      url: 'https://example.com/upload',
      method: 'POST',
      headers: { 'Content-Type': 'multipart/form-data' },
      content: data,
    });

    expect(capturedBody).toBe(data);
    expect(capturedHeaders?.['Content-Type']).toBeUndefined();
  });

  it('derives clean filenames from URLs with slashes in query strings or hashes', () => {
    const derived = getFilenameFromUrl('https://example.com/assets/logo.png?next=/a/b#frag');
    expect(derived).toBe(fsPath.join(knownFolders.documents().path, 'logo.png'));
  });
});

// ---------------------------------------------------------------------------
// 2. Dialogs: inputType, capitalizationType, login, full signatures
// ---------------------------------------------------------------------------

describe('Wave 4 Core Polish: Dialogs', () => {
  afterEach(() => {
    setDialogAdapter(null);
    delete (globalThis as Record<string, unknown>)['org'];
  });

  it('exports inputType, capitalizationType, DialogStrings, and Dialogs.login matching @nativescript/core', () => {
    expect(inputType).toEqual({
      text: 'text',
      password: 'password',
      email: 'email',
      number: 'number',
      decimal: 'decimal',
      phone: 'phone',
    });
    expect(capitalizationType).toEqual({
      none: 'none',
      all: 'all',
      sentences: 'sentences',
      words: 'words',
    });
    expect(Dialogs.inputType).toBe(inputType);
    expect(Dialogs.capitalizationType).toBe(capitalizationType);
    expect(Dialogs.DialogStrings).toBe(DialogStrings);
    expect(typeof Dialogs.login).toBe('function');
    expect(isDialogOptions({ title: 'T' })).toBe(true);
    expect(isDialogOptions('plain string')).toBe(false);
  });

  it('supports Dialogs.login with options object (including username alias) and positional args', async () => {
    // Headless fallback with legacy snippet shape (`username` lowercase)
    const fallbackRes = await Dialogs.login({
      title: 'Login',
      message: 'Login',
      username: 'john_doe',
      password: '',
    });
    expect(fallbackRes).toEqual({ result: false, userName: 'john_doe', password: '' });

    // Positional overload matches upstream parseLoginOptions
    const parsed = parseLoginOptions(['Sign in', 'Email', 'Pass', 'alice', 'secret']);
    expect(parsed).toEqual({
      title: 'Login',
      okButtonText: 'OK',
      cancelButtonText: 'Cancel',
      message: 'Sign in',
      userNameHint: 'Email',
      passwordHint: 'Pass',
      userName: 'alice',
      password: 'secret',
    });

    // Custom DialogAdapter delegation for login & prompt options
    let seenLogin: LoginOptions | undefined;
    let seenPrompt: PromptOptions | undefined;
    const adapter: DialogAdapter = {
      async alert() {},
      async confirm() {
        return true;
      },
      async prompt(opts) {
        seenPrompt = opts;
        return { result: true, text: opts.defaultText ?? '' };
      },
      async action(opts) {
        return opts.actions?.[0] ?? 'Cancel';
      },
      async login(opts) {
        seenLogin = opts;
        return {
          result: true,
          userName: opts.userName ?? '',
          password: opts.password ?? '',
        };
      },
    };
    setDialogAdapter(adapter);

    const loginRes = await login('Sign in', 'User hint', 'Pass hint', 'bob', 'pw123');
    expect(loginRes).toEqual({ result: true, userName: 'bob', password: 'pw123' });
    expect(seenLogin?.userNameHint).toBe('User hint');
    expect(seenLogin?.passwordHint).toBe('Pass hint');

    const promptRes = await prompt({
      title: 'Name',
      defaultText: 'Enter your name',
      inputType: inputType.email,
      capitalizationType: capitalizationType.words,
    });
    expect(promptRes).toEqual({ result: true, text: 'Enter your name' });
    expect(seenPrompt?.inputType).toBe('email');
    expect(seenPrompt?.capitalizationType).toBe('words');

    // Confirm with neutralButtonText, alert, action all resolve cleanly
    await alert({ title: 'Alert', message: 'Hi', okButtonText: 'OK' });
    expect(
      await confirm({
        title: 'Confirm',
        message: 'Proceed?',
        okButtonText: 'Yes',
        cancelButtonText: 'No',
        neutralButtonText: 'Cancel',
      }),
    ).toBe(true);
    expect(await action({ title: 'Pick', actions: ['A', 'B'] })).toBe('A');
  });
});

// ---------------------------------------------------------------------------
// 3. FileSystem: File.exists() on folders, Folder.exists() on files, UTF-8 BOM
// ---------------------------------------------------------------------------

describe('Wave 4 Core Polish: FileSystem', () => {
  beforeEach(() => {
    resetFileSystem();
  });

  it('returns true for File.exists() on both files and folders, while Folder.exists() is folder-only', () => {
    const folder1 = fsPath.join(knownFolders.documents().path, 'file-system-access-tests');
    const nestedFolder = fsPath.join(folder1, 'folder');
    Folder.fromPath(nestedFolder);

    expect(Folder.exists(nestedFolder)).toBe(true);
    expect(File.exists(nestedFolder)).toBe(true);

    const filePath = fsPath.join(folder1, 'sample.txt');
    File.fromPath(filePath).writeTextSync('hello');
    expect(File.exists(filePath)).toBe(true);
    expect(Folder.exists(filePath)).toBe(false);

    const missing = fsPath.join(folder1, 'does-not-exist');
    expect(File.exists(missing)).toBe(false);
    expect(Folder.exists(missing)).toBe(false);
  });

  it('strips UTF-8 BOM on readTextSync and joins relative segments without leading slash', () => {
    const filePath = fsPath.join(knownFolders.documents().path, 'bom.json');
    const file = File.fromPath(filePath);
    const bomPayload = new Uint8Array([0xef, 0xbb, 0xbf, 0x7b, 0x7d]); // BOM + "{}"
    file.writeSync(bomPayload);

    const text = file.readTextSync();
    expect(text).toBe('{}');
    expect(text.charCodeAt(0)).toBe('{'.charCodeAt(0));

    expect(fsPath.join('app', 'tns_modules', 'fileName')).toBe('app/tns_modules/fileName');
  });
});

// ---------------------------------------------------------------------------
// 4. Application: displayedEvent, CSS hooks, rootView lifecycle, helpers-common
// ---------------------------------------------------------------------------

describe('Wave 4 Core Polish: Application & helpers-common', () => {
  beforeEach(() => {
    Application.reset();
    delete (globalThis as Record<string, unknown>)['isDisplayedEventFired'];
  });

  afterEach(() => {
    Application.reset();
    Trace.disable();
    Trace.clearWriters();
    delete (globalThis as Record<string, unknown>)['isDisplayedEventFired'];
  });

  it('fires displayedEvent on run(), sets globalThis.isDisplayedEventFired, and tracks CSS hooks', () => {
    const events: string[] = [];
    const cssChanges: CssChangedEventData[] = [];
    const loadedCss: LoadAppCSSEventData[] = [];
    let cssStateRefreshCount = 0;

    const rootView = {
      isLoaded: false,
      onLoaded() {
        this.isLoaded = true;
      },
      _onCssStateChange() {
        cssStateRefreshCount++;
      },
    };

    Application.on(Application.displayedEvent, () => events.push('displayed'));
    Application.on<CssChangedEventData>(Application.cssChangedEvent, (e) => cssChanges.push(e));
    Application.on<LoadAppCSSEventData>(Application.loadAppCssEvent, (e) => loadedCss.push(e));

    expect(getCssFileName()).toBe('./app.css');
    setCssFileName('./custom-app.css');
    expect(Application.getCssFileName()).toBe('./custom-app.css');

    Application.run({ create: () => rootView });

    expect(events).toEqual(['displayed']);
    expect(Application.hasDisplayed()).toBe(true);
    expect(Application.hasLaunched()).toBe(true);
    expect((globalThis as Record<string, unknown>)['isDisplayedEventFired']).toBe(true);
    expect(rootView.isLoaded).toBe(true);
    expect(loadedCss.map((e) => e.cssFile)).toEqual(['./custom-app.css']);

    addCss('.btn { color: red; }');
    expect(Application.getAppCss()).toContain('.btn { color: red; }');
    expect(cssStateRefreshCount).toBe(1);

    // attributeScoped = true skips rootView._onCssStateChange()
    addCss('.scoped { color: blue; }', true);
    expect(cssStateRefreshCount).toBe(1);
    expect(cssChanges.length).toBe(3);

    loadAppCss();
    expect(loadedCss.length).toBe(2);
  });

  it('tears down old rootView subtree (removing nested Frames from frame stack) and mounts new rootView on resetRootView / _resetRootView', () => {
    const removedFrames: string[] = [];
    const lifecycleLog: string[] = [];

    const makeMockFrame = (name: string) => ({
      name,
      isLoaded: false,
      _isAddedToNativeVisualTree: false,
      _setupUI() {
        this._isAddedToNativeVisualTree = true;
        lifecycleLog.push(`setup:${name}`);
      },
      _tearDownUI() {
        this._isAddedToNativeVisualTree = false;
        lifecycleLog.push(`teardown:${name}`);
      },
      onLoaded() {
        this.isLoaded = true;
        lifecycleLog.push(`loaded:${name}`);
      },
      onUnloaded() {
        this.isLoaded = false;
        lifecycleLog.push(`unloaded:${name}`);
      },
      _removeFromFrameStack() {
        removedFrames.push(name);
      },
    });

    const frame1 = makeMockFrame('frame1');
    const frame2 = makeMockFrame('frame2');
    const tabRoot = {
      isLoaded: false,
      _isAddedToNativeVisualTree: false,
      children: [
        {
          eachChild(cb: (c: unknown) => boolean) {
            cb(frame1);
          },
        },
        {
          eachChild(cb: (c: unknown) => boolean) {
            cb(frame2);
          },
        },
      ],
      eachChild(cb: (c: unknown) => boolean) {
        for (const c of this.children) {
          if (cb(c) === false) break;
        }
      },
      onLoaded() {
        this.isLoaded = true;
      },
      onUnloaded() {
        this.isLoaded = false;
      },
    };

    const initEvents: InitRootViewEventData[] = [];
    Application.on<InitRootViewEventData>(Application.initRootViewEvent, (e) => initEvents.push(e));

    resetRootView({ create: () => tabRoot });
    expect(getRootView()).toBe(tabRoot);
    expect(tabRoot.isLoaded).toBe(true);

    const frame3 = makeMockFrame('frame3');
    _resetRootView({ create: () => frame3 });
    expect(getRootView()).toBe(frame3);
    expect(removedFrames).toEqual(['frame1', 'frame2']);
    expect(tabRoot.isLoaded).toBe(false);
    expect(frame3.isLoaded).toBe(true);
    expect(initEvents.map((e) => e.rootView)).toEqual([tabRoot, frame3]);

    // Module-based resetRootView via registered factory
    const moduleView = makeMockFrame('moduleRoot');
    Application.setRootViewFactory((entry) =>
      entry.moduleName === 'ui/root-view/custom' ? moduleView : undefined,
    );
    Application.resetRootView({ moduleName: 'ui/root-view/custom' });
    expect(Application.getRootView()).toBe(moduleView);
    expect(removedFrames).toEqual(['frame1', 'frame2', 'frame3']);
    expect(lifecycleLog).toContain('unloaded:frame3');
    expect(lifecycleLog).toContain('teardown:frame3');
    expect(lifecycleLog).toContain('setup:moduleRoot');
    expect(lifecycleLog).toContain('loaded:moduleRoot');
  });

  it('shares Application.getResources() and Trace.write via globalThis symbols and exposes helpers-common exports', () => {
    const resSymbol = Symbol.for('@ns-experiment/application-resources');
    const traceSymbol = Symbol.for('@ns-experiment/trace-write');

    getResources()['dict'] = { hello: 'world' };
    expect((globalThis as Record<symbol, unknown>)[resSymbol]).toBe(Application.getResources());
    expect(
      ((globalThis as Record<symbol, Record<string, unknown>>)[resSymbol]!['dict'] as { hello: string })
        .hello,
    ).toBe('world');

    setResources({ converter: 'ok' });
    expect(Application.getResources()['converter']).toBe('ok');

    // Trace.write symbol hook dispatches to registered Trace writers
    const written: string[] = [];
    const writer: TraceWriter = {
      write(msg, cat) {
        written.push(`${cat}:${String(msg)}`);
      },
    };
    Trace.clearWriters();
    Trace.addWriter(writer);
    Trace.setCategories(Trace.categories.Binding);
    Trace.enable();

    const traceHook = (globalThis as Record<symbol, unknown>)[traceSymbol] as (
      msg: unknown,
      cat: string,
      type?: number,
    ) => void;
    expect(typeof traceHook).toBe('function');
    traceHook('binding-error', Trace.categories.Binding);
    expect(written).toEqual(['Binding:binding-error']);

    // helpers-common functions
    setRootView({ tag: 'manual' });
    expect(getRootView<{ tag: string }>()?.tag).toBe('manual');
    setAppMainEntry({ moduleName: 'main-page' });
    expect(getMainEntry()).toEqual({ moduleName: 'main-page' });
    expect(getAppMainEntry()).toEqual({ moduleName: 'main-page' });
    setNativeApp({ native: true });
    expect(getNativeApp()).toEqual({ native: true });
    setAppInBackground(true);
    expect(isAppInBackground()).toBe(true);
    setAutoSystemAppearanceChanged(false);
    expect(getAutoSystemAppearanceChanged()).toBe(false);
    expect(systemAppearance()).toBe('light');
    expect(orientation()).toBe('portrait');
    expect(layoutDirection()).toBe('ltr');
    expect(getApplicationProperties()).toEqual({
      orientation: 'portrait',
      systemAppearance: 'light',
    });

    const visited: string[] = [];
    const tree = {
      id: 'root',
      eachChild(cb: (c: unknown) => boolean) {
        cb({ id: 'child-1' });
        return true;
      },
    };
    forEachLoadedView({ getRootView: () => tree }, (v) => {
      visited.push((v as { id: string }).id);
    });
    expect(visited).toEqual(['root', 'child-1']);

    initImageCache(undefined, CacheMode.memory);
    setImageFetcher({ kind: 'mock-fetcher' });
    expect(getImageFetcher()).toEqual({ kind: 'mock-fetcher' });
  });
});

// ---------------------------------------------------------------------------
// 5. ImageSource: fromFontIconCodeSync, fromResourceSync fallback, edge cases
// ---------------------------------------------------------------------------

describe('Wave 4 Core Polish: ImageSource', () => {
  beforeEach(() => {
    resetFileSystem();
    ImageSource.clearResources();
  });

  afterEach(() => {
    ImageSource.clearResources();
    vi.restoreAllMocks();
  });

  it('creates valid PNG ImageSource via fromFontIconCodeSync even when fontSize is NaN or omitted', () => {
    const img1 = ImageSource.fromFontIconCodeSync('F10B', { fontSize: NaN }, new Color('red'));
    expect(img1).not.toBeNull();
    expect(img1!.width).toBe(16);
    expect(img1!.height).toBe(16);
    expect(img1!.toBase64String('png')).toBeTruthy();

    const img2 = ImageSource.fromFontIconCodeSync('F10B', { fontSize: 32 }, new Color('blue'));
    expect(img2).not.toBeNull();
    expect(img2!.width).toBe(32);
    expect(img2!.height).toBe(32);

    expect(ImageSource.fromFontIconCodeSync('')).toBeNull();
  });

  it('supports headless fromResourceSync via resource registry and app resource folders', async () => {
    // Unknown resource still returns null
    expect(ImageSource.fromResourceSync('definitely_missing_res')).toBeNull();

    // Registry lookup (base64, Uint8Array, ImageSource)
    ImageSource.registerResource('icon', SAMPLE_PNG_4X4_B64);
    const fromReg = ImageSource.fromResourceSync('icon');
    expect(fromReg).not.toBeNull();
    expect(fromReg!.width).toBe(4);
    expect(fromReg!.height).toBe(4);

    // res:// via fromFileOrResourceSync & async fromFileOrResource
    const viaPrefix = ImageSource.fromFileOrResourceSync('res://icon');
    expect(viaPrefix?.height).toBe(4);
    const viaAsync = await ImageSource.fromFileOrResource('res://icon');
    expect(viaAsync?.height).toBe(4);

    ImageSource.unregisterResource('icon');
    expect(ImageSource.fromResourceSync('icon')).toBeNull();

    // File-system fallback in knownFolders.currentApp()/assets/<name>.png
    const assetPath = fsPath.join(knownFolders.currentApp().path, 'assets', 'app_icon.png');
    File.fromPath(assetPath).writeSync(makePngBytes(48, 48));
    const fromFs = ImageSource.fromResourceSync('app_icon');
    expect(fromFs).not.toBeNull();
    expect(fromFs!.width).toBe(48);
    expect(fromFs!.height).toBe(48);
  });

  it('handles folder paths, empty ImageSource, quality clamping, and resize edge cases safely', () => {
    // Folder path passed to fromFileSync returns null (does not throw despite File.exists(folder) === true)
    const dirPath = fsPath.join(knownFolders.documents().path, 'some-dir');
    Folder.fromPath(dirPath);
    expect(ImageSource.fromFileSync(dirPath)).toBeNull();

    // saveToFile to a folder path returns false cleanly
    const pngBytes = decodeBase64(SAMPLE_PNG_4X4_B64)!;
    const img = ImageSource.fromDataSync(pngBytes)!;
    expect(img.saveToFile(dirPath, 'png')).toBe(false);

    // saveToFile with quality and toBase64String with quality (PNG & JPEG)
    const outPath = fsPath.join(knownFolders.documents().path, 'out.png');
    expect(img.saveToFile(outPath, 'png', 70)).toBe(true);
    expect(File.exists(outPath)).toBe(true);
    expect(img.toBase64String('png', 80)?.startsWith('iVBORw0KGgoAAAANSUhEUgAAAAQAAAAECAIAAAAmkwkpAAA')).toBe(
      true,
    );
    expect(img.toBase64String('jpeg', 80)?.startsWith('/9j/4AAQSkZJRgAB')).toBe(true);

    // Empty ImageSource returns null/false cleanly
    const empty = new ImageSource();
    expect(empty.toBase64String('png')).toBeNull();
    expect(empty.saveToFile(outPath, 'png')).toBe(false);
    expect(() => empty.resize(100)).toThrow();

    // Extreme aspect ratio resize never produces 0px dimension
    expect(getScaledDimensions(1000, 1, 10)).toEqual({ width: 10, height: 1 });
    expect(getScaledDimensions(100, 100, 0)).toEqual({ width: 1, height: 1 });

    // Windows file:///C:/... path resolution
    expect(resolveImageFilePath('file:///C:/images/pic.png')).toBe('C:/images/pic.png');
    expect(resolveImageFilePath('file:///tmp/pic.png')).toBe('/tmp/pic.png');
  });
});
