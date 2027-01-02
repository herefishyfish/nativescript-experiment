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
- **Bluesky React.** Execute `node scripts/e2e-android.mjs --suite=bluesky-react --serial=emulator-5554`. Passes 3 checks: non-blank feed with real accessibility nodes (`Discover`, `Following`, `Tech & Dev`), vertical scroll diff (`> 5`), `Tech & Dev` feed pill tap + Search and Settings tab diffs, and clean logcat.
- **Podcast Vue.** Execute `node scripts/e2e-android.mjs --suite=podcast-vue --serial=emulator-5554`. Passes 2 checks: non-blank Discover screen with real accessibility nodes (`PulseCast`, `Play Latest`, `FEATURED PODCASTS`), Library and Settings tab diffs (`> 5`), and clean logcat.

## Gotchas

- `NsAnimationEngine` respects `Settings.Global.ANIMATOR_DURATION_SCALE=0`, so `dumpUi()`'s automatic scale-0 fallback lets `uiautomator` settle cleanly on Bluesky React and Podcast Vue even while infinite shimmer/EQ animations are mounted.
- Demo apps use `org.nativescript.experiment.NsExperimentMainActivity` (launched via `monkey -p <pkg> -c android.intent.category.LAUNCHER 1`), not `com.tns.NativeScriptActivity`.
