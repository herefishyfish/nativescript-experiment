/**
 * Native dialog primitives (`alert`, `confirm`, `prompt`, `login`, `action`) matching
 * `@nativescript/core`'s `Dialogs` API with zero UI tree dependencies.
 *
 * Platform-first resolution order:
 * 1. Explicit adapter override (`setDialogAdapter(adapter)`).
 * 2. Registered platform adapter (`registerPlatformDialogAdapter(adapter)`).
 * 3. Auto-discovered native host bridge (`globalThis.__nsDialogs`).
 * 4. Android `NsAndroidRuntime` native `AlertDialog` bridge.
 * 5. Desktop host bridge (`Symbol.for('@ns-experiment/desktop-host-bridge')`).
 * 6. Headless / test default fallback.
 */

export const DialogStrings = {
  STRING: 'string',
  PROMPT: 'Prompt',
  CONFIRM: 'Confirm',
  ALERT: 'Alert',
  LOGIN: 'Login',
  OK: 'OK',
  CANCEL: 'Cancel',
} as const;

export const inputType = {
  text: 'text',
  password: 'password',
  email: 'email',
  number: 'number',
  decimal: 'decimal',
  phone: 'phone',
} as const;

export type InputType = (typeof inputType)[keyof typeof inputType];

export const capitalizationType = {
  none: 'none',
  all: 'all',
  sentences: 'sentences',
  words: 'words',
} as const;

export type CapitalizationType = (typeof capitalizationType)[keyof typeof capitalizationType];

export interface CancelableOptions {
  cancelable?: boolean | undefined;
  theme?: number | undefined;
}

export interface DialogOptions extends CancelableOptions {
  title?: string | undefined;
  message?: string | undefined;
}

export interface AlertOptions extends DialogOptions {
  okButtonText?: string | undefined;
}

export interface ConfirmOptions extends AlertOptions {
  cancelButtonText?: string | undefined;
  neutralButtonText?: string | undefined;
}

export interface PromptOptions extends ConfirmOptions {
  defaultText?: string | undefined;
  inputType?: string | undefined;
  capitalizationType?: string | undefined;
}

export interface PromptResult {
  result: boolean;
  text: string;
}

export interface LoginOptions extends ConfirmOptions {
  userNameHint?: string | undefined;
  passwordHint?: string | undefined;
  userName?: string | undefined;
  password?: string | undefined;
  /** Legacy snippet alias tolerated alongside `userName`. */
  username?: string | undefined;
}

export interface LoginResult {
  result: boolean;
  userName: string;
  password: string;
}

export interface ActionOptions extends CancelableOptions {
  title?: string | undefined;
  message?: string | undefined;
  cancelButtonText?: string | undefined;
  actions?: readonly string[] | undefined;
  destructiveActionsIndexes?: readonly number[] | undefined;
}

