/**
 * Interactive & structural HTML elements for Mason (`<details>`/`<summary>`,
 * `<table>`/`<thead>`/`<tbody>`/`<tfoot>`/`<tr>`/`<th>`/`<td>`/`<caption>`,
 * `<select>`/`<option>`/`<optgroup>`), plus safe `textContent`, minimal dependency-free
 * HTML fragment parser (`parseSimpleHtmlFragment`), and safe `setInnerHtml` / `getInnerHtml`.
 *
 * Thin barrel re-exporting cohesive submodules under `./html/`.
 * ZERO `eval`, ZERO script execution, ZERO external parser dependencies.
 */

export { MasonDetails, MasonSummary } from './html/details.js';

export {
  MasonCaption,
  MasonTable,
  MasonTableCell,
  MasonTbody,
  MasonTd,
  MasonTfoot,
  MasonTh,
  MasonThead,
  MasonTr,
} from './html/table.js';

export { MasonOptGroup, MasonOption, MasonSelect } from './html/select.js';

export {
  decodeHtmlEntities,
  parseSimpleHtmlFragment,
  type SimpleHtmlElement,
  type SimpleHtmlNode,
} from './html/parser.js';

export {
  getInnerHtml,
  getTextContent,
  setInnerHtml,
  setTextContent,
} from './html/inner-html.js';

import {
  MASON_HTML_ELEMENT_DESCRIPTORS,
  ensureMasonHtmlElementsRegistered,
} from './html/registration.js';

export { MASON_HTML_ELEMENT_DESCRIPTORS, ensureMasonHtmlElementsRegistered };

ensureMasonHtmlElementsRegistered();
