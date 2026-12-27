#!/usr/bin/env node
/**
 * Static iOS source, opcode parity, and dynamic widget verifier (Windows / macOS / Linux).
 *
 * Checks:
 *  1. Parses `native/kernel/include/ns_kernel.h` and `packages/compat/src/sab-android.ts` and
 *     verifies every kernel/layout/host/standard/universal opcode and `NsBackendIds` constant in
 *     `packages/ios-runtime/Sources/NsExperimentIosRuntime/NsIosOpcodes.swift` matches 1:1.
 *  2. Validates all `.swift`, `.h`, `.m`, `.mm` files under `packages/*\/platforms/ios/**`,
 *     `packages/ios-runtime/**`, and `native/ios-bridge/**` for:
 *       - balanced `{}`, `()`, `[]` (comment- and string-literal-aware)
 *       - zero `import Mason*` in `ios-runtime`, `compat`, `widget-collection-view`, `image-cache`
 *       - valid `#if` / `#elseif` / `#else` / `#endif` nesting, including `#if canImport(UIKit)`
 *  3. Verifies all `Package.swift` target `path:` directories exist.
 *  4. Verifies dynamic widget names and prop names in iOS Swift plugins match Android Kotlin plugins
 *     (`standard/Badge`, `standard/ListPicker`, `standard/DatePicker`, `standard/TimePicker`,
 *     `ns/CollectionView`, `ns/ImageCacheIt`).
 *
 * Usage:
 *   node scripts/verify-ios-sources.mjs [--require-all]
 */

import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..');
const requireAll = process.argv.includes('--require-all');

const errors = [];
const skips = [];

function rel(filePath) {
  return path.relative(repoRoot, filePath).replace(/\\/g, '/');
}

function addError(filePath, line, message) {
  errors.push(`${rel(filePath)}:${line}: ${message}`);
}

function addSkip(label) {
  skips.push(label);
}

function parseIntLiteral(raw) {
  const cleaned = raw.replace(/[uUlL_]/g, '').trim();
  if (cleaned.startsWith('0x') || cleaned.startsWith('0X')) {
    return Number.parseInt(cleaned.slice(2), 16);
  }
  const shiftMatch = /^\(?\s*1\s*<<\s*(\d+)\s*\)?$/.exec(cleaned);
  if (shiftMatch) {
    return 1 << Number.parseInt(shiftMatch[1], 10);
  }
  if (/^\(\s*1\s*<<\s*\d+\s*\)\s*\|\s*\(\s*1\s*<<\s*\d+\s*\)$/.test(cleaned)) {
    const parts = cleaned.match(/\d+/g);
    if (parts && parts.length === 4) {
      return (1 << Number.parseInt(parts[1], 10)) | (1 << Number.parseInt(parts[3], 10));
    }
  }
  const parsed = Number.parseInt(cleaned, 10);
  return Number.isNaN(parsed) ? null : parsed;
}

function parseKernelHeader(headerPath) {
  const text = readFileSync(headerPath, 'utf8');
  const constants = new Map();
  const enumLineRe = /\b(NS_OP_[A-Z0-9_]+|NS_A11Y_PROP_[A-Z0-9_]+|NS_VISIBILITY_[A-Z0-9_]+)\s*=\s*(0x[0-9a-fA-F]+|\d+)/g;
  let m;
  while ((m = enumLineRe.exec(text)) !== null) {
    const val = parseIntLiteral(m[2]);
    if (val !== null) constants.set(m[1], val);
  }
  return constants;
}

function parseObjectBlockConstants(tsText, exportName) {
  const startRe = new RegExp(`export\\s+const\\s+${exportName}\\s*=\\s*\\{`);
  const startMatch = startRe.exec(tsText);
  if (!startMatch) return new Map();
  const braceStart = startMatch.index + startMatch[0].length - 1;
  let depth = 0;
  let endIdx = -1;
  for (let i = braceStart; i < tsText.length; i++) {
    if (tsText[i] === '{') depth++;
    else if (tsText[i] === '}') {
      depth--;
      if (depth === 0) {
        endIdx = i;
        break;
      }
    }
  }
  if (endIdx === -1) return new Map();
  const body = tsText.slice(braceStart + 1, endIdx);
  const map = new Map();
  for (const rawLine of body.split(/\r?\n/)) {
    const line = rawLine.replace(/\/\/.*$/, '').trim();
    const kv = /^([A-Z0-9_]+)\s*:\s*([^,]+),?$/.exec(line);
    if (!kv) continue;
    const val = parseIntLiteral(kv[2]);
    if (val !== null) map.set(kv[1], val);
  }
  return map;
}

