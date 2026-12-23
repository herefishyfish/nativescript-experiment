<script setup lang="ts">
import { computed, onMounted, shallowRef } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { useNsVueHost, type NsVueElement } from '@ns-experiment/vue';
import { episodeToTrack, formatDuration } from '../models/podcast.js';
import { SPRING_SCREEN, animateElement } from '../services/animations.js';
import { usePodcastStore } from '../services/store.js';
import { withAlpha } from '../services/theme.js';

defineOptions({ name: 'EpisodeDetailScreen' });

const host = useNsVueHost();
const route = useRoute();
const router = useRouter();
const store = usePodcastStore();

const screenRootRef = shallowRef<NsVueElement | null>(null);
const palette = computed(() => store.palette.value);

const showId = computed(() => String(route.params.showId ?? ''));
const episodeId = computed(() => String(route.params.episodeId ?? ''));
const episode = computed(() => store.getEpisodeById(showId.value, episodeId.value));
const epAccent = computed(() => episode.value?.accentColor ?? palette.value.accent);
const favorited = computed(() => (episode.value ? store.isFavorite(episode.value.id) : false));

onMounted(() => {
  animateElement(host, screenRootRef.value, {
    ...SPRING_SCREEN,
    fill: 'forwards',
    from: { translateX: 28, opacity: 0.4 },
    to: { translateX: 0, opacity: 1 },
  });
});

function playNow(): void {
  if (!episode.value) return;
  store.playEpisode(episode.value, true);
  store.openPlayerSheet();
}

function playNext(): void {
  if (!episode.value) return;
  store.playNext(episode.value);
}

function addToQueue(): void {
  if (!episode.value) return;
  store.enqueue(episode.value);
}

function toggleFav(): void {
  if (!episode.value) return;
  store.toggleFavorite(episodeToTrack(episode.value));
}
</script>

<template>
  <View
    id="episode-detail-screen"
    ref="screenRootRef"
    class="screen-root"
    :style="{ backgroundColor: palette.canvas }"
  >
    <View
      class="topbar"
      :style="{ backgroundColor: palette.surface, borderColor: palette.border }"
    >
      <View
        id="episode-back-btn"
        class="nav-btn"
        :style="{ backgroundColor: palette.cardElevated }"
        role="button"
        aria-label="Go back"
        @tap="router.back()"
      >
        <Image src="res://ic_back" stretch="aspectFit" :tintColor="palette.textPrimary" class="nav-icon" />
      </View>

      <Label class="topbar-title" :style="{ color: palette.textPrimary }">Episode Details</Label>

      <View
        id="episode-fav-btn"
        class="nav-btn"
        :style="{ backgroundColor: favorited ? withAlpha('#F43F5E', 0.18) : palette.cardElevated }"
        role="button"
        aria-label="Favorite episode"
        @tap="toggleFav"
      >
        <Image
          :src="favorited ? 'res://ic_heart_filled' : 'res://ic_heart'"
          stretch="aspectFit"
          :tintColor="favorited ? '#F43F5E' : palette.textSecondary"
          class="nav-icon"
        />
      </View>
    </View>

    <ScrollView class="screen-scroll">
      <View v-if="episode" class="screen-body">
        <View class="ep-hero">
          <Image
            :src="episode.artworkUrl"
            stretch="aspectFill"
            :clip="true"
            :borderRadius="16"
            class="ep-art"
          />
          <View class="ep-hero-meta">
            <Label class="show-name" :style="{ color: epAccent }">{{ episode.showTitle }}</Label>
            <Label id="episode-detail-title" class="ep-title" :style="{ color: palette.textPrimary }">
              {{ episode.title }}
            </Label>
            <Label class="ep-meta" :style="{ color: palette.textSecondary }">
              {{ episode.publishedAt }} · {{ formatDuration(episode.durationSec) }}
            </Label>
          </View>
        </View>

        <View class="cta-row">
          <View
            id="episode-play-btn"
            class="cta-primary"
            :style="{ backgroundColor: epAccent }"
            role="button"
            @tap="playNow"
          >
            <Image src="res://ic_play" stretch="aspectFit" tintColor="#0A0B0F" class="cta-icon" />
            <Label class="cta-primary-text">Play Episode</Label>
          </View>

          <View
            id="episode-play-next-btn"
            class="cta-secondary"
            :style="{ backgroundColor: palette.card, borderColor: palette.border }"
            role="button"
            @tap="playNext"
          >
            <Label class="cta-secondary-text" :style="{ color: palette.textPrimary }">
              Play Next
            </Label>
          </View>

          <View
            id="episode-enqueue-btn"
            class="cta-secondary"
            :style="{ backgroundColor: palette.card, borderColor: palette.border }"
            role="button"
            @tap="addToQueue"
          >
            <Image src="res://ic_plus" stretch="aspectFit" :tintColor="palette.textPrimary" class="cta-icon" />
            <Label class="cta-secondary-text" :style="{ color: palette.textPrimary }">Queue</Label>
          </View>
        </View>

        <View
          class="notes-card"
          :style="{ backgroundColor: palette.card, borderColor: palette.border }"
        >
          <Label class="notes-heading" :style="{ color: palette.textSecondary }">SHOW NOTES</Label>
          <Label class="notes-body" :style="{ color: palette.textPrimary }">
            {{ episode.description }}
          </Label>
        </View>
      </View>

      <View v-else class="not-found">
        <Label class="not-found-text" :style="{ color: palette.textMuted }">Episode not found.</Label>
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

