/**
 * Real-World Mobile UI Showcases (Demos 1–5) with spacious 230–280dp arenas:
 *   1. Bottom Sheet & Backdrop Scrim (spring snap + mid-flight interruption)
 *   2. Floating Action Button (FAB) Speed Dial (staggered spring fan-out)
 *   3. Swipeable Card Deck (fling + backing card depth promotion)
 *   4. 3D Payment Card Flip & NFC Pulse
 *   5. Music Mini-Player -> Expanded Now Playing (FLIP hero morph)
 */
import { Label, StackLayout } from '@ns-experiment/compat';
import { delayMs } from '../android-helpers.js';
import { makeActionButton, makeDemoStageCard, placeAbs } from '../ui-kit.js';

export function buildRealWorldUiDemos(container: StackLayout): void {
  container.addChild(buildBottomSheetDemo());
  container.addChild(buildFabSpeedDialDemo());
  container.addChild(buildSwipeCardDeckDemo());
  container.addChild(buildPaymentCardFlipDemo());
  container.addChild(buildMusicPlayerFlipDemo());
}

/* ---------------------------------------------------------------------------
 * Demo 1: Bottom Sheet & Backdrop Scrim (270dp stage)
 * ------------------------------------------------------------------------- */
function buildBottomSheetDemo(): StackLayout {
  const { card, stage, controls, statusLabel } = makeDemoStageCard(
    'UI SHEET',
    'Bottom Sheet & Scrim',
    'Spring snap points with backdrop dimming. Tap another snap mid-flight to feel smooth velocity handoff.',
    270,
    '#38bdf8',
  );
  statusLabel.text = 'State: Peek (50%)';

  // Background mock app header & cards
  const mockHeader = placeAbs(new Label(), 16, 14);
  mockHeader.text = 'Explore Destinations';
  mockHeader.color = '#cbd5e1';
  mockHeader.fontSize = 14;
  mockHeader.fontWeight = 'bold';
  stage.addChild(mockHeader);

  for (let i = 0; i < 2; i++) {
    const bgRow = placeAbs(new Label(), 16, 46 + i * 56);
    bgRow.text = i === 0 ? '  Mount Fuji Day Trip   $89' : '  Shibuya Coffee Walk   $42';
    bgRow.color = '#94a3b8';
    bgRow.fontSize = 12;
    bgRow.width = 312;
    bgRow.height = 44;
    bgRow.borderRadius = 10;
    bgRow.backgroundColor = '#141f36';
    stage.addChild(bgRow);
  }

  // Dimming backdrop scrim
  const scrim = placeAbs(new Label(), 0, 0);
  scrim.width = 356;
  scrim.height = 270;
  scrim.backgroundColor = '#020617';
  scrim.opacity = 0.35;
  stage.addChild(scrim);

  // Draggable-style Bottom Sheet
  const sheet = placeAbs(new StackLayout(), 10, 26);
  sheet.width = 328;
  sheet.height = 244;
  sheet.borderRadius = 20;
  sheet.backgroundColor = '#1e293b';
  sheet.borderWidth = 1;
  sheet.borderColor = '#334155';
  sheet.padding = 16;
  sheet.translateY = 120;

  const grabber = new Label();
  grabber.width = 48;
  grabber.height = 5;
  grabber.borderRadius = 3;
  grabber.backgroundColor = '#64748b';
  grabber.horizontalAlignment = 'center';
  grabber.marginBottom = 14;
  sheet.addChild(grabber);

  const sheetTitle = new Label();
  sheetTitle.text = 'Trip Filters & Quick Actions';
  sheetTitle.color = '#f8fafc';
  sheetTitle.fontSize = 15;
  sheetTitle.fontWeight = 'bold';
  sheetTitle.marginBottom = 6;
  sheet.addChild(sheetTitle);

  const sheetBody = new Label();
  sheetBody.text = 'Non-blocking Choreographer spring drives the sheet while JS stays free.';
  sheetBody.color = '#94a3b8';
  sheetBody.fontSize = 12;
  sheetBody.textWrap = true;
  sheetBody.marginBottom = 16;
  sheet.addChild(sheetBody);

  const sheetCta = new Label();
  sheetCta.text = 'Apply 3 Selected Filters';
  sheetCta.color = '#ffffff';
  sheetCta.fontWeight = 'bold';
  sheetCta.fontSize = 13;
  sheetCta.textAlignment = 'center';
  sheetCta.height = 42;
  sheetCta.borderRadius = 12;
  sheetCta.backgroundColor = '#2563eb';
  sheet.addChild(sheetCta);
  stage.addChild(sheet);

  const snapTo = (label: string, y: number, scrimAlpha: number, stiffness = 230, damping = 22) => {
    statusLabel.text = `State: ${label} (y=${y}dp, scrim=${scrimAlpha})`;
    void sheet.animate({
      translate: { x: 0, y },
      curve: { kind: 'spring', tension: stiffness, friction: damping, mass: 1 },
    });
    void scrim.animate({ opacity: scrimAlpha, duration: 240, curve: 'easeOut' });
  };

  controls.addChild(makeActionButton('Dismiss', '#334155', () => snapTo('Dismissed', 252, 0.0)));
  controls.addChild(makeActionButton('Peek 50%', '#0284c7', () => snapTo('Peek (50%)', 120, 0.35)));
  controls.addChild(makeActionButton('Full Open', '#4f46e5', () => snapTo('Full Open', 0, 0.72)));
  controls.addChild(
    makeActionButton('Mid-Flight Retarget', '#7c3aed', () => {
      snapTo('Opening -> Retargeting...', 0, 0.72, 160, 14);
      void delayMs(140).then(() => snapTo('Interrupted -> Peek', 120, 0.35, 260, 22));
    }),
  );

  return card;
}

