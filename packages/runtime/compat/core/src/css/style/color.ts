/**
 * Self-contained CSS Color Value (`CompatColor`), optional external `Color` constructor
 * interop, bounded ARGB cache, and CSS color shorthand tokenizers.
 *
 * Pure leaf module under `css/style/` — zero imports from `css/tree/*` or `Style`.
 */

import { unsetValue } from '../../properties.js';
import { CSS_NAMED_COLORS, parseCssColorRaw } from '../css-colors.js';

export interface CssColorLike {
  readonly a: number;
  readonly r: number;
  readonly g: number;
  readonly b: number;
  readonly argb: number;
  readonly android?: number;
  readonly hex: string;
  readonly name: string | undefined;
  equals(other: CssColorLike | null | undefined): boolean;
  toRgbString(): string;
  toString(): string;
}

export type ExternalColorConstructor = new (value: string | number) => CssColorLike;

let externalColorCtor: ExternalColorConstructor | null = null;

/**
 * Optionally register an external `Color` constructor (e.g. `@ns-experiment/core`'s `Color`)
 * so `style.color` / `style.backgroundColor` / `style.borderColor` return instances sharing
 * that exact prototype.
 */
export function setColorConstructor(ctor: ExternalColorConstructor | null): void {
  externalColorCtor = ctor;
}

/** Whether an external `Color` constructor (e.g. `@nativescript/core`'s `Color`) is currently registered. */
export function hasExternalColorConstructor(): boolean {
  return getActiveColorConstructor() !== null;
}

function getActiveColorConstructor(): ExternalColorConstructor | null {
  if (externalColorCtor) {
    return externalColorCtor;
  }
  const globalCtor = Reflect.get(globalThis, '__NS_COLOR_CTOR__');
  if (typeof globalCtor === 'function') {
    return globalCtor as ExternalColorConstructor;
  }
  return null;
}

function maybeAdoptColorConstructor(value: unknown): void {
  if (
    externalColorCtor === null &&
    value !== null &&
    typeof value === 'object' &&
    !(value instanceof CompatColor) &&
    'argb' in value &&
    typeof (value as CssColorLike).argb === 'number' &&
    typeof (value as CssColorLike).equals === 'function'
  ) {
    const ctor = (value as { constructor?: unknown }).constructor;
    if (typeof ctor === 'function' && ctor !== Object) {
      externalColorCtor = ctor as ExternalColorConstructor;
    }
  }
}

function parseColorStringRaw(raw: string): { argb: number; name: string | undefined } | null {
  return parseCssColorRaw(raw);
}

export { CSS_NAMED_COLORS };

export class CompatColor implements CssColorLike {
  private readonly _argb: number;
  private readonly _name: string | undefined;

  constructor(value: string | number | CssColorLike) {
    if (typeof value === 'string') {
      const parsed = parseColorStringRaw(value);
      if (!parsed) {
        throw new Error(`Invalid color: ${value}`);
      }
      this._argb = parsed.argb;
      this._name = parsed.name;
    } else if (typeof value === 'number') {
      this._argb = value >>> 0;
      this._name = undefined;
    } else if (value && typeof value === 'object' && 'argb' in value) {
      this._argb = value.argb >>> 0;
      this._name = value.name;
    } else {
      throw new Error(`Invalid color: ${String(value)}`);
    }
  }

  get a(): number {
    return (this._argb >>> 24) & 0xff;
  }

  get r(): number {
    return (this._argb >>> 16) & 0xff;
  }

  get g(): number {
    return (this._argb >>> 8) & 0xff;
  }

  get b(): number {
    return this._argb & 0xff;
  }

  get argb(): number {
    return this._argb;
  }

  get android(): number {
    return this._argb | 0;
  }

  get hex(): string {
    const rgbHex = (this._argb & 0xffffff).toString(16).padStart(6, '0').toUpperCase();
    if (this.a !== 0xff) {
      const aHex = this.a.toString(16).padStart(2, '0').toUpperCase();
      return `#${rgbHex}${aHex}`;
    }
    return `#${rgbHex}`;
  }

  get name(): string | undefined {
    return this._name;
  }

  equals(other: CssColorLike | null | undefined): boolean {
    return Boolean(other && this._argb === other.argb);
  }

  toRgbString(): string {
    return `rgba(${this.r}, ${this.g}, ${this.b}, ${(this.a / 255).toFixed(2)})`;
  }

  toString(): string {
    return this.hex;
  }
}

const VALID_CSS_COLOR_ARGB_CACHE = new Map<string, number>();
const VALID_CSS_COLOR_ARGB_CACHE_MAX = 1024;

