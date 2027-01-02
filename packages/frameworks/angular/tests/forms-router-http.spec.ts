import { HttpClient, HttpErrorResponse, HttpParams } from '@angular/common/http';
import {
  Component,
  NO_ERRORS_SCHEMA,
  inject,
  provideZonelessChangeDetection,
  signal,
} from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import {
  ActivatedRoute,
  Router,
  RouterOutlet,
  type CanDeactivateFn,
  type Routes,
} from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { afterEach, describe, expect, it } from 'vitest';
import {
  WidgetOpcode,
  decodeSlabUtf8,
  toNodeId,
  type NodeId,
} from '@ns-experiment/kernel';
import { NS_FORMS_DIRECTIVES } from '@ns-experiment/angular/forms';
import {
  INPUT_WIDGET_PROPS,
  MASON_VIEW_STYLE_PROPS,
  NsRouterLink,
  SLIDER_WIDGET_PROPS,
  SWITCH_WIDGET_PROPS,
  bootstrapApplication,
  createNsHostContext,
  provideNativeScriptHttpClient,
  provideNativeScriptRouter,
  type AndroidRuntimeBridge,
  type NsAngularNode,
} from '../src/index.js';

async function settle(appRef: { tick(): void }): Promise<void> {
  await Promise.resolve();
  await new Promise((r) => setTimeout(r, 0));
  appRef.tick();
  await Promise.resolve();
  appRef.tick();
}

function findNodeByTag(
  root: NsAngularNode,
  tag: string,
  index = 0,
): NsAngularNode | null {
  const lower = tag.toLowerCase();
  const matches: NsAngularNode[] = [];
  const walk = (n: NsAngularNode): void => {
    if (n.kind === 'element' && n.tag.toLowerCase() === lower) {
      matches.push(n);
    }
    for (const child of n.children) walk(child);
  };
  walk(root);
  return matches[index] ?? null;
}

