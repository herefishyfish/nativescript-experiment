import { toNodeId, type NodeId } from '@ns-experiment/kernel';
import {
  ANIM_PROGRAM_MAGIC,
  AnimControlOp,
  AnimKind,
  AnimTrackProp,
  AnimationEngine,
  decodeAnimationProgram,
  type AnimationCommandSink,
} from '@ns-experiment/widget-animations';
import { describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_SLIDE_BG_OPACITY,
  DEFAULT_SLIDE_PARALLAX,
  NavBackCoordinator,
  NavigationStackController,
  SPRING_SCREEN,
  animateStackTransition,
  getStackAnimationEngine,
  type NavHostAdapter,
  type NavStackEntry,
} from '../src/index.js';

interface RecordedSubmission {
  readonly nodeId: NodeId;
  readonly kind: number;
  readonly bytes: Uint8Array;
}

interface RecordedControl {
  readonly nodeId: NodeId;
  readonly action: number;
  readonly animId: number;
  readonly arg1: number | undefined;
}

function createNativeAnimSink() {
  const submissions: RecordedSubmission[] = [];
  const controls: RecordedControl[] = [];
  let flushCount = 0;

  const sink: AnimationCommandSink<NodeId> & { flush(): number } = {
    setWidgetProp() {},
    submitHostAnimation(nodeId, kind, programBytes) {
      submissions.push({
        nodeId,
        kind,
        bytes: new Uint8Array(programBytes),
      });
    },
    controlHostAnimation(nodeId, action, animId, arg1) {
      controls.push({ nodeId, action, animId, arg1 });
    },
    flush() {
      flushCount += 1;
      return 1;
    },
  };

  return {
    sink,
    submissions,
    controls,
    get flushCount() {
      return flushCount;
    },
  };
}

function createMockNavHost(options: { native?: boolean; width?: number; height?: number } = {}) {
  const anim = createNativeAnimSink();
  const animListeners = new Set<
    (animId: number, event: 'start' | 'finish' | 'cancel', nodeId: number) => void
  >();
  let backHandler: (() => void) | null = null;
  const setBackCalls: Array<(() => void) | null> = [];

  const host: NavHostAdapter = {
    kernel: anim.sink,
    viewport: { width: options.width ?? 400, height: options.height ?? 800 },
    isNativeNapiBackend: options.native ?? true,
    androidRuntime: options.native === false ? null : {},
    registerAnimationEventListener(listener) {
      animListeners.add(listener);
      return () => {
        animListeners.delete(listener);
      };
    },
    setBackHandler(handler) {
      backHandler = handler;
      setBackCalls.push(handler);
    },
  };

  const emitNativeAnimEvent = (
    animId: number,
    event: 'start' | 'finish' | 'cancel',
    nodeId = 0,
  ) => {
    for (const fn of [...animListeners]) {
      fn(animId, event, nodeId);
    }
  };

  const triggerBack = () => {
    if (!backHandler) return false;
    backHandler();
    return true;
  };

  return {
    host,
    sink: anim.sink,
    submissions: anim.submissions,
    controls: anim.controls,
    get flushCount() {
      return anim.flushCount;
    },
    emitNativeAnimEvent,
    triggerBack,
    get backHandler() {
      return backHandler;
    },
    setBackCalls,
  };
}

