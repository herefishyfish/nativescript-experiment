import type { NsXmlEventData, NsXmlPage } from '@ns-experiment/xml';

const pageCleanups = new WeakMap<NsXmlPage, Array<() => void>>();

export function registerPageCleanup(page: NsXmlPage, cleanup: (() => void) | undefined): void {
  if (!cleanup) return;
  let bucket = pageCleanups.get(page);
  if (!bucket) {
    bucket = [];
    pageCleanups.set(page, bucket);
  }
  bucket.push(cleanup);
}

export function runPageCleanup(page: NsXmlPage): void {
  const bucket = pageCleanups.get(page);
  if (!bucket) return;
  pageCleanups.delete(page);
  for (const fn of bucket) {
    fn();
  }
}

export function goBackFromEvent(args: NsXmlEventData): void {
  args.object.page?.frame?.goBack();
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}
