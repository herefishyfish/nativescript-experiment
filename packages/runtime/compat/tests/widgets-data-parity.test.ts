import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  ChangeType,
  Observable,
  ObservableArray,
  WrappedValue,
  fromObject,
  fromObjectRecursive,
  type ChangedData,
  type EventData,
  type PropertyChangeData,
} from '../src/observable.js';
import { clearElementRegistry, hasElement } from '../src/registry.js';
import { installNativeViewBridge } from '../src/view.js';
import { VirtualArray, type ItemsLoading } from '../src/virtual-array.js';
import { addWeakEventListener, removeWeakEventListener } from '../src/weak-event-listener.js';
import {
  ActivityIndicator,
  Builder,
  FormattedString,
  HtmlView,
  Label,
  ListView,
  Page,
  Progress,
  SearchBar,
  SegmentedBar,
  SegmentedBarItem,
  Slider,
  Span,
  StackLayout,
  Switch,
  TextField,
  TextView,
  WebView,
  registerCoreElements,
  type ItemEventData,
  type LoadEventData,
  type SelectedIndexChangedEventData,
} from '../src/index.js';

describe('Observable legacy parity', () => {
  it('exposes _createPropertyChangeData and _emit', () => {
    class TestObs extends Observable {
      trigger() {
        this._emit('tested');
      }
    }

    const obs = new TestObs();
    expect(typeof obs._createPropertyChangeData).toBe('function');
    expect(typeof obs._emit).toBe('function');

    const data = obs._createPropertyChangeData('count', 42, 10);
    expect(data).toEqual({
      eventName: Observable.propertyChangeEvent,
      object: obs,
      propertyName: 'count',
      value: 42,
      oldValue: 10,
    });

    const seen: EventData[] = [];
    obs.on('tested', (e) => seen.push(e));
    obs.trigger();
    expect(seen).toHaveLength(1);
    expect(seen[0]).toEqual({ eventName: 'tested', object: obs });
  });

  it('does not split comma-separated event names or trim whitespace (NS 8+ parity)', () => {
    const obs = new Observable();
    let count = 0;
    const events = `${Observable.propertyChangeEvent}  ,  tested`;
    const cb = () => {
      count++;
    };

    obs.addEventListener(events, cb);
    expect(obs.hasListeners(events)).toBe(true);
    expect(obs.hasListeners(Observable.propertyChangeEvent)).toBe(false);
    expect(obs.hasListeners('tested')).toBe(false);

    obs.set('x', 1);
    obs._emit('tested');
    expect(count).toBe(0);

    obs.removeEventListener(events, cb);
    expect(obs.hasListeners(events)).toBe(false);
  });

  it('enforces [eventName, callback, thisArg] identity with indistinct falsy thisArgs', () => {
    const obs = new Observable();
    let count = 0;
    const cb = () => {
      count++;
    };
    const ev = Observable.propertyChangeEvent;

    // Duplicate registration with no thisArg is a no-op
    obs.addEventListener(ev, cb);
    obs.addEventListener(ev, cb);
    obs.set('a', 1);
    expect(count).toBe(1);
    obs.removeEventListener(ev, cb);
    expect(obs.hasListeners(ev)).toBe(false);

    // Distinct truthy thisArgs are distinct identities
    count = 0;
    obs.addEventListener(ev, cb);
    obs.addEventListener(ev, cb, 1);
    obs.addEventListener(ev, cb, 2);
    obs.set('a', 2);
    expect(count).toBe(3);
    obs.removeEventListener(ev, cb);
    expect(obs.hasListeners(ev)).toBe(false);

    // Removing with explicit thisArg only removes that one
    count = 0;
    obs.addEventListener(ev, cb, 1);
    obs.addEventListener(ev, cb, 2);
    obs.set('a', 3);
    expect(count).toBe(2);
    obs.removeEventListener(ev, cb, 2);
    expect(obs.hasListeners(ev)).toBe(true);
    obs.removeEventListener(ev, cb, 1);
    expect(obs.hasListeners(ev)).toBe(false);

    // All falsy thisArgs share one identity
    count = 0;
    obs.addEventListener(ev, cb);
    obs.addEventListener(ev, cb, 0);
    obs.addEventListener(ev, cb, false);
    obs.addEventListener(ev, cb, null);
    obs.addEventListener(ev, cb, undefined);
    obs.addEventListener(ev, cb, '');
    obs.set('a', 4);
    expect(count).toBe(1);
  });

  it('matches fromObject / fromObjectRecursive property semantics and WrappedValue("")', () => {
    const arr = new ObservableArray<number>();
    const vm1 = fromObject({});
    vm1.set('p', arr);
    expect(vm1.get('p')).toBe(arr);
    expect((vm1 as unknown as { p?: unknown }).p).toBeUndefined();

    const vm2 = fromObject({ p: null });
    vm2.set('p', arr);
    expect(vm2.get('p')).toBe(arr);
    expect((vm2 as unknown as { p?: unknown }).p).toBe(arr);

    const inner = { k: 1 };
    const source = { name: 'a', value: inner, nothing: null, list: arr };
    const deep = fromObjectRecursive(source);
    expect(source.value).toBe(inner);
    expect(deep.get('nothing')).toBeNull();
    expect(deep.get('list')).toBe(arr);

    const emptyVm = fromObject({ property1: '' });
    emptyVm.set('property1', WrappedValue.wrap(''));
    expect(emptyVm.get('property1')).toBe('');
  });
});