function parseSabAndroidConstants(sabPath) {
  const text = readFileSync(sabPath, 'utf8');
  const backends = new Map();
  const backendRe = /export\s+const\s+(BACKEND_[A-Z0-9_]+)\s*=\s*(0x[0-9a-fA-F]+|\d+)/g;
  let m;
  while ((m = backendRe.exec(text)) !== null) {
    const val = parseIntLiteral(m[2]);
    if (val !== null) backends.set(m[1], val);
  }
  return {
    backends,
    kernelOps: parseObjectBlockConstants(text, 'StandardKernelOpcode'),
    standardWidgets: parseObjectBlockConstants(text, 'STANDARD_WIDGET_OPCODE'),
    layoutUnits: parseObjectBlockConstants(text, 'StandardLayoutUnit'),
    layoutF32Props: parseObjectBlockConstants(text, 'StandardLayoutF32Prop'),
    layoutI32Props: parseObjectBlockConstants(text, 'StandardLayoutI32Prop'),
    edgeMasks: parseObjectBlockConstants(text, 'StandardEdgeMask'),
    widgetProps: parseObjectBlockConstants(text, 'StandardWidgetProp'),
    a11yProps: parseObjectBlockConstants(text, 'StandardA11yProp'),
  };
}

function parseSwiftNumericConstants(swiftPath) {
  const text = readFileSync(swiftPath, 'utf8');
  const lines = text.split(/\r?\n/);
  const byScope = new Map();
  const flat = new Map();
  const scopeStack = [];
  const braceDepthAtScope = [];
  let braceDepth = 0;

  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i].replace(/\/\/.*$/, '');
    const typeMatch = /\b(?:public\s+|internal\s+)?(?:enum|struct)\s+([A-Za-z0-9_]+)/.exec(raw);
    if (typeMatch) {
      scopeStack.push(typeMatch[1]);
      braceDepthAtScope.push(braceDepth + 1);
    }

    const constMatch =
      /\b(?:public\s+|internal\s+)?(?:static\s+)?let\s+([A-Za-z0-9_]+)(?:\s*:\s*[A-Za-z0-9_]+)?\s*=\s*(.+)$/.exec(
        raw,
      );
    if (constMatch) {
      const scope = scopeStack[scopeStack.length - 1] ?? '';
      const expr = constMatch[2].trim();
      let val = parseIntLiteral(expr);
      if (val === null && expr.includes('|')) {
        const scopeMap = byScope.get(scope);
        const parts = expr.split('|').map((p) => p.trim());
        if (scopeMap && parts.every((p) => scopeMap.has(p))) {
          val = parts.reduce((acc, p) => acc | scopeMap.get(p).value, 0);
        }
      }
      if (val !== null) {
        const entry = { value: val, line: i + 1, scope };
        if (!byScope.has(scope)) byScope.set(scope, new Map());
        byScope.get(scope).set(constMatch[1], entry);
        flat.set(`${scope}.${constMatch[1]}`, entry);
      }
    }

    const caseMatch = /\bcase\s+([A-Za-z0-9_]+)\s*=\s*(0x[0-9a-fA-F_]+|\d+)/.exec(raw);
    if (caseMatch) {
      const val = parseIntLiteral(caseMatch[2]);
      if (val !== null) {
        const scope = scopeStack[scopeStack.length - 1] ?? '';
        const entry = { value: val, line: i + 1, scope };
        if (!byScope.has(scope)) byScope.set(scope, new Map());
        byScope.get(scope).set(caseMatch[1], entry);
        flat.set(`${scope}.${caseMatch[1]}`, entry);
      }
    }

    for (const ch of raw) {
      if (ch === '{') braceDepth++;
      else if (ch === '}') {
        braceDepth--;
        while (
          braceDepthAtScope.length > 0 &&
          braceDepth < braceDepthAtScope[braceDepthAtScope.length - 1]
        ) {
          braceDepthAtScope.pop();
          scopeStack.pop();
        }
      }
    }
  }
  return { byScope, flat };
}

