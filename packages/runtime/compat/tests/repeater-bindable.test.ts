import { afterEach, describe, expect, it } from 'vitest';
import {
  getApplicationResources,
  setApplicationResources,
} from '../src/builder/binding-builder.js';
import {
  Builder,
  ModuleNameResolver,
  _setResolver,
  bindingConstants,
  getBindingOptions,
  sanitizeModuleName,
  type KeyedTemplate,
} from '../src/builder/index.js';
import {
  GestureEvents,
  GestureStateTypes,
  GestureTypes,
  GesturesObserver,
  SwipeDirection,
  TouchAction,
  fromString,
  observe,
  toString,
} from '../src/gestures.js';
import {
  Button,
  GridLayout,
  Label,
  LayoutBase,
  ListView,
  Observable,
  ObservableArray,
  StackLayout,
  TextField,
  View,
  ViewBase,
  WrapLayout,
  fromObject,
  fromObjectRecursive,
} from '../src/index.js';
import { Frame, Page, TabView, frameStack } from '../src/navigation/index.js';
import { CustomLayoutView, Repeater } from '../src/repeater.js';

const TRACE_WRITE_SYMBOL = Symbol.for('@ns-experiment/trace-write');

type GlobalTestModuleHost = {
  registerModule?: (name: string, loader: (name: string) => unknown) => void;
  _unregisterModule?: (name: string) => void;
  getRegisteredModules?: () => string[];
  loadModule?: (name: string, isExtension?: boolean) => unknown;
  moduleExists?: (name: string) => boolean;
};

function installGlobalModuleHost(): Map<string, (name: string) => unknown> {
  const registry = new Map<string, (name: string) => unknown>();
  const g = globalThis as unknown as GlobalTestModuleHost;
  g.registerModule = (name, loader) => {
    registry.set(name, loader);
  };
  g._unregisterModule = (name) => {
    registry.delete(name);
  };
  g.getRegisteredModules = () => Array.from(registry.keys());
  g.loadModule = (name) => {
    const loader = registry.get(name);
    return loader ? loader(name) : undefined;
  };
  g.moduleExists = (name) => registry.has(name);
  return registry;
}

function clearGlobalModuleHost(): void {
  const g = globalThis as unknown as GlobalTestModuleHost;
  delete g.registerModule;
  delete g._unregisterModule;
  delete g.getRegisteredModules;
  delete g.loadModule;
  delete g.moduleExists;
}

function mountInLoadedPage(content: View): { frame: Frame; page: Page } {
  const frame = new Frame();
  frame._setupUI(null);
  frame.onLoaded();
  const page = new Page();
  page.content = content;
  frame.navigate(() => page);
  return { frame, page };
}

afterEach(() => {
  clearGlobalModuleHost();
  _setResolver(undefined);
  setApplicationResources({});
  delete (globalThis as Record<symbol, unknown>)[TRACE_WRITE_SYMBOL];
  while (frameStack.length > 0) {
    frameStack.pop()!._isInFrameStack = false;
  }
});

/* ============================================================================
 * 1. GestureTypes, Enums, toString/fromString, GesturesObserver, View wiring
 * ============================================================================ */

describe('Gestures (GestureTypes, Enums, GesturesObserver, View integration)', () => {
  it('exposes exact bitmask values and enums matching @nativescript/core', () => {
    expect(GestureTypes.tap).toBe(1 << 0);
    expect(GestureTypes.doubleTap).toBe(1 << 1);
    expect(GestureTypes.pinch).toBe(1 << 2);
    expect(GestureTypes.pan).toBe(1 << 3);
    expect(GestureTypes.swipe).toBe(1 << 4);
    expect(GestureTypes.rotation).toBe(1 << 5);
    expect(GestureTypes.longPress).toBe(1 << 6);
    expect(GestureTypes.touch).toBe(1 << 7);

    expect(SwipeDirection.right).toBe(1 << 0);
    expect(SwipeDirection.left).toBe(1 << 1);
    expect(SwipeDirection.up).toBe(1 << 2);
    expect(SwipeDirection.down).toBe(1 << 3);

    expect(TouchAction.down).toBe('down');
    expect(TouchAction.up).toBe('up');
    expect(TouchAction.move).toBe('move');
    expect(TouchAction.cancel).toBe('cancel');

    expect(GestureStateTypes.cancelled).toBe(0);
    expect(GestureStateTypes.began).toBe(1);
    expect(GestureStateTypes.changed).toBe(2);
    expect(GestureStateTypes.ended).toBe(3);

    expect(GestureEvents.gestureAttached).toBe('gestureAttached');
    expect(GestureEvents.touchDown).toBe('touchDown');
    expect(GestureEvents.touchUp).toBe('touchUp');
  });

  it('converts between GestureTypes and strings via toString / fromString', () => {
    expect(toString(GestureTypes.tap)).toBe('tap');
    expect(toString(GestureTypes.doubleTap)).toBe('doubleTap');
    expect(toString(GestureTypes.pinch)).toBe('pinch');
    expect(toString(GestureTypes.pan)).toBe('pan');
    expect(toString(GestureTypes.swipe)).toBe('swipe');
    expect(toString(GestureTypes.rotation)).toBe('rotation');
    expect(toString(GestureTypes.longPress)).toBe('longPress');
    expect(toString(GestureTypes.touch)).toBe('touch');
    expect(toString((GestureTypes.tap | GestureTypes.doubleTap) as GestureTypes)).toBeUndefined();

    expect(fromString('tap')).toBe(GestureTypes.tap);
    expect(fromString('  DOUBLEtap ')).toBe(GestureTypes.doubleTap);
    expect(fromString('longPress')).toBe(GestureTypes.longPress);
    expect(fromString('pinch')).toBe(GestureTypes.pinch);
    expect(fromString('pan')).toBe(GestureTypes.pan);
    expect(fromString('swipe')).toBe(GestureTypes.swipe);
    expect(fromString('rotation')).toBe(GestureTypes.rotation);
    expect(fromString('touch')).toBe(GestureTypes.touch);
    expect(fromString('unknown')).toBeUndefined();
  });

  it('tracks GesturesObserver via observe(), View.on(), comma-separated lists, and disconnect/off', () => {
    const label = new Label();
    const calls: string[] = [];
    const cb = (args: { eventName: string }) => calls.push(args.eventName);

    const obs = observe(label, GestureTypes.tap, cb);
    expect(obs).toBeInstanceOf(GesturesObserver);
    expect(obs.type).toBe(GestureTypes.tap);
    expect(obs.target).toBe(label);
    expect(label.getGestureObservers(GestureTypes.tap)).toEqual([obs]);

    obs.disconnect();
    expect(label.getGestureObservers(GestureTypes.tap)).toBeUndefined();

    label.on('loaded, tap, doubleTap, longPress', cb);
    expect(label.getGestureObservers(GestureTypes.tap)?.length).toBe(1);
    expect(label.getGestureObservers(GestureTypes.doubleTap)?.length).toBe(1);
    expect(label.getGestureObservers(GestureTypes.longPress)?.length).toBe(1);

    label._emit('tap');
    label._emit('doubleTap');
    label._emit('loaded');
    expect(calls).toEqual(['tap', 'doubleTap', 'loaded']);

    label.off('tap, doubleTap', cb);
    expect(label.getGestureObservers(GestureTypes.tap)).toBeUndefined();
    expect(label.getGestureObservers(GestureTypes.doubleTap)).toBeUndefined();
    expect(label.getGestureObservers(GestureTypes.longPress)?.length).toBe(1);
  });
});

