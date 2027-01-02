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

export type AndroidByteArrayLike = Uint8Array | ArrayBuffer | ArrayBufferView | ArrayLike<number>;

export type AndroidHashAlgorithm = 'SHA-1' | NativeHashAlgorithm;

/**
 * TypeScript mirror of `org.nativescript.experiment.webcrypto.NsAndroidCryptoBridge`
 * backed by Android platform cryptography (`java.security.*` + `javax.crypto.*`
 * over BoringSSL/Conscrypt and `java.security.SecureRandom`).
 */
export interface AndroidCryptoBridge {
  getRandomValues(length: number): AndroidByteArrayLike;
  digest(algorithm: AndroidHashAlgorithm, data: Uint8Array): AndroidByteArrayLike;
  hmacSign(hashAlg: AndroidHashAlgorithm, key: Uint8Array, data: Uint8Array): AndroidByteArrayLike;
  hmacVerify(
    hashAlg: AndroidHashAlgorithm,
    key: Uint8Array,
    sig: Uint8Array,
    data: Uint8Array,
  ): boolean;
  aesGcmEncrypt(
    key: Uint8Array,
    iv: Uint8Array,
    aad: Uint8Array | null,
    tagLengthBits: number,
    plaintext: Uint8Array,
  ): AndroidByteArrayLike;
  aesGcmDecrypt(
    key: Uint8Array,
    iv: Uint8Array,
    aad: Uint8Array | null,
    tagLengthBits: number,
    ciphertextWithTag: Uint8Array,
  ): AndroidByteArrayLike;
  aesCbcEncrypt?(key: Uint8Array, iv: Uint8Array, plaintext: Uint8Array): AndroidByteArrayLike;
  aesCbcDecrypt?(key: Uint8Array, iv: Uint8Array, ciphertext: Uint8Array): AndroidByteArrayLike;
  aesCtrEncrypt?(
    key: Uint8Array,
    counter: Uint8Array,
    plaintext: Uint8Array,
  ): AndroidByteArrayLike;
  aesCtrDecrypt?(
    key: Uint8Array,
    counter: Uint8Array,
    ciphertext: Uint8Array,
  ): AndroidByteArrayLike;
  pbkdf2DeriveBits(
    hashAlg: AndroidHashAlgorithm,
    password: Uint8Array,
    salt: Uint8Array,
    iterations: number,
    bitLength: number,
  ): AndroidByteArrayLike;
  hkdfDeriveBits(
    hashAlg: AndroidHashAlgorithm,
    ikm: Uint8Array,
    salt: Uint8Array,
    info: Uint8Array,
    bitLength: number,
  ): AndroidByteArrayLike;
}

export interface AndroidCryptoGlobalScope {
  readonly __nsWebCryptoAndroid?: unknown;
  readonly org?: {
    readonly nativescript?: {
      readonly experiment?: {
        readonly webcrypto?: {
          readonly NsAndroidCryptoBridge?: unknown;
        };
      };
    };
  };
}

export const ANDROID_CRYPTO_BRIDGE_CLASS =
  'org.nativescript.experiment.webcrypto.NsAndroidCryptoBridge' as const;

export const ANDROID_CRYPTO_PROVIDERS = [
  'java.security.SecureRandom',
  'java.security.MessageDigest',
  'javax.crypto.Mac',
  'javax.crypto.Cipher',
] as const;

const WEB_CRYPTO_ERROR_NAMES = new Set<string>([
  'DataError',
  'InvalidAccessError',
  'NotSupportedError',
  'OperationError',
  'QuotaExceededError',
  'TypeError',
  'TypeMismatchError',
]);

function isObjectOrFunction(value: unknown): value is object {
  return (typeof value === 'object' && value !== null) || typeof value === 'function';
}

function readProperty(target: unknown, key: string): unknown {
  if (!isObjectOrFunction(target)) {
    return undefined;
  }
  try {
    return Reflect.get(target, key);
  } catch {
    return undefined;
  }
}

