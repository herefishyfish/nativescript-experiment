import { execFileSync, spawnSync } from 'node:child_process';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import ts from 'typescript';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '..');

function parseArgs(argv) {
  const opts = {
    legacyRoot: process.env.NS_LEGACY_AUTOMATED_DIR || '',
    outMd: path.resolve(REPO_ROOT, '.ai/LEGACY_PARITY_REPORT.md'),
    outJson: path.resolve(REPO_ROOT, '.ai/LEGACY_PARITY_REPORT.json'),
    timeoutMs: 2500,
    keepTemp: false,
  };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--legacy-root' && argv[i + 1]) {
      opts.legacyRoot = path.resolve(argv[++i]);
    } else if (arg === '--out-md' && argv[i + 1]) {
      opts.outMd = path.resolve(argv[++i]);
    } else if (arg === '--out-json' && argv[i + 1]) {
      opts.outJson = path.resolve(argv[++i]);
    } else if (arg === '--timeout' && argv[i + 1]) {
      opts.timeoutMs = Math.max(500, Number(argv[++i]) || 2500);
    } else if (arg === '--keep-temp') {
      opts.keepTemp = true;
    }
  }
  return opts;
}

function getMainGitRepoRoot() {
  try {
    const commonDir = execFileSync(
      'git',
      ['rev-parse', '--path-format=absolute', '--git-common-dir'],
      { cwd: REPO_ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] },
    ).trim();
    if (commonDir) {
      return path.dirname(commonDir);
    }
  } catch {
    // ignore if git is unavailable
  }
  return REPO_ROOT;
}

export function locateLegacyAutomatedRoot(explicitRoot = '') {
  const mainRepoRoot = getMainGitRepoRoot();
  const candidates = [
    explicitRoot,
    path.resolve(REPO_ROOT, 'research/NativeScript/apps/automated/src'),
    path.resolve(REPO_ROOT, 'ai-research/NativeScript/apps/automated/src'),
    path.resolve(REPO_ROOT, '.ai/research/NativeScript/apps/automated/src'),
    path.resolve(REPO_ROOT, '../NativeScript/apps/automated/src'),
    path.resolve(mainRepoRoot, '.ai/research/NativeScript/apps/automated/src'),
    path.resolve(mainRepoRoot, 'research/NativeScript/apps/automated/src'),
    path.resolve(mainRepoRoot, '../NativeScript/apps/automated/src'),
  ].filter(Boolean);

  for (const candidate of candidates) {
    if (existsSync(path.join(candidate, 'test-runner.ts'))) {
      return candidate;
    }
  }

  throw new Error(
    `Could not locate legacy @nativescript/core apps/automated/src (looked in: ${candidates.join(', ')}). ` +
      'Pass --legacy-root <path> or set NS_LEGACY_AUTOMATED_DIR.',
  );
}

function walkFiles(dir) {
  const out = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      out.push(...walkFiles(full));
    } else {
      out.push(full);
    }
  }
  return out;
}

function toPosix(p) {
  return p.replace(/\\/g, '/');
}

/**
 * Collect runtime export names from a TypeScript barrel file (excluding type-only exports).
 */
function collectBarrelExports(filePath) {
  const source = readFileSync(filePath, 'utf8');
  const sf = ts.createSourceFile(filePath, source, ts.ScriptTarget.ESNext, true);
  const names = new Set();

  function visit(node) {
    if (ts.isExportDeclaration(node)) {
      if (node.isTypeOnly) return;
      if (node.exportClause && ts.isNamedExports(node.exportClause)) {
        for (const el of node.exportClause.elements) {
          if (!el.isTypeOnly) {
            names.add(el.name.text);
          }
        }
      } else if (node.exportClause && ts.isNamespaceExport(node.exportClause)) {
        names.add(node.exportClause.name.text);
      }
    } else if (
      (ts.isFunctionDeclaration(node) ||
        ts.isClassDeclaration(node) ||
        ts.isEnumDeclaration(node) ||
        ts.isModuleDeclaration(node)) &&
      node.modifiers?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword) &&
      node.name
    ) {
      names.add(node.name.text);
    } else if (
      ts.isVariableStatement(node) &&
      node.modifiers?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword)
    ) {
      for (const decl of node.declarationList.declarations) {
        if (ts.isIdentifier(decl.name)) {
          names.add(decl.name.text);
        }
      }
    }
  }

  sf.forEachChild(visit);
  return names;
}

/**
 * Build the honest map of implemented `@nativescript/core` subpaths and exported symbols.
 */
