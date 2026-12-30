#!/usr/bin/env node
/**
 * Canonical SAB wire-protocol lockstep verifier.
 *
 * Parses `native/kernel/include/ns_kernel.h` as the single source of truth and verifies
 * exact opcode, style-prop, host-prop, widget-opcode, and ring-header parity across:
 *   1. native/kernel/include/ns_kernel.h
 *   2. packages/kernel/src/abi.ts
 *   3. packages/compat/src/sab-android.ts
 *   4. packages/host/src/protocol.ts (+ desktop/protocol.ts, prop-tables.ts)
 *   5. packages/host/native/desktop/NsDesktopTypes.h
 *   6. packages/layout-mason/native/ns_mason_v2.h
 *   7. Android Mason & Runtime Kotlin/C files (packages/layout-mason-android & host-android/demo)
 */

import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');

const errors = [];
let checksPassed = 0;

function readRepoFile(relPath) {
  const abs = path.join(ROOT, relPath);
  if (!existsSync(abs)) {
    errors.push(`[MISSING] Required file not found: ${relPath}`);
    return null;
  }
  return readFileSync(abs, 'utf8');
}

function stripComments(src) {
  return src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '');
}

function parseNumberLiteral(raw, symbolMap = null) {
  const s = raw.trim().replace(/[uUlL]+$/, '');
  if (/^0[xX][0-9a-fA-F_]+$/.test(s)) {
    return Number.parseInt(s.replace(/_/g, ''), 16);
  }
  if (/^-?\d+$/.test(s)) {
    return Number.parseInt(s, 10);
  }
  if (symbolMap && symbolMap.has(s)) {
    return symbolMap.get(s);
  }
  return null;
}

/** Extract `#define NAME VALUE` numeric macros from a C/C++ header. */
function parseCDefines(src) {
  const clean = stripComments(src);
  const map = new Map();
  const re = /^\s*#define\s+([A-Z0-9_]+)\s+\(?\s*(0[xX][0-9a-fA-F]+u?|[-+]?\d+u?)\s*\)?/gm;
  let m;
  while ((m = re.exec(clean)) !== null) {
    const val = parseNumberLiteral(m[2]);
    if (val !== null) map.set(m[1], val);
  }
  return map;
}

/** Extract `enum <name> { KEY = VAL, ... }` entries from C/C++ source. */
function parseCEnum(src, enumName) {
  const clean = stripComments(src);
  const re = new RegExp(
    `(?:typedef\\s+)?enum\\s+(?:class\\s+)?${enumName}(?:\\s*:\\s*[\\w:]+)?\\s*\\{([\\s\\S]*?)\\}`,
    'm',
  );
  const match = re.exec(clean);
  if (!match) return null;
  const map = new Map();
  const body = match[1];
  const entryRe = /\b([A-Za-z_][A-Za-z0-9_]*)\s*=\s*([^,}\n]+)/g;
  let m;
  while ((m = entryRe.exec(body)) !== null) {
    const val = parseNumberLiteral(m[2], map);
    if (val !== null) map.set(m[1], val);
  }
  return map;
}

/** Extract `export enum Name { KEY = VAL, ... }` from TypeScript source. */
function parseTsEnum(src, enumName) {
  const clean = stripComments(src);
  const re = new RegExp(`export\\s+(?:const\\s+)?enum\\s+${enumName}\\s*\\{([\\s\\S]*?)\\}`, 'm');
  const match = re.exec(clean);
  if (!match) return null;
  const map = new Map();
  const entryRe = /\b([A-Za-z_][A-Za-z0-9_]*)\s*=\s*([^,}\n]+)/g;
  let m;
  while ((m = entryRe.exec(match[1])) !== null) {
    const val = parseNumberLiteral(m[2], map);
    if (val !== null) map.set(m[1], val);
  }
  return map;
}

/**
 * Extract `export const Name = { KEY: VAL, ... }` or `Object.freeze({ ... })` from TypeScript.
 * Resolves references like `Opcode.LAYOUT_SET_STR` or `StyleProp.ABS_LEFT` via `externalSymbols`.
 */
