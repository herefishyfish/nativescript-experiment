<script setup lang="ts">
import { computed, onMounted, ref, shallowRef, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { useNsVueHost, type NsVueElement } from '@ns-experiment/vue';
import CollectionView from '../components/CollectionView.vue';
import {
  EPISODE_COLLECTION_TEMPLATES,
  type EpisodeListRow,
} from '../components/collection-templates.js';
import { formatDuration, type Episode } from '../models/podcast.js';
import { SPRING_BOUNCY, SPRING_SCREEN, animateElement } from '../services/animations.js';
import { usePodcastStore } from '../services/store.js';
import { withAlpha } from '../services/theme.js';

defineOptions({ name: 'ShowDetailScreen' });

const host = useNsVueHost();
const route = useRoute();
const router = useRouter();
const store = usePodcastStore();
const refreshing = ref(false);

const screenRootRef = shallowRef<NsVueElement | null>(null);
const subBtnRef = shallowRef<NsVueElement | null>(null);

const palette = computed(() => store.palette.value);
const showId = computed(() => String(route.params.id ?? ''));
const show = computed(() => store.getShowById(showId.value));
const episodes = computed<Episode[]>(() => store.getEpisodesForShow(showId.value));
const subscribed = computed(() => store.isSubscribed(showId.value));
const showAccent = computed(() => show.value?.accentColor ?? palette.value.accent);

const episodeRows = computed<EpisodeListRow[]>(() =>
  episodes.value.map((ep) => ({
    _template: 'episode',
    id: ep.id,
    showId: ep.showId,
    title: ep.title,
    subtitle: ep.description,
    meta: `${ep.publishedAt} · ${formatDuration(ep.durationSec)}`,
    artworkUrl: ep.artworkUrl,
    accentColor: ep.accentColor ?? showAccent.value,
    actionLabel: '+ Queue',
  })),
);

async function refreshFeed(): Promise<void> {
  if (!show.value) return;
  refreshing.value = true;
  try {
    await store.loadEpisodesForShow(show.value);
    store.showToast('RSS feed synced');
  } finally {
    refreshing.value = false;
  }
}

onMounted(() => {
  animateElement(host, screenRootRef.value, {
    ...SPRING_SCREEN,
    fill: 'forwards',
    from: { translateX: 28, opacity: 0.4 },
    to: { translateX: 0, opacity: 1 },
  });
  if (show.value && episodes.value.length === 0) {
    void refreshFeed();
  }
});

watch(showId, () => {
  if (show.value && episodes.value.length === 0) {
    void refreshFeed();
  }
});

function goBack(): void {
  router.back();
}

function toggleSub(): void {
  if (!show.value) return;
  animateElement(host, subBtnRef.value, {
    ...SPRING_BOUNCY,
    fill: 'forwards',
    from: { scaleX: 0.86, scaleY: 0.86 },
    to: { scaleX: 1, scaleY: 1 },
  });
  store.toggleSubscription(show.value);
}

function findEp(id: string): Episode | undefined {
  return episodes.value.find((e) => e.id === id);
}

function playEp(id: string): void {
  const ep = findEp(id);
  if (ep) {
    store.playEpisode(ep, true);
  }
}

function queueEp(id: string): void {
  const ep = findEp(id);
  if (ep) store.enqueue(ep);
}

function openEpisodeDetail(id: string): void {
  void router.push(`/episode/${showId.value}/${id}`);
}
</script>

<template>
  <View
    id="show-detail-screen"
    ref="screenRootRef"
    class="screen-root"
    :style="{ backgroundColor: palette.canvas }"
  >
    <View
      class="topbar"
      :style="{ backgroundColor: palette.surface, borderColor: palette.border }"
    >
      <View
        id="show-back-btn"
        class="nav-btn"
        :style="{ backgroundColor: palette.cardElevated }"
        role="button"
        aria-label="Go back"
        @tap="goBack"
      >
        <Image src="res://ic_back" stretch="aspectFit" :tintColor="palette.textPrimary" class="nav-icon" />
      </View>

      <Label class="topbar-title" :maxLines="1" :style="{ color: palette.textPrimary }">
        {{ show?.title ?? 'Show Details' }}
      </Label>

      <View
        id="show-refresh-btn"
        class="rss-btn"
        :style="{ backgroundColor: withAlpha(showAccent, 0.16) }"
        role="button"
        @tap="refreshFeed"
      >
        <Label class="rss-text" :style="{ color: showAccent }">
          {{ refreshing ? '...' : 'RSS' }}
        </Label>
      </View>
    </View>

    <ScrollView class="screen-scroll">
      <View v-if="show" class="screen-body">
        <!-- Editorial Tinted Header with 152x152 Real Cover Art -->
        <View
          class="editorial-hero"
          :style="{
            backgroundColor: withAlpha(showAccent, store.themeMode.value === 'dark' ? 0.14 : 0.12),
            borderColor: withAlpha(showAccent, 0.35),
          }"
        >
          <View class="hero-art-wrap" :style="{ backgroundColor: palette.cardElevated }">
            <Image
              id="show-detail-artwork"
              :src="show.artworkUrl"
              stretch="aspectFill"
              :clip="true"
              :borderRadius="20"
              class="hero-art"
            />
          </View>

          <Label id="show-detail-title" class="hero-title" :maxLines="2" :style="{ color: palette.textPrimary }">
            {{ show.title }}
          </Label>
          <Label class="hero-author" :style="{ color: showAccent }">{{ show.author }}</Label>
          <Label class="hero-stats" :style="{ color: palette.textSecondary }">
            Rating {{ show.rating }} · {{ show.episodeCount }} episodes
          </Label>

          <View class="action-row">
            <View
              id="show-subscribe-btn"
              ref="subBtnRef"
              class="sub-btn"
              :class="{ subscribed }"
              :style="{
                backgroundColor: subscribed ? palette.emerald : palette.card,
                borderColor: subscribed ? palette.emerald : palette.border,
              }"
              role="button"
              @tap="toggleSub"
            >
              <Image
                :src="subscribed ? 'res://ic_check' : 'res://ic_plus'"
                stretch="aspectFit"
                :tintColor="subscribed ? '#0A0B0F' : palette.textPrimary"
                class="btn-icon"
              />
              <Label
                class="btn-text"
                :style="{ color: subscribed ? '#0A0B0F' : palette.textPrimary }"
              >
                {{ subscribed ? 'Subscribed' : 'Subscribe' }}
              </Label>
            </View>

            <View
              v-if="episodes.length > 0"
              id="show-play-latest-btn"
              class="play-latest-btn"
              :style="{ backgroundColor: showAccent }"
              role="button"
              @tap="playEp(episodes[0]!.id)"
            >
              <Image src="res://ic_play" stretch="aspectFit" tintColor="#0A0B0F" class="btn-icon" />
              <Label class="btn-text" style="color: #0A0B0F">Play Latest</Label>
            </View>
          </View>
        </View>

        <Label class="hero-desc" :style="{ color: palette.textSecondary }">
          {{ show.description }}
        </Label>

        <Label class="section-label" :style="{ color: palette.textSecondary }">
          EPISODES ({{ episodes.length }})
        </Label>

        <CollectionView
          id="show-episodes-cv"
          :items="episodeRows"
          :templates="EPISODE_COLLECTION_TEMPLATES"
          :backgroundColor="palette.canvas"
          @itemTap="(ev) => ev.item && playEp(ev.item.id)"
          @itemAction="(ev) => ev.item && queueEp(ev.item.id)"
        >
          <template #item="{ item }">
            <View
              :id="`show-ep-card-${item.id}`"
              class="ep-card"
              :style="{ backgroundColor: palette.card, borderColor: palette.border }"
            >
              <Image
                :src="item.artworkUrl"
                stretch="aspectFill"
                :clip="true"
                :borderRadius="10"
                class="ep-thumb"
              />
              <View class="ep-main" role="button" @tap="openEpisodeDetail(item.id)">
                <Label class="ep-title" :maxLines="2" :style="{ color: palette.textPrimary }">
                  {{ item.title }}
                </Label>
                <Label class="ep-meta" :style="{ color: palette.textMuted }">{{ item.meta }}</Label>
              </View>
              <View class="ep-btns">
                <View
                  class="ep-circle-play"
                  :style="{ backgroundColor: showAccent }"
                  role="button"
                  aria-label="Play episode"
                  @tap="playEp(item.id)"
                >
                  <Image src="res://ic_play" stretch="aspectFit" tintColor="#0A0B0F" class="ep-btn-icon" />
                </View>
                <View
                  class="ep-circle-queue"
                  :style="{ backgroundColor: palette.cardElevated }"
                  role="button"
                  aria-label="Add to queue"
                  @tap="queueEp(item.id)"
                >
                  <Image src="res://ic_plus" stretch="aspectFit" :tintColor="palette.textPrimary" class="ep-btn-icon" />
                </View>
              </View>
            </View>
          </template>
        </CollectionView>
      </View>

      <View v-else class="not-found">
        <Label class="not-found-text" :style="{ color: palette.textMuted }">Show not found.</Label>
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
  gap: 10px;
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
  flex-shrink: 1;
  font-size: 15px;
  font-weight: bold;
  text-align: center;
}

