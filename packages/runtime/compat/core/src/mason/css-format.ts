/**
 * Quote- and parenthesis-aware CSS declaration sanitization and value
 * formatting helpers shared by `mason-css.ts` and `mason/batch-adapter.ts`.
 *
 * Kept strictly decoupled from `View` / `LayoutBase` classes so `mason-css.ts`
 * remains cycle-free and compact.
 */

import { _evaluateCssExpressions } from '../css/css-tree.js';
import { parseCssColorValue, type CssColorLike } from '../css/style.js';
import { unsetValue } from '../properties.js';
import type { View } from '../view/view.js';

const CSS_PROP_NAME_RE = /^-?[a-zA-Z_][a-zA-Z0-9_-]*$/;
const CSS_COLOR_4_FN_RE = /^(?:color-mix|oklab|oklch|lab|lch|hwb)\(/i;
const CSS_VAR_FN_RE = /\bvar\s*\(/i;

interface ExternalVarTrackableStyle {
  _trackExternalCssVar?: (prop: string) => void;
}

export function readObjProp(target: object, key: string): unknown {
  return Reflect.get(target, key);
}

/**
 * Quote- and parenthesis-aware CSS declaration value sanitizer.
 *
 * Prevents CSS declaration injection by rejecting/truncating unescaped `;`, `{`, and `}`
 * outside balanced quotes and parentheses, stripping `\r`, `\n`, and `\0`, and rejecting
 * unbalanced quotes or parentheses — while preserving valid `url(data:image/png;base64,...)`
 * values, `calc()`/`clamp()` expressions, and quoted font family names containing `;`.
 */
export function sanitizeCssDeclValue(raw: string): string {
  if (typeof raw !== 'string') return '';
  let out = '';
  let inQuote: '"' | "'" | null = null;
  let parenDepth = 0;

  for (let i = 0; i < raw.length; i++) {
    const ch = raw[i]!;
    if (ch === '\0') continue;

    if (inQuote !== null) {
      if (ch === '\\' && i + 1 < raw.length) {
        const next = raw[i + 1]!;
        if (next !== '\0' && next !== '\r' && next !== '\n') {
          out += ch + next;
        }
        i++;
        continue;
      }
      if (ch === '\r' || ch === '\n') continue;
      out += ch;
      if (ch === inQuote) {
        inQuote = null;
      }
      continue;
    }

    if (ch === '\\') {
      if (i + 1 >= raw.length) {
        // Strip dangling trailing backslash so it can never escape a `;` terminator.
        break;
      }
      const next = raw[i + 1]!;
      if (next === '\0') {
        i++;
        continue;
      }
      if (next === '\r' || next === '\n') {
        out += ' ';
        i++;
        continue;
      }
      if (parenDepth === 0 && (next === ';' || next === '{' || next === '}')) {
        break;
      }
      out += ch + next;
      i++;
      continue;
    }

    if (ch === '"' || ch === "'") {
      inQuote = ch;
      out += ch;
      continue;
    }

    if (ch === '(') {
      parenDepth++;
      out += ch;
      continue;
    }

    if (ch === ')') {
      if (parenDepth === 0) return '';
      parenDepth--;
      out += ch;
      continue;
    }

    if (ch === '\r' || ch === '\n') {
      out += ' ';
      continue;
    }

    if (parenDepth === 0 && (ch === ';' || ch === '{' || ch === '}')) {
      break;
    }

    out += ch;
  }

  if (inQuote !== null || parenDepth !== 0) {
    return '';
  }

  // Strip any odd trailing backslash run (e.g., `"Arial\\ "` after trim) so the
  // output can never escape the `;` declaration separator when interpolated.
  let trimmed = out.trim();
  while (trimmed.length > 0) {
    let trailingBackslashes = 0;
    for (let j = trimmed.length - 1; j >= 0 && trimmed[j] === '\\'; j--) {
      trailingBackslashes++;
    }
    if ((trailingBackslashes & 1) === 0) {
      break;
    }
    trimmed = trimmed.slice(0, -1).trimEnd();
  }
  return trimmed;
}

export function sanitizeCssPropName(prop: string): string {
  const trimmed = prop.trim();
  return CSS_PROP_NAME_RE.test(trimmed) ? trimmed : '';
}

export function formatMasonLength(raw: unknown): string | null {
  if (raw === undefined || raw === null) return null;
  if (typeof raw === 'number') {
    return Number.isFinite(raw) ? `${raw}px` : null;
  }
  if (typeof raw === 'object' && 'unit' in raw && 'value' in raw) {
    const u = raw as { unit: string; value: number };
    if (!Number.isFinite(u.value)) return null;
    if (u.unit === '%') return `${+(u.value * 100).toFixed(4)}%`;
    return `${u.value}px`;
  }
  const s = sanitizeCssDeclValue(String(raw));
  if (s === '') return null;
  if (/^(?:calc|min|max|clamp)\s*\(/i.test(s)) return s;
  if (/^-?(?:\d+\.?\d*|\.\d+)$/.test(s)) return `${s}px`;
  if (s.endsWith('dip')) return `${s.slice(0, -3)}px`;
  if (s.endsWith('dp')) return `${s.slice(0, -2)}px`;
  return s;
}

export function formatMasonColor(raw: unknown, view?: View, cssProp?: string): string | null {
  if (raw === undefined || raw === null) return null;
  if (typeof raw === 'string') {
    const s = sanitizeCssDeclValue(raw);
    if (s.length === 0) return null;
    if (CSS_VAR_FN_RE.test(s)) {
      if (!view) return null;
      const styleObj = readObjProp(view, 'style') as ExternalVarTrackableStyle | undefined;
      if (cssProp && typeof styleObj?._trackExternalCssVar === 'function') {
        styleObj._trackExternalCssVar(cssProp);
      }
      const evaluated = _evaluateCssExpressions(view, cssProp ?? 'color', s);
      if (
        evaluated === unsetValue ||
        typeof evaluated !== 'string' ||
        evaluated.trim() === '' ||
        CSS_VAR_FN_RE.test(evaluated)
      ) {
        return null;
      }
      return formatMasonColor(evaluated);
    }
    if (CSS_COLOR_4_FN_RE.test(s)) {
      try {
        const parsed = parseCssColorValue(s);
        if (parsed) return formatMasonColor(parsed);
      } catch {
        // Fall back to sanitized raw string
      }
    }
    return s;
  }
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    const argb = raw >>> 0;
    const a = (argb >>> 24) & 0xff;
    const r = (argb >>> 16) & 0xff;
    const g = (argb >>> 8) & 0xff;
    const b = argb & 0xff;
    if (a === 255) {
      return `#${((r << 16) | (g << 8) | b).toString(16).padStart(6, '0')}`;
    }
    return `rgba(${r},${g},${b},${+(a / 255).toFixed(4)})`;
  }
  if (typeof raw === 'object') {
    const c = raw as CssColorLike & {
      r?: number;
      g?: number;
      b?: number;
      a?: number;
      argb?: number;
      hex?: string;
    };
    if (
      typeof c.a === 'number' &&
      typeof c.r === 'number' &&
      typeof c.g === 'number' &&
      typeof c.b === 'number'
    ) {
      if (c.a === 255) {
        return `#${((c.r << 16) | (c.g << 8) | c.b).toString(16).padStart(6, '0')}`;
      }
      return `rgba(${c.r},${c.g},${c.b},${+(c.a / 255).toFixed(4)})`;
    }
    if (typeof c.argb === 'number') return formatMasonColor(c.argb);
    if (typeof c.hex === 'string' && c.hex.length > 0) return sanitizeCssDeclValue(c.hex) || null;
  }
  return null;
}

export function formatBorderEdgeWidth(raw: unknown): number {
  if (typeof raw === 'number') return Number.isFinite(raw) && raw > 0 ? raw : 0;
  if (typeof raw === 'string') {
    const n = Number.parseFloat(raw);
    return Number.isFinite(n) && n > 0 ? n : 0;
  }
  if (raw && typeof raw === 'object' && 'value' in raw) {
    const n = Number((raw as { value: number }).value);
    return Number.isFinite(n) && n > 0 ? n : 0;
  }
  return 0;
}