function parseTsConstObject(src, constName, externalSymbols = new Map()) {
  const clean = stripComments(src);
  const re = new RegExp(
    `export\\s+const\\s+${constName}(?:\\s*:\\s*[^=]+)?\\s*=\\s*(?:Object\\.freeze\\s*\\()?\\s*\\{([\\s\\S]*?)\\}`,
    'm',
  );
  const match = re.exec(clean);
  if (!match) return null;
  const map = new Map();
  const entryRe = /\b([A-Za-z_][A-Za-z0-9_]*)\s*:\s*([^,}\n]+)/g;
  let m;
  while ((m = entryRe.exec(match[1])) !== null) {
    const raw = m[2].trim().replace(/\s+as\s+const$/, '');
    let val = parseNumberLiteral(raw, map);
    if (val === null && externalSymbols.has(raw)) {
      val = externalSymbols.get(raw);
    }
    if (val !== null) map.set(m[1], val);
  }
  return map;
}

/** Extract `export const NAME = VALUE` top-level TS constants. */
function parseTsTopConsts(src, externalSymbols = new Map()) {
  const clean = stripComments(src);
  const map = new Map();
  const re = /export\s+const\s+([A-Z0-9_]+)\s*=\s*([^;\n]+);/g;
  let m;
  while ((m = re.exec(clean)) !== null) {
    const raw = m[2].trim().replace(/\s+as\s+const$/, '');
    let val = parseNumberLiteral(raw, map);
    if (val === null && externalSymbols.has(raw)) {
      val = externalSymbols.get(raw);
    }
    if (val !== null) map.set(m[1], val);
  }
  return map;
}

/** Extract `const val NAME = VALUE` from Kotlin source. */
function parseKotlinConsts(src) {
  const clean = stripComments(src);
  const map = new Map();
  const re = /\bconst\s+val\s+([A-Z0-9_]+)(?:\s*:\s*\w+)?\s*=\s*([^\n]+)/g;
  let m;
  while ((m = re.exec(clean)) !== null) {
    const raw = m[2].trim().replace(/\.toInt\(\)$/, '');
    const val = parseNumberLiteral(raw, map);
    if (val !== null) map.set(m[1], val);
  }
  return map;
}

/** Extract `static constexpr ... kName = VALUE;` from C++ source. */
function parseCppConstexprs(src) {
  const clean = stripComments(src);
  const map = new Map();
  const re = /static\s+constexpr\s+[\w:]+\s+([A-Za-z_][A-Za-z0-9_]*)\s*=\s*([^;]+);/g;
  let m;
  while ((m = re.exec(clean)) !== null) {
    const val = parseNumberLiteral(m[2], map);
    if (val !== null) map.set(m[1], val);
  }
  return map;
}

function fmtHex(n) {
  return n >= 0 ? `0x${n.toString(16).toUpperCase()}` : String(n);
}

function checkValue(label, actual, expected, hex = false) {
  if (actual === undefined || actual === null) {
    errors.push(`[MISSING] ${label}: expected ${hex ? fmtHex(expected) : expected}, found <missing>`);
    return;
  }
  if (actual !== expected) {
    errors.push(
      `[DRIFT]   ${label}: expected ${hex ? fmtHex(expected) : expected}, got ${hex ? fmtHex(actual) : actual}`,
    );
    return;
  }
  checksPassed++;
}

function checkAllMatching(fileLabel, canonicalMap, targetMap, transformKey, hex = false, required = true) {
  if (!targetMap) {
    errors.push(`[MISSING] ${fileLabel}: block/enum not found`);
    return;
  }
  for (const [canonKey, canonVal] of canonicalMap) {
    const targetKey = transformKey(canonKey);
    if (targetKey === null) continue;
    if (!required && !targetMap.has(targetKey)) continue;
    checkValue(`${fileLabel}.${targetKey} (<- ${canonKey})`, targetMap.get(targetKey), canonVal, hex);
  }
}

/* ============================================================================
 * 1. Parse Canonical Source of Truth: native/kernel/include/ns_kernel.h
 * ============================================================================ */

const kernelH = readRepoFile('native/kernel/include/ns_kernel.h');
if (!kernelH) {
  console.error(errors.join('\n'));
  process.exit(1);
}

const cDefines = parseCDefines(kernelH);
const cOpcodes = parseCEnum(kernelH, 'ns_opcode');
const cStyleProps = parseCEnum(kernelH, 'ns_style_prop');
const cA11yProps = parseCEnum(kernelH, 'ns_a11y_prop');
const cTransformProps = parseCEnum(kernelH, 'ns_transform_prop');
const cAnimKinds = parseCEnum(kernelH, 'ns_anim_kind');
const cAnimCtrls = parseCEnum(kernelH, 'ns_anim_control');
const cAnimTrackProps = parseCEnum(kernelH, 'ns_anim_track_prop');
const cAnimCurves = parseCEnum(kernelH, 'ns_anim_curve_kind');
const cAnimFlags = parseCEnum(kernelH, 'ns_anim_flag');

