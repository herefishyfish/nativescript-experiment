#!/usr/bin/env node
/**
 * Unified packer for NativeScript Next pure-JS + `.d.ts` flavor drop-in tarballs (`.tgz`):
 *   - `nativescript-vue`            (Vue 3 custom renderer backed by @ns-experiment/host + @nativescript/core/ns-kernel)
 *   - `@nativescript/angular`       (Angular renderer/factory backed by @ns-experiment/host + @nativescript/core/ns-kernel)
 *   - `@ns-experiment/solid-dropin` (SolidJS universal renderer backed by @ns-experiment/host + @nativescript/core/ns-kernel)
 *
 * Zero `.aar`/`.so` native duplication — every flavor shares the single `@nativescript/core/ns-kernel`
 * SAB kernel + wire registry.
 *
 * Usage:
 *   node scripts/pack-flavor-dropins.mjs [--flavor=all|vue|angular|solid] [--version=...] [--out-dir=...]
 */

import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { execFileSync, spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..');

const FLAVOR_CONFIGS = {
  vue: {
    key: 'vue',
    pkgName: 'nativescript-vue',
    defaultVersion: '3.0.0-experiment.0',
    description:
      'Experimental drop-in nativescript-vue replacement powered by @ns-experiment/vue + @nativescript/core/ns-kernel (pure JS + types).',
    sourcePkg: 'vue',
    sourcePkgRel: 'frameworks/vue',
    envPkgDirVar: 'NS_VUE_DROPIN_PKG_DIR',
    extraIndexDtsLines: [],
    exports: {
      '.': {
        types: './index.d.ts',
        default: './index.js',
      },
      './router': {
        types: './index.d.ts',
        default: './index.js',
      },
    },
    peerDependencies: {
      '@nativescript/core': '*',
      '@vue/runtime-core': '^3.4.0',
      vue: '^3.4.0',
      'vue-router': '>=4.0.0',
    },
    peerDependenciesMeta: {
      '@vue/runtime-core': { optional: true },
      'vue-router': { optional: true },
    },
  },
  angular: {
    key: 'angular',
    pkgName: '@nativescript/angular',
    defaultVersion: '20.0.0-experiment.0',
    description:
      'Experimental drop-in @nativescript/angular replacement powered by @ns-experiment/angular + @nativescript/core/ns-kernel (pure JS + types).',
    sourcePkg: 'angular',
    sourcePkgRel: 'frameworks/angular',
    envPkgDirVar: 'NS_ANGULAR_DROPIN_PKG_DIR',
    extraIndexDtsLines: [],
    exports: {
      '.': {
        types: './index.d.ts',
        default: './index.js',
      },
      './forms': {
        types: './index.d.ts',
        default: './index.js',
      },
    },
    peerDependencies: {
      '@nativescript/core': '*',
      '@angular/common': '>=19.0.0',
      '@angular/core': '>=19.0.0',
      '@angular/forms': '>=19.0.0',
      '@angular/router': '>=19.0.0',
      rxjs: '>=7.0.0',
    },
    peerDependenciesMeta: {
      '@angular/forms': { optional: true },
      '@angular/router': { optional: true },
    },
  },
  solid: {
    key: 'solid',
    pkgName: '@ns-experiment/solid-dropin',
    defaultVersion: '0.1.0-experiment.0',
    description:
      'Experimental SolidJS universal renderer drop-in powered by @ns-experiment/solid + @nativescript/core/ns-kernel (pure JS + types).',
    sourcePkg: 'solid',
    sourcePkgRel: 'frameworks/solid',
    envPkgDirVar: 'NS_SOLID_DROPIN_PKG_DIR',
    extraIndexDtsLines: ["import './types/solid/jsx.js';"],
    exports: {
      '.': {
        types: './index.d.ts',
        default: './index.js',
      },
    },
    peerDependencies: {
      '@nativescript/core': '*',
      'solid-js': '>=1.9.0',
    },
    peerDependenciesMeta: {},
  },
};

const ALL_FLAVORS = ['vue', 'angular', 'solid'];

function parseArgs(argv) {
  let flavorArg = 'all';
  let versionOverride = null;
  let outDir = path.join(repoRoot, 'dist', 'flavor-dropins');

  for (const arg of argv) {
    if (arg.startsWith('--flavor=')) {
      flavorArg = arg.slice('--flavor='.length);
    } else if (arg.startsWith('--version=')) {
      versionOverride = arg.slice('--version='.length);
    } else if (arg.startsWith('--out-dir=')) {
      outDir = path.resolve(process.cwd(), arg.slice('--out-dir='.length));
    } else {
      throw new Error(`Unknown argument: ${arg}`);
    }
  }

  let flavors;
  if (flavorArg === 'all') {
    flavors = ALL_FLAVORS;
  } else {
    flavors = flavorArg
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    for (const f of flavors) {
      if (!(f in FLAVOR_CONFIGS)) {
        throw new Error(`Unknown flavor: ${f}. Expected one of: all, ${ALL_FLAVORS.join(', ')}`);
      }
    }
  }

  return { flavors, versionOverride, outDir };
}

function copyDtsTree(srcDir, dstDir, rewrites) {
  mkdirSync(dstDir, { recursive: true });
  for (const entry of readdirSync(srcDir, { withFileTypes: true })) {
    const srcPath = path.join(srcDir, entry.name);
    const dstPath = path.join(dstDir, entry.name);
    if (entry.isDirectory()) {
      copyDtsTree(srcPath, dstPath, rewrites);
    } else if (entry.name.endsWith('.d.ts')) {
      let text = readFileSync(srcPath, 'utf8');
      for (const [pattern, replacement] of rewrites) {
        text = text.replace(pattern, replacement);
      }
      writeFileSync(dstPath, text, 'utf8');
    }
  }
}

function resolveCoreTypePaths(tscBin, outDir) {
  const siblingCorePkgDir = path.join(path.dirname(outDir), 'core-dropin', 'pkg');
  const defaultCorePkgDir = path.join(repoRoot, 'dist', 'core-dropin', 'pkg');

  let coreIndexDts = [
    path.join(siblingCorePkgDir, 'index.d.ts'),
    path.join(defaultCorePkgDir, 'index.d.ts'),
  ].find((p) => existsSync(p));

  let coreKernelDts = [
    path.join(siblingCorePkgDir, 'ns-kernel.d.ts'),
    path.join(defaultCorePkgDir, 'ns-kernel.d.ts'),
  ].find((p) => existsSync(p));

  if (!coreIndexDts) {
    const corePkgRoot = path.join(repoRoot, 'packages', 'runtime', 'core', 'core');
    const fallbackCoreDts = path.join(corePkgRoot, 'dist', 'index.d.ts');
    if (!existsSync(fallbackCoreDts)) {
      execFileSync(process.execPath, [tscBin, '-p', path.join(corePkgRoot, 'tsconfig.json')], {
        cwd: corePkgRoot,
        stdio: 'inherit',
      });
    }
    coreIndexDts = fallbackCoreDts;
  }

  if (!coreKernelDts) {
    const kernelPkgRoot = path.join(repoRoot, 'packages', 'runtime', 'kernel');
    const fallbackKernelDts = path.join(kernelPkgRoot, 'dist', 'index.d.ts');
    if (!existsSync(fallbackKernelDts)) {
      execFileSync(process.execPath, [tscBin, '-p', path.join(kernelPkgRoot, 'tsconfig.json')], {
        cwd: kernelPkgRoot,
        stdio: 'inherit',
      });
    }
    coreKernelDts = fallbackKernelDts;
  }

  return { coreIndexDts, coreKernelDts };
}

function compileWorkspaceDependencies(tscBin, flavors) {
  console.log('[pack-flavor-dropins] 1. Compiling shared host/widget & flavor TypeScript declarations...');
  const pkgsToCompile = [
    'runtime/kernel',
    'runtime/core/core',
    'hosts/core',
    'widgets/animations',
    'widgets/navigation/core',
    ...flavors.map((f) => FLAVOR_CONFIGS[f].sourcePkgRel),
  ];
  const seen = new Set();
  for (const depPkg of pkgsToCompile) {
    if (seen.has(depPkg)) continue;
    seen.add(depPkg);
    const depRoot = path.join(repoRoot, 'packages', ...depPkg.split('/'));
    execFileSync(process.execPath, [tscBin, '-p', path.join(depRoot, 'tsconfig.json')], {
      cwd: depRoot,
      stdio: 'inherit',
    });
  }
}

function buildFlavorDts(tscBin, cfg, pkgDir, flavorWorkDir, coreTypes) {
  const sourcePkgRoot = path.join(repoRoot, 'packages', ...cfg.sourcePkgRel.split('/'));
  const dropinDir = path.join(repoRoot, 'tools', 'flavor-dropins', cfg.key);
  const dropinDist = path.join(flavorWorkDir, 'dropin-dts');
  rmSync(dropinDist, { recursive: true, force: true });

  const tmpTsconfig = path.join(flavorWorkDir, `tsconfig.${cfg.key}-dropin.json`);
  writeFileSync(
    tmpTsconfig,
    JSON.stringify(
      {
        extends: path.join(sourcePkgRoot, 'tsconfig.json'),
        compilerOptions: {
          outDir: dropinDist,
          rootDir: path.join(dropinDir, 'src'),
          declaration: true,
          emitDeclarationOnly: true,
          skipLibCheck: true,
          paths: {
            '@nativescript/core': [coreTypes.coreIndexDts],
            '@nativescript/core/ns-kernel': [coreTypes.coreKernelDts],
            [`@ns-experiment/${cfg.sourcePkg}`]: [path.join(sourcePkgRoot, 'dist', 'index.d.ts')],
            '@ns-experiment/host': [path.join(repoRoot, 'packages', 'hosts', 'core', 'dist', 'index.d.ts')],
            '@ns-experiment/host/*': [path.join(repoRoot, 'packages', 'hosts', 'core', 'dist', '*.d.ts')],
            '@ns-experiment/kernel': [coreTypes.coreKernelDts],
            '@ns-experiment/core': [coreTypes.coreIndexDts],
            '@ns-experiment/widget-animations': [
              path.join(repoRoot, 'packages', 'widgets', 'animations', 'dist', 'index.d.ts'),
            ],
            '@ns-experiment/widget-navigation': [
              path.join(repoRoot, 'packages', 'widgets', 'navigation', 'core', 'dist', 'index.d.ts'),
            ],
          },
        },
        include: [
          path.join(dropinDir, 'src', '**', '*.ts').replace(/\\/g, '/'),
          path.join(dropinDir, 'src', '**', '*.tsx').replace(/\\/g, '/'),
        ],
      },
      null,
      2,
    ),
    'utf8',
  );

  execFileSync(process.execPath, [tscBin, '-p', tmpTsconfig], {
    cwd: repoRoot,
    stdio: 'inherit',
  });
  rmSync(tmpTsconfig, { force: true });

  const typesDir = path.join(pkgDir, 'types');
  copyDtsTree(path.join(repoRoot, 'packages', 'hosts', 'core', 'dist'), path.join(typesDir, 'host'), [
    [/from ['"]@ns-experiment\/kernel['"]/g, "from '@nativescript/core/ns-kernel'"],
    [/import\(['"]@ns-experiment\/kernel['"]\)/g, "import('@nativescript/core/ns-kernel')"],
  ]);
  copyDtsTree(
    path.join(repoRoot, 'packages', 'widgets', 'animations', 'dist'),
    path.join(typesDir, 'widget-animations'),
    [
      [/from ['"]@ns-experiment\/kernel['"]/g, "from '@nativescript/core/ns-kernel'"],
      [/import\(['"]@ns-experiment\/kernel['"]\)/g, "import('@nativescript/core/ns-kernel')"],
    ],
  );
  copyDtsTree(
    path.join(repoRoot, 'packages', 'widgets', 'navigation', 'core', 'dist'),
    path.join(typesDir, 'widget-navigation'),
    [
      [/from ['"]@ns-experiment\/kernel['"]/g, "from '@nativescript/core/ns-kernel'"],
      [/import\(['"]@ns-experiment\/kernel['"]\)/g, "import('@nativescript/core/ns-kernel')"],
      [/from ['"]@ns-experiment\/widget-animations['"]/g, "from '../widget-animations/index.js'"],
      [
        /import\(['"]@ns-experiment\/widget-animations['"]\)/g,
        "import('../widget-animations/index.js')",
      ],
    ],
  );
  copyDtsTree(path.join(sourcePkgRoot, 'dist'), path.join(typesDir, cfg.sourcePkg), [
    [/from ['"]@ns-experiment\/kernel['"]/g, "from '@nativescript/core/ns-kernel'"],
    [/import\(['"]@ns-experiment\/kernel['"]\)/g, "import('@nativescript/core/ns-kernel')"],
    [/from ['"]@ns-experiment\/core['"]/g, "from '@nativescript/core'"],
    [/import\(['"]@ns-experiment\/core['"]\)/g, "import('@nativescript/core')"],
    [/from ['"]@ns-experiment\/host\/([^'"]+)['"]/g, "from '../host/$1.js'"],
    [/from ['"]@ns-experiment\/host['"]/g, "from '../host/index.js'"],
    [/import\(['"]@ns-experiment\/host['"]\)/g, "import('../host/index.js')"],
    [/from ['"]@ns-experiment\/widget-navigation['"]/g, "from '../widget-navigation/index.js'"],
    [
      /import\(['"]@ns-experiment\/widget-navigation['"]\)/g,
      "import('../widget-navigation/index.js')",
    ],
    [/from ['"]@ns-experiment\/widget-animations['"]/g, "from '../widget-animations/index.js'"],
    [
      /import\(['"]@ns-experiment\/widget-animations['"]\)/g,
      "import('../widget-animations/index.js')",
    ],
  ]);
  copyDtsTree(dropinDist, path.join(typesDir, 'dropin'), [
    [new RegExp(`from ['"]@ns-experiment/${cfg.sourcePkg}['"]`, 'g'), `from '../${cfg.sourcePkg}/index.js'`],
    [
      new RegExp(`import\\(['"]@ns-experiment/${cfg.sourcePkg}['"]\\)`, 'g'),
      `import('../${cfg.sourcePkg}/index.js')`,
    ],
    [/from ['"]@ns-experiment\/host\/([^'"]+)['"]/g, "from '../host/$1.js'"],
    [/from ['"]@ns-experiment\/host['"]/g, "from '../host/index.js'"],
    [/import\(['"]@ns-experiment\/host['"]\)/g, "import('../host/index.js')"],
    [/from ['"]@ns-experiment\/kernel['"]/g, "from '@nativescript/core/ns-kernel'"],
    [/import\(['"]@ns-experiment\/kernel['"]\)/g, "import('@nativescript/core/ns-kernel')"],
    [/from ['"]@ns-experiment\/core['"]/g, "from '@nativescript/core'"],
    [/import\(['"]@ns-experiment\/core['"]\)/g, "import('@nativescript/core')"],
  ]);

  rmSync(dropinDist, { recursive: true, force: true });

  writeFileSync(
    path.join(pkgDir, 'index.d.ts'),
    [
      "export * from './types/dropin/index.js';",
      ...cfg.extraIndexDtsLines,
      '',
    ].join('\n'),
    'utf8',
  );
}

function buildFlavorJsBundle(cfg, pkgDir) {
  const viteBin = path.join(repoRoot, 'node_modules', 'vite', 'bin', 'vite.js');
  const viteConfig = path.join(repoRoot, 'tools', 'flavor-dropins', cfg.key, 'vite.config.ts');
  execFileSync(process.execPath, [viteBin, 'build', '--config', viteConfig], {
    cwd: repoRoot,
    env: { ...process.env, [cfg.envPkgDirVar]: pkgDir },
    stdio: 'inherit',
  });
}

function stageFlavorPackageJson(cfg, pkgDir, version) {
  const pkgJson = {
    name: cfg.pkgName,
    version,
    description: cfg.description,
    type: 'module',
    main: './index.js',
    module: './index.js',
    types: './index.d.ts',
    exports: cfg.exports,
    peerDependencies: cfg.peerDependencies,
    ...(Object.keys(cfg.peerDependenciesMeta).length > 0
      ? { peerDependenciesMeta: cfg.peerDependenciesMeta }
      : {}),
    license: 'MIT',
  };
  writeFileSync(path.join(pkgDir, 'package.json'), JSON.stringify(pkgJson, null, 2) + '\n', 'utf8');
}

const UNRESOLVED_NS_IMPORT_RE =
  /(?:from\s+|import\s*\(\s*|import\s+|require\s*\(\s*)['"]@ns-experiment\//;

function validateStagedPackage(cfg, pkgDir) {
  for (const required of ['index.js', 'index.d.ts', 'package.json']) {
    if (!existsSync(path.join(pkgDir, required))) {
      throw new Error(`[${cfg.pkgName}] Missing required staged file: ${required}`);
    }
  }

  const allFiles = [];
  function walk(dir) {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(full);
      } else {
        allFiles.push(full);
      }
    }
  }
  walk(pkgDir);

  for (const file of allFiles) {
    const lower = file.toLowerCase();
    if (lower.endsWith('.aar') || lower.endsWith('.so')) {
      throw new Error(`[${cfg.pkgName}] Forbidden native binary found in pure-JS drop-in: ${file}`);
    }
    if (lower.endsWith('.js') || lower.endsWith('.mjs') || lower.endsWith('.d.ts')) {
      const content = readFileSync(file, 'utf8');
      if (UNRESOLVED_NS_IMPORT_RE.test(content)) {
        throw new Error(
          `[${cfg.pkgName}] Unresolved @ns-experiment/* import found in ${path.relative(pkgDir, file)}`,
        );
      }
    }
  }

  const indexJs = readFileSync(path.join(pkgDir, 'index.js'), 'utf8');
  if (!indexJs.includes('@nativescript/core/ns-kernel')) {
    throw new Error(
      `[${cfg.pkgName}] Expected index.js to import shared @nativescript/core/ns-kernel`,
    );
  }
}

function packTarball(cfg, pkgDir, outDir) {
  const res =
    process.platform === 'win32'
      ? spawnSync(
          process.env.ComSpec || 'cmd.exe',
          ['/d', '/s', '/c', 'npm', 'pack', '--pack-destination', outDir],
          { cwd: pkgDir, encoding: 'utf8' },
        )
      : spawnSync('npm', ['pack', '--pack-destination', outDir], {
          cwd: pkgDir,
          encoding: 'utf8',
        });
  if (res.status !== 0) {
    console.error(res.stdout);
    console.error(res.stderr);
    throw new Error(`[${cfg.pkgName}] npm pack failed with exit code ${res.status}`);
  }
  const tgzName = res.stdout.trim().split(/\r?\n/).pop().trim();
  const tgzPath = path.join(outDir, tgzName);
  const sizeKb = (statSync(tgzPath).size / 1024).toFixed(1);
  console.log(`[pack-flavor-dropins] Packed ${cfg.pkgName} -> ${tgzPath} (${sizeKb} KB)`);
  return { flavor: cfg.key, pkgName: cfg.pkgName, tgzPath, sizeKb };
}

const { flavors, versionOverride, outDir } = parseArgs(process.argv.slice(2));
const tscBin = path.join(repoRoot, 'node_modules', 'typescript', 'bin', 'tsc');

mkdirSync(outDir, { recursive: true });
compileWorkspaceDependencies(tscBin, flavors);
const coreTypes = resolveCoreTypePaths(tscBin, outDir);

const results = [];
for (const flavorKey of flavors) {
  const cfg = FLAVOR_CONFIGS[flavorKey];
  const version = versionOverride ?? cfg.defaultVersion;
  const flavorWorkDir = path.join(outDir, cfg.key);
  const pkgDir = path.join(flavorWorkDir, 'pkg');

  console.log(`[pack-flavor-dropins] Building ${cfg.pkgName}@${version}...`);
  rmSync(pkgDir, { recursive: true, force: true });
  mkdirSync(pkgDir, { recursive: true });

  buildFlavorDts(tscBin, cfg, pkgDir, flavorWorkDir, coreTypes);
  buildFlavorJsBundle(cfg, pkgDir);
  stageFlavorPackageJson(cfg, pkgDir, version);
  validateStagedPackage(cfg, pkgDir);
  results.push(packTarball(cfg, pkgDir, outDir));
}

console.log(
  `[pack-flavor-dropins] Done! Built ${results.length} drop-in tarball(s) in ${outDir}.`,
);
