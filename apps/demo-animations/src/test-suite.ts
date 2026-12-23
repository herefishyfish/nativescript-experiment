/**
 * Comprehensive 30-test live Android Choreographer verification suite covering:
 *   1. Immediate Host Transforms (`0x67`) — translate, scale, 3D rotateX/Y, pivot origin, RESET
 *   2. Core Timing, Curves, Keyframes, Fill & Color (`0x68` `"NSA1"`)
 *   3. Playback Controls (`0x69`) — pause/resume, seek, finish, cancel (revert/commit), playbackRate
 *   4. Physics Springs & Seamless Mid-Flight Interruption / Retargeting
 *   5. Timelines — parallel, sequence, stagger
 *   6. Compat `View.animate()`, `Animation`, CSS `@keyframes`, and CSS `transition`
 *   7. FLIP `SharedTransition` (present, interactive scrub, interactive cancel), 24-node stress,
 *      and `onNodeDestroyed` mid-flight lifecycle cleanup
 */
import {
  Animation,
  CssScope,
  KeyframeAnimation,
  Label,
  Page,
  PageTransition,
  SharedTransition,
  SharedTransitionHelper,
  getActiveStandardSabSession,
  type ViewBase,
} from '@ns-experiment/compat';
import { TransformProp } from '@ns-experiment/kernel';
import {
  assertNear,
  assertTrue,
  createSandboxNode,
  delayMs,
  destroySandboxNode,
  nextFrame,
  readViewBgArgb,
  type AnimationTestEnv,
  type TestCaseResult,
} from './android-helpers.js';

declare const android: any;

export const ANIM_DEMO_TAG = 'NS_ANIMATIONS_DEMO';

interface TestDef {
  readonly suite: string;
  readonly name: string;
  readonly run: (env: AnimationTestEnv) => Promise<string>;
}

