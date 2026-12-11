import './ensure-timers.js';
import { createElement, type ReactElement } from 'react';
import type {
  NsReactButtonProps,
  NsReactImageProps,
  NsReactInputProps,
  NsReactScrollProps,
  NsReactSliderProps,
  NsReactSwitchProps,
  NsReactTextProps,
  NsReactViewProps,
} from './jsx.js';

export { ensureReactTimers } from './ensure-timers.js';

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
  OP_WIDGET_BUTTON,
  OP_WIDGET_INPUT,
  OP_WIDGET_SCROLL,
  OP_WIDGET_SLIDER,
  OP_WIDGET_SWITCH,
  SLIDER_WIDGET_PROPS,
  SWITCH_WIDGET_PROPS,
  VERIFY_TAG,
  NsReactHostProvider,
  createAndroidHostBindings,
  createNsReactHostContext,
  getActiveNsReactHostContext,
  runNativeScriptReactApp,
  useNsReactHost,
  type AndroidRuntimeBridge,
  type CreateNsReactHostContextOptions,
  type NsLayoutBenchmarkResult,
  type NsReactHostContext,
  type NsReactHostProviderProps,
  type RunNativeScriptReactAppOptions,
} from './runtime.js';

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
  NsReactButtonProps,
  NsReactCommonProps,
  NsReactEvent,
  NsReactImageProps,
  NsReactInputProps,
  NsReactScrollProps,
  NsReactSliderProps,
  NsReactStyle,
  NsReactSwitchProps,
  NsReactTextProps,
  NsReactValueEvent,
  NsReactViewProps,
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