export function isAndroidCryptoBridge(value: unknown): value is AndroidCryptoBridge {
  if (!isObjectOrFunction(value)) {
    return false;
  }
  return (
    typeof readProperty(value, 'getRandomValues') === 'function' &&
    typeof readProperty(value, 'digest') === 'function' &&
    typeof readProperty(value, 'hmacSign') === 'function' &&
    typeof readProperty(value, 'hmacVerify') === 'function' &&
    typeof readProperty(value, 'aesGcmEncrypt') === 'function' &&
    typeof readProperty(value, 'aesGcmDecrypt') === 'function' &&
    typeof readProperty(value, 'pbkdf2DeriveBits') === 'function' &&
    typeof readProperty(value, 'hkdfDeriveBits') === 'function'
  );
}

/**
 * Resolves `NsAndroidCryptoBridge` from either an explicit test/host override
 * (`globalThis.__nsWebCryptoAndroid`) or the live NativeScript Android V8 class
 * (`globalThis.org.nativescript.experiment.webcrypto.NsAndroidCryptoBridge`).
 */
export function resolveAndroidCryptoBridge(
  scope: AndroidCryptoGlobalScope | typeof globalThis = globalThis,
): AndroidCryptoBridge | undefined {
  const overrideCandidate = readProperty(scope, '__nsWebCryptoAndroid');
  if (isAndroidCryptoBridge(overrideCandidate)) {
    return overrideCandidate;
  }

  const orgNs = readProperty(scope, 'org');
  const nativescriptNs = readProperty(orgNs, 'nativescript');
  const experimentNs = readProperty(nativescriptNs, 'experiment');
  const webcryptoNs = readProperty(experimentNs, 'webcrypto');
  const liveBridge = readProperty(webcryptoNs, 'NsAndroidCryptoBridge');
  return isAndroidCryptoBridge(liveBridge) ? liveBridge : undefined;
}

function toBridgeBytes(data: Uint8Array): Uint8Array {
  if (data.byteOffset === 0 && data.byteLength === data.buffer.byteLength) {
    return data;
  }
  return data.slice();
}

function fromBridgeBytes(raw: AndroidByteArrayLike): Uint8Array {
  if (raw instanceof Uint8Array) {
    return raw;
  }
  if (raw instanceof ArrayBuffer) {
    return new Uint8Array(raw);
  }
  if (ArrayBuffer.isView(raw)) {
    return new Uint8Array(raw.buffer, raw.byteOffset, raw.byteLength);
  }
  const len = raw.length;
  const out = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    out[i] = (raw[i] ?? 0) & 0xff;
  }
  return out;
}

function wrapBridgeError(operation: string, err: unknown): Error {
  if (err instanceof Error && WEB_CRYPTO_ERROR_NAMES.has(err.name)) {
    return err;
  }
  const detail = err instanceof Error ? err.message : String(err);
  return createNamedError('OperationError', `Android crypto ${operation} failed: ${detail}`);
}

