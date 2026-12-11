import { getKnownColor, isKnownName, knownColors } from './known-colors.js';

export { knownColors };

export interface IColor {
  readonly a: number;
  readonly r: number;
  readonly g: number;
  readonly b: number;
  readonly argb: number;
  readonly hex: string;
  readonly name: string | undefined;
  equals(value: IColor | null | undefined): boolean;
}

const HEX_REGEX = /^#(?:[0-9a-f]{3}|[0-9a-f]{4}|[0-9a-f]{6}|[0-9a-f]{8})$/i;
const RGB_COMMA_REGEX = /^rgba?\(\s*([+-]?\d*\.?\d+%?)\s*,\s*([+-]?\d*\.?\d+%?)\s*,\s*([+-]?\d*\.?\d+%?)(?:\s*,\s*([+-]?\d*\.?\d+%?))?\s*\)$/i;
const RGB_SPACE_REGEX = /^rgba?\(\s*([+-]?\d*\.?\d+%?)\s+([+-]?\d*\.?\d+%?)\s+([+-]?\d*\.?\d+%?)(?:\s*\/\s*([+-]?\d*\.?\d+%?))?\s*\)$/i;
const HSL_COMMA_REGEX = /^hsla?\(\s*([+-]?\d*\.?\d+(?:deg|rad|grad|turn)?)\s*,\s*([+-]?\d*\.?\d+%)\s*,\s*([+-]?\d*\.?\d+%)(?:\s*,\s*([+-]?\d*\.?\d+%?))?\s*\)$/i;
const HSL_SPACE_REGEX = /^hsla?\(\s*([+-]?\d*\.?\d+(?:deg|rad|grad|turn)?)\s+([+-]?\d*\.?\d+%)\s+([+-]?\d*\.?\d+%)(?:\s*\/\s*([+-]?\d*\.?\d+%?))?\s*\)$/i;

function clampByte(n: number): number {
  if (!Number.isFinite(n)) return 0;
  return Math.max(0, Math.min(255, Math.round(n)));
}

function packArgb(a: number, r: number, g: number, b: number): number {
  return (
    ((clampByte(a) << 24) |
      (clampByte(r) << 16) |
      (clampByte(g) << 8) |
      clampByte(b)) >>>
    0
  );
}

function parseRgbChannel(token: string): number {
  if (token.endsWith('%')) {
    return clampByte((parseFloat(token.slice(0, -1)) / 100) * 255);
  }
  return clampByte(parseFloat(token));
}

function parseAlphaChannel(token: string | undefined): number {
  if (token === undefined) return 255;
  if (token.endsWith('%')) {
    return clampByte((parseFloat(token.slice(0, -1)) / 100) * 255);
  }
  return clampByte(parseFloat(token) * 255);
}

function parseHue(token: string): number {
  const lower = token.toLowerCase();
  if (lower.endsWith('rad')) {
    return (parseFloat(lower.slice(0, -3)) * 180) / Math.PI;
  }
  if (lower.endsWith('grad')) {
    return parseFloat(lower.slice(0, -4)) * 0.9;
  }
  if (lower.endsWith('turn')) {
    return parseFloat(lower.slice(0, -4)) * 360;
  }
  if (lower.endsWith('deg')) {
    return parseFloat(lower.slice(0, -3));
  }
  return parseFloat(lower);
}

function hslToRgb(h: number, s: number, l: number): { r: number; g: number; b: number } {
  const hue = (((h % 360) + 360) % 360) / 360;
  const sat = Math.max(0, Math.min(100, s)) / 100;
  const light = Math.max(0, Math.min(100, l)) / 100;

  if (sat === 0) {
    const v = clampByte(light * 255);
    return { r: v, g: v, b: v };
  }

  const q = light < 0.5 ? light * (1 + sat) : light + sat - light * sat;
  const p = 2 * light - q;
  const hue2rgb = (t: number): number => {
    let tt = t;
    if (tt < 0) tt += 1;
    if (tt > 1) tt -= 1;
    if (tt < 1 / 6) return p + (q - p) * 6 * tt;
    if (tt < 1 / 2) return q;
    if (tt < 2 / 3) return p + (q - p) * (2 / 3 - tt) * 6;
    return p;
  };

  return {
    r: clampByte(hue2rgb(hue + 1 / 3) * 255),
    g: clampByte(hue2rgb(hue) * 255),
    b: clampByte(hue2rgb(hue - 1 / 3) * 255),
  };
}

function parseHexToArgb(hexWithHash: string, order: 'rgba' | 'argb' = 'rgba'): number | null {
  if (!HEX_REGEX.test(hexWithHash)) {
    return null;
  }
  let hex = hexWithHash.slice(1);
  if (hex.length === 3) {
    hex =
      hex[0]! + hex[0]! + hex[1]! + hex[1]! + hex[2]! + hex[2]!;
  } else if (hex.length === 4) {
    hex =
      hex[0]! + hex[0]! + hex[1]! + hex[1]! + hex[2]! + hex[2]! + hex[3]! + hex[3]!;
  }

  const intVal = parseInt(hex, 16);
  if (hex.length === 6) {
    return (0xff000000 | (intVal & 0x00ffffff)) >>> 0;
  }

  if (order === 'argb') {
    return intVal >>> 0;
  }

  // CSS 8-digit hex is #RRGGBBAA
  const a = intVal & 0xff;
  return (((a << 24) | (intVal >>> 8)) >>> 0);
}

