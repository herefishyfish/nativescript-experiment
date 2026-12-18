import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  File,
  knownFolders,
  path as fsPath,
  resetFileSystem,
} from '../src/file-system/index.js';
import {
  addCallback,
  minFps,
  removeCallback,
  reset as resetFps,
  running as fpsRunning,
  start as startFps,
  stop as stopFps,
} from '../src/fps-meter.js';
import {
  Http,
  HttpResponseEncoding,
  addHeader,
  getBinary,
  getFile,
  getImage,
  getJSON,
  getString,
  parseJSON,
  request,
  requestInternal,
  type BaseHttpContent,
  type Headers as HttpHeaders,
} from '../src/http.js';
import {
  ImageAsset,
  getAspectSafeDimensions,
  getRequestedImageSize,
} from '../src/image-asset.js';
import { Cache } from '../src/image-cache.js';
import {
  ImageSource,
  decodeBase64,
  encodeBase64,
  parseImageDimensions,
} from '../src/image-source.js';
import lazyDefault, { lazy } from '../src/lazy.js';
import { resetPlatformInfo, setPlatformInfo } from '../src/platform/index.js';
import {
  Level,
  disable as disableProfiling,
  dumpProfiles,
  enable as enableProfiling,
  isRunning,
  level as profilingLevel,
  profile,
  resetProfiles,
  start as startProfile,
  stop as stopProfile,
  time as profileTime,
  timer,
  uptime,
} from '../src/profiling.js';

// Real 4x4 PNG and 4x4 JPEG fixtures from legacy NativeScript image-source-tests
const SAMPLE_PNG_4X4_B64 =
  'iVBORw0KGgoAAAANSUhEUgAAAAQAAAAECAIAAAAmkwkpAAAAA3NCSVQICAjb4U/gAAAAFUlEQVQImWP8z4AAjAz/kTnIPGQAAG86AwGcuMlCAAAAAElFTkSuQmCC';
const SAMPLE_JPEG_4X4_B64 =
  '/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQH/2wBDAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQH/wAARCAAEAAQDASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9oADAMBAAIRAxEAPwD+Pz/h5j+1Z/z9fBr/AMRt+AH/AM7uiiiv9fV9E36KOn/HMX0f+n/NlvDT/p3/ANUv/V3vrf8AP1nueaf8LOa9P+ZjjP8Ap3/0/wD6u99b/wD/2Q==';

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

function makeGifBytes(width: number, height: number): Uint8Array {
  return new Uint8Array([
    0x47, 0x49, 0x46, 0x38, 0x39, 0x61, // GIF89a
    width & 0xff, (width >>> 8) & 0xff,
    height & 0xff, (height >>> 8) & 0xff,
  ]);
}

function makeWebpLosslessBytes(width: number, height: number): Uint8Array {
  const bytes = new Uint8Array(25);
  bytes.set([0x52, 0x49, 0x46, 0x46], 0); // RIFF
  bytes.set([0x57, 0x45, 0x42, 0x50], 8); // WEBP
  bytes.set([0x56, 0x50, 0x38, 0x4c], 12); // VP8L
  bytes[20] = 0x2f;
  const bits = ((width - 1) & 0x3fff) | (((height - 1) & 0x3fff) << 14);
  bytes[21] = bits & 0xff;
  bytes[22] = (bits >>> 8) & 0xff;
  bytes[23] = (bits >>> 16) & 0xff;
  bytes[24] = (bits >>> 24) & 0xff;
  return bytes;
}

function makeWebpExtendedBytes(width: number, height: number): Uint8Array {
  const bytes = new Uint8Array(30);
  bytes.set([0x52, 0x49, 0x46, 0x46], 0); // RIFF
  bytes.set([0x57, 0x45, 0x42, 0x50], 8); // WEBP
  bytes.set([0x56, 0x50, 0x38, 0x58], 12); // VP8X
  const wMinus1 = width - 1;
  const hMinus1 = height - 1;
  bytes[24] = wMinus1 & 0xff;
  bytes[25] = (wMinus1 >>> 8) & 0xff;
  bytes[26] = (wMinus1 >>> 16) & 0xff;
  bytes[27] = hMinus1 & 0xff;
  bytes[28] = (hMinus1 >>> 8) & 0xff;
  bytes[29] = (hMinus1 >>> 16) & 0xff;
  return bytes;
}

