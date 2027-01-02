import {
  APP_BASE_HREF,
  Location,
  LocationStrategy,
  PathLocationStrategy,
  PlatformLocation,
  type LocationChangeEvent,
  type LocationChangeListener,
} from '@angular/common';
import {
  inject,
  makeEnvironmentProviders,
  ɵɵdefineDirective,
  ɵɵlistener,
  type EnvironmentProviders,
  type ɵɵDirectiveDeclaration,
  type ɵɵFactoryDeclaration,
} from '@angular/core';
import {
  ActivatedRoute,
  Router,
  provideRouter,
  withRouterConfig,
  type NavigationExtras,
  type RouterFeatures,
  type Routes,
} from '@angular/router';
import { NS_HOST_CONTEXT, type NsHostContext } from './context.js';

interface HistoryEntry {
  state: unknown;
  title: string;
  url: string;
}

function parseUrlParts(rawUrl: string): { pathname: string; search: string; hash: string } {
  const normalized = rawUrl.startsWith('/') ? rawUrl : `/${rawUrl}`;
  let pathname = normalized;
  let search = '';
  let hash = '';

  const hashIdx = pathname.indexOf('#');
  if (hashIdx !== -1) {
    hash = pathname.slice(hashIdx);
    pathname = pathname.slice(0, hashIdx);
  }
  const queryIdx = pathname.indexOf('?');
  if (queryIdx !== -1) {
    search = pathname.slice(queryIdx);
    pathname = pathname.slice(0, queryIdx);
  }
  return { pathname: pathname || '/', search, hash };
}

/**
 * Zero-DOM in-memory `PlatformLocation` for NativeScript V8 runtimes.
 * Automatically synchronizes Android hardware/gesture Back consumption via
 * `NsHostContext.setBackHandler`: consumes Back whenever `this.index > 0`
 * and passes `null` at the root history entry (`index === 0`) so Android Back exits.
 */
export class NsPlatformLocation extends PlatformLocation {
  private readonly stack: HistoryEntry[] = [{ state: null, title: '', url: '/' }];
  private index = 0;
  private readonly popStateListeners = new Set<LocationChangeListener>();
  private readonly hashChangeListeners = new Set<LocationChangeListener>();
  private readonly hostContext: NsHostContext | null;

  constructor(hostContext: NsHostContext | null = null) {
    super();
    this.hostContext = hostContext;
    this.syncBackHandler();
  }

  private get current(): HistoryEntry {
    return this.stack[this.index] ?? { state: null, title: '', url: '/' };
  }

  get historyLength(): number {
    return this.stack.length;
  }

  get historyIndex(): number {
    return this.index;
  }

  override getBaseHrefFromDOM(): string {
    return '/';
  }

  override getState(): unknown {
    return this.current.state;
  }

  override onPopState(fn: LocationChangeListener): () => void {
    this.popStateListeners.add(fn);
    return () => {
      this.popStateListeners.delete(fn);
    };
  }

  override onHashChange(fn: LocationChangeListener): () => void {
    this.hashChangeListeners.add(fn);
    return () => {
      this.hashChangeListeners.delete(fn);
    };
  }

  override get href(): string {
    return `ns://localhost${this.current.url}`;
  }

  override get protocol(): string {
    return 'ns:';
  }

  override get hostname(): string {
    return 'localhost';
  }

  override get port(): string {
    return '';
  }

  override get pathname(): string {
    return parseUrlParts(this.current.url).pathname;
  }

  override get search(): string {
    return parseUrlParts(this.current.url).search;
  }

  override get hash(): string {
    return parseUrlParts(this.current.url).hash;
  }

  override replaceState(state: unknown, title: string, url: string): void {
    const normalized = url.startsWith('/') ? url : `/${url}`;
    this.stack[this.index] = { state, title, url: normalized };
    this.syncBackHandler();
  }

  override pushState(state: unknown, title: string, url: string): void {
    const normalized = url.startsWith('/') ? url : `/${url}`;
    this.stack.splice(this.index + 1);
    this.stack.push({ state, title, url: normalized });
    this.index = this.stack.length - 1;
    this.syncBackHandler();
  }

  override forward(): void {
    this.historyGo(1);
  }

  override back(): void {
    this.historyGo(-1);
  }

  clearHistory(): void {
    const active = this.current;
    this.stack.length = 0;
    this.stack.push(active);
    this.index = 0;
    this.syncBackHandler();
  }

  override historyGo(relativePosition = 0): void {
    const nextIndex = this.index + relativePosition;
    if (nextIndex < 0 || nextIndex >= this.stack.length) {
      return;
    }
    const prevHash = this.hash;
    this.index = nextIndex;
    this.syncBackHandler();
    const event: LocationChangeEvent = {
      type: 'popstate',
      state: this.current.state,
    };
    for (const listener of [...this.popStateListeners]) {
      listener(event);
    }
    if (this.hash !== prevHash) {
      const hashEvent: LocationChangeEvent = {
        type: 'hashchange',
        state: this.current.state,
      };
      for (const listener of [...this.hashChangeListeners]) {
        listener(hashEvent);
      }
    }
  }

