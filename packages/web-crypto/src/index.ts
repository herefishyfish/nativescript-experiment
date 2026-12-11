export type BufferSource = ArrayBufferView | ArrayBuffer;

export type IntegerTypedArray =
  | Int8Array
  | Uint8Array
  | Uint8ClampedArray
  | Int16Array
  | Uint16Array
  | Int32Array
  | Uint32Array
  | BigInt64Array
  | BigUint64Array;

export type KeyUsage =
  | 'encrypt'
  | 'decrypt'
  | 'sign'
  | 'verify'
  | 'deriveKey'
  | 'deriveBits'
  | 'wrapKey'
  | 'unwrapKey';

export type KeyFormat = 'raw' | 'pkcs8' | 'spki' | 'jwk';

export type AlgorithmIdentifier = string | { readonly name: string; [key: string]: unknown };

export interface CryptoKey {
  readonly type: 'public' | 'private' | 'secret';
  readonly extractable: boolean;
  readonly algorithm: { readonly name: string };
  readonly usages: readonly KeyUsage[];
}

export interface SubtleCryptoBackend {
  digest(algorithm: AlgorithmIdentifier, data: BufferSource): Promise<ArrayBuffer>;
  importKey(
    format: KeyFormat,
    keyData: BufferSource | Record<string, unknown>,
    algorithm: AlgorithmIdentifier,
    extractable: boolean,
    keyUsages: readonly KeyUsage[],
  ): Promise<CryptoKey>;
  sign(algorithm: AlgorithmIdentifier, key: CryptoKey, data: BufferSource): Promise<ArrayBuffer>;
  verify(
    algorithm: AlgorithmIdentifier,
    key: CryptoKey,
    signature: BufferSource,
    data: BufferSource,
  ): Promise<boolean>;
  encrypt(algorithm: AlgorithmIdentifier, key: CryptoKey, data: BufferSource): Promise<ArrayBuffer>;
  decrypt(algorithm: AlgorithmIdentifier, key: CryptoKey, data: BufferSource): Promise<ArrayBuffer>;
}

export interface CryptoBackend {
  getRandomValues<T extends IntegerTypedArray>(array: T): T;
  readonly subtle: SubtleCryptoBackend;
}

const MAX_RANDOM_BYTES = 65536;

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

function createNamedError(name: string, message: string): Error {
  const err = new Error(message);
  err.name = name;
  return err;
}

function getHostCryptoBackend(): CryptoBackend {
  const hostCrypto = (globalThis as unknown as { crypto?: CryptoBackend }).crypto;
  if (!hostCrypto || typeof hostCrypto.getRandomValues !== 'function' || !hostCrypto.subtle) {
    throw createNamedError(
      'NotSupportedError',
      'No CryptoBackend registered and host WebCrypto API is unavailable.',
    );
  }
  return hostCrypto;
}

let activeBackend: CryptoBackend | undefined;

export function setCryptoBackend(backend: CryptoBackend | undefined): void {
  activeBackend = backend;
}

export function getCryptoBackend(): CryptoBackend | undefined {
  return activeBackend;
}

function resolveBackend(): CryptoBackend {
  return activeBackend ?? getHostCryptoBackend();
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
    const bytes = new Uint8Array(16);
    this.getRandomValues(bytes);
    // RFC 4122 version 4 & variant 10xx
    bytes[6] = (bytes[6]! & 0x0f) | 0x40;
    bytes[8] = (bytes[8]! & 0x3f) | 0x80;

    const hex: string[] = [];
    for (let i = 0; i < 16; i++) {
      hex.push(bytes[i]!.toString(16).padStart(2, '0'));
    }
    return `${hex.slice(0, 4).join('')}-${hex.slice(4, 6).join('')}-${hex.slice(6, 8).join('')}-${hex.slice(8, 10).join('')}-${hex.slice(10, 16).join('')}` as `${string}-${string}-${string}-${string}-${string}`;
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
