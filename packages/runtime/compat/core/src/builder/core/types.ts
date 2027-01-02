/**
 * Core public interfaces, constants, shared collection registries, and typed
 * internal view-host hooks for the XML-to-View `Builder` subsystem.
 *
 * Pure leaf module: zero imports from sibling `builder/core/*` modules.
 */

import type { Page } from '../../navigation/index.js';
import type { View, ViewBase } from '../../view.js';

export type Template = () => View;

export interface KeyedTemplate {
  key: string;
  createView: Template;
}

export interface ComponentModule {
  component: ViewBase;
  exports: Record<string, unknown> | undefined;
}

export interface LoadOptions {
  path: string;
  name: string;
  attributes?: Record<string, string> | undefined;
  exports?: Record<string, unknown> | undefined;
  page?: Page | undefined;
}

export type PageFactory = (exports: unknown, moduleName: string, xmlModule: string) => View;

export const defaultNameSpaceMatcher = /tns\.xsd$/i;

export const CODE_FILE = 'codeFile';
export const CSS_FILE = 'cssFile';
export const IMPORT = 'import';
export const KNOWN_FUNCTIONS = 'knownFunctions';

/**
 * Shared mutable sets exposed via `Builder.knownTemplates`, `Builder.knownMultiTemplates`,
 * and `Builder.knownCollections`, kept in this leaf module so `ComponentParser` can read
 * them without importing `Builder`.
 */
export const builderCollections = {
  knownTemplates: new Set<string>(['itemTemplate', 'stickyHeaderTemplate']),
  knownMultiTemplates: new Set<string>(['itemTemplates']),
  knownCollections: new Set<string>(['items', 'spans', 'actionItems']),
};

/**
 * Typed internal hook surface on `ViewBase` instances used by the XML builder
 * without `as unknown as` casts.
 */
export interface BuilderViewHost extends ViewBase {
  addCssFile?: ((cssFileName: string) => void) | undefined;
  _explicitCssFile?: string | undefined;
  _addChildFromBuilder?: ((name: string, value: unknown) => void) | undefined;
  _addArrayFromBuilder?: ((name: string, items: unknown[]) => void) | undefined;
}

/** Typed adapter viewing any `ViewBase` through `BuilderViewHost`. */
export function asBuilderViewHost(view: ViewBase): BuilderViewHost {
  return view;
}

/** Callback signature used by `ComponentParser` to load namespaced custom components without a module cycle. */
export type CustomComponentLoader = (
  componentNamespace: string,
  componentName?: string,
  attributes?: Record<string, string>,
  context?: Record<string, unknown>,
  parentPage?: View,
  isRootComponent?: boolean,
  moduleNamePath?: string,
  bindingKey?: string,
) => ComponentModule;
