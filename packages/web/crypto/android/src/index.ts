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

export interface AndroidNdkCryptoBindings {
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

export interface AndroidCryptoGlobalScope {
  readonly __nsWebCryptoAndroid?: unknown;
}

export const ANDROID_NDK_CRYPTO_LIBRARY = 'libns_web_crypto_ndk.so' as const;

export const ANDROID_NDK_CRYPTO_SYMBOLS = [
  'ns_crypto_random_bytes',
  'ns_crypto_digest',
  'ns_crypto_hmac',
  'ns_crypto_hmac_verify',
  'ns_crypto_pbkdf2',
  'ns_crypto_hkdf',
  'ns_crypto_aes_gcm_encrypt',
  'ns_crypto_aes_gcm_decrypt',
] as const;

const EMPTY_BYTES = new Uint8Array(0);

function isAndroidNdkCryptoBindings(value: unknown): value is AndroidNdkCryptoBindings {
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

export function resolveAndroidNdkCryptoBindings(
  scope: AndroidCryptoGlobalScope | typeof globalThis = globalThis,
): AndroidNdkCryptoBindings | undefined {
  const candidate: unknown = Object.getOwnPropertyDescriptor(
    scope,
    '__nsWebCryptoAndroid',
  )?.value;
  return isAndroidNdkCryptoBindings(candidate) ? candidate : undefined;
}

export function createAndroidCryptoAdapter(
  bindings?: AndroidNdkCryptoBindings,
): NativeCryptoAdapter {
  const native = bindings ?? resolveAndroidNdkCryptoBindings();
  if (!native) {
    throw createNamedError(
      'NotSupportedError',
      `Android NDK crypto bindings (${ANDROID_NDK_CRYPTO_LIBRARY}) are not loaded on globalThis.__nsWebCryptoAndroid.`,
    );
  }
  return {
    platform: 'android-ndk',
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

export function createAndroidCryptoBackend(bindings?: AndroidNdkCryptoBindings): CryptoBackend {
  return createNativeCryptoBackend(createAndroidCryptoAdapter(bindings));
}

/**
 * Registers the Android NDK C11 crypto backend as the platform-first backend.
 * Preferred over host `globalThis.crypto` whenever native bindings are present;
 * falls back cleanly to host `globalThis.crypto` when bindings are absent.
 */
export function registerAndroidCryptoBackend(bindings?: AndroidNdkCryptoBindings): void {
  registerPlatformCryptoBackend(() => {
    const resolved = bindings ?? resolveAndroidNdkCryptoBindings();
    return resolved ? createAndroidCryptoBackend(resolved) : undefined;
  });
}

/** Backwards-compatible alias for {@link registerAndroidCryptoBackend}. */
export function registerAndroidCryptoFallback(bindings?: AndroidNdkCryptoBindings): void {
  registerAndroidCryptoBackend(bindings);
}

export function installAndroidCryptoBackend(
  bindings?: AndroidNdkCryptoBindings,
  options?: SetCryptoBackendOptions,
): CryptoBackend {
  const backend = createAndroidCryptoBackend(bindings);
  setCryptoBackend(backend, options);
  return backend;
}
