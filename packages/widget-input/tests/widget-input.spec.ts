import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import {
  INPUT_AOT_METADATA,
  INPUT_WIDGET_OPCODE,
  InputEventRegistry,
  InputProp,
  KeyboardType,
  blurInput,
  createInput,
  focusInput,
  setInputEditable,
  setInputHint,
  setInputKeyboardType,
  setInputMaxLength,
  setInputSecure,
  setInputText,
  type WidgetCommandSink,
} from '../src/index.js';

function createMockSink() {
  let nextId = 1;
  const props: Array<{ nodeId: number; opcode: number; propId: number; arg0: number }> = [];
  const strings: Array<{ nodeId: number; opcode: number; propId: number; value: string }> = [];
  const sink: WidgetCommandSink<number> = {
    createNode: () => nextId++,
    setWidgetProp(nodeId, opcode, propId, arg0) {
      props.push({ nodeId, opcode, propId, arg0 });
    },
    setWidgetStringProp(nodeId, opcode, propId, value) {
      strings.push({ nodeId, opcode, propId, value });
    },
  };
  return { sink, props, strings };
}

describe('@ns-experiment/widget-input', () => {
  it('encodes all Input properties with opcode 0xA4', () => {
    const { sink, props, strings } = createMockSink();
    const id = createInput(sink);

    setInputText(sink, id, 'alice@example.com');
    setInputHint(sink, id, 'Email address');
    setInputKeyboardType(sink, id, KeyboardType.EMAIL);
    setInputSecure(sink, id, true);
    setInputEditable(sink, id, false);
    setInputMaxLength(sink, id, 64);
    focusInput(sink, id);
    blurInput(sink, id);

    expect(INPUT_WIDGET_OPCODE).toBe(0xa4);
    expect(strings).toEqual([
      { nodeId: id, opcode: 0xa4, propId: InputProp.TEXT, value: 'alice@example.com' },
      { nodeId: id, opcode: 0xa4, propId: InputProp.HINT, value: 'Email address' },
    ]);
    expect(props).toEqual([
      { nodeId: id, opcode: 0xa4, propId: InputProp.KEYBOARD_TYPE, arg0: KeyboardType.EMAIL },
      { nodeId: id, opcode: 0xa4, propId: InputProp.SECURE, arg0: 1 },
      { nodeId: id, opcode: 0xa4, propId: InputProp.EDITABLE, arg0: 0 },
      { nodeId: id, opcode: 0xa4, propId: InputProp.MAX_LENGTH, arg0: 64 },
      { nodeId: id, opcode: 0xa4, propId: InputProp.FOCUS, arg0: 1 },
      { nodeId: id, opcode: 0xa4, propId: InputProp.FOCUS, arg0: 0 },
    ]);
  });

  it('dispatches onTextChange and onReturn events keyed by NodeId with unsubscribe', () => {
    const registry = new InputEventRegistry<number>();
    const onChange = vi.fn();
    const onRet = vi.fn();

    const unsubChange = registry.onTextChange(5, onChange);
    registry.onReturn(5, onRet);

    registry.dispatchTextChange(5, 'hel');
    registry.dispatchTextChange(5, 'hello');
    registry.dispatchReturn(5, 'hello');

    expect(onChange).toHaveBeenCalledTimes(2);
    expect(onChange).toHaveBeenLastCalledWith('hello');
    expect(onRet).toHaveBeenCalledOnce();
    expect(onRet).toHaveBeenCalledWith('hello');

    unsubChange();
    registry.dispatchTextChange(5, 'ignored');
    expect(onChange).toHaveBeenCalledTimes(2);
  });

  it('has AOT metadata, sideEffects: false, and zero custom ns manifest', () => {
    expect(INPUT_AOT_METADATA.opcode).toBe(0xa4);
    const pkg = JSON.parse(
      readFileSync(resolve(import.meta.dirname, '..', 'package.json'), 'utf8'),
    ) as Record<string, unknown>;
    expect('ns' in pkg).toBe(false);
    expect(pkg['sideEffects']).toBe(false);
  });
});
