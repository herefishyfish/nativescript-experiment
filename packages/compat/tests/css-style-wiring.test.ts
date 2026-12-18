import { afterEach, describe, expect, it } from 'vitest';
import { registerModule, unregisterModule } from '../src/builder/module-name-resolver.js';
import {
  CompatColor,
  CssScope,
  Font,
  FontStyle,
  FontWeight,
  LinearGradient,
  Style,
  ValueSource,
  addTaggedAdditionalCSS,
  clearTaggedAdditionalCSS,
  parseFont,
  parseFontFamily,
  removeTaggedAdditionalCSS,
  setColorConstructor,
  setCssFileLoader,
} from '../src/css/index.js';
import { StackLayout } from '../src/layouts/stack-layout.js';
import { ActionBar } from '../src/navigation/action-bar.js';
import { Page } from '../src/navigation/page.js';
import { unsetValue } from '../src/properties.js';
import {
  View,
  ViewBase,
  _rootModalViews,
  eachDescendant,
  getViewById,
} from '../src/view.js';
import { Button, Label } from '../src/widgets.js';

afterEach(() => {
  clearTaggedAdditionalCSS();
  setCssFileLoader(null);
  setColorConstructor(null);
  _rootModalViews.length = 0;
});

describe('Font', () => {
  it('supports Font.default, immutable with* builders, parsing, and equality', () => {
    const def = Font.default;
    expect(def.fontFamily).toBeUndefined();
    expect(def.fontStyle).toBe(FontStyle.NORMAL);
    expect(def.fontWeight).toBe(FontWeight.NORMAL);
    expect(def.isBold).toBe(false);
    expect(def.isItalic).toBe(false);

    const f1 = def
      .withFontFamily("'Helvetica Neue', Arial, sans-serif")
      .withFontSize(18)
      .withFontStyle(FontStyle.ITALIC)
      .withFontWeight(FontWeight.BOLD)
      .withFontScale(1.25);

    expect(f1.fontFamily).toBe("'Helvetica Neue', Arial, sans-serif");
    expect(f1.fontSize).toBe(18);
    expect(f1.fontStyle).toBe('italic');
    expect(f1.fontWeight).toBe('bold');
    expect(f1.fontScale).toBe(1.25);
    expect(f1.isBold).toBe(true);
    expect(f1.isItalic).toBe(true);
    expect(def.fontSize).toBeUndefined(); // immutable

    const f2 = new Font("'Helvetica Neue', Arial, sans-serif", 18, 'italic', 'bold', 1.25);
    expect(Font.equals(f1, f2)).toBe(true);
    expect(f1.equals(f2)).toBe(true);
    expect(f1.equals(def)).toBe(false);

    expect(parseFontFamily("'Open Sans', \"Roboto\", sans-serif")).toEqual([
      'Open Sans',
      'Roboto',
      'sans-serif',
    ]);

    const parsed = parseFont('italic bold 16px/24px "Helvetica Neue", sans-serif');
    expect(parsed.fontStyle).toBe('italic');
    expect(parsed.fontWeight).toBe('bold');
    expect(parsed.fontSize).toBe('16px');
    expect(parsed.lineHeight).toBe('24px');
    expect(parsed.fontFamily).toBe('"Helvetica Neue", sans-serif');
  });
});

