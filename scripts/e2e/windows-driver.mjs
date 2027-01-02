import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  analyzeScreenshot,
  analyzeTransitionFrames,
  assertNonBlankScreenshot,
  checkFfmpeg,
  diffScreenshots,
} from './pixel-checks.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const REPO_ROOT = path.resolve(__dirname, '..', '..');

export const DEFAULT_DYAD_ROOT = process.env.DYAD_ROOT || path.resolve(REPO_ROOT, '..', '..', 'Projects', 'dyad');

export const WINDOWS_DEMO_APPS = {
  'markets-solid': {
    dir: path.join(REPO_ROOT, 'apps', 'demo-markets-solid'),
    runner: path.join(REPO_ROOT, 'apps', 'demo-markets-solid', 'run-desktop.mjs'),
    expectedDisplayBackend: 'winui3-xaml',
    minNodes: 50,
    shots: ['01-home.png', '02-detail.png', '03-order-sheet.png', '04-portfolio.png'],
    diffPairs: [
      ['01-home.png', '02-detail.png', 5, 'Home -> BTC Detail'],
      ['02-detail.png', '03-order-sheet.png', 5, 'BTC Detail -> Order Sheet'],
      ['01-home.png', '04-portfolio.png', 4, 'Home -> Portfolio'],
    ],
  },
  'github-angular': {
    dir: path.join(REPO_ROOT, 'apps', 'demo-github-angular'),
    runner: path.join(REPO_ROOT, 'apps', 'demo-github-angular', 'run-desktop.mjs'),
    expectedDisplayBackend: 'winui3-xaml',
    minNodes: 80,
    shots: ['01-home.png', '02-explore.png', '03-inbox.png', '04-settings.png'],
    diffPairs: [
      ['01-home.png', '02-explore.png', 3, 'Home -> Explore'],
      ['02-explore.png', '03-inbox.png', 3, 'Explore -> Inbox'],
      ['03-inbox.png', '04-settings.png', 3, 'Inbox -> Settings'],
    ],
  },
  'bluesky-react': {
    dir: path.join(REPO_ROOT, 'apps', 'demo-bluesky-react'),
    runner: path.join(REPO_ROOT, 'apps', 'demo-bluesky-react', 'run-desktop.mjs'),
    expectedDisplayBackend: 'winui3-xaml',
    minNodes: 50,
    shots: ['01-home.png', '02-search.png', '03-alerts.png', '04-settings.png'],
    diffPairs: [
      ['01-home.png', '02-search.png', 2.5, 'Home -> Search'],
      ['02-search.png', '03-alerts.png', 2, 'Search -> Alerts'],
      ['03-alerts.png', '04-settings.png', 2, 'Alerts -> Settings'],
    ],
  },
  'podcast-vue': {
    dir: path.join(REPO_ROOT, 'apps', 'demo-podcast-vue'),
    runner: path.join(REPO_ROOT, 'apps', 'demo-podcast-vue', 'run-desktop.mjs'),
    expectedDisplayBackend: 'winui3-xaml',
    minNodes: 100,
    shots: ['01-discover.png', '02-library.png', '03-queue.png', '04-settings.png'],
    diffPairs: [
      ['01-discover.png', '02-library.png', 3, 'Discover -> Library'],
      ['02-library.png', '03-queue.png', 2, 'Library -> Queue'],
      ['03-queue.png', '04-settings.png', 3, 'Queue -> Settings'],
    ],
  },
};

const ERROR_LOG_PATTERNS = [
  /FATAL EXCEPTION/i,
  /Fatal error:/i,
  /Uncaught\s+(?:Error|TypeError|ReferenceError|RangeError)/i,
  /TypeError:/,
  /ReferenceError:/,
  /Batch execution failed/i,
  /UnhandledException/i,
  /0xC0000409/i,
  /Segmentation fault/i,
  /Smoke failed:/i,
];

export function resolveDyadWindowsExe(dyadRoot = DEFAULT_DYAD_ROOT) {
  const candidates = [
    process.env.DYAD_WINDOWS_EXE,
    path.join(dyadRoot, 'apps', 'desktop', 'platforms', 'windows', 'desktop', 'bin-unpackaged', 'desktop.exe'),
    path.join(dyadRoot, 'apps', 'desktop', 'platforms', 'windows', 'desktop', 'bin', 'desktop.exe'),
  ].filter(Boolean);
  for (const p of candidates) {
    if (existsSync(p)) return p;
  }
  return candidates[0] || '';
}

