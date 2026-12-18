import { afterEach, describe, expect, it } from 'vitest';
import { Color } from '@ns-experiment/core';
import {
  CompatColor,
  CssScope,
  addTaggedAdditionalCSS,
  clearTaggedAdditionalCSS,
  setColorConstructor,
  type ExternalColorConstructor,
} from '../src/css/index.js';
import {
  ActionBar,
  FadeTransition,
  FlipTransition,
  Frame,
  ModalTransition,
  Page,
  PageTransition,
  SharedTransition,
  SharedTransitionAnimationType,
  SharedTransitionHelper,
  SlideTransition,
  TabView,
  TabViewItem,
  Transition,
} from '../src/navigation/index.js';
import {
  DOMNode,
  ViewNode,
  attachCSSInspectorCommandCallbacks,
  attachDOMInspectorCommandCallbacks,
  attachDOMInspectorEventCallbacks,
  type InspectorCommands,
  type InspectorEvents,
} from '../src/debugger/devtools-elements.js';
import { StackLayout } from '../src/layouts/stack-layout.js';
import { unsetValue } from '../src/properties.js';
import { View } from '../src/view.js';
import { Button, Label, Slider, TextView, textProperty } from '../src/widgets.js';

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

afterEach(() => {
  setColorConstructor(null);
  clearTaggedAdditionalCSS();
  cleanupFrames();
});

describe('Wave 5 CSS styling, color-mix, keywords, and animation parity', () => {
  it('evaluates W3C CSS Color 5 color-mix() across srgb, hsl, lab, lch, and rejects invalid color spaces', () => {
    expect(
      new CompatColor('color-mix(in lch longer hue, hsl(200deg 50% 80%), coral)').toRgbString(),
    ).toBe('rgba(136, 202, 134, 1.00)');
    expect(
      new CompatColor('color-mix(in hsl, hsl(200 50 80), coral 80%)').toRgbString(),
    ).toBe('rgba(247, 103, 149, 1.00)');
    expect(
      new CompatColor('color-mix(in srgb, plum, #f00)').toRgbString(),
    ).toBe('rgba(238, 80, 110, 1.00)');
    expect(
      new CompatColor('color-mix(in lab, plum 60%, #f00 50%)').toRgbString(),
    ).toBe('rgba(247, 112, 125, 1.00)');
    expect(() => new CompatColor('color-mix(in --swop5c, red, blue)')).toThrow(
      /^Invalid color: color-mix\(in --swop5c, red, blue\)$/,
    );
  });

  it('materializes Color instances for CSS rules, inherited CSS keywords, and keyframe animations when external Color ctor is set', () => {
    setColorConstructor(Color as unknown as ExternalColorConstructor);

    const page = new Page();
    const stack = new StackLayout();
    const btn = new Button();
    page.css = 'StackLayout { color: #FF0000; } button { background-color: red; }';
    page.content = stack;
    stack.addChild(btn);

    expect(btn.backgroundColor).toBeInstanceOf(Color);
    expect((btn.backgroundColor as Color).hex).toBe('#FF0000');

    // Inherited keywords (`initial`, `unset`, `revert`, `inherit`)
    btn.color = new Color('#0000FF');
    expect((btn.color as Color).hex).toBe('#0000FF');
    (btn as unknown as { color: string }).color = 'initial';
    expect(btn.color).toBeUndefined();

    for (const kw of ['unset', 'revert', 'inherit'] as const) {
      btn.color = new Color('#0000FF');
      (btn as unknown as { color: string }).color = kw;
      expect(btn.color).toBeInstanceOf(Color);
      expect((btn.color as Color).hex).toBe('#FF0000');
    }

    // Keyframe animation materializes `#008000` Color instance
    const animLabel = new Label();
    page.css = `@keyframes k { from { background-color: red; } to { background-color: green; } }
      .l { animation-name: k; animation-duration: 0.1s; animation-fill-mode: forwards; }`;
    stack.addChild(animLabel);
    page.onLoaded();
    animLabel.className = 'l';
    expect(animLabel.backgroundColor).toBeInstanceOf(Color);
    expect((animLabel.backgroundColor as Color).equals(new Color('green'))).toBe(true);
  });

  it('delegates auto-created empty scopes to ancestor explicit scopes and preserves nested element scopes', () => {
    setColorConstructor(Color as unknown as ExternalColorConstructor);
    addTaggedAdditionalCSS('.app-rule { opacity: 0.9; }', 'wave5-test');

    // Setting className before attachment triggers auto-created empty scope when app CSS exists
    const btn = new Button();
    btn.className = 'primary';
    const stack = new StackLayout();
    stack.addChild(btn);

    const page = new Page();
    page.css =
      'button { background-color: #111111; } ' +
      '.primary { background-color: #222222; } ' +
      '.secondary { background-color: #333333; } ' +
      '.secondary:pressed { color: red; }';
    page.content = stack;

    expect((btn.style.backgroundColor as Color).hex).toBe('#222222');
    btn.className = 'secondary';
    expect((btn.style.backgroundColor as Color).hex).toBe('#333333');

    btn._addVisualState('pressed');
    expect((btn.style.color as Color).hex).toBe('#FF0000');
    btn._removeVisualState('pressed');
    expect(btn.style.color).toBeUndefined();

    // Nested stack.css with calc(), CSS variables, and inline variable clearing
    const nestedStack = new StackLayout();
    nestedStack.css = `
      StackLayout[use-vars] {
        --bg: red;
        background-color: var(--bg);
        width: calc(calc(var(--undef, 16) / 2) * 2));
      }
    `;
    const childLbl = new Label();
    page.content = nestedStack;
    (nestedStack as unknown as Record<string, unknown>)['use-vars'] = true;
    nestedStack.addChild(childLbl);

    expect(nestedStack.width).toBe(16);
    expect((nestedStack.backgroundColor as Color).hex).toBe('#FF0000');

    nestedStack.style.cssText = '--bg: #00FF00';
    expect((nestedStack.backgroundColor as Color).hex).toBe('#00FF00');

    nestedStack.style.cssText = '';
    expect((nestedStack.backgroundColor as Color).hex).toBe('#FF0000');
  });

  it('applies Style-only and TabView CSS properties like selected-tab-text-color', () => {
    setColorConstructor(Color as unknown as ExternalColorConstructor);
    const tabView = new TabView();
    const scope = new CssScope('TabView { selected-tab-text-color: blue; tab-text-color: #333333; }');
    scope.apply(tabView);

    expect(tabView.style.selectedTabTextColor?.hex).toBe('#0000FF');
    expect(tabView.style.tabTextColor?.hex).toBe('#333333');
  });
});

