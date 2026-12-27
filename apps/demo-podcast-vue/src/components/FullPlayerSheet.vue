<script setup lang="ts">
import { computed, onMounted, onUnmounted, shallowRef, watch } from 'vue';
import { useRouter } from 'vue-router';
import type { NodeId } from '@ns-experiment/kernel';
import { Slider, useNsVueHost, useOptionalStackRouter, type NsVueElement } from '@ns-experiment/vue';
import { useNativeScriptBack } from '@ns-experiment/vue/router';
import type { AnimationHandle } from '@ns-experiment/widget-animations';
import { attachDoubleTap } from '@ns-experiment/widget-gestures';
import { formatDuration } from '../models/podcast.js';
import {
  SPRING_BOUNCY,
  SPRING_SHEET,
  SPRING_SNAPPY,
  animateBatch,
  animateElement,
} from '../services/animations.js';
import { usePodcastStore } from '../services/store.js';
import { withAlpha } from '../services/theme.js';
import EqualizerBars from './EqualizerBars.vue';

defineOptions({ name: 'FullPlayerSheet' });

const host = useNsVueHost();
const router = useRouter();
const stackRouter = useOptionalStackRouter();
const store = usePodcastStore();

const SPEED_CYCLE = [0.8, 1.0, 1.25, 1.5, 1.75, 2.0] as const;

const sheetRootRef = shallowRef<NsVueElement | null>(null);
const artworkFrameRef = shallowRef<NsVueElement | null>(null);
const transportRowRef = shallowRef<NsVueElement | null>(null);
const playBtnRef = shallowRef<NsVueElement | null>(null);
const favBtnRef = shallowRef<NsVueElement | null>(null);
let entranceHandles: AnimationHandle<NodeId>[] = [];
let detachArtworkDoubleTap: (() => void) | null = null;

const palette = computed(() => store.palette.value);
const track = computed(() => store.currentTrack.value);
const accent = computed(() => store.activeAccent.value);
const favorited = computed(() => (track.value ? store.isFavorite(track.value.id) : false));

// Intercept Android hardware Back to close Sleep Sheet or Full Player Sheet first
useNativeScriptBack(() => {
  if (store.sleepSheetOpen.value) {
    store.closeSleepSheet();
    return true;
  }
  if (store.playerExpanded.value) {
    store.closePlayerSheet();
    return true;
  }
  return false;
});

onMounted(() => {
  if (!host) return;
  const targetArtScale = store.isPlaying.value ? 1.04 : 0.9;
  entranceHandles = animateBatch(host, [
    {
      el: sheetRootRef.value,
      spec: {
        ...SPRING_SHEET,
        fill: 'forwards',
        from: { translateY: 220, opacity: 0.4 },
        to: { translateY: 0, opacity: 1 },
      },
    },
    {
      el: artworkFrameRef.value,
      spec: {
        ...SPRING_BOUNCY,
        delayMs: 55,
        fill: 'forwards',
        from: { scaleX: 0.82, scaleY: 0.82, opacity: 0.2 },
        to: { scaleX: targetArtScale, scaleY: targetArtScale, opacity: 1 },
      },
    },
    {
      el: transportRowRef.value,
      spec: {
        ...SPRING_SNAPPY,
        delayMs: 95,
        fill: 'both',
        from: { translateY: 26, opacity: 0 },
        to: { translateY: 0, opacity: 1 },
      },
    },
  ]);

  // Native 0xA8 double-tap gesture on the 268dp hero album artwork -> Play/Pause with SPRING_BOUNCY recoil!
  if (artworkFrameRef.value) {
    detachArtworkDoubleTap = attachDoubleTap(host, artworkFrameRef.value.id, () => {
      const willPlay = !store.isPlaying.value;
      animateElement(host, artworkFrameRef.value, {
        ...SPRING_BOUNCY,
        fill: 'forwards',
        from: { scaleX: 0.92, scaleY: 0.92 },
        to: { scaleX: willPlay ? 1.04 : 0.9, scaleY: willPlay ? 1.04 : 0.9 },
      });
      store.togglePlayPause();
      store.showToast(willPlay ? 'Playing' : 'Paused');
    });
    host.flush();
  }
});

