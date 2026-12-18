import { fromObject, type XmlNavigatedData } from '@ns-experiment/xml';
import {
  clamp,
  goBackFromEvent,
  registerPageCleanup,
  runPageCleanup,
} from '../../shared/page-helpers.js';

function formatRect(
  label: string,
  r: { readonly x: number; readonly y: number; readonly width: number; readonly height: number },
): string {
  return `${label}: (${Math.round(r.x)}, ${Math.round(r.y)}, ${Math.round(r.width)}×${Math.round(r.height)})`;
}

export const onBack = goBackFromEvent;

export function onNavigatingTo(args: XmlNavigatedData): void {
  const { page } = args;
  const host = page.host;

  let padding = 12;
  let margin = 12;
  let gap = 8;

  const vm = fromObject({
    padding,
    margin,
    gap,
    boxRectLine: 'Padded Box: measuring...',
    childrenRectLine: 'Children: measuring...',
    stepPadding(delta: number): void {
      padding = clamp(padding + delta, 0, 32);
      vm.set('padding', padding);
    },
    stepMargin(delta: number): void {
      margin = clamp(margin + delta, 0, 32);
      vm.set('margin', margin);
    },
    stepGap(delta: number): void {
      gap = clamp(gap + delta, 0, 32);
      vm.set('gap', gap);
    },
  });

  page.bindingContext = vm;

  if (host?.getRect && host.registerAfterFlush) {
    const getRect = host.getRect.bind(host);
    let syncingRects = false;
    const syncRects = (): void => {
      if (syncingRects) return;
      const box = page.getViewById('padded-box');
      const childA = page.getViewById('child-a');
      const childB = page.getViewById('child-b');
      if (!box || !childA || !childB) return;

      const nextBox = formatRect('Padded Box', getRect(box.id));
      const nextChildren = `${formatRect('Item A', getRect(childA.id))}  •  ${formatRect('Item B', getRect(childB.id))}`;
      if (vm.get('boxRectLine') === nextBox && vm.get('childrenRectLine') === nextChildren) {
        return;
      }

      syncingRects = true;
      try {
        vm.set('boxRectLine', nextBox);
        vm.set('childrenRectLine', nextChildren);
      } finally {
        syncingRects = false;
      }
    };

    const unregFlush = host.registerAfterFlush(() => {
      syncRects();
    });
    registerPageCleanup(page, unregFlush);
  }
}

export function onUnloaded(args: XmlNavigatedData): void {
  runPageCleanup(args.page);
}
