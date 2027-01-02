/**
 * Zero-Mason Android Standard SharedArrayBuffer (SAB) command bridge (`BACKEND_STANDARD = 1`).
 *
 * Thin re-export barrel over decomposed `sab/{protocol,mappers,ring,session}.ts`.
 */

export * from './sab/protocol.js';
export * from './sab/mappers.js';
export * from './sab/ring.js';
export * from './sab/session.js';
