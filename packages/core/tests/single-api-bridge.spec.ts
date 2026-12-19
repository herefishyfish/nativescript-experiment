import { afterEach, describe, expect, it, vi } from 'vitest';

import { Application } from '../src/application/index.js';
import {
  ApplicationSettings,
  resetApplicationSettings,
  setSharedPreferences,
} from '../src/application-settings.js';
import { Color } from '../src/color/index.js';
import { Dialogs, setDialogAdapter } from '../src/dialogs.js';
import {
  File,
  Folder,
  knownFolders,
  resetFileSystem,
} from '../src/file-system/index.js';
import { Http, getJSON, getString, request } from '../src/http.js';
import { ImageSource } from '../src/image-source.js';
import { clearInterval, clearTimeout, setInterval, setTimeout } from '../src/timer.js';
import { Utils } from '../src/utils/index.js';

const g = globalThis as Record<string, any>;

const origApplicationAndroid = Application.android;

function setMockAndroidApp(
  props: {
    context?: unknown;
    foregroundActivity?: unknown;
    startActivity?: unknown;
  } | undefined,
): void {
  Object.defineProperty(Application, 'android', {
    value: props,
    configurable: true,
    writable: true,
  });
}

function cleanupGlobals(): void {
  delete g.org;
  delete g.com;
  delete g.android;
  delete g.java;
  setMockAndroidApp(origApplicationAndroid);
  resetApplicationSettings();
  resetFileSystem();
  setDialogAdapter(null);
}