function inspectImplementedApi() {
  const coreIndex = path.resolve(REPO_ROOT, 'packages/runtime/core/core/src/index.ts');
  const compatIndex = path.resolve(REPO_ROOT, 'packages/runtime/compat/core/src/index.ts');
  const coreExports = collectBarrelExports(coreIndex);
  const compatExports = collectBarrelExports(compatIndex);
  const rootExports = new Set([...coreExports, ...compatExports]);

  const subpathMap = new Map([
    ['@nativescript/core/application', path.resolve(REPO_ROOT, 'packages/runtime/core/core/src/application/index.ts')],
    ['@nativescript/core/application-settings', path.resolve(REPO_ROOT, 'packages/runtime/core/core/src/application-settings.ts')],
    ['@nativescript/core/color', path.resolve(REPO_ROOT, 'packages/runtime/core/core/src/color/index.ts')],
    ['@nativescript/core/connectivity', path.resolve(REPO_ROOT, 'packages/runtime/core/core/src/connectivity/index.ts')],
    ['@nativescript/core/dev-api', path.resolve(REPO_ROOT, 'packages/runtime/core/core/src/dev-api.ts')],
    ['@nativescript/core/file-system', path.resolve(REPO_ROOT, 'packages/runtime/core/core/src/file-system/index.ts')],
    ['@nativescript/core/fps-meter', path.resolve(REPO_ROOT, 'packages/runtime/core/core/src/fps-meter.ts')],
    ['@nativescript/core/globals', path.resolve(REPO_ROOT, 'packages/runtime/core/core/src/globals.ts')],
    ['@nativescript/core/http', path.resolve(REPO_ROOT, 'packages/runtime/core/core/src/http.ts')],
    ['@nativescript/core/http/http-request-internal', path.resolve(REPO_ROOT, 'packages/runtime/core/core/src/http.ts')],
    ['@nativescript/core/image-asset', path.resolve(REPO_ROOT, 'packages/runtime/core/core/src/image-asset.ts')],
    ['@nativescript/core/image-source', path.resolve(REPO_ROOT, 'packages/runtime/core/core/src/image-source.ts')],
    ['@nativescript/core/platform', path.resolve(REPO_ROOT, 'packages/runtime/core/core/src/platform/index.ts')],
    ['@nativescript/core/profiling', path.resolve(REPO_ROOT, 'packages/runtime/core/core/src/profiling.ts')],
    ['@nativescript/core/trace', path.resolve(REPO_ROOT, 'packages/runtime/core/core/src/trace/index.ts')],
    ['@nativescript/core/utils', path.resolve(REPO_ROOT, 'packages/runtime/core/core/src/utils/index.ts')],
    ['@nativescript/core/utils/android-runtime-version', path.resolve(REPO_ROOT, 'packages/runtime/core/core/src/utils/index.ts')],
    ['@nativescript/core/utils/file-path', path.resolve(REPO_ROOT, 'packages/runtime/core/core/src/utils/index.ts')],
    ['@nativescript/core/utils/file-url', path.resolve(REPO_ROOT, 'packages/runtime/core/core/src/utils/index.ts')],
    ['@nativescript/core/utils/lazy', path.resolve(REPO_ROOT, 'packages/runtime/core/core/src/lazy.ts')],
    ['@nativescript/core/utils/types', path.resolve(REPO_ROOT, 'packages/runtime/core/core/src/utils/index.ts')],
    ['@nativescript/core/timer', path.resolve(REPO_ROOT, 'packages/runtime/core/core/src/timer.ts')],
    ['@nativescript/core/xhr', path.resolve(REPO_ROOT, 'packages/runtime/core/core/src/xhr.ts')],
    ['@nativescript/core/ui/dialogs', path.resolve(REPO_ROOT, 'packages/runtime/core/core/src/dialogs.ts')],
    ['@nativescript/core/ui/image-cache', path.resolve(REPO_ROOT, 'packages/runtime/core/core/src/image-cache.ts')],
    ['@nativescript/core/core-types', path.resolve(REPO_ROOT, 'packages/runtime/compat/core/src/core-types.ts')],
    ['@nativescript/core/data/observable', path.resolve(REPO_ROOT, 'packages/runtime/compat/core/src/observable.ts')],
    ['@nativescript/core/data/observable-array', path.resolve(REPO_ROOT, 'packages/runtime/compat/core/src/observable.ts')],
    ['@nativescript/core/data/virtual-array', path.resolve(REPO_ROOT, 'packages/runtime/compat/core/src/virtual-array.ts')],
    ['@nativescript/core/debugger/devtools-elements', path.resolve(REPO_ROOT, 'packages/runtime/compat/core/src/debugger/devtools-elements.ts')],
    ['@nativescript/core/debugger/dom-types', path.resolve(REPO_ROOT, 'packages/runtime/compat/core/src/debugger/devtools-elements.ts')],
    ['@nativescript/core/css/cascade-layer', path.resolve(REPO_ROOT, 'packages/runtime/compat/core/src/css/index.ts')],
    ['@nativescript/core/ui/animation', path.resolve(REPO_ROOT, 'packages/runtime/compat/core/src/animation.ts')],
    ['@nativescript/core/ui/animation/animation-shared', path.resolve(REPO_ROOT, 'packages/runtime/compat/core/src/animation.ts')],
    ['@nativescript/core/ui/animation/keyframe-animation', path.resolve(REPO_ROOT, 'packages/runtime/compat/core/src/css/keyframe-animation.ts')],
    ['@nativescript/core/ui/core/view', path.resolve(REPO_ROOT, 'packages/runtime/compat/core/src/view.ts')],
    ['@nativescript/core/ui/core/view-base', path.resolve(REPO_ROOT, 'packages/runtime/compat/core/src/view.ts')],
    ['@nativescript/core/ui/core/properties', compatIndex],
    ['@nativescript/core/ui/core/weak-event-listener', path.resolve(REPO_ROOT, 'packages/runtime/compat/core/src/weak-event-listener.ts')],
    ['@nativescript/core/ui/styling/css-selector', path.resolve(REPO_ROOT, 'packages/runtime/compat/core/src/css/selector.ts')],
    ['@nativescript/core/ui/styling/style-scope', path.resolve(REPO_ROOT, 'packages/runtime/compat/core/src/css/css-tree.ts')],
    ['@nativescript/core/ui/frame', path.resolve(REPO_ROOT, 'packages/runtime/compat/core/src/navigation/frame.ts')],
    ['@nativescript/core/ui/page', path.resolve(REPO_ROOT, 'packages/runtime/compat/core/src/navigation/page.ts')],
    ['@nativescript/core/ui/action-bar', path.resolve(REPO_ROOT, 'packages/runtime/compat/core/src/navigation/action-bar.ts')],
    ['@nativescript/core/ui/tab-view', path.resolve(REPO_ROOT, 'packages/runtime/compat/core/src/navigation/tab-view.ts')],
    ['@nativescript/core/ui/transition', path.resolve(REPO_ROOT, 'packages/runtime/compat/core/src/navigation/transition.ts')],
    ['@nativescript/core/ui/proxy-view-container', path.resolve(REPO_ROOT, 'packages/runtime/compat/core/src/navigation/proxy-view-container.ts')],
    ['@nativescript/core/ui/placeholder', path.resolve(REPO_ROOT, 'packages/runtime/compat/core/src/navigation/placeholder.ts')],
    ['@nativescript/core/ui/builder', path.resolve(REPO_ROOT, 'packages/runtime/compat/core/src/builder/index.ts')],
    ['@nativescript/core/ui/builder/binding-builder', path.resolve(REPO_ROOT, 'packages/runtime/compat/core/src/builder/binding-builder.ts')],
    ['@nativescript/core/module-name-resolver', path.resolve(REPO_ROOT, 'packages/runtime/compat/core/src/builder/module-name-resolver.ts')],
    ['@nativescript/core/module-name-resolver/qualifier-matcher', path.resolve(REPO_ROOT, 'packages/runtime/compat/core/src/builder/module-name-resolver.ts')],
    ['@nativescript/core/xml', path.resolve(REPO_ROOT, 'packages/runtime/compat/core/src/builder/xml-parser.ts')],
    ['@nativescript/core/ui/layouts/root-layout', path.resolve(REPO_ROOT, 'packages/runtime/compat/core/src/layouts/root-layout.ts')],
    ['@nativescript/core/ui/gestures/touch-manager', path.resolve(REPO_ROOT, 'packages/runtime/compat/core/src/touch-manager.ts')],
    ['@nativescript/core/ui', compatIndex],
  ]);

  // Automatically expose compat layout/widget subpaths if compat exports them
  const optionalCompatSubpaths = [
    ['@nativescript/core/ui/layouts/layout-base', 'LayoutBase'],
    ['@nativescript/core/ui/layouts/stack-layout', 'StackLayout'],
    ['@nativescript/core/ui/layouts/grid-layout', 'GridLayout'],
    ['@nativescript/core/ui/layouts/flexbox-layout', 'FlexboxLayout'],
    ['@nativescript/core/ui/layouts/dock-layout', 'DockLayout'],
    ['@nativescript/core/ui/layouts/wrap-layout', 'WrapLayout'],
    ['@nativescript/core/ui/layouts/absolute-layout', 'AbsoluteLayout'],
    ['@nativescript/core/ui/content-view', 'ContentView'],
    ['@nativescript/core/ui/text-base', 'TextBase'],
    ['@nativescript/core/ui/label', 'Label'],
    ['@nativescript/core/ui/button', 'Button'],
    ['@nativescript/core/ui/image', 'Image'],
    ['@nativescript/core/ui/scroll-view', 'ScrollView'],
    ['@nativescript/core/ui/list-view', 'ListView'],
    ['@nativescript/core/ui/switch', 'Switch'],
    ['@nativescript/core/ui/slider', 'Slider'],
    ['@nativescript/core/ui/text-field', 'TextField'],
    ['@nativescript/core/ui/text-view', 'TextView'],
    ['@nativescript/core/ui/activity-indicator', 'ActivityIndicator'],
    ['@nativescript/core/ui/progress', 'Progress'],
    ['@nativescript/core/ui/html-view', 'HtmlView'],
    ['@nativescript/core/ui/web-view', 'WebView'],
    ['@nativescript/core/ui/search-bar', 'SearchBar'],
    ['@nativescript/core/ui/segmented-bar', 'SegmentedBar'],
    ['@nativescript/core/text/formatted-string', 'FormattedString'],
    ['@nativescript/core/text/span', 'Span'],
  ];
  for (const [spec, symbol] of optionalCompatSubpaths) {
    if (compatExports.has(symbol)) {
      subpathMap.set(spec, compatIndex);
    }
  }

  // Ready-to-wire subpath aliases for Wave 4 modules once exported by @ns-experiment
  const coreAppIndex = path.resolve(REPO_ROOT, 'packages/runtime/core/core/src/application/index.ts');
  const coreAppExports = existsSync(coreAppIndex) ? collectBarrelExports(coreAppIndex) : new Set();
  const compatViewPath = path.resolve(REPO_ROOT, 'packages/runtime/compat/core/src/view.ts');
  const compatViewExports = existsSync(compatViewPath) ? collectBarrelExports(compatViewPath) : new Set();
  const readyToWireSubpaths = [
    {
      spec: '@nativescript/core/ui/styling/font',
      files: [path.resolve(REPO_ROOT, 'packages/runtime/compat/core/src/css/font.ts')],
      fallback: compatIndex,
      symbols: ['Font'],
      exportSets: [compatExports],
    },
    {
      spec: '@nativescript/core/ui/styling/linear-gradient',
      files: [path.resolve(REPO_ROOT, 'packages/runtime/compat/core/src/css/linear-gradient.ts')],
      fallback: compatIndex,
      symbols: ['LinearGradient'],
      exportSets: [compatExports],
    },
    {
      spec: '@nativescript/core/ui/styling/style',
      files: [path.resolve(REPO_ROOT, 'packages/runtime/compat/core/src/css/style.ts')],
      fallback: compatIndex,
      symbols: ['Style'],
      exportSets: [compatExports],
    },
    {
      spec: '@nativescript/core/ui/core/view/view-common',
      files: [path.resolve(REPO_ROOT, 'packages/runtime/compat/core/src/view-common.ts')],
      fallback: compatViewPath,
      symbols: ['_rootModalViews'],
      exportSets: [compatViewExports, compatExports],
    },
    {
      spec: '@nativescript/core/application/helpers-common',
      files: [path.resolve(REPO_ROOT, 'packages/runtime/core/core/src/application/helpers-common.ts')],
      fallback: coreAppIndex,
      symbols: ['getRootView', 'addCss'],
      exportSets: [coreAppExports, coreExports],
    },
    {
      spec: '@nativescript/core/globals',
      files: [
        path.resolve(REPO_ROOT, 'packages/runtime/core/core/src/globals/index.ts'),
        path.resolve(REPO_ROOT, 'packages/runtime/core/core/src/globals.ts'),
      ],
      fallback: compatIndex,
      symbols: ['registerModule'],
      exportSets: [coreExports, compatExports],
    },
    {
      spec: '@nativescript/core/ui/repeater',
      files: [path.resolve(REPO_ROOT, 'packages/runtime/compat/core/src/repeater.ts')],
      fallback: compatIndex,
      symbols: ['Repeater'],
      exportSets: [compatExports],
    },
    {
      spec: '@nativescript/core/ui/gestures',
      files: [path.resolve(REPO_ROOT, 'packages/runtime/compat/core/src/gestures.ts')],
      fallback: compatIndex,
      symbols: ['GestureTypes'],
      exportSets: [compatExports],
    },
  ];
  for (const entry of readyToWireSubpaths) {
    const dedicatedFile = entry.files.find((f) => existsSync(f));
    if (dedicatedFile) {
      subpathMap.set(entry.spec, dedicatedFile);
    } else if (entry.symbols.some((sym) => entry.exportSets.some((set) => set.has(sym)))) {
      subpathMap.set(entry.spec, entry.fallback);
    }
  }

  const subpathExports = new Map();
  for (const [spec, file] of subpathMap.entries()) {
    subpathExports.set(spec, collectBarrelExports(file));
  }

  return {
    coreExports,
    compatExports,
    rootExports,
    subpathMap,
    subpathExports,
  };
}

/**
 * Discover all canonical legacy suites from test-runner.ts plus standalone *-tests.ts files.
 */
function discoverLegacySuites(legacyRoot) {
  const runnerPath = path.join(legacyRoot, 'test-runner.ts');
  const runnerSrc = readFileSync(runnerPath, 'utf8');

  const varToKey = new Map();
  for (const m of runnerSrc.matchAll(/(?:\/\/\s*)?allTests\[['"]([^'"]+)['"]\]\s*=\s*(\w+)/g)) {
    varToKey.set(m[2], m[1]);
  }

  const suites = [];
  const seenRelPaths = new Set();

  for (const m of runnerSrc.matchAll(/^\s*(\/\/\s*)?import \* as (\w+) from '(\.[^']+)';/gm)) {
    const commented = Boolean(m[1]);
    const varName = m[2];
    const importRel = m[3];
    if (importRel === './tk-unit') continue;

    const baseRel = importRel.replace(/^\.\//, '');
    let relPath = `${baseRel}.ts`;
    let platformSplit = false;
    if (!existsSync(path.join(legacyRoot, relPath))) {
      const commonRel = `${baseRel}-common.ts`;
      if (existsSync(path.join(legacyRoot, commonRel))) {
        relPath = commonRel;
        platformSplit = true;
      }
    }

    if (!existsSync(path.join(legacyRoot, relPath))) {
      continue;
    }

    seenRelPaths.add(relPath);
    const id = varToKey.get(varName) || baseRel.toUpperCase();
    const appleGated = /safe-area/.test(relPath);
    suites.push({
      id,
      relPath,
      absPath: path.join(legacyRoot, relPath),
      registeredInTestRunner: true,
      upstreamEnabled: !commented,
      platformSplit,
      appleGated,
    });
  }

  // Standalone *-tests.ts files not registered in test-runner.ts
  const allFiles = walkFiles(legacyRoot)
    .map((f) => toPosix(path.relative(legacyRoot, f)))
    .sort();

  for (const relPath of allFiles) {
    if (seenRelPaths.has(relPath)) continue;
    if (!/-tests\.ts$/.test(relPath)) continue;
    if (
      relPath.endsWith('.d.ts') ||
      relPath.endsWith('.android.ts') ||
      relPath.endsWith('.ios.ts') ||
      relPath.includes('tests-native') ||
      relPath.includes('tests-helper') ||
      relPath.includes('common-layout-tests') ||
      relPath.startsWith('pages/')
    ) {
      continue;
    }
    const baseName = path.basename(relPath, '.ts').replace(/-tests$/, '').toUpperCase();
    suites.push({
      id: `${baseName} (standalone)`,
      relPath,
      absPath: path.join(legacyRoot, relPath),
      registeredInTestRunner: false,
      upstreamEnabled: false,
      platformSplit: false,
      appleGated: /safe-area/.test(relPath),
    });
  }

  return suites;
}

/**
 * Inspect whether every exported test function in a transpiled AST is top-level guarded
 * by a mobile OS check (`if (isIOS)`, `if (!isAndroid)`, `if (__APPLE__)`, `if (!__ANDROID__)`).
 */
