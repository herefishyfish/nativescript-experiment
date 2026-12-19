/**
 * Live Android E2E verification of the zero-opcode Dynamic Wire Registry pipeline:
 *   1-call boot handshake (`NsAndroidRuntime.getWireRegistryJson()` -> `syncWireRegistry()`)
 *   -> `defineNativeWidget('standard/Badge', ...)` (ZERO hardcoded opcode/prop numbers)
 *   -> 16-byte SAB ring (`CREATE_DYNAMIC` + `WidgetOpcode.DYNAMIC` + `APPEND_CHILD`)
 *   -> 1 N-API `ns_kernel_flush` + 1 JNI `executeBatch`
 *   -> live Android `TextView` pill rendered & measured inside a container.
 */
import {
  LayoutBackendId,
  WidgetOpcode,
  createKernel,
  defineNativeWidget,
  syncWireRegistry,
  type NativeKernelAddon,
} from '@ns-experiment/kernel';

declare const android: any;
declare const java: any;
declare const org: any;

const TAG = 'NS_DYNAMIC_WIRE_VERIFY';
const EXPECTED_TEXT = 'Dynamic SPI (3)';

const StandardBadge = defineNativeWidget('standard/Badge', {
  props: {
    text: 'str',
    backgroundColor: 'color',
    textColor: 'color',
    cornerRadius: 'f32',
    count: 'i32',
    tapEnabled: 'i32',
  },
  events: ['tap'],
});

export interface DynamicWireVerifyRuntime {
  installNapiBindings(): boolean;
  getWireRegistryJson(): string;
  getNativeView(nodeId: number): any;
  setUiEventListener(listener: unknown): void;
  getDensity(): number;
  afterNextFrame(done: unknown): void;
}

