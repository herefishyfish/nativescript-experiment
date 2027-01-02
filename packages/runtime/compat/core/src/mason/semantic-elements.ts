/**
 * Interactive input elements (`MasonInput`, `MasonTextArea`, `MasonButton`),
 * list/void elements (`MasonList`, `MasonUl`, `MasonOl`, `MasonBr`, `MasonA`),
 * and data-driven semantic HTML subclasses with UA defaults.
 */

import { BUTTON_STYLE, MASON_UA_TAG_STYLES, applyUaCss } from '../css/ua-styles.js';
import { syncMasonViewCssNow } from '../mason-css.js';
import { Property, booleanConverter } from '../properties.js';
import {
  MasonInputProp,
  MasonSabOpcode,
  MasonTextProp,
  type StandardSabSession,
} from '../sab-android.js';
import { MasonElementBase, MasonTextInputBase } from './element-base.js';
import { MasonText, MasonView } from './elements.js';
import { syncMasonPseudoState } from './events.js';
import { MASON_OPCODE_TEXTAREA, getMasonBinding, type MasonHostAdapter } from './types.js';

/* ============================================================================
 * Reactive Properties (Input & TextArea)
 * ============================================================================ */

export const masonInputTextProperty = new Property<MasonInput, string>({
  name: 'text',
  defaultValue: '',
  valueConverter: (v) => (v == null ? '' : String(v)),
});

export const masonInputHintProperty = new Property<MasonInput, string>({
  name: 'hint',
  defaultValue: '',
  valueConverter: (v) => (v == null ? '' : String(v)),
});

export const masonInputEditableProperty = new Property<MasonInput, boolean>({
  name: 'editable',
  defaultValue: true,
  valueConverter: booleanConverter,
});

export const masonInputSecureProperty = new Property<MasonInput, boolean>({
  name: 'secure',
  defaultValue: false,
  valueConverter: booleanConverter,
});

export const masonTextAreaTextProperty = new Property<MasonTextArea, string>({
  name: 'text',
  defaultValue: '',
  valueConverter: (v) => (v == null ? '' : String(v)),
});

export const masonTextAreaHintProperty = new Property<MasonTextArea, string>({
  name: 'hint',
  defaultValue: '',
  valueConverter: (v) => (v == null ? '' : String(v)),
});

export const masonTextAreaEditableProperty = new Property<MasonTextArea, boolean>({
  name: 'editable',
  defaultValue: true,
  valueConverter: booleanConverter,
});

export const masonTextAreaRowsProperty = new Property<MasonTextArea, number>({
  name: 'rows',
  defaultValue: 2,
  valueConverter: (v) => {
    const n = Number.parseInt(v, 10);
    return Number.isFinite(n) && n > 0 ? n : 2;
  },
});

/* ============================================================================
 * Input, TextArea, Button, List, Br & Semantic HTML Elements
 * ============================================================================ */

/** Cross-platform headless Rust Mason single-line text input (`<input>`, `<Input>`). */
export class MasonInput extends MasonTextInputBase {
  declare secure: boolean;
  private _type = 'text';
  returnKeyType: 'done' | 'next' | 'go' | 'search' | 'send' = 'done';

  get type(): string {
    return this._type;
  }

  set type(v: string) {
    const next = String(v ?? 'text').trim().toLowerCase() || 'text';
    this._type = next;
    this.secure = next === 'password';
  }

  protected override _syncInputNativeState(): void {
    const effEditable = this.editable && !this._readonly && this.isEnabled;
    if (this._sabNodeId !== 0 && this._sabSession !== null) {
      this._sabSession.setWidgetProp(
        this._sabNodeId,
        MasonSabOpcode.INPUT,
        MasonInputProp.EDITABLE,
        effEditable ? 1 : 0,
      );
      this._sabSession.setWidgetProp(
        this._sabNodeId,
        MasonSabOpcode.INPUT,
        MasonInputProp.SECURE,
        this.secure ? 1 : 0,
      );
      return;
    }
    const b = getMasonBinding(this);
    if (b && b.nodeId !== 0) {
      b.adapter.setInputProps(this, b.nodeId, {
        text: this.text ?? '',
        hint: this.hint ?? '',
        editable: effEditable,
        secure: this.secure,
        multiline: false,
        rows: 1,
      });
    }
  }

