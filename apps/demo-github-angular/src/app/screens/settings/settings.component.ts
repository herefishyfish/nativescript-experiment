import {
  Component,
  ElementRef,
  NO_ERRORS_SCHEMA,
  computed,
  inject,
  signal,
  viewChild,
  type OnDestroy,
  type OnInit,
} from '@angular/core';
import {
  FormBuilder,
  ReactiveFormsModule,
  Validators,
  type AbstractControl,
  type ValidationErrors,
} from '@angular/forms';
import type { NsAngularNode } from '@nativescript/angular';
import { NS_FORMS_DIRECTIVES } from '@ns-experiment/angular/forms';
import type { Subscription } from 'rxjs';
import { GitHubAnimationService } from '../../services/animation.service';
import { GitHubEtagCacheService } from '../../services/github-etag-cache.service';
import { GitHubRateLimitService } from '../../services/github-rate-limit.service';
import { GitHubSettingsService } from '../../services/github-settings.service';
import { ImagePrefetchService } from '../../services/image-prefetch.service';
import {
  THEME_OPTIONS,
  ThemeService,
  type GitHubThemeMode,
} from '../../services/theme.service';
import { UiOverlayService } from '../../services/ui-overlay.service';

export function githubPatValidator(control: AbstractControl): ValidationErrors | null {
  const val = String(control.value ?? '').trim();
  if (val.length === 0) return null;
  if (val.startsWith('ghp_') || val.startsWith('github_pat_') || val.length >= 12) {
    return null;
  }
  return { patFormat: true };
}

@Component({
  selector: 'gh-settings',
  standalone: true,
  imports: [ReactiveFormsModule, ...NS_FORMS_DIRECTIVES],
  schemas: [NO_ERRORS_SCHEMA],
  host: {
    style:
      'display: flex; flex-direction: column; flex-grow: 1; flex-shrink: 1; flex-basis: 0; min-height: 0; overflow: hidden;',
  },
  templateUrl: './settings.component.html',
  styleUrls: ['../../shared/theme.css', './settings.component.css'],
})
export class SettingsComponent implements OnInit, OnDestroy {
  private readonly fb = inject(FormBuilder);
  private readonly anim = inject(GitHubAnimationService);
  private readonly overlays = inject(UiOverlayService);
  readonly theme = inject(ThemeService);
  readonly settings = inject(GitHubSettingsService);
  readonly rateLimit = inject(GitHubRateLimitService);
  readonly etagCache = inject(GitHubEtagCacheService);
  readonly imageCache = inject(ImagePrefetchService);

  readonly screenEl = viewChild<ElementRef<NsAngularNode>>('screenEl');
  readonly themeOptions = THEME_OPTIONS;

  readonly savedMessage = signal('Configure GitHub PAT, theme, and caching.');
  readonly formTick = signal(0);

  readonly settingsForm = this.fb.nonNullable.group({
    token: [this.settings.token(), [githubPatValidator]],
    maskToken: [this.settings.maskToken()],
    offlineMode: [this.settings.offlineMode()],
    etagEnabled: [this.settings.etagEnabled()],
    defaultPerPage: [
      this.settings.defaultPerPage(),
      [Validators.min(10), Validators.max(100)],
    ],
  });

  readonly maskToken = computed(() => {
    this.formTick();
    return this.settingsForm.controls.maskToken.value;
  });

  readonly perPageLabel = computed(() => {
    this.formTick();
    return `${this.settingsForm.controls.defaultPerPage.value} issues / request`;
  });

  private readonly sub: Subscription;

  constructor() {
    this.sub = this.settingsForm.events.subscribe(() => {
      this.formTick.update((n) => n + 1);
    });
  }

  ngOnInit(): void {
    this.anim.animateScreenEnter(this.screenEl());
    this.imageCache.refreshStats();
  }

  selectTheme(mode: GitHubThemeMode): void {
    this.theme.setTheme(mode);
    this.overlays.showToast(`Switched theme to ${this.theme.palette().label}`, {
      icon: 'res://ic_check',
      tint: this.theme.palette().accent,
    });
  }

  saveSettings(): void {
    this.settingsForm.markAllAsTouched();
    this.formTick.update((n) => n + 1);
    if (this.settingsForm.invalid) {
      this.savedMessage.set('Fix PAT format before saving.');
      return;
    }
    const prevToken = this.settings.token();
    const val = this.settingsForm.getRawValue();
    this.settings.updateSettings({
      token: val.token,
      maskToken: val.maskToken,
      offlineMode: val.offlineMode,
      etagEnabled: val.etagEnabled,
      defaultPerPage: val.defaultPerPage,
    });
    if (this.settings.token() !== prevToken) {
      this.etagCache.clear();
    }
    this.settingsForm.markAsPristine();
    const msg = `Saved (${this.settings.authModeLabel()}, perPage=${val.defaultPerPage})`;
    this.savedMessage.set(msg);
    this.overlays.showToast('GitHub settings saved', {
      icon: 'res://ic_check',
      tint: this.theme.palette().openGreenBright,
    });
  }

  clearToken(): void {
    this.settingsForm.controls.token.setValue('');
    this.settings.updateSettings({ token: '' });
    this.etagCache.clear();
    this.savedMessage.set('PAT cleared (unauthenticated mode).');
  }

  clearHttpCache(): void {
    this.etagCache.clear();
    this.savedMessage.set('ETag HTTP cache cleared.');
    this.overlays.showToast('ETag cache cleared', {
      icon: 'res://ic_check',
      tint: this.theme.palette().accent,
    });
  }

  async clearImageCache(): Promise<void> {
    await this.imageCache.clearCache();
    this.savedMessage.set('ImageCacheIt disk & memory cache cleared.');
    this.overlays.showToast('Avatar image cache cleared', {
      icon: 'res://ic_check',
      tint: this.theme.palette().accent,
    });
  }

  ngOnDestroy(): void {
    this.sub.unsubscribe();
  }
}
