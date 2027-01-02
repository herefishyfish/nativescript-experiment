# NativeScript Next Workspace Rules

## 1. Platform-First Architecture & Native Library Boundaries

- **Platform first, JS fallback:** Prefer registered OS-native implementations first, falling back to JS globals (`globalThis.*`) when absent.
- **Keep tiny/boundary-heavy logic in pure JS:** Do not cross JNI/N-API/FFI when pure JS is faster or simpler (e.g., `Headers`/`Request`/`Response` value types, batched CSPRNG `randomUUID()`, `AbortController`/`EventTarget`, pure-JS state/routing/XML/CSS parsing).
- **Never hand-roll OS stacks:** Do not write or maintain custom HTTP/1.1 or WebSocket parsers, custom cryptography (SHA/HMAC/AES/PBKDF2/HKDF), custom image format parsers, or custom 2D software rasterizers. Always bind to the platform's own SDK or standard ecosystem library:
  - **Android:** Use **NDK (C/C++)** only where Android or POSIX provides a direct native C API (e.g., POSIX `<fcntl.h>`/`<sys/stat.h>` filesystem, `getrandom(2)`, `AImageDecoder`, `AMediaCodec`, `ANativeWindow`). Use Android platform SDKs and standard ecosystem libraries everywhere else: **OkHttp** (HTTP/2, TLS, redirects, WebSockets), **`java.security` / `javax.crypto`** (Conscrypt/BoringSSL), **Glide** (image loading and caching), **ExoPlayer / Media3** (media), **`ConnectivityManager`** (network state).
  - **iOS:** `URLSession` / `URLSessionWebSocketTask`, `CryptoKit` / `CommonCrypto`, `NSCache` / `URLCache`, `AVPlayer`, `UINavigationController`, `NWPathMonitor`, `UserDefaults`.
  - **Windows:** WinUI 3 controls (`MediaPlayerElement`, `CommandBar`, `ScrollViewer`), WinHTTP (`winhttp.lib`), Windows CNG (`bcrypt.lib`), WIC (`windowscodecs.lib`), Win32 `CreateFileW`.
  - **Linux:** GTK4 controls (`GtkVideo`, `GtkPicture`, `GtkHeaderBar`, `GtkStack`), `GdkPixbuf` / `GdkTexture`, `libcurl`, OpenSSL `libcrypto` (`EVP_*`), POSIX/XDG APIs.

## 2. Engineering & Code Quality Invariants

- **Fix root causes:** Reject workarounds, arbitrary caps, timeouts, and caching crutches on slow code. On hot paths, measure and push toward hardware limits; keep cold bugfixes simple.
- **Size & typing discipline:** Every hand-authored production file under `packages/` and `tools/` must stay strictly `< 1,000` lines (target `< 850` lines), with `0 any`, `0 as unknown as`, and zero import cycles.
- **Single source of truth for protocols:** Never duplicate wire/batch constants by hand; update `scripts/generate-protocol-constants.mjs` and verify with `--check`.

## 3. Local Tooling, Windows Safety & Privacy

- **Never steal OS focus on Windows:** Always run WinUI 3 hosts and E2E tests headless/non-activating (`NS_NO_ACTIVATE=1`, `--hidden`, `DYAD_SELFTEST_OUT`, `windowsHide: true`).
- **Node/TS execution:** Do not invoke `yarn` directly; run TypeScript and Vitest via `node ./node_modules/typescript/bin/tsc` and `node ./node_modules/vitest/vitest.mjs`.
- **Privacy:** Never commit personal filesystem paths, LAN/VPN IP addresses, or mDNS device hostnames to git.
