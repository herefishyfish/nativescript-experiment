import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import {
  analyzeTransitionFrames,
  assertNonBlankScreenshot,
  checkFfmpeg,
  diffScreenshots,
  readPngDimensions,
} from './pixel-checks.mjs';
import {
  assertCleanLogs,
  DEFAULT_DYAD_ROOT,
  extractJsonSummary,
  parseTreeJson,
  REPO_ROOT,
  runProcessAsync,
} from './windows-driver.mjs';

export const DEFAULT_WSL_DISTRO = process.env.NS_WSL_DISTRO || 'Ubuntu';

export const LINUX_DEMO_APPS = {
  'markets-solid': {
    dir: path.join(REPO_ROOT, 'apps', 'demo-markets-solid'),
    runner: path.join(REPO_ROOT, 'apps', 'demo-markets-solid', 'run-desktop.mjs'),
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
    minNodes: 100,
    shots: ['01-discover.png', '02-library.png', '03-queue.png', '04-settings.png'],
    diffPairs: [
      ['01-discover.png', '02-library.png', 3, 'Discover -> Library'],
      ['02-library.png', '03-queue.png', 2, 'Library -> Queue'],
      ['03-queue.png', '04-settings.png', 3, 'Queue -> Settings'],
    ],
  },
};

const LINUX_ERROR_PATTERNS = [
  /GLib-CRITICAL/i,
  /Gtk-CRITICAL/i,
  /Gdk-CRITICAL/i,
  /Segmentation fault/i,
  /Aborted \(core dumped\)/i,
  /ERR_MASON_LINUX/i,
];

function assertCleanLinuxLogs(logText, label) {
  assertCleanLogs(logText, label);
  const lines = (logText || '').split(/\r?\n/);
  const hits = [];
  for (const line of lines) {
    if (!line.trim()) continue;
    if (LINUX_ERROR_PATTERNS.some((re) => re.test(line))) {
      hits.push(line.trim());
    }
  }
  if (hits.length > 0) {
    throw new Error(`Linux GTK/Mason errors detected in ${label} logs:\n${hits.slice(0, 6).join('\n')}`);
  }
}

export function probeWslEnvironment(distro = DEFAULT_WSL_DISTRO) {
  if (process.platform === 'linux') {
    const wslgOk = existsSync('/mnt/wslg') || Boolean(process.env.WAYLAND_DISPLAY || process.env.DISPLAY);
    return {
      mode: 'native-linux',
      wslAvailable: true,
      distro: 'native',
      wslgOk,
      nodeVersion: process.version,
      waylandDisplay: process.env.WAYLAND_DISPLAY || (existsSync('/mnt/wslg') ? 'wayland-0' : ''),
      x11Display: process.env.DISPLAY || (existsSync('/mnt/wslg') ? ':0' : ''),
    };
  }
  const probeCmd =
    'if [ -d "$HOME/.nvm/versions/node" ]; then NVM_BIN=$(ls -d "$HOME"/.nvm/versions/node/v*/bin 2>/dev/null | sort -V | tail -n 1 || true); if [ -n "$NVM_BIN" ]; then export PATH="$NVM_BIN:$PATH"; fi; fi; ' +
    'echo "NODE=$(node -v 2>/dev/null || echo missing)"; ' +
    'echo "WSLG=$([ -d /mnt/wslg ] && echo 1 || echo 0)"; ' +
    'echo "GTK4=$(pkg-config --modversion gtk4 2>/dev/null || echo missing)"; ' +
    'echo "WAYLAND=${WAYLAND_DISPLAY:-wayland-0}"; ' +
    'echo "DISPLAY=${DISPLAY:-:0}"';
  const res = spawnSync('wsl', ['-d', distro, '--', 'bash', '-lc', probeCmd], {
    encoding: 'utf8',
    timeout: 15000,
    windowsHide: true,
  });
  if (res.error || res.status !== 0) {
    return {
      mode: 'wsl2',
      wslAvailable: false,
      distro,
      wslgOk: false,
      nodeVersion: 'missing',
      gtk4Version: 'missing',
      error: res.error?.message || res.stderr?.trim() || `wsl exit ${res.status}`,
    };
  }
  const kv = {};
  for (const line of (res.stdout || '').split(/\r?\n/)) {
    const idx = line.indexOf('=');
    if (idx > 0) kv[line.slice(0, idx).trim()] = line.slice(idx + 1).trim();
  }
  return {
    mode: 'wsl2',
    wslAvailable: true,
    distro,
    wslgOk: kv.WSLG === '1',
    nodeVersion: kv.NODE || 'missing',
    gtk4Version: kv.GTK4 || 'missing',
    waylandDisplay: kv.WAYLAND || 'wayland-0',
    x11Display: kv.DISPLAY || ':0',
  };
}

