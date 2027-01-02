/**
 * Selector metadata indexing (hover triggers, ancestor combinator filters,
 * attribute/structural tracking), node match cache-key computation,
 * subject-bucketed `CompiledSelectorIndex`, and shared application selector compilation.
 */

import {
  SelectorCore,
  SelectorTier,
  computeCascadeLayerRanks,
  getNodeType,
  layerPathToKey,
  normalizeCssType,
  parseSelectorList,
  type CompoundSelector,
  type CssNode,
  type ParsedSelector,
  type RuleSet,
} from '../selector.js';
import { getNodePseudoClassSet } from './state-store.js';
import {
  applicationAdditionalLayers,
  applicationAdditionalRules,
  getApplicationCssVersion,
} from './additional-css.js';

export function isPureRootParsedSelector(sel: ParsedSelector): boolean {
  if (sel.compounds.length !== 1) return false;
  const c = sel.compounds[0]!;
  if (c.universal || c.type !== undefined || c.id !== undefined) return false;
  if (c.classes.length > 0 || c.attributes.length > 0) return false;
  if (c.pseudoClasses.length !== 1) return false;
  const p = c.pseudoClasses[0]!;
  return p.kind === 'simple' && p.name === 'root';
}

export interface SelectorMetadataAccumulator {
  attrNames: Set<string>;
  hasCombinators: boolean;
  hasSiblingOrStructural: boolean;
  hoverClasses: Set<string>;
  hoverTypes: Set<string>;
  hoverIds: Set<string>;
  hasUniversalHover: boolean;
  ancestorCombinatorClasses: Set<string>;
  ancestorCombinatorPseudos: Set<string>;
  ancestorCombinatorTypes: Set<string>;
  ancestorCombinatorIds: Set<string>;
  ancestorCombinatorAttrs: Set<string>;
  hasUnboundedAncestorCombinator: boolean;
}

export function createSelectorMetadataAccumulator(): SelectorMetadataAccumulator {
  return {
    attrNames: new Set<string>(),
    hasCombinators: false,
    hasSiblingOrStructural: false,
    hoverClasses: new Set<string>(),
    hoverTypes: new Set<string>(),
    hoverIds: new Set<string>(),
    hasUniversalHover: false,
    ancestorCombinatorClasses: new Set<string>(),
    ancestorCombinatorPseudos: new Set<string>(),
    ancestorCombinatorTypes: new Set<string>(),
    ancestorCombinatorIds: new Set<string>(),
    ancestorCombinatorAttrs: new Set<string>(),
    hasUnboundedAncestorCombinator: false,
  };
}

function parsedSelectorHasHover(sel: ParsedSelector): boolean {
  for (let i = 0; i < sel.compounds.length; i++) {
    if (compoundHasHover(sel.compounds[i]!)) return true;
  }
  return false;
}

function compoundHasHover(c: CompoundSelector): boolean {
  for (let i = 0; i < c.pseudoClasses.length; i++) {
    const p = c.pseudoClasses[i]!;
    if (p.kind === 'simple') {
      if (p.name === 'hover') return true;
    } else if (p.kind === 'not' || p.kind === 'is' || p.kind === 'where') {
      for (let j = 0; j < p.selectors.length; j++) {
        if (parsedSelectorHasHover(p.selectors[j]!)) return true;
      }
    }
  }
  return false;
}

function recordCompoundHoverTrigger(c: CompoundSelector, acc: SelectorMetadataAccumulator): void {
  if (c.id) {
    acc.hoverIds.add(c.id);
    return;
  }
  if (c.classes.length > 0) {
    acc.hoverClasses.add(c.classes[0]!);
    return;
  }
  if (c.type && c.type !== '*') {
    acc.hoverTypes.add(normalizeCssType(c.type));
    return;
  }
  acc.hasUniversalHover = true;
}

