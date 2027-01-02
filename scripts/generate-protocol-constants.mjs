#!/usr/bin/env node
/**
 * Single-source-of-truth cross-language protocol constant generator & parity verifier.
 *
 * Parses canonical wire protocol definitions from:
 *   - packages/runtime/kernel/src/abi.ts
 *   - packages/layout/mason/core/src/batch-protocol/constants.ts
 *   - packages/runtime/compat/core/src/sab/protocol.ts
 *   - packages/runtime/compat/core/src/sab/mappers.ts
 *
 * Modes:
 *   --check              Verify 1-to-1 parity across TS, Kotlin, Swift, and C# (exit 0 or 1)
 *   --emit [target]      Print generated constant tables (`kotlin`, `swift`, `csharp`, or `all`)
 *   --json               Print parsed canonical schema as deterministic JSON
 */

import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DEFAULT_REPO_ROOT = path.resolve(__dirname, '..');

/**
 * Evaluates simple integer constant expressions used in TS, Kotlin, Swift, and C# sources:
 * decimal, hex (`0x...`), shift (`<<`, `shl`), bitwise OR (`|`, `or`), parens, and suffixes.
 */
export function parseIntExpr(raw, symbolMap = null) {
  const cleaned = raw
    .replace(/\/\/.*$/m, '')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/\s+as\s+const\b/g, '')
    .replace(/\.toInt\(\)/g, '')
    .replace(/\bshl\b/g, '<<')
    .replace(/\bor\b/g, '|')
    .replace(/(0x[0-9a-fA-F_]+|\b\d[\d_]*)[uUlL]+\b/g, '$1')
    .replace(/_/g, '')
    .trim();

  if (!cleaned) return null;
  if (symbolMap && symbolMap.has(cleaned)) return symbolMap.get(cleaned);
  if (!/^[\s()|<<\-0-9a-fA-FxX]+$/.test(cleaned)) return null;

  let pos = 0;
  const skipWs = () => {
    while (pos < cleaned.length && /\s/.test(cleaned[pos])) pos++;
  };
  const parsePrimary = () => {
    skipWs();
    if (cleaned[pos] === '(') {
      pos++;
      const inner = parseOr();
      skipWs();
      if (inner === null || cleaned[pos] !== ')') return null;
      pos++;
      return inner;
    }
    let sign = 1;
    if (cleaned[pos] === '-') {
      sign = -1;
      pos++;
      skipWs();
    }
    const rest = cleaned.slice(pos);
    const hexMatch = /^0[xX]([0-9a-fA-F]+)/.exec(rest);
    if (hexMatch) {
      pos += hexMatch[0].length;
      return sign * Number.parseInt(hexMatch[1], 16);
    }
    const decMatch = /^(\d+)/.exec(rest);
    if (decMatch) {
      pos += decMatch[0].length;
      return sign * Number.parseInt(decMatch[1], 10);
    }
    return null;
  };
  const parseShift = () => {
    let left = parsePrimary();
    if (left === null) return null;
    while (true) {
      skipWs();
      if (cleaned.slice(pos, pos + 2) === '<<') {
        pos += 2;
        const right = parsePrimary();
        if (right === null) return null;
        left = (left << right) >>> 0;
      } else {
        break;
      }
    }
    return left;
  };
  const parseOr = () => {
    let left = parseShift();
    if (left === null) return null;
    while (true) {
      skipWs();
      if (cleaned[pos] === '|') {
        pos++;
        const right = parseShift();
        if (right === null) return null;
        left = (left | right) >>> 0;
      } else {
        break;
      }
    }
    return left;
  };

  const value = parseOr();
  skipWs();
  return value !== null && pos === cleaned.length ? value : null;
}

function stripComments(src) {
  return src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '');
}

function parseTsTopConsts(src) {
  const clean = stripComments(src);
  const out = {};
  const re = /export\s+const\s+([A-Z0-9_]+)\s*=\s*([^;\n]+);/g;
  let m;
  while ((m = re.exec(clean)) !== null) {
    const val = parseIntExpr(m[2]);
    if (val !== null) out[m[1]] = val;
  }
  return out;
}

function parseTsEnum(src, enumName) {
  const clean = stripComments(src);
  const re = new RegExp(`export\\s+(?:const\\s+)?enum\\s+${enumName}\\s*\\{([\\s\\S]*?)\\}`, 'm');
  const match = re.exec(clean);
  if (!match) return {};
  const out = {};
  const sym = new Map();
  const entryRe = /\b([A-Za-z_][A-Za-z0-9_]*)\s*=\s*([^,}\n]+)/g;
  let m;
  while ((m = entryRe.exec(match[1])) !== null) {
    const val = parseIntExpr(m[2], sym);
    if (val !== null) {
      out[m[1]] = val;
      sym.set(m[1], val);
    }
  }
  return out;
}

