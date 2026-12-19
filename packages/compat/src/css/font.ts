/**
 * `@nativescript/core/ui/styling/font`-compatible `Font`, `FontStyle`, `FontWeight`,
 * `FontVariationSettings`, `genericFontFamilies`, `parseFontFamily`, `parseFont`,
 * `isFontWeightBold`, and `getNumericFontWeight`.
 *
 * Zero MasonKit dependency and zero import side effects.
 */

import { makeParser, makeValidator } from '../core-types.js';

export const FONTS_BASE_PATH = '/fonts';

export type FontStyleType = 'normal' | 'italic';

export type FontWeightType =
  | '100'
  | '200'
  | '300'
  | 'normal'
  | '400'
  | '500'
  | '600'
  | 'bold'
  | '700'
  | '800'
  | '900';

export interface FontVariationSettingsType {
  axis: string;
  value: number;
}

export interface ParsedFont {
  fontStyle?: FontStyleType | undefined;
  fontVariant?: string | undefined;
  fontWeight?: FontWeightType | undefined;
  lineHeight?: string | undefined;
  fontSize?: string | undefined;
  fontFamily?: string | undefined;
}

export namespace FontStyle {
  export const NORMAL: FontStyleType = 'normal';
  export const ITALIC: FontStyleType = 'italic';
  export const isValid = makeValidator<FontStyleType>(NORMAL, ITALIC);
  export const parse = makeParser<FontStyleType>(isValid);
}

export namespace FontWeight {
  export const THIN: FontWeightType = '100';
  export const EXTRA_LIGHT: FontWeightType = '200';
  export const LIGHT: FontWeightType = '300';
  export const NORMAL: FontWeightType = 'normal';
  export const MEDIUM: FontWeightType = '500';
  export const SEMI_BOLD: FontWeightType = '600';
  export const BOLD: FontWeightType = 'bold';
  export const EXTRA_BOLD: FontWeightType = '800';
  export const BLACK: FontWeightType = '900';
  export const isValid = makeValidator<FontWeightType>(
    THIN,
    EXTRA_LIGHT,
    LIGHT,
    NORMAL,
    '400',
    MEDIUM,
    SEMI_BOLD,
    BOLD,
    '700',
    EXTRA_BOLD,
    BLACK,
  );
  const parseBase = makeParser<FontWeightType>(isValid);
  export function parse(value: unknown): FontWeightType {
    if (typeof value === 'number') {
      const asStr = String(value);
      if (isValid(asStr)) {
        return asStr;
      }
    }
    return parseBase(value);
  }
}

export namespace FontVariationSettings {
  export function parse(fontVariationSettings: string): FontVariationSettingsType[] | null {
    if (!fontVariationSettings) {
      return null;
    }

    const variationSettingsValue = fontVariationSettings.trim();
    const lowered = variationSettingsValue.toLowerCase();
    if (lowered === 'normal' || lowered === 'revert-layer') {
      return null;
    }

    const chunks = variationSettingsValue.split(',');
    const parsed: FontVariationSettingsType[] = [];
    for (const chunk of chunks) {
      const trimmedChunk = chunk.trim();
      const axisChunks = trimmedChunk.split(/\s+/);
      if (axisChunks.length === 2) {
        const axisName = axisChunks[0]!.trim();
        const axisValue = Number.parseFloat(axisChunks[1]!);
        if (
          !Number.isNaN(axisValue) &&
          axisName.length === 6 &&
          ((axisName.startsWith("'") && axisName.endsWith("'")) ||
            (axisName.startsWith('"') && axisName.endsWith('"')))
        ) {
          parsed.push({
            axis: axisName.substring(1, axisName.length - 1),
            value: axisValue,
          });
        }
      }
    }

    return parsed;
  }

  export function toString(
    fontVariationSettings: readonly FontVariationSettingsType[] | null | undefined,
  ): string | null {
    if (fontVariationSettings && fontVariationSettings.length > 0) {
      return fontVariationSettings.map(({ axis, value }) => `'${axis}' ${value}`).join(', ');
    }
    return null;
  }
}

export namespace genericFontFamilies {
  export const serif = 'serif';
  export const sansSerif = 'sans-serif';
  export const monospace = 'monospace';
  export const system = 'system';
}

