/**
 * Interactive Pixel 7 Animation Playground UI + Live 30-Test Scoreboard.
 *
 * Built with pure `@ns-experiment/compat` SAB widgets (`BACKEND_STANDARD = 1`, zero MasonKit)
 * driving native UI-thread Choreographer animations via `@ns-experiment/widget-animations`
 * and `@ns-experiment/compat`.
 */
import {
  Button,
  ContentView,
  CssScope,
  FlexboxLayout,
  Label,
  ScrollView,
  StackLayout,
  getActiveStandardSabSession,
} from '@ns-experiment/compat';
import type { AnimationEngine, AnimationHandle } from '@ns-experiment/widget-animations';
import type { TestCaseResult } from './android-helpers.js';
import { TOTAL_ANIMATION_TESTS } from './test-suite.js';

export interface PlaygroundHandles {
  readonly root: ContentView;
  readonly compatSandbox: StackLayout;
  readonly nativeSandboxHost: StackLayout;
  readonly onSuiteStart: () => void;
  readonly onTestResult: (res: TestCaseResult, done: number, total: number) => void;
  readonly onSuiteComplete: (passed: number, failed: number, totalMs: number) => void;
}

function makeCard(title: string, subtitle: string): { card: StackLayout; body: StackLayout } {
  const card = new StackLayout();
  card.backgroundColor = '#1e293b';
  card.borderRadius = 12;
  card.padding = 12;
  card.marginBottom = 12;

  const h = new Label();
  h.text = title;
  h.color = '#f8fafc';
  h.fontSize = 15;
  h.fontWeight = 'bold';
  h.marginBottom = 2;
  card.addChild(h);

  const sub = new Label();
  sub.text = subtitle;
  sub.color = '#94a3b8';
  sub.fontSize = 11;
  sub.marginBottom = 8;
  card.addChild(sub);

  const body = new StackLayout();
  card.addChild(body);
  return { card, body };
}

function makePillButton(text: string, bg: string, onTap: () => void): Button {
  const btn = new Button();
  btn.text = text;
  btn.backgroundColor = bg;
  btn.color = '#ffffff';
  btn.fontSize = 12;
  btn.height = 36;
  btn.borderRadius = 8;
  btn.marginRight = 6;
  btn.marginBottom = 6;
  btn.paddingLeft = 10;
  btn.paddingRight = 10;
  btn.on('tap', onTap);
  return btn;
}

