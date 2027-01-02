import { afterEach, describe, expect, it } from 'vitest';
import { CoreTypes, CubicBezierAnimationCurve } from '../src/core-types.js';
import {
  CssAnimationParser,
  CssAnimationProperty,
  CssScope,
  KeyframeAnimation,
  StyleScope,
  _evaluateCssCalcExpression,
  addPseudoClass,
  addTaggedAdditionalCSS,
  addVisualState,
  applyCss,
  applyCssPropertyValue,
  applyInlineStyle,
  calculateSpecificity,
  clearTaggedAdditionalCSS,
  deletePseudoClass,
  getCssVariable,
  getPseudoClasses,
  goToVisualState,
  matchesSelector,
  parseCss,
  parseSelector,
  removeTaggedAdditionalCSS,
  removeVisualState,
  resetCssValues,
  resolveFileNameFromUrl,
  transformConverter,
  unescapeCssIdent,
} from '../src/css/index.js';
import { StackLayout, WrapLayout } from '../src/layouts/index.js';
import { unsetValue } from '../src/properties.js';
import { View } from '../src/view.js';
import { Button, Label } from '../src/widgets.js';

afterEach(() => {
  clearTaggedAdditionalCSS();
});

/* ============================================================================
 * 1. CSS Stylesheet Parser
 * ============================================================================ */

describe('CSS Parser (parseCss)', () => {
  it('parses rules, comma-separated selectors, comments, and mixed-case properties', () => {
    const ast = parseCss(`
      /* leading comment */
      Button, Label.title {
        cOlOr: blue;
        FONT-SIZE: 24;
        --Custom-Accent: #ff00aa; /* inline comment */
        background-image: url('data:image/png;base64,abc;def/*not-comment*/');
      }
    `);

    expect(ast.type).toBe('stylesheet');
    expect(ast.stylesheet.rules).toHaveLength(1);
    const rule = ast.stylesheet.rules[0]!;
    expect(rule.type).toBe('rule');
    if (rule.type === 'rule') {
      expect(rule.selectors).toEqual(['Button', 'Label.title']);
      expect(rule.declarations).toEqual([
        { property: 'color', value: 'blue' },
        { property: 'font-size', value: '24' },
        { property: '--Custom-Accent', value: '#ff00aa' },
        {
          property: 'background-image',
          value: "url('data:image/png;base64,abc;def/*not-comment*/')",
        },
      ]);
    }
  });

  it('parses @keyframes, @media (including nested), and @import rules', () => {
    const ast = parseCss(`
      @import url('theme/base.css');
      @import 'theme/extra.css';

      @media only screen and (max-width: 500) {
        @media (orientation: portrait) {
          .card { width: 100; }
        }
        @keyframes fade {
          from { opacity: 0; }
          50%, 75% { opacity: 0.5; }
          to { opacity: 1; }
        }
      }
    `);

    expect(ast.stylesheet.rules).toHaveLength(3);
    const imp1 = ast.stylesheet.rules[0]!;
    const imp2 = ast.stylesheet.rules[1]!;
    const media = ast.stylesheet.rules[2]!;

    expect(imp1).toMatchObject({ type: 'import', url: 'theme/base.css' });
    expect(imp2).toMatchObject({ type: 'import', url: 'theme/extra.css' });
    expect(media.type).toBe('media');
    if (media.type === 'media') {
      expect(media.media).toBe('only screen and (max-width: 500)');
      expect(media.rules).toHaveLength(2);
      expect(media.rules[0]?.type).toBe('media');
      expect(media.rules[1]?.type).toBe('keyframes');
      if (media.rules[1]?.type === 'keyframes') {
        expect(media.rules[1].name).toBe('fade');
        expect(media.rules[1].keyframes).toHaveLength(3);
        expect(media.rules[1].keyframes[1]?.values).toEqual(['50%', '75%']);
      }
    }
  });
});

/* ============================================================================
 * 2. CSS calc() Evaluator (`_evaluateCssCalcExpression`)
 * ============================================================================ */

