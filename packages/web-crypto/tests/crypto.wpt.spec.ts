import { afterEach, describe, expect, it } from 'vitest';
import {
  crypto,
  getRandomValues,
  randomUUID,
  setCryptoBackend,
} from '../src/index.js';

function toHex(buf: ArrayBuffer): string {
  return Array.from(new Uint8Array(buf))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

describe('WPT: WebCrypto (getRandomValues, randomUUID, subtle)', () => {
  afterEach(() => {
    setCryptoBackend(undefined);
  });

  it('fills integer typed arrays with getRandomValues and enforces quota & type checks', () => {
    const buf = new Uint8Array(32);
    const returned = getRandomValues(buf);
    expect(returned).toBe(buf);
    expect(buf.some((b) => b !== 0)).toBe(true);

    // Float32Array rejected per WebCrypto spec
    expect(() =>
      crypto.getRandomValues(new Float32Array(4) as unknown as Uint8Array),
    ).toThrow(/integer typed array/);

    // > 65536 bytes throws QuotaExceededError
    let quotaErr: unknown;
    try {
      crypto.getRandomValues(new Uint8Array(65537));
    } catch (err) {
      quotaErr = err;
    }
    expect(quotaErr).toBeInstanceOf(Error);
    expect((quotaErr as Error).name).toBe('QuotaExceededError');
  });

  it('generates RFC 4122 v4 UUIDs via randomUUID()', () => {
    const id1 = randomUUID();
    const id2 = randomUUID();
    const uuidV4Regex =
      /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
    expect(id1).toMatch(uuidV4Regex);
    expect(id2).toMatch(uuidV4Regex);
    expect(id1).not.toBe(id2);
  });

  it('computes SHA-256 digest matching NIST test vector', async () => {
    const data = new TextEncoder().encode('abc');
    const hash = await crypto.subtle.digest('SHA-256', data);
    expect(toHex(hash)).toBe(
      'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
    );
  });

  it('supports HMAC importKey, sign, and verify', async () => {
    const rawKey = new TextEncoder().encode('super-secret-key');
    const key = await crypto.subtle.importKey(
      'raw',
      rawKey,
      { name: 'HMAC', hash: 'SHA-256' },
      false,
      ['sign', 'verify'],
    );

    const payload = new TextEncoder().encode('hello nativescript experiment');
    const signature = await crypto.subtle.sign('HMAC', key, payload);
    expect(signature.byteLength).toBe(32);

    const valid = await crypto.subtle.verify('HMAC', key, signature, payload);
    expect(valid).toBe(true);

    const tampered = new TextEncoder().encode('hello nativescript experiment!');
    const invalid = await crypto.subtle.verify('HMAC', key, signature, tampered);
    expect(invalid).toBe(false);
  });

  it('supports AES-GCM importKey, encrypt, and decrypt round-trip', async () => {
    const keyBytes = new Uint8Array(32);
    crypto.getRandomValues(keyBytes);
    const iv = new Uint8Array(12);
    crypto.getRandomValues(iv);

    const key = await crypto.subtle.importKey(
      'raw',
      keyBytes,
      { name: 'AES-GCM' },
      false,
      ['encrypt', 'decrypt'],
    );

    const plaintext = new TextEncoder().encode('Zero-overhead WinterTC crypto');
    const ciphertext = await crypto.subtle.encrypt(
      { name: 'AES-GCM', iv },
      key,
      plaintext,
    );
    expect(ciphertext.byteLength).toBeGreaterThan(plaintext.byteLength);

    const decrypted = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv },
      key,
      ciphertext,
    );
    expect(new TextDecoder().decode(decrypted)).toBe('Zero-overhead WinterTC crypto');
  });
});
