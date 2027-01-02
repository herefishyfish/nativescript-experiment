/**
 * CSS `@import` / file loader registry, URL path resolution (`resolveFileNameFromUrl`),
 * AST rule flattening, and global/application tagged additional CSS stylesheet registry.
 */

import { loadRegisteredModule } from '../../builder/module-name-resolver.js';
import { CssAnimationParser, type Keyframes } from '../keyframe-animation.js';
import { parseCss, type CssDeclaration, type CssRule } from '../parser.js';
import type { RuleSet } from '../selector.js';
import { CONTAINER_QUERY_MARKER, flattenContainerRules } from '../media-container-queries.js';

/* ============================================================================
 * CSS URL / Path Helpers
 * ============================================================================ */

function normalizePathSlashes(p: string): string {
  return p.replace(/\\/g, '/');
}

function joinPosixPaths(...segments: string[]): string {
  const parts: string[] = [];
  for (const seg of segments) {
    if (!seg) continue;
    const cleaned = normalizePathSlashes(seg);
    for (const token of cleaned.split('/')) {
      if (!token || token === '.') {
        continue;
      }
      if (token === '..') {
        if (parts.length > 0) {
          parts.pop();
        }
      } else {
        parts.push(token);
      }
    }
  }
  const hasLeadingSlash = segments[0]?.startsWith('/') ?? false;
  return (hasLeadingSlash ? '/' : '') + parts.join('/');
}

function stripAppSchemePrefix(url: string): string {
  if (url.startsWith('~/')) {
    return url.slice(2);
  }
  if (url.startsWith('app:///')) {
    return url.slice(7);
  }
  if (url.startsWith('app://localhost/')) {
    return url.slice(16);
  }
  return url;
}

/**
 * `@nativescript/core`-compatible CSS `@import` / URL file resolver.
 * Resolves `~/`, `app:///`, `app://localhost/`, relative (`./`, `../`), and `tns_modules/` paths.
 */
export function resolveFileNameFromUrl(
  url: string,
  appDirectory: string,
  fileExists: (name: string) => boolean,
  importSource?: string,
): string | null {
  let fileName = typeof url === 'string' ? url.trim() : '';
  if (!fileName) {
    return null;
  }

  fileName = stripAppSchemePrefix(fileName);

  const isAbsolutePath = fileName.startsWith('/');
  const candidate = isAbsolutePath ? fileName : joinPosixPaths(appDirectory, fileName);
  if (fileExists(candidate)) {
    return candidate;
  }

  if (!isAbsolutePath) {
    if (fileName.startsWith('~') && fileName[1] !== '/' && fileName[1] !== '"') {
      fileName = fileName.slice(1);
    }

    if (importSource) {
      const sourceParts = normalizePathSlashes(importSource).split('/');
      sourceParts.pop(); // remove filename
      const relativeCandidate = joinPosixPaths(sourceParts.join('/'), fileName);
      if (fileExists(relativeCandidate)) {
        return relativeCandidate;
      }
    }

    const externalCandidate = joinPosixPaths(appDirectory, 'tns_modules', fileName);
    if (fileExists(externalCandidate)) {
      return externalCandidate;
    }
  }

  return null;
}

/* ============================================================================
 * CSS `@import` / File Loader Registry (zero Node builtins; works headlessly & on Android)
 * ============================================================================ */

export type CssFileLoader = (
  url: string,
  importSource?: string,
) => string | { content: string; resolvedPath?: string } | null | undefined;

let customCssFileLoader: CssFileLoader | null = null;

/** Install a custom CSS file loader for `@import` and `Page.addCssFile()`. */
export function setCssFileLoader(loader: CssFileLoader | null): void {
  customCssFileLoader = loader;
}

export function getCssFileLoader(): CssFileLoader | null {
  return customCssFileLoader;
}

function extractCssModuleString(loaded: unknown): string | null {
  if (typeof loaded === 'string') {
    return loaded;
  }
  if (
    loaded &&
    typeof loaded === 'object' &&
    typeof (loaded as { default?: unknown }).default === 'string'
  ) {
    return (loaded as { default: string }).default;
  }
  return null;
}

/**
 * Load a CSS file referenced by `@import` or `Page.addCssFile()` using:
 * 1. Custom `setCssFileLoader` callback (if installed)
 * 2. Registered modules (`loadRegisteredModule` from `module-name-resolver`)
 * 3. `globalThis.loadModule` (legacy `@nativescript/core/globals` loader)
 */
