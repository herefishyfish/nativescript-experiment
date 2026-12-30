import { afterEach, describe, expect, it } from 'vitest';
import {
  evaluateColorMix,
  formatCssHex,
  formatCssRgba,
  interpolateCssColor,
  mixCssColors,
  parseCssColor,
  parseCssColorToArgb,
  resolveCssColors,
} from '../src/css/css-colors.js';
import {
  cssMathText,
  evaluateCssMath,
  evaluateCssMathMixed,
  evaluateCssValue,
  resolveCssVarExpression,
  substituteCssMath,
} from '../src/css/css-math.js';
import {
  cancelMasonKeyframeAnimations,
  clearRegisteredKeyframes,
  getActiveMasonKeyframeAnimationCount,
  parseAnimationDeclarations,
  parseAnimationShorthand,
  parseKeyframesRule,
  registerKeyframes,
  sampleKeyframesAt,
  setMasonKeyframeClock,
  startMasonKeyframeAnimation,
  stepMasonKeyframeAnimations,
} from '../src/css/css-keyframes.js';
import {
  evaluateMediaQuery,
  getCssMediaContext,
  matchesContainerQuery,
  onCssMediaContextChange,
  parseContainerQuery,
  setContainerConfig,
  setCssMediaContext,
  updateContainerMetrics,
} from '../src/css/media-container-queries.js';
import {
  applyGeneratedContent,
  clearGeneratedContent,
  getGeneratedContent,
  parseCssContentValue,
} from '../src/css/generated-content.js';
import {
  CssScope,
  addPseudoClass,
  applyCss,
  clearTaggedAdditionalCSS,
  deletePseudoClass,
  resetCssValues,
} from '../src/css/css-tree.js';
import {
  calculateSpecificity,
  matchesPseudoElementSelector,
  matchesSelector,
  parseSelector,
} from '../src/css/selector.js';
import { CompatColor } from '../src/css/style.js';
import { StackLayout } from '../src/layouts/index.js';
import { View } from '../src/view.js';
import { Button, Label } from '../src/widgets.js';

afterEach(() => {
  cancelMasonKeyframeAnimations();
  clearRegisteredKeyframes();
  setMasonKeyframeClock(null);
  setCssMediaContext(null);
  clearTaggedAdditionalCSS();
});

/* ============================================================================
 * 1. CSS Color 4 & `color-mix()` (`css-colors.ts`)
 * ============================================================================ */

