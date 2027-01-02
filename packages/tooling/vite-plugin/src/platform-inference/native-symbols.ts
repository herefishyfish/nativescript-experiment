import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { TargetPlatform } from '../types.js';
import {
  CPP_SOURCE_EXT_RE,
  LAYOUT_BACKEND_SPI,
  NATIVE_LIB_EXT_RE,
  SWIFT_CAN_IMPORT_PREFIX,
  SWIFT_MODULES_METADATA_KEY,
  WIDGET_PLUGIN_SPI,
  collectFilesMatching,
  compareAscii,
  readSimpleServiceFile,
} from './utils.js';

export interface DiscoveredPlatformSymbols {
  readonly layoutBackends: readonly string[];
  readonly widgetPlugins: readonly string[];
  readonly pluginIds: readonly string[];
  readonly serviceProviders: Readonly<Record<string, readonly string[]>>;
}

export function discoverServiceProvidersInPlatformDir(
  platformDir: string,
): Record<string, readonly string[]> {
  const servicesDir = join(
    platformDir,
    'src',
    'main',
    'resources',
    'META-INF',
    'services',
  );
  const providers: Record<string, readonly string[]> = {};
  if (!existsSync(servicesDir)) return providers;
  try {
    const entries = readdirSync(servicesDir, { withFileTypes: true }).sort(
      (a, b) => compareAscii(a.name, b.name),
    );
    for (const entry of entries) {
      if (!entry.isFile()) continue;
      const lines = [
        ...new Set(
          readFileSync(join(servicesDir, entry.name), 'utf8')
            .split(/\r?\n/)
            .map((line) => line.trim())
            .filter((line) => line.length > 0 && !line.startsWith('#')),
        ),
      ].sort(compareAscii);
      if (lines.length > 0) {
        providers[entry.name] = lines;
      }
    }
  } catch {
    return providers;
  }
  return providers;
}

export function discoverAarFilesInPlatformDir(platformDir: string): string[] {
  const found = new Set<string>();
  for (const dir of [platformDir, join(platformDir, 'libs')]) {
    if (!existsSync(dir)) continue;
    try {
      for (const entry of readdirSync(dir, { withFileTypes: true })) {
        if (entry.isFile() && entry.name.toLowerCase().endsWith('.aar')) {
          found.add(entry.name);
        }
      }
    } catch {
      // Ignore unreadable directory
    }
  }
  return [...found].sort(compareAscii);
}

export function discoverXcframeworksInPlatformDir(platformDir: string): string[] {
  if (!existsSync(platformDir)) return [];
  const found = new Set<string>();
  const scanDirs = [
    platformDir,
    join(platformDir, 'Frameworks'),
    join(platformDir, 'libs'),
  ];
  for (const dir of scanDirs) {
    if (!existsSync(dir)) continue;
    try {
      for (const entry of readdirSync(dir, { withFileTypes: true })) {
        if (
          entry.isDirectory() &&
          entry.name.toLowerCase().endsWith('.xcframework')
        ) {
          found.add(entry.name);
        }
      }
    } catch {
      // Ignore unreadable dir
    }
  }
  return [...found].sort(compareAscii);
}

export function discoverNativeLibrariesForPackage(
  pkgDir: string,
  platformDir: string,
): string[] {
  const found = new Set<string>();
  for (const rel of collectFilesMatching(platformDir, NATIVE_LIB_EXT_RE)) {
    found.add(rel);
  }
  const buildDir = join(pkgDir, 'build');
  if (existsSync(buildDir)) {
    for (const rel of collectFilesMatching(buildDir, NATIVE_LIB_EXT_RE, {
      maxDepth: 2,
    })) {
      found.add(`build/${rel}`);
    }
  }
  return [...found].sort(compareAscii);
}

