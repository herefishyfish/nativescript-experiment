import { afterEach, describe, expect, it, vi } from 'vitest';
import { nextTick } from 'vue';
import { FORMATTED_STRING_PROP_ID, SPAN_TAP_EVENT } from '@ns-experiment/core';
import {
  JsKernelBackend,
  WidgetOpcode,
  createKernel,
  decodeSlabUtf8,
  u32ToF32,
  type HostAdapter,
  type NodeId,
} from '@ns-experiment/kernel';
import { createMasonLayoutEngine } from '@ns-experiment/layout-mason';
import {
  INPUT_WIDGET_PROPS,
  SLIDER_WIDGET_PROPS,
  SWITCH_WIDGET_PROPS,
  createNsVueHostContext,
  dispatchNsVueEvent,
  type NsVueElement,
} from '@ns-experiment/vue';
import { ANIM_PROGRAM_MAGIC } from '@ns-experiment/widget-animations';
import {
  GESTURES_WIDGET_OPCODE,
  GestureProp,
  GestureType,
} from '@ns-experiment/widget-gestures';
import {
  getAutoBootedPodcastApp,
  mountPodcastApp,
  type MountedPodcastApp,
} from '../src/app.js';
import * as routerModule from '../src/router/index.js';
import { AudioPlaybackController } from '../src/services/audio-engine.js';
import { FIXTURE_RADIO_STATIONS, SAMPLE_RSS_XML } from '../src/services/fixtures.js';
import { parseRssDuration, parseRssFeed, searchPodcasts } from '../src/services/podcast-api.js';
import { createPodcastStore } from '../src/services/store.js';

function findById(root: NsVueElement, idAttr: string): NsVueElement | null {
  const queue: NsVueElement[] = [root];
  while (queue.length > 0) {
    const cur = queue.shift()!;
    if (cur.idAttr === idAttr) return cur;
    for (const c of cur.children) {
      if (c.kind === 'element' && !c.destroyed) {
        queue.push(c as NsVueElement);
      }
    }
  }
  return null;
}

function findAllByTag(root: NsVueElement, tag: string): NsVueElement[] {
  const lower = tag.toLowerCase();
  const results: NsVueElement[] = [];
  const queue: NsVueElement[] = [root];
  while (queue.length > 0) {
    const cur = queue.shift()!;
    if (cur.tag.toLowerCase() === lower) results.push(cur);
    for (const c of cur.children) {
      if (c.kind === 'element' && !c.destroyed) {
        queue.push(c as NsVueElement);
      }
    }
  }
  return results;
}

async function flushVue(turns = 3): Promise<void> {
  for (let i = 0; i < turns; i++) {
    await nextTick();
    await new Promise((r) => setTimeout(r, 0));
  }
}

let activeApp: MountedPodcastApp | null = null;

afterEach(() => {
  activeApp?.destroy();
  activeApp = null;
});

