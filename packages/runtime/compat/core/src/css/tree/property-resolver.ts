/**
 * CSS property descriptor resolution & caching, CSS wide keyword handling
 * (`initial`, `unset`, `revert`, `inherit`), shorthand/transform expansion,
 * `resetCssValues`, and `applyInlineStyle`.
 *
 * Uses `CssAssignable` and `CompatCssViewHooks` from `css-assignable.ts` —
 * zero `any`, zero `as unknown as`, and zero Mason-specific `isMason` checks.
 */

import { Length, PercentLength, type PercentLengthType } from '../../core-types.js';
import { WrappedValue } from '../../observable.js';
import {
  CssProperty,
  InheritedCssProperty,
  Property,
  ShorthandProperty,
  getRegisteredProperties,
  getRegisteredPropertyDescriptor,
  getRegisteredPropsVersion,
  runWithPropertyOrigin,
  unsetValue,
  type PropertyHost,
  type UnsetValue,
} from '../../properties.js';
import type { ViewBase } from '../../view.js';
import { CssAnimationProperty, transformConverter } from '../keyframe-animation.js';
import { CssTransitionManager } from '../transition.js';
import {
  isCssCalcExpression,
  isCssVariable,
  isCssVariableExpression,
  parseInlineDeclarations,
  type CssDeclaration,
} from '../parser.js';
import { expandMasonShorthand } from '../css-shorthands.js';
import { hasCssMathFunction } from '../css-math.js';
import {
  parseContainerShorthand,
  setContainerConfig,
  type ContainerType,
} from '../media-container-queries.js';
import { clearGeneratedContent } from '../generated-content.js';
import { hasExternalColorConstructor, parseCssColorValue } from '../style/color.js';
import {
  asCssViewHooks,
  assignCssValue,
  assignLocalValue,
  getStylePropertyHost,
  hasExternalCssSync,
  isCoreStylePrototype,
  isCssAssignable,
  isCssLocalAssignable,
  readHostProperty,
  registerCssPropertyDispatch,
  writeHostProperty,
  type CssDescriptorLike,
} from '../css-assignable.js';
import {
  CSS_MATH_FN_RE,
  masonRawCssMathValues,
  setMasonRawCssMathValue,
  viewActiveAnimations,
  viewActiveScope,
  viewAppliedCss,
  viewInlineCssVars,
  viewInlineProps,
  viewLastApplied,
  type AppliedCssRecord,
} from './state-store.js';
import {
  _evaluateCssExpressions,
  resetInlineCssVariables,
  resetScopedCssVariables,
  setCssVariable,
} from './variables.js';

const KEBAB_RE = /-([a-z])/g;

export function kebabToCamel(name: string): string {
  return name.replace(KEBAB_RE, (_, ch: string) => ch.toUpperCase());
}

const CSS_WIDE_KEYWORDS = new Set(['initial', 'unset', 'revert', 'inherit']);

const CSS_COLOR_PROPERTIES = new Set([
  'color',
  'background-color',
  'border-top-color',
  'border-right-color',
  'border-bottom-color',
  'border-left-color',
  'placeholder-color',
  'tint-color',
  'tab-text-color',
  'tab-background-color',
  'selected-tab-text-color',
  'android-selected-tab-highlight-color',
  'separator-color',
  'selected-background-color',
  'selected-text-color',
  'android-status-bar-background',
  'clear-button-color',
  'off-background-color',
]);

const CSS_PERCENT_LENGTH_PROPERTIES = new Set(['width', 'height', 'max-width', 'max-height']);
const CSS_LENGTH_PROPERTIES = new Set(['min-width', 'min-height']);

export interface FoundPropertyDescriptor {
  descriptor: CssDescriptorLike;
  onStyle: boolean;
  viaStyleSetter?: boolean;
  styleKey?: string;
}

const propDescriptorCache = new WeakMap<
  object,
  {
    version: number;
    styleProto: object | null;
    animCount: number;
    map: Map<string, FoundPropertyDescriptor | null>;
  }
>();

