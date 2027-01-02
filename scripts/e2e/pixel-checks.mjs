import { spawnSync } from 'node:child_process';
import { statSync, readFileSync } from 'node:fs';
import { inflateSync } from 'node:zlib';

let cachedFfmpegOk = null;

export function checkFfmpeg() {
  if (cachedFfmpegOk !== null) return cachedFfmpegOk;
  const res = spawnSync('ffmpeg', ['-version'], { encoding: 'utf8', timeout: 5000 });
  cachedFfmpegOk = !res.error && res.status === 0;
  return cachedFfmpegOk;
}

function paethPredictor(a, b, c) {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  if (pa <= pb && pa <= pc) return a;
  if (pb <= pc) return b;
  return c;
}

/**
 * Pure-Node PNG decoder fallback (8-bit RGB/RGBA/Grayscale, non-interlaced) used when
 * `ffmpeg` is not installed (e.g. minimal WSL2 Linux environments).
 */
function decodePngRawPure(pngPath) {
  const data = readFileSync(pngPath);
  if (data.length < 33 || data.readUInt32BE(0) !== 0x89504e47 || data.readUInt32BE(4) !== 0x0d0a1a0a) {
    throw new Error(`Not a valid PNG file: ${pngPath}`);
  }
  let offset = 8;
  let srcW = 0;
  let srcH = 0;
  let bitDepth = 0;
  let colorType = 0;
  const idatChunks = [];
  while (offset + 8 <= data.length) {
    const len = data.readUInt32BE(offset);
    const type = data.toString('ascii', offset + 4, offset + 8);
    const chunkStart = offset + 8;
    const chunkEnd = chunkStart + len;
    if (chunkEnd > data.length) break;
    if (type === 'IHDR') {
      srcW = data.readUInt32BE(chunkStart);
      srcH = data.readUInt32BE(chunkStart + 4);
      bitDepth = data[chunkStart + 8];
      colorType = data[chunkStart + 9];
    } else if (type === 'IDAT') {
      idatChunks.push(data.subarray(chunkStart, chunkEnd));
    } else if (type === 'IEND') {
      break;
    }
    offset = chunkEnd + 4;
  }
  if (srcW <= 0 || srcH <= 0 || bitDepth !== 8) {
    throw new Error(`Unsupported PNG format (${srcW}x${srcH} depth=${bitDepth} color=${colorType}) in ${pngPath}`);
  }
  const bpp = colorType === 6 ? 4 : colorType === 2 ? 3 : colorType === 4 ? 2 : colorType === 0 ? 1 : 0;
  if (bpp === 0) {
    throw new Error(`Unsupported PNG colorType=${colorType} in ${pngPath}`);
  }
  const inflated = inflateSync(Buffer.concat(idatChunks));
  const stride = srcW * bpp;
  const raw = Buffer.alloc(srcH * stride);
  for (let y = 0; y < srcH; y += 1) {
    const filter = inflated[y * (stride + 1)];
    const srcRow = y * (stride + 1) + 1;
    const dstRow = y * stride;
    for (let x = 0; x < stride; x += 1) {
      const val = inflated[srcRow + x];
      const a = x >= bpp ? raw[dstRow + x - bpp] : 0;
      const b = y > 0 ? raw[dstRow - stride + x] : 0;
      const c = x >= bpp && y > 0 ? raw[dstRow - stride + x - bpp] : 0;
      let recon = val;
      if (filter === 1) recon = (val + a) & 0xff;
      else if (filter === 2) recon = (val + b) & 0xff;
      else if (filter === 3) recon = (val + ((a + b) >> 1)) & 0xff;
      else if (filter === 4) recon = (val + paethPredictor(a, b, c)) & 0xff;
      raw[dstRow + x] = recon;
    }
  }
  const rgb = Buffer.alloc(srcW * srcH * 3);
  for (let y = 0; y < srcH; y += 1) {
    for (let x = 0; x < srcW; x += 1) {
      const s = y * stride + x * bpp;
      const d = (y * srcW + x) * 3;
      if (bpp >= 3) {
        rgb[d] = raw[s];
        rgb[d + 1] = raw[s + 1];
        rgb[d + 2] = raw[s + 2];
      } else {
        rgb[d] = raw[s];
        rgb[d + 1] = raw[s];
        rgb[d + 2] = raw[s];
      }
    }
  }
  return { buf: rgb, width: srcW, height: srcH };
}

