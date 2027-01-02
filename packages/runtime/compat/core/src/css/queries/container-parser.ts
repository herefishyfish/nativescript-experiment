/**
 * CSS `@container` query types, shorthand parser, and condition AST/evaluator parser.
 */

import {
  COMPARE_OPS,
  FLIPPED_OPS,
  RANGE_SPLIT_RE,
  closingParen,
  parseAspectRatio,
  parseLengthPx,
} from './units.js';

export type ContainerType = 'normal' | 'inline-size' | 'size';

export type ContainerFeature =
  | 'width'
  | 'height'
  | 'inline-size'
  | 'block-size'
  | 'aspect-ratio'
  | 'orientation';

export interface ContainerMetrics {
  readonly width: number;
  readonly height: number;
  readonly inlineSize?: number | undefined;
  readonly blockSize?: number | undefined;
  readonly fontSize?: number | undefined;
}

export interface ResolvedContainerMetrics {
  readonly width: number;
  readonly height: number;
  readonly inlineSize: number;
  readonly blockSize: number;
  readonly fontSize: number;
}

export interface ContainerConfig {
  readonly type: ContainerType;
  readonly names: readonly string[];
}

export interface ParsedContainerQuery {
  readonly raw: string;
  readonly name: string | null;
  readonly features: ReadonlySet<ContainerFeature>;
  evaluate(metrics: ResolvedContainerMetrics): boolean | undefined;
}

type ContainerTest = (metrics: ResolvedContainerMetrics) => boolean | undefined;