if (!cOpcodes || !cStyleProps || !cA11yProps || !cTransformProps) {
  console.error('[FATAL] Failed to parse canonical enums from native/kernel/include/ns_kernel.h');
  process.exit(1);
}

// Verify critical frozen invariants on ns_kernel.h itself
checkValue('ns_kernel.h NS_OP_CREATE_DYNAMIC', cOpcodes.get('NS_OP_CREATE_DYNAMIC'), 0x09, true);
checkValue('ns_kernel.h NS_OP_LAYOUT_SET_STR', cOpcodes.get('NS_OP_LAYOUT_SET_STR'), 0x24, true);
checkValue('ns_kernel.h NS_OP_APPLY_CSS_BLOCK', cOpcodes.get('NS_OP_APPLY_CSS_BLOCK'), 0x25, true);
checkValue('ns_kernel.h NS_OP_HOST_SET_A11Y_I32', cOpcodes.get('NS_OP_HOST_SET_A11Y_I32'), 0x64, true);
checkValue('ns_kernel.h NS_OP_HOST_SET_A11Y_STR', cOpcodes.get('NS_OP_HOST_SET_A11Y_STR'), 0x65, true);
checkValue('ns_kernel.h NS_OP_HOST_ADOPT_VIEW', cOpcodes.get('NS_OP_HOST_ADOPT_VIEW'), 0x66, true);
checkValue('ns_kernel.h NS_OP_HOST_SET_TRANSFORM', cOpcodes.get('NS_OP_HOST_SET_TRANSFORM'), 0x67, true);
checkValue('ns_kernel.h NS_OP_HOST_ANIM_SUBMIT', cOpcodes.get('NS_OP_HOST_ANIM_SUBMIT'), 0x68, true);
checkValue('ns_kernel.h NS_OP_HOST_ANIM_CONTROL', cOpcodes.get('NS_OP_HOST_ANIM_CONTROL'), 0x69, true);
checkValue('ns_kernel.h NS_OP_WIDGET_DYNAMIC', cOpcodes.get('NS_OP_WIDGET_DYNAMIC'), 0xff, true);

// Split ns_opcode into non-widget (0x00..0x9F) and widget (0xA0..0xFF)
const cCoreOpcodes = new Map();
const cWidgetOpcodes = new Map();
for (const [k, v] of cOpcodes) {
  if (k.startsWith('NS_OP_WIDGET_')) {
    cWidgetOpcodes.set(k, v);
  } else if (k.startsWith('NS_OP_')) {
    cCoreOpcodes.set(k, v);
  }
}

/* ============================================================================
 * 2. Verify packages/kernel/src/abi.ts
 * ============================================================================ */

