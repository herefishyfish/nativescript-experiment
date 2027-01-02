/**
 * Per-view CSS custom properties (`--var`), `var()` & math expression evaluation,
 * and in-place scoped variable reconciliation with version tracking.
 *
 * Leaf variable module under `css/tree/` — zero imports from `css/style/*` or `scope.ts`.
 */

import { unsetValue, type UnsetValue } from '../../properties.js';
import type { ViewBase } from '../../view.js';
import {
  _evaluateCssCalcExpression,
  isCssCalcExpression,
  isCssVariableExpression,
} from '../parser.js';
import { hasCssMathFunction, resolveCssVarExpression, substituteCssMath } from '../css-math.js';
import { getCssMediaContext } from '../media-container-queries.js';
import { asCssViewHooks } from '../css-assignable.js';
import {
  bumpCssVariablesVersion,
  viewActiveScope,
  viewInlineCssVars,
  viewScopedCssVars,
} from './state-store.js';

export function setCssVariable(
  view: ViewBase,
  name: string,
  value: string | null,
  inline = false,
): void {
  const mapStore = inline ? viewInlineCssVars : viewScopedCssVars;
  let vars = mapStore.get(view);
  if (value === null || value === undefined) {
    if (vars?.delete(name)) {
      bumpCssVariablesVersion();
    }
    return;
  }
  if (!vars) {
    vars = new Map<string, string>();
    mapStore.set(view, vars);
  }
  if (vars.get(name) !== value) {
    vars.set(name, value);
    bumpCssVariablesVersion();
  }
}

export function resetScopedCssVariables(view: ViewBase): void {
  const vars = viewScopedCssVars.get(view);
  if (vars && vars.size > 0) {
    vars.clear();
    bumpCssVariablesVersion();
  }
}

export function resetInlineCssVariables(view: ViewBase): void {
  const vars = viewInlineCssVars.get(view);
  if (vars && vars.size > 0) {
    vars.clear();
    bumpCssVariablesVersion();
  }
}

/**
 * Look up a CSS custom property (`--foo`) on `view`, checking inline vars first,
 * then scoped stylesheet vars, then walking up the `view.parent` chain.
 */
export function getCssVariable(view: ViewBase, name: string): string | null {
  let current: ViewBase | null | undefined = view;
  while (current) {
    const inlineVal = viewInlineCssVars.get(current)?.get(name);
    if (inlineVal !== undefined) {
      return inlineVal;
    }
    const scopedVal = viewScopedCssVars.get(current)?.get(name);
    if (scopedVal !== undefined) {
      return scopedVal;
    }
    current = current.parent;
  }
  const activeScope = viewActiveScope.get(view) ?? view.styleScope;
  if (activeScope) {
    const rootVal = activeScope.getRootCssVariable(name);
    if (rootVal !== null) {
      return rootVal;
    }
  }
  return null;
}

/**
 * Resolve `var(--foo, fallback)` expressions against `view`'s CSS variable cascade
 * with cycle detection and nested fallback support.
 * Returns `'unset'` when a required variable cannot be resolved.
 */
export function _evaluateCssVariableExpression(
  view: ViewBase,
  _cssName: string,
  value: string,
  reads?: Map<string, string | null>,
): string {
  if (typeof value !== 'string' || !isCssVariableExpression(value)) {
    return value;
  }
  const resolved = resolveCssVarExpression(
    value,
    (varName) => getCssVariable(view, varName),
    reads ? { reads } : undefined,
  );
  return resolved === null ? 'unset' : resolved;
}

/**
 * Resolve `var()`, `calc()`, `min()`, `max()`, and `clamp()` expressions against `view`,
 * returning `unsetValue` if resolution fails.
 */
