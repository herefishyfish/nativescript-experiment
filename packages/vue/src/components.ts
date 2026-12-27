import {
  BaseTransition,
  defineComponent,
  getCurrentInstance,
  h,
  onUnmounted,
  type Component,
  type PropType,
} from '@vue/runtime-core';
import {
  extractBooleanValue,
  extractNumberValue,
  extractTextValue,
} from '@ns-experiment/host';
import type { NsVueElement } from './renderer.js';

function hasAsyncTransitionHook(hook: unknown): boolean {
  if (typeof hook === 'function') return hook.length >= 2;
  if (Array.isArray(hook)) {
    return hook.some((fn) => typeof fn === 'function' && fn.length >= 2);
  }
  return false;
}

/**
 * NativeScript Vue `TextField` component (`WidgetOpcode.INPUT` / `0xA4`) with full
 * SFC `v-model` and `v-model.trim` support.
 */
export const TextField = defineComponent({
  name: 'TextField',
  inheritAttrs: true,
  props: {
    modelValue: { type: String, default: undefined },
    modelModifiers: {
      type: Object as PropType<{ trim?: boolean; number?: boolean }>,
      default: () => ({}),
    },
    text: { type: String, default: undefined },
    hint: { type: String, default: undefined },
    placeholder: { type: String, default: undefined },
    keyboardType: { type: [String, Number], default: undefined },
    secure: { type: Boolean, default: undefined },
    editable: { type: Boolean, default: undefined },
    enabled: { type: Boolean, default: undefined },
    disabled: { type: Boolean, default: undefined },
    maxLength: { type: Number, default: undefined },
    focus: { type: Boolean, default: undefined },
    fontSize: { type: Number, default: undefined },
    color: { type: [String, Number], default: undefined },
    hintColor: { type: [String, Number], default: undefined },
    placeholderColor: { type: [String, Number], default: undefined },
  },
  emits: ['update:modelValue', 'textChange', 'returnPress'],
  setup(props, { emit, attrs }) {
    return () => {
      const resolvedText = props.modelValue !== undefined ? props.modelValue : props.text;
      const resolvedHint = props.hint ?? props.placeholder;
      const resolvedHintColor = props.hintColor ?? props.placeholderColor;

      return h('TextField', {
        ...attrs,
        ...(resolvedText !== undefined ? { text: resolvedText } : {}),
        ...(resolvedHint !== undefined ? { hint: resolvedHint } : {}),
        ...(props.keyboardType !== undefined ? { keyboardType: props.keyboardType } : {}),
        ...(props.secure !== undefined ? { secure: props.secure } : {}),
        ...(props.editable !== undefined ? { editable: props.editable } : {}),
        ...(props.enabled !== undefined ? { enabled: props.enabled } : {}),
        ...(props.disabled !== undefined ? { disabled: props.disabled } : {}),
        ...(props.maxLength !== undefined ? { maxLength: props.maxLength } : {}),
        ...(props.focus !== undefined ? { focus: props.focus } : {}),
        ...(props.fontSize !== undefined ? { fontSize: props.fontSize } : {}),
        ...(props.color !== undefined ? { color: props.color } : {}),
        ...(resolvedHintColor !== undefined ? { hintColor: resolvedHintColor } : {}),
        onTextChange: (event: unknown) => {
          if (props.editable === false || props.enabled === false || props.disabled === true) {
            return;
          }
          let nextVal = extractTextValue(event);
          if (props.modelModifiers?.trim) {
            nextVal = nextVal.trim();
          }
          emit('update:modelValue', nextVal);
          emit('textChange', event);
        },
        onReturnPress: (event: unknown) => {
          if (props.editable === false || props.enabled === false || props.disabled === true) {
            return;
          }
          emit('returnPress', event);
        },
      });
    };
  },
});

/**
 * NativeScript Vue `Slider` component (`WidgetOpcode.SLIDER` / `0xAC`) with full
 * SFC `v-model` support (clamped to `min`/`max` when provided).
 */
