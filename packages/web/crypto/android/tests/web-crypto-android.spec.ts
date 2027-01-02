import {
  createCipheriv,
  createDecipheriv,
  createHash,
  createHmac,
  hkdfSync,
  pbkdf2Sync,
  randomBytes,
  timingSafeEqual,
} from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  crypto,
  getActiveCryptoBackendSource,
  registerPlatformCryptoBackend,
  setCryptoBackend,
} from '@ns-experiment/web-crypto';
import {
  ANDROID_CRYPTO_BRIDGE_CLASS,
  ANDROID_CRYPTO_PROVIDERS,
  createAndroidCryptoBackend,
  installAndroidCryptoBackend,
  installAndroidWebCryptoPlatform,
  isAndroidCryptoBridge,
  registerAndroidCryptoBackend,
  resolveAndroidCryptoBridge,
  type AndroidCryptoBridge,
  type AndroidHashAlgorithm,
} from '../src/index.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PACKAGE_ROOT = path.resolve(__dirname, '..');

function nodeHashAlg(alg: AndroidHashAlgorithm): string {
  return alg.toLowerCase().replace('-', '');
}

function toHex(buf: ArrayBuffer | Uint8Array): string {
  const bytes = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function createMockAndroidBridge(options?: { readonly signedJavaBytes?: boolean }): AndroidCryptoBridge {
  const asBridgeOut = (buf: Buffer | Uint8Array): Uint8Array | ArrayLike<number> => {
    const u8 = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
    if (!options?.signedJavaBytes) {
      return new Uint8Array(u8);
    }
    // Simulate NativeScript Android Java `byte[]` proxy (signed -128..127 elements)
    const signed: Record<number, number> & { length: number } = { length: u8.byteLength };
    for (let i = 0; i < u8.byteLength; i++) {
      const b = u8[i]!;
      signed[i] = b > 127 ? b - 256 : b;
    }
    return signed;
  };

  return {
    getRandomValues(length) {
      if (length < 0 || length > 65536) {
        throw new Error(`Invalid random length: ${length}`);
      }
      return asBridgeOut(randomBytes(length));
    },
    digest(algorithm, data) {
      return asBridgeOut(createHash(nodeHashAlg(algorithm)).update(data).digest());
    },
    hmacSign(hashAlg, key, data) {
      return asBridgeOut(createHmac(nodeHashAlg(hashAlg), key).update(data).digest());
    },
    hmacVerify(hashAlg, key, sig, data) {
      const expected = createHmac(nodeHashAlg(hashAlg), key).update(data).digest();
      if (expected.byteLength !== sig.byteLength) {
        return false;
      }
      return timingSafeEqual(expected, sig);
    },
    aesGcmEncrypt(key, iv, aad, tagLengthBits, plaintext) {
      const cipherName =
        key.byteLength === 16 ? 'aes-128-gcm' : key.byteLength === 24 ? 'aes-192-gcm' : 'aes-256-gcm';
      const cipher = createCipheriv(cipherName, key, iv, { authTagLength: tagLengthBits / 8 });
      if (aad && aad.byteLength > 0) {
        cipher.setAAD(aad);
      }
      const ct = Buffer.concat([cipher.update(plaintext), cipher.final()]);
      const tag = cipher.getAuthTag();
      return asBridgeOut(Buffer.concat([ct, tag]));
    },
    aesGcmDecrypt(key, iv, aad, tagLengthBits, ciphertextWithTag) {
      const tagLengthBytes = tagLengthBits / 8;
      if (ciphertextWithTag.byteLength < tagLengthBytes) {
        throw new Error('Ciphertext shorter than GCM tag');
      }
      const cipherName =
        key.byteLength === 16 ? 'aes-128-gcm' : key.byteLength === 24 ? 'aes-192-gcm' : 'aes-256-gcm';
      const ct = ciphertextWithTag.subarray(0, ciphertextWithTag.byteLength - tagLengthBytes);
      const tag = ciphertextWithTag.subarray(ciphertextWithTag.byteLength - tagLengthBytes);
      const decipher = createDecipheriv(cipherName, key, iv, { authTagLength: tagLengthBytes });
      if (aad && aad.byteLength > 0) {
        decipher.setAAD(aad);
      }
      decipher.setAuthTag(tag);
      return asBridgeOut(Buffer.concat([decipher.update(ct), decipher.final()]));
    },
    aesCbcEncrypt(key, iv, plaintext) {
      const cipherName =
        key.byteLength === 16 ? 'aes-128-cbc' : key.byteLength === 24 ? 'aes-192-cbc' : 'aes-256-cbc';
      const cipher = createCipheriv(cipherName, key, iv);
      return asBridgeOut(Buffer.concat([cipher.update(plaintext), cipher.final()]));
    },
    aesCbcDecrypt(key, iv, ciphertext) {
      const cipherName =
        key.byteLength === 16 ? 'aes-128-cbc' : key.byteLength === 24 ? 'aes-192-cbc' : 'aes-256-cbc';
      const decipher = createDecipheriv(cipherName, key, iv);
      return asBridgeOut(Buffer.concat([decipher.update(ciphertext), decipher.final()]));
    },
    aesCtrEncrypt(key, counter, plaintext) {
      const cipherName =
        key.byteLength === 16 ? 'aes-128-ctr' : key.byteLength === 24 ? 'aes-192-ctr' : 'aes-256-ctr';
      const cipher = createCipheriv(cipherName, key, counter);
      return asBridgeOut(Buffer.concat([cipher.update(plaintext), cipher.final()]));
    },
    aesCtrDecrypt(key, counter, ciphertext) {
      const cipherName =
        key.byteLength === 16 ? 'aes-128-ctr' : key.byteLength === 24 ? 'aes-192-ctr' : 'aes-256-ctr';
      const decipher = createDecipheriv(cipherName, key, counter);
      return asBridgeOut(Buffer.concat([decipher.update(ciphertext), decipher.final()]));
    },
    pbkdf2DeriveBits(hashAlg, password, salt, iterations, bitLength) {
      return asBridgeOut(pbkdf2Sync(password, salt, iterations, bitLength / 8, nodeHashAlg(hashAlg)));
    },
    hkdfDeriveBits(hashAlg, ikm, salt, info, bitLength) {
      return asBridgeOut(new Uint8Array(hkdfSync(nodeHashAlg(hashAlg), ikm, salt, info, bitLength / 8)));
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

describe('@ns-experiment/web-crypto-android (Android platform JCA/Conscrypt bridge)', () => {
  afterEach(() => {
    setCryptoBackend(undefined);
    registerPlatformCryptoBackend(undefined);
  });

  it('ships NsAndroidCryptoBridge.kt and removes hand-rolled C11 cpp directory', () => {
    expect(ANDROID_CRYPTO_BRIDGE_CLASS).toBe(
      'org.nativescript.experiment.webcrypto.NsAndroidCryptoBridge',
    );
    expect(ANDROID_CRYPTO_PROVIDERS).toContain('java.security.SecureRandom');
    expect(ANDROID_CRYPTO_PROVIDERS).toContain('javax.crypto.Cipher');

    const kotlinBridgePath = path.join(
      PACKAGE_ROOT,
      'platforms',
      'android',
      'src',
      'main',
      'java',
      'org',
      'nativescript',
      'experiment',
      'webcrypto',
      'NsAndroidCryptoBridge.kt',
    );
    expect(fs.existsSync(kotlinBridgePath)).toBe(true);
    const kotlinSource = fs.readFileSync(kotlinBridgePath, 'utf8');
    expect(kotlinSource).toContain('java.security.SecureRandom');
    expect(kotlinSource).toContain('java.security.MessageDigest');
    expect(kotlinSource).toContain('MessageDigest.isEqual');
    expect(kotlinSource).toContain('AES/GCM/NoPadding');
    expect(kotlinSource).toContain('javax.crypto.Mac');
    expect(kotlinSource).toContain('SecretKeySpec(keyBytes, macAlg)');
    expect(kotlinSource).not.toContain('Charsets.UTF_8');
    expect(kotlinSource).not.toContain('PBEKeySpec');
    expect(kotlinSource.split('\n').length).toBeLessThan(850);

    const legacyCppDir = path.join(PACKAGE_ROOT, 'platforms', 'android', 'src', 'main', 'cpp');
    expect(fs.existsSync(legacyCppDir)).toBe(false);
  });

  it('resolves live Android bridge from org.nativescript.experiment.webcrypto.NsAndroidCryptoBridge (class or object)', () => {
    const mock = createMockAndroidBridge();
    // Simulate NativeScript Android V8 class constructor (typeof === 'function')
    const liveClassBridge = Object.assign(function NsAndroidCryptoBridge() {}, mock);
    expect(isAndroidCryptoBridge(liveClassBridge)).toBe(true);

    const resolvedFromLiveNs = resolveAndroidCryptoBridge({
      org: {
        nativescript: {
          experiment: {
            webcrypto: {
              NsAndroidCryptoBridge: liveClassBridge,
            },
          },
        },
      },
    });
    expect(resolvedFromLiveNs).toBe(liveClassBridge);

    const resolvedFromOverride = resolveAndroidCryptoBridge({
      __nsWebCryptoAndroid: mock,
    });
    expect(resolvedFromOverride).toBe(mock);

    expect(resolveAndroidCryptoBridge({})).toBeUndefined();
    expect(isAndroidCryptoBridge({ getRandomValues: () => new Uint8Array(0) })).toBe(false);
  });

  it('prefers Android platform backend OVER host globalThis.crypto when registered', async () => {
    const bridge = createMockAndroidBridge();
    const digestSpy = vi.spyOn(bridge, 'digest');

    registerAndroidCryptoBackend(bridge);
    expect(getActiveCryptoBackendSource()).toBe('platform');

    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('abc'));
    expect(toHex(digest)).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
    expect(digestSpy).toHaveBeenCalledTimes(1);
  });

  it('falls back cleanly to host globalThis.crypto when Android bridge is absent', async () => {
    registerAndroidCryptoBackend();
    expect(getActiveCryptoBackendSource()).toBe('host');

    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('abc'));
    expect(toHex(digest)).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
  });

  it('batches 256-byte CSPRNG calls in JS for randomUUID() (1 crossing per 16 UUIDs)', () => {
    const bridge = createMockAndroidBridge();
    const randomSpy = vi.spyOn(bridge, 'getRandomValues');
    registerAndroidCryptoBackend(bridge);

    const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
    const seen = new Set<string>();
    for (let i = 0; i < 16; i++) {
      const id = crypto.randomUUID();
      expect(id).toMatch(uuidRegex);
      seen.add(id);
    }
    expect(seen.size).toBe(16);
    expect(randomSpy).toHaveBeenCalledTimes(1);
    expect(randomSpy).toHaveBeenCalledWith(256);

    const seventeenth = crypto.randomUUID();
    expect(seventeenth).toMatch(uuidRegex);
    expect(randomSpy).toHaveBeenCalledTimes(2);
    expect(randomSpy).toHaveBeenNthCalledWith(2, 256);
  });

  it('executes full SubtleCrypto suite including SHA-256/384/512, constant-time HMAC, AES-GCM, PBKDF2, HKDF, and signed Java byte[] marshaling', async () => {
    const bridge = createMockAndroidBridge({ signedJavaBytes: true });
    const digestSpy = vi.spyOn(bridge, 'digest');
    const hmacVerifySpy = vi.spyOn(bridge, 'hmacVerify');
    const aesEncryptSpy = vi.spyOn(bridge, 'aesGcmEncrypt');
    const pbkdf2Spy = vi.spyOn(bridge, 'pbkdf2DeriveBits');
    const hkdfSpy = vi.spyOn(bridge, 'hkdfDeriveBits');

    registerAndroidCryptoBackend(bridge);

    await withHostCryptoAbsent(async () => {
      expect(getActiveCryptoBackendSource()).toBe('platform');

      const abc = new TextEncoder().encode('abc');
      expect(toHex(await crypto.subtle.digest('SHA-256', abc))).toBe(
        'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
      );
      expect(toHex(await crypto.subtle.digest('SHA-384', abc))).toBe(
        'cb00753f45a35e8bb5a03d699ac65007272c32ab0eded1631a8b605a43ff5bed8086072ba1e7cc2358baeca134c825a7',
      );
      expect(toHex(await crypto.subtle.digest('SHA-512', abc))).toBe(
        'ddaf35a193617abacc417349ae20413112e6fa4e89a97ea20a9eeee64b55d39a2192992a274fc1a836ba3c23a3feebbd454d4423643ce80e2a9ac94fa54ca49f',
      );
      expect(digestSpy).toHaveBeenCalledTimes(3);

      // HMAC sign + constant-time verify (valid + tampered + wrong length)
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

      const tamperedSig = new Uint8Array(sig.slice(0));
      tamperedSig[0] = (tamperedSig[0]! ^ 0x01) & 0xff;
      expect(await crypto.subtle.verify('HMAC', hmacKey, tamperedSig, msg)).toBe(false);
      expect(await crypto.subtle.verify('HMAC', hmacKey, tamperedSig.subarray(0, 16), msg)).toBe(
        false,
      );
      expect(hmacVerifySpy).toHaveBeenCalledTimes(3);

      // AES-GCM encrypt/decrypt with AAD, tagLengthBits passing, and tamper rejection
      const aesKeyBytes = new Uint8Array(32);
      crypto.getRandomValues(aesKeyBytes);
      const iv = new Uint8Array(12);
      crypto.getRandomValues(iv);
      const aad = new TextEncoder().encode('android-jca-aad');
      const aesKey = await crypto.subtle.importKey(
        'raw',
        aesKeyBytes,
        { name: 'AES-GCM' },
        false,
        ['encrypt', 'decrypt'],
      );
      const pt = new TextEncoder().encode('Android JCA/Conscrypt BoringSSL WebCrypto');
      const ct = await crypto.subtle.encrypt(
        { name: 'AES-GCM', iv, additionalData: aad, tagLength: 128 },
        aesKey,
        pt,
      );
      expect(aesEncryptSpy).toHaveBeenCalledWith(
        expect.any(Uint8Array),
        expect.any(Uint8Array),
        expect.any(Uint8Array),
        128,
        expect.any(Uint8Array),
      );
      const dec = await crypto.subtle.decrypt(
        { name: 'AES-GCM', iv, additionalData: aad, tagLength: 128 },
        aesKey,
        ct,
      );
      expect(new TextDecoder().decode(dec)).toBe('Android JCA/Conscrypt BoringSSL WebCrypto');

      // AES-GCM without AAD passes null to bridge
      const ctNoAad = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, aesKey, pt);
      expect(aesEncryptSpy).toHaveBeenLastCalledWith(
        expect.any(Uint8Array),
        expect.any(Uint8Array),
        null,
        128,
        expect.any(Uint8Array),
      );
      const decNoAad = await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, aesKey, ctNoAad);
      expect(new TextDecoder().decode(decNoAad)).toBe('Android JCA/Conscrypt BoringSSL WebCrypto');

      // Tampered ciphertext must reject with OperationError
      const tamperedCt = new Uint8Array(ct.slice(0));
      tamperedCt[tamperedCt.byteLength - 1] = (tamperedCt[tamperedCt.byteLength - 1]! ^ 0xff) & 0xff;
      await expect(
        crypto.subtle.decrypt({ name: 'AES-GCM', iv, additionalData: aad }, aesKey, tamperedCt),
      ).rejects.toMatchObject({ name: 'OperationError' });

      // PBKDF2-HMAC-SHA256 RFC 6070 vector (bitLength = 256)
      const pbkdfKey = await crypto.subtle.importKey(
        'raw',
        new TextEncoder().encode('password'),
        { name: 'PBKDF2' },
        false,
        ['deriveBits', 'deriveKey'],
      );
      const dk = await crypto.subtle.deriveBits(
        { name: 'PBKDF2', hash: 'SHA-256', salt: new TextEncoder().encode('salt'), iterations: 1 },
        pbkdfKey,
        256,
      );
      expect(toHex(dk)).toBe('120fb6cffcf8b32c43e7225256c4f837a86548c92ccc35480805987cb70be17b');
      expect(pbkdf2Spy).toHaveBeenCalledWith(
        'SHA-256',
        expect.any(Uint8Array),
        expect.any(Uint8Array),
        1,
        256,
      );

      // HKDF-SHA256 RFC 5869 test case 3 (bitLength = 336)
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
      expect(hkdfSpy).toHaveBeenCalledWith(
        'SHA-256',
        expect.any(Uint8Array),
        expect.any(Uint8Array),
        expect.any(Uint8Array),
        42 * 8,
      );
    });
  });

  it('handles subarray slices and propagates structured WebCrypto errors', async () => {
    const bridge = createMockAndroidBridge();
    const backend = installAndroidCryptoBackend(bridge);
    expect(getActiveCryptoBackendSource()).toBe('override');

    // Subarray slice with non-zero byteOffset
    const padded = new Uint8Array([0xde, 0xad, 0x61, 0x62, 0x63, 0xbe, 0xef]);
    const slice = padded.subarray(2, 5); // "abc"
    expect(toHex(await backend.subtle.digest('SHA-256', slice))).toBe(
      'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
    );

    // QuotaExceededError from getRandomValues > 65536
    expect(() => crypto.getRandomValues(new Uint8Array(65537))).toThrow(/QuotaExceededError|exceeds/);

    // Missing bridge throws NotSupportedError
    expect(() => createAndroidCryptoBackend()).toThrow(
      /org\.nativescript\.experiment\.webcrypto\.NsAndroidCryptoBridge/,
    );

    // Bridge-level exception is normalized into OperationError
    const failingBridge: AndroidCryptoBridge = {
      ...bridge,
      digest() {
        throw new Error('Conscrypt MessageDigest failure');
      },
    };
    const failingBackend = createAndroidCryptoBackend(failingBridge);
    await expect(
      failingBackend.subtle.digest('SHA-256', new Uint8Array([1, 2, 3])),
    ).rejects.toMatchObject({
      name: 'OperationError',
      message: expect.stringContaining('Conscrypt MessageDigest failure'),
    });
  });

  it('passes non-UTF-8 raw byte PBKDF2 passwords untouched without UTF-8 replacement corruption', async () => {
    const rawPassword = new Uint8Array([0xff, 0xfe, 0x80, 0x00]);
    const salt = new TextEncoder().encode('binary-salt');
    const capturedPasswords: Uint8Array[] = [];

    const bridge = createMockAndroidBridge();
    const basePbkdf2 = bridge.pbkdf2DeriveBits.bind(bridge);
    bridge.pbkdf2DeriveBits = (hashAlg, password, saltBytes, iterations, bitLength) => {
      capturedPasswords.push(password.slice());
      return basePbkdf2(hashAlg, password, saltBytes, iterations, bitLength);
    };

    installAndroidWebCryptoPlatform(bridge);

    const key = await crypto.subtle.importKey('raw', rawPassword, { name: 'PBKDF2' }, false, [
      'deriveBits',
    ]);
    const derived = await crypto.subtle.deriveBits(
      { name: 'PBKDF2', hash: 'SHA-256', salt, iterations: 10 },
      key,
      256,
    );

    expect(capturedPasswords).toHaveLength(1);
    expect(Array.from(capturedPasswords[0]!)).toEqual([0xff, 0xfe, 0x80, 0x00]);

    const expectedExact = pbkdf2Sync(rawPassword, salt, 10, 32, 'sha256');
    expect(toHex(derived)).toBe(toHex(expectedExact));

    // Must NOT match the corrupted UTF-8 replacement-char encoding (U+FFFD U+FFFD U+FFFD NUL)
    const corruptedUtf8 = Buffer.from('\ufffd\ufffd\ufffd\u0000', 'utf8');
    const corruptedDerived = pbkdf2Sync(corruptedUtf8, salt, 10, 32, 'sha256');
    expect(toHex(derived)).not.toBe(toHex(corruptedDerived));
  });

  it('auto-detects globalThis.org.nativescript.experiment.webcrypto.NsAndroidCryptoBridge without manual registration', async () => {
    const origOrg = Reflect.get(globalThis, 'org');
    const bridge = createMockAndroidBridge();
    const digestSpy = vi.spyOn(bridge, 'digest');

    try {
      Object.defineProperty(globalThis, 'org', {
        value: {
          nativescript: {
            experiment: {
              webcrypto: {
                NsAndroidCryptoBridge: bridge,
              },
            },
          },
        },
        writable: true,
        configurable: true,
      });

      expect(getActiveCryptoBackendSource()).toBe('platform');
      const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('abc'));
      expect(toHex(digest)).toBe(
        'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
      );
      expect(digestSpy).toHaveBeenCalledTimes(1);
    } finally {
      if (origOrg === undefined) {
        Reflect.deleteProperty(globalThis, 'org');
      } else {
        Object.defineProperty(globalThis, 'org', {
          value: origOrg,
          writable: true,
          configurable: true,
        });
      }
    }
  });
});