describe('apps/demo-podcast-vue — Flagship PulseCast .vue SFC Podcast & Live Radio Player', () => {
  it('mounts real .vue SFCs with zero DOM globals, real 600px artwork, res:// vector icons, <style scoped>, Grid + nested ScrollViews', async () => {
    expect((globalThis as Record<string, unknown>)['window']).toBeUndefined();
    expect((globalThis as Record<string, unknown>)['document']).toBeUndefined();

    const imageSrcs = new Map<NodeId, string>();
    const kernel = createKernel({
      layout: createMasonLayoutEngine(),
      widgets: {
        [WidgetOpcode.IMAGE]: (id, propId, _a0, _a1, slab) => {
          if (propId === 1 && slab) {
            imageSrcs.set(id, decodeSlabUtf8(slab));
          }
        },
      },
    });

    const host = createNsVueHostContext({
      kernel,
      viewport: { width: 393, height: 800 },
    });

    activeApp = await mountPodcastApp({
      hostContext: host,
      storeOptions: { offlineOnly: true, forceHeadlessAudio: true, autoTickMs: 0 },
    });
    await flushVue();

    const shell = findById(host.root, 'podcast-app-shell')!;
    const discover = findById(host.root, 'discover-screen')!;
    const categoryGrid = findById(host.root, 'category-grid-shelf')!;
    const verticalScroll = findById(host.root, 'discover-vertical-scroll')!;
    const featuredCarousel = findById(host.root, 'featured-shows-carousel')!;
    const radioCarousel = findById(host.root, 'live-radio-carousel')!;
    const miniPlayer = findById(host.root, 'mini-player-bar')!;
    const tabBar = findById(host.root, 'bottom-tab-bar')!;
    const heroArtwork = findById(host.root, 'hero-spotlight-artwork')!;
    const miniArtwork = findById(host.root, 'mini-player-artwork')!;

    expect(shell).not.toBeNull();
    expect(discover).not.toBeNull();
    expect(categoryGrid).not.toBeNull();
    expect(verticalScroll.opcode).toBe(WidgetOpcode.SCROLL);
    expect(featuredCarousel.opcode).toBe(WidgetOpcode.SCROLL);
    expect(radioCarousel.opcode).toBe(WidgetOpcode.SCROLL);
    expect(miniPlayer).not.toBeNull();
    expect(tabBar).not.toBeNull();

    // Verify real 600x600 Apple iTunes CDN artwork & bespoke res://ic_* vector drawables
    expect(imageSrcs.get(heroArtwork.id)).toContain('mzstatic.com');
    expect(imageSrcs.get(miniArtwork.id)).toContain('mzstatic.com');
    const allImageUrls = [...imageSrcs.values()];
    expect(allImageUrls).toContain('res://ic_compass');
    expect(allImageUrls).toContain('res://ic_library');
    expect(allImageUrls).toContain('res://ic_queue');
    expect(allImageUrls).toContain('res://ic_settings');
    expect(allImageUrls).toContain('res://ic_search');

    // Verify SFC <style scoped> scopeIds and resolved CSS variables applied to native elements
    expect(shell.scopeIds.size).toBeGreaterThan(0);
    expect(discover.scopeIds.size).toBeGreaterThan(0);
    expect(shell.appliedCssProps.get('backgroundColor')).toBe('#0a0b0f');
    expect(categoryGrid.appliedCssProps.get('display')).toBe('grid');
    expect(categoryGrid.appliedCssProps.get('gridTemplateColumns')).toBe('repeat(2, 1fr)');
    expect(tabBar.appliedCssProps.get('height')).toBe('70px');

    // Verify bounded viewport layout & pinned bottom MiniPlayer + TabBar + ScrollView
    const shellRect = host.getRect(shell.id);
    const scrollRect = host.getRect(verticalScroll.id);
    const miniRect = host.getRect(miniPlayer.id);
    const tabRect = host.getRect(tabBar.id);
    expect(shellRect.height).toBe(800);
    expect(scrollRect.height).toBeGreaterThan(200);
    expect(scrollRect.height).toBeLessThan(800);
    expect(miniRect.y + miniRect.height).toBeLessThanOrEqual(800);
    expect(tabRect.height).toBe(70);
    expect(tabRect.width).toBe(393);
    expect(tabRect.y + tabRect.height).toBeLessThanOrEqual(800);

    // Verify horizontal carousels emit scroll overflow and don't squash cards
    expect(featuredCarousel.appliedCssProps.get('overflowX')).toBe('scroll');
    expect(featuredCarousel.appliedCssProps.get('overflowY')).toBe('hidden');
    expect(radioCarousel.appliedCssProps.get('overflowX')).toBe('scroll');
    expect(radioCarousel.appliedCssProps.get('overflowY')).toBe('hidden');
    const featuredCard = findById(host.root, 'featured-show-show-syntax')!;
    expect(host.getRect(featuredCard.id).width).toBe(158);

    const tileTech = findById(host.root, 'category-tile-technology')!;
    const tileDesign = findById(host.root, 'category-tile-design')!;
    expect(host.getRect(tileTech.id).height).toBe(76);
    expect(host.getRect(tileDesign.id).height).toBe(76);

    // Toggle Midnight Dark <-> Warm Studio Light theme
    expect(activeApp.store.themeMode.value).toBe('dark');
    dispatchNsVueEvent(findById(host.root, 'discover-theme-btn')!, 'tap');
    await flushVue();
    expect(activeApp.store.themeMode.value).toBe('light');
  });

  it('submits real 90Hz Choreographer NSA1 animations for equalizer, artwork scale, CelebrationFx, ActionSheet, and Toast', async () => {
    const submittedAnims: Array<{ nodeId: NodeId; magic: number }> = [];
    const hostAdapter: HostAdapter = {
      createView: () => {},
      destroyView: () => {},
      attachChild: () => {},
      detachChild: () => {},
      applyFrame: () => {},
      dispatchOp(opcode, nodeId, _propId, _arg0, _arg1, slabBytes) {
        if (opcode === 0x68 && slabBytes && slabBytes.byteLength >= 4) {
          const magic = new DataView(
            slabBytes.buffer,
            slabBytes.byteOffset,
            4,
          ).getUint32(0, true);
          submittedAnims.push({ nodeId, magic });
        }
      },
    };

    const kernel = createKernel({
      layout: createMasonLayoutEngine(),
      host: hostAdapter,
    });
    const host = createNsVueHostContext({ kernel, viewport: { width: 393, height: 800 } });

    activeApp = await mountPodcastApp({
      hostContext: host,
      storeOptions: { offlineOnly: true, forceHeadlessAudio: true, autoTickMs: 0 },
    });
    await flushVue();

    // Initial mount already submitted pulsing live radio beacon + mini equalizer NSA1 animations
    expect(submittedAnims.length).toBeGreaterThan(0);
    expect(submittedAnims.every((a) => a.magic === ANIM_PROGRAM_MAGIC)).toBe(true);

    // Open Teleported FullPlayerSheet -> submits SPRING_SHEET + artwork + 5-bar equalizer NSA1 slabs
    const countBeforeSheet = submittedAnims.length;
    activeApp.store.openPlayerSheet();
    await flushVue();

    const artworkFrame = findById(host.root, 'sheet-artwork-frame')!;
    expect(artworkFrame).not.toBeNull();
    expect(submittedAnims.length).toBeGreaterThan(countBeforeSheet);
    expect(
      submittedAnims.some((a) => a.nodeId === artworkFrame.id && a.magic === ANIM_PROGRAM_MAGIC),
    ).toBe(true);

    // Toggle play/pause -> triggers artwork scale spring (0.90 <-> 1.04) + 5-bar equalizer
    const countBeforePlay = submittedAnims.length;
    dispatchNsVueEvent(findById(host.root, 'player-play-pause-btn')!, 'tap');
    await flushVue();
    expect(activeApp.store.isPlaying.value).toBe(true);
    expect(submittedAnims.length).toBeGreaterThan(countBeforePlay);

    // Tap Favorite -> triggers 90Hz CelebrationFx radial 8-particle burst + ToastOverlay
    const countBeforeFav = submittedAnims.length;
    dispatchNsVueEvent(findById(host.root, 'player-favorite-btn')!, 'tap');
    await flushVue();
    expect(findById(host.root, 'celebration-fx-overlay')).not.toBeNull();
    expect(findById(host.root, 'podcast-toast-bar')).not.toBeNull();
    // CelebrationFx submits badge + ring + 8 particles (10 NSA1 animations!)
    expect(submittedAnims.length - countBeforeFav).toBeGreaterThanOrEqual(10);

    // Open Sleep Timer ActionSheet -> selects 45m via spring sheet
    dispatchNsVueEvent(findById(host.root, 'player-sleep-sheet-btn')!, 'tap');
    await flushVue();
    expect(findById(host.root, 'sleep-action-sheet')).not.toBeNull();
    dispatchNsVueEvent(findById(host.root, 'sheet-opt-45m')!, 'tap');
    await new Promise((r) => setTimeout(r, 175));
    await flushVue();
    expect(activeApp.store.settings.sleepTimerEnabled).toBe(true);
    expect(activeApp.store.settings.sleepTimerMinutes).toBe(45);
  });

  it('supports two-way v-model on TextField (search), Slider (scrub & playback speed), and Switch (auto-download & sleep timer)', async () => {
    const inputTexts = new Map<NodeId, string>();
    const sliderValues = new Map<NodeId, number>();
    const switchStates = new Map<NodeId, number>();

    const kernel = createKernel({
      layout: createMasonLayoutEngine(),
      widgets: {
        [WidgetOpcode.INPUT]: (id, propId, _a0, _a1, slab) => {
          if (propId === INPUT_WIDGET_PROPS.TEXT && slab) {
            inputTexts.set(id, decodeSlabUtf8(slab));
          }
        },
        [WidgetOpcode.SLIDER]: (id, propId, arg0) => {
          if (propId === SLIDER_WIDGET_PROPS.VALUE) {
            sliderValues.set(id, u32ToF32(arg0));
          }
        },
        [WidgetOpcode.SWITCH]: (id, propId, arg0) => {
          if (propId === SWITCH_WIDGET_PROPS.CHECKED) {
            switchStates.set(id, arg0);
          }
        },
      },
    });

    const host = createNsVueHostContext({
      kernel,
      viewport: { width: 393, height: 800 },
    });

    activeApp = await mountPodcastApp({
      hostContext: host,
      storeOptions: { offlineOnly: true, forceHeadlessAudio: true, autoTickMs: 0 },
    });
    await flushVue();

    // 1. TextField v-model on Discover Search
    const searchInput = findById(host.root, 'discover-search-input')!;
    expect(searchInput.opcode).toBe(WidgetOpcode.INPUT);
    expect(dispatchNsVueEvent(searchInput, 'textChange', { value: 'darknet' })).toBe(true);
    await flushVue();

    expect(inputTexts.get(searchInput.id)).toBe('darknet');
    expect(activeApp.store.searchResults.value.length).toBe(1);
    expect(activeApp.store.searchResults.value[0]!.id).toBe('show-darknet');

    // 2. Slider v-model for live scrub bar & playback speed inside Teleported FullPlayerSheet
    activeApp.store.openPlayerSheet();
    await flushVue();

    const scrubSlider = findById(host.root, 'player-scrub-slider')!;
    const speedSlider = findById(host.root, 'player-speed-slider')!;
    expect(scrubSlider.opcode).toBe(WidgetOpcode.SLIDER);
    expect(speedSlider.opcode).toBe(WidgetOpcode.SLIDER);

    expect(dispatchNsVueEvent(scrubSlider, 'valueChange', { value: 420 })).toBe(true);
    expect(dispatchNsVueEvent(speedSlider, 'valueChange', { value: 1.5 })).toBe(true);
    await flushVue();

    expect(activeApp.store.positionSec.value).toBe(420);
    expect(activeApp.store.playbackRate.value).toBeCloseTo(1.5);
    expect(sliderValues.get(scrubSlider.id)).toBeCloseTo(420);
    expect(sliderValues.get(speedSlider.id)).toBeCloseTo(1.5);

    activeApp.store.closePlayerSheet();
    await flushVue();

    // 3. Switch v-model on Settings screen (auto-download & sleep timer)
    await activeApp.router.push('/settings');
    await flushVue();

    const autoDlSwitch = findById(host.root, 'settings-auto-download-switch')!;
    const sleepSwitch = findById(host.root, 'settings-sleep-timer-switch')!;
    expect(autoDlSwitch.opcode).toBe(WidgetOpcode.SWITCH);
    expect(sleepSwitch.opcode).toBe(WidgetOpcode.SWITCH);
    expect(activeApp.store.settings.autoDownload).toBe(true);
    expect(activeApp.store.settings.sleepTimerEnabled).toBe(false);

    expect(dispatchNsVueEvent(autoDlSwitch, 'checkedChange', { value: false })).toBe(true);
    expect(dispatchNsVueEvent(sleepSwitch, 'checkedChange', { value: true })).toBe(true);
    await flushVue();

    expect(activeApp.store.settings.autoDownload).toBe(false);
    expect(activeApp.store.settings.sleepTimerEnabled).toBe(true);
    expect(activeApp.store.sleepTimerRemainingSec.value).toBe(30 * 60);
    expect(switchStates.get(autoDlSwitch.id)).toBe(0);
    expect(switchStates.get(sleepSwitch.id)).toBe(1);
  });

  it('preserves Discover screen state and native kernel node across tab switches via <KeepAlive>', async () => {
    const host = createNsVueHostContext({
      viewport: { width: 393, height: 800 },
      layout: createMasonLayoutEngine(),
    });
    const backend = host.kernel.backend as JsKernelBackend;

    activeApp = await mountPodcastApp({
      hostContext: host,
      storeOptions: { offlineOnly: true, forceHeadlessAudio: true, autoTickMs: 0 },
    });
    await flushVue();

    const discoverBefore = findById(host.root, 'discover-screen')!;
    const discoverNodeId = discoverBefore.id;

    // Modify local Discover state (search query + category filter)
    const searchInput = findById(host.root, 'discover-search-input')!;
    dispatchNsVueEvent(searchInput, 'textChange', { value: 'syntax' });
    const techTile = findById(host.root, 'category-tile-technology')!;
    dispatchNsVueEvent(techTile, 'tap');
    await flushVue();

    // Switch to Subscriptions tab, then Queue tab
    await activeApp.router.push('/subscriptions');
    await flushVue();
    expect(findById(host.root, 'subscriptions-screen')).not.toBeNull();
    expect(backend.hasNode(discoverNodeId)).toBe(true);

    await activeApp.router.push('/queue');
    await flushVue();
    expect(findById(host.root, 'queue-screen')).not.toBeNull();
    expect(backend.hasNode(discoverNodeId)).toBe(true);

    // Switch back to Discover -> exact same component instance, native node, and search query preserved!
    await activeApp.router.push('/');
    await flushVue();
    const discoverAfter = findById(host.root, 'discover-screen')!;
    expect(discoverAfter.id).toBe(discoverNodeId);
    const searchAfter = findById(host.root, 'discover-search-input')!;
    expect(searchAfter.text).toBe('syntax');
    expect(findById(host.root, 'category-tile-technology')!.classes.has('active')).toBe(true);
  });

  it('teleports FullPlayerSheet into #player-sheet-host via <Teleport> + <Transition> and closes via Android Back before popping routes', async () => {
    const host = createNsVueHostContext({
      viewport: { width: 393, height: 800 },
      layout: createMasonLayoutEngine(),
    });
    const backend = host.kernel.backend as JsKernelBackend;

    activeApp = await mountPodcastApp({
      hostContext: host,
      storeOptions: { offlineOnly: true, forceHeadlessAudio: true, autoTickMs: 0 },
    });
    await flushVue();

    const overlayHost = findById(host.root, 'player-sheet-host')!;
    const routeViewport = findById(host.root, 'route-viewport')!;
    expect(backend.getChildren(overlayHost.id)).toEqual([]);

    // Navigate deep: / -> /show/show-syntax -> /episode/show-syntax/ep-syntax-842
    await activeApp.router.push('/show/show-syntax');
    await flushVue();
    expect(findById(host.root, 'show-detail-screen')).not.toBeNull();

    await activeApp.router.push('/episode/show-syntax/ep-syntax-842');
    await flushVue();
    expect(findById(host.root, 'episode-detail-screen')).not.toBeNull();
    expect(activeApp.router.currentRoute.value.path).toBe('/episode/show-syntax/ep-syntax-842');

    // Tap mini-player bar to expand Teleported full-screen player sheet
    const miniExpand = findById(host.root, 'mini-player-expand')!;
    expect(dispatchNsVueEvent(miniExpand, 'tap')).toBe(true);
    await flushVue();

    const sheet = findById(overlayHost, 'full-player-sheet')!;
    expect(sheet).not.toBeNull();
    expect(backend.getChildren(overlayHost.id)).toContain(sheet.id);
    expect(findById(routeViewport, 'full-player-sheet')).toBeNull();
    expect(sheet.style.opacity).toBe(1);

    // Hardware Back #1: closes Teleported player sheet FIRST, keeping route on /episode/...
    expect(host.triggerBack()).toBe(true);
    await flushVue();
    expect(activeApp.store.playerExpanded.value).toBe(false);
    expect(findById(overlayHost, 'full-player-sheet')).toBeNull();
    expect(activeApp.router.currentRoute.value.path).toBe('/episode/show-syntax/ep-syntax-842');

    // Hardware Back #2: pops vue-router from Episode Detail back to Show Detail
    expect(host.triggerBack()).toBe(true);
    await flushVue();
    expect(activeApp.router.currentRoute.value.path).toBe('/show/show-syntax');

    // Hardware Back #3: pops vue-router from Show Detail back to Discover root
    expect(host.triggerBack()).toBe(true);
    await flushVue();
    expect(activeApp.router.currentRoute.value.path).toBe('/');

    // Hardware Back #4 on root with empty history: returns false so Android exits cleanly
    expect(host.triggerBack()).toBe(false);
  });

  it('verifies CollectionView scoped slots, playback queue controls, live radio streams, and deterministic audio progression', async () => {
    const host = createNsVueHostContext({
      viewport: { width: 393, height: 800 },
      layout: createMasonLayoutEngine(),
    });

    activeApp = await mountPodcastApp({
      hostContext: host,
      storeOptions: { offlineOnly: true, forceHeadlessAudio: true, autoTickMs: 0 },
    });
    await flushVue();

    const { store, router } = activeApp;

    // Navigate to Queue screen and inspect CollectionView scoped slot items (with zero phantom 0x0 native host)
    await router.push('/queue');
    await flushVue();
    const initialQueueLen = store.queue.value.length;
    expect(initialQueueLen).toBeGreaterThanOrEqual(2);
    expect(findById(host.root, 'queue-item-0')).not.toBeNull();
    expect(findById(host.root, 'queue-item-1')).not.toBeNull();
    const queueCv = findById(host.root, 'queue-collection-view')!;
    const hasPhantomNativeHost = queueCv.children.some(
      (c) => c.kind === 'element' && (c as NsVueElement).classes.has('cv-native-host'),
    );
    expect(hasPhantomNativeHost).toBe(false);

    // Reorder queue item 1 -> 0 via vector icon tap
    const secondIdBefore = store.queue.value[1]!.id;
    const moveUpBtn = findById(host.root, 'queue-up-1')!;
    expect(dispatchNsVueEvent(moveUpBtn, 'tap')).toBe(true);
    await flushVue();
    expect(store.queue.value[0]!.id).toBe(secondIdBefore);

    // Skip to next queued track via Queue screen vector button
    const nextBtn = findById(host.root, 'queue-skip-next-btn')!;
    expect(dispatchNsVueEvent(nextBtn, 'tap')).toBe(true);
    await flushVue();
    expect(store.currentTrack.value?.id).toBe(secondIdBefore);
    expect(store.isPlaying.value).toBe(true);
    expect(store.queue.value.length).toBe(initialQueueLen - 1);

    // Deterministic audio tick scaled by 2.0x playback speed
    store.setPlaybackRate(2.0);
    store.seekTo(100);
    store.tickPlayback(10);
    expect(store.positionSec.value).toBe(120);

    // Reaching end of episode automatically advances to the next queued item
    const upcomingId = store.queue.value[0]!.id;
    store.seekTo(store.durationSec.value - 2);
    store.tickPlayback(5);
    expect(store.currentTrack.value?.id).toBe(upcomingId);
    expect(store.isPlaying.value).toBe(true);

    // Switch to a Live Radio stream
    store.playRadioStation(FIXTURE_RADIO_STATIONS[0]!, true);
    expect(store.currentTrack.value?.isLive).toBe(true);
    expect(store.currentTrack.value?.title).toBe(FIXTURE_RADIO_STATIONS[0]!.name);
    store.tickPlayback(15);
    expect(store.positionSec.value).toBe(15);

    // Clear queue renders CollectionView #empty scoped slot
    const clearBtn = findById(host.root, 'queue-clear-btn')!;
    dispatchNsVueEvent(clearBtn, 'tap');
    await flushVue();
    expect(store.queue.value.length).toBe(0);
    expect(findById(host.root, 'queue-empty-label')).not.toBeNull();

    // Verify ShowDetailScreen Subscribe triggers CelebrationFx + real artwork + visible episode rows
    await router.push('/show/show-darknet');
    await flushVue();
    const darknetEp0 = findById(host.root, 'show-ep-card-ep-darknet-154')!;
    const darknetEp1 = findById(host.root, 'show-ep-card-ep-darknet-153')!;
    expect(darknetEp0).not.toBeNull();
    expect(darknetEp1).not.toBeNull();
    expect(host.getRect(darknetEp0.id).height).toBeGreaterThan(40);
    expect(host.getRect(darknetEp1.id).height).toBeGreaterThan(40);

    await router.push('/show/show-acquired');
    await flushVue();
    expect(store.isSubscribed('show-acquired')).toBe(false);
    const subBtn = findById(host.root, 'show-subscribe-btn')!;
    dispatchNsVueEvent(subBtn, 'tap');
    await flushVue();
    expect(store.isSubscribed('show-acquired')).toBe(true);
    expect(findById(host.root, 'celebration-fx-overlay')).not.toBeNull();
    expect(findAllByTag(host.root, 'Image').length).toBeGreaterThan(4);
  });

  it('parses RSS 2.0 XML feeds, queries Apple iTunes Search API with offline fallback, and bridges Android MediaPlayer', async () => {
    expect(parseRssDuration('01:02:15')).toBe(3735);
    expect(parseRssDuration('32:45')).toBe(1965);
    expect(parseRssDuration('900')).toBe(900);

    const parsed = parseRssFeed(SAMPLE_RSS_XML, 'show-syntax');
    expect(parsed).toHaveLength(2);
    expect(parsed[0]!.id).toBe('rss-ep-900');
    expect(parsed[0]!.title).toBe('900: NativeScript Next & Vue SFC Architecture');
    expect(parsed[0]!.description).toBe(
      'Deep dive into real SFC compilation and zero-DOM native layout.',
    );
    expect(parsed[0]!.durationSec).toBe(3735);
    expect(parsed[0]!.audioUrl).toBe('https://cdn.example.com/syntax-900.mp3');
    expect(parsed[1]!.title).toBe('899: Scoped Styles & Virtualized Lists');

    const mockFetchOnline = vi.fn(async () => ({
      ok: true,
      json: async () => ({
        results: [
          {
            collectionId: 1253186678,
            collectionName: 'Syntax Live API Result',
            artistName: 'Wes & Scott',
            primaryGenreName: 'Technology',
            artworkUrl600: 'https://example.com/art.jpg',
            feedUrl: 'https://feed.syntax.fm/rss',
            trackCount: 850,
          },
        ],
      }),
    })) as unknown as typeof fetch;

    const onlineRes = await searchPodcasts('syntax', { fetchImpl: mockFetchOnline });
    expect(onlineRes.source).toBe('itunes');
    expect(onlineRes.shows[0]!.title).toBe('Syntax Live API Result');

    const mockFetchOffline = vi.fn(async () => {
      throw new Error('Network offline');
    }) as unknown as typeof fetch;
    const fallbackRes = await searchPodcasts('darknet', { fetchImpl: mockFetchOffline });
    expect(fallbackRes.source).toBe('offline');
    expect(fallbackRes.shows[0]!.id).toBe('show-darknet');

    const calls: string[] = [];
    class FakeMediaPlayer {
      reset() { calls.push('reset'); }
      setDataSource(url: string) { calls.push(`setDataSource:${url}`); }
      prepare() { calls.push('prepare'); }
      start() { calls.push('start'); }
      pause() { calls.push('pause'); }
      stop() { calls.push('stop'); }
      release() { calls.push('release'); }
      seekTo(ms: number) { calls.push(`seekTo:${ms}`); }
      getCurrentPosition() { return 12000; }
      getDuration() { return 60000; }
      isPlaying() { return true; }
      getPlaybackParams() {
        return {
          setSpeed: (s: number) => {
            calls.push(`speed:${s}`);
            return { speed: s };
          },
        };
      }
      setPlaybackParams() { calls.push('setPlaybackParams'); }
    }

    const g = globalThis as Record<string, unknown>;
    const prevAndroid = g['android'];
    g['android'] = { media: { MediaPlayer: FakeMediaPlayer } };
    try {
      const ctrl = new AudioPlaybackController({}, { autoTickMs: 0 });
      expect(ctrl.backend).toBe('android-media-player');
      ctrl.load(
        {
          id: 't1',
          title: 'Android Test',
          subtitle: 'Show',
          artworkUrl: '',
          audioUrl: 'https://cdn.example.com/test.mp3',
          durationSec: 60,
          isLive: false,
          accentColor: '#38BDF8',
        },
        true,
      );
      ctrl.setPlaybackRate(1.25);
      ctrl.seekTo(15);
      ctrl.pause();
      ctrl.destroy();

      expect(calls).toContain('setDataSource:https://cdn.example.com/test.mp3');
      expect(calls).toContain('start');
      expect(calls).toContain('speed:1.25');
      expect(calls).toContain('seekTo:15000');
      expect(calls).toContain('pause');
      expect(calls).toContain('release');
    } finally {
      if (prevAndroid === undefined) {
        delete g['android'];
      } else {
        g['android'] = prevAndroid;
      }
    }
  });

  it('decrements sleepTimerRemainingSec by actual tick deltaSec and never on seekTo()', () => {
    const store = createPodcastStore({
      offlineOnly: true,
      forceHeadlessAudio: true,
      autoTickMs: 0,
    });
    try {
      expect(store.positionSec.value).toBe(125);
      store.setSleepTimer(true, 1); // 60 seconds
      store.togglePlayPause();
      expect(store.isPlaying.value).toBe(true);
      expect(store.sleepTimerRemainingSec.value).toBe(60);

      // Seeking multiple times must NOT decrement the sleep timer
      store.seekTo(200);
      store.seekTo(350);
      store.seekTo(50);
      expect(store.sleepTimerRemainingSec.value).toBe(60);

      // tickPlayback(10) decrements by 10 (not hardcoded 1)
      store.tickPlayback(10);
      expect(store.sleepTimerRemainingSec.value).toBe(50);

      // Expiring the remaining 50s pauses playback and clears sleep timer
      store.tickPlayback(50);
      expect(store.isPlaying.value).toBe(false);
      expect(store.settings.sleepTimerEnabled).toBe(false);
      expect(store.sleepTimerRemainingSec.value).toBeNull();
    } finally {
      store.destroy();
    }
  });

  it('resets playback position, duration, error state, and speed consistently on previousTrack()', () => {
    const store = createPodcastStore({
      offlineOnly: true,
      forceHeadlessAudio: true,
      autoTickMs: 0,
    });
    try {
      const firstTrack = store.currentTrack.value!;
      const secondTrack = store.queue.value[0]!;

      store.setPlaybackRate(1.5);
      store.playTrack(secondTrack, true);
      expect(store.currentTrack.value?.id).toBe(secondTrack.id);
      expect(store.history.value[0]?.id).toBe(firstTrack.id);

      // Simulate an audio error and small position (<= 10s so previousTrack jumps to previous track)
      store.seekTo(5);
      store.lastAudioError.value = 'Simulated stream hiccup';

      expect(store.previousTrack()).toBe(true);
      expect(store.currentTrack.value?.id).toBe(firstTrack.id);
      expect(store.positionSec.value).toBe(0);
      expect(store.durationSec.value).toBe(firstTrack.durationSec);
      expect(store.lastAudioError.value).toBeNull();
      expect(store.audio.currentPlaybackRate).toBeCloseTo(1.5);
    } finally {
      store.destroy();
    }
  });

  it('ignores stale Android onPrepared/onCompletion callbacks, applies initialPositionSec on prepare, and clears listeners on destroy()', () => {
    const calls: string[] = [];
    const preparedListeners: Array<{ onPrepared: (mp: AsyncFakeMediaPlayer) => void }> = [];
    const completionListeners: Array<{ onCompletion: (mp: AsyncFakeMediaPlayer) => void }> = [];

    class AsyncFakeMediaPlayer {
      static OnPreparedListener = class {
        constructor(public impl: { onPrepared(mp: AsyncFakeMediaPlayer): void }) {}
      };
      static OnCompletionListener = class {
        constructor(public impl: { onCompletion(mp: AsyncFakeMediaPlayer): void }) {}
      };
      reset() { calls.push('reset'); }
      setDataSource(url: string) { calls.push(`setDataSource:${url}`); }
      prepareAsync() { calls.push('prepareAsync'); }
      start() { calls.push('start'); }
      pause() { calls.push('pause'); }
      stop() { calls.push('stop'); }
      release() { calls.push('release'); }
      seekTo(ms: number) { calls.push(`seekTo:${ms}`); }
      getCurrentPosition() { return 0; }
      getDuration() { return 600000; }
      isPlaying() { return false; }
      setOnPreparedListener(listener: unknown) {
        if (listener === null) {
          calls.push('clearPreparedListener');
        } else {
          preparedListeners.push((listener as { impl: { onPrepared(mp: AsyncFakeMediaPlayer): void } }).impl);
        }
      }
      setOnCompletionListener(listener: unknown) {
        if (listener === null) {
          calls.push('clearCompletionListener');
        } else {
          completionListeners.push((listener as { impl: { onCompletion(mp: AsyncFakeMediaPlayer): void } }).impl);
        }
      }
      setOnErrorListener(listener: unknown) {
        if (listener === null) {
          calls.push('clearErrorListener');
        }
      }
    }

    const g = globalThis as Record<string, unknown>;
    const prevAndroid = g['android'];
    g['android'] = { media: { MediaPlayer: AsyncFakeMediaPlayer } };

    const endedSpy = vi.fn();
    const stateSpy = vi.fn();
    const trackA = {
      id: 'track-a',
      title: 'Track A',
      subtitle: 'Show A',
      artworkUrl: '',
      audioUrl: 'https://cdn.example.com/a.mp3',
      durationSec: 600,
      isLive: false,
      accentColor: '#38BDF8',
    };
    const trackB = {
      ...trackA,
      id: 'track-b',
      title: 'Track B',
      audioUrl: 'https://cdn.example.com/b.mp3',
    };

    try {
      const ctrl = new AudioPlaybackController(
        { onEnded: endedSpy, onStateChange: stateSpy },
        { autoTickMs: 0 },
      );

      // Load track A with deferred initialPositionSec=125 (autoPlay=false): no seekTo before onPrepared
      ctrl.load(trackA, false, 125);
      expect(calls).not.toContain('seekTo:125000');
      expect(ctrl.currentPositionSec).toBe(125);

      const stalePreparedA = preparedListeners[0]!;
      const staleCompletionA = completionListeners[0]!;

      // Switch to track B before track A finishes preparing
      ctrl.load(trackB, true, 45);
      const preparedB = preparedListeners[1]!;

      // Firing stale track A callbacks must be completely ignored
      const callsBeforeStale = calls.length;
      stalePreparedA.onPrepared(new AsyncFakeMediaPlayer());
      staleCompletionA.onCompletion(new AsyncFakeMediaPlayer());
      expect(calls.length).toBe(callsBeforeStale);
      expect(endedSpy).not.toHaveBeenCalled();

      // Firing active track B onPrepared applies deferred initialPositionSec=45 and starts playback
      preparedB.onPrepared(new AsyncFakeMediaPlayer());
      expect(calls).toContain('seekTo:45000');
      expect(calls).toContain('start');

      // Destroy must clear all native listeners BEFORE release()
      ctrl.destroy();
      const clearPrepIdx = calls.indexOf('clearPreparedListener');
      const clearCompIdx = calls.indexOf('clearCompletionListener');
      const clearErrIdx = calls.indexOf('clearErrorListener');
      const releaseIdx = calls.indexOf('release');
      expect(clearPrepIdx).toBeGreaterThan(-1);
      expect(clearCompIdx).toBeGreaterThan(-1);
      expect(clearErrIdx).toBeGreaterThan(-1);
      expect(releaseIdx).toBeGreaterThan(clearPrepIdx);
      expect(releaseIdx).toBeGreaterThan(clearCompIdx);
      expect(releaseIdx).toBeGreaterThan(clearErrIdx);

      // Post-destroy onPrepared callback must also be ignored
      const callsAfterDestroy = calls.length;
      preparedB.onPrepared(new AsyncFakeMediaPlayer());
      expect(calls.length).toBe(callsAfterDestroy);
    } finally {
      if (prevAndroid === undefined) {
        delete g['android'];
      } else {
        g['android'] = prevAndroid;
      }
    }
  });

  it('prevents out-of-order async search responses from overwriting newer search results', async () => {
    const store = createPodcastStore({
      offlineOnly: false,
      forceHeadlessAudio: true,
      autoTickMs: 0,
    });

    type DeferredResponse = { resolve: (val: unknown) => void };
    const pendingByTerm = new Map<string, DeferredResponse>();

    const mockFetch = vi.fn((url: string | URL | Request) => {
      const urlStr = String(url);
      const term = new URL(urlStr).searchParams.get('term') ?? '';
      return new Promise((resolve) => {
        pendingByTerm.set(term, { resolve });
      });
    }) as unknown as typeof fetch;

    try {
      const slowFirst = store.runSearch('alpha', { fetchImpl: mockFetch });
      const fastSecond = store.runSearch('beta', { fetchImpl: mockFetch });

      // Newer search ("beta") resolves first
      pendingByTerm.get('beta')!.resolve({
        ok: true,
        json: async () => ({
          results: [
            {
              collectionId: 202,
              collectionName: 'Beta Podcast',
              artistName: 'Beta Host',
              primaryGenreName: 'Technology',
              artworkUrl600: 'https://example.com/beta.jpg',
              feedUrl: 'https://example.com/beta.rss',
              trackCount: 20,
            },
          ],
        }),
      });
      await fastSecond;
      expect(store.searchResults.value[0]?.title).toBe('Beta Podcast');
      expect(store.isSearching.value).toBe(false);

      // Older search ("alpha") resolves late — must NOT overwrite "Beta Podcast"
      pendingByTerm.get('alpha')!.resolve({
        ok: true,
        json: async () => ({
          results: [
            {
              collectionId: 101,
              collectionName: 'Alpha Stale Podcast',
              artistName: 'Alpha Host',
              primaryGenreName: 'Technology',
              artworkUrl600: 'https://example.com/alpha.jpg',
              feedUrl: 'https://example.com/alpha.rss',
              trackCount: 10,
            },
          ],
        }),
      });
      await slowFirst;
      expect(store.searchResults.value[0]?.title).toBe('Beta Podcast');
      expect(store.isSearching.value).toBe(false);
    } finally {
      store.destroy();
    }
  });

  it('creates only one router bundle, skips auto-boot under Vitest, and leaves no dangling intervals on mountPodcastApp() teardown', async () => {
    expect(getAutoBootedPodcastApp()).toBeNull();

    const routerSpy = vi.spyOn(routerModule, 'createPodcastAppRouter');
    const activeIntervals = new Set<unknown>();
    const origSetInterval = globalThis.setInterval;
    const origClearInterval = globalThis.clearInterval;

    const setIntervalSpy = vi.spyOn(globalThis, 'setInterval').mockImplementation(((
      ...args: Parameters<typeof setInterval>
    ) => {
      const handle = origSetInterval(...args);
      activeIntervals.add(handle);
      return handle;
    }) as typeof setInterval);

    const clearIntervalSpy = vi.spyOn(globalThis, 'clearInterval').mockImplementation(((
      handle?: Parameters<typeof clearInterval>[0],
    ) => {
      if (handle !== undefined) {
        activeIntervals.delete(handle);
      }
      return origClearInterval(handle);
    }) as typeof clearInterval);

    try {
      const host = createNsVueHostContext({
        viewport: { width: 393, height: 800 },
        layout: createMasonLayoutEngine(),
      });

      const mounted = await mountPodcastApp({
        hostContext: host,
        storeOptions: { offlineOnly: true, forceHeadlessAudio: true, autoTickMs: 250 },
      });

      // Exactly ONE router bundle created (no leaked throwaway bundle)
      expect(routerSpy).toHaveBeenCalledTimes(1);
      expect(routerSpy).toHaveBeenCalledWith(host);

      // Start playback (starts audio autoTick interval) and push a route (binds back handler)
      mounted.store.togglePlayPause();
      expect(activeIntervals.size).toBeGreaterThan(0);

      await mounted.router.push('/queue');
      await flushVue();

      mounted.destroy();

      // Teardown clears all intervals and detaches back handler cleanly
      expect(activeIntervals.size).toBe(0);
      expect(host.triggerBack()).toBe(false);
    } finally {
      setIntervalSpy.mockRestore();
      clearIntervalSpy.mockRestore();
      routerSpy.mockRestore();
    }
  });

  it('supports dual-mode routing: <KeepAlive> tabs + <NsStackRouterView> Show -> Episode push/pop preserving Discover state and LIFO Back', async () => {
    const host = createNsVueHostContext({
      viewport: { width: 393, height: 800 },
      layout: createMasonLayoutEngine(),
    });
    const backend = host.kernel.backend as JsKernelBackend;

    activeApp = await mountPodcastApp({
      hostContext: host,
      storeOptions: { offlineOnly: true, forceHeadlessAudio: true, autoTickMs: 0 },
    });
    await flushVue();

    // Stack deck is empty overlay at startup (renders nothing so zero touch blocking on Discover)
    expect(activeApp.stackRouter.depth.value).toBe(0);
    expect(findById(host.root, 'podcast-stack-deck')).toBeNull();

    // Record Discover root NodeId and mutate local search state
    const discoverBefore = findById(host.root, 'discover-screen')!;
    const discoverNodeId = discoverBefore.id;
    dispatchNsVueEvent(findById(host.root, 'discover-search-input')!, 'textChange', {
      value: 'darknet',
    });
    await flushVue();

    // Tap Darknet Diaries card on Discover -> pushes ShowDetailScreen onto <NsStackRouterView>
    const darknetCard = findById(host.root, 'featured-show-show-darknet')!;
    expect(dispatchNsVueEvent(darknetCard, 'tap')).toBe(true);
    await flushVue();

    expect(activeApp.stackRouter.depth.value).toBe(1);
    expect(findById(host.root, 'podcast-stack-deck')).not.toBeNull();
    const showDetail = findById(host.root, 'show-detail-screen')!;
    const showDetailNodeId = showDetail.id;
    expect(showDetail).not.toBeNull();

    // Discover remains mounted underneath with exact same NodeId & search state!
    expect(backend.hasNode(discoverNodeId)).toBe(true);
    expect(findById(host.root, 'discover-screen')!.id).toBe(discoverNodeId);

    // ShowDetailScreen renders Darknet Diaries episodes with real layout height > 40dp
    const ep154Card = findById(host.root, 'show-ep-card-ep-darknet-154')!;
    const ep153Card = findById(host.root, 'show-ep-card-ep-darknet-153')!;
    expect(ep154Card).not.toBeNull();
    expect(ep153Card).not.toBeNull();
    expect(host.getRect(ep154Card.id).height).toBeGreaterThan(40);
    expect(host.getRect(ep153Card.id).height).toBeGreaterThan(40);

    // Tap Episode 154 -> pushes EpisodeDetailScreen onto <NsStackRouterView> (depth = 2)
    const ep154OpenBtn = findById(host.root, 'show-ep-open-ep-darknet-154')!;
    expect(dispatchNsVueEvent(ep154OpenBtn, 'tap')).toBe(true);
    await flushVue();

    expect(activeApp.stackRouter.depth.value).toBe(2);
    expect(findById(host.root, 'episode-detail-screen')).not.toBeNull();
    expect(findById(host.root, 'episode-detail-title')!.text).toContain('Ep 154');
    // ShowDetailScreen remains mounted underneath with identical NodeId
    expect(backend.hasNode(showDetailNodeId)).toBe(true);

    // Expand Teleported FullPlayerSheet on top of stack
    dispatchNsVueEvent(findById(host.root, 'mini-player-expand')!, 'tap');
    await flushVue();
    expect(activeApp.store.playerExpanded.value).toBe(true);

    // Hardware Back #1: closes FullPlayerSheet FIRST (stack depth stays 2)
    expect(host.triggerBack()).toBe(true);
    await flushVue();
    expect(activeApp.store.playerExpanded.value).toBe(false);
    expect(activeApp.stackRouter.depth.value).toBe(2);

    // Hardware Back #2: pops EpisodeDetailScreen back to ShowDetailScreen (same NodeId)
    expect(host.triggerBack()).toBe(true);
    await flushVue();
    expect(activeApp.stackRouter.depth.value).toBe(1);
    expect(findById(host.root, 'episode-detail-screen')).toBeNull();
    expect(findById(host.root, 'show-detail-screen')!.id).toBe(showDetailNodeId);

    // Hardware Back #3: pops ShowDetailScreen back to Discover (exact same NodeId & search text)
    expect(host.triggerBack()).toBe(true);
    await flushVue();
    expect(activeApp.stackRouter.depth.value).toBe(0);
    expect(findById(host.root, 'podcast-stack-deck')).toBeNull();
    expect(findById(host.root, 'discover-screen')!.id).toBe(discoverNodeId);
    expect(findById(host.root, 'discover-search-input')!.text).toBe('darknet');

    // Hardware Back #4 at root with empty stack & history: returns false for clean Android exit
    expect(host.triggerBack()).toBe(false);

    // Push ShowDetail again, then tap Queue tab -> clears overlay stack and switches to Queue tab
    dispatchNsVueEvent(findById(host.root, 'featured-show-show-syntax')!, 'tap');
    await flushVue();
    expect(activeApp.stackRouter.depth.value).toBe(1);

    dispatchNsVueEvent(findById(host.root, 'tab-btn-queue')!, 'tap');
    await flushVue();
    expect(activeApp.stackRouter.depth.value).toBe(0);
    expect(findById(host.root, 'podcast-stack-deck')).toBeNull();
    expect(activeApp.router.currentRoute.value.path).toBe('/queue');
    expect(findById(host.root, 'queue-screen')).not.toBeNull();
  });

  it('renders FormattedString rich show notes with clickable timestamp spanTap, attaches native 0xA8 doubleTap on artwork, and opens Episode Quick Actions sheet', async () => {
    const formattedPayloads = new Map<NodeId, string>();
    const enabledGestures: Array<{ nodeId: NodeId; type: number }> = [];

    const kernel = createKernel({
      layout: createMasonLayoutEngine(),
      widgets: {
        [WidgetOpcode.TEXT]: (nodeId, propId, _a0, _a1, slab) => {
          if (propId === FORMATTED_STRING_PROP_ID && slab) {
            formattedPayloads.set(nodeId, decodeSlabUtf8(slab));
          }
        },
        [GESTURES_WIDGET_OPCODE]: (nodeId, propId, arg0) => {
          if (propId === GestureProp.ENABLE_RECOGNIZER) {
            enabledGestures.push({ nodeId, type: arg0 });
          }
        },
      },
    });

    const host = createNsVueHostContext({
      kernel,
      viewport: { width: 393, height: 800 },
    });

    activeApp = await mountPodcastApp({
      hostContext: host,
      storeOptions: { offlineOnly: true, forceHeadlessAudio: true, autoTickMs: 0 },
    });
    await flushVue();

    // Verify subtle boxShadow elevation restored on Discover hero card + MiniPlayer card
    const heroCard = findById(host.root, 'discover-hero-spotlight')!;
    expect(heroCard.appliedCssProps.get('boxShadow')).toContain('rgba');
    const miniProgress = findById(host.root, 'mini-player-progress')!;
    expect(miniProgress).not.toBeNull();

    // Open Show Detail -> open Episode Quick Actions sheet -> Play Next
    dispatchNsVueEvent(findById(host.root, 'featured-show-show-darknet')!, 'tap');
    await flushVue();
    const epActionsBtn = findById(host.root, 'show-ep-actions-ep-darknet-154')!;
    expect(dispatchNsVueEvent(epActionsBtn, 'tap')).toBe(true);
    await flushVue();
    expect(findById(host.root, 'sleep-action-sheet')).not.toBeNull();
    dispatchNsVueEvent(findById(host.root, 'sheet-opt-play-next')!, 'tap');
    await new Promise((r) => setTimeout(r, 175));
    await flushVue();
    expect(activeApp.store.queue.value[0]?.id).toBe('ep-darknet-154');

    // Open Episode Detail -> verify FormattedString propId=120 emitted with timestamp links
    dispatchNsVueEvent(findById(host.root, 'show-ep-open-ep-darknet-154')!, 'tap');
    await flushVue();
    const richNotes = findById(host.root, 'episode-rich-notes')!;
    expect(richNotes).not.toBeNull();
    const encodedJson = formattedPayloads.get(richNotes.id);
    expect(encodedJson).toBeDefined();
    const parsedSpans = JSON.parse(encodedJson!) as Array<{ t: string; link?: string }>;
    const tsSpan = parsedSpans.find((s) => s.link?.startsWith('timestamp:') && s.link !== 'timestamp:0');
    expect(tsSpan).toBeDefined();
    const targetSec = Number.parseInt(tsSpan!.link!.slice('timestamp:'.length), 10);

    // Dispatch native spanTap on that timestamp -> plays episode & seeks to chapter seconds!
    expect(host.dispatchNodeEvent(richNotes.id, SPAN_TAP_EVENT, tsSpan!.link!)).toBe(true);
    await flushVue();
    expect(activeApp.store.currentTrack.value?.id).toBe('ep-darknet-154');
    expect(activeApp.store.positionSec.value).toBe(targetSec);
    expect(activeApp.store.toast.value?.message).toContain('Jumped to');

    // Open FullPlayerSheet -> verify native 0xA8 DOUBLE_TAP registered on 268dp artwork frame
    activeApp.store.openPlayerSheet();
    await flushVue();
    const artworkFrame = findById(host.root, 'sheet-artwork-frame')!;
    expect(
      enabledGestures.some(
        (g) => g.nodeId === artworkFrame.id && g.type === GestureType.DOUBLE_TAP,
      ),
    ).toBe(true);

    // Simulate native Android 0xA8 doubleTap JSON event -> toggles play/pause!
    const wasPlaying = activeApp.store.isPlaying.value;
    expect(
      host.dispatchNodeEvent(
        artworkFrame.id,
        'gesture',
        JSON.stringify({
          type: GestureType.DOUBLE_TAP,
          name: 'doubleTap',
          state: 3,
          x: 134,
          y: 134,
          timestamp: Date.now(),
        }),
      ),
    ).toBe(true);
    await flushVue();
    expect(activeApp.store.isPlaying.value).toBe(!wasPlaying);
  });
});