describe('NavigationStackController', () => {
  it('supports push, mounted background retention, pop, replace, popToRoot, and clearHistory', () => {
    const unmounted: string[] = [];
    const listener = vi.fn();

    const stack = new NavigationStackController<{ id?: number }>({
      initialEntry: { route: 'issues', params: {} },
      onEntryUnmount: (entry) => unmounted.push(`${entry.route}:${entry.key}`),
    });
    const unsub = stack.subscribe(listener);

    expect(stack.depth).toBe(1);
    expect(stack.canGoBack).toBe(false);
    expect(stack.activeEntry?.route).toBe('issues');
    expect(stack.activeEntry?.state).toBe('active');

    // Push keeps previous screen mounted in 'backgrounded' state.
    const detail = stack.push('issue-detail', { id: 42 }, { transition: 'slide' });
    expect(stack.depth).toBe(2);
    expect(stack.canGoBack).toBe(true);
    expect(stack.entries).toHaveLength(2);
    expect(stack.entries[0]?.route).toBe('issues');
    expect(stack.entries[0]?.state).toBe('backgrounded');
    expect(stack.entries[1]?.key).toBe(detail.key);
    expect(stack.entries[1]?.state).toBe('entering');
    expect(stack.activeEntry?.key).toBe(detail.key);

    // Completing transition promotes entering -> active.
    expect(stack.completeTransition(detail.key)).toBe(true);
    expect(stack.entries[1]?.state).toBe('active');
    expect(unmounted).toEqual([]);

    // Push a third screen.
    const compose = stack.push('new-issue', { id: 42 }, { transition: 'modal' });
    stack.completeTransition(compose.key);
    expect(stack.depth).toBe(3);
    expect(stack.entries.map((e) => [e.route, e.state])).toEqual([
      ['issues', 'backgrounded'],
      ['issue-detail', 'backgrounded'],
      ['new-issue', 'active'],
    ]);

    // Replace top with transition: 'none' immediately unmounts replaced entry.
    const replaced = stack.replace('edit-issue', { id: 99 }, { transition: 'none' });
    expect(stack.depth).toBe(3);
    expect(stack.activeEntry?.key).toBe(replaced.key);
    expect(stack.activeEntry?.params).toEqual({ id: 99 });
    expect(unmounted).toEqual([`new-issue:${compose.key}`]);

    // popToRoot removes intermediate entry immediately and marks top exiting until completeTransition.
    const poppedTop = stack.popToRoot({ transition: 'slide' });
    expect(poppedTop?.key).toBe(replaced.key);
    expect(stack.depth).toBe(1);
    expect(stack.canGoBack).toBe(false);
    expect(stack.activeEntry?.route).toBe('issues');
    expect(stack.activeEntry?.state).toBe('active');
    // Intermediate 'issue-detail' unmounted immediately; top 'edit-issue' stays mounted as 'exiting'.
    expect(unmounted).toEqual([`new-issue:${compose.key}`, `issue-detail:${detail.key}`]);
    expect(stack.entries.map((e) => [e.route, e.state])).toEqual([
      ['issues', 'active'],
      ['edit-issue', 'exiting'],
    ]);

    stack.completeTransition(replaced.key);
    expect(stack.entries.map((e) => e.route)).toEqual(['issues']);
    expect(unmounted).toEqual([
      `new-issue:${compose.key}`,
      `issue-detail:${detail.key}`,
      `edit-issue:${replaced.key}`,
    ]);

    // Push two screens then clearHistory() keeps only active entry as new root.
    const s1 = stack.push('a', {}, { transition: 'none' });
    const s2 = stack.push('b', {}, { transition: 'none' });
    expect(stack.depth).toBe(3);
    const cleared = stack.clearHistory();
    expect(cleared.map((e) => e.route)).toEqual(['a', 'issues']);
    expect(stack.depth).toBe(1);
    expect(stack.canGoBack).toBe(false);
    expect(stack.activeEntry?.key).toBe(s2.key);
    expect(unmounted).toContain(`a:${s1.key}`);

    // Popping at minDepth is a no-op.
    expect(stack.pop()).toBeNull();
    expect(stack.depth).toBe(1);

    unsub();
    expect(listener.mock.calls.length).toBeGreaterThanOrEqual(6);
  });

  it('supports allowEmpty overlay stacks (minDepth = 0) over tab shells', () => {
    const unmounted: string[] = [];
    const stack = new NavigationStackController({
      allowEmpty: true,
      onEntryUnmount: (entry) => unmounted.push(entry.route),
    });

    expect(stack.depth).toBe(0);
    expect(stack.canGoBack).toBe(false);
    expect(stack.activeEntry).toBeNull();

    const show = stack.push('show-detail', { showId: 's1' }, { transition: 'none' });
    expect(stack.depth).toBe(1);
    expect(stack.canGoBack).toBe(true);
    expect(stack.activeEntry?.key).toBe(show.key);

    const ep = stack.push('episode-detail', { epId: 'e1' }, { transition: 'none' });
    expect(stack.depth).toBe(2);
    expect(stack.entries[0]?.state).toBe('backgrounded');
    expect(stack.entries[1]?.key).toBe(ep.key);

    stack.pop(1, { transition: 'none' });
    expect(stack.depth).toBe(1);
    expect(stack.activeEntry?.route).toBe('show-detail');
    expect(stack.canGoBack).toBe(true);

    stack.pop(1, { transition: 'none' });
    expect(stack.depth).toBe(0);
    expect(stack.activeEntry).toBeNull();
    expect(stack.canGoBack).toBe(false);
    expect(unmounted).toEqual(['episode-detail', 'show-detail']);
  });

  it('defers unmount until native "NSA1" anim:finish fires and emits slide/parallax slabs', async () => {
    const mock = createMockNavHost({ native: true, width: 400, height: 800 });
    const unmounted: NavStackEntry[] = [];

    const stack = new NavigationStackController({
      initialEntry: { route: 'home', key: 'home-1' },
      animation: { host: mock.host },
      onEntryUnmount: (entry) => unmounted.push(entry),
    });

    const homeNode = toNodeId(10);
    const detailNode = toNodeId(20);
    stack.attachNode('home-1', homeNode);

    // Push triggers entering state; animation starts as soon as detailNode attaches.
    const detail = stack.push('detail', { id: 7 }, { transition: 'slide' });
    expect(detail.state).toBe('entering');
    expect(mock.submissions).toHaveLength(0);

    stack.attachNode(detail.key, detailNode);
    expect(mock.submissions).toHaveLength(2);
    expect(mock.flushCount).toBe(1);

    // Inspect decoded "NSA1" binary programs for incoming slide + underlying parallax.
    const pushPrimaryMagic = new DataView(
      mock.submissions[0]!.bytes.buffer,
      mock.submissions[0]!.bytes.byteOffset,
      4,
    ).getUint32(0, true);
    expect(pushPrimaryMagic).toBe(ANIM_PROGRAM_MAGIC);

    const pushPrimary = decodeAnimationProgram(mock.submissions[0]!.bytes);
    const pushSecondary = decodeAnimationProgram(mock.submissions[1]!.bytes);

    expect(pushPrimary.kind).toBe(AnimKind.SPRING);
    expect(mock.submissions[0]!.nodeId).toBe(detailNode);
    expect(pushPrimary.p0).toBe(SPRING_SCREEN.stiffness);
    expect(pushPrimary.p1).toBe(SPRING_SCREEN.damping);
    expect(pushPrimary.tracks).toHaveLength(1);
    expect(pushPrimary.tracks[0]?.propId).toBe(AnimTrackProp.TRANSLATE_X);
    expect(pushPrimary.tracks[0]?.stops[0]?.value).toBe(400);
    expect(pushPrimary.tracks[0]?.stops[1]?.value).toBe(0);

    expect(mock.submissions[1]!.nodeId).toBe(homeNode);
    const parallaxTrack = pushSecondary.tracks.find((t) => t.propId === AnimTrackProp.TRANSLATE_X);
    const opacityTrack = pushSecondary.tracks.find((t) => t.propId === AnimTrackProp.OPACITY);
    expect(parallaxTrack?.stops[0]?.value).toBe(0);
    expect(parallaxTrack?.stops[1]?.value).toBeCloseTo(-400 * DEFAULT_SLIDE_PARALLAX, 3);
    expect(opacityTrack?.stops[0]?.value).toBe(1);
    expect(opacityTrack?.stops[1]?.value).toBeCloseTo(DEFAULT_SLIDE_BG_OPACITY, 3);

    // Before native anim:finish, detail is still 'entering'.
    expect(stack.getEntry(detail.key)?.state).toBe('entering');

    // Deliver native anim:finish for both animations.
    mock.emitNativeAnimEvent(pushPrimary.animId, 'finish', detailNode);
    mock.emitNativeAnimEvent(pushSecondary.animId, 'finish', homeNode);
    await Promise.resolve();
    await Promise.resolve();

    expect(stack.getEntry(detail.key)?.state).toBe('active');
    expect(stack.getEntry('home-1')?.state).toBe('backgrounded');

    // Now pop: detail becomes 'exiting', home becomes 'active', unmount is DEFERRED until anim:finish!
    stack.pop();
    expect(stack.depth).toBe(1);
    expect(stack.activeEntry?.key).toBe('home-1');
    expect(stack.entries).toHaveLength(2);
    expect(stack.entries[1]?.key).toBe(detail.key);
    expect(stack.entries[1]?.state).toBe('exiting');
    expect(unmounted).toHaveLength(0);
    expect(mock.submissions).toHaveLength(4);
    expect(mock.flushCount).toBe(2);

    const popPrimary = decodeAnimationProgram(mock.submissions[2]!.bytes);
    const popSecondary = decodeAnimationProgram(mock.submissions[3]!.bytes);
    expect(mock.submissions[2]!.nodeId).toBe(detailNode);
    expect(popPrimary.tracks[0]?.stops[0]?.value).toBe(0);
    expect(popPrimary.tracks[0]?.stops[1]?.value).toBe(400);

    expect(mock.submissions[3]!.nodeId).toBe(homeNode);
    const revealX = popSecondary.tracks.find((t) => t.propId === AnimTrackProp.TRANSLATE_X);
    const revealOpacity = popSecondary.tracks.find((t) => t.propId === AnimTrackProp.OPACITY);
    expect(revealX?.stops[0]?.value).toBeCloseTo(-400 * DEFAULT_SLIDE_PARALLAX, 3);
    expect(revealX?.stops[1]?.value).toBe(0);
    expect(revealOpacity?.stops[0]?.value).toBeCloseTo(DEFAULT_SLIDE_BG_OPACITY, 3);
    expect(revealOpacity?.stops[1]?.value).toBe(1);

    // Only one animation finishing should NOT unmount yet.
    mock.emitNativeAnimEvent(popPrimary.animId, 'finish', detailNode);
    await Promise.resolve();
    await Promise.resolve();
    expect(unmounted).toHaveLength(0);
    expect(stack.entries).toHaveLength(2);

    // Second animation finishes -> exiting entry unmounts cleanly!
    mock.emitNativeAnimEvent(popSecondary.animId, 'finish', homeNode);
    await Promise.resolve();
    await Promise.resolve();
    expect(unmounted).toHaveLength(1);
    expect(unmounted[0]?.key).toBe(detail.key);
    expect(stack.entries).toHaveLength(1);
    expect(stack.entries[0]?.key).toBe('home-1');
  });

  it('handles interrupted mid-flight transitions without double-unmount or stale settlement', async () => {
    const mock = createMockNavHost({ native: true, width: 393, height: 800 });
    const unmounted: string[] = [];

    const stack = new NavigationStackController({
      initialEntry: { route: 'root', key: 'root' },
      animation: { host: mock.host },
      onEntryUnmount: (entry) => unmounted.push(entry.key),
    });
    stack.attachNode('root', toNodeId(1));

    // Push A and start its native animation (do NOT finish it yet).
    const a = stack.push('a', {}, { key: 'a', transition: 'slide' });
    stack.attachNode(a.key, toNodeId(2));
    const animAId = decodeAnimationProgram(mock.submissions[0]!.bytes).animId;
    expect(stack.getEntry('a')?.state).toBe('entering');

    // Interrupt Push A mid-flight by pushing B!
    const b = stack.push('b', {}, { key: 'b', transition: 'slide' });
    stack.attachNode(b.key, toNodeId(3));

    // Push A's native animation was cancelled cleanly, and A is now 'backgrounded'.
    expect(
      mock.controls.some((c) => c.action === AnimControlOp.CANCEL && c.animId === animAId),
    ).toBe(true);
    expect(stack.getEntry('a')?.state).toBe('backgrounded');
    expect(stack.getEntry('b')?.state).toBe('entering');

    // Stale anim:finish for A must be ignored.
    mock.emitNativeAnimEvent(animAId, 'finish', 2);
    await Promise.resolve();
    await Promise.resolve();
    expect(stack.getEntry('a')?.state).toBe('backgrounded');
    expect(stack.getEntry('b')?.state).toBe('entering');

    // Interrupt Push B by immediately popping B!
    stack.pop();
    expect(stack.activeEntry?.key).toBe('a');
    expect(stack.getEntry('b')?.state).toBe('exiting');

    // Rapid second pop while B is STILL exiting: B must flush/unmount ONCE, then A starts exiting!
    const popBPrimaryAnimId = decodeAnimationProgram(
      mock.submissions[mock.submissions.length - 2]!.bytes,
    ).animId;
    stack.pop();

    expect(unmounted).toEqual(['b']);
    expect(stack.activeEntry?.key).toBe('root');
    expect(stack.entries.map((e) => [e.key, e.state])).toEqual([
      ['root', 'active'],
      ['a', 'exiting'],
    ]);

    // Stale anim:finish for B must NOT double-unmount B.
    mock.emitNativeAnimEvent(popBPrimaryAnimId, 'finish', 3);
    await Promise.resolve();
    await Promise.resolve();
    expect(unmounted).toEqual(['b']);

    // Finish A's pop animations -> A unmounts once, leaving only root.
    const popA1 = decodeAnimationProgram(mock.submissions[mock.submissions.length - 2]!.bytes);
    const popA2 = decodeAnimationProgram(mock.submissions[mock.submissions.length - 1]!.bytes);
    mock.emitNativeAnimEvent(popA1.animId, 'finish', 2);
    mock.emitNativeAnimEvent(popA2.animId, 'finish', 1);
    await Promise.resolve();
    await Promise.resolve();

    expect(unmounted).toEqual(['b', 'a']);
    expect(stack.entries.map((e) => e.key)).toEqual(['root']);
  });

  it('auto-completes cleanly in headless host environments without hanging for native events', () => {
    const mock = createMockNavHost({ native: false });
    const unmounted: string[] = [];

    const stack = new NavigationStackController({
      initialEntry: { route: 'root', key: 'root' },
      animation: { host: mock.host },
      onEntryUnmount: (entry) => unmounted.push(entry.route),
    });
    stack.attachNode('root', toNodeId(1));

    const detail = stack.push('detail', { id: 1 }, { transition: 'slide' });
    expect(detail.state).toBe('active');
    expect(mock.submissions).toHaveLength(0);

    stack.pop();
    expect(stack.entries).toHaveLength(1);
    expect(unmounted).toEqual(['detail']);
  });

  it('supports push({ clearHistory: true }) and animated replace deferred unmount', () => {
    const unmounted: string[] = [];
    const stack = new NavigationStackController({
      initialEntry: { route: 'login', key: 'login' },
      onEntryUnmount: (entry) => unmounted.push(entry.key),
    });

    const step2 = stack.push('verify', {}, { key: 'verify', transition: 'none' });
    expect(step2.state).toBe('active');

    // Animated push with clearHistory keeps prior screens mounted until transition completes.
    const home = stack.push('home', {}, { key: 'home', transition: 'slide', clearHistory: true });
    expect(home.state).toBe('entering');
    expect(stack.entries.map((e) => e.key)).toEqual(['login', 'verify', 'home']);
    expect(unmounted).toEqual([]);

    stack.completeTransition(home.key);
    expect(stack.entries.map((e) => [e.key, e.state])).toEqual([['home', 'active']]);
    expect(stack.canGoBack).toBe(false);
    expect(unmounted).toEqual(['login', 'verify']);

    // Animated replace keeps previous entry as 'exiting' until completeTransition.
    const next = stack.replace('dashboard', {}, { key: 'dashboard', transition: 'fade' });
    expect(stack.depth).toBe(1);
    expect(stack.activeEntry?.key).toBe('dashboard');
    expect(stack.entries.map((e) => [e.key, e.state])).toEqual([
      ['home', 'exiting'],
      ['dashboard', 'entering'],
    ]);
    expect(unmounted).toEqual(['login', 'verify']);

    stack.completeTransition(next.key);
    expect(stack.entries.map((e) => [e.key, e.state])).toEqual([['dashboard', 'active']]);
    expect(unmounted).toEqual(['login', 'verify', 'home']);
  });
});

