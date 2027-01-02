import { describe, expect, it } from 'vitest';
import {
  ByteLengthQueuingStrategy,
  CountQueuingStrategy,
  ReadableStream,
  TransformStream,
  WritableStream,
} from '../src/index.js';

describe('WPT: Web Streams (ReadableStream, WritableStream, TransformStream, Strategies)', () => {
  it('reads chunks from ReadableStream via reader and async iteration with pull backpressure', async () => {
    let i = 0;
    const readable = new ReadableStream<number>(
      {
        pull(controller) {
          if (i < 4) {
            controller.enqueue(i++);
          } else {
            controller.close();
          }
        },
      },
      new CountQueuingStrategy({ highWaterMark: 2 }),
    );

    const out: number[] = [];
    for await (const chunk of readable) {
      out.push(chunk);
    }
    expect(out).toEqual([0, 1, 2, 3]);
    expect(readable.locked).toBe(false);
  });

  it('tees a ReadableStream into two independent readable branches', async () => {
    const src = new ReadableStream<string>({
      start(controller) {
        controller.enqueue('a');
        controller.enqueue('b');
        controller.close();
      },
    });

    const [b1, b2] = src.tee();
    expect(src.locked).toBe(true);

    const collect = async (s: ReadableStream<string>): Promise<string[]> => {
      const items: string[] = [];
      for await (const item of s) {
        items.push(item);
      }
      return items;
    };

    const [r1, r2] = await Promise.all([collect(b1), collect(b2)]);
    expect(r1).toEqual(['a', 'b']);
    expect(r2).toEqual(['a', 'b']);
  });

  it('pipes ReadableStream through TransformStream into WritableStream with flush', async () => {
    const source = new ReadableStream<string>({
      start(controller) {
        controller.enqueue('hello');
        controller.enqueue('world');
        controller.close();
      },
    });

    const upper = new TransformStream<string, string>({
      transform(chunk, controller) {
        controller.enqueue(chunk.toUpperCase());
      },
      flush(controller) {
        controller.enqueue('!');
      },
    });

    const collected: string[] = [];
    let closed = false;
    const sink = new WritableStream<string>({
      write(chunk) {
        collected.push(chunk);
      },
      close() {
        closed = true;
      },
    });

    await source.pipeThrough(upper).pipeTo(sink);
    expect(collected).toEqual(['HELLO', 'WORLD', '!']);
    expect(closed).toBe(true);
  });

  it('computes ByteLengthQueuingStrategy and CountQueuingStrategy sizes & desiredSize', async () => {
    const byteStrategy = new ByteLengthQueuingStrategy({ highWaterMark: 16 });
    expect(byteStrategy.size(new Uint8Array(6))).toBe(6);

    const countStrategy = new CountQueuingStrategy({ highWaterMark: 3 });
    expect(countStrategy.size()).toBe(1);

    let capturedDesired: Array<number | null> = [];
    const rs = new ReadableStream<Uint8Array>(
      {
        start(controller) {
          capturedDesired.push(controller.desiredSize);
          controller.enqueue(new Uint8Array(10));
          capturedDesired.push(controller.desiredSize);
          controller.close();
        },
      },
      byteStrategy,
    );

    const reader = rs.getReader();
    const first = await reader.read();
    expect(first.done).toBe(false);
    expect(first.value?.byteLength).toBe(10);
    const second = await reader.read();
    expect(second.done).toBe(true);
    await reader.closed;
    expect(capturedDesired).toEqual([16, 6]);
  });

  it('propagates WritableStream errors and supports abort/cancel', async () => {
    let abortedWith: unknown;
    const ws = new WritableStream<number>({
      abort(reason) {
        abortedWith = reason;
      },
    });

    const writer = ws.getWriter();
    await writer.abort('stop-now');
    expect(abortedWith).toBe('stop-now');
    await expect(writer.write(1)).rejects.toBe('stop-now');
  });
});
