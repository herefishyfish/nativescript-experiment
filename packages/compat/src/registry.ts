/**
 * Legacy `registerElement` / `createElement` registry enabling unmodified
 * NativeScript UI plugins subclassing `View` to mount inside `@ns-experiment/kernel`
 * and MasonKit trees with deterministic widget opcodes (`0xA3..0xFF`).
 */

import { CompatWidgetOpcode, type CompatKernelHost } from './kernel-host.js';
import type { ViewBase } from './view.js';

export type ViewConstructor<T extends ViewBase = ViewBase> = new (...args: any[]) => T;
export type ElementResolver<T extends ViewBase = ViewBase> = () => ViewConstructor<T>;

export interface ElementRegistrationMeta {
  /** Optional explicit widget opcode in `0xA0..0xFF`. Auto-assigned deterministically when omitted. */
  widgetOpcode?: number | undefined;
  /** Allow replacing an existing registration for the same normalized element name. */
  overrides?: boolean | undefined;
  /** Allow sharing an explicit widget opcode with other registered element names. */
  allowSharedOpcode?: boolean | undefined;
  /** Optional legacy metadata attribute list. */
  attributes?: readonly string[] | undefined;
}

export interface ElementRegistration<T extends ViewBase = ViewBase> {
  readonly elementName: string;
  readonly normalizedName: string;
  readonly resolver: ElementResolver<T>;
  readonly widgetOpcode: number;
  readonly meta?: ElementRegistrationMeta | undefined;
}

const registry = new Map<string, ElementRegistration<any>>();
const opcodeOwner = new Map<number, string>();
let nextPluginOpcode: number = CompatWidgetOpcode.PLUGIN_MIN;

function normalizeElementName(name: string): string {
  return name.trim().toLowerCase();
}

function allocatePluginOpcode(
  normalizedName: string,
  requested?: number,
  allowSharedOpcode = false,
): number {
  if (requested !== undefined) {
    if (
      !Number.isInteger(requested) ||
      requested < CompatWidgetOpcode.VIEW ||
      requested > CompatWidgetOpcode.PLUGIN_MAX
    ) {
      throw new RangeError(
        `Widget opcode for "${normalizedName}" must be in 0xA0..0xFF, received ${String(requested)}.`,
      );
    }
    const isBuiltInShared = requested < CompatWidgetOpcode.PLUGIN_MIN;
    if (!isBuiltInShared && !allowSharedOpcode) {
      const existingOwner = opcodeOwner.get(requested);
      if (existingOwner !== undefined && existingOwner !== normalizedName) {
        throw new Error(
          `Widget opcode 0x${requested.toString(16).toUpperCase()} is already assigned to "${existingOwner}".`,
        );
      }
    }
    return requested;
  }

  while (nextPluginOpcode <= CompatWidgetOpcode.PLUGIN_MAX && opcodeOwner.has(nextPluginOpcode)) {
    nextPluginOpcode++;
  }
  if (nextPluginOpcode > CompatWidgetOpcode.PLUGIN_MAX) {
    throw new RangeError(
      `Widget opcode range 0xA3..0xFF exhausted while registering "${normalizedName}".`,
    );
  }
  const assigned = nextPluginOpcode;
  nextPluginOpcode++;
  return assigned;
}

/**
 * Register a legacy NativeScript UI element (`View` subclass) by tag name.
 * Matches `@nativescript/core` / framework `registerElement(name, () => MyView, meta?)`.
 */
export function registerElement<T extends ViewBase = ViewBase>(
  elementName: string,
  resolver: ElementResolver<T>,
  meta?: ElementRegistrationMeta,
): ElementRegistration<T> {
  const normalizedName = normalizeElementName(elementName);
  if (!normalizedName) {
    throw new Error('Element name must be a non-empty string.');
  }
  if (typeof resolver !== 'function') {
    throw new TypeError(`Resolver for element "${elementName}" must be a function.`);
  }

  const existing = registry.get(normalizedName);
  if (existing && !meta?.overrides) {
    throw new Error(`Element "${elementName}" is already registered.`);
  }
  if (existing && meta?.overrides) {
    opcodeOwner.delete(existing.widgetOpcode);
  }

  const widgetOpcode = allocatePluginOpcode(
    normalizedName,
    meta?.widgetOpcode ?? (existing ? existing.widgetOpcode : undefined),
    meta?.allowSharedOpcode === true,
  );

  const registration: ElementRegistration<T> = {
    elementName,
    normalizedName,
    resolver,
    widgetOpcode,
    ...(meta !== undefined ? { meta } : {}),
  };

  registry.set(normalizedName, registration);
  if (widgetOpcode >= CompatWidgetOpcode.PLUGIN_MIN && !meta?.allowSharedOpcode) {
    opcodeOwner.set(widgetOpcode, normalizedName);
  }
  return registration;
}

/**
 * Instantiate a registered element by name, binding its deterministic widget opcode
 * and optionally mounting it onto `host`.
 */
export function createElement<T extends ViewBase = ViewBase>(
  elementName: string,
  host?: CompatKernelHost<any>,
): T {
  const normalizedName = normalizeElementName(elementName);
  const registration = registry.get(normalizedName);
  if (!registration) {
    throw new Error(`No registered element found for "${elementName}".`);
  }

  const ViewClass = registration.resolver() as ViewConstructor<T>;
  if (typeof ViewClass !== 'function') {
    throw new TypeError(`Element resolver for "${elementName}" did not return a constructor.`);
  }

  const instance = new ViewClass();
  instance._widgetOpcode = registration.widgetOpcode;

  if (host !== undefined) {
    instance._setupUI(host);
  }

  return instance;
}

export function getElementRegistration(elementName: string): ElementRegistration | undefined {
  return registry.get(normalizeElementName(elementName));
}

export function hasElement(elementName: string): boolean {
  return registry.has(normalizeElementName(elementName));
}

export function getRegisteredElementNames(): string[] {
  return Array.from(registry.keys());
}

/** Reset the element registry (intended for test isolation). */
export function clearElementRegistry(): void {
  registry.clear();
  opcodeOwner.clear();
  nextPluginOpcode = CompatWidgetOpcode.PLUGIN_MIN;
}
