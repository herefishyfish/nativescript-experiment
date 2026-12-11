import { afterEach, describe, expect, it } from 'vitest';
import {
  Headers,
  Request,
  Response,
  WebSocket,
  fetch,
  setFetchTransport,
  setWebSocketTransport,
  type WebSocketTransportCallbacks,
} from '../src/index.js';

describe('WPT: Headers', () => {
  it('handles case-insensitive names, append combining, set-cookie, and sorted iteration', () => {
    const h = new Headers({ 'X-Custom': 'one', 'Content-Type': 'application/json' });
    h.append('x-custom', 'two');
    h.append('Set-Cookie', 'a=1');
    h.append('set-cookie', 'b=2');

    expect(h.get('x-custom')).toBe('one, two');
    expect(h.has('CONTENT-TYPE')).toBe(true);
    expect(h.getSetCookie()).toEqual(['a=1', 'b=2']);
    expect(Array.from(h.keys())).toEqual(['content-type', 'set-cookie', 'set-cookie', 'x-custom']);

    h.set('x-custom', 'only');
    expect(h.get('X-Custom')).toBe('only');
    h.delete('x-custom');
    expect(h.has('x-custom')).toBe(false);

    expect(() => h.set('Bad Name', 'val')).toThrow(TypeError);
  });
});

describe('WPT: Request, Response, and fetch()', () => {
  afterEach(() => {
    setFetchTransport(undefined);
  });

  it('enforces Request/Response body rules, cloning, and static helpers', async () => {
    expect(() => new Request('https://example.com', { method: 'GET', body: 'nope' })).toThrow(
      TypeError,
    );

    const req = new Request('https://example.com/items', {
      method: 'post',
      headers: { 'X-Api': '1' },
      body: JSON.stringify({ ok: true }),
    });
    expect(req.method).toBe('POST');
    const reqClone = req.clone();
    expect(await req.json()).toEqual({ ok: true });
    expect(req.bodyUsed).toBe(true);
    expect(await reqClone.text()).toBe('{"ok":true}');
    await expect(req.text()).rejects.toThrow(TypeError);

    const jsonRes = Response.json({ hello: 'world' }, { status: 201 });
    expect(jsonRes.ok).toBe(true);
    expect(jsonRes.status).toBe(201);
    expect(jsonRes.headers.get('content-type')).toBe('application/json');
    expect(await jsonRes.json()).toEqual({ hello: 'world' });

    const redir = Response.redirect('https://example.com/next', 301);
    expect(redir.status).toBe(301);
    expect(redir.headers.get('location')).toBe('https://example.com/next');

    const netErr = Response.error();
    expect(netErr.type).toBe('error');
    expect(netErr.status).toBe(0);
    expect(netErr.ok).toBe(false);
  });

  it('dispatches via pluggable FetchTransport and respects AbortSignal', async () => {
    const captured: Array<{ url: string; method: string; body: string }> = [];
    setFetchTransport({
      async send(request) {
        const body = await request.text();
        captured.push({ url: request.url, method: request.method, body });
        return {
          status: 200,
          statusText: 'OK',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ echoed: body }),
        };
      },
    });

    const res = await fetch('https://api.example.test/echo', {
      method: 'POST',
      body: 'hello-ns',
    });
    expect(res.ok).toBe(true);
    expect(await res.json()).toEqual({ echoed: 'hello-ns' });
    expect(captured).toEqual([
      { url: 'https://api.example.test/echo', method: 'POST', body: 'hello-ns' },
    ]);

    // Pre-aborted signal rejects immediately
    const abortedSignal = new AbortController();
    abortedSignal.abort('user-cancel');
    await expect(
      fetch('https://api.example.test/echo', { signal: abortedSignal.signal }),
    ).rejects.toThrow('user-cancel');
  });
});

describe('WPT: WebSocket', () => {
  afterEach(() => {
    setWebSocketTransport(undefined);
  });

  it('handles lifecycle states, send/receive, error, and close via pluggable transport', () => {
    let serverCallbacks: WebSocketTransportCallbacks | undefined;
    const sent: unknown[] = [];

    setWebSocketTransport((_url, _protocols, callbacks) => {
      serverCallbacks = callbacks;
      return {
        send(data) {
          sent.push(data);
        },
        close(code = 1000, reason = '') {
          callbacks.onClose(code, reason, true);
        },
      };
    });

    expect(() => new WebSocket('http://invalid-scheme')).toThrow(SyntaxError);

    const ws = new WebSocket('wss://echo.example.test/socket', ['chat.v1']);
    expect(ws.readyState).toBe(WebSocket.CONNECTING);
    expect(() => ws.send('too-early')).toThrow(/CONNECTING/);

    const events: string[] = [];
    ws.onopen = () => events.push(`open:${ws.protocol}`);
    ws.onmessage = (ev) => events.push(`msg:${String(ev.data)}`);
    ws.onclose = (ev) => events.push(`close:${ev.code}:${ev.reason}:${ev.wasClean}`);

    serverCallbacks!.onOpen('chat.v1');
    expect(ws.readyState).toBe(WebSocket.OPEN);

    ws.send('hello');
    serverCallbacks!.onMessage('world');
    expect(sent).toEqual(['hello']);

    expect(() => ws.close(1001)).toThrow(); // 1001 invalid from client per WHATWG spec
    ws.close(1000, 'bye');
    expect(ws.readyState).toBe(WebSocket.CLOSED);
    expect(events).toEqual(['open:chat.v1', 'msg:world', 'close:1000:bye:true']);
  });
});
