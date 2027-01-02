import type {
  AlgorithmIdentifier,
  BufferSource,
  CryptoBackend,
  CryptoKey,
  IntegerTypedArray,
  KeyFormat,
  KeyUsage,
} from './types.js';

export type NativeHashAlgorithm = 'SHA-256' | 'SHA-384' | 'SHA-512';

export interface NativeAesGcmParams {
  readonly key: Uint8Array;
  readonly iv: Uint8Array;
  readonly aad?: Uint8Array;
  readonly tagLengthBytes: number;
}

export interface NativePbkdf2Params {
  readonly hash: NativeHashAlgorithm;
  readonly password: Uint8Array;
  readonly salt: Uint8Array;
  readonly iterations: number;
  readonly lengthBytes: number;
}

export interface NativeHkdfParams {
  readonly hash: NativeHashAlgorithm;
  readonly ikm: Uint8Array;
  readonly salt: Uint8Array;
  readonly info: Uint8Array;
  readonly lengthBytes: number;
}

export interface NativeCryptoAdapter {
  readonly platform: string;
  randomBytes(length: number): Uint8Array;
  digest(algorithm: NativeHashAlgorithm, data: Uint8Array): Uint8Array | Promise<Uint8Array>;
  hmac(
    algorithm: NativeHashAlgorithm,
    key: Uint8Array,
    data: Uint8Array,
  ): Uint8Array | Promise<Uint8Array>;
  hmacVerify?(
    algorithm: NativeHashAlgorithm,
    key: Uint8Array,
    signature: Uint8Array,
    data: Uint8Array,
  ): boolean | Promise<boolean>;
  aesGcmEncrypt(
    params: NativeAesGcmParams,
    plaintext: Uint8Array,
  ): Uint8Array | Promise<Uint8Array>;
  aesGcmDecrypt(
    params: NativeAesGcmParams,
    ciphertextWithTag: Uint8Array,
  ): Uint8Array | Promise<Uint8Array>;
  pbkdf2?(params: NativePbkdf2Params): Uint8Array | Promise<Uint8Array>;
  hkdf?(params: NativeHkdfParams): Uint8Array | Promise<Uint8Array>;
}

interface InternalKeyMaterial {
  readonly raw: Uint8Array;
  readonly hash?: NativeHashAlgorithm;
}

export function createNamedError(name: string, message: string): Error {
  const err = new Error(message);
  err.name = name;
  return err;
}

export function toUint8Array(data: BufferSource): Uint8Array {
  if (data instanceof Uint8Array) {
    return new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
  }
  if (ArrayBuffer.isView(data)) {
    return new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
  }
  return new Uint8Array(data);
}

export function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  const copy = new ArrayBuffer(bytes.byteLength);
  new Uint8Array(copy).set(bytes);
  return copy;
}

export function constantTimeEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.byteLength !== b.byteLength) {
    return false;
  }
  let diff = 0;
  for (let i = 0; i < a.byteLength; i++) {
    diff |= (a[i] ?? 0) ^ (b[i] ?? 0);
  }
  return diff === 0;
}

export function normalizeAlgorithmName(algorithm: AlgorithmIdentifier): string {
  const raw = typeof algorithm === 'string' ? algorithm : algorithm.name;
  return raw.trim().toUpperCase();
}

export function normalizeHashAlgorithm(algorithm: AlgorithmIdentifier): NativeHashAlgorithm {
  const name = normalizeAlgorithmName(algorithm);
  if (name === 'SHA-256' || name === 'SHA256') {
    return 'SHA-256';
  }
  if (name === 'SHA-384' || name === 'SHA384') {
    return 'SHA-384';
  }
  if (name === 'SHA-512' || name === 'SHA512') {
    return 'SHA-512';
  }
  throw createNamedError('NotSupportedError', `Unsupported hash algorithm: ${name}`);
}

