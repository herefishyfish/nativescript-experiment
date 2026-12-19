/**
 * Strictly typed declarative template DSL for `@ns-experiment/widget-collection-view`.
 *
 * Templates are compiled ONCE on the native side into pre-allocated `ViewHolder`s with
 * dense indexed `SlotBinding[]` arrays, enabling 0 `findViewById` and 0 JS/JNI calls per
 * scroll frame during 90Hz/120Hz fling scrolling.
 */

export type DimensionInput = number | 'auto' | 'wrap' | 'match' | '100%' | 'fill';

export type EdgeInsetsInput =
  | number
  | readonly [number, number]
  | readonly [number, number, number, number]
  | {
      readonly top?: number | undefined;
      readonly right?: number | undefined;
      readonly bottom?: number | undefined;
      readonly left?: number | undefined;
    };

export type AlignSelfInput =
  | 'start'
  | 'center'
  | 'end'
  | 'top'
  | 'bottom'
  | 'center-vertical'
  | 'center-horizontal'
  | 'top-end'
  | 'bottom-end'
  | 'bottom-start';

export type JustifyContentInput = 'start' | 'center' | 'end' | 'flex-start' | 'flex-end';
export type AlignItemsInput = 'start' | 'center' | 'end' | 'flex-start' | 'flex-end';
export type TextAlignInput = 'start' | 'left' | 'center' | 'right' | 'end';
export type EllipsizeInput = 'end' | 'start' | 'middle' | 'marquee' | 'none';
export type ImageScaleTypeInput =
  | 'centerCrop'
  | 'fitCenter'
  | 'fitXY'
  | 'centerInside'
  | 'center'
  | 'fitStart'
  | 'fitEnd'
  | 'aspectFit'
  | 'contain'
  | 'fill'
  | 'stretch';

export type ColorInput = string | number;

/** Common layout, visual, and dynamic binding properties shared by all template nodes. */
export interface CollectionNodeBaseProps {
  readonly width?: DimensionInput | undefined;
  readonly height?: DimensionInput | undefined;
  readonly weight?: number | undefined;
  readonly margin?: EdgeInsetsInput | undefined;
  readonly marginLeft?: number | undefined;
  readonly marginTop?: number | undefined;
  readonly marginRight?: number | undefined;
  readonly marginBottom?: number | undefined;
  readonly padding?: EdgeInsetsInput | undefined;
  readonly paddingLeft?: number | undefined;
  readonly paddingTop?: number | undefined;
  readonly paddingRight?: number | undefined;
  readonly paddingBottom?: number | undefined;
  readonly bgColor?: ColorInput | undefined;
  readonly backgroundColor?: ColorInput | undefined;
  readonly cornerRadius?: number | undefined;
  readonly borderWidth?: number | undefined;
  readonly borderColor?: ColorInput | undefined;
  readonly alignSelf?: AlignSelfInput | undefined;
  /** Item field key controlling view visibility (`boolean` / `'visible'` / `'hidden'` / `'gone'`). */
  readonly visibleBind?: string | undefined;
  /** Item field key dynamically binding background color (hex string or ARGB integer). */
  readonly bgBind?: string | undefined;
  /** Item field key dynamically binding view opacity (`0..1`). */
  readonly opacityBind?: string | undefined;
  /** Item field key dynamically binding left padding in dp (e.g. threaded reply indentation). */
  readonly padLeftBind?: string | undefined;
  /** Optional named sub-element tap action emitted via `itemAction` (`"${index}:${tapAction}"`). */
  readonly tapAction?: string | undefined;
}

export interface CollectionContainerProps extends CollectionNodeBaseProps {
  readonly gap?: number | undefined;
  readonly justifyContent?: JustifyContentInput | undefined;
  readonly alignItems?: AlignItemsInput | undefined;
}

export interface CollectionTextProps extends CollectionNodeBaseProps {
  readonly bind?: string | undefined;
  readonly text?: string | undefined;
  readonly fontSize?: number | undefined;
  readonly bold?: boolean | undefined;
  readonly italic?: boolean | undefined;
  readonly color?: ColorInput | undefined;
  readonly colorBind?: string | undefined;
  readonly maxLines?: number | undefined;
  readonly align?: TextAlignInput | undefined;
  readonly ellipsize?: EllipsizeInput | undefined;
}

export interface CollectionImageProps extends CollectionNodeBaseProps {
  readonly bind?: string | undefined;
  readonly src?: string | undefined;
  readonly scaleType?: ImageScaleTypeInput | undefined;
  readonly placeholderColor?: ColorInput | undefined;
  readonly tintColor?: ColorInput | undefined;
  readonly tintBind?: string | undefined;
}

