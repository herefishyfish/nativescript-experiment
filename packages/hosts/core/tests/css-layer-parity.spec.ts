import { afterEach, describe, expect, it } from 'vitest';
import {
  clearGlobalStyles,
  clearHostMediaQueryCache,
  clearStyleMatchCache,
  clearStylesheetCache,
  compileStylesheet,
  getGlobalCssVariables,
  getHostMediaQueryCacheStats,
  getStyleMatchCacheStats,
  matchElementStyles,
  matchHostMediaQuery,
  registerGlobalStyles,
  type StyledElementLike,
} from '../src/index.js';

function makeEl(partial: Partial<StyledElementLike> & { tag: string }): StyledElementLike {
  return {
    tag: partial.tag,
    elementId: partial.elementId ?? null,
    idAttr: partial.idAttr ?? null,
    classes: partial.classes ?? new Set<string>(),
    scopeIds: partial.scopeIds,
    parent: partial.parent ?? null,
    isComponentHost: partial.isComponentHost ?? false,
    isRoot: partial.isRoot,
  };
}

describe('@ns-experiment/host CSS 9.2 parity (@layer, :root, caching)', () => {
  afterEach(() => {
    clearGlobalStyles();
    clearStylesheetCache();
    clearHostMediaQueryCache();
    clearStyleMatchCache();
  });

  it('enforces @layer order declarations where later layers beat earlier layers regardless of specificity', () => {
    const sheet = compileStylesheet(`
      @layer reset, base, theme;

      @layer theme {
        label { color: #00ff00; font-size: 20px; }
      }

      @layer reset {
        #hero.primary.large { color: #ff0000; font-size: 10px; }
      }

      @layer base {
        #hero { color: #0000ff; font-size: 14px; }
      }
    `);

    const el = makeEl({
      tag: 'label',
      elementId: 'hero',
      classes: new Set(['primary', 'large']),
    });

    const styles = matchElementStyles(el, sheet);
    expect(styles.get('color')).toBe('#00ff00');
    expect(styles.get('font-size')).toBe('20px');
  });

  it('ensures unlayered rules beat layered rules for normal declarations regardless of specificity', () => {
    const sheet = compileStylesheet(`
      @layer base, overrides;

      button { color: #112233; padding: 8px; }

      @layer overrides {
        #submit.btn.primary { color: #ff0000; padding: 24px; }
      }
    `);

    const el = makeEl({
      tag: 'button',
      elementId: 'submit',
      classes: new Set(['btn', 'primary']),
    });

    const styles = matchElementStyles(el, sheet);
    expect(styles.get('color')).toBe('#112233');
    expect(styles.get('padding')).toBe('8px');
  });

  it('supports nested @layer a.b, nested block @layer a { @layer b }, and anonymous @layer blocks', () => {
    const sheet = compileStylesheet(`
      @layer framework, app;

      @layer framework {
        @layer sub1, sub2;
        @layer sub2 { label { font-size: 18px; } }
        @layer sub1 { #t.cls { font-size: 12px; } }
        label { font-size: 22px; color: #222222; }
      }

      @layer framework.sub2 {
        #t { color: #ff0000; }
      }

      @layer {
        #t.cls { opacity: 0.3; }
      }
      @layer {
        label { opacity: 0.7; }
      }

      @layer app {
        label { color: #336699; }
      }
    `);

    const el = makeEl({ tag: 'label', elementId: 't', classes: new Set(['cls']) });
    const styles = matchElementStyles(el, sheet);

    expect(styles.get('font-size')).toBe('22px');
    expect(styles.get('color')).toBe('#336699');
    expect(styles.get('opacity')).toBe('0.7');
  });

  it('reverses @layer priority for !important while preserving within-layer specificity', () => {
    const sheet = compileStylesheet(`
      @layer reset, base, theme;

      #alert.banner.critical {
        color: #111111 !important;
        font-size: 32px !important;
      }

      @layer theme {
        #alert.banner {
          color: #0000ff !important;
          font-size: 24px !important;
        }
      }

      @layer reset {
        label {
          color: #ff0000 !important;
        }
        .banner {
          font-size: 14px !important;
        }
        #alert {
          font-size: 18px !important;
        }
      }

      @layer base {
        #alert.banner.critical {
          color: #00ff00 !important;
        }
      }
    `);

    const el = makeEl({
      tag: 'label',
      elementId: 'alert',
      classes: new Set(['banner', 'critical']),
    });

    const styles = matchElementStyles(el, sheet);
    expect(styles.get('color')).toBe('#ff0000');
    expect(styles.get('font-size')).toBe('18px');
  });

  it('merges @layer declarations across global stylesheets and component stylesheets', () => {
    registerGlobalStyles(`
      @layer reset, theme;
      @layer reset {
        #title { color: #ff0000; background-color: #111111 !important; }
      }
    `);

    const componentSheet = compileStylesheet(`
      @layer theme {
        label { color: #00aa55; background-color: #ffffff !important; }
      }
    `);

    const el = makeEl({ tag: 'label', elementId: 'title' });
    const styles = matchElementStyles(el, componentSheet);

    // Normal: theme beats reset
    expect(styles.get('color')).toBe('#00aa55');
    // !important: reset beats theme
    expect(styles.get('background-color')).toBe('#111111');
  });

  it('supports :root custom properties in @layer/@media and :root selector matching on root & descendants', () => {
    registerGlobalStyles(`
      @layer tokens, theme;
      @layer tokens {
        :root { --accent: #ff0000; --locked: #123456 !important; }
      }
      @layer theme {
        :root { --accent: #00cc88; --locked: #abcdef !important; background-color: #fafafa; }
      }
      @media (prefers-color-scheme: dark) {
        @layer theme {
          :root { --accent: #38bdf8; }
        }
      }
      :root.dark .card { border-color: #334155; }
      .card { color: var(--accent); background-color: var(--locked); }
    `);

    expect(getGlobalCssVariables().get('--accent')).toBe('#00cc88');
    expect(getGlobalCssVariables().get('--locked')).toBe('#123456');

    const rootEl = makeEl({ tag: 'view', classes: new Set(['dark']), parent: null });
    const childCard = makeEl({ tag: 'view', classes: new Set(['card']), parent: rootEl });

    expect(matchElementStyles(rootEl).get('background-color')).toBe('#fafafa');

    const lightStyles = matchElementStyles(childCard, null, { prefersColorScheme: 'light' });
    expect(lightStyles.get('color')).toBe('#00cc88');
    expect(lightStyles.get('background-color')).toBe('#123456');
    expect(lightStyles.get('border-color')).toBe('#334155');

    const darkStyles = matchElementStyles(childCard, null, { prefersColorScheme: 'dark' });
    expect(darkStyles.get('color')).toBe('#38bdf8');
  });

  it('memoizes host media queries and matchElementStyles and invalidates only when inputs change', () => {
    clearHostMediaQueryCache();
    clearStyleMatchCache();

    // Media query cache verification
    const mq = '(min-width: 600px) and (prefers-color-scheme: dark)';
    expect(matchHostMediaQuery(mq, { width: 800, prefersColorScheme: 'dark' })).toBe(true);
    expect(getHostMediaQueryCacheStats()).toMatchObject({ hits: 0, misses: 1 });
    expect(matchHostMediaQuery(mq, { width: 800, prefersColorScheme: 'dark' })).toBe(true);
    expect(getHostMediaQueryCacheStats()).toMatchObject({ hits: 1, misses: 1 });
    expect(matchHostMediaQuery(mq, { width: 390, prefersColorScheme: 'dark' })).toBe(false);
    expect(getHostMediaQueryCacheStats()).toMatchObject({ hits: 1, misses: 2 });

    // Selector match cache verification
    const sheet = compileStylesheet(`
      .btn { color: #111111; }
      .btn.active { color: #222222; }
      .dark .btn { background-color: #000000; }
      @media (min-width: 600px) {
        .btn { padding: 16px; }
      }
    `);

    const parentClasses = new Set<string>();
    const parent = makeEl({ tag: 'view', classes: parentClasses });
    const btnClasses = new Set<string>(['btn']);
    const btn = makeEl({ tag: 'button', classes: btnClasses, parent });

    const r1 = matchElementStyles(btn, sheet, { width: 400 });
    expect(r1.get('color')).toBe('#111111');
    expect(r1.has('padding')).toBe(false);
    expect(getStyleMatchCacheStats()).toEqual({ hits: 0, misses: 1 });

    // Same element + same inputs -> cache hit
    const r2 = matchElementStyles(btn, sheet, { width: 400 });
    expect(r2.get('color')).toBe('#111111');
    expect(getStyleMatchCacheStats()).toEqual({ hits: 1, misses: 1 });

    // Mutate returned Map -> does not corrupt cache
    r2.set('color', '#deadbe');
    expect(matchElementStyles(btn, sheet, { width: 400 }).get('color')).toBe('#111111');
    expect(getStyleMatchCacheStats()).toEqual({ hits: 2, misses: 1 });

    // Class change -> cache miss
    btnClasses.add('active');
    expect(matchElementStyles(btn, sheet, { width: 400 }).get('color')).toBe('#222222');
    expect(getStyleMatchCacheStats()).toEqual({ hits: 2, misses: 2 });

    // Viewport change -> cache miss
    const rWide = matchElementStyles(btn, sheet, { width: 800 });
    expect(rWide.get('padding')).toBe('16px');
    expect(getStyleMatchCacheStats()).toEqual({ hits: 2, misses: 3 });

    // Ancestor class change -> cache miss
    parentClasses.add('dark');
    const rDark = matchElementStyles(btn, sheet, { width: 800 });
    expect(rDark.get('background-color')).toBe('#000000');
    expect(getStyleMatchCacheStats()).toEqual({ hits: 2, misses: 4 });
  });
});