// Signature Apple Podcasts / Spotify artwork scale spring (0.90 <-> 1.04) on play/pause!
watch(
  () => store.isPlaying.value,
  (playing) => {
    animateElement(host, artworkFrameRef.value, {
      ...SPRING_BOUNCY,
      fill: 'forwards',
      from: { scaleX: playing ? 0.9 : 1.04, scaleY: playing ? 0.9 : 1.04 },
      to: { scaleX: playing ? 1.04 : 0.9, scaleY: playing ? 1.04 : 0.9 },
    });
  },
  { flush: 'post' },
);

onUnmounted(() => {
  detachArtworkDoubleTap?.();
  detachArtworkDoubleTap = null;
  for (const h of entranceHandles) h.cancel({ commit: true });
  host?.kernel.flush();
});

const scrubPosition = computed<number>({
  get: () => store.positionSec.value,
  set: (val: number) => {
    store.seekTo(val);
  },
});

const speedValue = computed<number>({
  get: () => store.playbackRate.value,
  set: (val: number) => {
    store.setPlaybackRate(val);
  },
});

const remainingLabel = computed(() => {
  if (!track.value) return '0:00';
  if (track.value.isLive) return 'ON AIR';
  const rem = Math.max(0, store.durationSec.value - store.positionSec.value);
  return `-${formatDuration(rem)}`;
});

const speedLabel = computed(() => `${store.playbackRate.value.toFixed(2).replace(/\.00$/, '.0')}x`);

const sleepLabel = computed(() => {
  if (!store.settings.sleepTimerEnabled || store.sleepTimerRemainingSec.value === null) {
    return 'Sleep';
  }
  return formatDuration(store.sleepTimerRemainingSec.value);
});

function onPlayPauseTap(): void {
  animateElement(host, playBtnRef.value, {
    ...SPRING_BOUNCY,
    fill: 'forwards',
    from: { scaleX: 0.85, scaleY: 0.85 },
    to: { scaleX: 1, scaleY: 1 },
  });
  store.togglePlayPause();
}

function cycleSpeed(): void {
  const cur = store.playbackRate.value;
  const next = SPEED_CYCLE.find((s) => s > cur + 0.02) ?? SPEED_CYCLE[0]!;
  store.setPlaybackRate(next);
  store.showToast(`Playback speed ${next}x`);
}

function onFavoriteTap(): void {
  animateElement(host, favBtnRef.value, {
    ...SPRING_BOUNCY,
    fill: 'forwards',
    from: { scaleX: 0.72, scaleY: 0.72 },
    to: { scaleX: 1, scaleY: 1 },
  });
  store.toggleFavorite(track.value);
}

function openQueueTab(): void {
  store.closePlayerSheet();
  if (stackRouter && stackRouter.depth.value > 0) {
    stackRouter.clearHistory({ keepActive: false });
  }
  void router.push('/queue');
}
</script>

