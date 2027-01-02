import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { Application } from '../src/application/index.js';
import {
  AndroidDirectory,
  File,
  createMemoryFileSystemBackend,
  knownFolders,
  path as fsPath,
  resetFileSystem,
  setFileSystemBackend,
} from '../src/file-system/index.js';
import {
  Deprecated,
  Experimental,
  System,
  _unregisterModule,
  atob as nsAtob,
  btoa as nsBtoa,
  getRegisteredModules,
  installGlobals,
  loadModule,
  moduleExists,
  moduleMerge,
  registerBundlerModules,
  registerModule,
  zonedCallback,
} from '../src/globals.js';
import { ImageAsset } from '../src/image-asset.js';
import { ImageSource, decodeBase64 } from '../src/image-source.js';
import { platformNames, resetPlatformInfo, setPlatformInfo } from '../src/platform/index.js';
import {
  clearInterval as nsClearInterval,
  clearTimeout as nsClearTimeout,
  setInterval as nsSetInterval,
  setTimeout as nsSetTimeout,
} from '../src/timer.js';
import { Utils } from '../src/utils/index.js';
import { NSWorker } from '../src/worker.js';
import { NSBlob, NSFile, NSFileReader, NSFormData, XMLHttpRequest } from '../src/xhr.js';

const SAMPLE_PNG_4X4_B64 =
  'iVBORw0KGgoAAAANSUhEUgAAAAQAAAAECAIAAAAmkwkpAAAAA3NCSVQICAjb4U/gAAAAFUlEQVQImWP8z4AAjAz/kTnIPGQAAG86AwGcuMlCAAAAAElFTkSuQmCC';

describe('Wave 5 Core: globals', () => {
  afterEach(() => {
    _unregisterModule('wave5-test-mod');
    _unregisterModule('pages/home');
    _unregisterModule('./pages/home');
    _unregisterModule('pages/home.js');
    _unregisterModule('./pages/home.js');
    _unregisterModule('pages/home.xml');
    _unregisterModule('./pages/home.xml');
    vi.restoreAllMocks();
  });

  it('installs NativeScript globals including System, decorators, moduleMerge, WeakRef.prototype.get, XHR, and Worker', () => {
    installGlobals();
    const g = globalThis as Record<string, unknown>;

    expect(typeof g['System']).toBe('object');
    expect(typeof (g['System'] as { import: unknown }).import).toBe('function');
    expect(typeof g['zonedCallback']).toBe('function');
    expect(typeof g['moduleMerge']).toBe('function');
    expect(typeof g['registerModule']).toBe('function');
    expect(typeof g['registerBundlerModules']).toBe('function');
    expect(typeof g['loadModule']).toBe('function');
    expect(typeof g['moduleExists']).toBe('function');
    expect(typeof g['getRegisteredModules']).toBe('function');
    expect(typeof g['Deprecated']).toBe('function');
    expect(typeof g['Experimental']).toBe('function');
    expect(typeof g['XMLHttpRequest']).toBe('function');
    expect(typeof g['Worker']).toBe('function');

    // WeakRef.prototype.get alias
    const target = { hello: 'world' };
    const ref = new WeakRef(target) as WeakRef<typeof target> & { get(): typeof target | undefined };
    expect(typeof ref.get).toBe('function');
    expect(ref.get()).toBe(target);
  });

  it('supports registerModule, registerBundlerModules, loadModule, moduleExists, getRegisteredModules, and System.import', async () => {
    registerModule('wave5-test-mod', () => ({ value: 42 }));
    expect(moduleExists('wave5-test-mod')).toBe(true);
    expect(getRegisteredModules()).toContain('wave5-test-mod');
    expect(loadModule('wave5-test-mod')).toEqual({ value: 42 });
    expect(await System.import('wave5-test-mod')).toEqual({ value: 42 });

    _unregisterModule('wave5-test-mod');
    expect(moduleExists('wave5-test-mod')).toBe(false);

    // registerBundlerModules maps .ts -> .js nicknames and .xml paths
    const files: Record<string, unknown> = {
      './pages/home.ts': { page: 'home-ts' },
      './pages/home.xml': '<Page />',
    };
    const ctx = Object.assign((id: string) => files[id], {
      keys: () => Object.keys(files),
    });
    registerBundlerModules(ctx);

    expect(moduleExists('pages/home')).toBe(true);
    expect(loadModule('pages/home')).toEqual({ page: 'home-ts' });
    expect(loadModule('pages/home.xml')).toBe('<Page />');
  });

  it('implements moduleMerge, zonedCallback, Deprecated, Experimental, and btoa/atob', () => {
    const dest: Record<string, unknown> = { a: 1 };
    moduleMerge({ b: 2, c: 3 }, dest);
    expect(dest).toEqual({ a: 1, b: 2, c: 3 });

    const fn = () => 'ok';
    expect(zonedCallback(fn)).toBe(fn);

    const logSpy = vi.spyOn(console, 'log').mockImplementation(() => {});
    const desc: PropertyDescriptor = { value: (x: number) => x * 2 };
    Deprecated({}, 'oldFn', desc);
    expect((desc.value as (n: number) => number)(5)).toBe(10);
    expect(logSpy).toHaveBeenCalledWith('oldFn is deprecated');

    const expDesc: PropertyDescriptor = { value: (x: number) => x + 1 };
    Experimental({}, 'betaFn', expDesc);
    expect((expDesc.value as (n: number) => number)(5)).toBe(6);
    expect(logSpy).toHaveBeenCalledWith('betaFn is experimental');

    expect(nsAtob(nsBtoa('NativeScript'))).toBe('NativeScript');
  });
});

