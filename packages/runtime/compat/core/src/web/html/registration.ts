/**
 * Element descriptors and idempotent registration wiring for Mason HTML elements
 * (`<details>`, `<table>`, `<select>`, etc.) and `innerHTML` / `textContent` hooks.
 */

import {
  registerMasonExtraElements,
  registerMasonHtmlHooks,
  type MasonElementDescriptor,
} from '../../mason.js';
import { MasonDetails, MasonSummary } from './details.js';
import { getInnerHtml, getTextContent, setInnerHtml, setTextContent } from './inner-html.js';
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

export const MASON_HTML_ELEMENT_DESCRIPTORS: readonly MasonElementDescriptor[] = [
  // Lowercase HTML tags
  { tag: 'details', ctor: MasonDetails, kind: 'container', group: 'web' },
  { tag: 'summary', ctor: MasonSummary, kind: 'container', group: 'web' },
  { tag: 'table', ctor: MasonTable, kind: 'container', group: 'web' },
  { tag: 'caption', ctor: MasonCaption, kind: 'container', group: 'web' },
  { tag: 'thead', ctor: MasonThead, kind: 'container', group: 'web' },
  { tag: 'tbody', ctor: MasonTbody, kind: 'container', group: 'web' },
  { tag: 'tfoot', ctor: MasonTfoot, kind: 'container', group: 'web' },
  { tag: 'tr', ctor: MasonTr, kind: 'container', group: 'web' },
  { tag: 'th', ctor: MasonTh, kind: 'container', group: 'web' },
  { tag: 'td', ctor: MasonTd, kind: 'container', group: 'web' },
  { tag: 'select', ctor: MasonSelect, kind: 'container', group: 'web' },
  { tag: 'option', ctor: MasonOption, kind: 'container', group: 'web' },
  { tag: 'optgroup', ctor: MasonOptGroup, kind: 'container', group: 'web' },
  // PascalCase Mason aliases
  { tag: 'Details', ctor: MasonDetails, kind: 'container', group: 'mason' },
  { tag: 'Summary', ctor: MasonSummary, kind: 'container', group: 'mason' },
  { tag: 'Table', ctor: MasonTable, kind: 'container', group: 'mason' },
  { tag: 'Caption', ctor: MasonCaption, kind: 'container', group: 'mason' },
  { tag: 'Thead', ctor: MasonThead, kind: 'container', group: 'mason' },
  { tag: 'Tbody', ctor: MasonTbody, kind: 'container', group: 'mason' },
  { tag: 'Tfoot', ctor: MasonTfoot, kind: 'container', group: 'mason' },
  { tag: 'Tr', ctor: MasonTr, kind: 'container', group: 'mason' },
  { tag: 'Th', ctor: MasonTh, kind: 'container', group: 'mason' },
  { tag: 'Td', ctor: MasonTd, kind: 'container', group: 'mason' },
  { tag: 'Select', ctor: MasonSelect, kind: 'container', group: 'mason' },
  { tag: 'Option', ctor: MasonOption, kind: 'container', group: 'mason' },
  { tag: 'OptGroup', ctor: MasonOptGroup, kind: 'container', group: 'mason' },
];

let registeredHtmlElements = false;

/**
 * Register all HTML elements (`details`, `summary`, `table`, `thead`, `tbody`, `tfoot`,
 * `tr`, `th`, `td`, `select`, `option`, `optgroup`, + PascalCase aliases) in `MASON_ELEMENTS`
 * and install `innerHTML` / `textContent` hooks on `MasonView` / `MasonText`. Idempotent.
 */
export function ensureMasonHtmlElementsRegistered(): void {
  if (registeredHtmlElements) return;
  registeredHtmlElements = true;
  registerMasonExtraElements(MASON_HTML_ELEMENT_DESCRIPTORS);
  registerMasonHtmlHooks({
    setInnerHtml,
    getInnerHtml,
    getTextContent,
    setTextContent,
  });
}
