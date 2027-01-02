/** Canonical 8-bit widget opcode for Input (0xA4). */
export const INPUT_WIDGET_OPCODE = 0xa4 as const;

/** Canonical Input widget property IDs. */
export const InputProp = {
  TEXT: 1,
  HINT: 2,
  KEYBOARD_TYPE: 3,
  SECURE: 4,
  EDITABLE: 5,
  MAX_LENGTH: 6,
  FOCUS: 7,
} as const;

export type InputPropId = (typeof InputProp)[keyof typeof InputProp];

export const KeyboardType = {
  DEFAULT: 0,
  EMAIL: 1,
  NUMBER: 2,
  PHONE: 3,
  URL: 4,
  DECIMAL: 5,
} as const;

export type KeyboardTypeValue =
  (typeof KeyboardType)[keyof typeof KeyboardType];

export interface WidgetCommandSink<TNode extends number = number> {
  createNode(widgetOpcode: number, flags?: number): TNode;
  setWidgetProp(
    nodeId: TNode,
    widgetOpcode: number,
    propId: number,
    arg0: number,
    arg1?: number,
  ): void;
  setWidgetStringProp(
    nodeId: TNode,
    widgetOpcode: number,
    propId: number,
    value: string,
  ): void;
}

export type InputTextChangeListener = (text: string) => void;
export type InputReturnListener = (text: string) => void;

/** Allocates a native text Input node (`opcode = 0xA4`). */
export function createInput<TNode extends number>(
  sink: WidgetCommandSink<TNode>,
  flags = 0,
): TNode {
  return sink.createNode(INPUT_WIDGET_OPCODE, flags);
}

export function setInputText<TNode extends number>(
  sink: WidgetCommandSink<TNode>,
  nodeId: TNode,
  text: string,
): void {
  sink.setWidgetStringProp(nodeId, INPUT_WIDGET_OPCODE, InputProp.TEXT, text);
}

export function setInputHint<TNode extends number>(
  sink: WidgetCommandSink<TNode>,
  nodeId: TNode,
  hint: string,
): void {
  sink.setWidgetStringProp(nodeId, INPUT_WIDGET_OPCODE, InputProp.HINT, hint);
}

export function setInputKeyboardType<TNode extends number>(
  sink: WidgetCommandSink<TNode>,
  nodeId: TNode,
  keyboardType: KeyboardTypeValue,
): void {
  sink.setWidgetProp(
    nodeId,
    INPUT_WIDGET_OPCODE,
    InputProp.KEYBOARD_TYPE,
    (keyboardType | 0) >>> 0,
  );
}

export function setInputSecure<TNode extends number>(
  sink: WidgetCommandSink<TNode>,
  nodeId: TNode,
  secure: boolean,
): void {
  sink.setWidgetProp(
    nodeId,
    INPUT_WIDGET_OPCODE,
    InputProp.SECURE,
    secure ? 1 : 0,
  );
}

export function setInputEditable<TNode extends number>(
  sink: WidgetCommandSink<TNode>,
  nodeId: TNode,
  editable: boolean,
): void {
  sink.setWidgetProp(
    nodeId,
    INPUT_WIDGET_OPCODE,
    InputProp.EDITABLE,
    editable ? 1 : 0,
  );
}

export function setInputMaxLength<TNode extends number>(
  sink: WidgetCommandSink<TNode>,
  nodeId: TNode,
  maxLength: number,
): void {
  sink.setWidgetProp(
    nodeId,
    INPUT_WIDGET_OPCODE,
    InputProp.MAX_LENGTH,
    (maxLength | 0) >>> 0,
  );
}

export function focusInput<TNode extends number>(
  sink: WidgetCommandSink<TNode>,
  nodeId: TNode,
): void {
  sink.setWidgetProp(nodeId, INPUT_WIDGET_OPCODE, InputProp.FOCUS, 1);
}

export function blurInput<TNode extends number>(
  sink: WidgetCommandSink<TNode>,
  nodeId: TNode,
): void {
  sink.setWidgetProp(nodeId, INPUT_WIDGET_OPCODE, InputProp.FOCUS, 0);
}

/**
 * Lightweight NodeId-keyed event dispatcher for `onTextChange` and `onReturn`
 * callbacks emitted from native host inputs.
 */
export class InputEventRegistry<TNode extends number = number> {
  private readonly textChangeListeners = new Map<
    TNode,
    Set<InputTextChangeListener>
  >();
  private readonly returnListeners = new Map<TNode, Set<InputReturnListener>>();

  onTextChange(nodeId: TNode, listener: InputTextChangeListener): () => void {
    let set = this.textChangeListeners.get(nodeId);
    if (!set) {
      set = new Set();
      this.textChangeListeners.set(nodeId, set);
    }
    set.add(listener);
    return () => {
      set.delete(listener);
      if (set.size === 0) this.textChangeListeners.delete(nodeId);
    };
  }

  onReturn(nodeId: TNode, listener: InputReturnListener): () => void {
    let set = this.returnListeners.get(nodeId);
    if (!set) {
      set = new Set();
      this.returnListeners.set(nodeId, set);
    }
    set.add(listener);
    return () => {
      set.delete(listener);
      if (set.size === 0) this.returnListeners.delete(nodeId);
    };
  }

  dispatchTextChange(nodeId: TNode, text: string): void {
    const set = this.textChangeListeners.get(nodeId);
    if (!set) return;
    for (const listener of [...set]) {
      listener(text);
    }
  }

  dispatchReturn(nodeId: TNode, text: string): void {
    const set = this.returnListeners.get(nodeId);
    if (!set) return;
    for (const listener of [...set]) {
      listener(text);
    }
  }

  clearNode(nodeId: TNode): void {
    this.textChangeListeners.delete(nodeId);
    this.returnListeners.delete(nodeId);
  }
}

export const INPUT_AOT_METADATA = Object.freeze({
  packageName: '@ns-experiment/widget-input',
  opcode: INPUT_WIDGET_OPCODE,
  props: Object.freeze({
    text: Object.freeze({ id: InputProp.TEXT, type: 'utf8_string' }),
    hint: Object.freeze({ id: InputProp.HINT, type: 'utf8_string' }),
    keyboardType: Object.freeze({ id: InputProp.KEYBOARD_TYPE, type: 'i32' }),
    secure: Object.freeze({ id: InputProp.SECURE, type: 'bool_u32' }),
    editable: Object.freeze({ id: InputProp.EDITABLE, type: 'bool_u32' }),
    maxLength: Object.freeze({ id: InputProp.MAX_LENGTH, type: 'i32' }),
    focus: Object.freeze({ id: InputProp.FOCUS, type: 'bool_u32' }),
  }),
});
