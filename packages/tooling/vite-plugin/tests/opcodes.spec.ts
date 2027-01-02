import { describe, expect, it } from 'vitest';
import {
  MAX_PLUGIN_WIDGET_COUNT,
  OpcodeOverflowError,
  WIDGET_OPCODE_IMAGE,
  WIDGET_OPCODE_PLUGIN_MAX,
  WIDGET_OPCODE_PLUGIN_MIN,
  WIDGET_OPCODE_TEXT,
  WIDGET_OPCODE_VIEW,
  assignDeterministicOpcodes,
} from '../src/index.js';

describe('assignDeterministicOpcodes', () => {
  it('assigns canonical fixed opcodes for built-in View, Text, and Image widgets', () => {
    const result = assignDeterministicOpcodes([
      '@ns-experiment/widget-image',
      '@ns-experiment/widget-view',
      '@ns-experiment/widget-text',
    ]);

    expect(result).toEqual({
      '@ns-experiment/widget-view': 0xa0,
      '@ns-experiment/widget-text': 0xa1,
      '@ns-experiment/widget-image': 0xa2,
    });
    expect(WIDGET_OPCODE_VIEW).toBe(0xa0);
    expect(WIDGET_OPCODE_TEXT).toBe(0xa1);
    expect(WIDGET_OPCODE_IMAGE).toBe(0xa2);
  });

  it('assigns plugin widgets 0xA3..0xFF deterministically regardless of input order', () => {
    const orderA = assignDeterministicOpcodes([
      '@ns-experiment/widget-zebra',
      '@ns-experiment/widget-view',
      '@ns-experiment/widget-alpha',
      '@acme/ns-chart',
      '@ns-experiment/widget-text',
    ]);

    const orderB = assignDeterministicOpcodes([
      '@ns-experiment/widget-text',
      '@acme/ns-chart',
      '@ns-experiment/widget-alpha',
      '@ns-experiment/widget-zebra',
      '@ns-experiment/widget-view',
    ]);

    expect(orderA).toEqual(orderB);
    expect(orderA['@ns-experiment/widget-view']).toBe(0xa0);
    expect(orderA['@ns-experiment/widget-text']).toBe(0xa1);
    expect(orderA['@acme/ns-chart']).toBe(0xa3);
    expect(orderA['@ns-experiment/widget-alpha']).toBe(0xa4);
    expect(orderA['@ns-experiment/widget-zebra']).toBe(0xa5);
  });

  it('deduplicates repeated widget package names', () => {
    const result = assignDeterministicOpcodes([
      '@ns-experiment/widget-view',
      '@ns-experiment/widget-view',
      '@ns-experiment/widget-slider',
      '@ns-experiment/widget-slider',
    ]);

    expect(result).toEqual({
      '@ns-experiment/widget-view': 0xa0,
      '@ns-experiment/widget-slider': 0xa3,
    });
  });

  it('supports up to the exact 0xA3..0xFF plugin boundary (93 plugins)', () => {
    expect(MAX_PLUGIN_WIDGET_COUNT).toBe(93);
    expect(WIDGET_OPCODE_PLUGIN_MIN).toBe(0xa3);
    expect(WIDGET_OPCODE_PLUGIN_MAX).toBe(0xff);

    const plugins = Array.from(
      { length: MAX_PLUGIN_WIDGET_COUNT },
      (_, i) => `@ns-experiment/widget-p${String(i).padStart(3, '0')}`,
    );

    const result = assignDeterministicOpcodes([
      '@ns-experiment/widget-view',
      '@ns-experiment/widget-text',
      '@ns-experiment/widget-image',
      ...plugins,
    ]);

    expect(result['@ns-experiment/widget-p000']).toBe(0xa3);
    expect(result['@ns-experiment/widget-p092']).toBe(0xff);
  });

  it('throws OpcodeOverflowError cleanly when plugin widgets exceed 0xFF', () => {
    const plugins = Array.from(
      { length: MAX_PLUGIN_WIDGET_COUNT + 1 },
      (_, i) => `@ns-experiment/widget-p${String(i).padStart(3, '0')}`,
    );

    expect(() => assignDeterministicOpcodes(plugins)).toThrow(
      OpcodeOverflowError,
    );
    try {
      assignDeterministicOpcodes(plugins);
    } catch (err) {
      expect(err).toBeInstanceOf(OpcodeOverflowError);
      const overflow = err as OpcodeOverflowError;
      expect(overflow.requestedPluginCount).toBe(94);
      expect(overflow.maxPluginCount).toBe(93);
      expect(overflow.message).toContain('0xA3..0xFF');
    }
  });
});
