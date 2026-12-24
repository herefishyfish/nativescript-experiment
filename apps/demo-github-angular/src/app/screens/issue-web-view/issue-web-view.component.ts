import {
  Component,
  NO_ERRORS_SCHEMA,
  computed,
  inject,
  signal,
  viewChild,
  type OnDestroy,
} from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { RouterExtensions } from '@nativescript/angular';
import type { WebViewLoadError } from '@ns-experiment/core';
import { combineLatest, type Subscription } from 'rxjs';
import { ThemeService } from '../../services/theme.service';
import { NsActivityIndicatorComponent } from '../../shared/ns-activity-indicator.component';
import { NsWebViewComponent } from '../../shared/ns-web-view.component';

/**
 * Full-bleed native Android `android.webkit.WebView` (`"ns/WebView"`) screen pushed as a
 * real AndroidX `NsPageFragment` inside `<page-router-outlet>` when tapping "Open on GitHub"
 * or clicking any external URL inside an issue's rich `FormattedString` body/comments.
 */
@Component({
  selector: 'gh-issue-web-view',
  standalone: true,
  imports: [NsWebViewComponent, NsActivityIndicatorComponent],
  schemas: [NO_ERRORS_SCHEMA],
  host: {
    style:
      'display: flex; flex-direction: column; flex-grow: 1; flex-shrink: 1; flex-basis: 0; min-height: 0;',
  },
  template: `
    <div class="web-root" [style.backgroundColor]="theme.palette().canvas">
      <div
        class="web-toolbar"
        [style.backgroundColor]="theme.palette().surface"
        [style.borderColor]="theme.palette().border"
      >
        <div
          class="web-btn"
          [style.backgroundColor]="theme.palette().surfaceElevated"
          [style.borderColor]="theme.palette().border"
          (tap)="goBack()"
          role="button"
          testId="webview-back-btn"
        >
          <Image
            src="res://ic_back"
            stretch="aspectFit"
            [tintColor]="theme.palette().textPrimary"
            style="width: 16; height: 16;"
          ></Image>
          <span class="web-btn-text" [style.color]="theme.palette().textPrimary">Issue</span>
        </div>

        <div class="web-url-col">
          <span class="web-title" [style.color]="theme.palette().textPrimary" [maxLines]="1">
            {{ headerTitle() }}
          </span>
          <span
            class="web-url"
            [style.color]="theme.palette().textMuted"
            [maxLines]="1"
            testId="webview-url-label"
          >
            {{ currentUrl() }}
          </span>
        </div>

        @if (loading()) {
          <ns-activity-indicator
            [busy]="true"
            [color]="theme.palette().accent"
            testId="webview-spinner"
          ></ns-activity-indicator>
        }

        <div
          class="web-icon-btn"
          [style.backgroundColor]="theme.palette().surfaceElevated"
          [style.borderColor]="theme.palette().border"
          (tap)="reload()"
          role="button"
          aria-label="Reload page"
          testId="webview-reload-btn"
        >
          <Image
            src="res://ic_rocket"
            stretch="aspectFit"
            [tintColor]="theme.palette().accent"
            style="width: 15; height: 15;"
          ></Image>
        </div>
      </div>

      @if (errorMessage(); as err) {
        <div
          class="web-error-banner"
          [style.backgroundColor]="theme.palette().surfaceElevated"
          [style.borderColor]="theme.palette().danger"
        >
          <span class="web-error-text" [style.color]="theme.palette().danger">
            {{ err }}
          </span>
        </div>
      }

      <ns-web-view
        #webView
        [src]="targetUrl()"
        [javascriptEnabled]="true"
        (loadStarted)="onLoadStarted($event)"
        (loadFinished)="onLoadFinished($event)"
        (loadError)="onLoadError($event)"
        testId="github-webview"
      ></ns-web-view>
    </div>
  `,
  styles: [
    `
      .web-root {
        display: flex;
        flex-direction: column;
        flex-grow: 1;
        flex-shrink: 1;
        flex-basis: 0;
        min-height: 0;
      }
      .web-toolbar {
        display: flex;
        flex-direction: row;
        align-items: center;
        flex-shrink: 0;
        height: 52;
        padding: 0 12;
        gap: 8;
        border-width: 1;
      }
      .web-btn {
        display: flex;
        flex-direction: row;
        align-items: center;
        gap: 5;
        height: 32;
        padding: 0 10;
        border-radius: 16;
        border-width: 1;
        flex-shrink: 0;
      }
      .web-btn-text {
        height: 16;
        font-size: 12;
        font-weight: bold;
      }
      .web-url-col {
        display: flex;
        flex-direction: column;
        flex-grow: 1;
        flex-shrink: 1;
        gap: 1;
      }
      .web-title {
        height: 18;
        font-size: 13;
        font-weight: bold;
      }
      .web-url {
        height: 14;
        font-size: 10;
      }
      .web-icon-btn {
        display: flex;
        align-items: center;
        justify-content: center;
        width: 32;
        height: 32;
        border-radius: 16;
        border-width: 1;
        flex-shrink: 0;
      }
      .web-error-banner {
        display: flex;
        flex-direction: row;
        padding: 8 12;
        border-width: 1;
        flex-shrink: 0;
      }
      .web-error-text {
        height: 18;
        font-size: 12;
      }
    `,
  ],
})
export class IssueWebViewComponent implements OnDestroy {
  private readonly route = inject(ActivatedRoute);
  private readonly routerExt = inject(RouterExtensions);
  readonly theme = inject(ThemeService);

