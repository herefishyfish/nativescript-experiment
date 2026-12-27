import { HttpClient, withInterceptors } from '@angular/common/http';
import { provideZonelessChangeDetection } from '@angular/core';
import { Router } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { afterEach, describe, expect, it } from 'vitest';
import {
  BottomSheetWidget,
  FORMATTED_STRING_PROP_ID,
  SPAN_TAP_EVENT,
  TextViewWidget,
  WebViewWidget,
} from '@ns-experiment/core';
import { Opcode, WidgetOpcode } from '@ns-experiment/kernel';
import { GESTURES_WIDGET_OPCODE, GestureProp } from '@ns-experiment/widget-gestures';
import {
  MASON_VIEW_STYLE_PROPS,
  OP_WIDGET_INPUT,
  OP_WIDGET_SLIDER,
  OP_WIDGET_SWITCH,
  bootstrapApplication,
  createNsHostContext,
  provideNativeScriptHttpClient,
  provideNativeScriptRouter,
  setDialogAdapter,
} from '@nativescript/angular';
import { AppComponent } from '../src/app/app.component';
import { routes } from '../src/app/app.routes';
import {
  githubAuthInterceptor,
  githubEtagCacheInterceptor,
  githubRateLimitInterceptor,
} from '../src/app/interceptors/github.interceptors';
import { GitHubApiService } from '../src/app/services/github-api.service';
import { GitHubEtagCacheService } from '../src/app/services/github-etag-cache.service';
import { GitHubRateLimitService } from '../src/app/services/github-rate-limit.service';
import {
  GITHUB_CLIENT_CONFIG,
  GitHubSettingsService,
} from '../src/app/services/github-settings.service';
import { ThemeService } from '../src/app/services/theme.service';
import {
  collectAllTexts,
  collectImageSources,
  createMockAndroidHarness,
  findByTestId,
  findClickableByText,
  findCollectionViewPayload,
  settle,
} from './harness';

