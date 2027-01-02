import {
  Component,
  Injectable,
  NO_ERRORS_SCHEMA,
  inject,
  provideZonelessChangeDetection,
  signal,
  type OnDestroy,
} from '@angular/core';
import {
  Router,
  RouterOutlet,
  type CanDeactivateFn,
  type Routes,
} from '@angular/router';
import { describe, expect, it } from 'vitest';
import { Opcode, WidgetOpcode, toNodeId } from '@ns-experiment/kernel';
import { FragmentHostWidget } from '@ns-experiment/widget-navigation';
import {
  PageRouterOutlet,
  RouterExtensions,
  bootstrapApplication,
  createNsHostContext,
  provideNativeScriptRouter,
  type AndroidRuntimeBridge,
  type NsAngularNode,
} from '../src/index.js';

async function settle(appRef: { tick(): void }, delayMs = 0): Promise<void> {
  await Promise.resolve();
  await new Promise((r) => setTimeout(r, delayMs));
  appRef.tick();
  await Promise.resolve();
  appRef.tick();
}

function collectTexts(root: NsAngularNode): string[] {
  const out: string[] = [];
  const walk = (n: NsAngularNode): void => {
    if (n.kind === 'element' && n.value) out.push(n.value);
    for (const c of n.children) walk(c);
  };
  walk(root);
  return out;
}