.topbar {
  display: flex;
  flex-direction: row;
  align-items: center;
  flex-shrink: 0;
  height: 54px;
  padding: 0 12px;
  gap: 8px;
  border-bottom-width: 1px;
}

.nav-btn {
  width: 36px;
  height: 36px;
  border-radius: 18px;
  align-items: center;
  justify-content: center;
}

.nav-icon {
  width: 20px;
  height: 20px;
}

.topbar-title {
  flex-grow: 1;
  font-size: 15px;
  font-weight: bold;
  text-align: center;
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
  padding: 16px;
  gap: 14px;
  padding-bottom: 28px;
}

.ep-hero {
  display: flex;
  flex-direction: row;
  gap: 12px;
  align-items: center;
}

.ep-art {
  width: 100px;
  height: 100px;
  border-radius: 16px;
}

.ep-hero-meta {
  display: flex;
  flex-direction: column;
  flex-grow: 1;
  flex-shrink: 1;
  gap: 4px;
}

.show-name {
  font-size: 12px;
  font-weight: bold;
}

.ep-title {
  font-size: 18px;
  font-weight: bold;
}

.ep-meta {
  font-size: 12px;
}

.cta-row {
  display: flex;
  flex-direction: row;
  gap: 8px;
}

.cta-primary {
  display: flex;
  flex-direction: row;
  align-items: center;
  justify-content: center;
  flex-grow: 2;
  height: 44px;
  border-radius: 12px;
  gap: 6px;
}

.cta-primary-text {
  font-size: 13px;
  font-weight: bold;
  color: #0a0b0f;
}

.cta-secondary {
  display: flex;
  flex-direction: row;
  align-items: center;
  justify-content: center;
  flex-grow: 1;
  height: 44px;
  border-radius: 12px;
  border-width: 1px;
  gap: 4px;
}

.cta-secondary-text {
  font-size: 12px;
  font-weight: bold;
}

.cta-icon {
  width: 16px;
  height: 16px;
}

.notes-card {
  display: flex;
  flex-direction: column;
  padding: 16px;
  border-radius: 16px;
  border-width: 1px;
  gap: 8px;
}

.notes-heading {
  font-size: 11px;
  font-weight: bold;
}

.notes-body {
  font-size: 14px;
}

.not-found {
  padding: 24px;
  align-items: center;
}

.not-found-text {
  font-size: 14px;
}
</style>