export class LinuxE2EDriver {
  constructor({ artifactDir, dyadRoot = DEFAULT_DYAD_ROOT, wslDistro = DEFAULT_WSL_DISTRO }) {
    this.artifactDir = artifactDir;
    this.dyadRoot = dyadRoot;
    this.wslDistro = wslDistro;
    mkdirSync(artifactDir, { recursive: true });
  }

  doctor() {
    const wsl = probeWslEnvironment(this.wslDistro);
    const ffmpegOk = checkFfmpeg();

    const linuxHostAddonPath = path.join(REPO_ROOT, 'packages', 'hosts', 'linux', 'build', 'ns_linux_host.node');
    const masonBatchAddonPath = path.join(REPO_ROOT, 'packages', 'hosts', 'linux', 'build', 'ns_mason_linux_batch.node');
    const masonLibPath = path.join(
      REPO_ROOT,
      'packages',
      'layout',
      'mason',
      'linux',
      'platforms',
      'linux',
      'lib',
      'x64',
      'libmasonkit.so',
    );
    const fontManagerLibPath = path.join(
      REPO_ROOT,
      'packages',
      'layout',
      'mason',
      'linux',
      'platforms',
      'linux',
      'lib',
      'x64',
      'libfontmanager.so',
    );
    const dyadLinuxRunnerPath = path.join(this.dyadRoot, 'scripts', 'run-dyad-linux.mjs');

    const linuxHostAddonOk = existsSync(linuxHostAddonPath);
    const masonBatchAddonOk = existsSync(masonBatchAddonPath);
    const masonLibOk = existsSync(masonLibPath) && existsSync(fontManagerLibPath);
    const dyadReady = existsSync(dyadLinuxRunnerPath);

    const demos = {};
    for (const [name, cfg] of Object.entries(LINUX_DEMO_APPS)) {
      demos[name] = existsSync(cfg.runner);
    }

    const ok =
      wsl.wslAvailable &&
      wsl.wslgOk &&
      wsl.nodeVersion !== 'missing' &&
      linuxHostAddonOk &&
      masonBatchAddonOk &&
      masonLibOk &&
      dyadReady &&
      Object.values(demos).every(Boolean);

    return {
      hostPlatform: process.platform,
      targetPlatform: 'linux',
      ...wsl,
      ffmpegOk,
      pixelDecoder: ffmpegOk ? 'ffmpeg' : 'pure-node-png',
      linuxHostAddonOk,
      masonBatchAddonOk,
      masonLibOk,
      dyadReady,
      dyadLinuxRunnerPath,
      demos,
      ok,
    };
  }

  ensureReady() {
    const report = this.doctor();
    if (!report.wslAvailable || !report.wslgOk) {
      throw new Error(`WSL2/WSLg Linux environment is not available: ${JSON.stringify(report)}`);
    }
    if (!report.linuxHostAddonOk || !report.masonBatchAddonOk) {
      throw new Error('Linux GTK4 native host addon missing. Run: node scripts/build-linux-host.mjs');
    }
    if (!report.masonLibOk) {
      throw new Error('Linux modular libmasonkit.so / libfontmanager.so missing.');
    }
    return report;
  }