export function parseFontFamily(value: string | undefined | null): string[] {
  if (!value) {
    return [];
  }
  return value
    .split(',')
    .map((v) => (v || '').trim().replace(/['"]+/g, ''))
    .filter((v) => v.length > 0);
}

export function isFontWeightBold(fontWeight: FontWeightType | number | string | undefined): boolean {
  const normalized = typeof fontWeight === 'number' ? String(fontWeight) : fontWeight;
  return (
    normalized === FontWeight.SEMI_BOLD ||
    normalized === FontWeight.BOLD ||
    normalized === '700' ||
    normalized === FontWeight.EXTRA_BOLD ||
    normalized === FontWeight.BLACK
  );
}

export function getNumericFontWeight(
  fontWeight: FontWeightType | number | string | undefined | null,
): number {
  if (fontWeight == null || fontWeight === FontWeight.NORMAL) {
    return 400;
  }
  if (fontWeight === FontWeight.BOLD) {
    return 700;
  }
  const value = typeof fontWeight === 'number' ? fontWeight : Number.parseInt(fontWeight, 10);
  return Number.isFinite(value) ? value : 400;
}

const STYLES_SET = new Set<string>([FontStyle.NORMAL, FontStyle.ITALIC]);
const WEIGHTS_SET = new Set<string>([
  FontWeight.THIN,
  FontWeight.EXTRA_LIGHT,
  FontWeight.LIGHT,
  FontWeight.NORMAL,
  '400',
  FontWeight.MEDIUM,
  FontWeight.SEMI_BOLD,
  FontWeight.BOLD,
  '700',
  FontWeight.EXTRA_BOLD,
  FontWeight.BLACK,
]);

export function parseFont(fontValue: string): ParsedFont {
  const result: ParsedFont = {
    fontStyle: FontStyle.NORMAL,
    fontVariant: 'normal',
    fontWeight: FontWeight.NORMAL,
  };

  const parts = fontValue.trim().split(/\s+/).filter(Boolean);
  let part: string | undefined;
  while ((part = parts.shift()) !== undefined) {
    if (part === 'normal') {
      // default already normal
    } else if (part === 'small-caps') {
      result.fontVariant = part;
    } else if (STYLES_SET.has(part)) {
      result.fontStyle = part as FontStyleType;
    } else if (WEIGHTS_SET.has(part)) {
      result.fontWeight = part as FontWeightType;
    } else if (!result.fontSize) {
      const sizes = part.split('/');
      result.fontSize = sizes[0];
      result.lineHeight = sizes.length > 1 ? sizes[1] : undefined;
    } else {
      result.fontFamily = part;
      if (parts.length > 0) {
        result.fontFamily += ' ' + parts.join(' ');
      }
      break;
    }
  }

  return result;
}

export function fuzzySearch(query: string, dataset: readonly string[]): string[] | null {
  const q = query ? query.trim().toLowerCase() : '';
  if (!q.length) {
    return null;
  }

  const result: string[] = [];
  for (const item of dataset) {
    const s = item.trim().toLowerCase();
    let n = -1;
    let matched = true;
    for (const char of q) {
      n = s.indexOf(char, n + 1);
      if (n === -1) {
        matched = false;
        break;
      }
    }
    if (matched) {
      result.push(item);
    }
  }

  return result.length > 0 ? result : null;
}

export class Font {
  public static default: Font;

  public readonly fontFamily: string;
  public readonly fontSize: number;
  public readonly fontStyle: FontStyleType;
  public readonly fontWeight: FontWeightType;
  public readonly fontScale: number;
  public readonly fontVariationSettings: FontVariationSettingsType[] | undefined;

  constructor(
    fontFamily: string,
    fontSize: number,
    fontStyle?: FontStyleType,
    fontWeight?: FontWeightType,
    fontScale?: number,
    fontVariationSettings?: FontVariationSettingsType[],
  ) {
    this.fontFamily = fontFamily;
    this.fontSize = fontSize;
    this.fontStyle = fontStyle ?? FontStyle.NORMAL;
    this.fontWeight = fontWeight ?? FontWeight.NORMAL;
    this.fontScale = fontScale ?? 1;
    this.fontVariationSettings = fontVariationSettings;
  }

  get isItalic(): boolean {
    return this.fontStyle === FontStyle.ITALIC;
  }

  get isBold(): boolean {
    return isFontWeightBold(this.fontWeight);
  }

  public withFontFamily(family: string): Font {
    return new Font(
      family,
      this.fontSize,
      this.fontStyle,
      this.fontWeight,
      this.fontScale,
      this.fontVariationSettings,
    );
  }

  public withFontStyle(style: FontStyleType): Font {
    return new Font(
      this.fontFamily,
      this.fontSize,
      style,
      this.fontWeight,
      this.fontScale,
      this.fontVariationSettings,
    );
  }

  public withFontWeight(weight: FontWeightType): Font {
    return new Font(
      this.fontFamily,
      this.fontSize,
      this.fontStyle,
      weight,
      this.fontScale,
      this.fontVariationSettings,
    );
  }

  public withFontSize(size: number): Font {
    return new Font(
      this.fontFamily,
      size,
      this.fontStyle,
      this.fontWeight,
      this.fontScale,
      this.fontVariationSettings,
    );
  }

  public withFontScale(scale: number): Font {
    return new Font(
      this.fontFamily,
      this.fontSize,
      this.fontStyle,
      this.fontWeight,
      scale,
      this.fontVariationSettings,
    );
  }

  public withFontVariationSettings(variationSettings: FontVariationSettingsType[] | undefined): Font {
    return new Font(
      this.fontFamily,
      this.fontSize,
      this.fontStyle,
      this.fontWeight,
      this.fontScale,
      variationSettings,
    );
  }

  public getAndroidTypeface(): unknown {
    const g = globalThis as Record<string, any>;
    const Typeface = g.android?.graphics?.Typeface;
    if (!Typeface) {
      return null;
    }
    if (Typeface !== cachedTypefaceRoot) {
      cachedTypefaceRoot = Typeface;
      androidTypefaceCache.clear();
    }
    const style =
      this.isBold && this.isItalic
        ? (Typeface.BOLD_ITALIC ?? 3)
        : this.isBold
          ? (Typeface.BOLD ?? 1)
          : this.isItalic
            ? (Typeface.ITALIC ?? 2)
            : (Typeface.NORMAL ?? 0);
    const families = parseFontFamily(this.fontFamily);
    const primary = families[0]?.toLowerCase() ?? '';
    const cacheKey = `${primary}|${style}`;
    if (androidTypefaceCache.has(cacheKey)) {
      return androidTypefaceCache.get(cacheKey);
    }
    let base = Typeface.DEFAULT ?? null;
    if (primary === 'serif') {
      base = Typeface.SERIF ?? base;
    } else if (primary === 'monospace') {
      base = Typeface.MONOSPACE ?? base;
    } else if (primary === 'sans-serif') {
      base = Typeface.SANS_SERIF ?? base;
    }
    const resolved = typeof Typeface.create === 'function' ? Typeface.create(base, style) : base;
    androidTypefaceCache.set(cacheKey, resolved);
    return resolved;
  }

  public getUIFont(defaultFont?: unknown): unknown {
    return defaultFont ?? null;
  }

  public equals(other: Font | null | undefined): boolean {
    return Font.equals(this, other);
  }

  public static equals(value1: Font | null | undefined, value2: Font | null | undefined): boolean {
    if (!value1 && !value2) {
      return true;
    }
    if (!value1 || !value2) {
      return false;
    }
    return (
      value1.fontFamily === value2.fontFamily &&
      value1.fontSize === value2.fontSize &&
      value1.fontStyle === value2.fontStyle &&
      value1.fontWeight === value2.fontWeight &&
      value1.fontScale === value2.fontScale &&
      FontVariationSettings.toString(value1.fontVariationSettings) ===
        FontVariationSettings.toString(value2.fontVariationSettings)
    );
  }
}

Font.default = new Font(
  undefined as unknown as string,
  undefined as unknown as number,
  FontStyle.NORMAL,
  FontWeight.NORMAL,
  1,
);

const registeredFonts = new Set<string>();
const androidTypefaceCache = new Map<string, unknown>();
let cachedTypefaceRoot: unknown = undefined;

/** Platform-compatible font registration helper namespaces (no-op headlessly). */
export const ios = {
  registerFont(fontFile: string): void {
    if (fontFile) {
      registeredFonts.add(fontFile);
    }
  },
};

export const android = {
  registerFont(fontFile: string): void {
    if (fontFile) {
      registeredFonts.add(fontFile);
    }
  },
};