  [masonInputTextProperty.setNative](value: string): void {
    this._pushNativeInputText(value);
  }

  [masonInputHintProperty.setNative](value: string): void {
    this._pushNativeInputHint(value);
  }

  [masonInputEditableProperty.setNative](): void {
    this._syncInputNativeState();
  }

  [masonInputSecureProperty.setNative](): void {
    this._syncInputNativeState();
  }

  override _syncMasonAdapterProps(adapter: MasonHostAdapter, nodeId: number): void {
    adapter.setInputProps(this, nodeId, {
      text: this.text ?? '',
      hint: this.hint ?? '',
      editable: this.editable && !this._readonly && this.isEnabled,
      secure: this.secure,
      multiline: false,
      rows: 1,
    });
  }

  override _onSabUiEvent(eventName: string, value?: string): void {
    if (this._handleInputTextEvent(eventName, value)) return;
    if (eventName === 'returnPress' || eventName === 'submit') {
      this.notify({ eventName: 'returnPress', object: this, value: this.text });
      return;
    }
    super._onSabUiEvent(eventName, value);
  }

  protected override _syncSabOwnProps(session: StandardSabSession, nodeId: number): void {
    super._syncSabOwnProps(session, nodeId);
    syncMasonViewCssNow(this);
    session.registerEventTarget(nodeId, this);
    if (masonInputTextProperty.isSet(this) && this.text) {
      session.setWidgetStr(nodeId, MasonSabOpcode.INPUT, MasonInputProp.TEXT, this.text);
    }
    if (masonInputHintProperty.isSet(this) && this.hint) {
      session.setWidgetStr(nodeId, MasonSabOpcode.INPUT, MasonInputProp.HINT, this.hint);
    }
    if (!this.editable || this._readonly || !this.isEnabled) {
      session.setWidgetProp(nodeId, MasonSabOpcode.INPUT, MasonInputProp.EDITABLE, 0);
    }
    if (this.secure) {
      session.setWidgetProp(nodeId, MasonSabOpcode.INPUT, MasonInputProp.SECURE, 1);
    }
  }
}

MasonInput.prototype._standardSabOpcode = MasonSabOpcode.INPUT;
masonInputTextProperty.register(MasonInput);
masonInputHintProperty.register(MasonInput);
masonInputEditableProperty.register(MasonInput);
masonInputSecureProperty.register(MasonInput);

/** Cross-platform headless Rust Mason multiline text area (`<textarea>`, `<TextArea>`). */
export class MasonTextArea extends MasonTextInputBase {
  declare rows: number;

  protected override _getMasonSetupOpcode(): number {
    return MASON_OPCODE_TEXTAREA;
  }

  protected override _syncInputNativeState(): void {
    const effEditable = this.editable && !this._readonly && this.isEnabled;
    const rows = Math.max(1, Math.trunc(this.rows || 2));
    if (this._sabNodeId !== 0 && this._sabSession !== null) {
      this._sabSession.setWidgetProp(
        this._sabNodeId,
        MasonSabOpcode.INPUT,
        MasonInputProp.EDITABLE,
        effEditable ? 1 : 0,
      );
      this._sabSession.setWidgetProp(
        this._sabNodeId,
        MasonSabOpcode.INPUT,
        MasonInputProp.MULTILINE,
        1,
      );
      this._sabSession.setWidgetProp(
        this._sabNodeId,
        MasonSabOpcode.INPUT,
        MasonInputProp.ROWS,
        rows,
      );
      return;
    }
    const b = getMasonBinding(this);
    if (b && b.nodeId !== 0) {
      b.adapter.setInputProps(this, b.nodeId, {
        text: this.text ?? '',
        hint: this.hint ?? '',
        editable: effEditable,
        secure: false,
        multiline: true,
        rows,
      });
    }
  }

