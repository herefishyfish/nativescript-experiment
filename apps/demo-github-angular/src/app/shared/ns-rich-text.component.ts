import {
  Component,
  ElementRef,
  NO_ERRORS_SCHEMA,
  effect,
  inject,
  input,
  output,
  viewChild,
  type OnDestroy,
} from '@angular/core';
import { NS_HOST_CONTEXT, type NsAngularNode } from '@nativescript/angular';
import {
  SPAN_TAP_EVENT,
  applyFormattedSpans,
  parseMarkdownToSpans,
} from '@ns-experiment/core';
import { ThemeService } from '../services/theme.service';

/**
 * Angular wrapper over native `WidgetOpcode.TEXT` (`0xA1`, `propId = 120`) `FormattedString`
 * rich text spans (`NsFormattedTextHelper` in Android MasonKit & Standard backends).
 *
 * Parses Markdown bold, italic, strikethrough, inline monospace `` `code` ``, `#issue` refs,
 * `@mentions`, and clickable `https://` links into native Android `SpannableStringBuilder`
 * spans while keeping plain text content intact for headless tests & accessibility.
 */
@Component({
  selector: 'ns-rich-text',
  standalone: true,
  schemas: [NO_ERRORS_SCHEMA],
  host: {
    style: 'display: flex; flex-direction: column; width: 100%; flex-shrink: 0;',
  },
  template: `
    <span
      #textEl
      [style.color]="textColor() || theme.palette().textSecondary"
      [style.fontSize]="fontSize()"
      [style.lineHeight]="lineHeight()"
    >
      {{ text() }}
    </span>
  `,
})
export class NsRichTextComponent implements OnDestroy {
  private readonly host = inject(NS_HOST_CONTEXT, { optional: true });
  readonly theme = inject(ThemeService);

  readonly textEl = viewChild<ElementRef<NsAngularNode>>('textEl');

  readonly text = input<string>('');
  readonly fontSize = input<number>(14);
  readonly lineHeight = input<number>(20);
  readonly textColor = input<string>('');

  readonly spanTap = output<string>();

  private unsubSpanTap: (() => void) | null = null;
  private subscribedNodeId = -1;

  constructor() {
    effect(() => {
      const node = this.textEl()?.nativeElement;
      const content = this.text();
      const pal = this.theme.palette();
      const baseColor = this.textColor() || pal.textSecondary;
      if (!this.host || !node || node.destroyed) return;

      if (this.subscribedNodeId !== node.id) {
        this.unsubSpanTap?.();
        this.subscribedNodeId = node.id;
        this.unsubSpanTap = this.host.registerNodeValueListener(
          node.id,
          (eventName, rawValue) => {
            if (eventName === SPAN_TAP_EVENT && rawValue) {
              this.spanTap.emit(rawValue);
            }
          },
        );
      }

      const spans = parseMarkdownToSpans(content, {
        baseColor,
        linkColor: pal.accent,
        mentionColor: pal.accent,
        hashtagColor: pal.openGreenBright,
        codeColor: pal.textPrimary,
        codeBackgroundColor: pal.surfaceElevated,
        detectMentions: true,
        detectHashtags: true,
      });
      if (spans.length > 0) {
        applyFormattedSpans(this.host.kernel, node.id, spans);
        this.host.kernel.flush();
      }
    });
  }

  ngOnDestroy(): void {
    this.unsubSpanTap?.();
    this.unsubSpanTap = null;
  }
}