export interface CollectionBadgeProps extends CollectionNodeBaseProps {
  readonly bind?: string | undefined;
  readonly text?: string | undefined;
  readonly fontSize?: number | undefined;
  readonly bold?: boolean | undefined;
  readonly color?: ColorInput | undefined;
  readonly colorBind?: string | undefined;
  readonly hideWhenEmpty?: boolean | undefined;
}

export interface CollectionRowNode extends CollectionContainerProps {
  readonly type: 'row';
  readonly children: readonly CollectionTemplateNode[];
}

export interface CollectionColNode extends CollectionContainerProps {
  readonly type: 'col';
  readonly children: readonly CollectionTemplateNode[];
}

export interface CollectionBoxNode extends CollectionContainerProps {
  readonly type: 'box';
  readonly children: readonly CollectionTemplateNode[];
}

export interface CollectionTextNode extends CollectionTextProps {
  readonly type: 'text';
}

export interface CollectionImageNode extends CollectionImageProps {
  readonly type: 'image';
}

export interface CollectionBadgeNode extends CollectionBadgeProps {
  readonly type: 'badge';
}

export type CollectionTemplateNode =
  | CollectionRowNode
  | CollectionColNode
  | CollectionBoxNode
  | CollectionTextNode
  | CollectionImageNode
  | CollectionBadgeNode;

export type CollectionSpanSize = 'full' | number;

export interface CollectionTemplateOptions {
  /** Column span in multi-column grid layouts: `'full'` for full-width section headers or `1..spanCount`. */
  readonly spanSize?: CollectionSpanSize | undefined;
  /** Optional explicit cell height in dp for this template. */
  readonly height?: number | undefined;
}

export interface CollectionTemplateDefinition {
  readonly name: string;
  readonly spanSize?: CollectionSpanSize | undefined;
  readonly height?: number | undefined;
  readonly root: CollectionTemplateNode;
}

export type CollectionTemplateMap = Readonly<
  Record<string, CollectionTemplateDefinition | CollectionTemplateNode>
>;

function stripUndefined<T extends Record<string, unknown>>(obj: T): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v !== undefined) {
      out[k] = v;
    }
  }
  return out;
}

function isTemplateNode(value: unknown): value is CollectionTemplateNode {
  return (
    typeof value === 'object' &&
    value !== null &&
    'type' in value &&
    typeof (value as { type: unknown }).type === 'string'
  );
}

function normalizeContainerArgs(
  propsOrFirstChild?: CollectionContainerProps | CollectionTemplateNode,
  restChildren: readonly CollectionTemplateNode[] = [],
): { props: CollectionContainerProps; children: readonly CollectionTemplateNode[] } {
  if (propsOrFirstChild === undefined) {
    return { props: {}, children: restChildren };
  }
  if (isTemplateNode(propsOrFirstChild)) {
    return { props: {}, children: [propsOrFirstChild, ...restChildren] };
  }
  return { props: propsOrFirstChild, children: restChildren };
}

/** Builds a horizontal container node (`LinearLayout(HORIZONTAL)`). */
export function cvRow(
  props: CollectionContainerProps,
  ...children: CollectionTemplateNode[]
): CollectionRowNode;
export function cvRow(...children: CollectionTemplateNode[]): CollectionRowNode;
export function cvRow(
  propsOrFirstChild?: CollectionContainerProps | CollectionTemplateNode,
  ...rest: CollectionTemplateNode[]
): CollectionRowNode {
  const { props, children } = normalizeContainerArgs(propsOrFirstChild, rest);
  return Object.freeze({
    ...(stripUndefined(props as Record<string, unknown>) as CollectionContainerProps),
    type: 'row' as const,
    children: Object.freeze([...children]),
  });
}

/** Builds a vertical container node (`LinearLayout(VERTICAL)`). */
export function cvCol(
  props: CollectionContainerProps,
  ...children: CollectionTemplateNode[]
): CollectionColNode;
export function cvCol(...children: CollectionTemplateNode[]): CollectionColNode;
export function cvCol(
  propsOrFirstChild?: CollectionContainerProps | CollectionTemplateNode,
  ...rest: CollectionTemplateNode[]
): CollectionColNode {
  const { props, children } = normalizeContainerArgs(propsOrFirstChild, rest);
  return Object.freeze({
    ...(stripUndefined(props as Record<string, unknown>) as CollectionContainerProps),
    type: 'col' as const,
    children: Object.freeze([...children]),
  });
}

