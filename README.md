# TerraPage

A lightweight, fully offline handwriting canvas for Android tablets, built to sit beside a floating video window while you study.

## What it is

TerraPage is one screen: an infinite black canvas you write on with a stylus or a finger. It has no login, no paywall, no server and no internet permission. Everything you draw stays on your device.

## Features

- **Infinite canvas.** Pan and pinch zoom with no edges, plus a zoom lock so the scale cannot change by accident.
- **Pen and marker** with six colours, a custom colour picker, size and opacity, and a live stroke preview.
- **Eraser** in three modes: pixel (erases only what you touch), stroke (removes a whole stroke) and lasso (deletes everything inside a loop).
- **Selection tool** to loop or tap strokes, then move, duplicate or delete them.
- **Calculator card.** A floating iOS-style scientific calculator with a tape of recent results and a button that writes the result onto the canvas.
- **Units card.** Ten categories (length, mass, area, volume, time, speed, pressure, energy, force, temperature) with a live converter and the same write-to-canvas button.
- **OMR answer sheet.** Choose the question count, bubble your answers, then bubble the answer key the same way. TerraPage matches the two sheets and shows attempted, correct, wrong, blank, accuracy and a per-question card grid.
- **One-tap export.** Saves the whole screen as a PNG, cards included.
- **Automatic save.** Pen, marker, eraser, zoom and your drawing are restored when you open the app again.

## Getting the app

Download the APK from the Releases page and open it on the tablet. Android will ask you to allow installs from this source the first time; accept it once, then install.

If a build does not install over an older one, uninstall the old app first, since test builds are signed with a throwaway key.

## Build

`.github/workflows/apk.yml` builds a debug APK on every push and attaches it to a release. Locally, use `./gradlew assembleDebug`.