const abiTs = readRepoFile('packages/kernel/src/abi.ts');
const abiSymbols = new Map();
if (abiTs) {
  const tsTop = parseTsTopConsts(abiTs);
  checkValue('abi.ts RING_MAGIC', tsTop.get('RING_MAGIC'), cDefines.get('NS_CMD_RING_MAGIC'), true);
  checkValue('abi.ts RING_VERSION', tsTop.get('RING_VERSION'), cDefines.get('NS_CMD_RING_VERSION'));
  checkValue('abi.ts RING_HEADER_BYTES', tsTop.get('RING_HEADER_BYTES'), cDefines.get('NS_CMD_RING_HEADER_BYTES'));
  checkValue('abi.ts RING_SLOT_BYTES', tsTop.get('RING_SLOT_BYTES'), cDefines.get('NS_CMD_SLOT_BYTES'));
  checkValue('abi.ts ANIM_PROGRAM_MAGIC', tsTop.get('ANIM_PROGRAM_MAGIC'), cDefines.get('NS_ANIM_PROGRAM_MAGIC'), true);
  checkValue('abi.ts ANIM_PROGRAM_VERSION', tsTop.get('ANIM_PROGRAM_VERSION'), cDefines.get('NS_ANIM_PROGRAM_VERSION'));

  const tsOpcode = parseTsEnum(abiTs, 'Opcode');
  const tsWidgetOpcode = parseTsEnum(abiTs, 'WidgetOpcode');
  const tsStyleProp = parseTsEnum(abiTs, 'StyleProp');
  const tsA11yProp = parseTsEnum(abiTs, 'A11yProp');
  const tsTransformProp = parseTsEnum(abiTs, 'TransformProp');
  const tsAnimKind = parseTsEnum(abiTs, 'AnimKind');
  const tsAnimCtrl = parseTsEnum(abiTs, 'AnimControlOp');
  const tsAnimTrack = parseTsEnum(abiTs, 'AnimTrackProp');
  const tsAnimCurve = parseTsEnum(abiTs, 'AnimCurveKind');
  const tsAnimFlag = parseTsEnum(abiTs, 'AnimFlag');

  checkAllMatching('abi.ts Opcode', cCoreOpcodes, tsOpcode, (k) => k.replace(/^NS_OP_/, ''), true);
  checkAllMatching('abi.ts WidgetOpcode', cWidgetOpcodes, tsWidgetOpcode, (k) => k.replace(/^NS_OP_WIDGET_/, ''), true);
  checkAllMatching('abi.ts StyleProp', cStyleProps, tsStyleProp, (k) => k.replace(/^NS_STYLE_PROP_/, ''), false);
  checkAllMatching('abi.ts A11yProp', cA11yProps, tsA11yProp, (k) => k.replace(/^NS_A11Y_PROP_/, ''), false);
  checkAllMatching('abi.ts TransformProp', cTransformProps, tsTransformProp, (k) => k.replace(/^NS_TRANSFORM_/, ''), false);
  checkAllMatching('abi.ts AnimKind', cAnimKinds, tsAnimKind, (k) => k.replace(/^NS_ANIM_KIND_/, ''), false);
  checkAllMatching('abi.ts AnimControlOp', cAnimCtrls, tsAnimCtrl, (k) => k.replace(/^NS_ANIM_CTRL_/, ''), false);
  checkAllMatching('abi.ts AnimTrackProp', cAnimTrackProps, tsAnimTrack, (k) => k.replace(/^NS_ANIM_PROP_/, ''), false);
  checkAllMatching('abi.ts AnimCurveKind', cAnimCurves, tsAnimCurve, (k) => k.replace(/^NS_ANIM_CURVE_/, ''), false);
  checkAllMatching('abi.ts AnimFlag', cAnimFlags, tsAnimFlag, (k) => k.replace(/^NS_ANIM_FLAG_/, ''), true);

  // Build symbol resolution map for downstream TS files importing @ns-experiment/kernel
  if (tsOpcode) for (const [k, v] of tsOpcode) abiSymbols.set(`Opcode.${k}`, v);
  if (tsWidgetOpcode) for (const [k, v] of tsWidgetOpcode) abiSymbols.set(`WidgetOpcode.${k}`, v);
  if (tsStyleProp) for (const [k, v] of tsStyleProp) abiSymbols.set(`StyleProp.${k}`, v);
}

/* ============================================================================
 * 3. Verify packages/compat/src/sab-android.ts
 * ============================================================================ */

