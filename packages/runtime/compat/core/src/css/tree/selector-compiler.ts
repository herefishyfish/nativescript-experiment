/**
 * Scope selector bundle compilation, indexed selector matching, and `:root`
 * custom property cascade extraction used by `CssScope`.
 */

import type { ViewBase } from '../../view.js';
import type { Keyframes } from '../keyframe-animation.js';
import { isCssVariable, type MediaQueryContext } from '../parser.js';
import {
  SelectorCore,
  SelectorTier,
  compareImportantSelectors,
  compareSelectors,
  computeCascadeLayerRanks,
  getNodeType,
  layerPathToKey,
  type CssNode,
  type RuleSet,
} from '../selector.js';
import {
  evaluateMediaQuery,
  matchesContainerQueries,
  type CssMediaContext,
} from '../media-container-queries.js';
import { getNodePseudoClassSet } from './state-store.js';
import {
  applicationAdditionalKeyframes,
  applicationAdditionalLayers,
  applicationAdditionalRules,
} from './additional-css.js';
import {
  buildSelectorIndex,
  compileRulesetsIntoTarget,
  createSelectorMetadataAccumulator,
  getOrCompileApplicationSelectors,
  type AncestorCombinatorFilter,
  type CompiledSelectorBundle,
  type CompiledSelectorIndex,
} from './selector-metadata.js';

export interface CompiledScopeState extends CompiledSelectorBundle {
  mergedKeyframes: Keyframes[];
  ancestorCombinatorFilter: AncestorCombinatorFilter;
}

/**
 * Compile application + local rulesets, `@layer` ranks, `@keyframes`, and
 * selector metadata into a single `CompiledScopeState`.
 */
