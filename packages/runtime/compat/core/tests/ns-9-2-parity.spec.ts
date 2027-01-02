import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { Color } from '@ns-experiment/core';
import {
  Animation,
  AnimationCurve,
  Button,
  CoreTypes,
  CssScope,
  Frame,
  Label,
  Page,
  StandardSabRing,
  StandardSabSession,
  StackLayout,
  View,
  addPseudoClass,
  addTaggedAdditionalCSS,
  applyCss,
  applyInlineStyle,
  clearMediaQueryCache,
  clearTaggedAdditionalCSS,
  deletePseudoClass,
  getCssVariable,
  getMediaQueryCacheStats,
  installStandardSabSession,
  isCornerShapeValid,
  isIosCornerShapeValid,
  matchMediaQuery,
  matchesSelector,
  normalizeCornerShape,
  parseCornerShape,
  parseCss,
  parseIosCornerShape,
  setAnimationClock,
  setColorConstructor,
  setDefaultMediaQueryContextProvider,
  stepCompatAnimations,
  unsetValue,
  type AnimationClock,
  type ExternalColorConstructor,
  type StandardSabFlushTransport,
} from '../src/index.js';

function createManualClock(): AnimationClock {
  let now = 0;
  let nextId = 1;
  return {
    now: () => now,
    schedule: () => nextId++,
    cancel: () => {},
  };
}

function createNoopSabSession(): StandardSabSession {
  const ring = StandardSabRing.create({ capacity: 64, slabCapacity: 16 * 1024 });
  const transport: StandardSabFlushTransport = {
    flush: () => 0,
  };
  return new StandardSabSession({ transport, ring });
}

function cleanupFrames(): void {
  for (const frame of [...Frame._stack()]) {
    try {
      frame._tearDownUI(true);
    } catch {
      // ignore
    }
    frame._removeFromFrameStack();
  }
}

beforeEach(() => {
  setAnimationClock(createManualClock());
  setColorConstructor(Color as unknown as ExternalColorConstructor);
  clearMediaQueryCache();
});

afterEach(() => {
  setAnimationClock(null);
  installStandardSabSession(null);
  setColorConstructor(null);
  setDefaultMediaQueryContextProvider(null);
  clearMediaQueryCache();
  clearTaggedAdditionalCSS();
  cleanupFrames();
});

/* ============================================================================
 * 1. CSS `@layer` Cascade Level 5 Parity
 * ============================================================================ */