<template>
  <View
    id="full-player-sheet"
    ref="sheetRootRef"
    class="sheet-root"
    :style="{ backgroundColor: palette.canvas }"
  >
    <!-- Tinted ambient top backdrop -->
    <View class="ambient-glow" :style="{ backgroundColor: withAlpha(accent, 0.14) }" />

    <View class="handle-pill" :style="{ backgroundColor: palette.border }" />

    <View class="sheet-header">
      <View
        id="sheet-collapse-btn"
        class="icon-circle-btn"
        :style="{ backgroundColor: palette.cardElevated }"
        role="button"
        aria-label="Collapse player"
        @tap="store.closePlayerSheet()"
      >
        <Image
          src="res://ic_chevron_down"
          stretch="aspectFit"
          :tintColor="palette.textPrimary"
          class="header-icon"
        />
      </View>

      <View class="status-pill" :style="{ backgroundColor: withAlpha(accent, 0.16) }">
        <EqualizerBars :playing="store.isPlaying.value" :color="accent" :bars="5" :height="14" />
        <Label class="status-pill-text" :style="{ color: accent }">
          {{ track?.isLive ? 'LIVE RADIO' : 'NOW PLAYING' }}
        </Label>
      </View>

      <View
        id="sheet-queue-jump-btn"
        class="icon-circle-btn"
        :style="{ backgroundColor: palette.cardElevated }"
        role="button"
        aria-label="Open queue"
        @tap="openQueueTab"
      >
        <Image
          src="res://ic_queue"
          stretch="aspectFit"
          :tintColor="palette.textPrimary"
          class="header-icon"
        />
      </View>
    </View>

    <ScrollView class="sheet-scroll">
      <View v-if="track" class="sheet-body">
        <!-- 268x268 Hero Album Artwork (scales 0.90 <-> 1.04 via SPRING_BOUNCY) -->
        <View class="artwork-stage">
          <View
            id="sheet-artwork-frame"
            ref="artworkFrameRef"
            class="artwork-frame"
            :style="{
              backgroundColor: withAlpha(accent, 0.2),
              borderColor: withAlpha(accent, 0.45),
            }"
          >
            <Image
              id="sheet-artwork-image"
              :src="track.artworkUrl"
              stretch="aspectFill"
              :clip="true"
              :borderRadius="24"
              class="artwork-img"
            />
          </View>
        </View>

        <View class="track-titles">
          <Label
            id="sheet-track-title"
            class="track-title"
            :maxLines="2"
            :style="{ color: palette.textPrimary }"
          >
            {{ track.title }}
          </Label>
          <Label
            class="track-subtitle"
            :maxLines="1"
            :style="{ color: accent }"
          >
            {{ track.subtitle }}
          </Label>
        </View>

        <!-- Native Scrub Slider (v-model) -->
        <View class="scrub-section">
          <Slider
            id="player-scrub-slider"
            v-model="scrubPosition"
            :min="0"
            :max="Math.max(1, store.durationSec.value)"
            :step="1"
            :enabled="!track.isLive"
            :color="accent"
            aria-label="Playback scrub bar"
            class="scrub-slider"
          />
          <View class="time-row">
            <Label id="sheet-elapsed-time" class="time-text" :style="{ color: palette.textSecondary }">
              {{ formatDuration(store.positionSec.value) }}
            </Label>
            <Label class="time-text" :style="{ color: track.isLive ? palette.liveRed : palette.textSecondary }">
              {{ remainingLabel }}
            </Label>
          </View>
        </View>

        <!-- Transport Deck with Vector Drawables -->
        <View ref="transportRowRef" class="transport-row">
          <View
            id="player-prev-btn"
            class="transport-btn"
            :style="{ backgroundColor: palette.card }"
            role="button"
            aria-label="Previous track"
            @tap="store.previousTrack()"
          >
            <Image
              src="res://ic_skip_prev"
              stretch="aspectFit"
              :tintColor="palette.textPrimary"
              class="transport-icon"
            />
          </View>

          <View
            id="player-back15-btn"
            class="transport-btn"
            :style="{ backgroundColor: palette.card }"
            role="button"
            aria-label="Rewind 15 seconds"
            @tap="store.skipBy(-15)"
          >
            <Image
              src="res://ic_replay_15"
              stretch="aspectFit"
              :tintColor="palette.textPrimary"
              class="transport-icon"
            />
          </View>

          <View
            id="player-play-pause-btn"
            ref="playBtnRef"
            class="transport-primary"
            :style="{ backgroundColor: accent }"
            role="button"
            :aria-label="store.isPlaying.value ? 'Pause' : 'Play'"
            @tap="onPlayPauseTap"
          >
            <Image
              :src="store.isPlaying.value ? 'res://ic_pause' : 'res://ic_play'"
              stretch="aspectFit"
              tintColor="#0A0B0F"
              class="transport-primary-icon"
            />
          </View>

          <View
            id="player-fwd30-btn"
            class="transport-btn"
            :style="{ backgroundColor: palette.card }"
            role="button"
            aria-label="Forward 30 seconds"
            @tap="store.skipBy(30)"
          >
            <Image
              src="res://ic_forward_30"
              stretch="aspectFit"
              :tintColor="palette.textPrimary"
              class="transport-icon"
            />
          </View>

          <View
            id="player-next-btn"
            class="transport-btn"
            :style="{ backgroundColor: palette.card }"
            role="button"
            aria-label="Next track"
            @tap="store.nextTrack()"
          >
            <Image
              src="res://ic_skip_next"
              stretch="aspectFit"
              :tintColor="palette.textPrimary"
              class="transport-icon"
            />
          </View>
        </View>

        <!-- Utility Deck: Speed Cycle, Sleep Timer ActionSheet, Favorite CelebrationFx -->
        <View class="utility-row">
          <View
            id="player-speed-cycle-btn"
            class="utility-pill"
            :style="{ backgroundColor: palette.card, borderColor: palette.border }"
            role="button"
            @tap="cycleSpeed"
          >
            <Image src="res://ic_speed" stretch="aspectFit" :tintColor="palette.accentSecondary" class="utility-icon" />
            <Label id="player-speed-readout" class="utility-text" :style="{ color: palette.textPrimary }">
              {{ speedLabel }}
            </Label>
          </View>

          <View
            id="player-sleep-sheet-btn"
            class="utility-pill"
            :style="{
              backgroundColor: palette.card,
              borderColor: store.settings.sleepTimerEnabled ? palette.amber : palette.border,
            }"
            role="button"
            @tap="store.openSleepSheet()"
          >
            <Image
              src="res://ic_timer"
              stretch="aspectFit"
              :tintColor="store.settings.sleepTimerEnabled ? palette.amber : palette.textSecondary"
              class="utility-icon"
            />
            <Label
              class="utility-text"
              :style="{ color: store.settings.sleepTimerEnabled ? palette.amber : palette.textPrimary }"
            >
              {{ sleepLabel }}
            </Label>
          </View>

          <View
            id="player-favorite-btn"
            ref="favBtnRef"
            class="utility-pill"
            :style="{
              backgroundColor: favorited ? withAlpha('#F43F5E', 0.16) : palette.card,
              borderColor: favorited ? '#F43F5E' : palette.border,
            }"
            role="button"
            @tap="onFavoriteTap"
          >
            <Image
              :src="favorited ? 'res://ic_heart_filled' : 'res://ic_heart'"
              stretch="aspectFit"
              :tintColor="favorited ? '#F43F5E' : palette.textSecondary"
              class="utility-icon"
            />
            <Label class="utility-text" :style="{ color: favorited ? '#F43F5E' : palette.textPrimary }">
              {{ favorited ? 'Saved' : 'Like' }}
            </Label>
          </View>
        </View>

        <!-- Fine-grained Playback Speed Slider (v-model 0.5x - 2.0x) -->
        <View
          class="speed-card"
          :style="{ backgroundColor: palette.card, borderColor: palette.border }"
        >
          <View class="speed-header">
            <Label class="speed-label" :style="{ color: palette.textSecondary }">
              FINE SPEED CONTROL
            </Label>
            <Label class="speed-range" :style="{ color: palette.accentSecondary }">
              0.5x – 2.0x
            </Label>
          </View>
          <Slider
            id="player-speed-slider"
            v-model="speedValue"
            :min="0.5"
            :max="2.0"
            :step="0.05"
            :color="palette.accentSecondary"
            aria-label="Playback speed slider"
            class="speed-slider"
          />
        </View>
      </View>
    </ScrollView>
  </View>