export function compileScopeSelectors(
  localRuleSets: readonly RuleSet[],
  localLayerDeclarations: readonly (readonly string[])[],
  localKeyframes: readonly Keyframes[],
): CompiledScopeState {
  // Fast path: no local CSS rules or layers -> reuse shared compiled app selector bundle & index directly!
  if (localRuleSets.length === 0 && localLayerDeclarations.length === 0) {
    const appBundle = getOrCompileApplicationSelectors();
    const mergedKeyframes =
      localKeyframes.length === 0
        ? applicationAdditionalKeyframes
        : [...applicationAdditionalKeyframes, ...localKeyframes];
    return {
      ...appBundle,
      mergedKeyframes,
      hasMediaQueries:
        appBundle.hasMediaQueries || mergedKeyframes.some((k) => Boolean(k.mediaQueryString)),
      ancestorCombinatorFilter: {
        classes: appBundle.ancestorCombinatorClasses,
        pseudos: appBundle.ancestorCombinatorPseudos,
        types: appBundle.ancestorCombinatorTypes,
        ids: appBundle.ancestorCombinatorIds,
        attrs: appBundle.ancestorCombinatorAttrs,
        unbounded: appBundle.hasUnboundedAncestorCombinator,
      },
    };
  }

  const allLayerDecls: (readonly string[])[] = [];
  for (const entry of applicationAdditionalLayers) {
    allLayerDecls.push(entry.path);
  }
  for (const ruleset of applicationAdditionalRules) {
    if (ruleset.layer && ruleset.layer.length > 0) {
      allLayerDecls.push(ruleset.layer);
    }
  }
  for (const path of localLayerDeclarations) {
    allLayerDecls.push(path);
  }
  for (const ruleset of localRuleSets) {
    if (ruleset.layer && ruleset.layer.length > 0) {
      allLayerDecls.push(ruleset.layer);
    }
  }

  const hasLocalLayers =
    localLayerDeclarations.length > 0 ||
    localRuleSets.some((r) => Boolean(r.layer && r.layer.length > 0));
  const layerRanks = allLayerDecls.length > 0 ? computeCascadeLayerRanks(allLayerDecls) : null;
  const resolveLayerRank = (layer?: readonly string[]): number => {
    if (!layer || layer.length === 0 || !layerRanks) {
      return Number.POSITIVE_INFINITY;
    }
    return layerRanks.get(layerPathToKey(layer)) ?? Number.POSITIVE_INFINITY;
  };

  const selectors: SelectorCore[] = [];
  const pseudoElementSelectors: SelectorCore[] = [];
  const pureRootSelectors: SelectorCore[] = [];
  let hasMediaQueries = false;
  let hasContainerQueries = false;
  const meta = createSelectorMetadataAccumulator();

  if (!hasLocalLayers) {
    const appBundle = getOrCompileApplicationSelectors();
    for (let i = 0; i < appBundle.selectors.length; i++) {
      selectors.push(appBundle.selectors[i]!);
    }
    for (let i = 0; i < appBundle.pseudoElementSelectors.length; i++) {
      pseudoElementSelectors.push(appBundle.pseudoElementSelectors[i]!);
    }
    for (let i = 0; i < appBundle.pureRootSelectors.length; i++) {
      pureRootSelectors.push(appBundle.pureRootSelectors[i]!);
    }
    if (appBundle.hasMediaQueries) hasMediaQueries = true;
    if (appBundle.hasContainerQueries) hasContainerQueries = true;
    if (appBundle.hasCombinators) meta.hasCombinators = true;
    if (appBundle.hasSiblingOrStructural) meta.hasSiblingOrStructural = true;
    for (let i = 0; i < appBundle.referencedAttrNames.length; i++) {
      meta.attrNames.add(appBundle.referencedAttrNames[i]!);
    }
    for (const c of appBundle.hoverClasses) meta.hoverClasses.add(c);
    for (const t of appBundle.hoverTypes) meta.hoverTypes.add(t);
    for (const id of appBundle.hoverIds) meta.hoverIds.add(id);
    if (appBundle.hasUniversalHover) meta.hasUniversalHover = true;
    for (const c of appBundle.ancestorCombinatorClasses) meta.ancestorCombinatorClasses.add(c);
    for (const p of appBundle.ancestorCombinatorPseudos) meta.ancestorCombinatorPseudos.add(p);
    for (const t of appBundle.ancestorCombinatorTypes) meta.ancestorCombinatorTypes.add(t);
    for (const id of appBundle.ancestorCombinatorIds) meta.ancestorCombinatorIds.add(id);
    for (let i = 0; i < appBundle.ancestorCombinatorAttrs.length; i++) {
      meta.ancestorCombinatorAttrs.add(appBundle.ancestorCombinatorAttrs[i]!);
    }
    if (appBundle.hasUnboundedAncestorCombinator) meta.hasUnboundedAncestorCombinator = true;
  } else {
    const appFlags = compileRulesetsIntoTarget(
      applicationAdditionalRules,
      SelectorTier.Application,
      resolveLayerRank,
      selectors,
      pseudoElementSelectors,
      pureRootSelectors,
      meta,
    );
    if (appFlags.hasMediaQueries) hasMediaQueries = true;
    if (appFlags.hasContainerQueries) hasContainerQueries = true;
  }

  const localFlags = compileRulesetsIntoTarget(
    localRuleSets,
    SelectorTier.Local,
    resolveLayerRank,
    selectors,
    pseudoElementSelectors,
    pureRootSelectors,
    meta,
  );
  if (localFlags.hasMediaQueries) hasMediaQueries = true;
  if (localFlags.hasContainerQueries) hasContainerQueries = true;

  const mergedKeyframes = [...applicationAdditionalKeyframes, ...localKeyframes];
  const ancestorCombinatorAttrs = Array.from(meta.ancestorCombinatorAttrs);
  return {
    selectors,
    pseudoElementSelectors,
    pureRootSelectors,
    index: buildSelectorIndex(selectors),
    mergedKeyframes,
    hasMediaQueries: hasMediaQueries || mergedKeyframes.some((k) => Boolean(k.mediaQueryString)),
    hasContainerQueries,
    hasCombinators: meta.hasCombinators,
    hasSiblingOrStructural: meta.hasSiblingOrStructural,
    referencedAttrNames: Array.from(meta.attrNames),
    hoverClasses: meta.hoverClasses,
    hoverTypes: meta.hoverTypes,
    hoverIds: meta.hoverIds,
    hasUniversalHover: meta.hasUniversalHover,
    ancestorCombinatorClasses: meta.ancestorCombinatorClasses,
    ancestorCombinatorPseudos: meta.ancestorCombinatorPseudos,
    ancestorCombinatorTypes: meta.ancestorCombinatorTypes,
    ancestorCombinatorIds: meta.ancestorCombinatorIds,
    ancestorCombinatorAttrs,
    hasUnboundedAncestorCombinator: meta.hasUnboundedAncestorCombinator,
    ancestorCombinatorFilter: {
      classes: meta.ancestorCombinatorClasses,
      pseudos: meta.ancestorCombinatorPseudos,
      types: meta.ancestorCombinatorTypes,
      ids: meta.ancestorCombinatorIds,
      attrs: ancestorCombinatorAttrs,
      unbounded: meta.hasUnboundedAncestorCombinator,
    },
  };
}

