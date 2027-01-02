#!/usr/bin/env node
/**
 * Builds the pure-JS + `.d.ts` `react-nativescript` drop-in tarball (`.tgz`)
 * powered by `@ns-experiment/react` and `@nativescript/core` drop-in (zero native AAR duplication).
 *
 * Usage:
 *   node scripts/pack-react-dropin.mjs [--version=5.0.0-experiment.0] [--out-dir=...]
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

function parseArgs(argv) {
  let version = '5.0.0-experiment.0';
  let outDir = path.join(repoRoot, 'dist', 'react-dropin');

  for (const arg of argv) {
    if (arg.startsWith('--version=')) {
      version = arg.slice('--version='.length);
    } else if (arg.startsWith('--out-dir=')) {
      outDir = path.resolve(process.cwd(), arg.slice('--out-dir='.length));
    } else {
      throw new Error(`Unknown argument: ${arg}`);
    }
  }
  return { version, outDir };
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

function buildDtsDeclarations(pkgDir, outDir) {
  console.log('[pack-react-dropin] 1. Emitting TypeScript declarations (.d.ts)...');
  const tscBin = path.join(repoRoot, 'node_modules', 'typescript', 'bin', 'tsc');

  for (const depPkg of [
    'hosts/core',
    'widgets/animations',
    'widgets/navigation/core',
    'frameworks/react',
  ]) {
    const depRoot = path.join(repoRoot, 'packages', ...depPkg.split('/'));
    execFileSync(process.execPath, [tscBin, '-p', path.join(depRoot, 'tsconfig.json')], {
      cwd: depRoot,
      stdio: 'inherit',
    });
  }
  const reactPkgRoot = path.join(repoRoot, 'packages', 'frameworks', 'react');

  const coreDropinPkgDir = path.join(path.dirname(outDir), 'core-dropin', 'pkg');
  const coreIndexDts = existsSync(path.join(coreDropinPkgDir, 'index.d.ts'))
    ? path.join(coreDropinPkgDir, 'index.d.ts')
    : path.join(repoRoot, 'dist', 'core-dropin', 'pkg', 'index.d.ts');
  const coreKernelDts = existsSync(path.join(coreDropinPkgDir, 'ns-kernel.d.ts'))
    ? path.join(coreDropinPkgDir, 'ns-kernel.d.ts')
    : path.join(repoRoot, 'dist', 'core-dropin', 'pkg', 'ns-kernel.d.ts');

  const dropinDir = path.join(repoRoot, 'tools', 'react-dropin');
  const dropinDist = path.join(dropinDir, 'dist');
  rmSync(dropinDist, { recursive: true, force: true });

  const tmpTsconfig = path.join(outDir, 'tsconfig.react-dropin.json');
  writeFileSync(
    tmpTsconfig,
    JSON.stringify(
      {
        extends: path.join(reactPkgRoot, 'tsconfig.json'),
        compilerOptions: {
          outDir: dropinDist,
          rootDir: path.join(dropinDir, 'src'),
          jsx: 'react-jsx',
          declaration: true,
          emitDeclarationOnly: true,
          skipLibCheck: true,
          paths: {
            '@nativescript/core': [coreIndexDts],
            '@nativescript/core/ns-kernel': [coreKernelDts],
            '@ns-experiment/react': [path.join(reactPkgRoot, 'dist', 'index.d.ts')],
            '@ns-experiment/kernel': [coreKernelDts],
            '@ns-experiment/core': [coreIndexDts],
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
      [/import\(['"]@ns-experiment\/widget-animations['"]\)/g, "import('../widget-animations/index.js')"],
    ],
  );
  copyDtsTree(path.join(reactPkgRoot, 'dist'), path.join(typesDir, 'react'), [
    [/from ['"]@ns-experiment\/kernel['"]/g, "from '@nativescript/core/ns-kernel'"],
    [/from ['"]@ns-experiment\/core['"]/g, "from '@nativescript/core'"],
    [/from ['"]@ns-experiment\/host['"]/g, "from '../host/index.js'"],
    [/from ['"]@ns-experiment\/widget-navigation['"]/g, "from '../widget-navigation/index.js'"],
    [/from ['"]@ns-experiment\/widget-animations['"]/g, "from '../widget-animations/index.js'"],
  ]);
  copyDtsTree(dropinDist, path.join(typesDir, 'dropin'), [
    [/from ['"]@ns-experiment\/react['"]/g, "from '../react/index.js'"],
    [/from ['"]@ns-experiment\/kernel['"]/g, "from '@nativescript/core/ns-kernel'"],
    [/from ['"]@ns-experiment\/core['"]/g, "from '@nativescript/core'"],
    [/from ['"]@ns-experiment\/widget-collection-view['"]/g, "from '@nativescript/core'"],
    [/from ['"]@ns-experiment\/image-cache['"]/g, "from '@nativescript/core'"],
  ]);

  writeFileSync(
    path.join(pkgDir, 'index.d.ts'),
    [
      "export * from './types/react/index.js';",
      "export * from './types/dropin/index.js';",
      "import './types/react/jsx.js';",
      '',
    ].join('\n'),
    'utf8',
  );
}

function buildJsBundle(pkgDir) {
  console.log('[pack-react-dropin] 2. Bundling react-nativescript drop-in JS with Vite...');
  const viteBin = path.join(repoRoot, 'node_modules', 'vite', 'bin', 'vite.js');
  const viteConfig = path.join(repoRoot, 'tools', 'react-dropin', 'vite.config.ts');
  execFileSync(process.execPath, [viteBin, 'build', '--config', viteConfig], {
    cwd: repoRoot,
    env: { ...process.env, NS_REACT_DROPIN_PKG_DIR: pkgDir },
    stdio: 'inherit',
  });
}

function stagePackageJson(pkgDir, version) {
  console.log('[pack-react-dropin] 3. Staging package.json...');
  const pkgJson = {
    name: 'react-nativescript',
    version,
    description:
      'Experimental drop-in react-nativescript replacement powered by @ns-experiment/react (pure JS + types).',
    type: 'module',
    main: './index.js',
    module: './index.js',
    types: './index.d.ts',
    peerDependencies: {
      '@nativescript/core': '*',
      react: '^19.0.0',
      'react-reconciler': '^0.34.0',
    },
    license: 'MIT',
  };
  writeFileSync(path.join(pkgDir, 'package.json'), JSON.stringify(pkgJson, null, 2) + '\n', 'utf8');
}

function packTarball(pkgDir, outDir) {
  console.log('[pack-react-dropin] 4. Packing tarball via npm pack...');
  const npmCmd = process.platform === 'win32' ? 'npm.cmd' : 'npm';
  const res = spawnSync(npmCmd, ['pack', '--pack-destination', outDir], {
    cwd: pkgDir,
    encoding: 'utf8',
    shell: process.platform === 'win32',
  });
  if (res.status !== 0) {
    console.error(res.stdout);
    console.error(res.stderr);
    throw new Error(`npm pack failed with exit code ${res.status}`);
  }
  const tgzName = res.stdout.trim().split(/\r?\n/).pop().trim();
  const tgzPath = path.join(outDir, tgzName);
  const sizeKb = (statSync(tgzPath).size / 1024).toFixed(1);
  console.log(`[pack-react-dropin] Done! Tarball: ${tgzPath} (${sizeKb} KB)`);
  return tgzPath;
}

const { version, outDir } = parseArgs(process.argv.slice(2));
const pkgDir = path.join(outDir, 'pkg');
rmSync(pkgDir, { recursive: true, force: true });
mkdirSync(pkgDir, { recursive: true });

buildDtsDeclarations(pkgDir, outDir);
buildJsBundle(pkgDir);
stagePackageJson(pkgDir, version);
packTarball(pkgDir, outDir);