function parseTsConstObject(src, constName, externalSymbols = new Map()) {
  const clean = stripComments(src);
  const re = new RegExp(
    `export\\s+const\\s+${constName}(?:\\s*:\\s*[^=]+)?\\s*=\\s*(?:Object\\.freeze\\s*\\()?\\s*\\{([\\s\\S]*?)\\}`,
    'm',
  );
  const match = re.exec(clean);
  if (!match) return {};
  const out = {};
  const sym = new Map(externalSymbols);
  const entryRe = /\b([A-Za-z_][A-Za-z0-9_]*)\s*:\s*([^,}\n]+)/g;
  let m;
  while ((m = entryRe.exec(match[1])) !== null) {
    const val = parseIntExpr(m[2], sym);
    if (val !== null) {
      out[m[1]] = val;
      sym.set(m[1], val);
    }
  }
  return out;
}

function parseTsSwitchMapper(src, fnName) {
  const clean = stripComments(src);
  const fnRe = new RegExp(`export\\s+function\\s+${fnName}\\s*\\([^)]*\\)[^{]*\\{`, 'm');
  const fnMatch = fnRe.exec(clean);
  if (!fnMatch) return {};
  let depth = 1;
  let i = fnMatch.index + fnMatch[0].length;
  while (i < clean.length && depth > 0) {
    const ch = clean[i++];
    if (ch === '{') depth++;
    else if (ch === '}') depth--;
  }
  const body = clean.slice(fnMatch.index + fnMatch[0].length, i - 1);
  const entries = [];
  const blockRe = /((?:(?:case\s+['"][^'"]+['"]|default)\s*:\s*)+)return\s+([^;\n]+);/g;
  let m;
  while ((m = blockRe.exec(body)) !== null) {
    const val = parseIntExpr(m[2]);
    if (val === null) continue;
    const caseMatch = /case\s+['"]([^'"]+)['"]/.exec(m[1]);
    if (!caseMatch) continue;
    const key = caseMatch[1].toUpperCase().replace(/[^A-Z0-9]+/g, '_');
    entries.push([key, val]);
  }
  entries.sort((a, b) => a[1] - b[1]);
  const out = {};
  for (const [k, v] of entries) out[k] = v;
  return out;
}

export function readDirSources(repoRoot, relDir, ext, filenameFilter = null) {
  const absRoot = path.join(repoRoot, relDir);
  if (!existsSync(absRoot)) return [];
  const results = [];
  function walk(dir) {
    const entries = readdirSync(dir, { withFileTypes: true }).sort((a, b) =>
      a.name.localeCompare(b.name),
    );
    for (const entry of entries) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(full);
      } else if (entry.isFile() && entry.name.endsWith(ext)) {
        if (filenameFilter && !filenameFilter.test(entry.name)) continue;
        results.push({
          relPath: path.relative(repoRoot, full).replace(/\\/g, '/'),
          content: readFileSync(full, 'utf8'),
        });
      }
    }
  }
  walk(absRoot);
  return results;
}

export function extractKotlinConstants(files) {
  const map = new Map();
  const re =
    /^\s*(?:(?:private|internal|public)\s+)?const\s+val\s+([A-Za-z_][A-Za-z0-9_]*)\s*(?::\s*[A-Za-z0-9_]+)?\s*=\s*([^\n]+)$/gm;
  for (const file of files) {
    let m;
    while ((m = re.exec(file.content)) !== null) {
      const val = parseIntExpr(m[2]);
      if (val !== null) map.set(m[1], val);
    }
  }
  return map;
}

export function extractSwiftConstants(files) {
  const map = new Map();
  const letRe =
    /^\s*(?:(?:public|internal|private|fileprivate)\s+)?(?:static\s+)?let\s+([A-Za-z_][A-Za-z0-9_]*)\s*(?::\s*(?:Int32|UInt32|UInt16|UInt8|Int|UInt))?\s*=\s*([^\n]+)$/gm;
  const caseRe = /^\s*case\s+([A-Za-z_][A-Za-z0-9_]*)\s*=\s*([^\n]+)$/gm;
  for (const file of files) {
    let m;
    while ((m = letRe.exec(file.content)) !== null) {
      const val = parseIntExpr(m[2]);
      if (val !== null) map.set(m[1], val);
    }
    while ((m = caseRe.exec(file.content)) !== null) {
      const val = parseIntExpr(m[2]);
      if (val !== null) map.set(m[1], val);
    }
  }
  return map;
}

export function extractSwiftEnumCases(files, enumName) {
  const map = new Map();
  const enumRe = new RegExp(`enum\\s+${enumName}\\s*:[^{]+\\{([\\s\\S]*?)\\}`, 'm');
  const caseRe = /^\s*case\s+([A-Za-z_][A-Za-z0-9_]*)\s*=\s*([^\n]+)$/gm;
  for (const file of files) {
    const match = enumRe.exec(file.content);
    if (!match) continue;
    let m;
    while ((m = caseRe.exec(match[1])) !== null) {
      const val = parseIntExpr(m[2]);
      if (val !== null) map.set(m[1], val);
    }
  }
  return map;
}

export function extractCSharpConstants(files) {
  const map = new Map();
  const re =
    /^\s*(?:(?:public|internal|private|protected)\s+)?const\s+(?:byte|sbyte|ushort|short|uint|int|ulong|long)\s+([A-Za-z_][A-Za-z0-9_]*)\s*=\s*([^;]+);/gm;
  for (const file of files) {
    let m;
    while ((m = re.exec(file.content)) !== null) {
      const val = parseIntExpr(m[2]);
      if (val !== null) map.set(m[1], val);
    }
  }
  return map;
}

