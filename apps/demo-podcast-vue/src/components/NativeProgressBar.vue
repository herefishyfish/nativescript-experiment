<script setup lang="ts">
import { computed, onBeforeUnmount, watch } from 'vue';
import { ProgressController, type ProgressOptions } from '@ns-experiment/core';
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

defineOptions({ name: 'NativeProgressBar' });

const props = withDefaults(
  defineProps<{
    value: number;
    maxValue?: number;
    color?: string;
    trackColor?: string;
    height?: number;
  }>(),
  {
    maxValue: 100,
    color: '#38BDF8',
    trackColor: '#232A3E',
    height: 3,
  },
);

const host = useNsVueHost();
const isNative = computed(() => {
  if (!host || (!host.isNativeNapiBackend && !host.androidRuntime)) return false;
  if (host.platform !== 'android') {
    const reg = getActiveWireRegistry();
    return Boolean(reg && Object.prototype.hasOwnProperty.call(reg.widgets, 'ns/Progress'));
  }
  return true;
});

const pctWidth = computed(() => {
  const max = Math.max(1, props.maxValue);
  const clamped = Math.min(max, Math.max(0, props.value));
  return `${Math.round((clamped / max) * 100)}%`;
});

let hostParentEl: NsVueElement | null = null;
let controller: ProgressController | null = null;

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
  const opts: ProgressOptions = {
    value: props.value,
    maxValue: props.maxValue,
    color: props.color,
    backgroundColor: props.trackColor,
  };
  controller = new ProgressController(host.kernel, opts);
  setStyleF32(host.kernel, controller.nodeId, StyleProp.WIDTH, 100, StyleUnit.PERCENT);
  setStyleF32(host.kernel, controller.nodeId, StyleProp.HEIGHT, props.height, StyleUnit.POINTS);
  appendChild(host.kernel, nsEl.id, controller.nodeId);
  host.flush();
}

watch(
  () => props.value,
  (val) => {
    if (controller) {
      controller.setValue(val);
      host?.flush();
    }
  },
);

watch(
  () => props.maxValue,
  (max) => {
    if (controller) {
      controller.setMaxValue(max);
      host?.flush();
    }
  },
);

watch(
  () => props.color,
  (c) => {
    if (controller) {
      controller.setColor(c);
      host?.flush();
    }
  },
);

watch(
  () => props.trackColor,
  (bg) => {
    if (controller) {
      controller.setBackgroundColor(bg);
      host?.flush();
    }
  },
);

onBeforeUnmount(disposeController);
</script>

<template>
  <View
    class="ns-progress-track"
    :style="{ height: `${height}px`, backgroundColor: trackColor }"
  >
    <View
      v-if="isNative"
      :ref="setHostRef"
      class="ns-progress-native-host"
      :style="{ width: '100%', height: `${height}px` }"
    />
    <View
      v-else
      class="ns-progress-fallback-fill"
      :style="{ width: pctWidth, height: `${height}px`, backgroundColor: color }"
    />
  </View>
</template>

<style scoped>
.ns-progress-track {
  width: 100%;
  overflow: hidden;
  flex-shrink: 0;
}

.ns-progress-native-host {
  width: 100%;
}

.ns-progress-fallback-fill {
  flex-shrink: 0;
}
</style>
