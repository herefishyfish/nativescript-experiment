<script setup lang="ts">
import { computed } from 'vue';
import { useRouter } from 'vue-router';
import { useOptionalStackRouter } from '@ns-experiment/vue';
import CollectionView from '../components/CollectionView.vue';
import {
  EPISODE_COLLECTION_TEMPLATES,
  type EpisodeListRow,
} from '../components/collection-templates.js';
import { formatDuration, type Episode, type PodcastShow } from '../models/podcast.js';
import { usePodcastStore } from '../services/store.js';
import { withAlpha } from '../services/theme.js';

defineOptions({ name: 'SubscriptionsScreen' });

const router = useRouter();
const stackRouter = useOptionalStackRouter();
const store = usePodcastStore();

const palette = computed(() => store.palette.value);
const accent = computed(() => store.activeAccent.value);

const episodeRows = computed<EpisodeListRow[]>(() =>
  store.subscribedEpisodes.value.map((ep) => ({
    _template: 'episode',
    id: ep.id,
    showId: ep.showId,
    title: ep.title,
    subtitle: ep.showTitle,
    meta: `${ep.publishedAt} · ${formatDuration(ep.durationSec)}`,
    artworkUrl: ep.artworkUrl,
    accentColor: ep.accentColor ?? accent.value,
    actionLabel: '+ Queue',
  })),
);

function openShow(show: PodcastShow): void {
  if (stackRouter) {
    stackRouter.push(`/show/${show.id}`, { id: show.id });
    return;
  }
  void router.push(`/show/${show.id}`);
}

function findEpisode(row: EpisodeListRow): Episode | undefined {
  return store.subscribedEpisodes.value.find((e) => e.id === row.id);
}

function playRow(row: EpisodeListRow): void {
  const ep = findEpisode(row);
  if (ep) store.playEpisode(ep, true);
}

function queueRow(row: EpisodeListRow): void {
  const ep = findEpisode(row);
  if (ep) store.enqueue(ep);
}
</script>

<template>
  <View
    id="subscriptions-screen"
    class="screen-root"
    :style="{ backgroundColor: palette.canvas }"
  >
    <View
      class="screen-header"
      :style="{ backgroundColor: palette.surface, borderColor: palette.border }"
    >
      <Label class="screen-title" :style="{ color: palette.textPrimary }">Library</Label>
      <Label class="screen-count" :style="{ color: accent }">
        {{ store.subscribedShows.value.length }} shows
      </Label>
    </View>

    <ScrollView class="screen-scroll">
      <View class="screen-body">
        <Label class="section-label" :style="{ color: palette.textSecondary }">
          FOLLOWED SHOWS
        </Label>

        <View class="shows-grid">
          <View
            v-for="show in store.subscribedShows.value"
            :id="`sub-show-${show.id}`"
            :key="show.id"
            class="sub-card"
            :style="{ backgroundColor: palette.card, borderColor: palette.border }"
            role="button"
            @tap="openShow(show)"
          >
            <View class="sub-art-wrap" :style="{ backgroundColor: withAlpha(show.accentColor, 0.2) }">
              <Image
                :src="show.artworkUrl"
                stretch="aspectFill"
                :clip="true"
                :borderRadius="10"
                class="sub-art"
              />
            </View>
            <Label class="sub-title" :maxLines="1" :style="{ color: palette.textPrimary }">
              {{ show.title }}
            </Label>
            <Label class="sub-author" :maxLines="1" :style="{ color: palette.textMuted }">
              {{ show.author }}
            </Label>
          </View>
        </View>

        <Label class="section-label" :style="{ color: palette.textSecondary }">
          LATEST EPISODES
        </Label>

        <CollectionView
          id="subscriptions-episodes-cv"
          :items="episodeRows"
          :templates="EPISODE_COLLECTION_TEMPLATES"
          :backgroundColor="palette.canvas"
          @itemTap="(ev) => ev.item && playRow(ev.item)"
          @itemAction="(ev) => ev.item && queueRow(ev.item)"
        >
          <template #item="{ item }">
            <View
              class="ep-row"
              :style="{ backgroundColor: palette.card, borderColor: palette.border }"
            >
              <Image
                :src="item.artworkUrl"
                stretch="aspectFill"
                :clip="true"
                :borderRadius="10"
                class="ep-thumb"
              />
              <View class="ep-info">
                <Label class="ep-title" :maxLines="1" :style="{ color: palette.textPrimary }">
                  {{ item.title }}
                </Label>
                <Label class="ep-sub" :maxLines="1" :style="{ color: palette.textSecondary }">
                  {{ item.subtitle }}
                </Label>
                <Label class="ep-meta" :style="{ color: palette.textMuted }">{{ item.meta }}</Label>
              </View>
              <View
                class="ep-queue-btn"
                :style="{ backgroundColor: palette.cardElevated }"
                role="button"
                aria-label="Add to queue"
                @tap="queueRow(item)"
              >
                <Image src="res://ic_plus" stretch="aspectFit" :tintColor="accent" class="ep-q-icon" />
              </View>
            </View>
          </template>
          <template #empty>
            <Label class="empty-note" :style="{ color: palette.textMuted }">
              Subscribe to shows in Discover to populate your feed.
            </Label>
          </template>
        </CollectionView>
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

.screen-count {
  font-size: 12px;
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

.section-label {
  font-size: 11px;
  font-weight: bold;
}

.shows-grid {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  flex-shrink: 0;
  gap: 8px;
  width: 100%;
}

.sub-card {
  display: flex;
  flex-direction: column;
  padding: 6px;
  border-radius: 14px;
  border-width: 1px;
  gap: 4px;
}

.sub-art-wrap {
  width: 100%;
  height: 92px;
  border-radius: 10px;
  overflow: hidden;
}

.sub-art {
  width: 100%;
  height: 92px;
  border-radius: 10px;
}

.sub-title {
  font-size: 11px;
  font-weight: bold;
}

.sub-author {
  font-size: 10px;
}

.ep-row {
  display: flex;
  flex-direction: row;
  align-items: center;
  padding: 10px;
  border-radius: 14px;
  border-width: 1px;
  gap: 10px;
}

.ep-thumb {
  width: 50px;
  height: 50px;
  border-radius: 10px;
}

.ep-info {
  display: flex;
  flex-direction: column;
  flex-grow: 1;
  flex-shrink: 1;
  gap: 2px;
}

.ep-title {
  font-size: 13px;
  font-weight: bold;
}

.ep-sub {
  font-size: 11px;
}

.ep-meta {
  font-size: 10px;
}

.ep-queue-btn {
  width: 36px;
  height: 36px;
  border-radius: 18px;
  align-items: center;
  justify-content: center;
}

.ep-q-icon {
  width: 18px;
  height: 18px;
}

.empty-note {
  font-size: 13px;
  text-align: center;
}
</style>
