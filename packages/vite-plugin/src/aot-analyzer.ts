import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { extname, join } from 'node:path';
import type {
  AotCompatibilityReason,
  AotCompatibilityResult,
} from './types.js';

const SOURCE_EXTENSIONS = new Set([
  '.ts',
  '.tsx',
  '.mts',
  '.cts',
  '.js',
  '.jsx',
  '.mjs',
  '.cjs',
]);

/**
 * Replaces comments and string literal contents with spaces while preserving
 * line breaks, so static pattern scans never trigger false positives on
 * comments or string literals.
 */
function stripCommentsAndStrings(source: string): string {
  const out: string[] = [];
  const len = source.length;
  let i = 0;

  while (i < len) {
    const ch = source[i]!;
    const next = i + 1 < len ? source[i + 1] : '';

    // Single-line comment
    if (ch === '/' && next === '/') {
      out.push('  ');
      i += 2;
      while (i < len && source[i] !== '\n') {
        out.push(' ');
        i += 1;
      }
      continue;
    }

    // Multi-line comment
    if (ch === '/' && next === '*') {
      out.push('  ');
      i += 2;
      while (i < len) {
        const c = source[i]!;
        if (c === '*' && i + 1 < len && source[i + 1] === '/') {
          out.push('  ');
          i += 2;
          break;
        }
        out.push(c === '\n' ? '\n' : ' ');
        i += 1;
      }
      continue;
    }

    // Single or double quoted strings
    if (ch === "'" || ch === '"') {
      const quote = ch;
      out.push(quote);
      i += 1;
      while (i < len) {
        const c = source[i]!;
        if (c === '\\' && i + 1 < len) {
          out.push('  ');
          i += 2;
          continue;
        }
        if (c === quote) {
          out.push(quote);
          i += 1;
          break;
        }
        out.push(c === '\n' ? '\n' : ' ');
        i += 1;
      }
      continue;
    }

    // Template literal (preserve `${...}` expressions, blank out raw text)
    if (ch === '`') {
      out.push('`');
      i += 1;
      while (i < len) {
        const c = source[i]!;
        if (c === '\\' && i + 1 < len) {
          out.push('  ');
          i += 2;
          continue;
        }
        if (c === '`') {
          out.push('`');
          i += 1;
          break;
        }
        if (c === '$' && i + 1 < len && source[i + 1] === '{') {
          out.push('${');
          i += 2;
          let depth = 1;
          while (i < len && depth > 0) {
            const inner = source[i]!;
            if (inner === '{') depth += 1;
            else if (inner === '}') depth -= 1;
            out.push(inner);
            i += 1;
          }
          continue;
        }
        out.push(c === '\n' ? '\n' : ' ');
        i += 1;
      }
      continue;
    }

    out.push(ch);
    i += 1;
  }

  return out.join('');
}

/**
 * Strips comments only (keeping string literals intact) for import/require specifier scanning.
 */
function stripCommentsOnly(source: string): string {
  const out: string[] = [];
  const len = source.length;
  let i = 0;

  while (i < len) {
    const ch = source[i]!;
    const next = i + 1 < len ? source[i + 1] : '';

    if (ch === '/' && next === '/') {
      out.push('  ');
      i += 2;
      while (i < len && source[i] !== '\n') {
        out.push(' ');
        i += 1;
      }
      continue;
    }

    if (ch === '/' && next === '*') {
      out.push('  ');
      i += 2;
      while (i < len) {
        const c = source[i]!;
        if (c === '*' && i + 1 < len && source[i + 1] === '/') {
          out.push('  ');
          i += 2;
          break;
        }
        out.push(c === '\n' ? '\n' : ' ');
        i += 1;
      }
      continue;
    }

    if (ch === "'" || ch === '"' || ch === '`') {
      const quote = ch;
      out.push(quote);
      i += 1;
      while (i < len) {
        const c = source[i]!;
        out.push(c);
        if (c === '\\' && i + 1 < len) {
          out.push(source[i + 1]!);
          i += 2;
          continue;
        }
        i += 1;
        if (c === quote) {
          break;
        }
      }
      continue;
    }

    out.push(ch);
    i += 1;
  }

  return out.join('');
}

function lineNumberAt(text: string, index: number): number {
  let line = 1;
  for (let i = 0; i < index && i < text.length; i += 1) {
    if (text[i] === '\n') {
      line += 1;
    }
  }
  return line;
}

export function extractPackageNameFromSpecifier(specifier: string): string | null {
  if (
    specifier.startsWith('.') ||
    specifier.startsWith('/') ||
    specifier.startsWith('node:') ||
    specifier.startsWith('virtual:')
  ) {
    return null;
  }
  if (specifier.startsWith('@')) {
    const parts = specifier.split('/');
    if (parts.length >= 2 && parts[0] && parts[1]) {
      return `${parts[0]}/${parts[1]}`;
    }
    return null;
  }
  const firstSlash = specifier.indexOf('/');
  return firstSlash === -1 ? specifier : specifier.slice(0, firstSlash);
}

