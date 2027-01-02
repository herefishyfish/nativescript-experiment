import { createCipheriv, createDecipheriv, createHash, createHmac, hkdfSync, pbkdf2Sync, randomBytes } from 'node:crypto';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  crypto,
  getActiveCryptoBackendSource,
  registerPlatformCryptoBackend,
  setCryptoBackend,
  type NativeHashAlgorithm,
} from '@ns-experiment/web-crypto';
import {
  ANDROID_NDK_CRYPTO_LIBRARY,
  ANDROID_NDK_CRYPTO_SYMBOLS,
  createAndroidCryptoBackend,
  registerAndroidCryptoBackend,
  resolveAndroidNdkCryptoBindings,
  type AndroidNdkCryptoBindings,
} from '../src/index.js';

function nodeAlg(alg: NativeHashAlgorithm): string {
  return alg.toLowerCase().replace('-', '');
}

function toHex(buf: ArrayBuffer | Uint8Array): string {
  const bytes = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function createMockNdkBindings(): AndroidNdkCryptoBindings {
  return {
    randomBytes(length) {
      return new Uint8Array(randomBytes(length));
    },
    digest(algorithm, data) {
      return new Uint8Array(createHash(nodeAlg(algorithm)).update(data).digest());
    },
    hmac(algorithm, key, data) {
      return new Uint8Array(createHmac(nodeAlg(algorithm), key).update(data).digest());
    },
    hmacVerify(algorithm, key, signature, data) {
      const expected = new Uint8Array(createHmac(nodeAlg(algorithm), key).update(data).digest());
      if (expected.byteLength !== signature.byteLength) return false;
      let diff = 0;
      for (let i = 0; i < expected.byteLength; i++) {
        diff |= (expected[i] ?? 0) ^ (signature[i] ?? 0);
      }
      return diff === 0;
    },
    aesGcmEncrypt(key, iv, aad, tagLengthBytes, plaintext) {
      const cipherName = key.byteLength === 16 ? 'aes-128-gcm' : key.byteLength === 24 ? 'aes-192-gcm' : 'aes-256-gcm';
      const cipher = createCipheriv(cipherName, key, iv, { authTagLength: tagLengthBytes });
      if (aad.byteLength > 0) cipher.setAAD(aad);
      const ct = Buffer.concat([cipher.update(plaintext), cipher.final()]);
      const tag = cipher.getAuthTag();
      return new Uint8Array(Buffer.concat([ct, tag]));
    },
    aesGcmDecrypt(key, iv, aad, tagLengthBytes, ciphertextWithTag) {
      const cipherName = key.byteLength === 16 ? 'aes-128-gcm' : key.byteLength === 24 ? 'aes-192-gcm' : 'aes-256-gcm';
      const ct = ciphertextWithTag.subarray(0, ciphertextWithTag.byteLength - tagLengthBytes);
      const tag = ciphertextWithTag.subarray(ciphertextWithTag.byteLength - tagLengthBytes);
      const decipher = createDecipheriv(cipherName, key, iv, { authTagLength: tagLengthBytes });
      if (aad.byteLength > 0) decipher.setAAD(aad);
      decipher.setAuthTag(tag);
      return new Uint8Array(Buffer.concat([decipher.update(ct), decipher.final()]));
    },
    pbkdf2(algorithm, password, salt, iterations, lengthBytes) {
      return new Uint8Array(pbkdf2Sync(password, salt, iterations, lengthBytes, nodeAlg(algorithm)));
    },
    hkdf(algorithm, ikm, salt, info, lengthBytes) {
      return new Uint8Array(hkdfSync(nodeAlg(algorithm), ikm, salt, info, lengthBytes));
    },
  };
}

function withHostCryptoAbsent<T>(fn: () => Promise<T>): Promise<T> {
  const desc = Object.getOwnPropertyDescriptor(globalThis, 'crypto');
  Object.defineProperty(globalThis, 'crypto', {
    value: undefined,
    configurable: true,
    writable: true,
  });
  return fn().finally(() => {
    if (desc) {
      Object.defineProperty(globalThis, 'crypto', desc);
    } else {
      Reflect.deleteProperty(globalThis, 'crypto');
    }
  });
}

describe('@ns-experiment/web-crypto-android (Android NDK C11 bridge)', () => {
  afterEach(() => {
    setCryptoBackend(undefined);
    registerPlatformCryptoBackend(undefined);
  });

  it('exposes Android NDK shared library metadata and zero-JNI C-ABI symbols', () => {
    expect(ANDROID_NDK_CRYPTO_LIBRARY).toBe('libns_web_crypto_ndk.so');
    expect(ANDROID_NDK_CRYPTO_SYMBOLS).toContain('ns_crypto_random_bytes');
    expect(ANDROID_NDK_CRYPTO_SYMBOLS).toContain('ns_crypto_aes_gcm_encrypt');
    expect(resolveAndroidNdkCryptoBindings({})).toBeUndefined();
  });

  it('prefers Android NDK backend OVER host globalThis.crypto when registered', async () => {
    const bindings = createMockNdkBindings();
    const digestSpy = vi.spyOn(bindings, 'digest');

    registerAndroidCryptoBackend(bindings);
    expect(getActiveCryptoBackendSource()).toBe('platform');

    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('abc'));
    expect(toHex(digest)).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
    expect(digestSpy).toHaveBeenCalledTimes(1);
  });

  it('falls back cleanly to host globalThis.crypto when Android NDK bindings are absent', async () => {
    registerAndroidCryptoBackend();
    expect(getActiveCryptoBackendSource()).toBe('host');

    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('abc'));
    expect(toHex(digest)).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
  });

  it('executes full WebCrypto suite via Android NDK platform backend (including when host lacks WebCrypto)', async () => {
    const bindings = createMockNdkBindings();
    const digestSpy = vi.spyOn(bindings, 'digest');
    registerAndroidCryptoBackend(bindings);

    await withHostCryptoAbsent(async () => {
      expect(getActiveCryptoBackendSource()).toBe('platform');

      const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('abc'));
      expect(toHex(hash)).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
      expect(digestSpy).toHaveBeenCalledTimes(1);

      const hmacKey = await crypto.subtle.importKey(
        'raw',
        new TextEncoder().encode('Jefe'),
        { name: 'HMAC', hash: 'SHA-256' },
        false,
        ['sign', 'verify'],
      );
      const msg = new TextEncoder().encode('what do ya want for nothing?');
      const sig = await crypto.subtle.sign('HMAC', hmacKey, msg);
      expect(toHex(sig)).toBe('5bdcc146bf60754e6a042426089575c75a003f089d2739839dec58b964ec3843');
      expect(await crypto.subtle.verify('HMAC', hmacKey, sig, msg)).toBe(true);

      const aesKeyBytes = new Uint8Array(32);
      crypto.getRandomValues(aesKeyBytes);
      const iv = new Uint8Array(12);
      crypto.getRandomValues(iv);
      const aad = new TextEncoder().encode('ndk-aad');
      const aesKey = await crypto.subtle.importKey(
        'raw',
        aesKeyBytes,
        { name: 'AES-GCM' },
        false,
        ['encrypt', 'decrypt'],
      );
      const pt = new TextEncoder().encode('Zero-JNI Android NDK WebCrypto');
      const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: aad }, aesKey, pt);
      const dec = await crypto.subtle.decrypt({ name: 'AES-GCM', iv, additionalData: aad }, aesKey, ct);
      expect(new TextDecoder().decode(dec)).toBe('Zero-JNI Android NDK WebCrypto');

      const pbkdfKey = await crypto.subtle.importKey(
        'raw',
        new TextEncoder().encode('password'),
        { name: 'PBKDF2' },
        false,
        ['deriveBits'],
      );
      const dk = await crypto.subtle.deriveBits(
        { name: 'PBKDF2', hash: 'SHA-256', salt: new TextEncoder().encode('salt'), iterations: 1 },
        pbkdfKey,
        256,
      );
      expect(toHex(dk)).toBe('120fb6cffcf8b32c43e7225256c4f837a86548c92ccc35480805987cb70be17b');

      const hkdfKey = await crypto.subtle.importKey(
        'raw',
        new Uint8Array(22).fill(0x0b),
        { name: 'HKDF' },
        false,
        ['deriveBits'],
      );
      const okm = await crypto.subtle.deriveBits(
        { name: 'HKDF', hash: 'SHA-256', salt: new Uint8Array(0), info: new Uint8Array(0) },
        hkdfKey,
        42 * 8,
      );
      expect(toHex(okm)).toBe(
        '8da4e775a563c18f715f802a063c5a31b8a11f5c5ee1879ec3454e5f3c738d2d9d201395faa4b61a96c8',
      );
    });
  });

  it('throws NotSupportedError when bindings are missing', () => {
    expect(() => createAndroidCryptoBackend()).toThrow(/Android NDK crypto bindings/);
  });
});
