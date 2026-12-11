/**
 * Native dialog primitives (`alert`, `confirm`, `prompt`, `action`) matching
 * `@nativescript/core`'s `Dialogs` API with zero UI tree dependencies.
 *
 * On Android, delegates directly to `NsAndroidRuntime` native `AlertDialog`s.
 * In headless / test environments, supports a pluggable `DialogAdapter`.
 */

export interface AlertOptions {
  title?: string | undefined;
  message?: string | undefined;
  okButtonText?: string | undefined;
  cancelable?: boolean | undefined;
}

export interface ConfirmOptions extends AlertOptions {
  cancelButtonText?: string | undefined;
}

export interface PromptOptions extends ConfirmOptions {
  defaultText?: string | undefined;
}

export interface PromptResult {
  result: boolean;
  text: string;
}

export interface ActionOptions {
  title?: string | undefined;
  message?: string | undefined;
  cancelButtonText?: string | undefined;
  actions?: readonly string[] | undefined;
  cancelable?: boolean | undefined;
}

export interface DialogAdapter {
  alert(options: AlertOptions): Promise<void>;
  confirm(options: ConfirmOptions): Promise<boolean>;
  prompt(options: PromptOptions): Promise<PromptResult>;
  action(options: ActionOptions): Promise<string>;
}

interface AndroidDialogBridge {
  showAlertDialog?(
    title: string,
    message: string,
    okButtonText: string,
    callback: unknown,
  ): void;
  showConfirmDialog?(
    title: string,
    message: string,
    okButtonText: string,
    cancelButtonText: string,
    callback: unknown,
  ): void;
  showPromptDialog?(
    title: string,
    message: string,
    defaultText: string,
    okButtonText: string,
    cancelButtonText: string,
    callback: unknown,
  ): void;
  showActionDialog?(
    title: string,
    message: string,
    cancelButtonText: string,
    actionsEncoded: string,
    callback: unknown,
  ): void;
}

interface AndroidDialogGlobals {
  com?: {
    tns?: {
      NativeScriptApplication?: { getInstance(): unknown };
    };
  };
  org?: {
    nativescript?: {
      experiment?: {
        NsAndroidRuntime?: {
          getInstance(context: unknown): AndroidDialogBridge;
          getInstanceOrNull?(): AndroidDialogBridge | null;
        };
        NsDialogCallback?: new (impl: { onResult(payload: string): void }) => unknown;
      };
    };
  };
}

let customDialogAdapter: DialogAdapter | null = null;

/** Registers a custom dialog adapter (used by desktop/iOS hosts or unit tests). */
export function setDialogAdapter(adapter: DialogAdapter | null): void {
  customDialogAdapter = adapter;
}

function getAndroidRuntime(): {
  runtime: AndroidDialogBridge;
  CallbackCtor?: (new (impl: { onResult(payload: string): void }) => unknown) | undefined;
} | null {
  const g = globalThis as unknown as AndroidDialogGlobals;
  const rtClass = g.org?.nativescript?.experiment?.NsAndroidRuntime;
  if (!rtClass) return null;
  let runtime: AndroidDialogBridge | null = rtClass.getInstanceOrNull?.() ?? null;
  if (!runtime) {
    const app = g.com?.tns?.NativeScriptApplication?.getInstance();
    if (app) {
      runtime = rtClass.getInstance(app);
    }
  }
  if (!runtime) return null;
  return {
    runtime,
    CallbackCtor: g.org?.nativescript?.experiment?.NsDialogCallback,
  };
}

function makeCallback(
  CallbackCtor: (new (impl: { onResult(payload: string): void }) => unknown) | undefined,
  onResult: (payload: string) => void,
): unknown {
  return CallbackCtor ? new CallbackCtor({ onResult }) : { onResult };
}

export function alert(options: string | AlertOptions): Promise<void> {
  const opts: AlertOptions = typeof options === 'string' ? { message: options } : options;
  if (customDialogAdapter) {
    return customDialogAdapter.alert(opts);
  }
  const android = getAndroidRuntime();
  if (android?.runtime.showAlertDialog) {
    return new Promise<void>((resolve) => {
      android.runtime.showAlertDialog!(
        opts.title ?? '',
        opts.message ?? '',
        opts.okButtonText ?? 'OK',
        makeCallback(android.CallbackCtor, () => resolve()),
      );
    });
  }
  return Promise.resolve();
}

export function confirm(options: string | ConfirmOptions): Promise<boolean> {
  const opts: ConfirmOptions = typeof options === 'string' ? { message: options } : options;
  if (customDialogAdapter) {
    return customDialogAdapter.confirm(opts);
  }
  const android = getAndroidRuntime();
  if (android?.runtime.showConfirmDialog) {
    return new Promise<boolean>((resolve) => {
      android.runtime.showConfirmDialog!(
        opts.title ?? '',
        opts.message ?? '',
        opts.okButtonText ?? 'OK',
        opts.cancelButtonText ?? 'Cancel',
        makeCallback(android.CallbackCtor, (payload) => resolve(payload === 'true')),
      );
    });
  }
  return Promise.resolve(false);
}

export function prompt(options: string | PromptOptions, defaultText?: string): Promise<PromptResult> {
  const opts: PromptOptions =
    typeof options === 'string'
      ? { message: options, defaultText }
      : { ...options, defaultText: options.defaultText ?? defaultText };
  if (customDialogAdapter) {
    return customDialogAdapter.prompt(opts);
  }
  const android = getAndroidRuntime();
  if (android?.runtime.showPromptDialog) {
    return new Promise<PromptResult>((resolve) => {
      android.runtime.showPromptDialog!(
        opts.title ?? '',
        opts.message ?? '',
        opts.defaultText ?? '',
        opts.okButtonText ?? 'OK',
        opts.cancelButtonText ?? 'Cancel',
        makeCallback(android.CallbackCtor, (payload) => {
          if (payload.startsWith('1:')) {
            resolve({ result: true, text: payload.slice(2) });
          } else {
            resolve({ result: false, text: '' });
          }
        }),
      );
    });
  }
  return Promise.resolve({ result: false, text: opts.defaultText ?? '' });
}

export function action(
  options: string | ActionOptions,
  cancelButtonText?: string,
  actions?: readonly string[],
): Promise<string> {
  const opts: ActionOptions =
    typeof options === 'string'
      ? { message: options, cancelButtonText, actions }
      : options;
  if (customDialogAdapter) {
    return customDialogAdapter.action(opts);
  }
  const android = getAndroidRuntime();
  if (android?.runtime.showActionDialog) {
    return new Promise<string>((resolve) => {
      android.runtime.showActionDialog!(
        opts.title ?? '',
        opts.message ?? '',
        opts.cancelButtonText ?? 'Cancel',
        (opts.actions ?? []).join('\u001f'),
        makeCallback(android.CallbackCtor, (payload) => resolve(payload)),
      );
    });
  }
  return Promise.resolve(opts.cancelButtonText ?? 'Cancel');
}

export const Dialogs = {
  alert,
  confirm,
  prompt,
  action,
  setDialogAdapter,
} as const;
