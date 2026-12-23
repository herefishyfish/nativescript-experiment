/**
 * Micro-Interactions & Engine Control Showcases (Demos 6–10) with spacious 200–240dp arenas:
 *   6. Toast Notification Queue & Mid-Flight Spam Retarget
 *   7. Segmented Tab Pill & Horizontal Page Slide
 *   8. Skeleton Shimmer Loader -> Staggered Feed Reveal
 *   9. Social Like Heart Burst & Shopping Cart Badge Bounce
 *  10. Native Playback Scrubber (0x69) & 10-Bar Audio Equalizer
 */
import { Label, StackLayout } from '@ns-experiment/compat';
import type { AnimationEngine, AnimationHandle } from '@ns-experiment/widget-animations';
import { delayMs } from '../android-helpers.js';
import { makeActionButton, makeDemoStageCard, placeAbs } from '../ui-kit.js';

export function buildMicroAndEngineDemos(
  container: StackLayout,
  deckEngine: AnimationEngine<number>,
  flushDeck: () => void,
): void {
  container.addChild(buildToastQueueDemo());
  container.addChild(buildSegmentedTabsDemo());
  container.addChild(buildSkeletonShimmerDemo(deckEngine, flushDeck));
  container.addChild(buildHeartAndCartDemo());
  container.addChild(buildPlaybackAndEqualizerDemo(deckEngine, flushDeck));
}

/* ---------------------------------------------------------------------------
 * Demo 6: Toast Notification Banner & Queue (200dp stage)
 * ------------------------------------------------------------------------- */
function buildToastQueueDemo(): StackLayout {
  const { card, stage, controls, statusLabel } = makeDemoStageCard(
    'TOAST',
    'Notification Banner & Spam Retarget',
    'Elevated notification pill drops in on a spring, holds, and slides out. Rapid taps retarget cleanly.',
    200,
    '#10b981',
  );
  statusLabel.text = 'Tap any toast below (try Spam 3x!)';

  // Background mock message thread
  for (let i = 0; i < 2; i++) {
    const msg = placeAbs(new Label(), 20, 96 + i * 44);
    msg.text = i === 0 ? '  Design review starts in 10 min' : '  Build #418 deployed to Pixel 7';
    msg.color = '#64748b';
    msg.fontSize = 12;
    msg.width = 308;
    msg.height = 34;
    msg.borderRadius = 8;
    msg.backgroundColor = '#111b2e';
    stage.addChild(msg);
  }

  const toast = placeAbs(new Label(), 24, 18);
  toast.text = '  Message Sent Successfully';
  toast.color = '#ffffff';
  toast.fontSize = 13;
  toast.fontWeight = 'bold';
  toast.textAlignment = 'center';
  toast.width = 300;
  toast.height = 50;
  toast.borderRadius = 25;
  toast.backgroundColor = '#10b981';
  toast.translateY = -80;
  toast.opacity = 0;
  stage.addChild(toast);

  let toastSeq = 0;
  const showToast = (msg: string, color: string) => {
    const seq = ++toastSeq;
    toast.text = msg;
    statusLabel.text = `Active toast #${seq}: ${msg}`;
    void toast.animate({
      translate: { x: 0, y: 8 },
      scale: { x: 1, y: 1 },
      opacity: 1,
      backgroundColor: color,
      curve: { kind: 'spring', tension: 290, friction: 19, mass: 1 },
    });
    void delayMs(1600).then(() => {
      if (seq !== toastSeq) return;
      void toast.animate({
        translate: { x: 0, y: -80 },
        scale: { x: 0.92, y: 0.92 },
        opacity: 0,
        duration: 220,
        curve: 'easeIn',
      });
    });
  };

  controls.addChild(makeActionButton('Success', '#10b981', () => showToast('Saved to Cloud Sync', '#10b981')));
  controls.addChild(makeActionButton('Warning', '#d97706', () => showToast('Reconnecting to Server...', '#d97706')));
  controls.addChild(makeActionButton('Error', '#e11d48', () => showToast('Upload Failed - Tap Undo', '#e11d48')));
  controls.addChild(
    makeActionButton('Spam 3x', '#6366f1', () => {
      showToast('1/3 Connecting...', '#0284c7');
      void delayMs(280).then(() => showToast('2/3 Syncing 14 items...', '#7c3aed'));
      void delayMs(560).then(() => showToast('3/3 All Caught Up!', '#10b981'));
    }),
  );

  return card;
}

