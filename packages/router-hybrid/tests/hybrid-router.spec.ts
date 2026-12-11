import { describe, expect, it, vi } from 'vitest';
import {
  DisplayMode,
  EdgeMask,
  FlexDirection,
  StyleUnit,
  WidgetOpcode,
  decodeSlabUtf8,
  type CommandSink,
  type NodeId,
} from '@ns-experiment/kernel';
import {
  createMasonLayoutEngine,
  setDisplay,
  setFlexDirection,
  setHeight,
  setPadding,
  setWidth,
} from '@ns-experiment/layout-mason';
import { createView } from '@ns-experiment/widget-view';
import { TextProp, createText, setTextContent } from '@ns-experiment/widget-text';
import { createHybridRouter, type JsRuntimeHandle, type OtaScreenModule } from '../src/index.js';

function mountSimpleScreen(sink: CommandSink<NodeId>, title: string, height: number): NodeId {
  const container = createView(sink);
  setDisplay(sink, container, DisplayMode.FLEX);
  setFlexDirection(sink, container, FlexDirection.COLUMN);
  setWidth(sink, container, 360, StyleUnit.POINTS);
  setHeight(sink, container, height, StyleUnit.POINTS);
  setPadding(sink, container, 16, EdgeMask.ALL);

  const label = createText(sink);
  setHeight(sink, label, 32, StyleUnit.POINTS);
  setTextContent(sink, label, title);

  sink.appendChild(container, label);
  return container;
}

