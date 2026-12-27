<script setup lang="ts">
import { computed } from 'vue';
import CollectionView from '../components/CollectionView.vue';
import EqualizerBars from '../components/EqualizerBars.vue';
import {
  EPISODE_COLLECTION_TEMPLATES,
  type QueueListRow,
} from '../components/collection-templates.js';
import { formatDuration } from '../models/podcast.js';
import { usePodcastStore } from '../services/store.js';
import { withAlpha } from '../services/theme.js';

defineOptions({ name: 'QueueScreen' });

const store = usePodcastStore();
const palette = computed(() => store.palette.value);
const accent = computed(() => store.activeAccent.value);

const queueRows = computed<QueueListRow[]>(() =>
  store.queue.value.map((track) => ({
    _template: 'queue',
    id: track.id,
    title: track.title,
    subtitle: track.subtitle,
    durationLabel: track.isLive ? 'LIVE' : formatDuration(track.durationSec),
    artworkUrl: track.artworkUrl,
    accentColor: track.accentColor,
  })),
);

function playFromQueue(index: number): void {
  const track = store.queue.value[index];
  if (!track) return;
  store.removeFromQueue(track.id);
  store.playTrack(track, true);
}

function removeRow(trackId: string): void {
  store.removeFromQueue(trackId);
}
</script>

<template>
  <View
    id="queue-screen"
    class="screen-root"
    :style="{ backgroundColor: palette.canvas }"
  >
    <View
      class="screen-header"
      :style="{ backgroundColor: palette.surface, borderColor: palette.border }"
    >
      <Label class="screen-title" :style="{ color: palette.textPrimary }">Up Next Queue</Label>
      <View
        v-if="store.queue.value.length > 0"
        id="queue-clear-btn"
        class="clear-btn"
        :style="{ backgroundColor: withAlpha(palette.liveRed, 0.14) }"
        role="button"
        @tap="store.clearQueue()"
      >
        <Image src="res://ic_trash" stretch="aspectFit" :tintColor="palette.liveRed" class="clear-icon" />
        <Label class="clear-text" :style="{ color: palette.liveRed }">Clear</Label>
      </View>
    </View>

    <ScrollView class="screen-scroll">
      <View class="screen-body">
        <Label class="section-label" :style="{ color: palette.textSecondary }">NOW PLAYING</Label>

        <View
          v-if="store.currentTrack.value"
          id="queue-now-playing"
          class="now-card"
          :style="{
            backgroundColor: palette.cardElevated,
            borderColor: withAlpha(accent, 0.55),
          }"
          role="button"
          @tap="store.openPlayerSheet()"
        >
          <Image
            :src="store.currentTrack.value.artworkUrl"
            stretch="aspectFill"
            :clip="true"
            :borderRadius="10"
            class="now-art"
          />
          <View class="now-info">
            <View class="now-title-row">
              <EqualizerBars :playing="store.isPlaying.value" :color="accent" :bars="3" :height="13" />
              <Label class="now-title" :maxLines="1" :style="{ color: palette.textPrimary }">
                {{ store.currentTrack.value.title }}
              </Label>
            </View>
            <Label class="now-sub" :maxLines="1" :style="{ color: palette.textSecondary }">
              {{ store.currentTrack.value.subtitle }}
            </Label>
          </View>

          <View
            id="queue-skip-next-btn"
            class="next-btn"
            :style="{ backgroundColor: accent }"
            role="button"
            aria-label="Skip to next track"
            @tap="store.nextTrack()"
          >
            <Image src="res://ic_skip_next" stretch="aspectFit" tintColor="#0A0B0F" class="next-icon" />
          </View>
        </View>

        <Label class="section-label" :style="{ color: palette.textSecondary }">
          UP NEXT ({{ store.queue.value.length }})
        </Label>

        <CollectionView
          id="queue-collection-view"
          :items="queueRows"
          :templates="EPISODE_COLLECTION_TEMPLATES"
          :backgroundColor="palette.canvas"
          @itemTap="(ev) => playFromQueue(ev.index)"
          @itemAction="(ev) => ev.item && removeRow(ev.item.id)"
        >
          <template #item="{ item, index }">
            <View
              :id="`queue-item-${index}`"
              class="q-row"
              :style="{ backgroundColor: palette.card, borderColor: palette.border }"
            >
              <Image
                :src="item.artworkUrl"
                stretch="aspectFill"
                :clip="true"
                :borderRadius="8"
                class="q-art"
              />
              <View class="q-meta">
                <Label class="q-title" :maxLines="1" :style="{ color: palette.textPrimary }">
                  {{ item.title }}
                </Label>
                <Label class="q-sub" :maxLines="1" :style="{ color: palette.textSecondary }">
                  {{ item.subtitle }} · {{ item.durationLabel }}
                </Label>
              </View>
              <View class="q-actions">
                <View
                  v-if="index > 0"
                  :id="`queue-up-${index}`"
                  class="q-act-btn"
                  :style="{ backgroundColor: palette.cardElevated }"
                  role="button"
                  aria-label="Move item up"
                  @tap="store.moveQueueItem(index, index - 1)"
                >
                  <Image src="res://ic_arrow_up" stretch="aspectFit" :tintColor="palette.textPrimary" class="q-act-icon" />
                </View>
                <View
                  v-if="index < store.queue.value.length - 1"
                  :id="`queue-down-${index}`"
                  class="q-act-btn"
                  :style="{ backgroundColor: palette.cardElevated }"
                  role="button"
                  aria-label="Move item down"
                  @tap="store.moveQueueItem(index, index + 1)"
                >
                  <Image src="res://ic_arrow_down" stretch="aspectFit" :tintColor="palette.textPrimary" class="q-act-icon" />
                </View>
                <View
                  :id="`queue-remove-${index}`"
                  class="q-act-btn"
                  :style="{ backgroundColor: withAlpha(palette.liveRed, 0.14) }"
                  role="button"
                  aria-label="Remove from queue"
                  @tap="removeRow(item.id)"
                >
                  <Image src="res://ic_close" stretch="aspectFit" :tintColor="palette.liveRed" class="q-act-icon" />
                </View>
              </View>
            </View>
          </template>
          <template #empty>
            <Label id="queue-empty-label" class="empty-label" :style="{ color: palette.textMuted }">
              Your queue is empty. Add episodes from Discover or Show pages.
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

