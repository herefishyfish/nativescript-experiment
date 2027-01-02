import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  ANIM_PROGRAM_MAGIC as KERNEL_ANIM_PROGRAM_MAGIC,
  ANIM_PROGRAM_VERSION as KERNEL_ANIM_PROGRAM_VERSION,
  AnimControlOp as KernelAnimControlOp,
  AnimCurveKind as KernelAnimCurveKind,
  AnimFlag as KernelAnimFlag,
  AnimKind as KernelAnimKind,
  AnimTrackProp as KernelAnimTrackProp,
  EdgeMask as KernelEdgeMask,
  LayoutBackendId as KernelLayoutBackendId,
  Opcode as KernelOpcode,
  RING_MAGIC as KERNEL_RING_MAGIC,
  RING_VERSION as KERNEL_RING_VERSION,
  TransformProp as KernelTransformProp,
} from '@ns-experiment/kernel';
import {
  MASON_BATCH_MAGIC,
  MASON_BATCH_VERSION,
  MasonBatchAriaProp,
  MasonBatchEventMask,
  MasonBatchInputProp,
  MasonBatchNodeKind,
  MasonBatchOpcode,
  MasonBatchScrollExtra,
  MasonBatchScrollFlag,
} from '../../../layout/mason/core/src/batch-protocol.js';
import {
  ANIM_PROGRAM_MAGIC as SAB_ANIM_PROGRAM_MAGIC,
  ANIM_PROGRAM_VERSION as SAB_ANIM_PROGRAM_VERSION,
  AnimControlOp as SabAnimControlOp,
  AnimCurveKind as SabAnimCurveKind,
  AnimFlag as SabAnimFlag,
  AnimKind as SabAnimKind,
  AnimTrackProp as SabAnimTrackProp,
  BACKEND_DEFAULT,
  BACKEND_MASON,
  BACKEND_STANDARD,
  BACKEND_YOGA,
  SAB_RING_MAGIC,
  SAB_RING_VERSION,
  StandardEdgeMask,
  StandardKernelOpcode,
  StandardLayoutF32Prop,
  StandardLayoutI32Prop,
  StandardSabOpcode,
  StandardWidgetProp,
  TransformProp as SabTransformProp,
} from '../../../runtime/compat/core/src/sab/protocol.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '../../../..');

interface SourceFile {
  readonly relPath: string;
  readonly content: string;
}

/**
 * Recursively discovers all files with extension `ext` under `relDir` (sorted deterministically)
 * so split native files (e.g. `NsStandardBackend*.kt`, `NsMasonKitBackend*.kt`, `NsMasonBatchWinUI*.cs`)
 * are automatically scanned without hardcoding single filenames.
 */
function readDirSources(relDir: string, ext: string, filenameFilter?: RegExp): SourceFile[] {
  const absRoot = path.join(REPO_ROOT, relDir);
  if (!existsSync(absRoot)) return [];
  const results: SourceFile[] = [];

  function walk(dir: string): void {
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
          relPath: path.relative(REPO_ROOT, full).replace(/\\/g, '/'),
          content: readFileSync(full, 'utf8'),
        });
      }
    }
  }

  walk(absRoot);
  return results;
}

/**
 * Evaluates simple integer constant expressions used in Kotlin, Swift, and C# source files:
 * decimal, hex (`0x...`), shift (`<<`, `shl`), bitwise OR (`|`, `or`), parentheses, and type suffixes (`u`, `U`, `L`, `.toInt()`).
 */
