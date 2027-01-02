export interface TextEncoderEncodeIntoResult {
  read: number;
  written: number;
}

export interface TextDecoderOptions {
  fatal?: boolean | undefined;
  ignoreBOM?: boolean | undefined;
}

export interface TextDecodeOptions {
  stream?: boolean | undefined;
}

function toUint8Array(input?: ArrayBufferView | ArrayBuffer): Uint8Array {
  if (input === undefined) {
    return new Uint8Array(0);
  }
  if (input instanceof Uint8Array) {
    return input;
  }
  if (input instanceof ArrayBuffer) {
    return new Uint8Array(input);
  }
  if (ArrayBuffer.isView(input)) {
    return new Uint8Array(input.buffer, input.byteOffset, input.byteLength);
  }
  throw new TypeError("Failed to execute 'decode' on 'TextDecoder': input is not an ArrayBuffer or ArrayBufferView.");
}

export class TextEncoder {
  readonly encoding = 'utf-8';

  encode(input = ''): Uint8Array {
    const str = String(input);
    const out: number[] = [];
    for (let i = 0; i < str.length; i++) {
      let codePoint = str.charCodeAt(i);
      if (codePoint >= 0xd800 && codePoint <= 0xdbff) {
        if (i + 1 < str.length) {
          const low = str.charCodeAt(i + 1);
          if (low >= 0xdc00 && low <= 0xdfff) {
            codePoint = ((codePoint - 0xd800) << 10) + (low - 0xdc00) + 0x10000;
            i++;
          } else {
            codePoint = 0xfffd;
          }
        } else {
          codePoint = 0xfffd;
        }
      } else if (codePoint >= 0xdc00 && codePoint <= 0xdfff) {
        codePoint = 0xfffd;
      }

      if (codePoint <= 0x7f) {
        out.push(codePoint);
      } else if (codePoint <= 0x7ff) {
        out.push(0xc0 | (codePoint >> 6), 0x80 | (codePoint & 0x3f));
      } else if (codePoint <= 0xffff) {
        out.push(
          0xe0 | (codePoint >> 12),
          0x80 | ((codePoint >> 6) & 0x3f),
          0x80 | (codePoint & 0x3f),
        );
      } else {
        out.push(
          0xf0 | (codePoint >> 18),
          0x80 | ((codePoint >> 12) & 0x3f),
          0x80 | ((codePoint >> 6) & 0x3f),
          0x80 | (codePoint & 0x3f),
        );
      }
    }
    return new Uint8Array(out);
  }

  encodeInto(source: string, destination: Uint8Array): TextEncoderEncodeIntoResult {
    const str = String(source);
    let read = 0;
    let written = 0;
    const destLen = destination.length;

    for (let i = 0; i < str.length; i++) {
      let codePoint = str.charCodeAt(i);
      let codeUnits = 1;
      if (codePoint >= 0xd800 && codePoint <= 0xdbff) {
        if (i + 1 < str.length) {
          const low = str.charCodeAt(i + 1);
          if (low >= 0xdc00 && low <= 0xdfff) {
            codePoint = ((codePoint - 0xd800) << 10) + (low - 0xdc00) + 0x10000;
            codeUnits = 2;
          } else {
            codePoint = 0xfffd;
          }
        } else {
          codePoint = 0xfffd;
        }
      } else if (codePoint >= 0xdc00 && codePoint <= 0xdfff) {
        codePoint = 0xfffd;
      }

      const needed =
        codePoint <= 0x7f ? 1 : codePoint <= 0x7ff ? 2 : codePoint <= 0xffff ? 3 : 4;
      if (written + needed > destLen) {
        break;
      }

      if (needed === 1) {
        destination[written++] = codePoint;
      } else if (needed === 2) {
        destination[written++] = 0xc0 | (codePoint >> 6);
        destination[written++] = 0x80 | (codePoint & 0x3f);
      } else if (needed === 3) {
        destination[written++] = 0xe0 | (codePoint >> 12);
        destination[written++] = 0x80 | ((codePoint >> 6) & 0x3f);
        destination[written++] = 0x80 | (codePoint & 0x3f);
      } else {
        destination[written++] = 0xf0 | (codePoint >> 18);
        destination[written++] = 0x80 | ((codePoint >> 12) & 0x3f);
        destination[written++] = 0x80 | ((codePoint >> 6) & 0x3f);
        destination[written++] = 0x80 | (codePoint & 0x3f);
      }

      read += codeUnits;
      if (codeUnits === 2) {
        i++;
      }
    }

    return { read, written };
  }
}

type SupportedEncoding = 'utf-8' | 'utf-16le' | 'utf-16be' | 'windows-1252';

function normalizeEncodingLabel(label: string): SupportedEncoding {
  const normalized = label.trim().toLowerCase();
  switch (normalized) {
    case 'utf-8':
    case 'utf8':
    case 'unicode-1-1-utf-8':
      return 'utf-8';
    case 'utf-16':
    case 'utf-16le':
    case 'ucs-2':
      return 'utf-16le';
    case 'utf-16be':
      return 'utf-16be';
    case 'latin1':
    case 'iso-8859-1':
    case 'ascii':
    case 'us-ascii':
    case 'windows-1252':
      return 'windows-1252';
    default:
      throw new RangeError(`The encoding label provided ('${label}') is invalid.`);
  }
}

export class TextDecoder {
  readonly encoding: string;
  readonly fatal: boolean;
  readonly ignoreBOM: boolean;

