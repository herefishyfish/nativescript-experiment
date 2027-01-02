import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync } from 'node:fs';
import path from 'node:path';
import {
  analyzeScreenshot as sharedAnalyzeScreenshot,
  analyzeVideoTransition,
  checkFfmpeg,
  decodePngRgb as sharedDecodePngRgb,
  diffRegion as sharedDiffRegion,
  diffScreenshots as sharedDiffScreenshots,
  frameMad as sharedFrameMad,
  sampleRegionRgb as sharedSampleRegionRgb,
} from './pixel-checks.mjs';

export function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function decodeXmlEntities(str) {
  return str
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&')
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .replace(/&#x([0-9a-fA-F]+);/g, (_, h) => String.fromCharCode(parseInt(h, 16)));
}

export function parseBounds(boundsStr) {
  const m = /^\[(-?\d+),(-?\d+)\]\[(-?\d+),(-?\d+)\]$/.exec(boundsStr || '');
  if (!m) return null;
  const left = Number(m[1]);
  const top = Number(m[2]);
  const right = Number(m[3]);
  const bottom = Number(m[4]);
  const width = Math.max(0, right - left);
  const height = Math.max(0, bottom - top);
  return {
    left,
    top,
    right,
    bottom,
    width,
    height,
    cx: Math.round((left + right) / 2),
    cy: Math.round((top + bottom) / 2),
  };
}

export function parseUiAutomatorXml(xml) {
  const nodes = [];
  const tagRe = /<node\b([^>]*?)\/?>(?:)/g;
  const attrRe = /([a-zA-Z0-9_-]+)="([^"]*)"/g;
  let match;
  while ((match = tagRe.exec(xml)) !== null) {
    const attrs = {};
    let am;
    while ((am = attrRe.exec(match[1])) !== null) {
      attrs[am[1]] = decodeXmlEntities(am[2]);
    }
    const bounds = parseBounds(attrs.bounds);
    if (!bounds) continue;
    nodes.push({
      text: attrs.text || '',
      contentDesc: attrs['content-desc'] || '',
      resourceId: attrs['resource-id'] || '',
      className: attrs.class || '',
      pkg: attrs.package || '',
      clickable: attrs.clickable === 'true',
      checkable: attrs.checkable === 'true',
      checked: attrs.checked === 'true',
      enabled: attrs.enabled !== 'false',
      bounds,
    });
  }
  return nodes;
}

export function matchText(value, matcher) {
  if (matcher instanceof RegExp) return matcher.test(value);
  return value.trim() === String(matcher).trim();
}

export class AndroidE2EDriver {
  constructor({ serial = 'emulator-5554', artifactDir }) {
    this.serial = serial;
    this.artifactDir = artifactDir;
    mkdirSync(artifactDir, { recursive: true });
    this.screenWidth = 1080;
    this.screenHeight = 2400;
    this.shotCounter = 0;
    this.preferZeroAnimForDump = false;
  }

  adb(args, { allowFail = false, timeoutMs = 15000, maxBuffer = 16 * 1024 * 1024 } = {}) {
    const fullArgs = this.serial ? ['-s', this.serial, ...args] : args;
    const res = spawnSync('adb', fullArgs, {
      encoding: 'utf8',
      timeout: timeoutMs,
      maxBuffer,
    });
    if (res.error) throw res.error;
    if (!allowFail && res.status !== 0) {
      const msg = [res.stdout, res.stderr].filter(Boolean).join('\n').trim();
      throw new Error(`adb ${args.join(' ')} failed (exit ${res.status}): ${msg}`);
    }
    return res;
  }

  ensureReady() {
    const devices = this.adb(['get-state'], { allowFail: true });
    if (devices.status !== 0 || devices.stdout.trim() !== 'device') {
      throw new Error(`Android device "${this.serial}" is not online (state: "${devices.stdout.trim()}")`);
    }
    const sizeOut = this.adb(['shell', 'wm', 'size']).stdout;
    const m = /(\d+)x(\d+)/.exec(sizeOut);
    if (m) {
      this.screenWidth = Number(m[1]);
      this.screenHeight = Number(m[2]);
    }
    this.setAnimatorScale(1);
  }