describe('LinearGradient', () => {
  it('parses CSS linear-gradient strings, angles, directions, and structured AST input', () => {
    const g1 = LinearGradient.parse('linear-gradient(45deg, red 0%, #00ff00 50%, rgb(0, 0, 255) 100%)');
    expect(g1.angle).toBe(45);
    expect(g1.colorStops).toHaveLength(3);
    expect(g1.colorStops[0]!.color.hex).toBe('#FF0000');
    expect(g1.colorStops[0]!.offset).toEqual({ value: 0, unit: '%' });
    expect(g1.colorStops[1]!.color.hex).toBe('#00FF00');
    expect(g1.colorStops[1]!.offset).toEqual({ value: 0.5, unit: '%' });
    expect(g1.colorStops[2]!.color.hex).toBe('#0000FF');
    expect(g1.colorStops[2]!.offset).toEqual({ value: 1, unit: '%' });

    const gRight = LinearGradient.parse('linear-gradient(to right, red, blue)');
    expect(gRight.angle).toBe(90);
    expect(gRight.colorStops).toHaveLength(2);
    expect(gRight.colorStops[0]!.color.hex).toBe('#FF0000');
    expect(gRight.colorStops[1]!.color.hex).toBe('#0000FF');

    const gBottomLeft = LinearGradient.parse('linear-gradient(to bottom left, #112233, #445566)');
    expect(gBottomLeft.angle).toBe(225);

    const gAst = LinearGradient.parse({
      angle: 90,
      colors: [{ color: 'red' }, { color: 'blue' }],
    });
    expect(LinearGradient.equals(gRight, gAst)).toBe(true);
    expect(gRight.equals(g1)).toBe(false);
  });

  it('wires linear-gradient into view.style.backgroundImage and style.backgroundInternal', () => {
    const box = new StackLayout();
    box.style.backgroundImage = 'linear-gradient(to bottom, #ff0000, #0000ff)';
    expect(box.style.linearGradient).toBeInstanceOf(LinearGradient);
    expect(box.style.linearGradient?.angle).toBe(180);
    expect(box.style.backgroundInternal.image).toBeInstanceOf(LinearGradient);
  });
});

