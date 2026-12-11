import { describe, expect, it } from 'vitest';
import { Observable, Subscriber } from '../src/index.js';

describe('WPT: WICG Observable & Subscriber', () => {
  it('delivers next/complete/error and runs LIFO teardowns on completion and AbortSignal', () => {
    const events: string[] = [];
    const ac = new AbortController();

    const obs = new Observable<number>((subscriber) => {
      expect(subscriber).toBeInstanceOf(Subscriber);
      subscriber.addTeardown(() => events.push('teardown-1'));
      subscriber.addTeardown(() => events.push('teardown-2'));
      subscriber.next(1);
      ac.abort('stop');
      subscriber.next(2); // ignored after abort
    });

    obs.subscribe(
      {
        next(v) {
          events.push(`next:${v}`);
        },
        complete() {
          events.push('complete');
        },
      },
      { signal: ac.signal },
    );

    expect(events).toEqual(['next:1', 'teardown-2', 'teardown-1']);
  });

  it('supports map, filter, take, drop, toArray, first, last, and Observable.from()', async () => {
    const fromArray = Observable.from([1, 2, 3, 4, 5, 6]);
    const transformed = await fromArray
      .filter((n) => n % 2 === 0)
      .map((n) => n * 10)
      .drop(1)
      .take(1)
      .toArray();
    expect(transformed).toEqual([40]);

    expect(await Observable.from([10, 20, 30]).first()).toBe(10);
    expect(await Observable.from([10, 20, 30]).last()).toBe(30);
    await expect(Observable.from([]).first()).rejects.toThrow(RangeError);
    await expect(Observable.from([]).last()).rejects.toThrow(RangeError);

    expect(await Observable.from(Promise.resolve('async-ok')).first()).toBe('async-ok');

    async function* gen() {
      yield 'x';
      yield 'y';
    }
    expect(await Observable.from(gen()).toArray()).toEqual(['x', 'y']);
  });

  it('supports flatMap, switchMap (cancelling previous inner), catch, and finally', async () => {
    // flatMap sequential flattening
    const flattened = await Observable.from([1, 2])
      .flatMap((n) => [n, n * 100])
      .toArray();
    expect(flattened).toEqual([1, 100, 2, 200]);

    // switchMap aborts previous inner observable when outer emits again
    const cancelledInners: number[] = [];
    const outer = new Observable<number>((subscriber) => {
      subscriber.next(1);
      subscriber.next(2);
      subscriber.complete();
    });

    const switched = await outer
      .switchMap(
        (n) =>
          new Observable<string>((inner) => {
            inner.addTeardown(() => {
              if (n === 1) cancelledInners.push(n);
            });
            if (n === 1) {
              inner.next('first-sync');
              // stays open until switched
            } else {
              inner.next('second-sync');
              inner.complete();
            }
          }),
      )
      .toArray();
    expect(switched).toEqual(['first-sync', 'second-sync']);
    expect(cancelledInners).toEqual([1]);

    // catch + finally
    let finallyRan = false;
    const recovered = await new Observable<string>((subscriber) => {
      subscriber.next('ok');
      subscriber.error(new Error('boom'));
    })
      .catch(() => ['recovered'])
      .finally(() => {
        finallyRan = true;
      })
      .toArray();

    expect(recovered).toEqual(['ok', 'recovered']);
    expect(finallyRan).toBe(true);
  });

  it('unsubscribes upstream immediately when take() or first() finishes', async () => {
    let tornDown = false;
    let emitted = 0;

    const obs = new Observable<number>((subscriber) => {
      subscriber.addTeardown(() => {
        tornDown = true;
      });
      for (let i = 1; i <= 10; i++) {
        if (!subscriber.active) break;
        emitted++;
        subscriber.next(i);
      }
    });

    const val = await obs.first();
    expect(val).toBe(1);
    expect(tornDown).toBe(true);
    expect(emitted).toBe(1);
  });
});
