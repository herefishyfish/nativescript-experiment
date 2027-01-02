import type { NodeId } from '@ns-experiment/kernel';
import type {
  FragmentActiveEvent,
  FragmentDestroyedEvent,
  FragmentHostController,
  FragmentPopEvent,
} from '../fragment-host.js';
import {
  freezeEntry,
  type MutableStackEntry,
  type NavStackEntry,
  type PendingFragmentCommit,
} from './types.js';

export function commitFragmentOp(
  fragmentHost: FragmentHostController | null,
  fragmentCommittedKeys: Set<string>,
  pending: PendingFragmentCommit,
  nodeId: NodeId,
): void {
  if (!fragmentHost) return;
  fragmentCommittedKeys.add(pending.entryKey);
  switch (pending.op) {
    case 'setRoot':
      fragmentHost.setRoot(pending.entryKey, nodeId);
      return;
    case 'push':
      fragmentHost.push({
        key: pending.entryKey,
        nodeId,
        transition: pending.transition,
        addToBackStack: pending.addToBackStack,
      });
      return;
    case 'replace':
      fragmentHost.replace({
        key: pending.entryKey,
        nodeId,
        transition: pending.transition,
        addToBackStack: pending.addToBackStack,
      });
      return;
    default: {
      const _exhaustive: never = pending.op;
      return _exhaustive;
    }
  }
}

export function commitExistingMountedEntries<TParams>(
  fragmentHost: FragmentHostController,
  items: readonly MutableStackEntry<TParams>[],
  allowEmpty: boolean,
  fragmentCommittedKeys: Set<string>,
  pendingFragmentCommits: Map<string, PendingFragmentCommit>,
): void {
  for (let i = 0; i < items.length; i += 1) {
    const item = items[i]!;
    if (item.state === 'exiting' || item.nodeId === null) continue;
    const pending = pendingFragmentCommits.get(item.key);
    if (pending) {
      pendingFragmentCommits.delete(item.key);
      commitFragmentOp(fragmentHost, fragmentCommittedKeys, pending, item.nodeId);
    } else {
      commitFragmentOp(
        fragmentHost,
        fragmentCommittedKeys,
        {
          op: i === 0 && !allowEmpty ? 'setRoot' : 'push',
          entryKey: item.key,
          transition: i === 0 ? 'none' : item.transition,
          addToBackStack: i > 0 || allowEmpty,
        },
        item.nodeId,
      );
    }
  }
}

export interface FragmentEventCallbacks<TParams> {
  readonly items: MutableStackEntry<TParams>[];
  readonly fragmentCommittedKeys: Set<string>;
  readonly pendingFragmentCommits: Map<string, PendingFragmentCommit>;
  readonly completeTransition: (entryKey?: string) => boolean;
  readonly findTopNonExiting: () => MutableStackEntry<TParams> | null;
  readonly commitMutation: (removed: readonly NavStackEntry<TParams>[]) => void;
}

export function applyNativeFragmentActive<TParams>(
  event: FragmentActiveEvent,
  ctx: FragmentEventCallbacks<TParams>,
): void {
  if (!event.key) return;
  const item = ctx.items.find((e) => e.key === event.key);
  if (!item) return;
  if (item.state === 'entering') {
    ctx.completeTransition(event.key);
  }
}

export function applyNativeFragmentDestroyed<TParams>(
  event: FragmentDestroyedEvent,
  ctx: FragmentEventCallbacks<TParams>,
): void {
  if (!event.key) return;
  const idx = ctx.items.findIndex((e) => e.key === event.key);
  if (idx < 0) return;
  const item = ctx.items[idx]!;
  // Only unmount if this entry is actually exiting (never unmount a backgrounded back-stack screen!).
  if (item.state !== 'exiting') return;
  ctx.items.splice(idx, 1);
  ctx.fragmentCommittedKeys.delete(item.key);
  ctx.pendingFragmentCommits.delete(item.key);
  ctx.commitMutation([freezeEntry(item)]);
}

export function applyNativeFragmentPop<TParams>(
  event: FragmentPopEvent,
  ctx: FragmentEventCallbacks<TParams>,
): void {
  const remainingSet = new Set(event.remainingKeys);
  const removed: NavStackEntry<TParams>[] = [];
  let changed = false;

  if (event.remainingKeys.length > 0 || event.backStackCount === 0) {
    for (let i = ctx.items.length - 1; i >= 0; i -= 1) {
      const item = ctx.items[i]!;
      if (!remainingSet.has(item.key) && ctx.fragmentCommittedKeys.has(item.key)) {
        ctx.items.splice(i, 1);
        ctx.fragmentCommittedKeys.delete(item.key);
        ctx.pendingFragmentCommits.delete(item.key);
        removed.push(freezeEntry(item));
        changed = true;
      }
    }
  } else if (event.key) {
    const idx = ctx.items.findIndex((e) => e.key === event.key);
    if (idx >= 0) {
      const item = ctx.items[idx]!;
      ctx.items.splice(idx, 1);
      ctx.fragmentCommittedKeys.delete(item.key);
      ctx.pendingFragmentCommits.delete(item.key);
      removed.push(freezeEntry(item));
      changed = true;
    }
  }

  const newTop = ctx.findTopNonExiting();
  if (newTop && newTop.state !== 'active') {
    newTop.state = 'active';
    changed = true;
  }

  if (!changed) return;
  ctx.commitMutation(removed);
}
