import {
  WidgetOpcode,
  createKernel,
  resetWireRegistry,
  syncWireRegistry,
  toNodeId,
  type NodeId,
} from '@ns-experiment/kernel';
import {
  AnimCurveKind,
  AnimKind,
  AnimTrackProp,
  AnimationEngine,
  decodeAnimationProgram,
  type AnimationCommandSink,
} from '@ns-experiment/widget-animations';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  ACTION_BAR_WIDGET_NAME,
  ActionBarController,
  FRAGMENT_HOST_WIDGET_NAME,
  FragmentHostController,
  M3_EMPHASIZED_ACCELERATE,
  M3_EMPHASIZED_DECELERATE,
  NavBackCoordinator,
  NavigationStackController,
  animateStackTransition,
  dispatchActionBarEvent,
  dispatchFragmentHostEvent,
  isNativeFragmentHostAvailable,
  transitionToWireCode,
  type FragmentHostCommand,
  type NavHostAdapter,
} from '../src/index.js';

function installMockNavWireRegistry() {
  syncWireRegistry({
    version: 1,
    backends: { dynamic: 4 },
    widgets: {
      [FRAGMENT_HOST_WIDGET_NAME]: {
        id: 101,
        backendId: 4,
        props: {
          commandJson: 1,
          backgroundColor: 2,
        },
      },
      [ACTION_BAR_WIDGET_NAME]: {
        id: 102,
        backendId: 4,
        props: {
          title: 1,
          subtitle: 2,
          backgroundColor: 3,
          tintColor: 4,
          showBackButton: 5,
          actionsJson: 6,
          elevation: 7,
        },
      },
    },
  });
}

afterEach(() => {
  resetWireRegistry({ keepSchemas: true });
});