  [masonTextAreaTextProperty.setNative](value: string): void {
    this._pushNativeInputText(value);
  }

  [masonTextAreaHintProperty.setNative](value: string): void {
    this._pushNativeInputHint(value);
  }

  [masonTextAreaEditableProperty.setNative](): void {
    this._syncInputNativeState();
  }

  [masonTextAreaRowsProperty.setNative](): void {
    this._syncInputNativeState();
  }

  override _syncMasonAdapterProps(adapter: MasonHostAdapter, nodeId: number): void {
    adapter.setInputProps(this, nodeId, {
      text: this.text ?? '',
      hint: this.hint ?? '',
      editable: this.editable && !this._readonly && this.isEnabled,
      secure: false,
      multiline: true,
      rows: this.rows || 2,
    });
  }

  override _onSabUiEvent(eventName: string, value?: string): void {
    if (this._handleInputTextEvent(eventName, value)) return;
    super._onSabUiEvent(eventName, value);
  }

  protected override _syncSabOwnProps(session: StandardSabSession, nodeId: number): void {
    super._syncSabOwnProps(session, nodeId);
    syncMasonViewCssNow(this);
    session.registerEventTarget(nodeId, this);
    if (masonTextAreaTextProperty.isSet(this) && this.text) {
      session.setWidgetStr(nodeId, MasonSabOpcode.INPUT, MasonInputProp.TEXT, this.text);
    }
    if (masonTextAreaHintProperty.isSet(this) && this.hint) {
      session.setWidgetStr(nodeId, MasonSabOpcode.INPUT, MasonInputProp.HINT, this.hint);
    }
    if (!this.editable || this._readonly || !this.isEnabled) {
      session.setWidgetProp(nodeId, MasonSabOpcode.INPUT, MasonInputProp.EDITABLE, 0);
    }
    session.setWidgetProp(nodeId, MasonSabOpcode.INPUT, MasonInputProp.MULTILINE, 1);
    session.setWidgetProp(
      nodeId,
      MasonSabOpcode.INPUT,
      MasonInputProp.ROWS,
      Math.max(1, Math.trunc(this.rows || 2)),
    );
  }
}

MasonTextArea.prototype._standardSabOpcode = MasonSabOpcode.INPUT;
MasonTextArea.prototype.cssType = 'textarea';
masonTextAreaTextProperty.register(MasonTextArea);
masonTextAreaHintProperty.register(MasonTextArea);
masonTextAreaEditableProperty.register(MasonTextArea);
masonTextAreaRowsProperty.register(MasonTextArea);

/** Cross-platform Mason button container (`<button>`, `<Button>`). */
export class MasonButton extends MasonView {
  constructor() {
    super();
    applyUaCss(this, BUTTON_STYLE);
  }

  get disabled(): boolean {
    return !this.isEnabled;
  }

  set disabled(v: boolean) {
    this.isEnabled = !v;
    syncMasonPseudoState(this);
  }
}
MasonButton.prototype._standardSabOpcode = MasonSabOpcode.BUTTON;
MasonButton.prototype.cssType = 'button';

/** Cross-platform Mason list container (`<ul>`, `<ol>`, `<Ul>`, `<Ol>`, `<UnorderedList>`, `<OrderedList>`). */
export class MasonList extends MasonView {
  readonly ordered: boolean;

  constructor(ordered = false) {
    super();
    this.ordered = ordered;
    applyUaCss(this, MASON_UA_TAG_STYLES[ordered ? 'ol' : 'ul']!);
    applyUaCss(this, {
      'list-style-type': MasonView.preflight ? 'none' : ordered ? 'decimal' : 'disc',
    });
  }
}

