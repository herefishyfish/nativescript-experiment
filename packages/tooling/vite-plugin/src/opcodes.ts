export const WIDGET_OPCODE_VIEW = 0xa0;
export const WIDGET_OPCODE_TEXT = 0xa1;
export const WIDGET_OPCODE_IMAGE = 0xa2;
export const WIDGET_OPCODE_PLUGIN_MIN = 0xa3;
export const WIDGET_OPCODE_PLUGIN_MAX = 0xff;
export const MAX_PLUGIN_WIDGET_COUNT =
  WIDGET_OPCODE_PLUGIN_MAX - WIDGET_OPCODE_PLUGIN_MIN + 1;

export const RESERVED_WIDGET_OPCODES: Readonly<Record<string, number>> =
  Object.freeze({
    '@ns-experiment/widget-view': WIDGET_OPCODE_VIEW,
    '@ns-experiment/widget-text': WIDGET_OPCODE_TEXT,
    '@ns-experiment/widget-image': WIDGET_OPCODE_IMAGE,
  });

export class OpcodeOverflowError extends Error {
  readonly requestedPluginCount: number;
  readonly maxPluginCount: number;

  constructor(requestedPluginCount: number, maxPluginCount: number) {
    super(
      `Widget opcode range exhausted: ${requestedPluginCount} plugin widgets requested, ` +
        `but only ${maxPluginCount} slots are available in 0x${WIDGET_OPCODE_PLUGIN_MIN.toString(16).toUpperCase()}..0x${WIDGET_OPCODE_PLUGIN_MAX.toString(16).toUpperCase()}.`,
    );
    this.name = 'OpcodeOverflowError';
    this.requestedPluginCount = requestedPluginCount;
    this.maxPluginCount = maxPluginCount;
  }
}

function compareAsciiLex(a: string, b: string): number {
  if (a < b) return -1;
  if (a > b) return 1;
  return 0;
}

/**
 * Assigns deterministic 8-bit widget opcodes:
 * - Built-in core widgets always receive fixed canonical opcodes:
 *   `@ns-experiment/widget-view` = 0xA0, `@ns-experiment/widget-text` = 0xA1, `@ns-experiment/widget-image` = 0xA2.
 * - All additional widget plugin packages are deduplicated, sorted in strict
 *   ASCII code-unit order (locale-independent), and assigned sequentially from
 *   0xA3 through 0xFF.
 * - Throws `OpcodeOverflowError` if more than 93 plugin widgets are registered.
 */
export function assignDeterministicOpcodes(
  widgetPackageNames: readonly string[],
): Record<string, number> {
  const uniqueNames = new Set<string>(widgetPackageNames);
  const assignments: Record<string, number> = {};
  const pluginNames: string[] = [];

  for (const name of uniqueNames) {
    const reserved = RESERVED_WIDGET_OPCODES[name];
    if (reserved !== undefined) {
      assignments[name] = reserved;
    } else {
      pluginNames.push(name);
    }
  }

  pluginNames.sort(compareAsciiLex);

  if (pluginNames.length > MAX_PLUGIN_WIDGET_COUNT) {
    throw new OpcodeOverflowError(pluginNames.length, MAX_PLUGIN_WIDGET_COUNT);
  }

  let nextOpcode = WIDGET_OPCODE_PLUGIN_MIN;
  for (const name of pluginNames) {
    if (nextOpcode > WIDGET_OPCODE_PLUGIN_MAX) {
      throw new OpcodeOverflowError(pluginNames.length, MAX_PLUGIN_WIDGET_COUNT);
    }
    assignments[name] = nextOpcode;
    nextOpcode += 1;
  }

  return assignments;
}
