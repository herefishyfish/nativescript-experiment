/**
 * `@nativescript/core/profiling`-compatible lightweight timing, counter,
 * and `@profile` decorator utilities with zero UI dependencies.
 */

export type InstrumentationMode = 'counters' | 'timeline' | 'lifecycle';

export interface TimerInfo {
  totalTime: number;
  lastTime?: number | undefined;
  count: number;
  currentStart: number;
  /**
   * Counts the number of active re-entrant entries for this timer.
   */
  runCount: number;
}

export enum Level {
  none = 0,
  lifecycle = 1,
  timeline = 2,
}

const enum MemberType {
  Static = 0,
  Instance = 1,
}

interface ProfilingGlobals {
  android?: unknown;
  org?: {
    nativescript?: {
      Process?: {
        getUpTime?(): number;
      };
    };
  };
  __tns_uptime?: () => number;
  __time?: () => number;
  __nslog?: (message: string) => void;
  __startCPUProfiler?: (name: string) => void;
  __stopCPUProfiler?: (name: string) => void;
}

type AnyFn = (...args: any[]) => any;
type ProfileFunctionFactory = <F extends AnyFn>(fn: F, name: string, type?: MemberType) => F;

const moduleStartTime = typeof performance !== 'undefined' ? performance.now() : Date.now();
const timers: Record<string, TimerInfo | undefined> = Object.create(null) as Record<
  string,
  TimerInfo | undefined
>;
const profileNames = new Set<string>();

let tracingLevel: Level = Level.none;
let profileFunctionFactory: ProfileFunctionFactory | undefined;

export function time(): number {
  const g = globalThis as unknown as ProfilingGlobals;
  if (typeof g.__time === 'function') {
    return g.__time();
  }
  if (typeof performance !== 'undefined' && typeof performance.now === 'function') {
    return performance.now();
  }
  return Date.now();
}

export function uptime(): number {
  const g = globalThis as unknown as ProfilingGlobals;
  if (g.android && typeof g.org?.nativescript?.Process?.getUpTime === 'function') {
    return g.org.nativescript.Process.getUpTime();
  }
  if (typeof g.__tns_uptime === 'function') {
    return g.__tns_uptime();
  }
  if (typeof performance !== 'undefined' && typeof performance.now === 'function') {
    return performance.now();
  }
  return Date.now() - moduleStartTime;
}

export function log(message: string, ...optionalParams: unknown[]): void {
  const g = globalThis as unknown as ProfilingGlobals;
  if (typeof g.__nslog === 'function') {
    g.__nslog(`CONSOLE LOG: ${message}`);
  }
  console.log(message, ...optionalParams);
}

export function start(name: string): void {
  let info = timers[name];

  if (info) {
    if (info.runCount === 0) {
      info.currentStart = time();
    }
    info.runCount++;
  } else {
    info = {
      totalTime: 0,
      count: 0,
      currentStart: time(),
      runCount: 1,
    };
    timers[name] = info;
    profileNames.add(name);
  }
}

export function stop(name: string): TimerInfo {
  const info = timers[name];

  if (!info) {
    throw new Error(`No timer started: ${name}`);
  }

  if (info.runCount > 0) {
    info.runCount--;
    if (info.runCount > 0) {
      info.count++;
    } else {
      info.lastTime = time() - info.currentStart;
      info.totalTime += info.lastTime;
      info.count++;
      info.currentStart = 0;
    }
  } else {
    throw new Error(`Timer ${name} paused more times than started.`);
  }

  return info;
}

export function timer(name: string): TimerInfo | undefined {
  return timers[name];
}

export function print(name: string): TimerInfo {
  const info = timers[name];
  if (!info) {
    throw new Error(`No timer started: ${name}`);
  }

  console.log(`---- [${name}] STOP total: ${info.totalTime} count:${info.count}`);
  return info;
}

export function isRunning(name: string): boolean {
  const info = timers[name];
  return Boolean(info && info.runCount > 0);
}

function countersProfileFunctionFactory<F extends AnyFn>(
  fn: F,
  name: string,
  _type: MemberType = MemberType.Instance,
): F {
  profileNames.add(name);

  return function (this: unknown, ...args: unknown[]): unknown {
    start(name);
    try {
      return fn.apply(this, args);
    } finally {
      stop(name);
    }
  } as F;
}

function timelineProfileFunctionFactory<F extends AnyFn>(
  fn: F,
  name: string,
  type: MemberType = MemberType.Instance,
): F {
  if (type === MemberType.Instance) {
    return function (this: unknown, ...args: unknown[]): unknown {
      const startTime = time();
      try {
        return fn.apply(this, args);
      } finally {
        const endTime = time();
        console.log(`Timeline: Modules: ${name} ${String(this)}  (${startTime}ms. - ${endTime}ms.)`);
      }
    } as F;
  }

  return function (this: unknown, ...args: unknown[]): unknown {
    const startTime = time();
    try {
      return fn.apply(this, args);
    } finally {
      const endTime = time();
      console.log(`Timeline: Modules: ${name}  (${startTime}ms. - ${endTime}ms.)`);
    }
  } as F;
}

export function enable(mode: InstrumentationMode = 'counters'): void {
  if (mode === 'counters') {
    profileFunctionFactory = countersProfileFunctionFactory;
    tracingLevel = Level.none;
  } else if (mode === 'timeline') {
    profileFunctionFactory = timelineProfileFunctionFactory;
    tracingLevel = Level.timeline;
  } else if (mode === 'lifecycle') {
    profileFunctionFactory = undefined;
    tracingLevel = Level.lifecycle;
  } else {
    profileFunctionFactory = undefined;
    tracingLevel = Level.none;
  }
}

