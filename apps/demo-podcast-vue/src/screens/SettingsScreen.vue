<script setup lang="ts">
import { computed, ref } from 'vue';
import { Slider, Switch } from '@ns-experiment/vue';
import { clearPodcastImageCache, getImageCacheSummary } from '../services/image-prefetch.js';
import { usePodcastStore } from '../services/store.js';
import { withAlpha } from '../services/theme.js';

defineOptions({ name: 'SettingsScreen' });

const store = usePodcastStore();
const SLEEP_PRESETS = [15, 30, 45, 60] as const;

const palette = computed(() => store.palette.value);
const accent = computed(() => store.activeAccent.value);
const cacheClearedCount = ref(0);
const cacheInfo = computed(() => {
  void cacheClearedCount.value;
  return getImageCacheSummary();
});

const sleepTimerEnabled = computed<boolean>({
  get: () => store.settings.sleepTimerEnabled,
  set: (enabled: boolean) => {
    store.setSleepTimer(enabled, store.settings.sleepTimerMinutes);
  },
});

const defaultSpeed = computed<number>({
  get: () => store.settings.defaultSpeed,
  set: (rate: number) => {
    const applied = store.setPlaybackRate(rate);
    store.settings.defaultSpeed = applied;
  },
});

function selectSleepMinutes(mins: number): void {
  store.setSleepTimer(true, mins);
}

function onClearCache(): void {
  clearPodcastImageCache();
  cacheClearedCount.value += 1;
  store.showToast('Artwork cache cleared');
}
</script>

