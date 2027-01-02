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
  WINDOWS_CRYPTO_LIBRARY,
  WINDOWS_CRYPTO_PROVIDER,
  createWindowsCryptoBackend,
  registerWindowsCryptoBackend,
  resolveWindowsCryptoBindings,
  type WindowsCryptoBindings,
} from '../src/index.js';

function nodeAlg(alg: NativeHashAlgorithm): string {
  return alg.toLowerCase().replace('-', '');
}

function toHex(buf: ArrayBuffer): string {
  return Array.from(new Uint8Array(buf))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function createMockWindowsBindings(): WindowsCryptoBindings {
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

describe('@ns-experiment/web-crypto-windows (Win32 BCrypt CNG bridge)', () => {
  afterEach(() => {
    setCryptoBackend(undefined);
    registerPlatformCryptoBackend(undefined);
  });

  it('exposes Win32 BCrypt CNG library metadata', () => {
    expect(WINDOWS_CRYPTO_LIBRARY).toBe('NsWebCryptoWindows.dll');
    expect(WINDOWS_CRYPTO_PROVIDER).toContain('BCrypt CNG');
    expect(resolveWindowsCryptoBindings({})).toBeUndefined();
  });

  it('prefers Windows BCrypt CNG backend OVER host globalThis.crypto when registered', async () => {
    const bindings = createMockWindowsBindings();
    const spy = vi.spyOn(bindings, 'digest');
    registerWindowsCryptoBackend(bindings);

    expect(getActiveCryptoBackendSource()).toBe('platform');
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('abc'));
    expect(toHex(digest)).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
    expect(spy).toHaveBeenCalledTimes(1);
  });

  it('falls back cleanly to host globalThis.crypto when Windows bindings are absent', async () => {
    registerWindowsCryptoBackend();
    expect(getActiveCryptoBackendSource()).toBe('host');

    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('abc'));
    expect(toHex(digest)).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
  });

  it('executes BCrypt CNG platform backend operations (including when host lacks WebCrypto)', async () => {
    const bindings = createMockWindowsBindings();
    registerWindowsCryptoBackend(bindings);

    await withHostCryptoAbsent(async () => {
      expect(getActiveCryptoBackendSource()).toBe('platform');
      const sha384 = await crypto.subtle.digest('SHA-384', new TextEncoder().encode('abc'));
      expect(toHex(sha384)).toBe(
        'cb00753f45a35e8bb5a03d699ac65007272c32ab0eded1631a8b605a43ff5bed8086072ba1e7cc2358baeca134c825a7',
      );

      const key = await crypto.subtle.importKey(
        'raw',
        new TextEncoder().encode('bcrypt-hmac-secret'),
        { name: 'HMAC', hash: 'SHA-256' },
        false,
        ['sign', 'verify'],
      );
      const data = new TextEncoder().encode('win32-cng-test');
      const sig = await crypto.subtle.sign('HMAC', key, data);
      expect(await crypto.subtle.verify('HMAC', key, sig, data)).toBe(true);
      expect(await crypto.subtle.verify('HMAC', key, sig, new TextEncoder().encode('tampered'))).toBe(false);

      const aesKeyBytes = new Uint8Array(16);
      crypto.getRandomValues(aesKeyBytes);
      const iv = new Uint8Array(12);
      crypto.getRandomValues(iv);
      const aesKey = await crypto.subtle.importKey('raw', aesKeyBytes, { name: 'AES-GCM' }, false, ['encrypt', 'decrypt']);
      const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, aesKey, new TextEncoder().encode('BCrypt AES-GCM'));
      const dec = await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, aesKey, ct);
      expect(new TextDecoder().decode(dec)).toBe('BCrypt AES-GCM');
    });
  });

  it('throws NotSupportedError when native bindings are missing', () => {
    expect(() => createWindowsCryptoBackend()).toThrow(/Windows BCrypt CNG crypto bindings/);
  });
});
