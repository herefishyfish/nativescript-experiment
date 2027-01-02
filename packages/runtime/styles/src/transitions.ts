export type TransitionTimingCurve =
  | 'linear'
  | 'ease'
  | 'easeIn'
  | 'easeOut'
  | 'easeInOut'
  | {
      readonly kind: 'cubicBezier';
      readonly x1: number;
      readonly y1: number;
      readonly x2: number;
      readonly y2: number;
    }
  | {
      readonly kind: 'steps';
      readonly count: number;
      readonly jumpEnd: boolean;
    };

export interface CompiledTransitionSpec {
  readonly properties: readonly string[];
  readonly durationMs: number;
  readonly delayMs: number;
  readonly curve: TransitionTimingCurve;
}

function parseCssTimeMs(raw: string): number | null {
  const s = raw.trim().toLowerCase();
  if (s.endsWith('ms')) {
    const n = Number(s.slice(0, -2));
    return Number.isFinite(n) && n >= 0 ? n : null;
  }
  if (s.endsWith('s')) {
    const n = Number(s.slice(0, -1));
    return Number.isFinite(n) && n >= 0 ? n * 1000 : null;
  }
  const n = Number(s);
  return Number.isFinite(n) && n >= 0 ? n : null;
}

function parseCssTimingFunction(raw: string): TransitionTimingCurve | null {
  const s = raw.trim().toLowerCase();
  switch (s) {
    case 'linear':
      return 'linear';
    case 'ease':
      return 'ease';
    case 'ease-in':
      return 'easeIn';
    case 'ease-out':
      return 'easeOut';
    case 'ease-in-out':
      return 'easeInOut';
  }
  const bezierMatch = s.match(
    /^cubic-bezier\(\s*(-?\d*\.?\d+)\s*,\s*(-?\d*\.?\d+)\s*,\s*(-?\d*\.?\d+)\s*,\s*(-?\d*\.?\d+)\s*\)$/,
  );
  if (bezierMatch) {
    const x1 = Number(bezierMatch[1]);
    const y1 = Number(bezierMatch[2]);
    const x2 = Number(bezierMatch[3]);
    const y2 = Number(bezierMatch[4]);
    if (
      Number.isFinite(x1) &&
      Number.isFinite(y1) &&
      Number.isFinite(x2) &&
      Number.isFinite(y2)
    ) {
      return { kind: 'cubicBezier', x1, y1, x2, y2 };
    }
    return null;
  }
  const stepsMatch = s.match(
    /^steps\(\s*(\d+)(?:\s*,\s*(start|end|jump-start|jump-end))?\s*\)$/,
  );
  if (stepsMatch) {
    const count = Math.max(1, Number.parseInt(stepsMatch[1]!, 10));
    const pos = stepsMatch[2] ?? 'end';
    const jumpEnd = pos === 'end' || pos === 'jump-end';
    return { kind: 'steps', count, jumpEnd };
  }
  return null;
}

/** Splits a CSS value by top-level commas, preserving commas inside `(...)`. */
function splitTopLevelCommas(raw: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let start = 0;
  for (let i = 0; i < raw.length; i += 1) {
    const ch = raw[i];
    if (ch === '(') depth += 1;
    else if (ch === ')') depth = Math.max(0, depth - 1);
    else if (ch === ',' && depth === 0) {
      const slice = raw.slice(start, i).trim();
      if (slice) parts.push(slice);
      start = i + 1;
    }
  }
  const tail = raw.slice(start).trim();
  if (tail) parts.push(tail);
  return parts;
}

/** Splits a CSS shorthand item by top-level whitespace, preserving spaces inside `(...)`. */
function splitTopLevelTokens(raw: string): string[] {
  const tokens: string[] = [];
  let depth = 0;
  let start = -1;
  for (let i = 0; i < raw.length; i += 1) {
    const ch = raw[i]!;
    if (ch === '(') depth += 1;
    else if (ch === ')') depth = Math.max(0, depth - 1);
    if (depth === 0 && /\s/.test(ch)) {
      if (start !== -1) {
        tokens.push(raw.slice(start, i));
        start = -1;
      }
    } else if (start === -1) {
      start = i;
    }
  }
  if (start !== -1) tokens.push(raw.slice(start));
  return tokens;
}

const DEFAULT_TRANSITION_DURATION_MS = 150;

/**
 * Build-time Tailwind transition class parser.
 * Supports `transition`, `transition-all`, `transition-opacity`, `transition-transform`,
 * `transition-colors`, `transition-none`, `duration-*`, `delay-*`, and `ease-*`.
 */