export function buildAnimationPlayground(
  deckEngine: AnimationEngine<number>,
  flushDeck: () => void,
  onRerunSuite: () => void,
): PlaygroundHandles {
  const root = new ContentView();
  root.backgroundColor = '#0f172a';
  root.padding = 10;

  const scroll = new ScrollView();
  root.content = scroll;

  const main = new StackLayout();
  main.paddingBottom = 32;
  scroll.content = main;

  /* ---- 1. Live Test Scoreboard Banner ---- */
  const banner = new StackLayout();
  banner.backgroundColor = '#1d4ed8';
  banner.borderRadius = 14;
  banner.padding = 14;
  banner.marginBottom = 12;

  const bannerTitle = new Label();
  bannerTitle.text = 'NS Animations Engine — Pixel 7';
  bannerTitle.color = '#ffffff';
  bannerTitle.fontSize = 18;
  bannerTitle.fontWeight = 'bold';
  banner.addChild(bannerTitle);

  const bannerStatus = new Label();
  bannerStatus.text = `Running 0/${TOTAL_ANIMATION_TESTS} live Choreographer tests...`;
  bannerStatus.color = '#dbeafe';
  bannerStatus.fontSize = 13;
  bannerStatus.marginTop = 4;
  bannerStatus.marginBottom = 8;
  banner.addChild(bannerStatus);

  const rerunBtn = makePillButton('Re-run All 30 Live Tests', '#0f172a', onRerunSuite);
  banner.addChild(rerunBtn);
  main.addChild(banner);

  /* ---- 2. Interactive Spring Retargeting Sandbox ---- */
  const springCard = makeCard(
    '1. Damped Spring & Mid-Flight Retargeting',
    'Tap rapidly mid-flight: velocity carries smoothly into the new spring target on Choreographer.',
  );
  const springTrack = new StackLayout();
  springTrack.backgroundColor = '#0f172a';
  springTrack.borderRadius = 10;
  springTrack.height = 54;
  springTrack.padding = 7;
  springTrack.marginBottom = 8;

  const springOrb = new Label();
  springOrb.text = 'ORB';
  springOrb.color = '#0f172a';
  springOrb.fontWeight = 'bold';
  springOrb.fontSize = 11;
  springOrb.textAlignment = 'center';
  springOrb.width = 48;
  springOrb.height = 40;
  springOrb.borderRadius = 20;
  springOrb.backgroundColor = '#38bdf8';
  springTrack.addChild(springOrb);
  springCard.body.addChild(springTrack);

  const springRow = new FlexboxLayout();
  springRow.flexWrap = 'wrap';
  const animateOrb = (x: number, color: string, stiffness: number, damping: number, scale: number) => {
    void springOrb.animate({
      translate: { x, y: 0 },
      scale: { x: scale, y: scale },
      backgroundColor: color,
      curve: { kind: 'spring', tension: stiffness, friction: damping, mass: 1 },
    });
  };
  springRow.addChild(makePillButton('Left (0)', '#334155', () => animateOrb(0, '#38bdf8', 220, 20, 1.0)));
  springRow.addChild(makePillButton('Mid (110)', '#0284c7', () => animateOrb(110, '#a855f7', 220, 18, 1.15)));
  springRow.addChild(makePillButton('Right (220)', '#7c3aed', () => animateOrb(220, '#f59e0b', 220, 14, 1.25)));
  springRow.addChild(makePillButton('Jello Bounce', '#d97706', () => animateOrb(160, '#10b981', 320, 9, 1.3)));
  springCard.body.addChild(springRow);
  main.addChild(springCard.card);

  /* ---- 3. 3D Card Flip & Color Morph ---- */
  const flipCardSection = makeCard(
    '2. 3D RotateY & RGBA Color Morph',
    'Chained native keyframes with rotateY, scale, opacity, and backgroundColor.',
  );
  const flipTile = new Label();
  flipTile.text = 'TAP FLIP 3D';
  flipTile.color = '#ffffff';
  flipTile.fontWeight = 'bold';
  flipTile.fontSize = 14;
  flipTile.textAlignment = 'center';
  flipTile.height = 64;
  flipTile.borderRadius = 10;
  flipTile.backgroundColor = '#6366f1';
  flipTile.marginBottom = 8;
  flipCardSection.body.addChild(flipTile);

  let flipped = false;
  const flipRow = new FlexboxLayout();
  flipRow.flexWrap = 'wrap';
  flipRow.addChild(
    makePillButton('Flip 3D', '#6366f1', () => {
      flipped = !flipped;
      void flipTile.animate({
        rotateY: flipped ? 180 : 0,
        scale: { x: flipped ? 1.06 : 1, y: flipped ? 1.06 : 1 },
        backgroundColor: flipped ? '#ec4899' : '#6366f1',
        duration: 420,
        curve: 'easeInOut',
      });
    }),
  );
  flipRow.addChild(
    makePillButton('Spin 360', '#db2777', () => {
      void flipTile
        .animate({ rotate: 360, scale: { x: 0.9, y: 0.9 }, duration: 480, curve: 'easeInOut' })
        .then(() => {
          flipTile.rotate = 0;
          return flipTile.animate({ scale: { x: 1, y: 1 }, duration: 180, curve: 'easeOut' });
        });
    }),
  );
  flipCardSection.body.addChild(flipRow);
  main.addChild(flipCardSection.card);

  /* ---- 4. 8-Tile Stagger Wave ---- */
  const waveCard = makeCard(
    '3. 8-Tile Staggered Wave Timeline',
    'Fires 8 staggered native Choreographer tracks with zero JS work during the wave.',
  );
  const waveRow = new FlexboxLayout();
  waveRow.justifyContent = 'space-between';
  waveRow.height = 56;
  waveRow.paddingTop = 14;
  waveRow.marginBottom = 8;
  const waveColors = ['#f43f5e', '#f97316', '#f59e0b', '#10b981', '#06b6d4', '#3b82f6', '#6366f1', '#a855f7'];
  const waveTiles: Label[] = [];
  for (let i = 0; i < waveColors.length; i++) {
    const tile = new Label();
    tile.text = String(i + 1);
    tile.color = '#ffffff';
    tile.fontSize = 11;
    tile.fontWeight = 'bold';
    tile.textAlignment = 'center';
    tile.width = 30;
    tile.height = 30;
    tile.borderRadius = 8;
    tile.backgroundColor = waveColors[i]!;
    waveRow.addChild(tile);
    waveTiles.push(tile);
  }
  waveCard.body.addChild(waveRow);

  let waveUp = false;
  waveCard.body.addChild(
    makePillButton('Ripple Wave', '#0ea5e9', () => {
      waveUp = !waveUp;
      const targetY = waveUp ? -14 : 0;
      const targetScale = waveUp ? 1.18 : 1.0;
      for (let i = 0; i < waveTiles.length; i++) {
        void waveTiles[i]!.animate({
          translate: { x: 0, y: targetY },
          scale: { x: targetScale, y: targetScale },
          delay: i * 40,
          curve: { kind: 'spring', tension: 260, friction: 16, mass: 1 },
        });
      }
    }),
  );
  main.addChild(waveCard.card);

  /* ---- 5. CSS Transition & Visual State Card ---- */
  const cssCard = makeCard(
    '4. CSS Transition & :pressed State',
    'Pure CSS stylesheet `transition:` retargets smoothly on class toggle.',
  );
  const cssScope = new CssScope(`
    .demo-css-box {
      opacity: 1;
      background-color: #0ea5e9;
      transform: translateX(0) scale(1);
      transition: opacity 280ms ease-in-out, background-color 280ms ease-in-out, transform 320ms cubic-bezier(0.34, 1.56, 0.64, 1);
    }
    .demo-css-box.expanded {
      opacity: 0.72;
      background-color: #10b981;
      transform: translateX(90) scale(1.15);
    }
  `);
  const cssBox = new Label();
  cssBox.text = 'CSS TRANSITION';
  cssBox.color = '#ffffff';
  cssBox.fontSize = 12;
  cssBox.fontWeight = 'bold';
  cssBox.textAlignment = 'center';
  cssBox.width = 140;
  cssBox.height = 40;
  cssBox.borderRadius = 10;
  cssBox.marginBottom = 8;
  cssBox.className = 'demo-css-box';
  cssCard.body.addChild(cssBox);
  cssScope.apply(cssBox);

  let cssExpanded = false;
  cssCard.body.addChild(
    makePillButton('Toggle .expanded CSS Class', '#10b981', () => {
      cssExpanded = !cssExpanded;
      cssBox.className = cssExpanded ? 'demo-css-box expanded' : 'demo-css-box';
      cssScope.apply(cssBox);
      getActiveStandardSabSession()?.flush();
    }),
  );
  main.addChild(cssCard.card);

  /* ---- 6. Interactive FLIP Hero Card Transition ---- */
  const flipHeroCard = makeCard(
    '5. Interactive FLIP Hero Shared Transition',
    'Smoothly FLIP-morphs between compact thumbnail and expanded hero banner.',
  );
  const heroBox = new Label();
  heroBox.text = 'HERO CARD';
  heroBox.color = '#ffffff';
  heroBox.fontWeight = 'bold';
  heroBox.fontSize = 13;
  heroBox.textAlignment = 'center';
  heroBox.width = 120;
  heroBox.height = 48;
  heroBox.borderRadius = 12;
  heroBox.backgroundColor = '#f97316';
  heroBox.marginBottom = 8;
  flipHeroCard.body.addChild(heroBox);

  let heroExpanded = false;
  flipHeroCard.body.addChild(
    makePillButton('FLIP Expand / Collapse Hero', '#f97316', () => {
      heroExpanded = !heroExpanded;
      void heroBox.animate({
        translate: { x: heroExpanded ? 60 : 0, y: 0 },
        scale: { x: heroExpanded ? 1.85 : 1, y: heroExpanded ? 1.35 : 1 },
        backgroundColor: heroExpanded ? '#eab308' : '#f97316',
        curve: { kind: 'spring', tension: 210, friction: 17, mass: 1 },
      });
    }),
  );
  main.addChild(flipHeroCard.card);

  /* ---- 7. Playback Control Deck (0x69) ---- */
  const deckCard = makeCard(
    '6. Native Playback Control Deck (0x69)',
    'Play, Pause, Resume, Seek 50%, 2.5x speed, Finish, or Cancel a live Choreographer animation.',
  );
  const deckBar = new Label();
  deckBar.text = 'DECK';
  deckBar.color = '#0f172a';
  deckBar.fontWeight = 'bold';
  deckBar.fontSize = 11;
  deckBar.textAlignment = 'center';
  deckBar.width = 56;
  deckBar.height = 34;
  deckBar.borderRadius = 8;
  deckBar.backgroundColor = '#22d3ee';
  deckBar.marginBottom = 8;
  deckCard.body.addChild(deckBar);

  let deckHandle: AnimationHandle | null = null;
  const startDeck = () => {
    if (deckBar._sabNodeId === 0) return;
    deckHandle = deckEngine.animate(deckBar._sabNodeId, {
      kind: 'timing',
      durationMs: 2400,
      iterations: Number.POSITIVE_INFINITY,
      direction: 'alternate',
      curve: 'easeInOut',
      from: { translateX: 0, rotate: 0, backgroundColor: 0x22d3eeff },
      to: { translateX: 210, rotate: 180, backgroundColor: 0xf43f5eff },
    });
    flushDeck();
  };
  const deckRow = new FlexboxLayout();
  deckRow.flexWrap = 'wrap';
  deckRow.addChild(makePillButton('Play', '#0891b2', () => startDeck()));
  deckRow.addChild(makePillButton('Pause', '#475569', () => { deckHandle?.pause(); flushDeck(); }));
  deckRow.addChild(makePillButton('Resume', '#059669', () => { deckHandle?.resume(); flushDeck(); }));
  deckRow.addChild(makePillButton('Seek 50%', '#7c3aed', () => { deckHandle?.pause(); deckHandle?.seek(0.5); flushDeck(); }));
  deckRow.addChild(makePillButton('2.5x', '#d97706', () => { deckHandle?.setPlaybackRate(2.5); flushDeck(); }));
  deckRow.addChild(makePillButton('Cancel', '#dc2626', () => { deckHandle?.cancel({ commit: false }); flushDeck(); }));
  deckCard.body.addChild(deckRow);
  main.addChild(deckCard.card);

  /* ---- 8. Live 30-Test Results List ---- */
  const resultsCard = makeCard(
    `Live Automated Test Results (${TOTAL_ANIMATION_TESTS} Checks)`,
    'Every row below runs live against Android Choreographer, SAB "NSA1", and View getters.',
  );
  const resultsList = new StackLayout();
  resultsCard.body.addChild(resultsList);
  main.addChild(resultsCard.card);

  /* ---- 9. Off-below-fold test sandboxes (real attached Views for live measurements) ---- */
  const nativeSandboxHost = new StackLayout();
  nativeSandboxHost.height = 48;
  nativeSandboxHost.opacity = 0.05;
  main.addChild(nativeSandboxHost);

  const compatSandbox = new StackLayout();
  compatSandbox.height = 48;
  compatSandbox.opacity = 0.05;
  main.addChild(compatSandbox);

  return {
    root,
    compatSandbox,
    nativeSandboxHost,
    onSuiteStart() {
      banner.backgroundColor = '#1d4ed8';
      bannerStatus.text = `Running 0/${TOTAL_ANIMATION_TESTS} live Choreographer tests...`;
      resultsList.removeChildren();
      getActiveStandardSabSession()?.flush();
    },
    onTestResult(res, done, total) {
      bannerStatus.text = `Running ${done}/${total}... (${res.passed ? 'PASS' : 'FAIL'}: ${res.name})`;
      const row = new Label();
      row.text = `${res.passed ? 'PASS' : 'FAIL'} #${res.index} [${res.suite}] ${res.name} (${res.durationMs}ms) — ${res.detail}`;
      row.color = res.passed ? '#bbf7d0' : '#fecaca';
      row.backgroundColor = res.passed ? '#14532d' : '#7f1d1d';
      row.fontSize = 11;
      row.padding = 6;
      row.borderRadius = 6;
      row.marginBottom = 4;
      resultsList.addChild(row);
      getActiveStandardSabSession()?.flush();
    },
    onSuiteComplete(passed, failed, totalMs) {
      banner.backgroundColor = failed === 0 ? '#15803d' : '#b91c1c';
      bannerStatus.text =
        failed === 0
          ? `PASS ${passed}/${TOTAL_ANIMATION_TESTS} live tests green in ${totalMs}ms (90Hz Native Choreographer)`
          : `FAIL ${failed} failed, ${passed}/${TOTAL_ANIMATION_TESTS} passed (${totalMs}ms)`;
      getActiveStandardSabSession()?.flush();
    },
  };
}