describe('animateStackTransition', () => {
  it('emits modal translateY and fade opacity "NSA1" slabs and supports cancellation', async () => {
    const anim = createNativeAnimSink();
    const engine = new AnimationEngine<NodeId>(anim.sink, { mode: 'native' });
    const modalNode = toNodeId(30);
    const fadeNode = toNodeId(31);

    // Modal push: translateY height -> 0
    const modalPush = animateStackTransition({
      transition: 'modal',
      direction: 'push',
      primaryNodeId: modalNode,
      viewport: { width: 393, height: 844 },
      engine,
      flush: () => anim.sink.flush(),
    });
    expect(modalPush.settled).toBe(false);
    expect(anim.submissions).toHaveLength(1);
    const modalPushProg = decodeAnimationProgram(anim.submissions[0]!.bytes);
    expect(modalPushProg.kind).toBe(AnimKind.SPRING);
    expect(modalPushProg.tracks[0]?.propId).toBe(AnimTrackProp.TRANSLATE_Y);
    expect(modalPushProg.tracks[0]?.stops[0]?.value).toBe(844);
    expect(modalPushProg.tracks[0]?.stops[1]?.value).toBe(0);

    // Cancel mid-flight
    modalPush.cancel(true);
    expect(modalPush.settled).toBe(true);
    expect(await modalPush.finished).toBe('cancelled');
    expect(anim.controls).toHaveLength(1);
    expect(anim.controls[0]?.action).toBe(AnimControlOp.CANCEL);

    // Modal pop: translateY 0 -> height
    const modalPop = animateStackTransition({
      transition: 'modal',
      direction: 'pop',
      primaryNodeId: modalNode,
      viewport: { width: 393, height: 844 },
      engine,
    });
    const modalPopProg = decodeAnimationProgram(anim.submissions[1]!.bytes);
    expect(modalPopProg.tracks[0]?.stops[0]?.value).toBe(0);
    expect(modalPopProg.tracks[0]?.stops[1]?.value).toBe(844);
    engine.handleNativeEvent(modalPopProg.animId, 'finish');
    expect(await modalPop.finished).toBe('finished');

    // Fade push: opacity 0 -> 1, Fade pop: opacity 1 -> 0
    const fadePush = animateStackTransition({
      transition: 'fade',
      direction: 'push',
      primaryNodeId: fadeNode,
      engine,
      fadeDurationMs: 180,
    });
    const fadePushProg = decodeAnimationProgram(anim.submissions[2]!.bytes);
    expect(fadePushProg.kind).toBe(AnimKind.TIMING);
    expect(fadePushProg.durationMs).toBe(180);
    expect(fadePushProg.tracks[0]?.propId).toBe(AnimTrackProp.OPACITY);
    expect(fadePushProg.tracks[0]?.stops[0]?.value).toBe(0);
    expect(fadePushProg.tracks[0]?.stops[1]?.value).toBe(1);
    engine.handleNativeEvent(fadePushProg.animId, 'finish');
    expect(await fadePush.finished).toBe('finished');

    const fadePop = animateStackTransition({
      transition: 'fade',
      direction: 'pop',
      primaryNodeId: fadeNode,
      engine,
      fadeDurationMs: 150,
    });
    const fadePopProg = decodeAnimationProgram(anim.submissions[3]!.bytes);
    expect(fadePopProg.tracks[0]?.stops[0]?.value).toBe(1);
    expect(fadePopProg.tracks[0]?.stops[1]?.value).toBe(0);
    engine.handleNativeEvent(fadePopProg.animId, 'finish');
    expect(await fadePop.finished).toBe('finished');
  });

  it('completes immediately for transition="none" and caches one engine per host', async () => {
    const mock = createMockNavHost({ native: true });
    const e1 = getStackAnimationEngine(mock.host);
    const e2 = getStackAnimationEngine(mock.host);
    expect(e1).toBe(e2);

    const onComplete = vi.fn();
    const handle = animateStackTransition({
      transition: 'none',
      direction: 'push',
      primaryNodeId: toNodeId(50),
      engine: e1,
      onComplete,
    });

    expect(handle.settled).toBe(true);
    expect(handle.handles).toHaveLength(0);
    expect(onComplete).toHaveBeenCalledWith('finished');
    expect(await handle.finished).toBe('finished');
    expect(mock.submissions).toHaveLength(0);
  });
});

