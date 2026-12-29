import { afterEach, describe, expect, it } from 'vitest';
import {
  Application,
  Dialogs,
  action,
  alert,
  confirm,
  prompt,
  setDialogAdapter,
  type DialogAdapter,
} from '../src/index.js';

describe('@ns-experiment/core Dialogs', () => {
  afterEach(() => {
    setDialogAdapter(null);
    delete (globalThis as Record<string, unknown>)['org'];
    delete (globalThis as unknown as Record<symbol, unknown>)[
      Symbol.for('@ns-experiment/desktop-host-bridge')
    ];
    Application.reset();
  });

  it('delegates alert, confirm, prompt, and action to a custom DialogAdapter', async () => {
    const calls: string[] = [];
    const adapter: DialogAdapter = {
      async alert(opts) {
        calls.push(`alert:${opts.title ?? ''}:${opts.message ?? ''}`);
      },
      async confirm(opts) {
        calls.push(`confirm:${opts.message ?? ''}`);
        return true;
      },
      async prompt(opts) {
        calls.push(`prompt:${opts.message ?? ''}:${opts.defaultText ?? ''}`);
        return { result: true, text: 'NativeScript' };
      },
      async action(opts) {
        calls.push(`action:${opts.message ?? ''}:${(opts.actions ?? []).join(',')}`);
        return opts.actions?.[1] ?? opts.cancelButtonText ?? 'Cancel';
      },
    };
    setDialogAdapter(adapter);

    await alert({ title: 'Notice', message: 'Hello' });
    expect(await confirm('Continue?')).toBe(true);
    expect(await prompt('Enter name', 'Dylan')).toEqual({ result: true, text: 'NativeScript' });
    expect(await action('Pick theme', 'Cancel', ['Dark', 'Emerald', 'Blue'])).toBe('Emerald');
    expect(calls).toEqual([
      'alert:Notice:Hello',
      'confirm:Continue?',
      'prompt:Enter name:Dylan',
      'action:Pick theme:Dark,Emerald,Blue',
    ]);
  });

  it('bridges alert, confirm, prompt, and action through NsAndroidRuntime when present', async () => {
    const invoked: string[] = [];
    class MockDialogCallback {
      constructor(private readonly impl: { onResult(payload: string): void }) {}
      deliver(payload: string): void {
        this.impl.onResult(payload);
      }
    }

    const runtime = {
      showAlertDialog(title: string, msg: string, okText: string, cb: MockDialogCallback) {
        invoked.push(`alert:${title}|${msg}|${okText}`);
        cb.deliver('ok');
      },
      showConfirmDialog(
        title: string,
        msg: string,
        okText: string,
        cancelText: string,
        cb: MockDialogCallback,
      ) {
        invoked.push(`confirm:${title}|${msg}|${okText}|${cancelText}`);
        cb.deliver('true');
      },
      showPromptDialog(
        title: string,
        msg: string,
        defaultText: string,
        okText: string,
        cancelText: string,
        cb: MockDialogCallback,
      ) {
        invoked.push(`prompt:${title}|${msg}|${defaultText}|${okText}|${cancelText}`);
        cb.deliver('1:Updated Value');
      },
      showActionDialog(
        title: string,
        msg: string,
        cancelText: string,
        actionsEncoded: string,
        cb: MockDialogCallback,
      ) {
        const actions = actionsEncoded ? actionsEncoded.split('\u001f') : [];
        invoked.push(`action:${title}|${msg}|${cancelText}|${actions.join('/')}`);
        cb.deliver(actions[0] ?? cancelText);
      },
    };

    (globalThis as Record<string, unknown>)['org'] = {
      nativescript: {
        experiment: {
          NsAndroidRuntime: { getInstanceOrNull: () => runtime },
          NsDialogCallback: MockDialogCallback,
        },
      },
    };

    await Dialogs.alert({ title: 'T', message: 'M', okButtonText: 'Got it' });
    expect(await Dialogs.confirm({ title: 'C', message: 'Sure?' })).toBe(true);
    expect(await Dialogs.prompt({ title: 'P', message: 'Name?', defaultText: 'A' })).toEqual({
      result: true,
      text: 'Updated Value',
    });
    expect(
      await Dialogs.action({
        title: 'Choose',
        message: 'Mode',
        cancelButtonText: 'Dismiss',
        actions: ['Alpha', 'Beta'],
      }),
    ).toBe('Alpha');

    expect(invoked).toEqual([
      'alert:T|M|Got it',
      'confirm:C|Sure?|OK|Cancel',
      'prompt:P|Name?|A|OK|Cancel',
      'action:Choose|Mode|Dismiss|Alpha/Beta',
    ]);
  });

  it('bridges alert, confirm, Application.run, and systemAppearance through desktop host bridge', async () => {
    const dialogCalls: Array<{ kind?: string; title?: string; message?: string }> = [];
    let appearance: 'light' | 'dark' = 'dark';
    let mountedRoot: unknown = null;

    const sym = Symbol.for('@ns-experiment/desktop-host-bridge');
    (globalThis as unknown as Record<symbol, unknown>)[sym] = {
      platform: 'windows',
      runtime: { platform: 'windows' },
      getSystemAppearance: () => appearance,
      getOrientation: () => 'landscape',
      showDialog(opts: { kind?: string; title?: string; message?: string }) {
        dialogCalls.push(opts);
        return {
          confirmed: opts.kind === 'confirm',
          nativeShown: false,
          backend: 'win32-messagebox',
        };
      },
      mountRootView(root: unknown) {
        mountedRoot = root;
      },
    };

    expect(Application.windows).toBeDefined();
    expect(Application.systemAppearance()).toBe('dark');
    appearance = 'light';
    expect(Application.systemAppearance()).toBe('light');

    const rootObj = { id: 'desktop-root' };
    Application.run({ create: () => rootObj });
    expect(Application.getRootView()).toBe(rootObj);
    expect(mountedRoot).toBe(rootObj);

    await alert({ title: 'Desktop Alert', message: 'Hello Win32' });
    const ok = await confirm({ title: 'Desktop Confirm', message: 'Proceed?' });
    expect(ok).toBe(true);
    expect(dialogCalls).toEqual([
      { kind: 'alert', title: 'Desktop Alert', message: 'Hello Win32', okButtonText: 'OK' },
      {
        kind: 'confirm',
        title: 'Desktop Confirm',
        message: 'Proceed?',
        okButtonText: 'OK',
        cancelButtonText: 'Cancel',
      },
    ]);
  });
});
