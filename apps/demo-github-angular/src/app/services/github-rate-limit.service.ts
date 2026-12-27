import { HttpHeaders } from '@angular/common/http';
import { Injectable, computed, signal } from '@angular/core';

@Injectable({ providedIn: 'root' })
export class GitHubRateLimitService {
  readonly limit = signal(60);
  readonly remaining = signal(60);
  readonly used = signal(0);
  readonly resetEpochSec = signal<number | null>(null);
  readonly lastStatus = signal<number | null>(null);
  readonly totalRequests = signal(0);

  readonly summary = computed(() => {
    const rem = this.remaining();
    const lim = this.limit();
    const status = this.lastStatus();
    const statusSuffix = status !== null ? ` • HTTP ${status}` : '';
    return `Quota ${rem}/${lim}${statusSuffix}`;
  });

  readonly isLow = computed(() => this.remaining() <= 10);

  recordResponse(status: number, headers: HttpHeaders | null | undefined): void {
    this.lastStatus.set(status);
    this.totalRequests.update((n) => n + 1);
    if (!headers) return;

    const rawLimit = headers.get('x-ratelimit-limit');
    const rawRemaining = headers.get('x-ratelimit-remaining');
    const rawUsed = headers.get('x-ratelimit-used');
    const rawReset = headers.get('x-ratelimit-reset');

    if (rawLimit !== null) {
      const n = Number.parseInt(rawLimit, 10);
      if (Number.isFinite(n) && n > 0) this.limit.set(n);
    }
    if (rawRemaining !== null) {
      const n = Number.parseInt(rawRemaining, 10);
      if (Number.isFinite(n) && n >= 0) this.remaining.set(n);
    }
    if (rawUsed !== null) {
      const n = Number.parseInt(rawUsed, 10);
      if (Number.isFinite(n) && n >= 0) this.used.set(n);
    }
    if (rawReset !== null) {
      const n = Number.parseInt(rawReset, 10);
      if (Number.isFinite(n) && n > 0) this.resetEpochSec.set(n);
    }
  }

  resetStats(): void {
    this.limit.set(60);
    this.remaining.set(60);
    this.used.set(0);
    this.resetEpochSec.set(null);
    this.lastStatus.set(null);
    this.totalRequests.set(0);
  }
}
