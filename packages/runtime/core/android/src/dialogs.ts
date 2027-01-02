import {
  DialogStrings,
  type ActionOptions,
  type AlertOptions,
  type ConfirmOptions,
  type DialogAdapter,
  type LoginOptions,
  type LoginResult,
  type PromptOptions,
  type PromptResult,
} from '@ns-experiment/core';
import {
  isObjectOrFunction,
  readCoreNamespaceMember,
  readProperty,
  resolveAndroidActivity,
  type AndroidCoreGlobalScope,
} from './globals.js';

export const ANDROID_DIALOGS_BRIDGE_CLASS =
  'org.nativescript.experiment.core.NsAndroidDialogsBridge' as const;

const FIELD_SEPARATOR = '\u001f';

export interface AndroidDialogCallbackImpl {
  onResult(payload: string): void;
}

export interface AndroidDialogCallbackCtor {
  new (impl: AndroidDialogCallbackImpl): unknown;
}

/**
 * TypeScript mirror of `org.nativescript.experiment.core.NsAndroidDialogsBridge`
 * backed by `android.app.AlertDialog.Builder` on the main UI Looper.
 */
export interface AndroidDialogsBridge {
  alert(
    context: unknown,
    title: string,
    message: string,
    okButtonText: string,
    cancelable: boolean,
    callback: unknown,
  ): void;
  confirm(
    context: unknown,
    title: string,
    message: string,
    okButtonText: string,
    cancelButtonText: string,
    neutralButtonText: string,
    cancelable: boolean,
    callback: unknown,
  ): void;
  prompt(
    context: unknown,
    title: string,
    message: string,
    defaultText: string,
    okButtonText: string,
    cancelButtonText: string,
    inputTypeName: string,
    capitalizationTypeName: string,
    cancelable: boolean,
    callback: unknown,
  ): void;
  login(
    context: unknown,
    title: string,
    message: string,
    userName: string,
    password: string,
    userNameHint: string,
    passwordHint: string,
    okButtonText: string,
    cancelButtonText: string,
    cancelable: boolean,
    callback: unknown,
  ): void;
  action(
    context: unknown,
    title: string,
    message: string,
    cancelButtonText: string,
    actionsEncoded: string,
    cancelable: boolean,
    callback: unknown,
  ): void;
}

export interface AndroidDialogOptions {
  bridge?: AndroidDialogsBridge | undefined;
  activity?: unknown;
  scope?: AndroidCoreGlobalScope | typeof globalThis | undefined;
}

export function isAndroidDialogsBridge(value: unknown): value is AndroidDialogsBridge {
  if (!isObjectOrFunction(value)) {
    return false;
  }
  return (
    typeof readProperty(value, 'alert') === 'function' &&
    typeof readProperty(value, 'confirm') === 'function' &&
    typeof readProperty(value, 'prompt') === 'function' &&
    typeof readProperty(value, 'login') === 'function' &&
    typeof readProperty(value, 'action') === 'function'
  );
}

export function resolveAndroidDialogsBridge(
  scope: AndroidCoreGlobalScope | typeof globalThis = globalThis,
): AndroidDialogsBridge | undefined {
  const overrideCandidate = readProperty(scope, '__nsAndroidDialogsBridge');
  if (isAndroidDialogsBridge(overrideCandidate)) {
    return overrideCandidate;
  }
  const liveBridge = readCoreNamespaceMember(scope, 'NsAndroidDialogsBridge');
  return isAndroidDialogsBridge(liveBridge) ? liveBridge : undefined;
}

function resolveDialogCallbackCtor(
  scope: AndroidCoreGlobalScope | typeof globalThis,
): AndroidDialogCallbackCtor | undefined {
  const raw = readCoreNamespaceMember(scope, 'NsAndroidDialogCallback');
  return typeof raw === 'function' ? (raw as AndroidDialogCallbackCtor) : undefined;
}

function makeNativeDialogCallback(
  scope: AndroidCoreGlobalScope | typeof globalThis,
  onResult: (payload: string) => void,
): unknown {
  const impl: AndroidDialogCallbackImpl = {
    onResult(payload: string): void {
      onResult(String(payload ?? ''));
    },
  };
  const CallbackCtor = resolveDialogCallbackCtor(scope);
  return CallbackCtor ? new CallbackCtor(impl) : impl;
}