/* ---------------------------------------------------------------------------
 * Demo 7: Segmented Tab Pill & Page Slide (210dp stage)
 * ------------------------------------------------------------------------- */
function buildSegmentedTabsDemo(): StackLayout {
  const { card, stage, controls, statusLabel } = makeDemoStageCard(
    'TABS',
    'Segmented Pill & Content Slide',
    'Active pill indicator glides on a snappy spring while the content card transitions in sync.',
    210,
    '#0ea5e9',
  );

  const track = placeAbs(new Label(), 18, 16);
  track.width = 312;
  track.height = 44;
  track.borderRadius = 22;
  track.backgroundColor = '#1e293b';
  stage.addChild(track);

  const activePill = placeAbs(new Label(), 22, 20);
  activePill.width = 100;
  activePill.height = 36;
  activePill.borderRadius = 18;
  activePill.backgroundColor = '#0284c7';
  stage.addChild(activePill);

  const tabMeta = [
    { name: 'For You', x: 0, pillBg: '#0284c7', cardBg: '#1e3a8a', body: 'Curated For You\n12 new stories tailored to your topics.' },
    { name: 'Following', x: 102, pillBg: '#7c3aed', cardBg: '#3b0764', body: 'Following Feed\n8 fresh updates from people you follow.' },
    { name: 'Saved', x: 204, pillBg: '#059669', cardBg: '#064e3b', body: 'Saved Bookmarks\n24 articles queued for offline reading.' },
  ];

  const previewCard = placeAbs(new Label(), 18, 76);
  previewCard.text = tabMeta[0]!.body;
  previewCard.color = '#f8fafc';
  previewCard.fontSize = 14;
  previewCard.fontWeight = 'bold';
  previewCard.textWrap = true;
  previewCard.padding = 20;
  previewCard.width = 312;
  previewCard.height = 114;
  previewCard.borderRadius = 16;
  previewCard.backgroundColor = tabMeta[0]!.cardBg;
  stage.addChild(previewCard);

  let currentTab = 0;
  const selectTab = (idx: number) => {
    const dir = idx >= currentTab ? 1 : -1;
    currentTab = idx;
    const m = tabMeta[idx]!;
    statusLabel.text = `Active tab: ${m.name}`;
    void activePill.animate({
      translate: { x: m.x, y: 0 },
      backgroundColor: m.pillBg,
      curve: { kind: 'spring', tension: 320, friction: 24, mass: 1 },
    });
    previewCard.translateX = dir * 36;
    previewCard.opacity = 0.25;
    previewCard.text = m.body;
    void previewCard.animate({
      translate: { x: 0, y: 0 },
      opacity: 1,
      backgroundColor: m.cardBg,
      curve: { kind: 'spring', tension: 260, friction: 24, mass: 1 },
    });
  };

  for (let i = 0; i < tabMeta.length; i++) {
    const tLbl = placeAbs(new Label(), 22 + i * 102, 26);
    tLbl.text = tabMeta[i]!.name;
    tLbl.color = '#ffffff';
    tLbl.fontSize = 12;
    tLbl.fontWeight = 'bold';
    tLbl.textAlignment = 'center';
    tLbl.width = 100;
    tLbl.height = 24;
    const idx = i;
    tLbl.on('tap', () => selectTab(idx));
    stage.addChild(tLbl);
    controls.addChild(makeActionButton(tabMeta[i]!.name, tabMeta[i]!.pillBg, () => selectTab(idx)));
  }
  statusLabel.text = 'Active tab: For You (tap labels or buttons)';

  return card;
}

/* ---------------------------------------------------------------------------
 * Demo 8: Skeleton Shimmer Loader -> Staggered Feed Reveal (230dp stage)
 * ------------------------------------------------------------------------- */