describe('CSS Color 4 & color-mix()', () => {
  it('parses hex3/4/6/8, named colors, space-separated rgb/hsl, hwb, oklab, and oklch', () => {
    expect(parseCssColor('#f0a')).toMatchObject({ r: 255, g: 0, b: 170, a: 1 });
    expect(parseCssColor('#0f08')).toMatchObject({ r: 0, g: 255, b: 0, aByte: 0x88 });
    expect(parseCssColor('#11223344')).toMatchObject({ r: 0x11, g: 0x22, b: 0x33, aByte: 0x44 });
    expect(parseCssColor('rebeccapurple')).toMatchObject({
      r: 0x66,
      g: 0x33,
      b: 0x99,
      a: 1,
      argb: 0xff663399,
    });

    // CSS Color 4 space-separated rgb() & hsl() with `/ alpha`
    expect(parseCssColor('rgb(255 128 0 / 50%)')).toMatchObject({
      r: 255,
      g: 128,
      b: 0,
      aByte: 128,
    });
    expect(parseCssColor('rgb(100% 0% 50% / 0.25)')).toMatchObject({
      r: 255,
      g: 0,
      b: 128,
      aByte: 64,
    });
    expect(parseCssColor('hsl(120deg 100% 50% / 0.5)')).toMatchObject({
      r: 0,
      g: 255,
      b: 0,
      aByte: 128,
    });
    expect(parseCssColor('hsl(0.5turn 100% 50%)')).toMatchObject({ r: 0, g: 255, b: 255, a: 1 });

    // hwb()
    expect(parseCssColor('hwb(0 0% 0%)')).toMatchObject({ r: 255, g: 0, b: 0, a: 1 });
    expect(parseCssColor('hwb(120 50% 50%)')).toMatchObject({ r: 128, g: 128, b: 128, a: 1 });

    // oklab() & oklch()
    const oklabWhite = parseCssColor('oklab(100% 0 0)');
    expect(oklabWhite).toMatchObject({ r: 255, g: 255, b: 255, a: 1 });
    const oklabBlack = parseCssColor('oklab(0 0 0 / 50%)');
    expect(oklabBlack).toMatchObject({ r: 0, g: 0, b: 0, aByte: 128 });
    const oklchRed = parseCssColor('oklch(62.8% 0.2577 29.23deg)');
    expect(oklchRed).not.toBeNull();
    expect(oklchRed!.r).toBeGreaterThan(245);
    expect(oklchRed!.g).toBeLessThan(15);
    expect(oklchRed!.b).toBeLessThan(15);

    expect(parseCssColorToArgb('#00ff88')).toBe(0xff00ff88);
    expect(formatCssHex({ r: 16, g: 32, b: 48, a: 1 })).toBe('#102030');
    expect(formatCssRgba({ r: 16, g: 32, b: 48, a: 0.5 })).toBe('rgba(16, 32, 48, 0.5)');
  });

  it('evaluates color-mix() in srgb, oklch, hsl, oklab with normalization, nested mixes, and alpha', () => {
    // 50/50 srgb red + blue -> purple
    const srgbMix = evaluateColorMix('color-mix(in srgb, #ff0000, #0000ff)');
    expect(srgbMix).toMatchObject({ r: 128, g: 0, b: 128, a: 1 });

    // Sum < 100% scales alpha (25% + 25% -> 50% mix, 50% alpha multiplier)
    const scaledAlpha = evaluateColorMix('color-mix(in srgb, red 25%, blue 25%)');
    expect(scaledAlpha).toMatchObject({ r: 128, g: 0, b: 128, aByte: 128 });

    // Sum > 100% normalizes weights (60% + 60% -> 50/50 opaque)
    const normalized = evaluateColorMix('color-mix(in srgb, #ff0000 60%, #0000ff 60%)');
    expect(normalized).toMatchObject({ r: 128, g: 0, b: 128, aByte: 255 });

    // oklch color-mix produces perceptually distinct vibrant midpoint compared to srgb
    const oklchMix = evaluateColorMix('color-mix(in oklch, #ff0000, #0000ff)');
    expect(oklchMix).not.toBeNull();
    expect(oklchMix!.r).toBeGreaterThan(150);
    expect(oklchMix!.b).toBeGreaterThan(120);
    expect(oklchMix!.argb).not.toBe(srgbMix!.argb);

    // oklch longer hue takes the green/cyan arc around the color wheel
    const oklchLonger = evaluateColorMix('color-mix(in oklch longer hue, #ff0000, #0000ff)');
    expect(oklchLonger).not.toBeNull();
    expect(oklchLonger!.g).toBeGreaterThan(120);

    // Nested color-mix()
    const nested = evaluateColorMix(
      'color-mix(in srgb, color-mix(in srgb, red, yellow), blue 20%)',
    );
    expect(nested).not.toBeNull();
    expect(nested!.r).toBeGreaterThan(180);
    expect(nested!.g).toBeGreaterThan(80);
    expect(nested!.b).toBeGreaterThan(40);

    // Programmatic mixCssColors & interpolateCssColor
    const prog = mixCssColors('#000000', '#ffffff', 0.5, 'srgb');
    expect(prog).toMatchObject({ r: 128, g: 128, b: 128, a: 1 });
    expect(interpolateCssColor('#ff0000', '#0000ff', 0.5, 'srgb')).toBe('#800080');
    expect(interpolateCssColor('#ff0000', '#0000ff', 0.5, 'oklch')).not.toBeNull();

    // resolveCssColors inside compound CSS declarations
    const resolved = resolveCssColors(
      '1px solid color-mix(in srgb, #ff0000 50%, #0000ff 50%)',
    );
    expect(resolved).toBe('1px solid rgb(128, 0, 128)');

    // CompatColor shares the same CSS Color 4/5 engine
    expect(new CompatColor('color-mix(in oklch, red 50%, blue 50%)').argb).toBe(oklchMix!.argb);
  });
});

