import type { NodeId } from '@ns-experiment/kernel';
import type { DesktopHostEvent, DesktopRuntime } from '../runtime.js';
import type { CompatViewNode, DesktopCompatMountOptions, SyncedState } from './types.js';

export interface DesktopEventRouterContext {
  readonly runtime: DesktopRuntime;
  readonly options: DesktopCompatMountOptions;
  readonly nodeIdToView: Map<NodeId, CompatViewNode>;
  readonly viewToState: Map<CompatViewNode, SyncedState>;
  readonly markClosed: () => void;
  readonly scheduleSync: () => void;
}

export function routeDesktopHostEvent(
  ev: DesktopHostEvent,
  ctx: DesktopEventRouterContext,
): void {
  if (ev.type === 'close') {
    ctx.markClosed();
    ctx.options.onClose?.();
    return;
  }
  if (ev.type === 'resize') {
    ctx.options.onResize?.(ev.width ?? ctx.runtime.width, ev.height ?? ctx.runtime.height);
    ctx.options.onFrameStats?.(ctx.runtime.getStats());
    return;
  }
  const view = ctx.nodeIdToView.get(ev.nodeId as NodeId);
  if (!view) return;
  const st = ctx.viewToState.get(view);

  switch (ev.type) {
    case 'tap':
      if (typeof view._onSabUiEvent === 'function') {
        view._onSabUiEvent('tap');
      } else if (typeof view._emitTap === 'function') {
        view._emitTap();
      } else {
        view.notify?.({ eventName: 'tap', object: view });
      }
      ctx.scheduleSync();
      break;
    case 'hover':
      if (view.hasListeners?.('hover')) {
        view.notify?.({ eventName: 'hover', object: view, x: ev.x ?? 0, y: ev.y ?? 0 });
      }
      break;
    case 'textChange':
      if (st) st.props.set('txt', ev.text ?? '');
      if (typeof view._onSabUiEvent === 'function') {
        view._onSabUiEvent('textChange', ev.text ?? '');
      } else {
        view.text = ev.text ?? '';
        view.notify?.({ eventName: 'textChange', object: view, value: ev.text ?? '' });
      }
      ctx.scheduleSync();
      break;
    case 'checkedChange':
      if (st) st.props.set('chk', Boolean(ev.checked));
      if (typeof view._onSabUiEvent === 'function') {
        view._onSabUiEvent('checkedChange', ev.checked ? 'true' : 'false');
      } else {
        view.checked = Boolean(ev.checked);
        view.notify?.({ eventName: 'checkedChange', object: view, value: Boolean(ev.checked) });
      }
      ctx.scheduleSync();
      break;
    case 'valueChange':
      if (st) st.props.set('sVal', ev.value ?? 0);
      if (typeof view._onSabUiEvent === 'function') {
        view._onSabUiEvent('valueChange', String(ev.value ?? 0));
      } else {
        view.value = ev.value ?? 0;
        view.notify?.({ eventName: 'valueChange', object: view, value: ev.value ?? 0 });
      }
      ctx.scheduleSync();
      break;
    case 'scroll':
      if (typeof view._onSabUiEvent === 'function') {
        view._onSabUiEvent('scroll', `${ev.scrollX ?? 0},${ev.scrollY ?? 0}`);
      } else {
        view.notify?.({
          eventName: 'scroll',
          object: view,
          scrollX: ev.scrollX ?? 0,
          scrollY: ev.scrollY ?? 0,
        });
      }
      break;
    case 'focus':
      if (typeof view._onSabUiEvent === 'function') {
        view._onSabUiEvent('focus');
      } else if (view.hasListeners?.('focus')) {
        view.notify?.({ eventName: 'focus', object: view });
      }
      break;
    case 'blur':
      if (typeof view._onSabUiEvent === 'function') {
        view._onSabUiEvent('blur');
      } else if (view.hasListeners?.('blur')) {
        view.notify?.({ eventName: 'blur', object: view });
      }
      break;
    case 'gesture': {
      const rawJson = ev.text ?? '{}';
      if (typeof view._onSabUiEvent === 'function') {
        view._onSabUiEvent('gesture', rawJson);
      } else {
        const gestureEventName = ev.gestureName ?? 'gesture';
        view.notify?.({
          eventName: gestureEventName,
          object: view,
          state: ev.state ?? 2,
          x: ev.x ?? 0,
          y: ev.y ?? 0,
          deltaX: ev.deltaX ?? 0,
          deltaY: ev.deltaY ?? 0,
          scale: ev.scale ?? 1,
          rotation: ev.rotation ?? 0,
          direction: ev.direction ?? 0,
        });
      }
      ctx.scheduleSync();
      break;
    }
    default:
      break;
  }
}