describe('_evaluateCssCalcExpression', () => {
  it('matches all upstream @nativescript/core style-tests calc assertions', () => {
    expect(_evaluateCssCalcExpression('calc(1px + 1px)')).toBe('2px');
    expect(_evaluateCssCalcExpression('calc(50px - (20px - 30px))')).toBe('60px');
    expect(_evaluateCssCalcExpression('calc(100px - (100px - 100%))')).toBe(
      'calc(100px - (100px - 100%))',
    );
    expect(_evaluateCssCalcExpression('calc(100px + (100px - 100%))')).toBe(
      'calc(100px + (100px - 100%))',
    );
    expect(_evaluateCssCalcExpression('calc(100% - 10px + 20px)')).toBe('calc(100% - 10px + 20px)');
    expect(_evaluateCssCalcExpression('calc(100% + 10px - 20px)')).toBe('calc(100% + 10px - 20px)');
    expect(_evaluateCssCalcExpression('calc(10.px + .0px)')).toBe('calc(10.px + .0px)');
    expect(_evaluateCssCalcExpression('a calc(1px + 1px)')).toBe('a 2px');
    expect(_evaluateCssCalcExpression('calc(1px + 1px) a')).toBe('2px a');
    expect(_evaluateCssCalcExpression('a calc(1px + 1px) b')).toBe('a 2px b');
    expect(_evaluateCssCalcExpression('a calc(1px + 1px) b calc(1em + 2em) c')).toBe(
      'a 2px b 3em c',
    );
    expect(_evaluateCssCalcExpression('calc(\n1px \n* 2 \n* 1.5)')).toBe('3px');
    expect(_evaluateCssCalcExpression('calc(1/100)')).toBe('0.01');
    expect(_evaluateCssCalcExpression('calc(5/1000000)')).toBe('0.000005');
    expect(_evaluateCssCalcExpression('calc(5/100000)')).toBe('0.00005');
  });

  it('handles nested calc(), dip stripping, percentages, and optional percentBasis', () => {
    expect(_evaluateCssCalcExpression('calc(100 * .1)')).toBe('10');
    expect(_evaluateCssCalcExpression('calc(100dip * .1)')).toBe('10');
    expect(_evaluateCssCalcExpression('calc(100% / 2)')).toBe('50%');
    expect(_evaluateCssCalcExpression('calc(calc(10 * 10) * .1)')).toBe('10');
    expect(_evaluateCssCalcExpression('calc(100% * calc(1 / 2))')).toBe('50%');
    expect(_evaluateCssCalcExpression('calc(100% - 20px)')).toBe('calc(100% - 20px)');
    expect(_evaluateCssCalcExpression('calc(100% - 20px)', 200)).toBe('180px');
    expect(_evaluateCssCalcExpression('calc(asd3 * 1.25)')).toBe('calc(asd3 * 1.25)');
  });
});

/* ============================================================================
 * 3. Selector Parser, Specificity Calculator & Matcher
 * ============================================================================ */

describe('CSS Selector Parser, Specificity & Matcher', () => {
  it('computes accurate CSS specificity tuples including :not(), :is(), and :where()', () => {
    expect(calculateSpecificity('*')).toEqual([0, 0, 0]);
    expect(calculateSpecificity('Button')).toEqual([0, 0, 1]);
    expect(calculateSpecificity('.primary')).toEqual([0, 1, 0]);
    expect(calculateSpecificity('Button.primary:pressed')).toEqual([0, 2, 1]);
    expect(calculateSpecificity('#submit')).toEqual([1, 0, 0]);
    expect(calculateSpecificity('#form > StackLayout.row > Button[enabled]:highlighted')).toEqual([
      1, 3, 2,
    ]);
    expect(calculateSpecificity('Button:where(#myButton)')).toEqual([0, 0, 1]);
    expect(calculateSpecificity('Button:is(#myButton, .fallback)')).toEqual([1, 0, 1]);
    expect(calculateSpecificity('Button:not(#myButton)')).toEqual([1, 0, 1]);
  });

  it('unescapes CSS identifiers with punctuation and hex escapes', () => {
    expect(unescapeCssIdent('test-1\\/2')).toBe('test-1/2');
    expect(unescapeCssIdent('test-1\\:2')).toBe('test-1:2');
    expect(unescapeCssIdent('\\61 f')).toBe('af');
    expect(unescapeCssIdent('\\1F642')).toBe('\u{1F642}');
  });

  it('matches universal, case-insensitive type, class, escaped class, id, and comma lists', () => {
    const btn = new Button();
    btn.id = 'saveBtn';
    btn.className = 'primary test-1/2 \u{1F642}';

    expect(matchesSelector(btn, '*')).toBe(true);
    expect(matchesSelector(btn, 'button')).toBe(true);
    expect(matchesSelector(btn, 'BUTTON')).toBe(true);
    expect(matchesSelector(btn, 'Label')).toBe(false);
    expect(matchesSelector(btn, '.primary')).toBe(true);
    expect(matchesSelector(btn, '.test-1\\/2')).toBe(true);
    expect(matchesSelector(btn, '.\\1F642')).toBe(true);
    expect(matchesSelector(btn, '#saveBtn')).toBe(true);
    expect(matchesSelector(btn, 'Label, Button.primary')).toBe(true);
    expect(matchesSelector(btn, 'Button:not(#other)')).toBe(true);
    expect(matchesSelector(btn, 'Button:not(#saveBtn)')).toBe(false);
    expect(matchesSelector(btn, 'Button:is(#saveBtn, .none)')).toBe(true);
  });

  it('matches all CSS attribute selector operators', () => {
    const btn = new Button();
    (btn as any).testAttr = 'some flower';
    (btn as any).langAttr = 'en-US';
    (btn as any).flagAttr = true;

    expect(matchesSelector(btn, 'button[flagAttr]')).toBe(true);
    expect(matchesSelector(btn, 'button[missingAttr]')).toBe(false);
    expect(matchesSelector(btn, "button[testAttr='some flower']")).toBe(true);
    expect(matchesSelector(btn, "button[testAttr~='flower']")).toBe(true);
    expect(matchesSelector(btn, "button[testAttr~='flow']")).toBe(false);
    expect(matchesSelector(btn, "button[langAttr|='en']")).toBe(true);
    expect(matchesSelector(btn, "button[langAttr|='fr']")).toBe(false);
    expect(matchesSelector(btn, "button[testAttr^='some']")).toBe(true);
    expect(matchesSelector(btn, "button[testAttr$='flower']")).toBe(true);
    expect(matchesSelector(btn, "button[testAttr*='flow']")).toBe(true);
    expect(matchesSelector(btn, "button[testAttr*='FLOWER' i]")).toBe(true);
  });

  it('matches descendant, direct child, and sibling combinators', () => {
    const stack = new StackLayout();
    stack.id = 'rootStack';
    const wrap = new WrapLayout();
    wrap.className = 'wrapBox';
    const btn1 = new Button();
    btn1.id = 'b1';
    const btn2 = new Button();
    btn2.id = 'b2';
    btn2.className = 'innerBtn';
    const lbl = new Label();
    lbl.id = 'l1';

    stack.addChild(btn1);
    stack.addChild(wrap);
    stack.addChild(lbl);
    wrap.addChild(btn2);

    expect(matchesSelector(btn1, 'stacklayout button')).toBe(true);
    expect(matchesSelector(btn2, 'stacklayout button')).toBe(true);
    expect(matchesSelector(btn1, 'stacklayout > button')).toBe(true);
    expect(matchesSelector(btn2, 'stacklayout > button')).toBe(false);
    expect(matchesSelector(btn2, '#rootStack > .wrapBox > .innerBtn')).toBe(true);
    expect(matchesSelector(btn2, '#wrong > .wrapBox > .innerBtn')).toBe(false);
    expect(matchesSelector(lbl, 'wraplayout + label')).toBe(true);
    expect(matchesSelector(lbl, 'button + label')).toBe(false);
    expect(matchesSelector(lbl, 'button ~ label')).toBe(true);
    expect(parseSelector('button >')).toBeNull();
  });
});