export function createAndroidDialogAdapter(
  options: AndroidDialogOptions = {},
): DialogAdapter | undefined {
  const scope = options.scope ?? globalThis;
  const bridge = options.bridge ?? resolveAndroidDialogsBridge(scope);
  if (!bridge) {
    return undefined;
  }

  const getActivity = (): unknown => resolveAndroidActivity(scope, options.activity);

  return {
    alert(opts: AlertOptions): Promise<void> {
      return new Promise<void>((resolve, reject) => {
        try {
          bridge.alert(
            getActivity(),
            opts.title ?? '',
            opts.message ?? '',
            opts.okButtonText ?? DialogStrings.OK,
            opts.cancelable ?? true,
            makeNativeDialogCallback(scope, () => resolve()),
          );
        } catch (err) {
          reject(err);
        }
      });
    },

    confirm(opts: ConfirmOptions): Promise<boolean> {
      return new Promise<boolean>((resolve, reject) => {
        try {
          bridge.confirm(
            getActivity(),
            opts.title ?? '',
            opts.message ?? '',
            opts.okButtonText ?? DialogStrings.OK,
            opts.cancelButtonText ?? DialogStrings.CANCEL,
            opts.neutralButtonText ?? '',
            opts.cancelable ?? true,
            makeNativeDialogCallback(scope, (payload) => resolve(payload === 'true')),
          );
        } catch (err) {
          reject(err);
        }
      });
    },

    prompt(opts: PromptOptions): Promise<PromptResult> {
      return new Promise<PromptResult>((resolve, reject) => {
        try {
          bridge.prompt(
            getActivity(),
            opts.title ?? '',
            opts.message ?? '',
            opts.defaultText ?? '',
            opts.okButtonText ?? DialogStrings.OK,
            opts.cancelButtonText ?? DialogStrings.CANCEL,
            opts.inputType ?? 'text',
            opts.capitalizationType ?? 'none',
            opts.cancelable ?? true,
            makeNativeDialogCallback(scope, (payload) => {
              if (payload.startsWith('1:')) {
                resolve({ result: true, text: payload.slice(2) });
              } else {
                resolve({ result: false, text: '' });
              }
            }),
          );
        } catch (err) {
          reject(err);
        }
      });
    },

    login(opts: LoginOptions): Promise<LoginResult> {
      const initialUser = opts.userName ?? opts.username ?? '';
      const initialPass = opts.password ?? '';
      return new Promise<LoginResult>((resolve, reject) => {
        try {
          bridge.login(
            getActivity(),
            opts.title ?? DialogStrings.LOGIN,
            opts.message ?? '',
            initialUser,
            initialPass,
            opts.userNameHint ?? '',
            opts.passwordHint ?? '',
            opts.okButtonText ?? DialogStrings.OK,
            opts.cancelButtonText ?? DialogStrings.CANCEL,
            opts.cancelable ?? true,
            makeNativeDialogCallback(scope, (payload) => {
              if (payload.startsWith('1:')) {
                const rest = payload.slice(2);
                const sep = rest.indexOf(FIELD_SEPARATOR);
                const userName = sep >= 0 ? rest.slice(0, sep) : rest;
                const password = sep >= 0 ? rest.slice(sep + 1) : '';
                resolve({ result: true, userName, password });
              } else {
                resolve({
                  result: false,
                  userName: initialUser,
                  password: initialPass,
                });
              }
            }),
          );
        } catch (err) {
          reject(err);
        }
      });
    },

    action(opts: ActionOptions): Promise<string> {
      return new Promise<string>((resolve, reject) => {
        try {
          bridge.action(
            getActivity(),
            opts.title ?? '',
            opts.message ?? '',
            opts.cancelButtonText ?? DialogStrings.CANCEL,
            (opts.actions ?? []).join(FIELD_SEPARATOR),
            opts.cancelable ?? true,
            makeNativeDialogCallback(scope, (payload) => resolve(payload)),
          );
        } catch (err) {
          reject(err);
        }
      });
    },
  };
}