export function loadCssFile(
  url: string,
  importSource?: string,
): { content: string; resolvedPath: string } | null {
  const raw = typeof url === 'string' ? url.trim() : '';
  if (!raw) {
    return null;
  }

  const stripped = stripAppSchemePrefix(raw);
  const candidates: string[] = [];
  const pushUnique = (p: string): void => {
    if (p && !candidates.includes(p)) {
      candidates.push(p);
    }
  };

  if (importSource) {
    const sourceParts = normalizePathSlashes(importSource).split('/');
    sourceParts.pop();
    const rel = joinPosixPaths(sourceParts.join('/'), stripped);
    pushUnique(rel);
  }
  pushUnique(raw);
  pushUnique(stripped);
  if (stripped.startsWith('./')) {
    pushUnique(stripped.slice(2));
  }

  if (customCssFileLoader) {
    for (const candidate of candidates) {
      const loaded = customCssFileLoader(candidate, importSource);
      if (typeof loaded === 'string') {
        return { content: loaded, resolvedPath: candidate };
      }
      if (loaded && typeof loaded === 'object' && typeof loaded.content === 'string') {
        return { content: loaded.content, resolvedPath: loaded.resolvedPath ?? candidate };
      }
    }
  }

  for (const candidate of candidates) {
    try {
      const loaded = loadRegisteredModule(candidate);
      const text = extractCssModuleString(loaded);
      if (text !== null) {
        return { content: text, resolvedPath: candidate };
      }
    } catch {
      // Try next candidate
    }
  }

  const g = globalThis as {
    loadModule?: (name: string, isExtension?: boolean) => unknown;
    moduleExists?: (name: string) => boolean;
  };
  if (typeof g.loadModule === 'function') {
    for (const candidate of candidates) {
      try {
        if (typeof g.moduleExists === 'function' && !g.moduleExists(candidate)) {
          continue;
        }
        const loaded = g.loadModule(candidate);
        const text = extractCssModuleString(loaded);
        if (text !== null) {
          return { content: text, resolvedPath: candidate };
        }
      } catch {
        // Try next candidate
      }
    }
  }

  return null;
}

/* ============================================================================
 * Global / Application Tagged Additional CSS Registry
 * ============================================================================ */

export interface TaggedLayerDeclaration {
  path: readonly string[];
  tag?: string | number | undefined;
}

interface TaggedAdditionalStylesheet {
  tag?: string | number | undefined;
  rulesets: RuleSet[];
  keyframes: Keyframes[];
  layers: TaggedLayerDeclaration[];
}

const applicationAdditionalStylesheets: TaggedAdditionalStylesheet[] = [];
export const applicationAdditionalRules: RuleSet[] = [];
export const applicationAdditionalKeyframes: Keyframes[] = [];
export const applicationAdditionalLayers: TaggedLayerDeclaration[] = [];
let applicationCssVersion = 0;
let nextAnonymousLayerId = 0;

function rebuildApplicationAdditionalCaches(): void {
  applicationAdditionalRules.length = 0;
  applicationAdditionalKeyframes.length = 0;
  applicationAdditionalLayers.length = 0;
  for (const sheet of applicationAdditionalStylesheets) {
    applicationAdditionalLayers.push(...sheet.layers);
    applicationAdditionalRules.push(...sheet.rulesets);
    applicationAdditionalKeyframes.push(...sheet.keyframes);
  }
}

function splitLayerNameSegments(name: string): string[] {
  return name
    .split('.')
    .map((s) => s.trim())
    .filter(Boolean);
}

function appendLayerPath(
  layerStack: readonly string[] | undefined,
  segs: readonly string[],
  layerDeclarations: (readonly string[])[],
): readonly string[] | undefined {
  if (segs.length === 0) {
    return layerStack;
  }
  const fullPath =
    layerStack && layerStack.length > 0 ? [...layerStack, ...segs] : segs.slice();
  layerDeclarations.push(fullPath);
  return fullPath;
}

