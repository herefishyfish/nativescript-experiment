export type URLSearchParamsInit =
  | string
  | URLSearchParams
  | ReadonlyArray<readonly [string, string]>
  | Record<string, string>;

const SPECIAL_PORTS: Readonly<Record<string, string>> = {
  'http:': '80',
  'https:': '443',
  'ws:': '80',
  'wss:': '443',
  'ftp:': '21',
};

function encodeFormComponent(str: string): string {
  return encodeURIComponent(str)
    .replace(/%20/g, '+')
    .replace(/[!'()*~]/g, (c) => {
      if (c === '*' || c === '~') return c;
      return `%${c.charCodeAt(0).toString(16).toUpperCase()}`;
    });
}

function decodeFormComponent(str: string): string {
  const withSpaces = str.replace(/\+/g, ' ');
  try {
    return decodeURIComponent(withSpaces);
  } catch {
    return withSpaces;
  }
}

export class URLSearchParams implements Iterable<[string, string]> {
  private _entries: Array<[string, string]> = [];
  private _onChange: (() => void) | undefined;

  constructor(init?: URLSearchParamsInit) {
    if (init === undefined || init === null) {
      return;
    }

    if (typeof init === 'string') {
      this._parseFromString(init);
    } else if (init instanceof URLSearchParams) {
      for (const [k, v] of init._entries) {
        this._entries.push([k, v]);
      }
    } else if (Symbol.iterator in Object(init)) {
      for (const pair of init as Iterable<readonly [string, string]>) {
        const arr = Array.from(pair);
        if (arr.length !== 2) {
          throw new TypeError(
            "Failed to construct 'URLSearchParams': Each query pair must be a name/value tuple of length 2.",
          );
        }
        this._entries.push([String(arr[0]), String(arr[1])]);
      }
    } else if (typeof init === 'object') {
      for (const [k, v] of Object.entries(init)) {
        this._entries.push([String(k), String(v)]);
      }
    } else {
      throw new TypeError("Failed to construct 'URLSearchParams': Invalid init argument.");
    }
  }

  /** @internal */
  _bindOnChange(cb: () => void): void {
    this._onChange = cb;
  }

  /** @internal */
  _replaceFromQuery(query: string): void {
    this._entries = [];
    this._parseFromString(query);
  }

  private _parseFromString(raw: string): void {
    const stripped = raw.startsWith('?') ? raw.slice(1) : raw;
    if (!stripped) return;
    const parts = stripped.split('&');
    for (const part of parts) {
      if (part === '') continue;
      const eq = part.indexOf('=');
      if (eq === -1) {
        this._entries.push([decodeFormComponent(part), '']);
      } else {
        this._entries.push([
          decodeFormComponent(part.slice(0, eq)),
          decodeFormComponent(part.slice(eq + 1)),
        ]);
      }
    }
  }

  get size(): number {
    return this._entries.length;
  }

  append(name: string, value: string): void {
    this._entries.push([String(name), String(value)]);
    this._onChange?.();
  }

  delete(name: string, value?: string): void {
    const key = String(name);
    const hasVal = value !== undefined;
    const targetVal = hasVal ? String(value) : '';
    const before = this._entries.length;
    this._entries = this._entries.filter(([k, v]) => {
      if (k !== key) return true;
      if (hasVal) return v !== targetVal;
      return false;
    });
    if (this._entries.length !== before) {
      this._onChange?.();
    }
  }

  get(name: string): string | null {
    const key = String(name);
    for (const [k, v] of this._entries) {
      if (k === key) return v;
    }
    return null;
  }

  getAll(name: string): string[] {
    const key = String(name);
    const out: string[] = [];
    for (const [k, v] of this._entries) {
      if (k === key) out.push(v);
    }
    return out;
  }

  has(name: string, value?: string): boolean {
    const key = String(name);
    const hasVal = value !== undefined;
    const targetVal = hasVal ? String(value) : '';
    for (const [k, v] of this._entries) {
      if (k === key && (!hasVal || v === targetVal)) {
        return true;
      }
    }
    return false;
  }

