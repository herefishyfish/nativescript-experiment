import {
  StyleProp,
  StyleUnit,
  appendChild,
  destroyNode,
  setStyleF32,
} from '@ns-experiment/kernel';
import {
  ActionBarController,
  FragmentHostController,
  NavBackCoordinator,
  NavigationStackController,
  getStackAnimationEngine,
  isNativeFragmentHostAvailable,
  type NavStackEntry,
  type NavTransitionType,
} from '@ns-experiment/widget-navigation';
import {
  Observable,
  fromObject,
  getCompiledModuleAssets,
  resolveXmlModule,
  type MountedXmlTree,
  type NsXmlHostContext,
  type PropertyChangeData,
  type XmlNavigatedData,
} from '@ns-experiment/xml';
import {
  goBackFromEvent,
  registerPageCleanup,
  runPageCleanup,
} from '../../shared/page-helpers.js';

type ActionBarStyle = 'elevated' | 'accent' | 'compact';
type ChromeMode = 'native' | 'xml';
type NavScreenRoute = 'root' | 'detail' | 'settings';

interface NavScreenParams {
  readonly level: number;
  readonly title: string;
  readonly subtitle: string;
  readonly accentColor: string;
}

interface MountedScreenRecord {
  readonly entryKey: string;
  readonly tree: MountedXmlTree;
  readonly vm: Observable;
  readonly actionBar: ActionBarController | null;
}

const MODULE_NAME = 'demos/navigation/navigation-page';

const CHROME_MODES: readonly { label: string; value: ChromeMode }[] = [
  { label: 'Native Toolbar', value: 'native' },
  { label: 'XML ActionBar', value: 'xml' },
];

const ACTION_BAR_STYLES: readonly {
  label: string;
  value: ActionBarStyle;
  badge: string;
  bg: string;
  tint: string;
  elevation: number;
  height: number;
}[] = [
  {
    label: 'Elevated',
    value: 'elevated',
    badge: 'Elev',
    bg: '#1E293B',
    tint: '#38BDF8',
    elevation: 6,
    height: 58,
  },
  {
    label: 'Accent',
    value: 'accent',
    badge: 'Brand',
    bg: '#4C1D95',
    tint: '#F8FAFC',
    elevation: 4,
    height: 58,
  },
  {
    label: 'Compact',
    value: 'compact',
    badge: 'Flat',
    bg: '#0B1220',
    tint: '#CBD5E1',
    elevation: 0,
    height: 48,
  },
];

const TRANSITION_ROW_1: readonly { label: string; value: NavTransitionType }[] = [
  { label: 'M3 Axis X', value: 'shared-axis-x' },
  { label: 'Slide', value: 'slide' },
  { label: 'Modal', value: 'modal' },
];

const TRANSITION_ROW_2: readonly { label: string; value: NavTransitionType }[] = [
  { label: 'Fade', value: 'fade-through' },
  { label: 'M3 Zoom Z', value: 'shared-axis-z' },
  { label: 'None', value: 'none' },
];