</template>

<style scoped>
.sheet-root {
  display: flex;
  flex-direction: column;
  width: 100%;
  height: 100%;
  min-height: 0;
  overflow: hidden;
  padding-top: 12px;
  gap: 10px;
}

.ambient-glow {
  position: absolute;
  left: 0;
  top: 0;
  right: 0;
  height: 380px;
}

.handle-pill {
  width: 40px;
  height: 4px;
  border-radius: 2px;
  align-self: center;
  flex-shrink: 0;
}

.sheet-header {
  display: flex;
  flex-direction: row;
  align-items: center;
  justify-content: space-between;
  flex-shrink: 0;
  height: 42px;
  padding: 0 18px;
}

.icon-circle-btn {
  width: 38px;
  height: 38px;
  border-radius: 19px;
  align-items: center;
  justify-content: center;
}

.header-icon {
  width: 20px;
  height: 20px;
}

.status-pill {
  display: flex;
  flex-direction: row;
  align-items: center;
  padding: 6px 12px;
  border-radius: 16px;
  gap: 8px;
}

.status-pill-text {
  font-size: 11px;
  font-weight: bold;
}

.sheet-scroll {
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

.sheet-body {
  display: flex;
  flex-direction: column;
  align-items: center;
  flex-shrink: 0;
  width: 100%;
  padding: 0 18px 36px 18px;
  gap: 16px;
}

.artwork-stage {
  width: 100%;
  height: 288px;
  flex-shrink: 0;
  align-items: center;
  justify-content: center;
}

.artwork-frame {
  width: 268px;
  height: 268px;
  border-radius: 24px;
  border-width: 1.5px;
  box-shadow: 0 12px 28px rgba(0, 0, 0, 0.42);
  overflow: hidden;
}

.artwork-img {
  width: 268px;
  height: 268px;
  border-radius: 24px;
}

.track-titles {
  display: flex;
  flex-direction: column;
  width: 100%;
  gap: 4px;
}

.track-title {
  font-size: 20px;
  font-weight: bold;
  text-align: center;
}

.track-subtitle {
  font-size: 13px;
  font-weight: bold;
  text-align: center;
}

.scrub-section {
  display: flex;
  flex-direction: column;
  width: 100%;
  gap: 4px;
}

.scrub-slider {
  width: 100%;
  height: 36px;
}

.time-row {
  display: flex;
  flex-direction: row;
  justify-content: space-between;
  width: 100%;
}

.time-text {
  font-size: 12px;
  font-weight: bold;
}

.transport-row {
  display: flex;
  flex-direction: row;
  align-items: center;
  justify-content: space-between;
  width: 100%;
  padding: 4px 6px;
  gap: 10px;
}

.transport-btn {
  width: 48px;
  height: 48px;
  border-radius: 24px;
  align-items: center;
  justify-content: center;
}

.transport-icon {
  width: 24px;
  height: 24px;
}

.transport-primary {
  width: 68px;
  height: 68px;
  border-radius: 34px;
  align-items: center;
  justify-content: center;
}

.transport-primary-icon {
  width: 30px;
  height: 30px;
}

.utility-row {
  display: flex;
  flex-direction: row;
  width: 100%;
  gap: 8px;
}

.utility-pill {
  display: flex;
  flex-direction: row;
  align-items: center;
  justify-content: center;
  flex-grow: 1;
  height: 42px;
  border-radius: 12px;
  border-width: 1px;
  gap: 6px;
}

.utility-icon {
  width: 18px;
  height: 18px;
}

.utility-text {
  font-size: 12px;
  font-weight: bold;
}

.speed-card {
  display: flex;
  flex-direction: column;
  flex-shrink: 0;
  width: 100%;
  padding: 12px 14px;
  border-radius: 14px;
  border-width: 1px;
  gap: 6px;
}

.speed-header {
  display: flex;
  flex-direction: row;
  justify-content: space-between;
  align-items: center;
}

.speed-label {
  font-size: 10px;
  font-weight: bold;
}

.speed-range {
  font-size: 11px;
  font-weight: bold;
}

.speed-slider {
  width: 100%;
  height: 34px;
}
</style>