  async runDemoSuite(suiteName) {
    const cfg = LINUX_DEMO_APPS[suiteName];
    if (!cfg) throw new Error(`Unknown Linux demo suite: ${suiteName}`);
    const suiteDir = path.join(this.artifactDir, suiteName);
    mkdirSync(suiteDir, { recursive: true });

    const env = {
      ...process.env,
      NS_WSL_DISTRO: this.wslDistro,
      NS_NO_ACTIVATE: '1',
      NS_ANIMATOR_DURATION_SCALE: '0',
    };
    const res = await runProcessAsync(
      process.execPath,
      [cfg.runner, '--platform=linux', '--smoke', '--hidden', '--offline', `--e2e-out=${suiteDir}`],
      { cwd: REPO_ROOT, env, timeoutMs: 120000 },
    );

    const combinedLog = `${res.stdout}\n${res.stderr}`;
    if (res.timedOut) {
      throw new Error(`${suiteName} (Linux) timed out after 120s`);
    }
    if (res.status !== 0) {
      throw new Error(
        `${suiteName} (Linux) exited with code ${res.status} (signal=${res.signal}):\n${combinedLog.slice(-1500)}`,
      );
    }
    assertCleanLinuxLogs(combinedLog, `${suiteName}-linux`);

    const summaryPath = path.join(suiteDir, 'summary.json');
    const summary = existsSync(summaryPath)
      ? JSON.parse(readFileSync(summaryPath, 'utf8'))
      : extractJsonSummary(res.stdout);
    if (!summary || summary.status !== 'PASS') {
      throw new Error(`${suiteName} (Linux) did not report status=PASS in summary.json`);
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
        `${suiteName} (Linux) tree.json layout too small (total=${treeNodes.length}, sized=${sizedNodes.length}, expected>=${cfg.minNodes})`,
      );
    }
    checks.push(
      `tree.json verified (${treeNodes.length} nodes, ${sizedNodes.length} non-zero rects, backend=${summary.displayBackend})`,
    );

    const expectedW = summary.viewport?.width > 0 ? Math.round(summary.viewport.width) : 0;
    const expectedH = summary.viewport?.height > 0 ? Math.round(summary.viewport.height) : 0;

    const shotPaths = [];
    const shotMetrics = {};
    for (const file of cfg.shots) {
      const fullPath = path.join(suiteDir, file);
      if (!existsSync(fullPath)) {
        throw new Error(`${suiteName} (Linux) missing expected screenshot: ${fullPath}`);
      }
      const dims = readPngDimensions(fullPath);
      if (expectedW > 0 && expectedH > 0 && (dims.width !== expectedW || dims.height !== expectedH)) {
        throw new Error(
          `${suiteName} (Linux) ${file} dimensions ${dims.width}x${dims.height} != requested viewport ${expectedW}x${expectedH}`,
        );
      }
      const stats = assertNonBlankScreenshot(fullPath, {
        minStdDev: 7,
        minNonDarkRatio: 0.01,
        label: `linux/${suiteName}/${file}`,
      });
      shotPaths.push(fullPath);
      shotMetrics[file] = {
        width: dims.width,
        height: dims.height,
        bytes: stats.bytes,
        meanLuma: Number(stats.meanLuma.toFixed(2)),
        stdDev: Number(stats.stdDev.toFixed(2)),
        nonDarkRatio: Number(stats.nonDarkRatio.toFixed(3)),
      };
    }
    checks.push(
      `all ${shotPaths.length} PNGs exact ${expectedW}x${expectedH} & non-blank (${cfg.shots.map((f) => `${f}:std=${shotMetrics[f].stdDev}`).join(', ')})`,
    );