/* ============================================================================
 * 4. Runtime CSS Engine: Cascade, ValueSource, Shorthands, @media
 * ============================================================================ */

describe('CssScope & Cascade Engine', () => {
  it('enforces specificity priority across all 6 rule orderings and :where() zero specificity', () => {
    const typeRule = 'button { color: blue; } ';
    const classRule = '.button-class { color: green; } ';
    const idRule = '#myButton { color: red; } ';

    const permutations = [
      typeRule + classRule + idRule,
      typeRule + idRule + classRule,
      classRule + typeRule + idRule,
      classRule + idRule + typeRule,
      idRule + typeRule + classRule,
      idRule + classRule + typeRule,
    ];

    for (const css of permutations) {
      const stack = new StackLayout();
      const b1 = new Button();
      const b2 = new Button();
      b2.className = 'button-class';
      const b3 = new Button();
      b3.className = 'button-class';
      b3.id = 'myButton';
      stack.addChild(b1);
      stack.addChild(b2);
      stack.addChild(b3);

      applyCss(stack, css);
      expect(b1.color).toBe('blue');
      expect(b2.color).toBe('green');
      expect(b3.color).toBe('red');
    }

    // :where(#myButton) has 0 specificity, so #myButton (1,0,0) beats Button:where(#myButton) (0,0,1)
    const stack = new StackLayout();
    const btn = new Button();
    btn.id = 'myButton';
    stack.addChild(btn);
    applyCss(stack, '#myButton { color: green; } Button:where(#myButton) { color: red; }');
    expect(btn.color).toBe('green');
  });

  it('enforces ValueSource precedence: default < inherited < css < local', () => {
    const stack = new StackLayout();
    const btn = new Button();
    stack.addChild(btn);

    // 1. Default
    expect(btn.color).toBeUndefined();

    // 2. Inherited beats default
    const scope = applyCss(stack, 'StackLayout { color: #FF0000; }');
    expect(btn.color).toBe('#FF0000');

    // 3. CSS on child beats inherited
    scope.css = 'StackLayout { color: #FF0000; } .blue { color: #0000FF; }';
    btn.className = 'blue';
    scope.apply(stack);
    expect(btn.color).toBe('#0000FF');

    // Removing class restores inherited
    btn.className = '';
    scope.apply(stack);
    expect(btn.color).toBe('#FF0000');

    // 4. Local script value beats CSS
    scope.css = 'button { color: red; }';
    scope.apply(stack);
    expect(btn.color).toBe('red');

    btn.color = '#00FF00';
    expect(btn.color).toBe('#00FF00');

    // Re-applying CSS does not clobber local override
    scope.apply(stack);
    expect(btn.color).toBe('#00FF00');

    // Unsetting local falls back to CSS
    btn.color = unsetValue as any;
    expect(btn.color).toBe('red');
  });

  it('applies shorthand properties (margin, padding), normal properties, and special class property', () => {
    const stack = new StackLayout();
    const lbl = new Label();
    stack.addChild(lbl);

    applyCss(
      stack,
      `
      StackLayout {
        orientation: horizontal;
        padding: 4 8 12 16;
        class: applied-class;
      }
      Label {
        margin: 10 20;
        font-size: 18;
      }
    `,
    );

    expect(stack.orientation).toBe('horizontal');
    expect(stack.paddingTop).toBe(4);
    expect(stack.paddingRight).toBe(8);
    expect(stack.paddingBottom).toBe(12);
    expect(stack.paddingLeft).toBe(16);
    expect(stack.className).toBe('applied-class');
    expect(lbl.marginTop).toBe(10);
    expect(lbl.marginRight).toBe(20);
    expect(lbl.marginBottom).toBe(10);
    expect(lbl.marginLeft).toBe(20);
    expect(lbl.fontSize).toBe(18);
  });

  it('evaluates @media and nested @media queries against mediaContext', () => {
    const stack = new StackLayout();
    const btn = new Button();
    btn.id = 'target';
    stack.addChild(btn);

    const css = `
      @media only screen and (orientation: portrait) {
        @media only screen and (max-width: 400) {
          Button#target { color: red; }
        }
      }
      @media only screen and (max-width: 300) {
        Button#target { background-color: yellow; }
      }
    `;

    applyCss(stack, css, {
      mediaContext: { width: 380, height: 800, orientation: 'portrait' },
    });
    expect(btn.color).toBe('red');
    expect(btn.backgroundColor).toBeUndefined();

    // Non-matching media context leaves properties unset
    const btn2 = new Button();
    btn2.id = 'target';
    applyCss(btn2, css, {
      mediaContext: { width: 600, height: 800, orientation: 'portrait' },
    });
    expect(btn2.color).toBeUndefined();
  });

  it('supports inline style replacement without clobbering fallback stylesheet rules', () => {
    const stack = new StackLayout();
    const btn = new Button();
    stack.addChild(btn);

    applyCss(stack, 'button { margin-top: 8; }');
    expect(btn.marginTop).toBe(8);

    applyInlineStyle(btn, 'color: red; margin-top: 20;');
    expect(btn.color).toBe('red');
    expect(btn.marginTop).toBe(20);

    // Replacing inline style unsets margin-top so it falls back to stylesheet `8`
    applyInlineStyle(btn, 'color: blue;');
    expect(btn.color).toBe('blue');
    expect(btn.marginTop).toBe(8);
  });

  it('resetCssValues clears CSS values while preserving local overrides', () => {
    const stack = new StackLayout();
    const btn = new Button();
    stack.addChild(btn);

    applyCss(stack, 'StackLayout { background-color: gray; } Button { color: red; font-size: 22; }');
    btn.fontSize = 30; // local override

    expect(stack.backgroundColor).toBe('gray');
    expect(btn.color).toBe('red');
    expect(btn.fontSize).toBe(30);

    resetCssValues(stack);
    expect(stack.backgroundColor).toBeUndefined();
    expect(btn.color).toBeUndefined();
    expect(btn.fontSize).toBe(30);
  });
});