/** Resolve all `:root` custom properties under the current `mediaContext`. */
export function resolveRootCssVariables(
  pureRootSelectors: readonly SelectorCore[],
  mediaContext: CssMediaContext | MediaQueryContext | undefined,
): Map<string, string> {
  const matchedRoot: SelectorCore[] = [];
  for (const sel of pureRootSelectors) {
    if (
      sel.ruleset.mediaQueryString &&
      !evaluateMediaQuery(sel.ruleset.mediaQueryString, mediaContext)
    ) {
      continue;
    }
    matchedRoot.push(sel);
  }

  const vars = new Map<string, string>();
  if (matchedRoot.length > 0) {
    matchedRoot.sort(compareSelectors);
    const importantSelectors: SelectorCore[] = [];
    for (const sel of matchedRoot) {
      let hasImportantVar = false;
      for (const decl of sel.ruleset.declarations) {
        if (!isCssVariable(decl.property)) continue;
        if (decl.important) {
          hasImportantVar = true;
        } else {
          vars.set(decl.property, decl.value);
        }
      }
      if (hasImportantVar) {
        importantSelectors.push(sel);
      }
    }
    if (importantSelectors.length > 0) {
      importantSelectors.sort(compareImportantSelectors);
      for (const sel of importantSelectors) {
        for (const decl of sel.ruleset.declarations) {
          if (decl.important && isCssVariable(decl.property)) {
            vars.set(decl.property, decl.value);
          }
        }
      }
    }
  }
  return vars;
}

/** Match all applicable selectors from `idx` against `node` in cascade order. */
export function matchIndexedSelectors(
  node: CssNode,
  idx: CompiledSelectorIndex,
  mediaContext: CssMediaContext | MediaQueryContext | undefined,
): SelectorCore[] {
  const matched: SelectorCore[] = [];

  const testBucket = (bucket: SelectorCore[] | undefined): void => {
    if (!bucket) return;
    for (let i = 0; i < bucket.length; i++) {
      const sel = bucket[i]!;
      if (
        sel.ruleset.mediaQueryString &&
        !evaluateMediaQuery(sel.ruleset.mediaQueryString, mediaContext)
      ) {
        continue;
      }
      if (
        sel.ruleset.containerQueries &&
        !matchesContainerQueries(node as ViewBase, sel.ruleset.containerQueries)
      ) {
        continue;
      }
      if (sel.match(node, getNodePseudoClassSet)) {
        matched.push(sel);
      }
    }
  };

  if (idx.byId.size > 0 && node.id) {
    testBucket(idx.byId.get(node.id));
  }
  if (idx.byClass.size > 0) {
    if (node.cssClasses !== undefined) {
      if (node.cssClasses.size > 0) {
        for (const cls of node.cssClasses) {
          testBucket(idx.byClass.get(cls));
        }
      }
    } else if (typeof node.className === 'string' && node.className.length > 0) {
      const tokens = node.className.trim().split(/\s+/);
      let seenClasses: Set<string> | null = null;
      for (let i = 0; i < tokens.length; i++) {
        const tok = tokens[i];
        if (!tok) continue;
        if (tokens.length > 1) {
          if (seenClasses === null) seenClasses = new Set<string>();
          if (seenClasses.has(tok)) continue;
          seenClasses.add(tok);
        }
        testBucket(idx.byClass.get(tok));
      }
    }
  }
  if (idx.byType.size > 0) {
    const nodeType = getNodeType(node);
    if (nodeType) {
      testBucket(idx.byType.get(nodeType));
    }
  }
  if (idx.universal.length > 0) {
    testBucket(idx.universal);
  }

  if (matched.length > 1) {
    matched.sort(compareSelectors);
  }
  return matched;
}