    const diffs = {};
    for (const [fileA, fileB, minMad, desc] of cfg.diffPairs) {
      const mad = diffScreenshots(path.join(suiteDir, fileA), path.join(suiteDir, fileB));
      if (mad < minMad) {
        throw new Error(
          `${suiteName} (Linux) "${desc}" screen did not visually change (MAD=${mad.toFixed(2)} < ${minMad})`,
        );
      }
      diffs[desc] = Number(mad.toFixed(2));
    }
    checks.push(
      `navigation/tab pixel diffs verified (${Object.entries(diffs).map(([k, v]) => `${k}=${v}`).join(', ')})`,
    );

    const seqCheck = analyzeTransitionFrames(shotPaths, {
      label: `linux_${suiteName}_sequence`,
      minDiff: 0,
      minFrames: 3,
      artifactRef: suiteDir,
    });
    checks.push(`transition sequence clean (${seqCheck.frameCount} frames, 0 blank frames)`);

    const st = summary.stats || {};
    const metrics = {
      displayBackend: summary.displayBackend || st.displayBackend || 'wayland',
      layoutEngine: summary.layoutEngine || st.layoutEngine || 'mason',
      nodeCount: st.nodeCount ?? summary.activeNodes ?? treeNodes.length,
      p50FrameMs: st.p50FrameMs ?? null,
      p95FrameMs: st.p95FrameMs ?? null,
      p99FrameMs: st.p99FrameMs ?? null,
      maxFrameMs: st.maxFrameMs ?? null,
      droppedFrames: st.droppedFrames ?? null,
      lastLayoutMs: st.lastLayoutMs ?? null,
      lastRenderMs: st.lastRenderMs ?? null,
      cssRebuildCount: st.cssRebuildCount ?? null,
      cssRebuildMs: st.cssRebuildMs ?? null,
      totalFlushes: st.totalFlushes ?? null,
    };
    checks.push(
      `frame telemetry: p50=${metrics.p50FrameMs?.toFixed?.(3) ?? 'n/a'}ms p95=${metrics.p95FrameMs?.toFixed?.(3) ?? 'n/a'}ms max=${metrics.maxFrameMs?.toFixed?.(3) ?? 'n/a'}ms dropped=${metrics.droppedFrames ?? 'n/a'} cssRebuilds=${metrics.cssRebuildCount ?? 'n/a'}`,
    );