/* ============================================================================
 * 2. CSS Math (`calc()`, `min()`, `max()`, `clamp()`) & `var(--x, fallback)`
 * ============================================================================ */

describe('CSS Math & Recursive var(--x, fallback)', () => {
  it('evaluates calc(), min(), max(), and clamp() across units and nested expressions', () => {
    const unitCtx = {
      fontSize: 20,
      rootFontSize: 16,
      viewportWidth: 1000,
      viewportHeight: 800,
    };

    expect(evaluateCssMath('calc(10px + 2rem * 2)', unitCtx)).toEqual({
      kind: 'length',
      px: 74,
    });
    expect(evaluateCssMath('calc(10vw + 5vh - 2em)', unitCtx)).toEqual({
      kind: 'length',
      px: 100, // 100 + 40 - 40
    });
    expect(evaluateCssMath('calc(10vmin + 5vmax)', unitCtx)).toEqual({
      kind: 'length',
      px: 130, // 80 + 50
    });
    expect(evaluateCssMath('calc(24dp + 6px)', unitCtx)).toEqual({
      kind: 'length',
      px: 30,
    });
    expect(evaluateCssMath('min(100px, 5rem, 20vw)', unitCtx)).toEqual({
      kind: 'length',
      px: 80,
    });
    expect(evaluateCssMath('max(10px, 2em, 3vw)', unitCtx)).toEqual({
      kind: 'length',
      px: 40,
    });
    expect(evaluateCssMath('clamp(16px, 5vw, 40px)', unitCtx)).toEqual({
      kind: 'length',
      px: 40,
    });
    expect(evaluateCssMath('clamp(16px, 2vw, 40px)', unitCtx)).toEqual({
      kind: 'length',
      px: 20,
    });
    expect(evaluateCssMath('clamp(16px, 1vw, 40px)', unitCtx)).toEqual({
      kind: 'length',
      px: 16,
    });

    // Nested math functions
    const nested = evaluateCssMath('calc(min(100px, 2rem) + max(10px, 1em))', unitCtx);
    expect(nested).toEqual({ kind: 'length', px: 52 }); // 32 + 20
    expect(cssMathText(nested!)).toBe('52px');

    // Mixed px + % preserved in evaluateCssMathMixed and deferred for min(100%, 400px)
    expect(evaluateCssMathMixed('calc(50% - 12px)', unitCtx)).toEqual({
      kind: 'mixed',
      px: -12,
      percent: 50,
    });
    expect(evaluateCssMathMixed('min(100%, 400px)', unitCtx)).toEqual({
      kind: 'deferred',
    });

    // substituteCssMath leaves url() and deferred mixed comparisons untouched
    expect(
      substituteCssMath('0 calc(1rem + 4px) min(8px, 2em) url(calc(1+1).png)', unitCtx),
    ).toBe('0 20px 8px url(calc(1+1).png)');
  });

  it('resolves recursive var(--x, fallback) chains with cycle protection', () => {
    const vars: Record<string, string> = {
      '--base': '12px',
      '--doubled': 'calc(var(--base) * 2)',
      '--alias': 'var(--missing, var(--base))',
      '--cyc-a': 'var(--cyc-b)',
      '--cyc-b': 'var(--cyc-a)',
      '--self': 'var(--self)',
      '--gap': '8px',
    };
    const lookup = (name: string) => vars[name] ?? null;

    expect(resolveCssVarExpression('var(--alias)', lookup)).toBe('12px');
    expect(resolveCssVarExpression('var(--nope, var(--still-nope, 42px))', lookup)).toBe('42px');
    // Commas inside function fallback preserved
    expect(resolveCssVarExpression('var(--accent, rgb(10, 20, 30))', lookup)).toBe(
      'rgb(10, 20, 30)',
    );
    // Repeated non-cyclic variable usage works
    expect(resolveCssVarExpression('var(--gap) var(--gap)', lookup)).toBe('8px 8px');
    // Direct and indirect cycles return null without hanging
    expect(resolveCssVarExpression('var(--cyc-a)', lookup)).toBeNull();
    expect(resolveCssVarExpression('var(--self)', lookup)).toBeNull();
    // Cyclic variable with caller-level fallback falls back cleanly
    expect(resolveCssVarExpression('var(--cyc-a, 18px)', lookup)).toBe('18px');

    // Combined var() + math evaluation
    expect(evaluateCssValue('var(--doubled)', lookup)).toBe('24px');
    expect(evaluateCssValue('clamp(8px, var(--doubled), 20px)', lookup)).toBe('20px');
  });

  it('integrates var(--x, fallback) and min()/max()/clamp() directly in CssScope', () => {
    const root = new StackLayout();
    const lbl = new Label();
    lbl.className = 'sized';
    root.addChild(lbl);

    applyCss(
      root,
      `
      :root {
        --base-size: 10px;
        --loop-a: var(--loop-b);
        --loop-b: var(--loop-a);
      }
      .sized {
        font-size: clamp(12px, calc(var(--base-size) * 2), 18px);
        opacity: var(--loop-a, 0.75);
      }
      `,
    );

    expect(lbl.fontSize).toBe(18);
    expect(lbl.opacity).toBeCloseTo(0.75, 4);
  });
});