describe('ObservableArray legacy parity', () => {
  it('returns ObservableArray from concat, slice, splice, map, filter, reverse, and sort', () => {
    const arr = new ObservableArray([1, 2, 3]);

    const combined = arr.concat([4, 5, 6]);
    expect(combined).toBeInstanceOf(ObservableArray);
    expect(combined.length).toBe(6);
    expect(combined.getItem(4)).toBe(5);

    const sliced = combined.slice(2, 4);
    expect(sliced).toBeInstanceOf(ObservableArray);
    expect(sliced.length).toBe(2);
    expect(sliced.getItem(1)).toBe(4);

    const mapped = arr.map((x) => x * 10);
    expect(mapped).toBeInstanceOf(ObservableArray);
    expect(mapped.getItem(1)).toBe(20);

    const filtered = combined.filter((x) => x % 2 === 0);
    expect(filtered).toBeInstanceOf(ObservableArray);
    expect(filtered.toArray()).toEqual([2, 4, 6]);

    const reversed = new ObservableArray([1, 2, 3]).reverse();
    expect(reversed).toBeInstanceOf(ObservableArray);
    expect(reversed.getItem(0)).toBe(3);

    const sorted = new ObservableArray([10, 100, 1]).sort((a, b) => a - b);
    expect(sorted).toBeInstanceOf(ObservableArray);
    expect(sorted.getItem(2)).toBe(100);

    const spliced = new ObservableArray(['one', 'two', 'three']).splice(1, 2, 'six', 'seven');
    expect(spliced).toBeInstanceOf(ObservableArray);
    expect(spliced.length).toBe(2);
    expect(spliced.getItem(0)).toBe('two');
  });

  it('normalizes splice indices and emits Splice on length setter changes', () => {
    const a1 = new ObservableArray([0]);
    let last: ChangedData<number> | undefined;
    a1.on<ChangedData<number>>(ObservableArray.changeEvent, (e) => {
      last = e;
    });
    a1.splice(2, 2, 1);
    expect(last).toMatchObject({
      action: ChangeType.Splice,
      index: 1,
      removed: [],
      addedCount: 1,
    });

    const a2 = new ObservableArray([1, 2, 3]);
    const events: ChangedData<number>[] = [];
    a2.on<ChangedData<number>>(ObservableArray.changeEvent, (e) => events.push(e));
    a2.length = 1;
    expect(a2.length).toBe(1);
    expect(events[0]).toMatchObject({
      action: ChangeType.Splice,
      index: 1,
      removed: [2, 3],
      addedCount: 0,
    });

    const a3 = new ObservableArray([1, 2, 3]);
    let growEvent: ChangedData<number> | undefined;
    a3.on<ChangedData<number>>(ObservableArray.changeEvent, (e) => {
      growEvent = e;
    });
    a3.length = 5;
    expect(a3.length).toBe(5);
    expect(growEvent).toMatchObject({
      action: ChangeType.Splice,
      index: 3,
      removed: [],
      addedCount: 2,
    });
  });

  it('supports join, toJSON, includes, find, findIndex, every, some, reduce, reduceRight, and Label binding', () => {
    const arr = new ObservableArray([1, 2, 3]);
    expect(arr.join()).toBe('1,2,3');
    expect(arr.join('.')).toBe('1.2.3');
    expect(arr.toJSON()).toEqual([1, 2, 3]);
    expect(arr.toString()).toBe('1,2,3');
    expect(arr.includes(2)).toBe(true);
    expect(arr.find((x) => x > 1)).toBe(2);
    expect(arr.findIndex((x) => x === 3)).toBe(2);
    expect(arr.every((x) => x > 0)).toBe(true);
    expect(arr.some((x) => x === 2)).toBe(true);
    expect(arr.reduce((a, b) => a + b)).toBe(6);
    expect(arr.reduce((a, b) => a + b, 5)).toBe(11);
    expect(arr.reduceRight((a, b) => a + b)).toBe(6);
    expect(arr.reduceRight((a, b) => a + b, 5)).toBe(11);

    const objs = new ObservableArray([{ prop: 1 }, { prop: 2 }, { prop: 3 }]);
    expect(objs.reduce((acc, item) => acc + item.prop, 0)).toBe(6);
    expect(objs.reduceRight((acc, item) => acc + item.prop, 0)).toBe(6);

    // Label length binding (as in legacy observable-array-tests.ts)
    const label = new Label();
    label.set('testProperty', 0);
    label.bind({ sourceProperty: 'length', targetProperty: 'testProperty' }, arr);
    expect(label.get('testProperty')).toBe(3);
    arr.push(4);
    expect(label.get('testProperty')).toBe(4);
    arr.pop();
    expect(label.get('testProperty')).toBe(3);
    arr.shift();
    expect(label.get('testProperty')).toBe(2);
    arr.unshift(9, 8);
    expect(label.get('testProperty')).toBe(4);
  });
});