export const Slider = defineComponent({
  name: 'Slider',
  inheritAttrs: true,
  props: {
    modelValue: { type: Number, default: undefined },
    value: { type: Number, default: undefined },
    min: { type: Number, default: undefined },
    minValue: { type: Number, default: undefined },
    max: { type: Number, default: undefined },
    maxValue: { type: Number, default: undefined },
    step: { type: Number, default: undefined },
    enabled: { type: Boolean, default: undefined },
    disabled: { type: Boolean, default: undefined },
    color: { type: [String, Number], default: undefined },
  },
  emits: ['update:modelValue', 'valueChange'],
  setup(props, { emit, attrs }) {
    return () => {
      const resolvedValue = props.modelValue !== undefined ? props.modelValue : props.value;
      const resolvedMin = props.minValue ?? props.min;
      const resolvedMax = props.maxValue ?? props.max;

      return h('Slider', {
        ...attrs,
        ...(resolvedValue !== undefined ? { value: resolvedValue } : {}),
        ...(resolvedMin !== undefined ? { minValue: resolvedMin } : {}),
        ...(resolvedMax !== undefined ? { maxValue: resolvedMax } : {}),
        ...(props.step !== undefined ? { step: props.step } : {}),
        ...(props.enabled !== undefined ? { enabled: props.enabled } : {}),
        ...(props.disabled !== undefined ? { disabled: props.disabled } : {}),
        ...(props.color !== undefined ? { color: props.color } : {}),
        onValueChange: (event: unknown) => {
          if (props.enabled === false || props.disabled === true) {
            return;
          }
          let num = extractNumberValue(event);
          if (num !== null) {
            if (resolvedMin !== undefined && num < resolvedMin) num = resolvedMin;
            if (resolvedMax !== undefined && num > resolvedMax) num = resolvedMax;
            emit('update:modelValue', num);
          }
          emit('valueChange', event);
        },
      });
    };
  },
});

/**
 * NativeScript Vue `Switch` component (`WidgetOpcode.SWITCH` / `0xAB`) with full
 * SFC `v-model` support.
 */
export const Switch = defineComponent({
  name: 'Switch',
  inheritAttrs: true,
  props: {
    modelValue: { type: Boolean, default: undefined },
    checked: { type: Boolean, default: undefined },
    enabled: { type: Boolean, default: undefined },
    disabled: { type: Boolean, default: undefined },
    color: { type: [String, Number], default: undefined },
    offColor: { type: [String, Number], default: undefined },
    offBackgroundColor: { type: [String, Number], default: undefined },
  },
  emits: ['update:modelValue', 'checkedChange'],
  setup(props, { emit, attrs }) {
    return () => {
      const resolvedChecked = props.modelValue !== undefined ? props.modelValue : props.checked;
      const resolvedOffColor = props.offColor ?? props.offBackgroundColor;

      return h('Switch', {
        ...attrs,
        ...(resolvedChecked !== undefined ? { checked: resolvedChecked } : {}),
        ...(props.enabled !== undefined ? { enabled: props.enabled } : {}),
        ...(props.disabled !== undefined ? { disabled: props.disabled } : {}),
        ...(props.color !== undefined ? { color: props.color } : {}),
        ...(resolvedOffColor !== undefined ? { offColor: resolvedOffColor } : {}),
        onCheckedChange: (event: unknown) => {
          if (props.enabled === false || props.disabled === true) {
            return;
          }
          const next = extractBooleanValue(event);
          emit('update:modelValue', next);
          emit('checkedChange', event);
        },
      });
    };
  },
});

/**
 * Zero-DOM NativeScript `<NsTransition>` wrapper built directly over `@vue/runtime-core`'s
 * `BaseTransition`. Applies enter/leave classes (`${name}-enter-active`, `${name}-leave-active`)
 * on `NsVueElement` and invokes optional enter/leave hooks without requiring `window.getComputedStyle`.
 */