<template>
  <View
    id="settings-screen"
    class="screen-root"
    :style="{ backgroundColor: palette.canvas }"
  >
    <View
      class="screen-header"
      :style="{ backgroundColor: palette.surface, borderColor: palette.border }"
    >
      <Label class="screen-title" :style="{ color: palette.textPrimary }">Settings</Label>
      <Label class="backend-pill" :style="{ color: palette.accentSecondary }">
        {{ store.audioBackend }}
      </Label>
    </View>

    <ScrollView class="screen-scroll">
      <View class="screen-body">
        <!-- Theme Switcher: Midnight Dark vs Warm Studio Light -->
        <View
          class="card"
          :style="{ backgroundColor: palette.card, borderColor: palette.border }"
        >
          <Label class="card-heading" :style="{ color: palette.textSecondary }">APPEARANCE</Label>
          <View class="preset-row">
            <View
              id="theme-dark-btn"
              class="theme-chip"
              :style="{
                backgroundColor:
                  store.themeMode.value === 'dark' ? withAlpha(accent, 0.2) : palette.cardElevated,
                borderColor: store.themeMode.value === 'dark' ? accent : palette.border,
              }"
              role="button"
              @tap="store.setThemeMode('dark')"
            >
              <Image
                src="res://ic_moon"
                stretch="aspectFit"
                :tintColor="store.themeMode.value === 'dark' ? accent : palette.textSecondary"
                class="chip-icon"
              />
              <Label
                class="chip-label"
                :style="{ color: store.themeMode.value === 'dark' ? accent : palette.textPrimary }"
              >
                Midnight Dark
              </Label>
            </View>

            <View
              id="theme-light-btn"
              class="theme-chip"
              :style="{
                backgroundColor:
                  store.themeMode.value === 'light' ? withAlpha(accent, 0.2) : palette.cardElevated,
                borderColor: store.themeMode.value === 'light' ? accent : palette.border,
              }"
              role="button"
              @tap="store.setThemeMode('light')"
            >
              <Image
                src="res://ic_sun"
                stretch="aspectFit"
                :tintColor="store.themeMode.value === 'light' ? palette.amber : palette.textSecondary"
                class="chip-icon"
              />
              <Label
                class="chip-label"
                :style="{ color: store.themeMode.value === 'light' ? palette.amber : palette.textPrimary }"
              >
                Warm Studio
              </Label>
            </View>
          </View>
        </View>

        <!-- Downloads & Network Switches (v-model) -->
        <View
          class="card"
          :style="{ backgroundColor: palette.card, borderColor: palette.border }"
        >
          <Label class="card-heading" :style="{ color: palette.textSecondary }">
            DOWNLOADS &amp; NETWORK
          </Label>

          <View class="toggle-row">
            <View class="toggle-meta">
              <Label class="toggle-title" :style="{ color: palette.textPrimary }">
                Auto-Download Episodes
              </Label>
              <Label class="toggle-desc" :style="{ color: palette.textMuted }">
                Cache followed episodes over Wi-Fi ({{ store.settings.autoDownload ? 'ON' : 'OFF' }})
              </Label>
            </View>
            <Switch
              id="settings-auto-download-switch"
              v-model="store.settings.autoDownload"
              color="#10B981"
              aria-label="Auto-download episodes"
            />
          </View>

          <View class="toggle-row">
            <View class="toggle-meta">
              <Label class="toggle-title" :style="{ color: palette.textPrimary }">
                Offline Fixtures Mode
              </Label>
              <Label class="toggle-desc" :style="{ color: palette.textMuted }">
                Use deterministic catalog &amp; RSS ({{ store.settings.offlineMode ? 'ON' : 'OFF' }})
              </Label>
            </View>
            <Switch
              id="settings-offline-switch"
              v-model="store.settings.offlineMode"
              color="#38BDF8"
              aria-label="Offline fixtures mode"
            />
          </View>
        </View>

        <!-- Sleep Timer Switch + ActionSheet -->
        <View
          class="card"
          :style="{ backgroundColor: palette.card, borderColor: palette.border }"
        >
          <Label class="card-heading" :style="{ color: palette.textSecondary }">SLEEP TIMER</Label>

          <View class="toggle-row">
            <View class="toggle-meta">
              <Label class="toggle-title" :style="{ color: palette.textPrimary }">
                Enable Sleep Timer
              </Label>
              <Label id="settings-sleep-status" class="toggle-desc" :style="{ color: palette.textMuted }">
                {{
                  store.settings.sleepTimerEnabled
                    ? `Active: ${store.settings.sleepTimerMinutes} min`
                    : 'Off'
                }}
              </Label>
            </View>
            <Switch
              id="settings-sleep-timer-switch"
              v-model="sleepTimerEnabled"
              color="#F59E0B"
              aria-label="Sleep timer switch"
            />
          </View>

          <View class="preset-row">
            <View
              v-for="mins in SLEEP_PRESETS"
              :id="`sleep-preset-${mins}`"
              :key="mins"
              class="preset-btn"
              :style="{
                backgroundColor:
                  store.settings.sleepTimerEnabled && store.settings.sleepTimerMinutes === mins
                    ? accent
                    : palette.cardElevated,
              }"
              role="button"
              @tap="selectSleepMinutes(mins)"
            >
              <Label
                class="preset-text"
                :style="{
                  color:
                    store.settings.sleepTimerEnabled && store.settings.sleepTimerMinutes === mins
                      ? '#0A0B0F'
                      : palette.textSecondary,
                }"
              >
                {{ mins }}m
              </Label>
            </View>
          </View>
        </View>

        <!-- Default Playback Speed Slider (v-model) -->
        <View
          class="card"
          :style="{ backgroundColor: palette.card, borderColor: palette.border }"
        >
          <View class="speed-header">
            <Label class="card-heading" :style="{ color: palette.textSecondary }">
              DEFAULT PLAYBACK SPEED
            </Label>
            <Label id="settings-speed-label" class="speed-val" :style="{ color: palette.accentSecondary }">
              {{ store.settings.defaultSpeed.toFixed(1) }}x
            </Label>
          </View>

          <Slider
            id="settings-speed-slider"
            v-model="defaultSpeed"
            :min="0.5"
            :max="2.0"
            :step="0.1"
            :color="palette.accentSecondary"
            aria-label="Default playback speed"
            class="speed-slider"
          />
        </View>

        <!-- ImageCacheIt Inspector -->
        <View
          class="card"
          :style="{ backgroundColor: palette.card, borderColor: palette.border }"
        >
          <Label class="card-heading" :style="{ color: palette.textSecondary }">
            ARTWORK IMAGE CACHE
          </Label>
          <View class="cache-row">
            <View class="toggle-meta">
              <Label class="toggle-title" :style="{ color: palette.textPrimary }">
                ImageCacheIt
              </Label>
              <Label class="toggle-desc" :style="{ color: palette.textMuted }">
                {{ cacheInfo.label }}
              </Label>
            </View>
            <View
              id="settings-clear-cache-btn"
              class="clear-cache-btn"
              :style="{ backgroundColor: palette.cardElevated, borderColor: palette.border }"
              role="button"
              @tap="onClearCache"
            >
              <Label class="clear-cache-text" :style="{ color: palette.textPrimary }">
                Clear
              </Label>
            </View>
          </View>
        </View>
      </View>
    </ScrollView>
  </View>