  set(name: string, value: string): void {
    const key = String(name);
    const val = String(value);
    let found = false;
    const next: Array<[string, string]> = [];
    for (const entry of this._entries) {
      if (entry[0] === key) {
        if (!found) {
          next.push([key, val]);
          found = true;
        }
      } else {
        next.push(entry);
      }
    }
    if (!found) {
      next.push([key, val]);
    }
    this._entries = next;
    this._onChange?.();
  }

  sort(): void {
    // WHATWG spec: sort by UTF-16 code units, stable
    this._entries.sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
    this._onChange?.();
  }

  forEach(
    callbackfn: (value: string, key: string, parent: URLSearchParams) => void,
    thisArg?: unknown,
  ): void {
    for (const [k, v] of this._entries.slice()) {
      callbackfn.call(thisArg, v, k, this);
    }
  }

  *entries(): IterableIterator<[string, string]> {
    for (const [k, v] of this._entries) {
      yield [k, v];
    }
  }

  *keys(): IterableIterator<string> {
    for (const [k] of this._entries) {
      yield k;
    }
  }

  *values(): IterableIterator<string> {
    for (const [, v] of this._entries) {
      yield v;
    }
  }

  [Symbol.iterator](): IterableIterator<[string, string]> {
    return this.entries();
  }

  toString(): string {
    return this._entries
      .map(([k, v]) => `${encodeFormComponent(k)}=${encodeFormComponent(v)}`)
      .join('&');
  }
}

interface ParsedUrlParts {
  protocol: string;
  username: string;
  password: string;
  hostname: string;
  port: string;
  pathname: string;
  search: string;
  hash: string;
  hasAuthority: boolean;
}

const SCHEME_REGEX = /^([a-zA-Z][a-zA-Z0-9+.-]*):/;

function normalizeDotSegments(path: string): string {
  const leadingSlash = path.startsWith('/');
  const trailingSlash =
    path.endsWith('/') || path.endsWith('/.') || path.endsWith('/..') || path === '.' || path === '..';
  const segments = path.split('/');
  const output: string[] = [];

  for (const seg of segments) {
    if (seg === '' || seg === '.') {
      continue;
    }
    if (seg === '..') {
      if (output.length > 0) {
        output.pop();
      }
    } else {
      output.push(seg);
    }
  }

  let result = (leadingSlash ? '/' : '') + output.join('/');
  if (trailingSlash && !result.endsWith('/')) {
    result += '/';
  }
  return result || (leadingSlash ? '/' : '');
}

function parseAuthority(
  authority: string,
  protocol: string,
): { username: string; password: string; hostname: string; port: string } {
  let userinfo = '';
  let hostport = authority;
  const atIdx = authority.lastIndexOf('@');
  if (atIdx !== -1) {
    userinfo = authority.slice(0, atIdx);
    hostport = authority.slice(atIdx + 1);
  }

  let username = '';
  let password = '';
  if (userinfo) {
    const colon = userinfo.indexOf(':');
    if (colon === -1) {
      username = userinfo;
    } else {
      username = userinfo.slice(0, colon);
      password = userinfo.slice(colon + 1);
    }
  }

  let hostname = '';
  let port = '';
  if (hostport.startsWith('[')) {
    const closeBracket = hostport.indexOf(']');
    if (closeBracket === -1) {
      throw new TypeError(`Invalid URL: unclosed IPv6 host in "${authority}"`);
    }
    hostname = hostport.slice(0, closeBracket + 1).toLowerCase();
    const rest = hostport.slice(closeBracket + 1);
    if (rest.startsWith(':')) {
      port = rest.slice(1);
    } else if (rest !== '') {
      throw new TypeError(`Invalid URL: unexpected characters after IPv6 host in "${authority}"`);
    }
  } else {
    const colon = hostport.lastIndexOf(':');
    if (colon !== -1) {
      hostname = hostport.slice(0, colon).toLowerCase();
      port = hostport.slice(colon + 1);
    } else {
      hostname = hostport.toLowerCase();
    }
  }

  if (port !== '') {
    if (!/^\d+$/.test(port)) {
      throw new TypeError(`Invalid URL: invalid port "${port}"`);
    }
    const portNum = Number(port);
    if (portNum > 65535) {
      throw new TypeError(`Invalid URL: port ${port} out of range`);
    }
    port = String(portNum);
    if (SPECIAL_PORTS[protocol] === port) {
      port = '';
    }
  }

  if (protocol in SPECIAL_PORTS && hostname === '') {
    throw new TypeError(`Invalid URL: missing host for special scheme "${protocol}"`);
  }

  return { username, password, hostname, port };
}

