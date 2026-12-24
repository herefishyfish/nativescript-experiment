<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { RouterView } from 'vue-router';
import { StackRouterView, type NsVueElement } from '@ns-experiment/vue';
import ActionSheetOverlay, { type SheetOption } from './components/ActionSheetOverlay.vue';
import CelebrationFx from './components/CelebrationFx.vue';
import FullPlayerSheet from './components/FullPlayerSheet.vue';
import MiniPlayerBar from './components/MiniPlayerBar.vue';
import TabBar from './components/TabBar.vue';
import ToastOverlay from './components/ToastOverlay.vue';
import { usePodcastStore } from './services/store.js';

defineOptions({ name: 'PodcastApp' });

const store = usePodcastStore();
const overlayReady = ref(false);

const palette = computed(() => store.palette.value);
const accent = computed(() => store.activeAccent.value);

onMounted(() => {
  overlayReady.value = true;
});

const sleepOptions = computed<SheetOption[]>(() => [
  {
    id: 'off',
    label: 'Turn Off Sleep Timer',
    icon: 'res://ic_close',
    active: !store.settings.sleepTimerEnabled,
    tint: palette.value.textSecondary,
    onPress: () => {
      store.setSleepTimer(false, store.settings.sleepTimerMinutes);
      store.showToast('Sleep timer turned off');
    },
  },
  {
    id: '15m',
    label: '15 Minutes',
    icon: 'res://ic_timer',
    active: store.settings.sleepTimerEnabled && store.settings.sleepTimerMinutes === 15,
    tint: palette.value.amber,
    onPress: () => store.setSleepTimer(true, 15),
  },
  {
    id: '30m',
    label: '30 Minutes',
    icon: 'res://ic_timer',
    active: store.settings.sleepTimerEnabled && store.settings.sleepTimerMinutes === 30,
    tint: palette.value.amber,
    onPress: () => store.setSleepTimer(true, 30),
  },
  {
    id: '45m',
    label: '45 Minutes',
    icon: 'res://ic_timer',
    active: store.settings.sleepTimerEnabled && store.settings.sleepTimerMinutes === 45,
    tint: palette.value.amber,
    onPress: () => store.setSleepTimer(true, 45),
  },
  {
    id: 'end',
    label: 'End of Current Episode',
    icon: 'res://ic_check',
    active: false,
    tint: palette.value.emerald,
    onPress: () => {
      const remMins = Math.max(
        1,
        Math.ceil((store.durationSec.value - store.positionSec.value) / 60),
      );
      store.setSleepTimer(true, remMins);
    },
  },
]);

function onSheetBeforeEnter(el: Element): void {
  const nsEl = el as unknown as NsVueElement;
  nsEl.style.opacity = 0;
}

function onSheetEnter(el: Element, done: () => void): void {
  const nsEl = el as unknown as NsVueElement;
  nsEl.style.opacity = 1;
  done();
}

function onSheetLeave(el: Element, done: () => void): void {
  const nsEl = el as unknown as NsVueElement;
  nsEl.style.opacity = 0;
  done();
}
</script>

<template>
  <View
    id="podcast-app-shell"
    class="app-shell"
    :style="{ backgroundColor: palette.canvas }"
  >
    <View id="route-viewport" class="route-viewport">
      <RouterView v-slot="{ Component, route }">
        <KeepAlive :include="['DiscoverScreen', 'SubscriptionsScreen', 'QueueScreen', 'SettingsScreen']">
          <component
            :is="Component"
            v-if="Component"
            :key="String(route.meta.tabKey ?? route.fullPath)"
          />
        </KeepAlive>
      </RouterView>

      <!-- Mobile Stack Deck (Show Detail -> Episode Detail) layered over <KeepAlive> tabs -->
      <StackRouterView id="podcast-stack-deck" :overlay="true" />
    </View>

    <MiniPlayerBar />
    <TabBar />

    <!-- Teleported Full-Screen Now Playing Sheet + Sleep ActionSheet -->
    <Teleport v-if="overlayReady" to="#player-sheet-host">
      <Transition
        name="player-sheet"
        :css="false"
        @before-enter="onSheetBeforeEnter"
        @enter="onSheetEnter"
        @leave="onSheetLeave"
      >
        <FullPlayerSheet v-if="store.playerExpanded.value" />
      </Transition>

      <ActionSheetOverlay
        v-if="store.sleepSheetOpen.value"
        title="Sleep Timer"
        subtitle="Automatically pause audio after a countdown"
        :options="sleepOptions"
        :palette="palette"
        @close="store.closeSleepSheet()"
      />
    </Teleport>

    <!-- Dedicated top-z-order Teleport target container -->
    <View
      id="player-sheet-host"
      class="player-sheet-host"
      :style="
        store.playerExpanded.value || store.sleepSheetOpen.value
          ? { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }
          : { position: 'absolute', top: 0, left: 0, width: 0, height: 0 }
      "
    />

    <!-- Floating Spring Toast Overlay -->
    <ToastOverlay
      v-if="store.toast.value"
      :toast="store.toast.value"
      :palette="palette"
      :accent="accent"
      @dismiss="store.dismissToast()"
    />

    <!-- 90Hz Choreographer CelebrationFx Particle Burst -->
    <CelebrationFx
      v-if="store.celebrationBurst.value"
      :key="store.celebrationBurst.value.id"
      :burst="store.celebrationBurst.value"
      @done="store.clearCelebration($event)"
    />
  </View>
</template>

<style>
:root {
  --bg-app: #0a0b0f;
  --bg-surface: #11141e;
  --bg-card: #141824;
  --bg-card-elevated: #1c2233;
  --border-subtle: #232a3e;
  --text-primary: #f8fafc;
  --text-secondary: #9ca3af;
  --text-muted: #6b7280;
  --accent-primary: #38bdf8;
  --accent-purple: #a855f7;
  --accent-emerald: #10b981;
  --accent-live: #f43f5e;
  --accent-amber: #f59e0b;
}
</style>

<style scoped>
.app-shell {
  display: flex;
  flex-direction: column;
  width: 100%;
  height: 100%;
  min-height: 0;
  overflow: hidden;
  background-color: var(--bg-app);
}

.route-viewport {
  position: relative;
  display: flex;
  flex-direction: column;
  flex-grow: 1;
  flex-shrink: 1;
  flex-basis: 0;
  width: 100%;
  min-height: 0;
  overflow: hidden;
}

.player-sheet-host {
  display: flex;
  flex-direction: column;
}
</style>
