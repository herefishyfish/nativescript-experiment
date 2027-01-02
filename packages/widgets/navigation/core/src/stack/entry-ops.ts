import {
  freezeEntry,
  type MutableStackEntry,
  type NavStackEntry,
  type PendingFragmentCommit,
} from './types.js';

export interface StackEntryStore<TParams> {
  readonly items: MutableStackEntry<TParams>[];
  readonly fragmentCommittedKeys: Set<string>;
  readonly pendingFragmentCommits: Map<string, PendingFragmentCommit>;
}

export function findTopNonExiting<TParams>(
  items: readonly MutableStackEntry<TParams>[],
): MutableStackEntry<TParams> | null {
  for (let i = items.length - 1; i >= 0; i -= 1) {
    const item = items[i]!;
    if (item.state !== 'exiting') return item;
  }
  return null;
}

export function collectNonExitingIndices<TParams>(
  items: readonly MutableStackEntry<TParams>[],
): number[] {
  const indices: number[] = [];
  for (let i = 0; i < items.length; i += 1) {
    if (items[i]!.state !== 'exiting') indices.push(i);
  }
  return indices;
}

export function removeEntryAt<TParams>(
  store: StackEntryStore<TParams>,
  index: number,
): NavStackEntry<TParams> {
  const item = store.items.splice(index, 1)[0]!;
  store.fragmentCommittedKeys.delete(item.key);
  store.pendingFragmentCommits.delete(item.key);
  return freezeEntry(item);
}

export function removeEntriesBelow<TParams>(
  store: StackEntryStore<TParams>,
  entryKey: string,
): NavStackEntry<TParams>[] {
  const targetIdx = store.items.findIndex((e) => e.key === entryKey);
  if (targetIdx <= 0) return [];
  const removedItems = store.items.splice(0, targetIdx);
  for (const item of removedItems) {
    store.fragmentCommittedKeys.delete(item.key);
    store.pendingFragmentCommits.delete(item.key);
  }
  return removedItems.map((e) => freezeEntry(e));
}

export function removeSkippedPopEntries<TParams>(
  store: StackEntryStore<TParams>,
  freshIndices: readonly number[],
  revealPosition: number,
): NavStackEntry<TParams>[] {
  const skippedKeys = new Set<string>();
  for (let i = revealPosition + 1; i < freshIndices.length - 1; i += 1) {
    const idx = freshIndices[i]!;
    skippedKeys.add(store.items[idx]!.key);
  }
  const removed: NavStackEntry<TParams>[] = [];
  for (let i = store.items.length - 1; i >= 0; i -= 1) {
    const candidate = store.items[i]!;
    if (skippedKeys.has(candidate.key)) {
      removed.push(removeEntryAt(store, i));
    }
  }
  return removed;
}

export function flushTransitioningEntries<TParams>(
  store: StackEntryStore<TParams>,
): { removed: NavStackEntry<TParams>[]; changed: boolean } {
  const removed: NavStackEntry<TParams>[] = [];
  let changed = false;
  for (let i = store.items.length - 1; i >= 0; i -= 1) {
    const item = store.items[i]!;
    if (item.state === 'exiting') {
      removed.push(removeEntryAt(store, i));
      changed = true;
    } else if (item.state === 'entering') {
      item.state = 'active';
      changed = true;
    }
  }
  return { removed, changed };
}

export function clearStackEntries<TParams>(
  store: StackEntryStore<TParams>,
  keepActive: boolean,
): NavStackEntry<TParams>[] {
  const removed: NavStackEntry<TParams>[] = [];
  if (!keepActive) {
    while (store.items.length > 0) {
      const item = store.items.pop()!;
      store.fragmentCommittedKeys.delete(item.key);
      store.pendingFragmentCommits.delete(item.key);
      removed.push(freezeEntry(item));
    }
    return removed;
  }

  const top = findTopNonExiting(store.items);
  if (!top) {
    while (store.items.length > 0) {
      const item = store.items.pop()!;
      store.fragmentCommittedKeys.delete(item.key);
      store.pendingFragmentCommits.delete(item.key);
      removed.push(freezeEntry(item));
    }
    return removed;
  }

  top.state = 'active';
  for (let i = store.items.length - 1; i >= 0; i -= 1) {
    const item = store.items[i]!;
    if (item !== top) {
      removed.push(removeEntryAt(store, i));
    }
  }
  return removed;
}