describe('VirtualArray legacy parity', () => {
  it('supports length, setItem, load, length +/- ChangeType, and paged itemsLoading ranges', () => {
    const va = new VirtualArray<number>(100);
    va.loadSize = 15;
    expect(va.length).toBe(100);

    const changes: ChangedData<number>[] = [];
    va.on<ChangedData<number>>(VirtualArray.changeEvent, (e) => changes.push(e));

    va.setItem(0, 0);
    expect(va.getItem(0)).toBe(0);
    expect(changes[0]).toMatchObject({
      eventName: 'change',
      action: ChangeType.Update,
      index: 0,
      addedCount: 1,
    });
    expect(changes[0]?.removed.length).toBe(1);

    va.load(10, [10, 11, 12]);
    expect(changes[1]).toMatchObject({
      action: ChangeType.Update,
      index: 10,
      addedCount: 3,
    });
    expect(changes[1]?.removed.length).toBe(3);

    va.length += va.loadSize;
    expect(changes[2]).toMatchObject({
      action: ChangeType.Add,
      index: 100,
      addedCount: 15,
    });
    expect(changes[2]?.removed.length).toBe(0);

    va.length -= va.loadSize;
    expect(changes[3]).toMatchObject({
      action: ChangeType.Delete,
      index: 115,
      addedCount: 0,
    });
    expect(changes[3]?.removed.length).toBe(15);

    // Split unloaded ranges inside a page
    const paged = new VirtualArray<number>(100);
    paged.loadSize = 15;
    paged.setItem(0, 0);
    paged.setItem(5, 5);

    const requests: ItemsLoading[] = [];
    paged.on<ItemsLoading>(VirtualArray.itemsLoadingEvent, (e) => requests.push(e));

    // Loaded item does not trigger itemsLoading
    paged.getItem(0);
    expect(requests).toHaveLength(0);

    // Unloaded item triggers two split ranges [1..4] and [6..14]
    paged.getItem(1);
    expect(requests).toHaveLength(2);
    expect(requests[0]).toMatchObject({ eventName: 'itemsLoading', index: 1, count: 4 });
    expect(requests[1]).toMatchObject({ eventName: 'itemsLoading', index: 6, count: 9 });
  });
});

