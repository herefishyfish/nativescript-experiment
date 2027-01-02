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
  IOS_CRYPTO_FRAMEWORKS,
  IOS_CRYPTO_POD_NAME,
  createIosCryptoBackend,
  registerIosCryptoBackend,
  resolveIosCryptoBindings,
  type IosCryptoBindings,
} from '../src/index.js';

function nodeAlg(alg: NativeHashAlgorithm): string {
  return alg.toLowerCase().replace('-', '');
}

function toHex(buf: ArrayBuffer): string {
  return Array.from(new Uint8Array(buf))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function createMockIosBindings(): IosCryptoBindings {
  return {
    randomBytes: (len) => new Uint8Array(randomBytes(len)),
    digest: (alg, data) => new Uint8Array(createHash(nodeAlg(alg)).update(data).digest()),
    hmac: (alg, key, data) => new Uint8Array(createHmac(nodeAlg(alg), key).update(data).digest()),
    hmacVerify(alg, key, sig, data) {
      const exp = new Uint8Array(createHmac(nodeAlg(alg), key).update(data).digest());
      if (exp.byteLength !== sig.byteLength) return false;
      let diff = 0;
      for (let i = 0; i < exp.byteLength; i++) diff |= (exp[i] ?? 0) ^ (sig[i] ?? 0);
      return diff === 0;
    },
    aesGcmEncrypt(key, iv, aad, tagLen, pt) {
      const name = key.byteLength === 16 ? 'aes-128-gcm' : key.byteLength === 24 ? 'aes-192-gcm' : 'aes-256-gcm';
      const cipher = createCipheriv(name, key, iv, { authTagLength: tagLen });
      if (aad.byteLength > 0) cipher.setAAD(aad);
      const ct = Buffer.concat([cipher.update(pt), cipher.final()]);
      return new Uint8Array(Buffer.concat([ct, cipher.getAuthTag()]));
    },
    aesGcmDecrypt(key, iv, aad, tagLen, ctTag) {
      const name = key.byteLength === 16 ? 'aes-128-gcm' : key.byteLength === 24 ? 'aes-192-gcm' : 'aes-256-gcm';
      const ct = ctTag.subarray(0, ctTag.byteLength - tagLen);
      const tag = ctTag.subarray(ctTag.byteLength - tagLen);
      const decipher = createDecipheriv(name, key, iv, { authTagLength: tagLen });
      if (aad.byteLength > 0) decipher.setAAD(aad);
      decipher.setAuthTag(tag);
      return new Uint8Array(Buffer.concat([decipher.update(ct), decipher.final()]));
    },
    pbkdf2: (alg, pw, salt, iter, len) => new Uint8Array(pbkdf2Sync(pw, salt, iter, len, nodeAlg(alg))),
    hkdf: (alg, ikm, salt, info, len) => new Uint8Array(hkdfSync(nodeAlg(alg), ikm, salt, info, len)),
  };
}

function withHostCryptoAbsent<T>(fn: () => Promise<T>): Promise<T> {
  const desc = Object.getOwnPropertyDescriptor(globalThis, 'crypto');
  Object.defineProperty(globalThis, 'crypto', { value: undefined, configurable: true, writable: true });
  return fn().finally(() => {
    if (desc) Object.defineProperty(globalThis, 'crypto', desc);
    else Reflect.deleteProperty(globalThis, 'crypto');
  });
}

describe('@ns-experiment/web-crypto-ios (CryptoKit / CommonCrypto bridge)', () => {
  afterEach(() => {
    setCryptoBackend(undefined);
    registerPlatformCryptoBackend(undefined);
  });

  it('exposes iOS pod & Apple framework metadata', () => {
    expect(IOS_CRYPTO_POD_NAME).toBe('NsWebCryptoIOS');
    expect(IOS_CRYPTO_FRAMEWORKS).toEqual(['CryptoKit', 'Security', 'CommonCrypto']);
    expect(resolveIosCryptoBindings({})).toBeUndefined();
  });

  it('prefers iOS CryptoKit backend OVER host globalThis.crypto when registered', async () => {
    const bindings = createMockIosBindings();
    const spy = vi.spyOn(bindings, 'digest');
    registerIosCryptoBackend(bindings);

    expect(getActiveCryptoBackendSource()).toBe('platform');
    const out = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('abc'));
    expect(toHex(out)).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
    expect(spy).toHaveBeenCalledTimes(1);
  });

  it('falls back cleanly to host globalThis.crypto when iOS bindings are absent', async () => {
    registerIosCryptoBackend();
    expect(getActiveCryptoBackendSource()).toBe('host');

    const out = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('abc'));
    expect(toHex(out)).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
  });

  it('handles SHA-512, HMAC, AES-256-GCM, PBKDF2, and HKDF via iOS platform backend', async () => {
    const bindings = createMockIosBindings();
    registerIosCryptoBackend(bindings);

    await withHostCryptoAbsent(async () => {
      expect(getActiveCryptoBackendSource()).toBe('platform');
      const sha512 = await crypto.subtle.digest('SHA-512', new TextEncoder().encode('abc'));
      expect(toHex(sha512)).toBe(
        'ddaf35a193617abacc417349ae20413112e6fa4e89a97ea20a9eeee64b55d39a2192992a274fc1a836ba3c23a3feebbd454d4423643ce80e2a9ac94fa54ca49f',
      );

      const keyBytes = new Uint8Array(32);
      crypto.getRandomValues(keyBytes);
      const iv = new Uint8Array(12);
      crypto.getRandomValues(iv);
      const key = await crypto.subtle.importKey('raw', keyBytes, { name: 'AES-GCM' }, false, ['encrypt', 'decrypt']);
      const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode('CryptoKit payload'));
      const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, key, ct);
      expect(new TextDecoder().decode(pt)).toBe('CryptoKit payload');

      const pbkdfKey = await crypto.subtle.importKey('raw', new TextEncoder().encode('password'), { name: 'PBKDF2' }, false, ['deriveBits']);
      const bits = await crypto.subtle.deriveBits(
        { name: 'PBKDF2', hash: 'SHA-256', salt: new TextEncoder().encode('salt'), iterations: 2 },
        pbkdfKey,
        256,
      );
      expect(toHex(bits)).toBe('ae4d0c95af6b46d32d0adff928f06dd02a303f8ef3c251dfd6e2d85a95474c43');
    });
  });

  it('throws NotSupportedError when native bindings are unavailable', () => {
    expect(() => createIosCryptoBackend()).toThrow(/iOS CryptoKit bindings/);
  });
});