function collectCompoundHoverMetadata(
  c: CompoundSelector,
  acc: SelectorMetadataAccumulator,
): void {
  let hasDirectOrNotHover = false;
  let hasFunctionalHover = false;
  for (let i = 0; i < c.pseudoClasses.length; i++) {
    const p = c.pseudoClasses[i]!;
    if (p.kind === 'simple') {
      if (p.name === 'hover') {
        hasDirectOrNotHover = true;
      }
    } else if (p.kind === 'not') {
      for (let j = 0; j < p.selectors.length; j++) {
        if (parsedSelectorHasHover(p.selectors[j]!)) {
          hasDirectOrNotHover = true;
          break;
        }
      }
    } else if (p.kind === 'is' || p.kind === 'where') {
      for (let j = 0; j < p.selectors.length; j++) {
        if (parsedSelectorHasHover(p.selectors[j]!)) {
          hasFunctionalHover = true;
          break;
        }
      }
    }
  }

  if (hasDirectOrNotHover) {
    recordCompoundHoverTrigger(c, acc);
    return;
  }

  if (hasFunctionalHover) {
    if (c.id || c.classes.length > 0 || (c.type && c.type !== '*')) {
      recordCompoundHoverTrigger(c, acc);
    } else {
      for (let i = 0; i < c.pseudoClasses.length; i++) {
        const p = c.pseudoClasses[i]!;
        if (p.kind === 'is' || p.kind === 'where') {
          for (let j = 0; j < p.selectors.length; j++) {
            const inner = p.selectors[j]!;
            for (let k = 0; k < inner.compounds.length; k++) {
              collectCompoundHoverMetadata(inner.compounds[k]!, acc);
            }
          }
        }
      }
    }
  }
}

function collectAncestorCompoundMetadata(
  c: CompoundSelector,
  acc: SelectorMetadataAccumulator,
): void {
  if (c.id) {
    acc.ancestorCombinatorIds.add(c.id);
  }
  if (c.type && c.type !== '*') {
    acc.ancestorCombinatorTypes.add(normalizeCssType(c.type));
  }
  for (let i = 0; i < c.classes.length; i++) {
    acc.ancestorCombinatorClasses.add(c.classes[i]!);
  }
  for (let i = 0; i < c.attributes.length; i++) {
    const attrName = c.attributes[i]!.name;
    acc.ancestorCombinatorAttrs.add(attrName);
    if (attrName === 'class' || attrName === 'className' || attrName === 'id') {
      acc.hasUnboundedAncestorCombinator = true;
    }
  }
  for (let i = 0; i < c.pseudoClasses.length; i++) {
    const p = c.pseudoClasses[i]!;
    if (p.kind === 'simple') {
      acc.ancestorCombinatorPseudos.add(p.name);
      if (
        p.name === 'first-child' ||
        p.name === 'last-child' ||
        p.name === 'only-child' ||
        p.name === 'empty'
      ) {
        acc.hasUnboundedAncestorCombinator = true;
      }
    } else if (p.kind === 'nth-child' || p.kind === 'nth-last-child') {
      acc.hasUnboundedAncestorCombinator = true;
    } else {
      for (let j = 0; j < p.selectors.length; j++) {
        const inner = p.selectors[j]!;
        for (let k = 0; k < inner.compounds.length; k++) {
          collectAncestorCompoundMetadata(inner.compounds[k]!, acc);
        }
      }
    }
  }
}

