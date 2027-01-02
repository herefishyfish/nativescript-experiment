#!/usr/bin/env node
/**
 * Builds the lightweight pure-JS + `.d.ts` `@nativescript-community/ui-collectionview`
 * drop-in tarball (`.tgz`) backed by `@nativescript/core`'s zero-JNI SAB `NsCollectionView`
 * (0 duplicate `.aar` / `.so` files, 0 `@ns-experiment/*` imports).
 *
 * Usage:
 *   node scripts/pack-collectionview-dropin.mjs [--version=5.5.0-experiment.0] [--out-dir=...]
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
  let version = '5.5.0-experiment.0';
  let outDir = path.join(repoRoot, 'dist', 'collectionview-dropin');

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

function ensureCoreDropinTypes(outDir) {
  const candidates = [
    path.join(path.dirname(outDir), 'core-dropin', 'pkg', 'index.d.ts'),
    path.join(repoRoot, 'dist', 'core-dropin', 'pkg', 'index.d.ts'),
  ];
  for (const candidate of candidates) {
    if (existsSync(candidate)) {
      const dir = path.dirname(candidate);
      return {
        coreIndexDts: candidate,
        coreKernelDts: path.join(dir, 'ns-kernel.d.ts'),
      };
    }
  }

  // Fallback: synthesize a local `.d.ts` barrel from workspace packages if `dist/core-dropin` hasn't been packed yet.
  const tscBin = path.join(repoRoot, 'node_modules', 'typescript', 'bin', 'tsc');
  for (const pkgRel of [
    'runtime/kernel',
    'runtime/core/core',
    'runtime/compat/core',
    'widgets/collection-view/core',
  ]) {
    const pkgRoot = path.join(repoRoot, 'packages', ...pkgRel.split('/'));
    execFileSync(process.execPath, [tscBin, '-p', path.join(pkgRoot, 'tsconfig.json')], {
      cwd: pkgRoot,
      stdio: 'inherit',
    });
  }
  const synthDir = path.join(outDir, '.core-types-tmp');
  mkdirSync(synthDir, { recursive: true });
  const coreIndexDts = path.join(synthDir, 'index.d.ts');
  const coreKernelDts = path.join(synthDir, 'ns-kernel.d.ts');
  writeFileSync(
    coreKernelDts,
    `export * from '${path.join(repoRoot, 'packages', 'runtime', 'kernel', 'dist', 'index.js').replace(/\\/g, '/')}';\n`,
    'utf8',
  );
  writeFileSync(
    coreIndexDts,
    [
      `export * from '${path.join(repoRoot, 'packages', 'runtime', 'core', 'core', 'dist', 'index.js').replace(/\\/g, '/')}';`,
      `export * from '${path.join(repoRoot, 'packages', 'runtime', 'compat', 'core', 'dist', 'index.js').replace(/\\/g, '/')}';`,
      `export * from '${path.join(repoRoot, 'packages', 'widgets', 'collection-view', 'core', 'dist', 'index.js').replace(/\\/g, '/')}';`,
      `export * from '${path.join(repoRoot, 'tools', 'core-dropin', 'src', 'collection-view-view.js').replace(/\\/g, '/')}';`,
      '',
    ].join('\n'),
    'utf8',
  );
  return { coreIndexDts, coreKernelDts, cleanupDir: synthDir };
}

function buildDtsDeclarations(pkgDir, outDir) {
  console.log('[pack-collectionview-dropin] 1. Emitting TypeScript declarations (.d.ts)...');
  const tscBin = path.join(repoRoot, 'node_modules', 'typescript', 'bin', 'tsc');
  const { coreIndexDts, coreKernelDts, cleanupDir } = ensureCoreDropinTypes(outDir);

  const dropinDir = path.join(repoRoot, 'tools', 'collectionview-dropin');
  const dropinDist = path.join(dropinDir, 'dist');
  rmSync(dropinDist, { recursive: true, force: true });

  const tmpTsconfig = path.join(dropinDir, `.tsconfig.pack.${process.pid}.json`);
  writeFileSync(
    tmpTsconfig,
    JSON.stringify(
      {
        extends: path.join(repoRoot, 'packages', 'runtime', 'compat', 'core', 'tsconfig.json'),
        compilerOptions: {
          outDir: dropinDist,
          rootDir: path.join(dropinDir, 'src'),
          declaration: true,
          emitDeclarationOnly: true,
          skipLibCheck: true,
          paths: {
            '@nativescript/core': [coreIndexDts],
            '@nativescript/core/ns-kernel': [coreKernelDts],
          },
        },
        include: [path.join(dropinDir, 'src', '**', '*.ts').replace(/\\/g, '/')],
      },
      null,
      2,
    ),
    'utf8',
  );

  try {
    execFileSync(process.execPath, [tscBin, '-p', tmpTsconfig], {
      cwd: repoRoot,
      stdio: 'inherit',
    });
  } finally {
    rmSync(tmpTsconfig, { force: true });
    if (cleanupDir) rmSync(cleanupDir, { recursive: true, force: true });
  }

  copyDtsTree(dropinDist, pkgDir, [
    [/from ['"]@ns-experiment\/[^'"]+['"]/g, "from '@nativescript/core'"],
  ]);
  rmSync(dropinDist, { recursive: true, force: true });
}

function buildJsBundle(pkgDir) {
  console.log('[pack-collectionview-dropin] 2. Bundling CollectionView drop-in JS with Vite...');
  const viteBin = path.join(repoRoot, 'node_modules', 'vite', 'bin', 'vite.js');
  const viteConfig = path.join(repoRoot, 'tools', 'collectionview-dropin', 'vite.config.ts');
  execFileSync(process.execPath, [viteBin, 'build', '--config', viteConfig], {
    cwd: repoRoot,
    env: { ...process.env, NS_COLLECTIONVIEW_DROPIN_PKG_DIR: pkgDir },
    stdio: 'inherit',
  });
}

function stagePackageJson(pkgDir, version) {
  console.log('[pack-collectionview-dropin] 3. Staging package.json...');
  const pkgJson = {
    name: '@nativescript-community/ui-collectionview',
    version,
    description:
      'Zero-AAR drop-in @nativescript-community/ui-collectionview shim powered by @nativescript/core SAB NsCollectionView.',
    type: 'module',
    main: './index.js',
    module: './index.js',
    types: './index.d.ts',
    exports: {
      '.': {
        types: './index.d.ts',
        import: './index.js',
        default: './index.js',
      },
    },
    files: ['index.js', 'index.d.ts'],
    peerDependencies: {
      '@nativescript/core': '*',
    },
    license: 'MIT',
  };
  writeFileSync(path.join(pkgDir, 'package.json'), JSON.stringify(pkgJson, null, 2) + '\n', 'utf8');
}

function auditPackageContents(pkgDir) {
  const forbiddenNative = [];
  const unresolvedInternal = [];

  function walk(dir) {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(full);
      } else {
        if (/\.(aar|so|jar|dex)$/i.test(entry.name)) {
          forbiddenNative.push(path.relative(pkgDir, full));
        }
        if (/\.(m?js|cjs|d\.ts)$/i.test(entry.name)) {
          const text = readFileSync(full, 'utf8');
          if (/@ns-experiment\//.test(text)) {
            unresolvedInternal.push(path.relative(pkgDir, full));
          }
        }
      }
    }
  }
  walk(pkgDir);

  if (forbiddenNative.length > 0) {
    throw new Error(`Forbidden native artifacts in drop-in package: ${forbiddenNative.join(', ')}`);
  }
  if (unresolvedInternal.length > 0) {
    throw new Error(`Unresolved @ns-experiment/* imports in: ${unresolvedInternal.join(', ')}`);
  }
}

function packTarball(pkgDir, outDir) {
  console.log('[pack-collectionview-dropin] 4. Packing tarball via npm pack...');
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
  console.log(`[pack-collectionview-dropin] Done! Tarball: ${tgzPath} (${sizeKb} KB, 0 .aar/.so)`);
  return tgzPath;
}

const { version, outDir } = parseArgs(process.argv.slice(2));
const pkgDir = path.join(outDir, 'pkg');
rmSync(pkgDir, { recursive: true, force: true });
mkdirSync(pkgDir, { recursive: true });

buildDtsDeclarations(pkgDir, outDir);
buildJsBundle(pkgDir);
stagePackageJson(pkgDir, version);
auditPackageContents(pkgDir);
packTarball(pkgDir, outDir);