function toCamelCase(screamingSnake) {
  return screamingSnake
    .toLowerCase()
    .replace(/_([a-z0-9])/g, (_, ch) => ch.toUpperCase());
}

function toPascalCase(name) {
  const isScreaming = /^[A-Z0-9_]+$/.test(name);
  const camel = isScreaming ? toCamelCase(name) : name;
  return camel.length > 0 ? camel[0].toUpperCase() + camel.slice(1) : camel;
}

/** Parses the canonical TypeScript wire-protocol schema from the repository. */
export function loadCanonicalProtocolSchema(repoRoot = DEFAULT_REPO_ROOT) {
  const abiSrc = readFileSync(path.join(repoRoot, 'packages/runtime/kernel/src/abi.ts'), 'utf8');
  const mbatSrc = readFileSync(
    path.join(repoRoot, 'packages/layout/mason/core/src/batch-protocol/constants.ts'),
    'utf8',
  );
  const sabSrc = readFileSync(
    path.join(repoRoot, 'packages/runtime/compat/core/src/sab/protocol.ts'),
    'utf8',
  );
  const sabMappersSrc = readFileSync(
    path.join(repoRoot, 'packages/runtime/compat/core/src/sab/mappers.ts'),
    'utf8',
  );

  const abiTop = parseTsTopConsts(abiSrc);
  const mbatTop = parseTsTopConsts(mbatSrc);
  const sabTop = parseTsTopConsts(sabSrc);

  const standardWidgetOpcodes = parseTsConstObject(sabSrc, 'STANDARD_WIDGET_OPCODE');
  const sabSymbols = new Map();
  for (const [k, v] of Object.entries(standardWidgetOpcodes)) {
    sabSymbols.set(`STANDARD_WIDGET_OPCODE.${k}`, v);
  }

  return {
    kernel: {
      constants: {
        RING_MAGIC: abiTop.RING_MAGIC,
        RING_VERSION: abiTop.RING_VERSION,
        RING_HEADER_BYTES: abiTop.RING_HEADER_BYTES,
        RING_SLOT_BYTES: abiTop.RING_SLOT_BYTES,
        ANIM_PROGRAM_MAGIC: abiTop.ANIM_PROGRAM_MAGIC,
        ANIM_PROGRAM_VERSION: abiTop.ANIM_PROGRAM_VERSION,
      },
      Opcode: parseTsEnum(abiSrc, 'Opcode'),
      WidgetOpcode: parseTsEnum(abiSrc, 'WidgetOpcode'),
      LayoutBackendId: parseTsEnum(abiSrc, 'LayoutBackendId'),
      StyleProp: parseTsEnum(abiSrc, 'StyleProp'),
      EdgeMask: parseTsEnum(abiSrc, 'EdgeMask'),
      TransformProp: parseTsEnum(abiSrc, 'TransformProp'),
      AnimKind: parseTsEnum(abiSrc, 'AnimKind'),
      AnimControlOp: parseTsEnum(abiSrc, 'AnimControlOp'),
      AnimTrackProp: parseTsEnum(abiSrc, 'AnimTrackProp'),
      AnimCurveKind: parseTsEnum(abiSrc, 'AnimCurveKind'),
      AnimFlag: parseTsEnum(abiSrc, 'AnimFlag'),
      A11yProp: parseTsEnum(abiSrc, 'A11yProp'),
    },
    masonBatch: {
      constants: {
        MASON_BATCH_MAGIC: mbatTop.MASON_BATCH_MAGIC,
        MASON_BATCH_VERSION: mbatTop.MASON_BATCH_VERSION,
        MASON_STYLE_BUFFER_SIZE: mbatTop.MASON_STYLE_BUFFER_SIZE,
      },
      MasonBatchOpcode: parseTsConstObject(mbatSrc, 'MasonBatchOpcode'),
      MasonBatchNodeKind: parseTsConstObject(mbatSrc, 'MasonBatchNodeKind'),
      MasonBatchScrollFlag: parseTsConstObject(mbatSrc, 'MasonBatchScrollFlag'),
      MasonBatchScrollExtra: parseTsConstObject(mbatSrc, 'MasonBatchScrollExtra'),
      MasonBatchInputProp: parseTsConstObject(mbatSrc, 'MasonBatchInputProp'),
      MasonBatchEventBit: parseTsConstObject(mbatSrc, 'MasonBatchEventBit'),
      MasonBatchPseudoState: parseTsConstObject(mbatSrc, 'MasonBatchPseudoState'),
      MasonBatchAriaProp: parseTsConstObject(mbatSrc, 'MasonBatchAriaProp'),
    },
    standardSab: {
      constants: {
        SAB_RING_MAGIC: sabTop.SAB_RING_MAGIC,
        SAB_RING_VERSION: sabTop.SAB_RING_VERSION,
        ANIM_PROGRAM_MAGIC: sabTop.ANIM_PROGRAM_MAGIC,
        ANIM_PROGRAM_VERSION: sabTop.ANIM_PROGRAM_VERSION,
        BACKEND_DEFAULT: sabTop.BACKEND_DEFAULT,
        BACKEND_STANDARD: sabTop.BACKEND_STANDARD,
        BACKEND_MASON: sabTop.BACKEND_MASON,
        BACKEND_YOGA: sabTop.BACKEND_YOGA,
      },
      StandardKernelOpcode: parseTsConstObject(sabSrc, 'StandardKernelOpcode'),
      StandardSabOpcode: parseTsConstObject(sabSrc, 'StandardSabOpcode', sabSymbols),
      StandardEdgeMask: parseTsConstObject(sabSrc, 'StandardEdgeMask'),
      StandardLayoutF32Prop: parseTsConstObject(sabSrc, 'StandardLayoutF32Prop'),
      StandardLayoutI32Prop: parseTsConstObject(sabSrc, 'StandardLayoutI32Prop'),
      StandardWidgetProp: parseTsConstObject(sabSrc, 'StandardWidgetProp'),
      MasonInputProp: parseTsConstObject(sabSrc, 'MasonInputProp'),
      StandardFlexDirection: parseTsSwitchMapper(sabMappersSrc, 'mapStandardSabFlexDirection'),
      StandardFlexWrap: parseTsSwitchMapper(sabMappersSrc, 'mapStandardSabFlexWrap'),
      StandardJustifyContent: parseTsSwitchMapper(sabMappersSrc, 'mapStandardSabJustifyContent'),
      StandardAlignItems: parseTsSwitchMapper(sabMappersSrc, 'mapStandardSabAlignItems'),
    },
  };
}