describe('Style & View.style wiring', () => {
  it('lazily creates Style, enforces read-only non-string assignment, and supports inline strings', () => {
    const btn = new Button();
    const style = btn.style;
    expect(style).toBeInstanceOf(Style);
    expect(btn.style).toBe(style);
    expect(style.view).toBe(btn);
    expect(style.toString()).toContain('.style');

    expect(() => {
      (btn as unknown as { style: unknown }).style = {};
    }).toThrow('View.style property is read-only.');

    btn.style = 'color: red; background-color: #00ff00; font-size: 20;';
    expect(btn.style.color?.hex).toBe('#FF0000');
    expect(btn.style.backgroundColor?.hex).toBe('#00FF00');
    expect(btn.style.fontSize).toBe(20);
    expect(btn.style.cssText).toBe('color: red; background-color: #00ff00; font-size: 20;');

    // Replacing inline style via cssText updates declarations
    btn.style.cssText = 'color: blue;';
    expect(btn.style.color?.hex).toBe('#0000FF');
    expect(btn.style.backgroundColor).toBeUndefined();
  });

  it('forwards CSS properties, shorthands, percent edges, kebab aliases, and suppresses equal color notifications', () => {
    const view = new StackLayout();
    const events: string[] = [];
    view.style.on('colorChange', () => events.push('color'));

    view.style.color = '#ff0000';
    expect(view.style.color?.hex).toBe('#FF0000');
    expect(events).toEqual(['color']);

    // Equivalent color in different format should NOT re-fire colorChange
    view.style.color = 'rgb(255, 0, 0)';
    expect(events).toEqual(['color']);

    view.style.color = 'blue';
    expect(view.style.color?.hex).toBe('#0000FF');
    expect(events).toEqual(['color', 'color']);

    // Kebab-case alias access
    (view.style as unknown as Record<string, unknown>)['background-color'] = 'rgb(255 0 0 / 1)';
    expect(view.style.backgroundColor?.hex).toBe('#FF0000');

    // background: none -> transparent
    view.style.background = 'none';
    expect(view.style.backgroundColor?.argb).toBe(0);

    // Data URI background-image -> backgroundInternal.image defined
    view.style.backgroundImage = "url('data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAABAAAAAQ')";
    expect(view.style.backgroundInternal.image).toBeDefined();

    // 4-edge shorthands & percentage margins
    view.style.borderWidth = '1 2dip 3 4dip';
    expect(view.style.borderWidth).toBe('1 2 3 4');
    expect(view.style.borderTopWidth).toBe(1);
    expect(view.style.borderRightWidth).toBe(2);
    expect(view.style.borderBottomWidth).toBe(3);
    expect(view.style.borderLeftWidth).toBe(4);

    view.style.borderRadius = '20dip';
    expect(view.style.borderRadius).toBe(20);

    view.style.margin = '5%';
    expect(view.style.margin).toEqual({ value: 0.05, unit: '%' });
    expect(view.style.marginTop).toEqual({ value: 0.05, unit: '%' });

    view.style.margin = '1 2% 3 4dip';
    expect(view.style.margin).toBe('1 2% 3 4');

    // Font shorthand & fontInternal
    view.style.font = 'italic bold 16 Arial';
    expect(view.style.fontStyle).toBe('italic');
    expect(view.style.fontWeight).toBe('bold');
    expect(view.style.fontSize).toBe(16);
    expect(view.style.fontFamily).toBe('Arial');
    expect(view.style.fontInternal.isBold).toBe(true);
    expect(view.style.fontInternal.isItalic).toBe(true);
    expect(view.style.fontInternal.fontSize).toBe(16);
  });

  it('tracks ValueSource precedence (Default < Inherited < Css < Local) and unsetValue fallback', () => {
    const page = new Page();
    const stack = new StackLayout();
    const btn = new Button();
    stack.addChild(btn);
    page.content = stack;

    expect(btn.style.getValueSource('color')).toBe(ValueSource.Default);
    expect(btn.style.color).toBeUndefined();

    // Inherited > Default
    page.css = 'StackLayout { color: #FF0000; }';
    expect(btn.style.getValueSource('color')).toBe(ValueSource.Inherited);
    expect(btn.style.color?.hex).toBe('#FF0000');

    // Css > Inherited
    page.css = 'StackLayout { color: #FF0000; } .blue { color: #0000FF; }';
    btn.className = 'blue';
    expect(btn.style.getValueSource('color')).toBe(ValueSource.Css);
    expect(btn.style.color?.hex).toBe('#0000FF');

    // Local > Css
    btn.style.color = '#00FF00';
    expect(btn.style.getValueSource('color')).toBe(ValueSource.Local);
    expect(btn.style.color?.hex).toBe('#00FF00');

    // Unset Local -> falls back to Css
    btn.style.color = unsetValue;
    expect(btn.style.getValueSource('color')).toBe(ValueSource.Css);
    expect(btn.style.color?.hex).toBe('#0000FF');

    // Remove class -> falls back to Inherited
    btn.className = '';
    expect(btn.style.getValueSource('color')).toBe(ValueSource.Inherited);
    expect(btn.style.color?.hex).toBe('#FF0000');
  });

  it('supports CSS-wide keywords (initial, unset, revert, inherit) on view and view.style', () => {
    const page = new Page();
    const stack = new StackLayout();
    const btn = new Button();
    stack.addChild(btn);
    page.content = stack;

    page.css = 'StackLayout { color: #FF0000; background-color: #FF0000; }';

    // Non-inherited property: initial, unset, revert, inherit all clear to undefined
    for (const kw of ['initial', 'unset', 'revert', 'inherit'] as const) {
      btn.style.backgroundColor = '#0000FF';
      expect(btn.style.backgroundColor?.hex).toBe('#0000FF');
      (btn as unknown as { backgroundColor: string }).backgroundColor = kw;
      expect(btn.backgroundColor).toBeUndefined();
      expect(btn.style.backgroundColor).toBeUndefined();
    }

    // Inherited property: initial -> undefined; unset/revert/inherit -> inherited #FF0000
    btn.style.color = '#0000FF';
    expect(btn.style.color?.hex).toBe('#0000FF');
    (btn as unknown as { color: string }).color = 'initial';
    expect(btn.color).toBeUndefined();
    expect(btn.style.color).toBeUndefined();

    for (const kw of ['unset', 'revert', 'inherit'] as const) {
      btn.style.color = '#0000FF';
      expect(btn.style.color?.hex).toBe('#0000FF');
      (btn as unknown as { color: string }).color = kw;
      expect(btn.style.color?.hex).toBe('#FF0000');
    }
  });

  it('adopts a custom external Color constructor when registered', () => {
    class MockColor extends CompatColor {
      readonly isMock = true;
    }
    setColorConstructor(MockColor as unknown as new (v: string | number) => CompatColor);

    const lbl = new Label();
    lbl.style.color = '#123456';
    expect(lbl.style.color).toBeInstanceOf(MockColor);
    expect(lbl.style.color?.hex).toBe('#123456');
  });
});

