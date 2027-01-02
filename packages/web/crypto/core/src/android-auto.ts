/**
 * Lazy zero-boilerplate auto-resolver for Android's `NsAndroidCryptoBridge`
 * (`globalThis.org.nativescript.experiment.webcrypto.NsAndroidCryptoBridge`).
 *
 * Activated automatically when no explicit override or platform crypto backend
 * has been registered and the Android JCA/Conscrypt bridge is present on `globalThis`.
 */
import { createNamedError, createNativeCryptoBackend, type NativeHashAlgorithm } from './native-adapter.js';
import type { CryptoBackend } from './types.js';

type ByteArrayLike = Uint8Array | ArrayBuffer | ArrayBufferView | ArrayLike<number>;

interface AutoAndroidCryptoBridge {
  getRandomValues(length: number): ByteArrayLike;
  digest(algorithm: NativeHashAlgorithm, data: Uint8Array): ByteArrayLike;
  hmacSign(hashAlg: NativeHashAlgorithm, key: Uint8Array, data: Uint8Array): ByteArrayLike;
  hmacVerify(
    hashAlg: NativeHashAlgorithm,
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
  ): ByteArrayLike;
  aesGcmDecrypt(
    key: Uint8Array,
    iv: Uint8Array,
    aad: Uint8Array | null,
    tagLengthBits: number,
    ciphertextWithTag: Uint8Array,
  ): ByteArrayLike;
  pbkdf2DeriveBits(
    hashAlg: NativeHashAlgorithm,
    password: Uint8Array,
    salt: Uint8Array,
    iterations: number,
    bitLength: number,
  ): ByteArrayLike;
  hkdfDeriveBits(
    hashAlg: NativeHashAlgorithm,
    ikm: Uint8Array,
    salt: Uint8Array,
    info: Uint8Array,
    bitLength: number,
  ): ByteArrayLike;
}

const WEB_CRYPTO_ERROR_NAMES = new Set<string>([
  'DataError',
  'InvalidAccessError',
  'NotSupportedError',
  'OperationError',
  'QuotaExceededError',
  'TypeError',
  'TypeMismatchError',
]);

let cachedBridge: AutoAndroidCryptoBridge | undefined;
let cachedBackend: CryptoBackend | undefined;

function isObjectOrFunction(value: unknown): value is object {
  return (typeof value === 'object' && value !== null) || typeof value === 'function';
}

function readProp(target: unknown, key: string): unknown {
  if (!isObjectOrFunction(target)) return undefined;
  try {
    return Reflect.get(target, key);
  } catch {
    return undefined;
  }
}

function isAndroidCryptoBridge(value: unknown): value is AutoAndroidCryptoBridge {
  if (!isObjectOrFunction(value)) return false;
  return (
    typeof readProp(value, 'getRandomValues') === 'function' &&
    typeof readProp(value, 'digest') === 'function' &&
    typeof readProp(value, 'hmacSign') === 'function' &&
    typeof readProp(value, 'hmacVerify') === 'function' &&
    typeof readProp(value, 'aesGcmEncrypt') === 'function' &&
    typeof readProp(value, 'aesGcmDecrypt') === 'function' &&
    typeof readProp(value, 'pbkdf2DeriveBits') === 'function' &&
    typeof readProp(value, 'hkdfDeriveBits') === 'function'
  );
}

function toBridgeBytes(data: Uint8Array): Uint8Array {
  if (data.byteOffset === 0 && data.byteLength === data.buffer.byteLength) {
    return data;
  }
  return data.slice();
}

function fromBridgeBytes(raw: ByteArrayLike): Uint8Array {
  if (raw instanceof Uint8Array) return raw;
  if (raw instanceof ArrayBuffer) return new Uint8Array(raw);
  if (ArrayBuffer.isView(raw)) {
    return new Uint8Array(raw.buffer, raw.byteOffset, raw.byteLength);
  }
  const out = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) {
    out[i] = (raw[i] ?? 0) & 0xff;
  }
  return out;
}