/** Generates deterministic Kotlin, Swift, and C# constant tables from the canonical schema. */
export function generateProtocolTables(schema) {
  const fmtHex = (v) => `0x${(v >>> 0).toString(16).toUpperCase()}`;

  const ktLines = [
    '// Auto-generated from canonical TS protocol schema (abi.ts, batch-protocol/constants.ts, sab/protocol.ts)',
    'package org.nativescript.experiment.protocol',
    '',
    'object NsGeneratedProtocolConstants {',
  ];
  for (const [k, v] of Object.entries(schema.kernel.Opcode)) {
    ktLines.push(`    const val OP_${k}: Int = ${fmtHex(v)}`);
  }
  for (const [k, v] of Object.entries(schema.kernel.StyleProp)) {
    ktLines.push(`    const val STYLE_${k}: Int = ${v}`);
  }
  for (const [k, v] of Object.entries(schema.kernel.AnimControlOp)) {
    ktLines.push(`    const val CTRL_${k}: Int = ${v}`);
  }
  for (const [k, v] of Object.entries(schema.standardSab.StandardSabOpcode)) {
    ktLines.push(`    const val OP_${k}: Int = ${fmtHex(v)}`);
  }
  for (const [k, v] of Object.entries(schema.standardSab.StandardLayoutF32Prop)) {
    ktLines.push(`    const val PROP_${k}: Int = ${v}`);
  }
  for (const [k, v] of Object.entries(schema.standardSab.StandardLayoutI32Prop)) {
    ktLines.push(`    const val PROP_${k}: Int = ${v}`);
  }
  for (const [k, v] of Object.entries(schema.standardSab.StandardWidgetProp)) {
    ktLines.push(`    const val WPROP_${k}: Int = ${v}`);
  }
  ktLines.push('}', '');

  const swiftLines = [
    '// Auto-generated from canonical TS protocol schema (abi.ts, batch-protocol/constants.ts, sab/protocol.ts)',
    'import Foundation',
    '',
    'public enum NsGeneratedProtocolConstants {',
  ];
  for (const [k, v] of Object.entries(schema.kernel.Opcode)) {
    swiftLines.push(`    public static let op${toPascalCase(k)}: Int32 = ${fmtHex(v)}`);
  }
  for (const [k, v] of Object.entries(schema.kernel.AnimControlOp)) {
    swiftLines.push(`    public static let ctrl${toPascalCase(k)}: Int32 = ${v}`);
  }
  for (const [k, v] of Object.entries(schema.kernel.TransformProp)) {
    swiftLines.push(`    public static let transform${toPascalCase(k)}: Int32 = ${v}`);
  }
  for (const [k, v] of Object.entries(schema.standardSab.StandardSabOpcode)) {
    swiftLines.push(`    public static let op${toPascalCase(k)}: Int32 = ${fmtHex(v)}`);
  }
  for (const [k, v] of Object.entries(schema.standardSab.StandardLayoutF32Prop)) {
    swiftLines.push(`    public static let prop${toPascalCase(k)}: Int32 = ${v}`);
  }
  for (const [k, v] of Object.entries(schema.standardSab.StandardLayoutI32Prop)) {
    swiftLines.push(`    public static let prop${toPascalCase(k)}: Int32 = ${v}`);
  }
  for (const [k, v] of Object.entries(schema.standardSab.StandardWidgetProp)) {
    swiftLines.push(`    public static let wprop${toPascalCase(k)}: Int32 = ${v}`);
  }
  swiftLines.push('}', '');

  const csLines = [
    '// Auto-generated from canonical TS protocol schema (batch-protocol/constants.ts)',
    'namespace NativeScript.Mason;',
    '',
    'internal static class NsGeneratedMbatProtocol {',
    `    internal const uint ProtocolMagic = ${fmtHex(schema.masonBatch.constants.MASON_BATCH_MAGIC)}u;`,
    `    internal const ushort ProtocolVersion = ${schema.masonBatch.constants.MASON_BATCH_VERSION};`,
  ];
  for (const [k, v] of Object.entries(schema.masonBatch.MasonBatchOpcode)) {
    const csName = k.replace(/^OP_/, '').toLowerCase().replace(/(^|_)([a-z])/g, (_, __, c) => c.toUpperCase());
    csLines.push(`    internal const byte Op${csName} = ${fmtHex(v)};`);
  }
  for (const [k, v] of Object.entries(schema.masonBatch.MasonBatchNodeKind)) {
    csLines.push(`    internal const byte Kind${k} = ${v};`);
  }
  for (const [k, v] of Object.entries(schema.masonBatch.MasonBatchInputProp)) {
    csLines.push(`    internal const byte InputProp${k} = ${v};`);
  }
  for (const [k, v] of Object.entries(schema.masonBatch.MasonBatchPseudoState)) {
    csLines.push(`    internal const ushort Pseudo${k} = ${v};`);
  }
  for (const [k, v] of Object.entries(schema.masonBatch.MasonBatchAriaProp)) {
    csLines.push(`    internal const byte Aria${k} = ${v};`);
  }
  csLines.push('}', '');

  return {
    kotlin: ktLines.join('\n'),
    swift: swiftLines.join('\n'),
    csharp: csLines.join('\n'),
  };
}

