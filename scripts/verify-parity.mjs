import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

const ANSI_PATTERN = /\x1B\[[0-?]*[ -/]*[@-~]/g;

export function stripAnsi(text) {
  return text.replace(ANSI_PATTERN, '');
}

function runYarnNx(nxArgs) {
  const isWin = process.platform === 'win32';
  const command = isWin ? (process.env['ComSpec'] ?? 'cmd.exe') : 'yarn';
  const args = isWin
    ? ['/d', '/s', '/c', 'yarn', 'nx', ...nxArgs]
    : ['nx', ...nxArgs];

  const result = spawnSync(command, args, {
    cwd: process.cwd(),
    encoding: 'utf8',
    shell: false,
  });

  if (result.stdout) {
    process.stdout.write(result.stdout);
  }
  if (result.stderr) {
    process.stderr.write(result.stderr);
  }
  if (result.error) {
    throw result.error;
  }

  return {
    status: result.status ?? 1,
    output: stripAnsi(`${result.stdout ?? ''}\n${result.stderr ?? ''}`),
  };
}

export function parseProjectBlocks(cleanOutput) {
  const blocks = [];
  const headerRegex = /^> nx run ([^\s:]+):([^\s]+)(.*)$/gm;
  const matches = [...cleanOutput.matchAll(headerRegex)];

  for (let i = 0; i < matches.length; i += 1) {
    const match = matches[i];
    const start = (match.index ?? 0) + match[0].length;
    const end =
      i + 1 < matches.length
        ? (matches[i + 1].index ?? cleanOutput.length)
        : cleanOutput.length;
    blocks.push({
      project: match[1],
      target: match[2],
      body: cleanOutput.slice(start, end),
    });
  }
  return blocks;
}

/**
 * Parses per-file Vitest summary lines such as:
 *   ✓ tests/events.wpt.spec.ts (5 tests) 4ms
 *   × tests/foo.spec.ts (3 tests | 1 failed) 10ms
 */
export function parseVitestFileCounts(body) {
  const files = {};
  const fileLineRegex =
    /^\s*([✓√×✗❯])\s+(\S+\.(?:spec|test)\.(?:ts|tsx|mts|js|jsx|mjs))\s+\((\d+)\s+tests?(?:\s*\|\s*(\d+)\s+failed)?\)/gm;

  for (const match of body.matchAll(fileLineRegex)) {
    const marker = match[1];
    const filePath = match[2].replace(/\\/g, '/');
    const total = Number(match[3] ?? 0);
    const explicitFailed = match[4] !== undefined ? Number(match[4]) : null;
    const isPassingMarker = marker === '✓' || marker === '√';
    const failed =
      explicitFailed !== null
        ? explicitFailed
        : isPassingMarker
          ? 0
          : total;
    const passed = Math.max(0, total - failed);
    files[filePath] = { passed, failed, total };
  }

  return files;
}

export function parseVitestBlock(body) {
  const filesMatch = body.match(
    /Test Files\s+(?:(\d+)\s+failed\s+\|\s+)?(?:(\d+)\s+passed\s+)?\((\d+)\)/,
  );
  const testsMatch = body.match(
    /Tests\s+(?:(\d+)\s+failed\s+\|\s+)?(?:(\d+)\s+passed\s+)?\((\d+)\)/,
  );
  if (!filesMatch || !testsMatch) {
    return null;
  }

  return {
    failedSuites: Number(filesMatch[1] ?? 0),
    passedSuites: Number(filesMatch[2] ?? 0),
    totalSuites: Number(filesMatch[3] ?? 0),
    failedTests: Number(testsMatch[1] ?? 0),
    passedTests: Number(testsMatch[2] ?? 0),
    totalTests: Number(testsMatch[3] ?? 0),
    files: parseVitestFileCounts(body),
  };
}

export function parseNativeKernelBlock(body) {
  const ctestMatch = body.match(
    /(\d+)% tests passed,\s+(\d+) tests failed out of (\d+)/,
  );
  const summaryMatches = [
    ...body.matchAll(/NS_TEST_SUMMARY passed=(\d+) failed=(\d+)/g),
  ];

  if (!ctestMatch && summaryMatches.length === 0) {
    return null;
  }

  let passedTests = 0;
  let failedTests = 0;
  for (const m of summaryMatches) {
    passedTests += Number(m[1]);
    failedTests += Number(m[2]);
  }

  const totalSuites = ctestMatch ? Number(ctestMatch[3]) : summaryMatches.length;
  const failedSuites = ctestMatch
    ? Number(ctestMatch[2])
    : failedTests > 0
      ? 1
      : 0;
  const passedSuites = Math.max(0, totalSuites - failedSuites);

  return {
    totalSuites,
    passedSuites,
    failedSuites,
    totalTests: passedTests + failedTests,
    passedTests,
    failedTests,
  };
}

/**
 * Parses Node N-API addon test output (`kernel-napi-native:test` or `kernel-napi:test`):
 * supports `NS_NAPI_TEST_SUMMARY passed=X failed=Y`, `NS_TEST_SUMMARY passed=X failed=Y`,
 * or fallback `[PASS]` / `[FAIL]` line counting.
 */
export function parseNativeNapiBlock(body) {
  const summaryMatches = [
    ...body.matchAll(/NS_(?:NAPI_)?TEST_SUMMARY passed=(\d+) failed=(\d+)/g),
  ];

  let passedTests = 0;
  let failedTests = 0;

  if (summaryMatches.length > 0) {
    for (const m of summaryMatches) {
      passedTests += Number(m[1]);
      failedTests += Number(m[2]);
    }
  } else {
    const passLines = [...body.matchAll(/^\[PASS\]\s+.+$/gm)];
    const failLines = [...body.matchAll(/^\[FAIL\]\s+.+$/gm)];
    if (passLines.length === 0 && failLines.length === 0) {
      return null;
    }
    passedTests = passLines.length;
    failedTests = failLines.length;
  }

  const totalTests = passedTests + failedTests;
  const totalSuites = 1;
  const failedSuites = failedTests > 0 ? 1 : 0;
  const passedSuites = totalTests > 0 && failedTests === 0 ? 1 : 0;

  return {
    totalSuites,
    passedSuites,
    failedSuites,
    totalTests,
    passedTests,
    failedTests,
  };
}

function isProjectPassing(stats) {
  return Boolean(stats && stats.passedTests > 0 && stats.failedTests === 0);
}

function findMatchingFileStats(projectStats, patterns) {
  if (!projectStats || !projectStats.files) {
    return null;
  }
  let passed = 0;
  let failed = 0;
  let total = 0;
  let matched = false;

  for (const [fileName, counts] of Object.entries(projectStats.files)) {
    const lower = fileName.toLowerCase();
    if (patterns.some((pat) => lower.includes(pat.toLowerCase()))) {
      matched = true;
      passed += counts.passed;
      failed += counts.failed;
      total += counts.total;
    }
  }

  return matched ? { passed, failed, total } : null;
}

function isFileOrProjectPassing(projects, projectName, filePatterns) {
  const stats = projects[projectName];
  if (!isProjectPassing(stats)) {
    return false;
  }
  if (!filePatterns || filePatterns.length === 0) {
    return true;
  }
  const fileMatch = findMatchingFileStats(stats, filePatterns);
  if (fileMatch) {
    return fileMatch.passed > 0 && fileMatch.failed === 0;
  }
  return false;
}

export function summarizeBlocks(blocks) {
  const vitestSummary = {
    totalSuites: 0,
    passedSuites: 0,
    failedSuites: 0,
    totalTests: 0,
    passedTests: 0,
    failedTests: 0,
    projects: {},
  };

  const nativeSummary = {
    totalSuites: 0,
    passedSuites: 0,
    failedSuites: 0,
    totalTests: 0,
    passedTests: 0,
    failedTests: 0,
  };

  const nativeNapiSummary = {
    totalSuites: 0,
    passedSuites: 0,
    failedSuites: 0,
    totalTests: 0,
    passedTests: 0,
    failedTests: 0,
  };

  for (const block of blocks) {
    if (block.target !== 'test') {
      continue;
    }

    if (block.project === 'kernel-native') {
      const nativeParsed = parseNativeKernelBlock(block.body);
      if (nativeParsed) {
        nativeSummary.totalSuites += nativeParsed.totalSuites;
        nativeSummary.passedSuites += nativeParsed.passedSuites;
        nativeSummary.failedSuites += nativeParsed.failedSuites;
        nativeSummary.totalTests += nativeParsed.totalTests;
        nativeSummary.passedTests += nativeParsed.passedTests;
        nativeSummary.failedTests += nativeParsed.failedTests;
      }
      continue;
    }

    if (
      block.project === 'kernel-napi-native' ||
      block.project === 'kernel-napi'
    ) {
      const napiParsed = parseNativeNapiBlock(block.body);
      if (napiParsed) {
        nativeNapiSummary.totalSuites += napiParsed.totalSuites;
        nativeNapiSummary.passedSuites += napiParsed.passedSuites;
        nativeNapiSummary.failedSuites += napiParsed.failedSuites;
        nativeNapiSummary.totalTests += napiParsed.totalTests;
        nativeNapiSummary.passedTests += napiParsed.passedTests;
        nativeNapiSummary.failedTests += napiParsed.failedTests;
      }
      continue;
    }

    const vitestParsed = parseVitestBlock(block.body);
    if (vitestParsed) {
      vitestSummary.totalSuites += vitestParsed.totalSuites;
      vitestSummary.passedSuites += vitestParsed.passedSuites;
      vitestSummary.failedSuites += vitestParsed.failedSuites;
      vitestSummary.totalTests += vitestParsed.totalTests;
      vitestSummary.passedTests += vitestParsed.passedTests;
      vitestSummary.failedTests += vitestParsed.failedTests;
      vitestSummary.projects[block.project] = vitestParsed;
    }
  }

  return { vitestSummary, nativeSummary, nativeNapiSummary };
}

/**
 * Updates a parsed `.ai/PARITY_MATRIX.json` object strictly from verified
 * passing test results, preserving `androidRuntimeVerified` and never
 * fabricating counts.
 */
export function applyVerificationResultsToMatrix(
  matrix,
  {
    isAffected,
    nxCommand,
    exitStatus,
    vitestSummary,
    nativeSummary,
    nativeNapiSummary,
    verifiedAt = new Date().toISOString(),
  },
) {
  const projects = vitestSummary.projects;
  const overallPassed =
    exitStatus === 0 &&
    vitestSummary.failedTests === 0 &&
    nativeSummary.failedTests === 0 &&
    nativeNapiSummary.failedTests === 0;

  // Preserve any existing androidRuntimeVerified marker if recorded
  const existingAndroidRuntimeVerified = matrix.androidRuntimeVerified;

  matrix.lastVerifiedAt = verifiedAt;
  matrix.lastVerificationRun = {
    mode: isAffected ? 'affected' : 'full',
    passed: overallPassed,
    nxCommand,
    vitest: vitestSummary,
    nativeKernel: nativeSummary,
    nativeNapi: nativeNapiSummary,
  };

  if (existingAndroidRuntimeVerified !== undefined) {
    matrix.androidRuntimeVerified = existingAndroidRuntimeVerified;
  }

  const aotPassed = isProjectPassing(projects['@ns-experiment/aot']);
  const routerHybridPassed = isProjectPassing(
    projects['@ns-experiment/router-hybrid'],
  );
  const cKernelPassed =
    nativeSummary.passedTests > 0 && nativeSummary.failedTests === 0;
  const napiAddonPresent = nativeNapiSummary.totalTests > 0;
  const napiAddonPassed =
    nativeNapiSummary.passedTests > 0 && nativeNapiSummary.failedTests === 0;
  const kernelTsPassed = isProjectPassing(projects['@ns-experiment/kernel']);
  const masonPassed = isProjectPassing(projects['@ns-experiment/layout-mason']);
  const vitePluginPassed = isProjectPassing(projects['@ns-experiment/vite-plugin']);
  const harnessPassed = isProjectPassing(projects['@ns-experiment/test-harness']);
  const compatPassed = isProjectPassing(projects['@ns-experiment/compat']);

  // 1. Architecture matrix entries
  if (matrix.architecture) {
    if (matrix.architecture.c_kernel && cKernelPassed) {
      matrix.architecture.c_kernel.status = aotPassed
        ? 'passing_aot'
        : 'passing_napi';
    }
    if (
      matrix.architecture.kernel_ts_napi &&
      kernelTsPassed &&
      (!napiAddonPresent || napiAddonPassed)
    ) {
      matrix.architecture.kernel_ts_napi.status = aotPassed
        ? 'passing_aot'
        : 'passing_napi';
    }
    if (matrix.architecture.layout_mason && masonPassed) {
      matrix.architecture.layout_mason.status = aotPassed
        ? 'passing_aot'
        : 'passing_napi';
    }
    if (matrix.architecture.vite_plugin && vitePluginPassed) {
      matrix.architecture.vite_plugin.status = aotPassed
        ? 'passing_aot'
        : 'passing_napi';
    }
    if (matrix.architecture.test_harness && harnessPassed) {
      matrix.architecture.test_harness.status = 'passing_napi';
    }
    if (matrix.architecture.compat_view && compatPassed) {
      matrix.architecture.compat_view.status = 'passing_napi';
    }
    if (matrix.architecture.aot_lowering && aotPassed) {
      matrix.architecture.aot_lowering.status = 'passing_aot';
    }
    if (matrix.architecture.hybrid_ota_router && routerHybridPassed) {
      matrix.architecture.hybrid_ota_router.status = 'passing_aot';
    }
  }

  // 2. Legacy Core module parity entries
  if (Array.isArray(matrix.legacyCoreModules)) {
    const corePassed = isProjectPassing(projects['@ns-experiment/core']);
    const automatedPassed = isProjectPassing(
      projects['@ns-experiment/automated-tests'],
    );
    const widgetTextPassed = isProjectPassing(projects['@ns-experiment/widget-text']);
    const widgetImagePassed = isProjectPassing(
      projects['@ns-experiment/widget-image'],
    );
    const widgetViewPassed = isProjectPassing(projects['@ns-experiment/widget-view']);

    const moduleEvaluators = {
      'tk-unit-smoke': () =>
        isFileOrProjectPassing(projects, '@ns-experiment/automated-tests', [
          'legacy-smoke',
        ]) || automatedPassed
          ? 'passing_napi'
          : null,
      application: () =>
        corePassed ||
        isFileOrProjectPassing(projects, '@ns-experiment/automated-tests', [
          'application',
        ])
          ? 'passing_napi'
          : null,
      utils: () =>
        corePassed ||
        isFileOrProjectPassing(projects, '@ns-experiment/automated-tests', ['utils'])
          ? 'passing_napi'
          : null,
      platform: () =>
        corePassed ||
        isFileOrProjectPassing(projects, '@ns-experiment/automated-tests', [
          'platform',
        ])
          ? 'passing_napi'
          : null,
      trace: () =>
        corePassed ||
        isFileOrProjectPassing(projects, '@ns-experiment/automated-tests', ['trace'])
          ? 'passing_napi'
          : null,
      color: () =>
        corePassed ||
        isFileOrProjectPassing(projects, '@ns-experiment/automated-tests', ['color'])
          ? 'passing_napi'
          : null,
      'file-system': () =>
        isFileOrProjectPassing(projects, '@ns-experiment/core', [
          'fs-connectivity',
          'file-system',
        ]) ||
        isFileOrProjectPassing(projects, '@ns-experiment/automated-tests', [
          'file-system',
        ])
          ? 'passing_napi'
          : null,
      connectivity: () =>
        isFileOrProjectPassing(projects, '@ns-experiment/core', [
          'fs-connectivity',
          'connectivity',
        ]) ||
        isFileOrProjectPassing(projects, '@ns-experiment/automated-tests', [
          'connectivity',
        ])
          ? 'passing_napi'
          : null,
      'data/observable': () =>
        isFileOrProjectPassing(projects, '@ns-experiment/compat', ['observable']) ||
        isFileOrProjectPassing(projects, '@ns-experiment/automated-tests', [
          'observable',
        ])
          ? 'passing_napi'
          : null,
      'data/observable-array': () =>
        isFileOrProjectPassing(projects, '@ns-experiment/compat', ['observable']) ||
        isFileOrProjectPassing(projects, '@ns-experiment/automated-tests', [
          'observable-array',
          'observable',
        ])
          ? 'passing_napi'
          : null,
      'ui/core/view': () =>
        isFileOrProjectPassing(projects, '@ns-experiment/compat', [
          'view-lifecycle',
          'tk-unit-lifecycle',
        ]) ||
        isFileOrProjectPassing(projects, '@ns-experiment/automated-tests', [
          'view-lifecycle',
          'view',
        ])
          ? 'passing_napi'
          : null,
      'ui/label': () =>
        widgetTextPassed ||
        isFileOrProjectPassing(projects, '@ns-experiment/automated-tests', [
          'label-image',
          'label',
        ])
          ? aotPassed && widgetTextPassed
            ? 'passing_aot'
            : 'passing_napi'
          : null,
      'ui/image': () =>
        widgetImagePassed ||
        isFileOrProjectPassing(projects, '@ns-experiment/automated-tests', [
          'label-image',
          'image',
        ])
          ? aotPassed && widgetImagePassed
            ? 'passing_aot'
            : 'passing_napi'
          : null,
      'ui/layouts': () =>
        masonPassed ||
        isFileOrProjectPassing(projects, '@ns-experiment/automated-tests', [
          'label-image',
          'layout',
        ])
          ? aotPassed && masonPassed && widgetViewPassed
            ? 'passing_aot'
            : 'passing_napi'
          : null,
      'ui/scroll-view': () =>
        isProjectPassing(projects['@ns-experiment/widget-scroll'])
          ? 'passing_napi'
          : null,
      'ui/text-field': () =>
        isProjectPassing(projects['@ns-experiment/widget-input'])
          ? 'passing_napi'
          : null,
      'ui/list-view': () =>
        isProjectPassing(projects['@ns-experiment/widget-list'])
          ? 'passing_napi'
          : null,
      'ui/frame': () =>
        isProjectPassing(projects['@ns-experiment/widget-navigation'])
          ? 'passing_napi'
          : null,
      'ui/gestures': () =>
        isProjectPassing(projects['@ns-experiment/widget-gestures'])
          ? 'passing_napi'
          : null,
      'ui/animation': () =>
        isProjectPassing(projects['@ns-experiment/widget-animations'])
          ? 'passing_napi'
          : null,
      'ui/styling': () =>
        isProjectPassing(projects['@ns-experiment/styles']) ? 'passing_napi' : null,
      'ui/builder': () =>
        isFileOrProjectPassing(projects, '@ns-experiment/compat', [
          'view-lifecycle',
          'tk-unit-lifecycle',
        ]) ||
        isFileOrProjectPassing(projects, '@ns-experiment/automated-tests', [
          'builder',
          'register-element',
        ])
          ? 'passing_napi'
          : null,
    };

    for (const entry of matrix.legacyCoreModules) {
      const evaluate = moduleEvaluators[entry.module];
      if (!evaluate) continue;
      const nextStatus = evaluate();
      if (nextStatus) {
        entry.status = nextStatus;
      }
    }
  }

  // 3. WinterTC ECMA-429 WPT parity entries
  if (Array.isArray(matrix.winterTC)) {
    const winterMatchers = [
      {
        api: 'EventTarget',
        project: '@ns-experiment/web-core',
        filePatterns: ['events.wpt'],
      },
      {
        api: 'Event / CustomEvent',
        project: '@ns-experiment/web-core',
        filePatterns: ['events.wpt'],
      },
      {
        api: 'AbortController / AbortSignal',
        project: '@ns-experiment/web-core',
        filePatterns: ['abort.wpt'],
      },
      {
        api: 'URL / URLSearchParams',
        project: '@ns-experiment/web-core',
        filePatterns: ['url.wpt'],
      },
      {
        api: 'TextEncoder / TextDecoder',
        project: '@ns-experiment/web-core',
        filePatterns: ['encoding.wpt'],
      },
      {
        api: 'queueMicrotask',
        project: '@ns-experiment/web-core',
        filePatterns: ['timers.wpt'],
      },
      {
        api: 'Timers (setTimeout / setInterval)',
        project: '@ns-experiment/web-core',
        filePatterns: ['timers.wpt'],
      },
      {
        api: 'fetch / Request / Response / Headers',
        project: '@ns-experiment/web-fetch',
        filePatterns: ['fetch-websocket.wpt', 'fetch'],
      },
      {
        api: 'WebSocket',
        project: '@ns-experiment/web-fetch',
        filePatterns: ['fetch-websocket.wpt', 'websocket'],
      },
      {
        api: 'Streams (Readable / Writable / Transform)',
        project: '@ns-experiment/web-streams',
        filePatterns: ['streams.wpt', 'streams'],
      },
      {
        api: 'crypto.subtle',
        project: '@ns-experiment/web-crypto',
        filePatterns: ['crypto.wpt', 'crypto'],
      },
      {
        api: 'WICG Observable',
        project: '@ns-experiment/web-observable',
        filePatterns: ['observable.wpt', 'observable'],
      },
    ];

    for (const entry of matrix.winterTC) {
      const spec = winterMatchers.find((m) => m.api === entry.api);
      if (!spec) continue;
      const projStats = projects[spec.project];
      if (!projStats) continue;

      const fileCounts = findMatchingFileStats(projStats, spec.filePatterns);
      const passed = fileCounts ? fileCounts.passed : projStats.passedTests;
      const failed = fileCounts ? fileCounts.failed : projStats.failedTests;
      const total = fileCounts ? fileCounts.total : projStats.totalTests;

      if (total > 0) {
        entry.wptPassed = passed;
        entry.wptTotal = total;
        if (passed > 0 && failed === 0) {
          entry.status = 'passing_napi';
        }
      }
    }
  }

  return overallPassed;
}

/**
 * Pure in-memory self-check verifying all Nx/Vitest/CTest/Node-N-API parsers
 * and matrix updates without mutating `.ai/PARITY_MATRIX.json`.
 */
function runSelfCheck() {
  const sampleOutput = [
    '> nx run kernel-native:test',
    '100% tests passed, 0 tests failed out of 4',
    'NS_TEST_SUMMARY passed=4 failed=0',
    'NS_TEST_SUMMARY passed=6 failed=0',
    'NS_TEST_SUMMARY passed=3 failed=0',
    'NS_TEST_SUMMARY passed=4 failed=0',
    '> nx run kernel-napi-native:test',
    '[PASS] test_napi_zero_vtable_worker_sab_flush',
    '[PASS] test_napi_worker_sab_layout_and_utf8_slab',
    '[PASS] test_napi_worker_multi_round_wraparound_and_slab_reset',
    'NS_TEST_SUMMARY passed=3 failed=0',
    '> nx run @ns-experiment/kernel:test',
    ' ✓ tests/abi-ring.spec.ts (6 tests) 5ms',
    ' ✓ tests/worker-sab.spec.ts (6 tests) 12ms',
    ' Test Files  2 passed (2)',
    '      Tests  12 passed (12)',
    '> nx run @ns-experiment/layout-mason:test',
    ' ✓ tests/mason.spec.ts (6 tests) 4ms',
    ' Test Files  1 passed (1)',
    '      Tests  6 passed (6)',
    '> nx run @ns-experiment/widget-view:test',
    ' ✓ tests/widget-view.spec.ts (5 tests) 4ms',
    ' Test Files  1 passed (1)',
    '      Tests  5 passed (5)',
    '> nx run @ns-experiment/widget-text:test',
    ' ✓ tests/widget-text.spec.ts (4 tests) 4ms',
    ' Test Files  1 passed (1)',
    '      Tests  4 passed (4)',
    '> nx run @ns-experiment/widget-image:test',
    ' ✓ tests/widget-image.spec.ts (4 tests) 4ms',
    ' Test Files  1 passed (1)',
    '      Tests  4 passed (4)',
    '> nx run @ns-experiment/vite-plugin:test',
    ' ✓ tests/opcodes.spec.ts (5 tests) 4ms',
    ' Test Files  1 passed (1)',
    '      Tests  5 passed (5)',
    '> nx run @ns-experiment/web-core:test',
    ' ✓ tests/events.wpt.spec.ts (4 tests) 3ms',
    ' ✓ tests/abort.wpt.spec.ts (3 tests) 3ms',
    ' ✓ tests/url.wpt.spec.ts (3 tests) 3ms',
    ' ✓ tests/encoding.wpt.spec.ts (3 tests) 3ms',
    ' ✓ tests/timers.wpt.spec.ts (3 tests) 3ms',
    ' Test Files  5 passed (5)',
    '      Tests  16 passed (16)',
    '> nx run @ns-experiment/web-fetch:test',
    ' ✓ tests/fetch-websocket.wpt.spec.ts (4 tests) 3ms',
    ' Test Files  1 passed (1)',
    '      Tests  4 passed (4)',
    '> nx run @ns-experiment/aot:test',
    ' ✓ tests/aot.spec.ts (4 tests) 5ms',
    ' Test Files  1 passed (1)',
    '      Tests  4 passed (4)',
    '> nx run @ns-experiment/router-hybrid:test',
    ' ✓ tests/router.spec.ts (3 tests) 4ms',
    ' Test Files  1 passed (1)',
    '      Tests  3 passed (3)',
  ].join('\n');

  const blocks = parseProjectBlocks(sampleOutput);
  const { vitestSummary, nativeSummary, nativeNapiSummary } =
    summarizeBlocks(blocks);

  assert.equal(nativeSummary.passedTests, 17);
  assert.equal(nativeSummary.totalSuites, 4);
  assert.equal(nativeNapiSummary.passedTests, 3);
  assert.equal(nativeNapiSummary.failedTests, 0);
  assert.equal(vitestSummary.passedTests, 63);
  assert.equal(vitestSummary.failedTests, 0);

  const matrixPath = resolve(process.cwd(), '.ai/PARITY_MATRIX.json');
  const clonedMatrix = JSON.parse(readFileSync(matrixPath, 'utf8'));
  clonedMatrix.androidRuntimeVerified = { preserved: true };

  const passed = applyVerificationResultsToMatrix(clonedMatrix, {
    isAffected: false,
    nxCommand: 'self-check',
    exitStatus: 0,
    vitestSummary,
    nativeSummary,
    nativeNapiSummary,
  });

  assert.equal(passed, true);
  assert.deepEqual(clonedMatrix.androidRuntimeVerified, { preserved: true });
  assert.equal(clonedMatrix.architecture.c_kernel.status, 'passing_aot');
  assert.equal(clonedMatrix.architecture.kernel_ts_napi.status, 'passing_aot');
  assert.equal(clonedMatrix.architecture.aot_lowering.status, 'passing_aot');
  assert.equal(
    clonedMatrix.architecture.hybrid_ota_router.status,
    'passing_aot',
  );
  // compat was not in sampleOutput, so it must NOT be fabricated as passing!
  assert.equal(clonedMatrix.architecture.compat_view.status, 'missing');

  const eventTargetEntry = clonedMatrix.winterTC.find(
    (e) => e.api === 'EventTarget',
  );
  assert.equal(eventTargetEntry.wptPassed, 4);
  assert.equal(eventTargetEntry.wptTotal, 4);
  assert.equal(eventTargetEntry.status, 'passing_napi');

  const fetchEntry = clonedMatrix.winterTC.find(
    (e) => e.api === 'fetch / Request / Response / Headers',
  );
  assert.equal(fetchEntry.wptPassed, 4);
  assert.equal(fetchEntry.wptTotal, 4);
  assert.equal(fetchEntry.status, 'passing_napi');

  const streamsEntry = clonedMatrix.winterTC.find(
    (e) => e.api === 'Streams (Readable / Writable / Transform)',
  );
  assert.equal(streamsEntry.wptTotal, 0);
  assert.equal(streamsEntry.status, 'missing');

  const labelEntry = clonedMatrix.legacyCoreModules.find(
    (e) => e.module === 'ui/label',
  );
  assert.equal(labelEntry.status, 'passing_aot');

  console.log(
    'verify-parity.mjs --self-check PASS (Vitest, CTest, Node N-API, per-file WPT, and matrix preservation verified)',
  );
}

function main() {
  const cliArgs = new Set(process.argv.slice(2));
  if (cliArgs.has('--self-check')) {
    runSelfCheck();
    return;
  }

  const isAffected = cliArgs.has('--affected');
  const noWrite = cliArgs.has('--no-write');

  const nxArgs = [
    isAffected ? 'affected' : 'run-many',
    '--targets=build,native-build,test',
    '--output-style=static',
    '--skip-nx-cache',
  ];

  const run = runYarnNx(nxArgs);
  const blocks = parseProjectBlocks(run.output);
  const { vitestSummary, nativeSummary, nativeNapiSummary } =
    summarizeBlocks(blocks);

  const matrixPath = resolve(process.cwd(), '.ai/PARITY_MATRIX.json');
  const matrix = JSON.parse(readFileSync(matrixPath, 'utf8'));

  const overallPassed = applyVerificationResultsToMatrix(matrix, {
    isAffected,
    nxCommand: `yarn nx ${nxArgs.join(' ')}`,
    exitStatus: run.status,
    vitestSummary,
    nativeSummary,
    nativeNapiSummary,
  });

  if (!noWrite) {
    writeFileSync(matrixPath, `${JSON.stringify(matrix, null, 2)}\n`, 'utf8');
  }

  console.log('\n=== @ns-experiment Parity Verification Summary ===');
  console.log(
    `Vitest:        ${vitestSummary.passedTests}/${vitestSummary.totalTests} tests passed (${vitestSummary.passedSuites}/${vitestSummary.totalSuites} suites across ${Object.keys(vitestSummary.projects).length} projects)`,
  );
  console.log(
    `Native Kernel: ${nativeSummary.passedTests}/${nativeSummary.totalTests} tests passed (${nativeSummary.passedSuites}/${nativeSummary.totalSuites} CTest suites)`,
  );
  console.log(
    `Native N-API:  ${nativeNapiSummary.passedTests}/${nativeNapiSummary.totalTests} tests passed (${nativeNapiSummary.passedSuites}/${nativeNapiSummary.totalSuites} addon suites)`,
  );
  console.log(`Status:        ${overallPassed ? 'PASS' : 'FAIL'}`);

  if (!overallPassed) {
    process.exit(run.status || 1);
  }
}

const isDirectExecution =
  process.argv[1] &&
  resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url));

if (isDirectExecution) {
  main();
}