export function collectSelectorMetadata(
  sel: ParsedSelector,
  acc: SelectorMetadataAccumulator,
): void {
  const compoundCount = sel.compounds.length;
  if (compoundCount > 1) {
    acc.hasCombinators = true;
  }
  for (let i = 0; i < sel.combinators.length; i++) {
    const comb = sel.combinators[i]!;
    if (comb === '+' || comb === '~') {
      acc.hasSiblingOrStructural = true;
    }
  }
  for (let idx = 0; idx < compoundCount; idx++) {
    const c = sel.compounds[idx]!;
    collectCompoundHoverMetadata(c, acc);
    if (idx < compoundCount - 1) {
      collectAncestorCompoundMetadata(c, acc);
    }
    for (let i = 0; i < c.attributes.length; i++) {
      acc.attrNames.add(c.attributes[i]!.name);
    }
    for (let i = 0; i < c.pseudoClasses.length; i++) {
      const p = c.pseudoClasses[i]!;
      if (p.kind === 'simple') {
        if (
          p.name === 'first-child' ||
          p.name === 'last-child' ||
          p.name === 'only-child' ||
          p.name === 'empty'
        ) {
          acc.hasSiblingOrStructural = true;
        }
      } else if (p.kind === 'nth-child' || p.kind === 'nth-last-child') {
        acc.hasSiblingOrStructural = true;
      } else {
        for (let j = 0; j < p.selectors.length; j++) {
          collectSelectorMetadata(p.selectors[j]!, acc);
        }
      }
    }
  }
}

export function computeOwnNodeSignature(node: CssNode, attrNames: readonly string[]): string {
  const nodeType =
    typeof node.cssType === 'string' && node.cssType
      ? node.cssType
      : (
          typeof node.nodeName === 'string' && node.nodeName
            ? node.nodeName
            : node.constructor?.name && node.constructor.name !== 'Object'
              ? node.constructor.name
              : ''
        ).toLowerCase();
  const id = node.id ?? '';
  let classes = '';
  if (node.cssClasses !== undefined) {
    const sz = node.cssClasses.size;
    if (sz === 1) {
      classes = node.cssClasses.values().next().value ?? '';
    } else if (sz > 1) {
      classes = Array.from(node.cssClasses).sort().join(' ');
    }
  } else if (typeof node.className === 'string' && node.className.length > 0) {
    const trimmed = node.className.trim();
    if (trimmed.length > 0) {
      if (
        trimmed.indexOf(' ') === -1 &&
        trimmed.indexOf('\t') === -1 &&
        trimmed.indexOf('\n') === -1
      ) {
        classes = trimmed;
      } else {
        classes = trimmed.split(/\s+/).sort().join(' ');
      }
    }
  }
  const pseudoSet = getNodePseudoClassSet(node);
  let pseudos = '';
  if (pseudoSet !== undefined) {
    const sz = pseudoSet.size;
    if (sz === 1) {
      pseudos = pseudoSet.values().next().value ?? '';
    } else if (sz > 1) {
      pseudos = Array.from(pseudoSet).sort().join(',');
    }
  }
  const isRootFlag =
    node.parent == null || (node as { isRoot?: boolean }).isRoot === true ? '1' : '0';
  const enabledFlag = node.isEnabled === false ? '0' : '1';
  const checkedFlag = node.checked === true ? '1' : '0';
  const focusVisibleFlag =
    node.focusVisible === true || node.isFocusVisible === true ? '1' : '0';

  let sig = `${nodeType}|${id}|${classes}|${pseudos}|${isRootFlag}${enabledFlag}${checkedFlag}${focusVisibleFlag}`;
  if (attrNames.length > 0) {
    const rec = node as Record<string, unknown>;
    for (let i = 0; i < attrNames.length; i++) {
      const val = rec[attrNames[i]!];
      sig += `\u001f${val === undefined ? '\u0002' : String(val)}`;
    }
  }
  return sig;
}

export interface AncestorCombinatorFilter {
  classes: ReadonlySet<string>;
  pseudos: ReadonlySet<string>;
  types: ReadonlySet<string>;
  ids: ReadonlySet<string>;
  attrs: readonly string[];
  unbounded: boolean;
}

