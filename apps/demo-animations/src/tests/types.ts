import type { AnimationTestEnv } from '../android-helpers.js';

export interface TestDef {
  readonly suite: string;
  readonly name: string;
  readonly run: (env: AnimationTestEnv) => Promise<string>;
}