function makeWebpLossyBytes(width: number, height: number): Uint8Array {
  const bytes = new Uint8Array(30);
  bytes.set([0x52, 0x49, 0x46, 0x46], 0); // RIFF
  bytes.set([0x57, 0x45, 0x42, 0x50], 8); // WEBP
  bytes.set([0x56, 0x50, 0x38, 0x20], 12); // VP8 
  bytes.set([0x9d, 0x01, 0x2a], 23);
  bytes[26] = width & 0xff;
  bytes[27] = (width >>> 8) & 0x3f;
  bytes[28] = height & 0xff;
  bytes[29] = (height >>> 8) & 0x3f;
  return bytes;
}

// ---------------------------------------------------------------------------
// 1. lazy
// ---------------------------------------------------------------------------

describe('lazy', () => {
  it('evaluates action once and caches the result', () => {
    let calls = 0;
    const getVal = lazy(() => {
      calls++;
      return { id: calls };
    });

    expect(calls).toBe(0);
    const first = getVal();
    const second = getVal();
    expect(calls).toBe(1);
    expect(second).toBe(first);
  });

  it('caches falsy values without re-invoking action and exports default', () => {
    let calls = 0;
    const getZero = lazyDefault(() => {
      calls++;
      return 0;
    });
    expect(getZero()).toBe(0);
    expect(getZero()).toBe(0);
    expect(calls).toBe(1);
    expect(lazyDefault).toBe(lazy);
  });

  it('retries if the factory throws on an earlier attempt', () => {
    let attempts = 0;
    const getValue = lazy(() => {
      attempts++;
      if (attempts === 1) {
        throw new Error('transient');
      }
      return 'ok';
    });

    expect(() => getValue()).toThrow('transient');
    expect(getValue()).toBe('ok');
    expect(getValue()).toBe('ok');
    expect(attempts).toBe(2);
  });
});

// ---------------------------------------------------------------------------
// 2. profiling
// ---------------------------------------------------------------------------

