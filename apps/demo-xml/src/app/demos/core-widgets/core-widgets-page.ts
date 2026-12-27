import {
  ActivityIndicatorController,
  BottomSheetController,
  ProgressController,
  TextViewController,
  WebViewController,
} from '@ns-experiment/core';
import {
  StyleProp,
  StyleUnit,
  appendChild,
  destroyNode,
  setStyleF32,
} from '@ns-experiment/kernel';
import { fromObject, type NsXmlHostContext, type XmlNavigatedData } from '@ns-experiment/xml';
import {
  goBackFromEvent,
  registerPageCleanup,
  runPageCleanup,
} from '../../shared/page-helpers.js';

const PROGRESS_PRESETS = [0, 35, 70, 100] as const;

const INLINE_HTML = `<!doctype html>
<html>
<head><meta name="viewport" content="width=device-width,initial-scale=1"/></head>
<body style="margin:0;padding:16px;background:#0B1220;color:#F8FAFC;font-family:sans-serif;">
  <h3 style="margin:0 0 6px;color:#38BDF8;">Native Android WebView (ns/WebView)</h3>
  <p style="margin:0;font-size:13px;color:#CBD5E1;line-height:1.45;">
    Rendered via universal <code>NsWidgetPlugin</code> SPI inside MasonKit &amp; Standard backends.
  </p>
</body>
</html>`;

function formatTextSummary(text: string): string {
  const lines = text.length === 0 ? 0 : text.split('\n').length;
  return `${text.length} chars  •  ${lines} ${lines === 1 ? 'line' : 'lines'}`;
}

export const onBack = goBackFromEvent;

