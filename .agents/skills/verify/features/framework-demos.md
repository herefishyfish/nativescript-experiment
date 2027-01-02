# Framework demos (GitHub Angular, Bluesky React, Podcast Vue)

The Angular (`org.nativescript.experiment.githubangular`), React (`org.nativescript.experiment.blueskyreact`), and Vue (`org.nativescript.experiment.podcastvue`) demos prove that every supported framework renderer mounts, scrolls, navigates, and switches tabs cleanly on Android MasonKit with zero fatal or JS errors.

## Sub-features

- `github-angular-feed-and-detail` renders the GitHub feed (`GitHub`, `Pinned Repositories`) and navigates into a repository detail view on tap, returning cleanly on Back.
- `bluesky-react-feed-and-tabs` renders the Bluesky feed, responds visibly to vertical scroll, and switches cleanly to Search and Settings tabs.
- `podcast-vue-discover-and-tabs` renders the Podcast Discover screen and switches cleanly to Library and Settings tabs.

## How to get to it (user POV)

- Launch each demo from the Android launcher:
  - `org.nativescript.experiment.githubangular` -> tap a pinned repository card -> press Back.
  - `org.nativescript.experiment.blueskyreact` -> scroll the home feed vertically -> tap the Search and Settings bottom tabs.
  - `org.nativescript.experiment.podcastvue` -> tap the Library and Settings bottom tabs.

## Driving it with scripts/e2e-android.mjs

Preconditions:

- `node scripts/e2e-android.mjs --doctor --serial=emulator-5554` reports `"ok": true` and `true` for each demo package you run.

- **GitHub Angular.** Execute `node scripts/e2e-android.mjs --suite=github-angular --serial=emulator-5554`. Passes 2 checks: startup non-blank + `GitHub` and `Pinned Repositories` nodes present, and tapping a repo card visibly navigates (`diff > 4`) with clean logcat.
- **Bluesky React.** Execute `node scripts/e2e-android.mjs --suite=bluesky-react --serial=emulator-5554`. Passes 3 checks: non-blank feed (`stdDev > 20`), vertical scroll diff (`> 5`), Search and Settings tab diffs (`> 5` and `> 4`), and clean logcat.
- **Podcast Vue.** Execute `node scripts/e2e-android.mjs --suite=podcast-vue --serial=emulator-5554`. Passes 2 checks: non-blank Discover screen (`stdDev > 20`), Library and Settings tab diffs (`> 5`), and clean logcat.

## Gotchas

- Bluesky React and Podcast Vue run continuous animations/timers that block `uiautomator dump` idle waits; both suites rely on screenshot variance, pixel diffs, and logcat checks rather than XML tree polling.
- Demo apps use `org.nativescript.experiment.NsExperimentMainActivity` (launched via `monkey -p <pkg> -c android.intent.category.LAUNCHER 1`), not `com.tns.NativeScriptActivity`.