describe('profiling', () => {
  beforeEach(() => {
    disableProfiling();
    resetProfiles();
  });

  afterEach(() => {
    disableProfiling();
    resetProfiles();
    vi.restoreAllMocks();
  });

  it('returns numeric timestamps from time() and uptime()', () => {
    expect(typeof profileTime()).toBe('number');
    expect(typeof uptime()).toBe('number');
    expect(uptime()).toBeGreaterThanOrEqual(0);
  });

  it('tracks start/stop/isRunning including reentrancy and throws on mismatched stop', () => {
    const name = 'reentrant_op';
    expect(isRunning(name)).toBe(false);
    expect(() => stopProfile(name)).toThrow(`No timer started: ${name}`);

    startProfile(name);
    expect(isRunning(name)).toBe(true);

    startProfile(name);
    expect(isRunning(name)).toBe(true);

    stopProfile(name);
    expect(isRunning(name)).toBe(true);

    const info = stopProfile(name);
    expect(isRunning(name)).toBe(false);
    expect(info.count).toBe(2);
    expect(info.totalTime).toBeGreaterThanOrEqual(0);

    expect(() => stopProfile(name)).toThrow(`Timer ${name} paused more times than started.`);
  });

  it('resets stopped profiles while leaving running profiles intact', () => {
    startProfile('stopped_timer');
    stopProfile('stopped_timer');
    expect(timer('stopped_timer')?.count).toBe(1);

    startProfile('active_timer');
    const logSpy = vi.spyOn(console, 'log').mockImplementation(() => {});

    resetProfiles();

    expect(timer('stopped_timer')).toBeUndefined();
    expect(isRunning('active_timer')).toBe(true);
    expect(logSpy).toHaveBeenCalledWith(
      "---- timer with name [active_timer] is currently running and won't be reset",
    );

    stopProfile('active_timer');
  });

  it('supports enable/disable, profile() wrappers, method decorators, and exception safety', () => {
    // When disabled, profile returns function unmodified
    const rawFn = () => 42;
    expect(profile('disabled_fn', rawFn)).toBe(rawFn);

    enableProfiling('counters');
    expect(profilingLevel()).toBe(Level.none);

    const wrapped = profile('wrapped_fn', (n: number) => n * 2);
    const throwing = profile('throwing_fn', () => {
      throw new Error('boom');
    });

    class Sample {
      doWork() {
        return 'ok';
      }
      unnamed() {
        return 'unnamed';
      }
    }

    // Apply legacy TypeScript decorator form manually (matches @profile('named') and @profile)
    const namedDesc = Object.getOwnPropertyDescriptor(Sample.prototype, 'doWork')!;
    Object.defineProperty(
      Sample.prototype,
      'doWork',
      profile('Sample.customWork')(Sample.prototype, 'doWork', namedDesc) as PropertyDescriptor,
    );

    const unnamedDesc = Object.getOwnPropertyDescriptor(Sample.prototype, 'unnamed')!;
    Object.defineProperty(
      Sample.prototype,
      'unnamed',
      profile(Sample.prototype, 'unnamed', unnamedDesc) as PropertyDescriptor,
    );

    disableProfiling();

    const instance = new Sample();
    for (let i = 0; i < 5; i++) {
      expect(wrapped(i)).toBe(i * 2);
      expect(instance.doWork()).toBe('ok');
      expect(instance.unnamed()).toBe('unnamed');
    }

    expect(() => throwing()).toThrow('boom');
    expect(isRunning('throwing_fn')).toBe(false);
    expect(timer('throwing_fn')?.count).toBe(1);
    expect(timer('wrapped_fn')?.count).toBe(5);
    expect(timer('Sample.customWork')?.count).toBe(5);
    expect(timer('Sample.unnamed')?.count).toBe(5);

    const logSpy = vi.spyOn(console, 'log').mockImplementation(() => {});
    dumpProfiles();
    expect(logSpy).toHaveBeenCalledWith(expect.stringContaining('---- [wrapped_fn] STOP'));
    expect(logSpy).toHaveBeenCalledWith(expect.stringContaining('---- [Sample.customWork] STOP'));
  });

  it('sets tracing level for timeline and lifecycle modes', () => {
    enableProfiling('timeline');
    expect(profilingLevel()).toBe(Level.timeline);

    const logSpy = vi.spyOn(console, 'log').mockImplementation(() => {});
    const timed = profile('timeline_fn', () => 'done');
    expect(timed()).toBe('done');
    expect(logSpy).toHaveBeenCalledWith(expect.stringContaining('Timeline: Modules: timeline_fn'));

    enableProfiling('lifecycle');
    expect(profilingLevel()).toBe(Level.lifecycle);

    disableProfiling();
    expect(profilingLevel()).toBe(Level.none);
  });
});

// ---------------------------------------------------------------------------
// 3. fps-meter
// ---------------------------------------------------------------------------

describe('fps-meter', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    stopFps();
    resetFps();
  });

  afterEach(() => {
    stopFps();
    resetFps();
    vi.useRealTimers();
  });

  it('starts, reports fps & minFps after 1s, supports removeCallback, and stops cleanly', () => {
    const reports: Array<{ fps: number; min: number | undefined }> = [];
    const cbId = addCallback((fps, min) => {
      reports.push({ fps, min });
    });

    expect(fpsRunning()).toBe(false);
    startFps();
    expect(fpsRunning()).toBe(true);
    // Calling start() twice is idempotent
    startFps();
    expect(fpsRunning()).toBe(true);

    vi.advanceTimersByTime(1100);
    expect(reports.length).toBeGreaterThanOrEqual(1);
    expect(reports[0]!.fps).toBeGreaterThan(0);
    expect(reports[0]!.min).toBeLessThanOrEqual(reports[0]!.fps);
    expect(minFps()).toBe(reports[reports.length - 1]!.min);

    const countBeforeRemove = reports.length;
    removeCallback(cbId);
    vi.advanceTimersByTime(1100);
    expect(reports.length).toBe(countBeforeRemove);

    stopFps();
    expect(fpsRunning()).toBe(false);
    expect(minFps()).toBe(1000);
  });

  it('uses requestAnimationFrame when available', () => {
    const g = globalThis as {
      requestAnimationFrame?: ((cb: (ts: number) => void) => number) | undefined;
      cancelAnimationFrame?: ((id: number) => void) | undefined;
    };
    const origRaf = g.requestAnimationFrame;
    const origCancel = g.cancelAnimationFrame;

    const scheduled = new Map<number, (ts: number) => void>();
    let nextId = 1;
    let cancelledId = 0;

    g.requestAnimationFrame = (cb) => {
      const id = nextId++;
      scheduled.set(id, cb);
      return id;
    };
    g.cancelAnimationFrame = (id) => {
      cancelledId = id;
      scheduled.delete(id);
    };

    try {
      const observed: number[] = [];
      const id = addCallback((fps) => observed.push(fps));

      startFps();
      expect(scheduled.size).toBe(1);

      // Simulate 60 frames over 1000ms (exact multiplication avoids 1000/60 FP drift)
      for (let i = 0; i <= 60; i++) {
        const ts = 100 + (i * 1000) / 60;
        const entries = Array.from(scheduled.entries());
        scheduled.clear();
        for (const [, cb] of entries) {
          cb(ts);
        }
      }

      expect(observed.length).toBeGreaterThanOrEqual(1);
      expect(observed[0]!).toBeCloseTo(60, 0);

      removeCallback(id);
      stopFps();
      expect(cancelledId).toBeGreaterThan(0);
    } finally {
      g.requestAnimationFrame = origRaf;
      g.cancelAnimationFrame = origCancel;
    }
  });
});