function areAllTestsPlatformGuarded(sf) {
  const testBodies = [];

  function checkFnBody(body) {
    if (!body || !ts.isBlock(body) || body.statements.length === 0) return false;
    const first = body.statements[0];
    if (!ts.isIfStatement(first)) return false;
    const condText = first.expression.getText(sf).replace(/\s+/g, '');
    return /^(?:isIOS|isAndroid|__APPLE__|__ANDROID__|!isIOS|!isAndroid|!__APPLE__|!__ANDROID__)$/.test(
      condText,
    );
  }

  sf.forEachChild((node) => {
    if (
      ts.isFunctionDeclaration(node) &&
      node.modifiers?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword) &&
      node.name?.text.startsWith('test') &&
      node.body
    ) {
      testBodies.push(checkFnBody(node.body));
    } else if (
      ts.isVariableStatement(node) &&
      node.modifiers?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword)
    ) {
      for (const decl of node.declarationList.declarations) {
        if (
          ts.isIdentifier(decl.name) &&
          decl.name.text.startsWith('test') &&
          decl.initializer &&
          (ts.isFunctionExpression(decl.initializer) || ts.isArrowFunction(decl.initializer))
        ) {
          testBodies.push(checkFnBody(decl.initializer.body));
        }
      }
    }
  });

  return testBodies.length > 0 && testBodies.every(Boolean);
}

/**
 * Use TypeScript's transpiler to strip type-only imports & comments and inspect genuine
 * runtime imports for a legacy suite file.
 */
