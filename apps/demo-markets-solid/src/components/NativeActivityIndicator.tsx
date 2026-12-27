import { createEffect, onCleanup } from 'solid-js';
import {
  WidgetOpcode,
  appendChild,
  destroyNode,
  removeChild,
} from '@ns-experiment/kernel';
import { ActivityIndicatorController } from '@ns-experiment/core';
import {
  View,
  applyPropToKernel,
  useNsSolidHost,
  type NsSolidNode,
} from '@ns-experiment/solid';

export interface NativeActivityIndicatorProps {
  readonly busy: boolean;
  readonly color?: string | undefined;
  readonly size?: number | undefined;
  readonly testID?: string | undefined;
}

/**
 * Mounts a real native Android `ProgressBar` (`"ns/ActivityIndicator"`) via
 * `@ns-experiment/core`'s `ActivityIndicatorController` inside a sized Solid `<View>`.
 */
export function NativeActivityIndicator(props: NativeActivityIndicatorProps) {
  const host = useNsSolidHost();
  let containerNode: NsSolidNode | null = null;
  let ctrl: ActivityIndicatorController | null = null;

  const size = () => props.size ?? 20;

  createEffect(() => {
    const parent = containerNode;
    if (!host || !parent) return;

    const instance = new ActivityIndicatorController(host.kernel, {
      busy: props.busy,
      color: props.color,
    });
    ctrl = instance;

    applyPropToKernel(host.kernel, instance.nodeId, WidgetOpcode.DYNAMIC, 'style', {
      width: size(),
      height: size(),
    });
    appendChild(host.kernel, parent.id, instance.nodeId);
    if (host.isNativeNapiBackend || host.androidRuntime) {
      host.flush(false);
    }

    onCleanup(() => {
      removeChild(host.kernel, parent.id, instance.nodeId);
      instance.dispose();
      destroyNode(host.kernel, instance.nodeId);
      if (ctrl === instance) ctrl = null;
      if (host.isNativeNapiBackend || host.androidRuntime) {
        host.flush(false);
      }
    });
  });

  createEffect(() => {
    ctrl?.setBusy(props.busy);
  });

  createEffect(() => {
    if (props.color) {
      ctrl?.setColor(props.color);
    }
  });

  return (
    <View
      testID={props.testID ?? 'native-activity-indicator'}
      ref={(el: NsSolidNode) => (containerNode = el)}
      style={{
        width: size(),
        height: size(),
        alignItems: 'center',
        justifyContent: 'center',
      }}
    />
  );
}
