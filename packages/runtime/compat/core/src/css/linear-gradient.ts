/**
 * `@nativescript/core/ui/styling/linear-gradient`-compatible `LinearGradient` and `ColorStop`.
 *
 * Supports both structured `{ angle, colors }` input (upstream CSS parser AST shape)
 * and CSS string syntax (`linear-gradient(45deg, red 0%, blue 100%)`, `to right`, etc.).
 * Zero MasonKit dependency and zero import side effects.
 */

import type { CoreTypes } from '../core-types.js';
import { splitTopLevel } from './parser.js';
import { parseCssColorValue } from './style/color.js';

export interface ColorStop {
  color: any;
  offset?: CoreTypes.LengthPercentUnit | undefined;
}

export interface LinearGradientInput {
  angle: number;
  colors: ReadonlyArray<{
    color: any;
    offset?: CoreTypes.LengthPercentUnit | null | undefined;
  }>;
}

const DIRECTION_ANGLES: Readonly<Record<string, number>> = Object.freeze({
  'to top': 0,
  'to top right': 45,
  'to right top': 45,
  'to right': 90,
  'to bottom right': 135,
  'to right bottom': 135,
  'to bottom': 180,
  'to bottom left': 225,
  'to left bottom': 225,
  'to left': 270,
  'to top left': 315,
  'to left top': 315,
});

function parseGradientAngle(token: string): number | null {
  const normalized = token.trim().toLowerCase().replace(/\s+/g, ' ');
  const named = DIRECTION_ANGLES[normalized];
  if (named !== undefined) {
    return named;
  }

  const angleMatch = /^([+-]?(?:\d+\.?\d*|\.\d+))(deg|rad|grad|turn)?$/i.exec(normalized);
  if (!angleMatch) {
    return null;
  }
  const value = Number.parseFloat(angleMatch[1]!);
  if (!Number.isFinite(value)) {
    return null;
  }
  const unit = (angleMatch[2] ?? 'deg').toLowerCase();
  switch (unit) {
    case 'rad':
      return (value * 180) / Math.PI;
    case 'grad':
      return value * 0.9;
    case 'turn':
      return value * 360;
    case 'deg':
    default:
      return value;
  }
}

function normalizeStopColor(raw: unknown): any {
  if (raw === undefined || raw === null) {
    return raw;
  }
  if (typeof raw === 'object' && 'hex' in raw && 'argb' in raw) {
    return raw;
  }
  try {
    return parseCssColorValue(raw);
  } catch {
    return raw;
  }
}

function parseStopToken(raw: string): ColorStop | null {
  const trimmed = raw.trim();
  if (!trimmed) {
    return null;
  }

  // Extract optional trailing percentage offset (e.g. `rgba(255, 0, 0, 0.5) 25%` or `red 50%`)
  const pctMatch = /^(.*?)\s+([+-]?(?:\d+\.?\d*|\.\d+))%$/.exec(trimmed);
  if (pctMatch) {
    const colorPart = pctMatch[1]!.trim();
    const pct = Number.parseFloat(pctMatch[2]!);
    if (colorPart && Number.isFinite(pct)) {
      return {
        color: normalizeStopColor(colorPart),
        offset: {
          unit: '%',
          value: pct / 100,
        },
      };
    }
  }

  return {
    color: normalizeStopColor(trimmed),
    offset: undefined,
  };
}

function colorsEqual(a: any, b: any): boolean {
  if (a === b) {
    return true;
  }
  if (!a || !b) {
    return false;
  }
  if (typeof a === 'object' && typeof a.equals === 'function') {
    return Boolean(a.equals(b));
  }
  if (typeof b === 'object' && typeof b.equals === 'function') {
    return Boolean(b.equals(a));
  }
  if (typeof a === 'object' && typeof b === 'object' && 'argb' in a && 'argb' in b) {
    return a.argb === b.argb;
  }
  return String(a).trim().toLowerCase() === String(b).trim().toLowerCase();
}

function offsetsEqual(
  a: CoreTypes.LengthPercentUnit | undefined,
  b: CoreTypes.LengthPercentUnit | undefined,
): boolean {
  if (a === b) {
    return true;
  }
  if (!a || !b) {
    return false;
  }
  return a.unit === b.unit && a.value === b.value;
}

export class LinearGradient {
  public angle = 0;
  public colorStops: ColorStop[] = [];

  public static parse(value: string | LinearGradientInput | LinearGradient): LinearGradient {
    if (value instanceof LinearGradient) {
      return value;
    }

    const result = new LinearGradient();

    if (typeof value === 'string') {
      const trimmed = value.trim();
      const fnMatch = /^linear-gradient\(\s*([\s\S]*?)\s*\)$/i.exec(trimmed);
      if (!fnMatch || !fnMatch[1]) {
        throw new Error(`Invalid linear-gradient value: ${value}`);
      }

      const args = splitTopLevel(fnMatch[1], ',')
        .map((s) => s.trim())
        .filter(Boolean);
      if (args.length < 2) {
        throw new Error(`Invalid linear-gradient value: ${value}`);
      }

      let startIdx = 0;
      const parsedAngle = parseGradientAngle(args[0]!);
      if (parsedAngle !== null) {
        result.angle = parsedAngle;
        startIdx = 1;
      } else {
        // Default CSS linear-gradient direction is `to bottom` (180deg)
        result.angle = 180;
      }

      const stops: ColorStop[] = [];
      for (let i = startIdx; i < args.length; i++) {
        const stop = parseStopToken(args[i]!);
        if (stop) {
          stops.push(stop);
        }
      }
      if (stops.length < 2) {
        throw new Error(`Invalid linear-gradient value: ${value}`);
      }
      result.colorStops = stops;
      return result;
    }

    if (value && typeof value === 'object') {
      result.angle = typeof value.angle === 'number' ? value.angle : 0;
      const rawColors = Array.isArray(value.colors) ? value.colors : [];
      result.colorStops = rawColors.map((entry) => {
        const offset = entry.offset ?? null;
        const offsetUnit: CoreTypes.LengthPercentUnit | undefined =
          offset && offset.unit === '%'
            ? {
                unit: '%',
                value: offset.value,
              }
            : undefined;
        return {
          color: normalizeStopColor(entry.color),
          offset: offsetUnit,
        };
      });
      return result;
    }

    throw new Error(`Invalid linear-gradient value: ${String(value)}`);
  }

  public equals(other: LinearGradient | null | undefined): boolean {
    return LinearGradient.equals(this, other);
  }

  public static equals(
    first: LinearGradient | null | undefined,
    second: LinearGradient | null | undefined,
  ): boolean {
    if (!first && !second) {
      return true;
    }
    if (!first || !second) {
      return false;
    }
    if (first.angle !== second.angle) {
      return false;
    }
    if (first.colorStops.length !== second.colorStops.length) {
      return false;
    }
    for (let i = 0; i < first.colorStops.length; i++) {
      const firstStop = first.colorStops[i]!;
      const secondStop = second.colorStops[i]!;
      if (!offsetsEqual(firstStop.offset, secondStop.offset)) {
        return false;
      }
      if (!colorsEqual(firstStop.color, secondStop.color)) {
        return false;
      }
    }
    return true;
  }
}