/* ============================================================================
 * 3. `@keyframes` Animations (`css-keyframes.ts`)
 * ============================================================================ */

describe('CSS @keyframes Animations', () => {
  it('parses @keyframes blocks and animation shorthand / longhands', () => {
    const parsed = parseKeyframesRule(`
      @keyframes pulseMove {
        from { opacity: 0; translate-x: 0px; animation-timing-function: linear; }
        50% { opacity: 1; translate-x: 50px; }
        to { opacity: 0.2; translate-x: 100px; }
      }
    `);
    expect(parsed).toHaveLength(1);
    expect(parsed[0]!.name).toBe('pulseMove');
    expect(parsed[0]!.stops.map((s) => s.offset)).toEqual([0, 0.5, 1]);
    expect(parsed[0]!.stops[0]!.easingName).toBe('linear');

    const shorthand = parseAnimationShorthand(
      'pulseMove 400ms linear 100ms 3 alternate-reverse both paused',
    );
    expect(shorthand).toHaveLength(1);
    expect(shorthand[0]).toMatchObject({
      name: 'pulseMove',
      durationMs: 400,
      delayMs: 100,
      easingName: 'linear',
      iterationCount: 3,
      direction: 'alternate-reverse',
      fillMode: 'both',
      playState: 'paused',
    });

    const longhand = parseAnimationDeclarations({
      'animation-name': 'fadeIn, spin',
      'animation-duration': '200ms, 1s',
      'animation-iteration-count': '1, infinite',
      'animation-direction': 'normal, reverse',
      'animation-fill-mode': 'forwards',
    });
    expect(longhand).toHaveLength(2);
    expect(longhand[0]).toMatchObject({
      name: 'fadeIn',
      durationMs: 200,
      iterationCount: 1,
      direction: 'normal',
      fillMode: 'forwards',
    });
    expect(longhand[1]).toMatchObject({
      name: 'spin',
      durationMs: 1000,
      iterationCount: Number.POSITIVE_INFINITY,
      direction: 'reverse',
      fillMode: 'forwards',
    });

    // Direct sampling check (includes color interpolation)
    const colorKf = parseKeyframesRule(`
      @keyframes tint {
        from { background-color: #ff0000; opacity: 0; }
        to { background-color: #0000ff; opacity: 1; }
      }
    `)[0]!;
    const mid = sampleKeyframesAt(colorKf, 0.5, (t) => t);
    expect(mid['background-color']).toBe('#800080');
    expect(mid['opacity']).toBeCloseTo(0.5, 4);
  });

  it('steps forward, reverse, alternate, infinite, fill-mode, and pause/resume deterministically', () => {
    registerKeyframes(`
      @keyframes slideFade {
        from { opacity: 0; translate-x: 0; background-color: #ff0000; }
        50% { opacity: 1; translate-x: 100; }
        to { opacity: 0.5; translate-x: 200; background-color: #0000ff; }
      }
    `);

    // 1. Forward with delay + backwards/both fill-mode
    const vFwd = new View();
    vFwd.opacity = 0.9;
    const fwdSpec = parseAnimationShorthand('slideFade 200ms linear 50ms 1 normal both')[0]!;
    startMasonKeyframeAnimation(vFwd, fwdSpec, undefined, 0);
    // During delay (t=0, t=25) backwards fill holds 0% stop
    expect(vFwd.opacity).toBeCloseTo(0, 4);
    stepMasonKeyframeAnimations(25);
    expect(vFwd.opacity).toBeCloseTo(0, 4);
    // At t=150 -> elapsed=100 (50% of 200ms)
    stepMasonKeyframeAnimations(150);
    expect(vFwd.opacity).toBeCloseTo(1, 4);
    expect(vFwd.translateX).toBeCloseTo(100, 3);
    expect(vFwd.style.backgroundColor?.hex).toBe('#800080');
    // At t=300 -> finished; forwards fill retains 100% stop
    stepMasonKeyframeAnimations(300);
    expect(vFwd.opacity).toBeCloseTo(0.5, 4);
    expect(vFwd.translateX).toBeCloseTo(200, 3);
    expect(getActiveMasonKeyframeAnimationCount(vFwd)).toBe(0);

    // 2. Reverse with fill-mode: none (restores base value on finish)
    const vRev = new View();
    vRev.opacity = 0.77;
    vRev.translateX = 12;
    const revSpec = parseAnimationShorthand('slideFade 200ms linear 1 reverse none')[0]!;
    startMasonKeyframeAnimation(vRev, revSpec, undefined, 0);
    expect(vRev.translateX).toBeCloseTo(200, 3);
    stepMasonKeyframeAnimations(50); // raw=0.25 -> reversed=0.75 -> translateX=150
    expect(vRev.translateX).toBeCloseTo(150, 3);
    stepMasonKeyframeAnimations(250); // finished, fill-mode none restores base
    expect(vRev.opacity).toBeCloseTo(0.77, 4);
    expect(vRev.translateX).toBeCloseTo(12, 3);

    // 3. Alternate across 2 iterations with forwards fill-mode
    const vAlt = new View();
    const altSpec = parseAnimationShorthand('slideFade 200ms linear 2 alternate forwards')[0]!;
    startMasonKeyframeAnimation(vAlt, altSpec, undefined, 0);
    stepMasonKeyframeAnimations(100); // iter 0, raw=0.5 -> progress=0.5
    expect(vAlt.translateX).toBeCloseTo(100, 3);
    stepMasonKeyframeAnimations(250); // iter 1 (reversed), raw=0.25 -> progress=0.75
    expect(vAlt.translateX).toBeCloseTo(150, 3);
    stepMasonKeyframeAnimations(400); // done iter 1 -> ends at 0% (translateX=0)
    expect(vAlt.translateX).toBeCloseTo(0, 3);

    // 4. Infinite animation with pause / resume & animationiteration events
    const vInf = new View();
    let iterEvents = 0;
    vInf.on('animationiteration', () => {
      iterEvents++;
    });
    const infSpec = parseAnimationShorthand('slideFade 100ms linear infinite alternate')[0]!;
    const run = startMasonKeyframeAnimation(vInf, infSpec, undefined, 0)!;
    stepMasonKeyframeAnimations(50); // iter 0, t=0.5 -> 100
    expect(vInf.translateX).toBeCloseTo(100, 3);
    stepMasonKeyframeAnimations(125); // iter 1 (reversed), raw=0.25 -> progress=0.75 -> 150
    expect(iterEvents).toBe(1);
    expect(vInf.translateX).toBeCloseTo(150, 3);
    run.pause(125);
    stepMasonKeyframeAnimations(500); // frozen while paused
    expect(vInf.translateX).toBeCloseTo(150, 3);
    run.resume(500);
    stepMasonKeyframeAnimations(625); // +125ms active => elapsed=250ms => iter 2, raw=0.5 -> 100
    expect(iterEvents).toBe(2);
    expect(vInf.translateX).toBeCloseTo(100, 3);
    expect(getActiveMasonKeyframeAnimationCount(vInf)).toBe(1);
  });
});