function findPropertyDescriptorUncached(
  view: ViewBase,
  styleObj: object | undefined,
  cssName: string,
): FoundPropertyDescriptor | null {
  const camel = kebabToCamel(cssName);

  // Check plugin/custom properties registered directly on `Style` FIRST (e.g. plugin
  // `gap`, `top`, `left`, `padding`, `order`, `transform`, `box-shadow`, or user
  // `customCssProperty.register(Style)`), so `View`-registered compat properties do not
  // shadow `Style`-registered plugin properties.
  if (styleObj && typeof styleObj === 'object') {
    const styleProps = getRegisteredProperties(styleObj);
    const styleProto = Object.getPrototypeOf(styleObj) as object | null;
    for (let i = styleProps.length - 1; i >= 0; i--) {
      const prop = styleProps[i]!;
      let matchedKey: string | null = null;
      if (prop instanceof CssProperty || prop instanceof ShorthandProperty) {
        if (prop.cssName === cssName) {
          matchedKey = prop.cssName;
        } else if (prop.name === cssName || prop.name === camel) {
          matchedKey = prop.name;
        }
      } else if (prop.name === cssName || prop.name === camel) {
        matchedKey = prop.name;
      }
      if (matchedKey !== null) {
        const liveDesc = styleProto ? Object.getOwnPropertyDescriptor(styleProto, matchedKey) : undefined;
        const regDesc = getRegisteredPropertyDescriptor(styleObj, matchedKey);
        const viaStyleSetter = Boolean(
          liveDesc && typeof liveDesc.set === 'function' && regDesc && liveDesc.set !== regDesc.set,
        );
        return { descriptor: prop, onStyle: true, viaStyleSetter, styleKey: matchedKey };
      }
    }
  }

  const registered = getRegisteredProperties(view);
  const styleProto =
    styleObj && typeof styleObj === 'object'
      ? (Object.getPrototypeOf(styleObj) as object | null)
      : null;
  for (const prop of registered) {
    let matchedKey: string | null = null;
    if (prop instanceof CssProperty || prop instanceof ShorthandProperty) {
      if (prop.cssName === cssName) {
        matchedKey = prop.cssName;
      } else if (prop.name === cssName || prop.name === camel) {
        matchedKey = prop.name;
      }
    } else if (prop.name === cssName || prop.name === camel) {
      matchedKey = prop.name;
    }
    if (matchedKey !== null) {
      // Honor foreign/plugin shadow prototypes installed on `view.style` (e.g.
      // `Object.setPrototypeOf(style, foreignProto)`) that wrap core `Style` setters
      // to mirror dynamic CSS changes into a foreign layout engine.
      if (styleProto !== null && !isCoreStylePrototype(styleProto)) {
        const candidateKeys =
          prop instanceof CssProperty || prop instanceof ShorthandProperty
            ? [prop.cssName, prop.name]
            : [prop.name];
        for (let k = 0; k < candidateKeys.length; k++) {
          const key = candidateKeys[k];
          if (!key) continue;
          const ownShadowDesc = Object.getOwnPropertyDescriptor(styleProto, key);
          if (ownShadowDesc && typeof ownShadowDesc.set === 'function') {
            return { descriptor: prop, onStyle: true, viaStyleSetter: true, styleKey: key };
          }
        }
      }
      return { descriptor: prop, onStyle: false };
    }
  }

  const animProp =
    CssAnimationProperty._getByCssName(cssName) ?? CssAnimationProperty._getByCssName(camel);
  if (animProp) {
    const onStyle = Boolean(styleObj && animProp.name in styleObj && !(animProp.name in view));
    return { descriptor: animProp, onStyle };
  }

  return null;
}

export function findPropertyDescriptor(
  view: ViewBase,
  cssName: string,
): FoundPropertyDescriptor | null {
  const viewProto = Object.getPrototypeOf(view) as object | null;
  const styleObj = getStylePropertyHost(view);
  if (!viewProto) {
    return findPropertyDescriptorUncached(view, styleObj, cssName);
  }
  const styleProto =
    styleObj && typeof styleObj === 'object'
      ? (Object.getPrototypeOf(styleObj) as object | null)
      : null;
  const version = getRegisteredPropsVersion();
  const animCount = CssAnimationProperty._hasAnyPropertySet()
    ? CssAnimationProperty._getPropertyNames().length
    : 0;
  let entry = propDescriptorCache.get(viewProto);
  if (
    !entry ||
    entry.version !== version ||
    entry.styleProto !== styleProto ||
    entry.animCount !== animCount
  ) {
    entry = { version, styleProto, animCount, map: new Map() };
    propDescriptorCache.set(viewProto, entry);
  }
  if (entry.map.has(cssName)) {
    return entry.map.get(cssName) ?? null;
  }
  const found = findPropertyDescriptorUncached(view, styleObj, cssName);
  entry.map.set(cssName, found);
  return found;
}

