import {
  Component,
  ElementRef,
  NO_ERRORS_SCHEMA,
  computed,
  inject,
  signal,
  viewChildren,
  type OnDestroy,
} from '@angular/core';
import { NavigationEnd, Router, RouterOutlet } from '@angular/router';
import type { NsAngularNode } from '@nativescript/angular';
import { filter, type Subscription } from 'rxjs';
import { GitHubAnimationService } from './services/animation.service';
import { GitHubApiService } from './services/github-api.service';
import { ImagePrefetchService } from './services/image-prefetch.service';
import { ThemeService } from './services/theme.service';
import { UiOverlayService } from './services/ui-overlay.service';
import { ActionSheetOverlayComponent } from './shared/action-sheet-overlay.component';
import { CelebrationFxComponent } from './shared/celebration-fx.component';
import { ToastOverlayComponent } from './shared/toast-overlay.component';

interface BottomTabDef {
  readonly key: 'home' | 'explore' | 'inbox' | 'settings';
  readonly path: string;
  readonly label: string;
  readonly icon: string;
  readonly testId: string;
}

const BOTTOM_TABS: readonly BottomTabDef[] = [
  { key: 'home', path: '/home', label: 'Home', icon: 'res://ic_home', testId: 'nav-home' },
  {
    key: 'explore',
    path: '/explore',
    label: 'Explore',
    icon: 'res://ic_search',
    testId: 'nav-explore',
  },
  { key: 'inbox', path: '/inbox', label: 'Inbox', icon: 'res://ic_bell', testId: 'nav-inbox' },
  {
    key: 'settings',
    path: '/settings',
    label: 'Settings',
    icon: 'res://ic_settings',
    testId: 'nav-settings',
  },
];

@Component({
  selector: 'gh-app',
  standalone: true,
  imports: [
    RouterOutlet,
    ActionSheetOverlayComponent,
    ToastOverlayComponent,
    CelebrationFxComponent,
  ],
  schemas: [NO_ERRORS_SCHEMA],
  host: {
    style:
      'display: flex; flex-direction: column; flex-grow: 1; flex-shrink: 1; flex-basis: 0; min-height: 0; overflow: hidden;',
  },
  templateUrl: './app.component.html',
  styleUrls: ['./shared/theme.css', './app.component.css'],
})
export class AppComponent implements OnDestroy {
  private readonly router = inject(Router);
  private readonly anim = inject(GitHubAnimationService);
  private readonly imagePrefetch = inject(ImagePrefetchService);
  private readonly api = inject(GitHubApiService);
  readonly theme = inject(ThemeService);
  readonly overlays = inject(UiOverlayService);

  readonly tabPillEls = viewChildren<ElementRef<NsAngularNode>>('tabPillEl');
  readonly tabs = BOTTOM_TABS;
  readonly currentUrl = signal(this.router.url || '/home');
  readonly unreadCount = this.api.unreadCount;

  readonly activeTabKey = computed<BottomTabDef['key']>(() => {
    const url = this.currentUrl();
    if (url.startsWith('/explore')) return 'explore';
    if (url.startsWith('/inbox')) return 'inbox';
    if (url.startsWith('/settings')) return 'settings';
    return 'home';
  });

  private readonly navSub: Subscription;

  constructor() {
    this.imagePrefetch.init();
    this.navSub = this.router.events
      .pipe(filter((ev): ev is NavigationEnd => ev instanceof NavigationEnd))
      .subscribe((ev) => {
        this.currentUrl.set(ev.urlAfterRedirects || ev.url);
      });
  }

  onTabTap(tab: BottomTabDef, idx: number): void {
    const pill = this.tabPillEls()[idx];
    if (pill) {
      this.anim.popPill(pill);
    }
    void this.router.navigateByUrl(tab.path);
  }

  ngOnDestroy(): void {
    this.navSub.unsubscribe();
  }
}
