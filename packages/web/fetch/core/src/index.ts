export { Headers, type HeadersInit } from './headers.js';

export {
  Request,
  Response,
  fetch,
  getFetchTransport,
  getNativeFetchFallback,
  getPlatformFetchTransport,
  registerNativeFetchFallback,
  registerPlatformFetchTransport,
  setFetchTransport,
  type BodyInit,
  type FetchAbortSignalLike,
  type FetchTransport,
  type FetchTransportResponse,
  type RequestInit,
  type ResponseInit,
} from './fetch.js';

export {
  WebSocket,
  getNativeWebSocketFallback,
  getPlatformWebSocketTransport,
  getWebSocketTransport,
  registerNativeWebSocketFallback,
  registerPlatformWebSocketTransport,
  setWebSocketTransport,
  type WebSocketCloseEvent,
  type WebSocketData,
  type WebSocketEvent,
  type WebSocketMessageEvent,
  type WebSocketTransportCallbacks,
  type WebSocketTransportConnection,
  type WebSocketTransportFactory,
} from './websocket.js';
