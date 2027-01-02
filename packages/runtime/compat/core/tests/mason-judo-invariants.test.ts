import { afterEach, describe, expect, it } from 'vitest';
import {
  MasonBatchFrameQueue,
  MasonBatchNodeKind,
  MasonBatchOpcode,
  MasonImage,
  MasonInput,
  MasonText,
  MasonTextArea,
  MasonView,
  buildMasonCssBlock,
  captureMasonRootPng,
  decodeMasonBatch,
  dumpMasonTreeJson,
  flushMasonBatchQueue,
  getMasonHostAdapter,
  isPlainObject,
  parseJsonRecord,
  parseJsonSafe,
  registerMasonTransport,
  resetMasonAdapters,
  resolveMasonTransport,
  sanitizeCssDeclValue,
  setMasonHostAdapter,
  simulateMasonEvent,
  syncMasonViewCssNow,
  type MasonBatchAndroidBridge,
  type MasonBatchIOSBridge,
  type MasonBatchLinuxBridge,
  type MasonHostAdapter,
  type MasonWinUIBridge,
  type RawAndroidBatchBridge,
} from '../src/mason.js';
import {
  BACKEND_MASON,
  MasonImageProp,
  MasonInputProp,
  MasonSabOpcode,
  StandardSabSession,
  installStandardSabSession,
} from '../src/sab-android.js';
import { installNativeViewBridge } from '../src/view.js';

function cleanupGlobals(): void {
  const g = globalThis as Record<string, unknown>;
  delete g['NativeScript'];
  delete g['__nsMasonLinuxBatch'];
  delete g['MasonLinuxBatchBridge'];
  delete g['__nsMasonAndroidBatch'];
  delete g['__nsAndroidContext'];
  delete g['org'];
  delete g['__nsMasonIOSBatch'];
  delete g['NsMasonBatchIOS'];
  delete g['MasonBatchExecutor'];
  setMasonHostAdapter(null);
  installStandardSabSession(null);
  installNativeViewBridge(null);
}

