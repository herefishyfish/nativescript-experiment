export type CssSpecificity = readonly [ids: number, classes: number, tags: number];

export interface HostMediaQueryContext {
  readonly width?: number | undefined;
  readonly height?: number | undefined;
  readonly orientation?: 'portrait' | 'landscape' | 'unknown' | undefined;
  readonly prefersColorScheme?: 'light' | 'dark' | undefined;
  readonly mediaType?: string | undefined;
}

export interface SelectorPart {
  readonly tag: string | null;
  readonly id: string | null;
  readonly classes: readonly string[];
  readonly scopeAttrs: readonly string[];
  readonly isHost: boolean;
  readonly isRoot?: boolean | undefined;
  readonly directChild: boolean;
}

export interface RootVariableEntry {
  readonly name: string;
  readonly value: string;
  readonly important: boolean;
  readonly layer?: readonly string[] | undefined;
  readonly layerOrder: number;
  readonly mediaQueries?: readonly string[] | undefined;
  readonly order: number;
}

export interface CompiledCssRule {
  /** Selector chain from ancestor -> target (last item is the target element). */
  readonly chain: readonly SelectorPart[];
  /** Normal (non-`!important`) declarations. */
  readonly declarations: readonly (readonly [string, string])[];
  /** `!important` declarations (with `!important` stripped from values). */
  readonly importantDeclarations?: readonly (readonly [string, string])[] | undefined;
  /** Non-`:root` normal custom properties scoped to elements matching this rule. */
  readonly customProperties: readonly (readonly [string, string])[];
  /** Non-`:root` `!important` custom properties scoped to elements matching this rule. */
  readonly importantCustomProperties?: readonly (readonly [string, string])[] | undefined;
  /** Hierarchical CSS `@layer` path segments, or `undefined` when unlayered. */
  readonly layer?: readonly string[] | undefined;
  /** Resolved CSS Cascade Level 5 layer rank within this stylesheet (`Infinity` when unlayered). */
  readonly layerOrder?: number | undefined;
  /** Enclosing `@media` query conditions, if any. */
  readonly mediaQueries?: readonly string[] | undefined;
  readonly specificity: CssSpecificity;
  readonly order: number;
}

export interface CompiledStylesheet {
  readonly rules: readonly CompiledCssRule[];
  /** Custom properties declared inside unconditional `:root` blocks (resolved in cascade order). */
  readonly rootVariables: ReadonlyMap<string, string>;
  /** Alias of `rootVariables` for backwards-compatible consumers. */
  readonly variables: ReadonlyMap<string, string>;
  readonly hasDescendantRules: boolean;
  /** Ordered `@layer` paths declared in this stylesheet (statements + blocks). */
  readonly layerDeclarations?: readonly (readonly string[])[] | undefined;
  /** Raw `:root` variable declarations (preserving layer, importance, and `@media`). */
  readonly rootVariableEntries?: readonly RootVariableEntry[] | undefined;
  readonly hasLayers?: boolean | undefined;
  readonly hasMediaQueries?: boolean | undefined;
}

export interface StyledElementLike {
  readonly tag: string;
  readonly elementId?: string | null | undefined;
  readonly idAttr?: string | null | undefined;
  readonly classes: ReadonlySet<string>;
  readonly scopeIds?: ReadonlySet<string> | undefined;
  readonly parent: StyledElementLike | null;
  readonly isComponentHost?: boolean | undefined;
  readonly isRoot?: boolean | undefined;
}

export interface CompileStylesheetOptions {
  /**
   * Predicate selecting which `[attr]` attribute selectors are captured into
   * `SelectorPart.scopeAttrs` and matched against `el.scopeIds`.
   * Defaults to matching Vue SFC scope attributes (`data-v-*`).
   */
  readonly isScopeAttr?: ((attrName: string) => boolean) | undefined;
  /**
   * When true (default), strips Angular emulated encapsulation attributes
   * (`[_ngcontent-*]`) and maps `[_nghost-*]` to `isHost: true`.
   */
  readonly stripAngularEncapsulation?: boolean | undefined;
}

export interface CascadeSortableRule {
  readonly layerRank: number;
  readonly specificity: CssSpecificity;
  readonly sheetRank: number;
  readonly order: number;
}

export const EMPTY_STYLESHEET: CompiledStylesheet = Object.freeze({
  rules: Object.freeze([]),
  rootVariables: new Map<string, string>(),
  variables: new Map<string, string>(),
  hasDescendantRules: false,
  layerDeclarations: Object.freeze([]),
  rootVariableEntries: Object.freeze([]),
  hasLayers: false,
  hasMediaQueries: false,
});
