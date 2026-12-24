<script setup lang="ts">
import { computed, onActivated, onMounted, onUnmounted, ref, shallowRef, watch } from 'vue';
import { useRouter } from 'vue-router';
import { TextField, useOptionalStackRouter, type NsVueElement } from '@ns-experiment/vue';
import NativeActivityIndicator from '../components/NativeActivityIndicator.vue';
import type { PodcastShow, RadioStation } from '../models/podcast.js';
import { useNativePulse } from '../services/animations.js';
import { usePodcastStore } from '../services/store.js';
import { withAlpha } from '../services/theme.js';

defineOptions({ name: 'DiscoverScreen' });

const router = useRouter();
const stackRouter = useOptionalStackRouter();
const store = usePodcastStore();

// Local state preserved across tab switches via <KeepAlive>
const searchQuery = ref('');
const selectedCategory = ref<string | null>(null);
const activationCount = ref(0);

const liveBeaconRef = shallowRef<NsVueElement | null>(null);
const skeletonCardRef = shallowRef<NsVueElement | null>(null);

const palette = computed(() => store.palette.value);
const accent = computed(() => store.activeAccent.value);
const isLoading = computed(() => store.isSearching.value || store.isBootstrapping.value);

useNativePulse(liveBeaconRef, () => true, { minOpacity: 0.25, maxOpacity: 1.0, durationMs: 650 });
useNativePulse(skeletonCardRef, isLoading, { minOpacity: 0.35, maxOpacity: 0.85, durationMs: 620, minScale: 0.99 });

onMounted(() => {
  void store.bootstrapLiveCatalog();
});

onActivated(() => {
  activationCount.value += 1;
});

let searchRequestSeq = 0;
let unmounted = false;

async function executeSearch(query: string): Promise<void> {
  const seq = ++searchRequestSeq;
  await store.runSearch(query);
  if (unmounted || seq !== searchRequestSeq) {
    return;
  }
}

onUnmounted(() => {
  unmounted = true;
  searchRequestSeq += 1;
});

watch(searchQuery, (nextVal) => {
  void executeSearch(nextVal);
});

const heroShow = computed<PodcastShow | null>(() => store.shows.value[0] ?? null);

const visibleShows = computed<PodcastShow[]>(() => {
  const base = searchQuery.value.trim() ? store.searchResults.value : store.shows.value;
  if (!selectedCategory.value) {
    return base;
  }
  return base.filter((s) => s.category.toLowerCase() === selectedCategory.value);
});

function toggleCategory(catId: string): void {
  selectedCategory.value = selectedCategory.value === catId ? null : catId;
}

function clearSearch(): void {
  const hadQuery = searchQuery.value.length > 0;
  searchQuery.value = '';
  selectedCategory.value = null;
  if (!hadQuery) {
    void executeSearch('');
  }
}

function openShow(show: PodcastShow): void {
  if (stackRouter) {
    stackRouter.push(`/show/${show.id}`, { id: show.id });
    return;
  }
  void router.push(`/show/${show.id}`);
}

function playHeroLatest(): void {
  if (!heroShow.value) return;
  const eps = store.getEpisodesForShow(heroShow.value.id);
  if (eps[0]) {
    store.playEpisode(eps[0], true);
    store.openPlayerSheet();
  } else {
    openShow(heroShow.value);
  }
}

function playStation(station: RadioStation): void {
  store.playRadioStation(station, true);
}

function onSearchSubmit(): void {
  void executeSearch(searchQuery.value);
}
</script>