  private syncBackHandler(): void {
    if (!this.hostContext) return;
    const canGoBack = this.index > 0;
    if (canGoBack) {
      this.hostContext.setBackHandler(() => {
        if (this.index > 0) {
          this.back();
        }
      });
    } else {
      this.hostContext.setBackHandler(null);
    }
  }
}

/**
 * Standalone NativeScript Angular `[nsRouterLink]` directive wired to
 * `@angular/router`'s `Router.navigateByUrl` / `Router.navigate` on `(tap)`.
 *
 * Mirrors `@nativescript/angular`'s traditional `[nsRouterLink]="'/' + demo.path"` usage.
 */
export class NsRouterLink {
  private readonly router = inject(Router);
  private readonly activatedRoute = inject(ActivatedRoute, { optional: true });
  nsRouterLink: string | readonly unknown[] | null | undefined = null;
  queryParams?: NavigationExtras['queryParams'];
  queryParamsHandling?: NavigationExtras['queryParamsHandling'];
  relativeTo?: ActivatedRoute | null;
  replaceUrl?: boolean;

  onTap(): void {
    const target = this.nsRouterLink;
    if (!target) return;
    const extras: NavigationExtras = {};
    if (this.queryParams !== undefined) {
      extras.queryParams = this.queryParams;
    }
    if (this.queryParamsHandling !== undefined) {
      extras.queryParamsHandling = this.queryParamsHandling;
    }
    if (this.replaceUrl !== undefined) {
      extras.replaceUrl = this.replaceUrl;
    }
    if (typeof target === 'string') {
      const isRootAbsolute = target.startsWith('/');
      const rel = this.relativeTo ?? (isRootAbsolute ? null : this.activatedRoute);
      if (rel) {
        extras.relativeTo = rel;
      }
      if (
        isRootAbsolute &&
        !rel &&
        this.queryParams === undefined &&
        this.queryParamsHandling === undefined &&
        (target.includes('?') || target.includes('#'))
      ) {
        void this.router.navigateByUrl(target, extras);
      } else {
        void this.router.navigate([target], extras);
      }
    } else if (Array.isArray(target)) {
      const first = target[0];
      const isRootAbsolute = typeof first === 'string' && first.startsWith('/');
      const rel = this.relativeTo ?? (isRootAbsolute ? null : this.activatedRoute);
      if (rel) {
        extras.relativeTo = rel;
      }
      void this.router.navigate([...target], extras);
    }
  }

  static ɵfac: ɵɵFactoryDeclaration<NsRouterLink, never> = () => new NsRouterLink();

  static ɵdir: ɵɵDirectiveDeclaration<
    NsRouterLink,
    '[nsRouterLink]',
    never,
    {
      nsRouterLink: { alias: 'nsRouterLink'; required: false };
      queryParams: { alias: 'queryParams'; required: false };
      queryParamsHandling: { alias: 'queryParamsHandling'; required: false };
      relativeTo: { alias: 'relativeTo'; required: false };
      replaceUrl: { alias: 'replaceUrl'; required: false };
    },
    {},
    never,
    never,
    true,
    never
  > = ɵɵdefineDirective({
    type: NsRouterLink,
    selectors: [['', 'nsRouterLink', '']],
    inputs: {
      nsRouterLink: 'nsRouterLink',
      queryParams: 'queryParams',
      queryParamsHandling: 'queryParamsHandling',
      relativeTo: 'relativeTo',
      replaceUrl: 'replaceUrl',
    },
    hostBindings: (rf: number, ctx: NsRouterLink) => {
      if (rf & 1) {
        ɵɵlistener('tap', () => ctx.onTap());
      }
    },
    standalone: true,
  });
}

export {
  PageRouterOutlet,
  RouterExtensions,
  type NsNavigationExtras,
} from './page-router-outlet.js';

/**
 * Provides real `@angular/router` (`provideRouter`) backed by a zero-DOM
 * in-memory `PlatformLocation` + `PathLocationStrategy` wired to Android
 * hardware/gesture Back navigation.
 */
export function provideNativeScriptRouter(
  routes: Routes,
  ...features: RouterFeatures[]
): EnvironmentProviders {
  return makeEnvironmentProviders([
    { provide: APP_BASE_HREF, useValue: '/' },
    {
      provide: PlatformLocation,
      useFactory: () => new NsPlatformLocation(inject(NS_HOST_CONTEXT, { optional: true })),
    },
    {
      provide: LocationStrategy,
      useClass: PathLocationStrategy,
    },
    Location,
    provideRouter(
      routes,
      withRouterConfig({ canceledNavigationResolution: 'computed' }),
      ...features,
    ),
  ]);
}
