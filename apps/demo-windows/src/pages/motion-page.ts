/**
 * Page 5: Motion — Interactive 60fps 2D transform showcase
 * (scale, rotate, translate, opacity animated cards with Play/Pause and speed slider).
 */

import {
  GridLayout,
  Label,
  ScrollView,
  Slider,
  StackLayout,
} from '@ns-experiment/compat';
import type { ThemeController } from '../theme.js';
import {
  makeBadge,
  makeButton,
  makeCard,
  makeLabel,
  makePageHeader,
  type ShowcasePage,
} from '../ui-helpers.js';

export interface MotionPageHandle extends ShowcasePage {
  readonly isPlaying: () => boolean;
  readonly getSpeed: () => number;
  readonly setPlaying: (playing: boolean) => void;
  readonly setSpeed: (speed: number) => void;
  readonly stepFrame: (dtSeconds: number) => void;
}

export function createMotionPage(
  theme: ThemeController,
  onTickFlushed?: () => void,
): MotionPageHandle {
  let playing = true;
  let speed = 1.0; // 0.25x .. 2.5x
  let phase = 0;
  let frameCount = 0;
  let active = false;
  let timer: ReturnType<typeof setInterval> | null = null;
  let lastTickMs = 0;

  const scroll = new ScrollView();
  scroll.orientation = 'vertical';

  const body = new StackLayout();
  body.orientation = 'vertical';
  body.padding = 24;
  body.gap = 16;

  body.addChild(
    makePageHeader(
      theme,
      '60fps Transform & Motion Studio',
      'Live Direct2D per-node 2D transforms (scale, rotate, translate, opacity) updated over the SAB command ring.',
    ),
  );

  // Controls card
  const ctrlCard = makeCard(theme, { padding: 16, gap: 12 });
  const ctrlRow = new GridLayout();
  ctrlRow.columns = 'auto, auto, *, auto';
  ctrlRow.rows = 'auto';
  ctrlRow.columnGap = 12;

  const playPauseBtn = makeButton(theme, 'Pause', {
    variant: 'primary',
    width: 104,
    height: 36,
    onTap: () => setPlaying(!playing),
  });
  GridLayout.setColumn(playPauseBtn, 0);

  const resetBtn = makeButton(theme, 'Reset', {
    variant: 'secondary',
    width: 86,
    height: 36,
    onTap: () => {
      phase = 0;
      frameCount = 0;
      applyPhase(0);
      onTickFlushed?.();
    },
  });
  GridLayout.setColumn(resetBtn, 1);

  const speedCol = new StackLayout();
  speedCol.orientation = 'vertical';
  speedCol.gap = 2;
  GridLayout.setColumn(speedCol, 2);

  const speedLbl = makeLabel(theme, 'Playback Speed: 1.00x', {
    fontSize: 12,
    bold: true,
    height: 18,
  });

  const speedSlider = new Slider();
  speedSlider.minValue = 25;
  speedSlider.maxValue = 250;
  speedSlider.value = 100;
  speedSlider.height = 24;
  theme.bind((p) => {
    speedSlider.color = p.accent;
  });

  speedSlider.on('valueChange', () => {
    const raw = Number(speedSlider.value) || 100;
    speed = Math.max(0.25, Math.min(2.5, raw / 100));
    speedLbl.text = `Playback Speed: ${speed.toFixed(2)}x`;
  });

  speedCol.addChild(speedLbl);
  speedCol.addChild(speedSlider);

  const frameBadge = makeBadge(
    theme,
    'Frame 0',
    (p) => ({ bg: p.accentSoft, fg: p.accent }),
    104,
  );
  frameBadge.verticalAlignment = 'center';
  GridLayout.setColumn(frameBadge, 3);

  ctrlRow.addChild(playPauseBtn);
  ctrlRow.addChild(resetBtn);
  ctrlRow.addChild(speedCol);
  ctrlRow.addChild(frameBadge);
  ctrlCard.addChild(ctrlRow);
  body.addChild(ctrlCard);

  // 2x2 Transform Showcase Grid
  const stageGrid = new GridLayout();
  stageGrid.columns = '*, *';
  stageGrid.rows = '200, 200';
  stageGrid.rowGap = 14;
  stageGrid.columnGap = 14;

  function makeMotionTile(
    row: number,
    col: number,
    title: string,
    accentHex: string,
    glyphText: string,
  ): { box: StackLayout; readout: Label } {
    const card = makeCard(theme, { padding: 14, gap: 8 });
    GridLayout.setRow(card, row);
    GridLayout.setColumn(card, col);

    const headerRow = new GridLayout();
    headerRow.columns = '*, auto';
    headerRow.rows = 'auto';

    const titleLbl = makeLabel(theme, title, { fontSize: 14, bold: true, height: 20 });
    GridLayout.setColumn(titleLbl, 0);

    const readout = makeLabel(theme, '0.00', {
      fontSize: 11,
      height: 18,
      color: (p) => p.textMuted,
    });
    GridLayout.setColumn(readout, 1);

    headerRow.addChild(titleLbl);
    headerRow.addChild(readout);
    card.addChild(headerRow);

    const arena = new StackLayout();
    arena.orientation = 'vertical';
    arena.height = 132;
    arena.padding = 12;
    arena.borderRadius = 8;
    theme.bind((p) => {
      arena.backgroundColor = p.stageBg;
    });

    const box = new StackLayout();
    box.orientation = 'vertical';
    box.width = 104;
    box.height = 60;
    box.marginTop = 24;
    box.horizontalAlignment = 'center';
    box.verticalAlignment = 'center';
    box.borderRadius = 12;
    box.backgroundColor = accentHex;
    box.padding = 8;

    const glyph = new Label();
    glyph.text = glyphText;
    glyph.fontSize = 13;
    glyph.fontWeight = 'bold';
    glyph.color = '#FFFFFF';
    glyph.textAlignment = 'center';
    glyph.height = 44;
    box.addChild(glyph);

    arena.addChild(box);
    card.addChild(arena);
    stageGrid.addChild(card);

    return { box, readout };
  }

  const scaleTile = makeMotionTile(0, 0, '1. Scale Pulse', '#2563EB', 'SCALE');
  const rotateTile = makeMotionTile(0, 1, '2. Orbit Rotate', '#7C3AED', 'ROTATE');
  const translateTile = makeMotionTile(1, 0, '3. Float Translate', '#059669', 'TRANSLATE');
  const opacityTile = makeMotionTile(1, 1, '4. Fade Opacity', '#DB2777', 'OPACITY');

  body.addChild(stageGrid);
  scroll.content = body;

  const applyPhase = (t: number): void => {
    const scale = 0.8 + 0.25 * (0.5 + 0.5 * Math.sin(t * 2.4));
    scaleTile.box.scaleX = scale;
    scaleTile.box.scaleY = scale;
    scaleTile.readout.text = `${scale.toFixed(2)}x`;

    const deg = (t * 72) % 360;
    rotateTile.box.rotate = deg;
    rotateTile.readout.text = `${Math.round(deg)} deg`;

    const tx = Math.sin(t * 1.9) * 34;
    const ty = Math.cos(t * 3.1) * 14;
    translateTile.box.translateX = tx;
    translateTile.box.translateY = ty;
    translateTile.readout.text = `(${Math.round(tx)}, ${Math.round(ty)})`;

    const alpha = 0.25 + 0.75 * (0.5 + 0.5 * Math.sin(t * 2.1 + 1.0));
    opacityTile.box.opacity = alpha;
    opacityTile.readout.text = `${Math.round(alpha * 100)}%`;

    frameBadge.text = `Frame ${frameCount}`;
  };

  const stepFrame = (dtSeconds: number): void => {
    phase += dtSeconds * speed;
    frameCount += 1;
    applyPhase(phase);
  };

  const stopTimer = (): void => {
    if (timer !== null) {
      clearInterval(timer);
      timer = null;
    }
  };

  const startTimerIfNeeded = (): void => {
    if (!active || !playing || timer !== null) {
      return;
    }
    lastTickMs = performance.now();
    timer = setInterval(() => {
      if (!active || !playing) return;
      const now = performance.now();
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTickMs) / 1000));
      lastTickMs = now;
      stepFrame(dt);
      onTickFlushed?.();
    }, 16);
  };

  const setPlaying = (next: boolean): void => {
    playing = next;
    playPauseBtn.text = playing ? 'Pause' : 'Play';
    if (playing) {
      startTimerIfNeeded();
    } else {
      stopTimer();
    }
  };

  const setSpeed = (nextSpeed: number): void => {
    speed = Math.max(0.25, Math.min(2.5, nextSpeed));
    speedSlider.value = Math.round(speed * 100);
    speedLbl.text = `Playback Speed: ${speed.toFixed(2)}x`;
  };

  // Initialize deterministic non-zero resting transforms so even frame 0 looks crisp
  applyPhase(0.65);

  return {
    id: 'motion',
    title: 'Motion',
    navLabel: 'Motion',
    view: scroll,
    isPlaying: () => playing,
    getSpeed: () => speed,
    setPlaying,
    setSpeed,
    stepFrame,
    onActivate(): void {
      active = true;
      startTimerIfNeeded();
    },
    onDeactivate(): void {
      active = false;
      stopTimer();
    },
    dispose(): void {
      active = false;
      stopTimer();
    },
  };
}