describe('NativeScript 9.2 Parity: CSS @layer Cascade Layers', () => {
  it('parses @layer order statements, named blocks, nested dotted/block layers, and anonymous layers', () => {
    const ast = parseCss(`
      @layer reset, base, components, utilities;
      @layer base {
        Label { font-size: 14; }
      }
      @layer components.buttons {
        Button { border-radius: 8; }
      }
      @layer {
        .anon { opacity: 0.5; }
      }
    `);

    expect(ast.stylesheet.rules).toHaveLength(4);
    expect(ast.stylesheet.rules[0]).toEqual({
      type: 'layer-statement',
      names: ['reset', 'base', 'components', 'utilities'],
    });
    expect(ast.stylesheet.rules[1]).toMatchObject({ type: 'layer', name: 'base' });
    expect(ast.stylesheet.rules[2]).toMatchObject({ type: 'layer', name: 'components.buttons' });
    expect(ast.stylesheet.rules[3]).toMatchObject({ type: 'layer' });
    expect((ast.stylesheet.rules[3] as { name?: string }).name).toBeUndefined();
  });

  it('enforces @layer order declarations where later layers beat earlier layers regardless of specificity', () => {
    const root = new StackLayout();
    const lbl = new Label();
    lbl.id = 'hero';
    lbl.className = 'primary highlighted';
    root.addChild(lbl);

    applyCss(
      root,
      `
      @layer reset, base, theme;

      @layer theme {
        Label { color: #00ff00; font-size: 20; }
      }

      @layer reset {
        #hero.primary.highlighted { color: #ff0000; font-size: 10; }
      }

      @layer base {
        #hero { color: #0000ff; font-size: 14; }
      }

      /* Re-declaring layer order later does not move existing layers */
      @layer theme, reset;
      `,
    );

    expect(lbl.style.color?.hex).toBe('#00FF00');
    expect(lbl.fontSize).toBe(20);
  });

  it('ensures unlayered normal declarations beat all layered rules regardless of selector specificity', () => {
    const root = new StackLayout();
    const btn = new Button();
    btn.id = 'cta';
    btn.className = 'btn primary';
    root.addChild(btn);

    applyCss(
      root,
      `
      @layer base, overrides;

      Button {
        color: #112233;
        opacity: 0.8;
      }

      @layer overrides {
        #cta.btn.primary {
          color: #ff0000;
          opacity: 0.2;
        }
      }
      `,
    );

    expect(btn.style.color?.hex).toBe('#112233');
    expect(btn.opacity).toBeCloseTo(0.8, 5);
  });

  it('orders nested sub-layers (@layer a.b and @layer a { @layer b }) below parent direct rules', () => {
    const root = new StackLayout();
    const lbl = new Label();
    lbl.id = 'title';
    lbl.className = 'heading';
    root.addChild(lbl);

    applyCss(
      root,
      `
      @layer framework, app;

      @layer framework {
        @layer sub1, sub2;

        @layer sub2 {
          Label { font-size: 18; }
        }
        @layer sub1 {
          #title.heading { font-size: 12; }
        }
        /* Direct rule inside framework beats framework.sub1 and framework.sub2 */
        Label { font-size: 22; color: #222222; }
      }

      @layer framework.sub2 {
        #title { color: #ff0000; }
      }

      @layer app {
        Label { color: #336699; }
      }
      `,
    );

    // Direct rule inside `framework` beats `framework.sub2` (font-size: 22)
    expect(lbl.fontSize).toBe(22);
    // `app` beats `framework` and `framework.sub2` (color: #336699)
    expect(lbl.style.color?.hex).toBe('#336699');
  });

  it('supports anonymous @layer blocks in declaration order', () => {
    const root = new StackLayout();
    const lbl = new Label();
    lbl.id = 'item';
    root.addChild(lbl);

    applyCss(
      root,
      `
      @layer {
        #item { font-size: 10; color: #ff0000; }
      }
      @layer {
        Label { font-size: 16; }
      }
      Label { color: #00aa00; }
      `,
    );

    // Second anonymous layer beats first anonymous layer despite lower specificity
    expect(lbl.fontSize).toBe(16);
    // Unlayered beats both anonymous layers
    expect(lbl.style.color?.hex).toBe('#00AA00');
  });

  it('reverses layer priority for !important declarations while preserving within-layer specificity', () => {
    const root = new StackLayout();
    const lbl = new Label();
    lbl.id = 'alert';
    lbl.className = 'banner critical';
    root.addChild(lbl);

    applyCss(
      root,
      `
      @layer reset, base, theme;

      /* Unlayered !important has LOWER priority than layered !important */
      #alert.banner.critical {
        color: #111111 !important;
        font-size: 30 !important;
      }

      @layer theme {
        #alert.banner {
          color: #0000ff !important;
          font-size: 24 !important;
        }
      }

      @layer reset {
        Label {
          color: #ff0000 !important;
        }
        /* Within the SAME layer, higher specificity still wins for !important */
        .banner {
          font-size: 14 !important;
        }
        #alert {
          font-size: 18 !important;
        }
      }

      @layer base {
        #alert.banner.critical {
          color: #00ff00 !important;
        }
      }
      `,
    );

    // Earlier layer (`reset`) !important beats `base` !important, `theme` !important, and unlayered !important
    expect(lbl.style.color?.hex).toBe('#FF0000');
    // Within `reset`, `#alert` beats `.banner` for !important
    expect(lbl.fontSize).toBe(18);
  });

  it('reverses sub-layer priority for !important (sublayer !important beats parent layer !important)', () => {
    const root = new StackLayout();
    const lbl = new Label();
    lbl.id = 'nested';
    root.addChild(lbl);

    applyCss(
      root,
      `
      @layer framework {
        @layer core {
          Label { color: #aa00bb !important; }
        }
        #nested { color: #00bbcc !important; }
      }
      #nested { color: #cccccc !important; }
      `,
    );

    expect(lbl.style.color?.hex).toBe('#AA00BB');
  });

  it('supports @layer ordering across global tagged CSS, @media, and CSS custom properties', () => {
    addTaggedAdditionalCSS(
      `
      @layer tokens, theme;
      @layer tokens {
        :root { --accent: #ff0000; --locked: #123456 !important; }
      }
      `,
      'app-layers',
    );

    const root = new StackLayout();
    const lbl = new Label();
    root.addChild(lbl);

    const scope = new CssScope(
      `
      @layer theme {
        :root { --accent: #00cc88; --locked: #abcdef !important; }
      }
      @media (prefers-color-scheme: dark) {
        @layer theme {
          :root { --accent: #38bdf8; }
        }
      }
      Label { color: var(--accent); background-color: var(--locked); }
      `,
      { prefersColorScheme: 'light' },
    );
    scope.apply(root);

    expect(lbl.style.color?.hex).toBe('#00CC88');
    expect(lbl.style.backgroundColor?.hex).toBe('#123456');

    scope.mediaContext = { prefersColorScheme: 'dark' };
    scope.apply(root);
    expect(lbl.style.color?.hex).toBe('#38BDF8');
  });
});