/**
 * Extracts static ESM `import`/`export ... from` specifiers, `import('...')`, and
 * `require('...')` string specifiers from a source file.
 */
export function extractStaticImports(source: string): string[] {
  const noComments = stripCommentsOnly(source);
  const specifiers = new Set<string>();

  const sideEffectImportRe = /(?:^|[^\w$])import\s+['"]([^'"]+)['"]/gm;
  for (const match of noComments.matchAll(sideEffectImportRe)) {
    const spec = match[1];
    if (spec) {
      specifiers.add(spec);
    }
  }

  const importExportFromRe =
    /(?:^|[^\w$])(?:import|export)\s+(?:type\s+)?[^;'"]+\s+from\s+['"]([^'"]+)['"]/gm;
  for (const match of noComments.matchAll(importExportFromRe)) {
    const spec = match[1];
    if (spec) {
      specifiers.add(spec);
    }
  }

  const dynamicImportRe = /(?:^|[^\w$.])import\s*\(\s*['"]([^'"]+)['"]\s*\)/gm;
  for (const match of noComments.matchAll(dynamicImportRe)) {
    const spec = match[1];
    if (spec) {
      specifiers.add(spec);
    }
  }

  const requireRe = /(?:^|[^\w$.])require\s*\(\s*['"]([^'"]+)['"]\s*\)/gm;
  for (const match of noComments.matchAll(requireRe)) {
    const spec = match[1];
    if (spec) {
      specifiers.add(spec);
    }
  }

  return [...specifiers];
}

function makeReason(
  code: AotCompatibilityReason['code'],
  message: string,
  file: string | undefined,
  line: number,
): AotCompatibilityReason {
  if (file !== undefined) {
    return { code, message, file, line };
  }
  return { code, message, line };
}

/**
 * Statically analyzes a TS/JS source module to determine whether it can be
 * lowered via AOT compilation (`'aot'`) or requires the dynamic N-API runtime (`'napi'`).
 */