export function disable(): void {
  profileFunctionFactory = undefined;
  tracingLevel = Level.none;
}

export function level(): Level {
  return tracingLevel;
}

export function trace(message: string, startTime: number, endTime: number): void {
  log(`Timeline: Modules: ${message}  (${startTime}ms. - ${endTime}ms.)`);
}

function profileFunction<F extends AnyFn>(fn: F, customName?: string): F {
  if (!profileFunctionFactory) {
    return fn;
  }
  return profileFunctionFactory(fn, customName || fn.name);
}

function profileMethodUnnamed(
  target: object,
  key: string | symbol,
  descriptor?: PropertyDescriptor,
): PropertyDescriptor | undefined {
  if (!profileFunctionFactory) {
    return descriptor;
  }
  const resolved = descriptor ?? Object.getOwnPropertyDescriptor(target, key);
  if (!resolved || typeof resolved.value !== 'function') {
    return resolved;
  }
  const originalMethod = resolved.value as AnyFn;
  const ctorName = target.constructor?.name ? `${target.constructor.name}.` : '';
  const name = `${ctorName}${String(key)}`;

  resolved.value = profileFunctionFactory(originalMethod, name, MemberType.Instance);
  return resolved;
}

function profileStaticMethodUnnamed(
  ctor: AnyFn,
  key: string | symbol,
  descriptor?: PropertyDescriptor,
): PropertyDescriptor | undefined {
  if (!profileFunctionFactory) {
    return descriptor;
  }
  const resolved = descriptor ?? Object.getOwnPropertyDescriptor(ctor, key);
  if (!resolved || typeof resolved.value !== 'function') {
    return resolved;
  }
  const originalMethod = resolved.value as AnyFn;
  const className = ctor.name ? `${ctor.name}.` : '';
  const name = `${className}${String(key)}`;

  resolved.value = profileFunctionFactory(originalMethod, name, MemberType.Static);
  return resolved;
}

function profileMethodNamed(name: string): MethodDecorator {
  return (target: object, key: string | symbol, descriptor?: PropertyDescriptor) => {
    if (!profileFunctionFactory) {
      return descriptor;
    }
    const resolved = descriptor ?? Object.getOwnPropertyDescriptor(target, key);
    if (!resolved || typeof resolved.value !== 'function') {
      return resolved;
    }
    const originalMethod = resolved.value as AnyFn;
    resolved.value = profileFunctionFactory(originalMethod, name, MemberType.Instance);
    return resolved;
  };
}

const voidMethodDecorator: MethodDecorator = () => {
  // no-op when profiling is disabled
};

export function profile<F extends AnyFn>(fn: F): F;
export function profile<F extends AnyFn>(name: string, fn: F): F;
export function profile(name?: string): MethodDecorator;
export function profile(
  target: object,
  key: string | symbol,
  descriptor?: PropertyDescriptor,
): PropertyDescriptor | void;
export function profile(
  nameFnOrTarget?: string | AnyFn | object,
  fnOrKey?: AnyFn | string | symbol,
  descriptor?: PropertyDescriptor,
): unknown {
  if (
    typeof nameFnOrTarget === 'object' &&
    nameFnOrTarget !== null &&
    (typeof fnOrKey === 'string' || typeof fnOrKey === 'symbol')
  ) {
    if (!profileFunctionFactory) {
      return undefined;
    }
    return profileMethodUnnamed(nameFnOrTarget, fnOrKey, descriptor);
  }

  if (
    typeof nameFnOrTarget === 'function' &&
    (typeof fnOrKey === 'string' || typeof fnOrKey === 'symbol')
  ) {
    if (!profileFunctionFactory) {
      return undefined;
    }
    return profileStaticMethodUnnamed(nameFnOrTarget as AnyFn, fnOrKey, descriptor);
  }

  if (typeof nameFnOrTarget === 'string' && typeof fnOrKey === 'function') {
    if (!profileFunctionFactory) {
      return fnOrKey;
    }
    return profileFunction(fnOrKey, nameFnOrTarget);
  }

  if (typeof nameFnOrTarget === 'function') {
    if (!profileFunctionFactory) {
      return nameFnOrTarget;
    }
    return profileFunction(nameFnOrTarget as AnyFn);
  }

  if (typeof nameFnOrTarget === 'string') {
    if (!profileFunctionFactory) {
      return voidMethodDecorator;
    }
    return profileMethodNamed(nameFnOrTarget);
  }

  if (!profileFunctionFactory) {
    return voidMethodDecorator;
  }

  return profileMethodUnnamed;
}

export function dumpProfiles(): void {
  for (const name of profileNames) {
    const info = timers[name];
    if (info) {
      console.log(`---- [${name}] STOP total: ${info.totalTime} count:${info.count}`);
    } else {
      console.log(`---- [${name}] Never called`);
    }
  }
}

export function resetProfiles(): void {
  for (const name of profileNames) {
    const info = timers[name];
    if (info) {
      if (info.runCount > 0) {
        console.log(`---- timer with name [${name}] is currently running and won't be reset`);
      } else {
        delete timers[name];
      }
    }
  }
}

export function startCPUProfile(name: string): void {
  const g = globalThis as unknown as ProfilingGlobals;
  if (g.android && typeof g.__startCPUProfiler === 'function') {
    g.__startCPUProfiler(name);
  }
}

export function stopCPUProfile(name: string): void {
  const g = globalThis as unknown as ProfilingGlobals;
  if (g.android && typeof g.__stopCPUProfiler === 'function') {
    g.__stopCPUProfiler(name);
  }
}