/* ---------------------------------------------------------------------------
 * Demo 2: FAB Speed Dial Menu (250dp stage)
 * ------------------------------------------------------------------------- */
function buildFabSpeedDialDemo(): StackLayout {
  const { card, stage, controls, statusLabel } = makeDemoStageCard(
    'STAGGER',
    'FAB Speed Dial Menu',
    'Rotating + FAB fans out 3 staggered action pills on springs with backdrop dimming and reverse collapse.',
    250,
    '#a855f7',
  );
  statusLabel.text = 'Tap + FAB or buttons below to fan out actions';

  // Subtle background canvas hint
  const hint = placeAbs(new Label(), 20, 24);
  hint.text = 'Workspace Canvas\n3 recent documents ready';
  hint.color = '#475569';
  hint.fontSize = 13;
  hint.textWrap = true;
  stage.addChild(hint);

  const backdrop = placeAbs(new Label(), 0, 0);
  backdrop.width = 356;
  backdrop.height = 250;
  backdrop.backgroundColor = '#020617';
  backdrop.opacity = 0;
  stage.addChild(backdrop);

  const actions = [
    { label: '  New Note', bg: '#0ea5e9', targetY: -68 },
    { label: '  Upload Photo', bg: '#10b981', targetY: -124 },
    { label: '  Share Link', bg: '#f59e0b', targetY: -180 },
  ];
  const pills: Label[] = [];
  for (const act of actions) {
    const pill = placeAbs(new Label(), 176, 182);
    pill.text = act.label;
    pill.color = '#ffffff';
    pill.fontSize = 13;
    pill.fontWeight = 'bold';
    pill.width = 148;
    pill.height = 42;
    pill.borderRadius = 21;
    pill.backgroundColor = act.bg;
    pill.opacity = 0;
    pill.scaleX = 0.65;
    pill.scaleY = 0.65;
    stage.addChild(pill);
    pills.push(pill);
  }

  const fab = placeAbs(new Label(), 268, 174);
  fab.text = '+';
  fab.color = '#ffffff';
  fab.fontSize = 26;
  fab.fontWeight = 'bold';
  fab.textAlignment = 'center';
  fab.width = 56;
  fab.height = 56;
  fab.borderRadius = 28;
  fab.backgroundColor = '#6366f1';
  stage.addChild(fab);

  let open = false;
  const setDialOpen = (next: boolean) => {
    open = next;
    statusLabel.text = open ? 'Speed Dial: OPEN (3 staggered springs)' : 'Speed Dial: CLOSED';
    void fab.animate({
      rotate: open ? 45 : 0,
      scale: { x: open ? 1.06 : 1, y: open ? 1.06 : 1 },
      backgroundColor: open ? '#f43f5e' : '#6366f1',
      curve: { kind: 'spring', tension: 300, friction: 20, mass: 1 },
    });
    void backdrop.animate({ opacity: open ? 0.52 : 0, duration: 220, curve: 'easeOut' });
    pills.forEach((pill, idx) => {
      const delay = open ? idx * 55 : (pills.length - 1 - idx) * 35;
      void pill.animate({
        translate: { x: 0, y: open ? actions[idx]!.targetY : 0 },
        scale: { x: open ? 1 : 0.65, y: open ? 1 : 0.65 },
        opacity: open ? 1 : 0,
        delay,
        curve: open
          ? { kind: 'spring', tension: 260, friction: 18, mass: 1 }
          : 'easeIn',
        duration: open ? undefined : 170,
      });
    });
  };

  fab.on('tap', () => setDialOpen(!open));
  controls.addChild(makeActionButton('Toggle Speed Dial', '#6366f1', () => setDialOpen(!open)));
  controls.addChild(makeActionButton('Open', '#0ea5e9', () => setDialOpen(true)));
  controls.addChild(makeActionButton('Close', '#475569', () => setDialOpen(false)));

  return card;
}