function isObjectPercentLength(val: PercentLengthType): val is Exclude<PercentLengthType, number | 'auto'> {
  return typeof val === 'object' && val !== null;
}

export function syncPercentMarginEdges(view: ViewBase, cssName: string, rawValue: unknown): void {
  if (
    cssName !== 'margin' &&
    cssName !== 'margin-top' &&
    cssName !== 'margin-right' &&
    cssName !== 'margin-bottom' &&
    cssName !== 'margin-left'
  ) {
    return;
  }
  const style = asCssViewHooks(view).style;
  if (!style || typeof style._setPercentEdge !== 'function') {
    return;
  }
  const setPercentEdge = style._setPercentEdge.bind(style);

  if (rawValue === unsetValue || rawValue === undefined) {
    if (cssName === 'margin') {
      setPercentEdge('marginTop', undefined);
      setPercentEdge('marginRight', undefined);
      setPercentEdge('marginBottom', undefined);
      setPercentEdge('marginLeft', undefined);
    } else {
      setPercentEdge(kebabToCamel(cssName), undefined);
    }
    return;
  }

  if (typeof rawValue !== 'string') {
    return;
  }

  if (cssName === 'margin') {
    const parts = rawValue.trim().split(/[\s,]+/).filter(Boolean);
    if (parts.length === 0) return;
    const parsed = parts.map((p) => PercentLength.parse(p));
    const [t, r, b, l] =
      parsed.length === 1
        ? [parsed[0]!, parsed[0]!, parsed[0]!, parsed[0]!]
        : parsed.length === 2
          ? [parsed[0]!, parsed[1]!, parsed[0]!, parsed[1]!]
          : parsed.length === 3
            ? [parsed[0]!, parsed[1]!, parsed[2]!, parsed[1]!]
            : [parsed[0]!, parsed[1]!, parsed[2]!, parsed[3]!];
    const applyEdge = (name: string, val: PercentLengthType) => {
      setPercentEdge(name, isObjectPercentLength(val) ? val : undefined);
    };
    applyEdge('marginTop', t);
    applyEdge('marginRight', r);
    applyEdge('marginBottom', b);
    applyEdge('marginLeft', l);
  } else {
    const parsed = PercentLength.parse(rawValue.trim());
    setPercentEdge(kebabToCamel(cssName), isObjectPercentLength(parsed) ? parsed : undefined);
  }
}

function isPropertyKeyword(value: unknown): value is 'initial' | 'unset' | 'revert' | 'inherit' {
  return typeof value === 'string' && CSS_WIDE_KEYWORDS.has(value.trim().toLowerCase());
}

/**
 * Apply a single resolved CSS declaration value to `view` under either `'css'` or `'local'` origin,
 * honoring `ValueSource` precedence (`default < inherited < css < local`) and CSS-wide keywords
 * (`initial`, `unset`, `revert`, `inherit`).
 */