function computeAncestorNodeSignature(
  ancestor: CssNode,
  filter: AncestorCombinatorFilter,
  allAttrNames: readonly string[],
): string {
  if (filter.unbounded) {
    return computeOwnNodeSignature(ancestor, allAttrNames);
  }
  let sig = '';
  if (filter.types.size > 0) {
    const t = getNodeType(ancestor);
    if (t && filter.types.has(t)) {
      sig = t;
    }
  }
  if (filter.ids.size > 0 && ancestor.id && filter.ids.has(ancestor.id)) {
    sig += `#${ancestor.id}`;
  }
  if (filter.classes.size > 0) {
    const targetClasses = filter.classes;
    let firstHit: string | null = null;
    let multiHits: string[] | null = null;
    if (ancestor.cssClasses !== undefined) {
      if (ancestor.cssClasses.size > 0) {
        for (const cls of ancestor.cssClasses) {
          if (targetClasses.has(cls)) {
            if (firstHit === null) {
              firstHit = cls;
            } else {
              if (multiHits === null) multiHits = [firstHit];
              multiHits.push(cls);
            }
          }
        }
      }
    } else if (typeof ancestor.className === 'string' && ancestor.className.length > 0) {
      const raw = ancestor.className;
      let start = 0;
      const len = raw.length;
      while (start < len) {
        while (start < len && raw.charCodeAt(start) <= 32) start++;
        if (start >= len) break;
        let end = start;
        while (end < len && raw.charCodeAt(end) > 32) end++;
        const tok = raw.slice(start, end);
        if (targetClasses.has(tok)) {
          if (firstHit === null) {
            firstHit = tok;
          } else if (multiHits === null) {
            if (tok !== firstHit) multiHits = [firstHit, tok];
          } else if (!multiHits.includes(tok)) {
            multiHits.push(tok);
          }
        }
        start = end;
      }
    }
    if (multiHits !== null) {
      multiHits.sort();
      sig += `.${multiHits.join('.')}`;
    } else if (firstHit !== null) {
      sig += `.${firstHit}`;
    }
  }
  if (filter.pseudos.size > 0) {
    const targetPseudos = filter.pseudos;
    const pseudoSet = getNodePseudoClassSet(ancestor);
    let firstPseudo: string | null = null;
    let multiPseudos: string[] | null = null;
    if (pseudoSet !== undefined && pseudoSet.size > 0) {
      for (const p of pseudoSet) {
        if (targetPseudos.has(p)) {
          if (firstPseudo === null) {
            firstPseudo = p;
          } else {
            if (multiPseudos === null) multiPseudos = [firstPseudo];
            multiPseudos.push(p);
          }
        }
      }
    }
    if (multiPseudos !== null) {
      multiPseudos.sort();
      sig += `:${multiPseudos.join(':')}`;
    } else if (firstPseudo !== null) {
      sig += `:${firstPseudo}`;
    }
    if (
      targetPseudos.has('root') &&
      (ancestor.parent == null || (ancestor as { isRoot?: boolean }).isRoot === true)
    ) {
      sig += ':root';
    }
    if (
      (targetPseudos.has('disabled') || targetPseudos.has('enabled')) &&
      ancestor.isEnabled === false
    ) {
      sig += ':!en';
    }
    if (targetPseudos.has('checked') && ancestor.checked === true) {
      sig += ':chk';
    }
    if (
      targetPseudos.has('focus-visible') &&
      (ancestor.focusVisible === true || ancestor.isFocusVisible === true)
    ) {
      sig += ':fv';
    }
  }
  if (filter.attrs.length > 0) {
    const rec = ancestor as Record<string, unknown>;
    for (let i = 0; i < filter.attrs.length; i++) {
      const val = rec[filter.attrs[i]!];
      sig += `\u001f${val === undefined ? '\u0002' : String(val)}`;
    }
  }
  return sig;
}

function collectMatchingClassTokens(
  className: string,
  targetSet: ReadonlySet<string>,
): { single: string | null; multi: Set<string> | null } {
  let single: string | null = null;
  let multi: Set<string> | null = null;
  if (className.length === 0) {
    return { single, multi };
  }
  let start = 0;
  const len = className.length;
  while (start < len) {
    while (start < len && className.charCodeAt(start) <= 32) start++;
    if (start >= len) break;
    let end = start;
    while (end < len && className.charCodeAt(end) > 32) end++;
    const tok = className.slice(start, end);
    if (targetSet.has(tok)) {
      if (single === null) {
        single = tok;
      } else if (tok !== single) {
        if (multi === null) {
          multi = new Set<string>([single]);
        }
        multi.add(tok);
      }
    }
    start = end;
  }
  return { single, multi };
}

