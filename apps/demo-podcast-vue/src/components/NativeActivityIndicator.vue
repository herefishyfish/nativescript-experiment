<script setup lang="ts">
import { computed, onBeforeUnmount, watch } from 'vue';
import {
  ActivityIndicatorController,
  type ActivityIndicatorOptions,
} from '@ns-experiment/core';
import {
  StyleProp,
  StyleUnit,
  appendChild,
  destroyNode,
  getActiveWireRegistry,
  removeChild,
  setStyleF32,
} from '@ns-experiment/kernel';
import { useNsVueHost, type NsVueElement } from '@ns-experiment/vue';

defineOptions({ name: 'NativeActivityIndicator' });

const props = withDefaults(
  defineProps<{
    busy?: boolean;
    color?: string;
    size?: number;
  }>(),
  {
    busy: true,
    color: '#38BDF8',
    size: 18,
  },
);

const host = useNsVueHost();
const isNative = computed(() => {
  if (!host || (!host.isNativeNapiBackend && !host.androidRuntime)) return false;
  if (host.platform !== 'android') {
    const reg = getActiveWireRegistry();
    return Boolean(reg && Object.prototype.hasOwnProperty.call(reg.widgets, 'ns/ActivityIndicator'));
  }
  return true;
});

let hostParentEl: NsVueElement | null = null;
let controller: ActivityIndicatorController | null = null;

function disposeController(): void {
  if (!controller) return;
  const nodeId = controller.nodeId;
  controller.dispose();
  controller = null;
  if (host) {
    if (hostParentEl && !hostParentEl.destroyed) {
      removeChild(host.kernel, hostParentEl.id, nodeId);
    }
    destroyNode(host.kernel, nodeId);
    host.flush();
  }
  hostParentEl = null;
}

function setHostRef(el: unknown): void {
  const nsEl = (el as NsVueElement | null) ?? null;
  if (!nsEl || nsEl.destroyed || !host || !isNative.value) {
    if (controller) disposeController();
    return;
  }
  if (nsEl === hostParentEl && controller) return;
  if (controller) disposeController();

  hostParentEl = nsEl;
  const opts: ActivityIndicatorOptions = {
    busy: props.busy,
    color: props.color,
  };
  controller = new ActivityIndicatorController(host.kernel, opts);
  setStyleF32(host.kernel, controller.nodeId, StyleProp.WIDTH, props.size, StyleUnit.POINTS);
  setStyleF32(host.kernel, controller.nodeId, StyleProp.HEIGHT, props.size, StyleUnit.POINTS);
  appendChild(host.kernel, nsEl.id, controller.nodeId);
  host.flush();
}

watch(
  () => props.busy,
  (nextBusy) => {
    if (controller) {
      controller.setBusy(nextBusy);
      host?.flush();
    }
  },
);

watch(
  () => props.color,
  (nextColor) => {
    if (controller) {
      controller.setColor(nextColor);
      host?.flush();
    }
  },
);

onBeforeUnmount(disposeController);
</script>

<template>
  <View
    v-if="busy"
    class="ns-activity-indicator-wrap"
    :style="{ width: `${size}px`, height: `${size}px` }"
  >
    <View
      v-if="isNative"
      :ref="setHostRef"
      class="ns-activity-native-host"
      :style="{ width: `${size}px`, height: `${size}px` }"
    />
    <View
      v-else
      class="ns-activity-fallback-ring"
      :style="{
        width: `${size}px`,
        height: `${size}px`,
        borderRadius: `${Math.round(size / 2)}px`,
        borderColor: color,
      }"
    />
  </View>
</template>

<style scoped>
.ns-activity-indicator-wrap {
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.ns-activity-native-host {
  display: flex;
  align-items: center;
  justify-content: center;
}

.ns-activity-fallback-ring {
  border-width: 2px;
}
</style>
