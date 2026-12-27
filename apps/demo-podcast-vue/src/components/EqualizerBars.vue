<script setup lang="ts">
import { onUnmounted, watch } from 'vue';
import type { NodeId } from '@ns-experiment/kernel';
import { useNsVueHost, type NsVueElement } from '@ns-experiment/vue';
import type { AnimationHandle } from '@ns-experiment/widget-animations';
import { animateBatch } from '../services/animations.js';

defineOptions({ name: 'EqualizerBars' });

const props = withDefaults(
  defineProps<{
    playing: boolean;
    color: string;
    bars?: 3 | 5;
    height?: number;
  }>(),
  {
    bars: 3,
    height: 18,
  },
);

const host = useNsVueHost();
const barElements: (NsVueElement | null)[] = [];
let activeHandles: AnimationHandle<NodeId>[] = [];

const DURATIONS_3 = [360, 480, 410];
const DURATIONS_5 = [340, 460, 390, 540, 430];
const REST_HEIGHTS_3 = [0.35, 0.55, 0.3];
const REST_HEIGHTS_5 = [0.3, 0.55, 0.72, 0.48, 0.32];

function setBarRef(index: number, el: unknown): void {
  barElements[index] = (el as NsVueElement | null) ?? null;
}

function stopBars(): void {
  if (activeHandles.length === 0) return;
  for (const h of activeHandles) {
    h.cancel({ commit: false });
  }
  activeHandles = [];
  host?.kernel.flush();
}

function syncBars(isPlaying: boolean): void {
  stopBars();
  if (!host) return;

  const durations = props.bars === 5 ? DURATIONS_5 : DURATIONS_3;
  const restHeights = props.bars === 5 ? REST_HEIGHTS_5 : REST_HEIGHTS_3;
  const entries = [];

  for (let i = 0; i < props.bars; i++) {
    const el = barElements[i];
    if (!el || el.destroyed) continue;
    if (isPlaying) {
      entries.push({
        el,
        spec: {
          kind: 'timing' as const,
          durationMs: durations[i] ?? 420,
          delayMs: i * 65,
          iterations: Number.POSITIVE_INFINITY,
          direction: 'alternate' as const,
          curve: 'easeInOut' as const,
          from: { scaleY: 0.25, opacity: 0.7 },
          to: { scaleY: 1.0, opacity: 1.0 },
        },
      });
    } else {
      entries.push({
        el,
        spec: {
          kind: 'timing' as const,
          durationMs: 180,
          curve: 'easeOut' as const,
          fill: 'forwards' as const,
          from: { scaleY: 0.6, opacity: 0.9 },
          to: { scaleY: restHeights[i] ?? 0.35, opacity: 0.55 },
        },
      });
    }
  }

  activeHandles = animateBatch(host, entries);
}

watch(
  () => [props.playing, props.bars],
  () => {
    syncBars(props.playing);
  },
  { immediate: true, flush: 'post' },
);

onUnmounted(stopBars);
</script>

<template>
  <View class="eq-wrap" :style="{ height: props.height }">
    <View
      v-for="idx in props.bars"
      :key="idx"
      :ref="(el: unknown) => setBarRef(idx - 1, el)"
      class="eq-bar"
      :style="{
        height: props.height,
        backgroundColor: props.color,
      }"
    />
  </View>
</template>

<style scoped>
.eq-wrap {
  display: flex;
  flex-direction: row;
  align-items: flex-end;
  gap: 3px;
}

.eq-bar {
  width: 3px;
  border-radius: 2px;
}
</style>
