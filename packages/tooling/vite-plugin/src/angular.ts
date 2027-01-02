import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, resolve } from 'node:path';
import type { Plugin, ResolvedConfig, UserConfig } from 'vite';
import type ts from 'typescript';
import type {
  NgCompilerOptions,
  NgtscProgram,
} from '@angular/compiler-cli';

export interface NsAngularPluginOptions {
  /** Explicit path to `tsconfig.json`. Defaults to `<viteRoot>/tsconfig.json` if present. */
  tsconfig?: string;
  /** Additional root `.ts` files to include in the initial Angular AOT program. */
  rootNames?: string[];
  /** Enable Angular Babel linker on partial-compiled APF packages (`ɵɵngDeclare*`). Defaults to `true`. */
  linker?: boolean;
  /** Replace `ngDevMode` / `ngJitMode` global flags via Vite `define`. Defaults to `true`. */
  defineNgGlobals?: boolean;
  /** Provide a zero-DOM virtual `@angular/platform-browser` shim (for `@angular/router`'s `Title`). Defaults to `true`. */
  shimPlatformBrowser?: boolean;
  /** Additional `NgCompilerOptions` overrides. */
  compilerOptions?: Partial<NgCompilerOptions>;
}

interface BabelTransformResult {
  code?: string | null;
  map?: unknown;
}

interface BabelCoreLike {
  transformAsync(
    code: string,
    options: Record<string, unknown>,
  ): Promise<BabelTransformResult | null>;
}

interface LoadedCompilerDeps {
  ts: typeof ts;
  ngCli: typeof import('@angular/compiler-cli');
  createEs2015LinkerPlugin: typeof import('@angular/compiler-cli/linker/babel').createEs2015LinkerPlugin;
  babel: BabelCoreLike;
}