describe('Single-API Android bridge helpers + headless fallback parity', () => {
  afterEach(() => {
    cleanupGlobals();
    vi.restoreAllMocks();
  });

  // -------------------------------------------------------------------------
  // 1. Http (NsHttpHelper.requestDirect + DirectByteBuffer / UTF-8 fast path)
  // -------------------------------------------------------------------------

  describe('Http single-API bridge', () => {
    it('delegates request/getString/getJSON to NsHttpHelper.requestDirect without byte loops', async () => {
      const origFetch = globalThis.fetch;
      const origAbFrom = (ArrayBuffer as unknown as { from?: unknown }).from;
      const calls: Array<{ args: unknown[] }> = [];

      class MockDirectCallback {
        constructor(
          public readonly impl: {
            onResponse(
              statusCode: number,
              headersJson: string | null,
              bodyBuf: unknown,
              bodyUtf8: string | null,
              error: string | null,
            ): void;
          },
        ) {}
      }

      const fakeDirectBuf = { __directBytes: new Uint8Array([72, 101, 108, 108, 111]) };
      let abFromCalls = 0;
      (ArrayBuffer as unknown as { from: (src: unknown) => ArrayBuffer }).from = (src: unknown) => {
        abFromCalls++;
        const bytes = (src as { __directBytes: Uint8Array }).__directBytes;
        return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
      };

      g.org = {
        nativescript: {
          experiment: {
            NsHttpDirectCallback: MockDirectCallback,
            NsHttpHelper: {
              requestDirect(...args: unknown[]) {
                calls.push({ args });
                const cb = args[args.length - 1] as MockDirectCallback;
                if (args.length === 9 && args[7] === true) {
                  // UTF-8 direct string fast path for getString/getJSON
                  cb.impl.onResponse(
                    200,
                    JSON.stringify({ 'Content-Type': 'application/json' }),
                    null,
                    '{"ok":true,"count":42}',
                    null,
                  );
                } else {
                  cb.impl.onResponse(
                    201,
                    JSON.stringify({ 'X-Custom': 'yes' }),
                    fakeDirectBuf,
                    null,
                    null,
                  );
                }
              },
            },
          },
        },
      };

      try {
        (globalThis as Record<string, unknown>).fetch = undefined;

        // Binary/default POST uses 7-arg requestDirect with JSON headers + contiguous Uint8Array body
        const payload = new Uint8Array([10, 20, 30, 40]).subarray(1, 3);
        const res = await request({
          url: 'https://example.test/upload',
          method: 'POST',
          headers: { Authorization: 'Bearer tok', 'X-Trace': '1' },
          content: payload,
          timeout: 5000,
        });
        expect(res.statusCode).toBe(201);
        expect(res.headers['x-custom']).toBe('yes');
        expect(res.content?.toString()).toBe('Hello');
        expect(Array.from(res.content!.raw)).toEqual([72, 101, 108, 108, 111]);
        expect(abFromCalls).toBe(1);

        // Verify 7-arg call signature & sliced contiguous payload
        expect(calls[0]!.args.length).toBe(7);
        expect(calls[0]!.args[0]).toBe('POST');
        expect(calls[0]!.args[1]).toBe('https://example.test/upload');
        expect(JSON.parse(String(calls[0]!.args[2]))).toEqual({
          Authorization: 'Bearer tok',
          'X-Trace': '1',
        });
        expect(Array.from(calls[0]!.args[3] as Uint8Array)).toEqual([20, 30]);
        expect(calls[0]!.args[4]).toBe(2);
        expect(calls[0]!.args[5]).toBe(5000);

        // getJSON uses 9-arg requestDirect with decodeUtf8=true (0 ArrayBuffer.from calls!)
        const json = await getJSON<{ ok: boolean; count: number }>('https://example.test/data');
        expect(json).toEqual({ ok: true, count: 42 });
        expect(abFromCalls).toBe(1);
        expect(calls[1]!.args.length).toBe(9);
        expect(calls[1]!.args[6]).toBe(true); // followRedirects
        expect(calls[1]!.args[7]).toBe(true); // decodeUtf8

        // getString with dontFollowRedirects=true passes followRedirects=false, decodeUtf8=true
        const text = await getString({
          url: 'https://example.test/text',
          dontFollowRedirects: true,
        });
        expect(text).toBe('{"ok":true,"count":42}');
        expect(calls[2]!.args[6]).toBe(false);
        expect(calls[2]!.args[7]).toBe(true);
      } finally {
        (globalThis as Record<string, unknown>).fetch = origFetch;
        if (origAbFrom === undefined) {
          delete (ArrayBuffer as unknown as { from?: unknown }).from;
        } else {
          (ArrayBuffer as unknown as { from?: unknown }).from = origAbFrom;
        }
      }
    });

    it('gracefully falls back when ArrayBuffer.from is unavailable on ByteBuffer response', async () => {
      const origFetch = globalThis.fetch;
      const origAbFrom = (ArrayBuffer as unknown as { from?: unknown }).from;
      delete (ArrayBuffer as unknown as { from?: unknown }).from;

      class MockDirectCallback {
        constructor(
          public readonly impl: {
            onResponse(
              statusCode: number,
              headersJson: string | null,
              bodyBuf: unknown,
              bodyUtf8: string | null,
              error: string | null,
            ): void;
          },
        ) {}
      }

      const raw = [65, 66, 67];
      const javaLikeBuf = {
        remaining: () => raw.length,
        get: (i: number) => raw[i]!,
      };

      g.org = {
        nativescript: {
          experiment: {
            NsHttpDirectCallback: MockDirectCallback,
            NsHttpHelper: {
              requestDirect(...args: unknown[]) {
                const cb = args[args.length - 1] as MockDirectCallback;
                cb.impl.onResponse(200, '{}', javaLikeBuf, null, null);
              },
            },
          },
        },
      };

      try {
        (globalThis as Record<string, unknown>).fetch = undefined;
        const res = await Http.request({ url: 'https://example.test/fallback' });
        expect(res.content?.toString()).toBe('ABC');
      } finally {
        (globalThis as Record<string, unknown>).fetch = origFetch;
        if (origAbFrom !== undefined) {
          (ArrayBuffer as unknown as { from?: unknown }).from = origAbFrom;
        }
      }
    });
  });

  // -------------------------------------------------------------------------
  // 2. FileSystem (NsFileSystemHelper 1-call delegation + DirectByteBuffer)
  // -------------------------------------------------------------------------

  describe('FileSystem single-API bridge', () => {
    it('delegates CRUD, bulk DirectByteBuffer I/O, copy, listEntries, and deleteRecursive to NsFileSystemHelper', () => {
      const origAbFrom = (ArrayBuffer as unknown as { from?: unknown }).from;
      const files = new Map<string, Uint8Array>();
      const dirs = new Set<string>(['/ns/docs', '/ns/ext', '/ns/tmp', '/ns/app']);
      const callCounts: Record<string, number> = {};
      const track = (name: string) => {
        callCounts[name] = (callCounts[name] ?? 0) + 1;
      };

      (ArrayBuffer as unknown as { from: (src: unknown) => ArrayBuffer }).from = (src: unknown) => {
        const bytes = (src as { __direct: Uint8Array }).__direct;
        return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
      };

      const fsHelper = {
        initKnownDirsJson: vi.fn(() => {
          track('initKnownDirsJson');
          return JSON.stringify({
            documents: '/ns/docs',
            externalDocuments: '/ns/ext',
            temp: '/ns/tmp',
            currentApp: '/ns/app',
          });
        }),
        statPacked: vi.fn((p: string) => {
          track('statPacked');
          const isDir = dirs.has(p);
          const data = files.get(p);
          const isFile = data !== undefined;
          return [isDir || isFile ? 1 : 0, isDir ? 1 : 0, isFile ? 1 : 0, data?.byteLength ?? 0, 1700000000000];
        }),
        ensureDir: vi.fn((p: string) => {
          track('ensureDir');
          dirs.add(p);
          return true;
        }),
        ensureFile: vi.fn((p: string) => {
          track('ensureFile');
          if (!files.has(p)) files.set(p, new Uint8Array(0));
          return true;
        }),
        readBytesDirect: vi.fn((p: string) => {
          track('readBytesDirect');
          const d = files.get(p);
          return d && d.byteLength > 0 ? { __direct: d } : null;
        }),
        writeBytesDirect: vi.fn((p: string, buf: Uint8Array | null, len: number, append = false) => {
          track('writeBytesDirect');
          const incoming = buf && len > 0 ? buf.slice(0, len) : new Uint8Array(0);
          if (append && files.has(p)) {
            const prev = files.get(p)!;
            const merged = new Uint8Array(prev.length + incoming.length);
            merged.set(prev, 0);
            merged.set(incoming, prev.length);
            files.set(p, merged);
          } else {
            files.set(p, incoming);
          }
          return true;
        }),
        readText: vi.fn((p: string) => {
          track('readText');
          return new TextDecoder().decode(files.get(p) ?? new Uint8Array(0));
        }),
        writeText: vi.fn((p: string, text: string) => {
          track('writeText');
          files.set(p, new TextEncoder().encode(text));
          return true;
        }),
        appendText: vi.fn((p: string, text: string) => {
          track('appendText');
          const prev = files.get(p) ?? new Uint8Array(0);
          const add = new TextEncoder().encode(text);
          const merged = new Uint8Array(prev.length + add.length);
          merged.set(prev, 0);
          merged.set(add, prev.length);
          files.set(p, merged);
          return true;
        }),
        copyFile: vi.fn((src: string, dst: string) => {
          track('copyFile');
          const data = files.get(src);
          if (!data) return false;
          files.set(dst, data.slice());
          return true;
        }),
        rename: vi.fn((src: string, dst: string) => {
          track('rename');
          const data = files.get(src);
          if (!data) return false;
          files.delete(src);
          files.set(dst, data);
          return true;
        }),
        deleteRecursive: vi.fn((p: string) => {
          track('deleteRecursive');
          files.delete(p);
          dirs.delete(p);
          return true;
        }),
        clearFolder: vi.fn((p: string) => {
          track('clearFolder');
          const prefix = `${p}/`;
          for (const k of Array.from(files.keys())) {
            if (k.startsWith(prefix)) files.delete(k);
          }
          return true;
        }),
        listEntriesJson: vi.fn((p: string) => {
          track('listEntriesJson');
          const prefix = `${p}/`;
          const entries: Array<{ name: string; path: string; isDirectory: boolean }> = [];
          for (const k of files.keys()) {
            if (k.startsWith(prefix) && !k.slice(prefix.length).includes('/')) {
              entries.push({ name: k.slice(prefix.length), path: k, isDirectory: false });
            }
          }
          return JSON.stringify(entries);
        }),
      };

      g.com = {
        tns: {
          NativeScriptApplication: {
            getInstance: () => ({ getApplicationContext: () => ({ __ctx: true }) }),
          },
        },
      };
      g.org = { nativescript: { experiment: { NsFileSystemHelper: fsHelper } } };

      try {
        resetFileSystem();
        expect(callCounts.initKnownDirsJson).toBe(1);

        const docs = knownFolders.documents();
        expect(docs.path).toBe('/ns/docs');

        const f = docs.getFile('note.txt');
        f.writeTextSync('Hello');
        f.appendTextSync(' World');
        expect(f.readTextSync()).toBe('Hello World');
        expect(callCounts.writeText).toBe(1);
        expect(callCounts.appendText).toBe(1);
        expect(callCounts.readText).toBe(1);

        const bin = docs.getFile('bin.dat');
        bin.writeSync(new Uint8Array([1, 2, 254, 255]));
        bin.appendSync(new Uint8Array([9]));
        expect(Array.from(bin.readSync())).toEqual([1, 2, 254, 255, 9]);
        expect(callCounts.writeBytesDirect).toBe(2);
        expect(callCounts.readBytesDirect).toBe(1);

        expect(bin.size).toBe(5);
        expect(bin.lastModified.getTime()).toBe(1700000000000);
        expect(File.exists(bin.path)).toBe(true);
        expect(Folder.exists(docs.path)).toBe(true);

        expect(bin.copySync('/ns/tmp/bin-copy.dat')).toBe(true);
        expect(callCounts.copyFile).toBe(1);

        bin.renameSync('bin2.dat');
        expect(callCounts.rename).toBe(1);

        const entities = docs.getEntitiesSync();
        expect(entities.map((e) => e.name).sort()).toEqual(['bin2.dat', 'note.txt']);
        expect(callCounts.listEntriesJson).toBe(1);

        f.removeSync();
        expect(callCounts.deleteRecursive).toBe(1);

        docs.clearSync();
        expect(callCounts.clearFolder).toBe(1);
      } finally {
        if (origAbFrom === undefined) {
          delete (ArrayBuffer as unknown as { from?: unknown }).from;
        } else {
          (ArrayBuffer as unknown as { from?: unknown }).from = origAbFrom;
        }
      }
    });
  });

  // -------------------------------------------------------------------------
  // 3. ApplicationSettings (NsAppSettingsHelper + NaN/defaultValue/IEEE-754)
  // -------------------------------------------------------------------------

  describe('ApplicationSettings single-API bridge', () => {
    it('delegates to NsAppSettingsHelper in 1 call and preserves NaN, -0, Infinity, and defaultValue', () => {
      const store = new Map<string, unknown>();
      let initCalls = 0;

      const helper = {
        init: vi.fn(() => {
          initCalls++;
        }),
        hasKey: vi.fn((k: string) => store.has(k)),
        getBoolean: vi.fn((k: string) => (!store.has(k) ? -1 : store.get(k) ? 1 : 0)),
        setBoolean: vi.fn((k: string, v: boolean) => {
          store.set(k, v);
        }),
        getString: vi.fn((k: string, def: string | null) =>
          store.has(k) ? String(store.get(k)) : def,
        ),
        setString: vi.fn((k: string, v: string) => {
          store.set(k, v);
        }),
        getNumber: vi.fn((k: string) => (store.has(k) ? (store.get(k) as number) : null)),
        setNumber: vi.fn((k: string, v: number) => {
          store.set(k, v);
        }),
        remove: vi.fn((k: string) => {
          store.delete(k);
        }),
        clear: vi.fn(() => {
          store.clear();
        }),
        flush: vi.fn(() => true),
        getAllKeysJson: vi.fn(() => JSON.stringify(Array.from(store.keys()))),
      };

      setMockAndroidApp({ context: { __mockCtx: true } });
      g.org = { nativescript: { experiment: { NsAppSettingsHelper: helper } } };

      expect(ApplicationSettings.getBoolean('missing')).toBeUndefined();
      expect(ApplicationSettings.getBoolean('missing', true)).toBe(true);
      expect(ApplicationSettings.getString('missing')).toBeUndefined();
      expect(ApplicationSettings.getString('missing', 'def')).toBe('def');
      expect(ApplicationSettings.getNumber('missing')).toBeUndefined();
      expect(ApplicationSettings.getNumber('missing', 99.5)).toBe(99.5);

      ApplicationSettings.setBoolean('flag', false);
      expect(ApplicationSettings.getBoolean('flag', true)).toBe(false);
      ApplicationSettings.setString('empty', '');
      expect(ApplicationSettings.getString('empty', 'non-empty')).toBe('');

      // IEEE-754 special values: NaN must NOT fall back to defaultValue!
      ApplicationSettings.setNumber('nanKey', Number.NaN);
      expect(Number.isNaN(ApplicationSettings.getNumber('nanKey', 42))).toBe(true);
      ApplicationSettings.setNumber('negZero', -0);
      expect(Object.is(ApplicationSettings.getNumber('negZero'), -0)).toBe(true);
      ApplicationSettings.setNumber('inf', Number.POSITIVE_INFINITY);
      expect(ApplicationSettings.getNumber('inf')).toBe(Number.POSITIVE_INFINITY);
      ApplicationSettings.setNumber('precise', 54.3210987654321);
      expect(ApplicationSettings.getNumber('precise')).toBe(54.3210987654321);

      expect(ApplicationSettings.getAllKeys().sort()).toEqual([
        'empty',
        'flag',
        'inf',
        'nanKey',
        'negZero',
        'precise',
      ]);
      expect(ApplicationSettings.flush()).toBe(true);
      expect(initCalls).toBe(1);

      ApplicationSettings.remove('nanKey');
      expect(ApplicationSettings.hasKey('nanKey')).toBe(false);
      ApplicationSettings.clear();
      expect(ApplicationSettings.getAllKeys()).toEqual([]);

      // Explicit setSharedPreferences override still takes precedence over NsAppSettingsHelper
      const mockPrefs = {
        contains: () => true,
        getBoolean: () => true,
        getString: () => 'override',
        edit: () => ({
          putBoolean() {
            return this;
          },
          putString() {
            return this;
          },
          remove() {
            return this;
          },
          clear() {
            return this;
          },
          apply() {},
          commit: () => true,
        }),
        getAll: () => ({
          keySet: () => ({ iterator: () => ({ hasNext: () => false, next: () => null }) }),
        }),
      };
      setSharedPreferences(mockPrefs);
      expect(ApplicationSettings.getString('any')).toBe('override');
    });
  });

  // -------------------------------------------------------------------------
  // 4. Timer (NsTimerHelper 1-call schedule + 0 JNI calls per interval tick)
  // -------------------------------------------------------------------------

  describe('Timer single-API bridge', () => {
    it('schedules setTimeout/setInterval via NsTimerHelper with 1 cached callback and re-entrant clearInterval', () => {
      let cbConstructCount = 0;
      const scheduled = new Map<
        number,
        { delayMs: number; repeatMs: number; cb: MockTimerCallback }
      >();
      const cancelled: number[] = [];

      class MockTimerCallback {
        constructor(public readonly impl: { onTick(id: number): void }) {
          cbConstructCount++;
        }
      }

      const timerHelper = {
        schedule: vi.fn((id: number, delayMs: number, repeatMs: number, cb: MockTimerCallback) => {
          scheduled.set(id, { delayMs, repeatMs, cb });
        }),
        cancel: vi.fn((id: number) => {
          cancelled.push(id);
          scheduled.delete(id);
        }),
        clearAll: vi.fn(() => {
          scheduled.clear();
        }),
      };

      g.org = {
        nativescript: {
          experiment: {
            NsTimerHelper: timerHelper,
            NsTimerCallback: MockTimerCallback,
          },
        },
      };

      // setTimeout -> repeatMs = -1
      const timeoutFired: unknown[] = [];
      const t1 = setTimeout((a, b) => timeoutFired.push([a, b]), 25, 'x', 7);
      expect(typeof t1).toBe('number');
      expect(scheduled.get(t1)?.delayMs).toBe(25);
      expect(scheduled.get(t1)?.repeatMs).toBe(-1);

      // Simulate Kotlin firing t1
      scheduled.get(t1)!.cb.impl.onTick(t1);
      expect(timeoutFired).toEqual([['x', 7]]);
      // Firing a second time is ignored because one-shot entry was removed
      scheduled.get(t1)!.cb.impl.onTick(t1);
      expect(timeoutFired).toHaveLength(1);

      // setInterval with delay <= 0 passes delayMs = 0, repeatMs = 0 (repeating!)
      let ticks = 0;
      const i1 = setInterval(() => {
        ticks++;
        if (ticks === 3) {
          clearInterval(i1);
        }
      }, -10);
      expect(scheduled.get(i1)?.delayMs).toBe(0);
      expect(scheduled.get(i1)?.repeatMs).toBe(0);

      const intervalCb = scheduled.get(i1)!.cb;
      const scheduleCallsBeforeTicks = timerHelper.schedule.mock.calls.length;
      intervalCb.impl.onTick(i1);
      intervalCb.impl.onTick(i1);
      intervalCb.impl.onTick(i1);
      // Zero JS->JNI schedule calls during interval ticks!
      expect(timerHelper.schedule.mock.calls.length).toBe(scheduleCallsBeforeTicks);
      expect(ticks).toBe(3);
      expect(cancelled).toContain(i1);

      // Further ticks after re-entrant clearInterval are ignored
      intervalCb.impl.onTick(i1);
      expect(ticks).toBe(3);

      // clearTimeout works on intervals too, and callback proxy was constructed only once!
      const i2 = setInterval(() => {}, 50);
      clearTimeout(i2);
      expect(cancelled).toContain(i2);
      expect(cbConstructCount).toBe(1);
    });
  });

  // -------------------------------------------------------------------------
  // 5. ImageSource (cached width/height + NsImageHelper 1-call delegation)
  // -------------------------------------------------------------------------

  describe('ImageSource single-API bridge', () => {
    it('caches width/height on setNativeSource and delegates bitmap ops to NsImageHelper in 1 call', () => {
      let widthCalls = 0;
      let heightCalls = 0;
      const mockBitmap = {
        getWidth() {
          widthCalls++;
          return 128;
        },
        getHeight() {
          heightCalls++;
          return 64;
        },
      };

      const imageHelper = {
        loadResourceBitmap: vi.fn(() => mockBitmap),
        decodeFileWithExif: vi.fn(() => mockBitmap),
        decodeBytesDirect: vi.fn(() => mockBitmap),
        decodeBase64: vi.fn(() => mockBitmap),
        renderFontIcon: vi.fn(() => mockBitmap),
        saveBitmap: vi.fn(() => true),
        bitmapToBase64: vi.fn(() => 'AAAA'),
      };

      const mockCtx = { __ctx: true };
      setMockAndroidApp({ context: mockCtx });
      g.org = { nativescript: { experiment: { NsImageHelper: imageHelper } } };

      const fromRes = ImageSource.fromResourceSync('res://logo');
      expect(fromRes).not.toBeNull();
      expect(imageHelper.loadResourceBitmap).toHaveBeenCalledWith(mockCtx, 'logo');

      // Repeated .width / .height reads must NOT cross JNI again!
      expect(fromRes!.width).toBe(128);
      expect(fromRes!.width).toBe(128);
      expect(fromRes!.height).toBe(64);
      expect(fromRes!.height).toBe(64);
      expect(widthCalls).toBe(1);
      expect(heightCalls).toBe(1);

      expect(ImageSource.fromFileSync('/sdcard/photo.jpg')?.width).toBe(128);
      expect(imageHelper.decodeFileWithExif).toHaveBeenCalledWith('/sdcard/photo.jpg');

      const dataImg = ImageSource.fromDataSync(new Uint8Array([1, 2, 3, 4]));
      expect(dataImg?.width).toBe(128);
      expect(imageHelper.decodeBytesDirect).toHaveBeenCalledTimes(1);

      const b64Img = ImageSource.fromBase64Sync('AQID');
      expect(b64Img?.height).toBe(64);
      expect(imageHelper.decodeBase64).toHaveBeenCalledWith('AQID');

      const iconImg = ImageSource.fromFontIconCodeSync(
        '\uf001',
        { fontSize: 24, getAndroidTypeface: () => ({ __tf: true }) },
        new Color('#ff112233'),
      );
      expect(iconImg?.width).toBe(128);
      expect(imageHelper.renderFontIcon).toHaveBeenCalledTimes(1);

      expect(fromRes!.saveToFile('/sdcard/out.png', 'png', 90)).toBe(true);
      expect(imageHelper.saveBitmap).toHaveBeenCalledWith(mockBitmap, '/sdcard/out.png', 'png', 90);

      expect(fromRes!.toBase64String('jpeg', 80)).toBe('AAAA');
      expect(imageHelper.bitmapToBase64).toHaveBeenCalledWith(mockBitmap, 'jpeg', 80);
    });
  });

  // -------------------------------------------------------------------------
  // 6. Utils & Dialogs (NsAndroidUtils + JS resId cache + Dialogs runtime cache)
  // -------------------------------------------------------------------------

  describe('Utils & Dialogs single-API bridge & caching', () => {
    it('delegates Utils.android to NsAndroidUtils and caches resource IDs per context', () => {
      const utilsHelper = {
        getResourceId: vi.fn((_ctx: unknown, name: string) => (name === ':drawable/ic_star' ? 777 : 0)),
        getPaletteColor: vi.fn((_ctx: unknown, name: string) =>
          name === 'colorPrimary' ? -16744200 : null,
        ),
        setSoftInputVisible: vi.fn(),
        dismissSoftInputForActivity: vi.fn(),
      };

      const ctxA = { __ctx: 'A' };
      const ctxB = { __ctx: 'B' };
      const activity = { __act: true };
      setMockAndroidApp({ context: ctxA, foregroundActivity: activity });
      g.org = { nativescript: { experiment: { NsAndroidUtils: utilsHelper } } };

      // First lookup crosses helper; second lookup hits JS cache (0 JNI calls!)
      expect(Utils.android.resources.getDrawableId('ic_star')).toBe(777);
      expect(Utils.android.resources.getDrawableId('ic_star')).toBe(777);
      expect(utilsHelper.getResourceId).toHaveBeenCalledTimes(1);

      // Context change invalidates cache cleanly
      setMockAndroidApp({ context: ctxB, foregroundActivity: activity });
      expect(Utils.android.resources.getDrawableId('ic_star')).toBe(777);
      expect(utilsHelper.getResourceId).toHaveBeenCalledTimes(2);

      // Palette color
      expect(Utils.android.resources.getPalleteColor('colorPrimary')).toBe(-16744200);
      expect(Utils.android.resources.getPalleteColor('missingAttr')).toBeUndefined();
      expect(utilsHelper.getPaletteColor).toHaveBeenCalledTimes(2);

      // Soft input
      const fakeView = { __view: true };
      Utils.android.showSoftInput(fakeView);
      Utils.android.dismissSoftInput(fakeView);
      Utils.android.dismissSoftInput();
      expect(utilsHelper.setSoftInputVisible).toHaveBeenNthCalledWith(1, fakeView, true);
      expect(utilsHelper.setSoftInputVisible).toHaveBeenNthCalledWith(2, fakeView, false);
      expect(utilsHelper.dismissSoftInputForActivity).toHaveBeenCalledWith(activity);
    });

    it('caches NsAndroidRuntime handle in Dialogs and invalidates when runtime global changes', async () => {
      let lookupCount = 0;
      class MockDialogCallback {
        constructor(private readonly impl: { onResult(payload: string): void }) {}
        deliver(payload: string) {
          this.impl.onResult(payload);
        }
      }
      const runtime = {
        showAlertDialog(_t: string, _m: string, _ok: string, cb: MockDialogCallback) {
          cb.deliver('ok');
        },
        showConfirmDialog(_t: string, _m: string, _ok: string, _c: string, cb: MockDialogCallback) {
          cb.deliver('true');
        },
      };

      g.org = {
        nativescript: {
          experiment: {
            NsAndroidRuntime: {
              getInstanceOrNull() {
                lookupCount++;
                return runtime;
              },
            },
            NsDialogCallback: MockDialogCallback,
          },
        },
      };

      await Dialogs.alert('Hello 1');
      expect(await Dialogs.confirm('Sure?')).toBe(true);
      await Dialogs.alert('Hello 2');
      // NsAndroidRuntime.getInstanceOrNull() called ONCE across 3 dialog invocations!
      expect(lookupCount).toBe(1);

      // Deleting global invalidates cache cleanly
      delete g.org;
      expect(await Dialogs.confirm('Headless?')).toBe(false);
    });
  });
});