describe('Wave 5 Core: XMLHttpRequest & XHR helpers', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('transitions through readyStates, exposes status/statusText/headers, and parses JSON/ArrayBuffer/Blob', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (url, init) => {
      const target = String(url);
      if (target.endsWith('/json')) {
        return new Response(JSON.stringify({ ok: true, method: init?.method }), {
          status: 200,
          headers: { 'Content-Type': 'application/json', 'X-Trace': 'abc' },
        });
      }
      return new Response(new Uint8Array([1, 2, 3, 4]), {
        status: 200,
        headers: { 'Content-Type': 'image/jpeg', 'Content-Length': '4' },
      });
    });

    // JSON response
    const states: number[] = [];
    const xhr = new XMLHttpRequest();
    expect(xhr.readyState).toBe(XMLHttpRequest.UNSENT);

    const jsonResult = await new Promise<unknown>((resolve, reject) => {
      xhr.onreadystatechange = () => {
        states.push(xhr.readyState);
        if (xhr.readyState === XMLHttpRequest.DONE) {
          resolve(xhr.response);
        }
      };
      xhr.onerror = reject;
      xhr.open('POST', 'https://example.test/json');
      xhr.setRequestHeader('Content-Type', 'application/json');
      xhr.responseType = 'json';
      xhr.send(JSON.stringify({ hello: 'world' }));
    });

    expect(states).toEqual([1, 2, 3, 4]);
    expect(xhr.status).toBe(200);
    expect(xhr.statusText).toBe('OK');
    expect(xhr.getResponseHeader('content-type')).toBe('application/json');
    expect(xhr.getAllResponseHeaders()).toContain('x-trace: abc');
    expect(jsonResult).toEqual({ ok: true, method: 'POST' });
    expect(() => xhr.responseText).toThrow();

    // ArrayBuffer response
    const abXhr = new XMLHttpRequest();
    const ab = await new Promise<ArrayBuffer>((resolve, reject) => {
      abXhr.onload = () => resolve(abXhr.response as ArrayBuffer);
      abXhr.onerror = reject;
      abXhr.open('GET', 'https://example.test/img');
      abXhr.responseType = 'arraybuffer';
      abXhr.send();
    });
    expect(ab.byteLength).toBe(4);

    // Blob response
    const blobXhr = new XMLHttpRequest();
    const blob = await new Promise<Blob>((resolve, reject) => {
      blobXhr.onload = () => resolve(blobXhr.response as Blob);
      blobXhr.onerror = reject;
      blobXhr.open('GET', 'https://example.test/img');
      blobXhr.responseType = 'blob';
      blobXhr.send();
    });
    expect(blob.size).toBe(4);
    expect(blob.type).toBe('image/jpeg');
  });

  it('matches @nativescript/core abort(), responseType validation, and internal event hooks', () => {
    const xhr = new XMLHttpRequest();
    expect(() => {
      xhr.responseType = 'document';
    }).toThrow("Response type of 'document' not supported.");

    // Abort after open (before send) keeps state OPENED
    xhr.open('POST', 'https://example.test/post');
    xhr.abort();
    expect(xhr.readyState).toBe(XMLHttpRequest.OPENED);

    // Abort after send fires readystatechange synchronously and blocks re-send
    vi.spyOn(globalThis, 'fetch').mockImplementation(() => new Promise(() => {}));
    let stateChangedOnAbort = false;
    xhr.onreadystatechange = () => {
      stateChangedOnAbort = true;
    };
    xhr.send('payload');
    xhr.abort();
    expect(stateChangedOnAbort).toBe(true);
    expect(xhr.readyState).toBe(XMLHttpRequest.UNSENT);
    expect(() => xhr.send('again')).toThrow(
      "Failed to execute 'send' on 'XMLHttpRequest': The object's state must be OPENED.",
    );

    // Internal hooks (_setReadyState, _setRequestError, _loadResponse)
    const hookXhr = new XMLHttpRequest();
    let loaded = false;
    let errData: unknown = null;
    hookXhr.addEventListener('load', () => {
      loaded = true;
    });
    hookXhr.onerror = (e) => {
      errData = e;
    };
    hookXhr._setReadyState(hookXhr.DONE);
    expect(loaded).toBe(true);

    hookXhr._errorFlag = true;
    hookXhr._setRequestError('error', 'boom');
    expect(errData).toBe('boom');
  });

  it('sends padded TypedArray views, DataView, FormData, and Blob accurately', async () => {
    const seenBodies: Array<{ body: BodyInit | null | undefined; ct: string | undefined }> = [];
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (_url, init) => {
      const headers = init?.headers as Record<string, string> | undefined;
      seenBodies.push({ body: init?.body, ct: headers?.['Content-Type'] });
      return new Response('{}', { status: 200, headers: { 'Content-Type': 'application/json' } });
    });

    const padded = new Uint8Array([0, 0, 65, 66, 67, 0, 0]);
    const sub = padded.subarray(2, 5); // "ABC"

    const sendAndAwait = (payload: unknown, contentType?: string) =>
      new Promise<void>((resolve, reject) => {
        const req = new XMLHttpRequest();
        req.open('POST', 'https://example.test/post');
        if (contentType) {
          req.setRequestHeader('Content-Type', contentType);
        }
        req.onload = () => resolve();
        req.onerror = reject;
        req.send(payload);
      });

    await sendAndAwait(sub, 'application/octet-stream');
    await sendAndAwait(new DataView(sub.buffer, sub.byteOffset, sub.byteLength), 'application/octet-stream');
    await sendAndAwait(new Blob([sub], { type: 'application/json' }));

    const fd = new FormData();
    fd.append('k1', 'v1');
    fd.append('k2', 'v2');
    await sendAndAwait(fd, 'application/x-www-form-urlencoded');

    expect(Array.from(seenBodies[0]!.body as Uint8Array)).toEqual([65, 66, 67]);
    expect(Array.from(seenBodies[1]!.body as Uint8Array)).toEqual([65, 66, 67]);
    expect(Array.from(seenBodies[2]!.body as Uint8Array)).toEqual([65, 66, 67]);
    expect(seenBodies[2]!.ct).toBe('application/json');
    expect(seenBodies[3]!.body).toBe('k1=v1&k2=v2');
  });

  it('supports NSFormData, NSBlob, NSFile, and NSFileReader', async () => {
    const form = new NSFormData();
    form.append('a', '1');
    form.append('b', 'two words');
    expect(form.toString()).toBe('a=1&b=two%20words');

    const file = new NSFile(['hello'], 'dir/test.txt', { type: 'text/plain' });
    expect(file.name).toBe('dir:test.txt');
    expect(file.size).toBe(5);
    expect(await file.text()).toBe('hello');

    const reader = new NSFileReader();
    const readText = await new Promise<string>((resolve, reject) => {
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = reject;
      reader.readAsText(new NSBlob(['abc'], { type: 'text/plain' }));
    });
    expect(readText).toBe('abc');
  });
});

