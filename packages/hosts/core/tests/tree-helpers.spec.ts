import { describe, expect, it, vi } from 'vitest';
import { NODE_ID_NULL, toNodeId, type NodeId } from '@ns-experiment/kernel';
import {
  extractBooleanValue,
  extractNumberValue,
  extractTextValue,
  findNextRealAnchorId,
  flushClickableChanges,
  parseNativeNodeValue,
  syncClickableState,
} from '../src/index.js';

describe('@ns-experiment/host tree-helpers', () => {
  it('tracks and flushes clickable transitions only for alive, non-null nodes', () => {
    const active = new Set<NodeId>();
    const pending = new Map<NodeId, boolean>();
    const alive = new Map<NodeId, boolean>([
      [toNodeId(1), true],
      [toNodeId(2), true],
    ]);
    const onChange = vi.fn();

    syncClickableState(NODE_ID_NULL, true, active, pending);
    syncClickableState(toNodeId(1), true, active, pending);
    syncClickableState(toNodeId(1), true, active, pending); // no-op
    syncClickableState(toNodeId(2), true, active, pending);
    syncClickableState(toNodeId(3), true, active, pending); // not in alive map
    syncClickableState(toNodeId(4), true, active, pending, true); // destroyed

    expect(pending.size).toBe(3);

    flushClickableChanges(pending, alive, onChange);
    expect(pending.size).toBe(0);
    expect(onChange.mock.calls).toEqual([
      [toNodeId(1), true],
      [toNodeId(2), true],
    ]);

    syncClickableState(toNodeId(1), false, active, pending);
    flushClickableChanges(pending, alive, onChange);
    expect(onChange).toHaveBeenLastCalledWith(toNodeId(1), false);
  });

  it('finds the next materialized, non-destroyed sibling anchor id', () => {
    const siblings = [
      { id: NODE_ID_NULL },
      { id: toNodeId(5), destroyed: true },
      { id: toNodeId(9), destroyed: false },
      { id: toNodeId(12) },
    ];
    expect(findNextRealAnchorId(siblings, 0)).toBe(toNodeId(9));
    expect(findNextRealAnchorId(siblings, 3)).toBe(toNodeId(12));
    expect(findNextRealAnchorId(siblings, 4)).toBe(NODE_ID_NULL);
  });

  it('extracts text, boolean, and number values without turning null/undefined into "null"', () => {
    // Text extraction
    expect(extractTextValue(null)).toBe('');
    expect(extractTextValue(undefined)).toBe('');
    expect(extractTextValue({ value: null })).toBe('');
    expect(extractTextValue({ value: undefined })).toBe('');
    expect(extractTextValue({ value: null, text: 'fallback' })).toBe('fallback');
    expect(extractTextValue({ target: { value: null } })).toBe('');
    expect(extractTextValue({ target: { value: 'hello' } })).toBe('hello');
    expect(extractTextValue('direct')).toBe('direct');
    expect(extractTextValue(0)).toBe('0');
    expect(extractTextValue(false)).toBe('false');

    // Boolean extraction
    expect(extractBooleanValue(null)).toBe(false);
    expect(extractBooleanValue(undefined)).toBe(false);
    expect(extractBooleanValue(true)).toBe(true);
    expect(extractBooleanValue('true')).toBe(true);
    expect(extractBooleanValue('1')).toBe(true);
    expect(extractBooleanValue('false')).toBe(false);
    expect(extractBooleanValue({ checked: true })).toBe(true);
    expect(extractBooleanValue({ value: null, checked: true })).toBe(true);
    expect(extractBooleanValue({ target: { checked: '1' } })).toBe(true);
    expect(extractBooleanValue({ value: null })).toBe(false);

    // Number extraction
    expect(extractNumberValue(null)).toBeNull();
    expect(extractNumberValue(undefined)).toBeNull();
    expect(extractNumberValue('')).toBeNull();
    expect(extractNumberValue('   ')).toBeNull();
    expect(extractNumberValue(Number.NaN)).toBeNull();
    expect(extractNumberValue(42)).toBe(42);
    expect(extractNumberValue('3.5')).toBe(3.5);
    expect(extractNumberValue({ value: null })).toBeNull();
    expect(extractNumberValue({ value: null, target: { value: '12.5' } })).toBe(12.5);
    expect(extractNumberValue({ value: 0 })).toBe(0);

    // Native value event parser
    expect(parseNativeNodeValue('checkedChange', 'true')).toBe(true);
    expect(parseNativeNodeValue('checkedChange', 'false')).toBe(false);
    expect(parseNativeNodeValue('valueChange', '75.5')).toBe(75.5);
    expect(parseNativeNodeValue('textChange', 'abc')).toBe('abc');
  });
});