describe('WeakEventListener legacy parity', () => {
  it('validates arguments, binds target as this, and detaches when all listeners are removed', () => {
    const empty = () => {};
    expect(() => addWeakEventListener(undefined as any, 'e', empty, {})).toThrow();
    expect(() => addWeakEventListener(new Observable(), 'e', empty, undefined as any)).toThrow();
    expect(() => addWeakEventListener(new Observable(), 'e', undefined as any, {})).toThrow();
    expect(() => addWeakEventListener(new Observable(), undefined as any, empty, {})).toThrow();

    const source = new Observable();
    const target1 = { count: 0 };
    const target2 = { count: 0 };
    const handler = function (this: { count: number }) {
      this.count++;
    };

    addWeakEventListener(source, Observable.propertyChangeEvent, handler, target1);
    addWeakEventListener(source, Observable.propertyChangeEvent, handler, target2);

    source.set('prop', 'val');
    expect(target1.count).toBe(1);
    expect(target2.count).toBe(1);

    removeWeakEventListener(source, Observable.propertyChangeEvent, handler, target1);
    source.set('prop', 'val2');
    expect(target1.count).toBe(1);
    expect(target2.count).toBe(2);

    removeWeakEventListener(source, Observable.propertyChangeEvent, handler, target2);
    expect(source.hasListeners(Observable.propertyChangeEvent)).toBe(false);
    expect(source._observers[Observable.propertyChangeEvent]).toBeUndefined();
  });
});

describe('FormattedString and Span parity', () => {
  it('propagates span add/remove/property changes and wraps color names', () => {
    const label = new Label();
    const fs = new FormattedString();
    const s1 = new Span();
    s1.fontSize = 15;
    s1.text = 'Hello ';
    s1.color = 'red';

    let changedCount = 0;
    fs.addEventListener(Observable.propertyChangeEvent, () => {
      changedCount++;
    });

    fs.spans.push(s1);
    label.formattedText = fs;

    expect(changedCount).toBe(1);
    expect(fs.spans.getItem(0).hasListeners(Observable.propertyChangeEvent)).toBe(true);
    expect(fs.spans.getItem(0).color?.name).toBe('red');

    s1.fontSize = 17;
    expect(changedCount).toBe(2);
    expect(fs.spans.getItem(0).fontSize).toBe(17);

    const s2 = new Span();
    s2.text = 'World';
    s2.backgroundColor = 'blue';
    fs.spans.push(s2);
    expect(fs.spans.getItem(1).backgroundColor?.name).toBe('blue');
    expect(fs.toString()).toBe('Hello World');

    const popped = fs.spans.pop();
    expect(popped?.hasListeners(Observable.propertyChangeEvent)).toBe(false);
  });
});