/* ============================================================================
 * 4. `@media` & `@container` Queries (`media-container-queries.ts`)
 * ============================================================================ */

describe('@media and @container Queries', () => {
  it('evaluates @media dark mode, width breakpoints, reduced-motion, not/and/or, and reactive updates', () => {
    const notifications: Array<{ width: number; prefersColorScheme: string }> = [];
    const unsubscribe = onCssMediaContextChange((ctx) => {
      notifications.push({ width: ctx.width, prefersColorScheme: ctx.prefersColorScheme });
    });

    setCssMediaContext({
      width: 375,
      height: 812,
      prefersColorScheme: 'light',
      prefersReducedMotion: 'no-preference',
    });

    expect(getCssMediaContext().orientation).toBe('portrait');
    expect(evaluateMediaQuery('(max-width: 600px)')).toBe(true);
    expect(evaluateMediaQuery('(min-width: 600px)')).toBe(false);
    expect(evaluateMediaQuery('(width < 400px) and (orientation: portrait)')).toBe(true);
    expect(evaluateMediaQuery('(prefers-color-scheme: dark)')).toBe(false);
    expect(evaluateMediaQuery('not (prefers-color-scheme: dark)')).toBe(true);
    expect(evaluateMediaQuery('(prefers-reduced-motion: reduce)')).toBe(false);
    expect(evaluateMediaQuery('(min-width: 1000px), (max-width: 400px)')).toBe(true);

    const root = new StackLayout();
    const card = new Label();
    card.className = 'card';
    root.addChild(card);

    const scope = new CssScope(`
      .card { font-size: 14; color: #111111; }
      @media (min-width: 768px) {
        .card { font-size: 20; }
      }
      @media (prefers-color-scheme: dark) {
        .card { color: #eeeeee; }
      }
      @media (prefers-reduced-motion: reduce) {
        .card { opacity: 0.85; }
      }
    `);

    scope.apply(root);
    expect(card.fontSize).toBe(14);
    expect(card.style.color?.hex).toBe('#111111');
    expect(card.opacity).toBe(1);

    // Switch to desktop dark mode + reduced motion
    setCssMediaContext({
      width: 1024,
      height: 768,
      prefersColorScheme: 'dark',
      prefersReducedMotion: 'reduce',
    });
    expect(getCssMediaContext().orientation).toBe('landscape');
    expect(notifications).toHaveLength(2);

    scope.apply(root);
    expect(card.fontSize).toBe(20);
    expect(card.style.color?.hex).toBe('#EEEEEE');
    expect(card.opacity).toBeCloseTo(0.85, 4);

    unsubscribe();
  });

  it('evaluates named & unnamed @container queries with inline-size/size and reactive updateContainerMetrics', () => {
    const parsed = parseContainerQuery('card (min-width: 400px) and (max-width: 800px)');
    expect(parsed?.name).toBe('card');

    const root = new StackLayout();
    const outer = new StackLayout();
    outer.className = 'sidebar';
    const cardBox = new StackLayout();
    cardBox.className = 'card-wrap';
    const title = new Label();
    title.className = 'title';
    cardBox.addChild(title);
    outer.addChild(cardBox);
    root.addChild(outer);

    const scope = new CssScope(`
      .sidebar {
        container: sidebar / size;
      }
      .card-wrap {
        container-type: inline-size;
        container-name: card;
      }
      .title {
        font-size: 12;
        color: #222222;
        opacity: 1;
      }
      @container (min-width: 300px) {
        .title { font-size: 16; }
      }
      @container card (min-width: 500px) {
        .title { font-size: 24; color: #00aa00; }
      }
      @container sidebar (min-height: 400px) {
        .title { opacity: 0.6; }
      }
      /* inline-size container must NOT answer height queries; sidebar (size) answers instead */
      @container card (min-height: 100px) {
        .title { color: #ff0000; }
      }
    `);

    scope.apply(root);

    // Before layout metrics exist, container queries do not match
    expect(title.fontSize).toBe(12);
    expect(title.style.color?.hex).toBe('#222222');

    // Update unnamed/named card container to 360x200 -> triggers reactive reapply!
    updateContainerMetrics(cardBox, { width: 360, height: 200 });
    expect(title.fontSize).toBe(16);
    expect(title.style.color?.hex).toBe('#222222'); // card is inline-size, so min-height ignored

    // Resize card container to 560x200 -> matches named `card (min-width: 500px)`
    updateContainerMetrics(cardBox, { width: 560, height: 200 });
    expect(title.fontSize).toBe(24);
    expect(title.style.color?.hex).toBe('#00AA00');

    // Resize outer `sidebar` (type: size) to 600x480 -> matches `sidebar (min-height: 400px)`
    updateContainerMetrics(outer, { width: 600, height: 480 });
    expect(title.opacity).toBeCloseTo(0.6, 4);

    // Direct API check
    const plain = new StackLayout();
    const child = new Label();
    plain.addChild(child);
    setContainerConfig(plain, { type: 'inline-size' });
    updateContainerMetrics(plain, { width: 420, height: 200 }, false);
    expect(matchesContainerQuery(child, '(width >= 400px)')).toBe(true);
    expect(matchesContainerQuery(child, '(width < 400px)')).toBe(false);
    expect(matchesContainerQuery(child, '(min-height: 100px)')).toBe(false);
  });
});