export class MasonUl extends MasonList {
  constructor() {
    super(false);
  }
}
MasonUl.prototype.cssType = 'ul';

export class MasonOl extends MasonList {
  constructor() {
    super(true);
  }
}
MasonOl.prototype.cssType = 'ol';

/** Cross-platform Mason void line-break element (`<br>`, `<Br>`). */
export class MasonBr extends MasonElementBase {
  protected override _syncSabOwnProps(session: StandardSabSession, nodeId: number): void {
    super._syncSabOwnProps(session, nodeId);
    session.setWidgetStr(nodeId, MasonSabOpcode.TEXT, MasonTextProp.TEXT, '\n');
  }

  override _syncMasonAdapterProps(adapter: MasonHostAdapter, nodeId: number): void {
    adapter.setText(this, nodeId, '\n');
  }
}
MasonBr.prototype._standardSabOpcode = MasonSabOpcode.TEXT;
MasonBr.prototype.cssType = 'br';

function createSemanticTextClass(tag: string): typeof MasonText {
  const ua = MASON_UA_TAG_STYLES[tag];
  class SemanticMasonText extends MasonText {
    constructor() {
      super();
      if (ua) applyUaCss(this, ua);
    }
  }
  SemanticMasonText.prototype.cssType = tag;
  return SemanticMasonText;
}

function createSemanticContainerClass(tag: string): typeof MasonView {
  const ua = MASON_UA_TAG_STYLES[tag];
  class SemanticMasonContainer extends MasonView {
    constructor() {
      super();
      if (ua) applyUaCss(this, ua);
    }
  }
  SemanticMasonContainer.prototype.cssType = tag;
  return SemanticMasonContainer;
}

export const MasonH1 = createSemanticTextClass('h1');
export const MasonH2 = createSemanticTextClass('h2');
export const MasonH3 = createSemanticTextClass('h3');
export const MasonH4 = createSemanticTextClass('h4');
export const MasonH5 = createSemanticTextClass('h5');
export const MasonH6 = createSemanticTextClass('h6');
export const MasonP = createSemanticTextClass('p');
export const MasonCode = createSemanticTextClass('code');
export const MasonPre = createSemanticTextClass('pre');
export const MasonB = createSemanticTextClass('b');
export const MasonStrong = createSemanticTextClass('strong');
export const MasonEm = createSemanticTextClass('em');
export const MasonI = createSemanticTextClass('i');
export const MasonBlockquote = createSemanticTextClass('blockquote');
export const MasonLabel = createSemanticTextClass('label');
export const MasonSmall = createSemanticTextClass('small');
export const MasonMark = createSemanticTextClass('mark');
export const MasonU = createSemanticTextClass('u');
export const MasonS = createSemanticTextClass('s');
export const MasonDel = createSemanticTextClass('del');
export const MasonIns = createSemanticTextClass('ins');
export const MasonKbd = createSemanticTextClass('kbd');
export const MasonSamp = createSemanticTextClass('samp');
export const MasonCite = createSemanticTextClass('cite');
export const MasonHr = createSemanticContainerClass('hr');
export const MasonLi = createSemanticContainerClass('li');
export const MasonFigure = createSemanticContainerClass('figure');
export const MasonFigcaption = createSemanticContainerClass('figcaption');
export const MasonDl = createSemanticContainerClass('dl');
export const MasonDt = createSemanticContainerClass('dt');
export const MasonDd = createSemanticContainerClass('dd');
export const MasonForm = createSemanticContainerClass('form');

/** Semantic HTML anchor `<a>` with `href` property and UA link styles. */
export class MasonA extends MasonText {
  href = '';

  constructor() {
    super();
    applyUaCss(this, MASON_UA_TAG_STYLES['a']!);
  }
}
MasonA.prototype.cssType = 'a';
