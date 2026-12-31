import type { TargetPlatform } from './types.js';

export type CssCapabilitySupport = 'supported' | 'partial' | 'unsupported';
export type CssParityMode = 'warn' | 'strict' | 'off';

export interface HostCssCapabilitiesLike {
  readonly platform: string;
  readonly css: Readonly<Record<string, CssCapabilitySupport>>;
  readonly notes?: Readonly<Partial<Record<string, string>>>;
}

export interface CssParityDiagnostic {
  readonly platform: TargetPlatform;
  readonly property: string;
  readonly capability: string;
  readonly support: 'unsupported' | 'partial';
  readonly filePath?: string;
  readonly message: string;
}

export class CssParityError extends Error {
  readonly diagnostics: readonly CssParityDiagnostic[];

  constructor(diagnostics: readonly CssParityDiagnostic[]) {
    super(
      `CSS parity check failed with ${diagnostics.length} unsupported property diagnostic(s):\n` +
        diagnostics.map((d) => `  - ${d.filePath ? `${d.filePath}: ` : ''}${d.message}`).join('\n'),
    );
    this.name = 'CssParityError';
    this.diagnostics = diagnostics;
  }
}

const CSS_SHORTHAND_MAP: Readonly<Record<string, string>> = Object.freeze({
  'background-color': 'background-color',
  'background-image': 'background-image',
  'background-clip': 'background-clip',
  'background-size': 'background-size',
  'background-position': 'background-image',
  'background-repeat': 'background-image',
  'border': 'border',
  'border-top': 'border',
  'border-right': 'border',
  'border-bottom': 'border',
  'border-left': 'border',
  'border-width': 'border',
  'border-top-width': 'border',
  'border-right-width': 'border',
  'border-bottom-width': 'border',
  'border-left-width': 'border',
  'border-color': 'border',
  'border-top-color': 'border',
  'border-right-color': 'border',
  'border-bottom-color': 'border',
  'border-left-color': 'border',
  'border-inline': 'border',
  'border-inline-start': 'border',
  'border-inline-end': 'border',
  'border-block': 'border',
  'border-block-start': 'border',
  'border-block-end': 'border',
  'border-inline-width': 'border',
  'border-inline-start-width': 'border',
  'border-inline-end-width': 'border',
  'border-block-width': 'border',
  'border-block-start-width': 'border',
  'border-block-end-width': 'border',
  'border-inline-color': 'border',
  'border-inline-start-color': 'border',
  'border-inline-end-color': 'border',
  'border-block-color': 'border',
  'border-block-start-color': 'border',
  'border-block-end-color': 'border',
  'border-style': 'border-style',
  'border-top-style': 'border-style',
  'border-right-style': 'border-style',
  'border-bottom-style': 'border-style',
  'border-left-style': 'border-style',
  'border-inline-style': 'border-style',
  'border-inline-start-style': 'border-style',
  'border-inline-end-style': 'border-style',
  'border-block-style': 'border-style',
  'border-block-start-style': 'border-style',
  'border-block-end-style': 'border-style',
  'outline': 'border',
  'outline-width': 'border',
  'outline-color': 'border',
  'outline-offset': 'border',
  'outline-style': 'border-style',
  'border-radius': 'border-radius',
  'border-top-left-radius': 'border-radius',
  'border-top-right-radius': 'border-radius',
  'border-bottom-right-radius': 'border-radius',
  'border-bottom-left-radius': 'border-radius',
  'border-start-start-radius': 'border-radius',
  'border-start-end-radius': 'border-radius',
  'border-end-start-radius': 'border-radius',
  'border-end-end-radius': 'border-radius',
  'opacity': 'opacity',
  'visibility': 'visibility',
  'box-shadow': 'box-shadow',
  'text-shadow': 'text-shadow',
  'clip-path': 'clip-path',
  '-webkit-clip-path': 'clip-path',
  'filter': 'filter',
  'backdrop-filter': 'backdrop-filter',
  '-webkit-backdrop-filter': 'backdrop-filter',
  'transform': 'transform',
  'transform-origin': 'transform-origin',
  'mix-blend-mode': 'mix-blend-mode',
  'color': 'color',
  'font-family': 'font-size',
  'font-size': 'font-size',
  'font-weight': 'font-weight',
  'font-style': 'font-style',
  'font-stretch': 'font-stretch',
  'font-variant-numeric': 'font-variant-numeric',
  'line-height': 'line-height',
  'letter-spacing': 'letter-spacing',
  'word-spacing': 'word-spacing',
  'text-align': 'text-align',
  'text-decoration': 'text-decoration',
  'text-decoration-line': 'text-decoration',
  'text-decoration-style': 'text-decoration',
  'text-decoration-color': 'text-decoration',
  'text-decoration-thickness': 'text-decoration',
  'text-transform': 'text-transform',
  'text-overflow': 'text-overflow',
  'white-space': 'white-space',
  'text-wrap': 'text-wrap',
  'text-indent': 'text-indent',
  'line-clamp': 'line-clamp',
  '-webkit-line-clamp': 'line-clamp',
  'caret-color': 'caret-color',
  'object-fit': 'object-fit',
  'object-position': 'object-position',
  'pointer-events': 'pointer-events',
  'user-select': 'pointer-events',
  '-webkit-user-select': 'pointer-events',
  'cursor': 'cursor',
  'list-style': 'list-style',
  'list-style-type': 'list-style',
  'list-style-position': 'list-style',
});

