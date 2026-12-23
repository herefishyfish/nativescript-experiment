import {
  createComponent as solidCreateComponent,
  createContext,
  getOwner,
  useContext,
  type JSX,
} from 'solid-js';
import { createRenderer } from 'solid-js/universal';
import {
  solidNodeRendererMap,
  type NsSolidNode,
  type NsSolidRenderer,
} from './renderer.js';

/** Solid Context holding the active `NsSolidRenderer` for the current reactive tree. */
export const NsSolidRendererContext = createContext<NsSolidRenderer | null>(null);

let activeRenderer: NsSolidRenderer | null = null;

/** Sets the module-level fallback `NsSolidRenderer` and returns the previous one. */
export function setActiveNsSolidRenderer(
  renderer: NsSolidRenderer | null,
): NsSolidRenderer | null {
  const prev = activeRenderer;
  activeRenderer = renderer;
  return prev;
}

/** Returns the active `NsSolidRenderer` (preferring the current Solid Owner context). */
export function getActiveNsSolidRenderer(): NsSolidRenderer | null {
  const owner = getOwner();
  if (owner) {
    const fromCtx = useContext(NsSolidRendererContext);
    if (fromCtx) return fromCtx;
  }
  return activeRenderer;
}

/** Executes `fn` with `renderer` temporarily bound as the active fallback renderer. */
export function withNsSolidRenderer<T>(renderer: NsSolidRenderer, fn: () => T): T {
  const prev = activeRenderer;
  activeRenderer = renderer;
  try {
    return fn();
  } finally {
    activeRenderer = prev;
  }
}

function resolveRenderer(nodeA?: NsSolidNode, nodeB?: NsSolidNode): NsSolidRenderer {
  if (nodeA) {
    const mapped = solidNodeRendererMap.get(nodeA);
    if (mapped) return mapped;
  }
  if (nodeB) {
    const mapped = solidNodeRendererMap.get(nodeB);
    if (mapped) return mapped;
  }
  const owner = getOwner();
  if (owner) {
    const fromCtx = useContext(NsSolidRendererContext);
    if (fromCtx) return fromCtx;
  }
  if (activeRenderer) return activeRenderer;
  throw new Error(
    '@ns-experiment/solid: No active NsSolidRenderer bound. ' +
      'Create one via createNsSolidHostContext(), runNativeScriptSolidApp(), or setActiveNsSolidRenderer().',
  );
}

const universal = createRenderer<NsSolidNode>({
  createElement(tag: string): NsSolidNode {
    return resolveRenderer().createElement(tag);
  },
  createTextNode(value: string): NsSolidNode {
    return resolveRenderer().createTextNode(value);
  },
  replaceText(textNode: NsSolidNode, value: string): void {
    resolveRenderer(textNode).replaceText(textNode, value);
  },
  setProperty(node: NsSolidNode, name: string, value: unknown, prev?: unknown): void {
    resolveRenderer(node).setProperty(node, name, value, prev);
  },
  insertNode(parent: NsSolidNode, node: NsSolidNode, anchor?: NsSolidNode): void {
    resolveRenderer(parent, node).insertNode(parent, node, anchor);
  },
  isTextNode(node: NsSolidNode): boolean {
    return Boolean(node?.isText);
  },
  removeNode(parent: NsSolidNode, node: NsSolidNode): void {
    resolveRenderer(parent, node).removeNode(parent, node);
  },
  getParentNode(node: NsSolidNode): NsSolidNode | undefined {
    return node?.parent ?? undefined;
  },
  getFirstChild(node: NsSolidNode): NsSolidNode | undefined {
    return node?.children[0];
  },
  getNextSibling(node: NsSolidNode): NsSolidNode | undefined {
    if (!node?.parent) return undefined;
    const idx = node.parent.children.indexOf(node);
    return idx !== -1 ? node.parent.children[idx + 1] : undefined;
  },
});

const rawRender = universal.render;

export const createComponent: typeof solidCreateComponent =
  universal.createComponent as unknown as typeof solidCreateComponent;

export const {
  effect,
  memo,
  createElement,
  createTextNode,
  insertNode,
  insert,
  spread,
  setProp,
  mergeProps,
  use,
} = universal;

/**
 * Renders a Solid reactive component tree into a NativeScript Next `NsSolidNode` container.
 * Automatically binds the container's owning `NsSolidRenderer` into Solid's context so
 * dynamic `<For>`, `<Index>`, `<Show>`, `<Switch>`, and async effects always target the
 * exact right `@ns-experiment/kernel` instance.
 */
export function render(code: () => JSX.Element, container: NsSolidNode): () => void {
  const renderer = resolveRenderer(container);
  const prev = activeRenderer;
  activeRenderer = renderer;
  try {
    const dispose = rawRender(
      () =>
        solidCreateComponent(NsSolidRendererContext.Provider, {
          value: renderer,
          get children() {
            return code();
          },
        }) as unknown as NsSolidNode,
      container,
    );
    return () => {
      withNsSolidRenderer(renderer, () => {
        dispose();
      });
    };
  } finally {
    activeRenderer = prev;
  }
}