function parseCssString(raw: string, hexOrder: 'rgba' | 'argb' = 'rgba'): { argb: number; name: string | undefined } | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  if (trimmed.startsWith('#')) {
    const argb = parseHexToArgb(trimmed, hexOrder);
    return argb === null ? null : { argb, name: undefined };
  }

  const lowered = trimmed.toLowerCase();
  const known = getKnownColor(lowered);
  if (known !== undefined) {
    return { argb: known >>> 0, name: trimmed };
  }

  const rgbMatch = RGB_COMMA_REGEX.exec(trimmed) ?? RGB_SPACE_REGEX.exec(trimmed);
  if (rgbMatch) {
    const r = parseRgbChannel(rgbMatch[1]!);
    const g = parseRgbChannel(rgbMatch[2]!);
    const b = parseRgbChannel(rgbMatch[3]!);
    const a = parseAlphaChannel(rgbMatch[4]);
    return { argb: packArgb(a, r, g, b), name: undefined };
  }

  const hslMatch = HSL_COMMA_REGEX.exec(trimmed) ?? HSL_SPACE_REGEX.exec(trimmed);
  if (hslMatch) {
    const h = parseHue(hslMatch[1]!);
    const s = parseFloat(hslMatch[2]!.slice(0, -1));
    const l = parseFloat(hslMatch[3]!.slice(0, -1));
    const a = parseAlphaChannel(hslMatch[4]);
    const { r, g, b } = hslToRgb(h, s, l);
    return { argb: packArgb(a, r, g, b), name: undefined };
  }

  return null;
}

export class Color implements IColor {
  private readonly _argb: number;
  private readonly _name: string | undefined;

  constructor(color: number);
  constructor(color: string, hexOrder?: 'rgba' | 'argb');
  constructor(color: IColor);
  constructor(a: number, r: number, g: number, b: number);
  constructor(...args: unknown[]) {
    if (args.length === 1 || (args.length === 2 && typeof args[0] === 'string')) {
      const arg = args[0];
      if (typeof arg === 'string') {
        const order = args[1] === 'argb' ? 'argb' : 'rgba';
        const parsed = parseCssString(arg, order);
        if (!parsed) {
          throw new Error(`Invalid color: ${arg}`);
        }
        this._argb = parsed.argb;
        this._name = parsed.name;
      } else if (typeof arg === 'number') {
        this._argb = arg >>> 0;
        this._name = undefined;
      } else if (arg && typeof arg === 'object' && 'argb' in arg && typeof (arg as IColor).argb === 'number') {
        this._argb = (arg as IColor).argb >>> 0;
        this._name = 'name' in arg && typeof (arg as IColor).name === 'string' ? (arg as IColor).name : undefined;
      } else {
        throw new Error('Expected 1 or 4 constructor parameters.');
      }
    } else if (args.length === 4) {
      const a = Number(args[0]);
      const r = Number(args[1]);
      const g = Number(args[2]);
      const b = Number(args[3]);
      this._argb = packArgb(a, r, g, b);
      this._name = undefined;
    } else {
      throw new Error('Expected 1 or 4 constructor parameters.');
    }
  }

  get a(): number {
    return (this._argb >>> 24) & 0xff;
  }

  get r(): number {
    return (this._argb >>> 16) & 0xff;
  }

  get g(): number {
    return (this._argb >>> 8) & 0xff;
  }

  get b(): number {
    return this._argb & 0xff;
  }

  get argb(): number {
    return this._argb;
  }

  get hex(): string {
    const rgbHex = (this._argb & 0xffffff).toString(16).padStart(6, '0').toUpperCase();
    if (this.a !== 0xff) {
      const aHex = this.a.toString(16).padStart(2, '0').toUpperCase();
      return `#${rgbHex}${aHex}`;
    }
    return `#${rgbHex}`;
  }

  get name(): string | undefined {
    return this._name;
  }

  equals(value: IColor | null | undefined): boolean {
    return Boolean(value && this._argb === value.argb);
  }

  setAlpha(alpha: number): Color {
    return new Color(alpha, this.r, this.g, this.b);
  }

  toRgbString(): string {
    if (this.a === 255) {
      return `rgb(${this.r}, ${this.g}, ${this.b})`;
    }
    return `rgba(${this.r}, ${this.g}, ${this.b}, ${(this.a / 255).toFixed(2)})`;
  }

  toString(): string {
    return this.hex;
  }

  static equals(value1: IColor | null | undefined, value2: IColor | null | undefined): boolean {
    if (!value1 && !value2) {
      return true;
    }
    if (!value1 || !value2) {
      return false;
    }
    return value1.equals(value2);
  }

  static isValid(value: unknown): boolean {
    if (value instanceof Color) {
      return true;
    }
    if (typeof value !== 'string') {
      return false;
    }
    if (isKnownName(value.trim())) {
      return true;
    }
    return parseCssString(value) !== null;
  }

  static fromArgbHex(hex: string): Color {
    return new Color(hex, 'argb');
  }
}