export function hasChangedClassInSet(
  prevClassName: string,
  nextClassName: string,
  targetSet: ReadonlySet<string>,
): boolean {
  if (prevClassName === nextClassName || targetSet.size === 0) {
    return false;
  }
  const prev = collectMatchingClassTokens(prevClassName, targetSet);
  const next = collectMatchingClassTokens(nextClassName, targetSet);

  if (prev.multi === null && next.multi === null) {
    return prev.single !== next.single;
  }
  const prevCount = prev.multi !== null ? prev.multi.size : prev.single !== null ? 1 : 0;
  const nextCount = next.multi !== null ? next.multi.size : next.single !== null ? 1 : 0;
  if (prevCount !== nextCount) {
    return true;
  }
  if (prev.multi !== null && next.multi !== null) {
    for (const cls of prev.multi) {
      if (!next.multi.has(cls)) return true;
    }
    return false;
  }
  return true;
}

export function computeNodeMatchCacheKey(
  node: CssNode,
  version: number,
  mediaKey: string,
  hasCombinators: boolean,
  hasSiblingOrStructural: boolean,
  attrNames: readonly string[],
  ancestorFilter: AncestorCombinatorFilter,
): string {
  let key = `${version}\u0000${mediaKey}\u0000${computeOwnNodeSignature(node, attrNames)}`;
  if (hasCombinators) {
    let ancestor = node.parent;
    while (ancestor != null) {
      key += `\u001e${computeAncestorNodeSignature(ancestor, ancestorFilter, attrNames)}`;
      ancestor = ancestor.parent;
    }
  }
  if (hasSiblingOrStructural && node.parent != null) {
    const parent = node.parent;
    let index = -1;
    let count = 0;
    let siblings: readonly CssNode[] | null = null;
    if (Array.isArray(parent._children)) {
      siblings = parent._children;
      index = siblings.indexOf(node);
      count = siblings.length;
    } else if (parent.getChildIndex && parent.getChildrenCount) {
      index = parent.getChildIndex(node);
      count = parent.getChildrenCount();
    }
    key += `\u001d${index}/${count}`;
    if (index > 0) {
      for (let i = index - 1; i >= 0; i--) {
        const sib = siblings ? siblings[i] : parent.getChildAt?.(i);
        if (sib) {
          key += `\u001c${computeOwnNodeSignature(sib, attrNames)}`;
        }
      }
    }
  }
  return key;
}

export interface CompiledSelectorIndex {
  byId: Map<string, SelectorCore[]>;
  byClass: Map<string, SelectorCore[]>;
  byType: Map<string, SelectorCore[]>;
  universal: SelectorCore[];
}

export interface CompiledSelectorBundle {
  selectors: SelectorCore[];
  pseudoElementSelectors: SelectorCore[];
  pureRootSelectors: SelectorCore[];
  index: CompiledSelectorIndex;
  hasMediaQueries: boolean;
  hasContainerQueries: boolean;
  hasCombinators: boolean;
  hasSiblingOrStructural: boolean;
  referencedAttrNames: string[];
  hoverClasses: Set<string>;
  hoverTypes: Set<string>;
  hoverIds: Set<string>;
  hasUniversalHover: boolean;
  ancestorCombinatorClasses: Set<string>;
  ancestorCombinatorPseudos: Set<string>;
  ancestorCombinatorTypes: Set<string>;
  ancestorCombinatorIds: Set<string>;
  ancestorCombinatorAttrs: string[];
  hasUnboundedAncestorCombinator: boolean;
}