  private readonly _encodingKind: SupportedEncoding;
  private _pendingBytes: number[] = [];
  private _bomSeen = false;

  constructor(label = 'utf-8', options: TextDecoderOptions = {}) {
    this._encodingKind = normalizeEncodingLabel(String(label));
    this.encoding = this._encodingKind;
    this.fatal = Boolean(options.fatal);
    this.ignoreBOM = Boolean(options.ignoreBOM);
  }

  decode(input?: ArrayBufferView | ArrayBuffer, options: TextDecodeOptions = {}): string {
    const stream = Boolean(options.stream);
    const bytes = toUint8Array(input);

    let result: string;
    if (this._encodingKind === 'utf-8') {
      result = this._decodeUtf8(bytes, stream);
    } else if (this._encodingKind === 'windows-1252') {
      result = this._decodeLatin1(bytes);
    } else {
      result = this._decodeUtf16(bytes, this._encodingKind === 'utf-16be', stream);
    }

    if (!stream) {
      this._pendingBytes = [];
      this._bomSeen = false;
    }

    return result;
  }

  private _decodeLatin1(bytes: Uint8Array): string {
    let out = '';
    for (let i = 0; i < bytes.length; i++) {
      out += String.fromCharCode(bytes[i]!);
    }
    return out;
  }

  private _decodeUtf16(bytes: Uint8Array, bigEndian: boolean, stream: boolean): string {
    const combined = this._pendingBytes.length > 0
      ? new Uint8Array([...this._pendingBytes, ...bytes])
      : bytes;
    this._pendingBytes = [];

    const pairCount = Math.floor(combined.length / 2);
    const hasLeftover = combined.length % 2 === 1;
    if (hasLeftover) {
      if (stream) {
        this._pendingBytes = [combined[combined.length - 1]!];
      } else if (this.fatal) {
        throw new TypeError('The encoded data was not valid for encoding utf-16');
      }
    }

    let out = '';
    for (let i = 0; i < pairCount * 2; i += 2) {
      const b0 = combined[i]!;
      const b1 = combined[i + 1]!;
      const unit = bigEndian ? (b0 << 8) | b1 : b0 | (b1 << 8);
      if (i === 0 && !this._bomSeen && !this.ignoreBOM && unit === 0xfeff) {
        this._bomSeen = true;
        continue;
      }
      this._bomSeen = true;
      out += String.fromCharCode(unit);
    }

    if (hasLeftover && !stream) {
      out += '\uFFFD';
    }
    return out;
  }

  private _decodeUtf8(input: Uint8Array, stream: boolean): string {
    const bytes = this._pendingBytes.length > 0
      ? new Uint8Array([...this._pendingBytes, ...input])
      : input;
    this._pendingBytes = [];

    let out = '';
    let i = 0;
    const len = bytes.length;

    const handleInvalid = (): string => {
      if (this.fatal) {
        this._pendingBytes = [];
        this._bomSeen = false;
        throw new TypeError('The encoded data was not valid for encoding utf-8');
      }
      return '\uFFFD';
    };

    while (i < len) {
      const b0 = bytes[i]!;

      if (b0 <= 0x7f) {
        out += String.fromCharCode(b0);
        i++;
        continue;
      }

      let expectedLen = 0;
      let lowerBoundary = 0x80;
      let upperBoundary = 0xbf;
      let codePoint = 0;

      if (b0 >= 0xc2 && b0 <= 0xdf) {
        expectedLen = 2;
        codePoint = b0 & 0x1f;
      } else if (b0 >= 0xe0 && b0 <= 0xef) {
        expectedLen = 3;
        codePoint = b0 & 0x0f;
        if (b0 === 0xe0) lowerBoundary = 0xa0;
        if (b0 === 0xed) upperBoundary = 0x9f;
      } else if (b0 >= 0xf0 && b0 <= 0xf4) {
        expectedLen = 4;
        codePoint = b0 & 0x07;
        if (b0 === 0xf0) lowerBoundary = 0x90;
        if (b0 === 0xf4) upperBoundary = 0x8f;
      } else {
        out += handleInvalid();
        i++;
        continue;
      }

      if (i + expectedLen > len) {
        // Check if available continuation bytes are already invalid
        let validPrefix = true;
        for (let k = 1; i + k < len; k++) {
          const bk = bytes[i + k]!;
          const min = k === 1 ? lowerBoundary : 0x80;
          const max = k === 1 ? upperBoundary : 0xbf;
          if (bk < min || bk > max) {
            validPrefix = false;
            break;
          }
        }
        if (validPrefix && stream) {
          for (let k = i; k < len; k++) {
            this._pendingBytes.push(bytes[k]!);
          }
          break;
        }
        out += handleInvalid();
        i++;
        continue;
      }

      let valid = true;
      for (let k = 1; k < expectedLen; k++) {
        const bk = bytes[i + k]!;
        const min = k === 1 ? lowerBoundary : 0x80;
        const max = k === 1 ? upperBoundary : 0xbf;
        if (bk < min || bk > max) {
          valid = false;
          i += k;
          break;
        }
        codePoint = (codePoint << 6) | (bk & 0x3f);
      }

      if (!valid) {
        out += handleInvalid();
        continue;
      }

      i += expectedLen;
      if (codePoint === 0xfeff && !this._bomSeen && out.length === 0 && !this.ignoreBOM) {
        this._bomSeen = true;
        continue;
      }
      this._bomSeen = true;
      out += String.fromCodePoint(codePoint);
    }

    return out;
  }
}
