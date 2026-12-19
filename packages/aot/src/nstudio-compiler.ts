import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';

export type NstudioPlatform = 'android' | 'ios';

export interface NstudioCompilerCapabilities {
  readonly android: boolean;
  readonly ios: boolean;
  readonly narrowKitKeeps: boolean;
  readonly profileStartup: boolean;
  readonly verifyTrace: boolean;
  readonly doctor: boolean;
}

export interface ResolvedNstudioCompiler {
  readonly packageName: '@nstudio/nativescript-compiler';
  readonly version: string;
  readonly packageDir: string;
  readonly binPath: string;
  readonly doctorBinPath: string;
  readonly kitAndroidDir: string;
  readonly kitAppleDir: string;
  readonly expectedCoreVersion: string | null;
  readonly widgetsAarPath: string | null;
  readonly capabilities: NstudioCompilerCapabilities;
}

export interface NstudioCompileOptions {
  readonly appDir: string;
  readonly platform?: NstudioPlatform;
  readonly outDir?: string;
  readonly name?: string;
  readonly bundleId?: string;
  readonly build?: boolean;
  readonly aab?: boolean;
  readonly widgetsAar?: string;
  readonly profileStartup?: boolean;
  readonly verifyTrace?: boolean;
  readonly allowCoreMismatch?: boolean;
  readonly allowUnimplementedProperties?: boolean;
  readonly xmlStrict?: boolean;
  readonly skipToolchainCheck?: boolean;
}

interface CompilerPackageJson {
  readonly name?: string;
  readonly version?: string;
  readonly peerDependencies?: Record<string, string>;
}

function findNodeModulesEntry(startDir: string, relativePath: string): string | null {
  let current = path.resolve(startDir);
  while (true) {
    const candidate = path.join(current, 'node_modules', relativePath);
    if (existsSync(candidate)) {
      return candidate;
    }
    const parent = path.dirname(current);
    if (parent === current) {
      return null;
    }
    current = parent;
  }
}

/**
 * Resolves the installed `@nstudio/nativescript-compiler` package, its CLI entrypoints,
 * bundled native kits, and optional `@nativescript/core` Android widgets AAR.
 */
export function resolveNstudioCompiler(startDir: string = process.cwd()): ResolvedNstudioCompiler {
  const pkgJsonPath = findNodeModulesEntry(
    startDir,
    path.join('@nstudio', 'nativescript-compiler', 'package.json'),
  );
  if (!pkgJsonPath) {
    throw new Error(
      `Unable to resolve @nstudio/nativescript-compiler starting from "${path.resolve(startDir)}".`,
    );
  }

  const packageDir = path.dirname(pkgJsonPath);
  const pkg = JSON.parse(readFileSync(pkgJsonPath, 'utf8')) as CompilerPackageJson;
  const binPath = path.join(packageDir, 'bin', 'ns-compiled.js');
  const doctorBinPath = path.join(packageDir, 'bin', 'ns-compiled-doctor.js');
  const kitAndroidDir = path.join(packageDir, 'kit-android');
  const kitAppleDir = path.join(packageDir, 'kit-apple');
  const configDtsPath = path.join(packageDir, 'config.d.ts');
  const configDts = existsSync(configDtsPath) ? readFileSync(configDtsPath, 'utf8') : '';

  const widgetsAarPath = findNodeModulesEntry(
    startDir,
    path.join('@nativescript', 'core', 'platforms', 'android', 'widgets-release.aar'),
  );

  return {
    packageName: '@nstudio/nativescript-compiler',
    version: pkg.version ?? '0.0.0',
    packageDir,
    binPath,
    doctorBinPath,
    kitAndroidDir,
    kitAppleDir,
    expectedCoreVersion: pkg.peerDependencies?.['@nativescript/core'] ?? null,
    widgetsAarPath,
    capabilities: {
      android: existsSync(path.join(kitAndroidDir, 'build.gradle.kts')),
      ios: existsSync(path.join(kitAppleDir, 'Package.swift')),
      narrowKitKeeps: configDts.includes('narrowKitKeeps'),
      profileStartup: configDts.includes('profileStartup'),
      verifyTrace: configDts.includes('verifyTrace'),
      doctor: existsSync(doctorBinPath),
    },
  };
}

/**
 * Builds deterministic CLI arguments for `@nstudio/nativescript-compiler`'s `ns-compiled` binary.
 */
export function buildNstudioCompileArgs(options: NstudioCompileOptions): string[] {
  const platform: NstudioPlatform = options.platform ?? 'android';
  const args: string[] = [options.appDir, '--platform', platform];

  if (options.outDir !== undefined) {
    args.push('--out', options.outDir);
  }
  if (options.name !== undefined) {
    args.push('--name', options.name);
  }
  if (options.bundleId !== undefined) {
    args.push('--bundle', options.bundleId);
  }
  if (options.build !== false) {
    args.push('--build');
  }
  if (options.aab) {
    args.push('--aab');
  }
  if (options.widgetsAar !== undefined) {
    args.push('--widgets', options.widgetsAar);
  }
  if (options.profileStartup) {
    args.push('--profile-startup');
  }
  if (options.verifyTrace) {
    args.push('--verify-trace');
  }
  if (options.allowCoreMismatch) {
    args.push('--allow-core-mismatch');
  }
  if (options.allowUnimplementedProperties) {
    args.push('--allow-unimplemented-properties');
  }
  if (options.xmlStrict) {
    args.push('--xml-strict');
  }
  if (options.skipToolchainCheck) {
    args.push('--skip-toolchain-check');
  }

  return args;
}