describe('Material 3 transitions & Predictive Back sync', () => {
  it('encodes shared-axis-x, fade-through, shared-axis-z, and modal secondary scale/opacity "NSA1" slabs', () => {
    const submissions: Array<{ nodeId: NodeId; bytes: Uint8Array }> = [];
    const sink: AnimationCommandSink<NodeId> = {
      setWidgetProp() {},
      submitHostAnimation(nodeId, _kind, bytes) {
        submissions.push({ nodeId, bytes: new Uint8Array(bytes) });
      },
      controlHostAnimation() {},
    };
    const engine = new AnimationEngine<NodeId>(sink, { mode: 'native' });
    const n1 = toNodeId(10);
    const n2 = toNodeId(20);

    // 1. M3 Shared-Axis X push
    const m3xPush = animateStackTransition({
      transition: 'shared-axis-x',
      direction: 'push',
      primaryNodeId: n2,
      secondaryNodeId: n1,
      engine,
    });
    expect(submissions).toHaveLength(2);
    const xIn = decodeAnimationProgram(submissions[0]!.bytes);
    const xOut = decodeAnimationProgram(submissions[1]!.bytes);
    expect(xIn.kind).toBe(AnimKind.TIMING);
    expect(xIn.durationMs).toBe(300);
    expect(xIn.curveKind).toBe(AnimCurveKind.CUBIC_BEZIER);
    expect(xIn.p0).toBeCloseTo(M3_EMPHASIZED_DECELERATE.x1, 3);
    expect(xIn.p1).toBeCloseTo(M3_EMPHASIZED_DECELERATE.y1, 3);
    expect(xIn.tracks.find((t) => t.propId === AnimTrackProp.TRANSLATE_X)?.stops[0]?.value).toBe(48);
    expect(xIn.tracks.find((t) => t.propId === AnimTrackProp.SCALE_X)?.stops[0]?.value).toBeCloseTo(0.96, 3);
    expect(xOut.tracks.find((t) => t.propId === AnimTrackProp.TRANSLATE_X)?.stops[1]?.value).toBe(-24);
    expect(xOut.tracks.find((t) => t.propId === AnimTrackProp.OPACITY)?.stops[1]?.value).toBeCloseTo(0.85, 3);
    m3xPush.finish();

    // 2. M3 Shared-Axis X pop uses EmphasizedAccelerate for exiting screen
    const m3xPop = animateStackTransition({
      transition: 'shared-axis-x',
      direction: 'pop',
      primaryNodeId: n2,
      secondaryNodeId: n1,
      engine,
    });
    const xPopOut = decodeAnimationProgram(submissions[2]!.bytes);
    expect(xPopOut.curveKind).toBe(AnimCurveKind.CUBIC_BEZIER);
    expect(xPopOut.p0).toBeCloseTo(M3_EMPHASIZED_ACCELERATE.x1, 3);
    expect(xPopOut.p3).toBeCloseTo(M3_EMPHASIZED_ACCELERATE.y2, 3);
    m3xPop.finish();

    // 3. M3 Fade-Through push
    const ftPush = animateStackTransition({
      transition: 'fade-through',
      direction: 'push',
      primaryNodeId: n2,
      secondaryNodeId: n1,
      engine,
    });
    const ftIn = decodeAnimationProgram(submissions[4]!.bytes);
    expect(ftIn.tracks.find((t) => t.propId === AnimTrackProp.SCALE_X)?.stops[0]?.value).toBeCloseTo(0.92, 3);
    expect(ftIn.tracks.find((t) => t.propId === AnimTrackProp.OPACITY)?.stops[0]?.value).toBe(0);
    ftPush.finish();

    // 4. M3 Shared-Axis Z push
    const m3zPush = animateStackTransition({
      transition: 'shared-axis-z',
      direction: 'push',
      primaryNodeId: n2,
      secondaryNodeId: n1,
      engine,
    });
    const zIn = decodeAnimationProgram(submissions[6]!.bytes);
    const zOut = decodeAnimationProgram(submissions[7]!.bytes);
    expect(zIn.tracks.find((t) => t.propId === AnimTrackProp.SCALE_X)?.stops[0]?.value).toBeCloseTo(0.86, 3);
    expect(zOut.tracks.find((t) => t.propId === AnimTrackProp.SCALE_X)?.stops[1]?.value).toBeCloseTo(1.08, 3);
    m3zPush.finish();

    // 5. Modal push with secondary screen dims & scales underlying page
    const modalPush = animateStackTransition({
      transition: 'modal',
      direction: 'push',
      primaryNodeId: n2,
      secondaryNodeId: n1,
      viewport: { width: 400, height: 800 },
      engine,
    });
    const modalUnder = decodeAnimationProgram(submissions[9]!.bytes);
    expect(modalUnder.tracks.find((t) => t.propId === AnimTrackProp.SCALE_X)?.stops[1]?.value).toBeCloseTo(0.94, 3);
    expect(modalUnder.tracks.find((t) => t.propId === AnimTrackProp.OPACITY)?.stops[1]?.value).toBeCloseTo(0.78, 3);
    modalPush.finish();
  });

  it('syncs host.setPredictiveBackNodes on push, attachNode, and pop', () => {
    const predictiveCalls: Array<[number, number, number]> = [];
    const host: NavHostAdapter = {
      kernel: {
        setWidgetProp() {},
        submitHostAnimation() {},
        controlHostAnimation() {},
        flush: () => 1,
      },
      viewport: { width: 400, height: 800 },
      isNativeNapiBackend: false,
      androidRuntime: null,
      registerAnimationEventListener: () => () => {},
      setPredictiveBackNodes(top, below, kind) {
        predictiveCalls.push([top, below, kind]);
      },
    };

    const stack = new NavigationStackController({
      initialEntry: { route: 'root', key: 'root' },
      animation: { host },
    });
    stack.attachNode('root', toNodeId(10));
    expect(predictiveCalls.at(-1)).toEqual([0, 0, 0]);

    const detail = stack.push('detail', {}, { key: 'detail', transition: 'shared-axis-x' });
    stack.attachNode(detail.key, toNodeId(20));
    expect(predictiveCalls.at(-1)).toEqual([20, 10, transitionToWireCode('shared-axis-x')]);

    stack.pop();
    expect(predictiveCalls.at(-1)).toEqual([0, 0, 0]);
  });
});