/**
 * Fast allocation-free CSS color string parser returning packed 32-bit unsigned ARGB
 * (`0xAARRGGBB`) or `null` if invalid. Caches valid color strings (bounded) so repeated
 * hex/named color validations and equality checks allocate zero objects.
 */
export function tryParseCssColorArgb(raw: string): number | null {
  const cached = VALID_CSS_COLOR_ARGB_CACHE.get(raw);
  if (cached !== undefined) {
    return cached;
  }
  const parsed = parseColorStringRaw(raw);
  if (parsed === null) {
    return null;
  }
  if (VALID_CSS_COLOR_ARGB_CACHE.size >= VALID_CSS_COLOR_ARGB_CACHE_MAX) {
    VALID_CSS_COLOR_ARGB_CACHE.clear();
  }
  VALID_CSS_COLOR_ARGB_CACHE.set(raw, parsed.argb);
  return parsed.argb;
}

export function isCssColorValid(value: unknown): boolean {
  if (value === null || value === undefined) {
    return false;
  }
  if (typeof value === 'object' && 'argb' in value && typeof (value as CssColorLike).argb === 'number') {
    return true;
  }
  if (typeof value === 'number') {
    return Number.isFinite(value);
  }
  if (typeof value !== 'string') {
    return false;
  }
  if (tryParseCssColorArgb(value) !== null) {
    return true;
  }
  const ext = getActiveColorConstructor();
  if (ext) {
    try {
      new ext(value);
      return true;
    } catch {
      return false;
    }
  }
  return false;
}

export function parseCssColorValue(value: unknown): CssColorLike | undefined {
  if (value === undefined || value === null || value === unsetValue) {
    return undefined;
  }
  maybeAdoptColorConstructor(value);
  if (typeof value === 'object' && 'argb' in value && typeof (value as CssColorLike).argb === 'number') {
    return value as CssColorLike;
  }
  const ext = getActiveColorConstructor();
  if (typeof value === 'string') {
    if (ext) {
      try {
        return new ext(value);
      } catch {
        const parsed = parseColorStringRaw(value);
        if (parsed) {
          return new ext(parsed.argb);
        }
        throw new Error(`Invalid color: ${value}`);
      }
    }
    return new CompatColor(value);
  }
  if (typeof value === 'number') {
    if (ext) {
      return new ext(value);
    }
    return new CompatColor(value);
  }
  throw new Error(`Invalid color: ${String(value)}`);
}

/** Split space-separated CSS color tokens while keeping `rgb(...)`, `hsl(...)`, `color-mix(...)` intact. */
export function splitCssTokens(raw: string): string[] {
  const tokens: string[] = [];
  let current = '';
  let depth = 0;
  let quote: string | null = null;

  for (let i = 0; i < raw.length; i++) {
    const ch = raw[i]!;
    if (quote !== null) {
      current += ch;
      if (ch === '\\' && i + 1 < raw.length) {
        current += raw[++i]!;
        continue;
      }
      if (ch === quote) quote = null;
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
      current += ch;
      continue;
    }
    if (ch === '(') {
      depth++;
      current += ch;
      continue;
    }
    if (ch === ')' && depth > 0) {
      depth--;
      current += ch;
      continue;
    }
    if (depth === 0 && /\s/.test(ch)) {
      if (current.length > 0) {
        tokens.push(current);
        current = '';
      }
      continue;
    }
    current += ch;
  }

  if (current.length > 0) {
    tokens.push(current);
  }
  return tokens;
}

export function splitColorShorthand(
  value: unknown,
): [
  CssColorLike | undefined,
  CssColorLike | undefined,
  CssColorLike | undefined,
  CssColorLike | undefined,
] {
  if (value === undefined || value === null || value === unsetValue) {
    return [undefined, undefined, undefined, undefined];
  }
  if (typeof value !== 'string') {
    const c = parseCssColorValue(value);
    return [c, c, c, c];
  }
  const trimmed = value.trim();
  if (!trimmed) {
    return [undefined, undefined, undefined, undefined];
  }
  const tokens = splitCssTokens(trimmed);
  if (tokens.length === 0) {
    return [undefined, undefined, undefined, undefined];
  }
  const parsed = tokens.map((t) => parseCssColorValue(t)!);
  if (parsed.length === 1) {
    return [parsed[0], parsed[0], parsed[0], parsed[0]];
  }
  if (parsed.length === 2) {
    return [parsed[0], parsed[1], parsed[0], parsed[1]];
  }
  if (parsed.length === 3) {
    return [parsed[0], parsed[1], parsed[2], parsed[1]];
  }
  return [parsed[0], parsed[1], parsed[2], parsed[3]];
}