describe('@ns-experiment/angular dual-mode routing (<router-outlet> + <page-router-outlet> + RouterExtensions)', () => {
  it('coexists with <router-outlet>, preserves pushed ComponentRef state on Back, fires 90Hz NSA1 transitions, and honors canDeactivate', async () => {
    let listInitCount = 0;
    let listDestroyCount = 0;
    let detailDestroyCount = 0;
    const allowDraftExit = signal(false);

    @Injectable()
    class ScopedStackSession {
      readonly count = signal(0);
    }

    @Component({
      selector: 'test-tab-home',
      standalone: true,
      schemas: [NO_ERRORS_SCHEMA],
      template: `<text>Web Tab Home</text>`,
    })
    class TabHomeComponent {}

    @Component({
      selector: 'test-stack-list',
      standalone: true,
      schemas: [NO_ERRORS_SCHEMA],
      template: `<text>Stack List scroll={{ localScroll() }} session={{ session.count() }}</text>`,
    })
    class StackListComponent implements OnDestroy {
      readonly session = inject(ScopedStackSession);
      readonly localScroll = signal(0);
      constructor() {
        listInitCount++;
        this.localScroll.set(420);
      }
      ngOnDestroy(): void {
        listDestroyCount++;
      }
    }

    @Component({
      selector: 'test-stack-detail',
      standalone: true,
      schemas: [NO_ERRORS_SCHEMA],
      template: `<text>Stack Detail</text>`,
    })
    class StackDetailComponent implements OnDestroy {
      readonly session = inject(ScopedStackSession);
      constructor() {
        this.session.count.update((n) => n + 1);
      }
      ngOnDestroy(): void {
        detailDestroyCount++;
      }
    }

    @Component({
      selector: 'test-stack-draft',
      standalone: true,
      schemas: [NO_ERRORS_SCHEMA],
      template: `<text>Stack Draft</text>`,
    })
    class StackDraftComponent {}

    @Component({
      selector: 'test-stack-shell',
      standalone: true,
      imports: [PageRouterOutlet],
      providers: [ScopedStackSession],
      schemas: [NO_ERRORS_SCHEMA],
      template: `<page-router-outlet></page-router-outlet>`,
    })
    class StackShellComponent {}

    @Component({
      selector: 'test-dual-root',
      standalone: true,
      imports: [RouterOutlet],
      schemas: [NO_ERRORS_SCHEMA],
      template: `<router-outlet></router-outlet>`,
    })
    class DualRootComponent {}

    const draftGuard: CanDeactivateFn<StackDraftComponent> = async () => {
      await Promise.resolve();
      return allowDraftExit();
    };

    const routes: Routes = [
      { path: '', pathMatch: 'full', redirectTo: 'tab-home' },
      { path: 'tab-home', component: TabHomeComponent },
      {
        path: 'stack',
        component: StackShellComponent,
        children: [
          { path: '', pathMatch: 'full', redirectTo: 'list' },
          { path: 'list', component: StackListComponent },
          { path: 'detail', component: StackDetailComponent },
          { path: 'draft', component: StackDraftComponent, canDeactivate: [draftGuard] },
        ],
      },
    ];

    const animSubmissions: Array<{ nodeId: number; propId: number }> = [];
    const mockBridge: AndroidRuntimeBridge = {
      installNapiBindings: () => false,
      attachRootContainer: () => ({}),
      setRootNodeId: () => {},
      createView: () => {},
      destroyView: () => {},
      attachChild: () => {},
      detachChild: () => {},
      applyFrame: () => {},
      dispatchHostOp(opcode, propId, nodeId) {
        if (opcode === Opcode.HOST_ANIM_SUBMIT) animSubmissions.push({ nodeId, propId });
      },
      dispatchHostOpStr(opcode, propId, nodeId) {
        if (opcode === Opcode.HOST_ANIM_SUBMIT) animSubmissions.push({ nodeId, propId });
      },
      onWidgetProp: () => {},
      onWidgetStringPropStr: () => {},
      verifyRenderedTree: () => true,
      snapshotStateJson: () => '{}',
      emitVerificationLog: () => {},
    };

    const host = createNsHostContext({
      viewport: { width: 393, height: 800 },
      androidRuntime: mockBridge,
    });

    const appRef = await bootstrapApplication(DualRootComponent, {
      hostContext: host,
      providers: [provideNativeScriptRouter(routes), provideZonelessChangeDetection()],
    });
    await settle(appRef);

    const router = appRef.injector.get(Router);
    const routerExt = appRef.injector.get(RouterExtensions);

    // 1. Standard <router-outlet> tab route works
    expect(router.url).toBe('/tab-home');
    expect(routerExt.canGoBack()).toBe(false);

    // 2. Enter <page-router-outlet> mobile stack -> mounts StackListComponent once
    await routerExt.navigate(['/stack/list']);
    await settle(appRef);
    expect(router.url).toBe('/stack/list');
    expect(listInitCount).toBe(1);
    expect(listDestroyCount).toBe(0);
    expect(routerExt.canGoBack()).toBe(true);

    // 3. Push StackDetailComponent -> StackListComponent stays MOUNTED underneath + fires 90Hz NSA1 push transition!
    const animsBeforePush = animSubmissions.length;
    await routerExt.navigate(['/stack/detail'], { transition: 'slide' });
    await settle(appRef);
    expect(router.url).toBe('/stack/detail');
    expect(listDestroyCount).toBe(0);
    expect(animSubmissions.length).toBeGreaterThanOrEqual(animsBeforePush + 2); // primary slide + secondary parallax!
    expect(collectTexts(host.root).some((t) => t.includes('Stack List scroll=420 session=1'))).toBe(true);
    expect(collectTexts(host.root).some((t) => t.includes('Stack Detail'))).toBe(true);

    // 4. Push StackDraftComponent with canDeactivate guard -> Android Back blocked while dirty
    await routerExt.navigate(['/stack/draft'], { transition: 'modal' });
    await settle(appRef);
    expect(router.url).toBe('/stack/draft');
    expect(host.triggerBack()).toBe(true);
    await settle(appRef);
    expect(router.url).toBe('/stack/draft');

    // Allow exit -> Android Back pops Draft back to Detail
    allowDraftExit.set(true);
    expect(host.triggerBack()).toBe(true);
    await settle(appRef, 160);
    expect(router.url).toBe('/stack/detail');

    // 5. RouterExtensions.backToPreviousPage() pops Detail -> reuses preserved StackListComponent without remounting!
    const animsBeforePop = animSubmissions.length;
    routerExt.backToPreviousPage();
    await settle(appRef, 160);
    expect(router.url).toBe('/stack/list');
    expect(listInitCount).toBe(1); // NEVER re-created!
    expect(listDestroyCount).toBe(0);
    expect(detailDestroyCount).toBe(1); // Exiting screen unmounted after pop animation!
    expect(animSubmissions.length).toBeGreaterThan(animsBeforePop);

    // 6. clearHistory() collapses stack history cleanly
    routerExt.clearHistory();
    expect(routerExt.canGoBack()).toBe(false);

    host.destroy();
  });

  it('mounts real AndroidX "ns/FragmentHost" when host reports fragment support and dispatches setRoot/push/pop FragmentTransactions', async () => {
    let rootDestroyCount = 0;
    let detailDestroyCount = 0;

    @Component({
      selector: 'frag-list-screen',
      standalone: true,
      schemas: [NO_ERRORS_SCHEMA],
      template: `<view><span>Fragment List</span></view>`,
    })
    class FragListScreen implements OnDestroy {
      ngOnDestroy(): void {
        rootDestroyCount++;
      }
    }

    @Component({
      selector: 'frag-detail-screen',
      standalone: true,
      schemas: [NO_ERRORS_SCHEMA],
      template: `<view><span>Fragment Detail</span></view>`,
    })
    class FragDetailScreen implements OnDestroy {
      ngOnDestroy(): void {
        detailDestroyCount++;
      }
    }

    @Component({
      selector: 'frag-root-shell',
      standalone: true,
      imports: [PageRouterOutlet],
      schemas: [NO_ERRORS_SCHEMA],
      template: `<page-router-outlet defaultTransition="shared-axis-x"></page-router-outlet>`,
    })
    class FragRootShell {}

    const fragRoutes: Routes = [
      { path: '', pathMatch: 'full', redirectTo: 'list' },
      { path: 'list', component: FragListScreen },
      { path: 'detail', component: FragDetailScreen },
    ];

    const fragmentCommands: Array<{ nodeId: number; cmd: Record<string, unknown> }> = [];
    const mockBridge: AndroidRuntimeBridge = {
      installNapiBindings: () => false,
      attachRootContainer: () => ({}),
      setRootNodeId: () => {},
      hasFragmentHostSupport: () => true,
      createView: () => {},
      destroyView: () => {},
      attachChild: () => {},
      detachChild: () => {},
      applyFrame: () => {},
      dispatchHostOp: () => {},
      dispatchHostOpStr: () => {},
      onWidgetProp: () => {},
      onWidgetStringPropStr(widgetOpcode, nodeId, propId, value) {
        if (
          widgetOpcode === WidgetOpcode.DYNAMIC &&
          propId === FragmentHostWidget.propIds.commandJson
        ) {
          fragmentCommands.push({
            nodeId,
            cmd: JSON.parse(value) as Record<string, unknown>,
          });
        }
      },
      verifyRenderedTree: () => true,
      snapshotStateJson: () => '{}',
      emitVerificationLog: () => {},
    };

    const host = createNsHostContext({
      viewport: { width: 393, height: 800 },
      androidRuntime: mockBridge,
    });
    expect(host.getFragmentHostSupport()).toBe(true);

    const appRef = await bootstrapApplication(FragRootShell, {
      hostContext: host,
      providers: [provideNativeScriptRouter(fragRoutes), provideZonelessChangeDetection()],
    });
    await settle(appRef);

    const router = appRef.injector.get(Router);
    const routerExt = appRef.injector.get(RouterExtensions);

    expect(router.url).toBe('/list');
    expect(fragmentCommands.length).toBe(1);
    expect(fragmentCommands[0]!.cmd['op']).toBe('setRoot');
    const fragHostNodeId = fragmentCommands[0]!.nodeId;
    const rootEntryKey = String(fragmentCommands[0]!.cmd['key']);

    // Push detail screen -> dispatches real FragmentTransaction 'push' with M3 shared-axis-x
    await routerExt.navigate(['/detail'], { transition: 'shared-axis-x' });
    await settle(appRef);
    expect(router.url).toBe('/detail');
    expect(fragmentCommands.length).toBe(2);
    expect(fragmentCommands[1]!.cmd['op']).toBe('push');
    expect(fragmentCommands[1]!.cmd['transition']).toBe('shared-axis-x');
    expect(fragmentCommands[1]!.cmd['addToBackStack']).toBe(true);
    expect(rootDestroyCount).toBe(0);
    const detailEntryKey = String(fragmentCommands[1]!.cmd['key']);

    // Pop via RouterExtensions.back() -> dispatches FragmentTransaction 'pop'
    routerExt.back();
    await settle(appRef);
    expect(router.url).toBe('/list');
    expect(fragmentCommands.length).toBe(3);
    expect(fragmentCommands[2]!.cmd['op']).toBe('pop');

    // Simulate Android NsPageFragment.onDestroy() completing exit transition -> unmounts Detail component!
    expect(detailDestroyCount).toBe(0);
    host.dispatchNodeValueEvent(
      toNodeId(fragHostNodeId),
      'fragmentDestroyed',
      JSON.stringify({ key: detailEntryKey, nodeId: 0 }),
    );
    await settle(appRef);
    expect(detailDestroyCount).toBe(1);
    expect(rootDestroyCount).toBe(0);

    // Push again & simulate native Android OS Back popping the Fragment directly (`fragmentPop`)
    await routerExt.navigate(['/detail'], { transition: 'modal' });
    await settle(appRef);
    expect(router.url).toBe('/detail');
    const modalEntryKey = String(fragmentCommands[3]!.cmd['key']);
    expect(fragmentCommands[3]!.cmd['transition']).toBe('modal');

    host.dispatchNodeValueEvent(
      toNodeId(fragHostNodeId),
      'fragmentPop',
      JSON.stringify({
        key: modalEntryKey,
        nodeId: 0,
        remainingKeys: [rootEntryKey],
        backStackCount: 0,
      }),
    );
    await settle(appRef);
    expect(router.url).toBe('/list');
    expect(detailDestroyCount).toBe(2);

    host.destroy();
  });
});
