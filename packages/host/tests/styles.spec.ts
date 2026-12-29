import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  clearGlobalStyles,
  clearStylesheetCache,
  compareSpecificity,
  compileStylesheet,
  findMatchingParen,
  getGlobalCssVariables,
  getGlobalStylesheets,
  matchElementStyles,
  onGlobalStylesChange,
  parseInlineStyle,
  registerGlobalStyles,
  resolveCssVars,
  splitDeclarations,
  splitTopLevelComma,
  type StyledElementLike,
} from '../src/index.js';
import { matchHostMediaQuery, serializeStyleMapToCssBlock } from '../src/styles.js';

function makeEl(partial: Partial<StyledElementLike> & { tag: string }): StyledElementLike {
  return {
    tag: partial.tag,
    elementId: partial.elementId ?? null,
    idAttr: partial.idAttr ?? null,
    classes: partial.classes ?? new Set<string>(),
    scopeIds: partial.scopeIds,
    parent: partial.parent ?? null,
    isComponentHost: partial.isComponentHost ?? false,
  };
}

describe('@ns-experiment/host styles', () => {
  afterEach(() => {
    clearGlobalStyles();
    clearStylesheetCache();
  });

  it('handles paren-aware parsing and nested var() resolution', () => {
    expect(findMatchingParen('var(--a, rgba(1, 2, 3, 0.5))', 3)).toBe(27);
    expect(splitTopLevelComma('--a, rgba(1, 2, 3, 0.5)')).toEqual(['--a', ' rgba(1, 2, 3, 0.5)']);
    expect(
      splitDeclarations('background: url("data:image/svg+xml;utf8,<svg/>"); color: rgba(1, 2, 3, 0.5);'),
    ).toEqual([
      ['background', 'url("data:image/svg+xml;utf8,<svg/>")'],
      ['color', 'rgba(1, 2, 3, 0.5)'],
    ]);

    registerGlobalStyles(`
      :root {
        --level-2: rgba(10, 20, 30, 0.5);
        --level-1: var(--level-2);
      }
    `);

    expect(resolveCssVars('var(--missing, var(--level-1, #000))')).toBe('rgba(10, 20, 30, 0.5)');
    expect(resolveCssVars('var(--missing-1, var(--missing-2, rgba(255, 0, 0, 1)))')).toBe(
      'rgba(255, 0, 0, 1)',
    );
    const inline = parseInlineStyle('color: var(--level-1); border: 1px solid var(--nope, #fff);');
    expect(inline.get('color')).toBe('rgba(10, 20, 30, 0.5)');
    expect(inline.get('border')).toBe('1px solid #fff');
  });

  it('uses exact tuple specificity so 11 classes never beat 1 #id', () => {
    expect(compareSpecificity([1, 0, 0], [0, 11, 0])).toBeGreaterThan(0);
    expect(compareSpecificity([0, 1, 0], [0, 0, 11])).toBeGreaterThan(0);

    const elevenClasses = Array.from({ length: 11 }, (_, i) => `c${i + 1}`);
    const sheet = compileStylesheet(`
      .${elevenClasses.join('.')} { color: #ff0000; }
      #hero { color: #00ff00; }
    `);

    const el = makeEl({
      tag: 'label',
      elementId: 'hero',
      classes: new Set(elevenClasses),
    });

    const matched = matchElementStyles(el, sheet);
    expect(matched.get('color')).toBe('#00ff00');
  });

  it('drops unsupported interactive pseudo-classes (:hover, :active, :focus, :disabled) instead of flattening them', () => {
    const sheet = compileStylesheet(`
      .btn { background-color: #1e293b; }
      .btn:hover { background-color: #ef4444; }
      .btn:active { background-color: #f97316; }
      .btn:focus { border-color: #38bdf8; }
      .btn:disabled { opacity: 0.4; }
      :host:hover { background-color: #ff00ff; }
      .btn::before { color: #ffffff; }
    `);

    expect(sheet.rules).toHaveLength(1);
    const el = makeEl({ tag: 'button', classes: new Set(['btn']), isComponentHost: true });
    const matched = matchElementStyles(el, sheet);
    expect(matched.get('background-color')).toBe('#1e293b');
    expect(matched.has('border-color')).toBe(false);
    expect(matched.has('opacity')).toBe(false);
    expect(matched.has('color')).toBe(false);
  });

  it('promotes ONLY :root custom properties into globalVariables and scopes non-:root vars', () => {
    registerGlobalStyles(`
      :root { --surface: #ffffff; }
      .dark { --surface: #0f172a; --secret: #123456; }
      .card { background-color: var(--surface); color: var(--secret, #333333); }
    `);

    expect(getGlobalCssVariables().get('--surface')).toBe('#ffffff');
    expect(getGlobalCssVariables().has('--secret')).toBe(false);

    const lightCard = makeEl({ tag: 'view', classes: new Set(['card']) });
    const darkCard = makeEl({ tag: 'view', classes: new Set(['card', 'dark']) });

    const lightStyles = matchElementStyles(lightCard);
    expect(lightStyles.get('background-color')).toBe('#ffffff');
    expect(lightStyles.get('color')).toBe('#333333');

    const darkStyles = matchElementStyles(darkCard);
    expect(darkStyles.get('background-color')).toBe('#0f172a');
    expect(darkStyles.get('color')).toBe('#123456');
  });

  it('caches compiled stylesheets by source text, deduplicates global registrations, and supports unsubscribe', () => {
    const css = `.box { width: 100px; }`;
    const first = compileStylesheet(css);
    const second = compileStylesheet(css);
    expect(first).toBe(second);

    const onChange = vi.fn();
    const unsub = onGlobalStylesChange(onChange);

    const reg1 = registerGlobalStyles(css);
    const reg2 = registerGlobalStyles(`  ${css}  `);
    expect(reg1).toBe(reg2);
    expect(getGlobalStylesheets()).toHaveLength(1);
    expect(onChange).toHaveBeenCalledTimes(1);

    unsub();
    registerGlobalStyles(`.other { height: 50px; }`);
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(getGlobalStylesheets()).toHaveLength(2);
  });

  it('supports multiple Vue [data-v-*] scope attrs, Angular :host/_ngcontent-*, XML #id, and custom scope attrs', () => {
    // Vue multiple [data-v-*] scope attrs on the same selector part
    const vueSheet = compileStylesheet(`
      .item[data-v-aaaa][data-v-bbbb] { background-color: #6c5ce7; }
      .parent[data-v-aaaa] > .child[data-v-bbbb] { color: #00b894; }
    `);

    const partialScopeEl = makeEl({
      tag: 'view',
      classes: new Set(['item']),
      scopeIds: new Set(['data-v-aaaa']),
    });
    expect(matchElementStyles(partialScopeEl, vueSheet).has('background-color')).toBe(false);

    const bothScopeEl = makeEl({
      tag: 'view',
      classes: new Set(['item']),
      scopeIds: new Set(['data-v-aaaa', 'data-v-bbbb']),
    });
    expect(matchElementStyles(bothScopeEl, vueSheet).get('background-color')).toBe('#6c5ce7');

    const parent = makeEl({
      tag: 'view',
      classes: new Set(['parent']),
      scopeIds: new Set(['data-v-aaaa']),
    });
    const child = makeEl({
      tag: 'label',
      classes: new Set(['child']),
      scopeIds: new Set(['data-v-bbbb']),
      parent,
    });
    expect(matchElementStyles(child, vueSheet).get('color')).toBe('#00b894');

    // Angular :host / _nghost-* / _ngcontent-*
    const ngSheet = compileStylesheet(`
      :host(.active) { padding: 12px; }
      [_nghost-c42] { background-color: #111111; }
      .label[_ngcontent-c42] { font-size: 16px; }
    `);
    const ngHost = makeEl({ tag: 'app-card', classes: new Set(['active']), isComponentHost: true });
    const ngMatched = matchElementStyles(ngHost, ngSheet);
    expect(ngMatched.get('padding')).toBe('12px');
    expect(ngMatched.get('background-color')).toBe('#111111');

    const ngChild = makeEl({ tag: 'span', classes: new Set(['label']), parent: ngHost });
    expect(matchElementStyles(ngChild, ngSheet).get('font-size')).toBe('16px');

    // Pluggable custom scope attribute predicate
    const customSheet = compileStylesheet(`.pill[data-ns-scope-1] { border-radius: 99px; }`, {
      isScopeAttr: (attr) => attr.startsWith('data-ns-scope-'),
    });
    const scopedPill = makeEl({
      tag: 'view',
      classes: new Set(['pill']),
      scopeIds: new Set(['data-ns-scope-1']),
    });
    expect(matchElementStyles(scopedPill, customSheet).get('border-radius')).toBe('99px');
  });

  it('serializes matched styles to CSS declaration blocks and evaluates rem media queries', () => {
    const map = new Map<string, string>([
      ['background', 'linear-gradient(135deg, #0ea5e9, #6366f1)'],
      ['--token', '#fff'],
      ['box-shadow', '0 8px 24px rgb(0 0 0 / 25%)'],
    ]);
    expect(serializeStyleMapToCssBlock(map)).toBe(
      'background: linear-gradient(135deg, #0ea5e9, #6366f1); box-shadow: 0 8px 24px rgb(0 0 0 / 25%)',
    );
    expect(matchHostMediaQuery('(min-width: 40rem)', { width: 640 })).toBe(true);
    expect(matchHostMediaQuery('(min-width: 40rem)', { width: 639 })).toBe(false);
  });
});
