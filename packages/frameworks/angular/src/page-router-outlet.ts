import { Location, PlatformLocation } from '@angular/common';
import {
  ApplicationRef,
  ChangeDetectorRef,
  ElementRef,
  EnvironmentInjector,
  EventEmitter,
  Injector,
  Renderer2,
  createComponent,
  inject,
  signal,
  ɵɵdefineDirective,
  ɵɵdefineInjectable,
  type ComponentRef,
  type OnDestroy,
  type OnInit,
  type Type,
  type ɵɵDirectiveDeclaration,
  type ɵɵFactoryDeclaration,
  type ɵɵInjectableDeclaration,
} from '@angular/core';
import {
  ActivatedRoute,
  ChildrenOutletContexts,
  NavigationCancel,
  NavigationEnd,
  NavigationError,
  NavigationStart,
  PRIMARY_OUTLET,
  ROUTER_OUTLET_DATA,
  Router,
  type Data,
  type NavigationExtras,
  type RouterOutletContract,
  type UrlTree,
} from '@angular/router';
import { applyPropToKernel } from '@ns-experiment/host';
import {
  WidgetOpcode,
  appendChild,
  destroyNode,
  removeChild,
} from '@ns-experiment/kernel';
import {
  FragmentHostController,
  NavigationStackController,
  isNativeFragmentHostAvailable,
  type NavPopOptions,
  type NavStackEntry,
  type NavTransitionType,
} from '@ns-experiment/widget-navigation';
import type { Subscription } from 'rxjs';
import { NS_HOST_CONTEXT, type NsHostContext } from './context.js';
import type { NsAngularNode } from './renderer.js';
import { NsPlatformLocation } from './router.js';

export interface NsNavigationExtras extends NavigationExtras {
  readonly clearHistory?: boolean | undefined;
  readonly animated?: boolean | undefined;
  readonly transition?: NavTransitionType | undefined;
}

interface PendingNavigationHint {
  readonly transition?: NavTransitionType | undefined;
  readonly animated?: boolean | undefined;
  readonly clearHistory?: boolean | undefined;
  readonly isPop?: boolean | undefined;
  readonly popCount?: number | undefined;
}

interface MountedPageRecord {
  readonly entryKey: string;
  readonly routeKey: string;
  readonly componentType: Type<unknown>;
  readonly componentRef: ComponentRef<unknown>;
  readonly wrapperNode: NsAngularNode;
  readonly childContexts: ChildrenOutletContexts;
  activatedRoute: ActivatedRoute;
}

function buildRouteIdentity(route: ActivatedRoute): string {
  const parts: string[] = [];
  let cursor: ActivatedRoute['snapshot'] | null = route.snapshot;
  while (cursor) {
    const segs = cursor.url.map((s) => s.path).filter(Boolean);
    if (segs.length > 0) {
      parts.unshift(segs.join('/'));
    }
    cursor = cursor.parent;
  }
  return `/${parts.join('/')}`;
}

/**
 * NativeScript mobile navigation helper layered over Angular's `Router` and
 * `<page-router-outlet>` (`@ns-experiment/widget-navigation`).
 *
 * Supports `navigate`, `navigateByUrl`, `back`, `backToPreviousPage`,
 * `canGoBack`, `clearHistory`, and default stack `transition` configuration.
 */
export class RouterExtensions {
  private readonly router = inject(Router);
  private readonly location = inject(Location);
  private readonly platformLocation = inject(PlatformLocation, { optional: true });

  private _transition: NavTransitionType = 'shared-axis-x';
  private pendingHint: PendingNavigationHint | null = null;
  private readonly outlets = new Set<PageRouterOutlet>();

  get transition(): NavTransitionType {
    return this._transition;
  }

  set transition(value: NavTransitionType) {
    this._transition = value;
  }

  setDefaultTransition(value: NavTransitionType): void {
    this._transition = value;
  }

  /** @internal */
  _registerOutlet(outlet: PageRouterOutlet): () => void {
    this.outlets.add(outlet);
    return () => {
      this.outlets.delete(outlet);
    };
  }