function toCamelCase(screamingSnake) {
  const parts = screamingSnake.toLowerCase().split('_');
  return parts
    .map((p, idx) => (idx === 0 ? p : p.charAt(0).toUpperCase() + p.slice(1)))
    .join('');
}

function findSwiftConstValue(parsed, candidateNames, scopeName) {
  const normalized = candidateNames.map((n) => n.replace(/[^a-zA-Z0-9]/g, '').toLowerCase());
  const sourceMap = scopeName ? parsed.byScope.get(scopeName) : parsed.flat;
  if (!sourceMap) return null;
  for (const [key, entry] of sourceMap.entries()) {
    const bare = scopeName ? key : (key.split('.').pop() ?? '');
    const normBare = bare.replace(/[^a-zA-Z0-9]/g, '').toLowerCase();
    if (normalized.includes(normBare)) {
      return { name: scopeName ? `${scopeName}.${bare}` : key, ...entry };
    }
  }
  return null;
}

function verifyOpcodeParity() {
  const kernelHeaderPath = path.join(repoRoot, 'native', 'kernel', 'include', 'ns_kernel.h');
  const sabAndroidPath = path.join(repoRoot, 'packages', 'compat', 'src', 'sab-android.ts');
  const swiftOpcodesPath = path.join(
    repoRoot,
    'packages',
    'ios-runtime',
    'Sources',
    'NsExperimentIosRuntime',
    'NsIosOpcodes.swift',
  );

  if (!existsSync(kernelHeaderPath)) {
    addError(kernelHeaderPath, 1, 'Missing canonical ns_kernel.h');
    return;
  }
  if (!existsSync(sabAndroidPath)) {
    addError(sabAndroidPath, 1, 'Missing canonical sab-android.ts');
    return;
  }
  if (!existsSync(swiftOpcodesPath)) {
    if (requireAll) {
      addError(swiftOpcodesPath, 1, 'Missing required NsIosOpcodes.swift');
    } else {
      addSkip(`opcode parity: ${rel(swiftOpcodesPath)} not present yet`);
    }
    return;
  }

  const kernelConsts = parseKernelHeader(kernelHeaderPath);
  const sab = parseSabAndroidConstants(sabAndroidPath);
  const swift = parseSwiftNumericConstants(swiftOpcodesPath);

  const checkConst = (label, expected, candidates, scopeName) => {
    const found = findSwiftConstValue(swift, candidates, scopeName);
    if (!found) {
      const where = scopeName ? ` in ${scopeName}` : '';
      addError(
        swiftOpcodesPath,
        1,
        `Missing Swift constant for ${label}${where} (expected 0x${expected.toString(16)}, looked for ${candidates.join(' | ')})`,
      );
      return;
    }
    if (found.value !== expected) {
      addError(
        swiftOpcodesPath,
        found.line,
        `Opcode mismatch for ${label} (${found.name}): Swift has 0x${found.value.toString(16)} (${found.value}), expected 0x${expected.toString(16)} (${expected})`,
      );
    }
  };

  // 1. Kernel/layout/host/universal/a11y/visibility constants from ns_kernel.h (strictly scoped)
  for (const [cName, value] of kernelConsts.entries()) {
    let scopeName = 'NsKernelOpcode';
    let stripped = cName.replace(/^NS_OP_/, '');
    if (cName.startsWith('NS_OP_HOST_')) {
      scopeName = 'NsHostOpcode';
      stripped = cName.replace(/^NS_OP_HOST_/, '');
    } else if (cName.startsWith('NS_OP_WIDGET_')) {
      scopeName = 'NsUniversalOpcode';
      stripped = cName.replace(/^NS_OP_WIDGET_/, '');
    } else if (cName.startsWith('NS_A11Y_PROP_')) {
      scopeName = 'NsA11yProp';
      stripped = cName.replace(/^NS_A11Y_PROP_/, '');
    } else if (cName.startsWith('NS_VISIBILITY_')) {
      scopeName = 'NsVisibility';
      stripped = cName.replace(/^NS_VISIBILITY_/, '');
    }
    const candidates = [
      cName,
      stripped,
      toCamelCase(stripped),
      toCamelCase(cName),
    ];
    checkConst(cName, value, candidates, scopeName);
  }

  // 2. Backend IDs
  for (const [name, value] of sab.backends.entries()) {
    const short = name.replace(/^BACKEND_/, '');
    checkConst(`NsBackendIds.${short}`, value, [name, short, toCamelCase(name), toCamelCase(short)], 'NsBackendIds');
  }

  // 3. Standard widget opcodes (0xB0..0xC2)
  for (const [name, value] of sab.standardWidgets.entries()) {
    const short = name.replace(/^STANDARD_/, '');
    const candidates = [name, short, toCamelCase(name), toCamelCase(short)];
    if (short === 'SWITCH') {
      candidates.push('switchControl');
    }
    checkConst(name, value, candidates, 'NsStandardOpcode');
  }

  // 4. Layout F32/I32, WidgetProp, EdgeMask, LayoutUnit, A11yProp
  const tables = [
    ['StandardLayoutUnit', sab.layoutUnits, 'NsStandardLayoutUnit'],
    ['StandardLayoutF32Prop', sab.layoutF32Props, 'NsStandardLayoutF32Prop'],
    ['StandardLayoutI32Prop', sab.layoutI32Props, 'NsStandardLayoutI32Prop'],
    ['StandardEdgeMask', sab.edgeMasks, 'NsStandardEdgeMask'],
    ['StandardWidgetProp', sab.widgetProps, 'NsStandardProp'],
    ['StandardA11yProp', sab.a11yProps, 'NsA11yProp'],
  ];
  for (const [tableName, table, scopeName] of tables) {
    for (const [name, value] of table.entries()) {
      checkConst(`${tableName}.${name}`, value, [name, toCamelCase(name)], scopeName);
    }
  }
}

