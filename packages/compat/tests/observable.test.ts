import { describe, expect, it, vi } from 'vitest';
import {
  ChangeType,
  Observable,
  ObservableArray,
  WrappedValue,
  fromObject,
  fromObjectRecursive,
  type ChangedData,
  type PropertyChangeData,
} from '../src/observable.js';

describe('Observable', () => {
  it('supports get, set, propertyChange events, and WrappedValue', () => {
    const obs = new Observable();
    const events: PropertyChangeData[] = [];
    obs.on<PropertyChangeData>(Observable.propertyChangeEvent, (data) => {
      events.push(data);
    });

    obs.set('title', 'Hello');
    expect(obs.get('title')).toBe('Hello');
    expect(events).toHaveLength(1);
    expect(events[0]?.propertyName).toBe('title');
    expect(events[0]?.value).toBe('Hello');
    expect(events[0]?.oldValue).toBeUndefined();

    // Same reference is ignored unless wrapped
    obs.set('title', 'Hello');
    expect(events).toHaveLength(1);

    obs.set('title', WrappedValue.wrap('Hello'));
    expect(events).toHaveLength(2);
    expect(obs.get('title')).toBe('Hello');
  });

  it('supports exact event names (no comma-splitting), thisArg, once, and mutation during dispatch', () => {
    const obs = new Observable();
    const calls: string[] = [];
    const ctx = { tag: 'ctx' };

    const handler = function (this: { tag?: string }, data: { eventName: string }) {
      calls.push(`${this?.tag ?? 'none'}:${data.eventName}`);
    };

    obs.on('tap', handler, ctx);
    obs.on('longPress', handler, ctx);
    obs.once('tap', () => {
      calls.push('once:tap');
      obs.off('tap', handler, ctx);
    });

    obs.notify({ eventName: 'tap', object: obs });
    expect(calls).toEqual(['ctx:tap', 'once:tap']);

    // Handler was removed for tap (still registered for longPress), once was auto-removed
    obs.notify({ eventName: 'tap', object: obs });
    obs.notify({ eventName: 'longPress', object: obs });
    expect(calls).toEqual(['ctx:tap', 'once:tap', 'ctx:longPress']);
    expect(obs.hasListeners('tap')).toBe(false);
    expect(obs.hasListeners('longPress')).toBe(true);

    obs.off('longPress');
    expect(obs.hasListeners('longPress')).toBe(false);
  });

  it('wraps objects with fromObject and fromObjectRecursive (including cycles)', () => {
    const shallow = fromObject({ count: 1, nested: { label: 'raw' } });
    const spy = vi.fn();
    shallow.on(Observable.propertyChangeEvent, spy);

    (shallow as unknown as { count: number }).count = 2;
    expect(spy).toHaveBeenCalledTimes(1);
    expect(shallow.get('nested')).not.toBeInstanceOf(Observable);

    const cyclic: Record<string, unknown> = {
      user: { name: 'Ada', tags: ['a', 'b'] },
    };
    cyclic['self'] = cyclic;

    const deep = fromObjectRecursive(cyclic);
    expect(deep.get('self')).toBe(deep);

    const nestedObs = deep.get('user');
    expect(nestedObs).toBeInstanceOf(Observable);
    expect(Array.isArray((nestedObs as Observable).get('tags'))).toBe(true);

    const nestedSpy = vi.fn();
    (nestedObs as Observable).on(Observable.propertyChangeEvent, nestedSpy);
    (nestedObs as unknown as { name: string }).name = 'Grace';
    expect(nestedSpy).toHaveBeenCalledTimes(1);
  });
});

describe('ObservableArray', () => {
  it('emits ChangedData for push, pop, shift, unshift, setItem, and splice', () => {
    const arr = new ObservableArray<string>(['a', 'b']);
    const changes: ChangedData<string>[] = [];
    const lengthChanges: number[] = [];

    arr.on<ChangedData<string>>(ObservableArray.changeEvent, (data) => changes.push(data));
    arr.on<PropertyChangeData>(Observable.propertyChangeEvent, (data) => {
      if (data.propertyName === 'length') {
        lengthChanges.push(data.value as number);
      }
    });

    arr.push('c', 'd');
    expect(arr.length).toBe(4);
    expect(changes[0]).toMatchObject({
      action: ChangeType.Add,
      index: 2,
      removed: [],
      addedCount: 2,
    });

    // Negative indexing on getItem / setItem
    expect(arr.getItem(-1)).toBe('d');
    arr.setItem(-1, 'D');
    expect(arr.getItem(3)).toBe('D');
    expect(changes[1]).toMatchObject({
      action: ChangeType.Update,
      index: 3,
      removed: ['d'],
      addedCount: 1,
    });

    expect(arr.pop()).toBe('D');
    expect(changes[2]).toMatchObject({
      action: ChangeType.Delete,
      index: 3,
      removed: ['D'],
      addedCount: 0,
    });

    expect(arr.shift()).toBe('a');
    expect(changes[3]).toMatchObject({
      action: ChangeType.Delete,
      index: 0,
      removed: ['a'],
      addedCount: 0,
    });

    arr.unshift('x');
    expect(changes[4]).toMatchObject({
      action: ChangeType.Add,
      index: 0,
      removed: [],
      addedCount: 1,
    });

    const spliced = arr.splice(1, 1, 'y', 'z');
    expect(spliced).toBeInstanceOf(ObservableArray);
    expect(spliced.toArray()).toEqual(['b']);
    expect([...arr]).toEqual(['x', 'y', 'z', 'c']);
    expect(changes[5]).toMatchObject({
      action: ChangeType.Splice,
      index: 1,
      removed: ['b'],
      addedCount: 2,
    });

    expect(lengthChanges).toEqual([4, 3, 2, 3, 4]);
  });
});