/* ============================================================================
 * 5. CSS Custom Properties (`--var`) & Combined `calc(var(...))`
 * ============================================================================ */

describe('CSS Custom Properties (var) and calc() integration', () => {
  it('inherits CSS variables down the tree, resolves fallbacks, and supports inline overrides', () => {
    const stack = new StackLayout();
    const label = new Label();
    stack.addChild(label);

    const scope = new CssScope(`
      StackLayout.make-red { --accent: #FF0000; }
      StackLayout.make-blue { --accent: #0000FF; }
      StackLayout { background-color: var(--accent); }
      Label { background-color: var(--accent); color: black; }
    `);

    stack.className = 'make-red';
    scope.apply(stack);
    expect(getCssVariable(label, '--accent')).toBe('#FF0000');
    expect(stack.backgroundColor).toBe('#FF0000');
    expect(label.backgroundColor).toBe('#FF0000');
    expect(label.color).toBe('black');

    stack.className = 'make-blue';
    scope.apply(stack);
    expect(stack.backgroundColor).toBe('#0000FF');
    expect(label.backgroundColor).toBe('#0000FF');

    // Inline variable overrides stylesheet variable
    applyInlineStyle(stack, '--accent: #00FF00;');
    expect(stack.backgroundColor).toBe('#00FF00');
    expect(label.backgroundColor).toBe('#00FF00');

    // Clearing inline variable restores stylesheet variable
    applyInlineStyle(stack, '');
    scope.apply(stack);
    expect(stack.backgroundColor).toBe('#0000FF');
    expect(label.backgroundColor).toBe('#0000FF');
  });

  it('handles nested var() fallbacks and unresolved variables cleanly', () => {
    const stack = new StackLayout();
    const label = new Label();
    stack.addChild(label);

    const scope = new CssScope(`
      .defined { --c: blue; color: var(--c); }
      .defined-fallback { --c: blue; color: var(--c, red); }
      .undef-no-fallback { color: var(--missing); }
      .undef-with-fallback { color: var(--missing, red); }
      .undef-with-var-fallback { --fb: lime; color: var(--missing, var(--fb)); }
      .undef-nested-fallback { color: var(--missing, var(--also-missing, yellow)); }
    `);

    label.className = 'defined';
    scope.apply(stack);
    expect(label.color).toBe('blue');

    label.className = 'defined-fallback';
    scope.apply(stack);
    expect(label.color).toBe('blue');

    label.className = 'undef-no-fallback';
    scope.apply(stack);
    expect(label.color).toBeUndefined();

    label.className = 'undef-with-fallback';
    scope.apply(stack);
    expect(label.color).toBe('red');

    label.className = 'undef-with-var-fallback';
    scope.apply(stack);
    expect(label.color).toBe('lime');

    label.className = 'undef-nested-fallback';
    scope.apply(stack);
    expect(label.color).toBe('yellow');
  });

  it('evaluates nested calc() combined with forward-referenced CSS variables', () => {
    const stack = new StackLayout();
    const scope = new CssScope(`
      StackLayout {
        --factor-derived: calc(var(--factor-base) * 2);
        --factor-base: 0.25;
        width: calc(100% * var(--factor-derived));
      }
      StackLayout.fallback {
        width: calc(calc(var(--undef-var, 16) / 2) * 2);
      }
    `);

    scope.apply(stack);
    expect(stack.width).toBe('50%');

    stack.className = 'fallback';
    scope.apply(stack);
    expect(stack.width).toBe('16');
  });
});