describe('FragmentHostController & Fragment-backed NavigationStackController', () => {
  it('dispatches real FragmentTransaction commands and syncs OS-driven fragmentPop/fragmentDestroyed', () => {
    installMockNavWireRegistry();
    expect(isNativeFragmentHostAvailable()).toBe(true);

    const commands: FragmentHostCommand[] = [];
    const decoder = new TextDecoder();
    const kernel = createKernel({
      widgets: {
        [WidgetOpcode.DYNAMIC]: (_nodeId, _propId, _arg0, _arg1, slabBytes) => {
          if (slabBytes && slabBytes.length > 0) {
            commands.push(JSON.parse(decoder.decode(slabBytes)) as FragmentHostCommand);
          }
        },
      },
    });

    const fragHost = new FragmentHostController(kernel, {
      flush: () => {
        kernel.flush();
      },
    });

    const unmounted: string[] = [];
    const stack = new NavigationStackController({
      initialEntry: { route: 'issues', key: 'issues-1' },
      fragmentHost: fragHost,
      onEntryUnmount: (entry) => unmounted.push(entry.key),
    });

    // Attach root node -> commits setRoot (not added to back stack).
    stack.attachNode('issues-1', toNodeId(100));
    expect(commands).toEqual([{ op: 'setRoot', key: 'issues-1', nodeId: 100 }]);

    // Push detail -> waits for attachNode, then emits FragmentTransaction push with addToBackStack: true.
    const detail = stack.push('issue-detail', { id: 7 }, { key: 'detail-2', transition: 'shared-axis-x' });
    expect(detail.state).toBe('entering');
    expect(commands).toHaveLength(1);

    stack.attachNode('detail-2', toNodeId(200));
    expect(commands[1]).toEqual({
      op: 'push',
      key: 'detail-2',
      nodeId: 200,
      transition: 'shared-axis-x',
      addToBackStack: true,
    });

    // Fragment active callback from Android promotes entering -> active.
    dispatchFragmentHostEvent(
      fragHost.nodeId,
      'fragmentActive',
      JSON.stringify({ key: 'detail-2', nodeId: 200, backStackCount: 1 }),
    );
    expect(stack.getEntry('detail-2')?.state).toBe('active');

    // FragmentManager destroying backgrounded root's view on replace() MUST NOT unmount root!
    dispatchFragmentHostEvent(
      fragHost.nodeId,
      'fragmentDestroyed',
      JSON.stringify({ key: 'issues-1', nodeId: 100 }),
    );
    expect(unmounted).toEqual([]);
    expect(stack.entries.map((e) => e.key)).toEqual(['issues-1', 'detail-2']);

    // OS-driven Android hardware/Predictive Back pops detail-2 natively!
    dispatchFragmentHostEvent(
      fragHost.nodeId,
      'fragmentPop',
      JSON.stringify({
        key: 'detail-2',
        nodeId: 200,
        remainingKeys: ['issues-1'],
        backStackCount: 0,
      }),
    );
    expect(stack.depth).toBe(1);
    expect(stack.activeEntry?.key).toBe('issues-1');
    expect(stack.activeEntry?.state).toBe('active');
    expect(unmounted).toEqual(['detail-2']);

    // JS-initiated pop (toolbar back tap) dispatches pop command and waits for fragmentDestroyed.
    const modal = stack.push('new-issue', {}, { key: 'modal-3', transition: 'modal' });
    stack.attachNode(modal.key, toNodeId(300));
    stack.pop();
    expect(commands.at(-1)).toEqual({ op: 'pop', count: 1, transition: 'modal' });
    expect(stack.getEntry('modal-3')?.state).toBe('exiting');
    expect(unmounted).toEqual(['detail-2']);

    dispatchFragmentHostEvent(
      fragHost.nodeId,
      'fragmentDestroyed',
      JSON.stringify({ key: 'modal-3', nodeId: 300 }),
    );
    expect(unmounted).toEqual(['detail-2', 'modal-3']);
    expect(stack.entries.map((e) => e.key)).toEqual(['issues-1']);

    stack.dispose();
    fragHost.dispose();
    kernel.destroy();
  });

  it('NavBackCoordinator yields Back to AndroidX FragmentManager unless a higher-priority JS modal/guard is active', () => {
    installMockNavWireRegistry();
    const kernel = createKernel();
    const fragHost = new FragmentHostController(kernel);

    let installedHandler: (() => void) | null = null;
    const coordinator = new NavBackCoordinator({
      setBackHandler(handler) {
        installedHandler = handler;
      },
    });

    const stack = new NavigationStackController({
      initialEntry: { route: 'root', key: 'root' },
      fragmentHost: fragHost,
    });
    coordinator.attachStack(stack);

    stack.push('detail', {}, { key: 'detail', transition: 'shared-axis-x' });
    // Fragment-backed stack leaves host back handler null so AndroidX Predictive Back runs natively!
    expect(stack.canGoBack).toBe(true);
    expect(coordinator.hasActiveInterceptor).toBe(false);
    expect(installedHandler).toBeNull();

    // Opening a JS sheet/guard installs the JS back interceptor so sheet closes BEFORE Fragment pops!
    const onSheetBack = vi.fn(() => true);
    const unregSheet = coordinator.register(onSheetBack);
    expect(coordinator.hasActiveInterceptor).toBe(true);
    expect(installedHandler).not.toBeNull();
    installedHandler!();
    expect(onSheetBack).toHaveBeenCalledTimes(1);

    // Closing the sheet clears host back handler back to null -> Fragment Predictive Back resumes!
    unregSheet();
    expect(coordinator.hasActiveInterceptor).toBe(false);
    expect(installedHandler).toBeNull();

    coordinator.dispose();
    stack.dispose();
    fragHost.dispose();
    kernel.destroy();
  });
});

