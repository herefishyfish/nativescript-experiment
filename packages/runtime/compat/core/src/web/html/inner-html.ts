/**
 * Safe `textContent` and `innerHTML` hydration / serialization for Mason views.
 */

import { applyInlineStyle } from '../../css/css-tree.js';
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
  MasonImage,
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
  MasonScroll,
  MasonSmall,
  MasonStrong,
  MasonText,
  MasonTextArea,
  MasonU,
  MasonUl,
  MasonView,
} from '../../mason.js';
import type { ViewBase } from '../../view/view-base.js';
import { setAriaAttribute, setTabIndex } from '../aria.js';
import { MasonDetails, MasonSummary } from './details.js';
import {
  VOID_TAGS,
  escapeHtmlAttr,
  escapeHtmlText,
  flattenHtmlNodesText,
  parseSimpleHtmlFragment,
  type SimpleHtmlElement,
  type SimpleHtmlNode,
} from './parser.js';
import { MasonOptGroup, MasonOption, MasonSelect } from './select.js';
import {
  MasonCaption,
  MasonTable,
  MasonTbody,
  MasonTd,
  MasonTfoot,
  MasonTh,
  MasonThead,
  MasonTr,
} from './table.js';

interface HtmlAttributeTarget extends ViewBase {
  href?: string;
  src?: string;
  alt?: string;
  title?: string;
  type?: string;
  placeholder?: string;
  name?: string;
  label?: string;
  value?: string;
  colSpan?: number;
  rowSpan?: number;
  width?: number | string;
  height?: number | string;
  disabled?: boolean;
  isEnabled?: boolean;
  readonly?: boolean;
  display?: string;
}

interface TextBearingView extends ViewBase {
  text?: string;
  removeChildren?: () => void;
}

const HTML_TAG_CONSTRUCTORS: Readonly<Record<string, new () => ViewBase>> = {
  div: MasonView,
  main: MasonView,
  section: MasonView,
  header: MasonView,
  footer: MasonView,
  nav: MasonView,
  article: MasonView,
  aside: MasonView,
  ul: MasonUl,
  ol: MasonOl,
  li: MasonLi,
  hr: MasonHr,
  br: MasonBr,
  button: MasonButton,
  form: MasonForm,
  figure: MasonFigure,
  figcaption: MasonFigcaption,
  dl: MasonDl,
  dt: MasonDt,
  dd: MasonDd,
  details: MasonDetails,
  summary: MasonSummary,
  table: MasonTable,
  caption: MasonCaption,
  thead: MasonThead,
  tbody: MasonTbody,
  tfoot: MasonTfoot,
  tr: MasonTr,
  th: MasonTh,
  td: MasonTd,
  select: MasonSelect,
  option: MasonOption,
  optgroup: MasonOptGroup,
  span: MasonText,
  p: MasonP,
  label: MasonLabel,
  a: MasonA,
  h1: MasonH1,
  h2: MasonH2,
  h3: MasonH3,
  h4: MasonH4,
  h5: MasonH5,
  h6: MasonH6,
  code: MasonCode,
  pre: MasonPre,
  b: MasonB,
  strong: MasonStrong,
  em: MasonEm,
  i: MasonI,
  blockquote: MasonBlockquote,
  small: MasonSmall,
  mark: MasonMark,
  u: MasonU,
  s: MasonS,
  del: MasonDel,
  ins: MasonIns,
  kbd: MasonKbd,
  samp: MasonSamp,
  cite: MasonCite,
  img: MasonImage,
  scroll: MasonScroll,
  input: MasonInput,
  textarea: MasonTextArea,
};

function applyParsedAttributes(view: ViewBase, el: SimpleHtmlElement): void {
  const a = el.attrs;
  const v: HtmlAttributeTarget = view;

  if (a['id']) view.id = a['id'];
  if (a['class']) view.className = a['class'];
  if (a['style']) applyInlineStyle(view, a['style']);
  if (a['href'] !== undefined && 'href' in v) v.href = a['href'];
  if (a['src'] !== undefined && 'src' in v) v.src = a['src'];
  if (a['alt'] !== undefined) v.alt = a['alt'];
  if (a['title'] !== undefined) v.title = a['title'];
  if (a['type'] !== undefined && 'type' in v) v.type = a['type'];
  if (a['placeholder'] !== undefined && 'placeholder' in v) v.placeholder = a['placeholder'];
  if (a['name'] !== undefined && 'name' in v) v.name = a['name'];
  if (a['label'] !== undefined && 'label' in v) v.label = a['label'];
  if (a['value'] !== undefined && 'value' in v) v.value = a['value'];
  if (a['colspan'] !== undefined && 'colSpan' in v) v.colSpan = Number.parseInt(a['colspan'], 10);
  if (a['rowspan'] !== undefined && 'rowSpan' in v) v.rowSpan = Number.parseInt(a['rowspan'], 10);
  if (a['width'] && /^\d+(\.\d+)?$/.test(a['width'])) v.width = Number(a['width']);
  if (a['height'] && /^\d+(\.\d+)?$/.test(a['height'])) v.height = Number(a['height']);

  if ('disabled' in a) {
    if ('disabled' in v) v.disabled = true;
    else if ('isEnabled' in v) v.isEnabled = false;
  }
  if ('readonly' in a && 'readonly' in v) v.readonly = true;
  if ('open' in a && view instanceof MasonDetails) view.open = true;
  if ('selected' in a && view instanceof MasonOption) view.selected = true;
  if ('hidden' in a) v.display = 'none';

  if (a['tabindex'] !== undefined) {
    setTabIndex(view, a['tabindex']);
  }

  for (const attr in a) {
    if (attr === 'role' || attr.startsWith('aria-')) {
      setAriaAttribute(view, attr, a[attr]);
    }
  }
}