function collectSourceFiles() {
  const results = [];
  const exts = new Set(['.swift', '.h', '.m', '.mm']);

  const walk = (dir) => {
    if (!existsSync(dir)) return;
    let entries;
    try {
      entries = readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      if (entry.name.startsWith('.') || entry.name === 'node_modules' || entry.name === 'build') {
        continue;
      }
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        if (entry.name.toLowerCase().endsWith('.xcframework')) continue;
        walk(full);
      } else if (entry.isFile() && exts.has(path.extname(entry.name).toLowerCase())) {
        results.push(full);
      }
    }
  };

  const packagesDir = path.join(repoRoot, 'packages');
  if (existsSync(packagesDir)) {
    for (const entry of readdirSync(packagesDir, { withFileTypes: true })) {
      if (!entry.isDirectory()) continue;
      walk(path.join(packagesDir, entry.name, 'platforms', 'ios'));
    }
  }

  const iosRuntimeDir = path.join(repoRoot, 'packages', 'ios-runtime');
  if (existsSync(iosRuntimeDir)) {
    walk(iosRuntimeDir);
  } else if (requireAll) {
    addError(iosRuntimeDir, 1, 'Missing required packages/ios-runtime directory');
  } else {
    addSkip('packages/ios-runtime/ not present yet');
  }

  const iosBridgeDir = path.join(repoRoot, 'native', 'ios-bridge');
  if (existsSync(iosBridgeDir)) {
    walk(iosBridgeDir);
  } else if (requireAll) {
    addError(iosBridgeDir, 1, 'Missing required native/ios-bridge directory');
  } else {
    addSkip('native/ios-bridge/ not present yet');
  }

  return results.sort();
}

