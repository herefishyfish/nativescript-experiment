/**
 * Suites 1–5 (28 live Android Choreographer tests):
 *   1. Immediate Host Transforms (0x67)
 *   2. Timing, Curves, Keyframes, Delay, Direction, Fill & Color (0x68)
 *   3. Playback Controls (0x69) — pause, resume, seek, finish, cancel, playbackRate
 *   4. Physics Springs — underdamped, critical, initialVelocity, interruption, retarget storm, RGBA
 *   5. Timelines — parallel, sequence, stagger, mid-flight cancel
 */
import { TransformProp } from '@ns-experiment/kernel';
import {
  assertNear,
  assertTrue,
  createSandboxNode,
  delayMs,
  destroySandboxNode,
  nextFrame,
  readViewBgArgb,
} from '../android-helpers.js';
import type { TestDef } from './types.js';

export const CORE_TESTS: readonly TestDef[] = [
  /* =========================================================================
   * Suite 1: Immediate Host Transforms (0x67) — 4 tests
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
   * Suite 2: Timing, Curves, Keyframes, Fill, Delay & Direction — 8 tests
   * ========================================================================= */
  {
    suite: 'Timing',
    name: 'easeInOut timing + live mid-flight',
    async run(env) {
      const { nodeId, view } = createSandboxNode(env);
      try {
        const handle = env.engine.animate(nodeId, {
          kind: 'timing',
          durationMs: 160,
          curve: 'easeInOut',
          from: { translateX: 0, opacity: 1 },
          to: { translateX: 60, opacity: 0.25 },
        });
        env.kernel.flush();
        await delayMs(70);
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
          durationMs: 160,
          curve: { kind: 'cubicBezier', x1: 0.34, y1: 1.56, x2: 0.64, y2: 1 },
          from: { translateX: 0 },
          to: { translateX: 50 },
        });
        env.kernel.flush();
        let maxTx = 0;
        for (let i = 0; i < 6; i++) {
          await delayMs(22);
          maxTx = Math.max(maxTx, Number(view.getTranslationX()));
        }
        const outcome = await handle.finished;
        assertTrue('outcome', outcome === 'finished', outcome);
        assertTrue('overshoot', maxTx > 50 * env.density, `maxTx=${maxTx.toFixed(1)}`);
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
          durationMs: 140,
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
          durationMs: 95,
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
    name: 'direction reverse & iterations x3',
    async run(env) {
      const { nodeId, view } = createSandboxNode(env);
      try {
        const h1 = env.engine.animate(nodeId, {
          kind: 'timing',
          durationMs: 90,
          direction: 'reverse',
          fill: 'forwards',
          from: { translateX: 10 },
          to: { translateX: 70 },
        });
        env.kernel.flush();
        await h1.finished;
        assertNear('rev.tx', Number(view.getTranslationX()), 10 * env.density, 1.5);

        const h2 = env.engine.animate(nodeId, {
          kind: 'timing',
          durationMs: 55,
          iterations: 3,
          direction: 'alternate',
          fill: 'forwards',
          from: { translateX: 0 },
          to: { translateX: 60 },
        });
        env.kernel.flush();
        await h2.finished;
        // 3 alternating passes end at 1.0 -> 60dp
        assertNear('alt3.tx', Number(view.getTranslationX()), 60 * env.density, 1.5);
        return 'reverse->10dp, alt x3->60dp';
      } finally {
        destroySandboxNode(env, nodeId, view);
      }
    },
  },
  {
    suite: 'Timing',
    name: 'delayMs + fill:both holds start during delay',
    async run(env) {
      const { nodeId, view } = createSandboxNode(env);
      try {
        const handle = env.engine.animate(nodeId, {
          kind: 'timing',
          delayMs: 110,
          durationMs: 100,
          fill: 'both',
          from: { translateX: 25, opacity: 0.4 },
          to: { translateX: 85, opacity: 1.0 },
        });
        env.kernel.flush();
        await delayMs(45);
        // During delay, fill:both must already apply the from value (25dp, 0.4)
        const duringTx = Number(view.getTranslationX());
        assertNear('duringDelay.tx', duringTx, 25 * env.density, 2.5);
        assertNear('duringDelay.alpha', Number(view.getAlpha()), 0.4, 0.05);
        const outcome = await handle.finished;
        assertTrue('outcome', outcome === 'finished', outcome);
        assertNear('endTx', Number(view.getTranslationX()), 85 * env.density, 1.5);
        return `delay held @${duringTx.toFixed(1)}px -> end 85dp`;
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
          durationMs: 90,
          fill: 'none',
          from: { translateX: 0 },
          to: { translateX: 55 },
        });
        env.kernel.flush();
        await h1.finished;
        assertNear('fillNone.reverted', Number(view.getTranslationX()), 0, 1.5);

        const h2 = env.engine.animate(nodeId, {
          kind: 'timing',
          durationMs: 90,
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
          durationMs: 140,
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
   * Suite 3: Playback Controls (0x69 HOST_ANIM_CONTROL) — 6 tests
   * ========================================================================= */
  {
    suite: 'Controls',
    name: '0x69 pause freezes & resume finishes',
    async run(env) {
      const { nodeId, view } = createSandboxNode(env);
      try {
        const handle = env.engine.animate(nodeId, {
          kind: 'timing',
          durationMs: 220,
          curve: 'linear',
          from: { translateX: 0 },
          to: { translateX: 100 },
        });
        env.kernel.flush();
        await delayMs(60);
        handle.pause();
        env.kernel.flush();
        await delayMs(20);
        const pausedA = Number(view.getTranslationX());
        await delayMs(80);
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
    name: '0x69 seek(0 / 0.25 / 0.5 / 1.0) scrub',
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
        handle.seek(0.25);
        env.kernel.flush();
        assertNear('seek25.tx', Number(view.getTranslationX()), 25 * env.density, 1.5);
        handle.seek(0.5);
        env.kernel.flush();
        assertNear('seek50.tx', Number(view.getTranslationX()), 50 * env.density, 1.5);
        assertNear('seek50.alpha', Number(view.getAlpha()), 0.5, 0.03);
        handle.seek(1.0);
        env.kernel.flush();
        assertNear('seek100.tx', Number(view.getTranslationX()), 100 * env.density, 1.5);
        handle.seek(0);
        env.kernel.flush();
        assertNear('seek0.tx', Number(view.getTranslationX()), 0, 1.5);
        handle.cancel({ commit: true });
        env.kernel.flush();
        await handle.finished;
        return '0.25->0.50->1.00->0.00 exact';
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
        await delayMs(85);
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
        await delayMs(95);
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
  {
    suite: 'Controls',
    name: '0x69 setPlaybackRate(0.5) slow-motion',
    async run(env) {
      const { nodeId, view } = createSandboxNode(env);
      try {
        const t0 = Date.now();
        const handle = env.engine.animate(nodeId, {
          kind: 'timing',
          durationMs: 120,
          curve: 'linear',
          from: { translateX: 0 },
          to: { translateX: 60 },
        });
        handle.setPlaybackRate(0.5);
        env.kernel.flush();
        const outcome = await handle.finished;
        const elapsed = Date.now() - t0;
        assertTrue('outcome', outcome === 'finished', outcome);
        assertTrue('slowerThanBase', elapsed >= 180, `elapsed=${elapsed}ms`);
        assertNear('endTx', Number(view.getTranslationX()), 60 * env.density, 1.5);
        return `120ms @ 0.5x took ${elapsed}ms`;
      } finally {
        destroySandboxNode(env, nodeId, view);
      }
    },
  },

  /* =========================================================================
   * Suite 4: Physics Springs & Interruption — 6 tests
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
        for (let i = 0; i < 9; i++) {
          await delayMs(26);
          maxTx = Math.max(maxTx, Number(view.getTranslationX()));
        }
        const outcome = await handle.finished;
        assertTrue('outcome', outcome === 'finished', outcome);
        assertTrue('overshoot', maxTx > 52 * env.density, `peak=${maxTx.toFixed(1)}`);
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
        for (let i = 0; i < 7; i++) {
          await delayMs(24);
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
    name: 'fling spring with high initialVelocity',
    async run(env) {
      const { nodeId, view } = createSandboxNode(env);
      try {
        const handle = env.engine.animate(nodeId, {
          kind: 'spring',
          stiffness: 240,
          damping: 22,
          mass: 1,
          initialVelocity: 800,
          from: { translateX: 0 },
          to: { translateX: 40 },
        });
        env.kernel.flush();
        let peakTx = 0;
        for (let i = 0; i < 8; i++) {
          await delayMs(22);
          peakTx = Math.max(peakTx, Number(view.getTranslationX()));
        }
        const outcome = await handle.finished;
        assertTrue('outcome', outcome === 'finished', outcome);
        assertTrue('flingOvershoot', peakTx > 45 * env.density, `peak=${peakTx.toFixed(1)}`);
        assertNear('settled', Number(view.getTranslationX()), 40 * env.density, 2.0);
        return `v0=800 peak=${peakTx.toFixed(1)}px -> settled 40dp`;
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
        await delayMs(60);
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
    name: '5x rapid spring retarget storm',
    async run(env) {
      const { nodeId, view } = createSandboxNode(env);
      try {
        const targets = [100, 10, 140, 20, 75];
        const handles = [];
        for (const t of targets) {
          handles.push(
            env.engine.animate(nodeId, {
              kind: 'spring',
              stiffness: 260,
              damping: 24,
              to: { translateX: t },
            }),
          );
          env.kernel.flush();
          await delayMs(35);
        }
        const outcomes = await Promise.all(handles.map((h) => h.finished));
        for (let i = 0; i < targets.length - 1; i++) {
          assertTrue(`h${i}.cancelled`, outcomes[i] === 'cancelled', outcomes[i]);
        }
        assertTrue('last.finished', outcomes[targets.length - 1] === 'finished');
        assertNear('final.tx', Number(view.getTranslationX()), 75 * env.density, 2.0);
        return '4 cancelled cleanly, 5th settled @75dp';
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
   * Suite 5: Timelines (parallel, sequence, stagger, cancel) — 4 tests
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
          { nodeId: a.nodeId, spec: { kind: 'timing', durationMs: 110, from: { translateX: 0 }, to: { translateX: 30 } } },
          { nodeId: b.nodeId, spec: { kind: 'timing', durationMs: 130, from: { scaleX: 1 }, to: { scaleX: 1.4 } } },
          { nodeId: c.nodeId, spec: { kind: 'timing', durationMs: 95, from: { rotate: 0 }, to: { rotate: 45 } } },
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
          { nodeId, spec: { kind: 'timing', durationMs: 70, from: { translateX: 0 }, to: { translateX: 30 } } },
          { nodeId, spec: { kind: 'timing', durationMs: 70, from: { translateX: 30 }, to: { translateX: 60 } } },
          { nodeId, spec: { kind: 'timing', durationMs: 70, from: { translateX: 60 }, to: { translateX: 90 } } },
        ]);
        env.kernel.flush();
        const pollFlush = async () => {
          for (let i = 0; i < 8; i++) {
            await delayMs(40);
            env.kernel.flush();
          }
        };
        const [outcomes] = await Promise.all([tl.finished, pollFlush()]);
        const elapsed = Date.now() - t0;
        assertTrue('outcome', outcomes.length === 3 && outcomes.every((o) => o === 'finished'), outcomes.join(','));
        assertTrue('elapsed', elapsed >= 150, `elapsed=${elapsed}ms`);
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
            spec: { kind: 'timing' as const, durationMs: 100, from: { translateY: 0 }, to: { translateY: -20 } },
          })),
        );
        env.kernel.flush();
        await delayMs(60);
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
  {
    suite: 'Timelines',
    name: 'TimelineHost mid-flight cancel()',
    async run(env) {
      const nodes = Array.from({ length: 4 }, () => createSandboxNode(env, 24, 24));
      try {
        const tl = env.engine.parallel(
          nodes.map((n) => ({
            nodeId: n.nodeId,
            spec: { kind: 'timing' as const, durationMs: 500, from: { translateX: 0 }, to: { translateX: 120 } },
          })),
        );
        env.kernel.flush();
        await delayMs(50);
        tl.cancel({ commit: false });
        env.kernel.flush();
        const outcomes = await tl.finished;
        assertTrue('allCancelled', outcomes.every((o) => o === 'cancelled'), outcomes.join(','));
        for (const n of nodes) {
          assertNear('reverted.tx', Number(n.view.getTranslationX()), 0, 1.5);
        }
        return '4 parallel tracks cancelled & reverted';
      } finally {
        for (const n of nodes) destroySandboxNode(env, n.nodeId, n.view);
      }
    },
  },
];