  /** @internal */
  _consumePendingHint(): PendingNavigationHint | null {
    const hint = this.pendingHint;
    this.pendingHint = null;
    return hint;
  }

  navigate(commands: readonly unknown[], extras?: NsNavigationExtras): Promise<boolean> {
    this.pendingHint = {
      transition: extras?.transition ?? this._transition,
      animated: extras?.animated,
      clearHistory: extras?.clearHistory,
    };
    const routerExtras: NavigationExtras = {
      ...(extras ?? {}),
      ...(extras?.clearHistory && extras.replaceUrl === undefined ? { replaceUrl: true } : {}),
    };
    return this.router.navigate([...commands], routerExtras);
  }

  navigateByUrl(url: string | UrlTree, extras?: NsNavigationExtras): Promise<boolean> {
    this.pendingHint = {
      transition: extras?.transition ?? this._transition,
      animated: extras?.animated,
      clearHistory: extras?.clearHistory,
    };
    const routerExtras: NavigationExtras = {
      ...(extras ?? {}),
      ...(extras?.clearHistory && extras.replaceUrl === undefined ? { replaceUrl: true } : {}),
    };
    return this.router.navigateByUrl(url, routerExtras);
  }

  back(options?: NavPopOptions): void {
    this.pendingHint = {
      isPop: true,
      popCount: 1,
      transition: options?.transition,
      animated: options?.animated,
    };
    this.location.back();
  }

  backToPreviousPage(options?: NavPopOptions): void {
    this.back(options);
  }

  canGoBack(): boolean {
    if (this.platformLocation instanceof NsPlatformLocation) {
      if (this.platformLocation.historyIndex > 0) return true;
    }
    for (const outlet of this.outlets) {
      if (outlet.canGoBack) return true;
    }
    return false;
  }

  clearHistory(): void {
    for (const outlet of this.outlets) {
      outlet.clearHistory();
    }
    if (this.platformLocation instanceof NsPlatformLocation) {
      this.platformLocation.clearHistory();
    }
  }

  static ɵfac: ɵɵFactoryDeclaration<RouterExtensions, never> = () => new RouterExtensions();

  static ɵprov: ɵɵInjectableDeclaration<RouterExtensions> = ɵɵdefineInjectable({
    token: RouterExtensions,
    factory: RouterExtensions.ɵfac,
    providedIn: 'root',
  });
}

/**
 * Mobile stack router outlet (`<page-router-outlet>`) backed by
 * `@ns-experiment/widget-navigation`'s `NavigationStackController` and 90Hz
 * Choreographer `"NSA1"` push/pop slide + parallax transitions.
 *
 * Implements Angular's official `RouterOutletContract` so it coexists seamlessly
 * alongside standard web `<router-outlet>` (e.g. `<router-outlet>` for bottom tabs
 * + `<page-router-outlet>` for mobile push/pop stacks), preserves underlying
 * mounted `ComponentRef`s and scroll positions on Back, and honors `@angular/router`
 * `canDeactivate` guards and Android hardware Back.
 */
export class PageRouterOutlet implements OnInit, OnDestroy, RouterOutletContract {
  private readonly parentContexts = inject(ChildrenOutletContexts);
  private readonly router = inject(Router);
  private readonly location = inject(Location);
  private readonly routerExtensions = inject(RouterExtensions);
  private readonly appRef = inject(ApplicationRef);
  private readonly changeDetector = inject(ChangeDetectorRef);
  private readonly parentInjector = inject(Injector);
  private readonly environmentInjector = inject(EnvironmentInjector);
  private readonly hostRef = inject<ElementRef<NsAngularNode>>(ElementRef);
  private readonly renderer = inject(Renderer2);
  private readonly hostContext = inject(NS_HOST_CONTEXT, { optional: true });

  name: string = PRIMARY_OUTLET;
  defaultTransition: NavTransitionType = 'shared-axis-x';
  readonly routerOutletData = signal<unknown>(undefined);