describe('ViewBase CSS classes, visual states, traversal, and layoutChangedEvent', () => {
  it('syncs cssClasses with className/cssClass and preserves system classes across unset', () => {
    const view = new Button();
    expect(view.cssType).toBe('button');
    expect(view.typeName).toBe('Button');

    view._addSystemCssClass('ns-root');
    view._addSystemCssClass('ns-android');
    view.className = 'primary large';

    expect(view.cssClasses.has('ns-root')).toBe(true);
    expect(view.cssClasses.has('ns-android')).toBe(true);
    expect(view.cssClasses.has('primary')).toBe(true);
    expect(view.cssClasses.has('large')).toBe(true);

    view.cssClass = 'secondary';
    expect(view.cssClasses.has('primary')).toBe(false);
    expect(view.cssClasses.has('secondary')).toBe(true);
    expect(view.cssClasses.has('ns-root')).toBe(true);

    view.className = unsetValue;
    expect(view.className).toBe('');
    expect(view.cssClasses.has('secondary')).toBe(false);
    expect(view.cssClasses.has('ns-root')).toBe(true);

    view._removeSystemCssClass('ns-root');
    expect(view.cssClasses.has('ns-root')).toBe(false);
  });

  it('supports visual states and pseudo-classes with defaultVisualState = normal', () => {
    const page = new Page();
    const btn = new Button();
    page.content = btn;
    page.css =
      'button { color: orange; background-color: black; } ' +
      'button:hovered { color: red; background-color: orange; } ' +
      'button:pressed { color: white; }';

    expect(btn.defaultVisualState).toBe('normal');
    expect(btn.cssPseudoClasses.has('normal')).toBe(true);
    expect(btn.style.color?.name).toBe('orange');

    // Additive visual states (_addVisualState / _removeVisualState)
    btn._addVisualState('hovered');
    expect(btn.cssPseudoClasses.has('hovered')).toBe(true);
    expect(btn.cssPseudoClasses.has('normal')).toBe(false);
    expect(btn.style.color?.name).toBe('red');
    expect(btn.style.backgroundColor?.name).toBe('orange');

    btn._addVisualState('pressed');
    expect(btn.cssPseudoClasses.has('hovered')).toBe(true);
    expect(btn.cssPseudoClasses.has('pressed')).toBe(true);
    expect(btn.style.color?.name).toBe('white');
    expect(btn.style.backgroundColor?.name).toBe('orange');

    btn._removeVisualState('pressed');
    btn._removeVisualState('hovered');
    expect(btn.cssPseudoClasses.has('normal')).toBe(true);
    expect(btn.style.color?.name).toBe('orange');
    expect(btn.style.backgroundColor?.name).toBe('black');

    // Exclusive visual state transition (goToVisualState)
    btn.goToVisualState('hovered');
    expect(btn.cssPseudoClasses.has('hovered')).toBe(true);
    expect(btn.style.color?.name).toBe('red');

    // Going to a state with no rule falls back to base selector rules
    btn.goToVisualState('disabled');
    expect(btn.cssPseudoClasses.has('disabled')).toBe(true);
    expect(btn.cssPseudoClasses.has('hovered')).toBe(false);
    expect(btn.style.color?.name).toBe('orange');

    // Direct addPseudoClass / deletePseudoClass
    btn.addPseudoClass('active');
    expect(btn.cssPseudoClasses.has('active')).toBe(true);
    btn.deletePseudoClass('active');
    expect(btn.cssPseudoClasses.has('active')).toBe(false);
  });

  it('supports eachDescendant, getViewById (instance & standalone), and _rootModalViews', () => {
    const page = new Page();
    const stack = new StackLayout();
    stack.id = 'rootStack';
    const lbl = new Label();
    lbl.id = 'targetLabel';
    const btn = new Button();
    btn.id = 'targetBtn';
    stack.addChild(lbl);
    stack.addChild(btn);
    page.content = stack;

    const visited: ViewBase[] = [];
    eachDescendant(page, (v) => {
      visited.push(v);
      return true;
    });
    expect(visited).toEqual([stack, lbl, btn]);

    // Early termination
    let count = 0;
    page.eachDescendant(() => {
      count++;
      return false;
    });
    expect(count).toBe(1);

    expect(page.getViewById('targetLabel')).toBe(lbl);
    expect(getViewById(page, 'targetBtn')).toBe(btn);
    expect(getViewById(page, 'missing')).toBeUndefined();

    expect(Array.isArray(_rootModalViews)).toBe(true);
    _rootModalViews.push(page);
    expect(_rootModalViews).toContain(page);
  });

  it('fires layoutChangedEvent inside layout() only when bounds change with isLayoutValid=false during callback', () => {
    const stack = new StackLayout();
    const btn = new Button();
    btn.width = 120;
    btn.height = 40;
    stack.addChild(btn);

    let callCount = 0;
    let isValidInsideCallback: boolean | undefined;
    let widthInsideCallback = 0;

    btn.on(ViewBase.layoutChangedEvent, (args) => {
      callCount++;
      const target = args.object as View;
      isValidInsideCallback = target.isLayoutValid;
      widthInsideCallback = target.getActualSize().width;
    });

    stack.layout(0, 0, 300, 200);
    expect(callCount).toBe(1);
    expect(isValidInsideCallback).toBe(false);
    expect(widthInsideCallback).toBe(120);
    expect(btn.isLayoutValid).toBe(true);
    expect(stack.isLayoutValid).toBe(true);

    // Identical layout bounds should NOT re-fire layoutChanged
    stack.layout(0, 0, 300, 200);
    expect(callCount).toBe(1);

    // Transform changes should NOT invalidate layout or fire layoutChanged
    btn.translateX = 25;
    btn.translateY = 10;
    btn.rotate = 45;
    expect(btn.isLayoutValid).toBe(true);
    stack.layout(0, 0, 300, 200);
    expect(callCount).toBe(1);

    // Changing bounds DOES re-fire layoutChanged with isLayoutValid=false inside listener
    btn.width = 180;
    expect(btn.isLayoutValid).toBe(false);
    expect(stack.isLayoutValid).toBe(false);
    stack.layout(0, 0, 300, 200);
    expect(callCount).toBe(2);
    expect(isValidInsideCallback).toBe(false);
    expect(widthInsideCallback).toBe(180);
    expect(btn.isLayoutValid).toBe(true);
  });
});