const sabAndroidTs = readRepoFile('packages/compat/src/sab-android.ts');
let standardWidgetOpcodes = null;
if (sabAndroidTs) {
  const sabTop = parseTsTopConsts(sabAndroidTs);
  checkValue('sab-android.ts SAB_RING_MAGIC', sabTop.get('SAB_RING_MAGIC'), cDefines.get('NS_CMD_RING_MAGIC'), true);
  checkValue('sab-android.ts SAB_RING_VERSION', sabTop.get('SAB_RING_VERSION'), cDefines.get('NS_CMD_RING_VERSION'));
  checkValue('sab-android.ts SAB_RING_HEADER_BYTES', sabTop.get('SAB_RING_HEADER_BYTES'), cDefines.get('NS_CMD_RING_HEADER_BYTES'));
  checkValue('sab-android.ts SAB_RING_SLOT_BYTES', sabTop.get('SAB_RING_SLOT_BYTES'), cDefines.get('NS_CMD_SLOT_BYTES'));
  checkValue('sab-android.ts ANIM_PROGRAM_MAGIC', sabTop.get('ANIM_PROGRAM_MAGIC'), cDefines.get('NS_ANIM_PROGRAM_MAGIC'), true);
  checkValue('sab-android.ts SAB_WIDGET_DYNAMIC_OPCODE', sabTop.get('SAB_WIDGET_DYNAMIC_OPCODE'), cOpcodes.get('NS_OP_WIDGET_DYNAMIC'), true);

  const sabOps = parseTsConstObject(sabAndroidTs, 'StandardKernelOpcode');
  const sabA11y = parseTsConstObject(sabAndroidTs, 'StandardA11yProp');
  const sabTransform = parseTsConstObject(sabAndroidTs, 'TransformProp');
  const sabAnimKind = parseTsConstObject(sabAndroidTs, 'AnimKind');
  const sabAnimCtrl = parseTsConstObject(sabAndroidTs, 'AnimControlOp');
  const sabAnimTrack = parseTsConstObject(sabAndroidTs, 'AnimTrackProp');
  const sabAnimCurve = parseTsConstObject(sabAndroidTs, 'AnimCurveKind');
  const sabAnimFlag = parseTsConstObject(sabAndroidTs, 'AnimFlag');
  standardWidgetOpcodes = parseTsConstObject(sabAndroidTs, 'STANDARD_WIDGET_OPCODE');

  checkAllMatching('sab-android.ts StandardKernelOpcode', cCoreOpcodes, sabOps, (k) => k.replace(/^NS_OP_/, ''), true);
  checkAllMatching('sab-android.ts StandardA11yProp', cA11yProps, sabA11y, (k) => k.replace(/^NS_A11Y_PROP_/, ''), false);
  checkAllMatching('sab-android.ts TransformProp', cTransformProps, sabTransform, (k) => k.replace(/^NS_TRANSFORM_/, ''), false);
  checkAllMatching('sab-android.ts AnimKind', cAnimKinds, sabAnimKind, (k) => k.replace(/^NS_ANIM_KIND_/, ''), false);
  checkAllMatching('sab-android.ts AnimControlOp', cAnimCtrls, sabAnimCtrl, (k) => k.replace(/^NS_ANIM_CTRL_/, ''), false);
  checkAllMatching('sab-android.ts AnimTrackProp', cAnimTrackProps, sabAnimTrack, (k) => k.replace(/^NS_ANIM_PROP_/, ''), false);
  checkAllMatching('sab-android.ts AnimCurveKind', cAnimCurves, sabAnimCurve, (k) => k.replace(/^NS_ANIM_CURVE_/, ''), false);
  checkAllMatching('sab-android.ts AnimFlag', cAnimFlags, sabAnimFlag, (k) => k.replace(/^NS_ANIM_FLAG_/, ''), true);
}

/* ============================================================================
 * 4. Verify packages/host/src/protocol.ts, desktop/protocol.ts, prop-tables.ts
 * ============================================================================ */

const hostProtocolTs = readRepoFile('packages/host/src/protocol.ts');
if (hostProtocolTs) {
  const hostTop = parseTsTopConsts(hostProtocolTs, abiSymbols);
  for (const [k, v] of cWidgetOpcodes) {
    const shortName = k.replace(/^NS_OP_WIDGET_/, '');
    const hostKey = `OP_WIDGET_${shortName}`;
    if (hostTop.has(hostKey)) {
      checkValue(`host/protocol.ts ${hostKey}`, hostTop.get(hostKey), v, true);
    }
  }
  checkValue('host/protocol.ts OP_WIDGET_VIEW', hostTop.get('OP_WIDGET_VIEW'), cOpcodes.get('NS_OP_WIDGET_VIEW'), true);
  checkValue('host/protocol.ts OP_WIDGET_TEXT', hostTop.get('OP_WIDGET_TEXT'), cOpcodes.get('NS_OP_WIDGET_TEXT'), true);
  checkValue('host/protocol.ts OP_WIDGET_IMAGE', hostTop.get('OP_WIDGET_IMAGE'), cOpcodes.get('NS_OP_WIDGET_IMAGE'), true);
  checkValue('host/protocol.ts OP_WIDGET_DYNAMIC', hostTop.get('OP_WIDGET_DYNAMIC'), cOpcodes.get('NS_OP_WIDGET_DYNAMIC'), true);
}

const hostTextProps = hostProtocolTs ? parseTsConstObject(hostProtocolTs, 'TEXT_WIDGET_PROPS', abiSymbols) : null;
const sabMasonTextProps = sabAndroidTs ? parseTsConstObject(sabAndroidTs, 'MasonTextProp') : null;

