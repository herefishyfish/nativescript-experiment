import { describe, expect, it } from 'vitest';
import { TextDecoder, TextEncoder } from '../src/index.js';

describe('WPT: TextEncoder & TextDecoder', () => {
  it('encodes ASCII, multi-byte UTF-8, emoji surrogate pairs, and lone surrogates', () => {
    const encoder = new TextEncoder();
    expect(encoder.encoding).toBe('utf-8');

    const ascii = encoder.encode('Hello');
    expect(Array.from(ascii)).toEqual([72, 101, 108, 108, 111]);

    const emoji = encoder.encode('A€🚀');
    expect(Array.from(emoji)).toEqual([
      0x41, // A
      0xe2, 0x82, 0xac, // €
      0xf0, 0x9f, 0x9a, 0x80, // 🚀
    ]);

    // Lone high surrogate becomes U+FFFD (EF BF BD)
    const lone = encoder.encode('\uD800');
    expect(Array.from(lone)).toEqual([0xef, 0xbf, 0xbd]);

    const dest = new Uint8Array(5);
    const res = encoder.encodeInto('A€🚀', dest);
    expect(res).toEqual({ read: 2, written: 4 });
    expect(Array.from(dest.subarray(0, 4))).toEqual([0x41, 0xe2, 0x82, 0xac]);
  });

  it('decodes UTF-8, handles BOM, fatal errors, and streaming split multi-byte characters', () => {
    const decoder = new TextDecoder();
    expect(decoder.encoding).toBe('utf-8');

    // UTF-8 BOM stripped by default
    const withBom = new Uint8Array([0xef, 0xbb, 0xbf, 0x48, 0x69]);
    expect(decoder.decode(withBom)).toBe('Hi');

    const keepBom = new TextDecoder('utf-8', { ignoreBOM: true });
    expect(keepBom.decode(withBom)).toBe('\uFEFFHi');

    // Streaming split of 🚀 (F0 9F 9A 80) across 2 chunks
    const streamDecoder = new TextDecoder();
    const part1 = streamDecoder.decode(new Uint8Array([0x41, 0xf0, 0x9f]), { stream: true });
    const part2 = streamDecoder.decode(new Uint8Array([0x9a, 0x80, 0x42]), { stream: false });
    expect(part1 + part2).toBe('A🚀B');

    // Invalid UTF-8 replacement vs fatal mode
    const invalid = new Uint8Array([0xff, 0x41]);
    expect(decoder.decode(invalid)).toBe('\uFFFDA');

    const fatalDecoder = new TextDecoder('utf-8', { fatal: true });
    expect(() => fatalDecoder.decode(invalid)).toThrow(TypeError);

    // UTF-16LE support
    const utf16 = new TextDecoder('utf-16le');
    expect(utf16.decode(new Uint8Array([0x48, 0x00, 0x69, 0x00]))).toBe('Hi');
  });
});