function buildSkeletonShimmerDemo(
  deckEngine: AnimationEngine<number>,
  flushDeck: () => void,
): StackLayout {
  const { card, stage, controls, statusLabel } = makeDemoStageCard(
    'SHIMMER',
    'Skeleton Shimmer -> Feed Reveal',
    'Infinite alternating Choreographer opacity shimmer stops cleanly and stagger-springs real feed items in.',
    230,
    '#eab308',
  );
  statusLabel.text = 'Tap Start Shimmer, then Load Data!';

  const shimmerBars: Label[] = [];
  const feedRows: Label[] = [];
  const feedTexts = [
    '  NativeScript 9.0 Animation Engine Released',
    '  90Hz Choreographer Springs Over SAB Ring',
    '  FLIP Shared Transitions Without Layout Thrash',
  ];

  for (let i = 0; i < 3; i++) {
    const sh = placeAbs(new Label(), 18, 22 + i * 64);
    sh.width = i === 1 ? 260 : 312;
    sh.height = 48;
    sh.borderRadius = 12;
    sh.backgroundColor = '#334155';
    sh.opacity = 0.35;
    stage.addChild(sh);
    shimmerBars.push(sh);

    const row = placeAbs(new Label(), 18, 22 + i * 64);
    row.text = feedTexts[i]!;
    row.color = '#f8fafc';
    row.fontSize = 13;
    row.fontWeight = 'bold';
    row.width = 312;
    row.height = 48;
    row.borderRadius = 12;
    row.backgroundColor = '#1e293b';
    row.borderWidth = 1;
    row.borderColor = '#38bdf8';
    row.opacity = 0;
    row.translateY = 26;
    stage.addChild(row);
    feedRows.push(row);
  }

  let shimmerHandles: AnimationHandle[] = [];

  const startShimmer = () => {
    for (const h of shimmerHandles) h.cancel({ commit: false });
    shimmerHandles = [];
    statusLabel.text = 'State: Loading (infinite Choreographer shimmer active)';
    feedRows.forEach((r) => {
      void r.animate({ opacity: 0, translate: { x: 0, y: 26 }, duration: 150, curve: 'easeIn' });
    });
    shimmerBars.forEach((sh, i) => {
      if (sh._sabNodeId === 0) return;
      shimmerHandles.push(
        deckEngine.animate(sh._sabNodeId, {
          kind: 'timing',
          delayMs: i * 110,
          durationMs: 650,
          iterations: Number.POSITIVE_INFINITY,
          direction: 'alternate',
          curve: 'easeInOut',
          from: { opacity: 0.22 },
          to: { opacity: 0.78 },
        }),
      );
    });
    flushDeck();
  };

  const revealFeed = () => {
    for (const h of shimmerHandles) h.cancel({ commit: false });
    shimmerHandles = [];
    flushDeck();
    statusLabel.text = 'State: Loaded (3 feed rows stagger-revealed)';
    shimmerBars.forEach((sh) => {
      void sh.animate({ opacity: 0, duration: 150, curve: 'easeOut' });
    });
    feedRows.forEach((r, i) => {
      void r.animate({
        opacity: 1,
        translate: { x: 0, y: 0 },
        delay: i * 75,
        curve: { kind: 'spring', tension: 240, friction: 20, mass: 1 },
      });
    });
  };

  controls.addChild(makeActionButton('Start Shimmer', '#ca8a04', startShimmer));
  controls.addChild(makeActionButton('Load Feed Data', '#10b981', revealFeed));

  return card;
}

/* ---------------------------------------------------------------------------
 * Demo 9: Like Heart Burst & Shopping Cart Badge (210dp stage)
 * ------------------------------------------------------------------------- */
