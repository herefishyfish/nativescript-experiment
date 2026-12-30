/**
 * CSS `::before` and `::after` generated content metadata store and `content:` value parser
 * for `@ns-experiment/compat`.
 *
 * Parses CSS `content` values (`"..."`, `'...'`, escaped unicode `\2022`, `attr(...)`,
 * `open-quote`/`close-quote`, `none`, `normal`) and stores resolved pseudo-element text
 * and style declarations cleanly on `ViewBase` instances via a WeakMap so hosts, Mason views,
 * and `getComputedStyle(view, '::before' | '::after')` can inspect and render them.
 *
 * Zero import side effects.
 */

import type { ViewBase } from '../view.js';

export type GeneratedContentSlot = 'before' | 'after';
export type GeneratedContentSlotInput = 'before' | 'after' | '::before' | '::after' | ':before' | ':after';

export interface GeneratedContentState {
  readonly pseudoElement: GeneratedContentSlot;
  /** Raw CSS `content` declaration value (e.g. `'"* "'`, `'attr(data-badge)'`, `'none'`). */
  readonly rawContent: string;
  /** Resolved plain text string, or `null` when `content` generates no box (`none`/`normal`). */
  readonly text: string | null;
  /** True when the pseudo-element generates a box (`text !== null`). */
  readonly active: boolean;
  /** Resolved CSS declarations matched for this pseudo-element (lowercase property names). */
  readonly style: Readonly<Record<string, string>>;
}

const QUOTES: Readonly<Record<string, string>> = Object.freeze({
  'open-quote': '\u201C',
  'close-quote': '\u201D',
  'no-open-quote': '',
  'no-close-quote': '',
});

const CONTENT_TOKEN_RE =
  /\s*(?:"((?:[^"\\]|\\[^])*)"|'((?:[^'\\]|\\[^])*)'|attr\(\s*([\w-]+)\s*(?:,\s*(?:"([^"]*)"|'([^']*)')\s*)?\)|([\w-]+)|(\/))\s*/y;

function unescapeCssString(text: string): string {
  return text.replace(
    /\\(?:([0-9a-f]{1,6})\s?|(\r\n|[\n\f])|([^]))/gi,
    (_m, hex: string | undefined, newline: string | undefined, ch: string | undefined) => {
      if (newline) return '';
      if (!hex) return ch ?? '';
      const code = Number.parseInt(hex, 16);
      return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : '\uFFFD';
    },
  );
}

/** Normalize `'::before'` / `':before'` / `'before'` -> `'before'` (or `'after'`), else `null`. */
export function normalizeGeneratedSlot(slot: string): GeneratedContentSlot | null {
  const lower = slot.trim().toLowerCase();
  if (lower === 'before' || lower === ':before' || lower === '::before') {
    return 'before';
  }
  if (lower === 'after' || lower === ':after' || lower === '::after') {
    return 'after';
  }
  return null;
}

function readElementAttribute(element: unknown, attrName: string): string | undefined {
  if (!element || typeof element !== 'object') return undefined;
  const rec = element as Record<string, unknown>;
  if (typeof rec['getAttribute'] === 'function') {
    const val = (rec['getAttribute'] as (name: string) => unknown)(attrName);
    if (val !== null && val !== undefined) return String(val);
  }
  if (rec[attrName] !== undefined && rec[attrName] !== null) {
    return String(rec[attrName]);
  }
  // Support `data-foo-bar` -> `dataset.fooBar` or camelCase `dataFooBar`
  if (attrName.startsWith('data-')) {
    const camel = attrName.slice(5).replace(/-([a-z])/g, (_m, c: string) => c.toUpperCase());
    const dataset = rec['dataset'] as Record<string, unknown> | undefined;
    if (dataset && dataset[camel] !== undefined && dataset[camel] !== null) {
      return String(dataset[camel]);
    }
  }
  const camelFull = attrName.replace(/-([a-z])/g, (_m, c: string) => c.toUpperCase());
  if (rec[camelFull] !== undefined && rec[camelFull] !== null) {
    return String(rec[camelFull]);
  }
  return undefined;
}

/**
 * Evaluate a CSS `content` value string for `element`.
 *
 * Returns the generated text string (which may be `""` for `content: ""`),
 * or `null` when `content` is `none`, `normal`, empty, or invalid (generates no box).
 */
export function parseCssContentValue(value: unknown, element?: unknown): string | null {
  const css = typeof value === 'string' ? value.trim() : '';
  if (!css) return null;

  const lower = css.toLowerCase();
  if (lower === 'none' || lower === 'normal') {
    return null;
  }

  let text: string | null = null;
  CONTENT_TOKEN_RE.lastIndex = 0;

  while (CONTENT_TOKEN_RE.lastIndex < css.length) {
    const token = CONTENT_TOKEN_RE.exec(css);
    if (!token) return null;
    const [, dbl, sgl, attr, dblFallback, sglFallback, keyword, slash] = token;
    // CSS Content Level 3: `/` starts alternative text for accessibility; visual text stops here.
    if (slash) return text;
    if (attr) {
      const resolvedAttr = readElementAttribute(element, attr);
      text = (text ?? '') + (resolvedAttr ?? dblFallback ?? sglFallback ?? '');
    } else if (keyword === undefined) {
      text = (text ?? '') + unescapeCssString(dbl ?? sgl ?? '');
    } else if (keyword.toLowerCase() in QUOTES) {
      text = (text ?? '') + QUOTES[keyword.toLowerCase()]!;
    } else {
      return null;
    }
  }

  return text;
}