describe('Mason Wave 2 Code-Judo Correctness, Security, LSP & ISP Invariants', () => {
  afterEach(() => {
    cleanupGlobals();
  });

  describe('MasonBatchFrameQueue double-buffered re-entrant flush safety', () => {
    it('does not overwrite in-flight batch views when execFn mutates or flushes re-entrantly', () => {
      const seenBatches: Array<Array<{ opcode: number; nodeId: number; text?: string }>> = [];
      let outerBytesDuringCallback: Uint8Array | null = null;
      let outerBytesSnapshotBeforeCallback: Uint8Array | null = null;
      let nestedTriggered = false;

      const queue = new MasonBatchFrameQueue((commands, strings) => {
        if (!nestedTriggered) {
          nestedTriggered = true;
          outerBytesSnapshotBeforeCallback = commands.slice();
          // Trigger BOTH a re-entrant mutation AND a nested re-entrant flush while outer execFn is still reading `commands`!
          queue.encoder.createNode(2, MasonBatchNodeKind.Text);
          queue.encoder.setText(2, 'Nested Re-Entrant');
          queue.flush();
          // Outer `commands` buffer MUST remain byte-for-byte identical after inner flush!
          outerBytesDuringCallback = commands.slice();
        }
        const decoded = decodeMasonBatch(commands, strings);
        seenBatches.push(
          decoded.commands.map((c) => ({
            opcode: c.opcode,
            nodeId: c.nodeId,
            ...(c.opcode === MasonBatchOpcode.OP_SET_TEXT ? { text: c.value } : {}),
          })),
        );
        return decoded.commands.length;
      });

      queue.encoder.createNode(1, MasonBatchNodeKind.Text);
      queue.encoder.setText(1, 'Outer Batch');
      queue.flush();

      expect(outerBytesDuringCallback).toEqual(outerBytesSnapshotBeforeCallback);
      expect(seenBatches).toHaveLength(2);
      // Inner flush finished first, outer finished second — neither corrupted the other!
      expect(seenBatches[0]).toEqual([
        { opcode: MasonBatchOpcode.OP_CREATE_NODE, nodeId: 2 },
        { opcode: MasonBatchOpcode.OP_SET_TEXT, nodeId: 2, text: 'Nested Re-Entrant' },
      ]);
      expect(seenBatches[1]).toEqual([
        { opcode: MasonBatchOpcode.OP_CREATE_NODE, nodeId: 1 },
        { opcode: MasonBatchOpcode.OP_SET_TEXT, nodeId: 1, text: 'Outer Batch' },
      ]);
      expect(queue.totalFlushes).toBe(2);
      expect(queue.totalCommands).toBe(4);
    });

    it('surfaces execFn exceptions cleanly and leaves encoders reset for subsequent batches', () => {
      let shouldThrow = true;
      const seenTexts: string[] = [];

      const queue = new MasonBatchFrameQueue((commands, strings) => {
        if (shouldThrow) {
          shouldThrow = false;
          throw new Error('Simulated native batch failure');
        }
        const decoded = decodeMasonBatch(commands, strings);
        for (const cmd of decoded.commands) {
          if (cmd.opcode === MasonBatchOpcode.OP_SET_TEXT) seenTexts.push(cmd.value);
        }
        return decoded.commands.length;
      });

      queue.encoder.setText(1, 'Failing Batch');
      expect(() => queue.flush()).toThrow('Simulated native batch failure');
      expect(queue.totalFlushes).toBe(0);
      expect(queue.encoder.commandCount).toBe(0);

      // Next batch must still encode and flush cleanly with zero residue
      queue.encoder.setText(2, 'Recovered Batch');
      expect(queue.flush()).toBe(1);
      expect(seenTexts).toEqual(['Recovered Batch']);
      expect(queue.totalFlushes).toBe(1);
    });
  });

  describe('LSP compliance: explicit null headless mode & setPointerCapture returns false on unsupported adapters', () => {
    it('returns null from getMasonHostAdapter() in headless mode and returns false for pointer capture', () => {
      const unmounted = new MasonView();
      expect(unmounted.setPointerCapture(1)).toBe(false);
      expect(unmounted.hasPointerCapture(1)).toBe(false);

      unmounted._setupUI(null);
      expect(getMasonHostAdapter()).toBeNull();
      expect(unmounted.setPointerCapture(2)).toBe(false);
      expect(unmounted.hasPointerCapture(2)).toBe(false);
      // resetMasonAdapters() is safe when no platform batch adapters have been lazily instantiated
      expect(() => resetMasonAdapters()).not.toThrow();
    });

    it('returns false on ios-batch when native view lacks setPointerCapture', () => {
      const mockIOS: MasonBatchIOSBridge = {
        exec: (cmds, strs = new Uint8Array(0)) => decodeMasonBatch(cmds, strs).commands.length,
        getView: () => ({ uiviewOnly: true }),
      };
      (globalThis as Record<string, unknown>)['NsMasonBatchIOS'] = mockIOS;
      expect(getMasonHostAdapter()?.kind).toBe('ios-batch');

      const v = new MasonView();
      v._setupUI(null);
      expect(v.setPointerCapture(3)).toBe(false);
      expect(v.hasPointerCapture(3)).toBe(false);
      v._tearDownUI(true);
    });

    it('returns false on android-batch when native view lacks setPointerCapture or bridge is unavailable', () => {
      const mockAndroid: MasonBatchAndroidBridge = {
        exec: (cmds, strs) => decodeMasonBatch(cmds, strs).commands.length,
        getView: () => ({ plainViewWithoutCapture: true }),
      };
      (globalThis as Record<string, unknown>)['__nsMasonAndroidBatch'] = mockAndroid;
      expect(getMasonHostAdapter()?.kind).toBe('android-batch');

      const v = new MasonView();
      v._setupUI(null);
      expect(v.setPointerCapture(4)).toBe(false);
      expect(v.hasPointerCapture(4)).toBe(false);
      v._tearDownUI(true);
    });

    it('returns false on linux-gtk4, desktop-kernel, and android-sab', () => {
      // Linux GTK4
      const mockLinux: MasonBatchLinuxBridge = {
        exec: (cmds, strs = new Uint8Array(0)) => decodeMasonBatch(cmds, strs).commands.length,
      };
      (globalThis as Record<string, unknown>)['__nsMasonLinuxBatch'] = mockLinux;
      const linuxView = new MasonView();
      linuxView._setupUI(null);
      expect(linuxView.setPointerCapture(5)).toBe(false);
      expect(linuxView.hasPointerCapture(5)).toBe(false);
      linuxView._tearDownUI(true);
      cleanupGlobals();

      // Desktop kernel
      const kernelHost = {
        createNode: () => 1,
        destroyNode() {},
        appendChild() {},
        insertBefore() {},
        removeChild() {},
        setRoot() {},
        markDirty() {},
        setStyleF32() {},
        setStyleI32() {},
        setStyleEdgesF32() {},
        resetStyle() {},
        computeLayout() {},
        setHostBgColor() {},
        setHostOpacity() {},
        setHostVisibility() {},
        setHostClip() {},
        setWidgetProp() {},
        setWidgetStringProp() {},
      };
      const desktopView = new MasonView();
      desktopView._setupUI(kernelHost);
      expect(desktopView.setPointerCapture(6)).toBe(false);
      expect(desktopView.hasPointerCapture(6)).toBe(false);
      desktopView._tearDownUI(true);

      // Android SAB proxy
      const session = new StandardSabSession({
        ring: {
          push: () => true,
          pushString: () => true,
          getCount: () => 0,
          reset() {},
        } as unknown as ConstructorParameters<typeof StandardSabSession>[0]['ring'],
        transport: {
          flush: () => 0,
          getRect: (id: number) => ({ x: 10, y: 20, width: 150, height: 40 + id }),
        },
        provider: { hasBackend: (id: number) => id === BACKEND_MASON },
      });
      installStandardSabSession(session);
      const sabAdapter = getMasonHostAdapter();
      expect(sabAdapter).not.toBeNull();
      expect(sabAdapter!.kind).toBe('android-sab');
      expect(sabAdapter!.pointerCapture).toBeUndefined();
      // Verify ANDROID_SAB_PROXY_ADAPTER.measurement.getBoundingRect is wired to StandardSabSession.getRect
      const sabView = new MasonView();
      sabView._sabSession = session;
      sabView._sabNodeId = 7;
      const rect = sabAdapter!.measurement?.getBoundingRect(sabView, 7);
      expect(rect?.toJSON()).toEqual({
        x: 10,
        y: 20,
        width: 150,
        height: 47,
        left: 10,
        top: 20,
        right: 160,
        bottom: 67,
      });
    });
  });

  describe('CSS declaration injection sanitization (Finding #12)', () => {
    it('strips/truncates unescaped ;, {, }, CR, LF, NUL outside quotes/parens while preserving data URLs and quoted fonts', () => {
      // Blocks injection outside quotes/parens
      expect(sanitizeCssDeclValue('Inter; background: url(evil)')).toBe('Inter');
      expect(sanitizeCssDeclValue('red } .injected { display: none')).toBe('red');
      expect(sanitizeCssDeclValue('10px\r\n; position: fixed')).toBe('10px');
      expect(sanitizeCssDeclValue('solid\0; color: red')).toBe('solid');
      expect(sanitizeCssDeclValue('calc(100% - 10px); z-index: 9999')).toBe('calc(100% - 10px)');

      // Rejects unbalanced quotes or parentheses that could break out of a declaration
      expect(sanitizeCssDeclValue('"unclosed; color: red')).toBe('');
      expect(sanitizeCssDeclValue('url(data:image/png;base64,abc; color: red')).toBe('');
      expect(sanitizeCssDeclValue('calc(10px))')).toBe('');

      // Preserves legitimate data: URLs, math functions, and quoted font names containing ;
      expect(sanitizeCssDeclValue('url(data:image/png;base64,iVBORw0KGgo=)')).toBe(
        'url(data:image/png;base64,iVBORw0KGgo=)',
      );
      expect(sanitizeCssDeclValue('url("data:image/svg+xml;utf8,<svg/>"); color: red')).toBe(
        'url("data:image/svg+xml;utf8,<svg/>")',
      );
      expect(sanitizeCssDeclValue('"Font;Name", \'Other;Font\', sans-serif')).toBe(
        '"Font;Name", \'Other;Font\', sans-serif',
      );
      expect(sanitizeCssDeclValue('clamp(12px, 5vw, 48px)')).toBe('clamp(12px, 5vw, 48px)');

      // MEDIUM-4: tracks backslash escapes outside quotes and strips odd trailing backslash runs
      // so `"Arial\\"` can never escape the `;` declaration terminator
      expect(sanitizeCssDeclValue('Arial\\')).toBe('Arial');
      expect(sanitizeCssDeclValue('Arial\\   ')).toBe('Arial');
      expect(sanitizeCssDeclValue('Arial\\ \\ ')).toBe('Arial');
      expect(sanitizeCssDeclValue('Arial\\\\')).toBe('Arial\\\\');
      expect(sanitizeCssDeclValue('Arial\\\\\\')).toBe('Arial\\\\');
      expect(sanitizeCssDeclValue('Arial\\; color: red')).toBe('Arial');
      expect(sanitizeCssDeclValue('\\')).toBe('');
      expect(sanitizeCssDeclValue('foo\\"bar')).toBe('foo\\"bar');
    });

    it('preserves multi-font quoted stacks without corrupting outer quotes (MEDIUM-9)', () => {
      const emittedFonts: string[] = [];
      const customAdapter: MasonHostAdapter = {
        kind: 'custom',
        isAvailable: () => true,
        createNode: () => 1,
        getNativeView: () => undefined,
        applyCssBlock() {},
        setOpacity() {},
        setClip() {},
        setText() {},
        setFontFamily(_v, _id, family) {
          emittedFonts.push(family);
        },
        setImageSrc() {},
        setInputProps() {},
        setInputText() {},
        setInputHint() {},
      };
      setMasonHostAdapter(customAdapter);

      const multiFont = new MasonText();
      multiFont.style.fontFamily = "'Roboto', 'Arial'";
      multiFont._setupUI(null);
      syncMasonViewCssNow(multiFont);
      expect(emittedFonts).toEqual(["'Roboto', 'Arial'"]);

      const singleQuoted = new MasonText();
      singleQuoted.style.fontFamily = '"Line Awesome Free"';
      singleQuoted._setupUI(null);
      syncMasonViewCssNow(singleQuoted);
      expect(emittedFonts).toEqual(["'Roboto', 'Arial'", 'Line Awesome Free']);

      multiFont._tearDownUI(true);
      singleQuoted._tearDownUI(true);
    });

    it('sanitizes interpolated values in buildMasonCssBlock and batch setFontFamily', () => {
      const txt = new MasonText();
      txt.style.fontFamily = 'Inter; background-color: #ff0000';
      const box = new MasonView();
      box.style.backgroundImage = 'url(data:image/png;base64,AAAA==); position: fixed';

      const txtCss = buildMasonCssBlock(txt, 'text');
      expect(txtCss).toContain('font-family:Inter');
      expect(txtCss).not.toContain('background-color:#ff0000');

      const boxCss = buildMasonCssBlock(box, 'view');
      expect(boxCss).toContain('background-image:url(data:image/png;base64,AAAA==)');
      expect(boxCss).not.toContain('position:fixed');
    });
  });

  describe('Debug read-barriers honor customHostAdapter (DIP)', () => {
    it('routes captureMasonRootPng, dumpMasonTreeJson, and simulateMasonEvent through customHostAdapter.debug', () => {
      // Install a WinUI bridge in globals too, to prove customHostAdapter takes priority and is NOT bypassed!
      let winuiCalled = false;
      const winuiBridge: MasonWinUIBridge = {
        ExecBatch: () => 0,
        CaptureRootPng: () => {
          winuiCalled = true;
          return 'wrong-winui.png';
        },
        DumpTreeJson: () => {
          winuiCalled = true;
          return '["wrong"]';
        },
        SimulateEvent: () => {
          winuiCalled = true;
          return false;
        },
      };
      (globalThis as Record<string, unknown>)['NativeScript'] = {
        Experiment: { Mason: { NsMasonBatchWinUIBackend: winuiBridge } },
      };

      const log: string[] = [];
      const customAdapter: MasonHostAdapter = {
        kind: 'custom',
        isAvailable: () => true,
        createNode: () => 1,
        getNativeView: () => undefined,
        applyCssBlock() {},
        setOpacity() {},
        setClip() {},
        setText() {},
        setFontFamily() {},
        setImageSrc() {},
        setInputProps() {},
        setInputText() {},
        setInputHint() {},
        batch: {
          flushBatch: () => {
            log.push('flushBatch');
            return 1;
          },
        },
        debug: {
          captureRootPng: (p) => {
            log.push(`capture:${p}`);
            return `custom:${p}`;
          },
          dumpTreeJson: () => {
            log.push('dump');
            return '[{"custom":true}]';
          },
          simulateEvent: (id, ev, json) => {
            log.push(`sim:${id}:${ev}:${json}`);
            return true;
          },
        },
      };
      setMasonHostAdapter(customAdapter);

      expect(captureMasonRootPng('shot.png')).toBe('custom:shot.png');
      expect(dumpMasonTreeJson()).toBe('[{"custom":true}]');
      expect(simulateMasonEvent(42, 'tap', '{"x":1}')).toBe(true);
      expect(winuiCalled).toBe(false);
      // Every read barrier flushes pending batches before invoking the debug hook
      expect(log[0]).toBe('flushBatch');
      expect(log.filter((entry) => entry !== 'flushBatch')).toEqual([
        'capture:shot.png',
        'dump',
        'sim:42:tap:{"x":1}',
      ]);
    });
  });

  describe('Desktop-kernel & Android execBytes protocol correctness', () => {
    it('sends integer SCALE_TYPE enum and forwards editable/secure/multiline/rows in desktop-kernel', () => {
      const numericProps: Array<{ id: number; op: number; prop: number; val: number }> = [];
      const stringProps: Array<{ id: number; op: number; prop: number; val: string }> = [];
      let nextId = 1;

      const kernelHost = {
        createNode: () => nextId++,
        destroyNode() {},
        appendChild() {},
        insertBefore() {},
        removeChild() {},
        setRoot() {},
        markDirty() {},
        setStyleF32() {},
        setStyleI32() {},
        setStyleEdgesF32() {},
        resetStyle() {},
        computeLayout() {},
        setHostBgColor() {},
        setHostOpacity() {},
        setHostVisibility() {},
        setHostClip() {},
        setWidgetProp(id: number, op: number, prop: number, val: number) {
          numericProps.push({ id, op, prop, val });
        },
        setWidgetStringProp(id: number, op: number, prop: number, val: string) {
          stringProps.push({ id, op, prop, val });
        },
      };

      const root = new MasonView();
      const img = new MasonImage();
      img.stretch = 'aspectFill';
      const input = new MasonInput();
      input.text = 'secret';
      input.hint = 'Password';
      input.type = 'password';
      input.editable = false;
      const area = new MasonTextArea();
      area.rows = 5;

      root.addChild(img);
      root.addChild(input);
      root.addChild(area);
      root._setupUI(kernelHost);

      // SCALE_TYPE must be numeric enum (aspectFill/cover === 2), NOT a string!
      expect(
        numericProps.some(
          (p) => p.op === MasonSabOpcode.IMAGE && p.prop === MasonImageProp.SCALE_TYPE && p.val === 2,
        ),
      ).toBe(true);
      expect(
        stringProps.some((p) => p.op === MasonSabOpcode.IMAGE && p.prop === MasonImageProp.SCALE_TYPE),
      ).toBe(false);

      // Input forwards editable=0, secure=1, multiline=0, rows=1
      expect(
        numericProps.some(
          (p) => p.op === MasonSabOpcode.INPUT && p.prop === MasonInputProp.EDITABLE && p.val === 0,
        ),
      ).toBe(true);
      expect(
        numericProps.some(
          (p) => p.op === MasonSabOpcode.INPUT && p.prop === MasonInputProp.SECURE && p.val === 1,
        ),
      ).toBe(true);
      // TextArea forwards canonical MasonInputProp.MULTILINE (11) and MasonInputProp.ROWS (12)
      expect(MasonInputProp.MULTILINE).toBe(11);
      expect(MasonInputProp.ROWS).toBe(12);
      expect(
        numericProps.some(
          (p) => p.op === MasonSabOpcode.INPUT && p.prop === MasonInputProp.MULTILINE && p.val === 1,
        ),
      ).toBe(true);
      expect(
        numericProps.some(
          (p) => p.op === MasonSabOpcode.INPUT && p.prop === MasonInputProp.ROWS && p.val === 5,
        ),
      ).toBe(true);

      root._tearDownUI(true);
    });

    it('forwards MasonInputProp.MULTILINE and MasonInputProp.ROWS on android-sab and rows min-height on batch adapters (MEDIUM-8)', () => {
      const pushedProps: Array<{ op: number; id: number; prop: number; val: number }> = [];
      const session = new StandardSabSession({
        ring: {
          push(op: number, id: number, a0 = 0, _a1 = 0, prop = 0) {
            pushedProps.push({ op, id, prop, val: a0 });
            return true;
          },
          pushString: () => true,
          getCount: () => pushedProps.length,
          reset() {},
        } as unknown as ConstructorParameters<typeof StandardSabSession>[0]['ring'],
        transport: { flush: () => 0 },
        provider: { hasBackend: (id: number) => id === BACKEND_MASON },
      });
      installStandardSabSession(session);

      const sabAdapter = getMasonHostAdapter();
      expect(sabAdapter?.kind).toBe('android-sab');
      const area = new MasonTextArea();
      area._sabSession = session;
      area._sabNodeId = 9;
      sabAdapter!.setInputProps(area, 9, {
        text: 'hello',
        hint: 'notes',
        editable: true,
        secure: false,
        multiline: true,
        rows: 6,
      });
      expect(
        pushedProps.some(
          (p) => p.op === MasonSabOpcode.INPUT && p.prop === MasonInputProp.MULTILINE && p.val === 1,
        ),
      ).toBe(true);
      expect(
        pushedProps.some(
          (p) => p.op === MasonSabOpcode.INPUT && p.prop === MasonInputProp.ROWS && p.val === 6,
        ),
      ).toBe(true);

      // Batch adapter forwards rows via min-height em CSS when minHeight is not explicitly set
      cleanupGlobals();
      const batchCss: string[] = [];
      const mockLinux: MasonBatchLinuxBridge = {
        exec: (cmds, strs = new Uint8Array(0)) => {
          const decoded = decodeMasonBatch(cmds, strs);
          for (const c of decoded.commands) {
            if (c.opcode === MasonBatchOpcode.OP_APPLY_CSS_DECLS) {
              batchCss.push(c.value);
            }
          }
          return decoded.commands.length;
        },
      };
      (globalThis as Record<string, unknown>)['__nsMasonLinuxBatch'] = mockLinux;
      const batchArea = new MasonTextArea();
      batchArea.rows = 4;
      batchArea._setupUI(null);
      flushMasonBatchQueue();
      expect(batchCss.some((css) => css.includes('min-height:5.6em;'))).toBe(true);
      batchArea._tearDownUI(true);
    });

    it('passes direct zero-offset Uint8Array slices to Android execBytes fallback', () => {
      let called = false;
      const fakeCtx = { androidContext: true };
      const mockAndroidExecBytesOnly: RawAndroidBatchBridge = {
        execBytes: (ctx, cmdBuf, cmdLen, strBuf, strLen) => {
          called = true;
          expect(ctx).toBe(fakeCtx);
          expect(cmdBuf.byteOffset).toBe(0);
          expect(cmdBuf.byteLength).toBe(cmdBuf.buffer.byteLength);
          expect(cmdLen).toBe(cmdBuf.byteLength);
          if (strBuf) {
            expect(strBuf.byteOffset).toBe(0);
            expect(strBuf.byteLength).toBe(strBuf.buffer.byteLength);
            expect(strLen).toBe(strBuf.byteLength);
          }
          return decodeMasonBatch(cmdBuf, strBuf ?? new Uint8Array(0)).commands.length;
        },
      };

      installNativeViewBridge({
        platform: 'android',
        context: fakeCtx,
        registerNativeView: () => 0,
      });
      (globalThis as Record<string, unknown>)['__nsMasonAndroidBatch'] = mockAndroidExecBytesOnly;

      const txt = new MasonText();
      txt.text = 'Direct Slice';
      txt._setupUI(null);
      flushMasonBatchQueue();

      expect(called).toBe(true);
      txt._tearDownUI(true);
    });
  });

  describe('Wave 5 DIP/ISP/LSP contracts: createNode throws when unavailable, parseJsonSafe validates, transport registry works', () => {
    it('throws from createNode instead of returning sentinel 0 on unavailable adapters and guards via isAvailable() during mount', () => {
      const mockLinux: MasonBatchLinuxBridge = {
        exec: (cmds, strs = new Uint8Array(0)) => decodeMasonBatch(cmds, strs).commands.length,
      };
      (globalThis as Record<string, unknown>)['__nsMasonLinuxBatch'] = mockLinux;
      const linuxAdapter = getMasonHostAdapter()!;
      expect(linuxAdapter.kind).toBe('linux-gtk4');
      expect(linuxAdapter.isAvailable()).toBe(true);

      // Remove bridge so transport becomes unavailable
      delete (globalThis as Record<string, unknown>)['__nsMasonLinuxBatch'];
      expect(linuxAdapter.isAvailable()).toBe(false);
      const orphan = new MasonView();
      expect(() => linuxAdapter.createNode(orphan, MasonSabOpcode.VIEW)).toThrow(/unavailable/i);

      // desktop-kernel throws when called without a mounted CompatKernelHost
      const desktopAdapter = resolveMasonTransport('desktop-kernel')!;
      expect(() => desktopAdapter.createNode(orphan, MasonSabOpcode.VIEW)).toThrow(/CompatKernelHost/i);

      // mountViaAdapter checks isAvailable() first and gracefully falls back without throwing
      let createNodeCalled = false;
      setMasonHostAdapter({
        kind: 'custom',
        isAvailable: () => false,
        createNode() {
          createNodeCalled = true;
          throw new Error('should not be called when isAvailable() is false');
        },
        getNativeView: () => undefined,
        applyCssBlock() {},
        setOpacity() {},
        setClip() {},
        setText() {},
        setFontFamily() {},
        setImageSrc() {},
        setInputProps() {},
        setInputText() {},
        setInputHint() {},
      });
      const fallbackView = new MasonView();
      expect(() => fallbackView._setupUI(null)).not.toThrow();
      expect(createNodeCalled).toBe(false);
      fallbackView._tearDownUI(true);
    });

    it('validates JSON payloads via runtime guards in parseJsonRecord and parseJsonSafe', () => {
      expect(isPlainObject({ a: 1 })).toBe(true);
      expect(isPlainObject([1, 2])).toBe(false);
      expect(isPlainObject(null)).toBe(false);

      expect(parseJsonRecord('{"x":10,"y":20}')).toEqual({ x: 10, y: 20 });
      expect(parseJsonRecord('[1,2,3]')).toBeNull();
      expect(parseJsonRecord('"primitive"')).toBeNull();
      expect(parseJsonRecord('not-json')).toBeNull();

      const isPoint = (v: unknown): v is { x: number; y: number } =>
        isPlainObject(v) && typeof v['x'] === 'number' && typeof v['y'] === 'number';
      expect(parseJsonSafe('{"x":3,"y":4}', isPoint)).toEqual({ x: 3, y: 4 });
      expect(parseJsonSafe('{"x":"bad"}', isPoint)).toBeNull();
    });

    it('supports Open/Closed custom transport registration via registerMasonTransport / resolveMasonTransport', () => {
      let available = true;
      const customTransport: MasonHostAdapter = {
        kind: 'custom',
        isAvailable: () => available,
        createNode: () => 1,
        getNativeView: () => undefined,
        applyCssBlock() {},
        setOpacity() {},
        setClip() {},
        setText() {},
        setFontFamily() {},
        setImageSrc() {},
        setInputProps() {},
        setInputText() {},
        setInputHint() {},
      };
      registerMasonTransport('custom', {
        priority: 5,
        isAvailable: () => available,
        create: () => customTransport,
      });
      expect(resolveMasonTransport()?.kind).toBe('custom');
      expect(getMasonHostAdapter()?.kind).toBe('custom');

      available = false;
      expect(resolveMasonTransport()).toBeNull();
    });
  });
});