  readonly activateEvents = new EventEmitter<unknown>();
  readonly deactivateEvents = new EventEmitter<unknown>();
  readonly attachEvents = new EventEmitter<unknown>();
  readonly detachEvents = new EventEmitter<unknown>();

  readonly stack: NavigationStackController<{ readonly routeKey: string }>;

  private readonly mountedByKey = new Map<string, MountedPageRecord>();
  private activePage: MountedPageRecord | null = null;
  private pendingDeactivatedKey: string | null = null;
  private lastNavigationTrigger: 'imperative' | 'popstate' | 'hashchange' = 'imperative';
  private unregisterOutlet: (() => void) | null = null;
  private routerSub: Subscription | null = null;
  private fragmentHost: FragmentHostController | null = null;
  private unsubFragmentPop: (() => void) | null = null;
  private suppressNativePopSync = false;
  private destroyed = false;

  constructor() {
    this.stack = new NavigationStackController<{ readonly routeKey: string }>({
      defaultTransition: this.defaultTransition,
      minDepth: 1,
      animation: this.hostContext
        ? {
            host: this.hostContext,
            viewport: () => this.hostContext!.viewport,
            flush: () => {
              this.hostContext!.kernel.flush();
            },
            fallbackTimeoutMs: this.hostContext.isNativeNapiBackend ? 650 : 120,
          }
        : undefined,
      onEntryUnmount: (entry) => {
        this.destroyMountedPage(entry.key);
      },
    });
  }

  get isActivated(): boolean {
    return this.activePage !== null;
  }

  get component(): Object | null {
    return this.activePage ? (this.activePage.componentRef.instance as Object) : null;
  }

  get activatedRoute(): ActivatedRoute | null {
    return this.activePage ? this.activePage.activatedRoute : null;
  }

  get activatedRouteData(): Data {
    return this.activePage ? this.activePage.activatedRoute.snapshot.data : {};
  }

  get depth(): number {
    return this.stack.depth;
  }

  get canGoBack(): boolean {
    return this.stack.canGoBack;
  }

  get isFragmentBacked(): boolean {
    return this.stack.isFragmentBacked;
  }

  get stackEntries(): readonly NavStackEntry<{ readonly routeKey: string }>[] {
    return this.stack.entries;
  }

  ngOnInit(): void {
    this.styleHostContainer();
    this.maybeAttachNativeFragmentHost();
    this.unregisterOutlet = this.routerExtensions._registerOutlet(this);

    this.routerSub = this.router.events.subscribe((ev) => {
      if (ev instanceof NavigationStart) {
        this.lastNavigationTrigger = ev.navigationTrigger ?? 'imperative';
      } else if (ev instanceof NavigationEnd) {
        if (this.pendingDeactivatedKey && !this.activePage) {
          const orphanKey = this.pendingDeactivatedKey;
          this.pendingDeactivatedKey = null;
          this.destroyMountedPage(orphanKey);
        }
        this.lastNavigationTrigger = 'imperative';
      } else if (ev instanceof NavigationCancel || ev instanceof NavigationError) {
        this.pendingDeactivatedKey = null;
        this.lastNavigationTrigger = 'imperative';
      }
    });

    this.parentContexts.onChildOutletCreated(this.name, this);

    const context = this.parentContexts.getContext(this.name);
    if (context && context.route && !this.isActivated) {
      if (context.attachRef) {
        this.attach(context.attachRef, context.route);
      } else {
        this.activateWith(context.route, context.injector);
      }
    }
  }