  isPackageInstalled(pkg) {
    const res = this.adb(['shell', 'pm', 'path', pkg], { allowFail: true });
    return res.status === 0 && res.stdout.includes('package:');
  }

  setAnimatorScale(scale) {
    const v = String(scale);
    this.adb(['shell', 'settings', 'put', 'global', 'window_animation_scale', v], { allowFail: true });
    this.adb(['shell', 'settings', 'put', 'global', 'transition_animation_scale', v], { allowFail: true });
    this.adb(['shell', 'settings', 'put', 'global', 'animator_duration_scale', v], { allowFail: true });
  }

  async launchApp(pkg, { activity = null, settleMs = 2200 } = {}) {
    this.preferZeroAnimForDump = false;
    this.adb(['shell', 'am', 'force-stop', pkg], { allowFail: true });
    this.adb(['logcat', '-c'], { allowFail: true });
    if (activity) {
      this.adb(['shell', 'am', 'start', '-n', `${pkg}/${activity}`]);
    } else {
      this.adb(['shell', 'monkey', '-p', pkg, '-c', 'android.intent.category.LAUNCHER', '1']);
    }
    await sleep(settleMs);
  }

  stopApp(pkg) {
    this.adb(['shell', 'am', 'force-stop', pkg], { allowFail: true });
  }

  async tap(x, y, waitMs = 450) {
    this.adb(['shell', 'input', 'tap', String(Math.round(x)), String(Math.round(y))]);
    if (waitMs > 0) await sleep(waitMs);
  }

  async swipe(x1, y1, x2, y2, durationMs = 260, waitMs = 500) {
    this.adb([
      'shell',
      'input',
      'swipe',
      String(Math.round(x1)),
      String(Math.round(y1)),
      String(Math.round(x2)),
      String(Math.round(y2)),
      String(Math.round(durationMs)),
    ]);
    if (waitMs > 0) await sleep(waitMs);
  }

  async pressBack(waitMs = 550) {
    this.adb(['shell', 'input', 'keyevent', '4']);
    if (waitMs > 0) await sleep(waitMs);
  }

  dumpUi({ allowDisableAnim = true } = {}) {
    const remotePath = '/sdcard/e2e_ui.xml';
    const localPath = path.join(this.artifactDir, 'last_ui.xml');
    this.adb(['shell', 'rm', '-f', remotePath], { allowFail: true });
    let disabledAnim = false;
    if (allowDisableAnim && this.preferZeroAnimForDump) {
      this.setAnimatorScale(0);
      disabledAnim = true;
    }
    let res = this.adb(['shell', 'uiautomator', 'dump', remotePath], {
      allowFail: true,
      timeoutMs: 12000,
    });
    if ((res.status !== 0 || !res.stdout.includes('dumped')) && allowDisableAnim && !disabledAnim) {
      this.setAnimatorScale(0);
      disabledAnim = true;
      this.preferZeroAnimForDump = true;
      res = this.adb(['shell', 'uiautomator', 'dump', remotePath], {
        allowFail: true,
        timeoutMs: 12000,
      });
    }
    try {
      if (res.status !== 0 || !res.stdout.includes('dumped')) {
        return null;
      }
      this.adb(['pull', remotePath, localPath]);
      const xml = readFileSync(localPath, 'utf8');
      return parseUiAutomatorXml(xml);
    } finally {
      if (disabledAnim) {
        this.setAnimatorScale(1);
      }
    }
  }