describe('Page + CssScope integration', () => {
  it('applies page.css and page.addCss to existing views, ActionBar, and newly added children', () => {
    const page = new Page();
    expect(page.styleScope).toBeInstanceOf(CssScope);

    const actionBar = new ActionBar();
    page.actionBar = actionBar;

    const stack = new StackLayout();
    const btn = new Button();
    btn.className = 'primary';
    stack.addChild(btn);
    page.content = stack;

    page.css = `
      ActionBar { background-color: #112233; }
      StackLayout { orientation: horizontal; }
      Button.primary { color: red; }
    `;
    expect(actionBar.style.backgroundColor?.hex).toBe('#112233');
    expect(stack.orientation).toBe('horizontal');
    expect(btn.style.color?.hex).toBe('#FF0000');

    // Adding a child after page.css is set automatically styles it
    const lateBtn = new Button();
    lateBtn.className = 'primary';
    stack.addChild(lateBtn);
    expect(lateBtn.style.color?.hex).toBe('#FF0000');

    // page.addCss appends rules without clobbering existing rules
    page.addCss('.accent { background-color: #00FF00; }');
    lateBtn.className = 'primary accent';
    expect(lateBtn.style.color?.hex).toBe('#FF0000');
    expect(lateBtn.style.backgroundColor?.hex).toBe('#00FF00');

    // Escaped CSS class names
    page.addCss('.test-1\\/2, .test-1\\:2, .\\61 f { color: blue; }');
    lateBtn.className = 'test-1/2';
    expect(lateBtn.style.color?.hex).toBe('#0000FF');
    lateBtn.className = 'test-1:2';
    expect(lateBtn.style.color?.hex).toBe('#0000FF');
    lateBtn.className = 'af';
    expect(lateBtn.style.color?.hex).toBe('#0000FF');
  });

  it('resolves @import rules for styles and @keyframes via CssFileLoader and registered modules (with cycle protection)', () => {
    const files: Record<string, string> = {
      'ui/animation/test-page.css': `
        @keyframes importedBounce {
          from { opacity: 0.2; }
          to { opacity: 1; }
        }
        .animated {
          animation-name: importedBounce;
          animation-duration: 0.1s;
          color: #00AA00;
        }
      `,
      'ui/animation/cycle-a.css': `
        @import 'ui/animation/cycle-b.css';
        .from-a { color: #FF0000; }
      `,
      'ui/animation/cycle-b.css': `
        @import 'ui/animation/cycle-a.css';
        .from-b { background-color: #0000FF; }
      `,
    };

    setCssFileLoader((requestedPath) => {
      const normalized = requestedPath.replace(/^~\//, '');
      const content = files[normalized];
      return content !== undefined ? { content, resolvedPath: normalized } : null;
    });

    const page = new Page();
    const lbl = new Label();
    lbl.className = 'animated';
    page.content = lbl;

    page.css = `@import 'ui/animation/test-page.css';`;
    expect(lbl.style.color?.hex).toBe('#00AA00');

    const kfInfo = page.getKeyframeAnimationWithName('importedBounce');
    expect(kfInfo).not.toBeNull();
    expect(kfInfo?.name).toBe('importedBounce');
    expect(kfInfo?.keyframes?.length).toBe(2);

    // Loading the page runs matching CSS keyframe animations
    page.onLoaded();
    expect(lbl.opacity).toBe(1);

    // Circular @import does not infinite-loop
    const cyclePage = new Page();
    const box = new StackLayout();
    box.className = 'from-a from-b';
    cyclePage.content = box;
    cyclePage.addCssFile('ui/animation/cycle-a.css');
    expect(box.style.color?.hex).toBe('#FF0000');
    expect(box.style.backgroundColor?.hex).toBe('#0000FF');

    // changeCssFile replaces previous CSS files
    cyclePage.changeCssFile('ui/animation/test-page.css');
    expect(cyclePage.getCssFiles()).toEqual(['ui/animation/test-page.css']);
    expect(box.style.color).toBeUndefined();
    expect(cyclePage.getKeyframeAnimationWithName('importedBounce')).not.toBeNull();

    // Also works through module-name-resolver when no custom loader is set
    setCssFileLoader(null);
    registerModule('theme/custom.css', () => '.mod-styled { color: #ABCDEF; }');
    try {
      const modPage = new Page();
      const modLabel = new Label();
      modLabel.className = 'mod-styled';
      modPage.content = modLabel;
      modPage.addCssFile('theme/custom.css');
      expect(modLabel.style.color?.hex).toBe('#ABCDEF');
    } finally {
      unregisterModule('theme/custom.css');
    }
  });

  it('matches @media keyframes against default 1920x1080 portrait metrics and ignores non-matching @media', () => {
    const page = new Page();
    page.css = `
      @media screen and (min-width: 1000px) {
        @keyframes matchingMediaAnim {
          from { opacity: 0; }
          to { opacity: 1; }
        }
      }
      @media screen and (min-width: 5000px) {
        @keyframes ignoredMediaAnim {
          from { opacity: 0; }
          to { opacity: 1; }
        }
      }
      @media screen and (orientation: landscape) {
        @media screen and (min-width: 100px) {
          @keyframes ignoredNestedAnim {
            from { opacity: 0; }
            to { opacity: 1; }
          }
        }
      }
    `;

    expect(page.getKeyframeAnimationWithName('matchingMediaAnim')).not.toBeNull();
    expect(page.getKeyframeAnimationWithName('ignoredMediaAnim')).toBeNull();
    expect(page.getKeyframeAnimationWithName('ignoredNestedAnim')).toBeNull();
  });

  it('applies and removes application-wide tagged CSS and tolerates invalid declarations', () => {
    const page = new Page();
    const stack = new StackLayout();
    const lbl = new Label();
    lbl.className = 'app-tagged';
    stack.addChild(lbl);
    page.content = stack;

    addTaggedAdditionalCSS('.app-tagged { color: #FF0000; width: definitely-invalid; }', 'tag-1');
    page._onCssStateChange();
    expect(lbl.style.color?.hex).toBe('#FF0000');
    expect(lbl.width).toBe('auto');

    // Newly added child automatically picks up application CSS
    const lbl2 = new Label();
    lbl2.className = 'app-tagged';
    stack.addChild(lbl2);
    expect(lbl2.style.color?.hex).toBe('#FF0000');

    removeTaggedAdditionalCSS('tag-1');
    page._onCssStateChange();
    expect(lbl.style.color).toBeUndefined();
    expect(lbl2.style.color).toBeUndefined();
  });
});