function analyzeSuiteSource(absPath) {
  const source = readFileSync(absPath, 'utf8');
  const transpiled = ts.transpileModule(source, {
    fileName: absPath,
    compilerOptions: {
      module: ts.ModuleKind.ESNext,
      target: ts.ScriptTarget.ESNext,
      removeComments: true,
      verbatimModuleSyntax: false,
      importsNotUsedAsValues: ts.ImportsNotUsedAsValues.Remove,
    },
  }).outputText;

  const sf = ts.createSourceFile(absPath, transpiled, ts.ScriptTarget.ESNext, true);
  const runtimeImports = [];
  const localImports = [];

  function recordSpecifier(spec, names = [], namespace = false, sideEffect = false) {
    if (spec.startsWith('@nativescript/core')) {
      runtimeImports.push({ specifier: spec, names, namespace, sideEffect });
    } else if (spec.startsWith('.')) {
      localImports.push(spec);
    }
  }

  function visit(node) {
    if (ts.isImportDeclaration(node) && ts.isStringLiteral(node.moduleSpecifier)) {
      const spec = node.moduleSpecifier.text;
      const clause = node.importClause;
      if (!clause) {
        recordSpecifier(spec, [], false, true);
      } else {
        const names = [];
        let namespace = false;
        if (clause.name) names.push('default');
        if (clause.namedBindings) {
          if (ts.isNamespaceImport(clause.namedBindings)) {
            namespace = true;
          } else if (ts.isNamedImports(clause.namedBindings)) {
            for (const el of clause.namedBindings.elements) {
              names.push((el.propertyName || el.name).text);
            }
          }
        }
        recordSpecifier(spec, names, namespace, false);
      }
    } else if (
      ts.isCallExpression(node) &&
      ts.isIdentifier(node.expression) &&
      node.expression.text === 'require' &&
      node.arguments.length === 1 &&
      ts.isStringLiteral(node.arguments[0])
    ) {
      recordSpecifier(node.arguments[0].text, [], true, false);
    }
    ts.forEachChild(node, visit);
  }

  sf.forEachChild(visit);

  const usesUiHelper = localImports.some(
    (s) => /(?:^|\/)ui-helper$/.test(s) || /(?:^|\/)ui-test$/.test(s),
  );
  const usesNativeTestsHelper = localImports.some((s) => /tests-native$/.test(s));
  const allTestsPlatformGuarded = areAllTestsPlatformGuarded(sf);
  const usesNativeGlobals =
    /\b(android\.|java\.|UIView|UIColor|UIApplication|NSObject|NSString|NSURL|CGSize|CGRect|CACurrentMediaTime|NSRunLoop|UITextView|UILabel|NSThread|interop\.)\b/.test(
      transpiled,
    );
  const usesExternalEchoServer = /https?:\/\/(?:http-echo\.nativescript\.org|httpbin\.org|postman-echo\.com)/i.test(
    transpiled,
  );

  const exportedTestFns = [
    ...source.matchAll(/export\s+(?:async\s+)?(?:function|const|var|let)\s+(test\w*)/g),
  ].map((m) => m[1]);
  const classTestMethods = [
    ...source.matchAll(/^\s+(?:public\s+)?(?:async\s+)?(test\w*)\s*\(/gm),
  ].map((m) => m[1]);

  return {
    runtimeImports,
    localImports,
    usesUiHelper,
    usesNativeTestsHelper,
    allTestsPlatformGuarded,
    usesNativeGlobals,
    usesExternalEchoServer,
    staticTestCount: new Set([...exportedTestFns, ...classTestMethods]).size,
  };
}

/**
 * Determine whether a suite should be classified as `skipped` (platform/UI-only) before running.
 * Only genuinely platform-OS-only / upstream-disabled / live-network suites are skipped;
 * suites that depend on missing `@nativescript/core` exports or UI views are still executed
 * so their real failures drive the compat backlog.
 */
function classifyPreSkip(suite, analysis, missing) {
  if (suite.appleGated) {
    return {
      skipped: true,
      skipCategory: 'platform-ios-only',
      skipReason: 'Explicitly gated on __APPLE__ && Utils.SDK_VERSION > 10 (iOS safe-area)',
    };
  }
  if (suite.registeredInTestRunner && !suite.upstreamEnabled) {
    return {
      skipped: true,
      skipCategory: 'upstream-disabled',
      skipReason: 'Commented out / disabled in upstream @nativescript/core test-runner.ts',
    };
  }
  if (analysis.usesNativeTestsHelper) {
    return {
      skipped: true,
      skipCategory: 'platform-native-ui',
      skipReason: 'Imports platform-specific *-tests-native.{android,ios}.ts native widget assertions',
    };
  }
  if (analysis.allTestsPlatformGuarded) {
    return {
      skipped: true,
      skipCategory: 'platform-native-ui',
      skipReason: 'Every test is guarded on iOS/Android native platform APIs (no-ops headlessly)',
    };
  }
  // Only skip live-network suites when they don't already fail due to missing @nativescript/core modules
  if (
    analysis.usesExternalEchoServer &&
    missing.missingModules.length === 0 &&
    missing.missingExports.length === 0 &&
    suite.relPath === 'fetch/fetch-tests.ts'
  ) {
    return {
      skipped: true,
      skipCategory: 'live-network-only',
      skipReason: 'Requires live external HTTP server (https://http-echo.nativescript.org)',
    };
  }
  return { skipped: false, skipCategory: null, skipReason: null };
}

/**
 * Compute missing `@nativescript/core` subpaths and named exports for a suite.
 */
function computeMissingApis(analysis, api) {
  const missingModules = new Set();
  const missingExports = new Set();

  for (const imp of analysis.runtimeImports) {
    if (imp.specifier === '@nativescript/core') {
      for (const name of imp.names) {
        if (!api.rootExports.has(name)) {
          missingExports.add(name);
        }
      }
    } else if (api.subpathMap.has(imp.specifier)) {
      const avail = api.subpathExports.get(imp.specifier);
      for (const name of imp.names) {
        if (name !== 'default' && !avail.has(name)) {
          missingExports.add(`${imp.specifier}::${name}`);
        }
      }
    } else {
      missingModules.add(imp.specifier);
      for (const name of imp.names) {
        if (name !== 'default') {
          missingExports.add(name);
        }
      }
    }
  }

  return {
    missingModules: [...missingModules].sort(),
    missingExports: [...missingExports].sort(),
  };
}

/**
 * Create temporary Vitest workspace files under node_modules/.cache and execute every
 * non-skipped unmodified legacy suite with strict isolation from upstream `@nativescript/core`.
 */
function runSuitesInVitest(suitesToRun, legacyRoot, api, timeoutMs, keepTemp) {
  const rawCacheBase = path.resolve(REPO_ROOT, 'node_modules/.cache');
  mkdirSync(rawCacheBase, { recursive: true });
  const cacheBase = realpathSync(rawCacheBase);
  const tmpDir = mkdtempSync(path.join(cacheBase, 'ns-legacy-parity-'));
  const specsDir = path.join(tmpDir, 'specs');
  const jsonOut = path.join(tmpDir, 'vitest-results.json');

  try {
    // 1. Combined @nativescript/core shim (strictly re-exporting real @ns-experiment/core + @ns-experiment/compat)
    const coreEntry = toPosix(path.resolve(REPO_ROOT, 'packages/runtime/core/core/src/index.ts'));
    const compatEntry = toPosix(path.resolve(REPO_ROOT, 'packages/runtime/compat/core/src/index.ts'));
    const coreShimPath = path.join(tmpDir, 'nativescript-core-shim.ts');
    writeFileSync(
      coreShimPath,
      [
        `import { Application, Color, installGlobals } from ${JSON.stringify(coreEntry)};`,
        `import { setColorConstructor, ensureViewGestureSupport, ensureViewTouchManagerSupport, setDevToolsRootViewProvider, type ExternalColorConstructor, type ViewBase } from ${JSON.stringify(compatEntry)};`,
        `installGlobals();`,
        `setColorConstructor(Color as unknown as ExternalColorConstructor);`,
        `ensureViewGestureSupport();`,
        `ensureViewTouchManagerSupport();`,
        `setDevToolsRootViewProvider(() => Application.getRootView() as ViewBase | undefined);`,
        `export * from ${JSON.stringify(coreEntry)};`,
        `export * from ${JSON.stringify(compatEntry)};`,
        `export { getRegisteredModules, registerModule } from ${JSON.stringify(compatEntry)};`,
        '',
      ].join('\n'),
      'utf8',
    );

    // 2. Legacy TKUnit shim wrapping @ns-experiment/test-harness/tk-unit
    const harnessTkUnit = toPosix(path.resolve(REPO_ROOT, 'packages/tooling/test-harness/src/tk-unit.ts'));
    const tkUnitShimPath = path.join(tmpDir, 'tk-unit-shim.ts');
    writeFileSync(
      tkUnitShimPath,
      `import * as base from ${JSON.stringify(harnessTkUnit)};
export * from ${JSON.stringify(harnessTkUnit)};

export function arrayAssert(actual: readonly unknown[], expected: readonly unknown[], message?: string): void {
  base.assertArrayMatches(actual, expected, message);
}

export function areClose(actual: number, expected: number, delta: number): boolean {
  return !Number.isNaN(actual) && Math.abs(actual - expected) <= delta;
}

export function assertAreClose(actual: number, expected: number, delta: number, message?: string): void {
  if (!areClose(actual, expected, delta)) {
    throw new Error(\`\${message ?? 'Numbers not close'}: actual=\${actual}, expected=\${expected}, delta=\${delta}\`);
  }
}

export function assertThrowsRegExp(testFunc: () => unknown, assertMessage?: string, expectedMessage?: RegExp): void {
  base.assertThrows(testFunc, assertMessage, expectedMessage);
}

export function assertNull(actual: unknown, message?: string): void {
  if (actual !== null && actual !== undefined) {
    throw new Error(message ?? \`Expected null/undefined, received \${String(actual)}\`);
  }
}

export function assertEqual<T>(actual: T, expected: T, message?: string): void {
  if (
    actual !== null &&
    actual !== undefined &&
    expected !== null &&
    expected !== undefined &&
    typeof (actual as { equals?: unknown }).equals === 'function' &&
    Object.getPrototypeOf(actual) === Object.getPrototypeOf(expected)
  ) {
    if (!(actual as { equals: (other: T) => boolean }).equals(expected)) {
      throw new Error(message ?? \`Expected \${String(actual)} to equal \${String(expected)}\`);
    }
    return;
  }
  base.assertEqual(actual, expected, message);
}

export function assertDeepSuperset(actual: any, expected: any, pathSegs: string[] = []): void {
  if (typeof actual !== typeof expected) {
    throw new Error(\`At /\${pathSegs.join('/')} types differ: \${typeof actual} vs \${typeof expected}\`);
  }
  if (expected && typeof expected === 'object') {
    for (const key of Object.keys(expected)) {
      if (!(key in actual)) {
        throw new Error(\`At /\${pathSegs.join('/')} missing key \${key}\`);
      }
      assertDeepSuperset(actual[key], expected[key], [...pathSegs, key]);
    }
  } else if (actual !== expected) {
    throw new Error(\`At /\${pathSegs.join('/')} actual=\${actual} expected=\${expected}\`);
  }
}
`,
      'utf8',
    );

    // 3. Collect static legacy XML/CSS/JSON & binary assets, resource search dirs, and
    //    code-behind .ts/.js modules strictly inside legacyRoot (+ App_Resources drawables)
    const allLegacyRelFiles = walkFiles(legacyRoot)
      .map((f) => toPosix(path.relative(legacyRoot, f)))
      .sort();

    const legacyStaticAssets = allLegacyRelFiles.filter((rel) => /\.(?:xml|css|json)$/i.test(rel));
    const legacyBinaryAssets = allLegacyRelFiles.filter((rel) =>
      /\.(?:png|jpe?g|gif|webp)$/i.test(rel),
    );
    const legacyCodeModules = allLegacyRelFiles.filter(
      (rel) =>
        /\.(?:ts|js)$/i.test(rel) &&
        !rel.endsWith('.d.ts') &&
        !/\.(?:android|ios)\.(?:ts|js)$/i.test(rel) &&
        !/-tests(?:\.|-|$)/i.test(rel) &&
        !/(?:^|\/)(?:test-runner|tk-unit|ui-helper|ui-test|main|app-root|main-page)\.(?:ts|js)$/i.test(
          rel,
        ) &&
        !/(?:tests-native|tests-helper|common-layout-tests|-worker\.|-snippet\.|-helper-types\.)/i.test(
          rel,
        ),
    );

    const legacyResourceDirs = [];
    const legacyResourceNames = new Set();
    const assetsDir = path.join(legacyRoot, 'assets');
    if (existsSync(assetsDir)) {
      legacyResourceDirs.push(toPosix(assetsDir));
    }
    const candidateResRoots = [
      path.resolve(legacyRoot, '../App_Resources/Android/src/main/res'),
      path.resolve(legacyRoot, '../../../tools/assets/App_Resources/Android/src/main/res'),
    ];
    const drawableOrder = [
      'drawable-nodpi',
      'drawable-xxhdpi',
      'drawable-xhdpi',
      'drawable-hdpi',
      'drawable-mdpi',
      'drawable',
      'drawable-xxxhdpi',
      'drawable-ldpi',
    ];
    for (const resRoot of candidateResRoots) {
      if (!existsSync(resRoot)) continue;
      const seenSub = new Set();
      for (const sub of drawableOrder) {
        const dir = path.join(resRoot, sub);
        if (existsSync(dir)) {
          legacyResourceDirs.push(toPosix(dir));
          seenSub.add(sub);
        }
      }
      for (const entry of readdirSync(resRoot, { withFileTypes: true })) {
        if (entry.isDirectory() && entry.name.startsWith('drawable') && !seenSub.has(entry.name)) {
          legacyResourceDirs.push(toPosix(path.join(resRoot, entry.name)));
        }
      }
    }
    for (const dir of legacyResourceDirs) {
      for (const entry of readdirSync(dir, { withFileTypes: true })) {
        if (entry.isFile() && /\.(?:png|jpe?g|gif|webp)$/i.test(entry.name)) {
          const stem = entry.name.replace(/\.[^.]+$/, '');
          if (stem) legacyResourceNames.add(stem);
        }
      }
    }

    // 4. Suite runner helper (with upstream-aligned Frame/Page boot + global module loader)
    const specToSuite = new Map();
    const runnerHelperPath = path.join(tmpDir, 'run-legacy-suite.ts');
    writeFileSync(
      runnerHelperPath,
      `import { readFileSync } from 'node:fs';
import path from 'node:path';
import { afterAll, afterEach, beforeAll, beforeEach, describe, it } from 'vitest';
import {
  Application,
  Color,
  ImageSource,
  Screen,
  createMemoryFileSystemBackend,
  installGlobals,
  setFileSystemBackend,
  type CssChangedEventData,
  type LoadAppCSSEventData,
} from '@ns-experiment/core';
import {
  Builder,
  Frame,
  Page,
  addTaggedAdditionalCSS,
  clearResolverCache,
  clearTaggedAdditionalCSS,
  createViewFromEntry,
  ensureViewGestureSupport,
  loadCssFile,
  removeTaggedAdditionalCSS,
  setColorConstructor,
  setDefaultMediaQueryContextProvider,
  setDevToolsRootViewProvider,
  setListViewTemplateParsers,
  type ExternalColorConstructor,
  type ViewBase,
} from '@ns-experiment/compat';

setColorConstructor(Color as unknown as ExternalColorConstructor);
ensureViewGestureSupport();
setDefaultMediaQueryContextProvider(() => ({
  width: Screen.mainScreen.widthDIPs,
  height: Screen.mainScreen.heightDIPs,
  orientation: Application.orientation() === 'landscape' ? 'landscape' : 'portrait',
  prefersColorScheme: Application.systemAppearance(),
}));

const LEGACY_ROOT = ${JSON.stringify(toPosix(legacyRoot))};
const LEGACY_STATIC_ASSETS = new Set<string>(${JSON.stringify(legacyStaticAssets)});
const LEGACY_BINARY_ASSETS = new Set<string>(${JSON.stringify(legacyBinaryAssets)});
const LEGACY_RESOURCE_DIRS: string[] = ${JSON.stringify(legacyResourceDirs)};
const LEGACY_RESOURCE_NAMES = new Set<string>(${JSON.stringify([...legacyResourceNames].sort())});

type GlobalModuleLoader = (name?: string) => unknown;

interface GlobalModuleHost {
  registerModule?: (name: string, loader: GlobalModuleLoader) => void;
  _unregisterModule?: (name: string) => void;
  loadModule?: (name: string, isExtension?: boolean) => unknown;
  moduleExists?: (name: string) => boolean;
  getRegisteredModules?: () => string[];
  isDisplayedEventFired?: boolean;
}

const dynamicModuleRegistry = new Map<string, GlobalModuleLoader>();
const preloadedCodeModules = new Map<string, Record<string, unknown>>();

function normalizeLegacyModuleName(name: string): string {
  return String(name || '')
    .replace(/\\\\/g, '/')
    .replace(/^(?:~\\/|\\.\\/|\\/)/, '');
}

function isInsideLegacyRoot(candidateAbs: string): boolean {
  const rel = path.relative(LEGACY_ROOT, candidateAbs);
  return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel));
}

function mountLegacyFileSystemAndResources(): void {
  setFileSystemBackend(createMemoryFileSystemBackend({ currentAppDir: LEGACY_ROOT }));
  ImageSource.clearResourceSearchDirs();
  for (const dir of LEGACY_RESOURCE_DIRS) {
    ImageSource.addResourceSearchDir(dir);
  }
}

function installLegacyModuleGlobals(): void {
  const g = globalThis as unknown as GlobalModuleHost;

  g.registerModule = (name: string, loader: GlobalModuleLoader): void => {
    dynamicModuleRegistry.set(name, loader);
    clearResolverCache();
  };

  g._unregisterModule = (name: string): void => {
    dynamicModuleRegistry.delete(name);
    clearResolverCache();
  };

  g.moduleExists = (name: string): boolean => {
    if (dynamicModuleRegistry.has(name) || preloadedCodeModules.has(name)) {
      return true;
    }
    const clean = normalizeLegacyModuleName(name);
    return (
      dynamicModuleRegistry.has(clean) ||
      preloadedCodeModules.has(clean) ||
      LEGACY_STATIC_ASSETS.has(clean) ||
      LEGACY_BINARY_ASSETS.has(clean) ||
      LEGACY_RESOURCE_NAMES.has(clean)
    );
  };

  g.getRegisteredModules = (): string[] => {
    const merged = new Set<string>(LEGACY_STATIC_ASSETS);
    for (const key of preloadedCodeModules.keys()) {
      merged.add(key);
    }
    for (const key of dynamicModuleRegistry.keys()) {
      merged.add(key);
    }
    return Array.from(merged);
  };

  g.loadModule = (name: string, isExtension?: boolean): unknown => {
    const directLoader = dynamicModuleRegistry.get(name);
    if (directLoader) {
      return directLoader(name);
    }
    const clean = normalizeLegacyModuleName(name);
    const cleanLoader = dynamicModuleRegistry.get(clean);
    if (cleanLoader) {
      return cleanLoader(name);
    }
    const preloadedDirect = preloadedCodeModules.get(name) ?? preloadedCodeModules.get(clean);
    if (preloadedDirect) {
      return preloadedDirect;
    }
    if (LEGACY_STATIC_ASSETS.has(clean)) {
      const absPath = path.resolve(LEGACY_ROOT, clean);
      if (isInsideLegacyRoot(absPath)) {
        return readFileSync(absPath, 'utf8');
      }
    }
    if (LEGACY_BINARY_ASSETS.has(clean)) {
      const absPath = path.resolve(LEGACY_ROOT, clean);
      if (isInsideLegacyRoot(absPath)) {
        return new Uint8Array(readFileSync(absPath));
      }
    }
    if (isExtension && LEGACY_RESOURCE_NAMES.has(clean)) {
      return ImageSource.fromResourceSync(clean);
    }
    return null;
  };

  installGlobals();
}

function resetDynamicModuleGlobals(): void {
  dynamicModuleRegistry.clear();
  clearResolverCache();
}

function tearDownFrameStack(): void {
  for (const existing of [...Frame._stack()]) {
    try {
      existing._tearDownUI(true);
    } catch {
      // ignore teardown errors from dirty test state
    }
    try {
      existing._removeFromFrameStack();
    } catch {
      // ignore
    }
  }
}

function refreshActiveCssTrees(): void {
  const seen = new Set<unknown>();
  const applyTo = (view: unknown): void => {
    if (!view || typeof view !== 'object' || seen.has(view)) return;
    seen.add(view);
    const v = view as { _onCssStateChange?: () => void; currentPage?: unknown };
    if (typeof v._onCssStateChange === 'function') {
      v._onCssStateChange();
    }
    if (v.currentPage) {
      applyTo(v.currentPage);
    }
  };
  applyTo(Application.getRootView());
  for (const frame of Frame._stack()) {
    applyTo(frame);
  }
}

const onApplicationDisplayed = (): void => {
  (globalThis as unknown as GlobalModuleHost).isDisplayedEventFired = true;
};

const onApplicationCssChanged = (args: CssChangedEventData): void => {
  if (typeof args.cssText === 'string' && args.cssText.length > 0) {
    addTaggedAdditionalCSS(args.cssText, '__app_css__');
    refreshActiveCssTrees();
  }
  if (typeof args.cssFile === 'string' && args.cssFile.length > 0) {
    const loaded = loadCssFile(args.cssFile);
    if (loaded && loaded.content.length > 0) {
      removeTaggedAdditionalCSS('__app_css_file__');
      addTaggedAdditionalCSS(loaded.content, '__app_css_file__');
      refreshActiveCssTrees();
    }
  }
};

const onApplicationLoadAppCss = (args: LoadAppCSSEventData): void => {
  if (typeof args.cssFile === 'string' && args.cssFile.length > 0) {
    const loaded = loadCssFile(args.cssFile);
    if (loaded && loaded.content.length > 0) {
      removeTaggedAdditionalCSS('__app_css_file__');
      addTaggedAdditionalCSS(loaded.content, '__app_css_file__');
      refreshActiveCssTrees();
    }
  }
};

function ensureApplicationBridges(): void {
  setColorConstructor(Color as unknown as ExternalColorConstructor);
  ensureViewGestureSupport();
  setDevToolsRootViewProvider(() => Application.getRootView() as ViewBase | undefined);
  setListViewTemplateParsers(
    (value, context) => Builder.parse(value, context),
    (value, context) => Builder.parseMultipleTemplates(value, context),
  );
  Application.setRootViewFactory((entry) => createViewFromEntry(entry));
  Application.off(Application.displayedEvent, onApplicationDisplayed);
  Application.on(Application.displayedEvent, onApplicationDisplayed);
  Application.off(Application.cssChangedEvent, onApplicationCssChanged);
  Application.on(Application.cssChangedEvent, onApplicationCssChanged);
  Application.off(Application.loadAppCssEvent, onApplicationLoadAppCss);
  Application.on(Application.loadAppCssEvent, onApplicationLoadAppCss);
}

function bootDefaultRootFrame(): Frame {
  tearDownFrameStack();
  Frame.defaultAnimatedNavigation = false;
  ensureApplicationBridges();

  const rootFrame = new Frame();
  rootFrame.id = 'root-frame';
  rootFrame._setupUI(null);
  rootFrame.onLoaded();
  rootFrame.navigate({
    create: () => new Page(),
    animated: false,
    clearHistory: true,
  });

  Application.run({ create: () => rootFrame });

  return rootFrame;
}

function ensureDefaultRootFrame(): void {
  ensureApplicationBridges();
  const top = Frame.topmost();
  if (!top || !top.currentPage) {
    bootDefaultRootFrame();
  }
}

// Install module loader globals & read-through FS/resources immediately so top-level legacy suite imports can use them.
installLegacyModuleGlobals();
mountLegacyFileSystemAndResources();

function getAllPropertyNames(obj: Record<string, unknown>): string[] {
  const names = new Set<string>();
  let cur: object | null = obj;
  while (cur && cur !== Object.prototype) {
    for (const key of Object.getOwnPropertyNames(cur)) {
      names.add(key);
    }
    cur = Object.getPrototypeOf(cur);
  }
  return [...names];
}

function invokeFn(fn: Function, thisArg: unknown): Promise<void> {
  if (fn.length >= 1) {
    return new Promise<void>((resolve, reject) => {
      let settled = false;
      const done = (err?: unknown) => {
        if (settled) return;
        settled = true;
        if (err !== undefined && err !== null) {
          reject(err instanceof Error ? err : new Error(String(err)));
        } else {
          resolve();
        }
      };
      try {
        fn.call(thisArg, done);
      } catch (err) {
        done(err);
      }
    });
  }
  return Promise.resolve(fn.call(thisArg)).then(() => undefined);
}

async function preloadLegacyCodeModules(
  codeModules?: Record<string, () => Promise<Record<string, unknown>>>,
): Promise<void> {
  preloadedCodeModules.clear();
  if (!codeModules) {
    clearResolverCache();
    return;
  }
  const entries = Object.entries(codeModules);
  await Promise.all(
    entries.map(async ([relPath, importer]) => {
      try {
        const mod = await importer();
        if (!mod || typeof mod !== 'object') return;
        const clean = normalizeLegacyModuleName(relPath);
        const noExt = clean.replace(/\\.(?:ts|js)$/i, '');
        const jsExt = clean.replace(/\\.ts$/i, '.js');
        preloadedCodeModules.set(clean, mod);
        preloadedCodeModules.set(jsExt, mod);
        preloadedCodeModules.set(noExt, mod);
      } catch {
        // Leave unavailable code-behind modules unregistered so tests observe genuine load misses.
      }
    }),
  );
  clearResolverCache();
}

export async function registerUnmodifiedLegacySuite(
  suiteId: string,
  loader: () => Promise<Record<string, unknown>>,
  codeModules?: Record<string, () => Promise<Record<string, unknown>>>,
) {
  installLegacyModuleGlobals();
  mountLegacyFileSystemAndResources();
  resetDynamicModuleGlobals();
  await preloadLegacyCodeModules(codeModules);
  bootDefaultRootFrame();

  let mod: Record<string, unknown> | null = null;
  let loadError: unknown = null;
  try {
    mod = await loader();
  } catch (err) {
    loadError = err;
  }

  describe(suiteId, () => {
    if (loadError) {
      it('__suite_load__', () => {
        throw loadError;
      });
      return;
    }

    const isFactorySuite = typeof mod?.createTestCase === 'function';
    const instance = isFactorySuite
      ? (mod!.createTestCase as () => Record<string, unknown>)()
      : ({ ...(mod ?? {}) } as Record<string, unknown>);

    if (!instance) {
      it('__suite_load__', () => {
        throw new Error('createTestCase() returned null/undefined');
      });
      return;
    }

    beforeAll(async () => {
      installLegacyModuleGlobals();
      mountLegacyFileSystemAndResources();
      resetDynamicModuleGlobals();
      await preloadLegacyCodeModules(codeModules);
      clearTaggedAdditionalCSS();
      bootDefaultRootFrame();
      if (typeof instance.setUpModule === 'function') {
        await invokeFn(instance.setUpModule as Function, instance);
      }
    });

    afterAll(async () => {
      try {
        if (typeof instance.tearDownModule === 'function') {
          await invokeFn(instance.tearDownModule as Function, instance);
        }
      } finally {
        tearDownFrameStack();
        clearTaggedAdditionalCSS();
        resetDynamicModuleGlobals();
        preloadedCodeModules.clear();
      }
    });

    beforeEach(async () => {
      ensureDefaultRootFrame();
      if (typeof instance.setUp === 'function') {
        await invokeFn(instance.setUp as Function, instance);
      }
    });

    if (typeof instance.tearDown === 'function') {
      const fn = instance.tearDown as Function;
      afterEach(() => invokeFn(fn, instance));
    }

    const rawTestNames = getAllPropertyNames(instance).filter(
      (name) => name.startsWith('test') && typeof instance[name] === 'function',
    );
    // Match upstream Vite ESM test-runner.ts order:
    // - Class-based suites (createTestCase) iterate prototype methods in declaration order.
    // - Module-namespace suites ({ ...testModule } in ESM) iterate exports in canonical
    //   ECMA-262 ModuleNamespaceExoticObject ascending UTF-16 code-unit order.
    const testNames = isFactorySuite
      ? rawTestNames
      : [...rawTestNames].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));

    if (testNames.length === 0) {
      it('__no_tests_discovered__', () => {
        throw new Error('No exported test* functions found in suite');
      });
      return;
    }

    for (const testName of testNames) {
      const fn = instance[testName] as Function;
      it(testName, () => invokeFn(fn, instance));
    }
  });
}
`,
      'utf8',
    );

    const implementedAliasObj = {
      '@nativescript/core': toPosix(coreShimPath),
    };
    for (const [spec, target] of api.subpathMap.entries()) {
      implementedAliasObj[spec] = toPosix(target);
    }

    const workspaceAliases = [
      { find: '@ns-experiment/core', replacement: coreEntry },
      { find: '@ns-experiment/compat', replacement: compatEntry },
      { find: '@ns-experiment/kernel', replacement: toPosix(path.resolve(REPO_ROOT, 'packages/runtime/kernel/src/index.ts')) },
      { find: '@ns-experiment/layout-mason/batch-protocol', replacement: toPosix(path.resolve(REPO_ROOT, 'packages/layout/mason/core/src/batch-protocol.ts')) },
      { find: '@ns-experiment/layout-mason', replacement: toPosix(path.resolve(REPO_ROOT, 'packages/layout/mason/core/src/index.ts')) },
      { find: '@ns-experiment/test-harness', replacement: toPosix(path.resolve(REPO_ROOT, 'packages/tooling/test-harness/src/index.ts')) },
    ];

    const configPath = path.join(tmpDir, 'vitest.parity.config.mts');
    const legacyTkUnitAbs = toPosix(path.join(legacyRoot, 'tk-unit'));
    const tkUnitShimPosix = toPosix(tkUnitShimPath);
    const repoRootPosix = toPosix(REPO_ROOT);
    const legacyRootPosix = toPosix(legacyRoot);
    const tmpDirPosix = toPosix(tmpDir);

    writeFileSync(
      configPath,
      `import { existsSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { defineConfig } from 'vitest/config';

const LEGACY_ROOT = ${JSON.stringify(legacyRootPosix)};
const LEGACY_TK_UNIT = ${JSON.stringify(legacyTkUnitAbs)}.toLowerCase();
const TK_UNIT_SHIM = ${JSON.stringify(tkUnitShimPosix)};
const IMPLEMENTED_CORE_MAP: Record<string, string> = ${JSON.stringify(implementedAliasObj, null, 2)};
const MISSING_PREFIX = '\\0ns-missing-core:';
const TOP_LEVEL_NATIVE_CLASS_RE = /@NativeClass\\b|\\bextends\\s+(?:android\\.|java\\.|org\\.nativescript\\.|NSObject\\b|UI[A-Z]\\w*)/;

function isInsideLegacyRoot(candidateAbs: string): boolean {
  const rel = path.relative(LEGACY_ROOT, candidateAbs);
  return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel));
}

function isRegularFile(filePath: string): boolean {
  try {
    return existsSync(filePath) && statSync(filePath).isFile();
  } catch {
    return false;
  }
}

function hasTopLevelNativeClass(filePath: string): boolean {
  try {
    return TOP_LEVEL_NATIVE_CLASS_RE.test(readFileSync(filePath, 'utf8'));
  } catch {
    return false;
  }
}

function resolveLegacyRelativeFile(source: string, importer: string): string | null {
  if (!source.startsWith('.') || source.includes('?') || importer.startsWith('\\0')) {
    return null;
  }
  const cleanImporter = importer.split('?')[0]!;
  if (!isInsideLegacyRoot(cleanImporter)) {
    return null;
  }
  const basePath = path.resolve(path.dirname(cleanImporter), source);
  if (!isInsideLegacyRoot(basePath)) {
    return null;
  }

  // Standard exact/extension matches: let Vite resolve normally
  if (isRegularFile(basePath)) {
    return null;
  }
  for (const ext of ['.ts', '.mts', '.js', '.mjs']) {
    const candidate = basePath + ext;
    if (isInsideLegacyRoot(candidate) && isRegularFile(candidate)) {
      return null;
    }
  }
  for (const suffix of [
    '.common.ts',
    '-common.ts',
    '.common.js',
    '-common.js',
    '/index.ts',
    '/index.common.ts',
    '/index.js',
    '/index.common.js',
  ]) {
    const candidate = suffix.startsWith('/') ? path.join(basePath, suffix.slice(1)) : basePath + suffix;
    if (isInsideLegacyRoot(candidate) && isRegularFile(candidate)) {
      return candidate.replace(/\\\\/g, '/');
    }
  }

  // Platform-split helper files inside legacy automated src (e.g. layout-helper.{android,ios}.ts)
  const platformPairs: Array<[string, string]> = [
    [basePath + '.android.ts', basePath + '.ios.ts'],
    [basePath + '.android.js', basePath + '.ios.js'],
    [path.join(basePath, 'index.android.ts'), path.join(basePath, 'index.ios.ts')],
    [path.join(basePath, 'index.android.js'), path.join(basePath, 'index.ios.js')],
  ];
  for (const [androidCand, iosCand] of platformPairs) {
    const hasAndroid = isInsideLegacyRoot(androidCand) && isRegularFile(androidCand);
    const hasIos = isInsideLegacyRoot(iosCand) && isRegularFile(iosCand);
    if (hasAndroid && hasIos) {
      // Prefer the variant that doesn't require native runtime @NativeClass / extends android.* / NSObject at import time
      const androidNeedsNative = hasTopLevelNativeClass(androidCand);
      const iosNeedsNative = hasTopLevelNativeClass(iosCand);
      const chosen = androidNeedsNative && !iosNeedsNative ? iosCand : androidCand;
      return chosen.replace(/\\\\/g, '/');
    }
    if (hasAndroid) {
      return androidCand.replace(/\\\\/g, '/');
    }
    if (hasIos) {
      return iosCand.replace(/\\\\/g, '/');
    }
  }
  return null;
}

export default defineConfig({
  define: {
    __ANDROID__: 'false',
    __APPLE__: 'false',
    __IOS__: 'false',
    __VISIONOS__: 'false',
    __CI__: 'true',
  },
  plugins: [
    {
      name: 'ns-legacy-isolation-and-tk-unit',
      enforce: 'pre',
      resolveId(source, importer) {
        // 1. Redirect legacy tk-unit imports to our test-harness shim
        if (importer && (source === './tk-unit' || source.endsWith('/tk-unit') || source.endsWith('/tk-unit.ts'))) {
          const resolved = path.resolve(path.dirname(importer), source).replace(/\\\\/g, '/').replace(/\\.ts$/, '').toLowerCase();
          if (resolved === LEGACY_TK_UNIT) {
            return TK_UNIT_SHIM;
          }
        }
        // 2. Strictly isolate @nativescript/core: map implemented subpaths or fail loudly
        //    so Vite can NEVER leak into an upstream node_modules/@nativescript/core checkout.
        if (source === '@nativescript/core' || source.startsWith('@nativescript/core/')) {
          if (Object.prototype.hasOwnProperty.call(IMPLEMENTED_CORE_MAP, source)) {
            return IMPLEMENTED_CORE_MAP[source];
          }
          return MISSING_PREFIX + source;
        }
        // 3. Resolve relative platform-split helper files strictly inside legacy automated src
        if (importer && source.startsWith('.')) {
          const legacyResolved = resolveLegacyRelativeFile(source, importer);
          if (legacyResolved) {
            return legacyResolved;
          }
        }
        return null;
      },
      load(id) {
        if (id.startsWith(MISSING_PREFIX)) {
          const missingSpec = id.slice(MISSING_PREFIX.length);
          return \`throw new Error(\${JSON.stringify('Missing @ns-experiment implementation for module: ' + missingSpec)});\`;
        }
        return null;
      },
    },
  ],
  resolve: {
    alias: [
      ...${JSON.stringify(workspaceAliases)}.map((entry) => ({
        find: new RegExp('^' + entry.find.replace(/[.*+?^\${}()|[\\]\\\\]/g, '\\\\$&') + '$'),
        replacement: entry.replacement,
      })),
    ],
  },
  server: {
    fs: {
      allow: [${JSON.stringify(repoRootPosix)}, ${JSON.stringify(legacyRootPosix)}, ${JSON.stringify(tmpDirPosix)}],
    },
  },
  test: {
    root: ${JSON.stringify(tmpDirPosix)},
    environment: 'node',
    include: ['specs/**/*.spec.ts'],
    testTimeout: ${timeoutMs},
    hookTimeout: ${timeoutMs},
    pool: 'forks',
    maxConcurrency: 4,
    reporters: ['json'],
    outputFile: {
      json: ${JSON.stringify(toPosix(jsonOut))},
    },
  },
});
`,
      'utf8',
    );

    mkdirSync(specsDir, { recursive: true });

    suitesToRun.forEach((suite, idx) => {
      const safeName = suite.relPath.replace(/[^a-zA-Z0-9]+/g, '_');
      const specFile = path.join(specsDir, `${String(idx).padStart(3, '0')}_${safeName}.spec.ts`);
      specToSuite.set(toPosix(specFile).toLowerCase(), suite.relPath);
      const targetPosix = toPosix(suite.absPath);
      const suiteDir = toPosix(path.dirname(suite.relPath));
      const suiteSource = readFileSync(suite.absPath, 'utf8');
      const matchedCodeModules = legacyCodeModules.filter((rel) => {
        if (suiteDir !== '.' && rel.startsWith(`${suiteDir}/`)) {
          return true;
        }
        const noExt = rel.replace(/\.(?:ts|js)$/i, '');
        if (suiteSource.includes(noExt)) {
          return true;
        }
        const modDir = toPosix(path.dirname(rel));
        if (modDir !== '.' && suiteSource.includes(`${modDir}/`)) {
          return true;
        }
        return false;
      });
      const codeModuleEntries = matchedCodeModules
        .map(
          (rel) =>
            `  ${JSON.stringify(rel)}: () => import(${JSON.stringify(toPosix(path.join(legacyRoot, rel)))}),`,
        )
        .join('\n');
      const codeModulesArg =
        matchedCodeModules.length > 0 ? `{\n${codeModuleEntries}\n}` : 'undefined';
      writeFileSync(
        specFile,
        `import { registerUnmodifiedLegacySuite } from ${JSON.stringify(toPosix(runnerHelperPath))};
await registerUnmodifiedLegacySuite(${JSON.stringify(suite.relPath)}, () => import(${JSON.stringify(targetPosix)}), ${codeModulesArg});
`,
        'utf8',
      );
    });

    const vitestBin = path.resolve(REPO_ROOT, 'node_modules/vitest/vitest.mjs');
    const vitestProc = spawnSync(
      process.execPath,
      [vitestBin, 'run', '--config', configPath, '--no-color'],
      {
        cwd: REPO_ROOT,
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'pipe'],
        timeout: 180000,
      },
    );
    if (!existsSync(jsonOut)) {
      throw new Error(
        `Vitest did not produce JSON output (exit=${vitestProc.status}):\n` +
          `${vitestProc.stderr || vitestProc.stdout || '(no output)'}`,
      );
    }

    const resultsByRelPath = new Map();
    const report = JSON.parse(readFileSync(jsonOut, 'utf8'));
    for (const fileResult of report.testResults || []) {
      const key = toPosix(fileResult.name || '').toLowerCase();
      const relPath = specToSuite.get(key);
      if (!relPath) continue;

      const assertions = fileResult.assertionResults || [];
      const loadFailure = assertions.find((a) => a.title === '__suite_load__');
      const passedTests = assertions.filter((a) => a.status === 'passed').length;
      const failedTests = assertions.filter((a) => a.status === 'failed').length;
      const totalTests = loadFailure ? 0 : assertions.length;
      const errors = [];

      if (fileResult.message) {
        errors.push(cleanErrorMessage(fileResult.message));
      }
      for (const a of assertions) {
        if (a.status === 'failed' && a.failureMessages?.length) {
          errors.push(`${a.title}: ${cleanErrorMessage(a.failureMessages[0])}`);
        }
      }

      const passed =
        fileResult.status === 'passed' &&
        !loadFailure &&
        failedTests === 0 &&
        passedTests > 0;

      resultsByRelPath.set(relPath, {
        passed,
        loadFailed: Boolean(loadFailure) || (fileResult.status === 'failed' && assertions.length === 0),
        passedTests,
        failedTests: loadFailure ? 0 : failedTests,
        totalTests,
        durationMs: Math.round((fileResult.endTime || 0) - (fileResult.startTime || 0)),
        errors: errors.slice(0, 5),
      });
    }

    return resultsByRelPath;
  } finally {
    if (!keepTemp) {
      rmSync(tmpDir, { recursive: true, force: true });
    }
  }
}