function createViewFromHtmlElement(el: SimpleHtmlElement): ViewBase {
  const Ctor = HTML_TAG_CONSTRUCTORS[el.tag] ?? MasonView;
  const view = new Ctor();
  if (!(el.tag in HTML_TAG_CONSTRUCTORS)) {
    view.cssType = el.tag;
  }
  applyParsedAttributes(view, el);

  if (view instanceof MasonText) {
    view.text = flattenHtmlNodesText(el.children);
    return view;
  }
  if (view instanceof MasonTextArea) {
    view.value = flattenHtmlNodesText(el.children).replace(/^\n/, '');
    return view;
  }
  if (view instanceof MasonOption) {
    const txt = flattenHtmlNodesText(el.children).trim();
    if (txt) view.text = txt;
    return view;
  }

  appendHtmlNodesToContainer(view, el.children);
  return view;
}

function appendHtmlNodesToContainer(parent: ViewBase, nodes: SimpleHtmlNode[]): void {
  for (let i = 0; i < nodes.length; i++) {
    const node = nodes[i]!;
    if (typeof node === 'string') {
      if (!node.trim()) continue;
      const textView = new MasonText();
      textView.text = node;
      if (typeof parent.addChild === 'function') {
        parent.addChild(textView);
      }
      continue;
    }
    const childView = createViewFromHtmlElement(node);
    if (typeof parent.addChild === 'function') {
      parent.addChild(childView);
    }
  }
}

function clearViewChildren(view: ViewBase): void {
  const target: TextBearingView = view;
  if (typeof target.removeChildren === 'function') {
    target.removeChildren();
  } else if (typeof view.removeChild === 'function') {
    const children = [...view._children];
    for (let i = children.length - 1; i >= 0; i--) {
      const c = children[i];
      if (c) view.removeChild(c);
    }
  }
  if (view instanceof MasonView && view.text) {
    view.text = '';
  }
}

/** Recursively read all visible text content from a view and its descendants. */
export function getTextContent(view: ViewBase): string {
  if (view instanceof MasonText || view instanceof MasonInput || view instanceof MasonTextArea) {
    return view.text ?? '';
  }
  if (view._children.length > 0) {
    let out = '';
    for (let i = 0; i < view._children.length; i++) {
      const child = view._children[i];
      if (child) out += getTextContent(child);
    }
    return out;
  }
  const target: TextBearingView = view;
  return typeof target.text === 'string' ? target.text : '';
}

/** Replace all children of `view` with plain text (matching DOM `Node.textContent` setter). */
export function setTextContent(view: ViewBase, value: string | null | undefined): void {
  const next = value == null ? '' : String(value);
  if (view instanceof MasonText || view instanceof MasonInput || view instanceof MasonTextArea) {
    view.text = next;
    return;
  }
  const target: TextBearingView = view;
  if (view._children.length > 0) {
    clearViewChildren(view);
  }
  if ('text' in target) {
    target.text = next;
  } else if (next.length > 0 && typeof view.addChild === 'function') {
    const t = new MasonText();
    t.text = next;
    view.addChild(t);
  }
}

/**
 * Safely parse an HTML fragment string and replace `view`'s children with Mason views.
 * Drops `<script>`, `<style>`, `<iframe>`, `on*` event attributes, and `javascript:` URLs.
 */
export function setInnerHtml(view: ViewBase, html: string): void {
  const nodes = parseSimpleHtmlFragment(html);
  if (view instanceof MasonText) {
    view.text = flattenHtmlNodesText(nodes);
    return;
  }
  clearViewChildren(view);
  appendHtmlNodesToContainer(view, nodes);
}

function serializeChildView(view: ViewBase): string {
  const tag = String(view.cssType ?? 'div').toLowerCase();
  const attrParts: string[] = [];
  if (view.id) attrParts.push(`id="${escapeHtmlAttr(view.id)}"`);
  if (view.className) attrParts.push(`class="${escapeHtmlAttr(view.className)}"`);
  if (view instanceof MasonA && view.href) attrParts.push(`href="${escapeHtmlAttr(view.href)}"`);
  if (view instanceof MasonImage && typeof view.src === 'string' && view.src) {
    attrParts.push(`src="${escapeHtmlAttr(view.src)}"`);
  }
  if (view instanceof MasonDetails && view.open) attrParts.push('open');
  if (view instanceof MasonOption && view.value !== view.textContent.trim()) {
    attrParts.push(`value="${escapeHtmlAttr(view.value)}"`);
  }

  const openTag = attrParts.length > 0 ? `<${tag} ${attrParts.join(' ')}>` : `<${tag}>`;
  if (VOID_TAGS.has(tag)) return openTag;
  if (view instanceof MasonText) {
    return `${openTag}${escapeHtmlText(view.text ?? '')}</${tag}>`;
  }
  const inner = getInnerHtml(view);
  return `${openTag}${inner}</${tag}>`;
}

/** Serialize `view`'s children back to a safe HTML fragment string. */
export function getInnerHtml(view: ViewBase): string {
  if (view instanceof MasonText) {
    return escapeHtmlText(view.text ?? '');
  }
  if (view._children.length === 0) {
    const target: TextBearingView = view;
    return typeof target.text === 'string' ? escapeHtmlText(target.text) : '';
  }
  let out = '';
  for (let i = 0; i < view._children.length; i++) {
    const child = view._children[i];
    if (child) out += serializeChildView(child);
  }
  return out;
}
