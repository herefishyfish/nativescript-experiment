<script setup lang="ts">
import { computed, onMounted, onUnmounted, shallowRef } from 'vue';
import { BottomSheetController, type BottomSheetAction } from '@ns-experiment/core';
import { appendChild, destroyNode, removeChild, type NodeId } from '@ns-experiment/kernel';
import { useNsVueHost, type NsVueElement } from '@ns-experiment/vue';
import { useNativeScriptBack } from '@ns-experiment/vue/router';
import type { AnimationHandle, AnimationSpec } from '@ns-experiment/widget-animations';
import { SPRING_SHEET, SPRING_SNAPPY, animateBatch } from '../services/animations.js';
import type { ThemePalette } from '../services/theme.js';

export interface SheetOption {
  readonly id: string;
  readonly label: string;
  readonly icon: string;
  readonly active?: boolean | undefined;
  readonly tint?: string | undefined;
  readonly onPress: () => void;
}

defineOptions({ name: 'ActionSheetOverlay' });

const props = defineProps<{
  title: string;
  subtitle?: string;
  options: readonly SheetOption[];
  palette: ThemePalette;
}>();

const emit = defineEmits<{
  close: [];
}>();

const host = useNsVueHost();
const isNativeBottomSheet = computed(() =>
  Boolean(host && (host.isNativeNapiBackend || host.androidRuntime)),
);
const nativeAnchorRef = shallowRef<NsVueElement | null>(null);
const backdropRef = shallowRef<NsVueElement | null>(null);
const sheetRef = shallowRef<NsVueElement | null>(null);
const rowRefs: (NsVueElement | null)[] = [];
let handles: AnimationHandle<NodeId>[] = [];
let nativeSheet: BottomSheetController | null = null;
let closing = false;

function cleanupNativeSheet(): void {
  if (!nativeSheet) return;
  const nodeId = nativeSheet.nodeId;
  nativeSheet.hide();
  nativeSheet.dispose();
  nativeSheet = null;
  if (host) {
    if (nativeAnchorRef.value && !nativeAnchorRef.value.destroyed) {
      removeChild(host.kernel, nativeAnchorRef.value.id, nodeId);
    }
    destroyNode(host.kernel, nodeId);
    host.flush();
  }
}

function setRowRef(idx: number, el: unknown): void {
  rowRefs[idx] = (el as NsVueElement | null) ?? null;
}

function dismiss(after?: () => void): void {
  if (closing) return;
  closing = true;
  if (!host) {
    emit('close');
    after?.();
    return;
  }
  animateBatch(host, [
    {
      el: backdropRef.value,
      spec: {
        kind: 'timing',
        durationMs: 140,
        curve: 'easeIn',
        fill: 'forwards',
        from: { opacity: 1 },
        to: { opacity: 0 },
      },
    },
    {
      el: sheetRef.value,
      spec: {
        kind: 'timing',
        durationMs: 140,
        curve: 'easeIn',
        fill: 'forwards',
        from: { translateY: 0 },
        to: { translateY: 260 },
      },
    },
  ]);
  setTimeout(() => {
    emit('close');
    after?.();
  }, 145);
}

useNativeScriptBack(
  () => {
    if (isNativeBottomSheet.value) {
      cleanupNativeSheet();
      emit('close');
      return true;
    }
    dismiss();
    return true;
  },
  { isActive: () => !isNativeBottomSheet.value },
);

onMounted(() => {
  if (!host) return;
  if (isNativeBottomSheet.value) {
    const actions: BottomSheetAction[] = props.options.map((opt) => ({
      id: opt.id,
      title: opt.active ? `${opt.label} (Active)` : opt.label,
      icon: opt.icon,
    }));
    const ctrl = new BottomSheetController(host.kernel, {
      title: props.title,
      subtitle: props.subtitle,
      actions,
      cancelText: 'Cancel',
      backgroundColor: props.palette.surface,
      textColor: props.palette.textPrimary,
      cancelable: true,
      open: true,
      registerNodeValueListener: (nodeId, listener) =>
        host.registerNodeValueListener(nodeId, listener),
      onActionTap: (actionId) => {
        const chosen = props.options.find((o) => o.id === actionId);
        if (chosen) chosen.onPress();
        if (!closing) {
          closing = true;
          emit('close');
        }
      },
      onDismiss: () => {
        if (!closing) {
          closing = true;
          emit('close');
        }
      },
    });
    nativeSheet = ctrl;
    if (nativeAnchorRef.value && !nativeAnchorRef.value.destroyed) {
      appendChild(host.kernel, nativeAnchorRef.value.id, ctrl.nodeId);
    }
    host.flush();
    return;
  }

  const entries: { el: NsVueElement | null | undefined; spec: AnimationSpec }[] = [
    {
      el: backdropRef.value,
      spec: {
        kind: 'timing',
        durationMs: 170,
        curve: 'easeOut',
        fill: 'forwards',
        from: { opacity: 0 },
        to: { opacity: 1 },
      },
    },
    {
      el: sheetRef.value,
      spec: {
        ...SPRING_SHEET,
        fill: 'forwards',
        from: { translateY: 260, scaleX: 0.96, scaleY: 0.96 },
        to: { translateY: 0, scaleX: 1, scaleY: 1 },
      },
    },
  ];
  for (let i = 0; i < props.options.length; i++) {
    entries.push({
      el: rowRefs[i],
      spec: {
        ...SPRING_SNAPPY,
        delayMs: 36 + i * 32,
        fill: 'both',
        from: { translateY: 18, opacity: 0 },
        to: { translateY: 0, opacity: 1 },
      },
    });
  }
  handles = animateBatch(host, entries);
});