function cleanErrorMessage(raw) {
  const firstLines = String(raw || '')
    .replace(/\x1B\[[0-?]*[ -/]*[@-~]/g, '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  return (firstLines[0] || 'Unknown error').slice(0, 220);
}

/**
 * Inspect what ported suites currently exist in workspace `apps/automated/tests/`.
 */
function inspectPortedSuites() {
  const testsDir = path.resolve(REPO_ROOT, 'apps/automated/tests');
  if (!existsSync(testsDir)) return [];
  return walkFiles(testsDir)
    .map((f) => toPosix(path.relative(testsDir, f)))
    .filter((f) => f.endsWith('.ts') && !f.endsWith('.spec.ts') && f !== 'tk-unit.ts')
    .sort();
}

/**
 * Inspect NativeScript 9.2 core/CSS parity features and dedicated test suites across
 * `packages/runtime/compat/core`, `packages/hosts/core`, and `apps/automated`.
 */
function inspectNs92Parity(api) {
  const compatCssParser = path.resolve(REPO_ROOT, 'packages/runtime/compat/core/src/css/parser.ts');
  const compatCssTree = path.resolve(REPO_ROOT, 'packages/runtime/compat/core/src/css/css-tree.ts');
  const compatAnimation = path.resolve(REPO_ROOT, 'packages/runtime/compat/core/src/animation.ts');
  const compatStyle = path.resolve(REPO_ROOT, 'packages/runtime/compat/core/src/css/style.ts');
  const hostCssParser = path.resolve(REPO_ROOT, 'packages/hosts/core/src/css-parser.ts');

  const hasText = (file, re) => existsSync(file) && re.test(readFileSync(file, 'utf8'));

  const checks = [
    {
      id: 'css-cascade-layers',
      label: 'CSS @layer cascade layers + !important reversal',
      implemented:
        api.compatExports.has('computeCascadeLayerRanks') &&
        api.compatExports.has('compareImportantSelectors') &&
        hasText(compatCssParser, /atName === 'layer'/) &&
        hasText(hostCssParser, /computeHostLayerRanks/),
      suites: [
        'packages/runtime/compat/core/tests/ns-9-2-parity.spec.ts',
        'packages/hosts/core/tests/css-layer-parity.spec.ts',
        'apps/automated/tests/ns-9-2-parity-tests.ts',
      ].filter((rel) => existsSync(path.resolve(REPO_ROOT, rel))),
    },
    {
      id: 'css-root-and-caching',
      label: 'CSS :root pseudo-class & memoized media-query / selector caching',
      implemented:
        api.compatExports.has('getMediaQueryCacheStats') &&
        hasText(compatCssTree, /getSelectorCacheStats/) &&
        hasText(hostCssParser, /getHostMediaQueryCacheStats/),
      suites: [
        'packages/runtime/compat/core/tests/ns-9-2-parity.spec.ts',
        'packages/hosts/core/tests/css-layer-parity.spec.ts',
        'apps/automated/tests/ns-9-2-parity-tests.ts',
      ].filter((rel) => existsSync(path.resolve(REPO_ROOT, rel))),
    },
    {
      id: 'animation-reject-on-cancel',
      label: 'Animation.rejectOnCancel',
      implemented: hasText(compatAnimation, /rejectOnCancel/),
      suites: [
        'packages/runtime/compat/core/tests/ns-9-2-parity.spec.ts',
        'apps/automated/tests/ns-9-2-parity-tests.ts',
      ].filter((rel) => existsSync(path.resolve(REPO_ROOT, rel))),
    },
    {
      id: 'corner-shape-and-ios-corner-shape',
      label: 'Spec-correct corner-shape & -ios-corner-shape: continuous',
      implemented:
        api.compatExports.has('iosCornerShapeProperty') &&
        api.compatExports.has('parseCornerShape') &&
        hasText(compatStyle, /iosCornerShape/),
      suites: [
        'packages/runtime/compat/core/tests/ns-9-2-parity.spec.ts',
        'apps/automated/tests/ns-9-2-parity-tests.ts',
      ].filter((rel) => existsSync(path.resolve(REPO_ROOT, rel))),
    },
  ];

  return {
    passedCount: checks.filter((c) => c.implemented && c.suites.length > 0).length,
    totalCount: checks.length,
    checks,
  };
}

function buildBacklogRankings(suiteRecords) {
  const missingModuleCounts = new Map();
  const missingExportCounts = new Map();
  const runtimeGapCounts = new Map();

  for (const s of suiteRecords) {
    if (s.status !== 'failed') continue;

    for (const mod of s.missingModules) {
      const entry = missingModuleCounts.get(mod) || { name: mod, suites: [] };
      entry.suites.push(s.relPath);
      missingModuleCounts.set(mod, entry);
    }

    for (const exp of s.missingExports) {
      const entry = missingExportCounts.get(exp) || { name: exp, suites: [] };
      entry.suites.push(s.relPath);
      missingExportCounts.set(exp, entry);
    }

    for (const err of s.errors || []) {
      const missingCoreMod = err.match(/Missing @ns-experiment implementation for module:\s*(\S+)/);
      if (missingCoreMod) {
        const key = `module:${missingCoreMod[1]}`;
        const entry = runtimeGapCounts.get(key) || { name: key, suites: new Set(), sample: err };
        entry.suites.add(s.relPath);
        runtimeGapCounts.set(key, entry);
        continue;
      }
      const exportMatch = err.match(/does not provide an export named ['"]([^'"]+)['"]/);
      if (exportMatch) {
        const key = `export:${exportMatch[1]}`;
        const entry = runtimeGapCounts.get(key) || { name: key, suites: new Set(), sample: err };
        entry.suites.add(s.relPath);
        runtimeGapCounts.set(key, entry);
        continue;
      }
      const modMatch = err.match(/Failed to resolve import ['"]([^'"]+)['"]|Cannot find (?:module|package) ['"]([^'"]+)['"]/);
      if (modMatch) {
        const modName = modMatch[1] || modMatch[2];
        const key = `module:${modName}`;
        const entry = runtimeGapCounts.get(key) || { name: key, suites: new Set(), sample: err };
        entry.suites.add(s.relPath);
        runtimeGapCounts.set(key, entry);
        continue;
      }
      const refMatch = err.match(/ReferenceError:\s*(\w+)\s+is not defined/);
      if (refMatch) {
        const key = `global:${refMatch[1]}`;
        const entry = runtimeGapCounts.get(key) || { name: key, suites: new Set(), sample: err };
        entry.suites.add(s.relPath);
        runtimeGapCounts.set(key, entry);
        continue;
      }
      const typeMatch = err.match(/TypeError:\s*(.+)/);
      if (typeMatch) {
        const normalized = typeMatch[1]
          .replace(/__vite_ssr_import_\d+__\./g, '')
          .slice(0, 90);
        const key = `typeerror:${normalized}`;
        const entry = runtimeGapCounts.get(key) || { name: key, suites: new Set(), sample: err };
        entry.suites.add(s.relPath);
        runtimeGapCounts.set(key, entry);
      }
    }
  }

  const sortRanked = (map) =>
    [...map.values()]
      .map((item) => ({
        name: item.name,
        suiteCount: Array.isArray(item.suites) ? item.suites.length : item.suites.size,
        suites: Array.isArray(item.suites) ? item.suites : [...item.suites],
        ...(item.sample ? { sample: item.sample } : {}),
      }))
      .sort((a, b) => b.suiteCount - a.suiteCount || a.name.localeCompare(b.name));

  return {
    topMissingExports: sortRanked(missingExportCounts),
    topMissingModules: sortRanked(missingModuleCounts),
    topRuntimeErrors: sortRanked(runtimeGapCounts),
  };
}

function renderMarkdown(report) {
  const { summary, backlog, suites, portedWorkspaceSuites } = report;
  const lines = [];

  lines.push('# Legacy `@nativescript/core` Automated Test Parity Report');
  lines.push('');
  lines.push(`- **Generated at:** \`${report.generatedAt}\``);
  lines.push(`- **Legacy reference:** \`${report.legacySourceLabel}\``);
  lines.push(`- **Runner command:** \`node scripts/legacy-parity-report.mjs\``);
  lines.push(
    '- **Methodology:** Unmodified legacy suites from `@nativescript/core` `apps/automated/src` are executed directly in headless Vitest with `@nativescript/core` strictly isolated and aliased to `@ns-experiment/core` + `@ns-experiment/compat` (unimplemented `@nativescript/core/*` subpaths fail immediately and can never fall back to upstream `node_modules/@nativescript/core`), and `tk-unit` shimmed via `@ns-experiment/test-harness/tk-unit`. Suites whose tests all no-op behind iOS/Android platform guards are classified as `skipped (platform-native-ui)` rather than vacuous passes.',
  );
  lines.push('');
  lines.push('## Summary');
  lines.push('');
  lines.push('| Metric | Count | Share |');
  lines.push('| --- | ---: | ---: |');
  lines.push(`| **Total legacy suites discovered** | **${summary.totalSuites}** | 100.0% |`);
  lines.push(
    `| Registered in \`test-runner.ts\` (upstream enabled / commented) | ${summary.registeredInTestRunner} (${summary.upstreamEnabled} / ${summary.upstreamDisabled}) | ${pct(summary.registeredInTestRunner, summary.totalSuites)} |`,
  );
  lines.push(
    `| Standalone legacy suites (not in \`test-runner.ts\`) | ${summary.standaloneSuites} | ${pct(summary.standaloneSuites, summary.totalSuites)} |`,
  );
  lines.push(
    `| **Passing (unmodified, 100% green)** | **${summary.passingSuites}** | **${pct(summary.passingSuites, summary.totalSuites)}** (${pct(summary.passingSuites, summary.runnableSuites)} of runnable) |`,
  );
  lines.push(
    `| **Failing (compat / runtime gaps)** | **${summary.failingSuites}** | **${pct(summary.failingSuites, summary.totalSuites)}** (${pct(summary.failingSuites, summary.runnableSuites)} of runnable) |`,
  );
  lines.push(
    `| **Skipped (platform / UI-native / upstream-disabled / live-network)** | **${summary.skippedSuites}** | **${pct(summary.skippedSuites, summary.totalSuites)}** |`,
  );
  lines.push(
    `| Passing tests / executed tests (in loaded suites) | ${summary.passedTests} / ${summary.executedTests} | ${pct(summary.passedTests, summary.executedTests)} |`,
  );
  lines.push(`| Ported suites active in workspace \`apps/automated/tests/\` | ${portedWorkspaceSuites.length} | — |`);
  if (report.ns92Parity) {
    lines.push(
      `| **NativeScript 9.2 parity feature checks** | **${report.ns92Parity.passedCount}/${report.ns92Parity.totalCount}** | **${pct(report.ns92Parity.passedCount, report.ns92Parity.totalCount)}** |`,
    );
  }
  lines.push('');

  if (report.ns92Parity && Array.isArray(report.ns92Parity.checks)) {
    lines.push('## NativeScript 9.2 Parity Checks');
    lines.push('');
    lines.push('| Feature | Status | Test Suites |');
    lines.push('| --- | --- | --- |');
    for (const check of report.ns92Parity.checks) {
      const status = check.implemented && check.suites.length > 0 ? '**implemented & tested**' : '**incomplete**';
      const suiteList = check.suites.map((s) => `\`${s}\``).join(', ') || '—';
      lines.push(`| ${check.label} | ${status} | ${suiteList} |`);
    }
    lines.push('');
  }

  lines.push('### Failure Breakdown');
  lines.push('');
  lines.push(`- **Module / export load failures (blocked before running tests):** ${summary.loadFailureSuites}`);
  lines.push(`- **Loaded suites with runtime/assertion failures:** ${summary.runtimeFailureSuites}`);
  lines.push('');

  lines.push('### Skipped Breakdown');
  lines.push('');
  for (const [cat, count] of Object.entries(summary.skipCategories)) {
    lines.push(`- \`${cat}\`: ${count}`);
  }
  lines.push('');

  lines.push('## Ranked Compat Backlog: Top Missing `@nativescript/core` Exports');
  lines.push('');
  lines.push('_Counts reflect direct runtime (non-type-only) imports across failing legacy suites._');
  lines.push('');
  lines.push('| Rank | Missing Export | Blocking Suites | Example Suites |');
  lines.push('| ---: | --- | ---: | --- |');
  backlog.topMissingExports.slice(0, 30).forEach((item, idx) => {
    const sample = item.suites.slice(0, 3).map((s) => `\`${s}\``).join(', ');
    lines.push(`| ${idx + 1} | \`${item.name}\` | ${item.suiteCount} | ${sample} |`);
  });
  lines.push('');

  lines.push('## Ranked Compat Backlog: Top Missing `@nativescript/core/*` Subpath Modules');
  lines.push('');
  lines.push('| Rank | Missing Subpath Module | Blocking Suites | Example Suites |');
  lines.push('| ---: | --- | ---: | --- |');
  backlog.topMissingModules.slice(0, 25).forEach((item, idx) => {
    const sample = item.suites.slice(0, 3).map((s) => `\`${s}\``).join(', ');
    lines.push(`| ${idx + 1} | \`${item.name}\` | ${item.suiteCount} | ${sample} |`);
  });
  lines.push('');

  lines.push('## Top Observed Vitest Load & Runtime Failure Signatures');
  lines.push('');
  lines.push('| Rank | Failure Signature | Suites | Sample Error |');
  lines.push('| ---: | --- | ---: | --- |');
  backlog.topRuntimeErrors.slice(0, 20).forEach((item, idx) => {
    const sample = (item.sample || '').replace(/\|/g, '\\|');
    lines.push(`| ${idx + 1} | \`${item.name}\` | ${item.suiteCount} | ${sample} |`);
  });
  lines.push('');

  lines.push('## Passing Unmodified Legacy Suites');
  lines.push('');
  const passing = suites.filter((s) => s.status === 'passed');
  if (passing.length === 0) {
    lines.push('_None yet._');
  } else {
    lines.push('| Suite ID | Legacy File | Tests Passed | Notes |');
    lines.push('| --- | --- | ---: | --- |');
    for (const s of passing) {
      const note = s.platformSplit ? 'common suite (platform-split)' : s.registeredInTestRunner ? 'test-runner.ts' : 'standalone';
      lines.push(`| \`${s.id}\` | \`${s.relPath}\` | ${s.passedTests}/${s.totalTests} | ${note} |`);
    }
  }
  lines.push('');

  lines.push('## Partially Passing Suites (Loaded Successfully, Some Tests Failed)');
  lines.push('');
  const partial = suites.filter((s) => s.status === 'failed' && !s.loadFailed);
  if (partial.length === 0) {
    lines.push('_None._');
  } else {
    lines.push('| Suite ID | Legacy File | Passed / Total | First Failure |');
    lines.push('| --- | --- | ---: | --- |');
    for (const s of partial) {
      const firstErr = (s.errors?.[0] || '').replace(/\|/g, '\\|');
      lines.push(`| \`${s.id}\` | \`${s.relPath}\` | ${s.passedTests}/${s.totalTests} | ${firstErr} |`);
    }
  }
  lines.push('');

  lines.push('## All Suites Classification');
  lines.push('');
  lines.push('| Suite ID | File | Status | Tests | Primary Cause / Missing APIs |');
  lines.push('| --- | --- | --- | ---: | --- |');
  for (const s of suites) {
    const testsCol =
      s.status === 'skipped'
        ? `— (~${s.staticTestCount})`
        : s.loadFailed
          ? `0/~${s.staticTestCount}`
          : `${s.passedTests}/${s.totalTests}`;
    let detail = '';
    if (s.status === 'passed') {
      detail = 'All tests passed unmodified';
    } else if (s.status === 'skipped') {
      detail = `${s.skipCategory}: ${s.skipReason}`;
    } else if (s.missingModules.length > 0 || s.missingExports.length > 0) {
      const parts = [];
      if (s.missingModules.length > 0) {
        parts.push(`modules: ${s.missingModules.slice(0, 3).join(', ')}`);
      }
      if (s.missingExports.length > 0) {
        parts.push(`exports: ${s.missingExports.slice(0, 5).join(', ')}`);
      }
      detail = parts.join('; ');
    } else {
      detail = (s.errors?.[0] || 'Runtime failure').slice(0, 140);
    }
    lines.push(
      `| \`${s.id}\` | \`${s.relPath}\` | **${s.status}** | ${testsCol} | ${detail.replace(/\|/g, '\\|')} |`,
    );
  }
  lines.push('');

  return lines.join('\n');
}

function pct(num, den) {
  if (!den) return '0.0%';
  return `${((num / den) * 100).toFixed(1)}%`;
}

export function runParityReport(opts) {
  const legacyRoot = locateLegacyAutomatedRoot(opts.legacyRoot);
  const api = inspectImplementedApi();
  const discovered = discoverLegacySuites(legacyRoot);

  const analyzed = discovered.map((suite) => {
    const analysis = analyzeSuiteSource(suite.absPath);
    const missing = computeMissingApis(analysis, api);
    const skipInfo = classifyPreSkip(suite, analysis, missing);
    return {
      ...suite,
      analysis,
      ...skipInfo,
      ...missing,
    };
  });

  const runnable = analyzed.filter((s) => !s.skipped);
  const vitestResults = runSuitesInVitest(runnable, legacyRoot, api, opts.timeoutMs, opts.keepTemp);

  const suiteRecords = analyzed.map((s) => {
    if (s.skipped) {
      return {
        id: s.id,
        relPath: s.relPath,
        registeredInTestRunner: s.registeredInTestRunner,
        upstreamEnabled: s.upstreamEnabled,
        platformSplit: s.platformSplit,
        usesUiHelper: s.analysis.usesUiHelper,
        usesNativeGlobals: s.analysis.usesNativeGlobals,
        staticTestCount: s.analysis.staticTestCount,
        status: 'skipped',
        skipCategory: s.skipCategory,
        skipReason: s.skipReason,
        loadFailed: false,
        passedTests: 0,
        failedTests: 0,
        totalTests: 0,
        missingModules: s.missingModules,
        missingExports: s.missingExports,
        errors: [],
      };
    }

    const res = vitestResults.get(s.relPath) || {
      passed: false,
      loadFailed: true,
      passedTests: 0,
      failedTests: 0,
      totalTests: 0,
      durationMs: 0,
      errors: ['Suite did not produce a Vitest result (crash or timeout)'],
    };

    return {
      id: s.id,
      relPath: s.relPath,
      registeredInTestRunner: s.registeredInTestRunner,
      upstreamEnabled: s.upstreamEnabled,
      platformSplit: s.platformSplit,
      usesUiHelper: s.analysis.usesUiHelper,
      usesNativeGlobals: s.analysis.usesNativeGlobals,
      staticTestCount: s.analysis.staticTestCount,
      status: res.passed ? 'passed' : 'failed',
      skipCategory: null,
      skipReason: null,
      loadFailed: res.loadFailed,
      passedTests: res.passedTests,
      failedTests: res.failedTests,
      totalTests: res.totalTests,
      durationMs: res.durationMs,
      missingModules: s.missingModules,
      missingExports: s.missingExports,
      errors: res.errors,
    };
  });

  const skipCategories = {};
  for (const s of suiteRecords) {
    if (s.status === 'skipped') {
      skipCategories[s.skipCategory] = (skipCategories[s.skipCategory] || 0) + 1;
    }
  }

  const passingSuites = suiteRecords.filter((s) => s.status === 'passed').length;
  const failingSuites = suiteRecords.filter((s) => s.status === 'failed').length;
  const skippedSuites = suiteRecords.filter((s) => s.status === 'skipped').length;
  const loadFailureSuites = suiteRecords.filter((s) => s.status === 'failed' && s.loadFailed).length;
  const runtimeFailureSuites = suiteRecords.filter((s) => s.status === 'failed' && !s.loadFailed).length;
  const passedTests = suiteRecords.reduce((acc, s) => acc + s.passedTests, 0);
  const executedTests = suiteRecords.reduce((acc, s) => acc + s.totalTests, 0);

  const report = {
    schemaVersion: 1,
    generatedAt: new Date().toISOString(),
    legacySourceLabel: toPosix(path.relative(path.dirname(getMainGitRepoRoot()), legacyRoot)),
    summary: {
      totalSuites: suiteRecords.length,
      registeredInTestRunner: suiteRecords.filter((s) => s.registeredInTestRunner).length,
      upstreamEnabled: suiteRecords.filter((s) => s.registeredInTestRunner && s.upstreamEnabled).length,
      upstreamDisabled: suiteRecords.filter((s) => s.registeredInTestRunner && !s.upstreamEnabled).length,
      standaloneSuites: suiteRecords.filter((s) => !s.registeredInTestRunner).length,
      runnableSuites: runnable.length,
      passingSuites,
      failingSuites,
      skippedSuites,
      loadFailureSuites,
      runtimeFailureSuites,
      passedTests,
      executedTests,
      skipCategories,
    },
    implementedApi: {
      coreExportsCount: api.coreExports.size,
      compatExportsCount: api.compatExports.size,
      subpaths: [...api.subpathMap.keys()].sort(),
    },
    portedWorkspaceSuites: inspectPortedSuites(),
    ns92Parity: inspectNs92Parity(api),
    backlog: buildBacklogRankings(suiteRecords),
    suites: suiteRecords,
  };

  writeFileSync(opts.outJson, `${JSON.stringify(report, null, 2)}\n`, 'utf8');
  writeFileSync(opts.outMd, `${renderMarkdown(report)}\n`, 'utf8');

  return report;
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const opts = parseArgs(process.argv.slice(2));
  const report = runParityReport(opts);
  const s = report.summary;
  console.log(
    `Legacy parity report generated:\n` +
      `  Total suites:   ${s.totalSuites} (${s.runnableSuites} runnable, ${s.skippedSuites} skipped)\n` +
      `  Passing:        ${s.passingSuites}/${s.totalSuites} (${pct(s.passingSuites, s.runnableSuites)} of runnable)\n` +
      `  Failing:        ${s.failingSuites}/${s.totalSuites} (${s.loadFailureSuites} load-blocked, ${s.runtimeFailureSuites} runtime failures)\n` +
      `  Executed tests: ${s.passedTests}/${s.executedTests} passed\n` +
      `  Markdown:       ${toPosix(path.relative(REPO_ROOT, opts.outMd))}\n` +
      `  JSON:           ${toPosix(path.relative(REPO_ROOT, opts.outJson))}`,
  );
}