  findNodes(nodes, predicate) {
    if (!nodes) return [];
    if (typeof predicate === 'function') {
      return nodes.filter(predicate);
    }
    return nodes.filter(
      (n) =>
        (n.text && matchText(n.text, predicate)) ||
        (n.contentDesc && matchText(n.contentDesc, predicate)),
    );
  }

  findNode(nodes, predicate, { minY = 0, maxY = this.screenHeight } = {}) {
    const hits = this.findNodes(nodes, predicate).filter(
      (n) => n.bounds.width > 0 && n.bounds.height > 0 && n.bounds.cy >= minY && n.bounds.cy <= maxY,
    );
    return hits[0] || null;
  }

  async waitForNode(predicate, { timeoutMs = 5000, pollMs = 350, minY = 0, maxY = this.screenHeight } = {}) {
    const deadline = Date.now() + timeoutMs;
    while (Date.now() <= deadline) {
      const nodes = this.dumpUi();
      const found = this.findNode(nodes, predicate, { minY, maxY });
      if (found) return { node: found, nodes };
      await sleep(pollMs);
    }
    throw new Error(`Timed out waiting for UI node matching ${String(predicate)}`);
  }

  async tapText(matcher, opts = {}) {
    const { node } = await this.waitForNode(matcher, opts);
    await this.tap(node.bounds.cx, node.bounds.cy, opts.waitMs ?? 550);
    return node;
  }

  screencap(label) {
    this.shotCounter += 1;
    const safe = `${String(this.shotCounter).padStart(2, '0')}_${label.replace(/[^a-zA-Z0-9_-]/g, '_')}.png`;
    const remotePath = `/sdcard/${safe}`;
    const localPath = path.join(this.artifactDir, safe);
    this.adb(['shell', 'screencap', '-p', remotePath]);
    this.adb(['pull', remotePath, localPath]);
    this.adb(['shell', 'rm', '-f', remotePath], { allowFail: true });
    return localPath;
  }

  decodePngRgb(pngPath, opts = { width: 180, height: 400 }) {
    return sharedDecodePngRgb(pngPath, opts);
  }

  analyzeScreenshot(pngPath) {
    return sharedAnalyzeScreenshot(pngPath);
  }

  sampleRegionRgb(pngPath, region) {
    return sharedSampleRegionRgb(pngPath, region);
  }

  frameMad(bufA, bufB, offsetA = 0, offsetB = 0, byteLen = bufA.length) {
    return sharedFrameMad(bufA, bufB, offsetA, offsetB, byteLen);
  }

  async waitForReadyScreen(label, { timeoutMs = 10000, pollMs = 500, maxMeanLuma = 215 } = {}) {
    const deadline = Date.now() + timeoutMs;
    let lastShot = null;
    let lastStats = null;
    while (Date.now() <= deadline) {
      lastShot = this.screencap(label);
      lastStats = this.analyzeScreenshot(lastShot);
      if (lastStats.meanLuma < maxMeanLuma && lastStats.stdDev > 15) {
        return { shot: lastShot, stats: lastStats };
      }
      await sleep(pollMs);
    }
    throw new Error(
      `Timed out waiting for app screen past splash (${label}: meanLuma=${lastStats?.meanLuma?.toFixed(1)}, stdDev=${lastStats?.stdDev?.toFixed(1)})`,
    );
  }

  diffScreenshots(pngA, pngB) {
    return sharedDiffScreenshots(pngA, pngB);
  }

  diffRegion(pngA, pngB, region) {
    return sharedDiffRegion(pngA, pngB, region);
  }

  doctor(packages) {
    const ffmpegOk = checkFfmpeg();
    const stateRes = this.adb(['get-state'], { allowFail: true });
    const deviceState = stateRes.stdout.trim() || stateRes.stderr.trim() || 'offline';
    const deviceOnline = stateRes.status === 0 && deviceState === 'device';
    let resolution = null;
    const installed = {};
    if (deviceOnline) {
      const sizeOut = this.adb(['shell', 'wm', 'size'], { allowFail: true }).stdout;
      const m = /(\d+x\d+)/.exec(sizeOut);
      resolution = m ? m[1] : null;
      for (const pkg of packages) {
        installed[pkg] = this.isPackageInstalled(pkg);
      }
    }
    return {
      serial: this.serial,
      deviceOnline,
      deviceState,
      resolution,
      ffmpegOk,
      installed,
      ok: deviceOnline && ffmpegOk,
    };
  }