  ngOnDestroy(): void {
    this.destroyed = true;
    this.routerSub?.unsubscribe();
    this.routerSub = null;
    this.unregisterOutlet?.();
    this.unregisterOutlet = null;
    this.unsubFragmentPop?.();
    this.unsubFragmentPop = null;
    this.parentContexts.onChildOutletDestroyed(this.name);
    this.stack.dispose();
    if (this.fragmentHost) {
      const fragNodeId = this.fragmentHost.nodeId;
      this.fragmentHost.dispose();
      this.fragmentHost = null;
      if (this.hostContext) {
        const hostEl = this.hostRef.nativeElement;
        if (hostEl && !hostEl.destroyed) {
          removeChild(this.hostContext.kernel, hostEl.id, fragNodeId);
        }
        destroyNode(this.hostContext.kernel, fragNodeId);
        this.hostContext.kernel.flush();
      }
    }
    for (const key of [...this.mountedByKey.keys()]) {
      this.destroyMountedPage(key);
    }
    this.activePage = null;
  }

  clearHistory(): void {
    this.stack.clearHistory({ keepActive: true });
  }

  deactivate(): void {
    if (!this.activePage) return;
    const prev = this.activePage;
    this.pendingDeactivatedKey = prev.entryKey;
    this.activePage = null;
    this.deactivateEvents.emit(prev.componentRef.instance);
  }

  detach(): ComponentRef<unknown> {
    if (!this.activePage) {
      throw new Error('Cannot detach an inactive PageRouterOutlet');
    }
    const prev = this.activePage;
    this.activePage = null;
    this.mountedByKey.delete(prev.entryKey);
    this.detachEvents.emit(prev.componentRef.instance);
    return prev.componentRef;
  }

  attach(ref: ComponentRef<unknown>, activatedRoute: ActivatedRoute): void {
    const routeKey = buildRouteIdentity(activatedRoute);
    const wrapperNode = this.createStackLayerWrapper();
    const hostEl = this.hostRef.nativeElement;
    const compHost = ref.location.nativeElement as NsAngularNode;
    this.renderer.appendChild(wrapperNode, compHost);
    if (!this.fragmentHost) {
      this.renderer.appendChild(hostEl, wrapperNode);
    }

    const entry = this.stack.push(routeKey, { routeKey }, { animated: false });
    this.stack.attachNode(entry.key, wrapperNode.id);

    const context = this.parentContexts.getOrCreateContext(this.name);
    const record: MountedPageRecord = {
      entryKey: entry.key,
      routeKey,
      componentType: ref.componentType,
      componentRef: ref,
      wrapperNode,
      childContexts: context.children,
      activatedRoute,
    };
    this.mountedByKey.set(entry.key, record);
    this.activePage = record;
    this.attachEvents.emit(ref.instance);
  }