describe('Wave 5 Navigation, Page, ActionBar, TabView, and Transition parity', () => {
  it('cleans up nested frames from Frame._stack() when parent pages are popped', () => {
    const rootFrame = new Frame();
    rootFrame.id = 'root';
    rootFrame._setupUI(null);
    rootFrame.onLoaded();
    const home = new Page();
    rootFrame.navigate({ create: () => home, clearHistory: true });

    const parent1 = new Page();
    rootFrame.navigate(() => parent1);

    const parent2 = new Page();
    const innerFrame = new Frame();
    innerFrame.id = 'inner';
    innerFrame.navigate(() => new Page());
    const stack = new StackLayout();
    stack.addChild(innerFrame);
    parent2.content = stack;

    rootFrame.navigate(() => parent2);
    expect(Frame._stack().length).toBe(2);

    rootFrame.goBack();
    expect(Frame._stack().length).toBe(1);
    expect(Frame.topmost()).toBe(rootFrame);
    expect(rootFrame.currentPage).toBe(parent1);
  });

  it('fires Page loaded events in content -> action-bar -> page order and keeps ActionBar title undefined by default', () => {
    const events: string[] = [];
    const page = new Page();
    page.on(View.loadedEvent, () => events.push('page'));
    page.actionBar.on(View.loadedEvent, () => events.push('action-bar'));
    const content = new Label();
    content.on(View.loadedEvent, () => events.push('content'));
    page.content = content;

    expect(page.actionBar.title).toBeUndefined();

    const frame = new Frame();
    frame._setupUI(null);
    frame.onLoaded();
    frame.navigate(() => page);

    expect(events).toEqual(['content', 'action-bar', 'page']);

    // ActionBar visibility rules: always / never / auto
    page.actionBarHidden = true;
    frame.actionBarVisibility = 'always';
    expect(page.actionBar.isActionBarShown()).toBe(true);

    frame.actionBarVisibility = 'auto';
    expect(page.actionBar.isActionBarShown()).toBe(false);

    page.actionBarHidden = false;
    expect(page.actionBar.isActionBarShown()).toBe(true);

    frame.actionBarVisibility = 'never';
    expect(page.actionBar.isActionBarShown()).toBe(false);
  });

  it('raises TabView root frame events in exact @nativescript/core order across initial load, switch, and return', () => {
    const log: string[][] = [[], []];
    const items: TabViewItem[] = [];
    const pages: Page[] = [];

    for (let i = 0; i < 2; i++) {
      const p = new Page();
      p.id = `P${i}`;
      const f = new Frame();
      f.id = `F${i}`;
      f.navigate(() => p);

      p.on(Page.loadedEvent, () => log[i]!.push(`P${i} loaded`));
      p.on(Page.unloadedEvent, () => log[i]!.push(`P${i} unloaded`));
      p.on(Page.navigatingToEvent, () => log[i]!.push(`P${i} navigatingTo`));
      p.on(Page.navigatedToEvent, () => log[i]!.push(`P${i} navigatedTo`));
      f.on(Frame.loadedEvent, () => log[i]!.push(`F${i} loaded`));
      f.on(Frame.unloadedEvent, () => log[i]!.push(`F${i} unloaded`));

      const item = new TabViewItem();
      item.title = `Tab ${i}`;
      item.view = f;
      items.push(item);
      pages.push(p);
    }

    const tabView = new TabView();
    tabView.androidOffscreenTabLimit = 0;
    tabView.items = items;
    tabView._setupUI(null);
    tabView.onLoaded();

    expect(log).toEqual([
      ['F0 loaded', 'P0 navigatingTo', 'P0 loaded', 'P0 navigatedTo'],
      [],
    ]);

    log[0] = [];
    log[1] = [];
    tabView.selectedIndex = 1;
    expect(log).toEqual([
      ['P0 unloaded', 'F0 unloaded'],
      ['F1 loaded', 'P1 navigatingTo', 'P1 loaded', 'P1 navigatedTo'],
    ]);

    log[0] = [];
    log[1] = [];
    tabView.selectedIndex = 0;
    expect(log).toEqual([
      ['P0 loaded', 'F0 loaded'],
      ['P1 unloaded', 'F1 unloaded'],
    ]);
  });

  it('supports Transition hierarchy and SharedTransition state, events, and shared element discovery', () => {
    const t = new Transition(250, 'easeIn');
    expect(t.getDuration()).toBe(250);
    expect(t.getCurve()).toBe('easeIn');
    expect(Transition.AndroidTransitionType.enter).toBe('enter');

    expect(new FadeTransition(100)).toBeInstanceOf(Transition);
    expect(new FlipTransition('left', 100).direction).toBe('left');
    expect(new SlideTransition('top', 100).direction).toBe('top');
    expect(new ModalTransition(100)).toBeInstanceOf(Transition);

    const pageTransition = new PageTransition();
    const config = SharedTransition.custom(pageTransition, { pageEnd: { duration: 300 } });
    expect(config.instance).toBe(pageTransition);
    expect(pageTransition.getDuration()).toBe(300);

    const state = SharedTransition.getState(pageTransition.id);
    expect(state?.activeType).toBe(SharedTransitionAnimationType.present);

    const fromPage = new Page();
    const fromEl = new Label();
    (fromEl as unknown as { sharedTransitionTag: string }).sharedTransitionTag = 'hero';
    fromPage.content = fromEl;

    const toPage = new Page();
    const toEl = new Label();
    (toEl as unknown as { sharedTransitionTag: string }).sharedTransitionTag = 'hero';
    toPage.content = toEl;

    const matched = SharedTransition.getSharedElements(fromPage, toPage);
    expect(matched.sharedElements).toEqual([fromEl]);
    expect(matched.presented).toEqual([toEl]);

    const seenEvents: string[] = [];
    SharedTransition.events().on(SharedTransition.startedEvent, (e) => seenEvents.push(e.eventName));
    SharedTransition.events().on(SharedTransition.finishedEvent, (e) => seenEvents.push(e.eventName));
    let completed = false;
    SharedTransitionHelper.animate(state!, { completeTransition: (ok: boolean) => { completed = ok; } }, 'page');
    expect(completed).toBe(true);
    expect(seenEvents).toEqual([SharedTransition.startedEvent, SharedTransition.finishedEvent]);

    SharedTransition.finishState(pageTransition.id);
    expect(SharedTransition.getState(pageTransition.id)).toBeUndefined();
  });
});