const STACK_SCREEN_XML = `
<div class="nav-screen" testId="{{ screenTestId }}">
  <div
    id="native-toolbar-slot"
    class="native-toolbar-slot {{ actionBarStyle === 'compact' ? 'native-toolbar-compact' : '' }}"
    display="{{ chromeMode === 'native' ? 'flex' : 'none' }}"
    testId="{{ nativeToolbarSlotTestId }}"
  />

  <ActionBar
    class="ns-action-bar bar-{{ actionBarStyle }}"
    if="{{ chromeMode === 'xml' }}"
    testId="{{ actionBarTestId }}"
  >
    <NavigationButton
      class="nav-back-btn"
      if="{{ canPop }}"
      testId="{{ backBtnTestId }}"
      tap="popScreen"
      text="‹ Back"
    />
    <div class="ab-title-col">
      <Label
        class="ab-title"
        maxLines="1"
        role="header"
        accessibilityHeading="true"
        text="{{ title }}"
      />
      <Label class="ab-subtitle" maxLines="1" text="{{ subtitle }}" />
    </div>
    <ActionItem
      class="action-item"
      testId="{{ styleItemTestId }}"
      tap="cycleActionBarStyle"
      text="{{ styleBadge }}"
    />
    <ActionItem
      class="action-item action-item-primary"
      testId="{{ nextItemTestId }}"
      tap="pushNext"
      text="{{ nextActionLabel }}"
    />
  </ActionBar>

  <Scroll class="screen-scroll" orientation="vertical">
    <main class="screen-body">
      <section class="card inspector-card" testId="{{ inspectorTestId }}">
        <Label class="section-label" text="{{ engineHeader }}" />
        <Label class="inspector-primary" text="{{ stackSummary }}" />
        <Label class="inspector-meta" text="{{ animSummary }}" />
        <Label class="inspector-trail" maxLines="1" text="{{ breadcrumb }}" />
      </section>

      <section class="card state-card" testId="{{ stateCardTestId }}">
        <Label class="section-label" text="PRESERVED PAGE STATE (KEPT MOUNTED UNDER STACK)" />
        <div class="counter-row">
          <Label class="counter-val" testId="{{ countLabelTestId }}" text="Page Counter: {{ localCount }}" />
          <Button class="counter-btn" testId="{{ decBtnTestId }}" tap="bumpCount(-1)" text="-1" />
          <Button class="counter-btn counter-btn-accent" testId="{{ incBtnTestId }}" tap="bumpCount(1)" text="+1" />
        </div>
        <TextField
          class="note-input"
          testId="{{ noteInputTestId }}"
          hint="Type a note preserved across push/pop..."
          text="{{ localNote }}"
          aria-label="Preserved screen note"
        />
        <Label class="note-preview" maxLines="1" text="Saved Note: {{ localNoteDisplay }}" />
      </section>

      <section class="block">
        <Label class="section-label" text="ACTIONBAR CHROME (NATIVE ANDROID TOOLBAR / XML)" />
        <Repeater class="chip-row" items="{{ chromeModeOptions }}">
          <Repeater.itemTemplate>
            <div
              class="chip chip-emerald {{ value === $parent.chromeMode ? 'active' : '' }}"
              role="button"
              testId="{{ 'chrome-' + value + '-' + $parent.routeTag }}"
              tap="setChromeMode(value)"
            >
              <Label class="chip-label" text="{{ label }}" />
            </div>
          </Repeater.itemTemplate>
        </Repeater>
        <Repeater class="chip-row" items="{{ actionBarStyleOptions }}">
          <Repeater.itemTemplate>
            <div
              class="chip {{ value === $parent.actionBarStyle ? 'active' : '' }}"
              role="button"
              testId="{{ 'ab-style-' + value + '-' + $parent.routeTag }}"
              tap="setActionBarStyle(value)"
            >
              <Label class="chip-label" text="{{ label }}" />
            </div>
          </Repeater.itemTemplate>
        </Repeater>
      </section>

      <section class="block">
        <Label class="section-label" text="TRANSITION (MATERIAL 3 + CUPERTINO)" />
        <Repeater class="chip-row" items="{{ transitionRow1 }}">
          <Repeater.itemTemplate>
            <div
              class="chip chip-cyan {{ value === $parent.selectedTransition ? 'active' : '' }}"
              role="button"
              testId="{{ 'trans-' + value + '-' + $parent.routeTag }}"
              tap="setTransition(value)"
            >
              <Label class="chip-label" text="{{ label }}" />
            </div>
          </Repeater.itemTemplate>
        </Repeater>
        <Repeater class="chip-row" items="{{ transitionRow2 }}">
          <Repeater.itemTemplate>
            <div
              class="chip chip-cyan {{ value === $parent.selectedTransition ? 'active' : '' }}"
              role="button"
              testId="{{ 'trans-' + value + '-' + $parent.routeTag }}"
              tap="setTransition(value)"
            >
              <Label class="chip-label" text="{{ label }}" />
            </div>
          </Repeater.itemTemplate>
        </Repeater>
      </section>

      <section class="block">
        <Label class="section-label" text="STACK OPERATIONS" />
        <div class="action-grid">
          <Button
            class="nav-btn btn-push"
            testId="{{ pushBtnTestId }}"
            tap="pushNext"
            text="{{ pushButtonLabel }}"
          />
          <Button
            class="nav-btn btn-pop"
            testId="{{ popBtnTestId }}"
            tap="popScreen"
            text="Pop (Back)"
          />
          <Button
            class="nav-btn btn-root"
            testId="{{ popRootBtnTestId }}"
            tap="popAllToRoot"
            text="Pop to Root"
          />
          <Button
            class="nav-btn btn-clear"
            testId="{{ clearBtnTestId }}"
            tap="clearStackHistory"
            text="Clear History"
          />
        </div>
      </section>
    </main>
  </Scroll>
</div>
`;