function checkBalancedDelimitersAndDirectives(filePath) {
  const text = readFileSync(filePath, 'utf8');
  const isSwift = path.extname(filePath).toLowerCase() === '.swift';
  const lines = text.split(/\r?\n/);

  // 1. Check balanced delimiters with comment/string awareness
  const stack = [];
  const openers = { '{': '}', '(': ')', '[': ']' };
  const closers = { '}': '{', ')': '(', ']': '[' };
  let line = 1;
  let blockCommentDepth = 0;
  let inLineComment = false;
  let inString = false;
  let inMultilineString = false;
  let inChar = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    const next = text[i + 1];

    if (ch === '\n') {
      line++;
      inLineComment = false;
      continue;
    }

    if (inLineComment) continue;

    if (blockCommentDepth > 0) {
      if (isSwift && ch === '/' && next === '*') {
        blockCommentDepth++;
        i++;
      } else if (ch === '*' && next === '/') {
        blockCommentDepth--;
        i++;
      }
      continue;
    }

    if (inMultilineString) {
      if (ch === '\\') {
        i++;
        continue;
      }
      if (ch === '"' && next === '"' && text[i + 2] === '"') {
        inMultilineString = false;
        i += 2;
      }
      continue;
    }

    if (inString) {
      if (ch === '\\') {
        i++;
        continue;
      }
      if (ch === '"') {
        inString = false;
      }
      continue;
    }

    if (inChar) {
      if (ch === '\\') {
        i++;
        continue;
      }
      if (ch === "'") {
        inChar = false;
      }
      continue;
    }

    if (ch === '/' && next === '/') {
      inLineComment = true;
      i++;
      continue;
    }
    if (ch === '/' && next === '*') {
      blockCommentDepth = 1;
      i++;
      continue;
    }
    if (isSwift && ch === '"' && next === '"' && text[i + 2] === '"') {
      inMultilineString = true;
      i += 2;
      continue;
    }
    if (ch === '"') {
      inString = true;
      continue;
    }
    if (!isSwift && ch === "'") {
      inChar = true;
      continue;
    }

    if (openers[ch]) {
      stack.push({ ch, line });
    } else if (closers[ch]) {
      const top = stack.pop();
      if (!top) {
        addError(filePath, line, `Unmatched closing '${ch}'`);
      } else if (openers[top.ch] !== ch) {
        addError(
          filePath,
          line,
          `Mismatched delimiter: expected '${openers[top.ch]}' (opened at line ${top.line}), found '${ch}'`,
        );
      }
    }
  }

  if (blockCommentDepth > 0) {
    addError(filePath, line, 'Unterminated block comment /* ... */');
  }
  if (inString || inMultilineString) {
    addError(filePath, line, 'Unterminated string literal');
  }
  for (const unclosed of stack) {
    addError(filePath, unclosed.line, `Unclosed '${unclosed.ch}'`);
  }

  // 2. Check #if / #elseif / #else / #endif pairing (especially #if canImport(UIKit))
  const condStack = [];
  for (let idx = 0; idx < lines.length; idx++) {
    const trimmed = lines[idx].trim();
    const condMatch = /^#\s*(if|ifdef|ifndef|elseif|elif|else|endif)\b(.*)$/.exec(trimmed);
    if (!condMatch) continue;
    const directive = condMatch[1];
    const arg = condMatch[2].trim();
    if (directive === 'if' || directive === 'ifdef' || directive === 'ifndef') {
      condStack.push({ directive, arg, line: idx + 1 });
    } else if (directive === 'elseif' || directive === 'elif' || directive === 'else') {
      if (condStack.length === 0) {
        addError(filePath, idx + 1, `Orphan '#${directive}' without matching '#if'`);
      }
    } else if (directive === 'endif') {
      if (condStack.length === 0) {
        addError(filePath, idx + 1, "Orphan '#endif' without matching '#if'");
      } else {
        condStack.pop();
      }
    }
  }
  for (const open of condStack) {
    const label = open.arg ? `#${open.directive} ${open.arg}` : `#${open.directive}`;
    addError(filePath, open.line, `Unclosed '${label}' directive`);
  }

  // 3. Enforce zero `import Mason` in non-Mason packages
  const relPath = rel(filePath);
  const forbidsMason =
    relPath.startsWith('packages/ios-runtime/') ||
    relPath.startsWith('packages/compat/') ||
    relPath.startsWith('packages/widget-collection-view/') ||
    relPath.startsWith('packages/image-cache/') ||
    relPath.startsWith('packages/widget-navigation/') ||
    relPath.startsWith('packages/core/');
  if (forbidsMason) {
    for (let idx = 0; idx < lines.length; idx++) {
      const code = lines[idx].replace(/\/\/.*$/, '');
      if (/\bimport\s+Mason\w*\b/.test(code) || /#include\s+[<"]mason/i.test(code)) {
        addError(
          filePath,
          idx + 1,
          `Forbidden Mason import in zero-Mason package (${relPath})`,
        );
      }
    }
  }
}