export function createAndroidCryptoAdapter(bridge?: AndroidCryptoBridge): NativeCryptoAdapter {
  const native = bridge ?? resolveAndroidCryptoBridge();
  if (!native) {
    throw createNamedError(
      'NotSupportedError',
      `Android platform crypto bridge (${ANDROID_CRYPTO_BRIDGE_CLASS}) is not available.`,
    );
  }

  return {
    platform: 'android-jca',
    randomBytes(length: number): Uint8Array {
      try {
        return fromBridgeBytes(native.getRandomValues(length));
      } catch (err) {
        throw wrapBridgeError('getRandomValues', err);
      }
    },
    digest(algorithm, data) {
      try {
        return fromBridgeBytes(native.digest(algorithm, toBridgeBytes(data)));
      } catch (err) {
        throw wrapBridgeError('digest', err);
      }
    },
    hmac(algorithm, key, data) {
      try {
        return fromBridgeBytes(
          native.hmacSign(algorithm, toBridgeBytes(key), toBridgeBytes(data)),
        );
      } catch (err) {
        throw wrapBridgeError('hmacSign', err);
      }
    },
    hmacVerify(algorithm, key, signature, data) {
      try {
        return Boolean(
          native.hmacVerify(
            algorithm,
            toBridgeBytes(key),
            toBridgeBytes(signature),
            toBridgeBytes(data),
          ),
        );
      } catch (err) {
        throw wrapBridgeError('hmacVerify', err);
      }
    },
    aesGcmEncrypt(params, plaintext) {
      try {
        return fromBridgeBytes(
          native.aesGcmEncrypt(
            toBridgeBytes(params.key),
            toBridgeBytes(params.iv),
            params.aad !== undefined ? toBridgeBytes(params.aad) : null,
            params.tagLengthBytes * 8,
            toBridgeBytes(plaintext),
          ),
        );
      } catch (err) {
        throw wrapBridgeError('aesGcmEncrypt', err);
      }
    },
    aesGcmDecrypt(params, ciphertextWithTag) {
      try {
        return fromBridgeBytes(
          native.aesGcmDecrypt(
            toBridgeBytes(params.key),
            toBridgeBytes(params.iv),
            params.aad !== undefined ? toBridgeBytes(params.aad) : null,
            params.tagLengthBytes * 8,
            toBridgeBytes(ciphertextWithTag),
          ),
        );
      } catch (err) {
        throw wrapBridgeError('aesGcmDecrypt', err);
      }
    },
    pbkdf2(params) {
      try {
        return fromBridgeBytes(
          native.pbkdf2DeriveBits(
            params.hash,
            toBridgeBytes(params.password),
            toBridgeBytes(params.salt),
            params.iterations,
            params.lengthBytes * 8,
          ),
        );
      } catch (err) {
        throw wrapBridgeError('pbkdf2DeriveBits', err);
      }
    },
    hkdf(params) {
      try {
        return fromBridgeBytes(
          native.hkdfDeriveBits(
            params.hash,
            toBridgeBytes(params.ikm),
            toBridgeBytes(params.salt),
            toBridgeBytes(params.info),
            params.lengthBytes * 8,
          ),
        );
      } catch (err) {
        throw wrapBridgeError('hkdfDeriveBits', err);
      }
    },
  };
}

export function createAndroidCryptoBackend(bridge?: AndroidCryptoBridge): CryptoBackend {
  return createNativeCryptoBackend(createAndroidCryptoAdapter(bridge));
}

/**
 * Registers the Android platform JCA/Conscrypt crypto backend as the
 * platform-first backend. Preferred over host `globalThis.crypto` whenever
 * `NsAndroidCryptoBridge` is available; falls back cleanly to host
 * `globalThis.crypto` when absent.
 *
 * `crypto.randomUUID()` retains the core 256-byte batched CSPRNG pool in JS
 * (1 `NsAndroidCryptoBridge.getRandomValues(256)` crossing per 16 UUIDs).
 */
export function registerAndroidCryptoBackend(bridge?: AndroidCryptoBridge): void {
  registerPlatformCryptoBackend(() => {
    const resolved = bridge ?? resolveAndroidCryptoBridge();
    return resolved ? createAndroidCryptoBackend(resolved) : undefined;
  });
}

/**
 * Platform-first installer matching sibling `@ns-experiment/web-*` packages.
 */
export function installAndroidWebCryptoPlatform(bridge?: AndroidCryptoBridge): void {
  registerAndroidCryptoBackend(bridge);
}

/** Backwards-compatible alias for {@link registerAndroidCryptoBackend}. */
export function registerAndroidCryptoFallback(bridge?: AndroidCryptoBridge): void {
  registerAndroidCryptoBackend(bridge);
}

export function installAndroidCryptoBackend(
  bridge?: AndroidCryptoBridge,
  options?: SetCryptoBackendOptions,
): CryptoBackend {
  const backend = createAndroidCryptoBackend(bridge);
  setCryptoBackend(backend, options);
  return backend;
}