describe('Wave 5 DevTools DOMNode & CSS Inspector parity', () => {
  it('supports DOMNode attributes, child insertion/removal, property/coercible/native notifications, and inspector commands', () => {
    expect(ViewNode).toBe(DOMNode);

    const inspector: InspectorCommands & InspectorEvents = {
      getDocument: () => undefined,
      removeNode: () => {},
      getComputedStylesForNode: () => [],
      setAttributeAsText: () => {},
      childNodeInserted: () => {},
      childNodeRemoved: () => {},
      attributeModified: () => {},
      attributeRemoved: () => {},
    };

    attachDOMInspectorCommandCallbacks(inspector);
    attachDOMInspectorEventCallbacks(inspector);
    attachCSSInspectorCommandCallbacks(inspector);

    const btn = new Button() as Button & { ensureDomNode(): void; domNode: DOMNode; [key: string]: unknown };
    btn.text = 'hello';
    btn['custom_flag'] = 0;
    btn.ensureDomNode();

    const attrs = btn.domNode.attributes;
    expect(attrs[attrs.indexOf('text') + 1]).toBe('hello');
    expect(attrs[attrs.indexOf('custom_flag') + 1]).toBe('0');

    // Attribute modified & removed notifications (regular, native, coercible)
    const modified: Array<[number, string, string]> = [];
    const removed: Array<[number, string]> = [];
    inspector.attributeModified = (id, name, val) => modified.push([id, name, val]);
    inspector.attributeRemoved = (id, name) => removed.push([id, name]);

    btn.text = 'updated';
    expect(modified).toEqual([[btn.domNode.nodeId, 'text', 'updated']]);

    btn.text = unsetValue as unknown as string;
    expect(removed).toEqual([[btn.domNode.nodeId, 'text']]);

    const tv = new TextView() as TextView & { ensureDomNode(): void; domNode: DOMNode };
    tv.ensureDomNode();
    textProperty.nativeValueChange(tv as any, 'from-native');
    expect(modified[modified.length - 1]).toEqual([tv.domNode.nodeId, 'text', 'from-native']);

    const slider = new Slider() as Slider & { ensureDomNode(): void; domNode: DOMNode };
    slider.ensureDomNode();
    slider.value = 10;
    expect(modified[modified.length - 1]).toEqual([slider.domNode.nodeId, 'value', '10']);
    slider.value = unsetValue as unknown as number;
    expect(removed[removed.length - 1]).toEqual([slider.domNode.nodeId, 'value']);

    // Child insertion at index & removeNode command
    const stack = new StackLayout() as StackLayout & { ensureDomNode(): void; domNode: DOMNode };
    stack.ensureDomNode();
    const b1 = new Button();
    const b2 = new Button();
    stack.addChild(b1);
    stack.addChild(b2);

    let insertedPrevId = -1;
    let insertedNodeId = -1;
    inspector.childNodeInserted = (_parentId, prevId, node) => {
      insertedPrevId = prevId;
      insertedNodeId = (node as DOMNode).toObject().nodeId;
    };
    const mid = new Label();
    stack.insertChild(mid, 1);
    expect(insertedPrevId).toBe(b1._domId);
    expect(insertedNodeId).toBe(mid._domId);

    // setAttributeAsText
    const lbl = mid as Label & { ensureDomNode(): void; domNode: DOMNode; [key: string]: unknown };
    lbl.ensureDomNode();
    inspector.setAttributeAsText(lbl.domNode.nodeId, "text='inspector-text'", 'text');
    expect(lbl.text).toBe('inspector-text');
    inspector.setAttributeAsText(lbl.domNode.nodeId, "data-id='42'", ' ');
    expect(lbl['data-id']).toBe('42');
    inspector.setAttributeAsText(lbl.domNode.nodeId, '', 'text');
    expect(lbl.text).toBe('');

    // removeNode command
    let removedPair: [number, number] | null = null;
    inspector.childNodeRemoved = (parentId, nodeId) => {
      removedPair = [parentId, nodeId];
    };
    inspector.removeNode(lbl.domNode.nodeId);
    expect(removedPair).toEqual([stack.domNode.nodeId, lbl.domNode.nodeId]);
  });
});
