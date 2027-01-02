import path from 'node:path';
import { fileURLToPath } from 'node:url';

export interface WebFetchLinuxMetadata {
  readonly packageName: '@ns-experiment/web-fetch-linux';
  readonly platform: 'linux';
  readonly cmakeTarget: 'ns_web_fetch_linux';
  readonly dlopenLibrary: 'libcurl.so.4';
  readonly transports: readonly ['libcurl-dlopen-http', 'posix-socket-websocket-fallback'];
}

export const WEB_FETCH_LINUX_METADATA: WebFetchLinuxMetadata = Object.freeze({
  packageName: '@ns-experiment/web-fetch-linux',
  platform: 'linux',
  cmakeTarget: 'ns_web_fetch_linux',
  dlopenLibrary: 'libcurl.so.4',
  transports: Object.freeze(['libcurl-dlopen-http', 'posix-socket-websocket-fallback'] as const),
});

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PACKAGE_ROOT = path.resolve(__dirname, '..');

export function getWebFetchLinuxPackageRoot(): string {
  return PACKAGE_ROOT;
}

export function getWebFetchLinuxPlatformDir(): string {
  return path.join(PACKAGE_ROOT, 'platforms', 'linux');
}

export function getWebFetchLinuxCppSourcePath(): string {
  return path.join(getWebFetchLinuxPlatformDir(), 'src', 'NsWebFetchLinux.cpp');
}

export interface LinuxFetchAbortSignalLike {
  readonly aborted: boolean;
  readonly reason?: unknown;
  addEventListener(type: string, listener: () => void, options?: { once?: boolean }): void;
  removeEventListener(type: string, listener: () => void): void;
}

export interface LinuxFetchRequestLike {
  readonly url: string;
  readonly method: string;
  readonly headers: Iterable<[string, string]>;
  readonly body: Uint8Array | null;
  readonly redirect: 'follow' | 'error' | 'manual';
  readonly signal: LinuxFetchAbortSignalLike | null;
}

export interface LinuxFetchTransportResponse {
  status: number;
  statusText?: string | undefined;
  headers?: ReadonlyArray<readonly [string, string]> | undefined;
  body?: Uint8Array | string | ArrayBuffer | null | undefined;
  url?: string | undefined;
  redirected?: boolean | undefined;
}

export interface LinuxFetchTransport {
  send(request: LinuxFetchRequestLike): Promise<LinuxFetchTransportResponse>;
}

export type LinuxWebSocketData = string | ArrayBuffer | ArrayBufferView;

export interface LinuxWebSocketCallbacks {
  onOpen(protocol?: string, extensions?: string): void;
  onMessage(data: string | ArrayBuffer | Uint8Array): void;
  onError(error?: unknown): void;
  onClose(code: number, reason: string, wasClean: boolean): void;
}

export interface LinuxWebSocketConnection {
  send(data: LinuxWebSocketData): void;
  close(code?: number, reason?: string): void;
}

export type LinuxWebSocketTransportFactory = (
  url: string,
  protocols: readonly string[],
  callbacks: LinuxWebSocketCallbacks,
) => LinuxWebSocketConnection;

export interface LinuxNativeRequestPayload {
  readonly requestId: number;
  readonly url: string;
  readonly method: string;
  readonly headers: ReadonlyArray<readonly [string, string]>;
  readonly body: Uint8Array | null;
  readonly redirect: 'follow' | 'error' | 'manual';
}

export interface LinuxCurlFetchBinding {
  executeRequest(payload: LinuxNativeRequestPayload): Promise<LinuxFetchTransportResponse>;
  cancelRequest(requestId: number): void;
}

export interface LinuxPosixWebSocketBinding {
  connect(
    url: string,
    protocols: readonly string[],
    callbacks: LinuxWebSocketCallbacks,
  ): LinuxWebSocketConnection;
}

export interface LinuxWebFetchPlatformRegistrar {
  registerPlatformFetchTransport(transport: LinuxFetchTransport | undefined): void;
  registerPlatformWebSocketTransport(factory: LinuxWebSocketTransportFactory | undefined): void;
}

/** Backwards-compatible registrar shape using legacy fallback method names. */
export interface LinuxWebFetchFallbackRegistrar {
  registerNativeFetchFallback(transport: LinuxFetchTransport | undefined): void;
  registerNativeWebSocketFallback(factory: LinuxWebSocketTransportFactory | undefined): void;
}

let nextLinuxRequestId = 1;

function createAbortError(reason?: unknown): Error {
  if (reason !== undefined) {
    return reason instanceof Error ? reason : new Error(String(reason));
  }
  const err = new Error('The operation was aborted.');
  err.name = 'AbortError';
  return err;
}

export function createLinuxFetchTransport(
  binding: LinuxCurlFetchBinding,
): LinuxFetchTransport {
  return {
    async send(request: LinuxFetchRequestLike): Promise<LinuxFetchTransportResponse> {
      const signal = request.signal;
      if (signal?.aborted) {
        throw createAbortError(signal.reason);
      }

      const requestId = nextLinuxRequestId++;
      const headers: Array<readonly [string, string]> = [];
      for (const entry of request.headers) {
        headers.push([entry[0], entry[1]]);
      }

      const onAbort = (): void => {
        binding.cancelRequest(requestId);
      };
      signal?.addEventListener('abort', onAbort, { once: true });

      try {
        return await binding.executeRequest({
          requestId,
          url: request.url,
          method: request.method,
          headers,
          body: request.body ? request.body.slice() : null,
          redirect: request.redirect,
        });
      } finally {
        signal?.removeEventListener('abort', onAbort);
      }
    },
  };
}

export function createLinuxWebSocketTransport(
  binding: LinuxPosixWebSocketBinding,
): LinuxWebSocketTransportFactory {
  return (url, protocols, callbacks) => binding.connect(url, protocols, callbacks);
}

/**
 * Registers Linux libcurl/POSIX fetch and WebSocket transports as platform-first
 * backends (preferred over host `globalThis.fetch` / `globalThis.WebSocket`).
 */
export function installLinuxWebFetchPlatform(
  registrar: LinuxWebFetchPlatformRegistrar,
  bindings: {
    readonly fetchBinding?: LinuxCurlFetchBinding | undefined;
    readonly webSocketBinding?: LinuxPosixWebSocketBinding | undefined;
  },
): void {
  if (bindings.fetchBinding !== undefined) {
    registrar.registerPlatformFetchTransport(createLinuxFetchTransport(bindings.fetchBinding));
  }
  if (bindings.webSocketBinding !== undefined) {
    registrar.registerPlatformWebSocketTransport(
      createLinuxWebSocketTransport(bindings.webSocketBinding),
    );
  }
}

/** Backwards-compatible alias for {@link installLinuxWebFetchPlatform}. */
export function installLinuxWebFetchFallback(
  registrar: LinuxWebFetchFallbackRegistrar,
  bindings: {
    readonly fetchBinding?: LinuxCurlFetchBinding | undefined;
    readonly webSocketBinding?: LinuxPosixWebSocketBinding | undefined;
  },
): void {
  if (bindings.fetchBinding !== undefined) {
    registrar.registerNativeFetchFallback(createLinuxFetchTransport(bindings.fetchBinding));
  }
  if (bindings.webSocketBinding !== undefined) {
    registrar.registerNativeWebSocketFallback(
      createLinuxWebSocketTransport(bindings.webSocketBinding),
    );
  }
}