export function compileTransitionClasses(
  classNames: string,
): CompiledTransitionSpec[] {
  const tokens = classNames.trim().split(/\s+/).filter(Boolean);
  let properties: string[] | null = null;
  let disabled = false;
  let durationMs = DEFAULT_TRANSITION_DURATION_MS;
  let delayMs = 0;
  let curve: TransitionTimingCurve = 'easeInOut';

  for (const token of tokens) {
    if (token === 'transition-none') {
      disabled = true;
      continue;
    }
    if (token === 'transition' || token === 'transition-all') {
      properties = ['all'];
      disabled = false;
      continue;
    }
    if (token === 'transition-opacity') {
      properties = ['opacity'];
      disabled = false;
      continue;
    }
    if (token === 'transition-transform') {
      properties = ['transform'];
      disabled = false;
      continue;
    }
    if (token === 'transition-colors') {
      properties = ['background-color', 'color', 'border-color'];
      disabled = false;
      continue;
    }
    if (token.startsWith('duration-')) {
      const raw = token.slice('duration-'.length);
      const unwrapped =
        raw.startsWith('[') && raw.endsWith(']') ? raw.slice(1, -1) : raw;
      const parsed = parseCssTimeMs(unwrapped);
      if (parsed !== null) durationMs = parsed;
      continue;
    }
    if (token.startsWith('delay-')) {
      const raw = token.slice('delay-'.length);
      const unwrapped =
        raw.startsWith('[') && raw.endsWith(']') ? raw.slice(1, -1) : raw;
      const parsed = parseCssTimeMs(unwrapped);
      if (parsed !== null) delayMs = parsed;
      continue;
    }
    if (token === 'ease-linear') {
      curve = 'linear';
      continue;
    }
    if (token === 'ease-in') {
      curve = 'easeIn';
      continue;
    }
    if (token === 'ease-out') {
      curve = 'easeOut';
      continue;
    }
    if (token === 'ease-in-out') {
      curve = 'easeInOut';
      continue;
    }
    if (token.startsWith('ease-[') && token.endsWith(']')) {
      const parsed = parseCssTimingFunction(token.slice(6, -1).replace(/_/g, ' '));
      if (parsed !== null) curve = parsed;
    }
  }

  if (disabled || properties === null) {
    return [];
  }
  return [{ properties, durationMs, delayMs, curve }];
}

function parseCssTransitionBlock(body: string): CompiledTransitionSpec[] {
  const specs: CompiledTransitionSpec[] = [];
  let propList: string[] | null = null;
  let durationList: number[] | null = null;
  let delayList: number[] | null = null;
  let curveList: TransitionTimingCurve[] | null = null;

  for (const decl of body.split(';')) {
    const colon = decl.indexOf(':');
    if (colon === -1) continue;
    const prop = decl.slice(0, colon).trim().toLowerCase();
    const val = decl.slice(colon + 1).trim();
    if (!val) continue;

    if (prop === 'transition') {
      for (const item of splitTopLevelCommas(val)) {
        const tokens = splitTopLevelTokens(item);
        const times: number[] = [];
        let itemCurve: TransitionTimingCurve = 'ease';
        let itemProp = 'all';
        let isNone = false;

        for (const tok of tokens) {
          const lower = tok.toLowerCase();
          if (lower === 'none') {
            isNone = true;
            break;
          }
          const time = parseCssTimeMs(lower);
          if (time !== null && (lower.endsWith('ms') || lower.endsWith('s'))) {
            times.push(time);
            continue;
          }
          const parsedCurve = parseCssTimingFunction(lower);
          if (parsedCurve !== null) {
            itemCurve = parsedCurve;
            continue;
          }
          itemProp = lower;
        }
        if (!isNone) {
          specs.push({
            properties: [itemProp],
            durationMs: times[0] ?? 0,
            delayMs: times[1] ?? 0,
            curve: itemCurve,
          });
        }
      }
      continue;
    }

    if (prop === 'transition-property') {
      propList = splitTopLevelCommas(val).map((p) => p.toLowerCase());
      continue;
    }
    if (prop === 'transition-duration') {
      durationList = splitTopLevelCommas(val)
        .map((t) => parseCssTimeMs(t))
        .filter((t): t is number => t !== null);
      continue;
    }
    if (prop === 'transition-delay') {
      delayList = splitTopLevelCommas(val)
        .map((t) => parseCssTimeMs(t))
        .filter((t): t is number => t !== null);
      continue;
    }
    if (prop === 'transition-timing-function') {
      curveList = splitTopLevelCommas(val)
        .map((c) => parseCssTimingFunction(c))
        .filter((c): c is TransitionTimingCurve => c !== null);
    }
  }

  if (propList !== null) {
    const filteredProps = propList.filter((p) => p !== 'none');
    if (filteredProps.length > 0) {
      for (let i = 0; i < filteredProps.length; i += 1) {
        const property = filteredProps[i]!;
        specs.push({
          properties: [property],
          durationMs:
            durationList && durationList.length > 0
              ? durationList[i % durationList.length]!
              : 0,
          delayMs:
            delayList && delayList.length > 0
              ? delayList[i % delayList.length]!
              : 0,
          curve:
            curveList && curveList.length > 0
              ? curveList[i % curveList.length]!
              : 'ease',
        });
      }
    }
  } else if (durationList !== null || delayList !== null || curveList !== null) {
    specs.push({
      properties: ['all'],
      durationMs: durationList?.[0] ?? 0,
      delayMs: delayList?.[0] ?? 0,
      curve: curveList?.[0] ?? 'ease',
    });
  }

  return specs;
}

/**
 * Build-time CSS transition metadata extractor.
 * Parses `transition*` declarations from CSS rules with zero runtime parsing.
 */
export function compileCssTransitionMetadata(
  css: string,
): Record<string, CompiledTransitionSpec[]> {
  const result: Record<string, CompiledTransitionSpec[]> = {};
  const clean = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const ruleRe = /([^{}]+)\{([^{}]*)\}/g;
  for (const match of clean.matchAll(ruleRe)) {
    const selectorList = match[1]?.trim();
    const body = match[2] ?? '';
    if (!selectorList) continue;
    const specs = parseCssTransitionBlock(body);
    if (specs.length === 0) continue;
    for (const sel of selectorList.split(',')) {
      const trimmed = sel.trim();
      if (trimmed) {
        result[trimmed] = specs;
      }
    }
  }
  return result;
}
