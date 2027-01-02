import path from 'node:path';
import { fileURLToPath } from 'node:url';

export interface WebFetchAndroidMetadata {
  readonly packageName: '@ns-experiment/web-fetch-android';
  readonly platform: 'android';
  readonly ndkLibraryName: 'ns_web_fetch_ndk';
  readonly tlsBridgeClass: 'org.nativescript.experiment.webfetch.NsAndroidTlsBridge';
  readonly transports: readonly ['ndk-posix-http1', 'ndk-rfc6455-websocket'];
}

export const WEB_FETCH_ANDROID_METADATA: WebFetchAndroidMetadata = Object.freeze({
  packageName: '@ns-experiment/web-fetch-android',
  platform: 'android',
  ndkLibraryName: 'ns_web_fetch_ndk',
  tlsBridgeClass: 'org.nativescript.experiment.webfetch.NsAndroidTlsBridge',
  transports: Object.freeze(['ndk-posix-http1', 'ndk-rfc6455-websocket'] as const),
});

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PACKAGE_ROOT = path.resolve(__dirname, '..');

export function getWebFetchAndroidPackageRoot(): string {
  return PACKAGE_ROOT;
}

export function getWebFetchAndroidPlatformDir(): string {
  return path.join(PACKAGE_ROOT, 'platforms', 'android');
}

export function getWebFetchAndroidNdkCppDir(): string {
  return path.join(getWebFetchAndroidPlatformDir(), 'src', 'main', 'cpp');
}

export function getWebFetchAndroidTlsBridgePath(): string {
  return path.join(
    getWebFetchAndroidPlatformDir(),
    'src',
    'main',
    'java',
    'org',
    'nativescript',
    'experiment',
    'webfetch',
    'NsAndroidTlsBridge.kt',
  );
}

export interface AndroidFetchAbortSignalLike {
  readonly aborted: boolean;
  readonly reason?: unknown;
  addEventListener(type: string, listener: () => void, options?: { once?: boolean }): void;
  removeEventListener(type: string, listener: () => void): void;
}

export interface AndroidFetchRequestLike {
  readonly url: string;
  readonly method: string;
  readonly headers: Iterable<[string, string]>;
  readonly body: Uint8Array | null;
  readonly redirect: 'follow' | 'error' | 'manual';
  readonly signal: AndroidFetchAbortSignalLike | null;
}

export interface AndroidFetchTransportResponse {
  status: number;
  statusText?: string | undefined;
  headers?: ReadonlyArray<readonly [string, string]> | undefined;
  body?: Uint8Array | string | ArrayBuffer | null | undefined;
  url?: string | undefined;
  redirected?: boolean | undefined;
}

export interface AndroidFetchTransport {
  send(request: AndroidFetchRequestLike): Promise<AndroidFetchTransportResponse>;
}

export type AndroidWebSocketData = string | ArrayBuffer | ArrayBufferView;

export interface AndroidWebSocketCallbacks {
  onOpen(protocol?: string, extensions?: string): void;
  onMessage(data: string | ArrayBuffer | Uint8Array): void;
  onError(error?: unknown): void;
  onClose(code: number, reason: string, wasClean: boolean): void;
}

export interface AndroidWebSocketConnection {
  send(data: AndroidWebSocketData): void;
  close(code?: number, reason?: string): void;
}

export type AndroidWebSocketTransportFactory = (
  url: string,
  protocols: readonly string[],
  callbacks: AndroidWebSocketCallbacks,
) => AndroidWebSocketConnection;

export interface AndroidNdkRequestPayload {
  readonly requestId: number;
  readonly url: string;
  readonly method: string;
  readonly headers: ReadonlyArray<readonly [string, string]>;
  readonly body: Uint8Array | null;
  readonly redirect: 'follow' | 'error' | 'manual';
}

export interface AndroidNdkFetchBinding {
  executeHttp1(payload: AndroidNdkRequestPayload): Promise<AndroidFetchTransportResponse>;
  cancelRequest?(requestId: number): void;
}

export interface AndroidNdkWebSocketBinding {
  connect(
    url: string,
    protocols: readonly string[],
    callbacks: AndroidWebSocketCallbacks,
  ): AndroidWebSocketConnection;
}

export interface AndroidWebFetchPlatformRegistrar {
  registerPlatformFetchTransport(transport: AndroidFetchTransport | undefined): void;
  registerPlatformWebSocketTransport(factory: AndroidWebSocketTransportFactory | undefined): void;
}

/** Backwards-compatible registrar shape using legacy fallback method names. */
export interface AndroidWebFetchFallbackRegistrar {
  registerNativeFetchFallback(transport: AndroidFetchTransport | undefined): void;
  registerNativeWebSocketFallback(factory: AndroidWebSocketTransportFactory | undefined): void;
}

let nextAndroidRequestId = 1;

function createAbortError(reason?: unknown): Error {
  if (reason !== undefined) {
    return reason instanceof Error ? reason : new Error(String(reason));
  }
  const err = new Error('The operation was aborted.');
  err.name = 'AbortError';
  return err;
}

export function createAndroidFetchTransport(
  binding: AndroidNdkFetchBinding,
): AndroidFetchTransport {
  return {
    async send(request: AndroidFetchRequestLike): Promise<AndroidFetchTransportResponse> {
      const signal = request.signal;
      if (signal?.aborted) {
        throw createAbortError(signal.reason);
      }

      const requestId = nextAndroidRequestId++;
      const headers: Array<readonly [string, string]> = [];
      for (const entry of request.headers) {
        headers.push([entry[0], entry[1]]);
      }

      const onAbort = (): void => {
        binding.cancelRequest?.(requestId);
      };
      signal?.addEventListener('abort', onAbort, { once: true });

      try {
        return await binding.executeHttp1({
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

export function createAndroidWebSocketTransport(
  binding: AndroidNdkWebSocketBinding,
): AndroidWebSocketTransportFactory {
  return (url, protocols, callbacks) => binding.connect(url, protocols, callbacks);
}

/**
 * Registers Android NDK fetch and WebSocket transports as platform-first
 * backends (preferred over host `globalThis.fetch` / `globalThis.WebSocket`).
 */
export function installAndroidWebFetchPlatform(
  registrar: AndroidWebFetchPlatformRegistrar,
  bindings: {
    readonly fetchBinding?: AndroidNdkFetchBinding | undefined;
    readonly webSocketBinding?: AndroidNdkWebSocketBinding | undefined;
  },
): void {
  if (bindings.fetchBinding !== undefined) {
    registrar.registerPlatformFetchTransport(createAndroidFetchTransport(bindings.fetchBinding));
  }
  if (bindings.webSocketBinding !== undefined) {
    registrar.registerPlatformWebSocketTransport(
      createAndroidWebSocketTransport(bindings.webSocketBinding),
    );
  }
}

/** Backwards-compatible alias for {@link installAndroidWebFetchPlatform}. */
export function installAndroidWebFetchFallback(
  registrar: AndroidWebFetchFallbackRegistrar,
  bindings: {
    readonly fetchBinding?: AndroidNdkFetchBinding | undefined;
    readonly webSocketBinding?: AndroidNdkWebSocketBinding | undefined;
  },
): void {
  if (bindings.fetchBinding !== undefined) {
    registrar.registerNativeFetchFallback(createAndroidFetchTransport(bindings.fetchBinding));
  }
  if (bindings.webSocketBinding !== undefined) {
    registrar.registerNativeWebSocketFallback(
      createAndroidWebSocketTransport(bindings.webSocketBinding),
    );
  }
}