.clear-btn {
  display: flex;
  flex-direction: row;
  align-items: center;
  padding: 6px 10px;
  border-radius: 10px;
  gap: 5px;
}

.clear-icon {
  width: 15px;
  height: 15px;
}

.clear-text {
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

.now-card {
  display: flex;
  flex-direction: row;
  align-items: center;
  padding: 12px;
  border-radius: 16px;
  border-width: 1.5px;
  gap: 10px;
}

.now-art {
  width: 52px;
  height: 52px;
  border-radius: 10px;
}

.now-info {
  display: flex;
  flex-direction: column;
  flex-grow: 1;
  flex-shrink: 1;
  gap: 3px;
}

.now-title-row {
  display: flex;
  flex-direction: row;
  align-items: center;
  gap: 6px;
}

.now-title {
  flex-grow: 1;
  flex-shrink: 1;
  font-size: 14px;
  font-weight: bold;
}

.now-sub {
  font-size: 11px;
}

.next-btn {
  width: 38px;
  height: 38px;
  border-radius: 19px;
  align-items: center;
  justify-content: center;
}

.next-icon {
  width: 20px;
  height: 20px;
}

.q-row {
  display: flex;
  flex-direction: row;
  align-items: center;
  padding: 10px;
  border-radius: 14px;
  border-width: 1px;
  gap: 10px;
}

.q-art {
  width: 44px;
  height: 44px;
  border-radius: 8px;
}

.q-meta {
  display: flex;
  flex-direction: column;
  flex-grow: 1;
  flex-shrink: 1;
  gap: 2px;
}

.q-title {
  font-size: 13px;
  font-weight: bold;
}

.q-sub {
  font-size: 11px;
}

.q-actions {
  display: flex;
  flex-direction: row;
  gap: 4px;
}

.q-act-btn {
  width: 30px;
  height: 30px;
  border-radius: 8px;
  align-items: center;
  justify-content: center;
}

.q-act-icon {
  width: 16px;
  height: 16px;
}

.empty-label {
  font-size: 13px;
  text-align: center;
}
</style>
