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

export interface WindowsCryptoBindings {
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

export interface WindowsCryptoGlobalScope {
  readonly __nsWebCryptoWindows?: unknown;
}

export const WINDOWS_CRYPTO_LIBRARY = 'NsWebCryptoWindows.dll' as const;
export const WINDOWS_CRYPTO_PROVIDER = 'BCrypt CNG (bcrypt.dll)' as const;

const EMPTY_BYTES = new Uint8Array(0);

function isWindowsCryptoBindings(value: unknown): value is WindowsCryptoBindings {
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

export function resolveWindowsCryptoBindings(
  scope: WindowsCryptoGlobalScope | typeof globalThis = globalThis,
): WindowsCryptoBindings | undefined {
  const candidate: unknown = Object.getOwnPropertyDescriptor(
    scope,
    '__nsWebCryptoWindows',
  )?.value;
  return isWindowsCryptoBindings(candidate) ? candidate : undefined;
}

export function createWindowsCryptoAdapter(bindings?: WindowsCryptoBindings): NativeCryptoAdapter {
  const native = bindings ?? resolveWindowsCryptoBindings();
  if (!native) {
    throw createNamedError(
      'NotSupportedError',
      `Windows BCrypt CNG crypto bindings (${WINDOWS_CRYPTO_LIBRARY}) are not loaded on globalThis.__nsWebCryptoWindows.`,
    );
  }
  return {
    platform: 'windows-bcrypt-cng',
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

export function createWindowsCryptoBackend(bindings?: WindowsCryptoBindings): CryptoBackend {
  return createNativeCryptoBackend(createWindowsCryptoAdapter(bindings));
}

/**
 * Registers the Win32 BCrypt CNG crypto backend as the platform-first backend.
 * Preferred over host `globalThis.crypto` whenever native bindings are present;
 * falls back cleanly to host `globalThis.crypto` when bindings are absent.
 */
export function registerWindowsCryptoBackend(bindings?: WindowsCryptoBindings): void {
  registerPlatformCryptoBackend(() => {
    const resolved = bindings ?? resolveWindowsCryptoBindings();
    return resolved ? createWindowsCryptoBackend(resolved) : undefined;
  });
}

/** Backwards-compatible alias for {@link registerWindowsCryptoBackend}. */
export function registerWindowsCryptoFallback(bindings?: WindowsCryptoBindings): void {
  registerWindowsCryptoBackend(bindings);
}

export function installWindowsCryptoBackend(
  bindings?: WindowsCryptoBindings,
  options?: SetCryptoBackendOptions,
): CryptoBackend {
  const backend = createWindowsCryptoBackend(bindings);
  setCryptoBackend(backend, options);
  return backend;
}
