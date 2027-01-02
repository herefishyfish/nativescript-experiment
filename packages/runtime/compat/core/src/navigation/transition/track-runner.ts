/**
 * Track-level execution engine for page and shared-element transitions over
 * the unified `"NSA1"` SAB path and deterministic headless TS scheduler.
 */

import {
  allocateAnimId,
  encodeAnimProgram,
  sampleTrackStops,
  scheduleAnimationTask,
  type AnimTrack,
  type ResolvedCurve,
} from '../../animation-math.js';
import {
  AnimControlOp,
  AnimFlag,
  type StandardSabSession,
} from '../../sab-android.js';
import type { ViewBase } from '../../view.js';
import type { CancelableTransitionPromise, TransitionPlanTrack } from './types.js';

function isSabView(view: ViewBase): view is ViewBase & { _sabSession: StandardSabSession } {
  return view._sabNodeId !== 0 && view._sabSession !== null && !view._sabHosted;
}

export function makeCancelable(
  executor: (resolve: () => void) => void,
  onCancel: () => void,
): CancelableTransitionPromise {
  const promise = new Promise<void>(executor) as CancelableTransitionPromise;
  promise.cancel = onCancel;
  return promise;
}

export function applyTransitionTracksAt(
  tracks: readonly TransitionPlanTrack[],
  progress: number,
  curve: ResolvedCurve,
  durationMs: number,
): void {
  const clamped = progress < 0 ? 0 : progress > 1 ? 1 : progress;
  for (let i = 0; i < tracks.length; i++) {
    const tr = tracks[i]!;
    const stops = [
      { offset: 0, value: tr.from, curve },
      { offset: 1, value: tr.to, curve },
    ];
    const val = sampleTrackStops(stops, clamped, false, curve, durationMs);
    Reflect.set(tr.view, tr.propName, val);
  }
}

export function finalizeTransitionTracks(tracks: readonly TransitionPlanTrack[]): void {
  for (let i = 0; i < tracks.length; i++) {
    const tr = tracks[i]!;
    Reflect.set(tr.view, tr.propName, tr.resetAfter !== undefined ? tr.resetAfter : tr.to);
  }
}

export function resetTransitionTracks(tracks: readonly TransitionPlanTrack[]): void {
  for (let i = 0; i < tracks.length; i++) {
    const tr = tracks[i]!;
    Reflect.set(tr.view, tr.propName, tr.resetAfter !== undefined ? tr.resetAfter : tr.from);
  }
}

export function runTrackSet(
  tracks: readonly TransitionPlanTrack[],
  durationMs: number,
  delayMs: number,
  curve: ResolvedCurve,
  kind: number,
  auxNodeIdMap: ReadonlyMap<ViewBase, number> | null,
  onDone: (cancelled: boolean) => void,
): () => void {
  if (tracks.length === 0 || durationMs <= 0) {
    finalizeTransitionTracks(tracks);
    onDone(false);
    return () => {};
  }

  // Group SAB tracks per view so each SAB node gets a single atomic "NSA1" submission
  const sabByView = new Map<ViewBase & { _sabSession: StandardSabSession }, TransitionPlanTrack[]>();
  const headlessTracks: TransitionPlanTrack[] = [];
  for (let i = 0; i < tracks.length; i++) {
    const tr = tracks[i]!;
    if (isSabView(tr.view)) {
      let list = sabByView.get(tr.view);
      if (!list) {
        list = [];
        sabByView.set(tr.view, list);
      }
      list.push(tr);
    } else {
      headlessTracks.push(tr);
    }
  }

  let finished = false;
  let pendingGroups = sabByView.size + (headlessTracks.length > 0 ? 1 : 0);
  const cancels: Array<() => void> = [];

  const markGroupDone = (cancelled: boolean): void => {
    if (finished) return;
    if (cancelled) {
      finished = true;
      for (let i = 0; i < cancels.length; i++) {
        cancels[i]!();
      }
      onDone(true);
      return;
    }
    pendingGroups--;
    if (pendingGroups <= 0) {
      finished = true;
      finalizeTransitionTracks(tracks);
      onDone(false);
    }
  };

  for (const [view, viewTracks] of sabByView) {
    const session = view._sabSession;
    const nodeId = view._sabNodeId;
    const animId = allocateAnimId();
    const sabTracks: AnimTrack[] = viewTracks.map((tr) => ({
      propId: tr.trackProp,
      stops: [
        { offset: 0, value: tr.from },
        { offset: 1, value: tr.to },
      ],
    }));
    const bytes = encodeAnimProgram({
      animId,
      kind,
      flags: AnimFlag.FILL_FORWARDS | AnimFlag.INTERRUPT_EXISTING,
      durationMs,
      delayMs,
      iterations: 1,
      curve,
      tracks: sabTracks,
      auxNodeId: auxNodeIdMap?.get(view) ?? 0,
    });
    session.registerAnimationListener(animId, (eventName) => {
      if (eventName === 'anim:start') return;
      markGroupDone(eventName === 'anim:cancel');
    });
    session.submitHostAnimation(nodeId, kind, bytes);
    cancels.push(() => {
      session.unregisterAnimationListener(animId);
      session.controlHostAnimation(nodeId, AnimControlOp.CANCEL, animId, 0);
    });
  }

  if (headlessTracks.length > 0) {
    applyTransitionTracksAt(headlessTracks, 0, curve, durationMs);
    let elapsedMs = 0;
    const totalMs = delayMs + durationMs;
    const cancelTask = scheduleAnimationTask((deltaMs) => {
      if (finished) return false;
      elapsedMs += deltaMs;
      if (elapsedMs < delayMs) return true;
      if (elapsedMs >= totalMs) {
        markGroupDone(false);
        return false;
      }
      const p = (elapsedMs - delayMs) / durationMs;
      applyTransitionTracksAt(headlessTracks, p, curve, durationMs);
      return true;
    });
    cancels.push(cancelTask);
  }

  return () => {
    markGroupDone(true);
  };
}