function resizeRgbNearest(src, srcW, srcH, dstW, dstH) {
  if (srcW === dstW && srcH === dstH) return src;
  const out = Buffer.alloc(dstW * dstH * 3);
  for (let y = 0; y < dstH; y += 1) {
    const sy = Math.min(srcH - 1, Math.floor((y * srcH) / dstH));
    for (let x = 0; x < dstW; x += 1) {
      const sx = Math.min(srcW - 1, Math.floor((x * srcW) / dstW));
      const si = (sy * srcW + sx) * 3;
      const di = (y * dstW + x) * 3;
      out[di] = src[si];
      out[di + 1] = src[si + 1];
      out[di + 2] = src[si + 2];
    }
  }
  return out;
}

export function readPngDimensions(pngPath) {
  const buf = readFileSync(pngPath);
  if (buf.length < 24 || buf.readUInt32BE(0) !== 0x89504e47) {
    throw new Error(`Not a valid PNG file: ${pngPath}`);
  }
  return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
}

export function decodePngRgb(pngPath, { width = 180, height = 400, crop = null } = {}) {
  let activeCrop = null;
  if (crop && crop.w > 0 && crop.h > 0) {
    const dims = readPngDimensions(pngPath);
    if (dims.width > crop.w || dims.height > crop.h) {
      const cx = Math.max(0, Math.min(dims.width - 1, Math.round(crop.x || 0)));
      const cy = Math.max(0, Math.min(dims.height - 1, Math.round(crop.y || 0)));
      const cw = Math.max(1, Math.min(Math.round(crop.w), dims.width - cx));
      const ch = Math.max(1, Math.min(Math.round(crop.h), dims.height - cy));
      activeCrop = { x: cx, y: cy, w: cw, h: ch };
    }
  }

  if (checkFfmpeg()) {
    const vf = activeCrop
      ? `crop=${activeCrop.w}:${activeCrop.h}:${activeCrop.x}:${activeCrop.y},scale=${width}:${height}`
      : `scale=${width}:${height}`;
    const res = spawnSync(
      'ffmpeg',
      [
        '-v',
        'error',
        '-i',
        pngPath,
        '-vf',
        vf,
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
  const decoded = decodePngRawPure(pngPath);
  let srcBuf = decoded.buf;
  let srcW = decoded.width;
  let srcH = decoded.height;
  if (activeCrop) {
    const cropped = Buffer.alloc(activeCrop.w * activeCrop.h * 3);
    for (let row = 0; row < activeCrop.h; row += 1) {
      const srcOff = ((activeCrop.y + row) * decoded.width + activeCrop.x) * 3;
      decoded.buf.copy(cropped, row * activeCrop.w * 3, srcOff, srcOff + activeCrop.w * 3);
    }
    srcBuf = cropped;
    srcW = activeCrop.w;
    srcH = activeCrop.h;
  }
  const buf = resizeRgbNearest(srcBuf, srcW, srcH, width, height);
  return { buf, width, height };
}

export function analyzeRgbBuffer(buf, width, height, offset = 0) {
  const count = width * height;
  const byteLen = count * 3;
  let sumLuma = 0;
  let sumLumaSq = 0;
  let nonDark = 0;
  for (let i = 0; i < byteLen; i += 3) {
    const r = buf[offset + i];
    const g = buf[offset + i + 1];
    const b = buf[offset + i + 2];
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

export function analyzeScreenshot(pngPath, { width = 180, height = 400, crop = null } = {}) {
  const bytes = statSync(pngPath).size;
  const { buf } = decodePngRgb(pngPath, { width, height, crop });
  return {
    ...analyzeRgbBuffer(buf, width, height, 0),
    bytes,
  };
}

export function assertNonBlankScreenshot(
  pngPath,
  { minStdDev = 12, minNonDarkRatio = 0.02, maxMeanLuma = 250, width = 180, height = 400, crop = null, label = '' } = {},
) {
  const stats = analyzeScreenshot(pngPath, { width, height, crop });
  const tag = label ? `${label} (${pngPath})` : pngPath;
  if (stats.bytes < 512) {
    throw new Error(`Screenshot looks truncated/empty for ${tag}: ${stats.bytes} bytes`);
  }
  if (stats.stdDev < minStdDev) {
    throw new Error(
      `Screenshot looks blank/flat for ${tag}: stdDev=${stats.stdDev.toFixed(2)} < ${minStdDev} (meanLuma=${stats.meanLuma.toFixed(1)})`,
    );
  }
  if (stats.nonDarkRatio < minNonDarkRatio) {
    throw new Error(
      `Screenshot is mostly black for ${tag}: nonDarkRatio=${stats.nonDarkRatio.toFixed(3)} < ${minNonDarkRatio}`,
    );
  }
  if (stats.meanLuma > maxMeanLuma) {
    throw new Error(
      `Screenshot is washed out / solid white for ${tag}: meanLuma=${stats.meanLuma.toFixed(1)} > ${maxMeanLuma}`,
    );
  }
  return stats;
}

export function sampleRegionRgb(pngPath, { x, y, w, h }) {
  const cx = Math.max(0, Math.round(x));
  const cy = Math.max(0, Math.round(y));
  const cw = Math.max(1, Math.round(w));
  const ch = Math.max(1, Math.round(h));
  let buf;
  let n;
  if (checkFfmpeg()) {
    const res = spawnSync(
      'ffmpeg',
      [
        '-v',
        'error',
        '-i',
        pngPath,
        '-vf',
        `crop=${cw}:${ch}:${cx}:${cy},scale=16:16`,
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
    buf = res.stdout;
    n = 16 * 16;
  } else {
    const decoded = decodePngRawPure(pngPath);
    const x0 = Math.min(decoded.width - 1, cx);
    const y0 = Math.min(decoded.height - 1, cy);
    const rw = Math.max(1, Math.min(cw, decoded.width - x0));
    const rh = Math.max(1, Math.min(ch, decoded.height - y0));
    const cropped = Buffer.alloc(rw * rh * 3);
    for (let row = 0; row < rh; row += 1) {
      const srcOff = ((y0 + row) * decoded.width + x0) * 3;
      decoded.buf.copy(cropped, row * rw * 3, srcOff, srcOff + rw * 3);
    }
    buf = resizeRgbNearest(cropped, rw, rh, 16, 16);
    n = 16 * 16;
  }
  let sr = 0;
  let sg = 0;
  let sb = 0;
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

export function frameMad(bufA, bufB, offsetA = 0, offsetB = 0, byteLen = bufA.length) {
  let diff = 0;
  for (let i = 0; i < byteLen; i += 3) {
    diff +=
      Math.abs(bufA[offsetA + i] - bufB[offsetB + i]) +
      Math.abs(bufA[offsetA + i + 1] - bufB[offsetB + i + 1]) +
      Math.abs(bufA[offsetA + i + 2] - bufB[offsetB + i + 2]);
  }
  return diff / byteLen;
}

export function diffScreenshots(pngA, pngB, { width = 180, height = 400, crop = null } = {}) {
  const a = decodePngRgb(pngA, { width, height, crop });
  const b = decodePngRgb(pngB, { width, height, crop });
  return frameMad(a.buf, b.buf, 0, 0, a.buf.length);
}

export function diffRegion(pngA, pngB, { x, y, w, h }) {
  const cx = Math.max(0, Math.round(x));
  const cy = Math.max(0, Math.round(y));
  const cw = Math.max(1, Math.round(w));
  const ch = Math.max(1, Math.round(h));
  const decodeCrop = (pngPath) => {
    if (checkFfmpeg()) {
      const res = spawnSync(
        'ffmpeg',
        [
          '-v',
          'error',
          '-i',
          pngPath,
          '-vf',
          `crop=${cw}:${ch}:${cx}:${cy}`,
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
    }
    const decoded = decodePngRawPure(pngPath);
    const x0 = Math.min(decoded.width - 1, cx);
    const y0 = Math.min(decoded.height - 1, cy);
    const rw = Math.max(1, Math.min(cw, decoded.width - x0));
    const rh = Math.max(1, Math.min(ch, decoded.height - y0));
    const out = Buffer.alloc(rw * rh * 3);
    for (let row = 0; row < rh; row += 1) {
      const srcOff = ((y0 + row) * decoded.width + x0) * 3;
      decoded.buf.copy(out, row * rw * 3, srcOff, srcOff + rw * 3);
    }
    return out;
  };
  const bufA = decodeCrop(pngA);
  const bufB = decodeCrop(pngB);
  return frameMad(bufA, bufB, 0, 0, Math.min(bufA.length, bufB.length));
}

/**
 * Analyzes a sequence of frames (either a raw RGB buffer from 20 FPS MP4 decode or
 * an array of burst PNG paths) and verifies:
 *  1. The settled frame genuinely changed from the starting frame (when minDiff > 0).
 *  2. No 1-frame full-screen destination flash occurs before reverting back to start.
 *  3. No sudden blank solid-color frame occurs mid-transition (stdDev < 3.5).
 */
export function analyzeTransitionFrames(
  rawOrPngPaths,
  {
    label = 'transition',
    width = 120,
    height = 266,
    fps = 20,
    minDiff = 6,
    minFrames = 3,
    crop = null,
    artifactRef = '',
  } = {},
) {
  let raw;
  let frameCount;
  const frameBytes = width * height * 3;

  if (Array.isArray(rawOrPngPaths)) {
    frameCount = rawOrPngPaths.length;
    if (frameCount < minFrames) {
      throw new Error(`Too few burst frames for "${label}": ${frameCount} < ${minFrames}`);
    }
    const buffers = rawOrPngPaths.map((p) => decodePngRgb(p, { width, height, crop }).buf);
    raw = Buffer.concat(buffers);
  } else {
    raw = rawOrPngPaths;
    frameCount = Math.floor(raw.length / frameBytes);
    if (frameCount < minFrames) {
      throw new Error(`Too few frames decoded for ${label}: ${frameCount}`);
    }
  }

  const firstOff = 0;
  const lastOff = (frameCount - 1) * frameBytes;
  const startToEndDiff = frameMad(raw, raw, firstOff, lastOff, frameBytes);
  if (minDiff > 0 && startToEndDiff < minDiff) {
    throw new Error(
      `Transition "${label}" did not visibly change screen (MAD=${startToEndDiff.toFixed(2)} < ${minDiff})`,
    );
  }

  let reachedEndAt = -1;
  let blankFrameAt = -1;
  const endThreshold = Math.min(7, startToEndDiff * 0.25);
  const startThreshold = Math.min(7, startToEndDiff * 0.25);
  const refSuffix = artifactRef ? ` Artifact: ${artifactRef}` : '';

  for (let i = 1; i < frameCount - 1; i += 1) {
    const off = i * frameBytes;
    const stats = analyzeRgbBuffer(raw, width, height, off);
    if (stats.stdDev < 3.5 && blankFrameAt === -1) {
      blankFrameAt = i;
    }

    if (minDiff > 0) {
      const dStart = frameMad(raw, raw, off, firstOff, frameBytes);
      const dEnd = frameMad(raw, raw, off, lastOff, frameBytes);
      if (reachedEndAt === -1) {
        if (dEnd < endThreshold && dStart > startToEndDiff * 0.6) {
          reachedEndAt = i;
        }
      } else if (dStart < startThreshold && dEnd > startToEndDiff * 0.6) {
        throw new Error(
          `ROUTING_FLASH_DETECTED in "${label}": destination flashed at frame ${reachedEndAt} (${(reachedEndAt / fps).toFixed(2)}s) then reverted to origin at frame ${i} (${(i / fps).toFixed(2)}s).${refSuffix}`,
        );
      }
    }
  }

  if (blankFrameAt !== -1) {
    throw new Error(
      `BLANK_FRAME_FLASH in "${label}" at frame ${blankFrameAt} (${(blankFrameAt / fps).toFixed(2)}s).${refSuffix}`,
    );
  }

  return { frameCount, startToEndDiff };
}

export function analyzeVideoTransition(
  mp4Path,
  { label = 'transition', fps = 20, width = 120, height = 266, minDiff = 6, minFrames = 6 } = {},
) {
  const ff = spawnSync(
    'ffmpeg',
    [
      '-v',
      'error',
      '-i',
      mp4Path,
      '-vf',
      `fps=${fps},scale=${width}:${height}`,
      '-f',
      'rawvideo',
      '-pix_fmt',
      'rgb24',
      'pipe:1',
    ],
    { maxBuffer: 64 * 1024 * 1024 },
  );
  if (ff.status !== 0 || !ff.stdout) {
    throw new Error(`ffmpeg video decode failed for ${mp4Path}`);
  }
  return analyzeTransitionFrames(ff.stdout, {
    label,
    width,
    height,
    fps,
    minDiff,
    minFrames,
    artifactRef: mp4Path,
  });
}