export function applyCssPropertyValue(
  view: ViewBase,
  cssName: string,
  rawValue: unknown,
  origin: 'css' | 'local' = 'css',
): AppliedCssRecord | null {
  // Special CSS property: `class` maps to `className`
  if (cssName === 'class') {
    const val = rawValue === unsetValue || rawValue === undefined ? '' : String(rawValue);
    view.className = val;
    return { cssName, descriptor: null, targetKey: 'className' };
  }

  // Sync `@container` query configuration (`container-type`, `container-name`, `container`)
  if (cssName === 'container-type') {
    const str =
      rawValue === unsetValue || rawValue === undefined || isPropertyKeyword(rawValue)
        ? 'normal'
        : String(rawValue).trim().toLowerCase();
    const type: ContainerType = str === 'size' || str === 'inline-size' ? str : 'normal';
    setContainerConfig(view, { type });
  } else if (cssName === 'container-name') {
    const str =
      rawValue === unsetValue || rawValue === undefined || isPropertyKeyword(rawValue)
        ? 'none'
        : String(rawValue).trim();
    setContainerConfig(view, { name: str });
  } else if (cssName === 'container') {
    const styleHost = getStylePropertyHost(view);
    if (rawValue === unsetValue || rawValue === undefined || isPropertyKeyword(rawValue)) {
      setContainerConfig(view, { type: 'normal', name: 'none' });
      if (styleHost) {
        writeHostProperty(styleHost, 'containerType', 'normal');
        writeHostProperty(styleHost, 'containerName', 'none');
      }
      return { cssName, descriptor: null, targetKey: 'container', onStyle: true };
    }
    const parsed = parseContainerShorthand(String(rawValue));
    setContainerConfig(view, { type: parsed.type, name: parsed.names });
    if (styleHost) {
      writeHostProperty(styleHost, 'containerType', parsed.type);
      writeHostProperty(
        styleHost,
        'containerName',
        parsed.names.length > 0 ? parsed.names.join(' ') : 'none',
      );
    }
    return { cssName, descriptor: null, targetKey: 'container', onStyle: true };
  }

  const found = findPropertyDescriptor(view, cssName);

  // Expand CSS `transform` shorthand onto individual transform CssProperties when no plugin
  // registered a custom `transform` property on `Style`.
  if (cssName === 'transform' && origin === 'css' && !found?.onStyle) {
    const isReset =
      rawValue === unsetValue || rawValue === undefined || isPropertyKeyword(rawValue);
    const t = isReset ? null : transformConverter(String(rawValue));
    const pairs: Array<[string, number | UnsetValue]> = t
      ? [
          ['translate-x', t.translate.x],
          ['translate-y', t.translate.y],
          ['scale-x', t.scale.x],
          ['scale-y', t.scale.y],
          ['rotate', t.rotate.z],
          ['rotate-x', t.rotate.x],
          ['rotate-y', t.rotate.y],
        ]
      : [
          ['translate-x', unsetValue],
          ['translate-y', unsetValue],
          ['scale-x', unsetValue],
          ['scale-y', unsetValue],
          ['rotate', unsetValue],
          ['rotate-x', unsetValue],
          ['rotate-y', unsetValue],
        ];
    for (let i = 0; i < pairs.length; i++) {
      const [subName, subVal] = pairs[i]!;
      applyCssPropertyValue(view, subName, subVal, 'css');
    }
    return { cssName, descriptor: null, targetKey: 'transform', onStyle: true };
  }

  // Expand W3C shorthands (`flex`, `inset`, `inset-inline`, `place-items`, `margin-inline`,
  // `padding-block`, `border`, `border-top/right/bottom/left`, 2-value `gap`, 2-value `overflow`)
  // when no custom Style plugin property overrides them.
  if (!found?.onStyle) {
    const expandedPairs = expandMasonShorthand(cssName, rawValue);
    if (expandedPairs !== null) {
      const subRecords: AppliedCssRecord[] = [];
      for (let i = 0; i < expandedPairs.length; i++) {
        const [subProp, subVal] = expandedPairs[i]!;
        const subRec = applyCssPropertyValue(view, subProp, subVal, origin);
        if (subRec) {
          subRecords.push(subRec);
        }
      }
      return {
        cssName,
        descriptor: null,
        targetKey: cssName,
        expanded: subRecords,
      };
    }
  }

  // Clear any previously stored raw CSS math override for this property unless rewritten below
  if (masonRawCssMathValues.get(view)?.has(cssName)) {
    setMasonRawCssMathValue(view, cssName, null);
  }

  // Preserve W3C CSS math functions (`min()`, `max()`, `clamp()`, mixed-unit `calc()`)
  // on views backed by an external CSS/layout engine (detected via generic sync hooks).
  if (typeof rawValue === 'string' && CSS_MATH_FN_RE.test(rawValue) && hasExternalCssSync(view)) {
    setMasonRawCssMathValue(view, cssName, rawValue.trim());
    return {
      cssName,
      descriptor: found?.descriptor ?? null,
      targetKey: cssName,
      rawMathProp: cssName,
    };
  }

  const descriptor = found?.descriptor ?? null;
  const onStyle = found?.onStyle ?? false;
  const viaStyleSetter = found?.viaStyleSetter ?? false;
  const styleKey = found?.styleKey ?? descriptor?.name ?? kebabToCamel(cssName);
  const styleHost = onStyle ? getStylePropertyHost(view) : undefined;
  const target: PropertyHost = styleHost ?? view;
  const camel = kebabToCamel(cssName);

  // Handle CSS-wide keywords
  if (isPropertyKeyword(rawValue)) {
    const keyword = rawValue.trim().toLowerCase() as 'initial' | 'unset' | 'revert' | 'inherit';
    syncPercentMarginEdges(view, cssName, unsetValue);
    if (viaStyleSetter) {
      runWithPropertyOrigin(origin === 'css' ? 'css' : 'script', () => {
        writeHostProperty(target, styleKey, unsetValue);
      });
      return { cssName, descriptor, targetKey: styleKey, onStyle: true, viaStyleSetter: true };
    }
    applyCssKeyword(target, descriptor, camel, keyword, origin);
    return { cssName, descriptor, targetKey: descriptor?.name ?? camel, onStyle };
  }

  syncPercentMarginEdges(view, cssName, rawValue);

  let effectiveValue = rawValue;
  if (typeof effectiveValue === 'string' && hasExternalColorConstructor()) {
    if (CSS_COLOR_PROPERTIES.has(cssName)) {
      effectiveValue = parseCssColorValue(effectiveValue);
    } else if (CSS_PERCENT_LENGTH_PROPERTIES.has(cssName)) {
      effectiveValue = PercentLength.parse(effectiveValue);
    } else if (CSS_LENGTH_PROPERTIES.has(cssName)) {
      effectiveValue = Length.parse(effectiveValue);
    }
  }

  if (viaStyleSetter) {
    runWithPropertyOrigin(origin === 'css' ? 'css' : 'script', () => {
      writeHostProperty(target, styleKey, effectiveValue);
    });
    return { cssName, descriptor, targetKey: styleKey, onStyle: true, viaStyleSetter: true };
  }

  if (isCssLocalAssignable(descriptor)) {
    if (origin === 'css') {
      assignCssValue(descriptor, target, effectiveValue);
    } else {
      assignLocalValue(descriptor, target, effectiveValue);
    }
    return { cssName, descriptor, targetKey: descriptor.name, onStyle };
  }

  if (isCssAssignable(descriptor)) {
    if (origin === 'css') {
      assignCssValue(descriptor, target, effectiveValue);
    } else {
      writeHostProperty(target, descriptor.name, effectiveValue);
    }
    return { cssName, descriptor, targetKey: descriptor.name, onStyle };
  }

  if (descriptor instanceof Property) {
    writeHostProperty(target, descriptor.name, effectiveValue);
    return { cssName, descriptor, targetKey: descriptor.name, onStyle };
  }

  // Fallback to plain property on view if present, or on `view.style` (e.g. `selected-tab-text-color`)
  if (camel in view) {
    writeHostProperty(view, camel, effectiveValue);
    return { cssName, descriptor: null, targetKey: camel };
  }
  const fallbackStyle = getStylePropertyHost(view);
  if (fallbackStyle && camel in fallbackStyle) {
    writeHostProperty(fallbackStyle, camel, effectiveValue);
    return { cssName, descriptor: null, targetKey: camel, onStyle: true };
  }

  return null;
}