function verifyPackageSwift() {
  const pkgSwiftPath = path.join(repoRoot, 'Package.swift');
  if (!existsSync(pkgSwiftPath)) {
    if (requireAll) {
      addError(pkgSwiftPath, 1, 'Missing required root Package.swift');
    } else {
      addSkip('Package.swift not present yet');
    }
    return;
  }

  const text = readFileSync(pkgSwiftPath, 'utf8');
  const pathRe = /path\s*:\s*"([^"]+)"/g;
  let m;
  while ((m = pathRe.exec(text)) !== null) {
    const targetRel = m[1];
    const line = text.slice(0, m.index).split(/\r?\n/).length;
    const resolved = path.join(repoRoot, targetRel);
    if (!existsSync(resolved) || !statSync(resolved).isDirectory()) {
      addError(pkgSwiftPath, line, `Package.swift target path does not exist: "${targetRel}"`);
    }
  }
}

function parseKotlinDynamicWidgets(ktPath) {
  if (!existsSync(ktPath)) return new Map();
  const text = readFileSync(ktPath, 'utf8');
  const consts = new Map();
  const constRe = /const\s+val\s+([A-Z0-9_]+)\s*=\s*"([^"]+)"/g;
  let m;
  while ((m = constRe.exec(text)) !== null) {
    consts.set(m[1], m[2]);
  }

  const widgets = new Map();
  const regRe = /registerWidget\(\s*(?:"([^"]+)"|([A-Z0-9_]+))\s*\)\s*\{/g;
  while ((m = regRe.exec(text)) !== null) {
    const name = m[1] ?? consts.get(m[2]);
    if (!name) continue;
    let depth = 1;
    let end = m.index + m[0].length;
    while (end < text.length && depth > 0) {
      if (text[end] === '{') depth++;
      else if (text[end] === '}') depth--;
      end++;
    }
    const block = text.slice(m.index, end);
    const props = new Set();
    const propRe = /\bon(?:Str|I32|F32|Bool|Color|Json)?Prop\(\s*"([^"]+)"\s*\)/g;
    let pm;
    while ((pm = propRe.exec(block)) !== null) {
      props.add(pm[1]);
    }
    widgets.set(name, props);
  }
  return widgets;
}

function parseSwiftDynamicWidgets(swiftFiles) {
  const widgets = new Map();
  for (const filePath of swiftFiles) {
    const text = readFileSync(filePath, 'utf8');
    const consts = new Map();
    const constRe = /\bstatic\s+let\s+([A-Za-z0-9_]+)(?:\s*:\s*String)?\s*=\s*"([^"]+)"/g;
    let cm;
    while ((cm = constRe.exec(text)) !== null) {
      consts.set(cm[1], cm[2]);
    }
    const regRe = /register(?:Widget)?\(\s*(?:name\s*:\s*)?(?:"([^"]+)"|(?:Self\.)?([A-Za-z0-9_]+))[\s\S]*?\{/g;
    let m;
    while ((m = regRe.exec(text)) !== null) {
      const name = m[1] ?? consts.get(m[2]);
      if (!name || !name.includes('/')) continue;
      let depth = 1;
      let end = m.index + m[0].length;
      while (end < text.length && depth > 0) {
        if (text[end] === '{') depth++;
        else if (text[end] === '}') depth--;
        end++;
      }
      const block = text.slice(m.index, end);
      const props = new Set();
      const propRe = /\bon(?:Str|I32|F32|Bool|Color|Json)?Prop\(\s*"([^"]+)"/g;
      let pm;
      while ((pm = propRe.exec(block)) !== null) {
        props.add(pm[1]);
      }
      widgets.set(name, { filePath, line: text.slice(0, m.index).split(/\r?\n/).length, props });
    }
  }
  return widgets;
}