/* ---------------------------------------------------------------------------
 * Demo 3: Swipeable Card Deck (260dp stage)
 * ------------------------------------------------------------------------- */
function buildSwipeCardDeckDemo(): StackLayout {
  const { card, stage, controls, statusLabel } = makeDemoStageCard(
    'DECK',
    'Swipeable Card Stack',
    'Flings the active card off-stage with rotation while backing cards spring forward in depth.',
    260,
    '#f43f5e',
  );

  const deckMeta = [
    { title: 'Tokyo Ramen Bar', sub: 'Shinjuku  4.9 stars', bg: '#2563eb' },
    { title: 'Kyoto Bamboo Trail', sub: 'Arashiyama  4.8 stars', bg: '#7c3aed' },
    { title: 'Osaka Night Market', sub: 'Dotonbori  4.9 stars', bg: '#db2777' },
  ];

  interface DeckCard {
    view: StackLayout;
    meta: { title: string; sub: string; bg: string };
  }

  const cards: DeckCard[] = [];
  // Add back-to-front so index 0 sits visually on top
  for (let i = deckMeta.length - 1; i >= 0; i--) {
    const m = deckMeta[i]!;
    const c = placeAbs(new StackLayout(), 34, 26);
    c.width = 280;
    c.height = 186;
    c.borderRadius = 18;
    c.backgroundColor = m.bg;
    c.borderWidth = 1;
    c.borderColor = '#ffffff';
    c.padding = 20;

    const tag = new Label();
    tag.text = `CARD ${i + 1} OF 3`;
    tag.color = '#e0f2fe';
    tag.fontSize = 10;
    tag.fontWeight = 'bold';
    tag.marginBottom = 26;
    c.addChild(tag);

    const t = new Label();
    t.text = m.title;
    t.color = '#ffffff';
    t.fontSize = 20;
    t.fontWeight = 'bold';
    t.marginBottom = 8;
    c.addChild(t);

    const s = new Label();
    s.text = m.sub;
    s.color = '#f1f5f9';
    s.fontSize = 13;
    c.addChild(s);

    stage.addChild(c);
    cards[i] = { view: c, meta: m };
  }

  let topIndex = 0;

  const layoutStack = (animated: boolean) => {
    for (let i = 0; i < cards.length; i++) {
      const depth = i - topIndex;
      const v = cards[i]!.view;
      if (depth < 0) continue;
      const ty = depth * 18;
      const sc = Math.max(0.84, 1 - depth * 0.07);
      const op = Math.max(0.65, 1 - depth * 0.15);
      if (animated) {
        void v.animate({
          translate: { x: 0, y: ty },
          scale: { x: sc, y: sc },
          rotate: 0,
          opacity: op,
          curve: { kind: 'spring', tension: 240, friction: 20, mass: 1 },
        });
      } else {
        v.translateX = 0;
        v.translateY = ty;
        v.scaleX = sc;
        v.scaleY = sc;
        v.rotate = 0;
        v.opacity = op;
      }
    }
    statusLabel.text =
      topIndex < cards.length
        ? `Top card: ${cards[topIndex]!.meta.title} (${cards.length - topIndex} left)`
        : 'All cards swiped! Tap Reset Deck.';
  };
  layoutStack(false);

  const swipeTop = (dir: 'left' | 'right' | 'up') => {
    if (topIndex >= cards.length) {
      resetDeck();
      return;
    }
    const active = cards[topIndex]!;
    topIndex++;
    const tx = dir === 'left' ? -330 : dir === 'right' ? 330 : 0;
    const ty = dir === 'up' ? -240 : 28;
    const rot = dir === 'left' ? -22 : dir === 'right' ? 22 : 0;
    void active.view.animate({
      translate: { x: tx, y: ty },
      rotate: rot,
      opacity: 0,
      duration: 280,
      curve: 'easeIn',
    });
    layoutStack(true);
  };

  const resetDeck = () => {
    topIndex = 0;
    layoutStack(true);
  };

  controls.addChild(makeActionButton('Nope <-', '#ef4444', () => swipeTop('left')));
  controls.addChild(makeActionButton('Super Up', '#0ea5e9', () => swipeTop('up')));
  controls.addChild(makeActionButton('Like ->', '#10b981', () => swipeTop('right')));
  controls.addChild(makeActionButton('Reset Deck', '#475569', () => resetDeck()));

  return card;
}