  /**
   * Records an animated UI transition at 20 FPS and verifies:
   *  1. The settled frame genuinely changed from the starting frame.
   *  2. No 1-frame full-screen destination flash occurs before reverting back to start
   *     (catches Fragment staging z-order / visibility regressions).
   *  3. No sudden blank black/white frame occurs mid-transition.
   */
  async recordAndCheckTransition(label, actionFn, { recordSec = 3, minDiff = 6 } = {}) {
    this.setAnimatorScale(1);
    const safe = label.replace(/[^a-zA-Z0-9_-]/g, '_');
    const remoteMp4 = `/sdcard/e2e_${safe}.mp4`;
    const localMp4 = path.join(this.artifactDir, `e2e_${safe}.mp4`);
    this.adb(['shell', 'rm', '-f', remoteMp4], { allowFail: true });

    const recArgs = [
      ...(this.serial ? ['-s', this.serial] : []),
      'shell',
      'screenrecord',
      '--time-limit',
      String(recordSec),
      remoteMp4,
    ];
    const rec = spawn('adb', recArgs, { stdio: 'ignore' });
    await sleep(350);
    await actionFn();
    await new Promise((resolve) => {
      const timer = setTimeout(() => {
        try {
          rec.kill();
        } catch {
          // ignore
        }
        resolve();
      }, (recordSec + 3) * 1000);
      rec.on('exit', () => {
        clearTimeout(timer);
        resolve();
      });
    });

    this.adb(['pull', remoteMp4, localMp4]);
    this.adb(['shell', 'rm', '-f', remoteMp4], { allowFail: true });

    const { frameCount, startToEndDiff } = analyzeVideoTransition(localMp4, {
      label,
      fps: 20,
      width: 120,
      height: 266,
      minDiff,
      minFrames: 6,
    });

    // Clean up MP4 on pass to keep artifacts tidy
    if (existsSync(localMp4)) {
      rmSync(localMp4, { force: true });
    }
    return { frameCount, startToEndDiff };
  }

  assertCleanLogcat(pkg) {
    const raw = this.adb(['logcat', '-d'], { allowFail: true, maxBuffer: 32 * 1024 * 1024 }).stdout;
    const lines = raw.split(/\r?\n/);
    const errors = [];
    let inFatal = false;
    let fatalMatchesPkg = false;
    let fatalBlock = [];

    for (const line of lines) {
      if (line.includes('FATAL EXCEPTION')) {
        inFatal = true;
        fatalMatchesPkg = false;
        fatalBlock = [line];
        continue;
      }
      if (inFatal) {
        if (line.includes('AndroidRuntime')) {
          fatalBlock.push(line);
          if (line.includes(`Process: ${pkg}`)) fatalMatchesPkg = true;
        } else {
          if (fatalMatchesPkg) errors.push(fatalBlock.slice(0, 6).join('\n'));
          inFatal = false;
        }
      }
      if (line.includes('[NsMasonBatchAndroid] Batch execution failed')) {
        errors.push(line);
      }
      if (line.includes('JS:') && /Uncaught|TypeError:|ReferenceError:/.test(line)) {
        errors.push(line);
      }
    }
    if (inFatal && fatalMatchesPkg) {
      errors.push(fatalBlock.slice(0, 6).join('\n'));
    }
    if (errors.length > 0) {
      throw new Error(`Runtime errors in logcat for ${pkg}:\n${errors.slice(0, 5).join('\n---\n')}`);
    }
  }
}
