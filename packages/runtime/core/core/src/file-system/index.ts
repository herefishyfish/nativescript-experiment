/**
 * `@ns-experiment/core/file-system` barrel.
 */

export {
  AndroidDirectory,
  type AndroidCreateFileOptions,
  type DefaultFileSystemOptions,
  type FileSystemBackend,
  type FileSystemEntry,
  type MemoryFileSystemOptions,
  type PosixFileSystemOptions,
} from './types.js';

export {
  assertSubPath,
  isSubPath,
  normalizeHostPath,
  path,
  resolveContainedPath,
} from './path.js';

export { createMemoryFileSystemBackend } from './backends/memory.js';
export { createAndroidFileSystemBackend } from './backends/android.js';
export {
  WINRT_SYNC_UNAVAILABLE_ERROR,
  createWindowsFileSystemBackend,
  getWindowsBackendUnavailableReason,
} from './backends/windows.js';
export { createPosixFileSystemBackend } from './backends/posix.js';

export {
  File,
  FileSystemEntity,
  Folder,
  createDefaultFileSystemBackend,
  getFileSystemBackend,
  getPlatformFileSystemBackend,
  knownFolders,
  registerPlatformFileSystemBackend,
  resetFileSystem,
  setFileSystemBackend,
} from './entities.js';
