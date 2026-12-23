import { Injectable, InjectionToken, computed, inject, signal } from '@angular/core';

export interface GitHubClientInitialConfig {
  readonly apiBaseUrl?: string;
  readonly token?: string;
  readonly offlineMode?: boolean;
  readonly etagEnabled?: boolean;
  readonly defaultPerPage?: number;
}

export const GITHUB_CLIENT_CONFIG = new InjectionToken<GitHubClientInitialConfig>(
  'GITHUB_CLIENT_CONFIG',
);

@Injectable({ providedIn: 'root' })
export class GitHubSettingsService {
  private readonly initial = inject(GITHUB_CLIENT_CONFIG, { optional: true });

  readonly apiBaseUrl = signal(this.initial?.apiBaseUrl ?? 'https://api.github.com');
  readonly token = signal(this.initial?.token ?? '');
  readonly maskToken = signal(true);
  readonly offlineMode = signal(this.initial?.offlineMode ?? false);
  readonly etagEnabled = signal(this.initial?.etagEnabled ?? true);
  readonly defaultPerPage = signal(this.initial?.defaultPerPage ?? 25);

  readonly hasToken = computed(() => this.token().trim().length > 0);
  readonly authModeLabel = computed(() =>
    this.hasToken() ? 'Authenticated (PAT Bearer)' : 'Unauthenticated (60 req/hr)',
  );

  updateSettings(patch: {
    token?: string;
    maskToken?: boolean;
    offlineMode?: boolean;
    etagEnabled?: boolean;
    defaultPerPage?: number;
  }): void {
    if (patch.token !== undefined) {
      this.token.set(patch.token.trim());
    }
    if (patch.maskToken !== undefined) {
      this.maskToken.set(patch.maskToken);
    }
    if (patch.offlineMode !== undefined) {
      this.offlineMode.set(patch.offlineMode);
    }
    if (patch.etagEnabled !== undefined) {
      this.etagEnabled.set(patch.etagEnabled);
    }
    if (patch.defaultPerPage !== undefined && Number.isFinite(patch.defaultPerPage)) {
      this.defaultPerPage.set(Math.max(10, Math.min(100, Math.round(patch.defaultPerPage))));
    }
  }
}