export function extractJsonSummary(stdout) {
  const trimmed = (stdout || '').trim();
  if (!trimmed) return null;
  const lastBrace = trimmed.lastIndexOf('}');
  if (lastBrace < 0) return null;
  // Walk backwards for matching top-level JSON object containing "status"
  for (let i = trimmed.lastIndexOf('{', lastBrace); i >= 0; i = trimmed.lastIndexOf('{', i - 1)) {
    const slice = trimmed.slice(i, lastBrace + 1);
    if (!slice.includes('"status"')) continue;
    try {
      const parsed = JSON.parse(slice);
      if (parsed && typeof parsed === 'object' && parsed.status) {
        return parsed;
      }
    } catch {
      // continue searching earlier opening brace
    }
  }
  return null;
}

export function assertCleanLogs(logText, label) {
  const lines = (logText || '').split(/\r?\n/);
  const hits = [];
  for (const line of lines) {
    if (!line.trim()) continue;
    if (ERROR_LOG_PATTERNS.some((re) => re.test(line))) {
      hits.push(line.trim());
    }
  }
  if (hits.length > 0) {
    throw new Error(`Runtime errors detected in ${label} logs:\n${hits.slice(0, 6).join('\n')}`);
  }
}

export function parseTreeJson(treePath) {
  if (!existsSync(treePath)) {
    throw new Error(`Missing layout tree dump: ${treePath}`);
  }
  const raw = readFileSync(treePath, 'utf8');
  const parsed = JSON.parse(raw);
  const flat = [];
  const visit = (node) => {
    if (!node || typeof node !== 'object') return;
    flat.push(node);
    if (Array.isArray(node.children)) {
      for (const ch of node.children) visit(ch);
    }
  };
  if (Array.isArray(parsed)) {
    for (const item of parsed) visit(item);
  } else {
    visit(parsed);
  }
  return flat;
}

export function runProcessAsync(cmd, args, { cwd, env, timeoutMs = 120000 } = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, {
      cwd,
      env,
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let stdout = '';
    let stderr = '';
    let timedOut = false;

    child.stdout?.on('data', (d) => {
      stdout += d.toString('utf8');
    });
    child.stderr?.on('data', (d) => {
      stderr += d.toString('utf8');
    });

    const timer = setTimeout(() => {
      timedOut = true;
      try {
        child.kill('SIGKILL');
      } catch {
        // ignore
      }
    }, timeoutMs);

    child.on('error', (err) => {
      clearTimeout(timer);
      reject(err);
    });
    child.on('exit', (code, signal) => {
      clearTimeout(timer);
      resolve({
        status: timedOut ? -1 : (code ?? 1),
        signal: signal || null,
        timedOut,
        stdout,
        stderr,
      });
    });
  });
}

export class WindowsE2EDriver {
  constructor({ artifactDir, dyadRoot = DEFAULT_DYAD_ROOT }) {
    this.artifactDir = artifactDir;
    this.dyadRoot = dyadRoot;
    mkdirSync(artifactDir, { recursive: true });
  }

  doctor() {
    const isWin = process.platform === 'win32';
    const ffmpegOk = checkFfmpeg();
    const winuiAddonPath = path.join(REPO_ROOT, 'packages', 'hosts', 'windows', 'build', 'ns_windows_host.node');
    const winAppSdkDll = path.join(
      REPO_ROOT,
      'packages',
      'hosts',
      'windows',
      'build',
      'winappsdk',
      'Microsoft.UI.Xaml.dll',
    );
    const winuiHostAddonOk = existsSync(winuiAddonPath);
    const winAppSdkOk = existsSync(winAppSdkDll);

    const dyadExePath = resolveDyadWindowsExe(this.dyadRoot);
    const dyadReady = Boolean(dyadExePath && existsSync(dyadExePath));
    const dyadMasonPluginDir = path.join(
      this.dyadRoot,
      'apps',
      'desktop',
      'platforms',
      'windows',
      'desktop',
      'plugins',
      '@nativescript',
      'core',
      'src',
    );
    const splitMasonFiles = [
      'NsMasonBatchWinUI.cs',
      'NsMasonBatchWinUI.Diagnostics.cs',
      'NsMasonBatchWinUI.Nodes.cs',
      'NsMasonBatchWinUI.Protocol.cs',
      'NsMasonBatchWinUI.Styles.cs',
    ];
    const dyadSplitMasonOk = splitMasonFiles.every((f) => existsSync(path.join(dyadMasonPluginDir, f)));

    const demos = {};
    for (const [name, cfg] of Object.entries(WINDOWS_DEMO_APPS)) {
      demos[name] = existsSync(cfg.runner);
    }

    const ok =
      isWin &&
      winuiHostAddonOk &&
      winAppSdkOk &&
      dyadReady &&
      Object.values(demos).every(Boolean);

    return {
      platform: process.platform,
      nodeVersion: process.version,
      ffmpegOk,
      pixelDecoder: ffmpegOk ? 'ffmpeg' : 'pure-node-png',
      winuiHostAddonOk,
      winuiAddonPath,
      winAppSdkOk,
      dyadReady,
      dyadExePath,
      dyadSplitMasonOk,
      demos,
      zeroFocusStealPolicy: 'NS_NO_ACTIVATE=1 + --hidden + DYAD_SELFTEST_OUT + windowsHide=true',
      ok,
    };
  }