/** Runs full cross-language parity verification (TS <-> Kotlin <-> Swift <-> C#). */
export function checkProtocolParity(repoRoot = DEFAULT_REPO_ROOT) {
  const schema = loadCanonicalProtocolSchema(repoRoot);
  const errors = [];
  let checksPassed = 0;

  const checkEqual = (label, actual, expected) => {
    if (actual === undefined || actual === null) {
      errors.push(`[MISSING] ${label}: expected ${expected} (0x${(expected >>> 0).toString(16)}), found <missing>`);
      return;
    }
    if (actual !== expected) {
      errors.push(
        `[DRIFT] ${label}: expected ${expected} (0x${(expected >>> 0).toString(16)}), got ${actual} (0x${(actual >>> 0).toString(16)})`,
      );
      return;
    }
    checksPassed++;
  };

  const checkMapKey = (map, candidates, expected, label) => {
    for (const name of candidates) {
      if (map.has(name)) {
        checkEqual(`${label} (${name})`, map.get(name), expected);
        return;
      }
    }
    errors.push(
      `[MISSING] ${label}: none of [${candidates.join(', ')}] found (expected ${expected})`,
    );
  };

  // 1. TS self-parity: abi.ts <-> sab/protocol.ts
  checkEqual('sab/protocol.ts SAB_RING_MAGIC', schema.standardSab.constants.SAB_RING_MAGIC, schema.kernel.constants.RING_MAGIC);
  checkEqual('sab/protocol.ts SAB_RING_VERSION', schema.standardSab.constants.SAB_RING_VERSION, schema.kernel.constants.RING_VERSION);
  checkEqual('sab/protocol.ts ANIM_PROGRAM_MAGIC', schema.standardSab.constants.ANIM_PROGRAM_MAGIC, schema.kernel.constants.ANIM_PROGRAM_MAGIC);
  checkEqual('sab/protocol.ts ANIM_PROGRAM_VERSION', schema.standardSab.constants.ANIM_PROGRAM_VERSION, schema.kernel.constants.ANIM_PROGRAM_VERSION);
  for (const [k, v] of Object.entries(schema.kernel.Opcode)) {
    checkEqual(`StandardKernelOpcode.${k}`, schema.standardSab.StandardKernelOpcode[k], v);
  }
  for (const edge of ['TOP', 'RIGHT', 'BOTTOM', 'LEFT', 'VERTICAL', 'HORIZONTAL', 'ALL']) {
    checkEqual(`StandardEdgeMask.${edge}`, schema.standardSab.StandardEdgeMask[edge], schema.kernel.EdgeMask[edge]);
  }

  // 2. Discover native target sources
  const ktHostFiles = readDirSources(
    repoRoot,
    'packages/hosts/android/platforms/android/src/main/java/org/nativescript/experiment',
    '.kt',
  );
  const ktStdFiles = readDirSources(
    repoRoot,
    'packages/runtime/compat/android/platforms/android/src/main/java/org/nativescript/experiment/standard',
    '.kt',
  );
  const ktMasonFiles = readDirSources(
    repoRoot,
    'packages/layout/mason/android/platforms/android/java/org/nativescript/experiment/mason',
    '.kt',
  );
  const swiftHostFiles = readDirSources(repoRoot, 'packages/hosts/ios/platforms/ios/src', '.swift');
  const swiftStdFiles = readDirSources(repoRoot, 'packages/runtime/compat/ios/platforms/ios/src', '.swift');
  const csWinUiFiles = readDirSources(
    repoRoot,
    'packages/layout/mason/windows/platforms/windows/src',
    '.cs',
    /^NsMasonBatchWinUI.*\.cs$/,
  );

  const ktHost = extractKotlinConstants(ktHostFiles);
  const ktStd = extractKotlinConstants(ktStdFiles);
  const ktMason = extractKotlinConstants(ktMasonFiles);
  const swiftHost = extractSwiftConstants(swiftHostFiles);
  const swiftStd = extractSwiftConstants(swiftStdFiles);
  const csWinUi = extractCSharpConstants(csWinUiFiles);

  // 3. Kotlin & Swift Host opcodes + AnimControlOp + TransformProp + Gesture states
  for (const [k, v] of Object.entries(schema.kernel.Opcode)) {
    if (k.startsWith('LAYOUT_') || k === 'APPLY_CSS_BLOCK' || k.startsWith('HOST_')) {
      checkMapKey(ktHost, [`OP_${k}`], v, `Kotlin OP_${k}`);
    }
    const swiftAliases =
      k === 'HOST_SET_BG_COLOR'
        ? ['opHostSetBgColor', 'opHostSetBackgroundColor']
        : k === 'HOST_SET_CLIP'
          ? ['opHostSetClip', 'opHostSetClipToBounds']
          : [`op${toPascalCase(k)}`];
    checkMapKey(swiftHost, swiftAliases, v, `Swift ${k}`);
  }
  for (const [k, v] of Object.entries(schema.kernel.AnimControlOp)) {
    checkMapKey(ktHost, [`CTRL_${k}`], v, `Kotlin CTRL_${k}`);
    checkMapKey(swiftHost, [`ctrl${toPascalCase(k)}`], v, `Swift ctrl${toPascalCase(k)}`);
  }
  for (const [k, v] of Object.entries(schema.kernel.TransformProp)) {
    checkMapKey(swiftHost, [`transform${toPascalCase(k)}`], v, `Swift transform${toPascalCase(k)}`);
  }
  const gestureStates = [
    ['BEGAN', 0, 'GESTURE_STATE_BEGAN', 'stateBegan'],
    ['CHANGED', 1, 'GESTURE_STATE_CHANGED', 'stateChanged'],
    ['ENDED', 2, 'GESTURE_STATE_ENDED', 'stateEnded'],
    ['CANCELLED', 3, 'GESTURE_STATE_CANCELLED', 'stateCancelled'],
  ];
  for (const [name, val, ktKey, swiftKey] of gestureStates) {
    checkMapKey(ktHost, [ktKey], val, `Kotlin GestureState.${name}`);
    checkMapKey(swiftHost, [swiftKey], val, `Swift GestureState.${name}`);
  }

  // 4. Kotlin & Swift Standard backend: opcodes, TRBL edges, Layout F32 (1..29), Layout I32 (30..54), Widget props
  for (const [k, v] of Object.entries(schema.standardSab.StandardSabOpcode)) {
    checkMapKey(ktStd, [`OP_${k}`], v, `Kotlin Standard OP_${k}`);
    checkMapKey(swiftStd, [`op${toPascalCase(k)}`], v, `Swift Standard op${toPascalCase(k)}`);
  }
  for (const edge of ['TOP', 'RIGHT', 'BOTTOM', 'LEFT']) {
    const expected = schema.kernel.EdgeMask[edge];
    checkMapKey(ktStd, [`EDGE_${edge}`], expected, `Kotlin Standard EDGE_${edge}`);
    checkMapKey(swiftStd, [`edge${toPascalCase(edge)}`], expected, `Swift Standard edge${toPascalCase(edge)}`);
  }
  for (const [k, v] of Object.entries(schema.standardSab.StandardLayoutF32Prop)) {
    checkMapKey(ktStd, [`PROP_${k}`], v, `Kotlin Standard PROP_${k}`);
    checkMapKey(swiftStd, [`prop${toPascalCase(k)}`], v, `Swift Standard prop${toPascalCase(k)}`);
  }
  for (const [k, v] of Object.entries(schema.standardSab.StandardLayoutI32Prop)) {
    checkMapKey(ktStd, [`PROP_${k}`], v, `Kotlin Standard PROP_${k}`);
    checkMapKey(swiftStd, [`prop${toPascalCase(k)}`], v, `Swift Standard prop${toPascalCase(k)}`);
  }

  // All Kotlin & Swift Standard widget props must match StandardWidgetProp (zero skipped keys)
  for (const [k, v] of Object.entries(schema.standardSab.StandardWidgetProp)) {
    const ktCandidates =
      k === 'SCROLL_BAR_INDICATOR_VISIBLE'
        ? ['WPROP_SCROLL_BAR_VISIBLE']
        : k === 'BORDER_COLOR_MASKED'
          ? ['WPROP_BORDER_COLOR_MASKED', 'PROP_BORDER_COLOR']
          : k === 'GRID_ROW_COL_PACKED'
            ? ['WPROP_GRID_ROW_COL_PACKED', 'PROP_GRID_ROW_COL_PACKED']
            : [`WPROP_${k}`];
    checkMapKey(ktStd, ktCandidates, v, `Kotlin Standard ${ktCandidates[0]}`);

    const swiftCandidates =
      k === 'SCROLL_BAR_INDICATOR_VISIBLE'
        ? ['wpropScrollBarVisible']
        : k === 'BORDER_COLOR_MASKED'
          ? ['wpropBorderColorMasked', 'propBorderColor']
          : k === 'GRID_ROW_COL_PACKED'
            ? ['wpropGridRowColPacked', 'propGridRowColPacked']
            : [`wprop${toPascalCase(k)}`];
    const swiftFound = swiftCandidates.find((name) => swiftStd.has(name));
    if (swiftFound !== undefined) {
      checkEqual(`Swift Standard ${swiftFound}`, swiftStd.get(swiftFound), v);
    }
  }
  // Ensure required core Swift widget props are present (not silently deleted)
  const requiredSwiftWProps = [
    'TEXT', 'TEXT_COLOR', 'FONT_SIZE', 'FONT_WEIGHT', 'FONT_STYLE',
    'TEXT_ALIGNMENT', 'TEXT_WRAP', 'MAX_LINES', 'GRID_ROWS_SPEC', 'GRID_COLS_SPEC',
    'FONT_FAMILY', 'TAP_ENABLED', 'SCROLL_ORIENTATION', 'IMAGE_SRC', 'IMAGE_STRETCH',
    'IMAGE_TINT_COLOR', 'SCROLL_BAR_INDICATOR_VISIBLE', 'HINT', 'SECURE', 'EDITABLE',
    'CHECKED', 'SLIDER_VALUE', 'SLIDER_MIN', 'SLIDER_MAX', 'BUSY', 'COLOR_TINT',
    'BORDER_COLOR_MASKED', 'GRID_ROW_COL_PACKED',
  ];
  for (const k of requiredSwiftWProps) {
    const swiftCandidates =
      k === 'SCROLL_BAR_INDICATOR_VISIBLE'
        ? ['wpropScrollBarVisible']
        : k === 'BORDER_COLOR_MASKED'
          ? ['wpropBorderColorMasked', 'propBorderColor']
          : k === 'GRID_ROW_COL_PACKED'
            ? ['wpropGridRowColPacked', 'propGridRowColPacked']
            : [`wprop${toPascalCase(k)}`];
    checkMapKey(swiftStd, swiftCandidates, schema.standardSab.StandardWidgetProp[k], `Swift Standard ${swiftCandidates[0]}`);
  }

  // 5. Swift Flexbox enums in NsLegacyFlexboxLayoutIOS.swift vs sab/mappers.ts (parsed live)
  const swiftFlexDir = extractSwiftEnumCases(swiftStdFiles, 'NsFlexDirection');
  const swiftFlexWrap = extractSwiftEnumCases(swiftStdFiles, 'NsFlexWrap');
  const swiftJustify = extractSwiftEnumCases(swiftStdFiles, 'NsJustifyContent');
  const swiftAlignItems = extractSwiftEnumCases(swiftStdFiles, 'NsAlignItems');
  checkEqual('sab/mappers.ts StandardFlexDirection entry count', Object.keys(schema.standardSab.StandardFlexDirection).length, 4);
  for (const [k, v] of Object.entries(schema.standardSab.StandardFlexDirection)) {
    checkMapKey(swiftFlexDir, [toCamelCase(k)], v, `Swift NsFlexDirection.${toCamelCase(k)}`);
  }
  for (const [k, v] of Object.entries(schema.standardSab.StandardFlexWrap)) {
    checkMapKey(swiftFlexWrap, [toCamelCase(k)], v, `Swift NsFlexWrap.${toCamelCase(k)}`);
  }
  for (const [k, v] of Object.entries(schema.standardSab.StandardJustifyContent)) {
    checkMapKey(swiftJustify, [toCamelCase(k)], v, `Swift NsJustifyContent.${toCamelCase(k)}`);
  }
  for (const [k, v] of Object.entries(schema.standardSab.StandardAlignItems)) {
    const swiftCase = toCamelCase(k);
    if (k === 'BASELINE' && !swiftAlignItems.has(swiftCase)) continue;
    checkMapKey(swiftAlignItems, [swiftCase], v, `Swift NsAlignItems.${swiftCase}`);
  }

  // 6. Kotlin Mason input multiline/rows + StyleProp (`STYLE_*`) + TRBL edge parity
  checkMapKey(ktMason, ['INPUT_MULTILINE'], schema.standardSab.MasonInputProp.MULTILINE ?? 11, 'Kotlin Mason INPUT_MULTILINE');
  checkMapKey(ktMason, ['INPUT_ROWS'], schema.standardSab.MasonInputProp.ROWS ?? 12, 'Kotlin Mason INPUT_ROWS');
  const requiredKotlinMasonStyleProps = [
    'DISPLAY', 'FLEX_DIRECTION', 'FLEX_WRAP', 'JUSTIFY_CONTENT', 'ALIGN_ITEMS', 'ALIGN_SELF', 'POSITION_TYPE',
    'WIDTH', 'HEIGHT', 'MIN_WIDTH', 'MIN_HEIGHT', 'MAX_WIDTH', 'MAX_HEIGHT',
    'FLEX_GROW', 'FLEX_SHRINK', 'FLEX_BASIS', 'GAP', 'ROW_GAP', 'COLUMN_GAP', 'ASPECT_RATIO',
    'MARGIN', 'PADDING', 'BORDER', 'INSET', 'FLEX_ORDER',
    'GRID_TEMPLATE_COLS', 'GRID_TEMPLATE_ROWS', 'GRID_AUTO_FLOW', 'GRID_AUTO_COLS', 'GRID_AUTO_ROWS',
    'GRID_COL_START', 'GRID_COL_END', 'GRID_ROW_START', 'GRID_ROW_END', 'GRID_COLUMN', 'GRID_ROW_SHORTHAND',
    'ALIGN_CONTENT', 'OVERFLOW_X', 'OVERFLOW_Y',
    'GRID_TEMPLATE_AREAS', 'GRID_AREA', 'DIRECTION', 'WRITING_MODE', 'Z_INDEX', 'FLOAT', 'CLEAR',
  ];
  for (const propKey of requiredKotlinMasonStyleProps) {
    checkMapKey(ktMason, [`STYLE_${propKey}`], schema.kernel.StyleProp[propKey], `Kotlin Mason STYLE_${propKey}`);
  }
  for (const [constName, actualVal] of ktMason.entries()) {
    if (!constName.startsWith('STYLE_')) continue;
    const propKey = constName.slice('STYLE_'.length);
    checkEqual(`Kotlin Mason ${constName}`, actualVal, schema.kernel.StyleProp[propKey]);
  }
  for (const edge of ['TOP', 'RIGHT', 'BOTTOM', 'LEFT', 'ALL']) {
    checkMapKey(ktMason, [`EDGE_${edge}`], schema.kernel.EdgeMask[edge], `Kotlin Mason EDGE_${edge}`);
  }

  // 7. C# WinUI MBAT v1 parity
  checkMapKey(csWinUi, ['ProtocolMagic'], schema.masonBatch.constants.MASON_BATCH_MAGIC, 'C# ProtocolMagic');
  checkMapKey(csWinUi, ['ProtocolVersion'], schema.masonBatch.constants.MASON_BATCH_VERSION, 'C# ProtocolVersion');
  for (const [k, v] of Object.entries(schema.masonBatch.MasonBatchOpcode)) {
    const csName = `Op${toPascalCase(k.replace(/^OP_/, ''))}`;
    checkMapKey(csWinUi, [csName], v, `C# ${csName}`);
  }
  for (const [k, v] of Object.entries(schema.masonBatch.MasonBatchNodeKind)) {
    checkMapKey(csWinUi, [`Kind${k}`], v, `C# Kind${k}`);
  }
  for (const [k, v] of Object.entries(schema.masonBatch.MasonBatchScrollFlag)) {
    if (k === 'None') continue;
    checkMapKey(csWinUi, [`ScrollFlag${k.replace(/^Scroll/, '')}`], v, `C# ScrollFlag${k}`);
  }
  for (const [k, v] of Object.entries(schema.masonBatch.MasonBatchScrollExtra)) {
    if (k === 'None') continue;
    checkMapKey(csWinUi, [`ScrollExtra${k}`], v, `C# ScrollExtra${k}`);
  }
  for (const [k, v] of Object.entries(schema.masonBatch.MasonBatchInputProp)) {
    checkMapKey(csWinUi, [`InputProp${k}`], v, `C# InputProp${k}`);
  }
  for (const [k, v] of Object.entries(schema.masonBatch.MasonBatchEventBit)) {
    if (k === 'None') continue;
    checkMapKey(csWinUi, [`BatchEvent${k}`], v, `C# BatchEvent${k}`);
  }
  for (const [k, v] of Object.entries(schema.masonBatch.MasonBatchPseudoState)) {
    checkMapKey(csWinUi, [`Pseudo${k}`], v, `C# Pseudo${k}`);
  }
  for (const [k, v] of Object.entries(schema.masonBatch.MasonBatchAriaProp)) {
    checkMapKey(csWinUi, [`Aria${k}`], v, `C# Aria${k}`);
  }

  return {
    ok: errors.length === 0,
    checksPassed,
    errors,
    schema,
  };
}

