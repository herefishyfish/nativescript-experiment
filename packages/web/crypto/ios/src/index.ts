import {
  createNamedError,
  createNativeCryptoBackend,
  registerPlatformCryptoBackend,
  setCryptoBackend,
  type CryptoBackend,
  type NativeCryptoAdapter,
  type NativeHashAlgorithm,
  type SetCryptoBackendOptions,
} from '@ns-experiment/web-crypto';

export interface IosCryptoBindings {
  randomBytes(length: number): Uint8Array;
  digest(algorithm: NativeHashAlgorithm, data: Uint8Array): Uint8Array;
  hmac(algorithm: NativeHashAlgorithm, key: Uint8Array, data: Uint8Array): Uint8Array;
  hmacVerify(
    algorithm: NativeHashAlgorithm,
    key: Uint8Array,
    signature: Uint8Array,
    data: Uint8Array,
  ): boolean;
  aesGcmEncrypt(
    key: Uint8Array,
    iv: Uint8Array,
    aad: Uint8Array,
    tagLengthBytes: number,
    plaintext: Uint8Array,
  ): Uint8Array;
  aesGcmDecrypt(
    key: Uint8Array,
    iv: Uint8Array,
    aad: Uint8Array,
    tagLengthBytes: number,
    ciphertextWithTag: Uint8Array,
  ): Uint8Array;
  pbkdf2(
    algorithm: NativeHashAlgorithm,
    password: Uint8Array,
    salt: Uint8Array,
    iterations: number,
    lengthBytes: number,
  ): Uint8Array;
  hkdf(
    algorithm: NativeHashAlgorithm,
    ikm: Uint8Array,
    salt: Uint8Array,
    info: Uint8Array,
    lengthBytes: number,
  ): Uint8Array;
}

export interface IosCryptoGlobalScope {
  readonly __nsWebCryptoIOS?: unknown;
}

export const IOS_CRYPTO_POD_NAME = 'NsWebCryptoIOS' as const;
export const IOS_CRYPTO_FRAMEWORKS = ['CryptoKit', 'Security', 'CommonCrypto'] as const;

const EMPTY_BYTES = new Uint8Array(0);

function isIosCryptoBindings(value: unknown): value is IosCryptoBindings {
  if (typeof value !== 'object' || value === null) {
    return false;
  }
  const rec = value as Record<string, unknown>;
  return (
    typeof rec['randomBytes'] === 'function' &&
    typeof rec['digest'] === 'function' &&
    typeof rec['hmac'] === 'function' &&
    typeof rec['hmacVerify'] === 'function' &&
    typeof rec['aesGcmEncrypt'] === 'function' &&
    typeof rec['aesGcmDecrypt'] === 'function' &&
    typeof rec['pbkdf2'] === 'function' &&
    typeof rec['hkdf'] === 'function'
  );
}

export function resolveIosCryptoBindings(
  scope: IosCryptoGlobalScope | typeof globalThis = globalThis,
): IosCryptoBindings | undefined {
  const candidate: unknown = Object.getOwnPropertyDescriptor(scope, '__nsWebCryptoIOS')?.value;
  return isIosCryptoBindings(candidate) ? candidate : undefined;
}

export function createIosCryptoAdapter(bindings?: IosCryptoBindings): NativeCryptoAdapter {
  const native = bindings ?? resolveIosCryptoBindings();
  if (!native) {
    throw createNamedError(
      'NotSupportedError',
      `iOS CryptoKit bindings (${IOS_CRYPTO_POD_NAME}) are not loaded on globalThis.__nsWebCryptoIOS.`,
    );
  }
  return {
    platform: 'ios-cryptokit',
    randomBytes(length: number): Uint8Array {
      return native.randomBytes(length);
    },
    digest(algorithm, data) {
      return native.digest(algorithm, data);
    },
    hmac(algorithm, key, data) {
      return native.hmac(algorithm, key, data);
    },
    hmacVerify(algorithm, key, signature, data) {
      return native.hmacVerify(algorithm, key, signature, data);
    },
    aesGcmEncrypt(params, plaintext) {
      return native.aesGcmEncrypt(
        params.key,
        params.iv,
        params.aad ?? EMPTY_BYTES,
        params.tagLengthBytes,
        plaintext,
      );
    },
    aesGcmDecrypt(params, ciphertextWithTag) {
      return native.aesGcmDecrypt(
        params.key,
        params.iv,
        params.aad ?? EMPTY_BYTES,
        params.tagLengthBytes,
        ciphertextWithTag,
      );
    },
    pbkdf2(params) {
      return native.pbkdf2(
        params.hash,
        params.password,
        params.salt,
        params.iterations,
        params.lengthBytes,
      );
    },
    hkdf(params) {
      return native.hkdf(
        params.hash,
        params.ikm,
        params.salt,
        params.info,
        params.lengthBytes,
      );
    },
  };
}

export function createIosCryptoBackend(bindings?: IosCryptoBindings): CryptoBackend {
  return createNativeCryptoBackend(createIosCryptoAdapter(bindings));
}

/**
 * Registers the Apple CryptoKit / CommonCrypto backend as the platform-first
 * backend. Preferred over host `globalThis.crypto` whenever native bindings are
 * present; falls back cleanly to host `globalThis.crypto` when absent.
 */
export function registerIosCryptoBackend(bindings?: IosCryptoBindings): void {
  registerPlatformCryptoBackend(() => {
    const resolved = bindings ?? resolveIosCryptoBindings();
    return resolved ? createIosCryptoBackend(resolved) : undefined;
  });
}

/** Backwards-compatible alias for {@link registerIosCryptoBackend}. */
export function registerIosCryptoFallback(bindings?: IosCryptoBindings): void {
  registerIosCryptoBackend(bindings);
}

export function installIosCryptoBackend(
  bindings?: IosCryptoBindings,
  options?: SetCryptoBackendOptions,
): CryptoBackend {
  const backend = createIosCryptoBackend(bindings);
  setCryptoBackend(backend, options);
  return backend;
}