describe('ActionBarController ("ns/ActionBar")', () => {
  it('emits dynamic Toolbar props and dispatches navigationTap and actionTap events', () => {
    installMockNavWireRegistry();
    const strProps: Array<[number, string]> = [];
    const intProps: Array<[number, number]> = [];
    const decoder = new TextDecoder();
    const kernel = createKernel({
      widgets: {
        [WidgetOpcode.DYNAMIC]: (_nodeId, propId, arg0, _arg1, slabBytes) => {
          if (slabBytes && slabBytes.length > 0) {
            strProps.push([propId, decoder.decode(slabBytes)]);
          } else {
            intProps.push([propId, arg0]);
          }
        },
      },
    });

    const navTap = vi.fn();
    const actionTap = vi.fn();
    const bar = new ActionBarController(kernel, {
      title: 'Issues',
      subtitle: 'NativeScript/NativeScript',
      backgroundColor: '#0F172A',
      tintColor: '#FFFFFF',
      showBackButton: true,
      actions: [
        { id: 'refresh', title: 'Refresh' },
        { id: 'new', title: 'New', showAsAction: 'always' },
      ],
      elevation: 4,
      onNavigationTap: navTap,
      onActionTap: actionTap,
    });
    kernel.flush();

    expect(strProps.some(([id, v]) => id === 1 && v === 'Issues')).toBe(true);
    expect(strProps.some(([id, v]) => id === 2 && v === 'NativeScript/NativeScript')).toBe(true);
    expect(strProps.some(([id, v]) => id === 6 && v.includes('"refresh"'))).toBe(true);
    expect(intProps.some(([id, v]) => id === 5 && v === 1)).toBe(true);

    expect(dispatchActionBarEvent(bar.nodeId, 'navigationTap', 'back')).toBe(true);
    expect(dispatchActionBarEvent(bar.nodeId, 'backTap', 'back')).toBe(true);
    expect(dispatchActionBarEvent(bar.nodeId, 'actionTap', 'refresh')).toBe(true);
    expect(navTap).toHaveBeenCalledTimes(2);
    expect(actionTap).toHaveBeenCalledWith('refresh');

    bar.dispose();
    expect(dispatchActionBarEvent(bar.nodeId, 'navigationTap', 'back')).toBe(false);
    kernel.destroy();
  });

  it('supports cross-platform desktop FragmentHost events (activeChanged/popped/destroyed) and setStack', () => {
    installMockNavWireRegistry();
    const commands: FragmentHostCommand[] = [];
    const decoder = new TextDecoder();
    const kernel = createKernel({
      widgets: {
        [WidgetOpcode.DYNAMIC]: (_nodeId, _propId, _arg0, _arg1, slabBytes) => {
          if (slabBytes && slabBytes.length > 0) {
            commands.push(JSON.parse(decoder.decode(slabBytes)) as FragmentHostCommand);
          }
        },
      },
    });
    const active = vi.fn();
    const popped = vi.fn();
    const destroyed = vi.fn();
    const fragHost = new FragmentHostController(kernel, {
      flush: () => {
        kernel.flush();
      },
      onFragmentActive: active,
      onFragmentPop: popped,
      onFragmentDestroyed: destroyed,
    });

    fragHost.setStack(
      [
        { key: 'home', nodeId: toNodeId(10) },
        { key: 'detail', nodeId: toNodeId(20) },
      ],
      'fade',
    );
    expect(commands).toEqual([
      {
        op: 'setStack',
        entries: [
          { key: 'home', nodeId: 10 },
          { key: 'detail', nodeId: 20 },
        ],
        transition: 'fade',
      },
    ]);

    expect(
      dispatchFragmentHostEvent(
        fragHost.nodeId,
        'activeChanged',
        JSON.stringify({ key: 'detail', nodeId: 20, backStackCount: 1 }),
      ),
    ).toBe(true);
    expect(
      dispatchFragmentHostEvent(
        fragHost.nodeId,
        'popped',
        JSON.stringify({ key: 'detail', nodeId: 20, remainingKeys: ['home'], backStackCount: 0 }),
      ),
    ).toBe(true);
    expect(
      dispatchFragmentHostEvent(
        fragHost.nodeId,
        'destroyed',
        JSON.stringify({ key: 'detail', nodeId: 20 }),
      ),
    ).toBe(true);

    expect(active).toHaveBeenCalledWith({ key: 'detail', nodeId: 20, backStackCount: 1 });
    expect(popped).toHaveBeenCalledWith({
      key: 'detail',
      nodeId: 20,
      remainingKeys: ['home'],
      backStackCount: 0,
    });
    expect(destroyed).toHaveBeenCalledWith({ key: 'detail', nodeId: 20 });

    fragHost.dispose();
    kernel.destroy();
  });
});