export function runDynamicWireVerify(
  runtime: DynamicWireVerifyRuntime,
  hostViewGroup: any,
): void {
  const log = (msg: string) => android.util.Log.i(TAG, msg);
  const failures: string[] = [];
  const check = (name: string, cond: boolean, detail?: string) => {
    if (!cond) {
      failures.push(detail ? `${name}: ${detail}` : name);
    }
  };

  try {
    // 1. Activate native N-API v8 SAB kernel bridge (1 N-API + 1 JNI executeBatch)
    const napiInstalled = Boolean(runtime.installNapiBindings());
    const nativeAddon = (
      globalThis as unknown as { __nsExperimentNativeKernel?: NativeKernelAddon }
    ).__nsExperimentNativeKernel;
    check('napi.installed', napiInstalled, `installNapiBindings=${napiInstalled}`);
    check('napi.globalAddon', nativeAddon != null, 'globalThis.__nsExperimentNativeKernel missing');

    // 2. 1-call boot handshake from Kotlin NsAndroidRuntime.getWireRegistryJson()
    const rawJson = String(runtime.getWireRegistryJson() ?? '');
    check('handshake.nonEmpty', rawJson.length > 0, 'getWireRegistryJson() returned empty string');
    const handshake = syncWireRegistry(rawJson);
    const resolved = StandardBadge.resolve();

    check('badge.widgetTypeId', resolved.widgetTypeId >= 1, `id=${resolved.widgetTypeId}`);
    check('badge.backendId', resolved.backendId >= 1, `backendId=${resolved.backendId}`);
    const propNames = [
      'text',
      'backgroundColor',
      'textColor',
      'cornerRadius',
      'count',
      'tapEnabled',
    ] as const;
    for (const propName of propNames) {
      const pid = resolved.propIds[propName];
      check(`badge.prop.${propName}`, Number.isInteger(pid) && pid >= 1, `pid=${String(pid)}`);
    }
    const uniquePropIds = new Set(propNames.map((p) => resolved.propIds[p]));
    check('badge.propIdsUnique', uniquePropIds.size === propNames.length, `unique=${uniquePropIds.size}`);

    if (!nativeAddon) {
      log(`FAIL ${JSON.stringify({ failures })}`);
      return;
    }

    // 3. Encode container + standard/Badge + all 6 dynamic props + attach into ONE SAB batch.
    // Use a disjoint nodeId range so we never collide with the compat root tree's active node IDs.
    const kernel = createKernel({
      nativeAddon,
      useNativeUiBackend: false,
      initialNodeId: 10000,
    });
    check('kernel.backendIsNapi', kernel.backend.kind === 'napi', `kind=${kernel.backend.kind}`);

    const containerId = kernel.createNode(WidgetOpcode.VIEW, LayoutBackendId.STANDARD);
    const badgeId = kernel.allocateNodeId();
    const createdBadgeId = StandardBadge.create(kernel, badgeId);
    check('badge.createReturnedId', createdBadgeId === badgeId, `got=${createdBadgeId} expected=${badgeId}`);

    StandardBadge.set(kernel, badgeId, 'text', EXPECTED_TEXT);
    StandardBadge.set(kernel, badgeId, 'backgroundColor', '#10b981');
    StandardBadge.set(kernel, badgeId, 'textColor', '#ffffff');
    StandardBadge.set(kernel, badgeId, 'cornerRadius', 12);
    StandardBadge.set(kernel, badgeId, 'count', 3);
    StandardBadge.set(kernel, badgeId, 'tapEnabled', 1);
    kernel.appendChild(containerId, badgeId);

    // 4. Flush entire SAB ring in 1 N-API ns_kernel_flush + 1 JNI executeBatch
    const flushedCount = kernel.flush();
    check('kernel.flushedCount', flushedCount >= 9, `flushed=${flushedCount}`);

    // 5. Inspect live Android native views produced by NsDynamicWidgetBackend + NsStandardWidgetPlugin
    const containerView = runtime.getNativeView(Number(containerId));
    const badgeView = runtime.getNativeView(Number(badgeId));
    check('views.containerExists', containerView != null, 'containerView is null');
    check('views.badgeExists', badgeView != null, 'badgeView is null');

    let badgeClassName = '';
    let actualText = '';
    let tapEventReceived = '';
    let tapEventNodeId = 0;

    if (badgeView != null) {
      badgeClassName = String(badgeView.getClass().getName());
      check(
        'badge.isTextView',
        badgeView instanceof android.widget.TextView,
        `class=${badgeClassName}`,
      );
      actualText = String(badgeView.getText());
      check('badge.text', actualText === EXPECTED_TEXT, `got=${JSON.stringify(actualText)}`);
      check('badge.parentAttached', badgeView.getParent() === containerView, 'badge parent != containerView');
      check('badge.clickable', Boolean(badgeView.isClickable()), 'isClickable=false');
      const actualTextColor = Number(badgeView.getCurrentTextColor());
      check(
        'badge.textColor',
        actualTextColor === (0xffffffff | 0),
        `color=0x${(actualTextColor >>> 0).toString(16)}`,
      );
      check(
        'badge.pillBackground',
        badgeView.getBackground() instanceof android.graphics.drawable.GradientDrawable,
        `bg=${String(badgeView.getBackground()?.getClass?.()?.getName?.())}`,
      );

      // Verify tapEnabled=1 emits "tap" via NsUiEventListener
      runtime.setUiEventListener(
        new org.nativescript.experiment.NsUiEventListener({
          onNodeEvent(nodeId: number, eventName: string) {
            tapEventNodeId = Number(nodeId);
            tapEventReceived = String(eventName);
          },
          onNodeValueEvent() {
            // unused
          },
        }),
      );
      badgeView.performClick();
      check(
        'badge.tapEvent',
        tapEventNodeId === Number(badgeId) && tapEventReceived === 'tap',
        `nodeId=${tapEventNodeId} event=${tapEventReceived}`,
      );
    }

    // 6. Attach SAB container into the live visible Android hierarchy & measure on next frame
    if (containerView != null && hostViewGroup != null) {
      const d = runtime.getDensity() || 1;
      const lp = new org.nativescript.experiment.NsLegacyLayoutParams(
        android.view.ViewGroup.LayoutParams.WRAP_CONTENT,
        android.view.ViewGroup.LayoutParams.WRAP_CONTENT,
      );
      lp.topMargin = Math.round(6 * d);
      containerView.setLayoutParams(lp);
      hostViewGroup.addView(containerView);
      containerView.requestLayout();
      hostViewGroup.requestLayout();
    }

    runtime.afterNextFrame(
      new java.lang.Runnable({
        run() {
          const width = badgeView != null ? Number(badgeView.getWidth()) : 0;
          const height = badgeView != null ? Number(badgeView.getHeight()) : 0;
          const measuredW = badgeView != null ? Number(badgeView.getMeasuredWidth()) : 0;
          const measuredH = badgeView != null ? Number(badgeView.getMeasuredHeight()) : 0;
          const shown = badgeView != null ? Boolean(badgeView.isShown()) : false;

          check('badge.widthPositive', width > 0, `w=${width} measuredW=${measuredW}`);
          check('badge.heightPositive', height > 0, `h=${height} measuredH=${measuredH}`);
          check('badge.shown', shown, `shown=${shown}`);

          const report = {
            widget: 'standard/Badge',
            id: resolved.widgetTypeId,
            backendId: resolved.backendId,
            backends: handshake.backends,
            props: resolved.propIds,
            flushed: flushedCount,
            className: badgeClassName,
            text: actualText,
            size: { w: width, h: height, measuredW, measuredH, shown },
            tapEvent: { nodeId: tapEventNodeId, event: tapEventReceived },
            failures,
          };

          log(`DETAIL ${JSON.stringify(report)}`);
          if (failures.length === 0) {
            log(
              `PASS widget=standard/Badge id=${resolved.widgetTypeId} backendId=${resolved.backendId} flushed=${flushedCount} text=${JSON.stringify(actualText)} size=${width}x${height} props=${JSON.stringify(resolved.propIds)}`,
            );
          } else {
            log(`FAIL widget=standard/Badge failures=${JSON.stringify(failures)}`);
          }
        },
      }),
    );
  } catch (err) {
    const message = err instanceof Error ? `${err.message}\n${err.stack ?? ''}` : String(err);
    log(`FAIL exception=${message}`);
  }
}
