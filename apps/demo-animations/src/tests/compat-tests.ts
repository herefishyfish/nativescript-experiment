/**
 * Suite 6 (8 live Android Choreographer tests):
 * Compat `View.animate()`, `Animation`, CSS `@keyframes`, CSS `transition`,
 * and `runPageTransition()` navigation transitions.
 */
import {
  Animation,
  CssScope,
  FadeTransition,
  KeyframeAnimation,
  Label,
  SlideTransition,
  getActiveStandardSabSession,
  runPageTransition,
} from '@ns-experiment/compat';
import {
  assertNear,
  assertTrue,
  delayMs,
  readViewBgArgb,
} from '../android-helpers.js';
import type { TestDef } from './types.js';

export const COMPAT_TESTS: readonly TestDef[] = [
  {
    suite: 'Compat',
    name: 'View.animate() multi-prop + RGBA sync',
    async run(env) {
      const session = getActiveStandardSabSession();
      const lbl = new Label();
      lbl.text = 'C1';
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
          duration: 120,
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
    name: 'View.animate() 3D rotateX/Y + delay',
    async run(env) {
      const session = getActiveStandardSabSession();
      const lbl = new Label();
      lbl.text = 'C2';
      lbl.height = 24;
      env.compatSandbox.addChild(lbl);
      session?.flush();
      try {
        const nativeView = lbl.nativeViewProtected as any;
        const t0 = Date.now();
        await lbl.animate({
          rotate: { x: 25, y: 180, z: 15 },
          delay: 60,
          duration: 110,
          curve: 'easeOut',
        });
        const elapsed = Date.now() - t0;
        assertTrue('delayed', elapsed >= 140, `elapsed=${elapsed}ms`);
        assertNear('rotX', Number(nativeView.getRotationX()), 25, 0.5);
        assertNear('rotY', Number(nativeView.getRotationY()), 180, 0.5);
        assertNear('rotZ', Number(nativeView.getRotation()), 15, 0.5);
        return `3D (25,180,15)deg in ${elapsed}ms`;
      } finally {
        env.compatSandbox.removeChild(lbl);
        session?.flush();
      }
    },
  },
  {
    suite: 'Compat',
    name: 'View.animate() mid-flight interruption',
    async run(env) {
      const session = getActiveStandardSabSession();
      const lbl = new Label();
      lbl.text = 'C3';
      lbl.height = 24;
      env.compatSandbox.addChild(lbl);
      session?.flush();
      try {
        const nativeView = lbl.nativeViewProtected as any;
        const p1 = lbl.animate({ translate: { x: 140, y: 0 }, duration: 400, curve: 'linear' });
        await delayMs(70);
        const p2 = lbl.animate({ translate: { x: 30, y: 0 }, duration: 110, curve: 'easeOut' });
        await Promise.all([p1.catch(() => {}), p2]);
        assertNear('interrupted.tx', Number(nativeView.getTranslationX()), 30 * env.density, 2.0);
        return `superseded -> settled @${Number(nativeView.getTranslationX()).toFixed(1)}px`;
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
      lbl.text = 'C4';
      lbl.height = 24;
      env.compatSandbox.addChild(lbl);
      session?.flush();
      try {
        const nativeView = lbl.nativeViewProtected as any;
        const seq = new Animation(
          [
            { target: lbl, translate: { x: 25, y: 0 }, duration: 80 },
            { target: lbl, translate: { x: 55, y: 0 }, duration: 80 },
          ],
          true,
        );
        await seq.play();
        assertNear('seq.tx', Number(nativeView.getTranslationX()), 55 * env.density, 1.5);

        const cancelable = lbl.animate({ translate: { x: 140, y: 0 }, duration: 400 });
        await delayMs(45);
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
    name: 'CSS @keyframes multi-stop transform + color',
    async run(env) {
      const session = getActiveStandardSabSession();
      const lbl = new Label();
      lbl.text = 'C5';
      lbl.height = 24;
      env.compatSandbox.addChild(lbl);
      session?.flush();
      try {
        const scope = new CssScope(`
          @keyframes popSlide {
            0% { opacity: 1; transform: translateX(0) scale(1); background-color: #2563eb; }
            50% { opacity: 0.7; transform: translateX(24) scale(1.25); background-color: #a855f7; }
            100% { opacity: 0.4; transform: translateX(52) scale(1.1); background-color: #10b981; }
          }
          .kf { animation: popSlide 130ms ease-out forwards; }
        `);
        const info = scope.getKeyframeAnimationWithName('popSlide')!;
        assertTrue('kf.info', info != null);
        info.duration = 130;
        info.isForwards = true;
        const kfAnim = KeyframeAnimation.keyframeAnimationFromInfo(info)!;
        await kfAnim.play(lbl);
        const nativeView = lbl.nativeViewProtected as any;
        assertNear('kf.alpha', Number(nativeView.getAlpha()), 0.4, 0.04);
        assertNear('kf.tx', Number(nativeView.getTranslationX()), 52 * env.density, 2.0);
        assertNear('kf.sx', Number(nativeView.getScaleX()), 1.1, 0.04);
        const bg = readViewBgArgb(nativeView);
        assertTrue('kf.emerald', bg === 0xff10b981, `got=0x${bg.toString(16)}`);
        return `alpha=0.40 tx=52dp sx=1.10 bg=0x${bg.toString(16)}`;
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
      lbl.text = 'C6';
      lbl.height = 24;
      env.compatSandbox.addChild(lbl);
      const scope = new CssScope(`
        .pill { opacity: 1; background-color: #2563eb; transition: opacity 110ms ease-out, background-color 110ms ease-out; }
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
        await delayMs(185);
        assertNear('pressed.alpha', Number(nativeView.getAlpha()), 0.3, 0.04);
        const bg = readViewBgArgb(nativeView);
        assertTrue('pressed.pink', bg === 0xffec4899, `got=0x${bg.toString(16)}`);

        lbl._removeVisualState('pressed');
        scope.apply(lbl);
        session?.flush();
        await delayMs(185);
        assertNear('normal.alpha', Number(nativeView.getAlpha()), 1.0, 0.04);
        return 'pressed->0.30/pink, release->1.00';
      } finally {
        env.compatSandbox.removeChild(lbl);
        session?.flush();
      }
    },
  },
  {
    suite: 'Compat',
    name: 'CSS transition rapid toggle retargeting',
    async run(env) {
      const session = getActiveStandardSabSession();
      const lbl = new Label();
      lbl.text = 'C7';
      lbl.height = 24;
      env.compatSandbox.addChild(lbl);
      const scope = new CssScope(`
        .chip { transform: translateX(0); opacity: 1; transition: transform 180ms ease-out, opacity 180ms ease-out; }
        .chip.active { transform: translateX(80); opacity: 0.35; }
      `);
      lbl.className = 'chip';
      scope.apply(lbl);
      session?.flush();
      try {
        const nativeView = lbl.nativeViewProtected as any;
        lbl.className = 'chip active';
        scope.apply(lbl);
        session?.flush();
        await delayMs(65);
        // Flip back mid-transition!
        lbl.className = 'chip';
        scope.apply(lbl);
        session?.flush();
        await delayMs(240);
        assertNear('retargeted.tx', Number(nativeView.getTranslationX()), 0, 2.0);
        assertNear('retargeted.alpha', Number(nativeView.getAlpha()), 1.0, 0.04);
        return 'mid-transition toggle reversed cleanly to 0';
      } finally {
        env.compatSandbox.removeChild(lbl);
        session?.flush();
      }
    },
  },
  {
    suite: 'Compat',
    name: 'runPageTransition() Slide + Fade live',
    async run(env) {
      const session = getActiveStandardSabSession();
      const fromPage = new Label();
      const toPage = new Label();
      fromPage.height = 24;
      toPage.height = 24;
      env.compatSandbox.addChild(fromPage);
      env.compatSandbox.addChild(toPage);
      session?.flush();
      try {
        const slidePromise = runPageTransition(
          fromPage,
          toPage,
          new SlideTransition('left', 110, 'easeOut'),
          false,
          { viewportWidth: 360, viewportHeight: 640 },
        );
        session?.flush();
        await slidePromise;
        assertNear('slide.toTx', Number(toPage.translateX), 0, 1.0);

        const fadePromise = runPageTransition(
          toPage,
          fromPage,
          new FadeTransition(100, 'easeInOut'),
          true,
        );
        session?.flush();
        await fadePromise;
        assertNear('fade.fromAlpha', Number(fromPage.opacity), 1, 0.03);
        return 'SlideTransition + FadeTransition settled';
      } finally {
        env.compatSandbox.removeChild(fromPage);
        env.compatSandbox.removeChild(toPage);
        session?.flush();
      }
    },
  },
];