export interface DialogAdapter {
  alert(options: AlertOptions): Promise<void>;
  confirm(options: ConfirmOptions): Promise<boolean>;
  prompt(options: PromptOptions): Promise<PromptResult>;
  action(options: ActionOptions): Promise<string>;
  login?(options: LoginOptions): Promise<LoginResult>;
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
  showLoginDialog?(
    title: string,
    message: string,
    userName: string,
    password: string,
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

interface AndroidDialogCallbackCtor {
  new (impl: { onResult(payload: string): void }): unknown;
}

interface AndroidDialogRuntimeStatic {
  getInstance(context: unknown): AndroidDialogBridge;
  getInstanceOrNull?(): AndroidDialogBridge | null;
}

const DESKTOP_HOST_BRIDGE_SYMBOL = Symbol.for('@ns-experiment/desktop-host-bridge');

interface DesktopDialogHostBridge {
  showDialog?(options: {
    kind?: 'alert' | 'confirm';
    title?: string;
    message?: string;
    okButtonText?: string;
    cancelButtonText?: string;
  }): { confirmed: boolean; nativeShown: boolean; backend: string };
}

function isObjectRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && (typeof value === 'object' || typeof value === 'function');
}

function getProp(obj: unknown, key: string): unknown {
  return isObjectRecord(obj) ? obj[key] : undefined;
}

function isDialogAdapter(value: unknown): value is DialogAdapter {
  if (!isObjectRecord(value)) {
    return false;
  }
  return (
    typeof value['alert'] === 'function' &&
    typeof value['confirm'] === 'function' &&
    typeof value['prompt'] === 'function' &&
    typeof value['action'] === 'function' &&
    (value['login'] === undefined || typeof value['login'] === 'function')
  );
}

function getGlobalDialogAdapter(): DialogAdapter | null {
  const raw: unknown = Reflect.get(globalThis, '__nsDialogs');
  return isDialogAdapter(raw) ? raw : null;
}

function isDesktopDialogHostBridge(value: unknown): value is DesktopDialogHostBridge {
  return isObjectRecord(value) && typeof value['showDialog'] === 'function';
}

function getDesktopDialogBridge(): DesktopDialogHostBridge | null {
  const bridge: unknown = Reflect.get(globalThis, DESKTOP_HOST_BRIDGE_SYMBOL);
  return isDesktopDialogHostBridge(bridge) ? bridge : null;
}

let customDialogAdapter: DialogAdapter | null = null;
let platformDialogAdapter: DialogAdapter | null = null;

/**
 * Registers a native OS dialog adapter (called by platform packages such as
 * `@ns-experiment/core-{android,ios,windows,linux}`). Checked platform-first unless
 * an explicit override is installed via `setDialogAdapter(...)`.
 */
export function registerPlatformDialogAdapter(adapter: DialogAdapter | null): void {
  platformDialogAdapter = adapter;
}

/** Registers a custom dialog adapter override (highest precedence; used by hosts or unit tests). */
export function setDialogAdapter(adapter: DialogAdapter | null): void {
  customDialogAdapter = adapter;
}

/**
 * Returns the active `DialogAdapter` resolved platform-first (`setDialogAdapter` ->
 * `registerPlatformDialogAdapter` -> `globalThis.__nsDialogs`), or `null` when falling
 * back to Android/desktop host bridges or headless defaults.
 */
export function getDialogAdapter(): DialogAdapter | null {
  if (customDialogAdapter !== null) {
    return customDialogAdapter;
  }
  if (platformDialogAdapter !== null) {
    return platformDialogAdapter;
  }
  return getGlobalDialogAdapter();
}

export function isDialogOptions(arg: unknown): arg is DialogOptions {
  return Boolean(
    arg &&
      typeof arg === 'object' &&
      ('message' in arg || 'title' in arg),
  );
}

export function parseLoginOptions(args: readonly unknown[]): LoginOptions {
  if (args.length === 1 && args[0] && typeof args[0] === 'object') {
    const raw = args[0] as LoginOptions;
    const userName = raw.userName ?? raw.username;
    return {
      ...raw,
      ...(userName !== undefined ? { userName } : {}),
    };
  }

  const options: LoginOptions = {
    title: DialogStrings.LOGIN,
    okButtonText: DialogStrings.OK,
    cancelButtonText: DialogStrings.CANCEL,
  };

  if (typeof args[0] === 'string') {
    options.message = args[0];
  }
  if (typeof args[1] === 'string') {
    options.userNameHint = args[1];
  }
  if (typeof args[2] === 'string') {
    options.passwordHint = args[2];
  }
  if (typeof args[3] === 'string') {
    options.userName = args[3];
  }
  if (typeof args[4] === 'string') {
    options.password = args[4];
  }

  return options;
}

let cachedAndroidRuntimeEntry: {
  rtClass: unknown;
  runtime: AndroidDialogBridge;
  CallbackCtor?: AndroidDialogCallbackCtor | undefined;
} | null = null;

function isAndroidDialogRuntimeStatic(value: unknown): value is AndroidDialogRuntimeStatic {
  return (
    isObjectRecord(value) &&
    (typeof value['getInstance'] === 'function' ||
      typeof value['getInstanceOrNull'] === 'function')
  );
}

function getAndroidRuntime(): {
  runtime: AndroidDialogBridge;
  CallbackCtor?: AndroidDialogCallbackCtor | undefined;
} | null {
  const org = getProp(globalThis, 'org');
  const ns = getProp(org, 'nativescript');
  const exp = getProp(ns, 'experiment');
  const rtClass = getProp(exp, 'NsAndroidRuntime');
  if (!isAndroidDialogRuntimeStatic(rtClass)) {
    cachedAndroidRuntimeEntry = null;
    return null;
  }
  const rawCallbackCtor = getProp(exp, 'NsDialogCallback');
  const CallbackCtor =
    typeof rawCallbackCtor === 'function'
      ? (rawCallbackCtor as AndroidDialogCallbackCtor)
      : undefined;
  if (
    cachedAndroidRuntimeEntry &&
    cachedAndroidRuntimeEntry.rtClass === rtClass &&
    cachedAndroidRuntimeEntry.CallbackCtor === CallbackCtor
  ) {
    return cachedAndroidRuntimeEntry;
  }
  let runtime: AndroidDialogBridge | null = rtClass.getInstanceOrNull?.() ?? null;
  if (!runtime) {
    const com = getProp(globalThis, 'com');
    const tns = getProp(com, 'tns');
    const nsApp = getProp(tns, 'NativeScriptApplication');
    const getInstance = getProp(nsApp, 'getInstance');
    const app =
      typeof getInstance === 'function' ? (getInstance as () => unknown).call(nsApp) : null;
    if (app && typeof rtClass.getInstance === 'function') {
      runtime = rtClass.getInstance(app);
    }
  }
  if (!runtime) {
    cachedAndroidRuntimeEntry = null;
    return null;
  }
  cachedAndroidRuntimeEntry = {
    rtClass,
    runtime,
    CallbackCtor,
  };
  return cachedAndroidRuntimeEntry;
}

function makeCallback(
  CallbackCtor: AndroidDialogCallbackCtor | undefined,
  onResult: (payload: string) => void,
): unknown {
  return CallbackCtor ? new CallbackCtor({ onResult }) : { onResult };
}

export function alert(options: string | AlertOptions): Promise<void> {
  const opts: AlertOptions =
    typeof options === 'string'
      ? { message: options }
      : options && typeof options === 'object'
        ? options
        : { message: String(options ?? '') };
  const adapter = getDialogAdapter();
  if (adapter) {
    return adapter.alert(opts);
  }
  const android = getAndroidRuntime();
  if (android?.runtime.showAlertDialog) {
    return new Promise<void>((resolve) => {
      android.runtime.showAlertDialog!(
        opts.title ?? '',
        opts.message ?? '',
        opts.okButtonText ?? DialogStrings.OK,
        makeCallback(android.CallbackCtor, () => resolve()),
      );
    });
  }
  const desktop = getDesktopDialogBridge();
  if (desktop?.showDialog) {
    desktop.showDialog({
      kind: 'alert',
      title: opts.title ?? DialogStrings.ALERT,
      message: opts.message ?? '',
      okButtonText: opts.okButtonText ?? DialogStrings.OK,
    });
    return Promise.resolve();
  }
  return Promise.resolve();
}

export function confirm(options: string | ConfirmOptions): Promise<boolean> {
  const opts: ConfirmOptions =
    typeof options === 'string'
      ? { message: options }
      : options && typeof options === 'object'
        ? options
        : { message: String(options ?? '') };
  const adapter = getDialogAdapter();
  if (adapter) {
    return adapter.confirm(opts);
  }
  const android = getAndroidRuntime();
  if (android?.runtime.showConfirmDialog) {
    return new Promise<boolean>((resolve) => {
      android.runtime.showConfirmDialog!(
        opts.title ?? '',
        opts.message ?? '',
        opts.okButtonText ?? DialogStrings.OK,
        opts.cancelButtonText ?? DialogStrings.CANCEL,
        makeCallback(android.CallbackCtor, (payload) => resolve(payload === 'true')),
      );
    });
  }
  const desktop = getDesktopDialogBridge();
  if (desktop?.showDialog) {
    const res = desktop.showDialog({
      kind: 'confirm',
      title: opts.title ?? DialogStrings.CONFIRM,
      message: opts.message ?? '',
      okButtonText: opts.okButtonText ?? DialogStrings.OK,
      cancelButtonText: opts.cancelButtonText ?? DialogStrings.CANCEL,
    });
    return Promise.resolve(Boolean(res.confirmed));
  }
  return Promise.resolve(false);
}

export function prompt(options: string | PromptOptions, defaultText?: string): Promise<PromptResult> {
  const opts: PromptOptions =
    typeof options === 'string'
      ? { message: options, defaultText, inputType: inputType.text }
      : {
          inputType: inputType.text,
          ...options,
          defaultText: options.defaultText ?? defaultText,
        };
  const adapter = getDialogAdapter();
  if (adapter) {
    return adapter.prompt(opts);
  }
  const android = getAndroidRuntime();
  if (android?.runtime.showPromptDialog) {
    return new Promise<PromptResult>((resolve) => {
      android.runtime.showPromptDialog!(
        opts.title ?? '',
        opts.message ?? '',
        opts.defaultText ?? '',
        opts.okButtonText ?? DialogStrings.OK,
        opts.cancelButtonText ?? DialogStrings.CANCEL,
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

export function login(options: LoginOptions): Promise<LoginResult>;
export function login(
  message: string,
  userNameHint?: string,
  passwordHint?: string,
  userName?: string,
  password?: string,
): Promise<LoginResult>;
export function login(...args: unknown[]): Promise<LoginResult> {
  const opts = parseLoginOptions(args);
  const adapter = getDialogAdapter();
  if (adapter?.login) {
    return adapter.login(opts);
  }
  const android = getAndroidRuntime();
  if (android?.runtime.showLoginDialog) {
    return new Promise<LoginResult>((resolve) => {
      android.runtime.showLoginDialog!(
        opts.title ?? DialogStrings.LOGIN,
        opts.message ?? '',
        opts.userName ?? '',
        opts.password ?? '',
        opts.okButtonText ?? DialogStrings.OK,
        opts.cancelButtonText ?? DialogStrings.CANCEL,
        makeCallback(android.CallbackCtor, (payload) => {
          if (payload.startsWith('1:')) {
            const rest = payload.slice(2);
            const sep = rest.indexOf('\u001f');
            const userName = sep >= 0 ? rest.slice(0, sep) : rest;
            const password = sep >= 0 ? rest.slice(sep + 1) : '';
            resolve({ result: true, userName, password });
          } else {
            resolve({
              result: false,
              userName: opts.userName ?? '',
              password: opts.password ?? '',
            });
          }
        }),
      );
    });
  }
  return Promise.resolve({
    result: false,
    userName: opts.userName ?? '',
    password: opts.password ?? '',
  });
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
  const adapter = getDialogAdapter();
  if (adapter) {
    return adapter.action(opts);
  }
  const android = getAndroidRuntime();
  if (android?.runtime.showActionDialog) {
    return new Promise<string>((resolve) => {
      android.runtime.showActionDialog!(
        opts.title ?? '',
        opts.message ?? '',
        opts.cancelButtonText ?? DialogStrings.CANCEL,
        (opts.actions ?? []).join('\u001f'),
        makeCallback(android.CallbackCtor, (payload) => resolve(payload)),
      );
    });
  }
  return Promise.resolve(opts.cancelButtonText ?? DialogStrings.CANCEL);
}

export const Dialogs = {
  alert,
  confirm,
  prompt,
  login,
  action,
  inputType,
  capitalizationType,
  DialogStrings,
  registerPlatformDialogAdapter,
  setDialogAdapter,
  getDialogAdapter,
} as const;