/* ============================================================================
 * 6. CSS Wide Keywords (`initial`, `unset`, `revert`, `inherit`)
 * ============================================================================ */

describe('CSS Wide Keywords (initial, unset, revert, inherit)', () => {
  it('handles initial, unset, and revert on non-inherited properties', () => {
    const stack = new StackLayout();
    const btn = new Button();
    stack.addChild(btn);

    applyCss(stack, 'StackLayout { background-color: #FF0000; }');

    btn.backgroundColor = '#0000FF';
    expect(btn.backgroundColor).toBe('#0000FF');
    applyCssPropertyValue(btn, 'background-color', 'initial', 'local');
    expect(btn.backgroundColor).toBeUndefined();

    btn.backgroundColor = '#0000FF';
    applyCssPropertyValue(btn, 'background-color', 'unset', 'local');
    expect(btn.backgroundColor).toBeUndefined();

    btn.backgroundColor = '#0000FF';
    applyCssPropertyValue(btn, 'background-color', 'revert', 'local');
    expect(btn.backgroundColor).toBeUndefined();
  });

  it('distinguishes initial (blocks inheritance) from unset/revert (restores inherited) on InheritedCssProperty', () => {
    const stack = new StackLayout();
    const btn = new Button();
    stack.addChild(btn);

    applyCss(stack, 'StackLayout { color: #FF0000; font-size: 20; }');
    expect(btn.color).toBe('#FF0000');
    expect(btn.fontSize).toBe(20);

    // `initial` resets to defaultValue (`undefined` / `14`), blocking parent inheritance
    btn.color = '#0000FF';
    applyCssPropertyValue(btn, 'color', 'initial', 'local');
    expect(btn.color).toBeUndefined();

    applyCssPropertyValue(btn, 'font-size', 'initial', 'local');
    expect(btn.fontSize).toBe(14);

    // `unset` restores parent's inherited value
    btn.color = '#0000FF';
    applyCssPropertyValue(btn, 'color', 'unset', 'local');
    expect(btn.color).toBe('#FF0000');

    applyCssPropertyValue(btn, 'font-size', 'unset', 'local');
    expect(btn.fontSize).toBe(20);

    // `revert` restores lower layer (inherited here)
    btn.color = '#0000FF';
    applyCssPropertyValue(btn, 'color', 'revert', 'local');
    expect(btn.color).toBe('#FF0000');

    // `initial` via CSS stylesheet rule also blocks parent inheritance
    applyCss(stack, 'StackLayout { color: #FF0000; } Button { color: initial; }');
    expect(btn.color).toBeUndefined();

    // `unset` via CSS rule falls back to parent inherited color
    applyCss(stack, 'StackLayout { color: #FF0000; } Button { color: unset; }');
    expect(btn.color).toBe('#FF0000');
  });
});

/* ============================================================================
 * 7. Visual States & Pseudo-Classes
 * ============================================================================ */