  ensureReady() {
    const report = this.doctor();
    if (process.platform !== 'win32') {
      throw new Error(`Windows E2E requires win32 host (current: ${process.platform})`);
    }
    if (!report.winuiHostAddonOk || !report.winAppSdkOk) {
      throw new Error(
        `Windows WinUI 3 host addon missing. Run: node scripts/build-windows-host.mjs`,
      );
    }
    return report;
  }

  async runDemoSuite(suiteName) {
    const cfg = WINDOWS_DEMO_APPS[suiteName];
    if (!cfg) throw new Error(`Unknown Windows demo suite: ${suiteName}`);
    const suiteDir = path.join(this.artifactDir, suiteName);
    mkdirSync(suiteDir, { recursive: true });

    // Strict zero-focus-steal env: NS_NO_ACTIVATE=1, hidden window, deterministic offline data
    const env = {
      ...process.env,
      NS_NO_ACTIVATE: '1',
      NS_ANIMATOR_DURATION_SCALE: '0',
    };
    const res = await runProcessAsync(
      process.execPath,
      [cfg.runner, '--platform=windows', '--smoke', '--hidden', '--offline', `--e2e-out=${suiteDir}`],
      { cwd: REPO_ROOT, env, timeoutMs: 120000 },
    );

    const combinedLog = `${res.stdout}\n${res.stderr}`;
    if (res.timedOut) {
      throw new Error(`${suiteName} timed out after 120s`);
    }
    if (res.status !== 0) {
      throw new Error(
        `${suiteName} exited with code ${res.status} (signal=${res.signal}):\n${combinedLog.slice(-1500)}`,
      );
    }
    assertCleanLogs(combinedLog, suiteName);

    const summaryPath = path.join(suiteDir, 'summary.json');
    const summary = existsSync(summaryPath)
      ? JSON.parse(readFileSync(summaryPath, 'utf8'))
      : extractJsonSummary(res.stdout);
    if (!summary || summary.status !== 'PASS') {
      throw new Error(`${suiteName} did not report status=PASS in summary.json`);
    }

    const checks = [];
    const treeNodes = parseTreeJson(path.join(suiteDir, 'tree.json'));
    const sizedNodes = treeNodes.filter((n) => {
      const w = n.width ?? n.rect?.width ?? 0;
      const h = n.height ?? n.rect?.height ?? 0;
      return w > 0 && h > 0;
    });
    if (treeNodes.length < cfg.minNodes || sizedNodes.length < Math.floor(cfg.minNodes * 0.4)) {
      throw new Error(
        `${suiteName} tree.json layout too small (total=${treeNodes.length}, sized=${sizedNodes.length}, expected>=${cfg.minNodes})`,
      );
    }
    checks.push(`tree.json verified (${treeNodes.length} nodes, ${sizedNodes.length} non-zero rects, backend=${summary.displayBackend})`);

    const shotPaths = [];
    const shotMetrics = {};
    for (const file of cfg.shots) {
      const fullPath = path.join(suiteDir, file);
      if (!existsSync(fullPath)) {
        throw new Error(`${suiteName} missing expected screenshot: ${fullPath}`);
      }
      const stats = assertNonBlankScreenshot(fullPath, {
        minStdDev: 8,
        minNonDarkRatio: 0.01,
        label: `${suiteName}/${file}`,
      });
      shotPaths.push(fullPath);
      shotMetrics[file] = {
        bytes: stats.bytes,
        meanLuma: Number(stats.meanLuma.toFixed(2)),
        stdDev: Number(stats.stdDev.toFixed(2)),
        nonDarkRatio: Number(stats.nonDarkRatio.toFixed(3)),
      };
    }
    checks.push(
      `all ${shotPaths.length} PNGs non-blank (${cfg.shots.map((f) => `${f}:std=${shotMetrics[f].stdDev}`).join(', ')})`,
    );

    const diffs = {};
    for (const [fileA, fileB, minMad, desc] of cfg.diffPairs) {
      const mad = diffScreenshots(path.join(suiteDir, fileA), path.join(suiteDir, fileB));
      if (mad < minMad) {
        throw new Error(`${suiteName} "${desc}" screen did not visually change (MAD=${mad.toFixed(2)} < ${minMad})`);
      }
      diffs[desc] = Number(mad.toFixed(2));
    }
    checks.push(
      `navigation/tab pixel diffs verified (${Object.entries(diffs).map(([k, v]) => `${k}=${v}`).join(', ')})`,
    );

    // Zero blank-frame check across captured transition sequence
    const seqCheck = analyzeTransitionFrames(shotPaths, {
      label: `${suiteName}_sequence`,
      minDiff: 0,
      minFrames: 3,
      artifactRef: suiteDir,
    });
    checks.push(`transition sequence clean (${seqCheck.frameCount} frames, 0 blank frames)`);

    const st = summary.stats || {};
    const metrics = {
      displayBackend: summary.displayBackend || st.displayBackend || 'winui3-xaml',
      layoutEngine: summary.layoutEngine || st.layoutEngine || 'mason',
      nodeCount: st.nodeCount ?? summary.activeNodes ?? treeNodes.length,
      p50FrameMs: st.p50FrameMs ?? null,
      p95FrameMs: st.p95FrameMs ?? null,
      p99FrameMs: st.p99FrameMs ?? null,
      maxFrameMs: st.maxFrameMs ?? null,
      droppedFrames: st.droppedFrames ?? null,
      lastLayoutMs: st.lastLayoutMs ?? null,
      lastRenderMs: st.lastRenderMs ?? null,
      totalFlushes: st.totalFlushes ?? null,
    };
    checks.push(
      `frame telemetry: p50=${metrics.p50FrameMs?.toFixed?.(3) ?? 'n/a'}ms p95=${metrics.p95FrameMs?.toFixed?.(3) ?? 'n/a'}ms max=${metrics.maxFrameMs?.toFixed?.(3) ?? 'n/a'}ms dropped=${metrics.droppedFrames ?? 'n/a'}`,
    );

    return { skipped: false, checks, metrics, shotMetrics, diffs, exitCode: res.status };
  }

