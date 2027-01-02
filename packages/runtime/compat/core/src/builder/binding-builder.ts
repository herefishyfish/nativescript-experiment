/**
 * `@nativescript/core/ui/builder/binding-builder`-compatible binding expression parser
 * (`getBindingOptions`, `bindingConstants`, `parentsRegex`, `registerCompiledBinding`,
 * `getCompiledBinding`), safe AST evaluator (no dynamic code execution, no `globalThis`
 * escape), and full `@nativescript/core` `Binding` runtime.
 *
 * Zero MasonKit dependency; works identically headlessly in Node/Vitest and on native targets.
 */

import type { BindingOptions } from './binding/types.js';
import { ensureViewBaseBindingSupport } from './binding/view-base-support.js';

export {
  bindingConstants,
  getApplicationResources,
  getBindingOptions,
  getCompiledBinding,
  getEventOrGestureName,
  isEventOrGesture,
  isExpression,
  isGesture,
  parentsRegex,
  registerCompiledBinding,
  setApplicationResources,
  type BindingOptions,
  type CompiledBinding,
} from './binding/types.js';

export { evaluateBindingExpression } from './binding/evaluator.js';

export {
  extractExpressionIdentifiers,
  parseBindingExpression,
  rewriteTwoWayExpression,
} from './binding/parser.js';

export { bindingContextProperty } from './binding/runtime.js';

export {
  eachDescendant,
  ensureViewBaseBindingSupport,
  getViewById,
} from './binding/view-base-support.js';

// Install ViewBase compat binding & tree helpers upon module load.
ensureViewBaseBindingSupport();

declare module '../view.js' {
  interface ViewBase {
    bindingContext: unknown;
    _moduleName?: string | undefined;
    exports?: Record<string, unknown> | undefined;
    readonly page: ViewBase | undefined;
    bind(options: BindingOptions, source?: unknown): void;
    unbind(property: string): void;
    getViewById<T extends ViewBase = ViewBase>(id: string): T | undefined;
    eachDescendant(callback: (child: ViewBase) => boolean): void;
    _addView(view: ViewBase, atIndex?: number): void;
    _removeView(view: ViewBase): void;
    _emit(eventNames: string): void;
  }
}