/** Builds an overlay/stack container node (`FrameLayout`). */
export function cvBox(
  props: CollectionContainerProps,
  ...children: CollectionTemplateNode[]
): CollectionBoxNode;
export function cvBox(...children: CollectionTemplateNode[]): CollectionBoxNode;
export function cvBox(
  propsOrFirstChild?: CollectionContainerProps | CollectionTemplateNode,
  ...rest: CollectionTemplateNode[]
): CollectionBoxNode {
  const { props, children } = normalizeContainerArgs(propsOrFirstChild, rest);
  return Object.freeze({
    ...(stripUndefined(props as Record<string, unknown>) as CollectionContainerProps),
    type: 'box' as const,
    children: Object.freeze([...children]),
  });
}

/** Alias of `cvBox` for stack/overlay containers. */
export const cvStack = cvBox;

/** Builds a native `TextView` leaf node with zero-JNI data bindings (`bind`, `colorBind`, `bgBind`, `visibleBind`). */
export function cvText(props: CollectionTextProps): CollectionTextNode {
  return Object.freeze({
    ...(stripUndefined(props as Record<string, unknown>) as CollectionTextProps),
    type: 'text' as const,
  });
}

/**
 * Builds a native `ImageView` leaf node backed automatically by `NsHttpHelper.loadImageInto`
 * (downsampling + LRU cache + `cancelImageLoad` on `onViewRecycled`) and GPU `clipToOutline` rounded corners.
 */
export function cvImage(props: CollectionImageProps): CollectionImageNode {
  return Object.freeze({
    ...(stripUndefined(props as Record<string, unknown>) as CollectionImageProps),
    type: 'image' as const,
  });
}

/** Builds a pill `Badge` leaf node with rounded background, padding, `bgBind`, `colorBind`, and auto-hide when empty. */
export function cvBadge(props: CollectionBadgeProps): CollectionBadgeNode {
  return Object.freeze({
    ...(stripUndefined(props as Record<string, unknown>) as CollectionBadgeProps),
    type: 'badge' as const,
  });
}

/**
 * Defines a named cell template with optional multi-column `spanSize` (`'full'` or `1..N`)
 * and optional explicit `height` (dp).
 */
export function defineCollectionTemplate(
  name: string,
  root: CollectionTemplateNode,
  options: CollectionTemplateOptions = {},
): CollectionTemplateDefinition {
  const trimmed = name.trim();
  if (!trimmed) {
    throw new RangeError('defineCollectionTemplate requires a non-empty template name');
  }
  if (
    typeof options.spanSize === 'number' &&
    (!Number.isInteger(options.spanSize) || options.spanSize < 1)
  ) {
    throw new RangeError(
      `Collection template "${trimmed}" spanSize must be 'full' or an integer >= 1, received ${options.spanSize}`,
    );
  }
  if (options.height !== undefined && (!Number.isFinite(options.height) || options.height <= 0)) {
    throw new RangeError(
      `Collection template "${trimmed}" height must be a positive finite number (dp), received ${options.height}`,
    );
  }
  return Object.freeze({
    name: trimmed,
    ...(options.spanSize !== undefined ? { spanSize: options.spanSize } : {}),
    ...(options.height !== undefined ? { height: options.height } : {}),
    root,
  });
}

/**
 * Normalizes an array or record of template definitions into the canonical wire array
 * consumed by `NsCollectionViewTemplates.compileTemplatesJson`.
 */
export function normalizeCollectionTemplates(
  input: readonly CollectionTemplateDefinition[] | CollectionTemplateMap,
): readonly CollectionTemplateDefinition[] {
  const out: CollectionTemplateDefinition[] = [];
  const seen = new Set<string>();

  if (Array.isArray(input)) {
    for (const tpl of input as readonly CollectionTemplateDefinition[]) {
      const name = tpl.name.trim();
      if (!name) {
        throw new RangeError('Collection template name must not be empty');
      }
      if (seen.has(name)) {
        throw new RangeError(`Duplicate collection template name: "${name}"`);
      }
      seen.add(name);
      out.push(tpl);
    }
    return Object.freeze(out);
  }

  for (const [key, entry] of Object.entries(input)) {
    const name = key.trim();
    if (!name) {
      throw new RangeError('Collection template map key must not be empty');
    }
    if (seen.has(name)) {
      throw new RangeError(`Duplicate collection template name: "${name}"`);
    }
    seen.add(name);
    if (isTemplateNode(entry)) {
      out.push(defineCollectionTemplate(name, entry));
    } else {
      out.push(
        Object.freeze({
          ...entry,
          name: entry.name?.trim() || name,
        }),
      );
    }
  }
  return Object.freeze(out);
}