describe('Visual States and Pseudo-Class Transitions', () => {
  it('switches states via goToVisualState and resets unstyled properties to normal/base rules', () => {
    const stack = new StackLayout();
    const btn = new Button();
    stack.addChild(btn);

    applyCss(
      stack,
      `
      button { color: orange; background-color: black; }
      button:hovered { color: red; background-color: orange; }
      button:pressed { color: white; background-color: black; }
    `,
    );

    expect(btn.color).toBe('orange');
    expect(btn.backgroundColor).toBe('black');

    goToVisualState(btn, 'hovered');
    expect(getPseudoClasses(btn).has('hovered')).toBe(true);
    expect(getPseudoClasses(btn).has('pressed')).toBe(false);
    expect(btn.color).toBe('red');
    expect(btn.backgroundColor).toBe('orange');

    goToVisualState(btn, 'pressed');
    expect(getPseudoClasses(btn).has('pressed')).toBe(true);
    expect(getPseudoClasses(btn).has('hovered')).toBe(false);
    expect(btn.color).toBe('white');
    expect(btn.backgroundColor).toBe('black');

    // Switching to a state with no rules reverts to base `button` rule
    goToVisualState(btn, 'focus');
    expect(btn.color).toBe('orange');
    expect(btn.backgroundColor).toBe('black');
  });

  it('supports additive visual states and addPseudoClass / deletePseudoClass', () => {
    const stack = new StackLayout();
    const btn = new Button();
    stack.addChild(btn);

    applyCss(
      stack,
      `
      button:hovered { color: red; background-color: orange; }
      button:pressed { color: white; }
      button:highlighted { font-size: 26; }
    `,
    );

    addVisualState(btn, 'hovered');
    expect(btn.color).toBe('red');
    expect(btn.backgroundColor).toBe('orange');

    addVisualState(btn, 'pressed');
    expect(getPseudoClasses(btn).has('hovered')).toBe(true);
    expect(getPseudoClasses(btn).has('pressed')).toBe(true);
    expect(btn.color).toBe('white');
    expect(btn.backgroundColor).toBe('orange');

    removeVisualState(btn, 'pressed');
    expect(btn.color).toBe('red');

    addPseudoClass(btn, 'highlighted');
    expect(btn.fontSize).toBe(26);

    deletePseudoClass(btn, 'highlighted');
    expect(btn.fontSize).toBe(14);
  });
});

/* ============================================================================
 * 8. Tagged Additional CSS & URL Resolution
 * ============================================================================ */

describe('addTaggedAdditionalCSS / removeTaggedAdditionalCSS & resolveFileNameFromUrl', () => {
  it('adds, overrides, and selectively removes tagged global stylesheets', () => {
    const label = new Label();
    label.id = 'tagged_label';
    const scope = new CssScope();

    expect(addTaggedAdditionalCSS('#tagged_label { color: #FF0000; }', 'red')).toBe(true);
    scope.apply(label);
    expect(label.color).toBe('#FF0000');

    expect(addTaggedAdditionalCSS('#tagged_label { color: #00FF00; }', 'green')).toBe(true);
    scope.reapply(label);
    expect(label.color).toBe('#00FF00');

    expect(removeTaggedAdditionalCSS('green')).toBe(true);
    scope.reapply(label);
    expect(label.color).toBe('#FF0000');

    expect(removeTaggedAdditionalCSS('red')).toBe(true);
    scope.reapply(label);
    expect(label.color).toBeUndefined();
  });

  it('resolves ~/, app:///, app://localhost/, relative, and tns_modules CSS URLs', () => {
    const alwaysExists = () => true;
    expect(resolveFileNameFromUrl('~/theme/core.css', 'app', alwaysExists)).toBe(
      'app/theme/core.css',
    );
    expect(resolveFileNameFromUrl('app:///theme/core.css', 'app', alwaysExists)).toBe(
      'app/theme/core.css',
    );
    expect(resolveFileNameFromUrl('app://localhost/theme/core.css', 'app', alwaysExists)).toBe(
      'app/theme/core.css',
    );
    expect(resolveFileNameFromUrl('theme/core.css', 'app', alwaysExists)).toBe(
      'app/theme/core.css',
    );

    const externalExists = (f: string) => f.includes('tns_modules');
    expect(resolveFileNameFromUrl('~/theme/core.css', 'app', externalExists)).toBe(
      'app/tns_modules/theme/core.css',
    );

    const viewsExists = (f: string) => f.includes('views');
    expect(
      resolveFileNameFromUrl('./common.css', 'app', viewsExists, 'app/views/main-page.css'),
    ).toBe('app/views/common.css');
    expect(
      resolveFileNameFromUrl('../common.css', 'app', viewsExists, 'app/views/shared/main-page.css'),
    ).toBe('app/views/common.css');

    expect(resolveFileNameFromUrl('~/missing.css', 'app', () => false)).toBeNull();
  });
});

