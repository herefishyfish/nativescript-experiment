/**
 * WebCrypto core implementation with platform-first backend resolution and
 * pure-JS zero-crossing fast paths.
 *
 * Backend resolution order (highest to lowest precedence):
 * 1. Explicit override (`setCryptoBackend`) — for tests and custom user backends.
 * 2. Registered native platform backend (`registerPlatformCryptoBackend`, alias
 *    `registerNativeCryptoFallback`) — whenever a native platform backend
 *    (Android NDK, iOS CryptoKit, Windows BCrypt CNG, Linux OpenSSL) is
 *    registered and available, prefer it over JS/host globals.
 * 3. JS/host runtime fallback (`globalThis.crypto`) — used when no native
 *    platform backend is registered or available (Web browser, Node/Vitest,
 *    headless).
 *
 * Pure-JS zero-crossing fast paths:
 * - `randomUUID()` formats RFC 4122 v4 UUIDs in pure JS over a batched
 *   256-byte `Uint8Array` entropy pool refilled from `getRandomValues(...)`
 *   (1 CSPRNG call per 16 UUIDs instead of 16 FFI crossings).
 * - The UUID pool is immediately zeroed and invalidated whenever
 *   `setCryptoBackend` or `registerPlatformCryptoBackend` changes, or if the
 *   resolved backend reference changes, preventing any stale state across
 *   backend swaps.
 * - Usage validation and key metadata checks run in pure JS before crossing FFI.
 */
import { resolveAutoAndroidCryptoBackend } from './android-auto.js';
import { createNamedError } from './native-adapter.js';
import type {
  AlgorithmIdentifier,
  BufferSource,
  CryptoBackend,
  CryptoBackendSource,
  CryptoKey,
  IntegerTypedArray,
  KeyFormat,
  KeyUsage,
  NativeCryptoFallbackFactory,
  PlatformCryptoBackendFactory,
  SetCryptoBackendOptions,
  SubtleCryptoBackend,
} from './types.js';

export type {
  AlgorithmIdentifier,
  BufferSource,
  CryptoBackend,
  CryptoBackendSource,
  CryptoKey,
  IntegerTypedArray,
  KeyFormat,
  KeyUsage,
  NativeCryptoFallbackFactory,
  PlatformCryptoBackendFactory,
  SetCryptoBackendOptions,
  SubtleCryptoBackend,
} from './types.js';

export {
  constantTimeEqual,
  createNamedError,
  createNativeCryptoBackend,
  normalizeAlgorithmName,
  normalizeHashAlgorithm,
  toArrayBuffer,
  toUint8Array,
  type NativeAesGcmParams,
  type NativeCryptoAdapter,
  type NativeHashAlgorithm,
  type NativeHkdfParams,
  type NativePbkdf2Params,
} from './native-adapter.js';

const MAX_RANDOM_BYTES = 65536;
const UUID_BYTE_LENGTH = 16;
const UUID_POOL_SIZE = 256;
const HEX_BYTE_TABLE: readonly string[] = Array.from({ length: 256 }, (_, i) =>
  i.toString(16).padStart(2, '0'),
);

const uuidPool = new Uint8Array(UUID_POOL_SIZE);
let uuidPoolOffset = UUID_POOL_SIZE;
let uuidPoolBackend: CryptoBackend | undefined;

function invalidateUuidPool(): void {
  uuidPool.fill(0);
  uuidPoolOffset = UUID_POOL_SIZE;
  uuidPoolBackend = undefined;
}