.rss-btn {
  padding: 6px 12px;
  border-radius: 10px;
}

.rss-text {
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
  gap: 14px;
  padding-bottom: 28px;
}

.editorial-hero {
  display: flex;
  flex-direction: column;
  align-items: center;
  flex-shrink: 0;
  padding: 18px 14px;
  border-radius: 20px;
  border-width: 1px;
  gap: 8px;
}

.hero-art-wrap {
  width: 152px;
  height: 152px;
  border-radius: 20px;
  overflow: hidden;
  margin-bottom: 4px;
}

.hero-art {
  width: 152px;
  height: 152px;
  border-radius: 20px;
}

.hero-title {
  font-size: 19px;
  font-weight: bold;
  text-align: center;
}

.hero-author {
  font-size: 13px;
  font-weight: bold;
  text-align: center;
}

.hero-stats {
  font-size: 11px;
  text-align: center;
}

.action-row {
  display: flex;
  flex-direction: row;
  width: 100%;
  gap: 10px;
  margin-top: 6px;
}

.sub-btn {
  display: flex;
  flex-direction: row;
  align-items: center;
  justify-content: center;
  flex-grow: 1;
  height: 44px;
  border-radius: 12px;
  border-width: 1px;
  gap: 6px;
}

.play-latest-btn {
  display: flex;
  flex-direction: row;
  align-items: center;
  justify-content: center;
  flex-grow: 1;
  height: 44px;
  border-radius: 12px;
  gap: 6px;
}

