<script setup lang="ts">
import { onUnmounted, shallowRef, watch } from 'vue';
import type { NodeId } from '@ns-experiment/kernel';
import { useNsVueHost, type NsVueElement } from '@ns-experiment/vue';
import type { AnimationHandle } from '@ns-experiment/widget-animations';
import { SPRING_BOUNCY, animateElement } from '../services/animations.js';
import type { ToastMessageState } from '../services/store.js';
import type { ThemePalette } from '../services/theme.js';

defineOptions({ name: 'ToastOverlay' });

const props = defineProps<{
  toast: ToastMessageState;
  palette: ThemePalette;
  accent: string;
}>();

const emit = defineEmits<{
  dismiss: [];
}>();

const host = useNsVueHost();
const barRef = shallowRef<NsVueElement | null>(null);
let handle: AnimationHandle<NodeId> | null = null;

watch(
  () => props.toast.id,
  () => {
    handle?.cancel({ commit: true });
    handle = animateElement(host, barRef.value, {
      ...SPRING_BOUNCY,
      fill: 'forwards',
      from: { translateY: 54, scaleX: 0.92, scaleY: 0.92, opacity: 0 },
      to: { translateY: 0, scaleX: 1, scaleY: 1, opacity: 1 },
    });
  },
  { immediate: true, flush: 'post' },
);

onUnmounted(() => {
  handle?.cancel({ commit: true });
  host?.kernel.flush();
});

function onActionTap(): void {
  const fn = props.toast.onAction;
  emit('dismiss');
  fn?.();
}
</script>

<template>
  <View
    id="podcast-toast-bar"
    ref="barRef"
    class="toast-bar"
    :style="{
      backgroundColor: props.palette.cardElevated,
      borderColor: props.palette.border,
    }"
  >
    <View class="toast-dot" :style="{ backgroundColor: props.accent }" />
    <Label class="toast-msg" :maxLines="1" :style="{ color: props.palette.textPrimary }">
      {{ props.toast.message }}
    </Label>
    <View
      v-if="props.toast.actionText && props.toast.onAction"
      class="toast-action"
      role="button"
      @tap="onActionTap"
    >
      <Label class="toast-action-text" :style="{ color: props.accent }">
        {{ props.toast.actionText }}
      </Label>
    </View>
  </View>
</template>

<style scoped>
.toast-bar {
  position: absolute;
  left: 16px;
  right: 16px;
  bottom: 138px;
  height: 46px;
  padding: 0 14px;
  border-radius: 14px;
  border-width: 1px;
  display: flex;
  flex-direction: row;
  align-items: center;
  gap: 10px;
}

.toast-dot {
  width: 8px;
  height: 8px;
  border-radius: 4px;
}

.toast-msg {
  flex-grow: 1;
  flex-shrink: 1;
  font-size: 13px;
  font-weight: bold;
}

.toast-action {
  padding: 4px 8px;
}

.toast-action-text {
  font-size: 13px;
  font-weight: bold;
}
</style>
