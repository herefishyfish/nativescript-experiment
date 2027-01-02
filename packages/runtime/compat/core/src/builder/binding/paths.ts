/**
 * Property path parsing, parent-view resolution (`$parent`, `$parents[N]`,
 * `$parents['Type']`), and prototype-pollution-safe property read/write helpers.
 */

import { Observable } from '../../observable.js';
import type { ViewBase } from '../../view.js';
import { bindingConstants, emitBindingTraceError, parentsRegex } from './types.js';

export const BLOCKED_PROPERTY_NAMES: ReadonlySet<string> = new Set<string>([
  '__proto__',
  'constructor',
  'prototype',
  '__defineGetter__',
  '__defineSetter__',
  '__lookupGetter__',
  '__lookupSetter__',
]);

export function isBlockedPropertyName(name: string): boolean {
  return BLOCKED_PROPERTY_NAMES.has(name);
}

const parentParamRegex = /\[\s*(['"])*(\w*)\1\s*\]/;
const pathCache = new Map<string, readonly string[]>();

export function parsePropertyPath(property: string | null | undefined): readonly string[] {
  if (!property) {
    return [];
  }
  const cached = pathCache.get(property);
  if (cached) {
    return cached;
  }

  const parentsMatches = property.match(parentsRegex);
  const result = property.replace(parentsRegex, 'parentsMatch').replace(/\]/g, '').split(/\.|\[/);
  let matchIdx = 0;
  for (let i = 0; i < result.length; i++) {
    if (result[i] === 'parentsMatch' && parentsMatches) {
      result[i] = parentsMatches[matchIdx++]!;
    }
  }

  pathCache.set(property, result);
  return result;
}

function getViewTypeName(view: ViewBase): string {
  const anyView = view as unknown as { typeName?: string };
  return anyView.typeName || view.constructor?.name || '';
}

function getViewCssType(view: ViewBase): string {
  const anyView = view as unknown as { cssType?: string };
  return (anyView.cssType || getViewTypeName(view)).toLowerCase();
}

export function resolveParentView(
  target: ViewBase | undefined,
  token: string,
): { view: ViewBase | null; index: string | number | null } {
  if (!target) {
    return { view: null, index: null };
  }

  if (token === bindingConstants.parentValueKey) {
    return { view: target.parent ?? null, index: null };
  }

  if (token.startsWith(bindingConstants.parentsValueKey)) {
    let cursor: ViewBase | null = target.parent ?? null;
    const match = parentParamRegex.exec(token);
    const rawKey = match && match.length > 2 ? match[2]! : null;
    if (rawKey === null) {
      return { view: cursor, index: null };
    }

    if (rawKey !== '' && !Number.isNaN(Number(rawKey))) {
      let remaining = Number.parseInt(rawKey, 10);
      while (remaining > 0 && cursor) {
        cursor = cursor.parent ?? null;
        remaining--;
      }
      return { view: cursor, index: rawKey };
    }

    const normalized = rawKey.toLowerCase();
    while (
      cursor &&
      getViewTypeName(cursor) !== rawKey &&
      getViewCssType(cursor) !== normalized
    ) {
      cursor = cursor.parent ?? null;
    }
    return { view: cursor, index: rawKey };
  }

  return { view: null, index: null };
}

export function collectParentsMap(target: ViewBase | undefined): Record<string, unknown> {
  const parents: Record<string, unknown> = Object.create(null) as Record<string, unknown>;
  let cursor = target?.parent ?? null;
  let idx = 0;
  while (cursor) {
    parents[String(idx)] = cursor.bindingContext;
    const typeName = getViewTypeName(cursor);
    if (typeName && !(typeName in parents)) {
      parents[typeName] = cursor.bindingContext;
    }
    const cssType = getViewCssType(cursor);
    if (cssType && !(cssType in parents)) {
      parents[cssType] = cursor.bindingContext;
    }
    idx++;
    cursor = cursor.parent ?? null;
  }
  return parents;
}

export function readPropertyValue(obj: unknown, key: string): { found: boolean; value: unknown } {
  if (obj === null || obj === undefined || !key || isBlockedPropertyName(key)) {
    return { found: false, value: undefined };
  }
  if (obj instanceof Observable) {
    return { found: true, value: obj.get(key) };
  }
  const boxed =
    typeof obj === 'object'
      ? (obj as Record<string, unknown>)
      : (Object(obj) as Record<string, unknown>);
  if (key in boxed) {
    return { found: true, value: boxed[key] };
  }
  return { found: false, value: undefined };
}

export function readPathFromSegments(
  root: unknown,
  segments: readonly string[],
  target?: ViewBase,
): { found: boolean; value: unknown; invalidProperty?: string } {
  if (segments.length === 0) {
    return { found: true, value: root };
  }

  let current: unknown = root;
  for (let i = 0; i < segments.length; i++) {
    const seg = segments[i]!;
    if (seg === bindingConstants.bindingValueKey) {
      continue;
    }
    if (
      seg === bindingConstants.parentValueKey ||
      seg.startsWith(bindingConstants.parentsValueKey)
    ) {
      const resolved = resolveParentView(target, seg);
      current = resolved.view ? resolved.view.bindingContext : undefined;
      continue;
    }
    if (!seg || isBlockedPropertyName(seg)) {
      return { found: false, value: undefined, invalidProperty: seg };
    }
    if (current === null || current === undefined) {
      return { found: false, value: undefined };
    }
    const read = readPropertyValue(current, seg);
    if (!read.found && i === segments.length - 1) {
      return { found: false, value: undefined, invalidProperty: seg };
    }
    current = read.value;
  }

  return { found: true, value: current };
}

export function writePathWithSegments(
  root: unknown,
  segments: readonly string[],
  value: unknown,
  target?: ViewBase,
): void {
  if (segments.length === 0 || root === null || root === undefined) {
    return;
  }

  let current: unknown = root;
  for (let i = 0; i < segments.length - 1; i++) {
    const seg = segments[i]!;
    if (seg === bindingConstants.bindingValueKey) {
      continue;
    }
    if (
      seg === bindingConstants.parentValueKey ||
      seg.startsWith(bindingConstants.parentsValueKey)
    ) {
      const resolved = resolveParentView(target, seg);
      current = resolved.view ? resolved.view.bindingContext : undefined;
      continue;
    }
    if (isBlockedPropertyName(seg) || current === null || current === undefined) {
      return;
    }
    current = readPropertyValue(current, seg).value;
  }

  const leaf = segments[segments.length - 1]!;
  if (
    !leaf ||
    leaf === bindingConstants.bindingValueKey ||
    isBlockedPropertyName(leaf) ||
    current === null ||
    current === undefined
  ) {
    return;
  }

  try {
    if (current instanceof Observable) {
      current.set(leaf, value);
    } else if (typeof current === 'object') {
      (current as Record<string, unknown>)[leaf] = value;
    }
  } catch (ex) {
    emitBindingTraceError(`Binding error while setting source property ${leaf}: ${String(ex)}`);
  }
}
