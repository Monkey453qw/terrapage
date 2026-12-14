# TerraPage

TerraPage is an offline handwriting canvas for Android tablets. It is one HTML
file inside a thin WebView shell. It has no internet permission and makes no
network calls, so it works fully offline.

## What is in the app

- **Pen, highlighter and eraser** with colour, size and opacity. The eraser has
  pixel, stroke and lasso modes.
- **Infinite canvas**: pinch to zoom, two fingers to pan, and a zoom lock button
  that keeps the zoom level while panning still works.
- **Undo and redo** with the last 10 steps kept.
- **Calculator card** with a live result and a tape of past results.
- **Units card** with a dark unit picker that groups the units and ticks the
  current one.
- **Answer sheet (OMR)**: choose 25, 50, 100, 150 or 200 questions, or type an
  exact count. Fill the bubbles in five columns, then fill the answer key the
  same way. TerraPage scores the sheet and shows total, attempted, correct,
  wrong, blank and accuracy, with a per-question card grid. Leave the sheet and
  come back: every mark and the scroll position stay. The sheet also survives an
  app restart.
- **One-tap PNG export** of what you see. The app saves the PNG to
  `Pictures/TerraPage`, or opens the Android share sheet when saving is not
  possible.
- Everything you draw and your tool settings are restored after a restart.

## Install

1. Open the latest release: <https://github.com/Monkey453qw/terrapage/releases>
2. Download `terrapage-arm64-v8a.apk`.
3. Open the file on the tablet. Android asks you to allow installs from this
   source: allow it for your browser or file manager, then install.
4. The app needs no other permission. It never uses the network.

The APK is built for `arm64-v8a` only, so it runs on current 64-bit Android
tablets (Android 7.0 and newer).

## Build

```sh
./gradlew assembleDebug
```

The debug APK is at `app/build/outputs/apk/debug/app-debug.apk`.
GitHub Actions builds the same APK on every push to `main` and attaches it to a
release tagged `apk-<run number>`.