const TEST_DEFS: readonly TestDef[] = [
  /* =========================================================================
   * Suite 1: Immediate Host Transforms (0x67)
   * ========================================================================= */
  {
    suite: 'Transforms',
    name: '0x67 translateX/Y dp-to-px',
    async run(env) {
      const { nodeId, view } = createSandboxNode(env);
      try {
        env.kernel.setHostTransform(nodeId, TransformProp.TRANSLATE_X, 32);
        env.kernel.setHostTransform(nodeId, TransformProp.TRANSLATE_Y, -18);
        env.kernel.flush();
        assertNear('tx', Number(view.getTranslationX()), 32 * env.density, 1.5);
        assertNear('ty', Number(view.getTranslationY()), -18 * env.density, 1.5);
        return `tx=${Number(view.getTranslationX()).toFixed(1)}px ty=${Number(view.getTranslationY()).toFixed(1)}px`;
      } finally {
        destroySandboxNode(env, nodeId, view);
      }
    },
  },
  {
    suite: 'Transforms',
    name: '0x67 scaleX/Y',
    async run(env) {
      const { nodeId, view } = createSandboxNode(env);
      try {
        env.kernel.setHostTransform(nodeId, TransformProp.SCALE_X, 1.6);
        env.kernel.setHostTransform(nodeId, TransformProp.SCALE_Y, 0.75);
        env.kernel.flush();
        assertNear('sx', Number(view.getScaleX()), 1.6, 0.02);
        assertNear('sy', Number(view.getScaleY()), 0.75, 0.02);
        return `scale=(${Number(view.getScaleX()).toFixed(2)}, ${Number(view.getScaleY()).toFixed(2)})`;
      } finally {
        destroySandboxNode(env, nodeId, view);
      }
    },
  },
  {
    suite: 'Transforms',
    name: '0x67 3D rotate/rotateX/rotateY',
    async run(env) {
      const { nodeId, view } = createSandboxNode(env);
      try {
        env.kernel.setHostTransform(nodeId, TransformProp.ROTATE, 35);
        env.kernel.setHostTransform(nodeId, TransformProp.ROTATE_X, 20);
        env.kernel.setHostTransform(nodeId, TransformProp.ROTATE_Y, -45);
        env.kernel.flush();
        assertNear('rotZ', Number(view.getRotation()), 35, 0.1);
        assertNear('rotX', Number(view.getRotationX()), 20, 0.1);
        assertNear('rotY', Number(view.getRotationY()), -45, 0.1);
        return 'rot=(35, 20, -45)deg';
      } finally {
        destroySandboxNode(env, nodeId, view);
      }
    },
  },
  {
    suite: 'Transforms',
    name: '0x67 originX/Y pivot & RESET',
    async run(env) {
      const { nodeId, view } = createSandboxNode(env, 80, 40);
      try {
        await nextFrame(env.runtime);
        env.kernel.setHostTransform(nodeId, TransformProp.TRANSLATE_X, 40);
        env.kernel.setHostTransform(nodeId, TransformProp.SCALE_X, 2);
        env.kernel.setHostTransform(nodeId, TransformProp.ROTATE, 90);
        env.kernel.setHostTransform(nodeId, TransformProp.ORIGIN_X, 0.25);
        env.kernel.setHostTransform(nodeId, TransformProp.ORIGIN_Y, 0.75);
        env.kernel.flush();
        const w = Number(view.getWidth());
        const h = Number(view.getHeight());
        if (w > 0 && h > 0) {
          assertNear('pivotX', Number(view.getPivotX()), w * 0.25, 2.0);
          assertNear('pivotY', Number(view.getPivotY()), h * 0.75, 2.0);
        }
        env.kernel.setHostTransform(nodeId, TransformProp.RESET, 0);
        env.kernel.flush();
        assertNear('reset.tx', Number(view.getTranslationX()), 0, 0.5);
        assertNear('reset.sx', Number(view.getScaleX()), 1, 0.02);
        assertNear('reset.rot', Number(view.getRotation()), 0, 0.1);
        return `pivot=(${Number(view.getPivotX()).toFixed(0)},${Number(view.getPivotY()).toFixed(0)}) reset=ok`;
      } finally {
        destroySandboxNode(env, nodeId, view);
      }
    },
  },

  /* =========================================================================
   * Suite 2: Timing, Curves, Keyframes, Fill & Color (0x68 "NSA1")
   * ========================================================================= */
  {
    suite: 'Timing',
    name: 'easeInOut timing + live mid-flight',
    async run(env) {
      const { nodeId, view } = createSandboxNode(env);
      try {
        const handle = env.engine.animate(nodeId, {
          kind: 'timing',
          durationMs: 180,
          curve: 'easeInOut',
          from: { translateX: 0, opacity: 1 },
          to: { translateX: 60, opacity: 0.25 },
        });
        env.kernel.flush();
        await delayMs(75);
        const midTx = Number(view.getTranslationX());
        assertTrue('midTx.moved', midTx > 2 && midTx < 60 * env.density, `midTx=${midTx.toFixed(1)}`);
        const outcome = await handle.finished;
        assertTrue('outcome', outcome === 'finished', outcome);
        assertNear('endTx', Number(view.getTranslationX()), 60 * env.density, 1.5);
        assertNear('endAlpha', Number(view.getAlpha()), 0.25, 0.03);
        return `midTx=${midTx.toFixed(1)}px -> endTx=${Number(view.getTranslationX()).toFixed(1)}px`;
      } finally {
        destroySandboxNode(env, nodeId, view);
      }
    },
  },
  {
    suite: 'Timing',
    name: 'cubicBezier overshoot curve',
    async run(env) {
      const { nodeId, view } = createSandboxNode(env);
      try {
        const handle = env.engine.animate(nodeId, {
          kind: 'timing',
          durationMs: 180,
          curve: { kind: 'cubicBezier', x1: 0.34, y1: 1.56, x2: 0.64, y2: 1 },
          from: { translateX: 0 },
          to: { translateX: 50 },
        });
        env.kernel.flush();
        let maxTx = 0;
        for (let i = 0; i < 6; i++) {
          await delayMs(25);
          maxTx = Math.max(maxTx, Number(view.getTranslationX()));
        }
        const outcome = await handle.finished;
        assertTrue('outcome', outcome === 'finished', outcome);
        assertTrue('overshoot', maxTx > 50 * env.density, `maxTx=${maxTx.toFixed(1)} target=${(50 * env.density).toFixed(1)}`);
        assertNear('endTx', Number(view.getTranslationX()), 50 * env.density, 1.5);
        return `peak=${maxTx.toFixed(1)}px (> ${(50 * env.density).toFixed(1)}px)`;
      } finally {
        destroySandboxNode(env, nodeId, view);
      }
    },
  },
  {
    suite: 'Timing',
    name: 'steps(4) discrete easing',
    async run(env) {
      const { nodeId, view } = createSandboxNode(env);
      try {
        const handle = env.engine.animate(nodeId, {
          kind: 'timing',
          durationMs: 160,
          curve: { kind: 'steps', count: 4, jumpEnd: true },
          from: { translateX: 0 },
          to: { translateX: 80 },
        });
        env.kernel.flush();
        const outcome = await handle.finished;
        assertTrue('outcome', outcome === 'finished', outcome);
        assertNear('endTx', Number(view.getTranslationX()), 80 * env.density, 1.5);
        return `settled=${Number(view.getTranslationX()).toFixed(1)}px`;
      } finally {
        destroySandboxNode(env, nodeId, view);
      }
    },
  },
  {
    suite: 'Timing',
    name: 'multi-stop keyframes alternate x2',
    async run(env) {
      const { nodeId, view } = createSandboxNode(env);
      try {
        const handle = env.engine.animate(nodeId, {
          kind: 'keyframes',
          durationMs: 110,
          iterations: 2,
          direction: 'alternate',
          fill: 'forwards',
          keyframes: [
            { offset: 0, translateX: 0, scaleX: 1 },
            { offset: 0.5, translateX: 40, scaleX: 1.5 },
            { offset: 1, translateX: 80, scaleX: 1.2 },
          ],
        });
        env.kernel.flush();
        const outcome = await handle.finished;
        assertTrue('outcome', outcome === 'finished', outcome);
        // 2 alternating iterations end back at offset 0
        assertNear('alt2.tx', Number(view.getTranslationX()), 0, 1.5);
        assertNear('alt2.sx', Number(view.getScaleX()), 1, 0.03);
        return '2 alternating loops returned to 0';
      } finally {
        destroySandboxNode(env, nodeId, view);
      }
    },
  },
  {
    suite: 'Timing',
    name: 'fill:none reverts vs fill:forwards holds',
    async run(env) {
      const { nodeId, view } = createSandboxNode(env);
      try {
        const h1 = env.engine.animate(nodeId, {
          kind: 'timing',
          durationMs: 100,
          fill: 'none',
          from: { translateX: 0 },
          to: { translateX: 55 },
        });
        env.kernel.flush();
        await h1.finished;
        assertNear('fillNone.reverted', Number(view.getTranslationX()), 0, 1.5);

        const h2 = env.engine.animate(nodeId, {
          kind: 'timing',
          durationMs: 100,
          fill: 'forwards',
          from: { translateX: 0 },
          to: { translateX: 55 },
        });
        env.kernel.flush();
        await h2.finished;
        assertNear('fillForwards.held', Number(view.getTranslationX()), 55 * env.density, 1.5);
        return 'none->0, forwards->55dp';
      } finally {
        destroySandboxNode(env, nodeId, view);
      }
    },
  },
  {
    suite: 'Timing',
    name: 'RGBA->ARGB color + elevation + opacity',
    async run(env) {
      const { nodeId, view } = createSandboxNode(env, 44, 24, 0xff0000ff);
      try {
        const handle = env.engine.animate(nodeId, {
          kind: 'keyframes',
          durationMs: 160,
          fill: 'forwards',
          keyframes: [
            { offset: 0, backgroundColor: 0xff0000ff, opacity: 1, elevation: 0 },
            { offset: 0.5, backgroundColor: 0x00ff00ff, opacity: 0.6, elevation: 4 },
            { offset: 1, backgroundColor: 0x0000ffff, opacity: 0.9, elevation: 8 },
          ],
        });
        env.kernel.flush();
        await handle.finished;
        const bg = readViewBgArgb(view);
        assertTrue('bg.blue', bg === 0xff0000ff, `got=0x${bg.toString(16)}`);
        assertNear('opacity', Number(view.getAlpha()), 0.9, 0.03);
        assertNear('elevation', Number(view.getElevation()), 8 * env.density, 1.5);
        return `argb=0x${bg.toString(16)} elev=${Number(view.getElevation()).toFixed(1)}px`;
      } finally {
        destroySandboxNode(env, nodeId, view);
      }
    },
  },

  /* =========================================================================
   * Suite 3: Playback Controls (0x69 HOST_ANIM_CONTROL)
   * ========================================================================= */
  {
    suite: 'Controls',
    name: '0x69 pause freezes & resume finishes',
    async run(env) {
      const { nodeId, view } = createSandboxNode(env);
      try {
        const handle = env.engine.animate(nodeId, {
          kind: 'timing',
          durationMs: 240,
          curve: 'linear',
          from: { translateX: 0 },
          to: { translateX: 100 },
        });
        env.kernel.flush();
        await delayMs(65);
        handle.pause();
        env.kernel.flush();
        await delayMs(20);
        const pausedA = Number(view.getTranslationX());
        await delayMs(90);
        const pausedB = Number(view.getTranslationX());
        assertNear('paused.frozen', pausedB, pausedA, 0.5);

        handle.resume();
        env.kernel.flush();
        const outcome = await handle.finished;
        assertTrue('resumed.finished', outcome === 'finished', outcome);
        assertNear('endTx', Number(view.getTranslationX()), 100 * env.density, 1.5);
        return `frozen@${pausedA.toFixed(1)}px -> resumed->${Number(view.getTranslationX()).toFixed(1)}px`;
      } finally {
        destroySandboxNode(env, nodeId, view);
      }
    },
  },
  {
    suite: 'Controls',
    name: '0x69 seek(0.5) jumps to midpoint',
    async run(env) {
      const { nodeId, view } = createSandboxNode(env);
      try {
        const handle = env.engine.animate(nodeId, {
          kind: 'timing',
          durationMs: 400,
          curve: 'linear',
          from: { translateX: 0, opacity: 0 },
          to: { translateX: 100, opacity: 1 },
        });
        handle.pause();
        handle.seek(0.5);
        env.kernel.flush();
        assertNear('seek.tx', Number(view.getTranslationX()), 50 * env.density, 1.5);
        assertNear('seek.alpha', Number(view.getAlpha()), 0.5, 0.03);
        handle.cancel({ commit: true });
        env.kernel.flush();
        await handle.finished;
        return `seek(0.5)->tx=${Number(view.getTranslationX()).toFixed(1)}px alpha=0.50`;
      } finally {
        destroySandboxNode(env, nodeId, view);
      }
    },
  },
  {
    suite: 'Controls',
    name: '0x69 finish() jumps immediately to end',
    async run(env) {
      const { nodeId, view } = createSandboxNode(env);
      try {
        const handle = env.engine.animate(nodeId, {
          kind: 'timing',
          durationMs: 1200,
          from: { translateX: 0 },
          to: { translateX: 90 },
        });
        env.kernel.flush();
        await delayMs(35);
        handle.finish();
        env.kernel.flush();
        const outcome = await handle.finished;
        assertTrue('finish.outcome', outcome === 'finished', outcome);
        assertNear('finish.tx', Number(view.getTranslationX()), 90 * env.density, 1.5);
        return 'jumped to 90dp cleanly';
      } finally {
        destroySandboxNode(env, nodeId, view);
      }
    },
  },
  {
    suite: 'Controls',
    name: '0x69 cancel revert vs cancel commit',
    async run(env) {
      const { nodeId, view } = createSandboxNode(env);
      try {
        const h1 = env.engine.animate(nodeId, {
          kind: 'timing',
          durationMs: 300,
          curve: 'linear',
          from: { translateX: 0 },
          to: { translateX: 100 },
        });
        env.kernel.flush();
        await delayMs(90);
        h1.cancel({ commit: false });
        env.kernel.flush();
        assertTrue('cancel1', (await h1.finished) === 'cancelled');
        assertNear('cancelRevert.tx', Number(view.getTranslationX()), 0, 1.5);

        const h2 = env.engine.animate(nodeId, {
          kind: 'timing',
          durationMs: 300,
          curve: 'linear',
          from: { translateX: 0 },
          to: { translateX: 100 },
        });
        env.kernel.flush();
        await delayMs(100);
        h2.cancel({ commit: true });
        env.kernel.flush();
        assertTrue('cancel2', (await h2.finished) === 'cancelled');
        const committedTx = Number(view.getTranslationX());
        assertTrue('cancelCommit.kept', committedTx > 10, `committedTx=${committedTx.toFixed(1)}`);
        return `revert=0px, commit=${committedTx.toFixed(1)}px`;
      } finally {
        destroySandboxNode(env, nodeId, view);
      }
    },
  },
  {
    suite: 'Controls',
    name: '0x69 setPlaybackRate(3.0) accelerates',
    async run(env) {
      const { nodeId, view } = createSandboxNode(env);
      try {
        const t0 = Date.now();
        const handle = env.engine.animate(nodeId, {
          kind: 'timing',
          durationMs: 450,
          curve: 'linear',
          from: { translateX: 0 },
          to: { translateX: 60 },
        });
        handle.setPlaybackRate(3.0);
        env.kernel.flush();
        const outcome = await handle.finished;
        const elapsed = Date.now() - t0;
        assertTrue('outcome', outcome === 'finished', outcome);
        assertTrue('fasterThanBase', elapsed < 340, `elapsed=${elapsed}ms`);
        assertNear('endTx', Number(view.getTranslationX()), 60 * env.density, 1.5);
        return `450ms @ 3x finished in ${elapsed}ms`;
      } finally {
        destroySandboxNode(env, nodeId, view);
      }
    },
  },

  /* =========================================================================
   * Suite 4: Physics Springs & Seamless Interruption
   * ========================================================================= */
  {
    suite: 'Springs',
    name: 'underdamped spring overshoots & settles',
    async run(env) {
      const { nodeId, view } = createSandboxNode(env);
      try {
        const handle = env.engine.animate(nodeId, {
          kind: 'spring',
          stiffness: 240,
          damping: 12,
          mass: 1,
          from: { translateX: 0 },
          to: { translateX: 50 },
        });
        env.kernel.flush();
        let maxTx = 0;
        for (let i = 0; i < 10; i++) {
          await delayMs(28);
          maxTx = Math.max(maxTx, Number(view.getTranslationX()));
        }
        const outcome = await handle.finished;
        assertTrue('outcome', outcome === 'finished', outcome);
        assertTrue('overshoot', maxTx > 52 * env.density, `peak=${maxTx.toFixed(1)} target=${(50 * env.density).toFixed(1)}`);
        assertNear('settled', Number(view.getTranslationX()), 50 * env.density, 2.0);
        return `peak=${maxTx.toFixed(1)}px -> settled=${Number(view.getTranslationX()).toFixed(1)}px`;
      } finally {
        destroySandboxNode(env, nodeId, view);
      }
    },
  },
  {
    suite: 'Springs',
    name: 'critically damped spring settles cleanly',
    async run(env) {
      const { nodeId, view } = createSandboxNode(env);
      try {
        const handle = env.engine.animate(nodeId, {
          kind: 'spring',
          stiffness: 260,
          damping: 33,
          mass: 1,
          from: { translateX: 0 },
          to: { translateX: 60 },
        });
        env.kernel.flush();
        let maxTx = 0;
        for (let i = 0; i < 8; i++) {
          await delayMs(25);
          maxTx = Math.max(maxTx, Number(view.getTranslationX()));
        }
        const outcome = await handle.finished;
        assertTrue('outcome', outcome === 'finished', outcome);
        assertTrue('noOvershoot', maxTx <= 62 * env.density, `maxTx=${maxTx.toFixed(1)}`);
        assertNear('settled', Number(view.getTranslationX()), 60 * env.density, 2.0);
        return `max=${maxTx.toFixed(1)}px (no overshoot)`;
      } finally {
        destroySandboxNode(env, nodeId, view);
      }
    },
  },
  {
    suite: 'Springs',
    name: 'mid-flight spring interruption & retarget',
    async run(env) {
      const { nodeId, view } = createSandboxNode(env);
      try {
        const h1 = env.engine.animate(nodeId, {
          kind: 'spring',
          stiffness: 180,
          damping: 18,
          from: { translateX: 0 },
          to: { translateX: 120 },
        });
        env.kernel.flush();
        await delayMs(65);
        const midBefore = Number(view.getTranslationX());

        const h2 = env.engine.animate(nodeId, {
          kind: 'spring',
          stiffness: 260,
          damping: 26,
          to: { translateX: 25 },
        });
        env.kernel.flush();

        const [o1, o2] = await Promise.all([h1.finished, h2.finished]);
        assertTrue('h1.cancelled', o1 === 'cancelled', o1);
        assertTrue('h2.finished', o2 === 'finished', o2);
        assertNear('retargeted.tx', Number(view.getTranslationX()), 25 * env.density, 2.0);
        return `interrupted@${midBefore.toFixed(1)}px -> settled@${Number(view.getTranslationX()).toFixed(1)}px`;
      } finally {
        destroySandboxNode(env, nodeId, view);
      }
    },
  },
  {
    suite: 'Springs',
    name: 'multi-property spring incl. RGBA color',
    async run(env) {
      const { nodeId, view } = createSandboxNode(env, 44, 24, 0xf59e0bff);
      try {
        const handle = env.engine.animate(nodeId, {
          kind: 'spring',
          stiffness: 260,
          damping: 26,
          from: { translateX: 0, scaleX: 0.7, scaleY: 0.7, opacity: 0.3, backgroundColor: 0xf59e0bff },
          to: { translateX: 45, scaleX: 1.2, scaleY: 1.2, opacity: 1, backgroundColor: 0x10b981ff },
        });
        env.kernel.flush();
        const outcome = await handle.finished;
        assertTrue('outcome', outcome === 'finished', outcome);
        assertNear('tx', Number(view.getTranslationX()), 45 * env.density, 2.0);
        assertNear('sx', Number(view.getScaleX()), 1.2, 0.03);
        assertNear('alpha', Number(view.getAlpha()), 1, 0.03);
        const bg = readViewBgArgb(view);
        assertTrue('bg.emerald', bg === 0xff10b981, `got=0x${bg.toString(16)}`);
        return `tx=45dp sx=1.20 bg=0x${bg.toString(16)}`;
      } finally {
        destroySandboxNode(env, nodeId, view);
      }
    },
  },

  /* =========================================================================
   * Suite 5: Timelines (parallel, sequence, stagger)
   * ========================================================================= */
  {
    suite: 'Timelines',
    name: 'parallel() across 3 nodes',
    async run(env) {
      const a = createSandboxNode(env);
      const b = createSandboxNode(env);
      const c = createSandboxNode(env);
      try {
        const tl = env.engine.parallel([
          { nodeId: a.nodeId, spec: { kind: 'timing', durationMs: 120, from: { translateX: 0 }, to: { translateX: 30 } } },
          { nodeId: b.nodeId, spec: { kind: 'timing', durationMs: 140, from: { scaleX: 1 }, to: { scaleX: 1.4 } } },
          { nodeId: c.nodeId, spec: { kind: 'timing', durationMs: 100, from: { rotate: 0 }, to: { rotate: 45 } } },
        ]);
        env.kernel.flush();
        const outcomes = await tl.finished;
        assertTrue('outcome', outcomes.length === 3 && outcomes.every((o) => o === 'finished'), outcomes.join(','));
        assertNear('a.tx', Number(a.view.getTranslationX()), 30 * env.density, 1.5);
        assertNear('b.sx', Number(b.view.getScaleX()), 1.4, 0.03);
        assertNear('c.rot', Number(c.view.getRotation()), 45, 0.2);
        return '3 nodes settled in parallel';
      } finally {
        destroySandboxNode(env, a.nodeId, a.view);
        destroySandboxNode(env, b.nodeId, b.view);
        destroySandboxNode(env, c.nodeId, c.view);
      }
    },
  },
  {
    suite: 'Timelines',
    name: 'sequence() 3-step chain on same node',
    async run(env) {
      const { nodeId, view } = createSandboxNode(env);
      try {
        const t0 = Date.now();
        const tl = env.engine.sequence([
          { nodeId, spec: { kind: 'timing', durationMs: 80, from: { translateX: 0 }, to: { translateX: 30 } } },
          { nodeId, spec: { kind: 'timing', durationMs: 80, from: { translateX: 30 }, to: { translateX: 60 } } },
          { nodeId, spec: { kind: 'timing', durationMs: 80, from: { translateX: 60 }, to: { translateX: 90 } } },
        ]);
        env.kernel.flush();
        // Flush any chained submission triggered synchronously in onSettle
        const pollFlush = async () => {
          for (let i = 0; i < 8; i++) {
            await delayMs(45);
            env.kernel.flush();
          }
        };
        const [outcomes] = await Promise.all([tl.finished, pollFlush()]);
        const elapsed = Date.now() - t0;
        assertTrue('outcome', outcomes.length === 3 && outcomes.every((o) => o === 'finished'), outcomes.join(','));
        assertTrue('elapsed', elapsed >= 180, `elapsed=${elapsed}ms`);
        assertNear('endTx', Number(view.getTranslationX()), 90 * env.density, 1.5);
        return `3 steps chained in ${elapsed}ms -> 90dp`;
      } finally {
        destroySandboxNode(env, nodeId, view);
      }
    },
  },
  {
    suite: 'Timelines',
    name: 'stagger(35ms) wave across 6 tiles',
    async run(env) {
      const nodes = Array.from({ length: 6 }, () => createSandboxNode(env, 24, 24));
      try {
        const tl = env.engine.stagger(
          35,
          nodes.map((n) => ({
            nodeId: n.nodeId,
            spec: { kind: 'timing' as const, durationMs: 110, from: { translateY: 0 }, to: { translateY: -20 } },
          })),
        );
        env.kernel.flush();
        await delayMs(65);
        const firstY = Math.abs(Number(nodes[0]!.view.getTranslationY()));
        const lastY = Math.abs(Number(nodes[5]!.view.getTranslationY()));
        assertTrue('waveOrder', firstY > lastY, `first=${firstY.toFixed(1)} last=${lastY.toFixed(1)}`);
        const outcomes = await tl.finished;
        assertTrue('outcome', outcomes.length === 6 && outcomes.every((o) => o === 'finished'), outcomes.join(','));
        for (const n of nodes) {
          assertNear('tile.ty', Number(n.view.getTranslationY()), -20 * env.density, 1.5);
        }
        return `mid wave first=${firstY.toFixed(1)}px > last=${lastY.toFixed(1)}px`;
      } finally {
        for (const n of nodes) destroySandboxNode(env, n.nodeId, n.view);
      }
    },
  },

  /* =========================================================================
   * Suite 6: Compat View.animate(), Animation, CSS @keyframes & CSS transition
   * ========================================================================= */
  {
    suite: 'Compat',
    name: 'View.animate() multi-prop + RGBA sync',
    async run(env) {
      const session = getActiveStandardSabSession();
      const lbl = new Label();
      lbl.text = 'T23';
      lbl.height = 24;
      lbl.backgroundColor = '#ef4444';
      lbl.opacity = 1;
      env.compatSandbox.addChild(lbl);
      session?.flush();
      try {
        const nativeView = lbl.nativeViewProtected as any;
        await lbl.animate({
          opacity: 0.45,
          translate: { x: 38, y: 0 },
          scale: { x: 1.2, y: 1.2 },
          rotate: 12,
          backgroundColor: '#3b82f6',
          duration: 130,
          curve: 'easeInOut',
        });
        assertNear('native.alpha', Number(nativeView.getAlpha()), 0.45, 0.03);
        assertNear('native.tx', Number(nativeView.getTranslationX()), 38 * env.density, 1.5);
        assertNear('native.rot', Number(nativeView.getRotation()), 12, 0.2);
        assertNear('js.opacity', Number(lbl.opacity), 0.45, 0.02);
        const bg = readViewBgArgb(nativeView);
        assertTrue('native.blue', bg === 0xff3b82f6, `got=0x${bg.toString(16)}`);
        return `js+native synced, bg=0x${bg.toString(16)}`;
      } finally {
        env.compatSandbox.removeChild(lbl);
        session?.flush();
      }
    },
  },
  {
    suite: 'Compat',
    name: 'Animation playSequentially + cancel()',
    async run(env) {
      const session = getActiveStandardSabSession();
      const lbl = new Label();
      lbl.text = 'T24';
      lbl.height = 24;
      env.compatSandbox.addChild(lbl);
      session?.flush();
      try {
        const nativeView = lbl.nativeViewProtected as any;
        const seq = new Animation(
          [
            { target: lbl, translate: { x: 25, y: 0 }, duration: 90 },
            { target: lbl, translate: { x: 55, y: 0 }, duration: 90 },
          ],
          true,
        );
        await seq.play();
        assertNear('seq.tx', Number(nativeView.getTranslationX()), 55 * env.density, 1.5);

        const cancelable = lbl.animate({ translate: { x: 140, y: 0 }, duration: 400 });
        await delayMs(50);
        cancelable.cancel();
        await cancelable;
        assertTrue('cancelled.notAtEnd', Number(nativeView.getTranslationX()) < 130 * env.density);
        return 'sequential->55dp, cancel stopped cleanly';
      } finally {
        env.compatSandbox.removeChild(lbl);
        session?.flush();
      }
    },
  },
  {
    suite: 'Compat',
    name: 'CSS @keyframes native Choreographer',
    async run(env) {
      const session = getActiveStandardSabSession();
      const lbl = new Label();
      lbl.text = 'T25';
      lbl.height = 24;
      env.compatSandbox.addChild(lbl);
      session?.flush();
      try {
        const scope = new CssScope(`
          @keyframes slideFade {
            0% { opacity: 1; transform: translateX(0); }
            100% { opacity: 0.35; transform: translateX(48); }
          }
          .kf { animation: slideFade 130ms ease-out forwards; }
        `);
        const info = scope.getKeyframeAnimationWithName('slideFade')!;
        assertTrue('kf.info', info != null);
        info.duration = 130;
        info.isForwards = true;
        const kfAnim = KeyframeAnimation.keyframeAnimationFromInfo(info)!;
        await kfAnim.play(lbl);
        const nativeView = lbl.nativeViewProtected as any;
        assertNear('kf.alpha', Number(nativeView.getAlpha()), 0.35, 0.04);
        assertNear('kf.tx', Number(nativeView.getTranslationX()), 48 * env.density, 2.0);
        return `alpha=${Number(nativeView.getAlpha()).toFixed(2)} tx=${Number(nativeView.getTranslationX()).toFixed(1)}px`;
      } finally {
        env.compatSandbox.removeChild(lbl);
        session?.flush();
      }
    },
  },
  {
    suite: 'Compat',
    name: 'CSS transition class toggle + :pressed',
    async run(env) {
      const session = getActiveStandardSabSession();
      const lbl = new Label();
      lbl.text = 'T26';
      lbl.height = 24;
      env.compatSandbox.addChild(lbl);
      const scope = new CssScope(`
        .pill { opacity: 1; background-color: #2563eb; transition: opacity 120ms ease-out, background-color 120ms ease-out; }
        .pill:pressed { opacity: 0.3; background-color: #ec4899; }
      `);
      lbl.className = 'pill';
      scope.apply(lbl);
      session?.flush();
      try {
        const nativeView = lbl.nativeViewProtected as any;
        lbl._addVisualState('pressed');
        scope.apply(lbl);
        session?.flush();
        await delayMs(210);
        assertNear('pressed.alpha', Number(nativeView.getAlpha()), 0.3, 0.04);
        const bg = readViewBgArgb(nativeView);
        assertTrue('pressed.pink', bg === 0xffec4899, `got=0x${bg.toString(16)}`);

        lbl._removeVisualState('pressed');
        scope.apply(lbl);
        session?.flush();
        await delayMs(210);
        assertNear('normal.alpha', Number(nativeView.getAlpha()), 1.0, 0.04);
        return `pressed->0.30/pink, release->1.00`;
      } finally {
        env.compatSandbox.removeChild(lbl);
        session?.flush();
      }
    },
  },

  /* =========================================================================
   * Suite 7: FLIP SharedTransition & Stress / Lifecycle Safety
   * ========================================================================= */
  {
    suite: 'Shared & Stress',
    name: 'FLIP SharedTransition hero present',
    async run() {
      const fromPage = new Page();
      fromPage.layout(0, 0, 400, 800);
      const fromHero = new Label();
      (fromHero as unknown as { sharedTransitionTag: string }).sharedTransitionTag = 'hero-t27';
      fromHero.layout(16, 24, 96, 104);
      fromPage.content = fromHero;

      const toPage = new Page();
      toPage.layout(0, 0, 400, 800);
      const toHero = new Label();
      (toHero as unknown as { sharedTransitionTag: string }).sharedTransitionTag = 'hero-t27';
      toHero.layout(40, 120, 360, 360);
      toPage.content = toHero;

      const events: string[] = [];
      const onStart = () => events.push('start');
      const onFinish = () => events.push('finish');
      SharedTransition.events().on(SharedTransition.startedEvent, onStart);
      SharedTransition.events().on(SharedTransition.finishedEvent, onFinish);

      const trans = new PageTransition();
      SharedTransition.custom(trans, { pageEnd: { duration: 110 } });
      SharedTransition.updateState(trans.id, { page: fromPage as ViewBase, toPage: toPage as ViewBase });
      const state = SharedTransition.getState(trans.id)!;

      let completed = false;
      await new Promise<void>((resolve) => {
        SharedTransitionHelper.animate(
          state,
          {
            completeTransition(ok: boolean) {
              completed = ok;
              resolve();
            },
          },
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

      SharedTransitionHelper.beginInteractive(state, 'page');
      SharedTransitionHelper.updateInteractive(state, 0.5, 'page');
      SharedTransitionHelper.cancelInteractive(state, 'page');

      SharedTransition.events().off(SharedTransition.interactiveUpdateEvent, onUpd as any);
      SharedTransition.events().off(SharedTransition.interactiveCancelledEvent, onCan);
      SharedTransition.finishState(trans.id);

      assertTrue('scrubEvents', seen.includes('upd:0.5') && seen.includes('cancelled'), seen.join(','));
      return seen.join(' -> ');
    },
  },
  {
    suite: 'Shared & Stress',
    name: '24-node concurrent Choreographer stress',
    async run(env) {
      const count = 24;
      const nodes = Array.from({ length: count }, (_, i) =>
        createSandboxNode(env, 12, 12, i % 2 === 0 ? 0x6366f1ff : 0x38bdf8ff),
      );
      try {
        const t0 = Date.now();
        const handles = nodes.map((n, i) =>
          env.engine.animate(n.nodeId, {
            kind: i % 2 === 0 ? 'timing' : 'spring',
            ...(i % 2 === 0
              ? { durationMs: 140 + (i % 4) * 20, curve: 'easeInOut' as const }
              : { stiffness: 240, damping: 24 }),
            from: { translateX: 0, opacity: 0.4, scaleX: 0.8 },
            to: { translateX: 20 + i * 2, opacity: 1, scaleX: 1.1 },
          }),
        );
        env.kernel.flush();
        const outcomes = await Promise.all(handles.map((h) => h.finished));
        const elapsed = Date.now() - t0;
        assertTrue('allFinished', outcomes.every((o) => o === 'finished'));
        for (let i = 0; i < count; i++) {
          assertNear(`n${i}.tx`, Number(nodes[i]!.view.getTranslationX()), (20 + i * 2) * env.density, 2.0);
        }
        return `24 concurrent (12 timing + 12 spring) settled in ${elapsed}ms`;
      } finally {
        for (const n of nodes) destroySandboxNode(env, n.nodeId, n.view);
      }
    },
  },
  {
    suite: 'Shared & Stress',
    name: 'onNodeDestroyed mid-flight cleanup',
    async run(env) {
      const { nodeId, view } = createSandboxNode(env);
      const handle = env.engine.animate(nodeId, {
        kind: 'timing',
        durationMs: 1000,
        from: { translateX: 0 },
        to: { translateX: 100 },
      });
      env.kernel.flush();
      await delayMs(40);
      destroySandboxNode(env, nodeId, view);
      const outcome = await handle.finished;
      assertTrue('destroyed.cancelled', outcome === 'cancelled', outcome);
      return 'destroyed mid-flight -> anim:cancel, 0 crash';
    },
  },
];

export const TOTAL_ANIMATION_TESTS = TEST_DEFS.length;

export async function runFullAnimationTestSuite(
  env: AnimationTestEnv,
  onProgress?: (result: TestCaseResult, completed: number, total: number) => void,
): Promise<{ passed: number; failed: number; totalMs: number; results: TestCaseResult[] }> {
  const log = (msg: string) => android.util.Log.i(ANIM_DEMO_TAG, msg);
  const suiteStart = Date.now();
  const results: TestCaseResult[] = [];
  let passed = 0;
  let failed = 0;

  for (let i = 0; i < TEST_DEFS.length; i++) {
    const def = TEST_DEFS[i]!;
    const t0 = Date.now();
    try {
      const detail = await def.run(env);
      const res: TestCaseResult = {
        index: i + 1,
        suite: def.suite,
        name: def.name,
        passed: true,
        durationMs: Date.now() - t0,
        detail,
      };
      passed++;
      results.push(res);
      log(`TEST_PASS [${res.index}/${TEST_DEFS.length}] (${res.suite}) ${res.name} (${res.durationMs}ms): ${res.detail}`);
      onProgress?.(res, i + 1, TEST_DEFS.length);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      const res: TestCaseResult = {
        index: i + 1,
        suite: def.suite,
        name: def.name,
        passed: false,
        durationMs: Date.now() - t0,
        detail: msg,
      };
      failed++;
      results.push(res);
      log(`TEST_FAIL [${res.index}/${TEST_DEFS.length}] (${res.suite}) ${res.name}: ${msg}`);
      onProgress?.(res, i + 1, TEST_DEFS.length);
    }
  }

  const totalMs = Date.now() - suiteStart;
  log(
    `SUMMARY passed=${passed} failed=${failed} total=${TEST_DEFS.length} elapsedMs=${totalMs} nativeEvents=${env.getNativeEventCount()} density=${env.density}`,
  );
  if (failed === 0) {
    log(`PASS ALL_CHECKS_COMPLETE (${passed}/${TEST_DEFS.length} in ${totalMs}ms)`);
  } else {
    const failedNames = results.filter((r) => !r.passed).map((r) => `${r.name}: ${r.detail}`);
    log(`FAIL failed=${failed} details=${JSON.stringify(failedNames)}`);
  }

  return { passed, failed, totalMs, results };
}