export function onNavigatingTo(args: XmlNavigatedData): void {
  const { page } = args;
  const host = page.host?.kernel ? (page.host as NsXmlHostContext) : null;

  let spinnerBusy = true;
  let progressVal = 70;
  let textViewCtrl: TextViewController | null = null;
  let spinnerCtrl: ActivityIndicatorController | null = null;
  let progressCtrl: ProgressController | null = null;
  let sheetCtrl: BottomSheetController | null = null;
  let webCtrl: WebViewController | null = null;

  const initialNotes = 'Line 1: Native Android multiline EditText\nLine 2: Loop-guarded textChange events';

  const vm = fromObject({
    spinnerBusy,
    progressVal,
    progressPresets: PROGRESS_PRESETS,
    textViewSummary: formatTextSummary(initialNotes),
    sheetStatus: 'Sheet closed • Tap Open Bottom Sheet',
    webStatus: 'Loaded inline HTML specimen',
    fillSampleNotes(): void {
      const sample = 'Release 9.2 Checklist:\n• AndroidX Fragments\n• Universal Core Widgets';
      textViewCtrl?.setText(sample);
      vm.set('textViewSummary', formatTextSummary(sample));
      host?.flush();
    },
    clearNotes(): void {
      textViewCtrl?.setText('');
      vm.set('textViewSummary', formatTextSummary(''));
      host?.flush();
    },
    toggleBusy(): void {
      spinnerBusy = !spinnerBusy;
      vm.set('spinnerBusy', spinnerBusy);
      spinnerCtrl?.setBusy(spinnerBusy);
      host?.flush();
    },
    setProgress(next: number): void {
      progressVal = next;
      vm.set('progressVal', next);
      progressCtrl?.setValue(next);
      host?.flush();
    },
    openBottomSheet(): void {
      sheetCtrl?.show({
        title: 'Quick Native Actions',
        subtitle: 'Modal Dialog sheet via ns/BottomSheet',
        actions: [
          { id: 'share', title: 'Share Snapshot', subtitle: 'Export layout & opcode telemetry' },
          { id: 'refresh', title: 'Refresh WebView', subtitle: 'Reload embedded WebView content' },
          { id: 'reset', title: 'Reset Progress', destructive: true },
        ],
        cancelText: 'Cancel',
        backgroundColor: '#1E293B',
        textColor: '#F8FAFC',
      });
      vm.set('sheetStatus', 'Bottom Sheet OPEN (awaiting action or dismiss)');
      host?.flush();
    },
    closeBottomSheet(): void {
      sheetCtrl?.hide();
      vm.set('sheetStatus', 'Bottom Sheet dismissed programmatically');
      host?.flush();
    },
    loadInlineHtml(): void {
      webCtrl?.setHtml(INLINE_HTML);
      vm.set('webStatus', 'Loaded inline HTML specimen');
      host?.flush();
    },
    loadDocsUrl(): void {
      webCtrl?.setSrc('https://nativescript.org');
      vm.set('webStatus', 'Loading https://nativescript.org ...');
      host?.flush();
    },
    reloadWeb(): void {
      webCtrl?.reload();
      vm.set('webStatus', 'Reload requested on ns/WebView');
      host?.flush();
    },
  });

  page.bindingContext = vm;

  if (host) {
    const regListener = (nodeId: number, listener: (eventName: string, rawValue: string) => void) =>
      host.registerNodeValueListener(nodeId, listener);

    const tvSlot = page.getViewById('textview-slot');
    if (tvSlot) {
      textViewCtrl = new TextViewController(host.kernel, {
        text: initialNotes,
        hint: 'Write multiline notes...',
        textColor: '#F8FAFC',
        hintColor: '#64748B',
        fontSize: 13,
        minLines: 3,
        maxLines: 5,
        backgroundColor: '#0B1220',
        cornerRadius: 10,
        registerNodeValueListener: regListener,
        onTextChange: (nextText) => {
          vm.set('textViewSummary', formatTextSummary(nextText));
        },
      });
      setStyleF32(host.kernel, textViewCtrl.nodeId, StyleProp.WIDTH, 100, StyleUnit.PERCENT);
      setStyleF32(host.kernel, textViewCtrl.nodeId, StyleProp.HEIGHT, 90, StyleUnit.POINTS);
      appendChild(host.kernel, tvSlot.id, textViewCtrl.nodeId);
    }

    const spinnerSlot = page.getViewById('spinner-slot');
    if (spinnerSlot) {
      spinnerCtrl = new ActivityIndicatorController(host.kernel, {
        busy: spinnerBusy,
        color: '#38BDF8',
      });
      setStyleF32(host.kernel, spinnerCtrl.nodeId, StyleProp.WIDTH, 34, StyleUnit.POINTS);
      setStyleF32(host.kernel, spinnerCtrl.nodeId, StyleProp.HEIGHT, 34, StyleUnit.POINTS);
      appendChild(host.kernel, spinnerSlot.id, spinnerCtrl.nodeId);
    }

    const progressSlot = page.getViewById('progress-slot');
    if (progressSlot) {
      progressCtrl = new ProgressController(host.kernel, {
        value: progressVal,
        maxValue: 100,
        color: '#00B894',
        backgroundColor: '#1E293B',
      });
      setStyleF32(host.kernel, progressCtrl.nodeId, StyleProp.WIDTH, 100, StyleUnit.PERCENT);
      setStyleF32(host.kernel, progressCtrl.nodeId, StyleProp.HEIGHT, 12, StyleUnit.POINTS);
      appendChild(host.kernel, progressSlot.id, progressCtrl.nodeId);
    }

    // BottomSheet is a modal Dialog overlay (no inline layout box required)
    sheetCtrl = new BottomSheetController(host.kernel, {
      open: false,
      title: 'Quick Native Actions',
      backgroundColor: '#1E293B',
      textColor: '#F8FAFC',
      registerNodeValueListener: regListener,
      onActionTap: (actionId) => {
        vm.set('sheetStatus', `actionTap: "${actionId}"`);
        if (actionId === 'reset') {
          progressVal = 0;
          vm.set('progressVal', 0);
          progressCtrl?.setValue(0);
        } else if (actionId === 'refresh') {
          webCtrl?.reload();
        }
      },
      onDismiss: (reason) => {
        vm.set('sheetStatus', `Sheet dismissed (${reason})`);
      },
    });

    const webSlot = page.getViewById('webview-slot');
    if (webSlot) {
      webCtrl = new WebViewController(host.kernel, {
        html: INLINE_HTML,
        javascriptEnabled: true,
        registerNodeValueListener: regListener,
        onLoadStarted: (url) => {
          vm.set('webStatus', `Loading ${url || 'inline HTML'}...`);
        },
        onLoadFinished: (url) => {
          vm.set('webStatus', `Finished: ${url || 'inline HTML'}`);
        },
        onLoadError: (err) => {
          vm.set('webStatus', `Error (${err.code}): ${err.message}`);
        },
      });
      setStyleF32(host.kernel, webCtrl.nodeId, StyleProp.WIDTH, 100, StyleUnit.PERCENT);
      setStyleF32(host.kernel, webCtrl.nodeId, StyleProp.HEIGHT, 166, StyleUnit.POINTS);
      appendChild(host.kernel, webSlot.id, webCtrl.nodeId);
    }

    host.flush();

    registerPageCleanup(page, () => {
      if (textViewCtrl) {
        textViewCtrl.dispose();
        destroyNode(host.kernel, textViewCtrl.nodeId);
        textViewCtrl = null;
      }
      if (spinnerCtrl) {
        spinnerCtrl.dispose();
        destroyNode(host.kernel, spinnerCtrl.nodeId);
        spinnerCtrl = null;
      }
      if (progressCtrl) {
        progressCtrl.dispose();
        destroyNode(host.kernel, progressCtrl.nodeId);
        progressCtrl = null;
      }
      if (sheetCtrl) {
        sheetCtrl.dispose();
        destroyNode(host.kernel, sheetCtrl.nodeId);
        sheetCtrl = null;
      }
      if (webCtrl) {
        webCtrl.dispose();
        destroyNode(host.kernel, webCtrl.nodeId);
        webCtrl = null;
      }
    });
  }
}

export function onUnloaded(args: XmlNavigatedData): void {
  runPageCleanup(args.page);
}
