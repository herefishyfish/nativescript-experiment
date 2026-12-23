/**
 * Spacious Pixel 7 Animation Showcase Shell + 50-Test Live Scoreboard.
 *
 * Switches cleanly between:
 *   - Showcase (10): Full-space real-world UI & micro-interaction demos (200–270dp arenas)
 *   - Live Tests (50): Complete per-test Choreographer pass/fail log & Re-run control
 */
import {
  Button,
  ContentView,
  FlexboxLayout,
  Label,
  ScrollView,
  StackLayout,
  getActiveStandardSabSession,
} from '@ns-experiment/compat';
import type { AnimationEngine } from '@ns-experiment/widget-animations';
import type { TestCaseResult } from './android-helpers.js';
import { buildMicroAndEngineDemos } from './demos/micro-and-engine-demos.js';
import { buildRealWorldUiDemos } from './demos/realworld-ui-demos.js';
import { TOTAL_ANIMATION_TESTS } from './test-suite.js';
import { makeActionButton } from './ui-kit.js';

export interface PlaygroundHandles {
  readonly root: ContentView;
  readonly compatSandbox: StackLayout;
  readonly nativeSandboxHost: StackLayout;
  readonly onSuiteStart: () => void;
  readonly onTestResult: (res: TestCaseResult, done: number, total: number) => void;
  readonly onSuiteComplete: (passed: number, failed: number, totalMs: number) => void;
}

export function buildAnimationPlayground(
  deckEngine: AnimationEngine<number>,
  flushDeck: () => void,
  onRerunSuite: () => void,
): PlaygroundHandles {
  const root = new ContentView();
  root.backgroundColor = '#090f1d';
  root.paddingTop = 40;
  root.paddingLeft = 14;
  root.paddingRight = 14;
  root.paddingBottom = 10;

  const scroll = new ScrollView();
  root.content = scroll;

  const main = new StackLayout();
  main.paddingBottom = 48;
  scroll.content = main;

  /* ---- 1. Compact Live Scoreboard Header ---- */
  const banner = new StackLayout();
  banner.backgroundColor = '#1d4ed8';
  banner.borderRadius = 16;
  banner.padding = 14;
  banner.marginBottom = 14;

  const bannerTitle = new Label();
  bannerTitle.text = 'NS Animations Showcase';
  bannerTitle.color = '#ffffff';
  bannerTitle.fontSize = 19;
  bannerTitle.fontWeight = 'bold';
  banner.addChild(bannerTitle);

  const bannerStatus = new Label();
  bannerStatus.text = `Running 0/${TOTAL_ANIMATION_TESTS} live Choreographer tests...`;
  bannerStatus.color = '#dbeafe';
  bannerStatus.fontSize = 12;
  bannerStatus.marginTop = 4;
  banner.addChild(bannerStatus);
  main.addChild(banner);

  /* ---- 2. Mode Switcher (Showcase vs Live Tests) ---- */
  const tabRow = new FlexboxLayout();
  tabRow.marginBottom = 16;

  const makeModeTab = (label: string, onTap: () => void): Button => {
    const b = new Button();
    b.text = label;
    b.color = '#ffffff';
    b.fontSize = 13;
    b.fontWeight = 'bold';
    b.height = 42;
    b.borderRadius = 12;
    b.flexGrow = 1;
    b.on('tap', onTap);
    return b;
  };

  const showcasePane = new StackLayout();
  const testsPane = new StackLayout();
  testsPane.visibility = 'collapse';

  let tabShowcase!: Button;
  let tabTests!: Button;

  const setActiveTab = (tab: 'showcase' | 'tests') => {
    const isShowcase = tab === 'showcase';
    showcasePane.visibility = isShowcase ? 'visible' : 'collapse';
    testsPane.visibility = isShowcase ? 'collapse' : 'visible';
    tabShowcase.backgroundColor = isShowcase ? '#2563eb' : '#1e293b';
    tabTests.backgroundColor = isShowcase ? '#1e293b' : '#2563eb';
    getActiveStandardSabSession()?.flush();
  };

  tabShowcase = makeModeTab('Showcase (10)', () => setActiveTab('showcase'));
  tabShowcase.marginRight = 8;
  tabShowcase.backgroundColor = '#2563eb';

  tabTests = makeModeTab(`Live Tests (${TOTAL_ANIMATION_TESTS})`, () => setActiveTab('tests'));
  tabTests.backgroundColor = '#1e293b';

  tabRow.addChild(tabShowcase);
  tabRow.addChild(tabTests);
  main.addChild(tabRow);

  /* ---- 3. Spacious 10-Demo Real-World Showcase Pane ---- */
  buildRealWorldUiDemos(showcasePane);
  buildMicroAndEngineDemos(showcasePane, deckEngine, flushDeck);
  main.addChild(showcasePane);

  /* ---- 4. Full 50-Test Live Results Pane ---- */
  const testsHeader = new FlexboxLayout();
  testsHeader.alignItems = 'center';
  testsHeader.marginBottom = 10;
  testsHeader.addChild(
    makeActionButton(`Re-run All ${TOTAL_ANIMATION_TESTS} Tests`, '#2563eb', onRerunSuite),
  );
  testsPane.addChild(testsHeader);

  const resultsList = new StackLayout();
  testsPane.addChild(resultsList);
  main.addChild(testsPane);

  /* ---- 5. Attached Live Test Sandboxes (below fold, minimal footprint) ---- */
  const nativeSandboxHost = new StackLayout();
  nativeSandboxHost.height = 48;
  nativeSandboxHost.opacity = 0.02;
  main.addChild(nativeSandboxHost);

  const compatSandbox = new StackLayout();
  compatSandbox.height = 48;
  compatSandbox.opacity = 0.02;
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
      row.text = `${res.passed ? 'PASS' : 'FAIL'} #${res.index} [${res.suite}] ${res.name} (${res.durationMs}ms)\n${res.detail}`;
      row.color = res.passed ? '#bbf7d0' : '#fecaca';
      row.backgroundColor = res.passed ? '#14532d' : '#7f1d1d';
      row.fontSize = 11;
      row.textWrap = true;
      row.padding = 8;
      row.borderRadius = 8;
      row.marginBottom = 6;
      resultsList.addChild(row);
      getActiveStandardSabSession()?.flush();
    },
    onSuiteComplete(passed, failed, totalMs) {
      banner.backgroundColor = failed === 0 ? '#15803d' : '#b91c1c';
      bannerStatus.text =
        failed === 0
          ? `PASS ${passed}/${TOTAL_ANIMATION_TESTS} live tests in ${totalMs}ms (tap Live Tests tab for report)`
          : `FAIL ${failed} failed, ${passed}/${TOTAL_ANIMATION_TESTS} passed (${totalMs}ms)`;
      tabTests.text = failed === 0 ? `Tests (${passed}/${TOTAL_ANIMATION_TESTS} OK)` : `Tests (${failed} FAIL)`;
      getActiveStandardSabSession()?.flush();
    },
  };
}
