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
  deriveBits?(
    algorithm: AlgorithmIdentifier,
    baseKey: CryptoKey,
    length: number,
  ): Promise<ArrayBuffer>;
  deriveKey?(
    algorithm: AlgorithmIdentifier,
    baseKey: CryptoKey,
    derivedKeyType: AlgorithmIdentifier,
    extractable: boolean,
    keyUsages: readonly KeyUsage[],
  ): Promise<CryptoKey>;
}

export interface CryptoBackend {
  getRandomValues<T extends IntegerTypedArray>(array: T): T;
  readonly subtle: SubtleCryptoBackend;
}

export interface SetCryptoBackendOptions {
  /**
   * Retained for backwards compatibility. `setCryptoBackend(backend)` always
   * installs an explicit override with highest precedence above both registered
   * native platform backends and host `globalThis.crypto`.
   */
  readonly overrideHost?: boolean;
}

export type PlatformCryptoBackendFactory = () => CryptoBackend | undefined;

/** Backwards-compatible alias for {@link PlatformCryptoBackendFactory}. */
export type NativeCryptoFallbackFactory = PlatformCryptoBackendFactory;

export type CryptoBackendSource = 'override' | 'platform' | 'host' | 'none';
