<script setup lang="ts">
import { computed, shallowRef } from 'vue';
import { useNsVueHost, type NsVueElement } from '@ns-experiment/vue';
import { formatDuration } from '../models/podcast.js';
import { SPRING_BOUNCY, animateElement } from '../services/animations.js';
import { usePodcastStore } from '../services/store.js';
import { withAlpha } from '../services/theme.js';
import EqualizerBars from './EqualizerBars.vue';

defineOptions({ name: 'MiniPlayerBar' });

const host = useNsVueHost();
const store = usePodcastStore();
const playBtnRef = shallowRef<NsVueElement | null>(null);

const palette = computed(() => store.palette.value);
const track = computed(() => store.currentTrack.value);
const accent = computed(() => store.activeAccent.value);

const progressWidth = computed(() => `${Math.round(store.progressRatio.value * 100)}%`);

const subtitleLine = computed(() => {
  if (!track.value) return '';
  if (track.value.isLive) return track.value.subtitle;
  return `${track.value.subtitle} · ${formatDuration(store.positionSec.value)}`;
});

function onTogglePlay(): void {
  animateElement(host, playBtnRef.value, {
    ...SPRING_BOUNCY,
    fill: 'forwards',
    from: { scaleX: 0.84, scaleY: 0.84 },
    to: { scaleX: 1, scaleY: 1 },
  });
  store.togglePlayPause();
}

function onExpand(): void {
  store.openPlayerSheet();
}
</script>

<template>
  <View
    v-if="track"
    id="mini-player-bar"
    class="mini-shell"
    :style="{
      backgroundColor: palette.surface,
      borderColor: palette.border,
    }"
  >
    <View
      class="mini-card"
      :style="{
        backgroundColor: palette.cardElevated,
        borderColor: withAlpha(accent, 0.35),
      }"
    >
      <View class="progress-track" :style="{ backgroundColor: palette.border }">
        <View
          class="progress-fill"
          :style="{
            width: track.isLive ? '100%' : progressWidth,
            backgroundColor: accent,
          }"
        />
      </View>

      <View class="mini-row">
        <View
          id="mini-player-expand"
          class="mini-info-tap"
          role="button"
          aria-label="Open full screen player"
          @tap="onExpand"
        >
          <View class="mini-art-wrap" :style="{ backgroundColor: withAlpha(accent, 0.25) }">
            <Image
              id="mini-player-artwork"
              :src="track.artworkUrl"
              stretch="aspectFill"
              :clip="true"
              :borderRadius="10"
              class="mini-art-img"
            />
          </View>

          <View class="mini-meta">
            <View class="mini-title-row">
              <EqualizerBars :playing="store.isPlaying.value" :color="accent" :bars="3" :height="13" />
              <Label
                id="mini-player-title"
                class="mini-title"
                :maxLines="1"
                :style="{ color: palette.textPrimary }"
              >
                {{ track.title }}
              </Label>
            </View>
            <Label
              class="mini-subtitle"
              :maxLines="1"
              :style="{ color: palette.textSecondary }"
            >
              {{ subtitleLine }}
            </Label>
          </View>
        </View>

        <View
          id="mini-player-toggle"
          ref="playBtnRef"
          class="mini-play-btn"
          :style="{ backgroundColor: accent }"
          role="button"
          :aria-label="store.isPlaying.value ? 'Pause playback' : 'Play playback'"
          @tap="onTogglePlay"
        >
          <Image
            :src="store.isPlaying.value ? 'res://ic_pause' : 'res://ic_play'"
            stretch="aspectFit"
            tintColor="#0A0B0F"
            class="mini-play-icon"
          />
        </View>
      </View>
    </View>
  </View>
</template>

<style scoped>
.mini-shell {
  width: 100%;
  flex-shrink: 0;
  padding: 6px 10px 4px 10px;
  border-top-width: 1px;
}

.mini-card {
  display: flex;
  flex-direction: column;
  width: 100%;
  border-radius: 14px;
  border-width: 1px;
  overflow: hidden;
}

.progress-track {
  width: 100%;
  height: 2px;
  overflow: hidden;
}

.progress-fill {
  height: 2px;
}

.mini-row {
  display: flex;
  flex-direction: row;
  align-items: center;
  height: 58px;
  padding: 6px 10px;
  gap: 10px;
}

.mini-info-tap {
  display: flex;
  flex-direction: row;
  align-items: center;
  flex-grow: 1;
  flex-shrink: 1;
  gap: 10px;
}

.mini-art-wrap {
  width: 44px;
  height: 44px;
  border-radius: 10px;
  overflow: hidden;
}

.mini-art-img {
  width: 44px;
  height: 44px;
  border-radius: 10px;
}

.mini-meta {
  display: flex;
  flex-direction: column;
  flex-grow: 1;
  flex-shrink: 1;
  gap: 3px;
}

.mini-title-row {
  display: flex;
  flex-direction: row;
  align-items: center;
  gap: 6px;
}

.mini-title {
  flex-grow: 1;
  flex-shrink: 1;
  font-size: 13px;
  font-weight: bold;
  height: 18px;
}

.mini-subtitle {
  font-size: 11px;
  height: 15px;
}

.mini-play-btn {
  width: 40px;
  height: 40px;
  border-radius: 20px;
  align-items: center;
  justify-content: center;
}

.mini-play-icon {
  width: 20px;
  height: 20px;
}
</style>