export function applyCssKeyword(
  target: PropertyHost,
  descriptor: CssDescriptorLike | null,
  camelName: string,
  keyword: 'initial' | 'unset' | 'revert' | 'inherit',
  origin: 'css' | 'local',
): void {
  if (descriptor instanceof ShorthandProperty) {
    if (origin === 'css') {
      assignCssValue(descriptor, target, unsetValue);
    } else {
      writeHostProperty(target, descriptor.name, unsetValue);
    }
    return;
  }

  if (descriptor instanceof InheritedCssProperty) {
    if (keyword === 'initial') {
      // `initial` sets the property explicitly to its `defaultValue`, blocking parent inheritance.
      // Wrap `undefined` in `WrappedValue` so `InheritedCssProperty` records the slot instead of treating it as reset.
      const initialVal =
        descriptor.defaultValue === undefined
          ? WrappedValue.wrap(undefined)
          : descriptor.defaultValue;
      if (origin === 'css') {
        assignCssValue(descriptor, target, initialVal);
      } else {
        writeHostProperty(target, descriptor.name, initialVal);
      }
      return;
    }

    if (keyword === 'unset' || keyword === 'revert') {
      if (origin === 'css') {
        assignCssValue(descriptor, target, unsetValue);
      } else {
        writeHostProperty(target, descriptor.name, unsetValue);
      }
      return;
    }

    // `inherit`: adopt parent's effective value
    if (origin === 'local' && descriptor.isCssValueSet(target)) {
      const parentVal = target.parent
        ? readHostProperty(target.parent, descriptor.name)
        : descriptor.defaultValue;
      const boxed = parentVal === undefined ? WrappedValue.wrap(undefined) : parentVal;
      writeHostProperty(target, descriptor.name, boxed);
    } else if (origin === 'css') {
      assignCssValue(descriptor, target, unsetValue);
    } else {
      writeHostProperty(target, descriptor.name, unsetValue);
    }
    return;
  }

  if (descriptor instanceof CssProperty) {
    if (keyword === 'initial' || keyword === 'unset') {
      if (origin === 'css') {
        assignCssValue(descriptor, target, unsetValue);
      } else if (descriptor.isCssValueSet(target)) {
        const initialVal =
          descriptor.defaultValue === undefined
            ? WrappedValue.wrap(undefined)
            : descriptor.defaultValue;
        writeHostProperty(target, descriptor.name, initialVal);
      } else {
        writeHostProperty(target, descriptor.name, unsetValue);
      }
      return;
    }

    if (keyword === 'revert') {
      if (origin === 'css') {
        assignCssValue(descriptor, target, unsetValue);
      } else {
        writeHostProperty(target, descriptor.name, unsetValue);
      }
      return;
    }

    // `inherit` for non-inherited CssProperty
    const parentVal =
      target.parent && descriptor.isSet(target.parent)
        ? readHostProperty(target.parent, descriptor.name)
        : unsetValue;
    if (origin === 'css') {
      assignCssValue(descriptor, target, parentVal);
    } else {
      writeHostProperty(target, descriptor.name, parentVal);
    }
    return;
  }

  if (isCssLocalAssignable(descriptor)) {
    if (origin === 'css') {
      assignCssValue(descriptor, target, unsetValue);
    } else {
      assignLocalValue(descriptor, target, unsetValue);
    }
    return;
  }

  if (descriptor instanceof Property) {
    writeHostProperty(target, descriptor.name, unsetValue);
    return;
  }

  if (camelName in target) {
    writeHostProperty(target, camelName, undefined);
  }
}