/* ---------------------------------------------------------------------------
 * Demo 4: 3D Payment Card Flip & NFC Pulse (240dp stage)
 * ------------------------------------------------------------------------- */
function buildPaymentCardFlipDemo(): StackLayout {
  const { card, stage, controls, statusLabel } = makeDemoStageCard(
    '3D CARD',
    '3D Payment Card & NFC Pulse',
    'Full-size card rotates 180deg in 3D with elevation lift and color shift, plus expanding NFC rings.',
    240,
    '#6366f1',
  );
  statusLabel.text = 'Side: FRONT (tap Flip 3D to inspect CVV)';

  // Concentric NFC pulse rings behind the card
  const ring1 = placeAbs(new Label(), 114, 60);
  ring1.width = 120;
  ring1.height = 120;
  ring1.borderRadius = 60;
  ring1.borderWidth = 3;
  ring1.borderColor = '#38bdf8';
  ring1.backgroundColor = '#090f1d';
  ring1.opacity = 0;
  stage.addChild(ring1);

  const ring2 = placeAbs(new Label(), 114, 60);
  ring2.width = 120;
  ring2.height = 120;
  ring2.borderRadius = 60;
  ring2.borderWidth = 3;
  ring2.borderColor = '#a855f7';
  ring2.backgroundColor = '#090f1d';
  ring2.opacity = 0;
  stage.addChild(ring2);

  const payCard = placeAbs(new StackLayout(), 30, 38);
  payCard.width = 288;
  payCard.height = 164;
  payCard.borderRadius = 18;
  payCard.backgroundColor = '#4f46e5';
  payCard.padding = 20;

  const brand = new Label();
  brand.text = 'NATIVESCRIPT PAY   VIRTUAL';
  brand.color = '#c7d2fe';
  brand.fontSize = 11;
  brand.fontWeight = 'bold';
  brand.marginBottom = 22;
  payCard.addChild(brand);

  const digits = new Label();
  digits.text = '4821  ****  ****  9042';
  digits.color = '#ffffff';
  digits.fontSize = 19;
  digits.fontWeight = 'bold';
  digits.marginBottom = 26;
  payCard.addChild(digits);

  const footer = new Label();
  footer.text = 'DYLAN   EXP 12/29   CHIP READY';
  footer.color = '#e0e7ff';
  footer.fontSize = 11;
  payCard.addChild(footer);
  stage.addChild(payCard);

  let isBack = false;
  const flipCard = () => {
    isBack = !isBack;
    statusLabel.text = isBack ? 'Side: BACK (CVV revealed, rotateY=180)' : 'Side: FRONT (rotateY=0)';
    void payCard.animate({
      rotateY: isBack ? 180 : 0,
      scale: { x: isBack ? 1.04 : 1, y: isBack ? 1.04 : 1 },
      backgroundColor: isBack ? '#0f766e' : '#4f46e5',
      duration: 460,
      curve: 'easeInOut',
    });
    void delayMs(210).then(() => {
      if (isBack) {
        brand.text = 'AUTHORIZED SIGNATURE   CVV';
        digits.text = 'SECURITY CODE   847';
        footer.text = 'TAP AGAIN TO FLIP BACK TO FRONT';
      } else {
        brand.text = 'NATIVESCRIPT PAY   VIRTUAL';
        digits.text = '4821  ****  ****  9042';
        footer.text = 'DYLAN   EXP 12/29   CHIP READY';
      }
    });
  };

  const triggerNfcPulse = () => {
    statusLabel.text = 'NFC Tap-to-Pay pulse emitting...';
    const pulseRing = (r: Label, delay: number) => {
      r.scaleX = 0.6;
      r.scaleY = 0.6;
      r.opacity = 0.9;
      void r.animate({
        scale: { x: 2.35, y: 2.35 },
        opacity: 0,
        delay,
        duration: 620,
        curve: 'easeOut',
      });
    };
    pulseRing(ring1, 0);
    pulseRing(ring2, 170);
    void payCard
      .animate({ scale: { x: 0.95, y: 0.95 }, duration: 110, curve: 'easeOut' })
      .then(() =>
        payCard.animate({
          scale: { x: 1, y: 1 },
          curve: { kind: 'spring', tension: 320, friction: 16, mass: 1 },
        }),
      );
  };

  payCard.on('tap', flipCard);
  controls.addChild(makeActionButton('Flip Card 3D', '#6366f1', flipCard));
  controls.addChild(makeActionButton('NFC Tap Pulse', '#0ea5e9', triggerNfcPulse));

  return card;
}

