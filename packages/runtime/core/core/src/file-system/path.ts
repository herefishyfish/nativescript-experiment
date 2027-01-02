/**
 * Cross-platform POSIX/host path utilities and strict prefix-containment
 * guards (`isSubPath`, `assertSubPath`, `resolveContainedPath`) to block `..`
 * path traversal escapes.
 */

export const path = {
  separator: '/' as const,

  normalize(rawPath: string): string {
    const unified = String(rawPath).replace(/\\/g, '/');
    const isAbsolute = unified.startsWith('/');
    const parts = unified.split('/');
    const stack: string[] = [];

    for (const part of parts) {
      if (part === '' || part === '.') {
        continue;
      }
      if (part === '..') {
        if (stack.length > 0 && stack[stack.length - 1] !== '..') {
          stack.pop();
        } else if (!isAbsolute) {
          stack.push('..');
        }
      } else {
        stack.push(part);
      }
    }

    const joined = stack.join('/');
    if (isAbsolute) {
      return `/${joined}`;
    }
    return joined || '.';
  },

  join(...paths: string[]): string {
    const nonEmpty = paths.filter((segment) => segment !== undefined && segment !== '');
    if (nonEmpty.length === 0) {
      return '.';
    }
    return path.normalize(nonEmpty.join('/'));
  },
} as const;

export function isWindowsDrivePath(p: string): boolean {
  return /^[A-Za-z]:\//.test(p);
}

export function normalizeHostPath(rawPath: string): string {
  const unified = String(rawPath).replace(/\\/g, '/');
  if (isWindowsDrivePath(unified)) {
    const drive = unified.slice(0, 2);
    const rest = path.normalize(unified.slice(2));
    return `${drive}${rest.startsWith('/') ? rest : `/${rest}`}`;
  }
  return path.normalize(unified);
}

export function getParentPath(targetPath: string): string | null {
  const norm = normalizeHostPath(targetPath);
  if (norm === '/' || norm === '.' || /^[A-Za-z]:\/$/.test(norm)) {
    return null;
  }
  const idx = norm.lastIndexOf('/');
  if (idx <= 0) {
    return norm.startsWith('/') ? '/' : null;
  }
  if (idx === 2 && isWindowsDrivePath(norm)) {
    return norm.slice(0, 3);
  }
  return norm.slice(0, idx);
}

export function getBaseName(targetPath: string): string {
  const norm = normalizeHostPath(targetPath);
  if (norm === '/' || /^[A-Za-z]:\/$/.test(norm)) return '';
  const idx = norm.lastIndexOf('/');
  return idx === -1 ? norm : norm.slice(idx + 1);
}

export function getExtension(name: string): string {
  const dot = name.lastIndexOf('.');
  if (dot <= 0 || dot === name.length - 1) {
    return '';
  }
  return name.slice(dot + 1);
}

/**
 * Checks whether `candidatePath` is contained within `parentPath` using
 * normalized path segment boundaries (so `/docs-other` is NOT a subpath of `/docs`).
 */
export function isSubPath(
  parentPath: string,
  candidatePath: string,
  strict = false,
): boolean {
  const normParent = normalizeHostPath(parentPath);
  const normCandidate = normalizeHostPath(candidatePath);

  if (normCandidate === normParent) {
    return !strict;
  }
  if (normParent === '/') {
    return normCandidate.startsWith('/') && normCandidate.length > 1;
  }
  if (normParent.endsWith('/')) {
    return normCandidate.startsWith(normParent) && normCandidate.length > normParent.length;
  }
  return normCandidate.startsWith(`${normParent}/`);
}

export function assertSubPath(
  parentPath: string,
  candidatePath: string,
  contextLabel: string,
  strict = true,
): string {
  const normCandidate = normalizeHostPath(candidatePath);
  if (!isSubPath(parentPath, normCandidate, strict)) {
    throw new Error(
      `Path traversal detected in ${contextLabel}: "${candidatePath}" escapes parent directory "${normalizeHostPath(parentPath)}"`,
    );
  }
  return normCandidate;
}

/**
 * Joins a relative path onto `parentPath` while rejecting null bytes, Windows
 * drive roots, relative `..` escapes (even when `parentPath === '/'`), and
 * verifying final normalized prefix containment via `isSubPath`.
 */
export function resolveContainedPath(
  parentPath: string,
  relativeInput: string,
  contextLabel: string,
  strict = true,
): string {
  const normParent = normalizeHostPath(parentPath);
  if (typeof relativeInput !== 'string') {
    throw new Error(`Invalid path in ${contextLabel}: expected string`);
  }
  if (relativeInput.includes('\0')) {
    throw new Error(`Invalid null byte in ${contextLabel}`);
  }
  const unified = relativeInput.replace(/\\/g, '/');
  if (strict && unified.trim() === '') {
    throw new Error(`Invalid empty path in ${contextLabel}`);
  }
  if (/^[A-Za-z]:/.test(unified)) {
    throw new Error(
      `Path traversal detected in ${contextLabel}: absolute drive path "${relativeInput}" is not allowed`,
    );
  }

  let depth = 0;
  for (const seg of unified.split('/')) {
    if (seg === '' || seg === '.') {
      continue;
    }
    if (seg === '..') {
      depth--;
      if (depth < 0) {
        throw new Error(
          `Path traversal detected in ${contextLabel}: "${relativeInput}" escapes "${normParent}"`,
        );
      }
    } else {
      depth++;
    }
  }

  const joined =
    unified.trim() === ''
      ? normParent
      : normalizeHostPath(`${normParent === '/' ? '' : normParent}/${unified}`);

  return assertSubPath(normParent, joined, contextLabel, strict);
}
