import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  crypto,
  getActiveCryptoBackendSource,
  getNativeCryptoFallback,
  getPlatformCryptoBackend,
  getRandomValues,
  hasHostWebCrypto,
  randomUUID,
  registerNativeCryptoFallback,
  registerPlatformCryptoBackend,
  setCryptoBackend,
  type CryptoBackend,
  type IntegerTypedArray,
} from '../src/index.js';

function toHex(buf: ArrayBuffer): string {
  return Array.from(new Uint8Array(buf))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function createStubBackend(markerByte: number): CryptoBackend {
  return {
    getRandomValues<T extends IntegerTypedArray>(array: T): T {
      new Uint8Array(array.buffer, array.byteOffset, array.byteLength).fill(markerByte);
      return array;
    },
    subtle: {
      async digest(): Promise<ArrayBuffer> {
        return new Uint8Array([markerByte, markerByte, markerByte, markerByte]).buffer;
      },
      async importKey(_format, _keyData, algorithm, extractable, keyUsages) {
        const name = typeof algorithm === 'string' ? algorithm : algorithm.name;
        return { type: 'secret', extractable, algorithm: { name }, usages: [...keyUsages] };
      },
      async sign(): Promise<ArrayBuffer> {
        return new Uint8Array([markerByte]).buffer;
      },
      async verify(): Promise<boolean> {
        return true;
      },
      async encrypt(): Promise<ArrayBuffer> {
        return new Uint8Array([markerByte]).buffer;
      },
      async decrypt(): Promise<ArrayBuffer> {
        return new Uint8Array([markerByte]).buffer;
      },
    },
  };
}

function createIncrementingStubBackend(startSeed = 1): {
  backend: CryptoBackend;
  getRandomValuesCalls: number[];
} {
  let callIndex = startSeed;
  const getRandomValuesCalls: number[] = [];
  const backend: CryptoBackend = {
    getRandomValues<T extends IntegerTypedArray>(array: T): T {
      const view = new Uint8Array(array.buffer, array.byteOffset, array.byteLength);
      getRandomValuesCalls.push(view.byteLength);
      const salt = (callIndex++ * 37) & 0xff;
      for (let i = 0; i < view.byteLength; i++) {
        view[i] = (i ^ salt) & 0xff;
      }
      return array;
    },
    subtle: createStubBackend(0x11).subtle,
  };
  return { backend, getRandomValuesCalls };
}

function withHostCryptoReplaced<T>(replacement: unknown, fn: () => T): T {
  const desc = Object.getOwnPropertyDescriptor(globalThis, 'crypto');
  Object.defineProperty(globalThis, 'crypto', {
    value: replacement,
    configurable: true,
    writable: true,
  });
  try {
    return fn();
  } finally {
    if (desc) {
      Object.defineProperty(globalThis, 'crypto', desc);
    } else {
      Reflect.deleteProperty(globalThis, 'crypto');
    }
  }
}

const UUID_V4_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

describe('WPT: WebCrypto (getRandomValues, randomUUID, subtle)', () => {
  afterEach(() => {
    setCryptoBackend(undefined);
    registerPlatformCryptoBackend(undefined);
  });

  it('fills integer typed arrays with getRandomValues and enforces quota & type checks', () => {
    const buf = new Uint8Array(32);
    const returned = getRandomValues(buf);
    expect(returned).toBe(buf);
    expect(buf.some((b) => b !== 0)).toBe(true);

    // Float32Array rejected per WebCrypto spec
    expect(() =>
      Reflect.apply(crypto.getRandomValues, crypto, [new Float32Array(4)]),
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
    expect(id1).toMatch(UUID_V4_REGEX);
    expect(id2).toMatch(UUID_V4_REGEX);
    expect(id1).not.toBe(id2);
  });

  it('batches CSPRNG fills (1 native call per 16 UUIDs) and invalidates pool on backend swap', () => {
    const { backend: batchBackend, getRandomValuesCalls } = createIncrementingStubBackend(1);
    registerPlatformCryptoBackend(() => batchBackend);

    const seen = new Set<string>();
    for (let i = 0; i < 16; i++) {
      const id = randomUUID();
      expect(id).toMatch(UUID_V4_REGEX);
      seen.add(id);
    }
    expect(seen.size).toBe(16);
    expect(getRandomValuesCalls).toEqual([256]);

    // 17th UUID triggers the 2nd batched 256-byte CSPRNG refill
    const id17 = randomUUID();
    expect(id17).toMatch(UUID_V4_REGEX);
    expect(seen.has(id17)).toBe(false);
    expect(getRandomValuesCalls).toEqual([256, 256]);

    // Explicit setCryptoBackend swap MUST invalidate the pool immediately (no stale bytes)
    setCryptoBackend(createStubBackend(0x00));
    expect(randomUUID()).toBe('00000000-0000-4000-8000-000000000000');

    setCryptoBackend(createStubBackend(0xff));
    expect(randomUUID()).toBe('ffffffff-ffff-4fff-bfff-ffffffffffff');

    // Clearing explicit override & swapping platform backend MUST also invalidate the pool
    setCryptoBackend(undefined);
    registerPlatformCryptoBackend(() => createStubBackend(0xaa));
    expect(randomUUID()).toBe('aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa');

    registerPlatformCryptoBackend(() => createStubBackend(0x22));
    expect(randomUUID()).toBe('22222222-2222-4222-a222-222222222222');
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

  it('prefers registered native platform backend OVER globalThis.crypto', async () => {
    expect(hasHostWebCrypto()).toBe(true);
    expect(getActiveCryptoBackendSource()).toBe('host');

    const factory = vi.fn(() => createStubBackend(0xaa));
    registerPlatformCryptoBackend(factory);
    expect(getPlatformCryptoBackend()).toBe(factory);
    expect(getNativeCryptoFallback()).toBe(factory);

    expect(getActiveCryptoBackendSource()).toBe('platform');
    expect(factory).toHaveBeenCalledTimes(1);

    const out = new Uint8Array(4);
    getRandomValues(out);
    expect(Array.from(out)).toEqual([0xaa, 0xaa, 0xaa, 0xaa]);

    const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('abc'));
    expect(toHex(hash)).toBe('aaaaaaaa');
    // Lazy singleton factory should only be called once
    expect(factory).toHaveBeenCalledTimes(1);
  });

  it('falls back cleanly to globalThis.crypto when platform backend is unregistered or unavailable', async () => {
    expect(hasHostWebCrypto()).toBe(true);
    expect(getActiveCryptoBackendSource()).toBe('host');

    // Registered platform factory returning undefined (e.g. native library not loaded)
    const unavailableFactory = vi.fn(() => undefined);
    registerNativeCryptoFallback(unavailableFactory);

    expect(getActiveCryptoBackendSource()).toBe('host');
    expect(unavailableFactory).toHaveBeenCalledTimes(1);

    const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('abc'));
    expect(toHex(hash)).toBe(
      'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
    );
    expect(unavailableFactory).toHaveBeenCalledTimes(1);
  });

  it('honors explicit setCryptoBackend() override above both platform backend and globalThis.crypto', async () => {
    const platformFactory = vi.fn(() => createStubBackend(0xaa));
    registerPlatformCryptoBackend(platformFactory);
    setCryptoBackend(createStubBackend(0x5a));

    expect(getActiveCryptoBackendSource()).toBe('override');

    const buf = new Uint8Array(8);
    getRandomValues(buf);
    expect(Array.from(buf)).toEqual([0x5a, 0x5a, 0x5a, 0x5a, 0x5a, 0x5a, 0x5a, 0x5a]);

    const digest = await crypto.subtle.digest('SHA-256', new Uint8Array([1]));
    expect(toHex(digest)).toBe('5a5a5a5a');
    expect(platformFactory).not.toHaveBeenCalled();
  });

  it('throws NotSupportedError when override, platform backend, and host WebCrypto are all absent', () => {
    withHostCryptoReplaced(undefined, () => {
      expect(hasHostWebCrypto()).toBe(false);
      expect(getActiveCryptoBackendSource()).toBe('none');

      let caught: unknown;
      try {
        getRandomValues(new Uint8Array(4));
      } catch (err) {
        caught = err;
      }
      expect(caught).toBeInstanceOf(Error);
      expect((caught as Error).name).toBe('NotSupportedError');
    });
  });
});
