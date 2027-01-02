/**
 * CSS specificity computation and CSS Cascade Level 5 `@layer` rank calculation.
 */

import type { CompoundSelector, ParsedSelector, SpecificityTuple } from './types.js';

/** Canonical lookup key for a hierarchical `@layer` path. */
export function layerPathToKey(path: readonly string[]): string {
  return path.join('\u0000');
}

interface LayerTreeNode {
  name: string;
  pathKey: string;
  children: LayerTreeNode[];
  childMap: Map<string, LayerTreeNode>;
}

/**
 * Compute CSS Cascade Level 5 post-order layer ranks from ordered `@layer` declarations.
 *
 * Lower rank = lower priority for normal declarations, higher priority for `!important`.
 * Sub-layers always receive lower ranks than direct rules in their parent layer.
 * Unlayered rules use `Number.POSITIVE_INFINITY` (highest normal priority, lowest `!important` priority).
 */
export function computeCascadeLayerRanks(
  layerDeclarations: readonly (readonly string[])[],
): Map<string, number> {
  const root: LayerTreeNode = {
    name: '',
    pathKey: '',
    children: [],
    childMap: new Map<string, LayerTreeNode>(),
  };

  for (const path of layerDeclarations) {
    if (!path || path.length === 0) continue;
    let current = root;
    const prefix: string[] = [];
    for (const rawSeg of path) {
      const seg = rawSeg.trim();
      if (!seg) continue;
      prefix.push(seg);
      let child = current.childMap.get(seg);
      if (!child) {
        child = {
          name: seg,
          pathKey: layerPathToKey(prefix),
          children: [],
          childMap: new Map<string, LayerTreeNode>(),
        };
        current.childMap.set(seg, child);
        current.children.push(child);
      }
      current = child;
    }
  }

  const ranks = new Map<string, number>();
  let nextRank = 0;
  const visit = (node: LayerTreeNode): void => {
    for (const child of node.children) {
      visit(child);
    }
    if (node !== root) {
      ranks.set(node.pathKey, nextRank++);
    }
  };
  visit(root);
  return ranks;
}

export function specificityToNumber(tuple: SpecificityTuple): number {
  const a = Math.min(0xff, Math.max(0, tuple[0]));
  const b = Math.min(0xff, Math.max(0, tuple[1]));
  const c = Math.min(0xff, Math.max(0, tuple[2]));
  return a * 0x10000 + b * 0x100 + c;
}

export function compareSpecificity(a: SpecificityTuple, b: SpecificityTuple): number {
  if (a[0] !== b[0]) return a[0] - b[0];
  if (a[1] !== b[1]) return a[1] - b[1];
  return a[2] - b[2];
}

export function addSpecificity(a: SpecificityTuple, b: SpecificityTuple): SpecificityTuple {
  return [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
}

function maxSpecificity(list: readonly ParsedSelector[]): SpecificityTuple {
  let best: SpecificityTuple = [0, 0, 0];
  for (const sel of list) {
    if (compareSpecificity(sel.specificityTuple, best) > 0) {
      best = sel.specificityTuple;
    }
  }
  return best;
}

export function computeCompoundSpecificity(compound: CompoundSelector): SpecificityTuple {
  let ids = compound.id !== undefined ? 1 : 0;
  let classes = compound.classes.length + compound.attributes.length;
  let types = (compound.type !== undefined ? 1 : 0) + (compound.pseudoElement !== undefined ? 1 : 0);

  for (const pseudo of compound.pseudoClasses) {
    if (pseudo.kind === 'simple' || pseudo.kind === 'nth-child' || pseudo.kind === 'nth-last-child') {
      classes += 1;
    } else if (pseudo.kind === 'where') {
      // `:where(...)` always has zero specificity (CSS Selectors Level 4).
    } else {
      // `:not(...)` and `:is(...)` take the highest specificity among their selector arguments.
      const inner = maxSpecificity(pseudo.selectors);
      ids += inner[0];
      classes += inner[1];
      types += inner[2];
    }
  }

  return [ids, classes, types];
}