describe('@ns-experiment/demo-github-angular (Flagship GitHub Mobile Client)', () => {
  const originalFetch = globalThis.fetch;

  afterEach(() => {
    globalThis.fetch = originalFetch;
    setDialogAdapter(null);
  });

  it('mounts 4-tab flagship shell with vector icons, real avatars, 90Hz NSA1 animations, CollectionView, Reaction CelebrationFx, and canDeactivate Back guard', async () => {
    const mock = createMockAndroidHarness(412, 860);
    const hostContext = createNsHostContext({ androidRuntime: mock.bridge });

    const appRef = await bootstrapApplication(AppComponent, {
      hostContext,
      providers: [
        { provide: GITHUB_CLIENT_CONFIG, useValue: { offlineMode: true } },
        provideNativeScriptHttpClient(
          withInterceptors([
            githubAuthInterceptor,
            githubRateLimitInterceptor,
            githubEtagCacheInterceptor,
          ]),
        ),
        provideNativeScriptRouter(routes),
        provideZonelessChangeDetection(),
      ],
    });
    await settle(appRef);

    const router = appRef.injector.get(Router);

    // 1. Root redirects to /home, fills full viewport (zero collapse!), and does not trap Back
    expect(router.url).toBe('/home');
    expect(mock.backListener).toBeNull();
    const appShell = hostContext.root.children[0]!;
    expect(hostContext.getRect(appShell.id)).toEqual({ x: 0, y: 0, width: 412, height: 860 });

    // Scroll audit (#67): verify vertical <Scroll class="page"> and horizontal Pinned Repos carousel
    // have explicit overflowX/overflowY props AND positive scroll range (content > bounded viewport)
    const scrollNodes = [...mock.created.entries()]
      .filter(([, op]) => op === WidgetOpcode.SCROLL)
      .map(([id]) => id);
    expect(scrollNodes.length).toBeGreaterThanOrEqual(2);
    const verticalScrollId = scrollNodes.find(
      (id) =>
        mock.widgetStrings.get(`${WidgetOpcode.VIEW}:${id}:${MASON_VIEW_STYLE_PROPS.OVERFLOW_Y}`) ===
        'scroll',
    );
    const horizontalScrollId = scrollNodes.find(
      (id) =>
        mock.widgetStrings.get(`${WidgetOpcode.VIEW}:${id}:${MASON_VIEW_STYLE_PROPS.OVERFLOW_X}`) ===
        'scroll',
    );
    expect(verticalScrollId).toBeDefined();
    expect(horizontalScrollId).toBeDefined();
    expect(
      mock.widgetStrings.get(
        `${WidgetOpcode.VIEW}:${verticalScrollId!}:${MASON_VIEW_STYLE_PROPS.OVERFLOW_X}`,
      ),
    ).toBe('hidden');
    expect(
      mock.widgetStrings.get(
        `${WidgetOpcode.VIEW}:${horizontalScrollId!}:${MASON_VIEW_STYLE_PROPS.OVERFLOW_Y}`,
      ),
    ).toBe('hidden');
    const vScrollRect = hostContext.getRect(verticalScrollId! as unknown as import('@ns-experiment/kernel').NodeId);
    expect(vScrollRect.height).toBeGreaterThan(500);
    expect(vScrollRect.height).toBeLessThan(860);
    const hScrollRect = hostContext.getRect(horizontalScrollId! as unknown as import('@ns-experiment/kernel').NodeId);
    expect(hScrollRect.width).toBeGreaterThan(300);
    expect(hScrollRect.width).toBeLessThanOrEqual(412);

    const homeTexts = collectAllTexts(hostContext.root);
    expect(homeTexts.some((t) => t.includes('Pinned Repositories'))).toBe(true);
    expect(homeTexts.some((t) => t.includes('24.8k'))).toBe(true);
    expect(homeTexts.some((t) => t.includes('plugins'))).toBe(true);
    expect(homeTexts.some((t) => t.includes('android'))).toBe(true);
    expect(homeTexts.some((t) => t.includes('capacitor'))).toBe(true);
    expect(homeTexts.some((t) => t.includes('My Triage Queue'))).toBe(true);

    // Verify bespoke Android vector drawables AND real GitHub avatars are rendered
    const imageSrcs = collectImageSources(mock);
    expect(imageSrcs).toContain('res://ic_github_mark');
    expect(imageSrcs).toContain('res://ic_home');
    expect(imageSrcs).toContain('res://ic_search');
    expect(imageSrcs).toContain('res://ic_bell');
    expect(imageSrcs).toContain('res://ic_settings');
    expect(imageSrcs).toContain('res://ic_star');
    expect(imageSrcs.some((s) => s.startsWith('https://avatars.githubusercontent.com/'))).toBe(true);

    // Verify 90Hz Choreographer native "NSA1" animation commands were submitted on boot
    const bootAnimOps = mock.hostOps.filter((op) => op.opcode === Opcode.HOST_ANIM_SUBMIT);
    expect(bootAnimOps.length).toBeGreaterThan(0);

    // 2. Navigate across bottom tabs: Explore & Inbox
    mock.tap(findByTestId(hostContext.root, 'nav-explore')!.id);
    await settle(appRef);
    expect(router.url).toBe('/explore');
    mock.tap(findByTestId(hostContext.root, 'topic-rust')!.id);
    await settle(appRef);
    expect(collectAllTexts(hostContext.root).some((t) => t.includes('DioxusLabs/taffy'))).toBe(true);

    mock.tap(findByTestId(hostContext.root, 'nav-inbox')!.id);
    await settle(appRef);
    expect(router.url).toBe('/inbox');
    expect(collectAllTexts(hostContext.root).some((t) => t.includes('3 unread'))).toBe(true);
    mock.tap(findByTestId(hostContext.root, 'inbox-mark-all-read')!.id);
    await settle(appRef);
    expect(collectAllTexts(hostContext.root).some((t) => t.includes('0 unread'))).toBe(true);

    // Return to Home and open NativeScript repo into child route /repos/NativeScript/NativeScript/issues
    mock.tap(findByTestId(hostContext.root, 'nav-home')!.id);
    await settle(appRef);
    const nsCard = findByTestId(hostContext.root, 'pinned-repo-nativescript')!;
    mock.tap(nsCard.id);
    await settle(appRef);
    expect(router.url).toBe('/repos/NativeScript/NativeScript/issues');
    expect(mock.backListener).not.toBeNull();

    // Verify CollectionView rendered open issues with vector icons, avatars, AND visible positive-height cards (#94)
    const cvOpen = findCollectionViewPayload(mock);
    expect(cvOpen).not.toBeNull();
    expect(cvOpen!.templates.length).toBe(1);
    expect(cvOpen!.items.length).toBe(6);
    expect(cvOpen!.items[0]!['stateIcon']).toBe('res://ic_issue_open');
    expect(String(cvOpen!.items[0]!['avatarUrl'])).toContain('avatars.githubusercontent.com');
    const firstIssueCard = findByTestId(hostContext.root, 'issue-card-142');
    expect(firstIssueCard).not.toBeNull();
    const firstCardRect = hostContext.getRect(firstIssueCard!.id);
    expect(firstCardRect.width).toBeGreaterThan(300);
    expect(firstCardRect.height).toBeGreaterThan(70);

    // Verify all 6 open issue cards are mounted inside a bounded vertical <Scroll class="issues-scroll">
    const secondIssueCard = findByTestId(hostContext.root, 'issue-card-139');
    const lastIssueCard = findByTestId(hostContext.root, 'issue-card-121');
    expect(secondIssueCard).not.toBeNull();
    expect(lastIssueCard).not.toBeNull();
    expect(hostContext.getRect(lastIssueCard!.id).height).toBeGreaterThan(70);
    const issuesScrollNode = firstIssueCard!.parent?.parent ?? null;
    expect(issuesScrollNode?.opcode).toBe(WidgetOpcode.SCROLL);
    expect(
      mock.widgetStrings.get(
        `${WidgetOpcode.VIEW}:${issuesScrollNode!.id}:${MASON_VIEW_STYLE_PROPS.OVERFLOW_Y}`,
      ),
    ).toBe('scroll');
    expect(
      mock.widgetStrings.get(
        `${WidgetOpcode.VIEW}:${issuesScrollNode!.id}:${MASON_VIEW_STYLE_PROPS.OVERFLOW_X}`,
      ),
    ).toBe('hidden');
    const issuesScrollRect = hostContext.getRect(issuesScrollNode!.id);
    expect(issuesScrollRect.height).toBeGreaterThan(200);
    expect(issuesScrollRect.height).toBeLessThan(860);

    // Open spring ActionSheet overlay for filter actions
    mock.tap(findByTestId(hostContext.root, 'issues-filter-sheet-btn')!.id);
    await settle(appRef);
    expect(findByTestId(hostContext.root, 'action-sheet-panel')).not.toBeNull();
    mock.tap(findByTestId(hostContext.root, 'action-sheet-cancel')!.id);
    await new Promise((r) => setTimeout(r, 180));
    await settle(appRef);

    // 3. Query param state & label filtering + Filter Builder Switch/Slider
    mock.tap(findByTestId(hostContext.root, 'filter-state-closed')!.id);
    await settle(appRef);
    expect(router.url).toContain('state=closed');
    expect(findCollectionViewPayload(mock)!.items.length).toBe(2);

    mock.tap(findByTestId(hostContext.root, 'filter-state-open')!.id);
    await settle(appRef);
    mock.tap(findClickableByText(hostContext.root, 'bug')!.id);
    await settle(appRef);
    expect(router.url).toContain('label=bug');
    expect(findCollectionViewPayload(mock)!.items.length).toBe(3);

    // Clear label filter and test advanced Switch + Slider form controls
    mock.tap(findClickableByText(hostContext.root, 'bug')!.id);
    await settle(appRef);
    mock.tap(findByTestId(hostContext.root, 'issues-advanced-toggle')!.id);
    await settle(appRef);
    const includeClosedSwitch = findByTestId(hostContext.root, 'issues-include-closed-switch')!;
    const limitSlider = findByTestId(hostContext.root, 'issues-limit-slider')!;
    expect(includeClosedSwitch.opcode).toBe(OP_WIDGET_SWITCH);
    expect(limitSlider.opcode).toBe(OP_WIDGET_SLIDER);
    mock.emitValue(includeClosedSwitch.id, 'checkedChange', 'true');
    mock.emitValue(limitSlider.id, 'valueChange', '5');
    await settle(appRef);
    expect(router.url).toContain('state=all');
    expect(router.url).toContain('limit=5');
    expect(findCollectionViewPayload(mock)!.items.length).toBe(5);

    // Restore open + 25 limit
    mock.emitValue(limitSlider.id, 'valueChange', '25');
    mock.tap(findByTestId(hostContext.root, 'filter-state-open')!.id);
    await settle(appRef);

    // 4. CollectionView itemAction ('toggleState') closes #142 + triggers CelebrationFx + updates session
    const animCountBefore = mock.hostOps.filter((op) => op.opcode === Opcode.HOST_ANIM_SUBMIT).length;
    const cvBeforeToggle = findCollectionViewPayload(mock)!;
    mock.emitValue(cvBeforeToggle.nodeId, 'itemAction', '0:toggleState');
    await settle(appRef);
    expect(findCollectionViewPayload(mock)!.items.length).toBe(5);
    expect(collectAllTexts(hostContext.root).some((t) => t.includes('1 triaged'))).toBe(true);
    expect(
      mock.hostOps.filter((op) => op.opcode === Opcode.HOST_ANIM_SUBMIT).length,
    ).toBeGreaterThan(animCountBefore);

    // 5. CollectionView itemTap -> parameterized detail route + Reaction Bar CelebrationFx + Comment
    const cvAfterToggle = findCollectionViewPayload(mock)!;
    mock.emitValue(cvAfterToggle.nodeId, 'itemTap', '0');
    await settle(appRef);
    expect(router.url).toBe('/repos/NativeScript/NativeScript/issues/139');
    expect(collectAllTexts(hostContext.root).some((t) => t.includes('1 viewed'))).toBe(true);

    // Tap Heart reaction -> count increments (4 -> 5) and fires 90Hz CelebrationFx burst
    const animBeforeReact = mock.hostOps.filter((op) => op.opcode === Opcode.HOST_ANIM_SUBMIT).length;
    mock.tap(findByTestId(hostContext.root, 'reaction-heart')!.id);
    await settle(appRef);
    expect(
      mock.hostOps.filter((op) => op.opcode === Opcode.HOST_ANIM_SUBMIT).length,
    ).toBeGreaterThan(animBeforeReact + 5);

    // Post comment
    const commentInput = findByTestId(hostContext.root, 'detail-comment-input')!;
    mock.emitValue(commentInput.id, 'textChange', 'Verified 90Hz animations on Pixel 7!');
    await settle(appRef);
    mock.tap(findByTestId(hostContext.root, 'detail-comment-submit')!.id);
    await settle(appRef);
    expect(
      collectAllTexts(hostContext.root).some((t) =>
        t.includes('Verified 90Hz animations on Pixel 7!'),
      ),
    ).toBe(true);

    // Hardware Back returns to issues list
    expect(mock.pressBack()).toBe(true);
    await settle(appRef);
    expect(router.url.startsWith('/repos/NativeScript/NativeScript/issues')).toBe(true);

    // 6. Tap floating '+' FAB -> New Issue composer (Reactive Forms + CSS validation + canDeactivate Back guard)
    mock.tap(findByTestId(hostContext.root, 'issues-fab')!.id);
    await settle(appRef);
    expect(router.url).toBe('/repos/NativeScript/NativeScript/new-issue');

    const titleInput = findByTestId(hostContext.root, 'new-issue-title')!;
    const submitBtn = findByTestId(hostContext.root, 'new-issue-submit')!;
    expect(titleInput.opcode).toBe(OP_WIDGET_INPUT);

    mock.emitEvent(titleInput.id, 'focus');
    mock.emitValue(titleInput.id, 'textChange', 'Bug');
    mock.emitEvent(titleInput.id, 'blur');
    await settle(appRef);
    expect(titleInput.classes.has('ng-invalid')).toBe(true);
    expect(titleInput.classes.has('ng-touched')).toBe(true);
    expect(
      mock.widgetProps.get(
        `${WidgetOpcode.VIEW}:${titleInput.id}:${MASON_VIEW_STYLE_PROPS.BORDER_COLOR}`,
      ),
    ).toBe(0xf85149ff);

    // Disabled submit button ignores tap when invalid
    mock.tap(submitBtn.id);
    await settle(appRef);
    expect(router.url).toBe('/repos/NativeScript/NativeScript/new-issue');

    // Android Hardware Back fires canDeactivate -> Dialogs.confirm(false) cancels and preserves draft + history
    let confirmCalls = 0;
    let confirmDecision = false;
    setDialogAdapter({
      async alert() {},
      async confirm(opts) {
        confirmCalls++;
        expect(opts.title).toContain('Discard Issue Draft');
        return confirmDecision;
      },
      async prompt() {
        return { result: false, text: '' };
      },
      async action() {
        return '';
      },
    });

    expect(mock.pressBack()).toBe(true);
    await settle(appRef);
    expect(confirmCalls).toBe(1);
    expect(router.url).toBe('/repos/NativeScript/NativeScript/new-issue');

    // Second Back with confirm=true navigates cleanly back to issues list
    confirmDecision = true;
    expect(mock.pressBack()).toBe(true);
    await settle(appRef);
    expect(confirmCalls).toBe(2);
    expect(router.url.startsWith('/repos/NativeScript/NativeScript/issues')).toBe(true);

    // Re-enter composer, fill valid Reactive Form, create issue #143
    mock.tap(findByTestId(hostContext.root, 'tab-new-issue')!.id);
    await settle(appRef);
    const title2 = findByTestId(hostContext.root, 'new-issue-title')!;
    const body2 = findByTestId(hostContext.root, 'new-issue-body')!;
    const sw2 = findByTestId(hostContext.root, 'new-issue-priority-switch')!;
    const sl2 = findByTestId(hostContext.root, 'new-issue-severity-slider')!;
    const submit2 = findByTestId(hostContext.root, 'new-issue-submit')!;

    mock.emitValue(title2.id, 'textChange', 'Add Signal Forms interoperability');
    mock.emitValue(
      body2.id,
      'textChange',
      'Ensure ControlValueAccessor directives work seamlessly with signals.',
    );
    mock.emitValue(sw2.id, 'checkedChange', 'true');
    mock.emitValue(sl2.id, 'valueChange', '5');
    await settle(appRef);
    expect(collectAllTexts(hostContext.root).some((t) => t.includes('5/5 (P0 Critical)'))).toBe(true);

    confirmDecision = false;
    mock.tap(submit2.id);
    await settle(appRef);
    expect(router.url).toBe('/repos/NativeScript/NativeScript/issues/143');
    expect(collectAllTexts(hostContext.root).some((t) => t.includes('1 created'))).toBe(true);

    // Switching repos resets route-scoped RepoTriageSessionService
    await router.navigateByUrl('/repos/angular/angular/issues');
    await settle(appRef);
    expect(
      collectAllTexts(hostContext.root).some((t) => t.includes('0 viewed • 0 created • 0 triaged')),
    ).toBe(true);
    expect(findCollectionViewPayload(mock)!.items.length).toBe(3);

    hostContext.destroy();
  });

  it('supports 3-way Theme switcher, Settings PAT Reactive Form, and real HTTP interceptors (Bearer PAT, ETag 304, rate-limit headers, POST cache invalidation)', async () => {
    const requests: Array<{ url: string; method: string; headers: Record<string, string> }> = [];
    let getCount = 0;

    globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
      const url = String(input);
      const method = init?.method ?? 'GET';
      const headers = (init?.headers ?? {}) as Record<string, string>;
      requests.push({ url, method, headers });

      if (method === 'GET' && url.includes('/issues')) {
        getCount++;
        if (getCount === 1) {
          return {
            ok: true,
            status: 200,
            statusText: 'OK',
            url,
            headers: new Headers({
              etag: 'W/"issues-etag-1"',
              'x-ratelimit-limit': '5000',
              'x-ratelimit-remaining': '4998',
              'x-ratelimit-used': '2',
            }),
            text: async () =>
              JSON.stringify([
                {
                  id: 777,
                  number: 777,
                  title: 'Live API Issue from Mock Fetch',
                  body: 'Served through provideNativeScriptHttpClient + interceptors',
                  state: 'open',
                  user: {
                    login: 'octocat',
                    avatar_url: 'https://avatars.githubusercontent.com/u/583231?v=4',
                  },
                  labels: [{ name: 'live', color: '3fb950' }],
                  comments: 0,
                  created_at: '2026-12-23T00:00:00Z',
                  updated_at: '2026-12-23T00:00:00Z',
                },
              ]),
          } as unknown as Response;
        }
        if (headers['If-None-Match'] === 'W/"issues-etag-1"') {
          return {
            ok: false,
            status: 304,
            statusText: 'Not Modified',
            url,
            headers: new Headers({
              etag: 'W/"issues-etag-1"',
              'x-ratelimit-limit': '5000',
              'x-ratelimit-remaining': '4998',
              'x-ratelimit-used': '2',
            }),
            text: async () => '',
          } as unknown as Response;
        }
      }

      if (method === 'POST' && url.includes('/issues')) {
        return {
          ok: true,
          status: 201,
          statusText: 'Created',
          url,
          headers: new Headers({
            'x-ratelimit-limit': '5000',
            'x-ratelimit-remaining': '4997',
            'x-ratelimit-used': '3',
          }),
          text: async () =>
            JSON.stringify({
              id: 778,
              number: 778,
              title: 'Created via Live POST',
              body: 'Body text here',
              state: 'open',
              user: {
                login: 'pat-user',
                avatar_url: 'https://avatars.githubusercontent.com/u/583231?v=4',
              },
              labels: [{ name: 'bug', color: 'ef4444' }],
              comments: 0,
              created_at: '2026-12-23T01:00:00Z',
              updated_at: '2026-12-23T01:00:00Z',
            }),
        } as unknown as Response;
      }

      return {
        ok: true,
        status: 200,
        statusText: 'OK',
        url,
        headers: new Headers({
          'x-ratelimit-limit': '5000',
          'x-ratelimit-remaining': '4999',
        }),
        text: async () => '{}',
      } as unknown as Response;
    }) as typeof fetch;

    const mock = createMockAndroidHarness(412, 860);
    const hostContext = createNsHostContext({ androidRuntime: mock.bridge });

    const appRef = await bootstrapApplication(AppComponent, {
      hostContext,
      providers: [
        { provide: GITHUB_CLIENT_CONFIG, useValue: { offlineMode: true } },
        provideNativeScriptHttpClient(
          withInterceptors([
            githubAuthInterceptor,
            githubRateLimitInterceptor,
            githubEtagCacheInterceptor,
          ]),
        ),
        provideNativeScriptRouter(routes),
        provideZonelessChangeDetection(),
      ],
    });
    await settle(appRef);

    const router = appRef.injector.get(Router);
    const api = appRef.injector.get(GitHubApiService);
    const settings = appRef.injector.get(GitHubSettingsService);
    const rateLimit = appRef.injector.get(GitHubRateLimitService);
    const etagCache = appRef.injector.get(GitHubEtagCacheService);
    const theme = appRef.injector.get(ThemeService);

    // 1. Navigate to /settings via bottom tab and switch themes (Obsidian Dark -> Dim -> Light)
    mock.tap(findByTestId(hostContext.root, 'nav-settings')!.id);
    await settle(appRef);
    expect(router.url).toBe('/settings');
    expect(theme.mode()).toBe('dark');

    mock.tap(findByTestId(hostContext.root, 'theme-light')!.id);
    await settle(appRef);
    expect(theme.mode()).toBe('light');
    expect(theme.palette().canvas).toBe('#F6F8FA');

    mock.tap(findByTestId(hostContext.root, 'theme-dim')!.id);
    await settle(appRef);
    expect(theme.mode()).toBe('dim');
    expect(theme.palette().canvas).toBe('#1C2128');

    // Configure PAT + disable offline mode + perPage slider
    const patInput = findByTestId(hostContext.root, 'settings-pat-input')!;
    const offlineSwitch = findByTestId(hostContext.root, 'settings-offline-switch')!;
    const perPageSlider = findByTestId(hostContext.root, 'settings-per-page-slider')!;

    mock.emitValue(patInput.id, 'textChange', 'short');
    mock.emitEvent(patInput.id, 'blur');
    await settle(appRef);
    expect(collectAllTexts(hostContext.root).some((t) => t.includes('ghp_ / github_pat_'))).toBe(
      true,
    );

    mock.emitValue(patInput.id, 'textChange', 'ghp_nativescript_valid_token_2026');
    mock.emitValue(offlineSwitch.id, 'checkedChange', 'false');
    mock.emitValue(perPageSlider.id, 'valueChange', '40');
    await settle(appRef);
    mock.tap(findByTestId(hostContext.root, 'settings-save-btn')!.id);
    await settle(appRef);
    expect(settings.token()).toBe('ghp_nativescript_valid_token_2026');
    expect(settings.offlineMode()).toBe(false);
    expect(settings.defaultPerPage()).toBe(40);

    // 2. First GET attaches PAT Bearer header, tracks x-ratelimit-*, and caches ETag
    const first = await api.fetchIssues('NativeScript', 'NativeScript', { state: 'open' });
    expect(first.length).toBe(1);
    expect(first[0]!.title).toBe('Live API Issue from Mock Fetch');
    const firstIssueReq = requests.find((r) => r.url.includes('/issues') && r.method === 'GET')!;
    expect(firstIssueReq.headers['Authorization']).toBe(
      'Bearer ghp_nativescript_valid_token_2026',
    );
    expect(firstIssueReq.headers['Accept']).toBe('application/vnd.github+json');
    expect(rateLimit.limit()).toBe(5000);
    expect(rateLimit.remaining()).toBe(4998);
    expect(etagCache.entryCount()).toBe(1);
    expect(etagCache.cacheHits304()).toBe(0);

    // 3. Second GET sends If-None-Match -> 304 Not Modified -> serves cached body transparently
    const second = await api.fetchIssues('NativeScript', 'NativeScript', { state: 'open' });
    expect(second.length).toBe(1);
    expect(second[0]!.number).toBe(777);
    const secondIssueReq = requests.filter((r) => r.url.includes('/issues') && r.method === 'GET')[1]!;
    expect(secondIssueReq.headers['If-None-Match']).toBe('W/"issues-etag-1"');
    expect(etagCache.cacheHits304()).toBe(1);

    // 4. POST sends Content-Type: application/json + Bearer auth and invalidates repo ETag cache
    const created = await api.createIssue('NativeScript', 'NativeScript', {
      title: 'Created via Live POST',
      body: 'Body text here',
      labels: ['bug'],
      severity: 4,
      isHighPriority: false,
    });
    expect(created.number).toBe(778);
    const postReq = requests.find((r) => r.method === 'POST')!;
    expect(postReq.headers['Content-Type']).toBe('application/json');
    expect(postReq.headers['Authorization']).toBe('Bearer ghp_nativescript_valid_token_2026');
    expect(etagCache.entryCount()).toBe(0);
    expect(rateLimit.remaining()).toBe(4997);

    hostContext.destroy();
  });

  it('enforces strict PAT origin/path matching, clears ETag cache on PAT change, and scopes repo ETag prefix invalidation', async () => {
    const requests: Array<{ url: string; method: string; headers: Record<string, string> }> = [];

    globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
      const url = String(input);
      const method = init?.method ?? 'GET';
      const headers = (init?.headers ?? {}) as Record<string, string>;
      requests.push({ url, method, headers });

      if (method === 'GET' && url.includes('/repos/foo/bar-extra/')) {
        return {
          ok: true,
          status: 200,
          statusText: 'OK',
          url,
          headers: new Headers({ etag: 'W/"bar-extra-etag"' }),
          text: async () => JSON.stringify([]),
        } as unknown as Response;
      }

      if (method === 'GET' && url.includes('/repos/foo/bar/')) {
        return {
          ok: true,
          status: 200,
          statusText: 'OK',
          url,
          headers: new Headers({ etag: 'W/"bar-etag"' }),
          text: async () => JSON.stringify([]),
        } as unknown as Response;
      }

      if (method === 'POST' && url.includes('/repos/foo/bar/issues')) {
        return {
          ok: true,
          status: 201,
          statusText: 'Created',
          url,
          headers: new Headers(),
          text: async () =>
            JSON.stringify({
              id: 901,
              number: 901,
              title: 'Created in foo/bar',
              body: 'Body text',
              state: 'open',
              user: { login: 'octocat', avatar_url: 'https://avatars.githubusercontent.com/u/1?v=4' },
              labels: [],
              comments: 0,
              created_at: '2026-12-23T01:00:00Z',
              updated_at: '2026-12-23T01:00:00Z',
            }),
        } as unknown as Response;
      }

      return {
        ok: true,
        status: 200,
        statusText: 'OK',
        url,
        headers: new Headers({ etag: 'W/"generic-etag"' }),
        text: async () => JSON.stringify({ ok: true }),
      } as unknown as Response;
    }) as typeof fetch;

    const mock = createMockAndroidHarness(412, 860);
    const hostContext = createNsHostContext({ androidRuntime: mock.bridge });

    const appRef = await bootstrapApplication(AppComponent, {
      hostContext,
      providers: [
        {
          provide: GITHUB_CLIENT_CONFIG,
          useValue: {
            offlineMode: false,
            token: 'ghp_initial_secret_token_2026',
          },
        },
        provideNativeScriptHttpClient(
          withInterceptors([
            githubAuthInterceptor,
            githubRateLimitInterceptor,
            githubEtagCacheInterceptor,
          ]),
        ),
        provideNativeScriptRouter(routes),
        provideZonelessChangeDetection(),
      ],
    });
    await settle(appRef);

    const http = appRef.injector.get(HttpClient);
    const api = appRef.injector.get(GitHubApiService);
    const etagCache = appRef.injector.get(GitHubEtagCacheService);
    const settings = appRef.injector.get(GitHubSettingsService);

    // 1. PAT must NOT be attached to lookalike host prefix or invalid URL
    await firstValueFrom(http.get('https://api.github.com.evil.example/repos/a/b'));
    const evilReq = requests.find((r) => r.url === 'https://api.github.com.evil.example/repos/a/b')!;
    expect(evilReq.headers['Authorization']).toBeUndefined();
    expect(evilReq.headers['X-GitHub-Api-Version']).toBeUndefined();

    // Slash-delimited base pathname check for enterprise-style base URL
    settings.apiBaseUrl.set('https://ghe.example.com/api/v3');
    await firstValueFrom(http.get('https://ghe.example.com/api/v3-evil/repos/a/b'));
    await firstValueFrom(http.get('https://ghe.example.com/api/v3/repos/a/b'));
    const evilPathReq = requests.find(
      (r) => r.url === 'https://ghe.example.com/api/v3-evil/repos/a/b',
    )!;
    const goodPathReq = requests.find(
      (r) => r.url === 'https://ghe.example.com/api/v3/repos/a/b',
    )!;
    expect(evilPathReq.headers['Authorization']).toBeUndefined();
    expect(goodPathReq.headers['Authorization']).toBe('Bearer ghp_initial_secret_token_2026');
    settings.apiBaseUrl.set('https://api.github.com');

    // Invalid URL returns cleanly without attaching auth
    await firstValueFrom(http.get('/relative/untrusted-path'));
    const relReq = requests.find((r) => r.url === '/relative/untrusted-path')!;
    expect(relReq.headers['Authorization']).toBeUndefined();

    // 2. Mutating /repos/foo/bar MUST evict /repos/foo/bar/... but NOT /repos/foo/bar-extra/...
    etagCache.clear();
    await api.fetchIssues('foo', 'bar', { state: 'open' });
    await api.fetchIssues('foo', 'bar-extra', { state: 'open' });
    expect(etagCache.entryCount()).toBe(2);

    await api.createIssue('foo', 'bar', {
      title: 'Created in foo/bar',
      body: 'Mutation should only evict foo/bar',
      labels: [],
      severity: 3,
      isHighPriority: false,
    });
    expect(etagCache.entryCount()).toBe(1);
    expect(
      etagCache.get('https://api.github.com/repos/foo/bar-extra/issues?state=open&per_page=25'),
    ).toBeDefined();
    expect(
      etagCache.get('https://api.github.com/repos/foo/bar/issues?state=open&per_page=25'),
    ).toBeUndefined();

    // 3. ETag cache is cleared when PAT changes via Settings saveSettings() and clearToken()
    mock.tap(findByTestId(hostContext.root, 'nav-settings')!.id);
    await settle(appRef);
    const patInput = findByTestId(hostContext.root, 'settings-pat-input')!;
    mock.emitValue(patInput.id, 'textChange', 'ghp_rotated_secret_token_9999');
    await settle(appRef);
    mock.tap(findByTestId(hostContext.root, 'settings-save-btn')!.id);
    await settle(appRef);
    expect(settings.token()).toBe('ghp_rotated_secret_token_9999');
    expect(etagCache.entryCount()).toBe(0);

    // Re-populate cache under new token, then verify Clear PAT clears cache
    await api.fetchIssues('foo', 'bar-extra', { state: 'open' });
    expect(etagCache.entryCount()).toBe(1);
    mock.tap(findByTestId(hostContext.root, 'settings-clear-pat')!.id);
    await settle(appRef);
    expect(settings.token()).toBe('');
    expect(etagCache.entryCount()).toBe(0);

    hostContext.destroy();
  });

  it('syncs live issues for toggleIssueState, surfaces live mutation failures, and guards against stale out-of-order issue list loads', async () => {
    let failMutations = false;
    let resolveFirstFetch: ((res: Response) => void) | null = null;
    let resolveSecondFetch: ((res: Response) => void) | null = null;
    let raceMode = false;

    const makeIssue = (num: number, title: string, state: 'open' | 'closed') => ({
      id: 5000 + num,
      number: num,
      title,
      body: `Body for #${num}`,
      state,
      user: { login: 'octocat', avatar_url: 'https://avatars.githubusercontent.com/u/1?v=4' },
      labels: [{ name: 'bug', color: 'ef4444' }],
      comments: 0,
      created_at: '2026-12-23T00:00:00Z',
      updated_at: '2026-12-23T00:00:00Z',
    });

    globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
      const url = String(input);
      const method = init?.method ?? 'GET';

      if (raceMode && method === 'GET' && url.includes('/repos/NativeScript/NativeScript/issues')) {
        if (url.includes('state=closed')) {
          return await new Promise<Response>((resolve) => {
            resolveSecondFetch = resolve;
          });
        }
        return await new Promise<Response>((resolve) => {
          resolveFirstFetch = resolve;
        });
      }

      if (method === 'GET' && url.includes('/repos/acme/live-repo/issues')) {
        return {
          ok: true,
          status: 200,
          statusText: 'OK',
          url,
          headers: new Headers(),
          text: async () => JSON.stringify([makeIssue(42, 'Closed Live Issue', 'closed')]),
        } as unknown as Response;
      }

      if (method === 'PATCH' && url.includes('/repos/acme/live-repo/issues/42')) {
        if (failMutations) {
          return {
            ok: false,
            status: 500,
            statusText: 'Internal Server Error',
            url,
            headers: new Headers(),
            text: async () => JSON.stringify({ message: 'Server exploded' }),
          } as unknown as Response;
        }
        return {
          ok: true,
          status: 200,
          statusText: 'OK',
          url,
          headers: new Headers(),
          text: async () => JSON.stringify(makeIssue(42, 'Closed Live Issue', 'open')),
        } as unknown as Response;
      }

      if (method === 'POST' && url.includes('/repos/acme/live-repo/issues')) {
        return {
          ok: false,
          status: 403,
          statusText: 'Forbidden',
          url,
          headers: new Headers(),
          text: async () => JSON.stringify({ message: 'Resource not accessible by PAT' }),
        } as unknown as Response;
      }

      return {
        ok: true,
        status: 200,
        statusText: 'OK',
        url,
        headers: new Headers(),
        text: async () => JSON.stringify([]),
      } as unknown as Response;
    }) as typeof fetch;

    const mock = createMockAndroidHarness(412, 860);
    const hostContext = createNsHostContext({ androidRuntime: mock.bridge });

    const appRef = await bootstrapApplication(AppComponent, {
      hostContext,
      providers: [
        {
          provide: GITHUB_CLIENT_CONFIG,
          useValue: {
            offlineMode: false,
            token: 'ghp_live_mutation_test_token_2026',
            etagEnabled: false,
          },
        },
        provideNativeScriptHttpClient(
          withInterceptors([
            githubAuthInterceptor,
            githubRateLimitInterceptor,
            githubEtagCacheInterceptor,
          ]),
        ),
        provideNativeScriptRouter(routes),
        provideZonelessChangeDetection(),
      ],
    });
    await settle(appRef);

    const api = appRef.injector.get(GitHubApiService);
    const router = appRef.injector.get(Router);

    // 1. Live closed fetch syncs into localIssues so toggleIssueState works on non-fixture repo
    const fetched = await api.fetchIssues('acme', 'live-repo', { state: 'closed', label: 'bug' });
    expect(fetched.length).toBe(1);
    expect(fetched[0]!.number).toBe(42);

    const toggled = await api.toggleIssueState('acme', 'live-repo', 42);
    expect(toggled).not.toBeNull();
    expect(toggled!.state).toBe('open');

    // 2. Live PATCH/POST failures surface errors instead of fabricating/mutating local state
    failMutations = true;
    await expect(api.toggleIssueState('acme', 'live-repo', 42)).rejects.toThrow();
    expect(api.lastError()).toBeTruthy();

    await expect(
      api.createIssue('acme', 'live-repo', {
        title: 'Should not fabricate',
        body: 'Live POST failure must surface error',
        labels: ['bug'],
        severity: 4,
        isHighPriority: false,
      }),
    ).rejects.toThrow();
    expect(api.lastError()).toBeTruthy();

    // 3. Stale out-of-order async issue loads do not overwrite newer filter results
    raceMode = true;
    await router.navigateByUrl('/repos/NativeScript/NativeScript/issues?state=open');
    await settle(appRef);
    expect(resolveFirstFetch).not.toBeNull();

    // Trigger newer filter before the first request resolves
    await router.navigateByUrl('/repos/NativeScript/NativeScript/issues?state=closed');
    await settle(appRef);
    expect(resolveSecondFetch).not.toBeNull();

    // Resolve newer (closed) request first
    resolveSecondFetch!({
      ok: true,
      status: 200,
      statusText: 'OK',
      url: 'https://api.github.com/repos/NativeScript/NativeScript/issues?state=closed',
      headers: new Headers(),
      text: async () => JSON.stringify([makeIssue(202, 'Fresh Closed Result', 'closed')]),
    } as unknown as Response);
    await settle(appRef);

    expect(findCollectionViewPayload(mock)!.items.map((i) => i['title'])).toEqual([
      'Fresh Closed Result',
    ]);

    // Now resolve the older (open) request late — it MUST be ignored
    resolveFirstFetch!({
      ok: true,
      status: 200,
      statusText: 'OK',
      url: 'https://api.github.com/repos/NativeScript/NativeScript/issues?state=open',
      headers: new Headers(),
      text: async () => JSON.stringify([makeIssue(101, 'Stale Open Result', 'open')]),
    } as unknown as Response);
    await settle(appRef);

    expect(findCollectionViewPayload(mock)!.items.map((i) => i['title'])).toEqual([
      'Fresh Closed Result',
    ]);

    hostContext.destroy();
  });

  it('fetches live NativeScript/NativeScript issues and comments over Android V8 NsHttpHelper when globalThis.fetch is unavailable', async () => {
    const g = globalThis as Record<string, unknown>;
    const origOrg = g['org'];
    const nativeCalls: Array<{ url: string; method: string; headers: Record<string, string> }> = [];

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
              _bodyBuf: Uint8Array | null,
              _bodyLen: number,
              _timeoutMs: number,
              _followRedirects: boolean,
              _decodeUtf8: boolean,
              cb: FakeDirectCallback,
            ) {
              const headers = headersJson
                ? (JSON.parse(headersJson) as Record<string, string>)
                : {};
              nativeCalls.push({ url, method, headers });

              const baseHeaders = JSON.stringify({
                'x-ratelimit-limit': '60',
                'x-ratelimit-remaining': '55',
                'x-ratelimit-used': '5',
                etag: 'W/"ns-live-1"',
              });

              if (url.includes('/repos/NativeScript/NativeScript/issues/10924/comments')) {
                cb.impl.onResponse(
                  200,
                  baseHeaders,
                  null,
                  JSON.stringify([
                    {
                      id: 8801,
                      body: 'Confirmed live from GitHub REST API on Android V8!',
                      user: {
                        login: 'rigor789',
                        avatar_url: 'https://avatars.githubusercontent.com/u/879060?v=4',
                      },
                      created_at: '2026-12-23T12:00:00Z',
                    },
                  ]),
                  null,
                );
                return;
              }

              if (url.includes('/repos/NativeScript/NativeScript/issues/10924')) {
                cb.impl.onResponse(
                  200,
                  baseHeaders,
                  null,
                  JSON.stringify({
                    id: 109240,
                    number: 10924,
                    title: 'feat(android): support Android 16 edge-to-edge insets',
                    body: 'Real live NativeScript issue body.',
                    state: 'open',
                    user: {
                      login: 'NathanWalker',
                      avatar_url: 'https://avatars.githubusercontent.com/u/457187?v=4',
                    },
                    labels: [{ name: 'android', color: '3ddc84' }],
                    comments: 1,
                    created_at: '2026-12-22T10:00:00Z',
                    updated_at: '2026-12-23T11:30:00Z',
                    reactions: { '+1': 9, heart: 4, rocket: 2, eyes: 3 },
                  }),
                  null,
                );
                return;
              }

              if (url.includes('/repos/NativeScript/NativeScript/issues')) {
                cb.impl.onResponse(
                  200,
                  baseHeaders,
                  null,
                  JSON.stringify([
                    {
                      id: 109250,
                      number: 10925,
                      title: 'chore: PR that must be filtered out',
                      body: 'Pull request',
                      state: 'open',
                      pull_request: { url: 'https://api.github.com/repos/NativeScript/NativeScript/pulls/10925' },
                      user: { login: 'bot', avatar_url: 'https://avatars.githubusercontent.com/u/1?v=4' },
                      labels: [],
                      comments: 0,
                      created_at: '2026-12-23T12:00:00Z',
                      updated_at: '2026-12-23T12:00:00Z',
                    },
                    {
                      id: 109240,
                      number: 10924,
                      title: 'feat(android): support Android 16 edge-to-edge insets',
                      body: 'Real live NativeScript issue body.',
                      state: 'open',
                      user: {
                        login: 'NathanWalker',
                        avatar_url: 'https://avatars.githubusercontent.com/u/457187?v=4',
                      },
                      labels: [{ name: 'android', color: '3ddc84' }],
                      comments: 1,
                      created_at: '2026-12-22T10:00:00Z',
                      updated_at: '2026-12-23T11:30:00Z',
                      reactions: { '+1': 9, heart: 4, rocket: 2, eyes: 3 },
                    },
                  ]),
                  null,
                );
                return;
              }

              const repoMatch = /\/repos\/NativeScript\/([^/?#]+)$/.exec(url);
              const repoName = repoMatch?.[1] ?? 'NativeScript';
              cb.impl.onResponse(
                200,
                baseHeaders,
                null,
                JSON.stringify({
                  id: 3000 + repoName.length,
                  owner: {
                    login: 'NativeScript',
                    avatar_url: 'https://avatars.githubusercontent.com/u/7392261?v=4',
                  },
                  name: repoName,
                  full_name: `NativeScript/${repoName}`,
                  description: `Live GitHub repo NativeScript/${repoName}`,
                  language: 'TypeScript',
                  stargazers_count: repoName === 'NativeScript' ? 24910 : 650,
                  forks_count: 1750,
                  open_issues_count: repoName === 'NativeScript' ? 512 : 48,
                  default_branch: 'main',
                  updated_at: '2026-12-23T12:00:00Z',
                  topics: ['nativescript'],
                }),
                null,
              );
            },
          },
        },
      },
    };

    try {
      const mock = createMockAndroidHarness(412, 860);
      const hostContext = createNsHostContext({ androidRuntime: mock.bridge });

      const appRef = await bootstrapApplication(AppComponent, {
        hostContext,
        providers: [
          { provide: GITHUB_CLIENT_CONFIG, useValue: { offlineMode: false } },
          provideNativeScriptHttpClient(
            withInterceptors([
              githubAuthInterceptor,
              githubRateLimitInterceptor,
              githubEtagCacheInterceptor,
            ]),
          ),
          provideNativeScriptRouter(routes),
          provideZonelessChangeDetection(),
        ],
      });
      await settle(appRef);

      const api = appRef.injector.get(GitHubApiService);
      expect(api.dataSource()).toBe('live');

      const issuesReq = nativeCalls.find((c) =>
        c.url.includes('/repos/NativeScript/NativeScript/issues?state=open&per_page=20'),
      );
      expect(issuesReq).toBeDefined();
      expect(issuesReq!.headers['User-Agent']).toBe('NativeScript-GitHub-Angular/1.0');
      expect(issuesReq!.headers['Accept']).toBe('application/vnd.github+json');

      const homeTexts = collectAllTexts(hostContext.root);
      expect(homeTexts.some((t) => t.trim() === 'LIVE')).toBe(true);
      expect(homeTexts.some((t) => t.includes('55/60 quota'))).toBe(true);
      expect(
        homeTexts.some((t) => t.includes('feat(android): support Android 16 edge-to-edge insets')),
      ).toBe(true);
      expect(homeTexts.some((t) => t.includes('PR that must be filtered out'))).toBe(false);

      // Tap the live issue from Home -> opens Issue Detail & fetches live comments + normalized reactions
      const liveCard = findByTestId(hostContext.root, 'queue-issue-10924');
      expect(liveCard).not.toBeNull();
      mock.tap(liveCard!.id);
      await settle(appRef);

      const detailTexts = collectAllTexts(hostContext.root);
      expect(
        detailTexts.some((t) => t.includes('Confirmed live from GitHub REST API on Android V8!')),
      ).toBe(true);
      expect(detailTexts.some((t) => t.includes('9'))).toBe(true);

      hostContext.destroy();
    } finally {
      g['org'] = origOrg;
    }
  });

  it('exercises extreme polish native widgets: FormattedString spans + spanTap, multiline ns/TextView, ns/WebView Fragment, 0xA8 doubleTap/longPress -> ns/BottomSheet, and boxShadow elevation', async () => {
    const mock = createMockAndroidHarness(412, 860);
    const hostContext = createNsHostContext({ androidRuntime: mock.bridge });

    const appRef = await bootstrapApplication(AppComponent, {
      hostContext,
      providers: [
        { provide: GITHUB_CLIENT_CONFIG, useValue: { offlineMode: true } },
        provideNativeScriptHttpClient(
          withInterceptors([
            githubAuthInterceptor,
            githubRateLimitInterceptor,
            githubEtagCacheInterceptor,
          ]),
        ),
        provideNativeScriptRouter(routes),
        provideZonelessChangeDetection(),
      ],
    });
    await settle(appRef);

    const router = appRef.injector.get(Router);

    // 1. Open NativeScript/NativeScript issues list
    mock.tap(findByTestId(hostContext.root, 'pinned-repo-nativescript')!.id);
    await settle(appRef);
    expect(router.url).toBe('/repos/NativeScript/NativeScript/issues');

    // Verify 0xA8 gesture recognizers (doubleTap + longPress) attached to issue card #142
    const card142 = findByTestId(hostContext.root, 'issue-card-142')!;
    expect(
      mock.widgetProps.has(
        `${GESTURES_WIDGET_OPCODE}:${card142.id}:${GestureProp.ENABLE_RECOGNIZER}`,
      ),
    ).toBe(true);

    // 2. Dispatch native 0xA8 longPress -> opens real native "ns/BottomSheet"
    mock.emitValue(
      card142.id,
      'gesture',
      JSON.stringify({ type: 3, name: 'longPress', state: 3, x: 180, y: 240, timestamp: 100 }),
    );
    await settle(appRef);

    const sheetActionsEntry = [...mock.widgetStrings.entries()].find(
      ([k]) =>
        k.startsWith(`${WidgetOpcode.DYNAMIC}:`) &&
        k.endsWith(`:${BottomSheetWidget.propIds.actionsJson}`),
    );
    expect(sheetActionsEntry).toBeDefined();
    const sheetNodeId = Number(sheetActionsEntry![0].split(':')[1]);
    const sheetActions = JSON.parse(sheetActionsEntry![1]) as Array<{ id: string; title: string }>;
    expect(sheetActions.some((a) => a.id === 'open-detail')).toBe(true);
    expect(sheetActions.some((a) => a.id === 'open-github')).toBe(true);
    expect(sheetActions.some((a) => a.id === 'toggle-state')).toBe(true);

    // Tap 'open-detail' action on native BottomSheet -> navigates to Issue #142 Detail
    mock.emitValue(sheetNodeId, 'actionTap', 'open-detail');
    await settle(appRef);
    expect(router.url).toBe('/repos/NativeScript/NativeScript/issues/142');

    // 3. Verify FormattedString rich text (OP_WIDGET_TEXT propId=120) was written for issue body & comments
    const richBodyHost = findByTestId(hostContext.root, 'detail-rich-body')!;
    const richBodySpanNode = richBodyHost.children[0]!;
    const formattedJson = mock.widgetStrings.get(
      `${WidgetOpcode.TEXT}:${richBodySpanNode.id}:${FORMATTED_STRING_PROP_ID}`,
    );
    expect(formattedJson).toBeDefined();
    const parsedSpans = JSON.parse(formattedJson!) as Array<{ t: string; c?: string }>;
    expect(parsedSpans.length).toBeGreaterThan(0);
    expect(parsedSpans.map((s) => s.t).join('')).toContain('Reactive Forms');

    // Clicking a spanTap link ("issue:139") navigates to #139; clicking "Open on GitHub" pushes ns/WebView Fragment!
    mock.emitValue(richBodySpanNode.id, SPAN_TAP_EVENT, 'issue:139');
    await settle(appRef);
    expect(router.url).toBe('/repos/NativeScript/NativeScript/issues/139');

    // 4. Tap "Open on GitHub" -> pushes IssueWebViewComponent with real "ns/WebView" src
    mock.tap(findByTestId(hostContext.root, 'detail-open-github')!.id);
    await settle(appRef);
    expect(router.url).toBe('/repos/NativeScript/NativeScript/issues/139/web');
    const webViewSrcEntry = [...mock.widgetStrings.entries()].find(
      ([k, v]) =>
        k.startsWith(`${WidgetOpcode.DYNAMIC}:`) &&
        k.endsWith(`:${WebViewWidget.propIds.src}`) &&
        v.startsWith('https://github.com/'),
    );
    expect(webViewSrcEntry).toBeDefined();
    expect(webViewSrcEntry![1]).toBe('https://github.com/NativeScript/NativeScript/issues/139');

    // Hardware Back returns from WebView Fragment -> Issue #139 Detail
    expect(mock.pressBack()).toBe(true);
    await settle(appRef);
    expect(router.url).toBe('/repos/NativeScript/NativeScript/issues/139');

    // Return to Issues List and verify 0xA8 doubleTap quick-toggles issue #142
    expect(mock.pressBack()).toBe(true);
    await settle(appRef);
    expect(mock.pressBack()).toBe(true);
    await settle(appRef);
    expect(router.url).toBe('/repos/NativeScript/NativeScript/issues');

    const card142Again = findByTestId(hostContext.root, 'issue-card-142')!;
    mock.emitValue(
      card142Again.id,
      'gesture',
      JSON.stringify({ type: 2, name: 'doubleTap', state: 3, x: 180, y: 240, timestamp: 200 }),
    );
    await settle(appRef);
    expect(findCollectionViewPayload(mock)!.items.length).toBe(5);
    expect(collectAllTexts(hostContext.root).some((t) => t.includes('1 triaged'))).toBe(true);

    // 5. Open New Issue composer -> verify multiline "ns/TextView" widget is mounted and bound
    mock.tap(findByTestId(hostContext.root, 'issues-fab')!.id);
    await settle(appRef);
    const textViewHintEntry = [...mock.widgetStrings.entries()].find(
      ([k, v]) =>
        k.startsWith(`${WidgetOpcode.DYNAMIC}:`) &&
        k.endsWith(`:${TextViewWidget.propIds.hint}`) &&
        v.includes('Repro steps'),
    );
    expect(textViewHintEntry).toBeDefined();

    // 6. Verify restored boxShadow elevation prop was forwarded onto MasonKit cards/FAB
    const boxShadowEntries = [...mock.widgetStrings.entries()].filter(([k]) =>
      k.endsWith(`:${MASON_VIEW_STYLE_PROPS.BOX_SHADOW}`),
    );
    expect(boxShadowEntries.length).toBeGreaterThan(0);

    hostContext.destroy();
  });
});