function buildHeartAndCartDemo(): StackLayout {
  const { card, stage, controls, statusLabel } = makeDemoStageCard(
    'MICRO UI',
    'Heart Burst & Cart Badge Bounce',
    'Radial 6-particle confetti explosion and spring cart counter pop running side-by-side.',
    210,
    '#ec4899',
  );
  statusLabel.text = 'Tap Heart or Add to Cart!';

  // Left arena: Heart + 6 radial confetti dots
  const dotColors = ['#f43f5e', '#f59e0b', '#10b981', '#38bdf8', '#a855f7', '#ec4899'];
  const dots: Label[] = [];
  for (let i = 0; i < dotColors.length; i++) {
    const d = placeAbs(new Label(), 86, 86);
    d.width = 14;
    d.height = 14;
    d.borderRadius = 7;
    d.backgroundColor = dotColors[i]!;
    d.opacity = 0;
    stage.addChild(d);
    dots.push(d);
  }

  const heart = placeAbs(new Label(), 58, 58);
  heart.text = 'LIKE';
  heart.color = '#ffffff';
  heart.fontSize = 14;
  heart.fontWeight = 'bold';
  heart.textAlignment = 'center';
  heart.width = 70;
  heart.height = 70;
  heart.borderRadius = 35;
  heart.backgroundColor = '#334155';
  stage.addChild(heart);

  let liked = false;
  const triggerHeart = () => {
    liked = !liked;
    statusLabel.text = liked ? 'Liked! 6 radial particles burst on Choreographer' : 'Unliked';
    void heart
      .animate({
        scale: { x: 1.38, y: 1.38 },
        backgroundColor: liked ? '#f43f5e' : '#334155',
        duration: 120,
        curve: 'easeOut',
      })
      .then(() =>
        heart.animate({
          scale: { x: 1, y: 1 },
          curve: { kind: 'spring', tension: 320, friction: 14, mass: 1 },
        }),
      );
    if (liked) {
      dots.forEach((d, i) => {
        const angle = (i * Math.PI * 2) / dots.length;
        d.translateX = 0;
        d.translateY = 0;
        d.scaleX = 1.1;
        d.scaleY = 1.1;
        d.opacity = 1;
        void d.animate({
          translate: { x: Math.round(Math.cos(angle) * 68), y: Math.round(Math.sin(angle) * 68) },
          scale: { x: 0.2, y: 0.2 },
          opacity: 0,
          duration: 460,
          curve: 'easeOut',
        });
      });
    }
  };
  heart.on('tap', triggerHeart);

  // Right arena: Cart tile + bouncing badge
  const cartTile = placeAbs(new Label(), 210, 62);
  cartTile.text = 'CART';
  cartTile.color = '#f8fafc';
  cartTile.fontSize = 14;
  cartTile.fontWeight = 'bold';
  cartTile.textAlignment = 'center';
  cartTile.width = 88;
  cartTile.height = 66;
  cartTile.borderRadius = 16;
  cartTile.backgroundColor = '#1e293b';
  cartTile.borderWidth = 1;
  cartTile.borderColor = '#475569';
  stage.addChild(cartTile);

  const badge = placeAbs(new Label(), 274, 48);
  badge.text = '0';
  badge.color = '#ffffff';
  badge.fontSize = 13;
  badge.fontWeight = 'bold';
  badge.textAlignment = 'center';
  badge.width = 32;
  badge.height = 32;
  badge.borderRadius = 16;
  badge.backgroundColor = '#ef4444';
  stage.addChild(badge);

  let cartCount = 0;
  const addToCart = () => {
    cartCount++;
    badge.text = String(cartCount);
    statusLabel.text = `Cart items: ${cartCount} (badge + icon spring bounce)`;
    void cartTile
      .animate({ translate: { x: 0, y: -10 }, rotate: -8, duration: 90, curve: 'easeOut' })
      .then(() =>
        cartTile.animate({
          translate: { x: 0, y: 0 },
          rotate: 0,
          curve: { kind: 'spring', tension: 340, friction: 14, mass: 1 },
        }),
      );
    badge.scaleX = 1.55;
    badge.scaleY = 1.55;
    void badge.animate({
      scale: { x: 1, y: 1 },
      curve: { kind: 'spring', tension: 280, friction: 12, mass: 1 },
    });
  };
  cartTile.on('tap', addToCart);

  controls.addChild(makeActionButton('Toggle Like Burst', '#ec4899', triggerHeart));
  controls.addChild(makeActionButton('Add to Cart +1', '#ef4444', addToCart));

  return card;
}

/* ---------------------------------------------------------------------------
 * Demo 10: Native Playback Control Deck (0x69) & 10-Bar Equalizer (230dp)
 * ------------------------------------------------------------------------- */