function isIntegerTypedArray(value: unknown): value is IntegerTypedArray {
  return (
    value instanceof Int8Array ||
    value instanceof Uint8Array ||
    value instanceof Uint8ClampedArray ||
    value instanceof Int16Array ||
    value instanceof Uint16Array ||
    value instanceof Int32Array ||
    value instanceof Uint32Array ||
    value instanceof BigInt64Array ||
    value instanceof BigUint64Array
  );
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function isSubtleCryptoBackend(value: unknown): value is SubtleCryptoBackend {
  if (!isRecord(value)) {
    return false;
  }
  return (
    typeof value['digest'] === 'function' &&
    typeof value['importKey'] === 'function' &&
    typeof value['sign'] === 'function' &&
    typeof value['verify'] === 'function' &&
    typeof value['encrypt'] === 'function' &&
    typeof value['decrypt'] === 'function'
  );
}

function isCryptoBackend(value: unknown): value is CryptoBackend {
  if (!isRecord(value)) {
    return false;
  }
  return (
    typeof value['getRandomValues'] === 'function' &&
    isSubtleCryptoBackend(value['subtle'])
  );
}

interface GlobalCryptoHost {
  readonly crypto?: unknown;
}

function detectHostCryptoBackend(): CryptoBackend | undefined {
  const hostGlobal: GlobalCryptoHost = globalThis;
  const candidate = hostGlobal.crypto;
  if (candidate instanceof Crypto) {
    return undefined;
  }
  return isCryptoBackend(candidate) ? candidate : undefined;
}

let activeBackend: CryptoBackend | undefined;
let platformBackendFactory: PlatformCryptoBackendFactory | undefined;
let cachedPlatformBackend: CryptoBackend | undefined;
let platformResolved = false;

export function setCryptoBackend(
  backend: CryptoBackend | undefined,
  _options?: SetCryptoBackendOptions,
): void {
  activeBackend = backend;
  invalidateUuidPool();
}

export function getCryptoBackend(): CryptoBackend | undefined {
  return activeBackend;
}

export function registerPlatformCryptoBackend(
  factory: PlatformCryptoBackendFactory | undefined,
): void {
  platformBackendFactory = factory;
  cachedPlatformBackend = undefined;
  platformResolved = false;
  invalidateUuidPool();
}

export function getPlatformCryptoBackend(): PlatformCryptoBackendFactory | undefined {
  return platformBackendFactory;
}

/** Backwards-compatible alias for {@link registerPlatformCryptoBackend}. */
export function registerNativeCryptoFallback(
  factory: NativeCryptoFallbackFactory | undefined,
): void {
  registerPlatformCryptoBackend(factory);
}

/** Backwards-compatible alias for {@link getPlatformCryptoBackend}. */
export function getNativeCryptoFallback(): NativeCryptoFallbackFactory | undefined {
  return getPlatformCryptoBackend();
}

export function hasHostWebCrypto(): boolean {
  return detectHostCryptoBackend() !== undefined;
}

function resolvePlatformBackend(): CryptoBackend | undefined {
  if (!platformResolved && platformBackendFactory !== undefined) {
    cachedPlatformBackend = platformBackendFactory();
    platformResolved = true;
  }
  return cachedPlatformBackend;
}

export function getActiveCryptoBackendSource(): CryptoBackendSource {
  if (activeBackend !== undefined) {
    return 'override';
  }
  if (resolvePlatformBackend() !== undefined || resolveAutoAndroidCryptoBackend() !== undefined) {
    return 'platform';
  }
  if (detectHostCryptoBackend() !== undefined) {
    return 'host';
  }
  return 'none';
}

function resolveBackend(): CryptoBackend {
  if (activeBackend !== undefined) {
    return activeBackend;
  }
  const platformBackend = resolvePlatformBackend() ?? resolveAutoAndroidCryptoBackend();
  if (platformBackend !== undefined) {
    return platformBackend;
  }
  const hostCrypto = detectHostCryptoBackend();
  if (hostCrypto !== undefined) {
    return hostCrypto;
  }
  throw createNamedError(
    'NotSupportedError',
    'No CryptoBackend override, platform crypto backend, or host WebCrypto API is available.',
  );
}

export class SubtleCrypto implements SubtleCryptoBackend {
  async digest(algorithm: AlgorithmIdentifier, data: BufferSource): Promise<ArrayBuffer> {
    return resolveBackend().subtle.digest(algorithm, data);
  }

  async importKey(
    format: KeyFormat,
    keyData: BufferSource | Record<string, unknown>,
    algorithm: AlgorithmIdentifier,
    extractable: boolean,
    keyUsages: readonly KeyUsage[],
  ): Promise<CryptoKey> {
    return resolveBackend().subtle.importKey(format, keyData, algorithm, extractable, keyUsages);
  }

  async sign(
    algorithm: AlgorithmIdentifier,
    key: CryptoKey,
    data: BufferSource,
  ): Promise<ArrayBuffer> {
    if (!key.usages.includes('sign')) {
      throw createNamedError('InvalidAccessError', 'Key does not support the "sign" usage.');
    }
    return resolveBackend().subtle.sign(algorithm, key, data);
  }

  async verify(
    algorithm: AlgorithmIdentifier,
    key: CryptoKey,
    signature: BufferSource,
    data: BufferSource,
  ): Promise<boolean> {
    if (!key.usages.includes('verify')) {
      throw createNamedError('InvalidAccessError', 'Key does not support the "verify" usage.');
    }
    return resolveBackend().subtle.verify(algorithm, key, signature, data);
  }

  async encrypt(
    algorithm: AlgorithmIdentifier,
    key: CryptoKey,
    data: BufferSource,
  ): Promise<ArrayBuffer> {
    if (!key.usages.includes('encrypt')) {
      throw createNamedError('InvalidAccessError', 'Key does not support the "encrypt" usage.');
    }
    return resolveBackend().subtle.encrypt(algorithm, key, data);
  }

  async decrypt(
    algorithm: AlgorithmIdentifier,
    key: CryptoKey,
    data: BufferSource,
  ): Promise<ArrayBuffer> {
    if (!key.usages.includes('decrypt')) {
      throw createNamedError('InvalidAccessError', 'Key does not support the "decrypt" usage.');
    }
    return resolveBackend().subtle.decrypt(algorithm, key, data);
  }

  async deriveBits(
    algorithm: AlgorithmIdentifier,
    baseKey: CryptoKey,
    length: number,
  ): Promise<ArrayBuffer> {
    if (!baseKey.usages.includes('deriveBits')) {
      throw createNamedError('InvalidAccessError', 'Key does not support the "deriveBits" usage.');
    }
    const backend = resolveBackend().subtle;
    if (typeof backend.deriveBits !== 'function') {
      throw createNamedError(
        'NotSupportedError',
        'Active CryptoBackend does not support subtle.deriveBits.',
      );
    }
    return backend.deriveBits(algorithm, baseKey, length);
  }

  async deriveKey(
    algorithm: AlgorithmIdentifier,
    baseKey: CryptoKey,
    derivedKeyType: AlgorithmIdentifier,
    extractable: boolean,
    keyUsages: readonly KeyUsage[],
  ): Promise<CryptoKey> {
    if (!baseKey.usages.includes('deriveKey')) {
      throw createNamedError('InvalidAccessError', 'Key does not support the "deriveKey" usage.');
    }
    const backend = resolveBackend().subtle;
    if (typeof backend.deriveKey !== 'function') {
      throw createNamedError(
        'NotSupportedError',
        'Active CryptoBackend does not support subtle.deriveKey.',
      );
    }
    return backend.deriveKey(algorithm, baseKey, derivedKeyType, extractable, keyUsages);
  }
}

export class Crypto {
  readonly subtle: SubtleCrypto = new SubtleCrypto();

  getRandomValues<T extends IntegerTypedArray>(array: T): T {
    if (!isIntegerTypedArray(array)) {
      throw createNamedError(
        'TypeMismatchError',
        "Failed to execute 'getRandomValues' on 'Crypto': The provided ArrayBufferView value must be an integer typed array.",
      );
    }
    if (array.byteLength > MAX_RANDOM_BYTES) {
      throw createNamedError(
        'QuotaExceededError',
        `Failed to execute 'getRandomValues' on 'Crypto': The ArrayBufferView's byte length (${array.byteLength}) exceeds the number of bytes of entropy available via this API (${MAX_RANDOM_BYTES}).`,
      );
    }
    return resolveBackend().getRandomValues(array);
  }

  randomUUID(): `${string}-${string}-${string}-${string}-${string}` {
    const backend = resolveBackend();
    if (uuidPoolBackend !== backend || uuidPoolOffset + UUID_BYTE_LENGTH > UUID_POOL_SIZE) {
      invalidateUuidPool();
      this.getRandomValues(uuidPool);
      uuidPoolBackend = backend;
      uuidPoolOffset = 0;
    }

    const o = uuidPoolOffset;
    uuidPoolOffset += UUID_BYTE_LENGTH;

    // RFC 4122 version 4 (0100xxxx) & variant 1 (10xxxxxx)
    const b6 = (uuidPool[o + 6]! & 0x0f) | 0x40;
    const b8 = (uuidPool[o + 8]! & 0x3f) | 0x80;

    return `${HEX_BYTE_TABLE[uuidPool[o]!]!}${HEX_BYTE_TABLE[uuidPool[o + 1]!]!}${HEX_BYTE_TABLE[uuidPool[o + 2]!]!}${HEX_BYTE_TABLE[uuidPool[o + 3]!]!}-${HEX_BYTE_TABLE[uuidPool[o + 4]!]!}${HEX_BYTE_TABLE[uuidPool[o + 5]!]!}-${HEX_BYTE_TABLE[b6]!}${HEX_BYTE_TABLE[uuidPool[o + 7]!]!}-${HEX_BYTE_TABLE[b8]!}${HEX_BYTE_TABLE[uuidPool[o + 9]!]!}-${HEX_BYTE_TABLE[uuidPool[o + 10]!]!}${HEX_BYTE_TABLE[uuidPool[o + 11]!]!}${HEX_BYTE_TABLE[uuidPool[o + 12]!]!}${HEX_BYTE_TABLE[uuidPool[o + 13]!]!}${HEX_BYTE_TABLE[uuidPool[o + 14]!]!}${HEX_BYTE_TABLE[uuidPool[o + 15]!]!}`;
  }
}

export const crypto = new Crypto();
export const subtle = crypto.subtle;

export function getRandomValues<T extends IntegerTypedArray>(array: T): T {
  return crypto.getRandomValues(array);
}

export function randomUUID(): `${string}-${string}-${string}-${string}-${string}` {
  return crypto.randomUUID();
}
