import { Injectable, inject, signal, type OnDestroy } from '@angular/core';
import { NS_HOST_CONTEXT } from '@nativescript/angular';
import { BottomSheetController, type BottomSheetAction } from '@ns-experiment/core';
import { appendChild, destroyNode, removeChild } from '@ns-experiment/kernel';
import { ThemeService } from './theme.service';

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

export interface NativeBottomSheetRequest {
  readonly title: string;
  readonly subtitle?: string;
  readonly cancelText?: string;
  readonly actions: ReadonlyArray<{
    readonly id: string;
    readonly title: string;
    readonly subtitle?: string;
    readonly destructive?: boolean;
    readonly onPress: () => void;
  }>;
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
export class UiOverlayService implements OnDestroy {
  private readonly host = inject(NS_HOST_CONTEXT, { optional: true });
  private readonly theme = inject(ThemeService);

  private seq = 0;
  private toastTimer: ReturnType<typeof setTimeout> | null = null;
  private nativeSheet: BottomSheetController | null = null;
  private nativeSheetHandlers = new Map<string, () => void>();

  readonly actionSheet = signal<ActionSheetState | null>(null);
  readonly toast = signal<ToastState | null>(null);
  readonly burst = signal<CelebrationBurst | null>(null);
  readonly nativeBottomSheetNodeId = signal<number | null>(null);

  openSheet(sheet: ActionSheetState): void {
    this.actionSheet.set(sheet);
  }

  closeSheet(): void {
    this.actionSheet.set(null);
  }

  /**
   * Opens a real native Android modal `Dialog` bottom sheet (`"ns/BottomSheet"` /
   * `BottomSheetController`) with Material action rows and automatic callback routing.
   */
  openNativeBottomSheet(req: NativeBottomSheetRequest): void {
    if (!this.host) return;
    const pal = this.theme.palette();

    if (!this.nativeSheet) {
      this.nativeSheet = new BottomSheetController(this.host.kernel, {
        registerNodeValueListener: (nodeId, cb) =>
          this.host!.registerNodeValueListener(nodeId, cb),
        onActionTap: (actionId) => {
          const handler = this.nativeSheetHandlers.get(actionId);
          handler?.();
          this.host?.appRef?.tick();
        },
        onDismiss: () => {
          this.host?.appRef?.tick();
        },
      });
      if (!this.host.root.destroyed) {
        appendChild(this.host.kernel, this.host.root.id, this.nativeSheet.nodeId);
      }
      this.nativeBottomSheetNodeId.set(Number(this.nativeSheet.nodeId));
    }

    this.nativeSheetHandlers.clear();
    const wireActions: BottomSheetAction[] = req.actions.map((a) => {
      this.nativeSheetHandlers.set(a.id, a.onPress);
      return {
        id: a.id,
        title: a.title,
        ...(a.subtitle ? { subtitle: a.subtitle } : {}),
        ...(a.destructive ? { destructive: true } : {}),
      };
    });

    this.nativeSheet.show({
      title: req.title,
      ...(req.subtitle ? { subtitle: req.subtitle } : {}),
      cancelText: req.cancelText ?? 'Cancel',
      backgroundColor: pal.surface,
      textColor: pal.textPrimary,
      cancelable: true,
      actions: wireActions,
    });
    this.host.kernel.flush();
  }

  dismissNativeBottomSheet(): void {
    this.nativeSheet?.setOpen(false);
    this.host?.kernel.flush();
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

  ngOnDestroy(): void {
    if (this.toastTimer) {
      clearTimeout(this.toastTimer);
      this.toastTimer = null;
    }
    if (this.nativeSheet && this.host) {
      const id = this.nativeSheet.nodeId;
      this.nativeSheet.dispose();
      this.nativeSheet = null;
      if (!this.host.root.destroyed) {
        removeChild(this.host.kernel, this.host.root.id, id);
      }
      destroyNode(this.host.kernel, id);
      this.host.kernel.flush();
    }
    this.nativeSheetHandlers.clear();
  }
}