describe('Wave 5 Core: Worker', () => {
  let tmpDir: string;

  beforeEach(() => {
    tmpDir = mkdtempSync(path.join(tmpdir(), 'ns-worker-test-'));
  });

  afterEach(() => {
    rmSync(tmpDir, { recursive: true, force: true });
  });

  it('executes an extensionless .ts Web Worker script and delivers postMessage events', async () => {
    const scriptFile = path.join(tmpDir, 'echo-worker.ts');
    writeFileSync(scriptFile, "const msg: string = 'hello-from-worker'; postMessage(msg);\n", 'utf8');

    const worker = new NSWorker(pathToFileURL(path.join(tmpDir, 'echo-worker')));
    const received = await new Promise<unknown>((resolve, reject) => {
      worker.onmessage = (ev) => resolve(ev.data);
      worker.onerror = (ev) => reject(ev.error ?? new Error(ev.message));
    });
    expect(received).toBe('hello-from-worker');
    worker.terminate();
  });

  it('supports bidirectional worker messaging and reports missing scripts via onerror', async () => {
    const pingFile = path.join(tmpDir, 'ping-worker.js');
    writeFileSync(
      pingFile,
      'onmessage = (ev) => { postMessage({ reply: ev.data.value * 2 }); };\n',
      'utf8',
    );

    const worker = new NSWorker(pingFile);
    const reply = await new Promise<unknown>((resolve, reject) => {
      worker.onmessage = (ev) => resolve(ev.data);
      worker.onerror = (ev) => reject(ev.error ?? new Error(ev.message));
      worker.postMessage({ value: 21 });
    });
    expect(reply).toEqual({ reply: 42 });
    worker.terminate();

    const missing = new NSWorker(path.join(tmpDir, 'does-not-exist.js'));
    const errMsg = await new Promise<string>((resolve) => {
      missing.onerror = (ev) => resolve(ev.message);
    });
    expect(errMsg).toContain('Worker script not found');
  });
});

