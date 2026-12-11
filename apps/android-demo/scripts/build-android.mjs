import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const appDir = path.resolve(__dirname, '..');
const repoRoot = path.resolve(appDir, '../..');
const sharedScript = path.join(repoRoot, 'scripts', 'build-android-app.mjs');

const extraArgs = process.argv.slice(2);
const hasAppId = extraArgs.some((a) => a === '--app-id' || a.startsWith('--app-id='));
const hasAppName = extraArgs.some((a) => a === '--app-name' || a.startsWith('--app-name='));

const forwarded = [
  sharedScript,
  appDir,
  ...(hasAppId ? [] : ['--app-id=org.nativescript.experiment.demo']),
  ...(hasAppName ? [] : ['--app-name=NS Experiment Demo']),
  ...extraArgs,
];

const res = spawnSync(process.execPath, forwarded, {
  cwd: repoRoot,
  stdio: 'inherit',
});

process.exit(res.status ?? 1);