const desktopProtocolTs = readRepoFile('packages/host/src/desktop/protocol.ts');
let dtTextProps = null;
let dtViewProps = null;
if (desktopProtocolTs) {
  const dtLayoutOps = parseTsConstObject(desktopProtocolTs, 'DesktopLayoutOpcode', abiSymbols);
  const dtStyleProps = parseTsConstObject(desktopProtocolTs, 'DesktopStyleProp', abiSymbols);
  const dtWidgetOps = parseTsConstObject(desktopProtocolTs, 'DesktopWidgetOpcode', abiSymbols);
  dtTextProps = parseTsConstObject(desktopProtocolTs, 'DesktopTextProp', abiSymbols);
  dtViewProps = parseTsConstObject(desktopProtocolTs, 'DesktopViewProp', abiSymbols);

  checkValue('desktop/protocol.ts DesktopLayoutOpcode.LAYOUT_SET_STR', dtLayoutOps?.get('LAYOUT_SET_STR'), cOpcodes.get('NS_OP_LAYOUT_SET_STR'), true);
  checkValue('desktop/protocol.ts DesktopLayoutOpcode.APPLY_CSS_BLOCK', dtLayoutOps?.get('APPLY_CSS_BLOCK'), cOpcodes.get('NS_OP_APPLY_CSS_BLOCK'), true);
  checkAllMatching('desktop/protocol.ts DesktopWidgetOpcode', cWidgetOpcodes, dtWidgetOps, (k) => k.replace(/^NS_OP_WIDGET_/, ''), true);
  checkAllMatching(
    'desktop/protocol.ts DesktopStyleProp',
    cStyleProps,
    dtStyleProps,
    (k) => {
      const val = cStyleProps.get(k);
      return val >= 40 ? k.replace(/^NS_STYLE_PROP_/, '') : null;
    },
    false,
  );
  if (hostTextProps) {
    checkAllMatching('desktop/protocol.ts DesktopTextProp', hostTextProps, dtTextProps, (k) => k, false);
  }
  if (hostTextProps && sabMasonTextProps) {
    checkAllMatching('sab-android.ts MasonTextProp', hostTextProps, sabMasonTextProps, (k) => k, false);
  }
}

const propTablesTs = readRepoFile('packages/host/src/prop-tables.ts');
if (propTablesTs) {
  const masonExt = parseTsConstObject(propTablesTs, 'MASON_EXT_STYLE_PROPS', abiSymbols);
  checkAllMatching('host/prop-tables.ts MASON_EXT_STYLE_PROPS', cStyleProps, masonExt, (k) => k.replace(/^NS_STYLE_PROP_/, ''), false, false);
}

/* ============================================================================
 * 5. Verify packages/host/native/desktop/NsDesktopTypes.h
 * ============================================================================ */

const desktopTypesH = readRepoFile('packages/host/native/desktop/NsDesktopTypes.h');
if (desktopTypesH) {
  const dtConst = parseCppConstexprs(desktopTypesH);
  checkValue('NsDesktopTypes.h kRingMagic', dtConst.get('kRingMagic'), cDefines.get('NS_CMD_RING_MAGIC'), true);
  checkValue('NsDesktopTypes.h kRingVersion', dtConst.get('kRingVersion'), cDefines.get('NS_CMD_RING_VERSION'));
  checkValue('NsDesktopTypes.h kRingHeaderBytes', dtConst.get('kRingHeaderBytes'), cDefines.get('NS_CMD_RING_HEADER_BYTES'));
  checkValue('NsDesktopTypes.h kRingSlotBytes', dtConst.get('kRingSlotBytes'), cDefines.get('NS_CMD_SLOT_BYTES'));

  const dtOps = parseCEnum(desktopTypesH, 'KernelOpcode');
  const dtStyle = parseCEnum(desktopTypesH, 'StylePropId');
  const dtTransform = parseCEnum(desktopTypesH, 'TransformPropId');
  const dtWidgets = parseCEnum(desktopTypesH, 'WidgetOp');
  const dtTextCpp = parseCEnum(desktopTypesH, 'DesktopTextPropId');
  const dtViewCpp = parseCEnum(desktopTypesH, 'DesktopViewPropId');

  checkAllMatching('NsDesktopTypes.h KernelOpcode', cCoreOpcodes, dtOps, (k) => k.replace(/^NS_/, ''), true);
  checkAllMatching('NsDesktopTypes.h StylePropId', cStyleProps, dtStyle, (k) => k.replace(/^NS_STYLE_PROP_/, 'SP_'), false);
  checkAllMatching('NsDesktopTypes.h TransformPropId', cTransformProps, dtTransform, (k) => k.replace(/^NS_TRANSFORM_/, 'TF_'), false, false);
  checkAllMatching('NsDesktopTypes.h WidgetOp', cWidgetOpcodes, dtWidgets, (k) => k.replace(/^NS_OP_WIDGET_/, 'WOP_'), true);
  if (hostTextProps) {
    checkAllMatching('NsDesktopTypes.h DesktopTextPropId', hostTextProps, dtTextCpp, (k) => `TP_${k}`, false);
  }
  if (dtViewProps && dtViewCpp) {
    checkValue('NsDesktopTypes.h DesktopViewPropId.VP_TAP_ENABLED', dtViewCpp.get('VP_TAP_ENABLED'), dtViewProps.get('TAP_ENABLED'));
  }

  if (standardWidgetOpcodes && dtWidgets) {
    const stdMap = [
      ['STANDARD_CONTENT_VIEW', 'WOP_STD_CONTENT'],
      ['STANDARD_STACK_LAYOUT', 'WOP_STD_STACK'],
      ['STANDARD_GRID_LAYOUT', 'WOP_STD_GRID'],
      ['STANDARD_FLEXBOX_LAYOUT', 'WOP_STD_FLEX'],
      ['STANDARD_DOCK_LAYOUT', 'WOP_STD_DOCK'],
      ['STANDARD_WRAP_LAYOUT', 'WOP_STD_WRAP'],
      ['STANDARD_ABSOLUTE_LAYOUT', 'WOP_STD_ABSOLUTE'],
      ['STANDARD_SCROLL_VIEW', 'WOP_STD_SCROLL'],
      ['STANDARD_LABEL', 'WOP_STD_LABEL'],
      ['STANDARD_BUTTON', 'WOP_STD_BUTTON'],
      ['STANDARD_IMAGE', 'WOP_STD_IMAGE'],
      ['STANDARD_VIEW_HOST', 'WOP_STD_VIEW_HOST'],
      ['STANDARD_TEXT_FIELD', 'WOP_STD_TEXT_FIELD'],
      ['STANDARD_TEXT_VIEW', 'WOP_STD_TEXT_VIEW'],
      ['STANDARD_SWITCH', 'WOP_STD_SWITCH'],
      ['STANDARD_SLIDER', 'WOP_STD_SLIDER'],
      ['STANDARD_PROGRESS', 'WOP_STD_PROGRESS'],
      ['STANDARD_ACTIVITY_INDICATOR', 'WOP_STD_ACTIVITY'],
      ['STANDARD_SEARCH_BAR', 'WOP_STD_SEARCH_BAR'],
    ];
    for (const [sabKey, dtKey] of stdMap) {
      checkValue(`NsDesktopTypes.h WidgetOp.${dtKey}`, dtWidgets.get(dtKey), standardWidgetOpcodes.get(sabKey), true);
    }
  }
}

