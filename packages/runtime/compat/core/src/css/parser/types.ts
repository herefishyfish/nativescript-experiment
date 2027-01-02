/**
 * AST and media-query context types for the `@ns-experiment/compat` CSS parser.
 */

export interface CssDeclaration {
  property: string;
  value: string;
  important?: boolean | undefined;
}

export interface CssStyleRule {
  type: 'rule';
  selectors: string[];
  declarations: CssDeclaration[];
  media?: string[] | undefined;
}

export interface CssKeyframeStop {
  values: string[];
  declarations: CssDeclaration[];
}

export interface CssKeyframesRule {
  type: 'keyframes';
  name: string;
  keyframes: CssKeyframeStop[];
  media?: string[] | undefined;
}

export interface CssMediaRule {
  type: 'media';
  media: string;
  rules: CssRule[];
}

export interface CssImportRule {
  type: 'import';
  import: string;
  url: string;
  layer?: string[] | undefined;
  anonymousLayer?: boolean | undefined;
}

export interface CssLayerStatementRule {
  type: 'layer-statement';
  names: string[];
}

export interface CssLayerRule {
  type: 'layer';
  name?: string | undefined;
  rules: CssRule[];
}

export type CssRule =
  | CssStyleRule
  | CssKeyframesRule
  | CssMediaRule
  | CssImportRule
  | CssLayerStatementRule
  | CssLayerRule;

export interface CssStylesheet {
  type: 'stylesheet';
  stylesheet: {
    rules: CssRule[];
  };
}

export interface MediaQueryContext {
  /** Viewport / screen width in DIPs (default `400`). */
  width?: number | undefined;
  /** Viewport / screen height in DIPs (default `800`). */
  height?: number | undefined;
  /** Orientation (`'portrait'` or `'landscape'`). Derived from width/height if omitted. */
  orientation?: 'portrait' | 'landscape' | 'unknown' | undefined;
  /** System color scheme (`'light'` or `'dark'`). */
  prefersColorScheme?: 'light' | 'dark' | undefined;
  /** Media type (default `'screen'`). */
  mediaType?: string | undefined;
}

export interface ParsedLayerImport {
  url: string;
  layer?: string[] | undefined;
  anonymousLayer?: boolean | undefined;
}