function isAlgorithmIdentifier(value: unknown): value is AlgorithmIdentifier {
  if (typeof value === 'string') {
    return true;
  }
  return typeof value === 'object' && value !== null && typeof (value as { name?: unknown }).name === 'string';
}

function isBufferSource(value: unknown): value is BufferSource {
  return value instanceof ArrayBuffer || ArrayBuffer.isView(value);
}

function readHashFromAlgorithm(algorithm: AlgorithmIdentifier): NativeHashAlgorithm {
  if (typeof algorithm === 'string') {
    throw createNamedError('TypeError', `Algorithm "${algorithm}" requires a hash parameter.`);
  }
  const hashVal = algorithm['hash'];
  if (!isAlgorithmIdentifier(hashVal)) {
    throw createNamedError('TypeError', `Algorithm "${algorithm.name}" requires a valid hash.`);
  }
  return normalizeHashAlgorithm(hashVal);
}

function parseAesGcmParams(
  algorithm: AlgorithmIdentifier,
  keyBytes: Uint8Array,
): NativeAesGcmParams {
  if (typeof algorithm === 'string') {
    throw createNamedError('TypeError', 'AES-GCM requires an algorithm object with iv.');
  }
  const ivVal = algorithm['iv'];
  if (!isBufferSource(ivVal)) {
    throw createNamedError('TypeError', 'AES-GCM requires a BufferSource iv.');
  }
  const iv = toUint8Array(ivVal);
  if (iv.byteLength === 0) {
    throw createNamedError('OperationError', 'AES-GCM iv must not be empty.');
  }
  const aadVal = algorithm['additionalData'];
  const aad = aadVal !== undefined && isBufferSource(aadVal) ? toUint8Array(aadVal) : undefined;
  const tagLengthVal = algorithm['tagLength'];
  const tagBits = typeof tagLengthVal === 'number' ? tagLengthVal : 128;
  const validTagBits = [32, 64, 96, 104, 112, 120, 128];
  if (!validTagBits.includes(tagBits)) {
    throw createNamedError('OperationError', `Unsupported AES-GCM tagLength: ${tagBits}`);
  }
  const params: NativeAesGcmParams = {
    key: keyBytes,
    iv,
    tagLengthBytes: tagBits / 8,
    ...(aad !== undefined ? { aad } : {}),
  };
  return params;
}

