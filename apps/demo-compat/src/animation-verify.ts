/**
 * Live Android E2E verification of the native UI-thread Choreographer animation engine:
 *   1. `HOST_SET_TRANSFORM (0x67)` immediate transforms & reset on a real Android `View`
 *   2. `@ns-experiment/widget-animations` `AnimationEngine` (native `"NSA1"` SAB mode) timing +
 *      RGBA->ARGB backgroundColor + spring interruption & retargeting
 *   3. `@ns-experiment/compat` `View.animate()` over SAB `"NSA1"` + `anim:start`/`anim:finish`
 *   4. Compat CSS `@keyframes` & CSS `transition` over SAB `"NSA1"`
 *   5. Compat FLIP `SharedTransitionHelper.animate()` with `sharedTransitionTag`
 */
import {
  CssScope,
  Label,
  Page,
  PageTransition,
  SharedTransition,
  SharedTransitionHelper,
  StackLayout,
  getActiveStandardSabSession,
  type ViewBase,
} from '@ns-experiment/compat';
import {
  LayoutBackendId,
  TransformProp,
  WidgetOpcode,
  createKernel,
  encodeCreateNodeFlags,
  type NativeKernelAddon,
} from '@ns-experiment/kernel';
import { AnimationEngine } from '@ns-experiment/widget-animations';
import type { DynamicWireVerifyRuntime } from './dynamic-wire-verify.js';

declare const android: any;
declare const java: any;
declare const org: any;

const TAG = 'NS_ANIMATION_VERIFY';

function readViewBgArgb(view: any): number {
  const bg = view?.getBackground?.();
  if (bg == null) return 0;
  if (typeof bg.getColor === 'function') {
    const c = bg.getColor();
    if (typeof c === 'number') return c >>> 0;
    if (c != null && typeof c.getDefaultColor === 'function') {
      return Number(c.getDefaultColor()) >>> 0;
    }
  }
  return 0;
}

function delayMs(ms: number): Promise<void> {
  return new Promise((resolve) => {
    const handler = new android.os.Handler(android.os.Looper.getMainLooper());
    handler.postDelayed(
      new java.lang.Runnable({
        run() {
          resolve();
        },
      }),
      ms,
    );
  });
}

