import { describe, expect, it } from 'vitest';
import { MEASURE_EXACTLY, makeMeasureSpec } from '@ns-experiment/compat';
import { buildDemoLinuxApp } from '../src/app-shell.js';
import { ADWAITA_DARK, ADWAITA_LIGHT } from '../src/theme.js';

describe('@ns-experiment/demo-linux UI shell & showcase pages', () => {
  it('boots on overview with GNOME Adwaita Dark theme and toggles to Adwaita Light', () => {
    let notifiedTheme = '';
    const app = buildDemoLinuxApp({
      onThemeChange: (mode) => {
        notifiedTheme = mode;
      },
    });
    try {
      expect(app.getActivePage()).toBe('overview');
      expect(app.theme.mode).toBe('dark');
      expect(app.theme.palette.windowBg).toBe(ADWAITA_DARK.windowBg);
      expect(app.theme.palette.accent).toBe('#3584E4');
      expect(app.navButtons.size).toBe(5);

      const next = app.toggleTheme();
      expect(next).toBe('light');
      expect(app.theme.mode).toBe('light');
      expect(app.theme.palette.windowBg).toBe(ADWAITA_LIGHT.windowBg);
      expect(app.theme.palette.accent).toBe('#1C71D8');
      expect(notifiedTheme).toBe('light');
    } finally {
      app.dispose();
    }
  });

  it('updates overview counter via increment, decrement, and reset', () => {
    const app = buildDemoLinuxApp();
    try {
      expect(app.pages.overview.getCount()).toBe(0);
      app.pages.overview.increment();
      app.pages.overview.increment();
      expect(app.pages.overview.getCount()).toBe(2);
      app.pages.overview.decrement();
      expect(app.pages.overview.getCount()).toBe(1);
      app.pages.overview.reset();
      expect(app.pages.overview.getCount()).toBe(0);
    } finally {
      app.dispose();
    }
  });

  it('switches across all 5 pages and updates telemetry cleanly', () => {
    const app = buildDemoLinuxApp();
    try {
      app.updateTelemetry({
        ringCommands: 48,
        totalFlushed: 512,
        layoutMs: 0.42,
        activeNodes: 73,
        width: 1180,
        height: 760,
        backendLabel: 'GTK4 + Cairo + PangoCairo (1.00x DPI)',
      });

      for (const page of ['layouts', 'widgets', 'feed', 'motion', 'overview'] as const) {
        app.navigateTo(page);
        expect(app.getActivePage()).toBe(page);
      }
    } finally {
      app.dispose();
    }
  });

  it('exercises widgets, feed filters/likes, and motion transforms', () => {
    const app = buildDemoLinuxApp();
    try {
      // Widgets
      app.navigateTo('widgets');
      app.pages.widgets.setInputText('Adwaita GTK4');
      app.pages.widgets.setSliderValue(75);
      app.pages.widgets.toggleSwitch(1);
      const wState = app.pages.widgets.getState();
      expect(wState.inputText).toBe('Adwaita GTK4');
      expect(wState.sliderValue).toBe(75);
      expect(wState.switches[1]).toBe(true);

      // Feed
      app.navigateTo('feed');
      const totalAll = app.pages.feed.getVisibleCount();
      expect(totalAll).toBeGreaterThanOrEqual(8);
      app.pages.feed.setFilter('Core');
      expect(app.pages.feed.getFilter()).toBe('Core');
      expect(app.pages.feed.getVisibleCount()).toBeLessThan(totalAll);
      const likesBefore = app.pages.feed.getTotalLikes();
      app.pages.feed.toggleLikeByIndex(0);
      expect(app.pages.feed.getTotalLikes()).toBe(likesBefore + 1);

      // Motion
      app.navigateTo('motion');
      app.pages.motion.setPlaying(false);
      expect(app.pages.motion.isPlaying()).toBe(false);
      app.pages.motion.setSpeed(1.75);
      expect(app.pages.motion.getSpeed()).toBe(1.75);
      app.pages.motion.stepFrame(0.1);
    } finally {
      app.dispose();
    }
  });

  it('measures and lays out the full desktop shell at 1180x760 with zero errors', () => {
    const app = buildDemoLinuxApp();
    try {
      const wSpec = makeMeasureSpec(1180, MEASURE_EXACTLY);
      const hSpec = makeMeasureSpec(760, MEASURE_EXACTLY);
      for (const page of ['overview', 'layouts', 'widgets', 'feed', 'motion'] as const) {
        app.navigateTo(page);
        app.root.measure(wSpec, hSpec);
        app.root.layout(0, 0, 1180, 760);
        expect(app.root.getMeasuredWidth()).toBe(1180);
        expect(app.root.getMeasuredHeight()).toBe(760);
      }
    } finally {
      app.dispose();
    }
  });
});