const ANGULAR_DECORATOR_RE =
  /@(?:Component|Directive|Injectable|Pipe|NgModule)\s*\(/;
const TEMPLATE_URL_RE = /\btemplateUrl\s*:\s*['"`]([^'"`]+)['"`]/g;
const STYLE_URL_RE = /\bstyleUrl\s*:\s*['"`]([^'"`]+)['"`]/g;
const STYLE_URLS_RE = /\bstyleUrls\s*:\s*\[([^\]]*)\]/g;
const QUOTED_STRING_RE = /['"`]([^'"`]+)['"`]/g;
const SOURCE_MAPPING_URL_RE = /\r?\n?\/\/# sourceMappingURL=.*$/m;
const VIRTUAL_PLATFORM_BROWSER_ID = '\0ns-experiment:angular-platform-browser-shim';
const PLATFORM_BROWSER_SHIM_CODE = `import { ɵɵdefineInjectable } from '@angular/core';
export class Title {
  _title = '';
  getTitle() { return this._title; }
  setTitle(newTitle) { this._title = newTitle ?? ''; }
  static ɵfac = function Title_Factory(t) { return new (t || Title)(); };
  static ɵprov = /*@__PURE__*/ ɵɵdefineInjectable({
    token: Title,
    factory: Title.ɵfac,
    providedIn: 'root',
  });
}
`;

let depsPromise: Promise<LoadedCompilerDeps> | null = null;
let fileSystemInitialized = false;

async function loadCompilerDeps(): Promise<LoadedCompilerDeps> {
  if (!depsPromise) {
    depsPromise = (async () => {
      const req = createRequire(import.meta.url);
      const tsMod = (await import('typescript')).default as typeof ts;
      const ngCli = await import('@angular/compiler-cli');
      const linkerBabel = await import('@angular/compiler-cli/linker/babel');
      const babel = req('@babel/core') as BabelCoreLike;

      if (!fileSystemInitialized) {
        ngCli.setFileSystem(new ngCli.NodeJSFileSystem());
        fileSystemInitialized = true;
      }

      return {
        ts: tsMod,
        ngCli,
        createEs2015LinkerPlugin: linkerBabel.createEs2015LinkerPlugin,
        babel,
      };
    })();
  }
  return depsPromise;
}

function normalizePath(filePath: string): string {
  return filePath.replace(/\\/g, '/');
}

function stripQuery(id: string): string {
  const idx = id.indexOf('?');
  return idx >= 0 ? id.slice(0, idx) : id;
}

function extractReferencedResources(code: string, filePath: string): string[] {
  const baseDir = dirname(filePath);
  const refs: string[] = [];

  for (const re of [TEMPLATE_URL_RE, STYLE_URL_RE]) {
    re.lastIndex = 0;
    let match: RegExpExecArray | null;
    while ((match = re.exec(code)) !== null) {
      const rel = match[1];
      if (rel) {
        refs.push(resolve(baseDir, rel));
      }
    }
  }

  STYLE_URLS_RE.lastIndex = 0;
  let urlsMatch: RegExpExecArray | null;
  while ((urlsMatch = STYLE_URLS_RE.exec(code)) !== null) {
    const inner = urlsMatch[1] ?? '';
    QUOTED_STRING_RE.lastIndex = 0;
    let strMatch: RegExpExecArray | null;
    while ((strMatch = QUOTED_STRING_RE.exec(inner)) !== null) {
      const rel = strMatch[1];
      if (rel) {
        refs.push(resolve(baseDir, rel));
      }
    }
  }

  return refs;
}

function isAngularSourceFile(cleanId: string, code: string): boolean {
  if (cleanId.includes('node_modules')) return false;
  if (!cleanId.endsWith('.ts') && !cleanId.endsWith('.tsx')) return false;
  if (cleanId.endsWith('.d.ts')) return false;
  return ANGULAR_DECORATOR_RE.test(code);
}

function isPartialAngularLibrary(cleanId: string, code: string): boolean {
  if (!cleanId.endsWith('.mjs') && !cleanId.endsWith('.js')) return false;
  return code.includes('ɵɵngDeclare');
}

/**
 * Vite 8 / Vitest Angular 22 AOT compiler & APF linker plugin for `@ns-experiment`.
 *
 * - Compiles real `@Component` / `@Directive` / `@Injectable` / `@Pipe` `.ts` files
 *   (including external `templateUrl: './*.component.html'` and `styleUrl`/`styleUrls`)
 *   to full Ivy AOT JS via `@angular/compiler-cli` (`NgtscProgram`).
 * - Links partial-compiled Angular packages (`@angular/core`, `@angular/common`,
 *   `@angular/router`, etc.) via `@angular/compiler-cli/linker/babel` so zero runtime
 *   `@angular/compiler` JIT is required in Android/iOS APKs or Vitest runs.
 */
export function nsAngularPlugin(
  options: NsAngularPluginOptions = {},
): Plugin {
  const enableLinker = options.linker ?? true;
  const defineNgGlobals = options.defineNgGlobals ?? true;
  const shimPlatformBrowser = options.shimPlatformBrowser ?? true;

  let projectRoot = process.cwd();
  let ngProgram: NgtscProgram | null = null;
  let cachedTransformers: ts.CustomTransformers | null = null;
  let cachedCompilerOptions: NgCompilerOptions | null = null;
  let resolvedTsconfigPath: string | null = null;
  const rootFiles = new Set<string>();
  const inMemorySources = new Map<string, string>();
  const linkedFileCache = new Map<string, { code: string; map: unknown }>();
  let linkerPluginInstance: unknown = null;

  function invalidateProgram(): void {
    ngProgram = null;
    cachedTransformers = null;
  }

  function resolveTsconfig(rootDir: string): string | null {
    if (options.tsconfig) {
      const explicit = resolve(rootDir, options.tsconfig);
      return existsSync(explicit) ? explicit : null;
    }
    const candidate = resolve(rootDir, 'tsconfig.json');
    return existsSync(candidate) ? candidate : null;
  }

  function loadProjectTsConfig(
    tsMod: typeof ts,
    rootDir: string,
  ): { compilerOptions: NgCompilerOptions; fileNames: string[] } {
    const tsconfigPath = resolveTsconfig(rootDir);
    resolvedTsconfigPath = tsconfigPath;

    let parsedOptions: ts.CompilerOptions = {};
    let fileNames: string[] = [];

    if (tsconfigPath) {
      const configFile = tsMod.readConfigFile(tsconfigPath, tsMod.sys.readFile);
      if (!configFile.error && configFile.config) {
        const parsed = tsMod.parseJsonConfigFileContent(
          configFile.config,
          tsMod.sys,
          dirname(tsconfigPath),
          undefined,
          tsconfigPath,
        );
        parsedOptions = { ...parsed.options };
        fileNames = parsed.fileNames.map(normalizePath);
      }
    }

    // Strip options that conflict with single-file Vite emission or out-of-root test fixtures
    delete parsedOptions.rootDir;
    delete parsedOptions.rootDirs;
    delete parsedOptions.outDir;
    delete parsedOptions.outFile;
    delete parsedOptions.composite;
    delete parsedOptions.incremental;
    delete parsedOptions.tsBuildInfoFile;

    const compilerOptions: NgCompilerOptions = {
      ...parsedOptions,
      target: tsMod.ScriptTarget.ES2022,
      module: tsMod.ModuleKind.ESNext,
      moduleResolution: tsMod.ModuleResolutionKind.Bundler,
      experimentalDecorators: true,
      useDefineForClassFields: false,
      verbatimModuleSyntax: false,
      isolatedModules: false,
      noEmit: false,
      declaration: false,
      declarationMap: false,
      emitDeclarationOnly: false,
      sourceMap: true,
      inlineSources: true,
      skipLibCheck: true,
      compilationMode: 'full',
      disableTypeScriptVersionCheck: true,
      ...(options.compilerOptions ?? {}),
    };

    return { compilerOptions, fileNames };
  }

  async function ensureProgramForFile(
    normalizedId: string,
    code: string,
  ): Promise<{
    deps: LoadedCompilerDeps;
    program: NgtscProgram;
    transformers: ts.CustomTransformers;
    sourceFile: ts.SourceFile;
  }> {
    const deps = await loadCompilerDeps();
    const { ts: tsMod, ngCli } = deps;

    if (!cachedCompilerOptions) {
      const loaded = loadProjectTsConfig(tsMod, projectRoot);
      cachedCompilerOptions = loaded.compilerOptions;
      for (const f of loaded.fileNames) {
        rootFiles.add(f);
      }
      if (options.rootNames) {
        for (const r of options.rootNames) {
          rootFiles.add(normalizePath(resolve(projectRoot, r)));
        }
      }
    }

    const previousSource = inMemorySources.get(normalizedId);
    const sourceChanged =
      previousSource !== undefined && previousSource !== code;
    inMemorySources.set(normalizedId, code);

    let existingSf = ngProgram
      ?.getTsProgram()
      .getSourceFile(normalizedId);
    if (existingSf && existingSf.text !== code) {
      existingSf = undefined;
    }

    if (!ngProgram || !cachedTransformers || !existingSf || sourceChanged) {
      rootFiles.add(normalizedId);

      const baseHost = ngCli.createCompilerHost({
        options: cachedCompilerOptions,
      });

      const origReadFile = baseHost.readFile.bind(baseHost);
      const origFileExists = baseHost.fileExists.bind(baseHost);
      const origGetSourceFile = baseHost.getSourceFile.bind(baseHost);

      baseHost.fileExists = (fileName: string): boolean => {
        const norm = normalizePath(fileName);
        if (inMemorySources.has(norm)) return true;
        return origFileExists(fileName);
      };

      baseHost.readFile = (fileName: string): string | undefined => {
        const norm = normalizePath(fileName);
        const mem = inMemorySources.get(norm);
        if (mem !== undefined) return mem;
        return origReadFile(fileName);
      };

      baseHost.getSourceFile = (
        fileName: string,
        languageVersionOrOptions:
          | ts.ScriptTarget
          | ts.CreateSourceFileOptions,
        onError?: (message: string) => void,
        shouldCreateNewSourceFile?: boolean,
      ): ts.SourceFile | undefined => {
        const norm = normalizePath(fileName);
        const mem = inMemorySources.get(norm);
        if (mem !== undefined) {
          return tsMod.createSourceFile(
            fileName,
            mem,
            languageVersionOrOptions,
            true,
          );
        }
        return origGetSourceFile(
          fileName,
          languageVersionOrOptions,
          onError,
          shouldCreateNewSourceFile,
        );
      };

      baseHost.writeFile = () => {
        // Output is captured via tsProgram.emit writeFile callback
      };

      ngProgram = new ngCli.NgtscProgram(
        [...rootFiles],
        cachedCompilerOptions,
        baseHost,
        ngProgram ?? undefined,
      );
      cachedTransformers = ngProgram.compiler.prepareEmit().transformers;
      existingSf = ngProgram.getTsProgram().getSourceFile(normalizedId);
    }

    if (!existingSf) {
      throw new Error(
        `[@ns-experiment/vite-plugin:angular] Failed to locate SourceFile in NgtscProgram: ${normalizedId}` +
          (resolvedTsconfigPath ? ` (tsconfig: ${resolvedTsconfigPath})` : ''),
      );
    }

    return {
      deps,
      program: ngProgram,
      transformers: cachedTransformers,
      sourceFile: existingSf,
    };
  }

  return {
    name: '@ns-experiment/vite-plugin:angular',
    enforce: 'pre',

    config(): UserConfig {
      const extra: Record<string, unknown> = {
        optimizeDeps: {
          exclude: [
            '@angular/core',
            '@angular/common',
            '@angular/forms',
            '@angular/router',
          ],
        },
        ssr: {
          noExternal: [/^@angular\//],
        },
        test: {
          server: {
            deps: {
              inline: [/^@angular\//],
            },
          },
        },
      };

      if (defineNgGlobals) {
        extra.define = {
          ngDevMode: 'false',
          ngJitMode: 'false',
          ngI18nClosureMode: 'false',
          ngServerMode: 'false',
        };
      }

      return extra as UserConfig;
    },

    configResolved(config: ResolvedConfig): void {
      projectRoot = resolve(config.root);
      cachedCompilerOptions = null;
      rootFiles.clear();
      inMemorySources.clear();
      invalidateProgram();
    },

    buildStart(): void {
      invalidateProgram();
    },

    resolveId(source: string): string | null {
      if (shimPlatformBrowser && source === '@angular/platform-browser') {
        return VIRTUAL_PLATFORM_BROWSER_ID;
      }
      return null;
    },

    load(id: string): string | null {
      if (shimPlatformBrowser && id === VIRTUAL_PLATFORM_BROWSER_ID) {
        return PLATFORM_BROWSER_SHIM_CODE;
      }
      return null;
    },

    handleHotUpdate(ctx): void {
      const clean = normalizePath(ctx.file);
      if (
        clean.endsWith('.ts') ||
        clean.endsWith('.html') ||
        clean.endsWith('.css')
      ) {
        inMemorySources.delete(clean);
        invalidateProgram();
      }
    },

    async transform(code: string, id: string) {
      if (id.startsWith('\0')) {
        return null;
      }

      const cleanId = stripQuery(id);

      // 1. Link partial-compiled Angular APF packages (e.g. @angular/core, @angular/common, @angular/router)
      if (enableLinker && isPartialAngularLibrary(cleanId, code)) {
        const cached = linkedFileCache.get(cleanId);
        if (cached) {
          return cached as { code: string; map: null };
        }

        const deps = await loadCompilerDeps();
        if (!linkerPluginInstance) {
          linkerPluginInstance = deps.createEs2015LinkerPlugin({
            fileSystem: new deps.ngCli.NodeJSFileSystem(),
            logger: new deps.ngCli.ConsoleLogger(deps.ngCli.LogLevel.warn),
            unknownDeclarationVersionHandling: 'warn',
          });
        }

        const linked = await deps.babel.transformAsync(code, {
          filename: cleanId,
          plugins: [linkerPluginInstance],
          compact: false,
          sourceMaps: true,
          parserOpts: {
            sourceType: 'module',
          },
        });

        if (linked?.code) {
          const result = {
            code: linked.code,
            map: linked.map ?? null,
          };
          linkedFileCache.set(cleanId, result);
          return result as { code: string; map: null };
        }
        return null;
      }

      // 2. Compile Angular @Component / @Directive / @Injectable / @Pipe `.ts` files via NgtscProgram
      if (!isAngularSourceFile(cleanId, code)) {
        return null;
      }

      for (const resourcePath of extractReferencedResources(code, cleanId)) {
        if (existsSync(resourcePath)) {
          this.addWatchFile(resourcePath);
        }
      }

      const normalizedId = normalizePath(resolve(cleanId));
      const { deps, program, transformers, sourceFile } =
        await ensureProgramForFile(normalizedId, code);

      // Check Angular-specific diagnostics for this file
      const ngDiags = [
        ...program
          .getNgStructuralDiagnostics()
          .filter((d) => d.file?.fileName === sourceFile.fileName),
        ...program.getNgSemanticDiagnostics(sourceFile.fileName),
      ].filter((d) => d.category === deps.ts.DiagnosticCategory.Error);

      if (ngDiags.length > 0) {
        const formatted = ngDiags
          .map((d) => {
            const msg = deps.ts.flattenDiagnosticMessageText(
              d.messageText,
              '\n',
            );
            if (d.file && d.start !== undefined) {
              const pos = d.file.getLineAndCharacterOfPosition(d.start);
              return `${d.file.fileName}:${pos.line + 1}:${pos.character + 1} - ${msg}`;
            }
            return msg;
          })
          .join('\n');
        throw new Error(
          `[@ns-experiment/vite-plugin:angular] Angular AOT compilation failed:\n${formatted}`,
        );
      }

      let emittedCode: string | null = null;
      let emittedMap: string | null = null;

      program.getTsProgram().emit(
        sourceFile,
        (fileName, text) => {
          if (fileName.endsWith('.js.map') || fileName.endsWith('.mjs.map')) {
            emittedMap = text;
          } else if (fileName.endsWith('.js') || fileName.endsWith('.mjs')) {
            emittedCode = text;
          }
        },
        undefined,
        false,
        transformers,
      );

      if (emittedCode === null) {
        return null;
      }

      let finalCode = (emittedCode as string).replace(
        SOURCE_MAPPING_URL_RE,
        '',
      );
      if (defineNgGlobals) {
        // Guard bare `ngDevMode` emitted by Angular 22 signal debug transform so
        // Vitest SSR/Node executes cleanly even if Vite `define` is bypassed.
        finalCode = finalCode.replace(/(?<![.'"])\bngDevMode\b(?!['"])/g, 'false');
      }

      return {
        code: finalCode,
        map: emittedMap ? JSON.parse(emittedMap) : null,
      };
    },
  };
}