<template>
  <View
    id="discover-screen"
    class="screen-root"
    :style="{ backgroundColor: palette.canvas }"
  >
    <!-- Editorial Top Bar -->
    <View
      class="topbar"
      :style="{ backgroundColor: palette.surface, borderColor: palette.border }"
    >
      <View class="brand-row">
        <View class="brand-left">
          <View class="brand-mark" :style="{ backgroundColor: accent }">
            <Image src="res://ic_radio" stretch="aspectFit" tintColor="#0A0B0F" class="brand-icon" />
          </View>
          <Label class="brand-title" :style="{ color: palette.textPrimary }">PulseCast</Label>
        </View>

        <View class="brand-right">
          <NativeActivityIndicator
            id="discover-loading-indicator"
            :busy="isLoading"
            :color="accent"
            :size="18"
          />
          <View
            id="discover-source-badge"
            class="source-pill"
            :style="{ backgroundColor: withAlpha(palette.emerald, 0.16) }"
          >
            <Label class="source-pill-text" :style="{ color: palette.emerald }">
              {{ store.searchSource.value === 'itunes' ? 'iTunes Live' : 'Curated HD' }}
            </Label>
          </View>

          <View
            id="discover-theme-btn"
            class="theme-btn"
            :style="{ backgroundColor: palette.cardElevated }"
            role="button"
            aria-label="Toggle theme"
            @tap="store.toggleTheme()"
          >
            <Image
              :src="store.themeMode.value === 'dark' ? 'res://ic_sun' : 'res://ic_moon'"
              stretch="aspectFit"
              :tintColor="palette.amber"
              class="theme-icon"
            />
          </View>
        </View>
      </View>

      <View
        class="search-box"
        :style="{ backgroundColor: palette.card, borderColor: palette.border }"
      >
        <Image
          src="res://ic_search"
          stretch="aspectFit"
          :tintColor="palette.textMuted"
          class="search-icon"
        />
        <TextField
          id="discover-search-input"
          v-model="searchQuery"
          hint="Search Apple Podcasts, hosts, topics..."
          :color="palette.textPrimary"
          :hintColor="palette.textMuted"
          aria-label="Search podcasts"
          class="search-input"
          @returnPress="onSearchSubmit"
        />
        <View
          v-if="searchQuery.length > 0 || selectedCategory !== null"
          id="discover-clear-btn"
          class="clear-btn"
          :style="{ backgroundColor: palette.cardElevated }"
          role="button"
          aria-label="Clear search"
          @tap="clearSearch"
        >
          <Image
            src="res://ic_close"
            stretch="aspectFit"
            :tintColor="palette.textSecondary"
            class="clear-icon"
          />
        </View>
      </View>
    </View>

    <!-- Vertical ScrollView with Hero Spotlight + Nested Horizontal Carousels + CSS Grid -->
    <ScrollView id="discover-vertical-scroll" orientation="vertical" class="vertical-scroll">
      <View class="scroll-content">
        <!-- Breathing Skeleton Loader + Native ActivityIndicator during live iTunes search / startup -->
        <View
          v-if="isLoading"
          id="discover-skeleton-card"
          ref="skeletonCardRef"
          class="skeleton-card"
          :style="{ backgroundColor: palette.skeletonBg, borderColor: palette.border }"
        >
          <View class="skeleton-art" :style="{ backgroundColor: palette.border }">
            <NativeActivityIndicator :busy="true" :color="accent" :size="24" />
          </View>
          <View class="skeleton-lines">
            <View class="skeleton-line-lg" :style="{ backgroundColor: palette.border }" />
            <View class="skeleton-line-sm" :style="{ backgroundColor: palette.border }" />
          </View>
        </View>

        <!-- Hero Spotlight Banner -->
        <View
          v-if="heroShow && !searchQuery.trim() && !selectedCategory"
          id="discover-hero-spotlight"
          class="hero-card"
          :style="{
            backgroundColor: withAlpha(heroShow.accentColor, store.themeMode.value === 'dark' ? 0.14 : 0.12),
            borderColor: withAlpha(heroShow.accentColor, 0.42),
          }"
        >
          <View class="hero-top">
            <View class="hero-art-wrap" :style="{ backgroundColor: palette.cardElevated }">
              <Image
                id="hero-spotlight-artwork"
                :src="heroShow.artworkUrl"
                stretch="aspectFill"
                :clip="true"
                :borderRadius="16"
                class="hero-art"
              />
            </View>
            <View class="hero-meta">
              <View class="hero-tag" :style="{ backgroundColor: withAlpha(heroShow.accentColor, 0.25) }">
                <Label class="hero-tag-text" :style="{ color: heroShow.accentColor }">
                  EDITOR'S SPOTLIGHT
                </Label>
              </View>
              <Label class="hero-title" :maxLines="2" :style="{ color: palette.textPrimary }">
                {{ heroShow.title }}
              </Label>
              <Label class="hero-author" :maxLines="1" :style="{ color: palette.textSecondary }">
                {{ heroShow.author }}
              </Label>
            </View>
          </View>

          <Label class="hero-desc" :maxLines="2" :style="{ color: palette.textSecondary }">
            {{ heroShow.description }}
          </Label>

          <View class="hero-actions">
            <View
              id="hero-play-latest-btn"
              class="hero-play-cta"
              :style="{ backgroundColor: heroShow.accentColor }"
              role="button"
              @tap="playHeroLatest"
            >
              <Image src="res://ic_play" stretch="aspectFit" tintColor="#0A0B0F" class="cta-icon" />
              <Label class="hero-play-text">Play Latest</Label>
            </View>

            <View
              class="hero-open-cta"
              :style="{ backgroundColor: palette.card, borderColor: palette.border }"
              role="button"
              @tap="openShow(heroShow)"
            >
              <Label class="hero-open-text" :style="{ color: palette.textPrimary }">
                All {{ heroShow.episodeCount }} Episodes
              </Label>
            </View>
          </View>
        </View>

        <!-- Featured Podcasts Horizontal Carousel (144x144 Real Cover Art) -->
        <View class="section-header">
          <Label class="section-title" :style="{ color: palette.textSecondary }">
            FEATURED PODCASTS
          </Label>
          <Label id="discover-keepalive-marker" class="section-meta" :style="{ color: accent }">
            {{ visibleShows.length }} shows
          </Label>
        </View>

        <ScrollView
          id="featured-shows-carousel"
          orientation="horizontal"
          class="horizontal-carousel"
        >
          <View class="carousel-track">
            <View
              v-for="show in store.shows.value"
              :id="`featured-show-${show.id}`"
              :key="show.id"
              class="featured-card"
              :style="{ backgroundColor: palette.card, borderColor: palette.border }"
              role="button"
              :aria-label="`Open ${show.title}`"
              @tap="openShow(show)"
            >
              <View class="featured-art-box" :style="{ backgroundColor: withAlpha(show.accentColor, 0.2) }">
                <Image
                  :src="show.artworkUrl"
                  stretch="aspectFill"
                  :clip="true"
                  :borderRadius="14"
                  class="featured-art-img"
                />
                <View class="rating-pill" :style="{ backgroundColor: '#0A0B0FD9' }">
                  <Label class="rating-text" :style="{ color: show.accentColor }">
                    {{ show.rating }}
                  </Label>
                </View>
              </View>
              <Label class="featured-title" :maxLines="1" :style="{ color: palette.textPrimary }">
                {{ show.title }}
              </Label>
              <Label class="featured-author" :maxLines="1" :style="{ color: palette.textSecondary }">
                {{ show.author }}
              </Label>
            </View>
          </View>
        </ScrollView>

        <!-- Live Radio Streams Horizontal Carousel with Pulsing Choreographer LIVE Beacon -->
        <View class="section-header">
          <Label class="section-title" :style="{ color: palette.textSecondary }">
            LIVE RADIO ON AIR
          </Label>
          <View class="live-badge-row">
            <View
              id="live-radio-beacon"
              ref="liveBeaconRef"
              class="live-dot"
              :style="{ backgroundColor: palette.liveRed }"
            />
            <Label class="live-text" :style="{ color: palette.liveRed }">LIVE</Label>
          </View>
        </View>

        <ScrollView id="live-radio-carousel" orientation="horizontal" class="radio-carousel">
          <View class="carousel-track">
            <View
              v-for="station in store.radioStations.value"
              :id="`radio-station-${station.id}`"
              :key="station.id"
              class="radio-card"
              :style="{
                backgroundColor: palette.card,
                borderColor: withAlpha(station.accentColor, 0.4),
              }"
              role="button"
              :aria-label="`Tune in to ${station.name}`"
              @tap="playStation(station)"
            >
              <View class="radio-row">
                <View class="radio-art-wrap" :style="{ backgroundColor: withAlpha(station.accentColor, 0.2) }">
                  <Image
                    :src="station.artworkUrl"
                    stretch="aspectFill"
                    :clip="true"
                    :borderRadius="10"
                    class="radio-art"
                  />
                </View>
                <View class="radio-meta">
                  <View class="radio-top">
                    <Label
                      class="radio-pill"
                      :style="{ backgroundColor: station.accentColor }"
                    >
                      LIVE · {{ station.bitrateKbps }}k
                    </Label>
                    <Label class="radio-country" :style="{ color: palette.textMuted }">
                      {{ station.country }}
                    </Label>
                  </View>
                  <Label class="radio-name" :maxLines="1" :style="{ color: palette.textPrimary }">
                    {{ station.name }}
                  </Label>
                  <Label class="radio-genre" :maxLines="1" :style="{ color: station.accentColor }">
                    {{ station.genre }}
                  </Label>
                </View>
              </View>
              <Label class="radio-now" :maxLines="1" :style="{ color: palette.textSecondary }">
                {{ station.nowPlaying }}
              </Label>
            </View>
          </View>
        </ScrollView>

        <!-- 2-Column Tinted Browse Categories CSS Grid -->
        <View class="section-header">
          <Label class="section-title" :style="{ color: palette.textSecondary }">
            BROWSE CATEGORIES
          </Label>
          <Label v-if="selectedCategory" class="section-meta" :style="{ color: accent }">
            Filter: {{ selectedCategory }}
          </Label>
        </View>

        <View id="category-grid-shelf" class="category-grid">
          <View
            v-for="cat in store.categories"
            :id="`category-tile-${cat.id}`"
            :key="cat.id"
            class="category-tile"
            :class="{ active: selectedCategory === cat.id }"
            :style="{
              backgroundColor:
                selectedCategory === cat.id
                  ? withAlpha(cat.accentColor, 0.24)
                  : withAlpha(cat.accentColor, store.themeMode.value === 'dark' ? 0.11 : 0.12),
              borderColor:
                selectedCategory === cat.id ? cat.accentColor : withAlpha(cat.accentColor, 0.35),
            }"
            role="button"
            @tap="toggleCategory(cat.id)"
          >
            <View class="cat-icon-badge" :style="{ backgroundColor: withAlpha(cat.accentColor, 0.22) }">
              <Image :src="cat.icon" stretch="aspectFit" :tintColor="cat.accentColor" class="cat-icon" />
            </View>
            <View class="cat-meta">
              <Label class="category-name" :style="{ color: palette.textPrimary }">
                {{ cat.name }}
              </Label>
              <Label class="category-count" :style="{ color: palette.textSecondary }">
                {{ cat.showCount }} channels
              </Label>
            </View>
          </View>
        </View>

        <!-- Matching Shows Directory -->
        <View class="section-header">
          <Label class="section-title" :style="{ color: palette.textSecondary }">
            {{ searchQuery.trim() ? `RESULTS FOR "${searchQuery.trim()}"` : 'ALL SHOWS' }}
          </Label>
        </View>

        <View id="discover-results-list" class="results-list">
          <View
            v-for="show in visibleShows"
            :id="`show-row-${show.id}`"
            :key="show.id"
            class="show-row"
            :style="{ backgroundColor: palette.card, borderColor: palette.border }"
            role="button"
            @tap="openShow(show)"
          >
            <View class="show-thumb-wrap" :style="{ backgroundColor: withAlpha(show.accentColor, 0.2) }">
              <Image
                :src="show.artworkUrl"
                stretch="aspectFill"
                :clip="true"
                :borderRadius="10"
                class="show-thumb"
              />
            </View>
            <View class="show-row-meta">
              <Label class="show-row-title" :maxLines="1" :style="{ color: palette.textPrimary }">
                {{ show.title }}
              </Label>
              <Label class="show-row-author" :maxLines="1" :style="{ color: palette.textSecondary }">
                {{ show.author }} · {{ show.episodeCount }} eps
              </Label>
            </View>
            <Image
              src="res://ic_chevron_right"
              stretch="aspectFit"
              :tintColor="palette.textMuted"
              class="row-chevron"
            />
          </View>

          <View
            v-if="visibleShows.length === 0"
            class="empty-results"
            :style="{ backgroundColor: palette.card }"
          >
            <Label class="empty-text" :style="{ color: palette.textMuted }">
              No shows matched "{{ searchQuery }}"
            </Label>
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
  background-color: var(--bg-app);
}