/* ============================================================================
 * Per-View Generated Content Metadata Registry
 * ============================================================================ */

interface ViewGeneratedStore {
  before?: GeneratedContentState;
  after?: GeneratedContentState;
}

const viewGeneratedContent = new WeakMap<ViewBase, ViewGeneratedStore>();

/**
 * Read active generated content metadata (`::before` or `::after`) stored on `view`,
 * or `null` when none is active (including `content: none` / `content: normal`).
 */
export function getGeneratedContent(
  view: ViewBase,
  slot: GeneratedContentSlotInput,
): GeneratedContentState | null {
  const normalized = normalizeGeneratedSlot(slot);
  if (!normalized) return null;
  const entry = viewGeneratedContent.get(view)?.[normalized];
  if (!entry || !entry.active) return null;
  return entry;
}

/**
 * Read raw generated content entry (even if inactive/`content: none`) if present.
 */
export function getGeneratedContentEntry(
  view: ViewBase,
  slot: GeneratedContentSlotInput,
): GeneratedContentState | null {
  const normalized = normalizeGeneratedSlot(slot);
  if (!normalized) return null;
  return viewGeneratedContent.get(view)?.[normalized] ?? null;
}

/**
 * Apply or clear `::before` / `::after` declarations on `view`.
 *
 * - If `declarations` is `null` or does not produce an active `content` value (e.g. `content: none`
 *   or `content: normal` or missing `content`), clears that slot and returns `null`.
 * - Otherwise parses `content` (supporting strings, escapes, `attr()`, quotes), stores style +
 *   text metadata on `view`, invokes optional `_onGeneratedContentChanged(slot, state)` hook on
 *   `view` if present, and returns the stored `GeneratedContentState`.
 */
export function applyGeneratedContent(
  view: ViewBase,
  slot: GeneratedContentSlotInput,
  declarations: ReadonlyMap<string, string> | Readonly<Record<string, string>> | null,
): GeneratedContentState | null {
  const normalized = normalizeGeneratedSlot(slot);
  if (!normalized) return null;

  let store = viewGeneratedContent.get(view);

  if (!declarations) {
    if (store && store[normalized] !== undefined) {
      delete store[normalized];
      if (!store.before && !store.after) {
        viewGeneratedContent.delete(view);
      }
      notifyGeneratedChange(view, normalized, null);
    }
    return null;
  }

  const styleObj: Record<string, string> = {};
  if (declarations instanceof Map) {
    for (const [k, v] of declarations) {
      styleObj[k.toLowerCase()] = v;
    }
  } else {
    for (const key of Object.keys(declarations)) {
      styleObj[key.toLowerCase()] = (declarations as Record<string, string>)[key]!;
    }
  }

  const rawContent = styleObj['content'];
  const text = rawContent !== undefined ? parseCssContentValue(rawContent, view) : null;

  if (text === null) {
    if (store && store[normalized] !== undefined) {
      delete store[normalized];
      if (!store.before && !store.after) {
        viewGeneratedContent.delete(view);
      }
      notifyGeneratedChange(view, normalized, null);
    }
    return null;
  }

  const state: GeneratedContentState = Object.freeze({
    pseudoElement: normalized,
    rawContent: rawContent!,
    text,
    active: true,
    style: Object.freeze(styleObj),
  });

  if (!store) {
    store = {};
    viewGeneratedContent.set(view, store);
  }
  store[normalized] = state;
  notifyGeneratedChange(view, normalized, state);
  return state;
}

/** Clear `::before`, `::after`, or both generated content entries on `view`. */
export function clearGeneratedContent(view: ViewBase, slot?: GeneratedContentSlotInput): void {
  const store = viewGeneratedContent.get(view);
  if (!store) return;
  if (slot !== undefined) {
    const normalized = normalizeGeneratedSlot(slot);
    if (!normalized) return;
    if (store[normalized] !== undefined) {
      delete store[normalized];
      if (!store.before && !store.after) {
        viewGeneratedContent.delete(view);
      }
      notifyGeneratedChange(view, normalized, null);
    }
    return;
  }
  const hadBefore = store.before !== undefined;
  const hadAfter = store.after !== undefined;
  viewGeneratedContent.delete(view);
  if (hadBefore) notifyGeneratedChange(view, 'before', null);
  if (hadAfter) notifyGeneratedChange(view, 'after', null);
}

function notifyGeneratedChange(
  view: ViewBase,
  slot: GeneratedContentSlot,
  state: GeneratedContentState | null,
): void {
  const hook = (
    view as unknown as {
      _onGeneratedContentChanged?: (
        slot: GeneratedContentSlot,
        state: GeneratedContentState | null,
      ) => void;
    }
  )._onGeneratedContentChanged;
  if (typeof hook === 'function') {
    hook(slot, state);
  }
}
