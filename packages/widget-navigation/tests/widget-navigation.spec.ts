import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import {
  NAVIGATION_AOT_METADATA,
  NAVIGATION_WIDGET_OPCODE,
  NavigationProp,
  NavigationRouter,
  NavigationTransition,
  type WidgetCommandSink,
} from '../src/index.js';

function createMockSink() {
  let nextId = 1;
  const props: Array<{
    nodeId: number;
    opcode: number;
    propId: number;
    arg0: number;
    arg1: number | undefined;
  }> = [];
  const strings: Array<{
    nodeId: number;
    opcode: number;
    propId: number;
    value: string;
  }> = [];
  const sink: WidgetCommandSink<number> = {
    createNode: () => nextId++,
    setWidgetProp(nodeId, opcode, propId, arg0, arg1) {
      props.push({ nodeId, opcode, propId, arg0, arg1 });
    },
    setWidgetStringProp(nodeId, opcode, propId, value) {
      strings.push({ nodeId, opcode, propId, value });
    },
  };
  return { sink, props, strings };
}

describe('@ns-experiment/widget-navigation', () => {
  it('supports push, pop, replace, backStack, params, transitions, and hybrid AOT/OTA route overrides', () => {
    const { sink, props, strings } = createMockSink();
    const router = new NavigationRouter<number>(sink);
    const unmounted: number[] = [];
    const listener = vi.fn();
    router.subscribe(listener);

    router.registerRoute({
      name: 'home',
      mode: 'aot',
      mount: () => 10,
      unmount: (id) => unmounted.push(id),
    });
    router.registerRoute({
      name: 'details',
      mode: 'aot',
      mount: () => 20,
      unmount: (id) => unmounted.push(id),
    });

    const e1 = router.push('home');
    expect(e1.nodeId).toBe(10);
    expect(e1.mode).toBe('aot');
    expect(router.canGoBack).toBe(false);

    // Hybrid OTA override for 'details' route
    router.overrideRoute({
      name: 'details',
      mode: 'ota-napi',
      mount: () => 25,
      unmount: (id) => unmounted.push(id),
    });

    const e2 = router.push(
      'details',
      { itemId: 42 },
      { transition: NavigationTransition.MODAL },
    );
    expect(e2.mode).toBe('ota-napi');
    expect(e2.params).toEqual({ itemId: 42 });
    expect(e2.transition).toBe(NavigationTransition.MODAL);
    expect(router.backStack.map((e) => e.name)).toEqual(['home', 'details']);
    expect(router.canGoBack).toBe(true);

    const e3 = router.replace('details', { itemId: 99 });
    expect(unmounted).toEqual([25]);
    expect(e3.params).toEqual({ itemId: 99 });
    expect(router.backStack).toHaveLength(2);

    const popped = router.pop();
    expect(popped?.params).toEqual({ itemId: 99 });
    expect(router.currentEntry?.name).toBe('home');
    expect(router.canGoBack).toBe(false);
    expect(listener).toHaveBeenCalledTimes(4);

    expect(NAVIGATION_WIDGET_OPCODE).toBe(0xa7);
    expect(strings.some((s) => s.propId === NavigationProp.ROUTE_NAME && s.value === 'details')).toBe(
      true,
    );
    expect(props.some((p) => p.propId === NavigationProp.PUSH && p.arg0 === 25)).toBe(true);
    expect(props.some((p) => p.propId === NavigationProp.POP && p.arg0 === 1)).toBe(true);
  });

  it('supports tab navigation selection', () => {
    const { sink, props } = createMockSink();
    const router = new NavigationRouter<number>(sink);
    router.setTabs(['feed', 'search', 'profile']);

    expect(router.activeTabIndex).toBe(0);
    expect(router.selectTab(2)).toBe('profile');
    expect(router.activeTabIndex).toBe(2);
    expect(router.selectTab(9)).toBeNull();
    expect(
      props.some((p) => p.propId === NavigationProp.SET_ACTIVE_TAB && p.arg0 === 2),
    ).toBe(true);
  });

  it('has AOT metadata, sideEffects: false, and zero custom ns manifest', () => {
    expect(NAVIGATION_AOT_METADATA.opcode).toBe(0xa7);
    const pkg = JSON.parse(
      readFileSync(resolve(import.meta.dirname, '..', 'package.json'), 'utf8'),
    ) as Record<string, unknown>;
    expect('ns' in pkg).toBe(false);
    expect(pkg['sideEffects']).toBe(false);
  });
});
