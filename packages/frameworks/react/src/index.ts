import './ensure-timers.js';
import { createElement, type ReactElement } from 'react';
import type {
  NsReactAbsoluteLayoutProps,
  NsReactActionBarProps,
  NsReactButtonProps,
  NsReactContentViewProps,
  NsReactDockLayoutProps,
  NsReactFlexboxLayoutProps,
  NsReactGridLayoutProps,
  NsReactImageProps,
  NsReactInputProps,
  NsReactPageProps,
  NsReactScrollProps,
  NsReactSliderProps,
  NsReactStackLayoutProps,
  NsReactSwitchProps,
  NsReactTextProps,
  NsReactViewProps,
  NsReactWrapLayoutProps,
} from './jsx.js';

export {
  LayoutBackendId,
  getDefaultLayoutBackendId,
  resolveLayoutBackendId,
  setDefaultLayoutBackend,
  type LayoutBackendSpec,
} from '@ns-experiment/kernel';
export { ensureReactTimers } from './ensure-timers.js';

export {
  LEGACY_TAG_OPCODES,
  LegacyLayoutKind,
  applyLegacyContainerDefaults,
  applyLegacyOrientation,
  convertLegacyGridTracks,
  formatLegacyGridPlacement,
  getLegacyLayoutKind,
} from './legacy.js';

export {
  TAG_OPCODES,
  createNsReactHostConfig,
  createNsReactRoot,
  type NsReactContainer,
  type NsReactHostConfig,
  type NsReactHostConfigOptions,
  type NsReactInstance,
  type NsReactRoot,
  type NsReactRootOptions,
  type NsReactTimeoutHandle,
  type NsReactUpdatePayload,
} from './reconciler.js';

export {
  INPUT_WIDGET_PROPS,
  MASON_VIEW_STYLE_PROPS,
  OP_WIDGET_ANIMATIONS,
  OP_WIDGET_BUTTON,
  OP_WIDGET_CANVAS,
  OP_WIDGET_DYNAMIC,
  OP_WIDGET_GESTURES,
  OP_WIDGET_INPUT,
  OP_WIDGET_LIST,
  OP_WIDGET_NAVIGATION,
  OP_WIDGET_SCROLL,
  OP_WIDGET_SLIDER,
  OP_WIDGET_SWITCH,
  SLIDER_WIDGET_PROPS,
  SWITCH_WIDGET_PROPS,
  VERIFY_TAG,
  NsReactHostProvider,
  attachActivityRootContainer,
  createAndroidHostBindings,
  createNsReactHostContext,
  getActiveNsReactHostContext,
  runNativeScriptReactApp,
  useNsReactHost,
  type AndroidRuntimeBridge,
  type CreateNsReactHostContextOptions,
  type HostPlatform,
  type NsLayoutBenchmarkResult,
  type NsReactHostContext,
  type NsReactHostProviderProps,
  type PlatformHostCapabilities,
  type PlatformHostDriver,
  type PlatformHostUiEvent,
  type PlatformHostViewport,
  type RunNativeScriptReactAppOptions,
} from './runtime.js';

export {
  ACTION_BAR_EVENTS,
  ACTION_BAR_WIDGET_NAME,
  ActionBarController,
  ActionBarWidget,
  FRAGMENT_HOST_EVENTS,
  FRAGMENT_HOST_WIDGET_NAME,
  FragmentHostController,
  FragmentHostWidget,
  M3_EMPHASIZED_ACCELERATE,
  M3_EMPHASIZED_DECELERATE,
  NavBackCoordinator,
  NavigationStack,
  NavigationStackContext,
  NavigationStackController,
  SPRING_SCREEN,
  SPRING_SHEET,
  animateStackTransition,
  dispatchActionBarEvent,
  dispatchFragmentHostEvent,
  getStackAnimationEngine,
  isNativeFragmentHostAvailable,
  transitionToWireCode,
  useNavigation,
  useOptionalNavigation,
  type ActionBarActionItem,
  type ActionBarEventName,
  type ActionBarOptions,
  type FragmentActiveEvent,
  type FragmentDestroyedEvent,
  type FragmentHostCommand,
  type FragmentHostEventName,
  type FragmentHostOptions,
  type FragmentHostSupportProbe,
  type FragmentPopEvent,
  type NavBackAttachStackOptions,
  type NavBackHost,
  type NavBackInterceptor,
  type NavBackRegistrationOptions,
  type NavClearHistoryOptions,
  type NavEntryState,
  type NavHostAdapter,
  type NavInitialEntry,
  type NavPopOptions,
  type NavPushOptions,
  type NavReplaceOptions,
  type NavStackAnimationOptions,
  type NavStackEntry,
  type NavStackListener,
  type NavTransitionContext,
  type NavTransitionDirection,
  type NavTransitionType,
  type NavigationContextValue,
  type NavigationScreenRenderer,
  type NavigationStackControllerOptions,
  type NavigationStackProps,
  type StackTransitionHandle,
  type StackTransitionOptions,
} from './navigation.js';

