import { describe, expect, it } from 'vitest';
import {
  AbortController,
  CustomEvent,
  DOMException,
  EVENT_PARENT_TARGET,
  Event,
  EventTarget,
} from '../src/index.js';

class NodeTarget extends EventTarget {
  readonly name: string;
  parent: NodeTarget | null = null;

  constructor(name: string, parent: NodeTarget | null = null) {
    super();
    this.name = name;
    this.parent = parent;
    this[EVENT_PARENT_TARGET] = () => this.parent;
  }
}

describe('WPT: Event & CustomEvent', () => {
  it('initializes Event defaults and options per WHATWG DOM', () => {
    const ev = new Event('click');
    expect(ev.type).toBe('click');
    expect(ev.bubbles).toBe(false);
    expect(ev.cancelable).toBe(false);
    expect(ev.composed).toBe(false);
    expect(ev.defaultPrevented).toBe(false);
    expect(ev.eventPhase).toBe(Event.NONE);
    expect(ev.target).toBeNull();
    expect(ev.currentTarget).toBeNull();
    expect(ev.composedPath()).toEqual([]);

    ev.preventDefault();
    expect(ev.defaultPrevented).toBe(false);

    const cancelable = new Event('submit', { bubbles: true, cancelable: true, composed: true });
    expect(cancelable.bubbles).toBe(true);
    expect(cancelable.cancelable).toBe(true);
    expect(cancelable.composed).toBe(true);
    cancelable.preventDefault();
    expect(cancelable.defaultPrevented).toBe(true);
  });

  it('constructs CustomEvent with detail defaulting to null', () => {
    const empty = new CustomEvent('ping');
    expect(empty.detail).toBeNull();

    const withPayload = new CustomEvent('data', { detail: { id: 7 }, bubbles: true });
    expect(withPayload.detail).toEqual({ id: 7 });
    expect(withPayload.bubbles).toBe(true);
  });
});

describe('WPT: EventTarget', () => {
  it('propagates through capturing, target, and bubbling phases in DOM order', () => {
    const root = new NodeTarget('root');
    const mid = new NodeTarget('mid', root);
    const leaf = new NodeTarget('leaf', mid);

    const log: string[] = [];
    for (const node of [root, mid, leaf]) {
      node.addEventListener(
        'tap',
        (e) => log.push(`${node.name}:capture:${e.eventPhase}`),
        true,
      );
      node.addEventListener(
        'tap',
        (e) => log.push(`${node.name}:bubble:${e.eventPhase}`),
        false,
      );
    }

    const ev = new Event('tap', { bubbles: true });
    leaf.dispatchEvent(ev);

    expect(log).toEqual([
      'root:capture:1',
      'mid:capture:1',
      'leaf:capture:2',
      'leaf:bubble:2',
      'mid:bubble:3',
      'root:bubble:3',
    ]);
    expect(ev.eventPhase).toBe(Event.NONE);
    expect(ev.currentTarget).toBeNull();
    expect(ev.target).toBe(leaf);
  });

  it('does not bubble when event.bubbles is false', () => {
    const root = new NodeTarget('root');
    const leaf = new NodeTarget('leaf', root);
    const log: string[] = [];

    root.addEventListener('local', () => log.push('root-capture'), true);
    root.addEventListener('local', () => log.push('root-bubble'), false);
    leaf.addEventListener('local', () => log.push('leaf'), false);

    leaf.dispatchEvent(new Event('local', { bubbles: false }));
    expect(log).toEqual(['root-capture', 'leaf']);
  });

  it('supports once, passive, EventListenerObject, deduplication, and signal abort removal', () => {
    const target = new EventTarget();
    const calls: string[] = [];

    const dup = () => calls.push('dup');
    target.addEventListener('x', dup);
    target.addEventListener('x', dup); // ignored duplicate

    target.addEventListener('x', () => calls.push('once'), { once: true });

    const objListener = {
      handleEvent(e: Event) {
        calls.push(`obj:${e.type}`);
      },
    };
    target.addEventListener('x', objListener);

    const ac = new AbortController();
    target.addEventListener('x', () => calls.push('signal'), { signal: ac.signal });

    target.dispatchEvent(new Event('x'));
    expect(calls).toEqual(['dup', 'once', 'obj:x', 'signal']);

    ac.abort();
    calls.length = 0;
    target.dispatchEvent(new Event('x'));
    expect(calls).toEqual(['dup', 'obj:x']);

    // Passive listener cannot call preventDefault()
    const passiveTarget = new EventTarget();
    passiveTarget.addEventListener(
      'scroll',
      (e) => {
        e.preventDefault();
      },
      { passive: true },
    );
    const scrollEvent = new Event('scroll', { cancelable: true });
    expect(passiveTarget.dispatchEvent(scrollEvent)).toBe(true);
    expect(scrollEvent.defaultPrevented).toBe(false);
  });

  it('honors stopPropagation, stopImmediatePropagation, preventDefault, and rejects nested dispatch', () => {
    const parent = new NodeTarget('parent');
    const child = new NodeTarget('child', parent);
    const order: string[] = [];

    parent.addEventListener('act', () => order.push('parent'));
    child.addEventListener('act', (e) => {
      order.push('child-1');
      e.stopPropagation();
    });
    child.addEventListener('act', () => order.push('child-2'));

    child.dispatchEvent(new Event('act', { bubbles: true }));
    expect(order).toEqual(['child-1', 'child-2']);

    const imm: string[] = [];
    const t = new EventTarget();
    t.addEventListener('imm', (e) => {
      imm.push('first');
      e.stopImmediatePropagation();
      e.preventDefault();
    });
    t.addEventListener('imm', () => imm.push('second'));

    const immEvent = new Event('imm', { cancelable: true });
    expect(t.dispatchEvent(immEvent)).toBe(false);
    expect(imm).toEqual(['first']);
    expect(immEvent.defaultPrevented).toBe(true);

    // Nested dispatch of same event throws InvalidStateError
    const reentrant = new EventTarget();
    let caught: unknown;
    reentrant.addEventListener('re', (e) => {
      try {
        reentrant.dispatchEvent(e);
      } catch (err) {
        caught = err;
      }
    });
    reentrant.dispatchEvent(new Event('re'));
    expect(caught).toBeInstanceOf(DOMException);
    expect((caught as DOMException).name).toBe('InvalidStateError');
  });
});