export const NsTransition = defineComponent({
  name: 'NsTransition',
  props: {
    name: { type: String, default: 'ns' },
    appear: { type: Boolean, default: false },
    mode: { type: String as PropType<'in-out' | 'out-in' | 'default'>, default: 'default' },
    duration: { type: Number, default: 0 },
  },
  emits: ['beforeEnter', 'enter', 'afterEnter', 'beforeLeave', 'leave', 'afterLeave'],
  setup(props, { slots, emit }) {
    const instance = getCurrentInstance();
    const activeTimers = new Map<NsVueElement, ReturnType<typeof setTimeout>>();

    const clearTimer = (el: NsVueElement): void => {
      const existing = activeTimers.get(el);
      if (existing !== undefined) {
        clearTimeout(existing);
        activeTimers.delete(el);
      }
    };

    const clearAllTimers = (): void => {
      for (const timer of activeTimers.values()) {
        clearTimeout(timer);
      }
      activeTimers.clear();
    };

    onUnmounted(clearAllTimers);

    return () =>
      h(
        BaseTransition as unknown as Component,
        {
          appear: props.appear,
          mode: props.mode,
          onBeforeEnter: (el: NsVueElement) => {
            clearTimer(el);
            el.classList?.add(`${props.name}-enter-from`, `${props.name}-enter-active`);
            emit('beforeEnter', el);
          },
          onEnter: (el: NsVueElement, done: () => void) => {
            clearTimer(el);
            const name = props.name;
            el.classList?.remove(`${name}-enter-from`);
            el.classList?.add(`${name}-enter-to`);
            let finished = false;
            const finishOnce = (): void => {
              if (finished) return;
              finished = true;
              clearTimer(el);
              el.classList?.remove(`${name}-enter-active`, `${name}-enter-to`);
              done();
            };
            const asyncHook = hasAsyncTransitionHook(instance?.vnode.props?.['onEnter']);
            emit('enter', el, finishOnce);
            if (props.duration > 0) {
              activeTimers.set(el, setTimeout(finishOnce, props.duration));
            } else if (!asyncHook) {
              finishOnce();
            }
          },
          onAfterEnter: (el: NsVueElement) => {
            clearTimer(el);
            emit('afterEnter', el);
          },
          onEnterCancelled: (el: NsVueElement) => {
            clearTimer(el);
            el.classList?.remove(
              `${props.name}-enter-from`,
              `${props.name}-enter-active`,
              `${props.name}-enter-to`,
            );
          },
          onBeforeLeave: (el: NsVueElement) => {
            clearTimer(el);
            el.classList?.add(`${props.name}-leave-from`, `${props.name}-leave-active`);
            emit('beforeLeave', el);
          },
          onLeave: (el: NsVueElement, done: () => void) => {
            clearTimer(el);
            const name = props.name;
            el.classList?.remove(`${name}-leave-from`);
            el.classList?.add(`${name}-leave-to`);
            let finished = false;
            const finishOnce = (): void => {
              if (finished) return;
              finished = true;
              clearTimer(el);
              el.classList?.remove(`${name}-leave-active`, `${name}-leave-to`);
              done();
            };
            const asyncHook = hasAsyncTransitionHook(instance?.vnode.props?.['onLeave']);
            emit('leave', el, finishOnce);
            if (props.duration > 0) {
              activeTimers.set(el, setTimeout(finishOnce, props.duration));
            } else if (!asyncHook) {
              finishOnce();
            }
          },
          onAfterLeave: (el: NsVueElement) => {
            clearTimer(el);
            emit('afterLeave', el);
          },
          onLeaveCancelled: (el: NsVueElement) => {
            clearTimer(el);
            el.classList?.remove(
              `${props.name}-leave-from`,
              `${props.name}-leave-active`,
              `${props.name}-leave-to`,
            );
          },
        },
        slots,
      );
  },
});

export const NS_VUE_BUILTIN_COMPONENTS: Readonly<Record<string, Component>> = Object.freeze({
  TextField,
  Slider,
  Switch,
  NsTransition,
});