.topbar {
  display: flex;
  flex-direction: column;
  flex-shrink: 0;
  padding: 12px 14px 10px 14px;
  gap: 10px;
  border-bottom-width: 1px;
}

.brand-row {
  display: flex;
  flex-direction: row;
  align-items: center;
  justify-content: space-between;
  height: 34px;
}

.brand-left {
  display: flex;
  flex-direction: row;
  align-items: center;
  gap: 8px;
}

.brand-mark {
  width: 28px;
  height: 28px;
  border-radius: 8px;
  align-items: center;
  justify-content: center;
}

.brand-icon {
  width: 17px;
  height: 17px;
}

.brand-title {
  font-size: 20px;
  font-weight: bold;
}

.brand-right {
  display: flex;
  flex-direction: row;
  align-items: center;
  gap: 8px;
}

.source-pill {
  padding: 4px 10px;
  border-radius: 12px;
}

.source-pill-text {
  font-size: 11px;
  font-weight: bold;
}

.theme-btn {
  width: 32px;
  height: 32px;
  border-radius: 16px;
  align-items: center;
  justify-content: center;
}

.theme-icon {
  width: 17px;
  height: 17px;
}

.search-box {
  display: flex;
  flex-direction: row;
  align-items: center;
  height: 44px;
  padding: 0 10px;
  border-radius: 12px;
  border-width: 1px;
  gap: 8px;
}

