/**
 * Shared `@nativescript/core` drop-in shims (`CSSUtils`, `SDK_VERSION`, `CSSType`,
 * `profile`, `getTransformedText`, elevation/accessibility properties, and
 * TalkBack-safe `setAccessibilityIdentifier`).
 */

import { Utils } from '@ns-experiment/core/utils';
import { Style } from '@ns-experiment/compat/css/style';
import { CssProperty, Property } from '@ns-experiment/compat/properties';
import { View, ViewBase } from '@ns-experiment/compat/view';
import { detectSystemCssPlatformClass } from './platform/runtime-detect.js';

const systemCssClasses = new Set<string>(['ns-root', detectSystemCssPlatformClass()]);

export const CSSUtils = {
  CLASS_PREFIX: 'ns-',
  ROOT_VIEW_CSS_CLASS: 'ns-root',
  MODAL_ROOT_VIEW_CSS_CLASS: 'ns-modal',
  SYSTEM_CLASSES: systemCssClasses,
  getSystemCssClasses(): string[] {
    return Array.from(systemCssClasses);
  },
  pushToSystemCssClasses(value: string): void {
    if (value) systemCssClasses.add(value);
  },
  removeSystemCssClass(value: string): void {
    systemCssClasses.delete(value);
  },
  whiteSpaceSplitter: /\s+/,
};

// Standard `@nativescript/core` exports expected by third-party UI plugins
// (e.g. `@nativescript-community/ui-native-components` & `@nativescript-community/text`).
export const SDK_VERSION: number = Utils.SDK_VERSION;

export function CSSType(type: string): ClassDecorator {
  const normalized = type.toLowerCase();
  return (cls: any) => {
    if (cls && cls.prototype) {
      Object.defineProperty(cls.prototype, 'cssType', {
        value: normalized,
        configurable: true,
        writable: true,
        enumerable: false,
      });
    }
    return cls;
  };
}

export function profile(...args: any[]): any {
  // Supports `profile(fn)`, `profile(name, fn)`, `@profile`, and `@profile('name')` forms.
  if (args.length >= 1 && typeof args[0] === 'function') {
    return args[0];
  }
  if (args.length >= 2 && typeof args[1] === 'function') {
    return args[1];
  }
  if (args.length === 3 && args[2] && typeof args[2] === 'object') {
    return args[2];
  }
  return (_target: any, _key?: string | symbol, descriptor?: PropertyDescriptor) => descriptor;
}

export function getTransformedText(text: string, textTransform?: string): string {
  const s = text == null ? '' : String(text);
  switch (textTransform) {
    case 'uppercase':
      return s.toUpperCase();
    case 'lowercase':
      return s.toLowerCase();
    case 'capitalize':
      return s.replace(/(^|\s)\S/g, (ch) => ch.toUpperCase());
    default:
      return s;
  }
}

export const androidDynamicElevationOffsetProperty = new CssProperty<Style, number | undefined>({
  name: 'androidDynamicElevationOffset',
  cssName: 'android-dynamic-elevation-offset',
  valueConverter: (v) => parseFloat(v),
});
androidDynamicElevationOffsetProperty.register(Style);

export const paddingInternalProperty = new CssProperty<Style, unknown>({
  name: 'paddingInternal',
  cssName: '_paddingInternal',
});
paddingInternalProperty.register(Style);

export const accessibilityIdentifierProperty = new Property<ViewBase, string | undefined>({
  name: 'accessibilityIdentifier',
  defaultValue: undefined,
});
accessibilityIdentifierProperty.register(ViewBase);

export const testIDProperty = new Property<ViewBase, string | undefined>({
  name: 'testID',
  defaultValue: undefined,
});
testIDProperty.register(ViewBase);

interface AndroidAccessibilityGlobals {
  org?: {
    nativescript?: {
      experiment?: {
        NsAndroidRuntime?: {
          applyAccessibilityRole?(nativeView: unknown, role: string | null, id: string | null): void;
        };
      };
    };
  };
}

// Route Android `testID` / `accessibilityIdentifier` through `NsAndroidRuntime.applyAccessibilityRole`
// so `info.viewIdResourceName` is populated without clobbering TalkBack's spoken `contentDescription`.
export function applyAccessibilityIdentifier(
  owner: { accessibilityRole?: string } | null | undefined,
  nativeView: any,
  value: string | undefined,
): void {
  if (!nativeView) return;
  const runtimeCls = (globalThis as AndroidAccessibilityGlobals).org?.nativescript?.experiment
    ?.NsAndroidRuntime;
  if (runtimeCls && typeof runtimeCls.applyAccessibilityRole === 'function') {
    try {
      const role = typeof owner?.accessibilityRole === 'string' ? owner.accessibilityRole : null;
      runtimeCls.applyAccessibilityRole(nativeView, role, value ?? null);
    } catch {
      // Ignore if native view is not an Android View.
    }
    return;
  }
  if ('accessibilityIdentifier' in nativeView) {
    try {
      nativeView.accessibilityIdentifier = value ?? null;
    } catch {
      // Ignore if readonly/unsupported.
    }
  }
}

if (typeof (ViewBase.prototype as any).setAccessibilityIdentifier !== 'function') {
  (ViewBase.prototype as any).setAccessibilityIdentifier = function (
    this: ViewBase & { accessibilityRole?: string },
    nativeView: any,
    value: string | undefined,
  ): void {
    applyAccessibilityIdentifier(this, nativeView, value);
  };
}

// Ensure `View.prototype.androidElevation` / `androidDynamicElevationOffset` work via `style`.
if (!Object.getOwnPropertyDescriptor(View.prototype, 'androidElevation')) {
  Object.defineProperty(View.prototype, 'androidElevation', {
    get(this: View) {
      return (this.style as any).androidElevation;
    },
    set(this: View, value: number) {
      (this.style as any).androidElevation = value;
    },
    configurable: true,
  });
}
if (!Object.getOwnPropertyDescriptor(View.prototype, 'androidDynamicElevationOffset')) {
  Object.defineProperty(View.prototype, 'androidDynamicElevationOffset', {
    get(this: View) {
      return (this.style as any).androidDynamicElevationOffset;
    },
    set(this: View, value: number) {
      (this.style as any).androidDynamicElevationOffset = value;
    },
    configurable: true,
  });
}