function parseIntExpr(raw: string): number | null {
  const cleaned = raw
    .replace(/\/\/.*$/m, '')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/\.toInt\(\)/g, '')
    .replace(/\bshl\b/g, '<<')
    .replace(/\bor\b/g, '|')
    .replace(/(0x[0-9a-fA-F_]+|\b\d[\d_]*)[uUlL]+\b/g, '$1')
    .replace(/_/g, '')
    .trim();

  if (!cleaned) return null;

  // Reject anything that isn't integer literals, whitespace, parentheses, |, <<, or unary -
  if (!/^[\s()|<<\-0-9a-fA-FxX]+$/.test(cleaned)) {
    return null;
  }

  let pos = 0;
  const skipWs = () => {
    while (pos < cleaned.length && /\s/.test(cleaned[pos]!)) pos++;
  };

  const parsePrimary = (): number | null => {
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
      return sign * Number.parseInt(hexMatch[1]!, 16);
    }
    const decMatch = /^(\d+)/.exec(rest);
    if (decMatch) {
      pos += decMatch[0].length;
      return sign * Number.parseInt(decMatch[1]!, 10);
    }
    return null;
  };

  const parseShift = (): number | null => {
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

  const parseOr = (): number | null => {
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
  if (value === null || pos !== cleaned.length) return null;
  return value;
}

/** Extracts `const val NAME = <expr>` from Kotlin source files. */
function extractKotlinConstants(files: readonly SourceFile[]): Map<string, number> {
  const map = new Map<string, number>();
  const re =
    /^\s*(?:(?:private|internal|public)\s+)?const\s+val\s+([A-Za-z_][A-Za-z0-9_]*)\s*(?::\s*[A-Za-z0-9_]+)?\s*=\s*([^\n]+)$/gm;
  for (const file of files) {
    let m: RegExpExecArray | null;
    while ((m = re.exec(file.content)) !== null) {
      const val = parseIntExpr(m[2]!);
      if (val !== null) {
        map.set(m[1]!, val);
      }
    }
  }
  return map;
}

/** Extracts `static let name = <expr>` / `case name = <expr>` from Swift source files. */
function extractSwiftConstants(files: readonly SourceFile[]): Map<string, number> {
  const map = new Map<string, number>();
  const letRe =
    /^\s*(?:(?:public|internal|private|fileprivate)\s+)?(?:static\s+)?let\s+([A-Za-z_][A-Za-z0-9_]*)\s*(?::\s*(?:Int32|UInt32|UInt16|UInt8|Int|UInt))?\s*=\s*([^\n]+)$/gm;
  const caseRe = /^\s*case\s+([A-Za-z_][A-Za-z0-9_]*)\s*=\s*([^\n]+)$/gm;
  for (const file of files) {
    let m: RegExpExecArray | null;
    while ((m = letRe.exec(file.content)) !== null) {
      const val = parseIntExpr(m[2]!);
      if (val !== null) {
        map.set(m[1]!, val);
      }
    }
    while ((m = caseRe.exec(file.content)) !== null) {
      const val = parseIntExpr(m[2]!);
      if (val !== null) {
        map.set(m[1]!, val);
      }
    }
  }
  return map;
}

/** Extracts `const <type> Name = <expr>;` from C# source files. */
function extractCSharpConstants(files: readonly SourceFile[]): Map<string, number> {
  const map = new Map<string, number>();
  const re =
    /^\s*(?:(?:public|internal|private|protected)\s+)?const\s+(?:byte|sbyte|ushort|short|uint|int|ulong|long)\s+([A-Za-z_][A-Za-z0-9_]*)\s*=\s*([^;]+);/gm;
  for (const file of files) {
    let m: RegExpExecArray | null;
    while ((m = re.exec(file.content)) !== null) {
      const val = parseIntExpr(m[2]!);
      if (val !== null) {
        map.set(m[1]!, val);
      }
    }
  }
  return map;
}

function pickConst(
  constants: ReadonlyMap<string, number>,
  candidates: readonly string[],
): { name: string; value: number } | undefined {
  for (const name of candidates) {
    const val = constants.get(name);
    if (val !== undefined) {
      return { name, value: val };
    }
  }
  return undefined;
}

function expectConstEqual(
  constants: ReadonlyMap<string, number>,
  candidates: readonly string[],
  expected: number,
  label: string,
): void {
  const found = pickConst(constants, candidates);
  expect(
    found,
    `Missing constant for ${label} (tried: ${candidates.join(', ')})`,
  ).toBeDefined();
  expect(
    found!.value,
    `${label} (${found!.name}) drifted: got ${found!.value} (0x${found!.value.toString(16)}), expected ${expected} (0x${expected.toString(16)})`,
  ).toBe(expected);
}

/** Extracts a named Swift function body (`func <name>(...) { ... }`) by brace matching. */
function extractSwiftFunctionBody(files: readonly SourceFile[], fnName: string): string {
  const declRe = new RegExp(`func\\s+${fnName}\\s*\\([^{]*\\{`);
  for (const file of files) {
    const match = declRe.exec(file.content);
    if (!match) continue;
    let depth = 1;
    let i = match.index + match[0].length;
    while (i < file.content.length && depth > 0) {
      const ch = file.content[i++];
      if (ch === '{') depth++;
      else if (ch === '}') depth--;
    }
    return file.content.slice(match.index, i);
  }
  return '';
}

/**
 * Verifies a Kotlin `setStyleEdgesF32` implementation unpacks canonical TRBL bits
 * (`1 -> top, 2 -> right, 4 -> bottom, 8 -> left`), supporting both named `EDGE_*` constants
 * and direct `(mask and <bit>)` expressions.
 */
function assertKotlinTrblEdgeMask(
  files: readonly SourceFile[],
  constants: ReadonlyMap<string, number>,
  label: string,
): void {
  const hasNamed =
    constants.has('EDGE_TOP') ||
    constants.has('EDGE_RIGHT') ||
    constants.has('EDGE_BOTTOM') ||
    constants.has('EDGE_LEFT');
  if (hasNamed) {
    expectConstEqual(constants, ['EDGE_TOP'], KernelEdgeMask.TOP, `${label} EDGE_TOP`);
    expectConstEqual(constants, ['EDGE_RIGHT'], KernelEdgeMask.RIGHT, `${label} EDGE_RIGHT`);
    expectConstEqual(constants, ['EDGE_BOTTOM'], KernelEdgeMask.BOTTOM, `${label} EDGE_BOTTOM`);
    expectConstEqual(constants, ['EDGE_LEFT'], KernelEdgeMask.LEFT, `${label} EDGE_LEFT`);
  }

  const combined = files.map((f) => f.content).join('\n');
  const expectedByEdge: Array<{ edge: string; bit: number; bitExprs: string; targetRe: RegExp }> = [
    {
      edge: 'TOP',
      bit: KernelEdgeMask.TOP,
      bitExprs: '(?:1|0x0?1|1\\s+shl\\s+0|EDGE_TOP)',
      targetRe: /\b(?:top|marginTopPx|padTopPx|borderTopPx)\b/i,
    },
    {
      edge: 'RIGHT',
      bit: KernelEdgeMask.RIGHT,
      bitExprs: '(?:2|0x0?2|1\\s+shl\\s+1|EDGE_RIGHT)',
      targetRe: /\b(?:right|marginRightPx|padRightPx|borderRightPx)\b/i,
    },
    {
      edge: 'BOTTOM',
      bit: KernelEdgeMask.BOTTOM,
      bitExprs: '(?:4|0x0?4|1\\s+shl\\s+2|EDGE_BOTTOM)',
      targetRe: /\b(?:bottom|marginBottomPx|padBottomPx|borderBottomPx)\b/i,
    },
    {
      edge: 'LEFT',
      bit: KernelEdgeMask.LEFT,
      bitExprs: '(?:8|0x0?8|1\\s+shl\\s+3|EDGE_LEFT)',
      targetRe: /\b(?:left|marginLeftPx|padLeftPx|borderLeftPx)\b/i,
    },
  ];

  // Look for lines unpacking `mask and <bit>` -> target edge
  const lines = combined.split(/\r?\n/);
  for (const spec of expectedByEdge) {
    const bitRe = new RegExp(`\\(\\s*(?:edgeMask|mask)\\s+and\\s+${spec.bitExprs}\\s*\\)\\s*!=\\s*0`);
    const matched = lines.some((line) => bitRe.test(line) && spec.targetRe.test(line));
    expect(
      matched,
      `${label}: expected canonical TRBL bit ${spec.bit} to map to ${spec.edge} in setStyleEdgesF32`,
    ).toBe(true);
  }
}

/**
 * Verifies a Swift `setLayoutEdgesF32` implementation unpacks canonical TRBL bits
 * (`1 -> top, 2 -> right, 4 -> bottom, 8 -> left`), supporting both named `edge*` constants
 * and direct `(edgeMask & <bit>)` expressions.
 */
function assertSwiftTrblEdgeMask(
  files: readonly SourceFile[],
  constants: ReadonlyMap<string, number>,
  label: string,
): void {
  const hasNamed =
    constants.has('edgeTop') ||
    constants.has('edgeRight') ||
    constants.has('edgeBottom') ||
    constants.has('edgeLeft');
  if (hasNamed) {
    expectConstEqual(constants, ['edgeTop'], KernelEdgeMask.TOP, `${label} edgeTop`);
    expectConstEqual(constants, ['edgeRight'], KernelEdgeMask.RIGHT, `${label} edgeRight`);
    expectConstEqual(constants, ['edgeBottom'], KernelEdgeMask.BOTTOM, `${label} edgeBottom`);
    expectConstEqual(constants, ['edgeLeft'], KernelEdgeMask.LEFT, `${label} edgeLeft`);
  }

  const body = extractSwiftFunctionBody(files, 'setLayoutEdgesF32');
  expect(body.length, `${label}: setLayoutEdgesF32 function not found`).toBeGreaterThan(0);

  const lines = body.split(/\r?\n/);
  const expectedByEdge: Array<{ edge: string; bit: number; bitExprs: string; targetRe: RegExp }> = [
    {
      edge: 'TOP',
      bit: KernelEdgeMask.TOP,
      bitExprs: '(?:1|0x0?1|1\\s*<<\\s*0|edgeTop|NsStandardBackendIOS\\.edgeTop|Self\\.edgeTop)',
      targetRe: /\.top\b|\btop\b/,
    },
    {
      edge: 'RIGHT',
      bit: KernelEdgeMask.RIGHT,
      bitExprs: '(?:2|0x0?2|1\\s*<<\\s*1|edgeRight|NsStandardBackendIOS\\.edgeRight|Self\\.edgeRight)',
      targetRe: /\.right\b|\bright\b/,
    },
    {
      edge: 'BOTTOM',
      bit: KernelEdgeMask.BOTTOM,
      bitExprs: '(?:4|0x0?4|1\\s*<<\\s*2|edgeBottom|NsStandardBackendIOS\\.edgeBottom|Self\\.edgeBottom)',
      targetRe: /\.bottom\b|\bbottom\b/,
    },
    {
      edge: 'LEFT',
      bit: KernelEdgeMask.LEFT,
      bitExprs: '(?:8|0x0?8|1\\s*<<\\s*3|edgeLeft|NsStandardBackendIOS\\.edgeLeft|Self\\.edgeLeft)',
      targetRe: /\.left\b|\bleft\b/,
    },
  ];

  for (const spec of expectedByEdge) {
    const bitRe = new RegExp(`\\(\\s*(?:edgeMask|mask)\\s*&\\s*${spec.bitExprs}\\s*\\)\\s*!=\\s*0`);
    const matched = lines.some((line) => bitRe.test(line) && spec.targetRe.test(line));
    expect(
      matched,
      `${label}: expected canonical TRBL bit ${spec.bit} to map to ${spec.edge} in setLayoutEdgesF32`,
    ).toBe(true);
  }
}

/**
 * Checks whether a Swift `switch propId` function handles a canonical property ID either via
 * a named constant (`static let`) or an explicit `case <id>:` arm matching a semantic cue.
 */
function assertSwiftPropIdParity(
  constants: ReadonlyMap<string, number>,
  fnBody: string,
  constCandidates: readonly string[],
  expectedId: number,
  semanticCueRe: RegExp,
  label: string,
): void {
  const found = pickConst(constants, constCandidates);
  if (found !== undefined) {
    expect(
      found.value,
      `${label} (${found.name}) drifted: got ${found.value}, expected ${expectedId}`,
    ).toBe(expectedId);
    return;
  }

  // Fallback: inspect `case ...:` arms in the function body when constants are inlined
  const caseArms = fnBody.split(/(?=\bcase\s+)/);
  const matchingArm = caseArms.find((arm) => {
    const header = /^case\s+([^:]+):/.exec(arm);
    if (!header) return false;
    const caseLabels = header[1]!.split(',').map((s) => s.trim());
    const matchesNumeric = caseLabels.some((lbl) => {
      const parsed = parseIntExpr(lbl);
      if (parsed === expectedId) return true;
      const tail = lbl.split('.').pop() ?? '';
      return constants.get(tail) === expectedId;
    });
    return matchesNumeric && semanticCueRe.test(arm);
  });

  expect(
    matchingArm,
    `${label}: expected Swift constant (${constCandidates.join(' / ')}) or switch case ${expectedId} matching ${semanticCueRe}`,
  ).toBeDefined();
}

describe('Cross-language wire protocol parity gate (TS <-> Kotlin <-> Swift <-> C#)', () => {
  const kotlinHostFiles = readDirSources(
    'packages/hosts/android/platforms/android/src/main/java/org/nativescript/experiment',
    '.kt',
  );
  const kotlinStandardFiles = readDirSources(
    'packages/runtime/compat/android/platforms/android/src/main/java/org/nativescript/experiment/standard',
    '.kt',
  );
  const kotlinMasonFiles = readDirSources(
    'packages/layout/mason/android/platforms/android/java/org/nativescript/experiment/mason',
    '.kt',
  );
  const swiftHostFiles = readDirSources('packages/hosts/ios/platforms/ios/src', '.swift');
  const swiftStandardFiles = readDirSources(
    'packages/runtime/compat/ios/platforms/ios/src',
    '.swift',
  );
  const csharpWinUiFiles = readDirSources(
    'packages/layout/mason/windows/platforms/windows/src',
    '.cs',
    /^NsMasonBatchWinUI.*\.cs$/,
  );

  const ktHostConsts = extractKotlinConstants(kotlinHostFiles);
  const ktStdConsts = extractKotlinConstants(kotlinStandardFiles);
  const ktMasonConsts = extractKotlinConstants(kotlinMasonFiles);
  const swiftHostConsts = extractSwiftConstants(swiftHostFiles);
  const swiftStdConsts = extractSwiftConstants(swiftStandardFiles);
  const csWinUiConsts = extractCSharpConstants(csharpWinUiFiles);

  it('keeps single-source-of-truth MBAT v1 protocol and 1-to-1 TS parity (abi.ts <-> sab/protocol.ts)', () => {
    // Regression guard: forked compat/core/src/mason-batch-encoder.ts must remain deleted
    expect(
      existsSync(path.join(REPO_ROOT, 'packages/runtime/compat/core/src/mason-batch-encoder.ts')),
      'Duplicate mason-batch-encoder.ts must not exist; import from @ns-experiment/layout-mason/batch-protocol',
    ).toBe(false);

    expect(SAB_RING_MAGIC).toBe(KERNEL_RING_MAGIC);
    expect(SAB_RING_VERSION).toBe(KERNEL_RING_VERSION);
    expect(SAB_ANIM_PROGRAM_MAGIC).toBe(KERNEL_ANIM_PROGRAM_MAGIC);
    expect(SAB_ANIM_PROGRAM_VERSION).toBe(KERNEL_ANIM_PROGRAM_VERSION);

    expect(BACKEND_DEFAULT).toBe(KernelLayoutBackendId.DEFAULT);
    expect(BACKEND_STANDARD).toBe(KernelLayoutBackendId.STANDARD);
    expect(BACKEND_MASON).toBe(KernelLayoutBackendId.MASON);
    expect(BACKEND_YOGA).toBe(KernelLayoutBackendId.YOGA);

    // All Kernel / Layout / Host opcodes
    const opcodeKeys = [
      'NOOP',
      'CREATE_NODE',
      'DESTROY_NODE',
      'APPEND_CHILD',
      'INSERT_BEFORE',
      'REMOVE_CHILD',
      'SET_ROOT',
      'MARK_DIRTY',
      'COMPUTE_LAYOUT',
      'CREATE_DYNAMIC',
      'LAYOUT_SET_F32',
      'LAYOUT_SET_I32',
      'LAYOUT_SET_EDGES_F32',
      'LAYOUT_RESET_STYLE',
      'LAYOUT_SET_STR',
      'APPLY_CSS_BLOCK',
      'HOST_SET_BG_COLOR',
      'HOST_SET_OPACITY',
      'HOST_SET_VISIBILITY',
      'HOST_SET_CLIP',
      'HOST_SET_A11Y_I32',
      'HOST_SET_A11Y_STR',
      'HOST_ADOPT_VIEW',
      'HOST_SET_TRANSFORM',
      'HOST_ANIM_SUBMIT',
      'HOST_ANIM_CONTROL',
    ] as const;
    for (const key of opcodeKeys) {
      expect(StandardKernelOpcode[key], `StandardKernelOpcode.${key}`).toBe(KernelOpcode[key]);
    }

    // Canonical TRBL EdgeMask
    expect(StandardEdgeMask.TOP).toBe(KernelEdgeMask.TOP);
    expect(StandardEdgeMask.RIGHT).toBe(KernelEdgeMask.RIGHT);
    expect(StandardEdgeMask.BOTTOM).toBe(KernelEdgeMask.BOTTOM);
    expect(StandardEdgeMask.LEFT).toBe(KernelEdgeMask.LEFT);
    expect(StandardEdgeMask.VERTICAL).toBe(KernelEdgeMask.VERTICAL);
    expect(StandardEdgeMask.HORIZONTAL).toBe(KernelEdgeMask.HORIZONTAL);
    expect(StandardEdgeMask.ALL).toBe(KernelEdgeMask.ALL);

    // Transform & Animation enums
    for (const key of Object.keys(SabTransformProp) as Array<keyof typeof SabTransformProp>) {
      expect(SabTransformProp[key], `TransformProp.${key}`).toBe(KernelTransformProp[key]);
    }
    for (const key of Object.keys(SabAnimKind) as Array<keyof typeof SabAnimKind>) {
      expect(SabAnimKind[key], `AnimKind.${key}`).toBe(KernelAnimKind[key]);
    }
    for (const key of Object.keys(SabAnimControlOp) as Array<keyof typeof SabAnimControlOp>) {
      expect(SabAnimControlOp[key], `AnimControlOp.${key}`).toBe(KernelAnimControlOp[key]);
    }
    for (const key of Object.keys(SabAnimTrackProp) as Array<keyof typeof SabAnimTrackProp>) {
      expect(SabAnimTrackProp[key], `AnimTrackProp.${key}`).toBe(KernelAnimTrackProp[key]);
    }
    for (const key of Object.keys(SabAnimCurveKind) as Array<keyof typeof SabAnimCurveKind>) {
      expect(SabAnimCurveKind[key], `AnimCurveKind.${key}`).toBe(KernelAnimCurveKind[key]);
    }
    for (const key of Object.keys(SabAnimFlag) as Array<keyof typeof SabAnimFlag>) {
      expect(SabAnimFlag[key], `AnimFlag.${key}`).toBe(KernelAnimFlag[key]);
    }
  });

  it('matches kernel, layout, and host opcodes 1-to-1 across TS (abi.ts), Kotlin (NsAndroidRuntime), and Swift (NsIOSHost)', () => {
    expect(kotlinHostFiles.length).toBeGreaterThan(0);
    expect(swiftHostFiles.length).toBeGreaterThan(0);

    // Kotlin NsAndroidRuntime layout & host opcodes
    const ktOpcodePairs: Array<[string, number]> = [
      ['OP_LAYOUT_SET_F32', KernelOpcode.LAYOUT_SET_F32],
      ['OP_LAYOUT_SET_I32', KernelOpcode.LAYOUT_SET_I32],
      ['OP_LAYOUT_SET_EDGES_F32', KernelOpcode.LAYOUT_SET_EDGES_F32],
      ['OP_LAYOUT_RESET_STYLE', KernelOpcode.LAYOUT_RESET_STYLE],
      ['OP_LAYOUT_SET_STR', KernelOpcode.LAYOUT_SET_STR],
      ['OP_APPLY_CSS_BLOCK', KernelOpcode.APPLY_CSS_BLOCK],
      ['OP_HOST_SET_BG_COLOR', KernelOpcode.HOST_SET_BG_COLOR],
      ['OP_HOST_SET_OPACITY', KernelOpcode.HOST_SET_OPACITY],
      ['OP_HOST_SET_VISIBILITY', KernelOpcode.HOST_SET_VISIBILITY],
      ['OP_HOST_SET_CLIP', KernelOpcode.HOST_SET_CLIP],
      ['OP_HOST_SET_A11Y_I32', KernelOpcode.HOST_SET_A11Y_I32],
      ['OP_HOST_SET_A11Y_STR', KernelOpcode.HOST_SET_A11Y_STR],
      ['OP_HOST_ADOPT_VIEW', KernelOpcode.HOST_ADOPT_VIEW],
      ['OP_HOST_SET_TRANSFORM', KernelOpcode.HOST_SET_TRANSFORM],
      ['OP_HOST_ANIM_SUBMIT', KernelOpcode.HOST_ANIM_SUBMIT],
      ['OP_HOST_ANIM_CONTROL', KernelOpcode.HOST_ANIM_CONTROL],
    ];
    for (const [ktName, expected] of ktOpcodePairs) {
      expectConstEqual(ktHostConsts, [ktName], expected, `Kotlin ${ktName}`);
    }

    // Swift NsIOSHost kernel, layout, and host opcodes
    const swiftOpcodePairs: Array<[string[], number, string]> = [
      [['opCreateNode'], KernelOpcode.CREATE_NODE, 'Swift CREATE_NODE'],
      [['opDestroyNode'], KernelOpcode.DESTROY_NODE, 'Swift DESTROY_NODE'],
      [['opAppendChild', 'opAttachChild'], KernelOpcode.APPEND_CHILD, 'Swift APPEND_CHILD'],
      [['opInsertBefore'], KernelOpcode.INSERT_BEFORE, 'Swift INSERT_BEFORE'],
      [['opRemoveChild', 'opDetachChild'], KernelOpcode.REMOVE_CHILD, 'Swift REMOVE_CHILD'],
      [['opSetRoot'], KernelOpcode.SET_ROOT, 'Swift SET_ROOT'],
      [['opLayoutSetF32'], KernelOpcode.LAYOUT_SET_F32, 'Swift LAYOUT_SET_F32'],
      [['opLayoutSetI32'], KernelOpcode.LAYOUT_SET_I32, 'Swift LAYOUT_SET_I32'],
      [['opLayoutSetEdgesF32'], KernelOpcode.LAYOUT_SET_EDGES_F32, 'Swift LAYOUT_SET_EDGES_F32'],
      [['opLayoutSetStr'], KernelOpcode.LAYOUT_SET_STR, 'Swift LAYOUT_SET_STR'],
      [['opApplyCssBlock'], KernelOpcode.APPLY_CSS_BLOCK, 'Swift APPLY_CSS_BLOCK'],
      [['opHostSetBgColor', 'opHostSetBackgroundColor'], KernelOpcode.HOST_SET_BG_COLOR, 'Swift HOST_SET_BG_COLOR'],
      [['opHostSetOpacity'], KernelOpcode.HOST_SET_OPACITY, 'Swift HOST_SET_OPACITY'],
      [['opHostSetVisibility'], KernelOpcode.HOST_SET_VISIBILITY, 'Swift HOST_SET_VISIBILITY'],
      [['opHostSetClip', 'opHostSetClipToBounds'], KernelOpcode.HOST_SET_CLIP, 'Swift HOST_SET_CLIP'],
      [['opHostAdoptView'], KernelOpcode.HOST_ADOPT_VIEW, 'Swift HOST_ADOPT_VIEW'],
      [['opHostSetTransform'], KernelOpcode.HOST_SET_TRANSFORM, 'Swift HOST_SET_TRANSFORM'],
      [['opHostAnimSubmit'], KernelOpcode.HOST_ANIM_SUBMIT, 'Swift HOST_ANIM_SUBMIT'],
      [['opHostAnimControl'], KernelOpcode.HOST_ANIM_CONTROL, 'Swift HOST_ANIM_CONTROL'],
    ];
    for (const [candidates, expected, label] of swiftOpcodePairs) {
      expectConstEqual(swiftHostConsts, candidates, expected, label);
    }
  });

  it('matches AnimControlOp 1-to-1 across TS (abi.ts), Kotlin (NsAnimProtocol.kt), and Swift (NsIOSAnimationEngine.swift)', () => {
    const pairs: Array<[string, string, number]> = [
      ['CTRL_CANCEL', 'ctrlCancel', KernelAnimControlOp.CANCEL],
      ['CTRL_PAUSE', 'ctrlPause', KernelAnimControlOp.PAUSE],
      ['CTRL_RESUME', 'ctrlResume', KernelAnimControlOp.RESUME],
      ['CTRL_FINISH', 'ctrlFinish', KernelAnimControlOp.FINISH],
      ['CTRL_SEEK', 'ctrlSeek', KernelAnimControlOp.SEEK],
      ['CTRL_CANCEL_NODE', 'ctrlCancelNode', KernelAnimControlOp.CANCEL_NODE],
      ['CTRL_SET_PLAYBACK_RATE', 'ctrlSetPlaybackRate', KernelAnimControlOp.SET_PLAYBACK_RATE],
    ];
    for (const [ktName, swiftName, expected] of pairs) {
      expectConstEqual(ktHostConsts, [ktName], expected, `Kotlin ${ktName}`);
      expectConstEqual(swiftHostConsts, [swiftName], expected, `Swift ${swiftName}`);
    }
  });

  it('matches gesture states (BEGAN=0, CHANGED=1, ENDED=2, CANCELLED=3) across Kotlin and Swift', () => {
    const canonicalStates = [
      { name: 'BEGAN', value: 0, kt: 'GESTURE_STATE_BEGAN', swiftConsts: ['gestureStateBegan', 'stateBegan'], swiftCase: /\.began\b/ },
      { name: 'CHANGED', value: 1, kt: 'GESTURE_STATE_CHANGED', swiftConsts: ['gestureStateChanged', 'stateChanged'], swiftCase: /\.changed\b/ },
      { name: 'ENDED', value: 2, kt: 'GESTURE_STATE_ENDED', swiftConsts: ['gestureStateEnded', 'stateEnded'], swiftCase: /\.ended\b/ },
      { name: 'CANCELLED', value: 3, kt: 'GESTURE_STATE_CANCELLED', swiftConsts: ['gestureStateCancelled', 'stateCancelled'], swiftCase: /\.cancelled\b/ },
    ] as const;

    const swiftStateFn = extractSwiftFunctionBody(swiftHostFiles, 'stateNumber');
    for (const st of canonicalStates) {
      expectConstEqual(ktHostConsts, [st.kt], st.value, `Kotlin ${st.kt}`);

      const swiftNamed = pickConst(swiftHostConsts, st.swiftConsts);
      if (swiftNamed !== undefined) {
        expect(
          swiftNamed.value,
          `Swift gesture state ${st.name} (${swiftNamed.name})`,
        ).toBe(st.value);
      } else {
        expect(swiftStateFn.length, 'Swift NsIOSGestures stateNumber() not found').toBeGreaterThan(0);
        const caseArms = swiftStateFn.split(/(?=\bcase\s+)/);
        const arm = caseArms.find((a) => st.swiftCase.test(a));
        expect(arm, `Swift stateNumber() missing case for ${st.name}`).toBeDefined();
        const retMatch = /\breturn\s+([^\n}]+)/.exec(arm!);
        expect(retMatch, `Swift stateNumber() case ${st.name} has no return expression`).toBeDefined();
        const retExpr = retMatch![1]!.trim();
        const resolved =
          parseIntExpr(retExpr) ??
          swiftHostConsts.get(retExpr.split('.').pop() ?? '');
        expect(
          resolved,
          `Swift stateNumber() ${st.name} drifted: got ${retExpr} (${resolved}), expected ${st.value}`,
        ).toBe(st.value);
      }
    }
  });

  it('matches canonical TRBL EdgeMask (TOP=1, RIGHT=2, BOTTOM=4, LEFT=8) across TS, Kotlin MasonKit, Kotlin Standard, and Swift Standard', () => {
    expect(KernelEdgeMask.TOP).toBe(1);
    expect(KernelEdgeMask.RIGHT).toBe(2);
    expect(KernelEdgeMask.BOTTOM).toBe(4);
    expect(KernelEdgeMask.LEFT).toBe(8);

    expect(kotlinMasonFiles.length).toBeGreaterThan(0);
    expect(kotlinStandardFiles.length).toBeGreaterThan(0);
    expect(swiftStandardFiles.length).toBeGreaterThan(0);

    assertKotlinTrblEdgeMask(kotlinMasonFiles, ktMasonConsts, 'Kotlin NsMasonKitBackend');
    assertKotlinTrblEdgeMask(kotlinStandardFiles, ktStdConsts, 'Kotlin NsStandardBackend');
    assertSwiftTrblEdgeMask(swiftStandardFiles, swiftStdConsts, 'Swift NsStandardBackendIOS');
  });

  it('matches Standard widget opcodes (0xB0..0xC2), layout F32/I32 props, and widget props across TS, Kotlin, and Swift', () => {
    const widgetOpcodes: Array<[keyof typeof StandardSabOpcode, string, string]> = [
      ['CONTENT_VIEW', 'OP_CONTENT_VIEW', 'opContentView'],
      ['STACK_LAYOUT', 'OP_STACK_LAYOUT', 'opStackLayout'],
      ['GRID_LAYOUT', 'OP_GRID_LAYOUT', 'opGridLayout'],
      ['FLEXBOX_LAYOUT', 'OP_FLEXBOX_LAYOUT', 'opFlexboxLayout'],
      ['DOCK_LAYOUT', 'OP_DOCK_LAYOUT', 'opDockLayout'],
      ['WRAP_LAYOUT', 'OP_WRAP_LAYOUT', 'opWrapLayout'],
      ['ABSOLUTE_LAYOUT', 'OP_ABSOLUTE_LAYOUT', 'opAbsoluteLayout'],
      ['SCROLL_VIEW', 'OP_SCROLL_VIEW', 'opScrollView'],
      ['LABEL', 'OP_LABEL', 'opLabel'],
      ['BUTTON', 'OP_BUTTON', 'opButton'],
      ['IMAGE', 'OP_IMAGE', 'opImage'],
      ['VIEW_HOST', 'OP_VIEW_HOST', 'opViewHost'],
      ['TEXT_FIELD', 'OP_TEXT_FIELD', 'opTextField'],
      ['TEXT_VIEW', 'OP_TEXT_VIEW', 'opTextView'],
      ['SWITCH', 'OP_SWITCH', 'opSwitch'],
      ['SLIDER', 'OP_SLIDER', 'opSlider'],
      ['PROGRESS', 'OP_PROGRESS', 'opProgress'],
      ['ACTIVITY_INDICATOR', 'OP_ACTIVITY_INDICATOR', 'opActivityIndicator'],
      ['SEARCH_BAR', 'OP_SEARCH_BAR', 'opSearchBar'],
    ];
    for (const [tsKey, ktName, swiftName] of widgetOpcodes) {
      const expected = StandardSabOpcode[tsKey];
      expectConstEqual(ktStdConsts, [ktName], expected, `Kotlin ${ktName}`);
      expectConstEqual(swiftStdConsts, [swiftName], expected, `Swift ${swiftName}`);
    }

    // Standard Layout F32 props (1..29)
    const layoutF32Props: Array<[keyof typeof StandardLayoutF32Prop, string, string]> = [
      ['WIDTH', 'PROP_WIDTH', 'propWidth'],
      ['HEIGHT', 'PROP_HEIGHT', 'propHeight'],
      ['MIN_WIDTH', 'PROP_MIN_WIDTH', 'propMinWidth'],
      ['MIN_HEIGHT', 'PROP_MIN_HEIGHT', 'propMinHeight'],
      ['MARGIN_LEFT', 'PROP_MARGIN_LEFT', 'propMarginLeft'],
      ['MARGIN_TOP', 'PROP_MARGIN_TOP', 'propMarginTop'],
      ['MARGIN_RIGHT', 'PROP_MARGIN_RIGHT', 'propMarginRight'],
      ['MARGIN_BOTTOM', 'PROP_MARGIN_BOTTOM', 'propMarginBottom'],
      ['PADDING_LEFT', 'PROP_PADDING_LEFT', 'propPaddingLeft'],
      ['PADDING_TOP', 'PROP_PADDING_TOP', 'propPaddingTop'],
      ['PADDING_RIGHT', 'PROP_PADDING_RIGHT', 'propPaddingRight'],
      ['PADDING_BOTTOM', 'PROP_PADDING_BOTTOM', 'propPaddingBottom'],
      ['FLEX_GROW', 'PROP_FLEX_GROW', 'propFlexGrow'],
      ['FLEX_SHRINK', 'PROP_FLEX_SHRINK', 'propFlexShrink'],
      ['FLEX_BASIS', 'PROP_FLEX_BASIS', 'propFlexBasis'],
      ['ABS_LEFT', 'PROP_ABS_LEFT', 'propAbsLeft'],
      ['ABS_TOP', 'PROP_ABS_TOP', 'propAbsTop'],
      ['WRAP_ITEM_WIDTH', 'PROP_WRAP_ITEM_WIDTH', 'propWrapItemWidth'],
      ['WRAP_ITEM_HEIGHT', 'PROP_WRAP_ITEM_HEIGHT', 'propWrapItemHeight'],
      ['BORDER_WIDTH', 'PROP_BORDER_WIDTH', 'propBorderWidth'],
      ['BORDER_RADIUS', 'PROP_BORDER_RADIUS', 'propBorderRadius'],
      ['ROTATE', 'PROP_ROTATE', 'propRotate'],
      ['SCALE_X', 'PROP_SCALE_X', 'propScaleX'],
      ['SCALE_Y', 'PROP_SCALE_Y', 'propScaleY'],
      ['TRANSLATE_X', 'PROP_TRANSLATE_X', 'propTranslateX'],
      ['TRANSLATE_Y', 'PROP_TRANSLATE_Y', 'propTranslateY'],
      ['ELEVATION', 'PROP_ELEVATION', 'propElevation'],
      ['MAX_WIDTH', 'PROP_MAX_WIDTH', 'propMaxWidth'],
      ['MAX_HEIGHT', 'PROP_MAX_HEIGHT', 'propMaxHeight'],
    ];
    for (const [tsKey, ktName, swiftName] of layoutF32Props) {
      const expected = StandardLayoutF32Prop[tsKey];
      expectConstEqual(ktStdConsts, [ktName], expected, `Kotlin ${ktName}`);
      expectConstEqual(swiftStdConsts, [swiftName], expected, `Swift ${swiftName}`);
    }

    // Standard Layout I32 props (30..54) in Kotlin
    for (const key of Object.keys(StandardLayoutI32Prop) as Array<keyof typeof StandardLayoutI32Prop>) {
      expectConstEqual(
        ktStdConsts,
        [`PROP_${key}`],
        StandardLayoutI32Prop[key],
        `Kotlin PROP_${key}`,
      );
    }

    // Standard Layout I32 props in Swift (30..45)
    const swiftLayoutI32Body = extractSwiftFunctionBody(swiftStandardFiles, 'setLayoutI32');
    const swiftLayoutI32Checks: Array<[string[], number, RegExp, string]> = [
      [['propHorizontalAlignment'], StandardLayoutI32Prop.HORIZONTAL_ALIGNMENT, /horizontalAlignment/, 'Swift HORIZONTAL_ALIGNMENT'],
      [['propVerticalAlignment'], StandardLayoutI32Prop.VERTICAL_ALIGNMENT, /verticalAlignment/, 'Swift VERTICAL_ALIGNMENT'],
      [['propOrientation'], StandardLayoutI32Prop.ORIENTATION, /isHorizontal|isVertical|orientation/i, 'Swift ORIENTATION'],
      [['propGridRow'], StandardLayoutI32Prop.GRID_ROW, /\.row\s*=/, 'Swift GRID_ROW'],
      [['propGridCol'], StandardLayoutI32Prop.GRID_COL, /\.col\s*=/, 'Swift GRID_COL'],
      [['propGridRowSpan'], StandardLayoutI32Prop.GRID_ROW_SPAN, /\.rowSpan\s*=/, 'Swift GRID_ROW_SPAN'],
      [['propGridColSpan'], StandardLayoutI32Prop.GRID_COL_SPAN, /\.colSpan\s*=/, 'Swift GRID_COL_SPAN'],
      [['propDock'], StandardLayoutI32Prop.DOCK, /\.dock\s*=/, 'Swift DOCK'],
      [['propStretchLastChild'], StandardLayoutI32Prop.STRETCH_LAST_CHILD, /stretchLastChild/, 'Swift STRETCH_LAST_CHILD'],
      [['propFlexDirection'], StandardLayoutI32Prop.FLEX_DIRECTION, /flexDirection/, 'Swift FLEX_DIRECTION'],
      [['propFlexWrap'], StandardLayoutI32Prop.FLEX_WRAP, /flexWrap/, 'Swift FLEX_WRAP'],
      [['propJustifyContent'], StandardLayoutI32Prop.JUSTIFY_CONTENT, /justifyContent/, 'Swift JUSTIFY_CONTENT'],
      [['propAlignItems'], StandardLayoutI32Prop.ALIGN_ITEMS, /alignItems/, 'Swift ALIGN_ITEMS'],
      [['propAlignSelf'], StandardLayoutI32Prop.ALIGN_SELF, /alignSelf/, 'Swift ALIGN_SELF'],
      [['propFlexOrder'], StandardLayoutI32Prop.FLEX_ORDER, /\.order\s*=/, 'Swift FLEX_ORDER'],
    ];
    for (const [candidates, expected, cue, label] of swiftLayoutI32Checks) {
      assertSwiftPropIdParity(swiftStdConsts, swiftLayoutI32Body, candidates, expected, cue, label);
    }

    // Standard Widget props (1..45) in Kotlin
    const ktWidgetPropMap: Array<[keyof typeof StandardWidgetProp, string]> = [
      ['TEXT', 'WPROP_TEXT'],
      ['TEXT_COLOR', 'WPROP_TEXT_COLOR'],
      ['FONT_SIZE', 'WPROP_FONT_SIZE'],
      ['FONT_WEIGHT', 'WPROP_FONT_WEIGHT'],
      ['FONT_STYLE', 'WPROP_FONT_STYLE'],
      ['TEXT_ALIGNMENT', 'WPROP_TEXT_ALIGNMENT'],
      ['TEXT_WRAP', 'WPROP_TEXT_WRAP'],
      ['MAX_LINES', 'WPROP_MAX_LINES'],
      ['GRID_ROWS_SPEC', 'WPROP_GRID_ROWS_SPEC'],
      ['GRID_COLS_SPEC', 'WPROP_GRID_COLS_SPEC'],
      ['FONT_FAMILY', 'WPROP_FONT_FAMILY'],
      ['TAP_ENABLED', 'WPROP_TAP_ENABLED'],
      ['LETTER_SPACING', 'WPROP_LETTER_SPACING'],
      ['LINE_HEIGHT', 'WPROP_LINE_HEIGHT'],
      ['TEXT_DECORATION', 'WPROP_TEXT_DECORATION'],
      ['TEXT_TRANSFORM', 'WPROP_TEXT_TRANSFORM'],
      ['SCROLL_ORIENTATION', 'WPROP_SCROLL_ORIENTATION'],
      ['IMAGE_SRC', 'WPROP_IMAGE_SRC'],
      ['IMAGE_STRETCH', 'WPROP_IMAGE_STRETCH'],
      ['IMAGE_TINT_COLOR', 'WPROP_IMAGE_TINT_COLOR'],
      ['SCROLL_BAR_INDICATOR_VISIBLE', 'WPROP_SCROLL_BAR_VISIBLE'],
      ['INCLUDE_FONT_PADDING', 'WPROP_INCLUDE_FONT_PADDING'],
      ['LINE_SPACING_EXTRA', 'WPROP_LINE_SPACING_EXTRA'],
      ['ELLIPSIZE', 'WPROP_ELLIPSIZE'],
      ['FORMATTED_TEXT', 'WPROP_FORMATTED_TEXT'],
      ['HINT', 'WPROP_HINT'],
      ['HINT_COLOR', 'WPROP_HINT_COLOR'],
      ['SECURE', 'WPROP_SECURE'],
      ['KEYBOARD_TYPE', 'WPROP_KEYBOARD_TYPE'],
      ['EDITABLE', 'WPROP_EDITABLE'],
      ['MAX_LENGTH', 'WPROP_MAX_LENGTH'],
      ['RETURN_KEY_TYPE', 'WPROP_RETURN_KEY_TYPE'],
      ['CHECKED', 'WPROP_CHECKED'],
      ['OFF_BACKGROUND_COLOR', 'WPROP_OFF_BACKGROUND_COLOR'],
      ['SLIDER_VALUE', 'WPROP_SLIDER_VALUE'],
      ['SLIDER_MIN', 'WPROP_SLIDER_MIN'],
      ['SLIDER_MAX', 'WPROP_SLIDER_MAX'],
      ['BUSY', 'WPROP_BUSY'],
      ['SCROLL_LISTENER_ENABLED', 'WPROP_SCROLL_LISTENER_ENABLED'],
      ['SCROLL_TO', 'WPROP_SCROLL_TO'],
      ['TEXT_FIELD_BG_COLOR', 'WPROP_TEXT_FIELD_BG_COLOR'],
      ['FORMATTED_SPANS_JSON', 'WPROP_FORMATTED_SPANS_JSON'],
      ['COLOR_TINT', 'WPROP_COLOR_TINT'],
    ];
    for (const [tsKey, ktName] of ktWidgetPropMap) {
      expectConstEqual(ktStdConsts, [ktName], StandardWidgetProp[tsKey], `Kotlin ${ktName}`);
    }

    // Core Standard Widget props in Swift (setPropI32, setPropF32, setPropStr)
    const swiftPropI32Body = extractSwiftFunctionBody(swiftStandardFiles, 'setPropI32');
    const swiftPropF32Body = extractSwiftFunctionBody(swiftStandardFiles, 'setPropF32');
    const swiftPropStrBody = extractSwiftFunctionBody(swiftStandardFiles, 'setPropStr');
    const swiftWidgetChecks: Array<[string, string[], number, RegExp, string]> = [
      [swiftPropStrBody, ['wpropText'], StandardWidgetProp.TEXT, /\.text\s*=|setTitle/, 'Swift WPROP_TEXT'],
      [swiftPropI32Body, ['wpropTextColor'], StandardWidgetProp.TEXT_COLOR, /textColor|setTitleColor/, 'Swift WPROP_TEXT_COLOR'],
      [swiftPropF32Body, ['wpropFontSize'], StandardWidgetProp.FONT_SIZE, /systemFont|font/i, 'Swift WPROP_FONT_SIZE'],
      [swiftPropStrBody, ['wpropGridRowsSpec'], StandardWidgetProp.GRID_ROWS_SPEC, /setRowSpecs/, 'Swift WPROP_GRID_ROWS_SPEC'],
      [swiftPropStrBody, ['wpropGridColsSpec'], StandardWidgetProp.GRID_COLS_SPEC, /setColumnSpecs/, 'Swift WPROP_GRID_COLS_SPEC'],
      [swiftPropStrBody, ['wpropImageSrc'], StandardWidgetProp.IMAGE_SRC, /UIImageView|image/i, 'Swift WPROP_IMAGE_SRC'],
      [swiftPropStrBody, ['wpropHint'], StandardWidgetProp.HINT, /placeholder/, 'Swift WPROP_HINT'],
      [swiftPropI32Body, ['wpropChecked'], StandardWidgetProp.CHECKED, /UISwitch|setOn/, 'Swift WPROP_CHECKED'],
      [swiftPropF32Body, ['wpropSliderValue'], StandardWidgetProp.SLIDER_VALUE, /UISlider|UIProgressView/, 'Swift WPROP_SLIDER_VALUE'],
      [swiftPropF32Body, ['wpropSliderMin'], StandardWidgetProp.SLIDER_MIN, /minimumValue/, 'Swift WPROP_SLIDER_MIN'],
      [swiftPropF32Body, ['wpropSliderMax'], StandardWidgetProp.SLIDER_MAX, /maximumValue/, 'Swift WPROP_SLIDER_MAX'],
      [swiftPropI32Body, ['wpropBusy'], StandardWidgetProp.BUSY, /UIActivityIndicatorView|startAnimating/, 'Swift WPROP_BUSY'],
    ];
    for (const [body, candidates, expected, cue, label] of swiftWidgetChecks) {
      assertSwiftPropIdParity(swiftStdConsts, body, candidates, expected, cue, label);
    }
  });

  it('matches MBAT v1 opcodes, node kinds, scroll flags/extra, input props, event masks, and ARIA props across TS and C# (NsMasonBatchWinUI*.cs)', () => {
    expect(csharpWinUiFiles.length).toBeGreaterThan(0);

    expectConstEqual(csWinUiConsts, ['ProtocolMagic'], MASON_BATCH_MAGIC, 'C# ProtocolMagic');
    expectConstEqual(csWinUiConsts, ['ProtocolVersion'], MASON_BATCH_VERSION, 'C# ProtocolVersion');

    const csOpcodes: Array<[string, number]> = [
      ['OpCreateNode', MasonBatchOpcode.OP_CREATE_NODE],
      ['OpDestroyNode', MasonBatchOpcode.OP_DESTROY_NODE],
      ['OpInsertChild', MasonBatchOpcode.OP_INSERT_CHILD],
      ['OpRemoveChild', MasonBatchOpcode.OP_REMOVE_CHILD],
      ['OpWriteStyleBytes', MasonBatchOpcode.OP_WRITE_STYLE_BYTES],
      ['OpCommitStyle', MasonBatchOpcode.OP_COMMIT_STYLE],
      ['OpApplyCssDecls', MasonBatchOpcode.OP_APPLY_CSS_DECLS],
      ['OpSetText', MasonBatchOpcode.OP_SET_TEXT],
      ['OpSetImageSrc', MasonBatchOpcode.OP_SET_IMAGE_SRC],
      ['OpSetScrollOptions', MasonBatchOpcode.OP_SET_SCROLL_OPTIONS],
      ['OpSetInputProp', MasonBatchOpcode.OP_SET_INPUT_PROP],
      ['OpSetEventMask', MasonBatchOpcode.OP_SET_EVENT_MASK],
      ['OpLayoutRoot', MasonBatchOpcode.OP_LAYOUT_ROOT],
      ['OpSetPseudoState', MasonBatchOpcode.OP_SET_PSEUDO_STATE],
      ['OpSetAria', MasonBatchOpcode.OP_SET_ARIA],
    ];
    for (const [csName, expected] of csOpcodes) {
      expectConstEqual(csWinUiConsts, [csName], expected, `C# ${csName}`);
    }

    const csKinds: Array<[string, number]> = [
      ['KindView', MasonBatchNodeKind.View],
      ['KindText', MasonBatchNodeKind.Text],
      ['KindTextNode', MasonBatchNodeKind.TextNode],
      ['KindImage', MasonBatchNodeKind.Image],
      ['KindScroll', MasonBatchNodeKind.Scroll],
      ['KindButton', MasonBatchNodeKind.Button],
      ['KindInput', MasonBatchNodeKind.Input],
      ['KindTextArea', MasonBatchNodeKind.TextArea],
      ['KindList', MasonBatchNodeKind.List],
      ['KindLi', MasonBatchNodeKind.Li],
      ['KindBr', MasonBatchNodeKind.Br],
      ['KindForeign', MasonBatchNodeKind.Foreign],
    ];
    for (const [csName, expected] of csKinds) {
      expectConstEqual(csWinUiConsts, [csName], expected, `C# ${csName}`);
    }

    const csScroll: Array<[string, number]> = [
      ['ScrollFlagX', MasonBatchScrollFlag.ScrollX],
      ['ScrollFlagY', MasonBatchScrollFlag.ScrollY],
      ['ScrollFlagShowIndicator', MasonBatchScrollFlag.ShowIndicator],
      ['ScrollExtraApplyScrollTo', MasonBatchScrollExtra.ApplyScrollTo],
      ['ScrollExtraAnimated', MasonBatchScrollExtra.Animated],
    ];
    for (const [csName, expected] of csScroll) {
      expectConstEqual(csWinUiConsts, [csName], expected, `C# ${csName}`);
    }

    const csInputProps: Array<[string, number]> = [
      ['InputPropValue', MasonBatchInputProp.Value],
      ['InputPropPlaceholder', MasonBatchInputProp.Placeholder],
      ['InputPropDisabled', MasonBatchInputProp.Disabled],
      ['InputPropReadonly', MasonBatchInputProp.Readonly],
      ['InputPropSecure', MasonBatchInputProp.Secure],
      ['InputPropMultiline', MasonBatchInputProp.Multiline],
      ['InputPropMaxLength', MasonBatchInputProp.MaxLength],
      ['InputPropChecked', MasonBatchInputProp.Checked],
      ['InputPropFocus', MasonBatchInputProp.Focus],
    ];
    for (const [csName, expected] of csInputProps) {
      expectConstEqual(csWinUiConsts, [csName], expected, `C# ${csName}`);
    }

    const csEvents: Array<[string, number]> = [
      ['BatchEventTapClick', MasonBatchEventMask.TapClick],
      ['BatchEventPointer', MasonBatchEventMask.Pointer],
      ['BatchEventHover', MasonBatchEventMask.Hover],
      ['BatchEventInputChange', MasonBatchEventMask.InputChange],
      ['BatchEventFocusBlur', MasonBatchEventMask.FocusBlur],
      ['BatchEventScroll', MasonBatchEventMask.Scroll],
      ['BatchEventLayout', MasonBatchEventMask.Layout],
      ['BatchEventKey', MasonBatchEventMask.Key],
    ];
    for (const [csName, expected] of csEvents) {
      expectConstEqual(csWinUiConsts, [csName], expected, `C# ${csName}`);
    }

    const csAria: Array<[string, number]> = [
      ['AriaLabel', MasonBatchAriaProp.Label],
      ['AriaRole', MasonBatchAriaProp.Role],
      ['AriaChecked', MasonBatchAriaProp.Checked],
      ['AriaDisabled', MasonBatchAriaProp.Disabled],
      ['AriaExpanded', MasonBatchAriaProp.Expanded],
      ['AriaHidden', MasonBatchAriaProp.Hidden],
      ['AriaSelected', MasonBatchAriaProp.Selected],
      ['AriaLive', MasonBatchAriaProp.Live],
      ['AriaValueMin', MasonBatchAriaProp.ValueMin],
      ['AriaValueMax', MasonBatchAriaProp.ValueMax],
      ['AriaValueNow', MasonBatchAriaProp.ValueNow],
      ['AriaValueText', MasonBatchAriaProp.ValueText],
    ];
    for (const [csName, expected] of csAria) {
      expectConstEqual(csWinUiConsts, [csName], expected, `C# ${csName}`);
    }
  });
});