function parseAbsoluteUrl(raw: string): ParsedUrlParts {
  const input = raw.trim();
  const schemeMatch = SCHEME_REGEX.exec(input);
  if (!schemeMatch) {
    throw new TypeError(`Invalid URL: "${raw}"`);
  }

  const protocol = `${schemeMatch[1]!.toLowerCase()}:`;
  let rest = input.slice(schemeMatch[0].length);

  let hash = '';
  const hashIdx = rest.indexOf('#');
  if (hashIdx !== -1) {
    hash = rest.slice(hashIdx);
    rest = rest.slice(0, hashIdx);
  }

  let search = '';
  const queryIdx = rest.indexOf('?');
  if (queryIdx !== -1) {
    search = rest.slice(queryIdx);
    rest = rest.slice(0, queryIdx);
  }

  let username = '';
  let password = '';
  let hostname = '';
  let port = '';
  let pathname = '';
  let hasAuthority = false;

  if (rest.startsWith('//')) {
    hasAuthority = true;
    const afterSlashes = rest.slice(2);
    const pathIdx = afterSlashes.indexOf('/');
    const authority = pathIdx === -1 ? afterSlashes : afterSlashes.slice(0, pathIdx);
    pathname = pathIdx === -1 ? (protocol in SPECIAL_PORTS ? '/' : '') : afterSlashes.slice(pathIdx);

    if (authority !== '' || protocol in SPECIAL_PORTS) {
      const parsedAuth = parseAuthority(authority, protocol);
      username = parsedAuth.username;
      password = parsedAuth.password;
      hostname = parsedAuth.hostname;
      port = parsedAuth.port;
    }
    if (pathname) {
      pathname = normalizeDotSegments(pathname);
    }
  } else {
    if (protocol in SPECIAL_PORTS) {
      throw new TypeError(`Invalid URL: "${raw}"`);
    }
    pathname = rest;
  }

  return {
    protocol,
    username,
    password,
    hostname,
    port,
    pathname,
    search: search === '?' ? '' : search,
    hash: hash === '#' ? '' : hash,
    hasAuthority,
  };
}

function resolveWithBase(inputRaw: string, baseRaw: string): ParsedUrlParts {
  const input = inputRaw.trim();
  if (SCHEME_REGEX.test(input)) {
    return parseAbsoluteUrl(input);
  }

  const base = parseAbsoluteUrl(baseRaw);

  if (input === '') {
    return base;
  }

  if (input.startsWith('//')) {
    return parseAbsoluteUrl(`${base.protocol}${input}`);
  }

  let rest = input;
  let hash = '';
  const hashIdx = rest.indexOf('#');
  if (hashIdx !== -1) {
    hash = rest.slice(hashIdx);
    rest = rest.slice(0, hashIdx);
  }

  let search = '';
  const queryIdx = rest.indexOf('?');
  if (queryIdx !== -1) {
    search = rest.slice(queryIdx);
    rest = rest.slice(0, queryIdx);
  }

  if (rest === '' && search === '' && hash !== '') {
    return { ...base, hash: hash === '#' ? '' : hash };
  }

  if (rest === '' && search !== '') {
    return {
      ...base,
      search: search === '?' ? '' : search,
      hash: hash === '#' ? '' : hash,
    };
  }

  let pathname: string;
  if (rest.startsWith('/')) {
    pathname = normalizeDotSegments(rest);
  } else {
    const baseDir = base.pathname.includes('/')
      ? base.pathname.slice(0, base.pathname.lastIndexOf('/') + 1)
      : '/';
    pathname = normalizeDotSegments(`${baseDir}${rest}`);
  }

  return {
    ...base,
    pathname,
    search: search === '?' ? '' : search,
    hash: hash === '#' ? '' : hash,
  };
}

export class URL {
  private _parts: ParsedUrlParts;
  private readonly _searchParams: URLSearchParams;