describe('Wave 5 Core: Timer', () => {
  it('returns numeric timer IDs, coerces boolean/missing delays, and supports safe clearing', async () => {
    const id = nsSetTimeout(() => {}, 10);
    expect(typeof id).toBe('number');
    nsClearTimeout(id);
    nsClearTimeout(id); // idempotent

    const result = await new Promise<number>((resolve) => {
      nsSetTimeout(
        (val: unknown) => resolve(val as number),
        false as unknown as number,
        99,
      );
    });
    expect(result).toBe(99);

    let ticks = 0;
    const intervalId = nsSetInterval(() => {
      ticks++;
      if (ticks >= 2) {
        nsClearInterval(intervalId);
      }
    }, 5);
    expect(typeof intervalId).toBe('number');
    await new Promise((r) => setTimeout(r, 40));
    nsClearInterval(intervalId);
    expect(ticks).toBeGreaterThanOrEqual(2);
  });
});

describe('Wave 5 Core: FileSystem, Platform Utils, Application host slots, and ImageSource', () => {
  let tmpDir: string;

  beforeEach(() => {
    resetPlatformInfo();
    resetFileSystem();
    Application.reset();
    ImageSource.clearResources();
    ImageSource.clearResourceSearchDirs();
    tmpDir = mkdtempSync(path.join(tmpdir(), 'ns-core-fs-'));
  });

  afterEach(() => {
    resetPlatformInfo();
    resetFileSystem();
    Application.reset();
    ImageSource.clearResources();
    ImageSource.clearResourceSearchDirs();
    rmSync(tmpDir, { recursive: true, force: true });
  });

  it('enforces Android-only File.android.createFile and iOS-only knownFolders.ios guards', () => {
    expect(() =>
      File.android.createFile({
        directory: AndroidDirectory.DOWNLOADS,
        name: 'a.txt',
        mime: 'text/plain',
      }),
    ).toThrow('createFile is available on Android only!');

    expect(() => knownFolders.ios.library()).toThrow(
      'The "library" known folder is available on iOS only!',
    );

    setPlatformInfo({ device: { os: platformNames.android, sdkVersion: '34' } });
    const androidFile = File.android.createFile({
      directory: AndroidDirectory.DOWNLOADS,
      name: 'note.txt',
      mime: 'text/plain',
      relativePath: 'NativeScript',
    });
    androidFile.writeTextSync('android ok');
    expect(androidFile.readTextSync()).toBe('android ok');

    setPlatformInfo({ device: { os: platformNames.ios, osVersion: '18.2', sdkVersion: '18.2' } });
    expect(knownFolders.ios.library().isKnown).toBe(true);
  });

  it('exposes Utils.SDK_VERSION, Utils.ios.MajorVersion, and Application platform host methods', () => {
    expect(typeof Utils.SDK_VERSION).toBe('number');
    expect(Number.isNaN(Utils.SDK_VERSION)).toBe(false);
    expect(Utils.ios.MajorVersion).toBe(0);

    setPlatformInfo({ device: { os: platformNames.ios, osVersion: '17.4', sdkVersion: '17.4' } });
    expect(Utils.ios.MajorVersion).toBe(17);
    expect(Utils.SDK_VERSION).toBe(17.4);
    expect(Application.ios?.orientation?.()).toBe('portrait');
    expect(Application.ios?.systemAppearance?.()).toBe('light');
    expect(Application.ios?.layoutDirection?.()).toBe('ltr');

    Application.reset();
    setPlatformInfo({ device: { os: platformNames.android, sdkVersion: '35' } });
    expect(Utils.SDK_VERSION).toBe(35);
    expect(Application.android?.orientation?.()).toBe('portrait');
  });

  it('supports mounting a read-through host currentAppDir and loading/resizing/encoding real PNG files', async () => {
    const assetsDir = path.join(tmpDir, 'assets');
    const resDir = path.join(tmpDir, 'res');
    const pngBytes = decodeBase64(SAMPLE_PNG_4X4_B64)!;
    const { mkdirSync } = await import('node:fs');
    mkdirSync(assetsDir, { recursive: true });
    mkdirSync(resDir, { recursive: true });
    writeFileSync(path.join(assetsDir, 'small-image.png'), pngBytes);
    writeFileSync(path.join(resDir, 'icon.png'), pngBytes);

    setFileSystemBackend(createMemoryFileSystemBackend({ currentAppDir: tmpDir }));

    const fromTilde = ImageSource.fromFileSync('~/assets/small-image.png');
    expect(fromTilde).not.toBeNull();
    expect(fromTilde!.width).toBe(4);
    expect(fromTilde!.height).toBe(4);
    expect(fromTilde!.toBase64String('png')!.startsWith('iVBORw0KGgoAAAANSUhEUgAAAAQAAAAECAIAAAAmkwkpAAA')).toBe(true);
    expect(fromTilde!.toBase64String('jpeg')!.startsWith('/9j/4AAQSkZJRgAB')).toBe(true);

    // Save to sandboxed temp folder (does not mutate host disk)
    const savedPath = fsPath.join(knownFolders.temp().path, 'saved.png');
    expect(fromTilde!.saveToFile(savedPath, 'png')).toBe(true);
    expect(File.exists(savedPath)).toBe(true);

    // Resource lookup via addResourceSearchDir
    ImageSource.addResourceSearchDir(resDir);
    const icon = ImageSource.fromResourceSync('icon');
    expect(icon).not.toBeNull();
    expect(icon!.height).toBe(4);

    // ImageAsset exact scaling from mounted currentAppDir
    const asset = new ImageAsset('~/assets/small-image.png');
    asset.options = { width: 10, height: 11, keepAspectRatio: false, autoScaleFactor: false };
    const scaled = await ImageSource.fromAsset(asset);
    expect(scaled.width).toBe(10);
    expect(scaled.height).toBe(11);
  });
});
