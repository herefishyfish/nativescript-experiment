/**
 * In-memory file-system backend with optional read-through `currentAppDir`.
 *
 * Enforces:
 * - Folder target rejection on `appendBytes` and `writeBytes` (never orphans children)
 * - Ancestor-prefix checks against `deletedHostPaths` so deleted host directory
 *   descendants remain invisible in `exists`, `isFile`, `isFolder`, `readBytes`,
 *   `listEntries`, `getSize`, and `getLastModified`
 * - Consistent missing-file Error on `readBytes`
 */

import { getParentPath, normalizeHostPath, path } from '../path.js';
import { getNodeFs, type NodeFsStatsLike } from '../platform-globals.js';
import type {
  FileSystemBackend,
  FileSystemEntry,
  MemoryFileSystemOptions,
} from '../types.js';

interface MemoryNode {
  kind: 'file' | 'folder';
  data: Uint8Array;
  lastModified: Date;
}

export function createMemoryFileSystemBackend(
  rootPrefixOrOptions: string | MemoryFileSystemOptions = '/app-sandbox',
): FileSystemBackend {
  const opts: MemoryFileSystemOptions =
    typeof rootPrefixOrOptions === 'string'
      ? { rootPrefix: rootPrefixOrOptions }
      : rootPrefixOrOptions;
  const root = path.normalize(opts.rootPrefix ?? '/app-sandbox');
  const documentsPath = path.join(root, 'documents');
  const externalDocumentsPath = path.join(root, 'external-documents');
  const tempPath = path.join(root, 'temp');
  const hostAppRoot = opts.currentAppDir ? normalizeHostPath(opts.currentAppDir) : null;
  const currentAppPath = hostAppRoot ?? path.join(root, 'app');

  const nodes = new Map<string, MemoryNode>();
  const deletedHostPaths = new Set<string>();

  const isUnderHostApp = (norm: string): boolean => {
    if (!hostAppRoot) return false;
    return norm === hostAppRoot || norm.startsWith(`${hostAppRoot}/`);
  };

  const stripTrailingSlash = (p: string): string =>
    p.length > 1 && p.endsWith('/') ? p.replace(/\/+$/, '') || '/' : p;

  const isDeletedHostPath = (norm: string): boolean => {
    const clean = stripTrailingSlash(norm);
    if (deletedHostPaths.has(clean)) {
      return true;
    }
    for (const rawDeleted of deletedHostPaths) {
      const deleted = stripTrailingSlash(rawDeleted);
      if (deleted === '/' || clean === deleted || clean.startsWith(`${deleted}/`)) {
        return true;
      }
    }
    return false;
  };

  const hostStat = (norm: string): NodeFsStatsLike | null => {
    if (!hostAppRoot || !isUnderHostApp(norm) || isDeletedHostPath(norm)) {
      return null;
    }
    const nodeFs = getNodeFs();
    if (!nodeFs) {
      return null;
    }
    try {
      return nodeFs.statSync(norm);
    } catch {
      return null;
    }
  };

  const ensureFolder = (folderPath: string): void => {
    const norm = normalizeHostPath(folderPath);
    if (isUnderHostApp(norm) && hostStat(norm)?.isDirectory()) {
      return;
    }
    const segments = norm.split('/').filter(Boolean);
    let current = norm.startsWith('/') ? '/' : '';
    if (norm.startsWith('/') && !nodes.has('/')) {
      nodes.set('/', { kind: 'folder', data: new Uint8Array(0), lastModified: new Date() });
    }
    for (const seg of segments) {
      current = current === '/' ? `/${seg}` : current ? `${current}/${seg}` : seg;
      const existing = nodes.get(current);
      if (!existing) {
        nodes.set(current, { kind: 'folder', data: new Uint8Array(0), lastModified: new Date() });
      } else if (existing.kind !== 'folder') {
        throw new Error(`Path exists as a file, not a folder: ${current}`);
      }
    }
  };

  ensureFolder(documentsPath);
  ensureFolder(externalDocumentsPath);
  ensureFolder(tempPath);
  if (!hostAppRoot) {
    ensureFolder(currentAppPath);
  }

  const ensureFile = (filePath: string): void => {
    const norm = normalizeHostPath(filePath);
    const existing = nodes.get(norm);
    if (existing) {
      if (existing.kind !== 'file') {
        throw new Error(`Path exists as a folder, not a file: ${norm}`);
      }
      return;
    }
    const stat = hostStat(norm);
    if (stat) {
      if (stat.isDirectory()) {
        throw new Error(`Path exists as a folder, not a file: ${norm}`);
      }
      if (stat.isFile()) {
        return;
      }
    }
    const parent = getParentPath(norm);
    if (parent && !(isUnderHostApp(parent) && hostStat(parent)?.isDirectory())) {
      ensureFolder(parent);
    }
    nodes.set(norm, { kind: 'file', data: new Uint8Array(0), lastModified: new Date() });
  };

  return {
    documentsPath,
    externalDocumentsPath,
    tempPath,
    currentAppPath,

    exists(targetPath: string): boolean {
      const norm = normalizeHostPath(targetPath);
      if (nodes.has(norm)) return true;
      return hostStat(norm) !== null;
    },

    isFolder(targetPath: string): boolean {
      const norm = normalizeHostPath(targetPath);
      const mem = nodes.get(norm);
      if (mem) return mem.kind === 'folder';
      return hostStat(norm)?.isDirectory() ?? false;
    },

    isFile(targetPath: string): boolean {
      const norm = normalizeHostPath(targetPath);
      const mem = nodes.get(norm);
      if (mem) return mem.kind === 'file';
      return hostStat(norm)?.isFile() ?? false;
    },

    ensureFolder,
    ensureFile,

    readBytes(filePath: string): Uint8Array {
      const norm = normalizeHostPath(filePath);
      const node = nodes.get(norm);
      if (node) {
        if (node.kind !== 'file') {
          throw new Error(`File not found: ${norm}`);
        }
        return node.data.slice();
      }
      const nodeFs = getNodeFs();
      if (nodeFs && hostStat(norm)?.isFile()) {
        const buf = nodeFs.readFileSync(norm);
        return new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength).slice();
      }
      throw new Error(`File not found: ${norm}`);
    },

    writeBytes(filePath: string, data: Uint8Array): void {
      const norm = normalizeHostPath(filePath);
      const existing = nodes.get(norm);
      if (existing && existing.kind === 'folder') {
        throw new Error(`Path exists as a folder, not a file: ${norm}`);
      }
      if (!existing && hostStat(norm)?.isDirectory()) {
        throw new Error(`Path exists as a folder, not a file: ${norm}`);
      }
      deletedHostPaths.delete(norm);
      const parent = getParentPath(norm);
      if (parent && !(isUnderHostApp(parent) && hostStat(parent)?.isDirectory())) {
        ensureFolder(parent);
      }
      nodes.set(norm, {
        kind: 'file',
        data: data.slice(),
        lastModified: new Date(),
      });
    },

    appendBytes(filePath: string, data: Uint8Array): void {
      const norm = normalizeHostPath(filePath);
      const existing = nodes.get(norm);
      if (existing && existing.kind === 'folder') {
        throw new Error(`Path exists as a folder, not a file: ${norm}`);
      }
      if (!existing && hostStat(norm)?.isDirectory()) {
        throw new Error(`Path exists as a folder, not a file: ${norm}`);
      }

      let existingData: Uint8Array;
      const nodeFs = getNodeFs();
      if (existing) {
        existingData = existing.data;
      } else if (nodeFs && hostStat(norm)?.isFile()) {
        const buf = nodeFs.readFileSync(norm);
        existingData = new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength);
      } else {
        ensureFile(norm);
        existingData = nodes.get(norm)?.data ?? new Uint8Array(0);
      }
      const merged = new Uint8Array(existingData.length + data.length);
      merged.set(existingData, 0);
      merged.set(data, existingData.length);
      nodes.set(norm, {
        kind: 'file',
        data: merged,
        lastModified: new Date(),
      });
    },

    copyFile(srcPath: string, destPath: string): void {
      const bytes = this.readBytes(srcPath);
      this.writeBytes(destPath, bytes);
    },

    rename(oldPath: string, newPath: string): void {
      const from = normalizeHostPath(oldPath);
      const to = normalizeHostPath(newPath);
      const existing = nodes.get(from);
      if (!existing) {
        throw new Error(`Entity not found: ${from}`);
      }
      if (from === to) return;

      if (existing.kind === 'folder' && to.startsWith(`${from}/`)) {
        throw new Error(`Cannot rename folder into its own subtree: ${from} -> ${to}`);
      }

      const destNode = nodes.get(to);
      const destStat = destNode ? null : hostStat(to);
      if (existing.kind === 'file') {
        if (destNode?.kind === 'folder' || destStat?.isDirectory()) {
          throw new Error(`Cannot overwrite folder with file: ${to}`);
        }
      } else if (destNode?.kind === 'file' || destStat?.isFile()) {
        throw new Error(`Cannot overwrite file with folder: ${to}`);
      }

      const toParent = getParentPath(to);
      if (toParent) {
        ensureFolder(toParent);
      }

      if (existing.kind === 'file') {
        nodes.set(to, { ...existing, lastModified: new Date() });
        nodes.delete(from);
        return;
      }

      const prefix = `${from}/`;
      const toMove: Array<[string, MemoryNode]> = [];
      for (const [k, v] of nodes.entries()) {
        if (k === from || k.startsWith(prefix)) {
          toMove.push([k, v]);
        }
      }
      for (const [k] of toMove) {
        nodes.delete(k);
      }
      for (const [k, v] of toMove) {
        const suffix = k.slice(from.length);
        nodes.set(`${to}${suffix}`, { ...v, lastModified: new Date() });
      }
    },

    remove(targetPath: string): void {
      const norm = normalizeHostPath(targetPath);
      const prefix = norm === '/' ? '/' : `${norm}/`;
      for (const key of Array.from(nodes.keys())) {
        if (key === norm || key.startsWith(prefix)) {
          nodes.delete(key);
        }
      }
      if (isUnderHostApp(norm)) {
        deletedHostPaths.add(norm);
      }
    },

    clearFolder(folderPath: string): void {
      const norm = normalizeHostPath(folderPath);
      const prefix = norm === '/' ? '/' : `${norm}/`;
      for (const key of Array.from(nodes.keys())) {
        if (key.startsWith(prefix)) {
          nodes.delete(key);
        }
      }
      const nodeFs = getNodeFs();
      if (nodeFs && hostStat(norm)?.isDirectory()) {
        for (const entry of nodeFs.readdirSync(norm, { withFileTypes: true })) {
          deletedHostPaths.add(`${prefix}${entry.name}`);
        }
      }
    },

    listEntries(folderPath: string): FileSystemEntry[] {
      const norm = normalizeHostPath(folderPath);
      const prefix = norm === '/' ? '/' : `${norm}/`;
      const byName = new Map<string, FileSystemEntry>();

      const nodeFs = getNodeFs();
      if (nodeFs && hostStat(norm)?.isDirectory()) {
        for (const entry of nodeFs.readdirSync(norm, { withFileTypes: true })) {
          const entryPath = `${prefix}${entry.name}`;
          if (!isDeletedHostPath(entryPath)) {
            byName.set(entry.name, {
              name: entry.name,
              path: entryPath,
              isFolder: entry.isDirectory(),
            });
          }
        }
      }

      for (const [key, node] of nodes.entries()) {
        if (key === norm || !key.startsWith(prefix)) continue;
        const remainder = key.slice(prefix.length);
        if (!remainder.includes('/')) {
          byName.set(remainder, {
            name: remainder,
            path: key,
            isFolder: node.kind === 'folder',
          });
        }
      }
      return Array.from(byName.values());
    },

    getSize(filePath: string): number {
      const norm = normalizeHostPath(filePath);
      const node = nodes.get(norm);
      if (node) {
        return node.kind === 'file' ? node.data.byteLength : 0;
      }
      const stat = hostStat(norm);
      return stat?.isFile() ? stat.size : 0;
    },

    getLastModified(targetPath: string): Date {
      const norm = normalizeHostPath(targetPath);
      const node = nodes.get(norm);
      if (node) return node.lastModified;
      return hostStat(norm)?.mtime ?? new Date(0);
    },
  };
}
