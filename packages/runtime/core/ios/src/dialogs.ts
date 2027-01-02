/**
 * iOS `DialogAdapter` wrapping `NsIOSDialogs` (`UIKit.UIAlertController`).
 */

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
  resolveIOSDialogsBridge,
  type IOSCoreGlobalScope,
  type IOSDialogsNativeBridge,
} from './bridges.js';

export function createIOSDialogAdapter(
  bridge?: IOSDialogsNativeBridge,
  scope: IOSCoreGlobalScope | typeof globalThis = globalThis,
): DialogAdapter | null {
  const native = bridge ?? resolveIOSDialogsBridge(scope);
  if (!native) {
    return null;
  }

  return {
    alert(options: AlertOptions): Promise<void> {
      return new Promise<void>((resolve) => {
        const title = options.title ?? null;
        const message = options.message ?? null;
        const okText = options.okButtonText ?? DialogStrings.OK;
        const fn = native.showAlert ?? native.showAlertMessageOkButtonTextCompletion;
        if (typeof fn === 'function') {
          fn.call(native, title, message, okText, () => resolve());
        } else {
          resolve();
        }
      });
    },

    confirm(options: ConfirmOptions): Promise<boolean> {
      return new Promise<boolean>((resolve) => {
        const title = options.title ?? null;
        const message = options.message ?? null;
        const okText = options.okButtonText ?? DialogStrings.OK;
        const cancelText = options.cancelButtonText ?? DialogStrings.CANCEL;
        const neutralText = options.neutralButtonText ?? null;
        const fn =
          native.showConfirm ??
          native.showConfirmMessageOkButtonTextCancelButtonTextNeutralButtonTextCompletion;
        if (typeof fn === 'function') {
          fn.call(native, title, message, okText, cancelText, neutralText, (confirmed) => {
            resolve(Boolean(confirmed));
          });
        } else {
          resolve(false);
        }
      });
    },

    prompt(options: PromptOptions): Promise<PromptResult> {
      return new Promise<PromptResult>((resolve) => {
        const title = options.title ?? null;
        const message = options.message ?? null;
        const defaultText = options.defaultText ?? '';
        const okText = options.okButtonText ?? DialogStrings.OK;
        const cancelText = options.cancelButtonText ?? DialogStrings.CANCEL;
        const input = options.inputType ?? null;
        const cap = options.capitalizationType ?? null;
        const fn =
          native.showPrompt ??
          native.showPromptMessageDefaultTextOkButtonTextCancelButtonTextInputTypeCapitalizationTypeCompletion;
        if (typeof fn === 'function') {
          fn.call(native, title, message, defaultText, okText, cancelText, input, cap, (ok, text) => {
            resolve({ result: Boolean(ok), text: String(text ?? '') });
          });
        } else {
          resolve({ result: false, text: defaultText });
        }
      });
    },

    login(options: LoginOptions): Promise<LoginResult> {
      return new Promise<LoginResult>((resolve) => {
        const title = options.title ?? DialogStrings.LOGIN;
        const message = options.message ?? null;
        const userNameHint = options.userNameHint ?? null;
        const passwordHint = options.passwordHint ?? null;
        const userName = options.userName ?? options.username ?? '';
        const password = options.password ?? '';
        const okText = options.okButtonText ?? DialogStrings.OK;
        const cancelText = options.cancelButtonText ?? DialogStrings.CANCEL;
        const fn =
          native.showLogin ??
          native.showLoginMessageUserNameHintPasswordHintUserNamePasswordOkButtonTextCancelButtonTextCompletion;
        if (typeof fn === 'function') {
          fn.call(
            native,
            title,
            message,
            userNameHint,
            passwordHint,
            userName,
            password,
            okText,
            cancelText,
            (ok, nextUser, nextPass) => {
              resolve({
                result: Boolean(ok),
                userName: String(nextUser ?? ''),
                password: String(nextPass ?? ''),
              });
            },
          );
        } else {
          resolve({ result: false, userName, password });
        }
      });
    },

    action(options: ActionOptions): Promise<string> {
      return new Promise<string>((resolve) => {
        const title = options.title ?? null;
        const message = options.message ?? null;
        const cancelText = options.cancelButtonText ?? DialogStrings.CANCEL;
        const actions = options.actions ? Array.from(options.actions, (a) => String(a)) : [];
        const destructive = options.destructiveActionsIndexes
          ? Array.from(options.destructiveActionsIndexes, (i) => Number(i))
          : null;
        const fn =
          native.showAction ??
          native.showActionMessageCancelButtonTextActionsDestructiveIndexesCompletion;
        if (typeof fn === 'function') {
          fn.call(native, title, message, cancelText, actions, destructive, (selected) => {
            resolve(String(selected ?? cancelText));
          });
        } else {
          resolve(cancelText);
        }
      });
    },
  };
}