function wrapError(operation: string, err: unknown): Error {
  if (err instanceof Error && WEB_CRYPTO_ERROR_NAMES.has(err.name)) {
    return err;
  }
  const detail = err instanceof Error ? err.message : String(err);
  return createNamedError('OperationError', `Android crypto ${operation} failed: ${detail}`);
}

function findGlobalAndroidCryptoBridge(): AutoAndroidCryptoBridge | undefined {
  const overrideCandidate = readProp(globalThis, '__nsWebCryptoAndroid');
  if (isAndroidCryptoBridge(overrideCandidate)) {
    return overrideCandidate;
  }
  const orgNs = readProp(globalThis, 'org');
  const ns = readProp(orgNs, 'nativescript');
  const exp = readProp(ns, 'experiment');
  const webcrypto = readProp(exp, 'webcrypto');
  const live = readProp(webcrypto, 'NsAndroidCryptoBridge');
  return isAndroidCryptoBridge(live) ? live : undefined;
}

export function resolveAutoAndroidCryptoBackend(): CryptoBackend | undefined {
  const bridge = findGlobalAndroidCryptoBridge();
  if (!bridge) {
    cachedBridge = undefined;
    cachedBackend = undefined;
    return undefined;
  }
  if (Object.is(cachedBridge, bridge) && cachedBackend !== undefined) {
    return cachedBackend;
  }
  cachedBridge = bridge;
  cachedBackend = createNativeCryptoBackend({
    platform: 'android-jca',
    randomBytes(length: number): Uint8Array {
      try {
        return fromBridgeBytes(bridge.getRandomValues(length));
      } catch (err) {
        throw wrapError('getRandomValues', err);
      }
    },
    digest(algorithm, data) {
      try {
        return fromBridgeBytes(bridge.digest(algorithm, toBridgeBytes(data)));
      } catch (err) {
        throw wrapError('digest', err);
      }
    },
    hmac(algorithm, key, data) {
      try {
        return fromBridgeBytes(bridge.hmacSign(algorithm, toBridgeBytes(key), toBridgeBytes(data)));
      } catch (err) {
        throw wrapError('hmacSign', err);
      }
    },
    hmacVerify(algorithm, key, signature, data) {
      try {
        return Boolean(
          bridge.hmacVerify(algorithm, toBridgeBytes(key), toBridgeBytes(signature), toBridgeBytes(data)),
        );
      } catch (err) {
        throw wrapError('hmacVerify', err);
      }
    },
    aesGcmEncrypt(params, plaintext) {
      try {
        return fromBridgeBytes(
          bridge.aesGcmEncrypt(
            toBridgeBytes(params.key),
            toBridgeBytes(params.iv),
            params.aad !== undefined ? toBridgeBytes(params.aad) : null,
            params.tagLengthBytes * 8,
            toBridgeBytes(plaintext),
          ),
        );
      } catch (err) {
        throw wrapError('aesGcmEncrypt', err);
      }
    },
    aesGcmDecrypt(params, ciphertextWithTag) {
      try {
        return fromBridgeBytes(
          bridge.aesGcmDecrypt(
            toBridgeBytes(params.key),
            toBridgeBytes(params.iv),
            params.aad !== undefined ? toBridgeBytes(params.aad) : null,
            params.tagLengthBytes * 8,
            toBridgeBytes(ciphertextWithTag),
          ),
        );
      } catch (err) {
        throw wrapError('aesGcmDecrypt', err);
      }
    },
    pbkdf2(params) {
      try {
        return fromBridgeBytes(
          bridge.pbkdf2DeriveBits(
            params.hash,
            toBridgeBytes(params.password),
            toBridgeBytes(params.salt),
            params.iterations,
            params.lengthBytes * 8,
          ),
        );
      } catch (err) {
        throw wrapError('pbkdf2DeriveBits', err);
      }
    },
    hkdf(params) {
      try {
        return fromBridgeBytes(
          bridge.hkdfDeriveBits(
            params.hash,
            toBridgeBytes(params.ikm),
            toBridgeBytes(params.salt),
            toBridgeBytes(params.info),
            params.lengthBytes * 8,
          ),
        );
      } catch (err) {
        throw wrapError('hkdfDeriveBits', err);
      }
    },
  });
  return cachedBackend;
}