/* ============================================================================
 * 2. CSS `:root` Pseudo-Class & Media-Query / Selector Caching
 * ============================================================================ */

describe('NativeScript 9.2 Parity: :root Pseudo-Class & CSS Caching', () => {
  it('matches :root only on root views and cascades :root custom properties to descendants', () => {
    const root = new StackLayout();
    const child = new Label();
    child.className = 'caption';
    root.addChild(child);

    expect(matchesSelector(root, ':root')).toBe(true);
    expect(matchesSelector(child, ':root')).toBe(false);

    applyCss(
      root,
      `
      :root {
        --brand: #2563eb;
        --size: 19;
        background-color: #f8fafc;
      }
      :root.dark {
        --brand: #60a5fa;
      }
      :root .caption {
        color: var(--brand);
        font-size: var(--size);
      }
      `,
    );

    expect(root.style.backgroundColor?.hex).toBe('#F8FAFC');
    expect(child.style.backgroundColor).toBeUndefined();
    expect(getCssVariable(child, '--brand')).toBe('#2563eb');
    expect(child.style.color?.hex).toBe('#2563EB');
    expect(child.fontSize).toBe(19);

    root.className = 'dark';
    root.styleScope?.apply(root);
    expect(child.style.color?.hex).toBe('#60A5FA');
  });

  it('resolves :root custom properties declared on a Page hosted inside a Frame', () => {
    const frame = new Frame();
    const page = new Page();
    const stack = new StackLayout();
    const lbl = new Label();
    stack.addChild(lbl);
    page.content = stack;
    frame.navigate(() => page);

    page.css = `
      :root { --page-fg: #0ea5e9; }
      Label { color: var(--page-fg); }
    `;
    page.styleScope?.apply(page);

    expect(getCssVariable(lbl, '--page-fg')).toBe('#0ea5e9');
    expect(lbl.style.color?.hex).toBe('#0EA5E9');
  });

  it('memoizes matchMediaQuery results and invalidates when viewport or theme inputs change', () => {
    clearMediaQueryCache();

    const q = 'screen and (min-width: 600px) and (prefers-color-scheme: dark)';
    expect(matchMediaQuery(q, { width: 800, height: 600, prefersColorScheme: 'dark' })).toBe(true);
    expect(getMediaQueryCacheStats()).toMatchObject({ hits: 0, misses: 1 });

    // Identical inputs -> cache hit
    expect(matchMediaQuery(q, { width: 800, height: 600, prefersColorScheme: 'dark' })).toBe(true);
    expect(getMediaQueryCacheStats()).toMatchObject({ hits: 1, misses: 1 });

    // Viewport width changes -> cache miss + fresh evaluation
    expect(matchMediaQuery(q, { width: 390, height: 844, prefersColorScheme: 'dark' })).toBe(false);
    expect(getMediaQueryCacheStats()).toMatchObject({ hits: 1, misses: 2 });

    // Theme changes -> cache miss + fresh evaluation
    expect(matchMediaQuery(q, { width: 800, height: 600, prefersColorScheme: 'light' })).toBe(false);
    expect(getMediaQueryCacheStats()).toMatchObject({ hits: 1, misses: 3 });

    // Switching back to a previously evaluated context -> cache hit
    expect(matchMediaQuery(q, { width: 800, height: 600, prefersColorScheme: 'dark' })).toBe(true);
    expect(getMediaQueryCacheStats()).toMatchObject({ hits: 2, misses: 3 });
  });

  it('memoizes CssScope selector matching and invalidates only when inputs (classes/pseudo/viewport/theme/CSS) change', () => {
    const root = new StackLayout();
    const btn = new Button();
    btn.className = 'pill';
    root.addChild(btn);

    const scope = new CssScope(
      `
      .pill { font-size: 14; }
      .pill.active { font-size: 18; }
      .pill:pressed { opacity: 0.6; }
      .dark .pill { color: #ffffff; }
      @media (min-width: 600px) {
        .pill { font-size: 22; }
      }
      `,
      { width: 400, height: 800, prefersColorScheme: 'light' },
    );

    // 1st match -> miss
    const m1 = scope.matchSelectors(btn);
    expect(m1.selectors).toHaveLength(1);
    expect(scope.getSelectorCacheStats()).toEqual({ hits: 0, misses: 1 });

    // Repeated match with unchanged inputs -> hit
    const m2 = scope.matchSelectors(btn);
    expect(m2.selectors).toHaveLength(1);
    expect(scope.getSelectorCacheStats()).toEqual({ hits: 1, misses: 1 });

    // Class change on node -> miss
    btn.className = 'pill active';
    const m3 = scope.matchSelectors(btn);
    expect(m3.selectors).toHaveLength(2);
    expect(scope.getSelectorCacheStats()).toEqual({ hits: 1, misses: 2 });

    // Repeated match after class change -> hit
    scope.matchSelectors(btn);
    expect(scope.getSelectorCacheStats()).toEqual({ hits: 2, misses: 2 });

    // Pseudo-class change -> miss
    addPseudoClass(btn, 'pressed', scope);
    expect(scope.matchSelectors(btn).selectors).toHaveLength(3);
    const afterPseudo = scope.getSelectorCacheStats();
    expect(afterPseudo.misses).toBeGreaterThan(2);

    // Viewport resize (in-place mutation of mediaContext) -> miss
    const missesBeforeResize = scope.getSelectorCacheStats().misses;
    scope.mediaContext!.width = 800;
    const mResized = scope.matchSelectors(btn);
    expect(mResized.selectors).toHaveLength(4);
    expect(scope.getSelectorCacheStats().misses).toBe(missesBeforeResize + 1);

    // Ancestor class change -> miss
    const missesBeforeAncestor = scope.getSelectorCacheStats().misses;
    root.className = 'dark';
    const mAncestor = scope.matchSelectors(btn);
    expect(mAncestor.selectors).toHaveLength(5);
    expect(scope.getSelectorCacheStats().misses).toBe(missesBeforeAncestor + 1);

    deletePseudoClass(btn, 'pressed', scope);
  });
});