export function analyzeSourceCompatibility(
  source: string,
  file?: string,
): AotCompatibilityResult {
  const reasons: AotCompatibilityReason[] = [];
  const noComments = stripCommentsOnly(source);
  const codeOnly = stripCommentsAndStrings(source);
  const importedNsExperiment = new Set<string>();
  let usesLegacyCore = false;

  // 1. Inspect static imports / requires
  const importRegexes = [
    /(?:^|[^\w$])import\s+['"]([^'"]+)['"]/gm,
    /(?:^|[^\w$])(?:import|export)\s+(?:type\s+)?[^;'"]+\s+from\s+['"]([^'"]+)['"]/gm,
    /(?:^|[^\w$.])import\s*\(\s*['"]([^'"]+)['"]\s*\)/gm,
    /(?:^|[^\w$.])require\s*\(\s*['"]([^'"]+)['"]\s*\)/gm,
  ];
  for (const re of importRegexes) {
    for (const match of noComments.matchAll(re)) {
      const spec = match[1];
      if (!spec) continue;
      const pkg = extractPackageNameFromSpecifier(spec);
      if (pkg === '@nativescript/core') {
        usesLegacyCore = true;
        reasons.push(
          makeReason(
            'legacy-nativescript-core',
            `Imports legacy "@nativescript/core" ("${spec}"), which requires N-API runtime compatibility.`,
            file,
            lineNumberAt(noComments, match.index ?? 0),
          ),
        );
      } else if (pkg && pkg.startsWith('@ns-experiment/')) {
        importedNsExperiment.add(pkg);
      }
    }
  }

  // 2. Detect dynamic eval(...)
  for (const match of codeOnly.matchAll(/(?:^|[^\w$.])eval\s*\(/gm)) {
    reasons.push(
      makeReason(
        'eval',
        'Dynamic eval() call is not AOT-compilable; requires N-API runtime.',
        file,
        lineNumberAt(codeOnly, match.index ?? 0),
      ),
    );
  }

  // 3. Detect new Function(...) / globalThis.Function(...)
  for (const match of codeOnly.matchAll(/(?:^|[^\w$.])new\s+Function\s*\(/gm)) {
    reasons.push(
      makeReason(
        'new-function',
        'Dynamic new Function() construction is not AOT-compilable; requires N-API runtime.',
        file,
        lineNumberAt(codeOnly, match.index ?? 0),
      ),
    );
  }

  // 4. Detect Proxy usage (new Proxy(...) or Proxy.revocable(...))
  for (const match of codeOnly.matchAll(
    /(?:^|[^\w$.])(?:new\s+Proxy\s*\(|Proxy\.revocable\s*\()/gm,
  )) {
    reasons.push(
      makeReason(
        'proxy',
        'Dynamic JavaScript Proxy usage is not AOT-compilable; requires N-API runtime.',
        file,
        lineNumberAt(codeOnly, match.index ?? 0),
      ),
    );
  }

  // 5. Detect legacy registerElement(...) calls
  for (const match of codeOnly.matchAll(/(?:^|[^\w$.])registerElement\s*\(/gm)) {
    reasons.push(
      makeReason(
        'legacy-register-element',
        'Legacy registerElement() dynamic view registration requires N-API runtime.',
        file,
        lineNumberAt(codeOnly, match.index ?? 0),
      ),
    );
  }

  // 6. Detect non-literal dynamic require(expr)
  for (const match of codeOnly.matchAll(
    /(?:^|[^\w$.])require\s*\(\s*([^'"`)\s][^)]*)\)/gm,
  )) {
    reasons.push(
      makeReason(
        'dynamic-require',
        'Dynamic non-literal require() cannot be statically lowered for AOT.',
        file,
        lineNumberAt(codeOnly, match.index ?? 0),
      ),
    );
  }

  // 7. Detect direct legacy marshalled native globals (android.widget.*, NSObject.extend, UIView.alloc)
  for (const match of codeOnly.matchAll(
    /(?:^|[^\w$.])(?:android\.(?:widget|view|content|os)\.|java\.lang\.|NSObject\.extend\s*\(|UIView\.alloc\s*\()/gm,
  )) {
    reasons.push(
      makeReason(
        'direct-native-global',
        'Direct marshalled native runtime global access requires N-API bridge.',
        file,
        lineNumberAt(codeOnly, match.index ?? 0),
      ),
    );
  }

  const compatible = reasons.length === 0;
  return {
    compatible,
    recommendedMode: compatible ? 'aot' : 'napi',
    usesLegacyCore,
    importedNsExperimentPackages: [...importedNsExperiment].sort(),
    reasons,
  };
}

export function mergeAotCompatibilityResults(
  results: readonly AotCompatibilityResult[],
): AotCompatibilityResult {
  const reasons: AotCompatibilityReason[] = [];
  const importedNsExperiment = new Set<string>();
  let usesLegacyCore = false;

  for (const result of results) {
    if (result.usesLegacyCore) {
      usesLegacyCore = true;
    }
    for (const pkg of result.importedNsExperimentPackages) {
      importedNsExperiment.add(pkg);
    }
    for (const reason of result.reasons) {
      reasons.push(reason);
    }
  }

  const compatible = reasons.length === 0;
  return {
    compatible,
    recommendedMode: compatible ? 'aot' : 'napi',
    usesLegacyCore,
    importedNsExperimentPackages: [...importedNsExperiment].sort(),
    reasons,
  };
}

/**
 * Recursively scans source files in a package/project directory (skipping
 * `node_modules`, `tests`, `platforms`, and hidden folders) and computes an
 * aggregated AOT compatibility report.
 */
export function analyzeDirectoryCompatibility(
  dirPath: string,
  maxFiles = 200,
): AotCompatibilityResult {
  if (!existsSync(dirPath)) {
    return {
      compatible: true,
      recommendedMode: 'aot',
      usesLegacyCore: false,
      importedNsExperimentPackages: [],
      reasons: [],
    };
  }

  const files: string[] = [];
  const skipDirs = new Set([
    'node_modules',
    'tests',
    'test',
    '__tests__',
    'platforms',
    '.git',
    'build',
  ]);

  function walk(current: string): void {
    if (files.length >= maxFiles) return;
    let entries;
    try {
      entries = readdirSync(current, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      if (files.length >= maxFiles) return;
      if (entry.name.startsWith('.')) continue;
      const full = join(current, entry.name);
      if (entry.isDirectory()) {
        if (!skipDirs.has(entry.name)) {
          walk(full);
        }
      } else if (entry.isFile()) {
        const ext = extname(entry.name);
        if (
          SOURCE_EXTENSIONS.has(ext) &&
          !entry.name.endsWith('.d.ts') &&
          !entry.name.endsWith('.spec.ts') &&
          !entry.name.endsWith('.test.ts')
        ) {
          files.push(full);
        }
      }
    }
  }

  const srcDir = join(dirPath, 'src');
  const distDir = join(dirPath, 'dist');
  if (existsSync(srcDir) && statSync(srcDir).isDirectory()) {
    walk(srcDir);
  } else if (existsSync(distDir) && statSync(distDir).isDirectory()) {
    walk(distDir);
  } else {
    walk(dirPath);
  }

  const results: AotCompatibilityResult[] = [];
  for (const file of files) {
    try {
      const content = readFileSync(file, 'utf8');
      results.push(analyzeSourceCompatibility(content, file));
    } catch {
      // Ignore unreadable files
    }
  }

  return mergeAotCompatibilityResults(results);
}