function flattenParsedRules(
  nodes: readonly CssRule[],
  rulesets: RuleSet[],
  keyframes: Keyframes[],
  layerDeclarations: (readonly string[])[],
  mediaStack?: string[],
  layerStack?: readonly string[],
  importSource?: string,
  visitedImports?: Set<string>,
  topLevel = true,
): void {
  for (const node of nodes) {
    if (node.type === 'import') {
      if (!topLevel || !node.url) {
        continue;
      }
      const importLayerSegs = node.layer
        ? node.layer
        : node.anonymousLayer
          ? [`\u0000anon:${nextAnonymousLayerId++}`]
          : undefined;
      const nextLayer = importLayerSegs
        ? appendLayerPath(layerStack, importLayerSegs, layerDeclarations)
        : layerStack;
      const visited = visitedImports ?? new Set<string>();
      const loaded = loadCssFile(node.url, importSource);
      if (loaded && !visited.has(loaded.resolvedPath)) {
        visited.add(loaded.resolvedPath);
        const importedAst = parseCss(loaded.content);
        flattenParsedRules(
          importedAst.stylesheet.rules,
          rulesets,
          keyframes,
          layerDeclarations,
          mediaStack,
          nextLayer,
          loaded.resolvedPath,
          visited,
          true,
        );
      }
    } else if (node.type === 'layer-statement') {
      for (const rawName of node.names) {
        appendLayerPath(layerStack, splitLayerNameSegments(rawName), layerDeclarations);
      }
    } else if (node.type === 'layer') {
      const segs = node.name
        ? splitLayerNameSegments(node.name)
        : [`\u0000anon:${nextAnonymousLayerId++}`];
      const nextLayer = appendLayerPath(layerStack, segs, layerDeclarations);
      flattenParsedRules(
        node.rules,
        rulesets,
        keyframes,
        layerDeclarations,
        mediaStack,
        nextLayer,
        importSource,
        visitedImports,
        false,
      );
    } else if (node.type === 'keyframes') {
      keyframes.push({
        name: node.name,
        keyframes: node.keyframes.map((k) => ({
          values: k.values.slice(),
          declarations: k.declarations.map((d) => ({ property: d.property, value: d.value })),
        })),
        mediaQueryString:
          mediaStack && mediaStack.length > 0
            ? mediaStack.length === 1
              ? mediaStack[0]
              : mediaStack.slice()
            : undefined,
      });
    } else if (node.type === 'media') {
      const nextMedia = mediaStack ? [...mediaStack, node.media] : [node.media];
      flattenParsedRules(
        node.rules,
        rulesets,
        keyframes,
        layerDeclarations,
        nextMedia,
        layerStack,
        importSource,
        visitedImports,
        false,
      );
    } else if (node.type === 'rule') {
      const declarations: CssDeclaration[] = [];
      let containerQueries: string[] | undefined;
      for (const d of node.declarations) {
        if (d.property === CONTAINER_QUERY_MARKER) {
          const parsedQueries = d.value
            .split('\u001f')
            .map((q) => q.trim())
            .filter(Boolean);
          if (parsedQueries.length > 0) {
            containerQueries = containerQueries
              ? [...containerQueries, ...parsedQueries]
              : parsedQueries;
          }
          continue;
        }
        declarations.push(
          d.important
            ? { property: d.property, value: d.value, important: true }
            : { property: d.property, value: d.value },
        );
      }
      const ruleset: RuleSet = {
        selectors: node.selectors.slice(),
        declarations,
        mediaQueryString:
          mediaStack && mediaStack.length > 0
            ? mediaStack.length === 1
              ? mediaStack[0]
              : mediaStack.slice()
            : undefined,
        ...(containerQueries && containerQueries.length > 0 ? { containerQueries } : {}),
        layer: layerStack && layerStack.length > 0 ? layerStack.slice() : undefined,
      };
      const anims = CssAnimationParser.keyframeAnimationsFromCSSDeclarations(ruleset.declarations);
      if (anims) {
        ruleset.animations = anims;
      }
      rulesets.push(ruleset);
    }
  }
}

export function parseCssToRulesAndKeyframes(
  cssText: string,
  importSource?: string,
): { rulesets: RuleSet[]; keyframes: Keyframes[]; layerDeclarations: (readonly string[])[] } {
  const rulesets: RuleSet[] = [];
  const keyframes: Keyframes[] = [];
  const layerDeclarations: (readonly string[])[] = [];
  if (!cssText || typeof cssText !== 'string') {
    return { rulesets, keyframes, layerDeclarations };
  }
  const flattenedCss = flattenContainerRules(cssText);
  const ast = parseCss(flattenedCss);
  const visited = importSource ? new Set<string>([importSource]) : new Set<string>();
  flattenParsedRules(
    ast.stylesheet.rules,
    rulesets,
    keyframes,
    layerDeclarations,
    undefined,
    undefined,
    importSource,
    visited,
  );
  return { rulesets, keyframes, layerDeclarations };
}