function verifyAnimAndGestureParity() {
  const animKtPath = path.join(
    repoRoot,
    'apps/demo/App_Resources/Android/src/main/java/org/nativescript/experiment/NsAnimProtocol.kt',
  );
  const gesturesTsPath = path.join(repoRoot, 'packages/widget-gestures/src/index.ts');
  const swiftOpcodesPath = path.join(
    repoRoot,
    'packages/ios-runtime/Sources/NsExperimentIosRuntime/NsIosOpcodes.swift',
  );
  if (!existsSync(animKtPath) || !existsSync(gesturesTsPath) || !existsSync(swiftOpcodesPath)) {
    return;
  }

  const swift = parseSwiftNumericConstants(swiftOpcodesPath);
  const animKt = readFileSync(animKtPath, 'utf8');
  const ktConstRe = /const\s+val\s+([A-Z0-9_]+)\s*=\s*(0x[0-9a-fA-F]+|\d+)/g;
  let m;
  while ((m = ktConstRe.exec(animKt)) !== null) {
    const name = m[1];
    const expected = parseIntLiteral(m[2]);
    if (expected === null) continue;
    const found = findSwiftConstValue(swift, [name, toCamelCase(name)], 'NsAnimProtocol');
    if (!found) {
      addError(
        swiftOpcodesPath,
        1,
        `Missing Swift constant for NsAnimProtocol.${name} (expected 0x${expected.toString(16)})`,
      );
    } else if (found.value !== expected) {
      addError(
        swiftOpcodesPath,
        found.line,
        `Mismatch for NsAnimProtocol.${name}: Swift has 0x${found.value.toString(16)}, expected 0x${expected.toString(16)}`,
      );
    }
  }

  const gesturesTs = readFileSync(gesturesTsPath, 'utf8');
  const parseTsConstObj = (objName) => {
    const re = new RegExp(`export\\s+const\\s+${objName}\\s*=\\s*\\{([\\s\\S]*?)\\}\\s*as\\s+const`);
    const match = re.exec(gesturesTs);
    if (!match) return new Map();
    const out = new Map();
    for (const rawLine of match[1].split(/\r?\n/)) {
      const line = rawLine.replace(/\/\/.*$/, '').trim();
      const kv = /^([A-Z0-9_]+)\s*:\s*([^,]+),?$/.exec(line);
      if (!kv) continue;
      const val = parseIntLiteral(kv[2]);
      if (val !== null) out.set(kv[1], val);
    }
    return out;
  };
  for (const [objName, scopeName] of [
    ['GestureProp', 'NsGestureProp'],
    ['GestureType', 'NsGestureType'],
    ['GestureState', 'NsGestureState'],
    ['SwipeDirection', 'NsSwipeDirection'],
  ]) {
    for (const [name, expected] of parseTsConstObj(objName).entries()) {
      const found = findSwiftConstValue(swift, [name, toCamelCase(name)], scopeName);
      if (!found) {
        addError(
          swiftOpcodesPath,
          1,
          `Missing Swift constant for ${objName}.${name} in ${scopeName} (expected ${expected})`,
        );
      } else if (found.value !== expected) {
        addError(
          swiftOpcodesPath,
          found.line,
          `Mismatch for ${objName}.${name} (${found.name}): Swift has ${found.value}, expected ${expected}`,
        );
      }
    }
  }
}