/* ============================================================================
 * 2. Bindable Parity (all key scenarios from ui/core/bindable/bindable-tests.ts)
 * ============================================================================ */

describe('Bindable parity (bindable-tests.ts)', () => {
  it('binds target.bindingContext to another View property (ViewBase *Change events)', () => {
    const target = new Button();
    const source = new Button();

    target.bind({ targetProperty: 'bindingContext', sourceProperty: 'text' }, source);
    source.text = 'a';
    expect(target.bindingContext).toBe('a');
  });

  it('supports one-way, two-way, bindingContext-bound, and unbind lifecycle', () => {
    const model = new Observable();
    model.set('name', 'John');

    // One-way (default when twoWay is omitted in programmatic bind)
    const oneWay = new Label();
    oneWay.bind({ sourceProperty: 'name', targetProperty: 'text' }, model);
    expect(oneWay.get('text')).toBe('John');
    oneWay.set('text', 'Local');
    expect(model.get('name')).toBe('John');
    model.set('name', 'Changed');
    expect(oneWay.get('text')).toBe('Changed');

    // Two-way
    const twoWay = new Label();
    twoWay.bind({ sourceProperty: 'name', targetProperty: 'text', twoWay: true }, model);
    twoWay.set('text', 'UpdatedFromTarget');
    expect(model.get('name')).toBe('UpdatedFromTarget');
    model.set('name', 'John');
    expect(twoWay.get('text')).toBe('John');

    // Unbind stops further updates
    twoWay.unbind('text');
    model.set('name', 'AfterUnbind');
    expect(twoWay.get('text')).toBe('John');
  });

  it('clears target property when inherited bindingContext is cleared to undefined/null', () => {
    const model = new Observable();
    model.set('testProperty', 'testValue');
    const button = new Button();
    const { page } = mountInLoadedPage(button);

    button.bind({ sourceProperty: 'testProperty', targetProperty: 'text' });
    expect(button.text).toBe('');

    page.bindingContext = model;
    expect(button.text).toBe('testValue');

    page.bindingContext = undefined;
    model.set('testProperty', 'updatedValue');
    expect(button.text).toBe('');
  });

  it('swallows target setter exceptions without crashing (invalid value guard)', () => {
    class StrictView extends ViewBase {
      private _value = '';
      get value(): string {
        return this._value;
      }
      set value(v: string) {
        if (v === 'invalid') {
          throw new Error('Trying to set invalid value.');
        }
        this._value = v;
      }
    }

    const model = new Observable();
    const obj = new StrictView();
    obj.bind({ sourceProperty: 'value', targetProperty: 'value' }, model);

    model.set('value', 'valid');
    expect(obj.get('value')).toBe('valid');

    expect(() => model.set('value', 'invalid')).not.toThrow();
    expect(obj.get('value')).toBe('valid');
  });

  it('supports binding targetProperty=bindingContext (root-first, binding-first, and chained child bindings)', () => {
    // 1. Set root context first
    const root1 = new Observable();
    root1.set('selectedItem', 'item 1');
    const stack1 = new StackLayout();
    const btn1 = new Button();
    stack1.addChild(btn1);
    const { page: page1 } = mountInLoadedPage(stack1);
    page1.bindingContext = root1;

    stack1.bind({ sourceProperty: 'selectedItem', targetProperty: 'bindingContext' });
    expect(stack1.bindingContext).toBe('item 1');
    expect(btn1.bindingContext).toBe('item 1');
    root1.set('selectedItem', 'item 2');
    expect(stack1.bindingContext).toBe('item 2');
    expect(btn1.bindingContext).toBe('item 2');

    // 2. Set binding first
    const root2 = new Observable();
    root2.set('selectedItem', 'item 1');
    const stack2 = new StackLayout();
    const btn2 = new Button();
    stack2.addChild(btn2);
    const { page: page2 } = mountInLoadedPage(stack2);

    stack2.bind({ twoWay: true, sourceProperty: 'selectedItem', targetProperty: 'bindingContext' });
    page2.bindingContext = root2;
    expect(stack2.bindingContext).toBe('item 1');
    expect(btn2.bindingContext).toBe('item 1');
    root2.set('selectedItem', 'item 2');
    expect(stack2.bindingContext).toBe('item 2');
    expect(btn2.bindingContext).toBe('item 2');

    // 3. Binding both `bindingContext` and `text` on same element uses the new sub-context
    const outerStack = new StackLayout();
    const label = new Label();
    outerStack.addChild(label);
    label.bind({ sourceProperty: 'context', targetProperty: 'bindingContext' });
    label.bind({ sourceProperty: 'text', targetProperty: 'text' });

    const ctx = fromObjectRecursive({ context: { text: 'Alabala' } });
    outerStack.bindingContext = ctx;
    expect(label.text).toBe('Alabala');

    (ctx as any).context.text = 'Tralala';
    expect(label.text).toBe('Tralala');
  });

  it('handles primitive bindingContext values (number, boolean, string) without throwing', () => {
    const obj = new Label();
    expect(() => {
      obj.bindingContext = 42;
      obj.bindingContext = true;
    }).not.toThrow();

    const strLabel = new Label();
    strLabel.bind({ sourceProperty: 'length', targetProperty: 'text' });
    strLabel.set('text', 'local');
    strLabel.bindingContext = 'string';
    expect(strLabel.get('text')).toBe(6);

    // Nulling out a primitive-intermediate path should not throw
    const nullCheck = new Label();
    nullCheck.bind({ sourceProperty: 'a.b', targetProperty: 'text' });
    nullCheck.bindingContext = fromObject({ a: 'b' });
    expect(() => {
      nullCheck.bindingContext = null;
    }).not.toThrow();
  });

  it('supports $value, $value.prop, $parent, $parents[Type], $parents[N] without polluting view models', () => {
    const source = new Observable();
    source.set('testProperty', 'testValue');
    const lbl = new Label();
    lbl.bind({ sourceProperty: '$value.testProperty', targetProperty: 'targetPropertyName' }, source);
    expect(lbl.get('targetPropertyName')).toBe('testValue');
    expect((source as any)['$value']).toBeUndefined();

    const stack = new StackLayout();
    const child = new Label();
    stack.addChild(child);
    mountInLoadedPage(stack);

    const stackVm = new Observable();
    stackVm.set('testProperty', 'fromParent');
    stack.bindingContext = stackVm;

    child.bind({
      sourceProperty: '$parent.testProperty',
      targetProperty: 'text',
      expression: '$parent.testProperty',
    });
    expect(child.text).toBe('fromParent');
    expect((stackVm as any)['$parent']).toBeUndefined();
    expect((child.bindingContext as any)['$parent']).toBeUndefined();

    const child2 = new Label();
    stack.addChild(child2);
    child2.bind({
      sourceProperty: "$parents['StackLayout'].testProperty",
      targetProperty: 'text',
      expression: "$parents['StackLayout'].testProperty",
    });
    expect(child2.text).toBe('fromParent');
    expect((child2.bindingContext as any)['$parents']).toBeUndefined();

    // Numeric $parents[0] and $parents[1]
    const inner = new StackLayout();
    const leaf = new Label();
    inner.addChild(leaf);
    stack.addChild(inner);
    inner.bindingContext = fromObject({ innerVal: 'inner' });
    leaf.bind({
      sourceProperty: '$parents[1].testProperty',
      targetProperty: 'text',
      expression: "$parents[0].innerVal + ':' + $parents[1].testProperty",
    });
    expect(leaf.text).toBe('inner:fromParent');
  });

  it('supports Application resources, pipe converters (including null values & arguments), and bound model methods', () => {
    const label = new Label();
    const { page } = mountInLoadedPage(label);

    getApplicationResources()['dict'] = { testValue: 'expectedValue' };
    const vm = new Observable();
    vm.set('testProperty', 'testValue');

    label.bind({
      sourceProperty: 'testProperty',
      targetProperty: 'text',
      expression: 'dict[testProperty]',
    });
    page.bindingContext = vm;
    expect(label.text).toBe('expectedValue');
    expect((label.bindingContext as any)['dict']).toBeUndefined();

    // Converter called even when value is null
    getApplicationResources()['visConverter'] = {
      toView: (value: unknown) => (value ? 'visible' : 'collapsed'),
    };
    const convLabel = new Label();
    const vmNull = new Observable();
    vmNull.set('testProperty', null);
    convLabel.bind(
      {
        sourceProperty: 'testProperty',
        targetProperty: 'text',
        expression: 'testProperty | visConverter()',
      },
      vmNull,
    );
    expect(convLabel.text).toBe('collapsed');
    vmNull.set('testProperty', 'truthy');
    expect(convLabel.text).toBe('visible');

    // Pipe converter with extra arguments and twoWay toModel
    getApplicationResources()['prefixConv'] = {
      toView: (v: string, prefix: string) => `${prefix}${v}`,
      toModel: (v: string, prefix: string) => (v.startsWith(prefix) ? v.slice(prefix.length) : v),
    };
    const twoWayModel = fromObject({ word: 'hello' });
    const tf = new TextField();
    tf.bind(
      {
        sourceProperty: 'word',
        targetProperty: 'text',
        expression: "word | prefixConv('>>')",
        twoWay: true,
      },
      twoWayModel,
    );
    expect(tf.text).toBe('>>hello');
    tf.text = '>>world';
    expect(twoWayModel.get('word')).toBe('world');

    // Model function using `this.get(...)`
    const fnModel = fromObject({
      anyColor: 'red',
      isVisible: function (this: Observable) {
        return this.get('anyColor') === 'red';
      },
    });
    const fnLabel = new Label();
    fnLabel.bind(
      {
        sourceProperty: '$value',
        targetProperty: 'text',
        expression: "isVisible() ? 'visible' : 'collapsed'",
      },
      fnModel,
    );
    expect(fnLabel.text).toBe('visible');
    fnModel.set('anyColor', 'blue');
    expect(fnLabel.text).toBe('collapsed');
    fnModel.set('anyColor', 'red');
    expect(fnLabel.text).toBe('visible');

    // `$value` inside expression without mutating model
    const valLabel = new Label();
    valLabel.bind(
      {
        sourceProperty: '$value',
        targetProperty: 'text',
        expression: "$value.anyColor === 'red' ? 'red' : 'blue'",
      },
      fnModel,
    );
    expect(valLabel.text).toBe('red');
    fnModel.set('anyColor', 'blue');
    expect(valLabel.text).toBe('blue');
    expect((fnModel as any)['$value']).toBeUndefined();
  });

  it('tracks multi-level nested Observable paths, same-named nested props, replacements, null sourceProperty, getter count, and Trace errors', () => {
    // Nested two-way sync across two targets
    const viewModel = new Observable();
    const parentVm = new Observable();
    viewModel.set('parentView', parentVm);
    parentVm.set('name', 'Alabala');

    const el1 = new Label();
    const el2 = new Label();
    el1.bind({ sourceProperty: 'parentView.name', targetProperty: 'text', twoWay: true }, viewModel);
    el2.bind({ sourceProperty: 'parentView.name', targetProperty: 'text', twoWay: true }, viewModel);
    expect(el1.text).toBe('Alabala');

    el1.set('text', 'Tralala');
    expect(parentVm.get('name')).toBe('Tralala');
    expect(el2.text).toBe('Tralala');

    // Deep nested JSON via fromObjectRecursive (leaf update + middle replacement)
    const nestedModel = fromObjectRecursive({
      firstObject: { secondObject: { dummyProperty: 'initial' } },
    });
    const nestedLabel = new Label();
    nestedLabel.bind(
      { sourceProperty: 'firstObject.secondObject.dummyProperty', targetProperty: 'text' },
      nestedModel,
    );
    expect(nestedLabel.text).toBe('initial');

    nestedModel.get('firstObject').get('secondObject').set('dummyProperty', 'leafUpdated');
    expect(nestedLabel.text).toBe('leafUpdated');

    nestedModel.get('firstObject').set('secondObject', fromObject({ dummyProperty: 'replaced' }));
    expect(nestedLabel.text).toBe('replaced');

    // Same-named nested property (`item.secondsobject.secondsobject`)
    const sameNameModel = fromObjectRecursive({
      item: { seconds: 1, secondsobject: { secondsobject: 1 } },
    });
    const t1 = new Label();
    const t2 = new Label();
    t1.bind({ sourceProperty: 'item.seconds', targetProperty: 'targetProperty', twoWay: true }, sameNameModel);
    t2.bind(
      { sourceProperty: 'item.secondsobject.secondsobject', targetProperty: 'targetProp', twoWay: true },
      sameNameModel,
    );

    sameNameModel.get('item').set('seconds', 2);
    sameNameModel.get('item').get('secondsobject').set('secondsobject', 2);
    expect(t1.get('targetProperty')).toBe(2);
    expect(t2.get('targetProp')).toBe(2);

    // Replace nested observable with plain object
    sameNameModel.get('item').set('secondsobject', { secondsobject: 5 });
    expect(t2.get('targetProp')).toBe(5);
    sameNameModel.get('item').set('secondsobject', { secondsobject: 6 });
    expect(t2.get('targetProp')).toBe(6);

    // Null sourceProperty with expression does not crash
    const nullSrcModel = new Observable();
    nullSrcModel.set('field', 'Val');
    nullSrcModel.set('convFunc', (v: string) => v + 'Converted');
    const nullSrcTarget = new Label();
    nullSrcTarget.bind(
      {
        sourceProperty: null as unknown as string,
        targetProperty: 'targetProp',
        expression: 'convFunc(field)',
      },
      nullSrcModel,
    );
    expect(nullSrcTarget.get('targetProp')).toBe('ValConverted');

    // Getter hit only once on initial bind
    let getterHits = 0;
    class Dummy extends Observable {
      private _dummyProperty = '';
      get dummyProperty(): string {
        getterHits++;
        return this._dummyProperty;
      }
      set dummyProperty(v: string) {
        if (this._dummyProperty !== v) {
          this._dummyProperty = v;
          this.notifyPropertyChange('dummyProperty', v);
        }
      }
    }
    const dummy = new Dummy();
    dummy.dummyProperty = 'OPA';
    const dummyTarget = new Label();
    dummyTarget.bind({ sourceProperty: 'dummyProperty', targetProperty: 'dummyTarget' }, dummy);
    expect(getterHits).toBe(1);

    // Related props getter firing notifyPropertyChange does not loop
    class RelatedProps extends Observable {
      private _prop1 = false;
      private _prop2 = '';
      get prop1(): boolean {
        return this._prop1;
      }
      set prop1(v: boolean) {
        if (this._prop1 !== v) {
          this._prop1 = v;
          this.notifyPropertyChange('prop1', v);
        }
      }
      get prop2(): string {
        this.prop1 = !this._prop1;
        this.notifyPropertyChange('prop2', this._prop2);
        return this._prop2;
      }
      set prop2(v: string) {
        if (this._prop2 !== v) {
          this._prop2 = v;
          this.notifyPropertyChange('prop2', v);
        }
      }
    }
    const rel = new RelatedProps();
    rel.prop1 = false;
    rel.prop2 = 'Alabala';
    const rel1 = new Label();
    const rel2 = new Label();
    rel1.bind({ sourceProperty: 'prop1', targetProperty: 'targetProp1' }, rel);
    rel2.bind({ sourceProperty: 'prop2', targetProperty: 'targetProp2' }, rel);
    rel.prop2 = 'Tralala';
    expect(rel2.get('targetProp2')).toBe('Tralala');

    // Wrong nested property path (`activity.`) emits Trace error via shared symbol hook
    let tracedError: unknown;
    (globalThis as Record<symbol, unknown>)[TRACE_WRITE_SYMBOL] = (msg: unknown) => {
      tracedError = msg;
    };
    const badTarget = new Label();
    badTarget.bind(
      { sourceProperty: 'activity.', targetProperty: 'targetProperty', twoWay: true },
      fromObject({ activity: { Text: 'hi' } }),
    );
    expect(tracedError).toBeDefined();
  });

  it('preserves explicit source binding when ancestor bindingContext changes', () => {
    const explicitVm = new Observable();
    explicitVm.set('testProperty', 'keepMe');
    const lbl = new Label();
    const { page } = mountInLoadedPage(lbl);

    lbl.bind({ sourceProperty: 'testProperty', targetProperty: 'text' }, explicitVm);
    page.bindingContext = new Observable();
    expect(lbl.text).toBe('keepMe');
  });

  it('parses all getBindingOptions formats cleanly', () => {
    expect(getBindingOptions('target', 'bindProperty, bindProperty * 2, false')).toEqual({
      targetProperty: 'target',
      sourceProperty: 'bindProperty',
      expression: 'bindProperty * 2',
      twoWay: false,
    });
    expect(getBindingOptions('target', 'bindProperty * 2')).toEqual({
      targetProperty: 'target',
      sourceProperty: bindingConstants.bindingValueKey,
      expression: 'bindProperty * 2',
      twoWay: true,
    });
    expect(getBindingOptions('target', 'bindProperty')).toEqual({
      targetProperty: 'target',
      sourceProperty: 'bindProperty',
      twoWay: true,
    });
    expect(getBindingOptions('target', 'bindProperty, bindProperty * 2')).toEqual({
      targetProperty: 'target',
      sourceProperty: 'bindProperty',
      expression: 'bindProperty * 2',
      twoWay: true,
    });
    expect(getBindingOptions('target', 'bindProperty, expression = bindProperty * 2, twoWay = false')).toEqual({
      targetProperty: 'target',
      sourceProperty: 'bindProperty',
      expression: 'bindProperty * 2',
      twoWay: false,
    });
    expect(getBindingOptions('target', 'sourceProperty = bindProperty, expression = bindProperty * 2')).toEqual({
      targetProperty: 'target',
      sourceProperty: 'bindProperty',
      expression: 'bindProperty * 2',
      twoWay: true,
    });
    expect(getBindingOptions('target', 'sourceProperty = bindProperty')).toEqual({
      targetProperty: 'target',
      sourceProperty: 'bindProperty',
      twoWay: true,
    });
    expect(getBindingOptions('target', 'bindProperty, expression = bindProperty * 2')).toEqual({
      targetProperty: 'target',
      sourceProperty: 'bindProperty',
      expression: 'bindProperty * 2',
      twoWay: true,
    });
    expect(getBindingOptions('target', 'bindProperty, converter(bindProperty, param1)')).toEqual({
      targetProperty: 'target',
      sourceProperty: 'bindProperty',
      expression: 'converter(bindProperty, param1)',
      twoWay: true,
    });
    expect(getBindingOptions('target', 'bindProperty, converter(bindProperty, [p1, p2])')).toEqual({
      targetProperty: 'target',
      sourceProperty: 'bindProperty',
      expression: 'converter(bindProperty, [p1, p2])',
      twoWay: true,
    });
  });

  it('supports XML bindingContext="{{ item }}" on sibling containers and two-way TextField sync across navigated Pages', () => {
    // Mirrors bindingContext_testPage.xml + unused xmlns:g
    class MainViewModel extends Observable {
      private _item: any;
      constructor() {
        super();
        this.item = { Title: 'Alabala' };
      }
      get item(): any {
        return this._item;
      }
      set item(v: any) {
        if (this._item !== v) {
          this._item = v;
          this.notify({
            object: this,
            eventName: Observable.propertyChangeEvent,
            propertyName: 'item',
            value: v,
          });
        }
      }
    }

    const vm = new MainViewModel();
    const page = Builder.parse(
      `
      <Page xmlns="http://schemas.nativescript.org/tns.xsd"
            xmlns:g="components/grid-view/grid-view"
            loaded="pageLoaded">
        <StackLayout id="upperStack">
          <Label id="upperStackLabel" text="{{ item.Title }}" />
          <StackLayout id="firstStack" bindingContext="{{ item }}" orientation="horizontal">
            <Label id="labelText1" text="1" />
            <Label id="label1" text="{{ Title }}" />
          </StackLayout>
          <StackLayout id="secondStack" bindingContext="{{ item }}" orientation="horizontal">
            <Label id="labelText2" text="2" />
            <Label id="label2" text="{{ Title }}" />
          </StackLayout>
        </StackLayout>
      </Page>
    `,
      {
        pageLoaded(args: { object: Page }) {
          args.object.bindingContext = vm;
        },
      },
    ) as Page;

    const frame = new Frame();
    frame._setupUI(null);
    frame.onLoaded();
    frame.navigate(() => page);

    expect(page.getViewById<Label>('upperStackLabel')!.text).toBe('Alabala');
    expect(page.getViewById<Label>('label1')!.text).toBe('Alabala');
    expect(page.getViewById<Label>('label2')!.text).toBe('Alabala');

    // Child explicit bindingContext is not overwritten by parent Page.bindingContext
    const childStack = new StackLayout();
    const childModel = new Observable();
    childStack.bindingContext = childModel;
    page.content = childStack;
    page.bindingContext = new Observable();
    expect(childStack.bindingContext).toBe(childModel);

    // Mirrors bindingContext_testPage1 + bindingContext_testPage2 forward/back two-way sync
    const sharedVm = new Observable();
    sharedVm.set('testProperty', 'Alabala');
    const page1 = Builder.parse(
      `
      <Page xmlns="http://schemas.nativescript.org/tns.xsd" loaded="pageLoaded">
        <StackLayout><StackLayout><Label id="testLabel" text="{{ testProperty }}" /></StackLayout></StackLayout>
      </Page>
    `,
      {
        pageLoaded(args: { object: Page }) {
          args.object.bindingContext = sharedVm;
        },
      },
    ) as Page;
    const page2 = Builder.parse(
      `
      <Page navigatedTo="pageNavigatedTo">
        <StackLayout><TextField id="testTextField" text="{{ testProperty }}" /></StackLayout>
      </Page>
    `,
      {
        pageNavigatedTo(args: { object: Page; context: unknown }) {
          args.object.bindingContext = args.context;
        },
      },
    ) as Page;

    frame.navigate(() => page1);
    expect(page1.getViewById<Label>('testLabel')!.text).toBe('Alabala');
    frame.navigate({ create: () => page2, context: page1.bindingContext });
    page2.getViewById<TextField>('testTextField')!.text = 'Tralala';
    frame.goBack();
    expect(page1.getViewById<Label>('testLabel')!.text).toBe('Tralala');
  });
});

