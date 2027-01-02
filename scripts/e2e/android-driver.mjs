import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync } from 'node:fs';
import path from 'node:path';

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

  decodePngRgb(pngPath, { width = 180, height = 400 } = {}) {
    const res = spawnSync(
      'ffmpeg',
      [
        '-v',
        'error',
        '-i',
        pngPath,
        '-vf',
        `scale=${width}:${height}`,
        '-f',
        'rawvideo',
        '-pix_fmt',
        'rgb24',
        'pipe:1',
      ],
      { maxBuffer: width * height * 3 + 65536 },
    );
    if (res.status !== 0 || !res.stdout || res.stdout.length < width * height * 3) {
      throw new Error(`ffmpeg decode failed for ${pngPath}: ${res.stderr?.toString('utf8') || ''}`);
    }
    return { buf: res.stdout, width, height };
  }

  analyzeScreenshot(pngPath) {
    const { buf, width, height } = this.decodePngRgb(pngPath, { width: 180, height: 400 });
    const count = width * height;
    let sumLuma = 0;
    let sumLumaSq = 0;
    let nonDark = 0;
    for (let i = 0; i < count * 3; i += 3) {
      const r = buf[i];
      const g = buf[i + 1];
      const b = buf[i + 2];
      const luma = 0.299 * r + 0.587 * g + 0.114 * b;
      sumLuma += luma;
      sumLumaSq += luma * luma;
      if (luma > 28) nonDark += 1;
    }
    const meanLuma = sumLuma / count;
    const stdDev = Math.sqrt(Math.max(0, sumLumaSq / count - meanLuma * meanLuma));
    return {
      meanLuma,
      stdDev,
      nonDarkRatio: nonDark / count,
    };
  }

  sampleRegionRgb(pngPath, { x, y, w, h }) {
    const res = spawnSync(
      'ffmpeg',
      [
        '-v',
        'error',
        '-i',
        pngPath,
        '-vf',
        `crop=${Math.max(1, Math.round(w))}:${Math.max(1, Math.round(h))}:${Math.max(0, Math.round(x))}:${Math.max(0, Math.round(y))},scale=16:16`,
        '-f',
        'rawvideo',
        '-pix_fmt',
        'rgb24',
        'pipe:1',
      ],
      { maxBuffer: 65536 },
    );
    if (res.status !== 0 || !res.stdout || res.stdout.length < 16 * 16 * 3) {
      throw new Error(`ffmpeg crop failed for ${pngPath}`);
    }
    const buf = res.stdout;
    let sr = 0;
    let sg = 0;
    let sb = 0;
    const n = 16 * 16;
    for (let i = 0; i < n * 3; i += 3) {
      sr += buf[i];
      sg += buf[i + 1];
      sb += buf[i + 2];
    }
    const r = sr / n;
    const g = sg / n;
    const b = sb / n;
    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);
    const saturation = max > 0 ? (max - min) / max : 0;
    return { r, g, b, max, saturation };
  }

  frameMad(bufA, bufB, offsetA = 0, offsetB = 0, byteLen = bufA.length) {
    let diff = 0;
    for (let i = 0; i < byteLen; i += 3) {
      diff +=
        Math.abs(bufA[offsetA + i] - bufB[offsetB + i]) +
        Math.abs(bufA[offsetA + i + 1] - bufB[offsetB + i + 1]) +
        Math.abs(bufA[offsetA + i + 2] - bufB[offsetB + i + 2]);
    }
    return diff / byteLen;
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
    const a = this.decodePngRgb(pngA);
    const b = this.decodePngRgb(pngB);
    return this.frameMad(a.buf, b.buf, 0, 0, a.buf.length);
  }

  diffRegion(pngA, pngB, { x, y, w, h }) {
    const decodeCrop = (pngPath) => {
      const cw = Math.max(1, Math.round(w));
      const ch = Math.max(1, Math.round(h));
      const res = spawnSync(
        'ffmpeg',
        [
          '-v',
          'error',
          '-i',
          pngPath,
          '-vf',
          `crop=${cw}:${ch}:${Math.max(0, Math.round(x))}:${Math.max(0, Math.round(y))}`,
          '-f',
          'rawvideo',
          '-pix_fmt',
          'rgb24',
          'pipe:1',
        ],
        { maxBuffer: cw * ch * 3 + 65536 },
      );
      if (res.status !== 0 || !res.stdout || res.stdout.length < cw * ch * 3) {
        throw new Error(`ffmpeg region decode failed for ${pngPath}`);
      }
      return res.stdout;
    };
    const bufA = decodeCrop(pngA);
    const bufB = decodeCrop(pngB);
    return this.frameMad(bufA, bufB, 0, 0, Math.min(bufA.length, bufB.length));
  }

  doctor(packages) {
    const ff = spawnSync('ffmpeg', ['-version'], { encoding: 'utf8', timeout: 5000 });
    const ffmpegOk = !ff.error && ff.status === 0;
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

    const w = 120;
    const h = 266;
    const fps = 20;
    const frameBytes = w * h * 3;
    const ff = spawnSync(
      'ffmpeg',
      [
        '-v',
        'error',
        '-i',
        localMp4,
        '-vf',
        `fps=${fps},scale=${w}:${h}`,
        '-f',
        'rawvideo',
        '-pix_fmt',
        'rgb24',
        'pipe:1',
      ],
      { maxBuffer: 64 * 1024 * 1024 },
    );
    if (ff.status !== 0 || !ff.stdout) {
      throw new Error(`ffmpeg video decode failed for ${localMp4}`);
    }
    const raw = ff.stdout;
    const frameCount = Math.floor(raw.length / frameBytes);
    if (frameCount < 6) {
      throw new Error(`Too few frames decoded for ${label}: ${frameCount}`);
    }

    const firstOff = 0;
    const lastOff = (frameCount - 1) * frameBytes;
    const startToEndDiff = this.frameMad(raw, raw, firstOff, lastOff, frameBytes);
    if (startToEndDiff < minDiff) {
      throw new Error(
        `Transition "${label}" did not visibly change screen (MAD=${startToEndDiff.toFixed(2)} < ${minDiff})`,
      );
    }

    // Detect 1-frame full-screen flash: frame i reaches settled destination (diffToEnd < 7)
    // and a later frame j > i snaps back to the starting screen (diffToStart < 7).
    let reachedEndAt = -1;
    let blankFrameAt = -1;
    const endThreshold = Math.min(7, startToEndDiff * 0.25);
    const startThreshold = Math.min(7, startToEndDiff * 0.25);

    for (let i = 1; i < frameCount - 1; i += 1) {
      const off = i * frameBytes;
      const dStart = this.frameMad(raw, raw, off, firstOff, frameBytes);
      const dEnd = this.frameMad(raw, raw, off, lastOff, frameBytes);

      // Check for blank solid-color frame (variance near zero)
      let sum = 0;
      let sumSq = 0;
      const pixels = w * h;
      for (let p = 0; p < frameBytes; p += 3) {
        const luma = 0.299 * raw[off + p] + 0.587 * raw[off + p + 1] + 0.114 * raw[off + p + 2];
        sum += luma;
        sumSq += luma * luma;
      }
      const mean = sum / pixels;
      const std = Math.sqrt(Math.max(0, sumSq / pixels - mean * mean));
      if (std < 3.5 && blankFrameAt === -1) {
        blankFrameAt = i;
      }

      if (reachedEndAt === -1) {
        if (dEnd < endThreshold && dStart > startToEndDiff * 0.6) {
          reachedEndAt = i;
        }
      } else if (dStart < startThreshold && dEnd > startToEndDiff * 0.6) {
        throw new Error(
          `ROUTING_FLASH_DETECTED in "${label}": destination flashed at frame ${reachedEndAt} (${(reachedEndAt / fps).toFixed(2)}s) then reverted to origin at frame ${i} (${(i / fps).toFixed(2)}s). Video: ${localMp4}`,
        );
      }
    }

    if (blankFrameAt !== -1) {
      throw new Error(
        `BLANK_FRAME_FLASH in "${label}" at frame ${blankFrameAt} (${(blankFrameAt / fps).toFixed(2)}s). Video: ${localMp4}`,
      );
    }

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