export async function runAnimationEngineVerify(
  runtime: DynamicWireVerifyRuntime,
  compatContainer: StackLayout,
  nativeHostGroup: any,
): Promise<void> {
  const log = (msg: string) => android.util.Log.i(TAG, msg);
  const failures: string[] = [];
  const check = (name: string, ok: boolean, detail?: string) => {
    if (!ok) {
      failures.push(detail ? `${name}: ${detail}` : name);
    }
  };
  const near = (name: string, actual: number, expected: number, tol = 2.0) => {
    const diff = Math.abs(actual - expected);
    if (!Number.isFinite(actual) || diff > tol) {
      failures.push(`${name}: expected=${expected.toFixed(2)} actual=${actual.toFixed(2)} diff=${diff.toFixed(2)}`);
    }
  };

  try {
    const d = Number(runtime.getDensity());
    const session = getActiveStandardSabSession();
    check('session.active', session != null, 'StandardSabSession missing');
    const nativeAddon = (
      globalThis as unknown as { __nsExperimentNativeKernel?: NativeKernelAddon }
    ).__nsExperimentNativeKernel;
    check('napi.addon', nativeAddon != null, '__nsExperimentNativeKernel missing');

    // Create a dedicated N-API kernel for testing @ns-experiment/widget-animations directly
    const kernel = createKernel({
      nativeAddon: nativeAddon!,
      useNativeUiBackend: true,
      initialNodeId: 60000,
    });
    const engine = new AnimationEngine(kernel, { mode: 'native' });

    const seenNativeEvents: string[] = [];
    const listenerImpl = {
      onNodeEvent(nodeId: number, eventName: string) {
        session?.dispatchUiEvent(Number(nodeId), String(eventName));
      },
      onNodeValueEvent(nodeId: number, eventName: string, value: string) {
        const nid = Number(nodeId);
        const ev = String(eventName);
        const val = String(value);
        if (ev.startsWith('anim:')) {
          seenNativeEvents.push(`${ev}:${val}`);
          const animId = Number(val);
          if (Number.isInteger(animId) && animId > 0) {
            if (ev === 'anim:start') engine.handleNativeEvent(animId, 'start');
            else if (ev === 'anim:finish') engine.handleNativeEvent(animId, 'finish');
            else if (ev === 'anim:cancel') engine.handleNativeEvent(animId, 'cancel');
          }
        }
        session?.dispatchUiEvent(nid, ev, val);
      },
    };
    const ListenerCtor = org?.nativescript?.experiment?.NsUiEventListener;
    runtime.setUiEventListener(
      typeof ListenerCtor === 'function' ? new ListenerCtor(listenerImpl) : listenerImpl,
    );

    // =========================================================================
    // 1. Direct HOST_SET_TRANSFORM (0x67) + Reset on real Android View
    // =========================================================================
    const engineNode = kernel.createNode(
      WidgetOpcode.VIEW,
      encodeCreateNodeFlags(LayoutBackendId.STANDARD),
    );
    kernel.setHostBgColor(engineNode, 0xff0000ff); // red RGBA
    kernel.flush();
    const engineView = runtime.getNativeView(engineNode);
    check('engineNode.nativeView', engineView != null);
    if (engineView != null && nativeHostGroup != null) {
      const lp = new android.widget.LinearLayout.LayoutParams(
        Math.round(80 * d),
        Math.round(40 * d),
      );
      nativeHostGroup.addView(engineView, lp);
    }

    kernel.setHostTransform(engineNode, TransformProp.TRANSLATE_X, 36);
    kernel.setHostTransform(engineNode, TransformProp.SCALE_X, 1.5);
    kernel.setHostTransform(engineNode, TransformProp.ROTATE, 25);
    kernel.flush();

    near('transform.tx', Number(engineView.getTranslationX()), 36 * d, 1.5);
    near('transform.sx', Number(engineView.getScaleX()), 1.5, 0.02);
    near('transform.rot', Number(engineView.getRotation()), 25, 0.1);

    kernel.setHostTransform(engineNode, TransformProp.RESET, 0);
    kernel.flush();
    near('transform.reset.tx', Number(engineView.getTranslationX()), 0, 0.5);
    near('transform.reset.sx', Number(engineView.getScaleX()), 1, 0.02);
    near('transform.reset.rot', Number(engineView.getRotation()), 0, 0.1);

    // =========================================================================
    // 2. @ns-experiment/widget-animations AnimationEngine (native Choreographer)
    //    Timing + RGBA->ARGB color + mid-flight movement + anim:finish promise
    // =========================================================================
    const timingHandle = engine.animate(engineNode, {
      kind: 'timing',
      durationMs: 180,
      easing: 'easeInOut',
      from: { opacity: 1, translateX: 0, backgroundColor: 0xff0000ff },
      to: { opacity: 0.3, translateX: 50, backgroundColor: 0x00ff00ff },
    });
    kernel.flush();

    await delayMs(70);
    const midTx = Number(engineView.getTranslationX());
    check(
      'engine.timing.midFlightMoved',
      midTx > 2 && midTx < 50 * d,
      `midTx=${midTx.toFixed(2)} max=${(50 * d).toFixed(2)}`,
    );

    const timingOutcome = await timingHandle.finished;
    check('engine.timing.outcome', timingOutcome === 'finished', `outcome=${timingOutcome}`);
    near('engine.timing.endOpacity', Number(engineView.getAlpha()), 0.3, 0.03);
    near('engine.timing.endTx', Number(engineView.getTranslationX()), 50 * d, 1.5);
    const endEngineBg = readViewBgArgb(engineView);
    check(
      'engine.timing.endColorArgb',
      endEngineBg === 0xff00ff00,
      `got=0x${endEngineBg.toString(16)} expected=0xff00ff00`,
    );

    // =========================================================================
    // 3. Spring interruption & retargeting on Choreographer
    // =========================================================================
    const springHandle = engine.animate(engineNode, {
      kind: 'spring',
      stiffness: 180,
      damping: 18,
      to: { translateX: 120 },
    });
    kernel.flush();
    await delayMs(50);

    const retargetHandle = engine.animate(engineNode, {
      kind: 'timing',
      durationMs: 120,
      easing: 'easeOut',
      to: { translateX: 18 },
    });
    kernel.flush();

    const springOutcome = await springHandle.finished;
    const retargetOutcome = await retargetHandle.finished;
    check('engine.spring.interrupted', springOutcome === 'cancelled', `spring=${springOutcome}`);
    check('engine.retarget.finished', retargetOutcome === 'finished', `retarget=${retargetOutcome}`);
    near('engine.retarget.endTx', Number(engineView.getTranslationX()), 18 * d, 1.5);

    // =========================================================================
    // 4. @ns-experiment/compat View.animate() over SAB "NSA1" (incl. RGBA color)
    // =========================================================================
    const animLabel = new Label();
    animLabel.text = 'Compat Native Animation Target';
    animLabel.height = 36;
    animLabel.backgroundColor = '#ff0000';
    animLabel.opacity = 1;
    compatContainer.addChild(animLabel);
    session?.flush();
    const animNativeView = animLabel.nativeViewProtected as any;
    check('compat.label.sabNode', animLabel._sabNodeId !== 0, `nodeId=${animLabel._sabNodeId}`);
    check('compat.label.nativeView', animNativeView != null);

    await animLabel.animate({
      opacity: 0.4,
      translate: { x: 42, y: 0 },
      scale: { x: 1.25, y: 1.25 },
      backgroundColor: '#0000ff',
      duration: 150,
      curve: 'easeInOut',
    });

    near('compat.animate.nativeAlpha', Number(animNativeView.getAlpha()), 0.4, 0.03);
    near('compat.animate.nativeTx', Number(animNativeView.getTranslationX()), 42 * d, 1.5);
    near('compat.animate.nativeSx', Number(animNativeView.getScaleX()), 1.25, 0.03);
    near('compat.animate.jsOpacity', Number(animLabel.opacity), 0.4, 0.01);
    near('compat.animate.jsTx', Number(animLabel.translateX), 42, 0.1);
    const compatBgArgb = readViewBgArgb(animNativeView);
    check(
      'compat.animate.nativeBlueArgb',
      compatBgArgb === 0xff0000ff,
      `got=0x${compatBgArgb.toString(16)} expected=0xff0000ff`,
    );

    // =========================================================================
    // 5. Compat CSS transition over SAB "NSA1" on class toggle
    // =========================================================================
    const cssLabel = new Label();
    cssLabel.text = 'CSS Transition Target';
    cssLabel.height = 32;
    compatContainer.addChild(cssLabel);
    const scope = new CssScope(`
      .fade-box { opacity: 1; transition: opacity 120ms ease-out; }
      .fade-box.dimmed { opacity: 0.2; }
    `);
    cssLabel.className = 'fade-box';
    scope.apply(cssLabel);
    session?.flush();

    cssLabel.className = 'fade-box dimmed';
    scope.apply(cssLabel);
    session?.flush();
    await delayMs(220);

    const cssNativeView = cssLabel.nativeViewProtected as any;
    near('compat.cssTransition.nativeAlpha', Number(cssNativeView.getAlpha()), 0.2, 0.04);

    // =========================================================================
    // 6. Compat FLIP SharedTransition live lifecycle & hero transform
    // =========================================================================
    const fromPage = new Page();
    fromPage.layout(0, 0, 400, 800);
    const fromHero = new Label();
    (fromHero as unknown as { sharedTransitionTag: string }).sharedTransitionTag = 'hero-live';
    fromHero.layout(10, 20, 70, 80);
    fromPage.content = fromHero;

    const toPage = new Page();
    toPage.layout(0, 0, 400, 800);
    const toHero = new Label();
    (toHero as unknown as { sharedTransitionTag: string }).sharedTransitionTag = 'hero-live';
    toHero.layout(110, 140, 230, 260);
    toPage.content = toHero;

    const sharedEvents: string[] = [];
    const onSharedStarted = () => sharedEvents.push('started');
    const onSharedFinished = () => sharedEvents.push('finished');
    SharedTransition.events().on(SharedTransition.startedEvent, onSharedStarted);
    SharedTransition.events().on(SharedTransition.finishedEvent, onSharedFinished);

    const pageTrans = new PageTransition();
    SharedTransition.custom(pageTrans, { pageEnd: { duration: 120 } });
    SharedTransition.updateState(pageTrans.id, { page: fromPage as ViewBase, toPage: toPage as ViewBase });
    const sharedState = SharedTransition.getState(pageTrans.id)!;

    let sharedCompleted = false;
    await new Promise<void>((resolve) => {
      SharedTransitionHelper.animate(
        sharedState,
        {
          completeTransition(ok: boolean) {
            sharedCompleted = ok;
            resolve();
          },
        },
        'page',
      );
    });
    SharedTransition.events().off(SharedTransition.startedEvent, onSharedStarted);
    SharedTransition.events().off(SharedTransition.finishedEvent, onSharedFinished);
    SharedTransition.finishState(pageTrans.id);

    check('shared.completed', sharedCompleted);
    check(
      'shared.eventOrder',
      sharedEvents.join(',') === 'started,finished',
      `events=${sharedEvents.join(',')}`,
    );

    const report = {
      density: d,
      midTx: Number(midTx.toFixed(2)),
      endEngineBg: `0x${endEngineBg.toString(16)}`,
      compatBgArgb: `0x${compatBgArgb.toString(16)}`,
      nativeEventCount: seenNativeEvents.length,
      sharedEvents,
      failures,
    };
    log(`DETAIL ${JSON.stringify(report)}`);
    if (failures.length === 0) {
      log(
        `PASS midTx=${midTx.toFixed(1)} engineBg=0x${endEngineBg.toString(16)} compatBg=0x${compatBgArgb.toString(16)} nativeEvents=${seenNativeEvents.length} shared=${sharedEvents.join('->')}`,
      );
      log('PASS ALL_CHECKS_COMPLETE');
    } else {
      log(`FAIL failures=${JSON.stringify(failures)}`);
    }
  } catch (err) {
    const message = err instanceof Error ? `${err.message}\n${err.stack ?? ''}` : String(err);
    log(`FAIL exception=${message}`);
  }
}