let cachedAppCompileVersion = -1;
let cachedAppCompileBundle: CompiledSelectorBundle | null = null;

function pushBucket(map: Map<string, SelectorCore[]>, key: string, sel: SelectorCore): void {
  let list = map.get(key);
  if (list === undefined) {
    list = [sel];
    map.set(key, list);
  } else {
    list.push(sel);
  }
}

export function buildSelectorIndex(selectors: readonly SelectorCore[]): CompiledSelectorIndex {
  const byId = new Map<string, SelectorCore[]>();
  const byClass = new Map<string, SelectorCore[]>();
  const byType = new Map<string, SelectorCore[]>();
  const universal: SelectorCore[] = [];

  for (let i = 0; i < selectors.length; i++) {
    const sel = selectors[i]!;
    const compounds = sel.selector.compounds;
    const subject = compounds[compounds.length - 1];
    if (!subject) {
      universal.push(sel);
      continue;
    }
    if (subject.id) {
      pushBucket(byId, subject.id, sel);
    } else if (subject.classes.length > 0) {
      pushBucket(byClass, subject.classes[0]!, sel);
    } else if (subject.type && subject.type !== '*') {
      pushBucket(byType, normalizeCssType(subject.type), sel);
    } else {
      universal.push(sel);
    }
  }

  return { byId, byClass, byType, universal };
}

export function compileRulesetsIntoTarget(
  rulesets: readonly RuleSet[],
  tier: SelectorTier,
  resolveLayerRank: (layer?: readonly string[]) => number,
  selectors: SelectorCore[],
  pseudoElementSelectors: SelectorCore[],
  pureRootSelectors: SelectorCore[],
  meta: SelectorMetadataAccumulator,
): { hasMediaQueries: boolean; hasContainerQueries: boolean } {
  let hasMediaQueries = false;
  let hasContainerQueries = false;
  let pos = 0;
  for (const ruleset of rulesets) {
    if (ruleset.mediaQueryString) hasMediaQueries = true;
    if (ruleset.containerQueries && ruleset.containerQueries.length > 0) {
      hasContainerQueries = true;
    }
    const layerRank = resolveLayerRank(ruleset.layer);
    for (const rawSel of ruleset.selectors) {
      const parsedList = parseSelectorList(rawSel);
      for (const parsed of parsedList) {
        collectSelectorMetadata(parsed, meta);
        const core = new SelectorCore(parsed, ruleset, pos++, tier, layerRank);
        if (parsed.pseudoElement === 'before' || parsed.pseudoElement === 'after') {
          pseudoElementSelectors.push(core);
        } else {
          selectors.push(core);
          if (isPureRootParsedSelector(parsed)) {
            pureRootSelectors.push(core);
          }
        }
      }
    }
  }
  return { hasMediaQueries, hasContainerQueries };
}

export function getOrCompileApplicationSelectors(): CompiledSelectorBundle {
  const appVersion = getApplicationCssVersion();
  if (cachedAppCompileBundle !== null && cachedAppCompileVersion === appVersion) {
    return cachedAppCompileBundle;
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
  const meta = createSelectorMetadataAccumulator();
  const flags = compileRulesetsIntoTarget(
    applicationAdditionalRules,
    SelectorTier.Application,
    resolveLayerRank,
    selectors,
    pseudoElementSelectors,
    pureRootSelectors,
    meta,
  );

  const bundle: CompiledSelectorBundle = {
    selectors,
    pseudoElementSelectors,
    pureRootSelectors,
    index: buildSelectorIndex(selectors),
    hasMediaQueries: flags.hasMediaQueries,
    hasContainerQueries: flags.hasContainerQueries,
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
    ancestorCombinatorAttrs: Array.from(meta.ancestorCombinatorAttrs),
    hasUnboundedAncestorCombinator: meta.hasUnboundedAncestorCombinator,
  };
  cachedAppCompileVersion = appVersion;
  cachedAppCompileBundle = bundle;
  return bundle;
}