export function unsetAppliedRecord(view: ViewBase, record: AppliedCssRecord): void {
  if (record.expanded && record.expanded.length > 0) {
    for (let i = 0; i < record.expanded.length; i++) {
      unsetAppliedRecord(view, record.expanded[i]!);
    }
    return;
  }
  if (record.rawMathProp) {
    setMasonRawCssMathValue(view, record.rawMathProp, null);
    return;
  }
  const { descriptor, targetKey, onStyle, cssName, viaStyleSetter } = record;
  const target: PropertyHost = (onStyle ? getStylePropertyHost(view) : undefined) ?? view;

  if (viaStyleSetter) {
    syncPercentMarginEdges(view, cssName, unsetValue);
    try {
      runWithPropertyOrigin('css', () => {
        writeHostProperty(target, targetKey, unsetValue);
      });
    } catch {
      // Ignore reset errors on custom properties
    }
    return;
  }
  if (cssName === 'transform') {
    applyCssPropertyValue(view, 'transform', unsetValue, 'css');
    return;
  }
  syncPercentMarginEdges(view, cssName, unsetValue);
  try {
    if (isCssAssignable(descriptor)) {
      assignCssValue(descriptor, target, unsetValue);
    } else if (descriptor instanceof Property) {
      writeHostProperty(target, descriptor.name, unsetValue);
    } else if (targetKey in target) {
      writeHostProperty(target, targetKey, onStyle ? unsetValue : undefined);
    }
  } catch {
    // Ignore reset errors on custom properties
  }
}

