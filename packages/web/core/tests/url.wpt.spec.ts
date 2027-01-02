import { describe, expect, it } from 'vitest';
import { URL, URLSearchParams } from '../src/index.js';

describe('WPT: URL & URLSearchParams', () => {
  it('parses absolute URLs, strips default ports, and resolves relative paths with dot segments', () => {
    const u = new URL('https://user:pass@Example.COM:443/a/b/../c/./d?foo=1&bar=2#sec');
    expect(u.protocol).toBe('https:');
    expect(u.username).toBe('user');
    expect(u.password).toBe('pass');
    expect(u.hostname).toBe('example.com');
    expect(u.port).toBe('');
    expect(u.host).toBe('example.com');
    expect(u.origin).toBe('https://example.com');
    expect(u.pathname).toBe('/a/c/d');
    expect(u.search).toBe('?foo=1&bar=2');
    expect(u.hash).toBe('#sec');

    const rel = new URL('../img/logo.png?v=2', 'https://cdn.example.com:8443/app/pages/home.html');
    expect(rel.href).toBe('https://cdn.example.com:8443/app/img/logo.png?v=2');
    expect(rel.origin).toBe('https://cdn.example.com:8443');

    const ipv6 = new URL('http://[::1]:8080/api');
    expect(ipv6.hostname).toBe('[::1]');
    expect(ipv6.port).toBe('8080');
    expect(ipv6.host).toBe('[::1]:8080');
  });

  it('keeps URL.search and URL.searchParams live-synchronized', () => {
    const u = new URL('https://example.com/search?q=hello+world&tag=a&tag=b');
    expect(u.searchParams.get('q')).toBe('hello world');
    expect(u.searchParams.getAll('tag')).toEqual(['a', 'b']);

    u.searchParams.set('tag', 'c');
    u.searchParams.append('page', '2');
    expect(u.search).toBe('?q=hello+world&tag=c&page=2');

    u.search = '?x=1&y=2';
    expect(u.searchParams.get('x')).toBe('1');
    expect(u.searchParams.get('q')).toBeNull();
    expect(u.searchParams.size).toBe(2);
  });

  it('implements URLSearchParams operations including sort and value-filtered delete/has', () => {
    const p = new URLSearchParams([
      ['b', '2'],
      ['a', '1'],
      ['b', '3'],
    ]);
    expect(p.size).toBe(3);
    expect(p.has('b', '3')).toBe(true);
    expect(p.has('b', '9')).toBe(false);

    p.delete('b', '2');
    expect(p.getAll('b')).toEqual(['3']);

    p.sort();
    expect(p.toString()).toBe('a=1&b=3');

    expect(URL.canParse('https://valid.test')).toBe(true);
    expect(URL.canParse('not a url')).toBe(false);
    expect(URL.parse('not a url')).toBeNull();
    expect(URL.parse('/path', 'https://base.test')?.href).toBe('https://base.test/path');
  });
});