  async runDyadSuite() {
    const exePath = resolveDyadWindowsExe(this.dyadRoot);
    if (!exePath || !existsSync(exePath)) {
      throw new Error(`Dyad Desktop Windows exe missing at ${exePath}`);
    }
    const suiteDir = path.join(this.artifactDir, 'dyad');
    mkdirSync(suiteDir, { recursive: true });

    const env = {
      ...process.env,
      DYAD_SELFTEST_OUT: suiteDir,
      NS_NO_ACTIVATE: '1',
    };
    const res = await runProcessAsync(exePath, [], {
      cwd: path.dirname(exePath),
      env,
      timeoutMs: 90000,
    });

    if (res.timedOut) {
      throw new Error('Dyad Desktop Windows self-test timed out after 90s');
    }
    if (res.status !== 0) {
      throw new Error(
        `Dyad Desktop Windows exited with code ${res.status}: ${(res.stderr || res.stdout).slice(-1000)}`,
      );
    }

    const consoleLogPath = path.join(suiteDir, 'console.log');
    if (existsSync(consoleLogPath)) {
      const logText = readFileSync(consoleLogPath, 'utf8');
      assertCleanLogs(logText, 'dyad-windows');
    }

    const reportPath = path.join(suiteDir, 'selftest-report.json');
    if (!existsSync(reportPath)) {
      throw new Error(`Dyad Desktop Windows missing selftest-report.json at ${reportPath}`);
    }
    const report = JSON.parse(readFileSync(reportPath, 'utf8').replace(/^\uFEFF/, ''));
    if (report.masonBackend !== 'modular') {
      throw new Error(`Expected Dyad masonBackend="modular", got "${report.masonBackend}"`);
    }
    const bs = report.batchStats || {};
    if (!bs.initialized || !(bs.batchExecCalls > 0) || !(bs.liveNodes > 100)) {
      throw new Error(`Invalid Dyad batchStats: ${JSON.stringify(bs)}`);
    }
    if (report.searchAfterType !== 'Neon' || report.searchAfterClear !== '') {
      throw new Error(
        `Dyad search test mismatch: typed="${report.searchAfterType}", cleared="${report.searchAfterClear}"`,
      );
    }
    const clippedShots = (report.screenshots || []).filter((s) => (s.metrics?.clippedZeroTextCount ?? 0) > 0);
    if (clippedShots.length > 0) {
      throw new Error(
        `Dyad clipped zero-size text detected in: ${clippedShots.map((s) => s.name).join(', ')}`,
      );
    }

    const checks = [];
    checks.push(
      `selftest-report.json verified (modular MasonKit, ${bs.batchExecCalls} batches, ${bs.batchCommandsExecuted} cmds, ${bs.liveNodes} live nodes, 0 clipped text)`,
    );
    checks.push(
      `search + hover verified (typed="${report.searchAfterType}", cleared="", hoverSweep=${report.hoverSweepRows} rows in ${report.hoverSweepMs}ms)`,
    );

    const requiredShots = [
      '01-collection-artists.png',
      '03-collection-albums.png',
      '04-collection-tracks.png',
      '07-search-filtered.png',
      '09-settings-appearance.png',
      '13-now-playing.png',
      '15-light-theme.png',
      '16-dark-theme.png',
    ];
    const shotPaths = [];
    const shotMetrics = {};
    for (const file of requiredShots) {
      const fullPath = path.join(suiteDir, file);
      if (!existsSync(fullPath)) {
        throw new Error(`Dyad Windows missing screenshot: ${fullPath}`);
      }
      const stats = assertNonBlankScreenshot(fullPath, {
        minStdDev: 10,
        minNonDarkRatio: 0.02,
        label: `dyad/${file}`,
      });
      shotPaths.push(fullPath);
      shotMetrics[file] = {
        bytes: stats.bytes,
        meanLuma: Number(stats.meanLuma.toFixed(2)),
        stdDev: Number(stats.stdDev.toFixed(2)),
        nonDarkRatio: Number(stats.nonDarkRatio.toFixed(3)),
      };
    }
    checks.push(
      `all ${requiredShots.length} key PNGs non-blank (total=${(report.screenshots || []).length}, artists std=${shotMetrics['01-collection-artists.png'].stdDev})`,
    );

    const diffPairs = [
      ['01-collection-artists.png', '04-collection-tracks.png', 4, 'Artists -> Tracks'],
      ['01-collection-artists.png', '09-settings-appearance.png', 5, 'Artists -> Settings'],
      ['01-collection-artists.png', '13-now-playing.png', 5, 'Artists -> Now Playing'],
      ['15-light-theme.png', '16-dark-theme.png', 40, 'Light Theme -> Dark Theme'],
    ];
    const diffs = {};
    for (const [a, b, minMad, desc] of diffPairs) {
      const mad = diffScreenshots(path.join(suiteDir, a), path.join(suiteDir, b));
      if (mad < minMad) {
        throw new Error(`Dyad Windows "${desc}" did not visibly change (MAD=${mad.toFixed(2)} < ${minMad})`);
      }
      diffs[desc] = Number(mad.toFixed(2));
    }
    checks.push(
      `navigation & theme pixel diffs verified (${Object.entries(diffs).map(([k, v]) => `${k}=${v}`).join(', ')})`,
    );

    analyzeTransitionFrames(shotPaths, {
      label: 'dyad_windows_sequence',
      minDiff: 0,
      minFrames: 3,
      artifactRef: suiteDir,
    });
    checks.push(`zero blank frames across ${shotPaths.length} captured screens`);

    const metrics = {
      displayBackend: 'winui3-mason-modular',
      layoutEngine: 'mason-modular',
      batchExecCalls: bs.batchExecCalls,
      batchCommandsExecuted: bs.batchCommandsExecuted,
      liveNodes: bs.liveNodes,
      totalExecMs: bs.totalExecMs ?? null,
      lastExecMs: bs.lastExecMs ?? null,
      maxExecMs: bs.maxExecMs ?? null,
      p95ExecMs: bs.p95ExecMs ?? null,
      rewriteCount: bs.rewriteCount ?? null,
      hoverSweepMs: report.hoverSweepMs ?? null,
      screenshotCount: (report.screenshots || []).length,
    };
    checks.push(
      `Mason batch telemetry: p95ExecMs=${metrics.p95ExecMs}ms maxExecMs=${metrics.maxExecMs}ms totalExecMs=${metrics.totalExecMs}ms`,
    );

    return { skipped: false, checks, metrics, shotMetrics, diffs, exitCode: res.status };
  }
}