/* ============================================================================
 * 6. Verify packages/layout-mason/native/ns_mason_v2.h
 * ============================================================================ */

const masonH = readRepoFile('packages/layout-mason/native/ns_mason_v2.h');
if (masonH) {
  const mDefines = parseCDefines(masonH);
  const mProps = parseCEnum(masonH, 'ns_mason_prop');
  checkValue('ns_mason_v2.h NS_MASON_RING_OP_LAYOUT_SET_STR', mDefines.get('NS_MASON_RING_OP_LAYOUT_SET_STR'), cOpcodes.get('NS_OP_LAYOUT_SET_STR'), true);
  checkValue('ns_mason_v2.h NS_MASON_RING_OP_APPLY_CSS_BLOCK', mDefines.get('NS_MASON_RING_OP_APPLY_CSS_BLOCK'), cOpcodes.get('NS_OP_APPLY_CSS_BLOCK'), true);
  checkAllMatching('ns_mason_v2.h ns_mason_prop', cStyleProps, mProps, (k) => k.replace(/^NS_STYLE_PROP_/, 'NS_MASON_PROP_'), false);
}

/* ============================================================================
 * 7. Verify Android Mason & Runtime Kotlin files
 * ============================================================================ */

const masonV2Kt = readRepoFile(
  'packages/layout-mason-android/platforms/android/src/main/java/org/nativescript/experiment/mason/NsMasonV2Native.kt',
);
if (masonV2Kt) {
  const ktConsts = parseKotlinConsts(masonV2Kt);
  checkValue('NsMasonV2Native.kt RING_OP_LAYOUT_SET_STR', ktConsts.get('RING_OP_LAYOUT_SET_STR'), cOpcodes.get('NS_OP_LAYOUT_SET_STR'), true);
  checkValue('NsMasonV2Native.kt RING_OP_APPLY_CSS_BLOCK', ktConsts.get('RING_OP_APPLY_CSS_BLOCK'), cOpcodes.get('NS_OP_APPLY_CSS_BLOCK'), true);
  checkAllMatching(
    'NsMasonV2Native.kt',
    cStyleProps,
    ktConsts,
    (k) => k.replace(/^NS_STYLE_PROP_/, 'PROP_'),
    false,
    false,
  );
}