const PLATFORM_SUFFIX_CSS_RE = /\.(android|ios|linux|macos|windows|web)\.css$/i;

function stripCommentsAndSupports(css: string): string {
  const noComments = css.replace(/\/\*[\s\S]*?\*\//g, '');
  let out = '';
  let i = 0;
  while (i < noComments.length) {
    if (noComments.slice(i, i + 9).toLowerCase() === '@supports') {
      const open = noComments.indexOf('{', i);
      if (open === -1) break;
      let depth = 1;
      let j = open + 1;
      while (j < noComments.length && depth > 0) {
        if (noComments[j] === '{') depth++;
        else if (noComments[j] === '}') depth--;
        j++;
      }
      i = j;
      continue;
    }
    out += noComments[i]!;
    i++;
  }
  return out;
}

export function checkCssParity(
  cssText: string,
  targetPlatform: TargetPlatform,
  capabilities: HostCssCapabilitiesLike,
  options?: {
    readonly filePath?: string;
    readonly reportPartial?: boolean;
  },
): CssParityDiagnostic[] {
  if (options?.filePath && PLATFORM_SUFFIX_CSS_RE.test(options.filePath)) {
    return [];
  }

  const cleaned = stripCommentsAndSupports(cssText);
  const diagnostics: CssParityDiagnostic[] = [];
  const seen = new Set<string>();
  const declRe = /(?:^|[{;\n])\s*([a-zA-Z_-][a-zA-Z0-9_-]*)\s*:\s*([^;{}]+?)(?=\s*(?:;|}|$))/g;

  let m: RegExpExecArray | null;
  while ((m = declRe.exec(cleaned)) !== null) {
    const prop = m[1]!.trim().toLowerCase();
    const val = m[2]!.trim().toLowerCase();
    if (prop.startsWith('--')) continue;

    const key =
      prop === 'background'
        ? val.includes('gradient(') || val.includes('url(')
          ? 'background-image'
          : 'background-color'
        : CSS_SHORTHAND_MAP[prop];
    if (!key) continue;

    const support = capabilities.css[key];
    if (!support || support === 'supported') continue;
    if (support === 'partial' && !options?.reportPartial) continue;

    const dedupe = `${prop}:${key}`;
    if (seen.has(dedupe)) continue;
    seen.add(dedupe);

    const note = capabilities.notes?.[key];
    diagnostics.push({
      platform: targetPlatform,
      property: prop,
      capability: key,
      support,
      ...(options?.filePath ? { filePath: options.filePath } : {}),
      message:
        `[ns-parity] CSS "${prop}" (${key}) is ${support} on ${targetPlatform}` +
        `${note ? ` (${note})` : ''}. Move to *.${targetPlatform}.css or wrap in @supports to silence.`,
    });
  }

  return diagnostics;
}