</template>

<style scoped>
.screen-root {
  display: flex;
  flex-direction: column;
  flex-grow: 1;
  flex-shrink: 1;
  flex-basis: 0;
  min-height: 0;
  height: 100%;
  width: 100%;
  overflow: hidden;
}

.screen-header {
  display: flex;
  flex-direction: row;
  align-items: center;
  justify-content: space-between;
  flex-shrink: 0;
  height: 54px;
  padding: 0 14px;
  border-bottom-width: 1px;
}

.screen-title {
  font-size: 20px;
  font-weight: bold;
}

.backend-pill {
  font-size: 11px;
  font-weight: bold;
}

.screen-scroll {
  display: flex;
  flex-direction: column;
  flex-grow: 1;
  flex-shrink: 1;
  flex-basis: 0;
  min-height: 0;
  width: 100%;
  overflow-x: hidden;
  overflow-y: scroll;
}

.screen-body {
  display: flex;
  flex-direction: column;
  flex-shrink: 0;
  width: 100%;
  padding: 14px;
  gap: 12px;
  padding-bottom: 28px;
}

.card {
  display: flex;
  flex-direction: column;
  flex-shrink: 0;
  padding: 14px;
  border-radius: 16px;
  border-width: 1px;
  gap: 10px;
}

.card-heading {
  font-size: 11px;
  font-weight: bold;
}

.theme-chip {
  display: flex;
  flex-direction: row;
  align-items: center;
  justify-content: center;
  flex-grow: 1;
  height: 42px;
  border-radius: 12px;
  border-width: 1.5px;
  gap: 6px;
}

.chip-icon {
  width: 17px;
  height: 17px;
}

.chip-label {
  font-size: 12px;
  font-weight: bold;
}

.toggle-row {
  display: flex;
  flex-direction: row;
  align-items: center;
  justify-content: space-between;
  height: 46px;
}

.toggle-meta {
  display: flex;
  flex-direction: column;
  flex-grow: 1;
  flex-shrink: 1;
  gap: 2px;
}

.toggle-title {
  font-size: 14px;
  font-weight: bold;
}

.toggle-desc {
  font-size: 11px;
}

.preset-row {
  display: flex;
  flex-direction: row;
  gap: 8px;
}

.preset-btn {
  flex-grow: 1;
  height: 36px;
  border-radius: 10px;
  align-items: center;
  justify-content: center;
}

.preset-text {
  font-size: 12px;
  font-weight: bold;
}

.speed-header {
  display: flex;
  flex-direction: row;
  align-items: center;
  justify-content: space-between;
}

.speed-val {
  font-size: 15px;
  font-weight: bold;
}

.speed-slider {
  width: 100%;
  height: 36px;
}

.cache-row {
  display: flex;
  flex-direction: row;
  align-items: center;
  justify-content: space-between;
}

.clear-cache-btn {
  padding: 8px 14px;
  border-radius: 10px;
  border-width: 1px;
}

.clear-cache-text {
  font-size: 12px;
  font-weight: bold;
}
</style>