/**
 * Reset all CSS-originated property values on `view` (and optionally its subtree),
 * preserving any explicit local script overrides.
 */
export function resetCssValues(view: ViewBase, recursive = true): void {
  viewLastApplied.delete(view);
  const applied = viewAppliedCss.get(view);
  if (applied) {
    for (const record of applied.values()) {
      unsetAppliedRecord(view, record);
    }
    applied.clear();
  }
  resetScopedCssVariables(view);
  clearGeneratedContent(view);

  const running = viewActiveAnimations.get(view);
  if (running) {
    for (const anim of running) {
      if (anim.isPlaying) {
        anim.cancel();
      }
    }
    viewActiveAnimations.delete(view);
  }
  CssTransitionManager.cancelTransitions(view);

  if (recursive) {
    if (typeof view.eachChild === 'function') {
      view.eachChild((child) => {
        resetCssValues(child, true);
        return true;
      });
    } else {
      for (const child of view._children) {
        resetCssValues(child, true);
      }
    }
  }
}

/**
 * Apply an inline CSS declaration string (e.g. `'color: red; margin-top: 20;'`)
 * as local values on `view`. Replaces previous inline declarations so removed ones
 * fall back to stylesheet/inherited/default values.
 */
export function applyInlineStyle(view: ViewBase, styleStr: string): void {
  const declarations = parseInlineDeclarations(styleStr);

  // Reset inline CSS variables and register new ones first
  const hadInlineVars = (viewInlineCssVars.get(view)?.size ?? 0) > 0;
  resetInlineCssVariables(view);
  const nextDeclared = new Set<string>();
  const varDecls: CssDeclaration[] = [];
  const propDecls: CssDeclaration[] = [];

  for (const decl of declarations) {
    if (isCssVariable(decl.property)) {
      varDecls.push(decl);
    } else {
      propDecls.push(decl);
      nextDeclared.add(decl.property);
    }
  }

  // Register static inline vars first, then settle expression vars
  for (const decl of varDecls) {
    if (!isCssVariableExpression(decl.value) && !isCssCalcExpression(decl.value)) {
      setCssVariable(view, decl.property, decl.value, true);
    }
  }
  for (const decl of varDecls) {
    if (isCssVariableExpression(decl.value) || isCssCalcExpression(decl.value)) {
      const evaluated = _evaluateCssExpressions(view, decl.property, decl.value);
      setCssVariable(view, decl.property, evaluated === unsetValue ? null : evaluated, true);
    }
  }

  // Unset previously set inline properties that are not in the new inline style string
  const prevInline = viewInlineProps.get(view);
  if (prevInline) {
    for (const oldProp of prevInline) {
      if (!nextDeclared.has(oldProp)) {
        try {
          applyCssPropertyValue(view, oldProp, unsetValue, 'local');
        } catch {
          // Ignore unset failures
        }
      }
    }
  }

  const appliedSet = new Set<string>();
  for (const decl of propDecls) {
    try {
      const value =
        isCssVariableExpression(decl.value) ||
        isCssCalcExpression(decl.value) ||
        hasCssMathFunction(decl.value)
          ? _evaluateCssExpressions(view, decl.property, decl.value)
          : decl.value;
      applyCssPropertyValue(view, decl.property, value, 'local');
      appliedSet.add(decl.property);
    } catch {
      // Invalid inline values are ignored without crashing
    }
  }

  viewInlineProps.set(view, appliedSet);

  // If inline style updated or cleared CSS variables and the view belongs to an active scope, re-apply CSS
  if (varDecls.length > 0 || hadInlineVars) {
    const ownScope = view.styleScope;
    const scope =
      ownScope && ownScope._hasExplicitCss
        ? ownScope
        : (viewActiveScope.get(view) ?? ownScope);
    scope?.apply(view);
  }
}

registerCssPropertyDispatch({
  applyCssPropertyValue,
  applyInlineStyle,
});
