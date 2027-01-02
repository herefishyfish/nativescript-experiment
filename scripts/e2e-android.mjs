#!/usr/bin/env node
/**
 * Real Android emulator E2E verification runner for NativeScript Next + modular MasonKit.
 *
 * Drives installed Android apps via ADB (`uiautomator dump`, real touch/swipe gestures,
 * `screenrecord` + `ffmpeg` 20fps transition flash detection, pixel vibrancy checks,
 * and logcat fatal/JS error assertions).
 *
 * Usage:
 *   node scripts/e2e-android.mjs [--suite=all|dyad|markets-solid|github-angular|bluesky-react|podcast-vue] [--serial=emulator-5554] [--keep-artifacts]
 */

import { mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { AndroidE2EDriver, sleep } from './e2e/android-driver.mjs';

const TARGET_PACKAGES = [
  'app.dyad.mobile',
  'org.nativescript.experiment.marketssolid',
  'org.nativescript.experiment.githubangular',
  'org.nativescript.experiment.blueskyreact',
  'org.nativescript.experiment.podcastvue',
];

function parseArgs(argv) {
  let suite = 'all';
  let serial = process.env.ANDROID_SERIAL || 'emulator-5554';
  let keepArtifacts = false;
  let doctor = false;
  for (const arg of argv) {
    if (arg.startsWith('--suite=')) suite = arg.slice('--suite='.length);
    else if (arg.startsWith('--serial=')) serial = arg.slice('--serial='.length);
    else if (arg === '--keep-artifacts') keepArtifacts = true;
    else if (arg === '--doctor') doctor = true;
    else if (arg === '--help' || arg === '-h') {
      console.log(
        'Usage: node scripts/e2e-android.mjs [--doctor] [--suite=all|dyad|markets-solid|github-angular|bluesky-react|podcast-vue] [--serial=emulator-5554] [--keep-artifacts]',
      );
      process.exit(0);
    }
  }
  return { suite, serial, keepArtifacts, doctor };
}

function assert(cond, message) {
  if (!cond) throw new Error(message);
}

async function runDyadSuite(d) {
  const pkg = 'app.dyad.mobile';
  if (!d.isPackageInstalled(pkg)) {
    return { skipped: true, reason: `${pkg} not installed on ${d.serial}` };
  }
  const checks = [];
  await d.launchApp(pkg, { activity: 'com.tns.NativeScriptActivity', settleMs: 2400 });

  // 1. Non-blank startup + visible Library UI
  const shot0 = d.screencap('dyad_start');
  const stats0 = d.analyzeScreenshot(shot0);
  assert(stats0.stdDev > 15, `Dyad start screen looks blank (stdDev=${stats0.stdDev.toFixed(1)})`);
  const { nodes: startNodes } = await d.waitForNode('Albums', { timeoutMs: 5000 });
  assert(d.findNode(startNodes, 'Tracks'), 'Tracks segment pill missing on Library');
  assert(d.findNode(startNodes, 'Settings'), 'Settings bottom nav tab missing');
  checks.push('startup non-blank + nav & library pills rendered');

  // 2. Bottom tab switching (no display:none bleed-through)
  await d.tapText('Settings', { minY: 2000, waitMs: 500 });
  const { nodes: settingsNodes } = await d.waitForNode(/Appearance|Audio|Crossfade|Theme/i, { timeoutMs: 4000 });
  assert(settingsNodes.length > 0, 'Settings content did not appear');
  await d.tapText('Library', { minY: 2000, waitMs: 500 });
  await d.waitForNode('Tracks', { timeoutMs: 4000 });
  checks.push('bottom tab switching clean');

  // 3. Switch to Tracks & play Electric Rain -> mini-player appears
  // Pause right after playback starts so the live progress bar does not block uiautomator idle.
  const miniPauseX = Math.round(d.screenWidth * 0.785);
  const miniPauseY = Math.round(d.screenHeight * 0.865);
  await d.tapText('Tracks', { maxY: 500, waitMs: 600 });
  await d.tapText('Electric Rain', { maxY: 1600, waitMs: 700 });
  await d.tap(miniPauseX, miniPauseY, 450);
  const { node: miniTitle } = await d.waitForNode('Electric Rain', { minY: 1900, maxY: 2200, timeoutMs: 5000 });
  checks.push('track playback mounts mini-player');

  // 4. Mini-player horizontal pan skips track AND does NOT trigger tap (open Now Playing)
  await d.swipe(miniTitle.bounds.cx + 220, miniTitle.bounds.cy, miniTitle.bounds.cx - 220, miniTitle.bounds.cy, 220, 600);
  await d.tap(miniPauseX, miniPauseY, 450);
  const { nodes: afterMiniSwipe } = await d.waitForNode('Neon Horizon', { minY: 1900, maxY: 2200, timeoutMs: 5000 });
  assert(!d.findNode(afterMiniSwipe, 'NOW PLAYING'), 'Mini-player horizontal pan accidentally fired tap / opened Now Playing');
  checks.push('mini-player (pan) skips track without firing (tap)');

  // 5. Mini-player tap opens Now Playing sheet
  const miniNode2 = d.findNode(afterMiniSwipe, 'Neon Horizon', { minY: 1900, maxY: 2200 });
  await d.tap(miniNode2.bounds.cx, miniNode2.bounds.cy, 750);
  const { nodes: npNodes } = await d.waitForNode('NOW PLAYING', { timeoutMs: 5000 });
  const npShot = d.screencap('dyad_now_playing');
  checks.push('mini-player (tap) opens Now Playing');

  // 6. Now Playing artwork vibrancy check (guards against ambient/scrim stacking above foreground)
  const artColor = d.sampleRegionRgb(npShot, { x: 460, y: 800, w: 160, h: 160 });
  assert(
    artColor.saturation > 0.45 && artColor.max > 170,
    `Now Playing artwork looks washed out (rgb=${artColor.r.toFixed(0)},${artColor.g.toFixed(0)},${artColor.b.toFixed(0)}, sat=${artColor.saturation.toFixed(2)})`,
  );
  checks.push(`Now Playing art vibrant (max=${artColor.max.toFixed(0)}, sat=${artColor.saturation.toFixed(2)})`);

  // 7. Now Playing horizontal pan skips track (then pause so uiautomator stays fast)
  const npPlayPause =
    d.findNode(npNodes, /Pause|Play/i, { minY: 1700, maxY: 2150 }) || {
      bounds: { cx: Math.round(d.screenWidth * 0.5), cy: Math.round(d.screenHeight * 0.802) },
    };
  await d.swipe(840, 900, 180, 900, 240, 650);
  await d.tap(npPlayPause.bounds.cx, npPlayPause.bounds.cy, 450);
  await d.waitForNode('Ocean Drift', { minY: 1400, maxY: 1900, timeoutMs: 5000 });
  checks.push('Now Playing artwork (pan) left skips track');

  // 8. Equalizer drawer: inside taps keep drawer open, presets work, vertical fader tracks DIPs, backdrop closes
  await d.tapText('EQ', { minY: 2050, waitMs: 650 });
  const { nodes: eqOpenNodes } = await d.waitForNode('10-Band Equalizer', { timeoutMs: 4000 });
  const eqSwitch = eqOpenNodes.find((n) => n.className.includes('Switch') || n.checkable);
  if (eqSwitch && !eqSwitch.checked) {
    await d.tap(eqSwitch.bounds.cx, eqSwitch.bounds.cy, 500);
  } else if (!eqSwitch) {
    const lbl = d.findNode(eqOpenNodes, 'Enable Equalizer');
    assert(lbl, 'Enable Equalizer label missing');
    await d.tap(730, lbl.bounds.cy, 500);
  }
  await d.waitForNode('10-Band Equalizer', { timeoutMs: 3000 });

  await d.tapText('bass-boost', { waitMs: 550 });
  const { nodes: presetNodes } = await d.waitForNode('10-Band Equalizer', { timeoutMs: 3000 });
  const band32Label = d.findNode(presetNodes, '32', { minY: 2050 });
  assert(band32Label, '32 Hz frequency label missing');
  const band32DbBefore = presetNodes.find(
    (n) => /^-?\d+(\.\d+)?$/.test(n.text) && Math.abs(n.bounds.cx - band32Label.bounds.cx) < 40 && n.bounds.cy < band32Label.bounds.top - 200,
  );
  assert(band32DbBefore && Number(band32DbBefore.text) === 7, `Expected 32Hz band=7 after bass-boost, got ${band32DbBefore?.text}`);

  // Drag 32 Hz vertical fader upward toward +12 dB
  const faderTopY = band32DbBefore.bounds.bottom + 35;
  const faderMidY = Math.round((band32DbBefore.bounds.bottom + band32Label.bounds.top) / 2);
  await d.swipe(band32Label.bounds.cx, faderMidY, band32Label.bounds.cx, faderTopY, 260, 550);
  const { nodes: afterDragNodes } = await d.waitForNode('10-Band Equalizer', { timeoutMs: 3000 });
  const band32DbAfter = afterDragNodes.find(
    (n) => /^-?\d+(\.\d+)?$/.test(n.text) && Math.abs(n.bounds.cx - band32Label.bounds.cx) < 40 && n.bounds.cy < band32Label.bounds.top - 200,
  );
  assert(
    band32DbAfter && Number(band32DbAfter.text) >= 9,
    `Expected 32Hz fader drag up >= 9 dB, got ${band32DbAfter?.text}`,
  );
  checks.push(`Equalizer stays open on inside taps, bass-boost=7dB, 32Hz fader drag=${band32DbAfter.text}dB`);

  // Backdrop tap above drawer closes Equalizer
  await d.tap(540, 650, 600);
  const afterBackdropNodes = d.dumpUi();
  assert(!d.findNode(afterBackdropNodes, '10-Band Equalizer'), 'Equalizer backdrop tap did not close drawer');
  checks.push('Equalizer backdrop tap closes drawer');

  // 9. Now Playing vertical drag dismisses back to Library
  await d.swipe(540, 620, 540, 1750, 320, 750);
  await d.waitForNode('Tracks', { maxY: 500, timeoutMs: 4000 });
  checks.push('Now Playing vertical (pan) dismisses sheet');

  d.assertCleanLogcat(pkg);
  d.stopApp(pkg);
  return { skipped: false, checks };
}

async function runMarketsSolidSuite(d) {
  const pkg = 'org.nativescript.experiment.marketssolid';
  if (!d.isPackageInstalled(pkg)) {
    return { skipped: true, reason: `${pkg} not installed on ${d.serial}` };
  }
  const checks = [];
  await d.launchApp(pkg, { settleMs: 1800 });

  // Markets Solid runs an infinite Choreographer pulse + live 1s simulator ticker,
  // which keeps Android uiautomator's 1000ms idle check from settling.
  // Wait past the white Android splash screen, then verify zero vertical layout shift
  // via cropped header stability, zero 1-frame routing flashes via 20 FPS screenrecord,
  // and clean tab switches.
  await d.waitForReadyScreen('markets_boot', { timeoutMs: 10000, maxMeanLuma: 140 });
  await sleep(500);
  const shotHome0 = d.screencap('markets_home_0');
  const stats0 = d.analyzeScreenshot(shotHome0);
  assert(stats0.stdDev > 20 && stats0.nonDarkRatio > 0.12, `Markets Solid start looks blank (stdDev=${stats0.stdDev.toFixed(1)})`);

  const sx = (f) => Math.round(d.screenWidth * f);
  const sy = (f) => Math.round(d.screenHeight * f);
  const moversHeaderBox = { x: sx(0.03), y: sy(0.32), w: sx(0.38), h: sy(0.04) };

  await sleep(1800);
  const shotHome1 = d.screencap('markets_home_1');
  const headerShiftMad = d.diffRegion(shotHome0, shotHome1, moversHeaderBox);
  assert(
    headerShiftMad < 2.5,
    `Vertical layout shift on Markets home across live ticks ("Top Movers (24h)" header MAD=${headerShiftMad.toFixed(2)})`,
  );
  checks.push(`Markets home rendered & stable across live ticks (header MAD=${headerShiftMad.toFixed(2)})`);

  // 2. Animated push to BTC detail: zero 1-frame flash + zero blank flash
  const detailTrans = await d.recordAndCheckTransition(
    'markets_push_btc',
    async () => {
      await d.tap(sx(0.5), sy(0.68), 900);
    },
    { recordSec: 2, minDiff: 8 },
  );
  const shotDetail = d.screencap('markets_btc_detail');
  assert(d.diffScreenshots(shotHome1, shotDetail) > 8, 'BTC detail screen did not render after tap');
  checks.push(`BTC detail push smooth, zero flash (MAD=${detailTrans.startToEndDiff.toFixed(1)}, frames=${detailTrans.frameCount})`);

  // Pop back cleanly and confirm Top Movers header stays at identical y-position
  await d.pressBack(800);
  const shotAfterPop = d.screencap('markets_after_pop');
  const popHeaderMad = d.diffRegion(shotHome0, shotAfterPop, moversHeaderBox);
  assert(
    popHeaderMad < 2.5,
    `Vertical shift after BTC detail pop ("Top Movers (24h)" header MAD=${popHeaderMad.toFixed(2)})`,
  );
  checks.push(`BTC detail pop restores Markets home without shift (header MAD=${popHeaderMad.toFixed(2)})`);

  // 3. Animated push to Quick Buy modal: zero 1-frame flash + zero blank flash
  const modalTrans = await d.recordAndCheckTransition(
    'markets_push_order',
    async () => {
      await d.tap(sx(0.26), sy(0.23), 900);
    },
    { recordSec: 2, minDiff: 8 },
  );
  const shotOrder = d.screencap('markets_order_modal');
  assert(d.diffScreenshots(shotAfterPop, shotOrder) > 8, 'Order Ticket modal did not render after Quick Buy tap');
  checks.push(`Order Ticket modal push smooth, zero flash (MAD=${modalTrans.startToEndDiff.toFixed(1)})`);

  await d.pressBack(750);

  // 4. Bottom tab switching: Portfolio -> Trade -> Markets
  await d.tap(sx(0.5), sy(0.935), 600);
  const shotPortfolio = d.screencap('markets_portfolio');
  assert(d.diffScreenshots(shotAfterPop, shotPortfolio) > 6, 'Portfolio tab did not change screen');
  await d.tap(sx(0.83), sy(0.935), 600);
  const shotTrade = d.screencap('markets_trade');
  assert(d.diffScreenshots(shotPortfolio, shotTrade) > 6, 'Trade tab did not change screen');
  await d.tap(sx(0.17), sy(0.935), 600);
  const shotBackHome = d.screencap('markets_back_home');
  assert(d.diffRegion(shotHome0, shotBackHome, moversHeaderBox) < 2.5, 'Returning to Markets tab shifted layout');
  checks.push('Markets -> Portfolio -> Trade -> Markets tabs clean');

  d.assertCleanLogcat(pkg);
  d.stopApp(pkg);
  return { skipped: false, checks };
}

async function runGithubAngularSuite(d) {
  const pkg = 'org.nativescript.experiment.githubangular';
  if (!d.isPackageInstalled(pkg)) {
    return { skipped: true, reason: `${pkg} not installed on ${d.serial}` };
  }
  const checks = [];
  await d.launchApp(pkg, { settleMs: 2600 });

  const shot0 = d.screencap('gh_start');
  const stats0 = d.analyzeScreenshot(shot0);
  assert(stats0.stdDev > 15, `GitHub Angular looks blank (stdDev=${stats0.stdDev.toFixed(1)})`);
  const { nodes } = await d.waitForNode('GitHub', { timeoutMs: 5000 });
  assert(d.findNode(nodes, /Pinned Repositories|Repositories/i), 'Pinned Repositories missing');
  checks.push('startup rendered GitHub feed');

  // Scroll + tap a repo card
  const firstRepo = d.findNode(nodes, 'NativeScript', { minY: 400, maxY: 900 });
  if (firstRepo) {
    await d.tap(firstRepo.bounds.cx, firstRepo.bounds.cy, 850);
    const shotDetail = d.screencap('gh_detail');
    const diff = d.diffScreenshots(shot0, shotDetail);
    assert(diff > 4, `Tapping repo card did not navigate (diff=${diff.toFixed(2)})`);
    checks.push(`repo detail navigation works (diff=${diff.toFixed(1)})`);
    await d.pressBack(600);
  }

  d.assertCleanLogcat(pkg);
  d.stopApp(pkg);
  return { skipped: false, checks };
}

async function runBlueskyReactSuite(d) {
  const pkg = 'org.nativescript.experiment.blueskyreact';
  if (!d.isPackageInstalled(pkg)) {
    return { skipped: true, reason: `${pkg} not installed on ${d.serial}` };
  }
  const checks = [];
  await d.launchApp(pkg, { settleMs: 1800 });

  // With NsAnimationEngine respecting animator_duration_scale=0, uiautomator settles cleanly
  // and exposes real feed tabs and posts for accessibility assertions.
  const { nodes: homeNodes } = await d.waitForNode('Discover', { maxY: 500, timeoutMs: 8000 });
  const shotHome = d.screencap('bsky_home');
  const stats = d.analyzeScreenshot(shotHome);
  assert(stats.stdDev > 20 && stats.nonDarkRatio > 0.12, `Bluesky React start looks blank (stdDev=${stats.stdDev.toFixed(1)})`);
  assert(d.findNode(homeNodes, 'Following', { maxY: 500 }), 'Following feed tab missing on Bluesky React');
  assert(d.findNode(homeNodes, 'Tech & Dev', { maxY: 500 }), 'Tech & Dev feed tab missing on Bluesky React');
  checks.push(`feed rendered with real a11y nodes (stdDev=${stats.stdDev.toFixed(1)})`);

  // Scroll feed vertically and verify visible movement
  await d.swipe(540, 1700, 540, 700, 300, 600);
  const shotScrolled = d.screencap('bsky_scrolled');
  const scrollDiff = d.diffScreenshots(shotHome, shotScrolled);
  assert(scrollDiff > 5, `Bluesky feed did not scroll (diff=${scrollDiff.toFixed(2)})`);
  checks.push(`feed scroll responsive (diff=${scrollDiff.toFixed(1)})`);

  // Switch feed pill ("Tech & Dev") via accessibility text, then bottom tabs (Search & Settings)
  await d.tapText('Tech & Dev', { maxY: 500, waitMs: 1800 });
  const shotTech = d.screencap('bsky_tech');
  assert(d.diffScreenshots(shotScrolled, shotTech) > 3, 'Bluesky Tech & Dev feed pill did not update feed');

  await d.tap(324, 2240, 700);
  const shotSearch = d.screencap('bsky_search');
  assert(d.diffScreenshots(shotTech, shotSearch) > 5, 'Bluesky Search tab did not change screen');
  await d.tap(972, 2240, 700);
  const shotSettings = d.screencap('bsky_settings');
  assert(d.diffScreenshots(shotSearch, shotSettings) > 4, 'Bluesky Settings tab did not change screen');
  checks.push('Tech & Dev pill + Search and Settings tabs switch cleanly');

  d.assertCleanLogcat(pkg);
  d.stopApp(pkg);
  return { skipped: false, checks };
}

async function runPodcastVueSuite(d) {
  const pkg = 'org.nativescript.experiment.podcastvue';
  if (!d.isPackageInstalled(pkg)) {
    return { skipped: true, reason: `${pkg} not installed on ${d.serial}` };
  }
  const checks = [];
  await d.launchApp(pkg, { settleMs: 1800 });

  // With NsAnimationEngine respecting animator_duration_scale=0, uiautomator settles cleanly
  // and exposes PulseCast Discover content directly.
  const { nodes: podNodes } = await d.waitForNode('PulseCast', { maxY: 400, timeoutMs: 8000 });
  const shotHome = d.screencap('pod_home');
  const stats = d.analyzeScreenshot(shotHome);
  assert(stats.stdDev > 20 && stats.nonDarkRatio > 0.12, `Podcast Vue start looks blank (stdDev=${stats.stdDev.toFixed(1)})`);
  assert(d.findNode(podNodes, 'Play Latest'), 'Play Latest CTA missing on Podcast Vue Discover');
  assert(d.findNode(podNodes, /FEATURED PODCASTS/i), 'FEATURED PODCASTS section missing on Podcast Vue');
  checks.push(`Discover rendered with real a11y nodes (stdDev=${stats.stdDev.toFixed(1)})`);

  // Switch bottom tabs: Library (x=405, y=2240), Settings (x=945, y=2240)
  await d.tap(405, 2240, 700);
  const shotLib = d.screencap('pod_library');
  assert(d.diffScreenshots(shotHome, shotLib) > 5, 'Podcast Library tab did not change screen');
  await d.tap(945, 2240, 700);
  const shotSet = d.screencap('pod_settings');
  assert(d.diffScreenshots(shotLib, shotSet) > 5, 'Podcast Settings tab did not change screen');
  checks.push('Library and Settings tabs switch cleanly');

  d.assertCleanLogcat(pkg);
  d.stopApp(pkg);
  return { skipped: false, checks };
}

const SUITES = [
  ['dyad', runDyadSuite],
  ['markets-solid', runMarketsSolidSuite],
  ['github-angular', runGithubAngularSuite],
  ['bluesky-react', runBlueskyReactSuite],
  ['podcast-vue', runPodcastVueSuite],
];

async function main() {
  const { suite, serial, keepArtifacts, doctor } = parseArgs(process.argv.slice(2));
  const runId = new Date().toISOString().replace(/[:.]/g, '-');
  const artifactDir = path.resolve(process.cwd(), 'dist', 'e2e-android', runId);

  if (doctor) {
    const driver = new AndroidE2EDriver({ serial, artifactDir: path.resolve(process.cwd(), 'dist', 'e2e-android') });
    const report = driver.doctor(TARGET_PACKAGES);
    console.log(JSON.stringify(report, null, 2));
    process.exit(report.ok ? 0 : 1);
  }

  mkdirSync(artifactDir, { recursive: true });
  const driver = new AndroidE2EDriver({ serial, artifactDir });
  driver.ensureReady();

  const selected = suite === 'all' ? SUITES : SUITES.filter(([name]) => name === suite);
  if (selected.length === 0) {
    throw new Error(`Unknown --suite=${suite}. Expected all|${SUITES.map(([n]) => n).join('|')}`);
  }

  const results = [];
  let failures = 0;

  try {
    for (const [name, fn] of selected) {
      const started = Date.now();
      process.stdout.write(`\n[e2e] Running suite: ${name}...\n`);
      try {
        const res = await fn(driver);
        const ms = Date.now() - started;
        if (res.skipped) {
          console.log(`[e2e] SKIP ${name} (${res.reason})`);
          results.push({ name, status: 'skipped', reason: res.reason, ms });
        } else {
          for (const c of res.checks) {
            console.log(`  ✓ ${c}`);
          }
          console.log(`[e2e] PASS ${name} (${res.checks.length} checks in ${(ms / 1000).toFixed(1)}s)`);
          results.push({ name, status: 'passed', checks: res.checks, ms });
        }
      } catch (err) {
        failures += 1;
        const ms = Date.now() - started;
        let failShot = null;
        try {
          failShot = driver.screencap(`FAIL_${name}`);
        } catch {
          // ignore
        }
        const message = err instanceof Error ? err.message : String(err);
        console.error(`[e2e] FAIL ${name} (${(ms / 1000).toFixed(1)}s): ${message}`);
        if (failShot) console.error(`  Failure screenshot: ${failShot}`);
        results.push({ name, status: 'failed', error: message, failShot, ms });
      }
    }
  } finally {
    driver.setAnimatorScale(1);
  }

  const summaryPath = path.join(artifactDir, 'summary.json');
  writeFileSync(summaryPath, JSON.stringify({ serial, suite, results }, null, 2));

  const passed = results.filter((r) => r.status === 'passed').length;
  const skipped = results.filter((r) => r.status === 'skipped').length;
  console.log(`\n[e2e] Summary: ${passed} passed, ${failures} failed, ${skipped} skipped.`);
  console.log(`[e2e] Evidence: ${summaryPath}`);

  if (failures === 0 && !keepArtifacts) {
    for (const file of readdirSync(artifactDir)) {
      if (file !== 'summary.json') {
        rmSync(path.join(artifactDir, file), { force: true });
      }
    }
  }

  process.exit(failures > 0 ? 1 : 0);
}

main().catch((err) => {
  console.error(`[e2e] Fatal error: ${err instanceof Error ? err.stack || err.message : String(err)}`);
  process.exit(1);
});
