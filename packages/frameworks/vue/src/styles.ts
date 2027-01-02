import {
  clearGlobalStyles,
  compileStylesheet,
  getGlobalStylesheets,
  hasGlobalDescendantRules,
  matchElementStyles,
  onGlobalStylesChange,
  registerGlobalStyles as hostRegisterGlobalStyles,
  type CompiledCssRule,
  type CompiledStylesheet,
  type SelectorPart,
  type StyledElementLike,
} from '@ns-experiment/host';

export type VueSelectorPart = SelectorPart;
export type CompiledVueCssRule = CompiledCssRule;
export type CompiledVueStylesheet = CompiledStylesheet;
export type VueStyledElementLike = StyledElementLike;

/**
 * Compiles one or more CSS strings (including Vue SFC `<style scoped>` output)
 * into a cached `CompiledVueStylesheet`.
 */
export function compileVueStylesheet(styles: readonly string[]): CompiledVueStylesheet {
  return compileStylesheet(styles);
}

/**
 * Registers compiled CSS (from Vue SFC `<style scoped>`, `<style>`, or global `.css` files)
 * into the zero-DOM stylesheet registry. Deduplicates identical CSS blocks.
 */
export function registerVueStyles(css: string): CompiledVueStylesheet {
  return hostRegisterGlobalStyles(css);
}

/** Alias of `registerVueStyles` for global stylesheet registration. */
export const registerGlobalStyles = registerVueStyles;

/** Clears all registered stylesheets (useful in isolated tests). */
export function clearVueStyles(): void {
  clearGlobalStyles();
}

export function getRegisteredVueStylesheets(): readonly CompiledVueStylesheet[] {
  return getGlobalStylesheets();
}

export function hasRegisteredDescendantRules(): boolean {
  return hasGlobalDescendantRules();
}

export function onVueStylesRegistered(listener: () => void): () => void {
  return onGlobalStylesChange(listener);
}

/**
 * Matches all applicable CSS rules from registered global + SFC scoped stylesheets against `el`,
 * sorted by CSS specificity then registration/declaration order.
 */
export function matchVueElementStyles(el: VueStyledElementLike): Map<string, string> {
  return matchElementStyles(el);
}
