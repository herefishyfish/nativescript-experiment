/**
 * Canonical Mason element descriptor table and deduplicated Angular element
 * registration metadata (`masonTextAngularMeta`, `masonContainerAngularMeta`,
 * `MASON_ELEMENTS`, `registerMasonExtraElements`, `registerMasonElements`).
 */

import type { LayoutBase } from '../layouts/layout-base.js';
import type { ViewBase } from '../view.js';
import { MasonImage, MasonScroll, MasonText, MasonView } from './elements.js';
import {
  MasonA,
  MasonB,
  MasonBlockquote,
  MasonBr,
  MasonButton,
  MasonCite,
  MasonCode,
  MasonDd,
  MasonDel,
  MasonDl,
  MasonDt,
  MasonEm,
  MasonFigcaption,
  MasonFigure,
  MasonForm,
  MasonH1,
  MasonH2,
  MasonH3,
  MasonH4,
  MasonH5,
  MasonH6,
  MasonHr,
  MasonI,
  MasonInput,
  MasonIns,
  MasonKbd,
  MasonLabel,
  MasonLi,
  MasonMark,
  MasonOl,
  MasonP,
  MasonPre,
  MasonS,
  MasonSamp,
  MasonSmall,
  MasonStrong,
  MasonTextArea,
  MasonU,
  MasonUl,
} from './semantic-elements.js';

export interface AngularTextNodeLike {
  text?: string;
  registerTextChange?: (cb: (t: string) => void, owner?: unknown) => void;
  unregisterTextChange?: (owner?: unknown) => void;
}

const textChildrenMap = new WeakMap<ViewBase, AngularTextNodeLike[]>();

function syncJoinedTextNodes(parent: MasonText | MasonView): void {
  const list = textChildrenMap.get(parent);
  if (!list || list.length === 0) {
    parent.text = '';
    return;
  }
  let joined = '';
  for (let i = 0; i < list.length; i++) {
    const t = list[i]?.text;
    if (t) joined += t;
  }
  parent.text = joined;
}

function insertMasonInvisibleNode(parent: MasonText | MasonView, child: AngularTextNodeLike): void {
  if (!child || typeof child.registerTextChange !== 'function') return;
  let list = textChildrenMap.get(parent);
  if (!list) {
    list = [];
    textChildrenMap.set(parent, list);
  }
  if (!list.includes(child)) {
    list.push(child);
    child.registerTextChange(() => syncJoinedTextNodes(parent), parent);
  }
  syncJoinedTextNodes(parent);
}

function removeMasonInvisibleNode(parent: MasonText | MasonView, child: AngularTextNodeLike): void {
  const list = textChildrenMap.get(parent);
  if (!list) return;
  const idx = list.indexOf(child);
  if (idx !== -1) list.splice(idx, 1);
  child?.unregisterTextChange?.(parent);
  syncJoinedTextNodes(parent);
}

export const masonTextAngularMeta = {
  skipAddToDom: false,
  insertInvisibleNode(parent: MasonText, child: AngularTextNodeLike): void {
    insertMasonInvisibleNode(parent, child);
  },
  removeInvisibleNode(parent: MasonText, child: AngularTextNodeLike): void {
    removeMasonInvisibleNode(parent, child);
  },
};

export const masonContainerAngularMeta = {
  skipAddToDom: false,
  insertChild(parent: LayoutBase, child: ViewBase, next?: ViewBase): void {
    if (next && typeof parent.getChildIndex === 'function') {
      const idx = parent.getChildIndex(next);
      if (idx > -1) {
        parent.insertChild(child, idx);
        return;
      }
    }
    parent.addChild(child);
  },
  removeChild(parent: LayoutBase, child: ViewBase): void {
    parent.removeChild(child);
  },
  insertInvisibleNode(parent: MasonView, child: AngularTextNodeLike): void {
    insertMasonInvisibleNode(parent, child);
  },
  removeInvisibleNode(parent: MasonView, child: AngularTextNodeLike): void {
    removeMasonInvisibleNode(parent, child);
  },
};

