#!/usr/bin/env bash
set -euo pipefail
pkg=com.shkafchik.app
runner="$pkg.test/.UpgradeRunner"
apk=app/build/outputs/apk/debug/app-debug.apk
# Never install a development APK over an existing personal profile.
[[ "$(adb shell getprop ro.kernel.qemu | tr -d '\r')" == 1 ]]
if adb shell pm list packages | tr -d '\r' | grep -Fx "package:$pkg"; then
  echo "Expected a fresh emulator"
  exit 1
fi

phase() {
  echo "Testing $1"
  adb shell am instrument -w -e phase "$1" "$runner" | tee "$RUNNER_TEMP/$1.log"
  grep -F "PASS_$1" "$RUNNER_TEMP/$1.log"
}

adb install -g "$RUNNER_TEMP/old/$apk"
adb install -g app/build/outputs/apk/androidTest/debug/app-debug-androidTest.apk
phase seed
adb shell am force-stop "$pkg"
adb install -r -g "$apk"
adb shell dumpsys package "$pkg" | grep versionName
phase upgrade
phase restore

# Stop only after IndexedDB commits and before the metadata switch.
adb shell am instrument -w -e phase interrupt "$runner" > "$RUNNER_TEMP/interrupt.log" &
worker=$!
for i in {1..90}; do
  if adb shell run-as "$pkg" ls files/staged.flag 2>/dev/null; then
    adb shell am force-stop "$pkg"
    wait "$worker" || true
    adb shell pm grant "$pkg" android.permission.POST_NOTIFICATIONS
    adb shell appops set "$pkg" SCHEDULE_EXACT_ALARM allow
    phase restart
    exit 0
  fi
  if ! kill -0 "$worker" 2>/dev/null; then break; fi
  sleep 1
done
cat "$RUNNER_TEMP/interrupt.log"
exit 1
