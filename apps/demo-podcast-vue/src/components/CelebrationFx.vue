<script setup lang="ts">
import { onMounted, onUnmounted, shallowRef } from 'vue';
import type { NodeId } from '@ns-experiment/kernel';
import { useNsVueHost, type NsVueElement } from '@ns-experiment/vue';
import type { AnimationHandle, AnimationSpec } from '@ns-experiment/widget-animations';
import { animateBatch } from '../services/animations.js';
import type { CelebrationBurstState } from '../services/store.js';

defineOptions({ name: 'CelebrationFx' });

const props = defineProps<{
  burst: CelebrationBurstState;
}>();

const emit = defineEmits<{
  done: [id: number];
}>();

const host = useNsVueHost();
const badgeRef = shallowRef<NsVueElement | null>(null);
const ringRef = shallowRef<NsVueElement | null>(null);
const particleRefs: (NsVueElement | null)[] = [];
let handles: AnimationHandle<NodeId>[] = [];
let timer: ReturnType<typeof setTimeout> | null = null;

const FAVORITE_COLORS = [
  '#F43F5E',
  '#FB7185',
  '#EC4899',
  '#F59E0B',
  '#38BDF8',
  '#A855F7',
  '#F43F5E',
  '#FBBF24',
];

const SUBSCRIBE_COLORS = [
  '#10B981',
  '#34D399',
  '#38BDF8',
  '#A855F7',
  '#F59E0B',
  '#14B8A6',
  '#10B981',
  '#6EE7B7',
];

const STAGE_SIZE = 220;
const STAGE_CENTER = STAGE_SIZE / 2;
const BADGE_SIZE = 74;
const BADGE_OFFSET = STAGE_CENTER - BADGE_SIZE / 2;

const colors = props.burst.kind === 'favorite' ? FAVORITE_COLORS : SUBSCRIBE_COLORS;
const iconSrc = props.burst.kind === 'favorite' ? 'res://ic_heart_filled' : 'res://ic_check';

function setParticleRef(idx: number, el: unknown): void {
  particleRefs[idx] = (el as NsVueElement | null) ?? null;
}

onMounted(() => {
  if (!host) return;
  const isFav = props.burst.kind === 'favorite';
  const entries: { el: NsVueElement | null | undefined; spec: AnimationSpec }[] = [
    {
      el: badgeRef.value,
      spec: {
        kind: 'keyframes',
        durationMs: 620,
        fill: 'forwards',
        keyframes: [
          { offset: 0, scaleX: 0.25, scaleY: 0.25, rotate: isFav ? -20 : -90, opacity: 0 },
          { offset: 0.35, scaleX: 1.28, scaleY: 1.28, rotate: isFav ? 8 : 0, opacity: 1 },
          { offset: 0.65, scaleX: 1.0, scaleY: 1.0, rotate: 0, opacity: 1 },
          { offset: 1, scaleX: 0.72, scaleY: 0.72, rotate: 0, opacity: 0 },
        ],
      },
    },
    {
      el: ringRef.value,
      spec: {
        kind: 'timing',
        durationMs: 460,
        curve: 'easeOut',
        fill: 'forwards',
        from: { scaleX: 0.4, scaleY: 0.4, opacity: 0.9 },
        to: { scaleX: 2.35, scaleY: 2.35, opacity: 0 },
      },
    },
  ];

  for (let i = 0; i < 8; i++) {
    const angle = (i * Math.PI * 2) / 8 + 0.2;
    const radius = i % 2 === 0 ? 88 : 64;
    entries.push({
      el: particleRefs[i],
      spec: {
        kind: 'timing',
        delayMs: (i % 2) * 32,
        durationMs: 520,
        curve: 'easeOut',
        fill: 'forwards',
        from: { translateX: 0, translateY: 0, scaleX: 1.2, scaleY: 1.2, opacity: 1 },
        to: {
          translateX: Math.round(Math.cos(angle) * radius),
          translateY: Math.round(Math.sin(angle) * radius),
          scaleX: 0.15,
          scaleY: 0.15,
          opacity: 0,
        },
      },
    });
  }

  handles = animateBatch(host, entries);
  timer = setTimeout(() => emit('done', props.burst.id), 680);
});

onUnmounted(() => {
  if (timer) clearTimeout(timer);
  for (const h of handles) h.cancel({ commit: false });
  host?.kernel.flush();
});
</script>

<template>
  <View id="celebration-fx-overlay" class="fx-backdrop">
    <View class="fx-stage" :style="{ width: STAGE_SIZE, height: STAGE_SIZE }">
      <View
        ref="ringRef"
        class="fx-ring"
        :style="{
          left: BADGE_OFFSET,
          top: BADGE_OFFSET,
          width: BADGE_SIZE,
          height: BADGE_SIZE,
          borderRadius: BADGE_SIZE / 2,
          borderColor: props.burst.accent,
        }"
      />

      <View
        v-for="(c, idx) in colors"
        :key="idx"
        :ref="(el: unknown) => setParticleRef(idx, el)"
        class="fx-orb"
        :style="{
          left: STAGE_CENTER - (idx % 2 === 0 ? 7 : 5),
          top: STAGE_CENTER - (idx % 2 === 0 ? 7 : 5),
          width: idx % 2 === 0 ? 14 : 10,
          height: idx % 2 === 0 ? 14 : 10,
          borderRadius: idx % 2 === 0 ? 7 : 5,
          backgroundColor: c,
        }"
      />

      <View
        ref="badgeRef"
        class="fx-badge"
        :style="{
          left: BADGE_OFFSET,
          top: BADGE_OFFSET,
          width: BADGE_SIZE,
          height: BADGE_SIZE,
          borderRadius: BADGE_SIZE / 2,
          backgroundColor: props.burst.accent,
        }"
      >
        <Image :src="iconSrc" stretch="aspectFit" tintColor="#FFFFFF" class="fx-icon" />
      </View>
    </View>
  </View>
</template>

<style scoped>
.fx-backdrop {
  position: absolute;
  left: 0;
  top: 0;
  right: 0;
  bottom: 0;
  align-items: center;
  justify-content: center;
}

.fx-ring {
  position: absolute;
  border-width: 3px;
  background-color: transparent;
  opacity: 0;
}

.fx-orb {
  position: absolute;
  opacity: 0;
}

.fx-badge {
  position: absolute;
  align-items: center;
  justify-content: center;
  opacity: 0;
}

.fx-icon {
  width: 36px;
  height: 36px;
}
</style>
