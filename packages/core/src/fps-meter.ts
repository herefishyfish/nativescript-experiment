/**
 * `@nativescript/core/fps-meter`-compatible frame-rate monitor.
 *
 * Uses `requestAnimationFrame` when available, falling back to a 16 ms
 * `setTimeout` loop driven by monotonic `performance.now()`.
 */

export type FpsCallback = (fps: number, minFps?: number) => void;

interface FpsGlobals {
  requestAnimationFrame?: (cb: (timestamp: number) => void) => number;
  cancelAnimationFrame?: (handle: number) => void;
  zonedCallback?: <T extends (...args: any[]) => unknown>(fn: T) => T;
}

const FRAME_INTERVAL_MS = 16;

const callbacks = new Map<number, FpsCallback>();
let idCounter = 0;
let _minFps = 1000;
let framesRendered = 0;
let frameStartTime = 0;
let isRunning = false;
let rafHandle: number | undefined;
let timeoutHandle: ReturnType<typeof globalThis.setTimeout> | undefined;

function now(): number {
  if (typeof performance !== 'undefined' && typeof performance.now === 'function') {
    return performance.now();
  }
  return Date.now();
}

function notify(fps: number): void {
  for (const callback of callbacks.values()) {
    callback(fps, _minFps);
  }
}

function doFrame(currentTimeMillis: number): void {
  if (frameStartTime > 0) {
    const timeSpan = currentTimeMillis - frameStartTime;
    framesRendered++;

    if (timeSpan >= 1000) {
      const fps = (framesRendered * 1000) / timeSpan;
      if (fps < _minFps) {
        _minFps = fps;
      }

      notify(fps);

      frameStartTime = currentTimeMillis;
      framesRendered = 0;
    }
  } else {
    frameStartTime = currentTimeMillis;
  }
}

function scheduleNextFrame(): void {
  if (!isRunning) {
    return;
  }

  const g = globalThis as unknown as FpsGlobals;
  if (typeof g.requestAnimationFrame === 'function') {
    rafHandle = g.requestAnimationFrame((timestamp: number) => {
      rafHandle = undefined;
      if (!isRunning) {
        return;
      }
      doFrame(typeof timestamp === 'number' && timestamp > 0 ? timestamp : now());
      scheduleNextFrame();
    });
    return;
  }

  timeoutHandle = globalThis.setTimeout(() => {
    timeoutHandle = undefined;
    if (!isRunning) {
      return;
    }
    doFrame(now());
    scheduleNextFrame();
  }, FRAME_INTERVAL_MS);
}

function cancelScheduledFrame(): void {
  const g = globalThis as unknown as FpsGlobals;
  if (rafHandle !== undefined) {
    g.cancelAnimationFrame?.(rafHandle);
    rafHandle = undefined;
  }
  if (timeoutHandle !== undefined) {
    globalThis.clearTimeout(timeoutHandle);
    timeoutHandle = undefined;
  }
}

export function reset(): void {
  _minFps = 1000;
  frameStartTime = 0;
  framesRendered = 0;
}

export function running(): boolean {
  return isRunning;
}

export function minFps(): number {
  return _minFps;
}

export function start(): void {
  if (isRunning) {
    return;
  }
  isRunning = true;
  scheduleNextFrame();
}

export function stop(): void {
  if (!isRunning) {
    reset();
    return;
  }
  isRunning = false;
  cancelScheduledFrame();
  reset();
}

export function addCallback(callback: FpsCallback): number {
  const id = idCounter++;
  const g = globalThis as unknown as FpsGlobals;
  const wrapped = typeof g.zonedCallback === 'function' ? g.zonedCallback(callback) : callback;
  callbacks.set(id, wrapped);
  return id;
}

export function removeCallback(id: number): void {
  callbacks.delete(id);
}