// ---------------------------------------------------------------------------
// 4. image-source
// ---------------------------------------------------------------------------

describe('ImageSource', () => {
  beforeEach(() => {
    resetFileSystem();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('decodes real PNG, JPEG, GIF, and WebP (VP8, VP8L, VP8X) header dimensions', () => {
    expect(parseImageDimensions(makePngBytes(372, 218))).toEqual({
      width: 372,
      height: 218,
      format: 'png',
    });
    expect(parseImageDimensions(decodeBase64(SAMPLE_JPEG_4X4_B64)!)).toEqual({
      width: 4,
      height: 4,
      format: 'jpeg',
    });
    expect(parseImageDimensions(makeGifBytes(640, 480))).toEqual({
      width: 640,
      height: 480,
      format: 'gif',
    });
    expect(parseImageDimensions(makeWebpLossyBytes(320, 240))).toEqual({
      width: 320,
      height: 240,
      format: 'webp',
    });
    expect(parseImageDimensions(makeWebpLosslessBytes(128, 64))).toEqual({
      width: 128,
      height: 64,
      format: 'webp',
    });
    expect(parseImageDimensions(makeWebpExtendedBytes(1920, 1080))).toEqual({
      width: 1920,
      height: 1080,
      format: 'webp',
    });
    expect(parseImageDimensions(new Uint8Array([1, 2, 3, 4]))).toBeNull();
  });

  it('loads PNG and JPEG from base64 (sync & async) and round-trips toBase64String', async () => {
    const pngImg = ImageSource.fromBase64Sync(SAMPLE_PNG_4X4_B64);
    expect(pngImg).not.toBeNull();
    expect(pngImg!.width).toBe(4);
    expect(pngImg!.height).toBe(4);

    const reEncodedPng = pngImg!.toBase64String('png');
    expect(reEncodedPng).toBe(SAMPLE_PNG_4X4_B64);

    const convertedJpeg = pngImg!.toBase64String('jpeg', 80);
    expect(convertedJpeg?.startsWith('/9j/4AAQSkZJRgAB')).toBe(true);
    const decodedConverted = await ImageSource.fromBase64(convertedJpeg!);
    expect(decodedConverted?.width).toBe(4);
    expect(decodedConverted?.height).toBe(4);

    const jpgImg = ImageSource.fromBase64Sync(SAMPLE_JPEG_4X4_B64);
    expect(jpgImg?.width).toBe(4);
    expect(jpgImg?.height).toBe(4);

    // Data URI prefix is also handled cleanly
    const fromDataUri = ImageSource.fromBase64Sync(`data:image/png;base64,${SAMPLE_PNG_4X4_B64}`);
    expect(fromDataUri?.width).toBe(4);
    expect(fromDataUri?.height).toBe(4);
  });

  it('saves to file, loads from file (~ and absolute paths), and resizes preserving aspect ratio', async () => {
    const rawPng = makePngBytes(372, 218);
    const src = ImageSource.fromDataSync(rawPng);
    expect(src).not.toBeNull();
    expect(src!.width).toBe(372);
    expect(src!.height).toBe(218);

    const appLogoPath = fsPath.join(knownFolders.currentApp().path, 'assets', 'logo.png');
    expect(src!.saveToFile(appLogoPath, 'png')).toBe(true);
    expect(File.exists(appLogoPath)).toBe(true);

    const loadedViaTilde = ImageSource.fromFileSync('~/assets/logo.png');
    expect(loadedViaTilde?.width).toBe(372);
    expect(loadedViaTilde?.height).toBe(218);

    const loadedOrRes = ImageSource.fromFileOrResourceSync('~/assets/logo.png');
    expect(loadedOrRes?.width).toBe(372);
    expect(() => ImageSource.fromFileOrResourceSync('not-a-valid-path.png')).toThrow();

    const resized = loadedViaTilde!.resize(186);
    expect(resized.width).toBe(186);
    expect(resized.height).toBe(109);

    const savedResizedPath = fsPath.join(knownFolders.documents().path, 'resized.png');
    expect(resized.saveToFile(savedResizedPath, 'png')).toBe(true);
    const reloadedResized = await ImageSource.fromFile(savedResizedPath);
    expect(reloadedResized?.width).toBe(186);
    expect(reloadedResized?.height).toBe(109);
  });

  it('supports instance loadFromFile, loadFromBase64, loadFromData, and setNativeSource', () => {
    const img = new ImageSource();
    expect(Number.isNaN(img.width)).toBe(true);
    expect(Number.isNaN(img.height)).toBe(true);

    expect(img.loadFromBase64(SAMPLE_PNG_4X4_B64)).toBe(true);
    expect(img.width).toBe(4);
    expect(img.height).toBe(4);

    expect(img.loadFromData(makeGifBytes(20, 10))).toBe(true);
    expect(img.width).toBe(20);
    expect(img.height).toBe(10);

    const mockBitmap = { getWidth: () => 120, getHeight: () => 80 };
    img.setNativeSource(mockBitmap);
    expect(img.android).toBe(mockBitmap);
    expect(img.width).toBe(120);
    expect(img.height).toBe(80);

    expect(() => img.setNativeSource({ invalid: true })).toThrow();
    img.setNativeSource(null);
    expect(img.android).toBeUndefined();
    expect(Number.isNaN(img.width)).toBe(true);
  });

  it('downloads image via ImageSource.fromUrl using fetch', async () => {
    const pngBytes = decodeBase64(SAMPLE_PNG_4X4_B64)!;
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(new Uint8Array(pngBytes), { status: 200 }),
    );

    const img = await ImageSource.fromUrl('https://example.com/logo.png');
    expect(img).toBeInstanceOf(ImageSource);
    expect(img.width).toBe(4);
    expect(img.height).toBe(4);
  });

  it('encodes and decodes base64 cleanly via exported helpers', () => {
    const original = new Uint8Array([0, 1, 2, 127, 128, 254, 255]);
    const encoded = encodeBase64(original);
    const decoded = decodeBase64(encoded);
    expect(decoded).toEqual(original);
    expect(decodeBase64('not!valid!base64')).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// 5. image-asset
// ---------------------------------------------------------------------------

describe('ImageAsset', () => {
  beforeEach(() => {
    resetFileSystem();
    resetPlatformInfo();
    setPlatformInfo({ screen: { widthPixels: 1080, heightPixels: 1920, scale: 3 } });
  });

  afterEach(() => {
    resetPlatformInfo();
  });

  it('computes aspect-safe dimensions and normalizes string options', () => {
    expect(getAspectSafeDimensions(372, 218, 10, 11)).toEqual({ width: 18, height: 11 });

    const coerced = getRequestedImageSize(
      { width: 2000, height: 1500 },
      { width: '300' as unknown as number, height: '200' as unknown as number, keepAspectRatio: false },
    );
    expect(coerced).toEqual({ width: 300, height: 200 });

    const aspectSafe = getRequestedImageSize(
      { width: 2000, height: 1000 },
      { width: 500, height: 500, keepAspectRatio: true },
    );
    expect(aspectSafe).toEqual({ width: 1000, height: 500 });
  });

  it('loads via ImageSource.fromAsset with original, exact, and aspect-preserving scaling', async () => {
    const splashPath = '~/assets/splashscreen.png';
    const fullPath = fsPath.join(knownFolders.currentApp().path, 'assets', 'splashscreen.png');
    File.fromPath(fullPath).writeSync(makePngBytes(372, 218));

    // Original dimensions
    const simpleAsset = new ImageAsset(splashPath);
    simpleAsset.options = { width: 0, height: 0, keepAspectRatio: true };
    const simpleSource = await ImageSource.fromAsset(simpleAsset);
    expect(simpleSource.width).toBe(372);
    expect(simpleSource.height).toBe(218);

    // Exact scaling (keepAspectRatio: false) + saveToFile round-trip
    const exactAsset = new ImageAsset(splashPath);
    exactAsset.options = {
      width: 10,
      height: 11,
      keepAspectRatio: false,
      autoScaleFactor: false,
    };
    const exactSource = await ImageSource.fromAsset(exactAsset);
    expect(exactSource.width).toBe(10);
    expect(exactSource.height).toBe(11);

    const tempSaved = fsPath.join(knownFolders.temp().path, 'scaled.png');
    expect(exactSource.saveToFile(tempSaved, 'png')).toBe(true);
    const reloaded = await ImageSource.fromFile(tempSaved);
    expect(reloaded?.width).toBe(10);
    expect(reloaded?.height).toBe(11);

    // Aspect-preserving scaling with default options mutated in-place
    const aspectAsset = new ImageAsset(splashPath);
    aspectAsset.options.width = 10;
    aspectAsset.options.height = 11;
    const aspectSource = await ImageSource.fromAsset(aspectAsset);
    expect(aspectSource.width).toBe(18);
    expect(aspectSource.height).toBe(11);

    // Missing file rejects with Error
    const missingAsset = new ImageAsset('invalidFile.png');
    await expect(ImageSource.fromAsset(missingAsset)).rejects.toBeInstanceOf(Error);
  });
});

// ---------------------------------------------------------------------------
// 6. http
// ---------------------------------------------------------------------------

describe('Http', () => {
  beforeEach(() => {
    resetFileSystem();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('addHeader promotes duplicate header keys into string arrays', () => {
    const headers: HttpHeaders = {};
    addHeader(headers, 'x-key', 'v1');
    expect(headers['x-key']).toBe('v1');
    addHeader(headers, 'x-key', 'v2');
    addHeader(headers, 'x-key', 'v3');
    expect(headers['x-key']).toEqual(['v1', 'v2', 'v3']);
  });

  it('parseJSON handles both JSON and JSONP responses', () => {
    expect(parseJSON('{"hello":"world"}')).toEqual({ hello: 'world' });
    expect(parseJSON('cb_123({"jsonp":true})')).toEqual({ jsonp: true });
    expect(() => parseJSON('<html>not json</html>')).toThrow();
  });

  it('supports getString, getJSON, getBinary, getImage, and getFile with mocked fetch', async () => {
    const pngBytes = decodeBase64(SAMPLE_PNG_4X4_B64)!;

    const fetchMock = vi.spyOn(globalThis, 'fetch');
    fetchMock
      .mockResolvedValueOnce(new Response('hello world', { status: 200 }))
      .mockResolvedValueOnce(new Response('callback({"ok":123})', { status: 200 }))
      .mockResolvedValueOnce(new Response(new Uint8Array([10, 20, 30]), { status: 200 }))
      .mockResolvedValueOnce(new Response(new Uint8Array(pngBytes), { status: 200 }))
      .mockResolvedValueOnce(new Response(new Uint8Array(pngBytes), { status: 200 }));

    expect(await getString('https://api.example.com/text')).toBe('hello world');
    expect(await getJSON<{ ok: number }>('https://api.example.com/jsonp')).toEqual({ ok: 123 });

    const binary = await getBinary('https://api.example.com/bin');
    expect(Array.from(new Uint8Array(binary))).toEqual([10, 20, 30]);

    const img = await getImage('https://api.example.com/logo.png');
    expect(img).toBeInstanceOf(ImageSource);
    expect(img.width).toBe(4);
    expect(img.height).toBe(4);

    const nestedDest = fsPath.join(knownFolders.temp().path, 'a', 'b', 'logo.png');
    const savedFile = await getFile('https://api.example.com/logo.png?q=1', nestedDest);
    expect(savedFile).toBeInstanceOf(File);
    expect(savedFile.path).toBe(nestedDest);
    expect(savedFile.size).toBe(pngBytes.byteLength);
  });

  it('forwards method, non-string headers, padded Uint8Array slices, and dontFollowRedirects', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async (_url, init) => {
      const bodyBytes = init?.body instanceof Uint8Array ? init.body : new Uint8Array(0);
      const bodyText = new TextDecoder().decode(bodyBytes);
      return new Response(
        JSON.stringify({
          method: init?.method,
          redirect: init?.redirect,
          headers: init?.headers,
          body: bodyText,
        }),
        {
          status: 201,
          headers: { 'Content-Type': 'application/json' },
        },
      );
    });

    const jsonStr = JSON.stringify({ a: 1 });
    const padded = new Uint8Array(jsonStr.length + 8).fill(0x78);
    for (let i = 0; i < jsonStr.length; i++) {
      padded[i + 4] = jsonStr.charCodeAt(i);
    }
    const subarray = padded.subarray(4, 4 + jsonStr.length);

    const resp = await Http.request({
      url: 'https://api.example.com/post',
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Content-Length': subarray.byteLength },
      content: subarray,
      dontFollowRedirects: true,
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(resp.statusCode).toBe(201);
    expect(resp.headers['content-type']).toBe('application/json');

    const payload = resp.content!.toJSON() as {
      method: string;
      redirect: string;
      headers: Record<string, string>;
      body: string;
    };
    expect(payload.method).toBe('POST');
    expect(payload.redirect).toBe('manual');
    expect(payload.headers['Content-Length']).toBe(String(jsonStr.length));
    expect(payload.body).toBe(jsonStr);
  });

  it('supports requestInternal custom content handlers, error cases, and timeouts', async () => {
    await expect(request({ url: '', method: 'GET' })).rejects.toBeInstanceOf(Error);

    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response('hello', { status: 200 }),
    );
    const customResp = await requestInternal(
      { url: 'https://api.example.com/custom', method: 'GET' },
      {
        toFormattedString(this: BaseHttpContent) {
          return `${this.toNativeString()}-formatted`;
        },
      },
    );
    expect(customResp.content!.toFormattedString()).toBe('hello-formatted');

    // Non-image content fails toImage()
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response('<html>nope</html>', { status: 200 }),
    );
    await expect(getImage('https://api.example.com/html')).rejects.toBeInstanceOf(Error);

    // Timeout aborts via AbortController
    vi.spyOn(globalThis, 'fetch').mockImplementationOnce(
      (_url, init) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => {
            reject(init.signal?.reason ?? new Error('aborted'));
          });
        }),
    );
    await expect(
      request({ url: 'https://api.example.com/slow', method: 'GET', timeout: 25 }),
    ).rejects.toThrow(/timed out/i);

    // HEAD request and default toFile() path derivation from URL with query string
    vi.spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(new Response(null, { status: 204 }))
      .mockResolvedValueOnce(new Response(decodeBase64(SAMPLE_PNG_4X4_B64)!.slice(), { status: 200 }));

    const headResp = await request({ url: 'https://api.example.com/ping', method: 'HEAD' });
    expect(headResp.statusCode).toBe(204);
    expect(headResp.content!.raw.byteLength).toBe(0);

    const fileResp = await request({
      url: 'https://api.example.com/images/icon.png?v=2&cache=0',
      method: 'GET',
    });
    const derivedFile = fileResp.content!.toFile();
    expect(derivedFile).toBeInstanceOf(File);
    expect(derivedFile.path).toBe(fsPath.join(knownFolders.documents().path, 'icon.png'));
    expect(derivedFile.size).toBeGreaterThan(0);

    expect(HttpResponseEncoding.UTF8).toBe(0);
    expect(HttpResponseEncoding.GBK).toBe(1);
  });
});

// ---------------------------------------------------------------------------
// 7. image-cache
// ---------------------------------------------------------------------------

describe('Cache (image-cache)', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('supports get/set/remove/clear and LRU eviction when maxEntries is exceeded', () => {
    const cache = new Cache(2);
    const imgA = ImageSource.fromBase64Sync(SAMPLE_PNG_4X4_B64)!;
    const imgB = ImageSource.fromBase64Sync(SAMPLE_JPEG_4X4_B64)!;
    const imgC = ImageSource.fromDataSync(makePngBytes(10, 10))!;

    cache.set('a', imgA);
    cache.set('b', imgB);
    // Access 'a' so 'b' becomes the least-recently-used key
    expect(cache.get('a')).toBe(imgA);

    cache.set('c', imgC);
    expect(cache.get('b')).toBeUndefined();
    expect(cache.get('a')).toBe(imgA);
    expect(cache.get('c')).toBe(imgC);

    cache.remove('a');
    expect(cache.get('a')).toBeUndefined();

    cache.clear();
    expect(cache.size).toBe(0);
  });

  it('deduplicates concurrent downloads for the same key and notifies all callers + events', async () => {
    const pngBytes = decodeBase64(SAMPLE_PNG_4X4_B64)!;
    let resolveFetch!: (res: Response) => void;
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(
      () =>
        new Promise<Response>((resolve) => {
          resolveFetch = resolve;
        }),
    );

    const cache = new Cache();
    const url = 'https://cdn.example.com/avatar.png';

    const results: Array<{ key: string; width: number }> = [];
    const events: string[] = [];
    cache.on(Cache.downloadedEvent, (args) => {
      events.push(args.key);
    });

    const done = Promise.all([
      new Promise<void>((resolve) => {
        cache.push({
          key: url,
          url,
          completed(image, key) {
            const src = new ImageSource(image);
            results.push({ key, width: src.width });
            resolve();
          },
        });
      }),
      new Promise<void>((resolve) => {
        cache.push({
          key: url,
          url,
          completed(image, key) {
            const src = new ImageSource(image);
            results.push({ key, width: src.width });
            resolve();
          },
        });
      }),
    ]);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    resolveFetch(new Response(new Uint8Array(pngBytes), { status: 200 }));
    await done;

    expect(results).toHaveLength(2);
    expect(results[0]).toEqual({ key: url, width: 4 });
    expect(results[1]).toEqual({ key: url, width: 4 });
    expect(events).toEqual([url]);
    expect(cache.get(url)).toBeDefined();
  });

  it('respects disableDownload/enableDownload, maxRequests concurrency, and error callbacks', async () => {
    const pngBytes = decodeBase64(SAMPLE_PNG_4X4_B64)!;
    const resolvers: Array<(res: Response) => void> = [];
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(
      (input) =>
        new Promise<Response>((resolve) => {
          if (String(input).includes('missing')) {
            resolve(new Response('not found', { status: 404 }));
            return;
          }
          resolvers.push(resolve);
        }),
    );

    const cache = new Cache();
    cache.maxRequests = 1;
    cache.disableDownload();

    const completedKeys: string[] = [];
    const erroredKeys: string[] = [];

    const p1 = new Promise<void>((resolve) => {
      cache.enqueue({
        key: 'k1',
        url: 'https://cdn.example.com/1.png',
        completed(_img, key) {
          completedKeys.push(key);
          resolve();
        },
      });
    });

    const p2 = new Promise<void>((resolve) => {
      cache.enqueue({
        key: 'k2',
        url: 'https://cdn.example.com/missing.png',
        error(key) {
          erroredKeys.push(key);
          resolve();
        },
      });
    });

    expect(fetchMock).toHaveBeenCalledTimes(0);

    cache.enableDownload();
    // Only 1 request starts due to maxRequests = 1
    expect(fetchMock).toHaveBeenCalledTimes(1);

    resolvers[0]!(new Response(new Uint8Array(pngBytes), { status: 200 }));
    await Promise.all([p1, p2]);

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(completedKeys).toEqual(['k1']);
    expect(erroredKeys).toEqual(['k2']);
    expect(cache.get('k1')).toBeDefined();
    expect(cache.get('k2')).toBeUndefined();
  });
});