const pageBackSyncs = new WeakMap<object, () => void>();

function getStyleConfig(style: ActionBarStyle) {
  return ACTION_BAR_STYLES.find((s) => s.value === style) ?? ACTION_BAR_STYLES[0]!;
}

function nextRouteFor(entry: NavStackEntry<NavScreenParams>): {
  route: NavScreenRoute;
  params: NavScreenParams;
} {
  const nextLevel = entry.params.level + 1;
  if (entry.route === 'root') {
    return {
      route: 'detail',
      params: {
        level: nextLevel,
        title: `Detail #${nextLevel}`,
        subtitle: `Pushed over ${entry.params.title} • Level ${nextLevel}`,
        accentColor: '#0984E3',
      },
    };
  }
  if (entry.route === 'detail') {
    return {
      route: 'settings',
      params: {
        level: nextLevel,
        title: `Settings #${nextLevel}`,
        subtitle: `Sub-detail sheet • Level ${nextLevel}`,
        accentColor: '#00B894',
      },
    };
  }
  return {
    route: 'detail',
    params: {
      level: nextLevel,
      title: `Detail #${nextLevel}`,
      subtitle: `Deep stack page • Level ${nextLevel}`,
      accentColor: '#E84393',
    },
  };
}

export const onBack = goBackFromEvent;

export function onNavigatedTo(args: XmlNavigatedData): void {
  const sync = pageBackSyncs.get(args.page);
  if (sync) {
    queueMicrotask(sync);
  }
}