/* ============================================================================
 * 3. `Animation.rejectOnCancel`
 * ============================================================================ */

describe('NativeScript 9.2 Parity: Animation.rejectOnCancel', () => {
  it('preserves default non-rejecting resolve behavior when rejectOnCancel is false or omitted', async () => {
    const box = new View();
    box.opacity = 1;

    const anim = new Animation([{ target: box, opacity: 0, duration: 200, curve: AnimationCurve.linear }]);
    expect(anim.rejectOnCancel).toBe(false);

    const promise = anim.play();
    stepCompatAnimations(50);
    anim.cancel();

    await expect(promise).resolves.toBeUndefined();
    expect(anim.isPlaying).toBe(false);
  });

  it('rejects play promise when rejectOnCancel is true via AnimationDefinition or View.animate()', async () => {
    const box = new View();
    box.opacity = 1;

    const promise = box.animate({
      opacity: 0,
      duration: 200,
      curve: AnimationCurve.linear,
      rejectOnCancel: true,
    });

    stepCompatAnimations(60);
    promise.cancel();

    await expect(promise).rejects.toThrow(/cancel/i);
  });

  it('supports rejectOnCancel via constructor options, property setter, parallel & sequential playback', async () => {
    const a = new View();
    const b = new View();
    a.opacity = 1;
    b.opacity = 1;

    // Constructor options object (sequential)
    const seqAnim = new Animation(
      [
        { target: a, opacity: 0, duration: 100, curve: AnimationCurve.linear },
        { target: b, opacity: 0, duration: 100, curve: AnimationCurve.linear },
      ],
      { playSequentially: true, rejectOnCancel: true },
    );
    expect(seqAnim.rejectOnCancel).toBe(true);

    const seqPromise = seqAnim.play();
    stepCompatAnimations(40);
    seqAnim.cancel();
    await expect(seqPromise).rejects.toThrow(/cancel/i);
    // Second step never ran
    expect(b.opacity).toBe(1);

    // 3-arg form + property toggle + parallel cancel
    const parAnim = new Animation(
      [
        { target: a, translate: { x: 50, y: 0 }, duration: 150 },
        { target: b, translate: { x: 0, y: 50 }, duration: 150 },
      ],
      false,
      { rejectOnCancel: false },
    );
    parAnim.rejectOnCancel = true;
    const parPromise = parAnim.play();
    stepCompatAnimations(50);
    parAnim.cancel();
    await expect(parPromise).rejects.toThrow(/cancel/i);
  });

  it('resolves normally when animation finishes before cancel even with rejectOnCancel: true, and allows replay', async () => {
    const box = new View();
    box.opacity = 1;

    const anim = new Animation(
      [{ target: box, opacity: 0, duration: 100, curve: AnimationCurve.linear }],
      { rejectOnCancel: true },
    );

    const first = anim.play();
    stepCompatAnimations(120);
    anim.cancel(); // no-op after completion
    await expect(first).resolves.toBeUndefined();
    expect(box.opacity).toBe(0);

    // Replay after a cancellation also resolves cleanly on completion
    box.opacity = 1;
    const cancelled = anim.play();
    stepCompatAnimations(30);
    anim.cancel();
    await expect(cancelled).rejects.toThrow(/cancel/i);

    const replayed = anim.play();
    stepCompatAnimations(120);
    await expect(replayed).resolves.toBeUndefined();
    expect(box.opacity).toBe(0);
  });

  it('propagates native SAB anim:cancel events to rejectOnCancel', async () => {
    const session = createNoopSabSession();
    installStandardSabSession(session);

    const box = new View();
    box._sabSession = session;
    box._sabNodeId = 42;
    box._sabHosted = false;

    const anim = new Animation(
      [{ target: box, opacity: 0, duration: 250 }],
      { rejectOnCancel: true },
    );
    const promise = anim.play();
    anim.cancel();

    await expect(promise).rejects.toThrow(/cancel/i);
  });
});