export function _evaluateCssExpressions(
  view: ViewBase,
  property: string,
  value: string,
  reads?: Map<string, string | null>,
): string | UnsetValue {
  const afterVars = _evaluateCssVariableExpression(view, property, value, reads);
  if (afterVars === 'unset') {
    return unsetValue;
  }
  try {
    let evaluated = _evaluateCssCalcExpression(afterVars);
    if (hasCssMathFunction(evaluated)) {
      const media = getCssMediaContext();
      const rawFont = asCssViewHooks(view).fontSize;
      const fontSize = typeof rawFont === 'number' && Number.isFinite(rawFont) ? rawFont : 16;
      evaluated = substituteCssMath(evaluated, {
        fontSize,
        rootFontSize: media.fontSize,
        viewportWidth: media.width,
        viewportHeight: media.height,
      });
    }
    return evaluated;
  } catch {
    return unsetValue;
  }
}

/**
 * Diff & reconcile `varEntries` against existing `viewScopedCssVars` on `view`.
 * Only bumps `cssVariablesVersion` once when a variable value actually changed,
 * was added, or was removed. Returns `true` if any scoped variable changed.
 */
export function reconcileScopedCssVariables(
  view: ViewBase,
  varEntries: ReadonlyMap<string, string>,
): boolean {
  const existing = viewScopedCssVars.get(view);
  if (varEntries.size === 0) {
    if (existing && existing.size > 0) {
      existing.clear();
      bumpCssVariablesVersion();
      return true;
    }
    return false;
  }

  let exprNames: string[] | null = null;
  for (const [name, rawVal] of varEntries) {
    if (isCssVariableExpression(rawVal) || isCssCalcExpression(rawVal)) {
      if (exprNames === null) exprNames = [];
      exprNames.push(name);
    }
  }

  // Fast path: all scoped vars are static strings (zero Map snapshot allocations!)
  if (exprNames === null) {
    let vars = existing;
    if (!vars) {
      vars = new Map<string, string>();
      viewScopedCssVars.set(view, vars);
    }
    let changed = false;
    if (vars.size > 0) {
      for (const oldName of vars.keys()) {
        if (!varEntries.has(oldName)) {
          vars.delete(oldName);
          changed = true;
        }
      }
    }
    for (const [name, rawVal] of varEntries) {
      if (vars.get(name) !== rawVal) {
        vars.set(name, rawVal);
        changed = true;
      }
    }
    if (changed) {
      bumpCssVariablesVersion();
    }
    return changed;
  }

  // Expression vars path: preserve exact cycle/forward-ref semantics via clean settle,
  // then diff against previous snapshot and bump `cssVariablesVersion` at most once.
  const prevSnapshot = existing && existing.size > 0 ? new Map(existing) : null;
  let vars = existing;
  if (!vars) {
    vars = new Map<string, string>();
    viewScopedCssVars.set(view, vars);
  } else {
    vars.clear();
  }

  for (const [name, rawVal] of varEntries) {
    if (!isCssVariableExpression(rawVal) && !isCssCalcExpression(rawVal)) {
      vars.set(name, rawVal);
    }
  }

  for (let pass = 0; pass < exprNames.length; pass++) {
    let passChanged = false;
    for (let i = 0; i < exprNames.length; i++) {
      const name = exprNames[i]!;
      const rawVal = varEntries.get(name)!;
      const evaluated = _evaluateCssExpressions(view, name, rawVal);
      const nextVal = evaluated === unsetValue ? null : evaluated;
      const prevVal = vars.get(name) ?? null;
      if (nextVal !== prevVal) {
        if (nextVal === null) {
          vars.delete(name);
        } else {
          vars.set(name, nextVal);
        }
        passChanged = true;
      }
    }
    if (!passChanged) {
      break;
    }
  }

  let changed = false;
  if (prevSnapshot === null) {
    changed = vars.size > 0;
  } else if (prevSnapshot.size !== vars.size) {
    changed = true;
  } else {
    for (const [k, v] of vars) {
      if (prevSnapshot.get(k) !== v) {
        changed = true;
        break;
      }
    }
  }

  if (changed) {
    bumpCssVariablesVersion();
  }
  return changed;
}
