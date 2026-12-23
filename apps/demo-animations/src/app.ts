/**
 * `@ns-experiment/demo-animations` — Interactive Animation Showcase & 30-Test Live Android Harness.
 */
import {
  createAndroidNativeViewBridge,
  getActiveStandardSabSession,
  installNativeViewBridge,
  mountAndroidStandardRoot,
} from '@ns-experiment/compat';
import { createKernel, type NativeKernelAddon } from '@ns-experiment/kernel';
import { AnimationEngine } from '@ns-experiment/widget-animations';
import type { AndroidAnimRuntime } from './android-helpers.js';
import { buildAnimationPlayground } from './playground.js';
import { ANIM_DEMO_TAG, runFullAnimationTestSuite } from './test-suite.js';

declare const android: any;
declare const com: any;
declare const java: any;
declare const org: any;

function bootstrap(): void {
  const runtime = org.nativescript.experiment.NsAndroidRuntime.getInstance(
    com.tns.NativeScriptApplication.getInstance(),
  ) as AndroidAnimRuntime;

  installNativeViewBridge(createAndroidNativeViewBridge(runtime));
  runtime.installNapiBindings();

  const nativeAddon = (
    globalThis as unknown as { __nsExperimentNativeKernel?: NativeKernelAddon }
  ).__nsExperimentNativeKernel;
  if (!nativeAddon) {
    android.util.Log.e(ANIM_DEMO_TAG, 'FAIL __nsExperimentNativeKernel missing');
    return;
  }

  // Dedicated N-API kernel for `@ns-experiment/widget-animations` tests & playback deck
  const kernel = createKernel({
    nativeAddon,
    useNativeUiBackend: true,
    initialNodeId: 70000,
  });
  const engine = new AnimationEngine(kernel, { mode: 'native' });

  let nativeEventCount = 0;
  let suiteRunning = false;

  const triggerSuite = (handles: ReturnType<typeof buildAnimationPlayground>) => {
    if (suiteRunning) return;
    suiteRunning = true;
    handles.onSuiteStart();
    void runFullAnimationTestSuite(
      {
        runtime,
        density: Number(runtime.getDensity()),
        kernel,
        engine,
        nativeSandbox: handles.nativeSandboxHost.nativeViewProtected,
        compatSandbox: handles.compatSandbox,
        getNativeEventCount: () => nativeEventCount,
      },
      (res, done, total) => handles.onTestResult(res, done, total),
    ).then(({ passed, failed, totalMs }) => {
      handles.onSuiteComplete(passed, failed, totalMs);
      suiteRunning = false;
    });
  };

  const deckSink = {
    setWidgetProp() {
      // unused in native mode
    },
    setHostOpacity(nodeId: number, opacity: number) {
      getActiveStandardSabSession()?.setHostOpacity(nodeId, opacity);
    },
    setHostBgColor(nodeId: number, rgba: number) {
      getActiveStandardSabSession()?.setHostBgColor(nodeId, rgba);
    },
    setHostTransform(nodeId: number, propId: number, value: number, unit = 0) {
      getActiveStandardSabSession()?.setHostTransform(nodeId, propId, value, unit);
    },
    submitHostAnimation(nodeId: number, kind: number, programBytes: Uint8Array) {
      getActiveStandardSabSession()?.submitHostAnimation(nodeId, kind, programBytes);
    },
    controlHostAnimation(nodeId: number, action: number, animId: number, arg1 = 0) {
      getActiveStandardSabSession()?.controlHostAnimation(nodeId, action, animId, arg1);
    },
  };
  const deckEngine = new AnimationEngine(deckSink, { mode: 'native' });

  let handles!: ReturnType<typeof buildAnimationPlayground>;
  handles = buildAnimationPlayground(
    deckEngine,
    () => {
      getActiveStandardSabSession()?.flush();
    },
    () => triggerSuite(handles),
  );
  mountAndroidStandardRoot(handles.root, runtime);

  const session = getActiveStandardSabSession();
  const listenerImpl = {
    onNodeEvent(nodeId: number, eventName: string) {
      session?.dispatchUiEvent(Number(nodeId), String(eventName));
    },
    onNodeValueEvent(nodeId: number, eventName: string, value: string) {
      const nid = Number(nodeId);
      const ev = String(eventName);
      const val = String(value);
      if (ev.startsWith('anim:')) {
        nativeEventCount++;
        const animId = Number(val);
        if (Number.isInteger(animId) && animId > 0) {
          if (ev === 'anim:start') {
            engine.handleNativeEvent(animId, 'start');
            deckEngine.handleNativeEvent(animId, 'start');
          } else if (ev === 'anim:finish') {
            engine.handleNativeEvent(animId, 'finish');
            deckEngine.handleNativeEvent(animId, 'finish');
          } else if (ev === 'anim:cancel') {
            engine.handleNativeEvent(animId, 'cancel');
            deckEngine.handleNativeEvent(animId, 'cancel');
          }
        }
      }
      session?.dispatchUiEvent(nid, ev, val);
    },
  };
  const ListenerCtor = org?.nativescript?.experiment?.NsUiEventListener;
  runtime.setUiEventListener(
    typeof ListenerCtor === 'function' ? new ListenerCtor(listenerImpl) : listenerImpl,
  );

  // Start the 30-test live Choreographer suite after the first frame is laid out
  runtime.afterNextFrame(
    new java.lang.Runnable({
      run() {
        triggerSuite(handles);
      },
    }),
  );
}

bootstrap();