/* ============================================================================
 * 4. Spec-Correct `corner-shape` & `-ios-corner-shape: continuous`
 * ============================================================================ */

describe('NativeScript 9.2 Parity: corner-shape & -ios-corner-shape', () => {
  it('supports all CSS Borders 4 corner-shape keywords, superellipse(), and 1-4 corner shorthands', () => {
    const validCases: Array<[string, string]> = [
      ['round', 'round'],
      ['SQUIRCLE', 'squircle'],
      ['scoop', 'scoop'],
      ['bevel', 'bevel'],
      ['notch', 'notch'],
      ['square', 'square'],
      ['superellipse(2)', 'superellipse(2)'],
      ['SuperEllipse( 1.5 )', 'superellipse(1.5)'],
      ['superellipse(-0.5)', 'superellipse(-0.5)'],
      ['superellipse(0)', 'superellipse(0)'],
      ['superellipse(infinity)', 'superellipse(infinity)'],
      ['superellipse(-infinity)', 'superellipse(-infinity)'],
      ['  squircle   round  ', 'squircle round'],
      ['bevel round notch', 'bevel round notch'],
      ['round squircle bevel scoop', 'round squircle bevel scoop'],
      ['superellipse(2.0)  ROUND', 'superellipse(2) round'],
    ];

    for (const [input, expected] of validCases) {
      expect(isCornerShapeValid(input)).toBe(true);
      expect(normalizeCornerShape(input)).toBe(expected);
      expect(parseCornerShape(input)).toBe(expected);
    }

    expect(CoreTypes.CornerShape.superellipse(2)).toBe('superellipse(2)');
    expect(CoreTypes.CornerShape.superellipse('infinity')).toBe('superellipse(infinity)');
    expect(CoreTypes.CornerShape.superellipse('-infinity')).toBe('superellipse(-infinity)');

    // Reject invalid values
    const invalidCases = [
      '',
      'circle',
      'continuous',
      'superellipse()',
      'superellipse(abc)',
      'round squircle bevel scoop notch', // > 4 values
    ];
    for (const bad of invalidCases) {
      expect(isCornerShapeValid(bad)).toBe(false);
      expect(() => parseCornerShape(bad)).toThrow();
    }
  });

  it('normalizes corner-shape and -ios-corner-shape cleanly on Style, View, inline style, and CSS stylesheets', () => {
    const root = new StackLayout();
    const card = new View();
    card.className = 'card';
    root.addChild(card);

    applyCss(
      root,
      `
      .card {
        corner-shape: SuperEllipse( 2.0 )  Bevel;
        -ios-corner-shape: CONTINUOUS;
      }
      `,
    );

    expect(card.cornerShape).toBe('superellipse(2) bevel');
    expect(card.style.cornerShape).toBe('superellipse(2) bevel');
    expect((card.style as unknown as Record<string, unknown>)['corner-shape']).toBe(
      'superellipse(2) bevel',
    );

    expect(card.iosCornerShape).toBe('continuous');
    expect(card.style.iosCornerShape).toBe('continuous');
    expect((card.style as unknown as Record<string, unknown>)['-ios-corner-shape']).toBe(
      'continuous',
    );

    // Direct Style setters normalize and validate
    card.style.cornerShape = '  NOTCH ';
    expect(card.cornerShape).toBe('notch');
    card.style.iosCornerShape = '  CIRCULAR ';
    expect(card.iosCornerShape).toBe('circular');

    // Kebab alias setter
    (card.style as unknown as Record<string, unknown>)['-ios-corner-shape'] = 'continuous';
    expect(card.iosCornerShape).toBe('continuous');

    // Inline style application
    applyInlineStyle(card, 'corner-shape: scoop; -ios-corner-shape: circular;');
    expect(card.cornerShape).toBe('scoop');
    expect(card.iosCornerShape).toBe('circular');

    // Reset via unsetValue falls back cleanly
    card.style.cornerShape = unsetValue;
    card.style.iosCornerShape = unsetValue;
    expect(card.style.cornerShape).toBe('superellipse(2) bevel');
    expect(card.style.iosCornerShape).toBe('continuous');

    // Validation helpers for -ios-corner-shape
    expect(isIosCornerShapeValid('continuous')).toBe(true);
    expect(isIosCornerShapeValid('circular')).toBe(true);
    expect(isIosCornerShapeValid('squircle')).toBe(false);
    expect(parseIosCornerShape('CONTINUOUS')).toBe('continuous');
    expect(() => parseIosCornerShape('bevel')).toThrow();
  });
});
