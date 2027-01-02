/**
 * Pure browser-safe Mason Web Compat constants and UA base stylesheet.
 *
 * Zero Node-only imports — safe in browser bundles and Node build tools alike.
 */

export const MASON_WEB_STYLE_ID = 'ns-mason-web-base' as const;

/**
 * Browser UA stylesheet making NativeScript / Mason custom element tags (`<scroll>`,
 * `<View>`, `<Text>`, `<Img>`, `<Input>`, `<TextArea>`, `<Button>`, `<GridLayout>`,
 * `<StackLayout>`, `<FlexboxLayout>`, `<DockLayout>`, `<AbsoluteLayout>`, `<ContentView>`)
 * behave like real CSS flex/block/scroll containers in web browsers.
 */
export const MASON_WEB_BASE_CSS = `
scroll, Scroll,
view, View,
text, Text,
img, Img,
input, Input,
textarea, TextArea,
button, Button,
details, summary,
table, thead, tbody, tfoot, tr, th, td,
select, option,
list, List,
listview, ListView,
collectionview, CollectionView,
nscollectionview, NsCollectionView,
gridlayout, GridLayout,
stacklayout, StackLayout,
flexboxlayout, FlexboxLayout,
docklayout, DockLayout,
absolutelayout, AbsoluteLayout,
contentview, ContentView,
page, Page,
frame, Frame {
  box-sizing: border-box;
}

view, View,
contentview, ContentView,
page, Page,
frame, Frame {
  display: block;
}

text, Text {
  display: inline;
}

img, Img {
  display: inline-block;
  object-fit: contain;
}

details {
  display: block;
}

summary {
  display: list-item;
  cursor: pointer;
}

table {
  display: table;
  border-collapse: collapse;
}

thead {
  display: table-header-group;
}

tbody {
  display: table-row-group;
}

tfoot {
  display: table-footer-group;
}

tr {
  display: table-row;
}

th, td {
  display: table-cell;
  vertical-align: inherit;
}

th {
  font-weight: bold;
  text-align: start;
}

select {
  display: inline-block;
}

option {
  display: block;
}

scroll, Scroll,
list, List,
listview, ListView,
collectionview, CollectionView,
nscollectionview, NsCollectionView {
  display: flex;
  flex-direction: column;
  overflow-x: hidden;
  overflow-y: auto;
  min-height: 0;
  min-width: 0;
  -webkit-overflow-scrolling: touch;
}

scroll[orientation="horizontal"], Scroll[orientation="horizontal"],
list[orientation="horizontal"], List[orientation="horizontal"],
listview[orientation="horizontal"], ListView[orientation="horizontal"],
collectionview[orientation="horizontal"], CollectionView[orientation="horizontal"],
nscollectionview[orientation="horizontal"], NsCollectionView[orientation="horizontal"] {
  flex-direction: row;
  overflow-x: auto;
  overflow-y: hidden;
}

scroll[orientation="both"], Scroll[orientation="both"] {
  overflow: auto;
}

gridlayout, GridLayout {
  display: grid;
}

stacklayout, StackLayout {
  display: flex;
  flex-direction: column;
}

stacklayout[orientation="horizontal"], StackLayout[orientation="horizontal"] {
  flex-direction: row;
}

flexboxlayout, FlexboxLayout {
  display: flex;
  flex-direction: row;
}

absolutelayout, AbsoluteLayout {
  display: block;
  position: relative;
}

docklayout, DockLayout {
  display: flex;
}

[hidden] {
  display: none !important;
}
`.trim();

/** CSS properties whose unitless numbers represent DIPs (`px`) in NativeScript/Mason. */
export const MASON_WEB_LENGTH_PROPERTIES: ReadonlySet<string> = new Set([
  'width',
  'height',
  'min-width',
  'max-width',
  'min-height',
  'max-height',
  'padding',
  'padding-top',
  'padding-right',
  'padding-bottom',
  'padding-left',
  'padding-inline',
  'padding-inline-start',
  'padding-inline-end',
  'padding-block',
  'padding-block-start',
  'padding-block-end',
  'margin',
  'margin-top',
  'margin-right',
  'margin-bottom',
  'margin-left',
  'margin-inline',
  'margin-inline-start',
  'margin-inline-end',
  'margin-block',
  'margin-block-start',
  'margin-block-end',
  'gap',
  'row-gap',
  'column-gap',
  'font-size',
  'border-radius',
  'border-top-left-radius',
  'border-top-right-radius',
  'border-bottom-left-radius',
  'border-bottom-right-radius',
  'border-width',
  'border-top-width',
  'border-right-width',
  'border-bottom-width',
  'border-left-width',
  'top',
  'right',
  'bottom',
  'left',
  'inset',
  'inset-inline',
  'inset-inline-start',
  'inset-inline-end',
  'inset-block',
  'inset-block-start',
  'inset-block-end',
  'letter-spacing',
  'flex-basis',
  'outline-offset',
  'outline-width',
]);

/** CSS properties whose unitless numeric values MUST remain unitless in browsers. */
export const MASON_WEB_UNITLESS_PROPERTIES: ReadonlySet<string> = new Set([
  'line-height',
  'opacity',
  'z-index',
  'flex-grow',
  'flex-shrink',
  'font-weight',
  'order',
  'aspect-ratio',
  'grid-column',
  'grid-row',
  'line-clamp',
  '-webkit-line-clamp',
  'zoom',
]);

export const MASON_WEB_BORDER_WIDTH_SIDE: Readonly<Record<string, string>> = Object.freeze({
  'border-width': 'border-style',
  'border-top-width': 'border-top-style',
  'border-right-width': 'border-right-style',
  'border-bottom-width': 'border-bottom-style',
  'border-left-width': 'border-left-style',
});

/** @internal */
export const BORDER_SHORTHAND_PROPS: ReadonlySet<string> = new Set([
  'border',
  'border-top',
  'border-right',
  'border-bottom',
  'border-left',
  'outline',
]);

/** @internal */
export const HORIZONTAL_ALIGN_MAP: Readonly<Record<string, string>> = Object.freeze({
  left: 'start',
  start: 'start',
  center: 'center',
  right: 'end',
  end: 'end',
  stretch: 'stretch',
});

/** @internal */
export const VERTICAL_ALIGN_TO_ALIGN_SELF: Readonly<Record<string, string>> = Object.freeze({
  top: 'flex-start',
  middle: 'center',
  center: 'center',
  bottom: 'flex-end',
  stretch: 'stretch',
});
