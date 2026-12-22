#!/usr/bin/env bash
set -uo pipefail

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$REPO_ROOT"

FAILURES=0
RESULTS=()

record_step() {
  local name="$1"
  local status="$2"
  RESULTS+=("${status}: ${name}")
  if [ "$status" = "FAIL" ]; then
    FAILURES=$((FAILURES + 1))
  fi
}

run_step() {
  local name="$1"
  shift
  echo "==> ${name}"
  if "$@"; then
    record_step "$name" "PASS"
  else
    record_step "$name" "FAIL"
  fi
}

run_step "xcodebuild -version" xcodebuild -version
run_step "swift --version" swift --version
run_step "verify-ios-sources.mjs" node scripts/verify-ios-sources.mjs --require-all
run_step "swift build" swift build
run_step "swift test" swift test

for SCHEME in \
  NsExperimentIosRuntime \
  NsExperimentStandardIos \
  NsExperimentCollectionViewIos \
  NsExperimentImageCacheIos
do
  run_step "xcodebuild ${SCHEME} (iOS Simulator)" \
    xcodebuild build \
    -scheme "$SCHEME" \
    -destination 'generic/platform=iOS Simulator'
done

run_step "build-ios-app dry-run (demo-compat, standard)" \
  node scripts/build-ios-app.mjs apps/demo-compat \
  --bundle-id=org.nativescript.experiment.democompat \
  --app-name="Demo Compat" \
  --backend=standard \
  --simulator \
  --dry-run-discovery

if [ -d "$REPO_ROOT/node_modules/@nativescript/ios" ]; then
  run_step "build-ios-app simulator (demo-compat, standard)" \
    node scripts/build-ios-app.mjs apps/demo-compat \
    --bundle-id=org.nativescript.experiment.democompat \
    --app-name="Demo Compat" \
    --backend=standard \
    --simulator
else
  RESULTS+=("SKIP: full simulator build (@nativescript/ios not installed)")
fi

echo ""
echo "=== iOS macOS Validation Summary ==="
for LINE in "${RESULTS[@]}"; do
  echo "  $LINE"
done

if [ "$FAILURES" -gt 0 ]; then
  echo "RESULT: FAIL (${FAILURES} failed step(s))"
  exit 1
fi
echo "RESULT: PASS"
