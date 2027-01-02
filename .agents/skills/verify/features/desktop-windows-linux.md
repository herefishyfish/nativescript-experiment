# Desktop Windows (WinUI 3) & Linux (GTK4 / WSL2) E2E parity

All five NativeScript Next showcase apps (**Dyad Desktop**, **Markets Solid**, **GitHub Angular**, **Bluesky React**, and **Podcast Vue**) compile and execute natively on both Windows (WinUI 3 C++20 / .NET 10 + modular `NativeScript.Mason.dll`) and Linux (WSL2 Ubuntu / WSLg GTK4 + modular `libmasonkit.so` + `libfontmanager.so`). Both runners share `scripts/e2e/pixel-checks.mjs` with Android so non-blank RGB/stdDev checks, screen diffs, and transition blank-frame detection use identical criteria across all three platforms.

## Sub-features

- `windows-zero-focus-steal` guarantees every Windows test process runs with `NS_NO_ACTIVATE=1`, `--hidden` / `DYAD_SELFTEST_OUT`, and `windowsHide: true`, never activating windows or injecting global OS mouse/keyboard input.
- `dyad-desktop-modular-mason` verifies Dyad Desktop on Windows (all 5 split `NsMasonBatchWinUI*.cs` files compiled into `bin-unpackaged/desktop.exe`) and Linux (Angular 21 Linux ESM bundle + `ns_mason_linux_batch.node` + `libmasonkit.so` + `dyad_gtk4_host.node`) across Artists/Genres/Albums/Tracks/Playlists/Folders, search filter/clear, hover sweep, Settings, Manage Collection, Now Playing, Queue Drawer, and Light/Dark theme switching with `p95ExecMs` batch telemetry.
- `markets-solid-desktop` verifies Markets Solid on WinUI 3 and GTK4 across Home, BTC Asset Detail, star toggle, 7D timeframe, slider scrub, Order Sheet modal, trade execution, Back pop, and Portfolio tab.
- `framework-demos-desktop` verifies GitHub Angular (`/home`, `/explore`, `/inbox`, `/settings`), Bluesky React (`home`, `search`, `alerts`, `settings`), and Podcast Vue (`discover`, `library`, `queue`, `settings`, desktop playback toggle) on both WinUI 3 and GTK4 with `tree.json` layout checks, non-blank PNGs, tab pixel diffs, and frame-time telemetry (`p50FrameMs`, `p95FrameMs`, `droppedFrames`).

## How to get to it (user POV)

- **Windows:** Build/update native host (`node scripts/build-windows-host.mjs`) and Dyad unpackaged binary (`npx ns prepare windows`, `npx ns build windows`, `dotnet build ... -p:WindowsPackageType=None -p:WindowsAppSDKSelfContained=true -p:OutDir=bin-unpackaged\`), then run `npm run e2e:windows`.
- **Linux (WSL2 Ubuntu):** Build/update Linux host (`node scripts/build-linux-host.mjs` — compiles `ns_linux_host.node` and `ns_mason_linux_batch.node`), ensure `libmasonkit.so` and `libfontmanager.so` are staged under `packages/layout/mason/linux/platforms/linux/lib/x64/`, then run `npm run e2e:linux` from Windows PowerShell or directly inside WSL2 Ubuntu.

## Driving it with scripts/e2e-windows.mjs and scripts/e2e-linux.mjs

Preconditions:

- `node scripts/e2e-windows.mjs --doctor` prints `"ok": true` (`winuiHostAddonOk`, `winAppSdkOk`, `dyadReady`, `dyadSplitMasonOk`, and all 4 `demos` are `true`).
- `node scripts/e2e-linux.mjs --doctor` prints `"ok": true` (`wslAvailable`, `wslgOk`, `linuxHostAddonOk`, `masonBatchAddonOk`, `masonLibOk`, `dyadReady`, and all 4 `demos` are `true`).

Commands:

```bash
# Full 5-app Windows WinUI 3 E2E (zero OS focus steal)
node scripts/e2e-windows.mjs --suite=all

# Full 5-app Linux GTK4 (WSL2 / WSLg) E2E
node scripts/e2e-linux.mjs --suite=all

# Single suite with retained PNG + tree.json + selftest-report.json artifacts
node scripts/e2e-windows.mjs --suite=dyad --keep-artifacts
node scripts/e2e-linux.mjs --suite=dyad --keep-artifacts
```

Evidence outputs:

- Windows: `dist/e2e-windows/<runId>/summary.json`
- Linux: `dist/e2e-linux/<runId>/summary.json`

## Gotchas

- Dyad Desktop Windows `bin\desktop.exe` is MSIX-packaged; for standalone zero-focus-steal CLI execution, always build the unpackaged output (`bin-unpackaged\desktop.exe`) with `-p:WindowsPackageType=None -p:WindowsAppSDKSelfContained=true -p:OutDir=bin-unpackaged\`.
- .NET `File.WriteAllText(..., Encoding.UTF8)` writes a UTF-8 BOM (`\uFEFF`) on `selftest-report.json`; `windows-driver.mjs` strips any leading BOM before parsing JSON.
- On WSL2 Ubuntu, `/usr/bin/node` may be older than nvm's Node 22+; `run-dyad-linux.mjs` and `linux-driver.mjs` automatically prepend the newest `$HOME/.nvm/versions/node/v*/bin` when present and default `DISPLAY=:0` / `WAYLAND_DISPLAY=wayland-0` / `XDG_RUNTIME_DIR=/run/user/$(id -u)` for WSLg.
- When `ffmpeg` is absent inside minimal Linux environments, `scripts/e2e/pixel-checks.mjs` automatically falls back to its pure-Node `node:zlib` 8-bit PNG decoder so RGB/stdDev/diff checks remain 100% functional without extra OS packages.
