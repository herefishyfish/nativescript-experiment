import * as TKUnit from '../tk-unit';
import {
  Animation,
  AnimationCurve,
  CoreTypes,
  CssScope,
  Label,
  StackLayout,
  View,
  applyCss,
  clearMediaQueryCache,
  getCssVariable,
  getMediaQueryCacheStats,
  matchMediaQuery,
  matchesSelector,
  setAnimationClock,
  stepCompatAnimations,
  type AnimationClock,
} from '@nativescript/core';

function createManualClock(): AnimationClock {
  let now = 0;
  let nextId = 1;
  return {
    now: () => now,
    schedule: () => nextId++,
    cancel: () => {},
  };
}

export function test_css_layer_cascade_and_important_reversal() {
  const root = new StackLayout();
  const lbl = new Label();
  lbl.id = 'hero';
  lbl.className = 'primary';
  root.addChild(lbl);

  applyCss(
    root,
    `
    @layer reset, base, theme;

    @layer theme {
      Label { font-size: 22; }
    }
    @layer reset {
      #hero.primary { font-size: 11; color: #ff0000 !important; }
    }
    @layer base {
      #hero.primary { color: #00ff00 !important; }
    }
    @layer {
      #hero { opacity: 0.3; }
    }
    @layer {
      Label { opacity: 0.7; }
    }
    Label { opacity: 0.9; color: #0000ff !important; }
    `,
  );

  // Normal: theme beats reset despite lower specificity
  TKUnit.assertEqual(lbl.fontSize, 22);
  // Normal: unlayered beats anonymous layers
  TKUnit.assertTrue(Math.abs(lbl.opacity - 0.9) < 0.001);
  // !important: earliest layer (`reset`) beats later layers & unlayered !important
  TKUnit.assertEqual(lbl.style.color?.hex, '#FF0000');
}

export function test_css_root_pseudo_class_and_cache_invalidation() {
  clearMediaQueryCache();
  const root = new StackLayout();
  const child = new Label();
  child.className = 'item';
  root.addChild(child);

  TKUnit.assertTrue(matchesSelector(root, ':root'));
  TKUnit.assertFalse(matchesSelector(child, ':root'));

  const scope = new CssScope(
    `
    :root { --fg: #1e40af; }
    @media (prefers-color-scheme: dark) {
      :root { --fg: #93c5fd; }
    }
    .item { color: var(--fg); }
    .item.hot { font-size: 24; }
    `,
    { width: 400, height: 800, prefersColorScheme: 'light' },
  );

  scope.apply(root);
  TKUnit.assertEqual(getCssVariable(child, '--fg'), '#1e40af');
  TKUnit.assertEqual(child.style.color?.hex, '#1E40AF');

  // Verify selector cache hits when inputs are unchanged
  const before = scope.getSelectorCacheStats();
  scope.matchSelectors(child);
  const afterHit = scope.getSelectorCacheStats();
  TKUnit.assertEqual(afterHit.hits, before.hits + 1);
  TKUnit.assertEqual(afterHit.misses, before.misses);

  // Verify cache invalidates on class change
  child.className = 'item hot';
  scope.apply(root);
  TKUnit.assertEqual(child.fontSize, 24);
  TKUnit.assertTrue(scope.getSelectorCacheStats().misses > afterHit.misses);

  // Verify media query cache & theme switch invalidation
  TKUnit.assertTrue(matchMediaQuery('(prefers-color-scheme: dark)', { prefersColorScheme: 'dark' }));
  const mqBefore = getMediaQueryCacheStats();
  TKUnit.assertTrue(matchMediaQuery('(prefers-color-scheme: dark)', { prefersColorScheme: 'dark' }));
  TKUnit.assertEqual(getMediaQueryCacheStats().hits, mqBefore.hits + 1);

  scope.mediaContext = { width: 400, height: 800, prefersColorScheme: 'dark' };
  scope.apply(root);
  TKUnit.assertEqual(child.style.color?.hex, '#93C5FD');
}

export async function test_animation_reject_on_cancel() {
  setAnimationClock(createManualClock());
  try {
    const view = new View();
    view.opacity = 1;

    // Default behavior: cancel resolves without rejecting
    const defaultAnim = new Animation([
      { target: view, opacity: 0, duration: 200, curve: AnimationCurve.linear },
    ]);
    const defaultPromise = defaultAnim.play();
    stepCompatAnimations(40);
    defaultAnim.cancel();
    await defaultPromise;

    // 9.2 rejectOnCancel: true -> cancel rejects with Error
    const rejectAnim = new Animation(
      [{ target: view, opacity: 0, duration: 200, curve: AnimationCurve.linear }],
      { rejectOnCancel: true },
    );
    const rejectPromise = rejectAnim.play();
    stepCompatAnimations(40);
    rejectAnim.cancel();

    let rejected = false;
    try {
      await rejectPromise;
    } catch {
      rejected = true;
    }
    TKUnit.assertTrue(rejected, 'Expected Animation with rejectOnCancel: true to reject on cancel()');
  } finally {
    setAnimationClock(null);
  }
}

export function test_corner_shape_and_ios_corner_shape_parity() {
  const root = new StackLayout();
  const card = new View();
  card.className = 'card';
  root.addChild(card);

  applyCss(
    root,
    `
    .card {
      corner-shape: SuperEllipse( 2.0 )  squircle;
      -ios-corner-shape: continuous;
    }
    `,
  );

  TKUnit.assertEqual(card.cornerShape, 'superellipse(2) squircle');
  TKUnit.assertEqual(card.style.cornerShape, 'superellipse(2) squircle');
  TKUnit.assertEqual(card.iosCornerShape, 'continuous');
  TKUnit.assertEqual(card.style.iosCornerShape, 'continuous');

  card.style.cornerShape = CoreTypes.CornerShape.bevel;
  TKUnit.assertEqual(card.cornerShape, 'bevel');

  card.style.iosCornerShape = CoreTypes.IosCornerShape.circular;
  TKUnit.assertEqual(card.iosCornerShape, 'circular');
}
