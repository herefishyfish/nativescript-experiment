import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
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
  StyleProp as KernelStyleProp,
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
  MasonBatchPseudoState,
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
import {
  checkProtocolParity,
  extractCSharpConstants,
  extractKotlinConstants,
  extractSwiftConstants,
  extractSwiftEnumCases,
  generateProtocolTables,
  loadCanonicalProtocolSchema,
  readDirSources,
} from '../../../../scripts/generate-protocol-constants.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '../../../..');

interface SourceFile {
  readonly relPath: string;
  readonly content: string;
}

function expectConstEqual(
  constants: ReadonlyMap<string, number>,
  candidates: readonly string[],
  expected: number,
  label: string,
): void {
  let found: { name: string; value: number } | undefined;
  for (const name of candidates) {
    const val = constants.get(name);
    if (val !== undefined) {
      found = { name, value: val };
      break;
    }
  }
  expect(found, `Missing constant for ${label} (tried: ${candidates.join(', ')})`).toBeDefined();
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

function assertKotlinTrblEdgeMask(
  files: readonly SourceFile[],
  constants: ReadonlyMap<string, number>,
  label: string,
): void {
  if (
    constants.has('EDGE_TOP') ||
    constants.has('EDGE_RIGHT') ||
    constants.has('EDGE_BOTTOM') ||
    constants.has('EDGE_LEFT')
  ) {
    expectConstEqual(constants, ['EDGE_TOP'], KernelEdgeMask.TOP, `${label} EDGE_TOP`);
    expectConstEqual(constants, ['EDGE_RIGHT'], KernelEdgeMask.RIGHT, `${label} EDGE_RIGHT`);
    expectConstEqual(constants, ['EDGE_BOTTOM'], KernelEdgeMask.BOTTOM, `${label} EDGE_BOTTOM`);
    expectConstEqual(constants, ['EDGE_LEFT'], KernelEdgeMask.LEFT, `${label} EDGE_LEFT`);
  }

  const lines = files.map((f) => f.content).join('\n').split(/\r?\n/);
  const expectedByEdge = [
    { edge: 'TOP', bit: KernelEdgeMask.TOP, bitExprs: '(?:1|0x0?1|1\\s+shl\\s+0|EDGE_TOP)', targetRe: /\b(?:top|marginTopPx|padTopPx|borderTopPx)\b/i },
    { edge: 'RIGHT', bit: KernelEdgeMask.RIGHT, bitExprs: '(?:2|0x0?2|1\\s+shl\\s+1|EDGE_RIGHT)', targetRe: /\b(?:right|marginRightPx|padRightPx|borderRightPx)\b/i },
    { edge: 'BOTTOM', bit: KernelEdgeMask.BOTTOM, bitExprs: '(?:4|0x0?4|1\\s+shl\\s+2|EDGE_BOTTOM)', targetRe: /\b(?:bottom|marginBottomPx|padBottomPx|borderBottomPx)\b/i },
    { edge: 'LEFT', bit: KernelEdgeMask.LEFT, bitExprs: '(?:8|0x0?8|1\\s+shl\\s+3|EDGE_LEFT)', targetRe: /\b(?:left|marginLeftPx|padLeftPx|borderLeftPx)\b/i },
  ];
  for (const spec of expectedByEdge) {
    const bitRe = new RegExp(`\\(\\s*(?:edgeMask|mask)\\s+and\\s+${spec.bitExprs}\\s*\\)\\s*!=\\s*0`);
    const matched = lines.some((line) => bitRe.test(line) && spec.targetRe.test(line));
    expect(matched, `${label}: expected TRBL bit ${spec.bit} -> ${spec.edge}`).toBe(true);
  }
}

function assertSwiftTrblEdgeMask(
  files: readonly SourceFile[],
  constants: ReadonlyMap<string, number>,
  label: string,
): void {
  expectConstEqual(constants, ['edgeTop'], KernelEdgeMask.TOP, `${label} edgeTop`);
  expectConstEqual(constants, ['edgeRight'], KernelEdgeMask.RIGHT, `${label} edgeRight`);
  expectConstEqual(constants, ['edgeBottom'], KernelEdgeMask.BOTTOM, `${label} edgeBottom`);
  expectConstEqual(constants, ['edgeLeft'], KernelEdgeMask.LEFT, `${label} edgeLeft`);

  const body = extractSwiftFunctionBody(files, 'setLayoutEdgesF32');
  expect(body.length, `${label}: setLayoutEdgesF32 function not found`).toBeGreaterThan(0);

  const lines = body.split(/\r?\n/);
  const expectedByEdge = [
    { edge: 'TOP', bit: KernelEdgeMask.TOP, bitExprs: '(?:1|0x0?1|1\\s*<<\\s*0|edgeTop|Self\\.edgeTop)', targetRe: /\.top\b|\btop\b/ },
    { edge: 'RIGHT', bit: KernelEdgeMask.RIGHT, bitExprs: '(?:2|0x0?2|1\\s*<<\\s*1|edgeRight|Self\\.edgeRight)', targetRe: /\.right\b|\bright\b/ },
    { edge: 'BOTTOM', bit: KernelEdgeMask.BOTTOM, bitExprs: '(?:4|0x0?4|1\\s*<<\\s*2|edgeBottom|Self\\.edgeBottom)', targetRe: /\.bottom\b|\bbottom\b/ },
    { edge: 'LEFT', bit: KernelEdgeMask.LEFT, bitExprs: '(?:8|0x0?8|1\\s*<<\\s*3|edgeLeft|Self\\.edgeLeft)', targetRe: /\.left\b|\bleft\b/ },
  ];
  for (const spec of expectedByEdge) {
    const bitRe = new RegExp(`\\(\\s*(?:edgeMask|mask)\\s*&\\s*${spec.bitExprs}\\s*\\)\\s*!=\\s*0`);
    const matched = lines.some((line) => bitRe.test(line) && spec.targetRe.test(line));
    expect(matched, `${label}: expected TRBL bit ${spec.bit} -> ${spec.edge}`).toBe(true);
  }
}

describe('Cross-language wire protocol parity gate (TS <-> Kotlin <-> Swift <-> C#)', () => {
  const kotlinHostFiles = readDirSources(
    REPO_ROOT,
    'packages/hosts/android/platforms/android/src/main/java/org/nativescript/experiment',
    '.kt',
  );
  const kotlinStandardFiles = readDirSources(
    REPO_ROOT,
    'packages/runtime/compat/android/platforms/android/src/main/java/org/nativescript/experiment/standard',
    '.kt',
  );
  const kotlinMasonFiles = readDirSources(
    REPO_ROOT,
    'packages/layout/mason/android/platforms/android/java/org/nativescript/experiment/mason',
    '.kt',
  );
  const swiftHostFiles = readDirSources(REPO_ROOT, 'packages/hosts/ios/platforms/ios/src', '.swift');
  const swiftStandardFiles = readDirSources(REPO_ROOT, 'packages/runtime/compat/ios/platforms/ios/src', '.swift');
  const csharpWinUiFiles = readDirSources(
    REPO_ROOT,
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

  it('passes the canonical protocol generator --check parity gate and validates CLI --emit output', () => {
    const result = checkProtocolParity(REPO_ROOT);
    expect(result.errors, result.errors.join('\n')).toEqual([]);
    expect(result.ok).toBe(true);
    expect(result.checksPassed).toBeGreaterThan(250);

    const schema = loadCanonicalProtocolSchema(REPO_ROOT);
    expect(schema.standardSab.StandardFlexDirection).toEqual({
      ROW: 0,
      ROW_REVERSE: 1,
      COLUMN: 2,
      COLUMN_REVERSE: 3,
    });

    const tables = generateProtocolTables(schema);
    expect(tables.kotlin).toContain('const val OP_HOST_ANIM_CONTROL: Int = 0x69');
    expect(tables.kotlin).toContain('const val STYLE_WIDTH: Int = 10');
    expect(tables.kotlin).toContain('const val PROP_GRID_ROW_COL_PACKED: Int = 50');
    expect(tables.swift).toContain('public static let opHostAnimControl: Int32 = 0x69');
    expect(tables.swift).toContain('public static let propGridRowColPacked: Int32 = 50');
    expect(tables.csharp).toContain('internal const uint ProtocolMagic = 0x4D424154u;');
    expect(tables.csharp).toContain('internal const ushort PseudoHover = 1;');
    expect(tables.csharp).toContain('internal const ushort PseudoChecked = 128;');
    expect(tables.csharp).toContain('internal const byte OpSetAria = 0xF;');

    // Validate the real CLI `--emit` outputs round-trip cleanly into valid target constants
    const scriptPath = path.join(REPO_ROOT, 'scripts/generate-protocol-constants.mjs');
    const emittedKotlin = execFileSync(process.execPath, [scriptPath, '--emit', 'kotlin'], { encoding: 'utf8' });
    const emittedSwift = execFileSync(process.execPath, [scriptPath, '--emit', 'swift'], { encoding: 'utf8' });
    const emittedCSharp = execFileSync(process.execPath, [scriptPath, '--emit', 'csharp'], { encoding: 'utf8' });
    const emittedAll = execFileSync(process.execPath, [scriptPath, '--emit', 'all'], { encoding: 'utf8' });

    expect(emittedKotlin.trim()).toBe(tables.kotlin.trim());
    expect(emittedSwift.trim()).toBe(tables.swift.trim());
    expect(emittedCSharp.trim()).toBe(tables.csharp.trim());
    expect(emittedAll).toContain('/* === KOTLIN === */');
    expect(emittedAll).toContain('/* === SWIFT === */');
    expect(emittedAll).toContain('/* === CSHARP === */');

    const parsedEmitKt = extractKotlinConstants([{ relPath: 'emit.kt', content: emittedKotlin }]);
    const parsedEmitSwift = extractSwiftConstants([{ relPath: 'emit.swift', content: emittedSwift }]);
    const parsedEmitCs = extractCSharpConstants([{ relPath: 'emit.cs', content: emittedCSharp }]);

    expect(parsedEmitKt.get('OP_HOST_ANIM_CONTROL')).toBe(KernelOpcode.HOST_ANIM_CONTROL);
    expect(parsedEmitKt.get('STYLE_ASPECT_RATIO')).toBe(KernelStyleProp.ASPECT_RATIO);
    expect(parsedEmitKt.get('WPROP_BORDER_COLOR_MASKED')).toBe(StandardWidgetProp.BORDER_COLOR_MASKED);
    expect(parsedEmitKt.get('WPROP_GRID_ROW_COL_PACKED')).toBe(StandardWidgetProp.GRID_ROW_COL_PACKED);
    expect(parsedEmitSwift.get('opHostAnimControl')).toBe(KernelOpcode.HOST_ANIM_CONTROL);
    expect(parsedEmitSwift.get('propGridRowColPacked')).toBe(StandardLayoutI32Prop.GRID_ROW_COL_PACKED);
    expect(parsedEmitCs.get('ProtocolMagic')).toBe(MASON_BATCH_MAGIC);
    for (const [pseudoKey, expected] of Object.entries(MasonBatchPseudoState)) {
      expectConstEqual(parsedEmitCs, [`Pseudo${pseudoKey}`], expected, `Emitted C# Pseudo${pseudoKey}`);
    }

    // Verify Kotlin NsMasonLayoutProps uses named STYLE_* constants with zero raw StyleProp literals
    const masonLayoutPropsSrc =
      kotlinMasonFiles.find((f) => f.relPath.endsWith('NsMasonLayoutProps.kt'))?.content ?? '';
    expect(masonLayoutPropsSrc.length).toBeGreaterThan(0);
    const whenPropRe = /when\s*\(propId\)\s*\{/g;
    let wm: RegExpExecArray | null;
    let whenPropCount = 0;
    while ((wm = whenPropRe.exec(masonLayoutPropsSrc)) !== null) {
      whenPropCount++;
      let depth = 1;
      let cur = '';
      for (let i = wm.index + wm[0].length; i < masonLayoutPropsSrc.length && depth > 0; i++) {
        const ch = masonLayoutPropsSrc[i]!;
        if (ch === '{') {
          depth++;
        } else if (ch === '}') {
          depth--;
        } else if (depth === 1) {
          cur += ch;
        }
      }
      expect(cur, 'Raw numeric StyleProp branch found inside when (propId)').not.toMatch(/^\s*\d+\s*->/m);
    }
    expect(whenPropCount).toBeGreaterThanOrEqual(7);
    expectConstEqual(ktMasonConsts, ['STYLE_WIDTH'], KernelStyleProp.WIDTH, 'Kotlin Mason STYLE_WIDTH');
    expectConstEqual(ktMasonConsts, ['STYLE_ASPECT_RATIO'], KernelStyleProp.ASPECT_RATIO, 'Kotlin Mason STYLE_ASPECT_RATIO');
    expectConstEqual(ktMasonConsts, ['STYLE_Z_INDEX'], KernelStyleProp.Z_INDEX, 'Kotlin Mason STYLE_Z_INDEX');
    expectConstEqual(ktMasonConsts, ['STYLE_CLEAR'], KernelStyleProp.CLEAR, 'Kotlin Mason STYLE_CLEAR');
  });

  it('keeps single-source-of-truth MBAT v1 protocol and 1-to-1 TS parity (abi.ts <-> sab/protocol.ts)', () => {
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

    for (const key of Object.keys(StandardKernelOpcode) as Array<keyof typeof StandardKernelOpcode>) {
      expect(StandardKernelOpcode[key], `StandardKernelOpcode.${key}`).toBe(KernelOpcode[key]);
    }
    for (const edge of ['TOP', 'RIGHT', 'BOTTOM', 'LEFT', 'VERTICAL', 'HORIZONTAL', 'ALL'] as const) {
      expect(StandardEdgeMask[edge], `StandardEdgeMask.${edge}`).toBe(KernelEdgeMask[edge]);
    }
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

  it('matches canonical TRBL EdgeMask (TOP=1, RIGHT=2, BOTTOM=4, LEFT=8) across TS, Kotlin MasonKit, Kotlin Standard, and Swift Standard', () => {
    expect(KernelEdgeMask.TOP).toBe(1);
    expect(KernelEdgeMask.RIGHT).toBe(2);
    expect(KernelEdgeMask.BOTTOM).toBe(4);
    expect(KernelEdgeMask.LEFT).toBe(8);

    assertKotlinTrblEdgeMask(kotlinMasonFiles, ktMasonConsts, 'Kotlin NsMasonKitBackend');
    assertKotlinTrblEdgeMask(kotlinStandardFiles, ktStdConsts, 'Kotlin NsStandardBackend');
    assertSwiftTrblEdgeMask(swiftStandardFiles, swiftStdConsts, 'Swift NsStandardBackendIOS');
  });

  it('verifies ALL iOS NsStandardBackendIOS props, 2-arg dispatchWidgetProp, shared transform state, and NsFlexDirection enum parity', () => {
    // All 19 Standard widget opcodes (0xB0..0xC2)
    for (const [tsKey, expected] of Object.entries(StandardSabOpcode)) {
      const swiftName = `op${tsKey.toLowerCase().replace(/(^|_)([a-z])/g, (_, __, c: string) => c.toUpperCase())}`;
      expectConstEqual(swiftStdConsts, [swiftName], expected, `Swift ${swiftName}`);
      expectConstEqual(ktStdConsts, [`OP_${tsKey}`], expected, `Kotlin OP_${tsKey}`);
    }

    // All 29 Standard Layout F32 props (1..29)
    for (const [tsKey, expected] of Object.entries(StandardLayoutF32Prop)) {
      const swiftName = `prop${tsKey.toLowerCase().replace(/(^|_)([a-z])/g, (_, __, c: string) => c.toUpperCase())}`;
      expectConstEqual(swiftStdConsts, [swiftName], expected, `Swift ${swiftName}`);
      expectConstEqual(ktStdConsts, [`PROP_${tsKey}`], expected, `Kotlin PROP_${tsKey}`);
    }

    // ALL 25 Standard Layout I32 props (30..54) in BOTH Kotlin and Swift (including propBorderColor=47, propGridRowColPacked=50, per-edge border colors 51..54)
    for (const [tsKey, expected] of Object.entries(StandardLayoutI32Prop)) {
      const swiftName = `prop${tsKey.toLowerCase().replace(/(^|_)([a-z])/g, (_, __, c: string) => c.toUpperCase())}`;
      expectConstEqual(ktStdConsts, [`PROP_${tsKey}`], expected, `Kotlin PROP_${tsKey}`);
      expectConstEqual(swiftStdConsts, [swiftName], expected, `Swift ${swiftName}`);
    }

    // All 26 Swift Standard Widget props
    const swiftWidgetProps: Array<[keyof typeof StandardWidgetProp, string]> = [
      ['TEXT', 'wpropText'],
      ['TEXT_COLOR', 'wpropTextColor'],
      ['FONT_SIZE', 'wpropFontSize'],
      ['FONT_WEIGHT', 'wpropFontWeight'],
      ['FONT_STYLE', 'wpropFontStyle'],
      ['TEXT_ALIGNMENT', 'wpropTextAlignment'],
      ['TEXT_WRAP', 'wpropTextWrap'],
      ['MAX_LINES', 'wpropMaxLines'],
      ['GRID_ROWS_SPEC', 'wpropGridRowsSpec'],
      ['GRID_COLS_SPEC', 'wpropGridColsSpec'],
      ['FONT_FAMILY', 'wpropFontFamily'],
      ['TAP_ENABLED', 'wpropTapEnabled'],
      ['SCROLL_ORIENTATION', 'wpropScrollOrientation'],
      ['IMAGE_SRC', 'wpropImageSrc'],
      ['IMAGE_STRETCH', 'wpropImageStretch'],
      ['IMAGE_TINT_COLOR', 'wpropImageTintColor'],
      ['SCROLL_BAR_INDICATOR_VISIBLE', 'wpropScrollBarVisible'],
      ['HINT', 'wpropHint'],
      ['SECURE', 'wpropSecure'],
      ['EDITABLE', 'wpropEditable'],
      ['CHECKED', 'wpropChecked'],
      ['SLIDER_VALUE', 'wpropSliderValue'],
      ['SLIDER_MIN', 'wpropSliderMin'],
      ['SLIDER_MAX', 'wpropSliderMax'],
      ['BUSY', 'wpropBusy'],
      ['COLOR_TINT', 'wpropColorTint'],
    ];
    for (const [tsKey, swiftName] of swiftWidgetProps) {
      expectConstEqual(swiftStdConsts, [swiftName], StandardWidgetProp[tsKey], `Swift ${swiftName}`);
    }

    // Verify dispatchWidgetProp handles 2-arg propGridRowColPacked (arg1 rowSpan/colSpan) & propBorderColor (arg1 edgeMask)
    const dispatchBody = extractSwiftFunctionBody(swiftStandardFiles, 'dispatchWidgetProp');
    expect(dispatchBody).toContain('case Self.propGridRowColPacked:');
    expect(dispatchBody).toContain('rowSpan');
    expect(dispatchBody).toContain('colSpan');
    expect(dispatchBody).toContain('case Self.propBorderColor:');
    expect(dispatchBody).toContain('edgeMask: arg1');

    // Verify NsStandardBackendIOS shares transform state via NsIOSAnimationEngine (no duplicate NodeTransformState)
    const stdBackendSrc = swiftStandardFiles.find((f) => f.relPath.endsWith('NsStandardBackendIOS.swift'))?.content ?? '';
    expect(stdBackendSrc).not.toContain('struct NodeTransformState');
    expect(stdBackendSrc).toContain('NsIOSAnimationEngine.transformRotate');

    // Verify NsLegacyFlexboxLayoutIOS NsFlexDirection matches sab/mappers.ts (0=row, 1=row-reverse, 2=column, 3=column-reverse)
    const flexDir = extractSwiftEnumCases(swiftStandardFiles, 'NsFlexDirection');
    expect(flexDir.get('row')).toBe(0);
    expect(flexDir.get('rowReverse')).toBe(1);
    expect(flexDir.get('column')).toBe(2);
    expect(flexDir.get('columnReverse')).toBe(3);

    // Verify AnimControlOp & Gesture states across Kotlin and Swift
    expectConstEqual(ktHostConsts, ['CTRL_SET_PLAYBACK_RATE'], KernelAnimControlOp.SET_PLAYBACK_RATE, 'Kotlin CTRL_SET_PLAYBACK_RATE');
    expectConstEqual(swiftHostConsts, ['ctrlSetPlaybackRate'], KernelAnimControlOp.SET_PLAYBACK_RATE, 'Swift ctrlSetPlaybackRate');
  });

  it('matches MBAT v1 opcodes, node kinds, scroll flags/extra, input props, event masks, and ARIA props across TS and C#', () => {
    expect(csharpWinUiFiles.length).toBeGreaterThan(0);
    expectConstEqual(csWinUiConsts, ['ProtocolMagic'], MASON_BATCH_MAGIC, 'C# ProtocolMagic');
    expectConstEqual(csWinUiConsts, ['ProtocolVersion'], MASON_BATCH_VERSION, 'C# ProtocolVersion');

    const csPairs: Array<[string, number]> = [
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
      ['ScrollFlagX', MasonBatchScrollFlag.ScrollX],
      ['ScrollFlagY', MasonBatchScrollFlag.ScrollY],
      ['ScrollFlagShowIndicator', MasonBatchScrollFlag.ShowIndicator],
      ['ScrollExtraApplyScrollTo', MasonBatchScrollExtra.ApplyScrollTo],
      ['ScrollExtraAnimated', MasonBatchScrollExtra.Animated],
      ['InputPropValue', MasonBatchInputProp.Value],
      ['InputPropPlaceholder', MasonBatchInputProp.Placeholder],
      ['InputPropDisabled', MasonBatchInputProp.Disabled],
      ['InputPropReadonly', MasonBatchInputProp.Readonly],
      ['InputPropSecure', MasonBatchInputProp.Secure],
      ['InputPropMultiline', MasonBatchInputProp.Multiline],
      ['InputPropMaxLength', MasonBatchInputProp.MaxLength],
      ['InputPropChecked', MasonBatchInputProp.Checked],
      ['InputPropFocus', MasonBatchInputProp.Focus],
      ['BatchEventTapClick', MasonBatchEventMask.TapClick],
      ['BatchEventPointer', MasonBatchEventMask.Pointer],
      ['BatchEventHover', MasonBatchEventMask.Hover],
      ['BatchEventInputChange', MasonBatchEventMask.InputChange],
      ['BatchEventFocusBlur', MasonBatchEventMask.FocusBlur],
      ['BatchEventScroll', MasonBatchEventMask.Scroll],
      ['BatchEventLayout', MasonBatchEventMask.Layout],
      ['BatchEventKey', MasonBatchEventMask.Key],
      ['PseudoNone', MasonBatchPseudoState.None],
      ['PseudoHover', MasonBatchPseudoState.Hover],
      ['PseudoActive', MasonBatchPseudoState.Active],
      ['PseudoFocus', MasonBatchPseudoState.Focus],
      ['PseudoFocusWithin', MasonBatchPseudoState.FocusWithin],
      ['PseudoFocusVisible', MasonBatchPseudoState.FocusVisible],
      ['PseudoEnabled', MasonBatchPseudoState.Enabled],
      ['PseudoDisabled', MasonBatchPseudoState.Disabled],
      ['PseudoChecked', MasonBatchPseudoState.Checked],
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
    for (const [csName, expected] of csPairs) {
      expectConstEqual(csWinUiConsts, [csName], expected, `C# ${csName}`);
    }
  });
});