function verifyDynamicWidgetParity(sourceFiles) {
  const kotlinFiles = [
    path.join(repoRoot, 'packages/compat/platforms/android/src/main/java/org/nativescript/experiment/standard/NsStandardWidgetPlugin.kt'),
    path.join(repoRoot, 'packages/compat/platforms/android/src/main/java/org/nativescript/experiment/standard/NsPickerWidgetPlugin.kt'),
    path.join(repoRoot, 'packages/widget-collection-view/platforms/android/src/main/java/org/nativescript/experiment/collectionview/NsCollectionViewPlugin.kt'),
    path.join(repoRoot, 'packages/image-cache/platforms/android/src/main/java/org/nativescript/experiment/imagecache/NsImageCacheWidgetPlugin.kt'),
    path.join(repoRoot, 'packages/widget-navigation/platforms/android/src/main/java/org/nativescript/experiment/navigation/NsActionBarWidgetPlugin.kt'),
    path.join(repoRoot, 'packages/widget-navigation/platforms/android/src/main/java/org/nativescript/experiment/navigation/NsFragmentHostPlugin.kt'),
    path.join(repoRoot, 'packages/core/platforms/android/src/main/java/org/nativescript/experiment/core/NsBottomSheetWidgetPlugin.kt'),
    path.join(repoRoot, 'packages/core/platforms/android/src/main/java/org/nativescript/experiment/core/NsPickerUniversalPlugin.kt'),
    path.join(repoRoot, 'packages/core/platforms/android/src/main/java/org/nativescript/experiment/core/NsProgressWidgetPlugin.kt'),
    path.join(repoRoot, 'packages/core/platforms/android/src/main/java/org/nativescript/experiment/core/NsTextViewWidgetPlugin.kt'),
    path.join(repoRoot, 'packages/core/platforms/android/src/main/java/org/nativescript/experiment/core/NsWebViewWidgetPlugin.kt'),
  ];

  const expectedWidgets = new Map();
  for (const kt of kotlinFiles) {
    for (const [name, props] of parseKotlinDynamicWidgets(kt).entries()) {
      expectedWidgets.set(name, props);
    }
  }

  const swiftFiles = sourceFiles.filter((f) => path.extname(f).toLowerCase() === '.swift');
  const swiftWidgets = parseSwiftDynamicWidgets(swiftFiles);

  const requiredNames = [
    'standard/Badge',
    'standard/ListPicker',
    'standard/DatePicker',
    'standard/TimePicker',
    'ns/CollectionView',
    'ns/ImageCacheIt',
    'ns/ActionBar',
    'ns/FragmentHost',
    'ns/BottomSheet',
    'ns/ListPicker',
    'ns/DatePicker',
    'ns/ActivityIndicator',
    'ns/Progress',
    'ns/TextView',
    'ns/WebView',
  ];

  for (const widgetName of requiredNames) {
    const androidProps = expectedWidgets.get(widgetName);
    const iosEntry = swiftWidgets.get(widgetName);
    if (!iosEntry) {
      if (requireAll) {
        addError(
          path.join(repoRoot, 'packages'),
          1,
          `Missing iOS Swift dynamic widget registration for "${widgetName}"`,
        );
      } else {
        addSkip(`dynamic widget "${widgetName}" Swift plugin not present yet`);
      }
      continue;
    }
    if (!androidProps) continue;
    for (const prop of androidProps) {
      if (!iosEntry.props.has(prop)) {
        addError(
          iosEntry.filePath,
          iosEntry.line,
          `Dynamic widget "${widgetName}" is missing Android prop "${prop}"`,
        );
      }
    }
  }
}

function main() {
  verifyOpcodeParity();
  verifyAnimAndGestureParity();
  const sourceFiles = collectSourceFiles();
  for (const filePath of sourceFiles) {
    checkBalancedDelimitersAndDirectives(filePath);
  }
  verifyPackageSwift();
  verifyDynamicWidgetParity(sourceFiles);

  console.log(`[verify-ios-sources] Checked ${sourceFiles.length} iOS source file(s).`);
  for (const note of skips) {
    console.log(`[verify-ios-sources] SKIP: ${note}`);
  }
  if (errors.length > 0) {
    console.error(`[verify-ios-sources] FAIL (${errors.length} error(s)):`);
    for (const err of errors) {
      console.error(`  ${err}`);
    }
    process.exit(1);
  }
  console.log('[verify-ios-sources] PASS');
}

main();
