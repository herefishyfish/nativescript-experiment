import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { build } from 'vite';
import { afterEach, describe, expect, it } from 'vitest';
import { nsAngularPlugin } from '../src/index.js';

describe('nsAngularPlugin (Angular 22 AOT + APF Linker for Vite 8 & Vitest)', () => {
  const repoRoot = resolve(import.meta.dirname, '..', '..', '..', '..');
  const tempDirs: string[] = [];

  function makeTempFixtureDir(prefix: string): string {
    const dir = join(
      repoRoot,
      'packages',
      'tooling', 'vite-plugin',
      `.tmp-${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    );
    mkdirSync(dir, { recursive: true });
    tempDirs.push(dir);
    return dir;
  }

  afterEach(() => {
    while (tempDirs.length > 0) {
      const dir = tempDirs.pop();
      if (dir) {
        rmSync(dir, { recursive: true, force: true });
      }
    }
  });

  it('compiles a real @Component + external .component.html (@if, @for, signal, RouterOutlet) and links Angular APF packages via Vite 8', async () => {
    const dir = makeTempFixtureDir('ng-vite8');
    const htmlPath = join(dir, 'fixture.component.html');
    const cmpPath = join(dir, 'fixture.component.ts');
    const outDir = join(dir, 'dist');

    writeFileSync(
      htmlPath,
      `<view [style.backgroundColor]="bg()">
  <router-outlet></router-outlet>
  @if (visible()) {
    @for (item of items(); track item) {
      <text (tap)="select(item)">{{ item }}</text>
    }
  }
</view>
`,
      'utf8',
    );

    writeFileSync(
      cmpPath,
      `import { Component, NO_ERRORS_SCHEMA, signal } from '@angular/core';
import { RouterOutlet } from '@angular/router';

@Component({
  selector: 'ns-fixture',
  standalone: true,
  imports: [RouterOutlet],
  schemas: [NO_ERRORS_SCHEMA],
  templateUrl: './fixture.component.html',
})
export class FixtureComponent {
  readonly bg = signal('#0f172aff');
  readonly visible = signal(true);
  readonly items = signal(['Flexbox', 'Signals']);
  readonly picked = signal('');

  select(item: string): void {
    this.picked.set(item);
  }
}
`,
      'utf8',
    );

    await build({
      root: dir,
      logLevel: 'silent',
      plugins: [nsAngularPlugin()],
      build: {
        outDir,
        minify: false,
        lib: {
          entry: cmpPath,
          formats: ['es'],
          fileName: () => 'fixture.bundle.mjs',
        },
      },
    });

    const bundlePath = join(outDir, 'fixture.bundle.mjs');
    const bundleCode = readFileSync(bundlePath, 'utf8');

    // Full AOT Ivy template instructions emitted, zero runtime JIT / partial declarations left
    expect(bundleCode).toContain('ɵɵdefineComponent');
    expect(bundleCode).toContain('ɵɵconditionalCreate');
    expect(bundleCode).toContain('ɵɵrepeaterCreate');
    expect(bundleCode).toContain('ɵɵtextInterpolate');
    expect(bundleCode).toContain('router-outlet');
    expect(bundleCode).not.toContain('fixture.component.html');
    expect(bundleCode).not.toContain('ɵɵngDeclareDirective');
    expect(bundleCode).not.toContain('ɵɵngDeclareFactory');
    expect(bundleCode).not.toContain('ɵɵngDeclareInjectable');

    // Dynamically import the bundled ES module and verify Ivy definitions + signal state work at runtime
    const mod = (await import(pathToFileURL(bundlePath).href)) as {
      FixtureComponent: {
        new (): {
          bg: () => string;
          visible: () => boolean;
          items: () => string[];
          picked: () => string;
          select: (item: string) => void;
        };
        ɵcmp?: { type: unknown; selectors: string[][]; template: unknown };
        ɵfac?: () => unknown;
      };
    };

    expect(typeof mod.FixtureComponent.ɵfac).toBe('function');
    expect(mod.FixtureComponent.ɵcmp).toBeDefined();
    expect(mod.FixtureComponent.ɵcmp?.selectors).toEqual([['ns-fixture']]);
    expect(typeof mod.FixtureComponent.ɵcmp?.template).toBe('function');

    const instance = new mod.FixtureComponent();
    expect(instance.bg()).toBe('#0f172aff');
    expect(instance.items()).toEqual(['Flexbox', 'Signals']);
    instance.select('Signals');
    expect(instance.picked()).toBe('Signals');
  }, 30_000);

  it('links partial-compiled @angular/router fesm2022 _router-chunk.mjs removing all ɵɵngDeclare* calls', async () => {
    const routerChunkPath = resolve(
      repoRoot,
      'node_modules',
      '@angular',
      'router',
      'fesm2022',
      '_router-chunk.mjs',
    );
    const rawRouter = readFileSync(routerChunkPath, 'utf8');
    expect(rawRouter).toContain('ɵɵngDeclareDirective');

    const plugin = nsAngularPlugin();
    const transform =
      typeof plugin.transform === 'function'
        ? plugin.transform
        : plugin.transform?.handler;
    expect(transform).toBeDefined();

    const result = await transform!.call(
      { addWatchFile: () => {} } as never,
      rawRouter,
      routerChunkPath,
    );

    expect(result).toBeTruthy();
    const linkedCode =
      typeof result === 'string' ? result : (result as { code: string }).code;
    expect(linkedCode).not.toContain('ɵɵngDeclare');
    expect(linkedCode).toContain('ɵɵdefineDirective');
  }, 20_000);
});