function buildPlaybackAndEqualizerDemo(
  deckEngine: AnimationEngine<number>,
  flushDeck: () => void,
): StackLayout {
  const { card, stage, controls, statusLabel } = makeDemoStageCard(
    '0x69 DECK',
    'Playback Scrubber & 10-Bar Equalizer',
    'Direct 0x69 HOST_ANIM_CONTROL commands (Play, Pause, Seek, Speed) plus a 10-track native audio visualizer.',
    230,
    '#22d3ee',
  );
  statusLabel.text = 'Deck idle — tap Play or Start Equalizer';

  // Top scrubber rail inside stage
  const rail = placeAbs(new Label(), 20, 44);
  rail.width = 308;
  rail.height = 8;
  rail.borderRadius = 4;
  rail.backgroundColor = '#1e293b';
  stage.addChild(rail);

  const puck = placeAbs(new Label(), 20, 24);
  puck.text = 'GO';
  puck.color = '#090f1d';
  puck.fontSize = 11;
  puck.fontWeight = 'bold';
  puck.textAlignment = 'center';
  puck.width = 48;
  puck.height = 48;
  puck.borderRadius = 14;
  puck.backgroundColor = '#22d3ee';
  stage.addChild(puck);

  // Bottom 10-bar audio equalizer
  const eqColors = [
    '#f43f5e', '#f97316', '#f59e0b', '#84cc16', '#10b981',
    '#06b6d4', '#0ea5e9', '#3b82f6', '#6366f1', '#a855f7',
  ];
  const eqBars: Label[] = [];
  for (let i = 0; i < eqColors.length; i++) {
    const bar = placeAbs(new Label(), 24 + i * 31, 134);
    bar.width = 21;
    bar.height = 72;
    bar.borderRadius = 8;
    bar.backgroundColor = eqColors[i]!;
    bar.scaleY = 0.25;
    stage.addChild(bar);
    eqBars.push(bar);
  }

  let deckHandle: AnimationHandle | null = null;
  let eqHandles: AnimationHandle[] = [];

  const startDeck = () => {
    if (puck._sabNodeId === 0) return;
    statusLabel.text = '0x69 Deck: Playing infinite alternating loop (2.4s)';
    deckHandle = deckEngine.animate(puck._sabNodeId, {
      kind: 'timing',
      durationMs: 2400,
      iterations: Number.POSITIVE_INFINITY,
      direction: 'alternate',
      curve: 'easeInOut',
      from: { translateX: 0, rotate: 0, backgroundColor: 0x22d3eeff },
      to: { translateX: 260, rotate: 360, backgroundColor: 0xf43f5eff },
    });
    flushDeck();
  };

  const toggleEqualizer = () => {
    if (eqHandles.length > 0) {
      for (const h of eqHandles) h.cancel({ commit: false });
      eqHandles = [];
      flushDeck();
      statusLabel.text = 'Equalizer stopped';
      return;
    }
    statusLabel.text = '10-Bar Equalizer: Running on UI-thread Choreographer';
    eqHandles = eqBars
      .filter((b) => b._sabNodeId !== 0)
      .map((bar, i) =>
        deckEngine.animate(bar._sabNodeId, {
          kind: 'timing',
          delayMs: i * 55,
          durationMs: 260 + (i % 4) * 90,
          iterations: Number.POSITIVE_INFINITY,
          direction: 'alternate',
          curve: 'easeInOut',
          from: { scaleY: 0.22 },
          to: { scaleY: 1.0 },
        }),
      );
    flushDeck();
  };

  controls.addChild(makeActionButton('Play', '#0891b2', startDeck));
  controls.addChild(makeActionButton('Pause', '#475569', () => { deckHandle?.pause(); flushDeck(); statusLabel.text = '0x69 Deck: Paused'; }));
  controls.addChild(makeActionButton('Resume', '#059669', () => { deckHandle?.resume(); flushDeck(); statusLabel.text = '0x69 Deck: Resumed'; }));
  controls.addChild(makeActionButton('Seek 50%', '#7c3aed', () => { deckHandle?.pause(); deckHandle?.seek(0.5); flushDeck(); statusLabel.text = '0x69 Deck: Seek 50%'; }));
  controls.addChild(makeActionButton('0.5x', '#334155', () => { deckHandle?.setPlaybackRate(0.5); flushDeck(); statusLabel.text = '0x69 Deck: 0.5x Slow-Mo'; }));
  controls.addChild(makeActionButton('2.5x', '#d97706', () => { deckHandle?.setPlaybackRate(2.5); flushDeck(); statusLabel.text = '0x69 Deck: 2.5x Turbo'; }));
  controls.addChild(makeActionButton('Cancel', '#dc2626', () => { deckHandle?.cancel({ commit: false }); flushDeck(); statusLabel.text = '0x69 Deck: Cancelled'; }));
  controls.addChild(makeActionButton('Equalizer On/Off', '#a855f7', toggleEqualizer));

  return card;
}