  readonly webView = viewChild<NsWebViewComponent>('webView');

  readonly owner = signal('');
  readonly repo = signal('');
  readonly issueNumber = signal(0);
  readonly targetUrl = signal('');
  readonly currentUrl = signal('');
  readonly loading = signal(true);
  readonly errorMessage = signal<string | null>(null);

  readonly headerTitle = computed(() =>
    this.issueNumber() > 0
      ? `GitHub · ${this.owner()}/${this.repo()} #${this.issueNumber()}`
      : 'GitHub Web',
  );

  private readonly sub: Subscription;

  constructor() {
    const parentParams$ = this.route.parent ? this.route.parent.paramMap : this.route.paramMap;
    this.sub = combineLatest([
      parentParams$,
      this.route.paramMap,
      this.route.queryParamMap,
    ]).subscribe(([parentParams, childParams, qp]) => {
      const owner = parentParams.get('owner') ?? '';
      const repo = parentParams.get('repo') ?? '';
      const num = Number.parseInt(childParams.get('number') ?? '0', 10);
      const customUrl = qp.get('url')?.trim() ?? '';

      this.owner.set(owner);
      this.repo.set(repo);
      this.issueNumber.set(Number.isFinite(num) ? num : 0);

      const safeCustom =
        customUrl.startsWith('https://') || customUrl.startsWith('http://') ? customUrl : '';
      const resolved =
        safeCustom ||
        (owner && repo && num > 0
          ? `https://github.com/${owner}/${repo}/issues/${num}`
          : 'https://github.com/NativeScript/NativeScript/issues');
      this.targetUrl.set(resolved);
      this.currentUrl.set(resolved);
      this.loading.set(true);
      this.errorMessage.set(null);
    });
  }

  onLoadStarted(url: string): void {
    if (url) this.currentUrl.set(url);
    this.loading.set(true);
    this.errorMessage.set(null);
  }

  onLoadFinished(url: string): void {
    if (url) this.currentUrl.set(url);
    this.loading.set(false);
  }

  onLoadError(err: WebViewLoadError): void {
    this.loading.set(false);
    this.errorMessage.set(err.message || 'Unable to load GitHub page');
  }

  reload(): void {
    this.loading.set(true);
    this.errorMessage.set(null);
    this.webView()?.reload();
  }

  goBack(): void {
    this.routerExt.backToPreviousPage();
  }

  ngOnDestroy(): void {
    this.sub.unsubscribe();
  }
}