/* ============================================================================
 * 9. @keyframes, CssAnimationParser, KeyframeAnimation & CssAnimationProperty
 * ============================================================================ */

describe('@keyframes, KeyframeAnimation & CssAnimationProperty', () => {
  function readFirstAnimation(css: string, className: string, mediaWidth?: number) {
    const scope = new StyleScope(css, mediaWidth !== undefined ? { width: mediaWidth } : undefined);
    const selectors = scope.query({ cssClasses: new Set([className]) });
    expect(selectors.length).toBeGreaterThan(0);
    return scope.getAnimations(selectors[0]!.ruleset)?.[0];
  }

  it('parses individual animation-* properties and animation shorthand (single & multiple)', () => {
    const anim1 = readFirstAnimation(
      `.test {
        animation-name: first;
        animation-duration: 4s;
        animation-timing-function: ease-in;
        animation-delay: 1.5;
        animation-iteration-count: 10;
        animation-direction: reverse;
        animation-fill-mode: forwards;
      }`,
      'test',
    );
    expect(anim1).toBeDefined();
    expect(anim1!.name).toBe('first');
    expect(anim1!.duration).toBe(4000);
    expect(anim1!.curve).toBe(CoreTypes.AnimationCurve.easeIn);
    expect(anim1!.delay).toBe(1500);
    expect(anim1!.iterations).toBe(10);
    expect(anim1!.isReverse).toBe(true);
    expect(anim1!.isForwards).toBe(true);

    const anim2 = readFirstAnimation(`.test { animation: second 0.2s ease-out 1s 2; }`, 'test');
    expect(anim2!.name).toBe('second');
    expect(anim2!.duration).toBe(200);
    expect(anim2!.curve).toBe(CoreTypes.AnimationCurve.easeOut);
    expect(anim2!.delay).toBe(1000);
    expect(anim2!.iterations).toBe(2);

    const bezier = readFirstAnimation(
      `.test { animation-timing-function: cubic-bezier(0.1, 1.0, 0.5, 0.5); }`,
      'test',
    );
    expect(bezier!.curve).toBeInstanceOf(CubicBezierAnimationCurve);
    const curve = bezier!.curve as CubicBezierAnimationCurve;
    expect([curve.x1, curve.y1, curve.x2, curve.y2]).toEqual([0.1, 1, 0.5, 0.5]);

    const scope = new StyleScope('.test { animation: one 0.2s ease-out 1 2, two 2s ease-in; }');
    const selector = scope.query({ cssClasses: new Set(['test']) })[0]!;
    const multi = scope.getAnimations(selector.ruleset)!;
    expect(multi).toHaveLength(2);
    expect(multi[0]!.name).toBe('one');
    expect(multi[0]!.curve).toBe(CoreTypes.AnimationCurve.easeOut);
    expect(multi[1]!.name).toBe('two');
    expect(multi[1]!.duration).toBe(2000);
    expect(multi[1]!.curve).toBe(CoreTypes.AnimationCurve.easeIn);
  });

  it('sorts unsorted multi-stop @keyframes and resolves per-keyframe curves', () => {
    const anim = readFirstAnimation(
      `.test { animation-name: pulse; animation-timing-function: ease-in; }
       @keyframes pulse {
         from { animation-timing-function: linear; opacity: 0; }
         20%, 60% { opacity: 0.5; }
         40%, 80% { opacity: 0.3; }
         to { opacity: 1; }
       }`,
      'test',
    )!;

    expect(anim.keyframes).toHaveLength(6);
    expect(anim.keyframes!.map((k) => k.duration)).toEqual([0, 0.2, 0.4, 0.6, 0.8, 1]);
    expect(anim.keyframes!.map((k) => k.declarations[0]?.value)).toEqual([0, 0.5, 0.3, 0.5, 0.3, 1]);
    expect(anim.keyframes![0]!.curve).toBe(CoreTypes.AnimationCurve.linear);
    expect(anim.keyframes![1]!.curve).toBeUndefined();

    const real = KeyframeAnimation.keyframeAnimationFromInfo(anim)!;
    expect(real.animations[1]!.curve).toBe(CoreTypes.AnimationCurve.linear);
    expect(real.animations[2]!.curve).toBe(CoreTypes.AnimationCurve.easeIn);
  });

  it('parses CSS transform functions in translate/rotate/scale order including radians', () => {
    const none = transformConverter('none');
    expect(none).toEqual({
      translate: { x: 0, y: 0 },
      rotate: { x: 0, y: 0, z: 0 },
      scale: { x: 1, y: 1 },
    });

    const combined = transformConverter('rotate(10) scaleX(5) translate(100, 200)');
    expect(Object.keys(combined)).toEqual(['translate', 'rotate', 'scale']);
    expect(combined.rotate.z).toBeCloseTo(10, 3);
    expect(combined.scale).toEqual({ x: 5, y: 1 });
    expect(combined.translate).toEqual({ x: 100, y: 200 });

    const rad = transformConverter('rotate(0.7853981634rad)');
    expect(rad.rotate.z).toBeCloseTo(45, 2);

    const scaleXY = transformConverter('scaleX(5) scaleY(10)');
    expect(scaleXY.scale).toEqual({ x: 5, y: 10 });

    const scaleSingle = transformConverter('scale(2)');
    expect(scaleSingle.scale).toEqual({ x: 2, y: 2 });

    const parsedDecls = CssAnimationParser.keyframesArrayFromCSS([
      {
        values: ['to'],
        declarations: [{ property: 'transform', value: 'translateX(5) translateY(10)' }],
      },
    ]);
    const [translate, rotate, scale] = parsedDecls[0]!.declarations;
    expect(translate?.property).toBe('translate');
    expect(translate?.value).toEqual({ x: 5, y: 10 });
    expect(rotate?.property).toBe('rotate');
    expect(scale?.property).toBe('scale');
  });

  it('respects @media guards on @keyframes rules', () => {
    const css = `
      .a { animation-name: mq1; }
      @media only screen and (max-width: 400) {
        @keyframes mq1 {
          from { opacity: 0; }
          to { opacity: 1; }
        }
      }
    `;
    const matching = readFirstAnimation(css, 'a', 400)!;
    expect(matching.keyframes).toHaveLength(2);

    const nonMatching = readFirstAnimation(css, 'a', 500)!;
    expect(nonMatching.keyframes).toBeNull();
  });

  it('supports CssAnimationProperty precedence (default < css < local < keyframe) and playback hooks', async () => {
    class AnimatedBox extends View {
      declare customScale: number;
    }

    const customScaleProperty = new CssAnimationProperty<AnimatedBox, number>({
      name: 'customScale',
      cssName: 'custom-scale',
      defaultValue: 1,
      valueConverter: (v) => Number.parseFloat(v),
    });
    customScaleProperty.register(AnimatedBox);

    const box = new AnimatedBox();
    expect(box.customScale).toBe(1);

    customScaleProperty.setCssValue(box, '2');
    expect(box.customScale).toBe(2);

    box.customScale = 3; // local beats css
    expect(box.customScale).toBe(3);

    customScaleProperty.setKeyframeValue(box, 5); // keyframe beats local
    expect(box.customScale).toBe(5);

    customScaleProperty.setKeyframeValue(box, unsetValue); // falls back to local
    expect(box.customScale).toBe(3);

    box.customScale = unsetValue as any; // falls back to css
    expect(box.customScale).toBe(2);

    customScaleProperty.setCssValue(box, unsetValue); // falls back to default
    expect(box.customScale).toBe(1);

    // KeyframeAnimation immediate playback with hooks & forwards fill-mode
    const scope = new StyleScope(`
      @keyframes fadeIn {
        from { opacity: 0; background-color: red; }
        to { opacity: 1; background-color: green; }
      }
      .anim {
        animation-name: fadeIn;
        animation-duration: 10ms;
        animation-fill-mode: forwards;
      }
    `);

    const label = new Label();
    label.className = 'anim';
    const sel = scope.query(label as any)[0]!;
    const animInfo = scope.getAnimations(sel.ruleset)![0]!;
    const kfAnim = KeyframeAnimation.keyframeAnimationFromInfo(animInfo)!;

    const visited: number[] = [];
    let completed = false;
    await kfAnim.play(label, {
      immediate: true,
      onKeyframe: (_view, _frame, idx) => visited.push(idx),
      onComplete: () => {
        completed = true;
      },
    });

    expect(visited).toEqual([0, 1]);
    expect(completed).toBe(true);
    expect(label.opacity).toBe(1);
    expect(label.backgroundColor).toBe('green');
  });

  it('supports async timer-based KeyframeAnimation play/cancel and !important/invalid CSS resilience', async () => {
    const scope = new StyleScope(`
      @keyframes blink {
        from { opacity: 0.2; }
        to { opacity: 0.9; }
      }
      .blink {
        animation-name: blink;
        animation-duration: 50ms;
      }
      #impBtn { color: blue; }
      Button { color: red !important; margin-top: invalid; font-size: 21; }
    `);

    const btn = new Button();
    btn.id = 'impBtn';
    scope.apply(btn);
    expect(btn.color).toBe('red');
    expect(btn.fontSize).toBe(21);

    const kfInfo = scope.getKeyframeAnimationWithName('blink')!;
    kfInfo.duration = 50;
    const kfAnim = KeyframeAnimation.keyframeAnimationFromInfo(kfInfo)!;
    let cancelled = false;
    const playPromise = kfAnim.play(btn, {
      onCancel: () => {
        cancelled = true;
      },
    });
    expect(kfAnim.isPlaying).toBe(true);
    kfAnim.cancel();
    await playPromise;
    expect(kfAnim.isPlaying).toBe(false);
    expect(cancelled).toBe(true);
  });
});