const CONTAINER_FEATURE_RE = /^(width|height|inline-size|block-size|aspect-ratio|orientation)$/;
export const CONTAINER_BLOCK_FEATURES: ReadonlySet<ContainerFeature> = new Set<ContainerFeature>([
  'height',
  'block-size',
  'aspect-ratio',
  'orientation',
]);
const NESTED_CONDITION_RE = /^\s*(\(|not\b|(?!calc|min|max|clamp)[\w-]+\()/i;

function measureContainerFeature(
  feature: ContainerFeature,
  m: ResolvedContainerMetrics,
): number {
  switch (feature) {
    case 'width':
      return m.width;
    case 'height':
      return m.height;
    case 'inline-size':
      return m.inlineSize;
    case 'block-size':
      return m.blockSize;
    case 'aspect-ratio':
      return m.height > 0 ? m.width / m.height : 0;
    default:
      return 0;
  }
}

function makeContainerComparison(
  feature: ContainerFeature,
  op: string,
  valText: string,
): ContainerTest {
  const cmp = COMPARE_OPS[op];
  if (!cmp) return () => undefined;
  return (metrics) => {
    const target =
      feature === 'aspect-ratio'
        ? parseAspectRatio(valText)
        : parseLengthPx(valText, metrics.fontSize);
    if (target === null) return undefined;
    return cmp(measureContainerFeature(feature, metrics), target);
  };
}

function combineAnd(tests: ContainerTest[]): ContainerTest {
  return (metrics) => {
    let result: boolean | undefined = true;
    for (const test of tests) {
      const next = test(metrics);
      if (next === false) return false;
      if (next === undefined) result = undefined;
    }
    return result;
  };
}

function combineOr(tests: ContainerTest[]): ContainerTest {
  return (metrics) => {
    let result: boolean | undefined = false;
    for (const test of tests) {
      const next = test(metrics);
      if (next === true) return true;
      if (next === undefined) result = undefined;
    }
    return result;
  };
}

function parseContainerFeatureTest(
  text: string,
  features: Set<ContainerFeature>,
): ContainerTest | null {
  const use = (name: string): ContainerFeature | null => {
    const f = name.trim().toLowerCase();
    if (!CONTAINER_FEATURE_RE.test(f)) return null;
    features.add(f as ContainerFeature);
    return f as ContainerFeature;
  };

  const colon = text.indexOf(':');
  if (colon > 0) {
    const value = text.slice(colon + 1).trim();
    const m = /^\s*(min-|max-)?(.*)$/i.exec(text.slice(0, colon));
    const limit = m?.[1]?.toLowerCase();
    const feature = use(m?.[2] ?? '');
    if (!feature) return null;
    if (feature === 'orientation') {
      const expected = value.toLowerCase();
      return (size) => (size.width > size.height ? 'landscape' : 'portrait') === expected;
    }
    const op = limit === 'min-' ? '>=' : limit === 'max-' ? '<=' : '=';
    return makeContainerComparison(feature, op, value);
  }

  const parts = text
    .split(RANGE_SPLIT_RE)
    .map((p) => p.trim())
    .filter(Boolean);

  if (parts.length === 1) {
    const feature = use(parts[0]!);
    if (!feature) return null;
    return feature === 'orientation'
      ? () => true
      : (size) => measureContainerFeature(feature, size) !== 0;
  }

  if (parts.length === 3) {
    const [left, op, right] = parts as [string, string, string];
    const fLeft = use(left);
    if (fLeft) return makeContainerComparison(fLeft, op, right);
    const fRight = use(right);
    if (fRight) return makeContainerComparison(fRight, FLIPPED_OPS[op] ?? op, left);
    return null;
  }

  if (parts.length === 5) {
    const [v1, op1, featName, op2, v2] = parts as [string, string, string, string, string];
    const feature = use(featName);
    if (!feature) return null;
    return combineAnd([
      makeContainerComparison(feature, FLIPPED_OPS[op1] ?? op1, v1),
      makeContainerComparison(feature, op2, v2),
    ]);
  }

  return null;
}

const UNKNOWN_CONTAINER_TEST: ContainerTest = () => undefined;

function parseContainerCondition(
  text: string,
  features: Set<ContainerFeature>,
): ContainerTest | null {
  let rest = text.trim();
  const negated = /^not(?=[\s(])/i.test(rest);
  if (negated) rest = rest.slice(3).trim();

  const tests: ContainerTest[] = [];
  let joiner: string | null = null;

  while (rest) {
    const open = rest.indexOf('(');
    const close = open < 0 ? -1 : closingParen(rest, open);
    if (close < 0) return null;
    const inside = rest.slice(open + 1, close);
    const test =
      open > 0
        ? UNKNOWN_CONTAINER_TEST
        : NESTED_CONDITION_RE.test(inside)
          ? parseContainerCondition(inside, features)
          : (parseContainerFeatureTest(inside, features) ?? UNKNOWN_CONTAINER_TEST);
    if (!test) return null;
    tests.push(test);
    rest = rest.slice(close + 1).trim();
    if (!rest) break;
    const next = /^(and|or)(?=[\s(])/i.exec(rest)?.[1]?.toLowerCase();
    if (!next || negated || (joiner && joiner !== next)) return null;
    joiner = next;
    rest = rest.slice(next.length).trim();
    if (!rest) return null;
  }

  if (tests.length === 0) return null;
  if (negated) {
    return (metrics) => {
      const r = tests[0]!(metrics);
      return r === undefined ? undefined : !r;
    };
  }
  return joiner === 'or' ? combineOr(tests) : combineAnd(tests);
}

const parsedContainerQueryCache = new Map<string, ParsedContainerQuery | null>();

/** Parse an `@container` query prelude (e.g. `card (min-width: 400px)` or `(width >= 300px)`). */
export function parseContainerQuery(text: string): ParsedContainerQuery | null {
  const key = text.trim();
  if (!key) return null;
  if (parsedContainerQueryCache.has(key)) {
    return parsedContainerQueryCache.get(key) ?? null;
  }

  const nameMatch = /^\s*(?!not[\s(]|not$)([\w-]+)(?![\w-]*\()/i.exec(key);
  const name = nameMatch?.[1] ?? null;
  const features = new Set<ContainerFeature>();
  const condition = name ? key.slice(key.indexOf(name) + name.length).trim() : key;

  let result: ParsedContainerQuery | null = null;
  if (name && !condition) {
    result = { raw: key, name, features, evaluate: () => true };
  } else {
    const test = parseContainerCondition(condition, features);
    if (test) {
      result = { raw: key, name, features, evaluate: test };
    }
  }

  if (parsedContainerQueryCache.size >= 512) {
    parsedContainerQueryCache.clear();
  }
  parsedContainerQueryCache.set(key, result);
  return result;
}

/** Parse CSS `container` shorthand (`<name> / <type>` or `<name>`). */
export function parseContainerShorthand(value: string): {
  names: string[];
  type: ContainerType;
} {
  const slashIdx = value.indexOf('/');
  const rawNames = (slashIdx === -1 ? value : value.slice(0, slashIdx)).trim();
  const rawType = (slashIdx === -1 ? 'normal' : value.slice(slashIdx + 1)).trim().toLowerCase();
  const type: ContainerType =
    rawType === 'size' || rawType === 'inline-size' ? rawType : 'normal';
  const names =
    !rawNames || rawNames.toLowerCase() === 'none'
      ? []
      : rawNames.split(/\s+/).filter((n) => n && n.toLowerCase() !== 'none');
  return { names, type };
}