export function discoverCppSymbolsInPlatformDir(
  platformDir: string,
): DiscoveredPlatformSymbols {
  const layoutBackends = new Set<string>();
  const widgetPlugins = new Set<string>();
  const pluginIds = new Set<string>();

  for (const serviceBase of [
    join(platformDir, 'services'),
    join(platformDir, 'META-INF', 'services'),
  ]) {
    for (const cls of [
      ...readSimpleServiceFile(join(serviceBase, 'NsLayoutBackend')),
      ...readSimpleServiceFile(join(serviceBase, LAYOUT_BACKEND_SPI)),
    ]) {
      layoutBackends.add(cls);
      pluginIds.add(cls);
    }
    for (const cls of [
      ...readSimpleServiceFile(join(serviceBase, 'NsWidgetPlugin')),
      ...readSimpleServiceFile(join(serviceBase, WIDGET_PLUGIN_SPI)),
    ]) {
      widgetPlugins.add(cls);
      pluginIds.add(cls);
    }
  }

  const cppFiles = collectFilesMatching(platformDir, CPP_SOURCE_EXT_RE);
  const widgetMacroRe =
    /\bNS_REGISTER_WIDGET_PLUGIN\s*\(\s*(?:"([^"]+)"\s*,\s*)?([A-Za-z_][A-Za-z0-9_:]*)\s*\)/g;
  const backendMacroRe =
    /\bNS_REGISTER_LAYOUT_BACKEND\s*\(\s*(?:"([^"]+)"\s*,\s*)?([A-Za-z_][A-Za-z0-9_:]*)\s*\)/g;
  const widgetClassRe =
    /\b(?:class|struct)\s+([A-Za-z_][A-Za-z0-9_]*)\s*(?:final\s*)?:\s*(?:public\s+)?(?:[A-Za-z_][A-Za-z0-9_]*::)*(?:NsDesktopWidgetPlugin|NsWidgetPlugin)\b/g;
  const backendClassRe =
    /\b(?:class|struct)\s+([A-Za-z_][A-Za-z0-9_]*)\s*(?:final\s*)?:\s*(?:public\s+)?(?:[A-Za-z_][A-Za-z0-9_]*::)*(?:NsLayoutBackend|NsPlatformViewBackend)\b/g;

  for (const rel of cppFiles) {
    let text: string;
    try {
      text = readFileSync(join(platformDir, rel), 'utf8');
    } catch {
      continue;
    }
    for (const match of text.matchAll(widgetMacroRe)) {
      if (match[1]) pluginIds.add(match[1]);
      if (match[2]) {
        widgetPlugins.add(match[2]);
        pluginIds.add(match[2]);
      }
    }
    for (const match of text.matchAll(backendMacroRe)) {
      if (match[1]) pluginIds.add(match[1]);
      if (match[2]) {
        layoutBackends.add(match[2]);
        pluginIds.add(match[2]);
      }
    }
    for (const match of text.matchAll(widgetClassRe)) {
      if (match[1]) {
        widgetPlugins.add(match[1]);
        pluginIds.add(match[1]);
      }
    }
    for (const match of text.matchAll(backendClassRe)) {
      if (match[1]) {
        layoutBackends.add(match[1]);
        pluginIds.add(match[1]);
      }
    }
  }

  return {
    layoutBackends: [...layoutBackends].sort(compareAscii),
    widgetPlugins: [...widgetPlugins].sort(compareAscii),
    pluginIds: [...pluginIds].sort(compareAscii),
    serviceProviders: {},
  };
}