/* ---------------------------------------------------------------------------
 * Demo 5: Music Mini-Player -> Expanded Now Playing (FLIP Hero, 270dp stage)
 * ------------------------------------------------------------------------- */
function buildMusicPlayerFlipDemo(): StackLayout {
  const { card, stage, controls, statusLabel } = makeDemoStageCard(
    'FLIP HERO',
    'Music Mini-Player -> Now Playing',
    'Morphs a compact bottom mini-player into a full expanded Now Playing screen with shared album art.',
    270,
    '#f97316',
  );
  statusLabel.text = 'Mode: Compact Mini-Player';

  // Background playlist lines visible when collapsed
  for (let i = 0; i < 3; i++) {
    const row = placeAbs(new Label(), 18, 18 + i * 48);
    row.text =
      i === 0
        ? '  01. Midnight City  4:03'
        : i === 1
          ? '  02. Sunset Synth   3:41'
          : '  03. Neon Horizon   5:12';
    row.color = '#64748b';
    row.fontSize = 12;
    row.width = 312;
    row.height = 38;
    row.borderRadius = 8;
    row.backgroundColor = '#111b2e';
    stage.addChild(row);
  }

  // Expanding Player Panel
  const playerBg = placeAbs(new Label(), 12, 186);
  playerBg.width = 324;
  playerBg.height = 70;
  playerBg.borderRadius = 16;
  playerBg.backgroundColor = '#1e293b';
  playerBg.borderWidth = 1;
  playerBg.borderColor = '#334155';
  stage.addChild(playerBg);

  // Expanded controls overlay (fades in when expanded)
  const expandedMeta = placeAbs(new StackLayout(), 36, 174);
  expandedMeta.width = 276;
  expandedMeta.opacity = 0;
  expandedMeta.translateY = 24;

  const bigTitle = new Label();
  bigTitle.text = 'Midnight City (Live)';
  bigTitle.color = '#ffffff';
  bigTitle.fontSize = 17;
  bigTitle.fontWeight = 'bold';
  bigTitle.textAlignment = 'center';
  expandedMeta.addChild(bigTitle);

  const bigArtist = new Label();
  bigArtist.text = 'M83  •  90Hz Choreographer Audio';
  bigArtist.color = '#94a3b8';
  bigArtist.fontSize = 12;
  bigArtist.textAlignment = 'center';
  bigArtist.marginTop = 4;
  expandedMeta.addChild(bigArtist);

  const playControls = new Label();
  playControls.text = '|<       PAUSE       >|';
  playControls.color = '#f8fafc';
  playControls.fontSize = 14;
  playControls.fontWeight = 'bold';
  playControls.textAlignment = 'center';
  playControls.marginTop = 14;
  expandedMeta.addChild(playControls);
  stage.addChild(expandedMeta);

  // Mini-player text (fades out when expanded)
  const miniInfo = placeAbs(new Label(), 84, 202);
  miniInfo.text = 'Midnight City (Live)\nM83  •  Tap to expand';
  miniInfo.color = '#f8fafc';
  miniInfo.fontSize = 12;
  miniInfo.textWrap = true;
  miniInfo.width = 220;
  stage.addChild(miniInfo);

  // Shared FLIP Hero Album Cover (starts 50x50 bottom-left, morphs to centered 120x120 top!)
  const albumArt = placeAbs(new Label(), 24, 196);
  albumArt.text = 'ART';
  albumArt.color = '#ffffff';
  albumArt.fontSize = 12;
  albumArt.fontWeight = 'bold';
  albumArt.textAlignment = 'center';
  albumArt.width = 50;
  albumArt.height = 50;
  albumArt.borderRadius = 10;
  albumArt.backgroundColor = '#f97316';
  stage.addChild(albumArt);

  let expanded = false;
  const setExpanded = (next: boolean) => {
    expanded = next;
    statusLabel.text = expanded ? 'Mode: Expanded Now Playing (FLIP Hero)' : 'Mode: Compact Mini-Player';
    const spring = { kind: 'spring' as const, tension: 210, friction: 20, mass: 1 };
    // Expand panel via scaleY + translateY to fill stage cleanly
    void playerBg.animate({
      translate: { x: 0, y: expanded ? -86 : 0 },
      scale: { x: 1, y: expanded ? 3.55 : 1 },
      backgroundColor: expanded ? '#172554' : '#1e293b',
      curve: spring,
    });
    // FLIP morph album art from bottom-left (24,196) to top-center (149, 64) at 2.4x scale
    void albumArt.animate({
      translate: { x: expanded ? 125 : 0, y: expanded ? -128 : 0 },
      scale: { x: expanded ? 2.4 : 1, y: expanded ? 2.4 : 1 },
      backgroundColor: expanded ? '#ec4899' : '#f97316',
      curve: spring,
    });
    void miniInfo.animate({
      opacity: expanded ? 0 : 1,
      duration: 160,
      curve: 'easeOut',
    });
    void expandedMeta.animate({
      opacity: expanded ? 1 : 0,
      translate: { x: 0, y: expanded ? 0 : 24 },
      delay: expanded ? 90 : 0,
      duration: 240,
      curve: 'easeOut',
    });
  };

  albumArt.on('tap', () => setExpanded(!expanded));
  controls.addChild(makeActionButton('Expand / Collapse Player', '#f97316', () => setExpanded(!expanded)));

  return card;
}