/* ============================================================================
 * 5. `::before` & `::after` Generated Content (`generated-content.ts`)
 * ============================================================================ */

describe('::before and ::after Generated Content', () => {
  it('parses CSS content values including strings, escapes, quotes, attr(), and none', () => {
    const el = { 'data-count': '7' };
    expect(parseCssContentValue('"Hello"')).toBe('Hello');
    // CSS Syntax Level 3 consumes a single space after a hex escape as its delimiter
    expect(parseCssContentValue("'\\2022 '")).toBe('\u2022');
    expect(parseCssContentValue("'\\2022  '")).toBe('\u2022 ');
    expect(parseCssContentValue('open-quote "Hi" close-quote')).toBe('\u201CHi\u201D');
    expect(parseCssContentValue('"[" attr(data-count) "]"', el)).toBe('[7]');
    expect(parseCssContentValue('""')).toBe('');
    expect(parseCssContentValue('none')).toBeNull();
    expect(parseCssContentValue('normal')).toBeNull();
  });

  it('applies ::before / ::after rules from CssScope without polluting the host view and clears on content: none', () => {
    const root = new StackLayout();
    const badge = new Label();
    badge.className = 'badge';
    (badge as unknown as Record<string, string>)['data-tag'] = 'NEW';
    root.addChild(badge);

    const scope = new CssScope(`
      .badge {
        color: #111111;
      }
      .badge::before {
        content: "* ";
        color: #ff0000;
        font-weight: bold;
      }
      .badge::after {
        content: " [" attr(data-tag) "]";
        color: #0000ff;
      }
      .badge.plain::before {
        content: none;
      }
    `);

    scope.apply(root);

    // Host element retains its own color (pseudo-element rules don't leak onto host!)
    expect(badge.style.color?.hex).toBe('#111111');

    const before = getGeneratedContent(badge, 'before');
    expect(before).not.toBeNull();
    expect(before!.text).toBe('* ');
    expect(before!.style['color']).toBe('#ff0000');
    expect(before!.style['font-weight']).toBe('bold');

    const after = getGeneratedContent(badge, '::after');
    expect(after).not.toBeNull();
    expect(after!.text).toBe(' [NEW]');
    expect(after!.style['color']).toBe('#0000ff');

    // Switching to `.plain` sets `content: none` on `::before`
    badge.className = 'badge plain';
    scope.apply(root);
    expect(getGeneratedContent(badge, 'before')).toBeNull();
    expect(getGeneratedContent(badge, 'after')?.text).toBe(' [NEW]');

    // Direct applyGeneratedContent & resetCssValues cleanup
    applyGeneratedContent(badge, 'before', { content: '"->"', color: 'green' });
    expect(getGeneratedContent(badge, 'before')?.text).toBe('->');
    resetCssValues(root);
    expect(getGeneratedContent(badge, 'before')).toBeNull();
    expect(getGeneratedContent(badge, 'after')).toBeNull();
    clearGeneratedContent(badge);
  });
});