export interface MasonElementDescriptor {
  readonly tag: string;
  readonly ctor: new () => ViewBase;
  readonly kind: 'container' | 'text' | 'image' | 'scroll' | 'input' | 'void';
  readonly group: 'web' | 'mason';
}

const masonElementsList: MasonElementDescriptor[] = [
  // HTML containers
  { tag: 'div', ctor: MasonView, kind: 'container', group: 'web' },
  { tag: 'main', ctor: MasonView, kind: 'container', group: 'web' },
  { tag: 'section', ctor: MasonView, kind: 'container', group: 'web' },
  { tag: 'header', ctor: MasonView, kind: 'container', group: 'web' },
  { tag: 'footer', ctor: MasonView, kind: 'container', group: 'web' },
  { tag: 'nav', ctor: MasonView, kind: 'container', group: 'web' },
  { tag: 'article', ctor: MasonView, kind: 'container', group: 'web' },
  { tag: 'aside', ctor: MasonView, kind: 'container', group: 'web' },
  { tag: 'ul', ctor: MasonUl, kind: 'container', group: 'web' },
  { tag: 'ol', ctor: MasonOl, kind: 'container', group: 'web' },
  { tag: 'li', ctor: MasonLi, kind: 'container', group: 'web' },
  { tag: 'hr', ctor: MasonHr, kind: 'container', group: 'web' },
  { tag: 'br', ctor: MasonBr, kind: 'void', group: 'web' },
  { tag: 'button', ctor: MasonButton, kind: 'container', group: 'web' },
  { tag: 'form', ctor: MasonForm, kind: 'container', group: 'web' },
  { tag: 'figure', ctor: MasonFigure, kind: 'container', group: 'web' },
  { tag: 'figcaption', ctor: MasonFigcaption, kind: 'container', group: 'web' },
  { tag: 'dl', ctor: MasonDl, kind: 'container', group: 'web' },
  { tag: 'dt', ctor: MasonDt, kind: 'container', group: 'web' },
  { tag: 'dd', ctor: MasonDd, kind: 'container', group: 'web' },
  // HTML text & semantic phrasing
  { tag: 'span', ctor: MasonText, kind: 'text', group: 'web' },
  { tag: 'p', ctor: MasonP, kind: 'text', group: 'web' },
  { tag: 'label', ctor: MasonLabel, kind: 'text', group: 'web' },
  { tag: 'a', ctor: MasonA, kind: 'text', group: 'web' },
  { tag: 'h1', ctor: MasonH1, kind: 'text', group: 'web' },
  { tag: 'h2', ctor: MasonH2, kind: 'text', group: 'web' },
  { tag: 'h3', ctor: MasonH3, kind: 'text', group: 'web' },
  { tag: 'h4', ctor: MasonH4, kind: 'text', group: 'web' },
  { tag: 'h5', ctor: MasonH5, kind: 'text', group: 'web' },
  { tag: 'h6', ctor: MasonH6, kind: 'text', group: 'web' },
  { tag: 'code', ctor: MasonCode, kind: 'text', group: 'web' },
  { tag: 'pre', ctor: MasonPre, kind: 'text', group: 'web' },
  { tag: 'b', ctor: MasonB, kind: 'text', group: 'web' },
  { tag: 'strong', ctor: MasonStrong, kind: 'text', group: 'web' },
  { tag: 'em', ctor: MasonEm, kind: 'text', group: 'web' },
  { tag: 'i', ctor: MasonI, kind: 'text', group: 'web' },
  { tag: 'blockquote', ctor: MasonBlockquote, kind: 'text', group: 'web' },
  { tag: 'small', ctor: MasonSmall, kind: 'text', group: 'web' },
  { tag: 'mark', ctor: MasonMark, kind: 'text', group: 'web' },
  { tag: 'u', ctor: MasonU, kind: 'text', group: 'web' },
  { tag: 's', ctor: MasonS, kind: 'text', group: 'web' },
  { tag: 'del', ctor: MasonDel, kind: 'text', group: 'web' },
  { tag: 'ins', ctor: MasonIns, kind: 'text', group: 'web' },
  { tag: 'kbd', ctor: MasonKbd, kind: 'text', group: 'web' },
  { tag: 'samp', ctor: MasonSamp, kind: 'text', group: 'web' },
  { tag: 'cite', ctor: MasonCite, kind: 'text', group: 'web' },
  // Media, scroll, input, textarea
  { tag: 'img', ctor: MasonImage, kind: 'image', group: 'web' },
  { tag: 'scroll', ctor: MasonScroll, kind: 'scroll', group: 'web' },
  { tag: 'input', ctor: MasonInput, kind: 'input', group: 'web' },
  { tag: 'textarea', ctor: MasonTextArea, kind: 'input', group: 'web' },
  // Mason PascalCase widget aliases
  { tag: 'View', ctor: MasonView, kind: 'container', group: 'mason' },
  { tag: 'Text', ctor: MasonText, kind: 'text', group: 'mason' },
  { tag: 'Img', ctor: MasonImage, kind: 'image', group: 'mason' },
  { tag: 'Scroll', ctor: MasonScroll, kind: 'scroll', group: 'mason' },
  { tag: 'Input', ctor: MasonInput, kind: 'input', group: 'mason' },
  { tag: 'TextArea', ctor: MasonTextArea, kind: 'input', group: 'mason' },
  { tag: 'Button', ctor: MasonButton, kind: 'container', group: 'mason' },
  { tag: 'Br', ctor: MasonBr, kind: 'void', group: 'mason' },
  { tag: 'Ul', ctor: MasonUl, kind: 'container', group: 'mason' },
  { tag: 'Ol', ctor: MasonOl, kind: 'container', group: 'mason' },
  { tag: 'Li', ctor: MasonLi, kind: 'container', group: 'mason' },
  { tag: 'UnorderedList', ctor: MasonUl, kind: 'container', group: 'mason' },
  { tag: 'OrderedList', ctor: MasonOl, kind: 'container', group: 'mason' },
];

