import { Application } from '@ns-experiment/core';

export interface AndroidCoreGlobalScope {
  readonly __nsAndroidContext?: unknown;
  readonly __nsAndroidActivity?: unknown;
  readonly __nsAndroidConnectivityBridge?: unknown;
  readonly __nsAndroidSettingsBridge?: unknown;
  readonly __nsAndroidDialogsBridge?: unknown;
  readonly __nsAndroidPosixFs?: unknown;
  readonly __nsAndroidFs?: unknown;
  readonly com?: {
    readonly tns?: {
      readonly NativeScriptApplication?: {
        readonly getInstance?: () => unknown;
      };
    };
  };
  readonly org?: {
    readonly nativescript?: {
      readonly experiment?: {
        readonly core?: Record<string, unknown>;
      };
    };
  };
}

export function isObjectOrFunction(value: unknown): value is object {
  return (typeof value === 'object' && value !== null) || typeof value === 'function';
}

export function readProperty(target: unknown, key: string): unknown {
  if (!isObjectOrFunction(target)) {
    return undefined;
  }
  try {
    return Reflect.get(target, key);
  } catch {
    return undefined;
  }
}

export function readCoreNamespaceMember(
  scope: AndroidCoreGlobalScope | typeof globalThis,
  memberName: string,
): unknown {
  const orgNs = readProperty(scope, 'org');
  const nsNs = readProperty(orgNs, 'nativescript');
  const expNs = readProperty(nsNs, 'experiment');
  const coreNs = readProperty(expNs, 'core');
  return readProperty(coreNs, memberName);
}

function unwrapApplicationContext(candidate: unknown): unknown {
  if (!isObjectOrFunction(candidate)) {
    return undefined;
  }
  const getAppCtx = readProperty(candidate, 'getApplicationContext');
  if (typeof getAppCtx === 'function') {
    try {
      const appCtx = (getAppCtx as () => unknown).call(candidate);
      if (isObjectOrFunction(appCtx)) {
        return appCtx;
      }
    } catch {
      // Fall back to candidate itself
    }
  }
  return candidate;
}

export function resolveAndroidContext(
  scope: AndroidCoreGlobalScope | typeof globalThis = globalThis,
  explicitContext?: unknown,
): unknown {
  if (explicitContext !== undefined && explicitContext !== null) {
    return unwrapApplicationContext(explicitContext) ?? explicitContext;
  }

  const overrideCtx = readProperty(scope, '__nsAndroidContext');
  if (overrideCtx !== undefined && overrideCtx !== null) {
    return unwrapApplicationContext(overrideCtx) ?? overrideCtx;
  }

  const appCtx = Application.android?.context;
  if (appCtx !== undefined && appCtx !== null) {
    return unwrapApplicationContext(appCtx) ?? appCtx;
  }

  const comNs = readProperty(scope, 'com');
  const tnsNs = readProperty(comNs, 'tns');
  const nsApp = readProperty(tnsNs, 'NativeScriptApplication');
  const getInstance = readProperty(nsApp, 'getInstance');
  if (typeof getInstance === 'function') {
    try {
      const instance = (getInstance as () => unknown).call(nsApp);
      if (instance !== undefined && instance !== null) {
        return unwrapApplicationContext(instance) ?? instance;
      }
    } catch {
      // Ignore unavailable NativeScriptApplication instance
    }
  }

  return undefined;
}

export function resolveAndroidActivity(
  scope: AndroidCoreGlobalScope | typeof globalThis = globalThis,
  explicitActivity?: unknown,
): unknown {
  if (explicitActivity !== undefined && explicitActivity !== null) {
    return explicitActivity;
  }

  const overrideActivity = readProperty(scope, '__nsAndroidActivity');
  if (overrideActivity !== undefined && overrideActivity !== null) {
    return overrideActivity;
  }

  const androidApp = Application.android;
  const foreground = readProperty(androidApp, 'foregroundActivity');
  if (foreground !== undefined && foreground !== null) {
    return foreground;
  }
  const start = readProperty(androidApp, 'startActivity');
  if (start !== undefined && start !== null) {
    return start;
  }
  if (androidApp?.context !== undefined && androidApp.context !== null) {
    return androidApp.context;
  }

  return resolveAndroidContext(scope);
}
