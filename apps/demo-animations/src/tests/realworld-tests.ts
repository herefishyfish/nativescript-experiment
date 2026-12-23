/**
 * Suites 7 & 8 (14 live Android Choreographer tests):
 *   7. Real-World UI Choreography — Bottom Sheet, FAB Speed Dial, Swipe Card Deck,
 *      3D Card Flip, Toast Queue, Segmented Tab Storm, Skeleton Shimmer Reveal, Heart Burst Confetti
 *   8. FLIP SharedTransition (present, dismiss, interactive finish/cancel) & High-Density Stress / Cleanup
 */
import {
  Label,
  Page,
  PageTransition,
  SharedTransition,
  SharedTransitionHelper,
  type ViewBase,
} from '@ns-experiment/compat';
import {
  assertNear,
  assertTrue,
  createSandboxNode,
  delayMs,
  destroySandboxNode,
  readViewBgArgb,
} from '../android-helpers.js';
import type { TestDef } from './types.js';

export const REALWORLD_TESTS: readonly TestDef[] = [
  /* =========================================================================
   * Suite 7: Real-World UI Choreography — 8 tests
   * ========================================================================= */
  {
    suite: 'Real-World',
    name: 'Bottom sheet snap + mid-flight peek retarget',
    async run(env) {
      const scrim = createSandboxNode(env, 44, 24, 0x000000ff);
      const sheet = createSandboxNode(env, 44, 24, 0x1e293bff);
      try {
        // Start dismissed at translateY=260, animate toward full open (0)
        const openSheet = env.engine.animate(sheet.nodeId, {
          kind: 'spring',
          stiffness: 220,
          damping: 22,
          from: { translateY: 260 },
          to: { translateY: 0 },
        });
        const openScrim = env.engine.animate(scrim.nodeId, {
          kind: 'timing',
          durationMs: 220,
          from: { opacity: 0 },
          to: { opacity: 0.6 },
        });
        env.kernel.flush();
        await delayMs(65);
        // Mid-flight user drags/taps Peek (120dp)
        const peekSheet = env.engine.animate(sheet.nodeId, {
          kind: 'spring',
          stiffness: 280,
          damping: 28,
          to: { translateY: 120 },
        });
        const peekScrim = env.engine.animate(scrim.nodeId, {
          kind: 'timing',
          durationMs: 120,
          to: { opacity: 0.35 },
        });
        env.kernel.flush();
        const [o1, o2, s1, s2] = await Promise.all([
          openSheet.finished,
          peekSheet.finished,
          openScrim.finished,
          peekScrim.finished,
        ]);
        assertTrue('sheetRetargeted', o1 === 'cancelled' && o2 === 'finished', `${o1}/${o2}`);
        assertTrue('scrimRetargeted', s1 === 'cancelled' && s2 === 'finished', `${s1}/${s2}`);
        assertNear('sheet.peekY', Number(sheet.view.getTranslationY()), 120 * env.density, 2.5);
        assertNear('scrim.peekAlpha', Number(scrim.view.getAlpha()), 0.35, 0.04);
        return 'open interrupted -> peek @120dp, scrim=0.35';
      } finally {
        destroySandboxNode(env, scrim.nodeId, scrim.view);
        destroySandboxNode(env, sheet.nodeId, sheet.view);
      }
    },
  },
  {
    suite: 'Real-World',
    name: 'FAB speed-dial fan-out & reverse collapse',
    async run(env) {
      const fab = createSandboxNode(env, 28, 28, 0x6366f1ff);
      const items = Array.from({ length: 3 }, () => createSandboxNode(env, 24, 18, 0x0ea5e9ff));
      try {
        const fabOpen = env.engine.animate(fab.nodeId, {
          kind: 'spring',
          stiffness: 300,
          damping: 22,
          from: { rotate: 0, backgroundColor: 0x6366f1ff },
          to: { rotate: 45, backgroundColor: 0xf43f5eff },
        });
        const fan = env.engine.stagger(
          30,
          items.map((it, idx) => ({
            nodeId: it.nodeId,
            spec: {
              kind: 'timing' as const,
              durationMs: 110,
              curve: 'easeOut' as const,
              from: { translateY: 0, scaleX: 0.5, opacity: 0 },
              to: { translateY: -(idx + 1) * 44, scaleX: 1, opacity: 1 },
            },
          })),
        );
        env.kernel.flush();
        await Promise.all([fabOpen.finished, fan.finished]);
        assertNear('fab.rot45', Number(fab.view.getRotation()), 45, 0.5);
        assertNear('item2.y', Number(items[2]!.view.getTranslationY()), -132 * env.density, 2.0);
        assertNear('item2.alpha', Number(items[2]!.view.getAlpha()), 1, 0.03);

        // Collapse back
        const collapse = env.engine.parallel([
          { nodeId: fab.nodeId, spec: { kind: 'timing', durationMs: 90, to: { rotate: 0 } } },
          ...items.map((it) => ({
            nodeId: it.nodeId,
            spec: { kind: 'timing' as const, durationMs: 90, to: { translateY: 0, scaleX: 0.5, opacity: 0 } },
          })),
        ]);
        env.kernel.flush();
        await collapse.finished;
        assertNear('fab.rot0', Number(fab.view.getRotation()), 0, 0.5);
        assertNear('item0.alpha', Number(items[0]!.view.getAlpha()), 0, 0.03);
        return 'FAB 45deg + 3 staggered pills fanned & collapsed';
      } finally {
        destroySandboxNode(env, fab.nodeId, fab.view);
        for (const it of items) destroySandboxNode(env, it.nodeId, it.view);
      }
    },
  },
  {
    suite: 'Real-World',
    name: 'Swipe card fling + backing deck promotion',
    async run(env) {
      const topCard = createSandboxNode(env, 44, 30, 0x3b82f6ff);
      const midCard = createSandboxNode(env, 44, 30, 0x6366f1ff);
      const backCard = createSandboxNode(env, 44, 30, 0x8b5cf6ff);
      try {
        const tl = env.engine.parallel([
          {
            nodeId: topCard.nodeId,
            spec: {
              kind: 'timing',
              durationMs: 140,
              curve: 'easeIn',
              from: { translateX: 0, rotate: 0, opacity: 1 },
              to: { translateX: 280, rotate: 24, opacity: 0 },
            },
          },
          {
            nodeId: midCard.nodeId,
            spec: {
              kind: 'spring',
              stiffness: 280,
              damping: 26,
              from: { translateY: 14, scaleX: 0.93, scaleY: 0.93 },
              to: { translateY: 0, scaleX: 1, scaleY: 1 },
            },
          },
          {
            nodeId: backCard.nodeId,
            spec: {
              kind: 'spring',
              stiffness: 280,
              damping: 26,
              from: { translateY: 28, scaleX: 0.86, scaleY: 0.86 },
              to: { translateY: 14, scaleX: 0.93, scaleY: 0.93 },
            },
          },
        ]);
        env.kernel.flush();
        const outcomes = await tl.finished;
        assertTrue('allFinished', outcomes.every((o) => o === 'finished'));
        assertNear('top.tx', Number(topCard.view.getTranslationX()), 280 * env.density, 2.5);
        assertNear('top.alpha', Number(topCard.view.getAlpha()), 0, 0.03);
        assertNear('mid.scale', Number(midCard.view.getScaleX()), 1.0, 0.03);
        assertNear('back.scale', Number(backCard.view.getScaleX()), 0.93, 0.03);
        return 'top flung @280dp/24deg, deck promoted to 1.00/0.93';
      } finally {
        destroySandboxNode(env, topCard.nodeId, topCard.view);
        destroySandboxNode(env, midCard.nodeId, midCard.view);
        destroySandboxNode(env, backCard.nodeId, backCard.view);
      }
    },
  },
  {
    suite: 'Real-World',
    name: '3D payment card flip + elevation lift',
    async run(env) {
      const card = createSandboxNode(env, 60, 36, 0x4f46e5ff);
      try {
        const handle = env.engine.animate(card.nodeId, {
          kind: 'keyframes',
          durationMs: 180,
          fill: 'forwards',
          keyframes: [
            { offset: 0, rotateY: 0, scaleX: 1, elevation: 2, backgroundColor: 0x4f46e5ff },
            { offset: 0.5, rotateY: 90, scaleX: 1.08, elevation: 14, backgroundColor: 0x312e81ff },
            { offset: 1, rotateY: 180, scaleX: 1, elevation: 6, backgroundColor: 0x0f766eff },
          ],
        });
        env.kernel.flush();
        let peakElev = 0;
        for (let i = 0; i < 6; i++) {
          await delayMs(24);
          peakElev = Math.max(peakElev, Number(card.view.getElevation()));
        }
        await handle.finished;
        assertNear('rotY', Number(card.view.getRotationY()), 180, 0.5);
        assertTrue('elevLifted', peakElev > 8 * env.density, `peakElev=${peakElev.toFixed(1)}`);
        const bg = readViewBgArgb(card.view);
        assertTrue('bg.teal', bg === 0xff0f766e, `got=0x${bg.toString(16)}`);
        return `rotY=180deg peakElev=${peakElev.toFixed(1)}px bg=0x${bg.toString(16)}`;
      } finally {
        destroySandboxNode(env, card.nodeId, card.view);
      }
    },
  },
  {
    suite: 'Real-World',
    name: 'Toast enter -> hold -> slide-out sequence',
    async run(env) {
      const toast = createSandboxNode(env, 64, 22, 0x10b981ff);
      try {
        const tl = env.engine.sequence([
          {
            nodeId: toast.nodeId,
            spec: {
              kind: 'timing',
              durationMs: 75,
              curve: 'easeOut',
              from: { translateY: -60, opacity: 0 },
              to: { translateY: 12, opacity: 1 },
            },
          },
          {
            nodeId: toast.nodeId,
            spec: {
              kind: 'timing',
              durationMs: 75,
              curve: 'linear',
              from: { translateY: 12, opacity: 1 },
              to: { translateY: 12, opacity: 1 },
            },
          },
          {
            nodeId: toast.nodeId,
            spec: {
              kind: 'timing',
              durationMs: 75,
              curve: 'easeIn',
              from: { translateY: 12, opacity: 1 },
              to: { translateY: -60, opacity: 0 },
            },
          },
        ]);
        env.kernel.flush();
        const pollFlush = async () => {
          for (let i = 0; i < 8; i++) {
            await delayMs(40);
            env.kernel.flush();
          }
        };
        const [outcomes] = await Promise.all([tl.finished, pollFlush()]);
        assertTrue('3steps', outcomes.length === 3 && outcomes.every((o) => o === 'finished'));
        assertNear('dismissed.y', Number(toast.view.getTranslationY()), -60 * env.density, 2.0);
        assertNear('dismissed.alpha', Number(toast.view.getAlpha()), 0, 0.03);
        return 'entered -> held -> dismissed cleanly';
      } finally {
        destroySandboxNode(env, toast.nodeId, toast.view);
      }
    },
  },
  {
    suite: 'Real-World',
    name: 'Segmented tab indicator rapid switch storm',
    async run(env) {
      const pill = createSandboxNode(env, 48, 22, 0x0284c7ff);
      try {
        const slots = [90, 180, 30, 270];
        const handles = [];
        for (const x of slots) {
          handles.push(
            env.engine.animate(pill.nodeId, {
              kind: 'spring',
              stiffness: 260,
              damping: 22,
              to: { translateX: x },
            }),
          );
          env.kernel.flush();
          await delayMs(30);
        }
        const outcomes = await Promise.all(handles.map((h) => h.finished));
        assertTrue('first3Cancelled', outcomes.slice(0, 3).every((o) => o === 'cancelled'), outcomes.join(','));
        assertTrue('lastFinished', outcomes[3] === 'finished', outcomes.join(','));
        assertNear('tab3.x', Number(pill.view.getTranslationX()), 270 * env.density, 2.0);
        return '90->180->30->270dp settled on tab 3';
      } finally {
        destroySandboxNode(env, pill.nodeId, pill.view);
      }
    },
  },
  {
    suite: 'Real-World',
    name: 'Skeleton shimmer loop -> cancel & feed reveal',
    async run(env) {
      const shimmers = Array.from({ length: 3 }, () => createSandboxNode(env, 56, 14, 0x334155ff));
      const rows = Array.from({ length: 3 }, () => createSandboxNode(env, 56, 18, 0x1e293bff));
      try {
        const shimmerHandles = shimmers.map((s) =>
          env.engine.animate(s.nodeId, {
            kind: 'timing',
            durationMs: 140,
            iterations: Number.POSITIVE_INFINITY,
            direction: 'alternate',
            from: { opacity: 0.25 },
            to: { opacity: 0.85 },
          }),
        );
        env.kernel.flush();
        await delayMs(95);
        // Data arrived: cancel infinite shimmers and stagger-reveal real rows
        for (const h of shimmerHandles) h.cancel({ commit: false });
        const reveal = env.engine.stagger(
          30,
          rows.map((r) => ({
            nodeId: r.nodeId,
            spec: {
              kind: 'timing' as const,
              durationMs: 110,
              curve: 'easeOut' as const,
              from: { translateY: 18, opacity: 0 },
              to: { translateY: 0, opacity: 1 },
            },
          })),
        );
        env.kernel.flush();
        const [shimmerOutcomes, revealOutcomes] = await Promise.all([
          Promise.all(shimmerHandles.map((h) => h.finished)),
          reveal.finished,
        ]);
        assertTrue('shimmersCancelled', shimmerOutcomes.every((o) => o === 'cancelled'));
        assertTrue('rowsRevealed', revealOutcomes.every((o) => o === 'finished'));
        for (const r of rows) {
          assertNear('row.alpha', Number(r.view.getAlpha()), 1, 0.03);
          assertNear('row.ty', Number(r.view.getTranslationY()), 0, 1.5);
        }
        return '3 infinite shimmers stopped, 3 rows revealed';
      } finally {
        for (const s of shimmers) destroySandboxNode(env, s.nodeId, s.view);
        for (const r of rows) destroySandboxNode(env, r.nodeId, r.view);
      }
    },
  },
  {
    suite: 'Real-World',
    name: 'Like heart pop + 6 radial confetti burst',
    async run(env) {
      const heart = createSandboxNode(env, 28, 28, 0xf43f5eff);
      const dots = Array.from({ length: 6 }, () => createSandboxNode(env, 10, 10, 0xf59e0bff));
      try {
        const tl = env.engine.parallel([
          {
            nodeId: heart.nodeId,
            spec: {
              kind: 'keyframes',
              durationMs: 160,
              fill: 'forwards',
              keyframes: [
                { offset: 0, scaleX: 1, scaleY: 1 },
                { offset: 0.4, scaleX: 1.45, scaleY: 1.45 },
                { offset: 1, scaleX: 1, scaleY: 1 },
              ],
            },
          },
          ...dots.map((d, i) => {
            const angle = (i * Math.PI * 2) / dots.length;
            return {
              nodeId: d.nodeId,
              spec: {
                kind: 'timing' as const,
                durationMs: 160,
                curve: 'easeOut' as const,
                from: { translateX: 0, translateY: 0, scaleX: 1, opacity: 1 },
                to: {
                  translateX: Math.round(Math.cos(angle) * 44),
                  translateY: Math.round(Math.sin(angle) * 44),
                  scaleX: 0.2,
                  opacity: 0,
                },
              },
            };
          }),
        ]);
        env.kernel.flush();
        const outcomes = await tl.finished;
        assertTrue('all7Finished', outcomes.length === 7 && outcomes.every((o) => o === 'finished'));
        assertNear('heart.sx', Number(heart.view.getScaleX()), 1.0, 0.03);
        assertNear('dot0.tx', Number(dots[0]!.view.getTranslationX()), 44 * env.density, 2.0);
        assertNear('dot0.alpha', Number(dots[0]!.view.getAlpha()), 0, 0.03);
        return 'heart popped + 6 radial particles burst to alpha=0';
      } finally {
        destroySandboxNode(env, heart.nodeId, heart.view);
        for (const d of dots) destroySandboxNode(env, d.nodeId, d.view);
      }
    },
  },

  /* =========================================================================
   * Suite 8: FLIP SharedTransition & High-Density Stress — 6 tests
   * ========================================================================= */
  {
    suite: 'Shared & Stress',
    name: 'FLIP SharedTransition hero present',
    async run() {
      const fromPage = new Page();
      fromPage.layout(0, 0, 400, 800);
      const fromHero = new Label();
      (fromHero as unknown as { sharedTransitionTag: string }).sharedTransitionTag = 'hero-present';
      fromHero.layout(16, 24, 96, 104);
      fromPage.content = fromHero;

      const toPage = new Page();
      toPage.layout(0, 0, 400, 800);
      const toHero = new Label();
      (toHero as unknown as { sharedTransitionTag: string }).sharedTransitionTag = 'hero-present';
      toHero.layout(40, 120, 360, 360);
      toPage.content = toHero;

      const events: string[] = [];
      const onStart = () => events.push('start');
      const onFinish = () => events.push('finish');
      SharedTransition.events().on(SharedTransition.startedEvent, onStart);
      SharedTransition.events().on(SharedTransition.finishedEvent, onFinish);

      const trans = new PageTransition();
      SharedTransition.custom(trans, { pageEnd: { duration: 100 } });
      SharedTransition.updateState(trans.id, { page: fromPage as ViewBase, toPage: toPage as ViewBase });
      const state = SharedTransition.getState(trans.id)!;

      let completed = false;
      await new Promise<void>((resolve) => {
        SharedTransitionHelper.animate(
          state,
          { completeTransition(ok: boolean) { completed = ok; resolve(); } },
          'page',
        );
      });
      SharedTransition.events().off(SharedTransition.startedEvent, onStart);
      SharedTransition.events().off(SharedTransition.finishedEvent, onFinish);
      SharedTransition.finishState(trans.id);

      assertTrue('shared.completed', completed);
      assertTrue('shared.events', events.join('->') === 'start->finish', events.join('->'));
      assertNear('hero.settledTx', Number(toHero.translateX), 0, 0.2);
      assertNear('hero.settledSx', Number(toHero.scaleX), 1, 0.02);
      return 'FLIP hero 80x80->320x240 settled';
    },
  },
  {
    suite: 'Shared & Stress',
    name: 'FLIP SharedTransition return dismiss',
    async run() {
      const fromPage = new Page();
      fromPage.layout(0, 0, 400, 800);
      const fromHero = new Label();
      (fromHero as unknown as { sharedTransitionTag: string }).sharedTransitionTag = 'hero-dismiss';
      fromHero.layout(40, 120, 360, 360);
      fromPage.content = fromHero;

      const toPage = new Page();
      toPage.layout(0, 0, 400, 800);
      const toHero = new Label();
      (toHero as unknown as { sharedTransitionTag: string }).sharedTransitionTag = 'hero-dismiss';
      toHero.layout(16, 24, 96, 104);
      toPage.content = toHero;

      const trans = new PageTransition();
      SharedTransition.custom(trans, { pageReturn: { duration: 100 } });
      SharedTransition.updateState(trans.id, {
        page: fromPage as ViewBase,
        toPage: toPage as ViewBase,
        activeType: 'dismiss' as any,
      });
      const state = SharedTransition.getState(trans.id)!;

      let completed = false;
      await new Promise<void>((resolve) => {
        SharedTransitionHelper.animate(
          state,
          { completeTransition(ok: boolean) { completed = ok; resolve(); } },
          'page',
        );
      });
      SharedTransition.finishState(trans.id);
      assertTrue('dismiss.completed', completed);
      assertNear('dismiss.settledTx', Number(toHero.translateX), 0, 0.2);
      return 'FLIP return 320x240->80x80 settled';
    },
  },
  {
    suite: 'Shared & Stress',
    name: 'SharedTransition interactive scrub & finish',
    async run() {
      const fromPage = new Page();
      fromPage.layout(0, 0, 400, 800);
      const toPage = new Page();
      toPage.layout(0, 0, 400, 800);

      const seen: string[] = [];
      const onUpd = (e: { data: { percent?: number } }) => seen.push(`upd:${e.data.percent}`);
      const onFin = () => seen.push('finished');
      SharedTransition.events().on(SharedTransition.interactiveUpdateEvent, onUpd as any);
      SharedTransition.events().on(SharedTransition.finishedEvent, onFin);

      const trans = new PageTransition();
      SharedTransition.custom(trans, { pageEnd: { duration: 120 } });
      SharedTransition.updateState(trans.id, { page: fromPage as ViewBase, toPage: toPage as ViewBase });
      const state = SharedTransition.getState(trans.id)!;

      let completed = false;
      const ctrl = SharedTransitionHelper.beginInteractive(
        state,
        { completeTransition(ok: boolean) { completed = ok; } },
        'page',
      );
      ctrl.seek(0.25);
      ctrl.seek(0.75);
      await ctrl.finish();

      SharedTransition.events().off(SharedTransition.interactiveUpdateEvent, onUpd as any);
      SharedTransition.events().off(SharedTransition.finishedEvent, onFin);
      SharedTransition.finishState(trans.id);

      assertTrue('completed', completed);
      assertTrue('events', seen.includes('upd:0.25') && seen.includes('upd:0.75') && seen.includes('finished'), seen.join(','));
      return seen.join(' -> ');
    },
  },
  {
    suite: 'Shared & Stress',
    name: 'SharedTransition interactive scrub & cancel',
    async run() {
      const fromPage = new Page();
      fromPage.layout(0, 0, 400, 800);
      const toPage = new Page();
      toPage.layout(0, 0, 400, 800);

      const seen: string[] = [];
      const onUpd = (e: { data: { percent?: number } }) => seen.push(`upd:${e.data.percent}`);
      const onCan = () => seen.push('cancelled');
      SharedTransition.events().on(SharedTransition.interactiveUpdateEvent, onUpd as any);
      SharedTransition.events().on(SharedTransition.interactiveCancelledEvent, onCan);

      const trans = new PageTransition();
      SharedTransition.custom(trans, { pageEnd: { duration: 200 } });
      SharedTransition.updateState(trans.id, { page: fromPage as ViewBase, toPage: toPage as ViewBase });
      const state = SharedTransition.getState(trans.id)!;

      SharedTransitionHelper.beginInteractive(state, null, 'page');
      SharedTransitionHelper.updateInteractive(state, 0.5);
      SharedTransitionHelper.cancelInteractive(state);

      SharedTransition.events().off(SharedTransition.interactiveUpdateEvent, onUpd as any);
      SharedTransition.events().off(SharedTransition.interactiveCancelledEvent, onCan);
      SharedTransition.finishState(trans.id);

      assertTrue('scrubEvents', seen.includes('upd:0.5') && seen.includes('cancelled'), seen.join(','));
      return seen.join(' -> ');
    },
  },
  {
    suite: 'Shared & Stress',
    name: '40-node high-density concurrent stress',
    async run(env) {
      const count = 40;
      const nodes = Array.from({ length: count }, (_, i) =>
        createSandboxNode(env, 10, 10, i % 2 === 0 ? 0x6366f1ff : 0x38bdf8ff),
      );
      try {
        const t0 = Date.now();
        const handles = nodes.map((n, i) =>
          env.engine.animate(n.nodeId, {
            kind: i % 2 === 0 ? 'timing' : 'spring',
            ...(i % 2 === 0
              ? { durationMs: 130 + (i % 5) * 18, curve: 'easeInOut' as const }
              : { stiffness: 250, damping: 25 }),
            from: { translateX: 0, translateY: 0, opacity: 0.35, scaleX: 0.75 },
            to: { translateX: 16 + i, translateY: (i % 3) * 4, opacity: 1, scaleX: 1.1 },
          }),
        );
        env.kernel.flush();
        const outcomes = await Promise.all(handles.map((h) => h.finished));
        const elapsed = Date.now() - t0;
        assertTrue('allFinished', outcomes.every((o) => o === 'finished'));
        for (let i = 0; i < count; i++) {
          assertNear(`n${i}.tx`, Number(nodes[i]!.view.getTranslationX()), (16 + i) * env.density, 2.0);
        }
        return `40 concurrent (20 timing + 20 spring) settled in ${elapsed}ms`;
      } finally {
        for (const n of nodes) destroySandboxNode(env, n.nodeId, n.view);
      }
    },
  },
  {
    suite: 'Shared & Stress',
    name: 'onNodeDestroyed mid-flight + 10-node fuzz',
    async run(env) {
      // Single mid-flight destroy check
      const first = createSandboxNode(env);
      const firstHandle = env.engine.animate(first.nodeId, {
        kind: 'timing',
        durationMs: 1000,
        from: { translateX: 0 },
        to: { translateX: 100 },
      });
      env.kernel.flush();
      await delayMs(35);
      destroySandboxNode(env, first.nodeId, first.view);
      assertTrue('destroyed.cancelled', (await firstHandle.finished) === 'cancelled');

      // Rapid 10-node create -> animate -> immediate destroy fuzz
      const fuzzHandles = [];
      for (let i = 0; i < 10; i++) {
        const n = createSandboxNode(env, 12, 12);
        fuzzHandles.push(
          env.engine.animate(n.nodeId, {
            kind: i % 2 === 0 ? 'spring' : 'timing',
            ...(i % 2 === 0 ? { stiffness: 200, damping: 15 } : { durationMs: 600 }),
            to: { translateX: 80, rotate: 90 },
          }),
        );
        env.kernel.flush();
        destroySandboxNode(env, n.nodeId, n.view);
      }
      const outcomes = await Promise.all(fuzzHandles.map((h) => h.finished));
      assertTrue('fuzzCancelled', outcomes.every((o) => o === 'cancelled'), outcomes.join(','));
      return 'mid-flight + 10-node destroy fuzz -> 11 anim:cancel, 0 crash';
    },
  },
];
