import { createCipheriv, createDecipheriv, createHash, createHmac, hkdfSync, pbkdf2Sync, randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  crypto,
  getActiveCryptoBackendSource,
  registerPlatformCryptoBackend,
  setCryptoBackend,
  type NativeHashAlgorithm,
} from '@ns-experiment/web-crypto';
import {
  LINUX_CRYPTO_LIBRARY,
  LINUX_OPENSSL_SONAMES,
  createLinuxCryptoBackend,
  registerLinuxCryptoBackend,
  resolveLinuxCryptoBindings,
  type LinuxCryptoBindings,
} from '../src/index.js';

function nodeAlg(alg: NativeHashAlgorithm): string {
  return alg.toLowerCase().replace('-', '');
}

function toHex(buf: ArrayBuffer): string {
  return Array.from(new Uint8Array(buf))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function createMockLinuxBindings(usingOpenSsl = true): LinuxCryptoBindings {
  return {
    usingOpenSsl,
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

describe('@ns-experiment/web-crypto-linux (OpenSSL dlopen + C11 fallback bridge)', () => {
  afterEach(() => {
    setCryptoBackend(undefined);
    registerPlatformCryptoBackend(undefined);
  });

  it('exposes Linux shared library and OpenSSL SONAME metadata', () => {
    expect(LINUX_CRYPTO_LIBRARY).toBe('libNsWebCryptoLinux.so');
    expect(LINUX_OPENSSL_SONAMES).toContain('libcrypto.so.3');
    expect(resolveLinuxCryptoBindings({})).toBeUndefined();
  });

  it('prefers Linux OpenSSL/POSIX backend OVER host globalThis.crypto when registered', async () => {
    const bindings = createMockLinuxBindings(true);
    const spy = vi.spyOn(bindings, 'digest');
    registerLinuxCryptoBackend(bindings);

    expect(getActiveCryptoBackendSource()).toBe('platform');
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('abc'));
    expect(toHex(digest)).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
    expect(spy).toHaveBeenCalledTimes(1);
  });

  it('falls back cleanly to host globalThis.crypto when Linux bindings are absent', async () => {
    registerLinuxCryptoBackend();
    expect(getActiveCryptoBackendSource()).toBe('host');

    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('abc'));
    expect(toHex(digest)).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
  });

  it('activates OpenSSL/POSIX platform backend (including when host lacks WebCrypto)', async () => {
    const bindings = createMockLinuxBindings(false);
    registerLinuxCryptoBackend(bindings);

    await withHostCryptoAbsent(async () => {
      expect(getActiveCryptoBackendSource()).toBe('platform');
      const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('abc'));
      expect(toHex(digest)).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');

      const hkdfKey = await crypto.subtle.importKey(
        'raw',
        new Uint8Array(22).fill(0x0b),
        { name: 'HKDF' },
        false,
        ['deriveBits'],
      );
      const salt = new Uint8Array([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
      const info = new Uint8Array([0xf0, 0xf1, 0xf2, 0xf3, 0xf4, 0xf5, 0xf6, 0xf7, 0xf8, 0xf9]);
      const okm = await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info }, hkdfKey, 42 * 8);
      expect(toHex(okm)).toBe(
        '3cb25f25faacd57a90434f64d0362f2a2d2d0a90cf1a5a4c5db02d56ecc4c5bf34007208d5b887185865',
      );

      const aesKeyBytes = new Uint8Array(32);
      crypto.getRandomValues(aesKeyBytes);
      const iv = new Uint8Array(12);
      crypto.getRandomValues(iv);
      const aesKey = await crypto.subtle.importKey('raw', aesKeyBytes, { name: 'AES-GCM' }, false, ['encrypt', 'decrypt']);
      const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, aesKey, new TextEncoder().encode('Linux OpenSSL EVP'));
      const dec = await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, aesKey, ct);
      expect(new TextDecoder().decode(dec)).toBe('Linux OpenSSL EVP');
    });
  });

  it('throws NotSupportedError when bindings are missing', () => {
    expect(() => createLinuxCryptoBackend()).toThrow(/Linux OpenSSL\/POSIX crypto bindings/);
  });

  it('guards every OpenSSL EVP/HMAC/PBKDF2 int-length cast against INT_MAX overflow in NsWebCryptoLinux.cpp', () => {
    const dir = path.dirname(fileURLToPath(import.meta.url));
    const cppPath = path.resolve(dir, '../platforms/linux/src/NsWebCryptoLinux.cpp');
    const cpp = readFileSync(cppPath, 'utf8');
    expect(cpp).toContain('#include <climits>');
    expect(cpp).toContain('size <= static_cast<size_t>(INT_MAX)');
    expect(cpp).toContain('!fits_openssl_int(key_len)');
    expect(cpp).toContain('!fits_openssl_int(password_len)');
    expect(cpp).toContain('!fits_openssl_int(plaintext_len)');
    expect(cpp).toContain('!fits_openssl_int(ciphertext_len)');
  });
});