export function createNativeCryptoBackend(adapter: NativeCryptoAdapter): CryptoBackend {
  const keyStore = new WeakMap<CryptoKey, InternalKeyMaterial>();

  function requireKeyMaterial(key: CryptoKey): InternalKeyMaterial {
    const mat = keyStore.get(key);
    if (!mat) {
      throw createNamedError(
        'InvalidAccessError',
        `CryptoKey does not belong to native backend (${adapter.platform}).`,
      );
    }
    return mat;
  }

  return {
    getRandomValues<T extends IntegerTypedArray>(array: T): T {
      const random = adapter.randomBytes(array.byteLength);
      if (random.byteLength !== array.byteLength) {
        throw createNamedError(
          'OperationError',
          `Native CSPRNG (${adapter.platform}) returned ${random.byteLength} bytes, expected ${array.byteLength}.`,
        );
      }
      new Uint8Array(array.buffer, array.byteOffset, array.byteLength).set(random);
      return array;
    },
    subtle: {
      async digest(algorithm: AlgorithmIdentifier, data: BufferSource): Promise<ArrayBuffer> {
        const hash = normalizeHashAlgorithm(algorithm);
        const out = await adapter.digest(hash, toUint8Array(data));
        return toArrayBuffer(out);
      },

      async importKey(
        format: KeyFormat,
        keyData: BufferSource | Record<string, unknown>,
        algorithm: AlgorithmIdentifier,
        extractable: boolean,
        keyUsages: readonly KeyUsage[],
      ): Promise<CryptoKey> {
        if (format !== 'raw') {
          throw createNamedError(
            'NotSupportedError',
            `Native backend (${adapter.platform}) currently supports only "raw" key import (got "${format}").`,
          );
        }
        if (!isBufferSource(keyData)) {
          throw createNamedError('DataError', 'Raw key import requires a BufferSource.');
        }
        const raw = new Uint8Array(toUint8Array(keyData));
        const algName = normalizeAlgorithmName(algorithm);

        if (algName === 'HMAC') {
          const hash = readHashFromAlgorithm(algorithm);
          const key: CryptoKey = {
            type: 'secret',
            extractable,
            algorithm: { name: 'HMAC' },
            usages: [...keyUsages],
          };
          keyStore.set(key, { raw, hash });
          return key;
        }

        if (algName === 'AES-GCM') {
          if (raw.byteLength !== 16 && raw.byteLength !== 24 && raw.byteLength !== 32) {
            throw createNamedError(
              'DataError',
              `AES-GCM key length must be 128, 192, or 256 bits (got ${raw.byteLength * 8}).`,
            );
          }
          const key: CryptoKey = {
            type: 'secret',
            extractable,
            algorithm: { name: 'AES-GCM' },
            usages: [...keyUsages],
          };
          keyStore.set(key, { raw });
          return key;
        }

        if (algName === 'PBKDF2' || algName === 'HKDF') {
          const key: CryptoKey = {
            type: 'secret',
            extractable: false,
            algorithm: { name: algName },
            usages: [...keyUsages],
          };
          keyStore.set(key, { raw });
          return key;
        }

        throw createNamedError('NotSupportedError', `Unsupported importKey algorithm: ${algName}`);
      },

      async sign(
        algorithm: AlgorithmIdentifier,
        key: CryptoKey,
        data: BufferSource,
      ): Promise<ArrayBuffer> {
        const algName = normalizeAlgorithmName(algorithm);
        if (algName !== 'HMAC' || key.algorithm.name !== 'HMAC') {
          throw createNamedError('NotSupportedError', `Unsupported sign algorithm: ${algName}`);
        }
        const mat = requireKeyMaterial(key);
        if (!mat.hash) {
          throw createNamedError('InvalidAccessError', 'HMAC key is missing hash metadata.');
        }
        const sig = await adapter.hmac(mat.hash, mat.raw, toUint8Array(data));
        return toArrayBuffer(sig);
      },

      async verify(
        algorithm: AlgorithmIdentifier,
        key: CryptoKey,
        signature: BufferSource,
        data: BufferSource,
      ): Promise<boolean> {
        const algName = normalizeAlgorithmName(algorithm);
        if (algName !== 'HMAC' || key.algorithm.name !== 'HMAC') {
          throw createNamedError('NotSupportedError', `Unsupported verify algorithm: ${algName}`);
        }
        const mat = requireKeyMaterial(key);
        if (!mat.hash) {
          throw createNamedError('InvalidAccessError', 'HMAC key is missing hash metadata.');
        }
        const sigBytes = toUint8Array(signature);
        const dataBytes = toUint8Array(data);
        if (adapter.hmacVerify) {
          return await adapter.hmacVerify(mat.hash, mat.raw, sigBytes, dataBytes);
        }
        const expected = await adapter.hmac(mat.hash, mat.raw, dataBytes);
        return constantTimeEqual(expected, sigBytes);
      },

      async encrypt(
        algorithm: AlgorithmIdentifier,
        key: CryptoKey,
        data: BufferSource,
      ): Promise<ArrayBuffer> {
        const algName = normalizeAlgorithmName(algorithm);
        if (algName !== 'AES-GCM' || key.algorithm.name !== 'AES-GCM') {
          throw createNamedError('NotSupportedError', `Unsupported encrypt algorithm: ${algName}`);
        }
        const mat = requireKeyMaterial(key);
        const params = parseAesGcmParams(algorithm, mat.raw);
        const out = await adapter.aesGcmEncrypt(params, toUint8Array(data));
        return toArrayBuffer(out);
      },

      async decrypt(
        algorithm: AlgorithmIdentifier,
        key: CryptoKey,
        data: BufferSource,
      ): Promise<ArrayBuffer> {
        const algName = normalizeAlgorithmName(algorithm);
        if (algName !== 'AES-GCM' || key.algorithm.name !== 'AES-GCM') {
          throw createNamedError('NotSupportedError', `Unsupported decrypt algorithm: ${algName}`);
        }
        const mat = requireKeyMaterial(key);
        const params = parseAesGcmParams(algorithm, mat.raw);
        const out = await adapter.aesGcmDecrypt(params, toUint8Array(data));
        return toArrayBuffer(out);
      },

      async deriveBits(
        algorithm: AlgorithmIdentifier,
        baseKey: CryptoKey,
        length: number,
      ): Promise<ArrayBuffer> {
        if (length < 0 || length % 8 !== 0) {
          throw createNamedError(
            'OperationError',
            `deriveBits length must be a non-negative multiple of 8 (got ${length}).`,
          );
        }
        const algName = normalizeAlgorithmName(algorithm);
        const mat = requireKeyMaterial(baseKey);
        const lengthBytes = length / 8;

        if (algName === 'PBKDF2') {
          if (!adapter.pbkdf2) {
            throw createNamedError('NotSupportedError', `PBKDF2 not supported on ${adapter.platform}.`);
          }
          if (typeof algorithm === 'string') {
            throw createNamedError('TypeError', 'PBKDF2 requires an algorithm object.');
          }
          const saltVal = algorithm['salt'];
          const iterationsVal = algorithm['iterations'];
          if (!isBufferSource(saltVal) || typeof iterationsVal !== 'number' || iterationsVal < 1) {
            throw createNamedError('OperationError', 'Invalid PBKDF2 salt or iterations.');
          }
          const hash = readHashFromAlgorithm(algorithm);
          const derived = await adapter.pbkdf2({
            hash,
            password: mat.raw,
            salt: toUint8Array(saltVal),
            iterations: iterationsVal,
            lengthBytes,
          });
          return toArrayBuffer(derived);
        }

        if (algName === 'HKDF') {
          if (!adapter.hkdf) {
            throw createNamedError('NotSupportedError', `HKDF not supported on ${adapter.platform}.`);
          }
          if (typeof algorithm === 'string') {
            throw createNamedError('TypeError', 'HKDF requires an algorithm object.');
          }
          const saltVal = algorithm['salt'];
          const infoVal = algorithm['info'];
          if (!isBufferSource(saltVal) || !isBufferSource(infoVal)) {
            throw createNamedError('OperationError', 'HKDF requires BufferSource salt and info.');
          }
          const hash = readHashFromAlgorithm(algorithm);
          const derived = await adapter.hkdf({
            hash,
            ikm: mat.raw,
            salt: toUint8Array(saltVal),
            info: toUint8Array(infoVal),
            lengthBytes,
          });
          return toArrayBuffer(derived);
        }

        throw createNamedError('NotSupportedError', `Unsupported deriveBits algorithm: ${algName}`);
      },

      async deriveKey(
        algorithm: AlgorithmIdentifier,
        baseKey: CryptoKey,
        derivedKeyType: AlgorithmIdentifier,
        extractable: boolean,
        keyUsages: readonly KeyUsage[],
      ): Promise<CryptoKey> {
        const derivedName = normalizeAlgorithmName(derivedKeyType);
        const lengthBits =
          typeof derivedKeyType !== 'string' && typeof derivedKeyType['length'] === 'number'
            ? derivedKeyType['length']
            : derivedName === 'AES-GCM'
              ? 256
              : 256;
        const bits = await this.deriveBits!(algorithm, baseKey, lengthBits);
        return await this.importKey('raw', bits, derivedKeyType, extractable, keyUsages);
      },
    },
  };
}