.btn-icon {
  width: 17px;
  height: 17px;
}

.btn-text {
  font-size: 13px;
  font-weight: bold;
}

.hero-desc {
  font-size: 13px;
}

.section-label {
  font-size: 11px;
  font-weight: bold;
}

.ep-card {
  display: flex;
  flex-direction: row;
  align-items: center;
  padding: 10px;
  border-radius: 14px;
  border-width: 1px;
  gap: 10px;
}

.ep-thumb {
  width: 48px;
  height: 48px;
  border-radius: 10px;
}

.ep-main {
  display: flex;
  flex-direction: column;
  flex-grow: 1;
  flex-shrink: 1;
  gap: 3px;
}

.ep-title {
  font-size: 13px;
  font-weight: bold;
}

.ep-meta {
  font-size: 11px;
}

.ep-btns {
  display: flex;
  flex-direction: row;
  gap: 6px;
}

.ep-circle-play {
  width: 34px;
  height: 34px;
  border-radius: 17px;
  align-items: center;
  justify-content: center;
}

.ep-circle-queue {
  width: 34px;
  height: 34px;
  border-radius: 17px;
  align-items: center;
  justify-content: center;
}

.ep-btn-icon {
  width: 17px;
  height: 17px;
}

.not-found {
  padding: 24px;
  align-items: center;
}

.not-found-text {
  font-size: 14px;
}
</style>