/* ============================================================================
 * 6. Modern Selectors: `:is()`, `:where()`, `:not()`, `:focus-visible`, `::before`
 * ============================================================================ */

describe('Modern Selectors (:is, :where, :not, :focus-visible, ::before)', () => {
  it('enforces :where() zero specificity, :is() max specificity, :not() list, and ::before specificity', () => {
    expect(calculateSpecificity(':where(#hero, .primary, Button)')).toEqual([0, 0, 0]);
    expect(calculateSpecificity(':is(#hero, .primary)')).toEqual([1, 0, 0]);
    expect(calculateSpecificity('Button:not(.disabled, #blocked)')).toEqual([1, 0, 1]);
    expect(calculateSpecificity('.badge::before')).toEqual([0, 1, 1]);

    // Forgiving `:is()`/`:where()` keeps valid items; unforgiving `:not()` rejects invalid items
    expect(parseSelector(':is(.valid, >)')).not.toBeNull();
    expect(parseSelector(':where(> )')).not.toBeNull();
    expect(parseSelector(':not(.valid, >)')).toBeNull();

    const btn = new Button();
    btn.id = 'hero';
    btn.className = 'primary';

    expect(matchesSelector(btn, ':is(.secondary, #hero)')).toBe(true);
    expect(matchesSelector(btn, ':where(.primary, Label)')).toBe(true);
    expect(matchesSelector(btn, 'Button:not(.disabled, .hidden)')).toBe(true);
    expect(matchesSelector(btn, 'Button:not(.disabled, .primary)')).toBe(false);

    // Pseudo-element selectors do not match normal element queries, only pseudo-element matcher
    const beforeSel = parseSelector('.primary::before')!;
    expect(matchesSelector(btn, '.primary::before')).toBe(false);
    expect(matchesPseudoElementSelector(btn, beforeSel, 'before')).toBe(true);
    expect(matchesPseudoElementSelector(btn, beforeSel, 'after')).toBe(false);

    // Cascade proof: type selector `Button` [0,0,1] beats `:where(#hero)` [0,0,0]!
    const root = new StackLayout();
    root.addChild(btn);
    applyCss(
      root,
      `
      :where(#hero) { color: #ff0000; }
      Button { color: #00aa00; }
      `,
    );
    expect(btn.style.color?.hex).toBe('#00AA00');
  });

  it('matches :focus-visible distinctly from :focus and updates reactively in CssScope', () => {
    const root = new StackLayout();
    const btn = new Button();
    btn.className = 'action';
    root.addChild(btn);

    const scope = new CssScope(`
      .action { border-width: 1; color: #333333; }
      .action:focus { color: #0066cc; }
      .action:focus-visible { border-width: 3; color: #ff6600; }
    `);

    scope.apply(root);
    expect(btn.borderTopWidth).toBe(1);
    expect(btn.style.color?.hex).toBe('#333333');

    // Pointer focus (`:focus` only) must NOT trigger `:focus-visible`
    addPseudoClass(btn, 'focus', scope);
    expect(matchesSelector(btn, '.action:focus')).toBe(true);
    expect(matchesSelector(btn, '.action:focus-visible')).toBe(false);
    expect(btn.borderTopWidth).toBe(1);
    expect(btn.style.color?.hex).toBe('#0066CC');

    // Keyboard focus (`:focus-visible`) triggers `:focus-visible`
    addPseudoClass(btn, 'focus-visible', scope);
    expect(matchesSelector(btn, '.action:focus-visible')).toBe(true);
    expect(btn.borderTopWidth).toBe(3);
    expect(btn.style.color?.hex).toBe('#FF6600');

    // Removing `:focus-visible` reverts cleanly
    deletePseudoClass(btn, 'focus-visible', scope);
    expect(btn.borderTopWidth).toBe(1);
    expect(btn.style.color?.hex).toBe('#0066CC');

    // Also supports `focusVisible` property directly on node
    (btn as unknown as { focusVisible: boolean }).focusVisible = true;
    expect(matchesSelector(btn, '.action:focus-visible')).toBe(true);
    scope.apply(root);
    expect(btn.borderTopWidth).toBe(3);
  });
});
