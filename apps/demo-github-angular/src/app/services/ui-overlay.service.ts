import { Injectable, signal } from '@angular/core';

export type CelebrationKind =
  | 'heart'
  | 'rocket'
  | 'thumbs_up'
  | 'eye'
  | 'issue_closed'
  | 'issue_open';

export interface CelebrationBurst {
  readonly id: number;
  readonly kind: CelebrationKind;
}

export interface SheetAction {
  readonly label: string;
  readonly subtitle?: string;
  readonly icon: string;
  readonly tint?: string;
  readonly onPress: () => void;
}

export interface ActionSheetState {
  readonly title: string;
  readonly subtitle?: string;
  readonly actions: readonly SheetAction[];
}

export interface ToastState {
  readonly id: number;
  readonly message: string;
  readonly icon?: string | undefined;
  readonly tint?: string | undefined;
  readonly actionText?: string | undefined;
  readonly onAction?: (() => void) | undefined;
}

@Injectable({ providedIn: 'root' })
export class UiOverlayService {
  private seq = 0;
  private toastTimer: ReturnType<typeof setTimeout> | null = null;

  readonly actionSheet = signal<ActionSheetState | null>(null);
  readonly toast = signal<ToastState | null>(null);
  readonly burst = signal<CelebrationBurst | null>(null);

  openSheet(sheet: ActionSheetState): void {
    this.actionSheet.set(sheet);
  }

  closeSheet(): void {
    this.actionSheet.set(null);
  }

  showToast(
    message: string,
    opts?: {
      icon?: string;
      tint?: string;
      actionText?: string;
      onAction?: () => void;
      durationMs?: number;
    },
  ): void {
    if (this.toastTimer) {
      clearTimeout(this.toastTimer);
      this.toastTimer = null;
    }
    const id = ++this.seq;
    this.toast.set({
      id,
      message,
      icon: opts?.icon,
      tint: opts?.tint,
      actionText: opts?.actionText,
      onAction: opts?.onAction,
    });
    const duration = opts?.durationMs ?? 2800;
    this.toastTimer = setTimeout(() => {
      if (this.toast()?.id === id) {
        this.toast.set(null);
      }
    }, duration);
  }

  dismissToast(): void {
    if (this.toastTimer) {
      clearTimeout(this.toastTimer);
      this.toastTimer = null;
    }
    this.toast.set(null);
  }

  triggerBurst(kind: CelebrationKind): void {
    this.burst.set({ id: ++this.seq, kind });
  }

  clearBurst(id: number): void {
    if (this.burst()?.id === id) {
      this.burst.set(null);
    }
  }
}