export const MASON_ELEMENTS: readonly MasonElementDescriptor[] = masonElementsList;

/** @internal Append additional Mason HTML element descriptors (e.g. from `web/html-elements.ts`) idempotently. */
export function registerMasonExtraElements(descriptors: readonly MasonElementDescriptor[]): void {
  const existing = new Set(masonElementsList.map((d) => d.tag));
  for (let i = 0; i < descriptors.length; i++) {
    const desc = descriptors[i]!;
    if (!existing.has(desc.tag)) {
      masonElementsList.push(desc);
      existing.add(desc.tag);
    }
  }
}

export type AngularRegisterElementFn = (
  elementName: string,
  resolver: () => new () => unknown,
  meta?: Record<string, unknown>,
) => void;

/**
 * Register all cross-platform Mason HTML & Mason elements with `@nativescript/angular`'s
 * `registerElement()`.
 */
export function registerMasonElements(
  registerElementFn: AngularRegisterElementFn,
  options: { mason?: boolean; web?: boolean } = {},
): void {
  const { mason = true, web = true } = options;
  for (let i = 0; i < MASON_ELEMENTS.length; i++) {
    const desc = MASON_ELEMENTS[i]!;
    if (desc.group === 'web' && !web) continue;
    if (desc.group === 'mason' && !mason) continue;
    const meta =
      desc.kind === 'text'
        ? masonTextAngularMeta
        : desc.kind === 'container' || desc.kind === 'scroll'
          ? masonContainerAngularMeta
          : undefined;
    registerElementFn(desc.tag, () => desc.ctor, meta);
  }
}