/* ============================================================================
 * 3. Repeater Parity (ui/repeater/repeater-tests.ts)
 * ============================================================================ */

describe('Repeater parity (repeater-tests.ts)', () => {
  const ITEM_TEMPLATES_STRING = `
    <template key="red">
      <Label text='red' style.backgroundColor='red' minHeight='100' maxHeight='100'/>
    </template>
    <template key='green'>
      <Label text='green' style.backgroundColor='green' minHeight='100' maxHeight='100'/>
    </template>
    <template key='blue'>
      <Label text='blue' style.backgroundColor='blue' minHeight='100' maxHeight='100'/>
    </template>
  `;

  it('defaults to StackLayout, delays child creation until loaded, and supports array items + refresh + clearing', () => {
    const repeater = new Repeater();
    expect(repeater).toBeInstanceOf(CustomLayoutView);
    expect(repeater.itemsLayout).toBeInstanceOf(StackLayout);

    repeater.itemsLayout = new WrapLayout() as unknown as LayoutBase;
    repeater.itemTemplate = '<Label id="testLabel" text="{{ $value, $value + \' some static text\' }}" />';
    repeater.items = [1, 2, 3];
    // Must not create children before loaded
    expect(repeater.itemsLayout.getChildrenCount()).toBe(0);

    mountInLoadedPage(repeater);
    expect(repeater.isLayoutValid).toBe(true);
    expect(repeater.itemsLayout.getChildrenCount()).toBe(3);
    expect((repeater.itemsLayout.getChildAt(0) as Label).text).toBe('1 some static text');
    expect((repeater.itemsLayout.getChildAt(1) as Label).text).toBe('2 some static text');
    expect((repeater.itemsLayout.getChildAt(2) as Label).text).toBe('3 some static text');

    // Mutate array + refresh()
    const colors = ['red', 'green', 'blue'];
    repeater.itemTemplate = undefined;
    repeater.items = colors;
    expect(repeater.itemsLayout.getChildrenCount()).toBe(3);
    expect(String((repeater.itemsLayout.getChildAt(0) as Label).text)).toBe('red');

    colors.push('yellow');
    repeater.refresh();
    expect(repeater.itemsLayout.getChildrenCount()).toBe(4);
    expect(String((repeater.itemsLayout.getChildAt(3) as Label).text)).toBe('yellow');

    // Clear with null and undefined
    repeater.items = null;
    expect(repeater.itemsLayout.getChildrenCount()).toBe(0);
    repeater.items = [1, 2];
    expect(repeater.itemsLayout.getChildrenCount()).toBe(2);
    repeater.items = undefined;
    expect(repeater.itemsLayout.getChildrenCount()).toBe(0);

    // Custom ItemsSource with getItem(index)
    repeater.items = {
      length: 2,
      getItem: (idx: number) => `item-${idx}`,
    };
    expect(repeater.itemsLayout.getChildrenCount()).toBe(2);
    expect(String((repeater.itemsLayout.getChildAt(0) as Label).text)).toBe('item-0');
    expect(String((repeater.itemsLayout.getChildAt(1) as Label).text)).toBe('item-1');
  });

  it('auto-refreshes when bound to ObservableArray (push, pop, splice)', () => {
    const repeater = new Repeater();
    mountInLoadedPage(repeater);

    const data = new ObservableArray(['red', 'green', 'blue']);
    repeater.items = data;
    expect(repeater.itemsLayout.getChildrenCount()).toBe(3);
    expect(String((repeater.itemsLayout.getChildAt(1) as Label).text)).toBe('green');

    data.push('yellow');
    expect(repeater.itemsLayout.getChildrenCount()).toBe(4);

    data.pop();
    expect(repeater.itemsLayout.getChildrenCount()).toBe(3);

    data.splice(0, 2, 'd', 'e', 'f');
    expect(repeater.itemsLayout.getChildrenCount()).toBe(4);
    expect(String((repeater.itemsLayout.getChildAt(0) as Label).text)).toBe('d');
  });

  it('supports factory function itemTemplate and app-level pipe converters inside itemTemplate', () => {
    const dateConverter = {
      toView(value: Date, format: string) {
        let result = format;
        const day = value.getDate();
        result = result.replace('DD', day < 10 ? '0' + day : String(day));
        const month = value.getMonth() + 1;
        result = result.replace('MM', month < 10 ? '0' + month : String(month));
        result = result.replace('YYYY', String(value.getFullYear()));
        return result;
      },
    };
    getApplicationResources()['dateConverter'] = dateConverter;

    const repeater = new Repeater();
    mountInLoadedPage(repeater);

    const now = new Date(2026, 11, 18);
    repeater.itemTemplate =
      '<Label id="testLabel" text="{{ date, date | dateConverter(\'DD.MM.YYYY\') }}" />';
    repeater.items = new ObservableArray([{ date: now }]);
    expect((repeater.itemsLayout.getChildAt(0) as Label).text).toBe('18.12.2026');

    // Factory function template
    repeater.itemTemplate = () => {
      const label = new Label();
      label.id = 'testLabel';
      label.bind({ sourceProperty: '$value', targetProperty: 'text', twoWay: false });
      return label;
    };
    repeater.items = [1, 2, 3];
    expect(String((repeater.itemsLayout.getChildAt(0) as Label).text)).toBe('1');
    expect(String((repeater.itemsLayout.getChildAt(2) as Label).text)).toBe('3');
  });

  it('supports multiple itemTemplates and string/function itemTemplateSelector with default fallback', () => {
    const repeater = new Repeater();
    mountInLoadedPage(repeater);

    repeater.itemTemplates = ITEM_TEMPLATES_STRING;
    const parsed = repeater.itemTemplates as KeyedTemplate[];
    expect(parsed).toHaveLength(3);
    expect(parsed.map((t) => t.key)).toEqual(['red', 'green', 'blue']);
    expect((parsed[0]!.createView() as Label).text).toBe('red');

    // Expression selector
    repeater.itemTemplate = "<Label text='default' minHeight='100' maxHeight='100'/>";
    repeater.itemTemplateSelector = "age == 20 ? 'wrong' : 'green'";
    repeater.items = [{ age: 20 }, { age: 25 }];
    expect((repeater.itemsLayout.getChildAt(0) as Label).text).toBe('default');
    expect((repeater.itemsLayout.getChildAt(1) as Label).text).toBe('green');

    // Function selector
    repeater.itemTemplateSelector = (item: { age: number }) => (item.age < 25 ? 'red' : 'blue');
    repeater.items = [{ age: 20 }, { age: 30 }];
    expect((repeater.itemsLayout.getChildAt(0) as Label).text).toBe('red');
    expect((repeater.itemsLayout.getChildAt(1) as Label).text).toBe('blue');
  });

  it('supports XML <Repeater> with <Repeater.itemTemplate>, gesture bindings, and eachChildView traversal', () => {
    const page = Builder.parse(
      `
      <Page xmlns="http://schemas.nativescript.org/tns.xsd" loaded="pageLoaded">
        <Repeater id="repeater" items="{{ items }}">
          <Repeater.itemTemplate>
            <GridLayout width="94" height="94">
              <Label text="{{ text }}" tap="{{ tapItem }}" />
            </GridLayout>
          </Repeater.itemTemplate>
        </Repeater>
      </Page>
    `,
      {
        pageLoaded(args: { object: Page }) {
          args.object.bindingContext = {
            items: [
              { text: '1', tapItem: () => {} },
              { text: '2', tapItem: () => {} },
            ],
          };
        },
      },
    ) as Page;

    const frame = new Frame();
    frame._setupUI(null);
    frame.onLoaded();
    frame.navigate(() => page);

    const repeater = page.getViewById<Repeater>('repeater')!;
    expect(repeater).toBeInstanceOf(Repeater);

    const texts: string[] = [];
    let allHaveTapObservers = true;
    const visit = (child: View): boolean => {
      if (child instanceof Label) {
        texts.push(child.text);
        const obs = child.getGestureObservers(GestureTypes.tap);
        if (!obs || obs.length === 0) {
          allHaveTapObservers = false;
        }
      } else if (child instanceof LayoutBase) {
        (child as unknown as { eachChildView(cb: (c: View) => boolean): void }).eachChildView(visit);
      }
      return true;
    };
    repeater.eachChildView(visit);

    expect(texts).toEqual(['1', '2']);
    expect(allHaveTapObservers).toBe(true);

    // Headless layout works on Repeater
    repeater.layout(0, 0, 200, 200);
    expect(repeater.itemsLayout.getChildAt(0)!.getActualSize()).toEqual({ width: 94, height: 94 });
  });
});