describe('@ns-experiment/angular Forms, Router Back/Guard, HTTP & Dynamic Host Events', () => {
  const originalFetch = globalThis.fetch;

  afterEach(() => {
    globalThis.fetch = originalFetch;
  });

  it('binds @angular/forms Reactive Forms onto native TextField, Switch, and Slider with validation, focus/blur, touched/dirty, and disabled state', async () => {
    const widgetProps = new Map<string, number>();
    const widgetStrings = new Map<string, string>();
    let submitCount = 0;

    @Component({
      selector: 'test-forms-host',
      standalone: true,
      imports: [ReactiveFormsModule, ...NS_FORMS_DIRECTIVES],
      schemas: [NO_ERRORS_SCHEMA],
      styles: [
        `
        .input { border-width: 1; border-color: #30363d; }
        .input.ns-focused { border-color: #58a6ff; }
        .input.ng-invalid.ng-touched { border-color: #f85149; }
      `,
      ],
      template: `
        <div [formGroup]="form">
          <TextField class="input" formControlName="title"></TextField>
          <Switch formControlName="urgent"></Switch>
          <Slider formControlName="level" [minValue]="1" [maxValue]="5"></Slider>
          <button [disabled]="form.invalid" (tap)="onSubmit()">Submit</button>
        </div>
      `,
    })
    class FormsTestComponent {
      private readonly fb = new FormBuilder();
      readonly form = this.fb.nonNullable.group({
        title: ['', [Validators.required, Validators.minLength(4)]],
        urgent: [false],
        level: [2],
      });

      onSubmit(): void {
        submitCount++;
      }
    }

    const host = createNsHostContext({
      viewport: { width: 393, height: 800 },
      androidRuntime: {
        installNapiBindings: () => false,
        attachRootContainer: () => ({}),
        setRootNodeId: () => {},
        createView: () => {},
        destroyView: () => {},
        attachChild: () => {},
        detachChild: () => {},
        applyFrame: () => {},
        dispatchHostOp: () => {},
        onWidgetProp(opcode, nodeId, propId, arg0) {
          widgetProps.set(`${opcode}:${nodeId}:${propId}`, arg0);
        },
        onWidgetStringPropStr(opcode, nodeId, propId, value) {
          widgetStrings.set(`${opcode}:${nodeId}:${propId}`, value);
        },
        verifyRenderedTree: () => true,
        snapshotStateJson: () => '{}',
        emitVerificationLog: () => {},
      } satisfies AndroidRuntimeBridge,
    });

    const appRef = await bootstrapApplication(FormsTestComponent, {
      hostContext: host,
      providers: [provideZonelessChangeDetection()],
    });
    await settle(appRef);

    const cmp = appRef.components[0]!.instance as FormsTestComponent;
    const textNode = findNodeByTag(host.root, 'TextField')!;
    const switchNode = findNodeByTag(host.root, 'Switch')!;
    const sliderNode = findNodeByTag(host.root, 'Slider')!;
    const submitBtn = findNodeByTag(host.root, 'button')!;

    expect(textNode.opcode).toBe(WidgetOpcode.INPUT);
    expect(switchNode.opcode).toBe(WidgetOpcode.SWITCH);
    expect(sliderNode.opcode).toBe(WidgetOpcode.SLIDER);

    // Initial disabled submit button ignores tap when form is invalid
    expect(cmp.form.invalid).toBe(true);
    host.dispatchNodeEvent(submitBtn.id, 'tap');
    expect(submitCount).toBe(0);

    // Focus adds ns-focused class (#58a6ff border)
    host.dispatchNodeEvent(textNode.id, 'focus');
    await settle(appRef);
    expect(textNode.classes.has('ns-focused')).toBe(true);
    expect(
      widgetProps.get(`${WidgetOpcode.VIEW}:${textNode.id}:${MASON_VIEW_STYLE_PROPS.BORDER_COLOR}`),
    ).toBe(0x58a6ffff);

    // Type short value + blur -> ng-touched + ng-invalid + dirty (#f85149 border)
    host.dispatchNodeValueEvent(textNode.id, 'textChange', 'ab');
    host.dispatchNodeEvent(textNode.id, 'blur');
    await settle(appRef);
    expect(textNode.classes.has('ns-focused')).toBe(false);
    expect(textNode.classes.has('ng-touched')).toBe(true);
    expect(textNode.classes.has('ng-dirty')).toBe(true);
    expect(textNode.classes.has('ng-invalid')).toBe(true);
    expect(
      widgetProps.get(`${WidgetOpcode.VIEW}:${textNode.id}:${MASON_VIEW_STYLE_PROPS.BORDER_COLOR}`),
    ).toBe(0xf85149ff);

    // Valid native updates on TextField, Switch, Slider
    host.dispatchNodeValueEvent(textNode.id, 'textChange', 'Fix router guard');
    host.dispatchNodeValueEvent(switchNode.id, 'checkedChange', 'true');
    host.dispatchNodeValueEvent(sliderNode.id, 'valueChange', '5');
    await settle(appRef);

    expect(cmp.form.valid).toBe(true);
    expect(cmp.form.getRawValue()).toEqual({
      title: 'Fix router guard',
      urgent: true,
      level: 5,
    });
    expect(textNode.classes.has('ng-valid')).toBe(true);

    // Submit button is now enabled and fires tap
    host.dispatchNodeEvent(submitBtn.id, 'tap');
    expect(submitCount).toBe(1);

    // Programmatic disable() pushes editable=0 / enabled=0 to native widgets
    cmp.form.disable();
    await settle(appRef);
    expect(
      widgetProps.get(`${WidgetOpcode.INPUT}:${textNode.id}:${INPUT_WIDGET_PROPS.EDITABLE}`),
    ).toBe(0);
    expect(
      widgetProps.get(`${WidgetOpcode.SWITCH}:${switchNode.id}:${SWITCH_WIDGET_PROPS.ENABLED}`),
    ).toBe(0);
    expect(
      widgetProps.get(`${WidgetOpcode.SLIDER}:${sliderNode.id}:${SLIDER_WIDGET_PROPS.ENABLED}`),
    ).toBe(0);
    expect(textNode.classes.has('ns-disabled')).toBe(true);

    // Programmatic enable() + reset() writes model values back to native widgets
    cmp.form.enable();
    cmp.form.reset({ title: 'Reset title', urgent: false, level: 1 });
    await settle(appRef);
    expect(
      widgetStrings.get(`${WidgetOpcode.INPUT}:${textNode.id}:${INPUT_WIDGET_PROPS.TEXT}`),
    ).toBe('Reset title');
    expect(
      widgetProps.get(`${WidgetOpcode.SWITCH}:${switchNode.id}:${SWITCH_WIDGET_PROPS.CHECKED}`),
    ).toBe(0);
    expect(
      widgetProps.get(`${WidgetOpcode.INPUT}:${textNode.id}:${INPUT_WIDGET_PROPS.EDITABLE}`),
    ).toBe(1);

    host.destroy();
  });

  it('preserves history stack when async canDeactivate cancels Android hardware Back and exits cleanly on root redirect', async () => {
    const allowLeave = signal(false);
    let guardCalls = 0;

    @Component({
      selector: 'test-home',
      standalone: true,
      imports: [NsRouterLink],
      schemas: [NO_ERRORS_SCHEMA],
      template: `<button [nsRouterLink]="'/editor'">Open Editor</button>`,
    })
    class HomeScreen {}

    @Component({
      selector: 'test-editor',
      standalone: true,
      schemas: [NO_ERRORS_SCHEMA],
      template: `<text>Editor Screen</text>`,
    })
    class EditorScreen {}

    @Component({
      selector: 'test-router-root',
      standalone: true,
      imports: [RouterOutlet],
      schemas: [NO_ERRORS_SCHEMA],
      template: `<router-outlet></router-outlet>`,
    })
    class RootShell {}

    const guard: CanDeactivateFn<EditorScreen> = async () => {
      guardCalls++;
      await Promise.resolve();
      return allowLeave();
    };

    const routes: Routes = [
      { path: '', pathMatch: 'full', redirectTo: 'home' },
      { path: 'home', component: HomeScreen },
      { path: 'editor', component: EditorScreen, canDeactivate: [guard] },
    ];

    const host = createNsHostContext({ viewport: { width: 393, height: 800 } });
    const appRef = await bootstrapApplication(RootShell, {
      hostContext: host,
      providers: [provideNativeScriptRouter(routes), provideZonelessChangeDetection()],
    });
    await settle(appRef);

    const router = appRef.injector.get(Router);
    expect(router.url).toBe('/home');
    // Root redirect screen must NOT trap Android hardware Back
    expect(host.triggerBack()).toBe(false);

    // Navigate to /editor
    await router.navigateByUrl('/editor');
    await settle(appRef);
    expect(router.url).toBe('/editor');

    // Hardware Back #1: guard returns false -> stays on /editor and preserves /home history entry
    expect(host.triggerBack()).toBe(true);
    await settle(appRef);
    expect(guardCalls).toBe(1);
    expect(router.url).toBe('/editor');

    // Hardware Back #2: guard returns true -> navigates cleanly back to /home
    allowLeave.set(true);
    expect(host.triggerBack()).toBe(true);
    await settle(appRef);
    expect(guardCalls).toBe(2);
    expect(router.url).toBe('/home');
    expect(host.triggerBack()).toBe(false);

    host.destroy();
  });

  it('auto-detects JSON Content-Type, returns null for empty 204 JSON, surfaces 304 headers, and dispatches dynamic node value listeners', async () => {
    const capturedRequests: Array<{ url: string; method?: string; headers: Record<string, string> }> = [];
    let callIdx = 0;

    globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
      capturedRequests.push({
        url: String(input),
        method: init?.method,
        headers: (init?.headers ?? {}) as Record<string, string>,
      });
      callIdx++;
      if (callIdx === 1) {
        return {
          ok: true,
          status: 204,
          statusText: 'No Content',
          url: String(input),
          headers: new Headers({ 'x-test': 'empty-json' }),
          text: async () => '',
        } as unknown as Response;
      }
      return {
        ok: false,
        status: 304,
        statusText: 'Not Modified',
        url: String(input),
        headers: new Headers({ etag: '"v1"', 'x-ratelimit-remaining': '59' }),
        text: async () => '',
      } as unknown as Response;
    }) as typeof fetch;

    @Component({
      selector: 'test-http-root',
      standalone: true,
      schemas: [NO_ERRORS_SCHEMA],
      template: `<view></view>`,
    })
    class EmptyRoot {}

    const host = createNsHostContext({ viewport: { width: 320, height: 480 } });
    const appRef = await bootstrapApplication(EmptyRoot, {
      hostContext: host,
      providers: [provideNativeScriptHttpClient(), provideZonelessChangeDetection()],
    });
    const http = appRef.injector.get(HttpClient);

    // 1. POST object body auto-sets Content-Type: application/json and 204 empty JSON resolves to null
    const postRes = await firstValueFrom(
      http.post('https://api.example.test/issues', { title: 'Hello' }),
    );
    expect(postRes).toBeNull();
    expect(capturedRequests[0]!.headers['Content-Type']).toBe('application/json');

    // 2. 304 surfaces HttpErrorResponse with status 304 + response headers for ETag interceptors
    let caught: HttpErrorResponse | null = null;
    try {
      await firstValueFrom(http.get('https://api.example.test/issues'));
    } catch (err) {
      caught = err as HttpErrorResponse;
    }
    expect(caught).toBeInstanceOf(HttpErrorResponse);
    expect(caught?.status).toBe(304);
    expect(caught?.headers.get('etag')).toBe('"v1"');

    // 3. Dynamic widget value listeners (e.g. CollectionView) route cleanly through NsHostContext
    const received: string[] = [];
    const dynamicId: NodeId = toNodeId(9999);
    const unregister = host.registerNodeValueListener(dynamicId, (eventName, rawValue) => {
      received.push(`${eventName}:${rawValue}`);
    });
    expect(host.dispatchNodeValueEvent(dynamicId, 'itemTap', '3')).toBe(true);
    expect(received).toEqual(['itemTap:3']);
    unregister();
    expect(host.dispatchNodeValueEvent(dynamicId, 'itemTap', '4')).toBe(false);

    // 4. Native 90Hz Choreographer animation lifecycle events route through registerAnimationEventListener
    const animEvents: Array<{ animId: number; event: string; nodeId: number }> = [];
    const unregAnim = host.registerAnimationEventListener((animId, event, nodeId) => {
      animEvents.push({ animId, event, nodeId });
    });
    expect(host.dispatchNodeValueEvent(toNodeId(42), 'anim:start', '7')).toBe(true);
    expect(host.dispatchNodeValueEvent(toNodeId(42), 'anim:finish', '7')).toBe(true);
    expect(host.dispatchNodeValueEvent(toNodeId(42), 'anim:cancel', '8')).toBe(true);
    expect(animEvents).toEqual([
      { animId: 7, event: 'start', nodeId: 42 },
      { animId: 7, event: 'finish', nodeId: 42 },
      { animId: 8, event: 'cancel', nodeId: 42 },
    ]);
    unregAnim();

    // 5. setViewport() under zoneless CD always flushes updated safe-area bounds even when no signal is dirty
    const flushedOnResize = host.setViewport(411, 838);
    expect(flushedOnResize).toBeGreaterThan(0);
    expect(host.getRect(host.root.id)).toEqual({ x: 0, y: 0, width: 411, height: 838 });

    // Verify decodeSlabUtf8 import stays exercised
    expect(decodeSlabUtf8(new Uint8Array([79, 75]))).toBe('OK');

    host.destroy();
  });

  it('serializes HttpParams as URL-encoded body and emits HttpErrorResponse on malformed JSON', async () => {
    const captured: Array<{ body: BodyInit | null | undefined; headers: Record<string, string> }> = [];
    let callIdx = 0;

    globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
      captured.push({
        body: init?.body,
        headers: (init?.headers ?? {}) as Record<string, string>,
      });
      callIdx++;
      if (callIdx === 1) {
        return {
          ok: true,
          status: 200,
          statusText: 'OK',
          url: String(input),
          headers: new Headers({ 'content-type': 'application/json' }),
          text: async () => '{"ok":true}',
        } as unknown as Response;
      }
      return {
        ok: true,
        status: 200,
        statusText: 'OK',
        url: String(input),
        headers: new Headers({ 'content-type': 'application/json' }),
        text: async () => '{not-valid-json',
      } as unknown as Response;
    }) as typeof fetch;

    @Component({
      selector: 'test-http-params-root',
      standalone: true,
      schemas: [NO_ERRORS_SCHEMA],
      template: `<view></view>`,
    })
    class EmptyRoot {}

    const host = createNsHostContext({ viewport: { width: 320, height: 480 } });
    const appRef = await bootstrapApplication(EmptyRoot, {
      hostContext: host,
      providers: [provideNativeScriptHttpClient(), provideZonelessChangeDetection()],
    });
    const http = appRef.injector.get(HttpClient);

    const params = new HttpParams().set('grant_type', 'token').set('scope', 'repo read');
    const okRes = await firstValueFrom(http.post('https://api.example.test/oauth', params));
    expect(okRes).toEqual({ ok: true });
    expect(captured[0]!.body).toBe('grant_type=token&scope=repo%20read');
    expect(captured[0]!.headers['Content-Type']).toContain('application/x-www-form-urlencoded');

    let parseErr: HttpErrorResponse | null = null;
    try {
      await firstValueFrom(http.get('https://api.example.test/broken-json'));
    } catch (err) {
      parseErr = err as HttpErrorResponse;
    }
    expect(parseErr).toBeInstanceOf(HttpErrorResponse);
    expect(parseErr?.status).toBe(200);
    expect(parseErr?.url).toBe('https://api.example.test/broken-json');
    expect((parseErr?.error as { text?: string; error?: unknown })?.text).toBe('{not-valid-json');
    expect((parseErr?.error as { error?: unknown })?.error).toBeInstanceOf(SyntaxError);

    host.destroy();
  });

  it('respects relativeTo on NsRouterLink when nsRouterLink is a string path', async () => {
    @Component({
      selector: 'test-section-overview',
      standalone: true,
      imports: [NsRouterLink],
      schemas: [NO_ERRORS_SCHEMA],
      template: `<button [nsRouterLink]="'details'" [relativeTo]="route">Details</button>`,
    })
    class SectionOverview {
      readonly route = inject(ActivatedRoute);
    }

    @Component({
      selector: 'test-section-details',
      standalone: true,
      schemas: [NO_ERRORS_SCHEMA],
      template: `<text>Details View</text>`,
    })
    class SectionDetails {}

    @Component({
      selector: 'test-section-shell',
      standalone: true,
      imports: [RouterOutlet],
      schemas: [NO_ERRORS_SCHEMA],
      template: `<router-outlet></router-outlet>`,
    })
    class SectionShell {}

    const routes: Routes = [
      {
        path: 'repos/demo',
        component: SectionShell,
        children: [
          { path: '', component: SectionOverview },
          { path: 'details', component: SectionDetails },
        ],
      },
      { path: '', pathMatch: 'full', redirectTo: 'repos/demo' },
    ];

    const host = createNsHostContext({ viewport: { width: 360, height: 640 } });
    const appRef = await bootstrapApplication(SectionShell, {
      hostContext: host,
      providers: [provideNativeScriptRouter(routes), provideZonelessChangeDetection()],
    });
    await settle(appRef);

    const router = appRef.injector.get(Router);
    expect(router.url).toBe('/repos/demo');

    const btn = findNodeByTag(host.root, 'button')!;
    expect(host.dispatchNodeEvent(btn.id, 'tap')).toBe(true);
    await settle(appRef);
    expect(router.url).toBe('/repos/demo/details');

    host.destroy();
  });

  it('returns false and skips handlers and appRef.tick() when dispatchNodeEvent targets a disabled node', async () => {
    let taps = 0;

    @Component({
      selector: 'test-disabled-btn',
      standalone: true,
      schemas: [NO_ERRORS_SCHEMA],
      template: `<button [disabled]="isDisabled()" (tap)="onTap()">Action</button>`,
    })
    class DisabledButtonComponent {
      readonly isDisabled = signal(true);
      onTap(): void {
        taps++;
      }
    }

    const host = createNsHostContext({ viewport: { width: 320, height: 480 } });
    const appRef = await bootstrapApplication(DisabledButtonComponent, {
      hostContext: host,
      providers: [provideZonelessChangeDetection()],
    });
    await settle(appRef);

    const cmp = appRef.components[0]!.instance as DisabledButtonComponent;
    const btn = findNodeByTag(host.root, 'button')!;

    let tickCount = 0;
    const origTick = appRef.tick.bind(appRef);
    appRef.tick = () => {
      tickCount++;
      origTick();
    };

    expect(host.dispatchNodeEvent(btn.id, 'tap')).toBe(false);
    expect(host.dispatchNodeEvent(btn.id, 'click')).toBe(false);
    expect(taps).toBe(0);
    expect(tickCount).toBe(0);

    cmp.isDisabled.set(false);
    origTick();
    tickCount = 0;

    expect(host.dispatchNodeEvent(btn.id, 'tap')).toBe(true);
    expect(taps).toBe(1);
    expect(tickCount).toBe(1);

    host.destroy();
  });

  it('uses Android V8 NsHttpHelper.requestDirect zero-copy UTF-8 transport when globalThis.fetch is unavailable', async () => {
    const g = globalThis as Record<string, unknown>;
    const origOrg = g['org'];
    const capturedCalls: Array<{
      method: string;
      url: string;
      headers: Record<string, string>;
      bodyText: string;
      decodeUtf8: boolean;
    }> = [];

    class FakeDirectCallback {
      readonly impl: {
        onResponse(
          statusCode: number,
          headersJson: string | null,
          bodyBuf: unknown,
          bodyUtf8: string | null,
          error: string | null,
        ): void;
      };
      constructor(impl: FakeDirectCallback['impl']) {
        this.impl = impl;
      }
    }

    (globalThis as { fetch?: unknown }).fetch = undefined;
    g['org'] = {
      nativescript: {
        experiment: {
          NsHttpDirectCallback: FakeDirectCallback,
          NsHttpHelper: {
            requestDirect(
              method: string,
              url: string,
              headersJson: string | null,
              bodyBuf: Uint8Array | null,
              bodyLen: number,
              _timeoutMs: number,
              _followRedirects: boolean,
              decodeUtf8: boolean,
              cb: FakeDirectCallback,
            ) {
              const headers = headersJson
                ? (JSON.parse(headersJson) as Record<string, string>)
                : {};
              const bodyText =
                bodyBuf && bodyLen > 0
                  ? new TextDecoder().decode(bodyBuf.subarray(0, bodyLen))
                  : '';
              capturedCalls.push({ method, url, headers, bodyText, decodeUtf8 });

              if (url.includes('/not-modified')) {
                cb.impl.onResponse(
                  304,
                  JSON.stringify({ etag: 'W/"ns-v8-1"', 'x-ratelimit-remaining': '57' }),
                  null,
                  '',
                  null,
                );
                return;
              }
              if (url.includes('/network-err')) {
                cb.impl.onResponse(0, null, null, null, 'UnknownHostException');
                return;
              }
              if (method === 'POST') {
                cb.impl.onResponse(
                  201,
                  JSON.stringify({ 'content-type': 'application/json' }),
                  null,
                  JSON.stringify({ created: true, echo: JSON.parse(bodyText) }),
                  null,
                );
                return;
              }
              cb.impl.onResponse(
                200,
                JSON.stringify({
                  etag: 'W/"ns-v8-1"',
                  'x-ratelimit-limit': '60',
                  'x-ratelimit-remaining': '58',
                }),
                null,
                JSON.stringify([{ number: 10924, title: 'Real NativeScript Issue' }]),
                null,
              );
            },
          },
        },
      },
    };

    try {
      @Component({
        selector: 'test-android-http-root',
        standalone: true,
        schemas: [NO_ERRORS_SCHEMA],
        template: `<view></view>`,
      })
      class AndroidHttpRoot {}

      const host = createNsHostContext({ viewport: { width: 320, height: 480 } });
      const appRef = await bootstrapApplication(AndroidHttpRoot, {
        hostContext: host,
        providers: [provideNativeScriptHttpClient(), provideZonelessChangeDetection()],
      });
      const http = appRef.injector.get(HttpClient);

      // 1. GET JSON with response headers
      const res = await firstValueFrom(
        http.get<Array<{ number: number; title: string }>>(
          'https://api.github.com/repos/NativeScript/NativeScript/issues?state=open&per_page=20',
          { observe: 'response', headers: { 'User-Agent': 'NativeScript-GitHub-Angular/1.0' } },
        ),
      );
      expect(res.status).toBe(200);
      expect(res.body).toEqual([{ number: 10924, title: 'Real NativeScript Issue' }]);
      expect(res.headers.get('x-ratelimit-remaining')).toBe('58');
      expect(res.headers.get('etag')).toBe('W/"ns-v8-1"');
      expect(capturedCalls[0]!.decodeUtf8).toBe(true);
      expect(capturedCalls[0]!.headers['User-Agent']).toBe('NativeScript-GitHub-Angular/1.0');

      // 2. POST JSON encodes UTF-8 DirectByteBuffer payload and sets Content-Type
      const postRes = await firstValueFrom(
        http.post<{ created: boolean; echo: { title: string } }>(
          'https://api.github.com/repos/NativeScript/NativeScript/issues',
          { title: 'Android V8 Native POST' },
        ),
      );
      expect(postRes).toEqual({ created: true, echo: { title: 'Android V8 Native POST' } });
      expect(capturedCalls[1]!.headers['Content-Type']).toBe('application/json');

      // 3. 304 Not Modified propagates as HttpErrorResponse with headers (for ETag interceptor)
      let err304: HttpErrorResponse | null = null;
      try {
        await firstValueFrom(http.get('https://api.github.com/not-modified'));
      } catch (e) {
        err304 = e as HttpErrorResponse;
      }
      expect(err304).toBeInstanceOf(HttpErrorResponse);
      expect(err304?.status).toBe(304);
      expect(err304?.headers.get('x-ratelimit-remaining')).toBe('57');

      // 4. Native transport error propagates as status 0 HttpErrorResponse
      let netErr: HttpErrorResponse | null = null;
      try {
        await firstValueFrom(http.get('https://api.github.com/network-err'));
      } catch (e) {
        netErr = e as HttpErrorResponse;
      }
      expect(netErr).toBeInstanceOf(HttpErrorResponse);
      expect(netErr?.status).toBe(0);
      expect(netErr?.statusText).toContain('UnknownHostException');

      host.destroy();
    } finally {
      g['org'] = origOrg;
    }
  });
});