  constructor(url: string | URL, base?: string | URL) {
    const urlStr = String(url);
    this._parts =
      base !== undefined
        ? resolveWithBase(urlStr, String(base))
        : parseAbsoluteUrl(urlStr);

    this._searchParams = new URLSearchParams(this._parts.search);
    this._searchParams._bindOnChange(() => {
      const serialized = this._searchParams.toString();
      this._parts.search = serialized ? `?${serialized}` : '';
    });
  }

  get href(): string {
    let auth = '';
    if (this._parts.hasAuthority) {
      let userInfo = '';
      if (this._parts.username || this._parts.password) {
        userInfo = this._parts.password
          ? `${this._parts.username}:${this._parts.password}@`
          : `${this._parts.username}@`;
      }
      auth = `//${userInfo}${this.host}`;
    }
    return `${this._parts.protocol}${auth}${this._parts.pathname}${this._parts.search}${this._parts.hash}`;
  }

  set href(value: string) {
    this._parts = parseAbsoluteUrl(String(value));
    this._searchParams._replaceFromQuery(this._parts.search);
  }

  get origin(): string {
    if (this._parts.protocol in SPECIAL_PORTS && this._parts.hostname) {
      return `${this._parts.protocol}//${this.host}`;
    }
    return 'null';
  }

  get protocol(): string {
    return this._parts.protocol;
  }

  set protocol(value: string) {
    const normalized = String(value).replace(/:$/, '').toLowerCase();
    if (/^[a-z][a-z0-9+.-]*$/.test(normalized)) {
      this._parts.protocol = `${normalized}:`;
      if (SPECIAL_PORTS[this._parts.protocol] === this._parts.port) {
        this._parts.port = '';
      }
    }
  }

  get username(): string {
    return this._parts.username;
  }

  set username(value: string) {
    this._parts.username = String(value);
  }

  get password(): string {
    return this._parts.password;
  }

  set password(value: string) {
    this._parts.password = String(value);
  }

  get host(): string {
    return this._parts.port ? `${this._parts.hostname}:${this._parts.port}` : this._parts.hostname;
  }

  set host(value: string) {
    const parsed = parseAuthority(String(value), this._parts.protocol);
    this._parts.hostname = parsed.hostname;
    this._parts.port = parsed.port;
  }

  get hostname(): string {
    return this._parts.hostname;
  }

  set hostname(value: string) {
    const v = String(value).trim().toLowerCase();
    if (v) {
      this._parts.hostname = v;
    }
  }

  get port(): string {
    return this._parts.port;
  }

  set port(value: string) {
    const v = String(value).trim();
    if (v === '') {
      this._parts.port = '';
      return;
    }
    if (/^\d+$/.test(v)) {
      const n = Number(v);
      if (n <= 65535) {
        const s = String(n);
        this._parts.port = SPECIAL_PORTS[this._parts.protocol] === s ? '' : s;
      }
    }
  }

  get pathname(): string {
    return this._parts.pathname;
  }

  set pathname(value: string) {
    const v = String(value);
    this._parts.pathname = this._parts.hasAuthority
      ? normalizeDotSegments(v.startsWith('/') ? v : `/${v}`)
      : v;
  }

  get search(): string {
    return this._parts.search;
  }

  set search(value: string) {
    const v = String(value);
    if (v === '' || v === '?') {
      this._parts.search = '';
      this._searchParams._replaceFromQuery('');
    } else {
      this._parts.search = v.startsWith('?') ? v : `?${v}`;
      this._searchParams._replaceFromQuery(this._parts.search);
    }
  }

  get searchParams(): URLSearchParams {
    return this._searchParams;
  }

  get hash(): string {
    return this._parts.hash;
  }

  set hash(value: string) {
    const v = String(value);
    if (v === '' || v === '#') {
      this._parts.hash = '';
    } else {
      this._parts.hash = v.startsWith('#') ? v : `#${v}`;
    }
  }

  toString(): string {
    return this.href;
  }

  toJSON(): string {
    return this.href;
  }

  static canParse(url: string | URL, base?: string | URL): boolean {
    try {
      new URL(url, base);
      return true;
    } catch {
      return false;
    }
  }

  static parse(url: string | URL, base?: string | URL): URL | null {
    try {
      return new URL(url, base);
    } catch {
      return null;
    }
  }
}