describe('NavBackCoordinator', () => {
  it('runs LIFO back interceptors (sheets/guards) before stack.pop() and syncs host setBackHandler', () => {
    const mock = createMockNavHost({ native: false });
    const coordinator = new NavBackCoordinator(mock.host);

    // Two independent per-tab stacks!
    let activeTab: 'tab1' | 'tab2' = 'tab1';
    const tab1Stack = new NavigationStackController({
      initialEntry: { route: 'tab1-root' },
    });
    const tab2Stack = new NavigationStackController({
      initialEntry: { route: 'tab2-root' },
    });

    const detachTab1 = coordinator.attachStack(tab1Stack, {
      isActive: () => activeTab === 'tab1',
      popOptions: { transition: 'none' },
    });
    const detachTab2 = coordinator.attachStack(tab2Stack, {
      isActive: () => activeTab === 'tab2',
      popOptions: { transition: 'none' },
    });

    // Neither stack can go back yet -> host back handler stays null.
    expect(coordinator.hasActiveInterceptor).toBe(false);
    expect(mock.backHandler).toBeNull();

    // Push on tab1 -> host back handler installed automatically!
    tab1Stack.push('issue-detail', {}, { transition: 'none' });
    expect(coordinator.hasActiveInterceptor).toBe(true);
    expect(mock.backHandler).not.toBeNull();

    // Open a bottom sheet and register a draft guard (LIFO order: guard > sheet > stack.pop).
    const events: string[] = [];
    let sheetOpen = true;
    let draftDirty = true;

    const unregSheet = coordinator.register(
      () => {
        if (!sheetOpen) return false;
        sheetOpen = false;
        events.push('close-sheet');
        return true;
      },
      { isActive: () => sheetOpen },
    );

    const unregGuard = coordinator.register(
      () => {
        if (!draftDirty) return false;
        draftDirty = false;
        events.push('guard-blocked-once');
        return true;
      },
      { isActive: () => draftDirty },
    );

    // 1st Back: LIFO -> draft guard runs first and consumes!
    expect(mock.triggerBack()).toBe(true);
    expect(events).toEqual(['guard-blocked-once']);
    expect(sheetOpen).toBe(true);
    expect(tab1Stack.depth).toBe(2);

    // 2nd Back: guard is now inactive -> sheet runs next and consumes!
    expect(mock.triggerBack()).toBe(true);
    expect(events).toEqual(['guard-blocked-once', 'close-sheet']);
    expect(sheetOpen).toBe(false);
    expect(tab1Stack.depth).toBe(2);

    // 3rd Back: sheet is closed -> tab1Stack.pop() runs and returns to root!
    expect(mock.triggerBack()).toBe(true);
    expect(tab1Stack.depth).toBe(1);
    expect(tab1Stack.activeEntry?.route).toBe('tab1-root');
    // Now no active interceptors remain -> host back handler cleared to null!
    expect(coordinator.hasActiveInterceptor).toBe(false);
    expect(mock.backHandler).toBeNull();

    // Verify independent tab2 stack only handles back when tab2 is active.
    tab2Stack.push('tab2-detail', {}, { transition: 'none' });
    expect(coordinator.hasActiveInterceptor).toBe(false); // tab1 is active
    activeTab = 'tab2';
    coordinator.syncHost();
    expect(coordinator.hasActiveInterceptor).toBe(true);
    expect(mock.backHandler).not.toBeNull();
    expect(mock.triggerBack()).toBe(true);
    expect(tab2Stack.depth).toBe(1);
    expect(mock.backHandler).toBeNull();

    unregGuard();
    unregSheet();
    detachTab1();
    detachTab2();
    coordinator.dispose();
  });
});
