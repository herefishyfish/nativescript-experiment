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

export interface LinuxCryptoBindings {
  readonly usingOpenSsl?: boolean;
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

export interface LinuxCryptoGlobalScope {
  readonly __nsWebCryptoLinux?: unknown;
}

export const LINUX_CRYPTO_LIBRARY = 'libNsWebCryptoLinux.so' as const;
export const LINUX_OPENSSL_SONAMES = ['libcrypto.so.3', 'libcrypto.so.1.1'] as const;

const EMPTY_BYTES = new Uint8Array(0);

function isLinuxCryptoBindings(value: unknown): value is LinuxCryptoBindings {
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

export function resolveLinuxCryptoBindings(
  scope: LinuxCryptoGlobalScope | typeof globalThis = globalThis,
): LinuxCryptoBindings | undefined {
  const candidate: unknown = Object.getOwnPropertyDescriptor(
    scope,
    '__nsWebCryptoLinux',
  )?.value;
  return isLinuxCryptoBindings(candidate) ? candidate : undefined;
}

export function createLinuxCryptoAdapter(bindings?: LinuxCryptoBindings): NativeCryptoAdapter {
  const native = bindings ?? resolveLinuxCryptoBindings();
  if (!native) {
    throw createNamedError(
      'NotSupportedError',
      `Linux OpenSSL/POSIX crypto bindings (${LINUX_CRYPTO_LIBRARY}) are not loaded on globalThis.__nsWebCryptoLinux.`,
    );
  }
  return {
    platform: native.usingOpenSsl === false ? 'linux-c11-fallback' : 'linux-openssl-evp',
    randomBytes: (length) => native.randomBytes(length),
    digest: (algorithm, data) => native.digest(algorithm, data),
    hmac: (algorithm, key, data) => native.hmac(algorithm, key, data),
    hmacVerify: (algorithm, key, signature, data) =>
      native.hmacVerify(algorithm, key, signature, data),
    aesGcmEncrypt: (params, plaintext) =>
      native.aesGcmEncrypt(
        params.key,
        params.iv,
        params.aad ?? EMPTY_BYTES,
        params.tagLengthBytes,
        plaintext,
      ),
    aesGcmDecrypt: (params, ciphertextWithTag) =>
      native.aesGcmDecrypt(
        params.key,
        params.iv,
        params.aad ?? EMPTY_BYTES,
        params.tagLengthBytes,
        ciphertextWithTag,
      ),
    pbkdf2: (params) =>
      native.pbkdf2(
        params.hash,
        params.password,
        params.salt,
        params.iterations,
        params.lengthBytes,
      ),
    hkdf: (params) =>
      native.hkdf(params.hash, params.ikm, params.salt, params.info, params.lengthBytes),
  };
}

export function createLinuxCryptoBackend(bindings?: LinuxCryptoBindings): CryptoBackend {
  return createNativeCryptoBackend(createLinuxCryptoAdapter(bindings));
}

/**
 * Registers the Linux OpenSSL dlopen / POSIX C11 crypto backend as the
 * platform-first backend. Preferred over host `globalThis.crypto` whenever
 * native bindings are present; falls back cleanly to host `globalThis.crypto`
 * when bindings are absent.
 */
export function registerLinuxCryptoBackend(bindings?: LinuxCryptoBindings): void {
  registerPlatformCryptoBackend(() => {
    const resolved = bindings ?? resolveLinuxCryptoBindings();
    return resolved ? createLinuxCryptoBackend(resolved) : undefined;
  });
}

/** Backwards-compatible alias for {@link registerLinuxCryptoBackend}. */
export function registerLinuxCryptoFallback(bindings?: LinuxCryptoBindings): void {
  registerLinuxCryptoBackend(bindings);
}

export function installLinuxCryptoBackend(
  bindings?: LinuxCryptoBindings,
  options?: SetCryptoBackendOptions,
): CryptoBackend {
  const backend = createLinuxCryptoBackend(bindings);
  setCryptoBackend(backend, options);
  return backend;
}
