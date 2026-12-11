import { spawnSync } from 'node:child_process';
import { existsSync, rmSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import process from 'node:process';

function findExecutableOnPath(name) {
  const probe = process.platform === 'win32' ? 'where' : 'which';
  const result = spawnSync(probe, [name], { encoding: 'utf8' });
  if (result.status !== 0 || !result.stdout) {
    return null;
  }
  const first = result.stdout
    .split(/\r?\n/)
    .map((line) => line.trim())
    .find(Boolean);
  return first ?? null;
}

function findWindowsCmakeDir() {
  const vswhere =
    'C:\\Program Files (x86)\\Microsoft Visual Studio\\Installer\\vswhere.exe';
  if (existsSync(vswhere)) {
    const query = spawnSync(
      vswhere,
      ['-all', '-products', '*', '-property', 'installationPath'],
      { encoding: 'utf8' },
    );
    if (query.status === 0 && query.stdout) {
      const installs = query.stdout
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter(Boolean);
      for (const install of installs) {
        const cmakeBin = join(
          install,
          'Common7',
          'IDE',
          'CommonExtensions',
          'Microsoft',
          'CMake',
          'CMake',
          'bin',
        );
        if (existsSync(join(cmakeBin, 'cmake.exe'))) {
          return cmakeBin;
        }
      }
    }
  }

  const fallback = 'C:\\Program Files\\CMake\\bin';
  if (existsSync(join(fallback, 'cmake.exe'))) {
    return fallback;
  }
  return null;
}

function resolveToolchain() {
  const pathCmake = findExecutableOnPath('cmake');
  if (pathCmake) {
    const binDir = dirname(pathCmake);
    const ctestName = process.platform === 'win32' ? 'ctest.exe' : 'ctest';
    const siblingCtest = join(binDir, ctestName);
    return {
      cmake: pathCmake,
      ctest: existsSync(siblingCtest) ? siblingCtest : 'ctest',
    };
  }

  if (process.platform === 'win32') {
    const winDir = findWindowsCmakeDir();
    if (winDir) {
      return {
        cmake: join(winDir, 'cmake.exe'),
        ctest: join(winDir, 'ctest.exe'),
      };
    }
  }

  throw new Error(
    'Unable to locate cmake. Install CMake or Visual Studio C++ Build Tools.',
  );
}

function runOrExit(cmd, args, cwd) {
  const result = spawnSync(cmd, args, {
    cwd,
    stdio: 'inherit',
  });
  if (result.error) {
    throw result.error;
  }
  if (result.status !== 0) {
    process.exit(result.status ?? 1);
  }
}

const [action, relativeProjectDir] = process.argv.slice(2);
if (!action || !relativeProjectDir) {
  console.error(
    'Usage: node scripts/native-cmake.mjs <build|test|clean> <project-dir>',
  );
  process.exit(2);
}

const projectDir = resolve(process.cwd(), relativeProjectDir);
const buildDir = join(projectDir, 'build');

if (action === 'clean') {
  rmSync(buildDir, { recursive: true, force: true });
  process.exit(0);
}

const { cmake, ctest } = resolveToolchain();
const buildConfig = 'Debug';

if (action === 'build') {
  runOrExit(
    cmake,
    ['-S', projectDir, '-B', buildDir, '-DBUILD_TESTING=ON'],
    projectDir,
  );
  runOrExit(
    cmake,
    ['--build', buildDir, '--config', buildConfig],
    projectDir,
  );
} else if (action === 'test') {
  if (!existsSync(buildDir)) {
    runOrExit(
      cmake,
      ['-S', projectDir, '-B', buildDir, '-DBUILD_TESTING=ON'],
      projectDir,
    );
    runOrExit(
      cmake,
      ['--build', buildDir, '--config', buildConfig],
      projectDir,
    );
  }
  runOrExit(
    ctest,
    ['--test-dir', buildDir, '-C', buildConfig, '--output-on-failure', '-V'],
    projectDir,
  );
} else {
  console.error(`Unknown action: ${action}`);
  process.exit(2);
}
