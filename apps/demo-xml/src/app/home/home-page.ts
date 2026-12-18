import { fromObject, type XmlNavigatedData } from '@ns-experiment/xml';
import { demoGroups, type DemoPath } from '../demos.js';
import { registerPageCleanup, runPageCleanup } from '../shared/page-helpers.js';

function formatStatusPill(isNativeNapi: boolean, nodeCount: number, lastFlushUs: number): string {
  const mode = isNativeNapi ? 'N-API + Rust MasonKit' : 'SAB JS Fallback';
  const timing = lastFlushUs > 0 ? `  •  ${lastFlushUs} µs` : '';
  return `${mode}  •  ${nodeCount} nodes${timing}`;
}

function formatViewportLabel(width: number, height: number): string {
  return `Viewport ${width}×${height} dp  •  @triniwiz/nativescript-masonkit`;
}

export function onNavigatingTo(args: XmlNavigatedData): void {
  const { page } = args;
  const host = page.host;
  const isNativeNapi = host?.isNativeNapiBackend ?? false;
  let lastNodes = host?.getActiveNodeCount?.() ?? 0;
  let lastUs = host?.lastFlushUs ?? 0;
  let vpWidth = host?.viewport?.width ?? 393;
  let vpHeight = host?.viewport?.height ?? 800;

  const vm = fromObject({
    demoGroups,
    statusPill: formatStatusPill(isNativeNapi, lastNodes, lastUs),
    viewportLabel: formatViewportLabel(vpWidth, vpHeight),
    openDemo(path: Exclude<DemoPath, 'home'>): void {
      page.frame.navigate(`demos/${path}/${path}-page`);
    },
  });

  page.bindingContext = vm;

  if (host?.registerAfterFlush) {
    let skipNextFlush = false;
    const unregFlush = host.registerAfterFlush(() => {
      if (skipNextFlush) {
        skipNextFlush = false;
        return;
      }
      const nextNodes = host.getActiveNodeCount?.() ?? lastNodes;
      const nextUs = host.lastFlushUs ?? 0;
      if (nextNodes !== lastNodes || nextUs !== lastUs) {
        lastNodes = nextNodes;
        lastUs = nextUs;
        skipNextFlush = true;
        vm.set('statusPill', formatStatusPill(isNativeNapi, nextNodes, nextUs));
      }
    });
    registerPageCleanup(page, unregFlush);
  }

  if (host?.registerViewportListener) {
    const unregVp = host.registerViewportListener((width, height) => {
      vpWidth = width;
      vpHeight = height;
      vm.set('viewportLabel', formatViewportLabel(vpWidth, vpHeight));
    });
    registerPageCleanup(page, unregVp);
  }
}

export function onUnloaded(args: XmlNavigatedData): void {
  runPageCleanup(args.page);
}