describe('Zero-Mason compat widgets (headless & mock Android)', () => {
  const prevAndroid = (globalThis as Record<string, unknown>).android;
  const prevAndroidX = (globalThis as Record<string, unknown>).androidx;

  afterEach(() => {
    installNativeViewBridge(null);
    if (prevAndroid === undefined) {
      delete (globalThis as Record<string, unknown>).android;
    } else {
      (globalThis as Record<string, unknown>).android = prevAndroid;
    }
    if (prevAndroidX === undefined) {
      delete (globalThis as Record<string, unknown>).androidx;
    } else {
      (globalThis as Record<string, unknown>).androidx = prevAndroidX;
    }
    clearElementRegistry();
  });

  it('implements Switch, Slider, Progress, and ActivityIndicator clamping/coercion/events', () => {
    // Switch
    const sw = new Switch();
    expect(sw.checked).toBe(false);
    const model = new Observable();
    model.set('enabled', true);
    sw.bind({ sourceProperty: 'enabled', targetProperty: 'checked' }, model);
    expect(sw.checked).toBe(true);
    model.set('enabled', false);
    expect(sw.checked).toBe(false);

    // Slider coercion across all property orderings
    const slider = new Slider();
    expect(slider.value).toBe(0);
    expect(slider.minValue).toBe(0);
    expect(slider.maxValue).toBe(100);

    slider.maxValue = 120;
    slider.value = 80;
    slider.minValue = 50;
    slider.maxValue = 30;
    expect(slider.minValue).toBe(50);
    expect(slider.maxValue).toBe(50);
    expect(slider.value).toBe(50);

    const s2 = new Slider();
    s2.maxValue = 100;
    s2.value = 50;
    s2.minValue = 0;
    const changedProps: string[] = [];
    s2.on<PropertyChangeData>('valueChange', (e) => changedProps.push(e.propertyName));
    s2.on<PropertyChangeData>('minValueChange', (e) => changedProps.push(e.propertyName));
    s2.minValue = 60;
    expect(s2.value).toBe(60);
    expect(changedProps).toContain('minValue');
    expect(changedProps).toContain('value');

    // Progress coercion
    const progress = new Progress();
    expect(progress.value).toBe(0);
    expect(progress.maxValue).toBe(100);
    progress.value = 50;
    const progressChanged: string[] = [];
    progress.on<PropertyChangeData>('valueChange', (e) => progressChanged.push(e.propertyName));
    progress.on<PropertyChangeData>('maxValueChange', (e) => progressChanged.push(e.propertyName));
    progress.maxValue = 40;
    expect(progress.value).toBe(40);
    expect(progressChanged).toEqual(['value', 'maxValue']);

    // ActivityIndicator
    const ai = new ActivityIndicator();
    expect(ai.busy).toBe(false);
    ai.busy = true;
    expect(ai.busy).toBe(true);
  });

  it('implements ListView items, ObservableArray live refresh, itemLoading, and itemTap', () => {
    const lv = new ListView();
    expect(lv.items).toBeUndefined();
    expect(lv.iosScrollEdgeEffect).toBe('automatic');

    const loadedIndexes: number[] = [];
    lv.on<ItemEventData>(ListView.itemLoadingEvent, (args) => {
      if (!args.view) {
        args.view = new Label();
      }
      (args.view as Label).text = `row-${args.index}`;
      loadedIndexes.push(args.index);
    });

    const items = new ObservableArray(['a', 'b', 'c']);
    lv.items = items;
    expect(loadedIndexes).toEqual([0, 1, 2]);
    expect(lv.realizedItemCount).toBe(3);
    expect((lv.getItemView(1) as Label).text).toBe('row-1');

    // ObservableArray mutation automatically triggers refresh
    loadedIndexes.length = 0;
    items.push('d');
    expect(lv.realizedItemCount).toBe(4);
    expect(loadedIndexes).toEqual([0, 1, 2, 3]);

    // itemTapEvent
    const taps: number[] = [];
    lv.on<ItemEventData>(ListView.itemTapEvent, (e) => taps.push(e.index));
    lv._emitItemTap(2);
    expect(taps).toEqual([2]);

    // Clearing items tears down realized views
    lv.items = null;
    expect(lv.realizedItemCount).toBe(0);
  });

  it('implements TextField, TextView, HtmlView, WebView, SearchBar, and SegmentedBar headlessly', () => {
    const tf = new TextField();
    tf.hint = 'Email';
    tf.secure = true;
    tf.text = 'alice@example.com';
    tf.setSelection(0, 5);
    expect(tf.hint).toBe('Email');
    expect(tf.secure).toBe(true);
    expect(tf.selectionStart).toBe(0);
    expect(tf.selectionStop).toBe(5);
    const returnSpy = vi.fn();
    tf.on(TextField.returnPressEvent, returnSpy);
    tf._emitReturnPress();
    expect(returnSpy).toHaveBeenCalledTimes(1);

    const tv = new TextView();
    tv.text = 'Line 1\nLine 2';
    expect(tv.editable).toBe(true);

    const hv = new HtmlView();
    hv.html = '<b>Bold</b>';
    expect(hv.html).toBe('<b>Bold</b>');

    const wv = new WebView();
    const loadEvents: LoadEventData[] = [];
    wv.on<LoadEventData>(WebView.loadStartedEvent, (e) => loadEvents.push(e));
    wv.on<LoadEventData>(WebView.loadFinishedEvent, (e) => loadEvents.push(e));
    wv._setupUI(null);
    wv.src = 'https://example.com/a';
    wv.src = 'https://example.com/b';
    expect(wv.canGoBack).toBe(true);
    expect(wv.canGoForward).toBe(false);
    wv.goBack();
    expect(wv.canGoForward).toBe(true);
    expect(loadEvents.some((e) => e.eventName === WebView.loadFinishedEvent)).toBe(true);

    const sb = new SearchBar();
    sb.hint = 'Search...';
    sb.text = 'query';
    const submitSpy = vi.fn();
    const clearSpy = vi.fn();
    sb.on(SearchBar.submitEvent, submitSpy);
    sb.on(SearchBar.clearEvent, clearSpy);
    sb._emitSubmit();
    sb._emitClear();
    expect(submitSpy).toHaveBeenCalledTimes(1);
    expect(clearSpy).toHaveBeenCalledTimes(1);
    expect(sb.text).toBe('');

    const seg = new SegmentedBar();
    expect(seg.selectedIndex).toBe(-1);
    const idxEvents: SelectedIndexChangedEventData[] = [];
    seg.on<SelectedIndexChangedEventData>(SegmentedBar.selectedIndexChangedEvent, (e) =>
      idxEvents.push(e),
    );
    const i1 = new SegmentedBarItem();
    i1.title = 'First';
    const i2 = new SegmentedBarItem();
    i2.title = 'Second';
    seg.items = [i1, i2];
    expect(seg.selectedIndex).toBe(0);
    seg.selectedIndex = 99;
    expect(seg.selectedIndex).toBe(1);
    expect(idxEvents[idxEvents.length - 1]).toMatchObject({ oldIndex: 0, newIndex: 1 });
  });

  it('instantiates real Android widget classes when _context is present on Android', () => {
    const created: string[] = [];

    class MockEditText {
      text = '';
      hint = '';
      singleLine: boolean | undefined;
      inputType = 0;
      constructor(public ctx: unknown) {
        created.push('EditText');
      }
      setText(t: string) {
        this.text = t;
      }
      setHint(h: string) {
        this.hint = h;
      }
      setSingleLine(v: boolean) {
        this.singleLine = v;
      }
      setInputType(t: number) {
        this.inputType = t;
      }
    }

    class MockSwitchCompat {
      checked = false;
      listener: { onCheckedChanged(v: unknown, c: boolean): void } | null = null;
      constructor(public ctx: unknown) {
        created.push('SwitchCompat');
      }
      setChecked(v: boolean) {
        this.checked = v;
        this.listener?.onCheckedChanged(this, v);
      }
      isChecked() {
        return this.checked;
      }
      setOnCheckedChangeListener(l: { onCheckedChanged(v: unknown, c: boolean): void }) {
        this.listener = l;
      }
    }

    class MockSeekBar {
      max = 100;
      progress = 0;
      listener: { onProgressChanged(s: unknown, p: number, u: boolean): void } | null = null;
      constructor(public ctx: unknown) {
        created.push('SeekBar');
      }
      setMax(m: number) {
        this.max = m;
      }
      getMax() {
        return this.max;
      }
      setProgress(p: number) {
        this.progress = p;
      }
      getProgress() {
        return this.progress;
      }
      setOnSeekBarChangeListener(l: { onProgressChanged(s: unknown, p: number, u: boolean): void }) {
        this.listener = l;
      }
    }

    class MockProgressBar {
      indeterminate = false;
      visibility = 0;
      max = 100;
      progress = 0;
      constructor(public ctx: unknown, public attrs?: unknown, public defStyle?: unknown) {
        created.push('ProgressBar');
      }
      setIndeterminate(v: boolean) {
        this.indeterminate = v;
      }
      setVisibility(v: number) {
        this.visibility = v;
      }
      getVisibility() {
        return this.visibility;
      }
      setMax(m: number) {
        this.max = m;
      }
      setProgress(p: number) {
        this.progress = p;
      }
    }

    class MockListView {
      constructor(public ctx: unknown) {
        created.push('ListView');
      }
    }

    class MockWebView {
      loadedUrl = '';
      constructor(public ctx: unknown) {
        created.push('WebView');
      }
      loadUrl(u: string) {
        this.loadedUrl = u;
      }
      stopLoading() {}
    }

    class MockTextView {
      text: unknown = '';
      constructor(public ctx: unknown) {
        created.push('TextView');
      }
      setText(t: unknown) {
        this.text = t;
      }
      getText() {
        return this.text;
      }
    }

    class MockSearchView {
      query = '';
      hint = '';
      constructor(public ctx: unknown) {
        created.push('SearchView');
      }
      setQuery(q: string) {
        this.query = q;
      }
      setQueryHint(h: string) {
        this.hint = h;
      }
    }

    class MockTabHost {
      currentTab = 0;
      constructor(public ctx: unknown) {
        created.push('TabHost');
      }
      setCurrentTab(i: number) {
        this.currentTab = i;
      }
    }

    (globalThis as Record<string, unknown>).androidx = {
      appcompat: { widget: { SwitchCompat: MockSwitchCompat } },
    };
    (globalThis as Record<string, unknown>).android = {
      R: { attr: { progressBarStyleHorizontal: 0x01010078 } },
      text: { Html: { fromHtml: (s: string) => `HTML:${s}` } },
      webkit: { WebView: MockWebView },
      widget: {
        EditText: MockEditText,
        SeekBar: MockSeekBar,
        ProgressBar: MockProgressBar,
        ListView: MockListView,
        TextView: MockTextView,
        SearchView: MockSearchView,
        TabHost: MockTabHost,
      },
    };

    const mockCtx = { tag: 'activity' };
    installNativeViewBridge({
      platform: 'android',
      context: mockCtx,
      registerNativeView: () => 1,
    });

    const tf = new TextField();
    tf.hint = 'Name';
    tf.secure = true;
    tf._setupUI(null);
    expect(tf.android).toBeInstanceOf(MockEditText);
    expect((tf.android as MockEditText).singleLine).toBe(true);
    expect((tf.android as MockEditText).inputType).toBe(0x81);

    const sw = new Switch();
    sw._setupUI(null);
    expect(sw.android).toBeInstanceOf(MockSwitchCompat);
    sw.checked = true;
    expect((sw.android as MockSwitchCompat).isChecked()).toBe(true);

    const sl = new Slider();
    sl.minValue = 10;
    sl.maxValue = 20;
    sl.value = 15;
    sl._setupUI(null);
    expect(sl.android).toBeInstanceOf(MockSeekBar);
    expect((sl.android as MockSeekBar).getMax()).toBe(10);
    expect((sl.android as MockSeekBar).getProgress()).toBe(5);

    const pr = new Progress();
    pr.maxValue = 50;
    pr.value = 25;
    pr._setupUI(null);
    expect(pr.android).toBeInstanceOf(MockProgressBar);
    expect((pr.android as MockProgressBar).max).toBe(50);
    expect((pr.android as MockProgressBar).progress).toBe(25);

    const ai = new ActivityIndicator();
    ai._setupUI(null);
    expect((ai.android as MockProgressBar).getVisibility()).toBe(4);
    ai.busy = true;
    expect((ai.android as MockProgressBar).getVisibility()).toBe(0);

    const lv = new ListView();
    lv._setupUI(null);
    expect(lv.android).toBeInstanceOf(MockListView);

    const hv = new HtmlView();
    hv.html = '<b>Hi</b>';
    hv._setupUI(null);
    expect((hv.android as MockTextView).getText()).toBe('HTML:<b>Hi</b>');

    const wv = new WebView();
    wv.src = 'https://nativescript.org';
    wv._setupUI(null);
    expect((wv.android as MockWebView).loadedUrl).toBe('https://nativescript.org');

    const sb = new SearchBar();
    sb.hint = 'Find';
    sb.text = 'ns';
    sb._setupUI(null);
    expect((sb.android as MockSearchView).query).toBe('ns');
    expect((sb.android as MockSearchView).hint).toBe('Find');

    const seg = new SegmentedBar();
    const sItem1 = new SegmentedBarItem();
    sItem1.title = 'A';
    const sItem2 = new SegmentedBarItem();
    sItem2.title = 'B';
    seg.items = [sItem1, sItem2];
    seg.selectedIndex = 1;
    seg._setupUI(null);
    expect((seg.android as MockTabHost).currentTab).toBe(1);

    expect(created).toEqual([
      'EditText',
      'SwitchCompat',
      'SeekBar',
      'ProgressBar',
      'ProgressBar',
      'ListView',
      'TextView',
      'WebView',
      'SearchView',
      'TabHost',
    ]);
  });

  it('registers all new widgets in registerCoreElements()', () => {
    registerCoreElements();
    for (const name of [
      'TextField',
      'TextView',
      'Switch',
      'Slider',
      'ListView',
      'ActivityIndicator',
      'Progress',
      'HtmlView',
      'WebView',
      'SearchBar',
      'SegmentedBar',
      'SegmentedBarItem',
      'FormattedString',
      'Span',
    ]) {
      expect(hasElement(name)).toBe(true);
    }
  });

  it('inherits bindingContext on all widgets via ViewBase and parses new widgets via Builder', () => {
    const page = Builder.parse(`
      <Page>
        <StackLayout>
          <Label id="lbl" text="{{ title }}" />
          <TextField id="tf" text="{{ input }}" />
          <TextView id="tv" text="{{ notes }}" />
          <Switch id="sw" checked="{{ enabled }}" />
          <Slider id="sl" value="{{ amount }}" />
          <Progress id="pr" value="{{ pct }}" />
          <ActivityIndicator id="ai" busy="{{ loading }}" />
          <ListView id="lv" />
          <HtmlView id="hv" html="<p>ok</p>" />
          <WebView id="wv" />
          <SearchBar id="sb" hint="Find" />
          <SegmentedBar id="seg">
            <SegmentedBar.items>
              <SegmentedBarItem title="One" />
              <SegmentedBarItem title="Two" />
            </SegmentedBar.items>
          </SegmentedBar>
        </StackLayout>
      </Page>
    `) as Page;

    expect(page).toBeInstanceOf(Page);
    expect(page.content).toBeInstanceOf(StackLayout);

    const vm = fromObject({
      title: 'Hello',
      input: 'abc',
      notes: 'multiline',
      enabled: true,
      amount: 42,
      pct: 75,
      loading: true,
    });
    page.bindingContext = vm;

    const lbl = page.getViewById<Label>('lbl')!;
    const tf = page.getViewById<TextField>('tf')!;
    const tv = page.getViewById<TextView>('tv')!;
    const sw = page.getViewById<Switch>('sw')!;
    const sl = page.getViewById<Slider>('sl')!;
    const pr = page.getViewById<Progress>('pr')!;
    const ai = page.getViewById<ActivityIndicator>('ai')!;
    const lv = page.getViewById<ListView>('lv')!;
    const hv = page.getViewById<HtmlView>('hv')!;
    const wv = page.getViewById<WebView>('wv')!;
    const sb = page.getViewById<SearchBar>('sb')!;
    const seg = page.getViewById<SegmentedBar>('seg')!;

    expect(lbl.bindingContext).toBe(vm);
    expect(lbl.text).toBe('Hello');
    expect(tf.bindingContext).toBe(vm);
    expect(tf.text).toBe('abc');
    expect(tv.text).toBe('multiline');
    expect(sw.bindingContext).toBe(vm);
    expect(sw.checked).toBe(true);
    expect(sl.bindingContext).toBe(vm);
    expect(sl.value).toBe(42);
    expect(pr.bindingContext).toBe(vm);
    expect(pr.value).toBe(75);
    expect(ai.bindingContext).toBe(vm);
    expect(ai.busy).toBe(true);
    expect(lv.bindingContext).toBe(vm);
    expect(hv.html).toBe('<p>ok</p>');
    expect(wv).toBeInstanceOf(WebView);
    expect(sb.hint).toBe('Find');
    expect(seg.items?.length).toBe(2);

    vm.set('title', 'Updated');
    vm.set('enabled', false);
    expect(lbl.text).toBe('Updated');
    expect(sw.checked).toBe(false);
  });
});
