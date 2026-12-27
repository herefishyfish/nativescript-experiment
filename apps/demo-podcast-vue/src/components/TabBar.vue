<script setup lang="ts">
import { computed } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { useNsVueHost, useOptionalStackRouter, type NsVueElement } from '@ns-experiment/vue';
import { SPRING_BOUNCY, animateElement } from '../services/animations.js';
import { usePodcastStore } from '../services/store.js';
import { withAlpha } from '../services/theme.js';

defineOptions({ name: 'TabBar' });

const host = useNsVueHost();
const route = useRoute();
const router = useRouter();
const stackRouter = useOptionalStackRouter();
const store = usePodcastStore();

const tabRefs: Record<string, NsVueElement | null> = {};

const palette = computed(() => store.palette.value);
const accent = computed(() => store.activeAccent.value);

const tabs = computed(() => [
  { id: 'discover', path: '/', label: 'Discover', icon: 'res://ic_compass', badge: 0 },
  {
    id: 'subscriptions',
    path: '/subscriptions',
    label: 'Library',
    icon: 'res://ic_library',
    badge: store.subscribedShows.value.length,
  },
  {
    id: 'queue',
    path: '/queue',
    label: 'Queue',
    icon: 'res://ic_queue',
    badge: store.queue.value.length,
  },
  { id: 'settings', path: '/settings', label: 'Settings', icon: 'res://ic_settings', badge: 0 },
]);

function setTabRef(id: string, el: unknown): void {
  tabRefs[id] = (el as NsVueElement | null) ?? null;
}

function isActive(path: string): boolean {
  if (path === '/') {
    return (
      route.path === '/' ||
      route.path.startsWith('/show/') ||
      route.path.startsWith('/episode/')
    );
  }
  return route.path.startsWith(path);
}

function go(tabId: string, path: string): void {
  animateElement(host, tabRefs[tabId], {
    ...SPRING_BOUNCY,
    fill: 'forwards',
    from: { scaleX: 0.86, scaleY: 0.86 },
    to: { scaleX: 1, scaleY: 1 },
  });
  if (stackRouter && stackRouter.depth.value > 0) {
    stackRouter.clearHistory({ keepActive: false });
  }
  if (route.path !== path) {
    void router.push(path);
  }
}
</script>

<template>
  <View
    id="bottom-tab-bar"
    class="tab-bar"
    :style="{
      backgroundColor: palette.surface,
      borderColor: palette.border,
    }"
  >
    <View
      v-for="tab in tabs"
      :id="`tab-btn-${tab.id}`"
      :key="tab.id"
      :ref="(el: unknown) => setTabRef(tab.id, el)"
      class="tab-item"
      :class="{ active: isActive(tab.path) }"
      :style="{
        backgroundColor: isActive(tab.path) ? withAlpha(accent, 0.16) : 'transparent',
      }"
      role="tab"
      :accessibilityState="isActive(tab.path) ? 'selected' : 'normal'"
      @tap="go(tab.id, tab.path)"
    >
      <View class="tab-icon-row">
        <Image
          :src="tab.icon"
          stretch="aspectFit"
          :tintColor="isActive(tab.path) ? accent : palette.textMuted"
          class="tab-icon"
        />
        <Label
          v-if="tab.badge > 0"
          class="tab-badge"
          :style="{
            backgroundColor: isActive(tab.path) ? accent : palette.cardElevated,
            color: isActive(tab.path) ? '#0A0B0F' : palette.textSecondary,
          }"
        >
          {{ tab.badge }}
        </Label>
      </View>
      <Label
        class="tab-label"
        :style="{ color: isActive(tab.path) ? accent : palette.textMuted }"
      >
        {{ tab.label }}
      </Label>
    </View>
  </View>
</template>

<style scoped>
.tab-bar {
  display: flex;
  flex-direction: row;
  align-items: center;
  flex-shrink: 0;
  width: 100%;
  height: 70px;
  padding: 6px 8px 16px 8px;
  gap: 6px;
  border-top-width: 1px;
}

.tab-item {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  flex-grow: 1;
  height: 48px;
  border-radius: 12px;
  gap: 2px;
}

.tab-icon-row {
  display: flex;
  flex-direction: row;
  align-items: center;
  gap: 4px;
}

.tab-icon {
  width: 20px;
  height: 20px;
}

.tab-badge {
  font-size: 9px;
  font-weight: bold;
  padding: 1px 5px;
  border-radius: 7px;
}

.tab-label {
  font-size: 10px;
  font-weight: bold;
  text-align: center;
}
</style>