describe('@ns-experiment/router-hybrid', () => {
  it('pure-aot mode navigates across AOT screens with zero JS runtime boot and zero leaked nodes', async () => {
    const loadJsRuntime = vi.fn<() => JsRuntimeHandle>();
    const renderedTexts: string[] = [];

    const router = createHybridRouter({
      mode: 'pure-aot',
      layout: createMasonLayoutEngine(),
      widgets: {
        [WidgetOpcode.TEXT]: (_id, propId, _a0, _a1, slab) => {
          if (propId === TextProp.TEXT && slab) {
            renderedTexts.push(decodeSlabUtf8(slab));
          }
        },
      },
      loadJsRuntime,
    });

    router.registerAotRoute('/home', ({ sink }) => mountSimpleScreen(sink, 'Home AOT', 640));
    router.registerAotRoute('/settings', ({ sink }) => mountSimpleScreen(sink, 'Settings AOT', 480));
    // Even if an OTA override is registered, pure-aot mode ignores it and never loads JS
    router.registerOtaOverride({
      route: '/settings',
      version: '2.0.0-ota',
      bundleUrl: 'https://cdn.example.com/settings.mjs',
    });

    const home = await router.navigate('/home');
    expect(home.kind).toBe('aot');
    expect(router.isJsRuntimeLoaded()).toBe(false);
    expect(router.getJsRuntimeBootCount()).toBe(0);
    expect(loadJsRuntime).not.toHaveBeenCalled();
    expect(router.getLiveNodeCount()).toBe(3); // hostRoot + home container + home label
    expect(router.getBoundingClientRect(home.screenRootId)).toEqual({
      x: 0,
      y: 0,
      width: 360,
      height: 640,
    });

    const settings = await router.navigate('/settings');
    expect(settings.kind).toBe('aot');
    expect(router.isJsRuntimeLoaded()).toBe(false);
    expect(loadJsRuntime).not.toHaveBeenCalled();
    expect(router.getLiveNodeCount()).toBe(3); // home subtree destroyed; only hostRoot + settings(2)
    expect(router.hasNode(home.screenRootId)).toBe(false);

    const back = await router.goBack();
    expect(back?.route).toBe('/home');
    expect(back?.kind).toBe('aot');
    expect(router.getLiveNodeCount()).toBe(3);
    expect(renderedTexts).toEqual(['Home AOT', 'Settings AOT', 'Home AOT']);

    await router.destroy();
    expect(router.getLiveNodeCount()).toBe(0);
  });

  it('hybrid-ota mode stays zero-JS on AOT routes, lazily boots JS on OTA override, and returns cleanly to AOT', async () => {
    const renderedTexts: string[] = [];
    const unmountEvents: string[] = [];
    const otaDisposed = vi.fn();

    const loadOtaModule = vi.fn((route: string, manifest: { version: string }): OtaScreenModule => ({
      version: manifest.version,
      mount(ctx) {
        return mountSimpleScreen(ctx.producer, `OTA ${route}@${manifest.version}`, 500);
      },
      unmount(rootId) {
        unmountEvents.push(`ota-unmount:${route}:${rootId}`);
      },
    }));

    const loadJsRuntime = vi.fn(
      async (): Promise<JsRuntimeHandle> => ({
        runtimeId: 'v8-napi-lazy-1',
        loadOtaModule,
        dispose: otaDisposed,
      }),
    );

    const router = createHybridRouter({
      mode: 'hybrid-ota',
      layout: createMasonLayoutEngine(),
      widgets: {
        [WidgetOpcode.TEXT]: (_id, propId, _a0, _a1, slab) => {
          if (propId === TextProp.TEXT && slab) {
            renderedTexts.push(decodeSlabUtf8(slab));
          }
        },
      },
      loadJsRuntime,
    });

    router.registerAotRoute(
      '/home',
      ({ sink }) => mountSimpleScreen(sink, 'AOT Home', 640),
      (rootId) => unmountEvents.push(`aot-unmount:/home:${rootId}`),
    );
    router.registerAotRoute(
      '/promo',
      ({ sink }) => mountSimpleScreen(sink, 'AOT Promo Fallback', 600),
      (rootId) => unmountEvents.push(`aot-unmount:/promo:${rootId}`),
    );

    // 1. Navigate to AOT /home -> JS engine MUST NOT boot
    const e1 = await router.navigate('/home');
    expect(e1.kind).toBe('aot');
    expect(router.isJsRuntimeLoaded()).toBe(false);
    expect(router.getJsRuntimeBootCount()).toBe(0);
    expect(router.getLiveNodeCount()).toBe(3);

    // 2. Register an OTA override for /promo and navigate -> lazy-boots JS runtime once
    router.registerOtaOverride({
      route: '/promo',
      version: '1.2.0',
      bundleUrl: 'https://ota.example.com/promo-1.2.0.mjs',
    });

    const e2 = await router.navigate('/promo', { campaign: 'spring' });
    expect(e2.kind).toBe('ota-napi');
    expect(e2.otaVersion).toBe('1.2.0');
    expect(router.isJsRuntimeLoaded()).toBe(true);
    expect(router.getJsRuntimeBootCount()).toBe(1);
    expect(loadJsRuntime).toHaveBeenCalledTimes(1);
    // Shares the exact same hostRootId and cleans up AOT /home completely (0 leaked nodes)
    expect(router.getChildren(router.getHostRootId())).toEqual([e2.screenRootId]);
    expect(router.hasNode(e1.screenRootId)).toBe(false);
    expect(router.getLiveNodeCount()).toBe(3);
    expect(router.getBoundingClientRect(e2.screenRootId)).toEqual({
      x: 0,
      y: 0,
      width: 360,
      height: 500,
    });

    // 3. goBack() to AOT /home -> cleanly destroys OTA subtree and mounts AOT /home in same root
    const e3 = await router.goBack();
    expect(e3?.route).toBe('/home');
    expect(e3?.kind).toBe('aot');
    expect(router.hasNode(e2.screenRootId)).toBe(false);
    expect(router.getChildren(router.getHostRootId())).toEqual([e3!.screenRootId]);
    expect(router.getLiveNodeCount()).toBe(3);
    expect(router.getJsRuntimeBootCount()).toBe(1);

    // 4. Remove OTA override for /promo -> navigating to /promo now runs AOT fallback
    expect(router.removeOtaOverride('/promo')).toBe(true);
    const e4 = await router.navigate('/promo');
    expect(e4.kind).toBe('aot');
    expect(router.getLiveNodeCount()).toBe(3);
    expect(renderedTexts).toEqual([
      'AOT Home',
      'OTA /promo@1.2.0',
      'AOT Home',
      'AOT Promo Fallback',
    ]);
    expect(unmountEvents.some((e) => e.startsWith('aot-unmount:/home:'))).toBe(true);
    expect(unmountEvents.some((e) => e.startsWith('ota-unmount:/promo:'))).toBe(true);

    await router.destroy();
    expect(otaDisposed).toHaveBeenCalledTimes(1);
    expect(router.getLiveNodeCount()).toBe(0);
  });

  it('dynamic-napi mode executes all routes via JS/N-API SAB producer sharing one kernel tree', async () => {
    const loadJsRuntime = vi.fn(
      (): JsRuntimeHandle => ({
        runtimeId: 'v8-napi-dynamic',
        loadOtaModule: (route) => ({
          version: 'dev',
          mount: (ctx) => mountSimpleScreen(ctx.producer, `Dynamic ${route}`, 640),
        }),
      }),
    );

    const router = createHybridRouter({
      mode: 'dynamic-napi',
      layout: createMasonLayoutEngine(),
      loadJsRuntime,
    });

    const a = await router.navigate('/a');
    expect(a.kind).toBe('ota-napi');
    expect(router.getJsRuntimeBootCount()).toBe(1);
    expect(router.getLiveNodeCount()).toBe(3);

    const b = await router.navigate('/b');
    expect(b.kind).toBe('ota-napi');
    expect(router.getJsRuntimeBootCount()).toBe(1); // Reuses booted JS runtime
    expect(router.hasNode(a.screenRootId)).toBe(false);
    expect(router.getLiveNodeCount()).toBe(3);

    await router.destroy();
  });
});