    return { skipped: false, checks, metrics, shotMetrics, diffs, exitCode: res.status };
  }

  async runDyadSuite() {
    const runnerPath = path.join(this.dyadRoot, 'scripts', 'run-dyad-linux.mjs');
    if (!existsSync(runnerPath)) {
      throw new Error(`Dyad Desktop Linux runner missing at ${runnerPath}`);
    }
    const suiteDir = path.join(this.artifactDir, 'dyad');
    mkdirSync(suiteDir, { recursive: true });

    const env = {
      ...process.env,
      NS_WSL_DISTRO: this.wslDistro,
      NS_NEXT_ROOT: REPO_ROOT,
      NS_NO_ACTIVATE: '1',
    };
    const res = await runProcessAsync(
      process.execPath,
      [runnerPath, '--hidden', `--selftest-out=${suiteDir}`],
      { cwd: this.dyadRoot, env, timeoutMs: 120000 },
    );

    const combinedLog = `${res.stdout}\n${res.stderr}`;
    if (res.timedOut) {
      throw new Error('Dyad Desktop Linux self-test timed out after 120s');
    }
    if (res.status !== 0) {
      throw new Error(
        `Dyad Desktop Linux exited with code ${res.status}: ${combinedLog.slice(-1500)}`,
      );
    }

    const consoleLogPath = path.join(suiteDir, 'console.log');
    if (existsSync(consoleLogPath)) {
      assertCleanLinuxLogs(readFileSync(consoleLogPath, 'utf8'), 'dyad-linux-console');
    }
    assertCleanLinuxLogs(combinedLog, 'dyad-linux-process');

    const reportPath = path.join(suiteDir, 'selftest-report.json');
    if (!existsSync(reportPath)) {
      throw new Error(`Dyad Desktop Linux missing selftest-report.json at ${reportPath}`);
    }
    const report = JSON.parse(readFileSync(reportPath, 'utf8'));
    if (report.masonBackend !== 'modular') {
      throw new Error(`Expected Dyad Linux masonBackend="modular", got "${report.masonBackend}"`);
    }
    const bs = report.batchStats || {};
    if (!bs.initialized || !(bs.batchExecCalls > 0) || !(bs.liveNodes > 100)) {
      throw new Error(`Invalid Dyad Linux batchStats: ${JSON.stringify(bs)}`);
    }
    if (report.searchAfterType !== 'Neon' || report.searchAfterClear !== '') {
      throw new Error(
        `Dyad Linux search test mismatch: typed="${report.searchAfterType}", cleared="${report.searchAfterClear}"`,
      );
    }

    const checks = [];
    checks.push(
      `selftest-report.json verified (modular libmasonkit.so, ${bs.batchExecCalls} batches, ${bs.batchCommandsExecuted} cmds, ${bs.liveNodes} live nodes)`,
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
        throw new Error(`Dyad Linux missing screenshot: ${fullPath}`);
      }
      const stats = assertNonBlankScreenshot(fullPath, {
        minStdDev: 8,
        minNonDarkRatio: 0.01,
        label: `linux/dyad/${file}`,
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
      `all ${requiredShots.length} key GTK4 PNGs non-blank (total=${(report.screenshots || []).length}, artists std=${shotMetrics['01-collection-artists.png'].stdDev})`,
    );

    const diffPairs = [
      ['01-collection-artists.png', '04-collection-tracks.png', 2, 'Artists -> Tracks'],
      ['01-collection-artists.png', '09-settings-appearance.png', 3, 'Artists -> Settings'],
      ['01-collection-artists.png', '13-now-playing.png', 3, 'Artists -> Now Playing'],
      ['15-light-theme.png', '16-dark-theme.png', 15, 'Light Theme -> Dark Theme'],
    ];
    const diffs = {};
    for (const [a, b, minMad, desc] of diffPairs) {
      const mad = diffScreenshots(path.join(suiteDir, a), path.join(suiteDir, b));
      if (mad < minMad) {
        throw new Error(`Dyad Linux "${desc}" did not visibly change (MAD=${mad.toFixed(2)} < ${minMad})`);
      }
      diffs[desc] = Number(mad.toFixed(2));
    }
    checks.push(
      `navigation & theme pixel diffs verified (${Object.entries(diffs).map(([k, v]) => `${k}=${v}`).join(', ')})`,
    );

    analyzeTransitionFrames(shotPaths, {
      label: 'dyad_linux_sequence',
      minDiff: 0,
      minFrames: 3,
      artifactRef: suiteDir,
    });
    checks.push(`zero blank frames across ${shotPaths.length} captured GTK4 screens`);

    const metrics = {
      displayBackend: 'gtk4-mason-modular',
      layoutEngine: 'mason-modular',
      library: bs.library || 'libmasonkit.so',
      batchExecCalls: bs.batchExecCalls,
      batchCommandsExecuted: bs.batchCommandsExecuted,
      liveNodes: bs.liveNodes,
      totalExecMs: bs.totalExecMs ?? null,
      lastExecMs: bs.lastExecMs ?? null,
      maxExecMs: bs.maxExecMs ?? null,
      p95ExecMs: bs.p95ExecMs ?? null,
      hoverSweepMs: report.hoverSweepMs ?? null,
      screenshotCount: (report.screenshots || []).length,
    };
    checks.push(
      `Mason batch telemetry: p95ExecMs=${metrics.p95ExecMs}ms maxExecMs=${metrics.maxExecMs}ms totalExecMs=${metrics.totalExecMs}ms`,
    );

    return { skipped: false, checks, metrics, shotMetrics, diffs, exitCode: res.status };
  }
}