onUnmounted(() => {
  cleanupNativeSheet();
  for (const h of handles) h.cancel({ commit: true });
  host?.kernel.flush();
});
</script>

<template>
  <View
    v-if="isNativeBottomSheet"
    id="native-bottom-sheet-anchor"
    ref="nativeAnchorRef"
    :style="{ position: 'absolute', top: 0, left: 0, width: 0, height: 0 }"
  />
  <View
    v-else
    id="sleep-action-sheet-backdrop"
    ref="backdropRef"
    class="sheet-backdrop"
    :style="{ backgroundColor: props.palette.overlayBackdrop }"
    @tap="dismiss()"
  >
    <View
      id="sleep-action-sheet"
      ref="sheetRef"
      class="sheet-card"
      :style="{
        backgroundColor: props.palette.surface,
        borderColor: props.palette.border,
      }"
      @tap="() => {}"
    >
      <View class="handle-pill" :style="{ backgroundColor: props.palette.border }" />
      <Label class="sheet-title" :style="{ color: props.palette.textPrimary }">
        {{ props.title }}
      </Label>
      <Label
        v-if="props.subtitle"
        class="sheet-subtitle"
        :style="{ color: props.palette.textSecondary }"
      >
        {{ props.subtitle }}
      </Label>

      <View
        v-for="(opt, idx) in props.options"
        :id="`sheet-opt-${opt.id}`"
        :key="opt.id"
        :ref="(el: unknown) => setRowRef(idx, el)"
        class="opt-row"
        :style="{
          backgroundColor: props.palette.cardElevated,
          borderColor: opt.active ? (opt.tint ?? props.palette.accent) : 'transparent',
        }"
        role="button"
        @tap="dismiss(opt.onPress)"
      >
        <Image
          :src="opt.icon"
          stretch="aspectFit"
          :tintColor="opt.tint ?? props.palette.textPrimary"
          class="opt-icon"
        />
        <Label
          class="opt-label"
          :style="{ color: opt.active ? (opt.tint ?? props.palette.accent) : props.palette.textPrimary }"
        >
          {{ opt.label }}
        </Label>
        <Image
          v-if="opt.active"
          src="res://ic_check"
          stretch="aspectFit"
          :tintColor="opt.tint ?? props.palette.accent"
          class="opt-check"
        />
      </View>

      <View
        id="sheet-cancel-btn"
        class="cancel-btn"
        :style="{ borderColor: props.palette.border }"
        role="button"
        @tap="dismiss()"
      >
        <Label class="cancel-label" :style="{ color: props.palette.textSecondary }">Cancel</Label>
      </View>
    </View>
  </View>
</template>

<style scoped>
.sheet-backdrop {
  position: absolute;
  left: 0;
  top: 0;
  right: 0;
  bottom: 0;
  justify-content: flex-end;
}

.sheet-card {
  display: flex;
  flex-direction: column;
  width: 100%;
  border-radius: 22px;
  border-width: 1px;
  padding: 10px 16px 28px 16px;
  gap: 8px;
}

.handle-pill {
  width: 38px;
  height: 4px;
  border-radius: 2px;
  align-self: center;
  margin-bottom: 6px;
}

.sheet-title {
  font-size: 17px;
  font-weight: bold;
}

.sheet-subtitle {
  font-size: 12px;
  margin-bottom: 4px;
}

.opt-row {
  display: flex;
  flex-direction: row;
  align-items: center;
  height: 46px;
  padding: 0 14px;
  border-radius: 12px;
  border-width: 1.5px;
  gap: 12px;
}

.opt-icon {
  width: 20px;
  height: 20px;
}

.opt-label {
  flex-grow: 1;
  font-size: 14px;
  font-weight: bold;
}

.opt-check {
  width: 18px;
  height: 18px;
}

.cancel-btn {
  height: 44px;
  border-radius: 12px;
  border-width: 1px;
  align-items: center;
  justify-content: center;
  margin-top: 4px;
}

.cancel-label {
  font-size: 14px;
  font-weight: bold;
}
</style>