  activateWith(
    activatedRoute: ActivatedRoute,
    environmentInjector: EnvironmentInjector | null,
  ): void {
    if (this.destroyed) return;
    const componentType = activatedRoute.component as Type<unknown> | null;
    if (!componentType) return;

    const hint = this.routerExtensions._consumePendingHint();
    const routeKey = buildRouteIdentity(activatedRoute);
    const isPopIntent = this.lastNavigationTrigger === 'popstate' || Boolean(hint?.isPop);
    const context = this.parentContexts.getOrCreateContext(this.name);

    // Check if target route matches a preserved mounted entry below the top of the stack
    const nonExiting = this.stack.entries.filter((e) => e.state !== 'exiting');
    let matchIndex = -1;
    if (!hint?.clearHistory && nonExiting.length > 1) {
      for (let i = nonExiting.length - 2; i >= 0; i -= 1) {
        const candidate = nonExiting[i]!;
        const rec = this.mountedByKey.get(candidate.key);
        if (rec && rec.componentType === componentType && rec.routeKey === routeKey) {
          matchIndex = i;
          break;
        }
      }
      // On explicit popstate/back where params changed slightly, still pop if previous component matches
      if (matchIndex === -1 && isPopIntent) {
        const prevEntry = nonExiting[nonExiting.length - 2]!;
        const prevRec = this.mountedByKey.get(prevEntry.key);
        if (prevRec && prevRec.componentType === componentType) {
          matchIndex = nonExiting.length - 2;
        }
      }
    }

    if (matchIndex !== -1) {
      const stepsToPop = nonExiting.length - 1 - matchIndex;
      const targetEntry = nonExiting[matchIndex]!;
      const preserved = this.mountedByKey.get(targetEntry.key)!;

      this.pendingDeactivatedKey = null;
      preserved.activatedRoute = activatedRoute;
      context.route = activatedRoute;
      context.outlet = this;
      this.activePage = preserved;

      this.suppressNativePopSync = true;
      try {
        this.stack.pop(stepsToPop, {
          transition: hint?.transition,
          animated: hint?.animated,
        });
      } finally {
        this.suppressNativePopSync = false;
      }

      preserved.componentRef.changeDetectorRef.markForCheck();
      this.changeDetector.markForCheck();
      this.activateEvents.emit(preserved.componentRef.instance);
      return;
    }

    // PUSH new screen onto mounted stack deck
    const childContexts = new ChildrenOutletContexts(environmentInjector ?? this.environmentInjector);
    context.children = childContexts;
    context.route = activatedRoute;
    context.outlet = this;

    const elementInjector = Injector.create({
      providers: [
        { provide: ActivatedRoute, useValue: activatedRoute },
        { provide: ChildrenOutletContexts, useValue: childContexts },
        { provide: ROUTER_OUTLET_DATA, useValue: this.routerOutletData },
      ],
      parent: this.parentInjector,
    });

    const wrapperNode = this.createStackLayerWrapper();
    const componentRef = createComponent(componentType, {
      environmentInjector: environmentInjector ?? this.environmentInjector,
      elementInjector,
    });
    const compHost = componentRef.location.nativeElement as NsAngularNode;
    this.renderer.appendChild(wrapperNode, compHost);
    if (!this.fragmentHost) {
      this.renderer.appendChild(this.hostRef.nativeElement, wrapperNode);
    }
    this.appRef.attachView(componentRef.hostView);

    const isFirstScreen = this.stack.depth === 0;
    const transition: NavTransitionType = isFirstScreen
      ? 'none'
      : (hint?.transition ?? this.defaultTransition);
    const animated = isFirstScreen ? false : hint?.animated;

    const entry = this.stack.push(
      routeKey,
      { routeKey },
      {
        transition,
        animated,
        clearHistory: hint?.clearHistory,
      },
    );

    const record: MountedPageRecord = {
      entryKey: entry.key,
      routeKey,
      componentType,
      componentRef,
      wrapperNode,
      childContexts,
      activatedRoute,
    };
    this.mountedByKey.set(entry.key, record);
    this.activePage = record;
    this.pendingDeactivatedKey = null;

    // Trigger initial change detection before starting push slide animation
    componentRef.changeDetectorRef.detectChanges();
    this.stack.attachNode(entry.key, wrapperNode.id);
    this.hostContext?.kernel.flush();
    this.activateEvents.emit(componentRef.instance);
  }

  private styleHostContainer(): void {
    const el = this.hostRef.nativeElement;
    if (!el) return;
    this.renderer.setStyle(el, 'display', 'flex');
    this.renderer.setStyle(el, 'flexDirection', 'column');
    this.renderer.setStyle(el, 'flexGrow', 1);
    this.renderer.setStyle(el, 'flexShrink', 1);
    this.renderer.setStyle(el, 'flexBasis', 0);
    this.renderer.setStyle(el, 'minHeight', 0);
    this.renderer.setStyle(el, 'width', '100%');
    this.renderer.setStyle(el, 'height', '100%');
    this.renderer.setStyle(el, 'position', 'relative');
    this.renderer.setStyle(el, 'overflow', 'hidden');
  }