const masonBackendKt = readRepoFile(
  'packages/layout-mason-android/platforms/android/src/main/java/org/nativescript/experiment/mason/NsMasonBackend.kt',
);
if (masonBackendKt) {
  const ktConsts = parseKotlinConsts(masonBackendKt);
  if (ktConsts.has('OP_LAYOUT_SET_STR')) {
    checkValue('NsMasonBackend.kt OP_LAYOUT_SET_STR', ktConsts.get('OP_LAYOUT_SET_STR'), cOpcodes.get('NS_OP_LAYOUT_SET_STR'), true);
  }
  if (ktConsts.has('OP_APPLY_CSS_BLOCK')) {
    checkValue('NsMasonBackend.kt OP_APPLY_CSS_BLOCK', ktConsts.get('OP_APPLY_CSS_BLOCK'), cOpcodes.get('NS_OP_APPLY_CSS_BLOCK'), true);
  }
  if (dtViewProps && ktConsts.has('VP_TAP_ENABLED')) {
    checkValue('NsMasonBackend.kt VP_TAP_ENABLED', ktConsts.get('VP_TAP_ENABLED'), dtViewProps.get('TAP_ENABLED'));
  }
  if (hostTextProps && ktConsts.has('TEXT_PROP_FONT_ITALIC')) {
    checkValue('NsMasonBackend.kt TEXT_PROP_FONT_ITALIC', ktConsts.get('TEXT_PROP_FONT_ITALIC'), hostTextProps.get('FONT_ITALIC'));
  }
  if (hostTextProps && ktConsts.has('TEXT_PROP_FONT_FAMILY')) {
    checkValue('NsMasonBackend.kt TEXT_PROP_FONT_FAMILY', ktConsts.get('TEXT_PROP_FONT_FAMILY'), hostTextProps.get('FONT_FAMILY'));
  }
}

// Check Android runtime Kotlin files in packages/host-android (preferred) and/or apps/demo/App_Resources/Android
const androidRuntimeCandidates = [
  'packages/host-android/platforms/android/src/main/java/org/nativescript/experiment/NsAndroidRuntime.kt',
  'apps/demo/App_Resources/Android/src/main/java/org/nativescript/experiment/NsAndroidRuntime.kt',
];
const foundAndroidRuntimes = androidRuntimeCandidates.filter((p) => existsSync(path.join(ROOT, p)));
if (foundAndroidRuntimes.length === 0) {
  errors.push('[MISSING] No NsAndroidRuntime.kt found in packages/host-android or apps/demo/App_Resources/Android');
} else {
  for (const rel of foundAndroidRuntimes) {
    const src = readRepoFile(rel);
    if (!src) continue;
    const kt = parseKotlinConsts(src);
    checkAllMatching(
      `${rel}`,
      cCoreOpcodes,
      kt,
      (k) => (k.startsWith('NS_OP_HOST_') ? k.replace(/^NS_/, '') : null),
      true,
    );
    checkAllMatching(
      `${rel}`,
      cA11yProps,
      kt,
      (k) => k.replace(/^NS_/, ''),
      false,
    );
    checkAllMatching(
      `${rel}`,
      cWidgetOpcodes,
      kt,
      (k) => k.replace(/^NS_/, ''),
      true,
      false,
    );
  }
}

const wireRegistryCandidates = [
  'packages/host-android/platforms/android/src/main/java/org/nativescript/experiment/NsWireRegistry.kt',
  'apps/demo/App_Resources/Android/src/main/java/org/nativescript/experiment/NsWireRegistry.kt',
];
const foundWireRegistries = wireRegistryCandidates.filter((p) => existsSync(path.join(ROOT, p)));
for (const rel of foundWireRegistries) {
  const src = readRepoFile(rel);
  if (!src) continue;
  const kt = parseKotlinConsts(src);
  checkValue(`${rel} OP_WIDGET_DYNAMIC`, kt.get('OP_WIDGET_DYNAMIC'), cOpcodes.get('NS_OP_WIDGET_DYNAMIC'), true);
}

/* ============================================================================
 * Report
 * ============================================================================ */

if (errors.length > 0) {
  console.error(`\nWire protocol verification FAILED (${errors.length} issue(s), ${checksPassed} checks passed):\n`);
  for (const err of errors) {
    console.error(`  ${err}`);
  }
  process.exit(1);
}

console.log(`Wire protocol verification PASSED (${checksPassed} checks across C/C++/TS/Kotlin).`);