export {
  Dialogs,
  action,
  alert,
  confirm,
  prompt,
  setDialogAdapter,
  type ActionOptions,
  type AlertOptions,
  type ConfirmOptions,
  type DialogAdapter,
  type PromptOptions,
  type PromptResult,
} from '@ns-experiment/core';

export type {
  NsDimension,
  NsReactA11yProps,
  NsReactAbsoluteLayoutProps,
  NsReactActionBarProps,
  NsReactButtonProps,
  NsReactCommonProps,
  NsReactContentViewProps,
  NsReactDockLayoutProps,
  NsReactEvent,
  NsReactFlexboxLayoutProps,
  NsReactGridLayoutProps,
  NsReactImageProps,
  NsReactInputProps,
  NsReactPageProps,
  NsReactScrollProps,
  NsReactSliderProps,
  NsReactStackLayoutProps,
  NsReactStyle,
  NsReactSwitchProps,
  NsReactTextProps,
  NsReactValueEvent,
  NsReactViewProps,
  NsReactWrapLayoutProps,
} from './jsx.js';

export function View(props: NsReactViewProps): ReactElement {
  return createElement('view', props);
}

export function Text(props: NsReactTextProps): ReactElement {
  return createElement('text', props);
}

export function Image(props: NsReactImageProps): ReactElement {
  return createElement('image', props);
}

export function Scroll(props: NsReactScrollProps): ReactElement {
  return createElement('scroll', props);
}

export function Button(props: NsReactButtonProps): ReactElement {
  return createElement('button', props);
}

export function TextField(props: NsReactInputProps): ReactElement {
  return createElement('TextField', props);
}

export function Switch(props: NsReactSwitchProps): ReactElement {
  return createElement('Switch', props);
}

export function Slider(props: NsReactSliderProps): ReactElement {
  return createElement('Slider', props);
}

// Legacy NativeScript element wrappers
export function StackLayout(props: NsReactStackLayoutProps): ReactElement {
  return createElement('StackLayout', props);
}

export function FlexboxLayout(props: NsReactFlexboxLayoutProps): ReactElement {
  return createElement('FlexboxLayout', props);
}

export function GridLayout(props: NsReactGridLayoutProps): ReactElement {
  return createElement('GridLayout', props);
}

export function WrapLayout(props: NsReactWrapLayoutProps): ReactElement {
  return createElement('WrapLayout', props);
}

export function DockLayout(props: NsReactDockLayoutProps): ReactElement {
  return createElement('DockLayout', props);
}

export function AbsoluteLayout(props: NsReactAbsoluteLayoutProps): ReactElement {
  return createElement('AbsoluteLayout', props);
}

export function ContentView(props: NsReactContentViewProps): ReactElement {
  return createElement('ContentView', props);
}

export function Page(props: NsReactPageProps): ReactElement {
  return createElement('Page', props);
}

export function ActionBar(props: NsReactActionBarProps): ReactElement {
  return createElement('ActionBar', props);
}

export function Label(props: NsReactTextProps): ReactElement {
  return createElement('Label', props);
}

export function ScrollView(props: NsReactScrollProps): ReactElement {
  return createElement('ScrollView', props);
}

export function TextView(props: NsReactInputProps): ReactElement {
  return createElement('TextView', props);
}
