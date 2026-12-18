import type { Observable } from '@ns-experiment/xml';

export function createViewModel(ctx: Observable): void {
  if (ctx.get('title') === undefined) ctx.set('title', 'Demo');
  if (ctx.get('icon') === undefined) ctx.set('icon', 'D');
  if (ctx.get('color') === undefined) ctx.set('color', '#38BDF8');
  if (ctx.get('iconTextColor') === undefined) ctx.set('iconTextColor', '#F8FAFC');
}