function discoverSwiftModulesInPlatformDir(platformDir: string): string[] {
  if (!existsSync(platformDir)) return [];
  const modules = new Set<string>();
  const validSwiftModuleRe = /^[A-Za-z_][A-Za-z0-9_]*$/;

  try {
    const entries = readdirSync(platformDir, { withFileTypes: true }).sort(
      (a, b) => compareAscii(a.name, b.name),
    );
    for (const entry of entries) {
      if (!entry.isFile() || !entry.name.toLowerCase().endsWith('.podspec')) {
        continue;
      }
      const podspecPath = join(platformDir, entry.name);
      let matched = false;
      try {
        const text = readFileSync(podspecPath, 'utf8');
        const nameMatch = text.match(
          /\.name\s*=\s*['"]([A-Za-z_][A-Za-z0-9_]*)['"]/,
        );
        if (nameMatch?.[1]) {
          modules.add(nameMatch[1]);
          matched = true;
        }
      } catch {
        // Ignore unreadable podspec
      }
      if (!matched) {
        const stem = entry.name.replace(/\.podspec$/i, '');
        if (validSwiftModuleRe.test(stem)) {
          modules.add(stem);
        }
      }
    }
  } catch {
    // Ignore unreadable platformDir
  }

  const packageSwiftPath = join(platformDir, 'Package.swift');
  if (existsSync(packageSwiftPath)) {
    try {
      const text = readFileSync(packageSwiftPath, 'utf8');
      const targetRe =
        /\.(?:target|library)\s*\([^)]*\bname\s*:\s*"([A-Za-z_][A-Za-z0-9_]*)"/gs;
      let foundTarget = false;
      for (const match of text.matchAll(targetRe)) {
        if (match[1]) {
          modules.add(match[1]);
          foundTarget = true;
        }
      }
      if (!foundTarget) {
        const pkgNameMatch = text.match(
          /\bPackage\s*\([^)]*\bname\s*:\s*"([A-Za-z_][A-Za-z0-9_]*)"/s,
        );
        if (pkgNameMatch?.[1]) {
          modules.add(pkgNameMatch[1]);
        }
      }
    } catch {
      // Ignore unreadable Package.swift
    }
  }

  return [...modules].sort(compareAscii);
}

function extractCanImportGuardsAtLine(text: string): readonly (readonly string[])[] {
  const lines = text.split(/\r?\n/);
  const stack: string[][] = [];
  const activePerLine: string[][] = [];
  const canImportRe = /\bcanImport\s*\(\s*([A-Za-z_][A-Za-z0-9_]*)\s*\)/g;

  const extractGuards = (expr: string): string[] => {
    const out: string[] = [];
    for (const m of expr.matchAll(canImportRe)) {
      if (m[1]) out.push(m[1]);
    }
    return out;
  };

  for (const line of lines) {
    const trimmed = line.trim();
    if (/^#if\b/.test(trimmed)) {
      stack.push(extractGuards(trimmed));
    } else if (/^#elseif\b/.test(trimmed)) {
      if (stack.length > 0) stack.pop();
      stack.push(extractGuards(trimmed));
    } else if (/^#else\b/.test(trimmed)) {
      if (stack.length > 0) stack.pop();
      stack.push([]);
    } else if (/^#endif\b/.test(trimmed)) {
      if (stack.length > 0) stack.pop();
    }
    const flat = [...new Set(stack.flat())].sort(compareAscii);
    activePerLine.push(flat);
  }
  return activePerLine;
}

function offsetToLineIndex(text: string, offset: number): number {
  let line = 0;
  for (let i = 0; i < offset && i < text.length; i++) {
    if (text.charCodeAt(i) === 10) line++;
  }
  return line;
}

export function discoverSwiftSymbolsInPlatformDir(
  platformDir: string,
): DiscoveredPlatformSymbols {
  const layoutBackends = new Set<string>();
  const widgetPlugins = new Set<string>();
  const pluginIds = new Set<string>();
  const symbolGuards = new Map<string, Set<string>>();

  const recordGuard = (symbol: string, guards: readonly string[]): void => {
    if (guards.length === 0) return;
    let set = symbolGuards.get(symbol);
    if (!set) {
      set = new Set<string>();
      symbolGuards.set(symbol, set);
    }
    for (const g of guards) set.add(g);
  };

  for (const serviceBase of [
    join(platformDir, 'services'),
    join(platformDir, 'META-INF', 'services'),
  ]) {
    for (const cls of [
      ...readSimpleServiceFile(join(serviceBase, 'NsLayoutBackend')),
      ...readSimpleServiceFile(join(serviceBase, 'NsIOSLayoutBackend')),
      ...readSimpleServiceFile(join(serviceBase, LAYOUT_BACKEND_SPI)),
    ]) {
      layoutBackends.add(cls);
      pluginIds.add(cls);
    }
    for (const cls of [
      ...readSimpleServiceFile(join(serviceBase, 'NsWidgetPlugin')),
      ...readSimpleServiceFile(join(serviceBase, 'NsIOSWidgetPlugin')),
      ...readSimpleServiceFile(join(serviceBase, WIDGET_PLUGIN_SPI)),
    ]) {
      widgetPlugins.add(cls);
      pluginIds.add(cls);
    }
  }

  const swiftFiles = collectFilesMatching(platformDir, /\.swift$/i).filter(
    (rel) => rel !== 'Package.swift',
  );
  const widgetSwiftRe =
    /\b(?:class|struct)\s+([A-Za-z_][A-Za-z0-9_]*)\s*:[^{]*\bNs(?:IOS)?WidgetPlugin\b/g;
  const backendSwiftRe =
    /\b(?:class|struct)\s+([A-Za-z_][A-Za-z0-9_]*)\s*:[^{]*\bNs(?:IOS)?LayoutBackend\b/g;
  const pluginIdPropRe =
    /\b(?:widgetTypeName|widgetName|pluginId|widgetId)\s*(?::\s*String)?\s*=\s*"([^"]+)"/g;

  for (const rel of swiftFiles) {
    let text: string;
    try {
      text = readFileSync(join(platformDir, rel), 'utf8');
    } catch {
      continue;
    }
    const lineGuards = extractCanImportGuardsAtLine(text);

    for (const match of text.matchAll(widgetSwiftRe)) {
      if (match[1]) {
        widgetPlugins.add(match[1]);
        pluginIds.add(match[1]);
        const lineIdx = offsetToLineIndex(text, match.index ?? 0);
        recordGuard(match[1], lineGuards[lineIdx] ?? []);
      }
    }
    for (const match of text.matchAll(backendSwiftRe)) {
      if (match[1]) {
        layoutBackends.add(match[1]);
        pluginIds.add(match[1]);
        const lineIdx = offsetToLineIndex(text, match.index ?? 0);
        recordGuard(match[1], lineGuards[lineIdx] ?? []);
      }
    }
    for (const match of text.matchAll(pluginIdPropRe)) {
      if (match[1]) pluginIds.add(match[1]);
    }
  }

  const serviceProviders: Record<string, readonly string[]> = {};
  const swiftModules = discoverSwiftModulesInPlatformDir(platformDir);
  if (swiftModules.length > 0) {
    serviceProviders[SWIFT_MODULES_METADATA_KEY] = swiftModules;
  }
  for (const sym of [...symbolGuards.keys()].sort(compareAscii)) {
    const guards = [...symbolGuards.get(sym)!].sort(compareAscii);
    if (guards.length > 0) {
      serviceProviders[`${SWIFT_CAN_IMPORT_PREFIX}${sym}`] = guards;
    }
  }

  return {
    layoutBackends: [...layoutBackends].sort(compareAscii),
    widgetPlugins: [...widgetPlugins].sort(compareAscii),
    pluginIds: [...pluginIds].sort(compareAscii),
    serviceProviders,
  };
}

function discoverAndroidPluginIdsInPlatformDir(
  platformDir: string,
  serviceProviders: Readonly<Record<string, readonly string[]>>,
): string[] {
  const ids = new Set<string>();
  for (const cls of serviceProviders[LAYOUT_BACKEND_SPI] ?? []) {
    ids.add(cls);
    const simple = cls.split('.').pop();
    if (simple) ids.add(simple);
  }
  for (const cls of serviceProviders[WIDGET_PLUGIN_SPI] ?? []) {
    ids.add(cls);
    const simple = cls.split('.').pop();
    if (simple) ids.add(simple);
  }
  const ktJavaFiles = collectFilesMatching(platformDir, /\.(?:kt|java)$/i);
  const typeNameRe =
    /\b(?:widgetTypeName|pluginId|widgetId)\s*(?::\s*String)?\s*=\s*"([^"]+)"/g;
  for (const rel of ktJavaFiles) {
    try {
      const text = readFileSync(join(platformDir, rel), 'utf8');
      for (const match of text.matchAll(typeNameRe)) {
        if (match[1]) ids.add(match[1]);
      }
    } catch {
      // Ignore unreadable source
    }
  }
  return [...ids].sort(compareAscii);
}

export function discoverPlatformNativeSymbols(
  platformDir: string,
  platform: TargetPlatform,
): DiscoveredPlatformSymbols {
  if (platform === 'android') {
    const serviceProviders = discoverServiceProvidersInPlatformDir(platformDir);
    const layoutBackends = serviceProviders[LAYOUT_BACKEND_SPI] ?? [];
    const widgetPlugins = serviceProviders[WIDGET_PLUGIN_SPI] ?? [];
    const pluginIds = discoverAndroidPluginIdsInPlatformDir(
      platformDir,
      serviceProviders,
    );
    return {
      layoutBackends,
      widgetPlugins,
      pluginIds,
      serviceProviders,
    };
  }
  if (platform === 'windows' || platform === 'linux') {
    return discoverCppSymbolsInPlatformDir(platformDir);
  }
  return discoverSwiftSymbolsInPlatformDir(platformDir);
}