.search-icon {
  width: 18px;
  height: 18px;
}

.search-input {
  flex-grow: 1;
  height: 40px;
  font-size: 14px;
  background-color: transparent;
}

.clear-btn {
  width: 28px;
  height: 28px;
  border-radius: 14px;
  align-items: center;
  justify-content: center;
}

.clear-icon {
  width: 15px;
  height: 15px;
}

.vertical-scroll {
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

.scroll-content {
  display: flex;
  flex-direction: column;
  flex-shrink: 0;
  width: 100%;
  padding: 14px;
  gap: 14px;
  padding-bottom: 28px;
}

.skeleton-card {
  display: flex;
  flex-direction: row;
  align-items: center;
  flex-shrink: 0;
  padding: 12px;
  border-radius: 16px;
  border-width: 1px;
  gap: 12px;
}

.skeleton-art {
  width: 64px;
  height: 64px;
  border-radius: 12px;
  align-items: center;
  justify-content: center;
}

.skeleton-lines {
  display: flex;
  flex-direction: column;
  flex-grow: 1;
  gap: 8px;
}

.skeleton-line-lg {
  width: 75%;
  height: 14px;
  border-radius: 7px;
}

.skeleton-line-sm {
  width: 48%;
  height: 11px;
  border-radius: 6px;
}

.hero-card {
  display: flex;
  flex-direction: column;
  flex-shrink: 0;
  padding: 14px;
  border-radius: 18px;
  border-width: 1px;
  box-shadow: 0 6px 18px rgba(0, 0, 0, 0.24);
  gap: 10px;
}

.hero-top {
  display: flex;
  flex-direction: row;
  align-items: center;
  gap: 12px;
}

.hero-art-wrap {
  width: 96px;
  height: 96px;
  border-radius: 16px;
  overflow: hidden;
}

.hero-art {
  width: 96px;
  height: 96px;
  border-radius: 16px;
}

.hero-meta {
  display: flex;
  flex-direction: column;
  flex-grow: 1;
  flex-shrink: 1;
  gap: 4px;
}

.hero-tag {
  align-self: flex-start;
  padding: 3px 8px;
  border-radius: 8px;
}

.hero-tag-text {
  font-size: 9px;
  font-weight: bold;
}

.hero-title {
  font-size: 16px;
  font-weight: bold;
}

.hero-author {
  font-size: 12px;
}

.hero-desc {
  font-size: 12px;
}

.hero-actions {
  display: flex;
  flex-direction: row;
  gap: 8px;
}

.hero-play-cta {
  display: flex;
  flex-direction: row;
  align-items: center;
  justify-content: center;
  flex-grow: 1;
  height: 40px;
  border-radius: 12px;
  gap: 6px;
}

.cta-icon {
  width: 17px;
  height: 17px;
}

.hero-play-text {
  font-size: 13px;
  font-weight: bold;
  color: #0a0b0f;
}

.hero-open-cta {
  display: flex;
  flex-direction: row;
  align-items: center;
  justify-content: center;
  flex-grow: 1;
  height: 40px;
  border-radius: 12px;
  border-width: 1px;
}

.hero-open-text {
  font-size: 12px;
  font-weight: bold;
}

.section-header {
  display: flex;
  flex-direction: row;
  align-items: center;
  justify-content: space-between;
  flex-shrink: 0;
  height: 22px;
}

.section-title {
  font-size: 11px;
  font-weight: bold;
}

.section-meta {
  font-size: 11px;
  font-weight: bold;
}

.live-badge-row {
  display: flex;
  flex-direction: row;
  align-items: center;
  gap: 5px;
}

.live-dot {
  width: 8px;
  height: 8px;
  border-radius: 4px;
}

.live-text {
  font-size: 11px;
  font-weight: bold;
}

.horizontal-carousel {
  display: flex;
  flex-direction: row;
  flex-shrink: 0;
  width: 100%;
  min-width: 0;
  height: 212px;
  overflow-x: scroll;
  overflow-y: hidden;
}

.radio-carousel {
  display: flex;
  flex-direction: row;
  flex-shrink: 0;
  width: 100%;
  min-width: 0;
  height: 118px;
  overflow-x: scroll;
  overflow-y: hidden;
}

.carousel-track {
  display: flex;
  flex-direction: row;
  flex-shrink: 0;
  gap: 12px;
}

.featured-card {
  display: flex;
  flex-direction: column;
  flex-shrink: 0;
  width: 158px;
  padding: 7px;
  border-radius: 16px;
  border-width: 1px;
  box-shadow: 0 4px 12px rgba(0, 0, 0, 0.2);
  gap: 6px;
}

.featured-art-box {
  width: 144px;
  height: 144px;
  border-radius: 14px;
  overflow: hidden;
}

.featured-art-img {
  width: 144px;
  height: 144px;
  border-radius: 14px;
}

.rating-pill {
  position: absolute;
  right: 6px;
  bottom: 6px;
  padding: 2px 7px;
  border-radius: 8px;
}

.rating-text {
  font-size: 10px;
  font-weight: bold;
}

.featured-title {
  font-size: 13px;
  font-weight: bold;
  height: 18px;
}

.featured-author {
  font-size: 11px;
  height: 15px;
}

.radio-card {
  display: flex;
  flex-direction: column;
  flex-shrink: 0;
  width: 232px;
  padding: 10px;
  border-radius: 16px;
  border-width: 1px;
  gap: 8px;
}

.radio-row {
  display: flex;
  flex-direction: row;
  align-items: center;
  gap: 10px;
}

.radio-art-wrap {
  width: 52px;
  height: 52px;
  border-radius: 10px;
  overflow: hidden;
}

.radio-art {
  width: 52px;
  height: 52px;
  border-radius: 10px;
}

.radio-meta {
  display: flex;
  flex-direction: column;
  flex-grow: 1;
  flex-shrink: 1;
  gap: 2px;
}

.radio-top {
  display: flex;
  flex-direction: row;
  justify-content: space-between;
  align-items: center;
}

.radio-pill {
  font-size: 9px;
  font-weight: bold;
  color: #0a0b0f;
  padding: 2px 6px;
  border-radius: 6px;
}

.radio-country {
  font-size: 10px;
  font-weight: bold;
}

.radio-name {
  font-size: 13px;
  font-weight: bold;
}

.radio-genre {
  font-size: 11px;
  font-weight: bold;
}

.radio-now {
  font-size: 11px;
}

.category-grid {
  display: grid;
  grid-template-columns: repeat(2, 1fr);
  flex-shrink: 0;
  gap: 10px;
  width: 100%;
}

.category-tile {
  display: flex;
  flex-direction: row;
  align-items: center;
  height: 76px;
  padding: 10px 12px;
  border-radius: 14px;
  border-width: 1.5px;
  gap: 10px;
}

.cat-icon-badge {
  width: 38px;
  height: 38px;
  border-radius: 10px;
  align-items: center;
  justify-content: center;
}

.cat-icon {
  width: 20px;
  height: 20px;
}

.cat-meta {
  display: flex;
  flex-direction: column;
  flex-grow: 1;
  flex-shrink: 1;
  gap: 2px;
}

.category-name {
  font-size: 13px;
  font-weight: bold;
}

.category-count {
  font-size: 11px;
}

.results-list {
  display: flex;
  flex-direction: column;
  flex-shrink: 0;
  gap: 8px;
}

.show-row {
  display: flex;
  flex-direction: row;
  align-items: center;
  flex-shrink: 0;
  padding: 10px;
  border-radius: 14px;
  border-width: 1px;
  gap: 12px;
}

.show-thumb-wrap {
  width: 52px;
  height: 52px;
  border-radius: 10px;
  overflow: hidden;
}

.show-thumb {
  width: 52px;
  height: 52px;
  border-radius: 10px;
}

.show-row-meta {
  display: flex;
  flex-direction: column;
  flex-grow: 1;
  flex-shrink: 1;
  gap: 3px;
}

.show-row-title {
  font-size: 14px;
  font-weight: bold;
}

.show-row-author {
  font-size: 12px;
}

.row-chevron {
  width: 18px;
  height: 18px;
}

.empty-results {
  padding: 20px;
  border-radius: 14px;
  align-items: center;
}

.empty-text {
  font-size: 13px;
}
</style>
