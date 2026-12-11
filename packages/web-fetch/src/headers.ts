export type HeadersInit =
  | Headers
  | ReadonlyArray<readonly [string, string]>
  | Record<string, string>;

const HEADER_NAME_REGEX = /^[!#$%&'*+\-.^_`|~0-9A-Za-z]+$/;

function normalizeHeaderName(name: string): string {
  const str = String(name);
  if (!HEADER_NAME_REGEX.test(str)) {
    throw new TypeError(`Invalid header name: "${str}"`);
  }
  return str.toLowerCase();
}

function normalizeHeaderValue(value: string): string {
  const str = String(value);
  if (/[\r\n\0]/.test(str)) {
    throw new TypeError(`Invalid header value: "${str}"`);
  }
  return str.replace(/^[ \t]+|[ \t]+$/g, '');
}

export class Headers implements Iterable<[string, string]> {
  private readonly _map = new Map<string, string>();
  private readonly _setCookies: string[] = [];

  constructor(init?: HeadersInit) {
    if (init === undefined || init === null) {
      return;
    }

    if (init instanceof Headers) {
      for (const [k, v] of init._map.entries()) {
        this._map.set(k, v);
      }
      this._setCookies.push(...init._setCookies);
    } else if (Array.isArray(init)) {
      for (const pair of init) {
        if (!Array.isArray(pair) || pair.length !== 2) {
          throw new TypeError('Headers tuple sequence must contain [name, value] pairs.');
        }
        this.append(pair[0], pair[1]);
      }
    } else if (typeof init === 'object') {
      for (const [k, v] of Object.entries(init)) {
        this.append(k, v);
      }
    } else {
      throw new TypeError('Invalid HeadersInit argument.');
    }
  }

  append(name: string, value: string): void {
    const key = normalizeHeaderName(name);
    const val = normalizeHeaderValue(value);

    if (key === 'set-cookie') {
      this._setCookies.push(val);
    }

    const existing = this._map.get(key);
    this._map.set(key, existing === undefined ? val : `${existing}, ${val}`);
  }

  delete(name: string): void {
    const key = normalizeHeaderName(name);
    this._map.delete(key);
    if (key === 'set-cookie') {
      this._setCookies.length = 0;
    }
  }

  get(name: string): string | null {
    const key = normalizeHeaderName(name);
    return this._map.get(key) ?? null;
  }

  getSetCookie(): string[] {
    return this._setCookies.slice();
  }

  has(name: string): boolean {
    const key = normalizeHeaderName(name);
    return this._map.has(key);
  }

  set(name: string, value: string): void {
    const key = normalizeHeaderName(name);
    const val = normalizeHeaderValue(value);
    this._map.set(key, val);
    if (key === 'set-cookie') {
      this._setCookies.length = 0;
      this._setCookies.push(val);
    }
  }

  forEach(
    callbackfn: (value: string, key: string, parent: Headers) => void,
    thisArg?: unknown,
  ): void {
    for (const [k, v] of this.entries()) {
      callbackfn.call(thisArg, v, k, this);
    }
  }

  *entries(): IterableIterator<[string, string]> {
    const keys = Array.from(this._map.keys()).sort();
    for (const k of keys) {
      if (k === 'set-cookie') {
        for (const cookie of this._setCookies) {
          yield ['set-cookie', cookie];
        }
      } else {
        yield [k, this._map.get(k)!];
      }
    }
  }

  *keys(): IterableIterator<string> {
    for (const [k] of this.entries()) {
      yield k;
    }
  }

  *values(): IterableIterator<string> {
    for (const [, v] of this.entries()) {
      yield v;
    }
  }

  [Symbol.iterator](): IterableIterator<[string, string]> {
    return this.entries();
  }
}