export function onNavigatingTo(args: XmlNavigatedData): void {
  const { page } = args;
  const host = page.host?.kernel ? (page.host as NsXmlHostContext) : null;

  const viewportEl = page.getViewById('stack-viewport');
  if (!host || !viewportEl) return;
  const activeHost = host;
  const activeViewport = viewportEl;

  let chromeMode: ChromeMode = 'native';
  let actionBarStyle: ActionBarStyle = 'elevated';
  let selectedTransition: NavTransitionType = 'shared-axis-x';
  let lastAnimStatus = 'Ready (0 transitions)';
  let transitionCount = 0;
  let osFragmentPopCount = 0;

  const mod = resolveXmlModule(MODULE_NAME);
  const screenStylesheet = mod ? getCompiledModuleAssets(mod, MODULE_NAME).stylesheet : null;

  const mountedScreens = new Map<string, MountedScreenRecord>();
  const engine = getStackAnimationEngine(activeHost);

  const useFragmentHost =
    typeof activeHost.androidRuntime?.hasFragmentHostSupport === 'function' &&
    isNativeFragmentHostAvailable(activeHost);
  let fragmentHost: FragmentHostController | null = null;
  let unsubFragPop: (() => void) | null = null;
  let unsubFragActive: (() => void) | null = null;

  if (useFragmentHost) {
    fragmentHost = new FragmentHostController(activeHost.kernel, {
      backgroundColor: '#0F172A',
      flush: () => {
        activeHost.flush();
      },
      registerNodeValueListener: (id, cb) => activeHost.registerNodeValueListener(id, cb),
    });
    setStyleF32(activeHost.kernel, fragmentHost.nodeId, StyleProp.WIDTH, 100, StyleUnit.PERCENT);
    setStyleF32(activeHost.kernel, fragmentHost.nodeId, StyleProp.HEIGHT, 100, StyleUnit.PERCENT);
    appendChild(activeHost.kernel, activeViewport.id, fragmentHost.nodeId);

    unsubFragPop = fragmentHost.onFragmentPop((ev) => {
      osFragmentPopCount += 1;
      lastAnimStatus = `OS Fragment pop #${osFragmentPopCount} (backStack=${ev.backStackCount})`;
    });
    unsubFragActive = fragmentHost.onFragmentActive((ev) => {
      lastAnimStatus = `Fragment active: ${ev.key} (backStack=${ev.backStackCount})`;
      syncAllScreens();
    });
  }

  const destroyScreenRecord = (rec: MountedScreenRecord): void => {
    if (rec.actionBar) {
      rec.actionBar.dispose();
      destroyNode(activeHost.kernel, rec.actionBar.nodeId);
    }
    rec.tree.destroy();
  };

  const stack = new NavigationStackController<NavScreenParams>({
    initialEntry: {
      key: 'screen-root',
      route: 'root',
      params: {
        level: 1,
        title: 'Root Page',
        subtitle: 'Stack Level 1 • Native ActionBar',
        accentColor: '#6C5CE7',
      },
      transition: 'none',
    },
    defaultTransition: 'shared-axis-x',
    minDepth: 1,
    fragmentHost,
    animation: {
      engine,
      host: activeHost,
      viewport: () => activeHost.viewport,
      flush: () => {
        activeHost.flush();
      },
      immediate: false,
      fallbackTimeoutMs: 420,
    },
    onTransitionStart: (ctx) => {
      transitionCount += 1;
      const modeLabel = stack.isFragmentBacked ? 'AndroidX Fragment' : 'NSA1';
      const secondaryNote =
        (ctx.transition === 'slide' || ctx.transition === 'shared-axis-x') && ctx.secondaryEntry
          ? ' + parallax'
          : '';
      lastAnimStatus = `#${transitionCount} ${ctx.direction} (${ctx.transition}${secondaryNote}) ${modeLabel}`;
    },
    onEntryUnmount: (entry) => {
      const rec = mountedScreens.get(entry.key);
      if (rec) {
        mountedScreens.delete(entry.key);
        destroyScreenRecord(rec);
        activeHost.flush();
      }
    },
  });

  const backCoordinator = new NavBackCoordinator(null);
  // Base fallback: return to Demos gallery when inner stack is at root.
  // When fragment-backed AND depth > 1, BOTH interceptors are inactive so
  // host.setBackHandler(null) yields hardware Back directly to AndroidX FragmentManager 1.8+
  // for real OS-level Predictive Back scrubbing!
  backCoordinator.register(
    () => {
      if (page.frame.canGoBack()) {
        page.frame.goBack();
        return true;
      }
      return false;
    },
    {
      priority: 0,
      isActive: () => !stack.canGoBack && page.frame.canGoBack(),
    },
  );
  // Non-fragment stack mode: pop inner JS stack before leaving demo
  backCoordinator.register(
    () => {
      if (!stack.canGoBack) return false;
      return stack.pop(1, { transition: selectedTransition }) !== null;
    },
    {
      priority: 10,
      isActive: () => !stack.isFragmentBacked && stack.canGoBack,
    },
  );

  const claimBackHandler = (): void => {
    // Re-bind after NsXmlFrame.#syncBackHandler() so our LIFO coordinator owns hardware Back
    backCoordinator.bindHost(null);
    backCoordinator.bindHost(activeHost);
  };
  const syncBackHandler = (): void => {
    backCoordinator.syncHost();
  };
  pageBackSyncs.set(page, claimBackHandler);

  const syncNativeActionBar = (
    actionBar: ActionBarController | null,
    entry: NavStackEntry<NavScreenParams>,
  ): void => {
    if (!actionBar) return;
    const cfg = getStyleConfig(actionBarStyle);
    const nextActionLabel = entry.route === 'detail' ? 'Settings' : 'Detail ›';
    actionBar
      .setTitle(entry.params.title)
      .setSubtitle(entry.params.subtitle)
      .setBackgroundColor(cfg.bg)
      .setTintColor(cfg.tint)
      .setElevation(cfg.elevation)
      .setShowBackButton(stack.canGoBack)
      .setActions([
        { id: 'style', title: cfg.badge, showAsAction: 'always' },
        { id: 'next', title: nextActionLabel, showAsAction: 'always' },
      ]);
    setStyleF32(activeHost.kernel, actionBar.nodeId, StyleProp.HEIGHT, cfg.height, StyleUnit.POINTS);
  };

  const syncAllScreens = (): void => {
    const entries = stack.entries;
    const active = stack.activeEntry;
    const nonExiting = entries.filter((e) => e.state !== 'exiting');
    const breadcrumb = nonExiting.map((e) => e.params.title).join(' › ');
    const engineHeader = stack.isFragmentBacked
      ? 'ANDROIDX FRAGMENT HOST + NATIVE TOOLBAR'
      : 'LIVE NAVIGATION STACK & 90HZ NSA1 ENGINE';
    const stackSummary = `Depth: ${stack.depth}  •  Active: ${active?.params.title ?? 'None'} (${active?.state ?? 'idle'})`;
    const animSummary = `Transition: ${selectedTransition}  •  ${lastAnimStatus}`;
    const styleCfg = getStyleConfig(actionBarStyle);

    // Mount any newly pushed entries in bottom-to-top order
    for (const entry of entries) {
      if (!mountedScreens.has(entry.key)) {
        mountScreenEntry(entry);
      }
    }

    // Update shared chrome & stack inspector state across mounted screens
    for (const entry of entries) {
      const rec = mountedScreens.get(entry.key);
      if (!rec) continue;
      rec.vm.set('chromeMode', chromeMode);
      rec.vm.set('canPop', stack.canGoBack);
      rec.vm.set('actionBarStyle', actionBarStyle);
      rec.vm.set('styleBadge', styleCfg.badge);
      rec.vm.set('selectedTransition', selectedTransition);
      rec.vm.set('engineHeader', engineHeader);
      rec.vm.set('stackSummary', stackSummary);
      rec.vm.set('animSummary', animSummary);
      rec.vm.set('breadcrumb', `Stack: ${breadcrumb}`);
      syncNativeActionBar(rec.actionBar, entry);
    }

    // Unmount any screen no longer present in stack.entries (e.g. immediate pop/clear)
    const activeKeys = new Set(entries.map((e) => e.key));
    for (const [key, rec] of [...mountedScreens.entries()]) {
      if (!activeKeys.has(key)) {
        mountedScreens.delete(key);
        destroyScreenRecord(rec);
      }
    }

    syncBackHandler();
    activeHost.flush();
  };

  function mountScreenEntry(entry: NavStackEntry<NavScreenParams>): void {
    const routeTag = `${entry.route}-${entry.params.level}`;
    const nextSpec = nextRouteFor(entry);
    const styleCfg = getStyleConfig(actionBarStyle);
    let localCount = entry.params.level;

    const cycleStyle = (): void => {
      const idx = ACTION_BAR_STYLES.findIndex((s) => s.value === actionBarStyle);
      actionBarStyle = ACTION_BAR_STYLES[(idx + 1) % ACTION_BAR_STYLES.length]!.value;
      syncAllScreens();
    };

    const pushNextScreen = (): void => {
      const top = stack.activeEntry ?? entry;
      const target = nextRouteFor(top);
      stack.push(target.route, target.params, { transition: selectedTransition });
    };

    const popCurrentScreen = (): void => {
      if (stack.canGoBack) {
        stack.pop(1, { transition: selectedTransition });
      }
    };

    const screenVm = fromObject({
      routeTag,
      screenTestId: `nav-screen-${routeTag}`,
      nativeToolbarSlotTestId: `native-toolbar-slot-${routeTag}`,
      actionBarTestId: `action-bar-${routeTag}`,
      backBtnTestId: `action-bar-back-${routeTag}`,
      styleItemTestId: `action-item-style-${routeTag}`,
      nextItemTestId: `action-item-next-${routeTag}`,
      inspectorTestId: `stack-inspector-${routeTag}`,
      stateCardTestId: `state-card-${routeTag}`,
      countLabelTestId: `local-count-${routeTag}`,
      decBtnTestId: `local-dec-${routeTag}`,
      incBtnTestId: `local-inc-${routeTag}`,
      noteInputTestId: `local-note-${routeTag}`,
      pushBtnTestId: `btn-push-${routeTag}`,
      popBtnTestId: `btn-pop-${routeTag}`,
      popRootBtnTestId: `btn-pop-root-${routeTag}`,
      clearBtnTestId: `btn-clear-${routeTag}`,
      title: entry.params.title,
      subtitle: entry.params.subtitle,
      chromeMode,
      canPop: stack.canGoBack,
      actionBarStyle,
      styleBadge: styleCfg.badge,
      selectedTransition,
      nextActionLabel: entry.route === 'detail' ? 'Settings' : 'Detail ›',
      pushButtonLabel: `Push ${nextSpec.params.title}`,
      chromeModeOptions: CHROME_MODES,
      actionBarStyleOptions: ACTION_BAR_STYLES,
      transitionRow1: TRANSITION_ROW_1,
      transitionRow2: TRANSITION_ROW_2,
      engineHeader: '',
      stackSummary: '',
      animSummary: '',
      breadcrumb: '',
      localCount,
      localNote: `${entry.params.title} state`,
      localNoteDisplay: `${entry.params.title} state`,
      bumpCount(delta: number): void {
        localCount += delta;
        screenVm.set('localCount', localCount);
      },
      setChromeMode(next: ChromeMode): void {
        chromeMode = next;
        syncAllScreens();
      },
      setActionBarStyle(next: ActionBarStyle): void {
        actionBarStyle = next;
        syncAllScreens();
      },
      cycleActionBarStyle: cycleStyle,
      setTransition(next: NavTransitionType): void {
        selectedTransition = next;
        syncAllScreens();
      },
      pushNext: pushNextScreen,
      popScreen: popCurrentScreen,
      popAllToRoot(): void {
        if (stack.canGoBack) {
          stack.popToRoot({ transition: selectedTransition });
        }
      },
      clearStackHistory(): void {
        if (stack.depth > 1) {
          stack.clearHistory({ keepActive: true });
          lastAnimStatus = 'History cleared (active promoted to root)';
          syncAllScreens();
        }
      },
    });

    screenVm.on(Observable.propertyChangeEvent, (data: PropertyChangeData) => {
      if (data.propertyName === 'localNote') {
        const raw = String(data.value ?? '').trim();
        screenVm.set('localNoteDisplay', raw.length > 0 ? raw : '(empty)');
      }
    });

    // When backed by native AndroidX FragmentHost, mount screen detached (parentElement: null)
    // so NsPageFragment.onCreateView() owns the View inside FragmentContainerView cleanly.
    const tree = activeHost.renderer.mountXml(STACK_SCREEN_XML, {
      parentElement: stack.isFragmentBacked ? null : activeViewport,
      bindingContext: screenVm,
      stylesheet: screenStylesheet,
      page,
      frame: page.frame,
    });

    // Mount real native Android Toolbar ("ns/ActionBar") into the screen's toolbar slot
    let actionBar: ActionBarController | null = null;
    const toolbarSlot = tree.root.getViewById('native-toolbar-slot');
    if (toolbarSlot) {
      actionBar = new ActionBarController(activeHost.kernel, {
        title: entry.params.title,
        subtitle: entry.params.subtitle,
        backgroundColor: styleCfg.bg,
        tintColor: styleCfg.tint,
        elevation: styleCfg.elevation,
        showBackButton: stack.canGoBack,
        actions: [
          { id: 'style', title: styleCfg.badge, showAsAction: 'always' },
          {
            id: 'next',
            title: entry.route === 'detail' ? 'Settings' : 'Detail ›',
            showAsAction: 'always',
          },
        ],
        registerNodeValueListener: (id, cb) => activeHost.registerNodeValueListener(id, cb),
        onNavigationTap: popCurrentScreen,
        onActionTap: (actionId) => {
          if (actionId === 'style') {
            cycleStyle();
          } else if (actionId === 'next') {
            pushNextScreen();
          }
        },
      });
      setStyleF32(activeHost.kernel, actionBar.nodeId, StyleProp.WIDTH, 100, StyleUnit.PERCENT);
      setStyleF32(
        activeHost.kernel,
        actionBar.nodeId,
        StyleProp.HEIGHT,
        styleCfg.height,
        StyleUnit.POINTS,
      );
      appendChild(activeHost.kernel, toolbarSlot.id, actionBar.nodeId);
    }

    mountedScreens.set(entry.key, {
      entryKey: entry.key,
      tree,
      vm: screenVm,
      actionBar,
    });

    stack.attachNode(entry.key, tree.root.id);
  }

  const unsubStack = stack.subscribe(() => {
    syncAllScreens();
  });

  // Mount initial root screen & sync inspector
  syncAllScreens();

  registerPageCleanup(page, () => {
    pageBackSyncs.delete(page);
    unsubStack();
    unsubFragPop?.();
    unsubFragActive?.();
    backCoordinator.dispose();
    stack.dispose();
    for (const rec of [...mountedScreens.values()]) {
      destroyScreenRecord(rec);
    }
    mountedScreens.clear();
    if (fragmentHost) {
      fragmentHost.dispose();
      destroyNode(activeHost.kernel, fragmentHost.nodeId);
      fragmentHost = null;
    }
  });
}

export function onUnloaded(args: XmlNavigatedData): void {
  runPageCleanup(args.page);
}