/* ============================================================================
 * 4. Builder Global Module Loader, File Qualifiers, Custom Components & Multi-Templates
 * ============================================================================ */

describe('Builder global loader, file qualifiers, and multi-templates', () => {
  it('resolves Builder.createViewFromEntry via globalThis.loadModule/moduleExists with _moduleName & prefix sanitization', () => {
    installGlobalModuleHost();
    const g = globalThis as unknown as GlobalTestModuleHost;
    g.registerModule!('ui/builder/component-module.xml', () => '<StackLayout><Label id="label"/></StackLayout>');

    const view = Builder.createViewFromEntry({ moduleName: 'ui/builder/component-module' });
    expect(view._moduleName).toBe('ui/builder/component-module');
    const nested = view.getViewById('label')!;
    expect(nested._moduleName).toBeUndefined();

    expect(Builder.createViewFromEntry({ moduleName: '/ui/builder/component-module' })).toBeDefined();
    expect(Builder.createViewFromEntry({ moduleName: '~/ui/builder/component-module' })).toBeDefined();
    expect(() => Builder.createViewFromEntry({ moduleName: 'ui/builder/missing-module' })).toThrow();
    expect(sanitizeModuleName('./xml-declaration/mainPage.xml')).toBe('./xml-declaration/mainPage');
    expect(sanitizeModuleName('app/views/main.page')).toBe('app/views/main.page');

    // Also works when host provides ONLY moduleExists + loadModule (no getRegisteredModules)
    delete g.getRegisteredModules;
    _setResolver(undefined);
    const fsOnlyView = Builder.createViewFromEntry({ moduleName: 'ui/builder/component-module' });
    expect(fsOnlyView._moduleName).toBe('ui/builder/component-module');
    expect(fsOnlyView.getViewById('label')).toBeDefined();
  });

  it('loads qualified XML/CSS/JS pages, createPage, cssFile, codeFile, and custom XML/code components via global.registerModule', () => {
    installGlobalModuleHost();
    const g = globalThis as unknown as GlobalTestModuleHost;
    _setResolver(
      new ModuleNameResolver({
        width: 640,
        height: 360,
        os: 'android',
        deviceType: 'phone',
      }),
    );

    let tapped = false;
    const prefix = 'qual-test';
    const rightXml = () => `<Page><Button id="test-id" class="test-class" text="right" tap="testEvent"/></Page>`;
    const rightCss = () => `.test-class { color: #008000; }`;
    const rightJs = () => ({
      testEvent: () => {
        tapped = true;
      },
    });
    const wrong = (name: string) => {
      throw new Error(`Loaded wrong module: ${name}`);
    };

    // 1. Qualified XML + CSS + JS (.land wins on 640x360)
    g.registerModule!(`${prefix}/test.xml`, wrong);
    g.registerModule!(`${prefix}/test.land.xml`, rightXml);
    g.registerModule!(`${prefix}/test.css`, wrong);
    g.registerModule!(`${prefix}/test.land.css`, rightCss);
    g.registerModule!(`${prefix}/test`, wrong);
    g.registerModule!(`${prefix}/test.land`, rightJs);

    const page1 = Builder.createViewFromEntry({ moduleName: `${prefix}/test` }) as Page;
    const btn1 = page1.getViewById<Button>('test-id')!;
    expect(btn1.text).toBe('right');
    expect(btn1.color).toBe('#008000');
    btn1._emit('tap');
    expect(tapped).toBe(true);

    // 2. Page with codeFile + cssFile attributes
    tapped = false;
    g.registerModule!(
      `${prefix}/custom-attrs.xml`,
      () =>
        `<Page codeFile="${prefix}/custom-code.js" cssFile="${prefix}/custom-style.css"><Button id="b2" class="test-class" text="right" tap="testEvent"/></Page>`,
    );
    g.registerModule!(`${prefix}/custom-attrs.css`, wrong);
    g.registerModule!(`${prefix}/custom-code`, wrong);
    g.registerModule!(`${prefix}/custom-code.land`, rightJs);
    g.registerModule!(`${prefix}/custom-style.css`, wrong);
    g.registerModule!(`${prefix}/custom-style.land.css`, rightCss);

    const page2 = Builder.createViewFromEntry({ moduleName: `${prefix}/custom-attrs` }) as Page;
    const btn2 = page2.getViewById<Button>('b2')!;
    expect(btn2.color).toBe('#008000');
    btn2._emit('tap');
    expect(tapped).toBe(true);

    // 3. Custom component with codeFile + cssFile must NOT load default MyComponent.css (wrong)
    tapped = false;
    g.registerModule!(
      `${prefix}/host-cc.xml`,
      () => `<Page xmlns:cc="${prefix}/component"><cc:MyComponent/></Page>`,
    );
    g.registerModule!(
      `${prefix}/component/MyComponent.xml`,
      () =>
        `<Button codeFile="${prefix}/component/cc-code.js" cssFile="${prefix}/component/cc-style.css" id="cc-btn" class="test-class" text="right" tap="testEvent"/>`,
    );
    g.registerModule!(`${prefix}/component/MyComponent.css`, wrong);
    g.registerModule!(`${prefix}/component/cc-code`, wrong);
    g.registerModule!(`${prefix}/component/cc-code.land`, rightJs);
    g.registerModule!(`${prefix}/component/cc-style.css`, wrong);
    g.registerModule!(`${prefix}/component/cc-style.land.css`, rightCss);

    const page3 = Builder.createViewFromEntry({ moduleName: `${prefix}/host-cc` }) as Page;
    const btn3 = page3.getViewById<Button>('cc-btn')!;
    expect(btn3.text).toBe('right');
    expect(btn3.color).toBe('#008000');
    btn3._emit('tap');
    expect(tapped).toBe(true);

    // 4. Code-only custom component (xmlns points to JS module exporting class)
    class CodeComp extends Button {
      constructor() {
        super();
        this.id = 'code-btn';
        this.className = 'test-class';
        this.text = 'fromCode';
      }
    }
    g.registerModule!(
      `${prefix}/host-code.xml`,
      () => `<Page xmlns:cc="${prefix}/code-mod"><cc:CodeComp/></Page>`,
    );
    g.registerModule!(`${prefix}/code-mod`, () => ({ CodeComp }));
    g.registerModule!(`${prefix}/code-mod.css`, rightCss);

    const page4 = Builder.createViewFromEntry({ moduleName: `${prefix}/host-code` }) as Page;
    const btn4 = page4.getViewById<Button>('code-btn')!;
    expect(btn4.text).toBe('fromCode');
    expect(btn4.color).toBe('#008000');
  });

  it('parses nested multi-parser templates inside TabView -> ListView.itemTemplates cleanly', () => {
    const xml = `
      <TabView>
        <TabView.items>
          <TabViewItem title="My Tab">
            <TabViewItem.view>
              <ListView items="{{ $value }}" itemTemplateSelector="selectItemTemplate">
                <ListView.itemTemplates>
                  <template key="foo">
                    <Label text="{{ title }}" />
                  </template>
                </ListView.itemTemplates>
              </ListView>
            </TabViewItem.view>
          </TabViewItem>
        </TabView.items>
      </TabView>
    `;

    const view = Builder.parse(xml) as TabView;
    expect(view).toBeInstanceOf(TabView);
    expect(view.items).toHaveLength(1);
    const listView = view.items![0]!.view as ListView;
    expect(listView).toBeInstanceOf(ListView);
    const templates = listView.itemTemplates as KeyedTemplate[];
    expect(templates).toHaveLength(1);
    expect(templates[0]!.key).toBe('foo');

    const rendered = templates[0]!.createView() as Label;
    rendered.bindingContext = fromObject({ title: 'Hello Foo' });
    expect(rendered.text).toBe('Hello Foo');
  });
});