  private maybeAttachNativeFragmentHost(): void {
    const host = this.hostContext;
    const hostEl = this.hostRef.nativeElement;
    if (!host || !hostEl || hostEl.destroyed || !isNativeFragmentHostAvailable(host)) {
      return;
    }

    const fragHost = new FragmentHostController(host.kernel, {
      flush: () => {
        host.kernel.flush();
      },
      registerNodeValueListener: (nodeId, cb) => host.registerNodeValueListener(nodeId, cb),
    });

    // Fill the <page-router-outlet> host bounds 100% with the AndroidX FragmentContainerView
    const containerStyles: ReadonlyArray<readonly [string, string | number]> = [
      ['display', 'flex'],
      ['flexDirection', 'column'],
      ['position', 'absolute'],
      ['left', 0],
      ['top', 0],
      ['right', 0],
      ['bottom', 0],
      ['width', '100%'],
      ['height', '100%'],
    ];
    for (const [k, v] of containerStyles) {
      applyPropToKernel(host.kernel, fragHost.nodeId, WidgetOpcode.DYNAMIC, k, v);
    }
    appendChild(host.kernel, hostEl.id, fragHost.nodeId);

    this.fragmentHost = fragHost;
    this.stack.attachFragmentHost(fragHost);

    // If Android OS Back / Predictive Back pops a Fragment natively, sync Angular Router location
    this.unsubFragmentPop = fragHost.onFragmentPop((ev) => {
      if (this.destroyed || this.suppressNativePopSync) return;
      const activeKey = this.activePage?.entryKey;
      if (!activeKey) return;
      const remaining = new Set(ev.remainingKeys);
      const poppedActive =
        (ev.remainingKeys.length > 0 && !remaining.has(activeKey)) || ev.key === activeKey;
      if (poppedActive) {
        this.location.back();
      }
    });
  }

  private createStackLayerWrapper(): NsAngularNode {
    const wrapper = this.renderer.createElement('view') as NsAngularNode;
    if (!this.fragmentHost) {
      this.renderer.setStyle(wrapper, 'position', 'absolute');
      this.renderer.setStyle(wrapper, 'left', 0);
      this.renderer.setStyle(wrapper, 'top', 0);
      this.renderer.setStyle(wrapper, 'right', 0);
      this.renderer.setStyle(wrapper, 'bottom', 0);
    }
    this.renderer.setStyle(wrapper, 'display', 'flex');
    this.renderer.setStyle(wrapper, 'flexDirection', 'column');
    this.renderer.setStyle(wrapper, 'width', '100%');
    this.renderer.setStyle(wrapper, 'height', '100%');
    this.renderer.setStyle(wrapper, 'overflow', 'hidden');
    return wrapper;
  }

  private destroyMountedPage(entryKey: string): void {
    const record = this.mountedByKey.get(entryKey);
    if (!record) return;
    this.mountedByKey.delete(entryKey);
    try {
      this.appRef.detachView(record.componentRef.hostView);
      record.componentRef.destroy();
    } catch {
      // Ignore double-destroy races on root teardown
    }
    try {
      if (!this.fragmentHost && this.hostRef.nativeElement && !this.hostRef.nativeElement.destroyed) {
        this.renderer.removeChild(this.hostRef.nativeElement, record.wrapperNode);
      }
      this.renderer.destroyNode?.(record.wrapperNode);
      this.hostContext?.kernel.flush();
    } catch {
      // Ignore teardown races
    }
  }

  static ɵfac: ɵɵFactoryDeclaration<PageRouterOutlet, never> = () => new PageRouterOutlet();

  static ɵdir: ɵɵDirectiveDeclaration<
    PageRouterOutlet,
    'page-router-outlet',
    ['pageOutlet'],
    {
      name: { alias: 'name'; required: false };
      defaultTransition: { alias: 'defaultTransition'; required: false };
    },
    {
      activateEvents: 'activate';
      deactivateEvents: 'deactivate';
      attachEvents: 'attach';
      detachEvents: 'detach';
    },
    never,
    never,
    true,
    never
  > = ɵɵdefineDirective({
    type: PageRouterOutlet,
    selectors: [['page-router-outlet']],
    exportAs: ['pageOutlet'],
    inputs: {
      name: 'name',
      defaultTransition: 'defaultTransition',
    },
    outputs: {
      activateEvents: 'activate',
      deactivateEvents: 'deactivate',
      attachEvents: 'attach',
      detachEvents: 'detach',
    },
    standalone: true,
  });
}