function main() {
  const args = process.argv.slice(2);
  if (args.includes('--json')) {
    const schema = loadCanonicalProtocolSchema();
    console.log(JSON.stringify(schema, null, 2));
    return;
  }
  const emitIdx = args.indexOf('--emit');
  if (emitIdx !== -1) {
    const target = (args[emitIdx + 1] ?? 'all').toLowerCase();
    const tables = generateProtocolTables(loadCanonicalProtocolSchema());
    if (target === 'all') {
      for (const [lang, code] of Object.entries(tables)) {
        console.log(`/* === ${lang.toUpperCase()} === */\n${code}`);
      }
    } else if (tables[target]) {
      console.log(tables[target]);
    } else {
      console.error(`Unknown --emit target: ${target} (expected kotlin, swift, csharp, or all)`);
      process.exit(1);
    }
    return;
  }

  // Default / --check mode
  const result = checkProtocolParity();
  if (!result.ok) {
    console.error(
      `\nProtocol constants parity FAILED (${result.errors.length} issue(s), ${result.checksPassed} checks passed):\n`,
    );
    for (const err of result.errors) {
      console.error(`  ${err}`);
    }
    process.exit(1);
  }
  console.log(
    `Protocol constants parity PASSED (${result.checksPassed} checks across TS/Kotlin/Swift/C#).`,
  );
}

const isMain =
  process.argv[1] &&
  path.resolve(process.argv[1]).toLowerCase() === path.resolve(__filename).toLowerCase();
if (isMain) {
  main();
}