function serializeCss2JsonAst(input: unknown): string {
  if (typeof input === 'string') {
    return input;
  }
  if (!input || typeof input !== 'object') {
    return '';
  }
  const sheet =
    (input as { stylesheet?: { rules?: unknown[] }; rules?: unknown[] }).stylesheet ??
    (input as { rules?: unknown[] });
  const rules = Array.isArray(sheet?.rules) ? sheet.rules : [];
  if (rules.length === 0) {
    return '';
  }
  const chunks: string[] = [];
  const emitRules = (list: unknown[]): void => {
    for (const raw of list) {
      if (!raw || typeof raw !== 'object') continue;
      const rule = raw as {
        type?: string;
        selectors?: string[];
        declarations?: Array<{ type?: string; property?: string; value?: string }>;
        media?: string;
        rules?: unknown[];
        name?: string;
        keyframes?: Array<{
          values?: string[];
          declarations?: Array<{ property?: string; value?: string }>;
        }>;
      };
      if (
        rule.type === 'rule' &&
        Array.isArray(rule.selectors) &&
        Array.isArray(rule.declarations)
      ) {
        const decls = rule.declarations
          .filter((d) => d && d.property && d.value !== undefined)
          .map((d) => `${d.property}: ${d.value};`)
          .join(' ');
        if (decls) {
          chunks.push(`${rule.selectors.join(', ')} { ${decls} }`);
        }
      } else if (rule.type === 'media' && rule.media && Array.isArray(rule.rules)) {
        const nestedStart = chunks.length;
        emitRules(rule.rules);
        const body = chunks.splice(nestedStart).join('\n');
        if (body) {
          chunks.push(`@media ${rule.media} {\n${body}\n}`);
        }
      } else if (rule.type === 'keyframes' && rule.name && Array.isArray(rule.keyframes)) {
        const stops = rule.keyframes
          .map((kf) => {
            const vals = (kf.values ?? []).join(', ');
            const decls = (kf.declarations ?? [])
              .filter((d) => d && d.property && d.value !== undefined)
              .map((d) => `${d.property}: ${d.value};`)
              .join(' ');
            return `${vals} { ${decls} }`;
          })
          .join(' ');
        if (stops) {
          chunks.push(`@keyframes ${rule.name} { ${stops} }`);
        }
      }
    }
  };
  emitRules(rules);
  return chunks.join('\n');
}

function parseAdditionalStylesheet(
  cssText: string | Record<string, unknown>,
  tag?: string | number,
): TaggedAdditionalStylesheet | null {
  const normalizedCss = serializeCss2JsonAst(cssText);
  if (!normalizedCss) {
    return null;
  }
  const { rulesets, keyframes, layerDeclarations } = parseCssToRulesAndKeyframes(normalizedCss);
  if (layerDeclarations.length === 0 && rulesets.length === 0 && keyframes.length === 0) {
    return null;
  }
  if (tag !== undefined) {
    for (const r of rulesets) {
      r.tag = tag;
    }
    for (const kf of keyframes) {
      kf.tag = tag;
    }
  }
  return {
    tag,
    rulesets,
    keyframes,
    layers: layerDeclarations.map((path) => ({ path, tag })),
  };
}

/**
 * Add global/application CSS rules & `@keyframes` tagged with an optional `tag`
 * so they can be selectively removed later via `removeTaggedAdditionalCSS(tag)`.
 */
export function addTaggedAdditionalCSS(
  cssText: string | Record<string, unknown>,
  tag?: string | number,
): boolean {
  const sheet = parseAdditionalStylesheet(cssText, tag);
  if (!sheet) {
    return false;
  }
  applicationAdditionalStylesheets.push(sheet);
  rebuildApplicationAdditionalCaches();
  applicationCssVersion++;
  return true;
}

/** Replace a tagged stylesheet at its existing cascade position (or append if absent). */
export function replaceTaggedAdditionalCSS(
  cssText: string | Record<string, unknown>,
  tag: string | number,
): boolean {
  if (tag === undefined) {
    return false;
  }
  const nextSheet = parseAdditionalStylesheet(cssText, tag);
  let firstIdx = -1;
  let removed = false;
  for (let i = applicationAdditionalStylesheets.length - 1; i >= 0; i--) {
    if (applicationAdditionalStylesheets[i]!.tag === tag) {
      firstIdx = i;
      applicationAdditionalStylesheets.splice(i, 1);
      removed = true;
    }
  }
  if (nextSheet) {
    if (firstIdx >= 0) {
      applicationAdditionalStylesheets.splice(firstIdx, 0, nextSheet);
    } else {
      applicationAdditionalStylesheets.push(nextSheet);
    }
  } else if (!removed) {
    return false;
  }
  rebuildApplicationAdditionalCaches();
  applicationCssVersion++;
  return true;
}

/** Remove all global/application CSS rules & `@keyframes` previously added with `tag`. */
export function removeTaggedAdditionalCSS(tag: string | number): boolean {
  let removed = false;
  for (let i = applicationAdditionalStylesheets.length - 1; i >= 0; i--) {
    if (applicationAdditionalStylesheets[i]!.tag === tag) {
      applicationAdditionalStylesheets.splice(i, 1);
      removed = true;
    }
  }
  if (removed) {
    rebuildApplicationAdditionalCaches();
    applicationCssVersion++;
  }
  return removed;
}

/** Clear all tagged additional CSS rules & keyframes (primarily useful for test teardown). */
export function clearTaggedAdditionalCSS(): void {
  if (applicationAdditionalStylesheets.length > 0) {
    applicationAdditionalStylesheets.length = 0;
    rebuildApplicationAdditionalCaches();
    applicationCssVersion++;
  }
}

export function getApplicationCssVersion(): number {
  return applicationCssVersion;
}
