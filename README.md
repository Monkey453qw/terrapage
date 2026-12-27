<div align="center">

<img src="app/src/main/res/mipmap-xxxhdpi/ic_launcher.png" width="120" alt="TerraPage icon">

# TerraPage

**A fast handwriting canvas for Android phones and tablets.**

Pen, highlighter and a smart eraser on an infinite canvas, with a floating
calculator, a unit converter, an AI chat and math solver, a Google Lens card,
an OMR answer sheet and one-tap PNG export.

[![Build APK](https://github.com/Monkey453qw/terrapage/actions/workflows/apk.yml/badge.svg)](https://github.com/Monkey453qw/terrapage/actions/workflows/apk.yml)
[![Latest release](https://img.shields.io/github/v/release/Monkey453qw/terrapage?label=latest%20APK&color=8b5cf6)](https://github.com/Monkey453qw/terrapage/releases/latest)
[![License](https://img.shields.io/badge/license-MIT-8b5cf6)](LICENSE)
[![Platform](https://img.shields.io/badge/platform-Android%207.0%2B%20%C2%B7%20arm64--v8a-8b5cf6)](#requirements)

[Download](#install) · [Features](#features) · [Build](#build-from-source) · [How it works](#architecture)

</div>

---

## Overview

TerraPage turns your Android device into a sheet of paper that never runs out.
It opens in under a second, draws with pressure-free, low-latency strokes, and
keeps every page on the device. There is no account, no sync and no telemetry.
The only network use is the optional AI chat and math solver, which sends your
message to Groq, and the optional Google Lens card. Every other feature works
with no internet at all.

The whole canvas is one HTML document inside a thin native WebView shell. The
shell adds only what a web page cannot do on its own: saving a PNG to
`Pictures/TerraPage`, the Android share sheet, native bridges for the AI page
and the Google Lens card, and a stable signing key so updates install over the
previous version.

## Features

| | |
|---|---|
| **Writing** | Pen and highlighter with colour, size and opacity. Smooth strokes built from a quadratic curve fit. Each frame draws a cached copy of the page plus only the stroke in progress, so long notes stay responsive. Only the finger or pen that started a stroke adds points, so a resting palm cannot bend the line, and the lift point is kept. Tap to leave a dot. |
| **Erasing** | Pixel, stroke and lasso modes, redrawn once per frame with the gaps between touch samples filled in, so a quick swipe erases cleanly. *Scribble to erase*: scrub the pen to and fro over the same ink and it goes, without changing tools. A sensitivity slider sets how many passes are needed, so ordinary writing and cursive are never mistaken for a scribble. |
| **Infinite canvas** | Pinch to zoom, two fingers to pan, zoom lock, and a one-tap reset. The zoom level, pen colour and pen size survive a restart. |
| **Selection** | Marquee and lasso select, move, duplicate and delete. A lasso selection shows Ask AI, Duplicate and Delete. Undo and redo keep the last 10 steps. |
| **Google Lens card** | Lasso part of the drawing and tap Ask AI. The crop goes straight to Google Lens, and the real Google results page opens in a floating card on the left while the canvas stays visible. Scroll and open links inside the card, and close it with X. |
| **Calculator** | Floating card with a live result, trigonometry in degrees or radians, and a tape of past results that you can drop onto the canvas. |
| **Unit converter** | Length, mass, area, volume, time, speed, pressure, energy, force and temperature, with a grouped unit picker. |
| **Answer sheet (OMR)** | 25 to 200 questions or an exact count. Fill bubbles in five columns, then fill the answer key the same way. TerraPage scores the sheet and shows total, attempted, correct, wrong, blank and accuracy, with a per-question grid. Marks and scroll position are kept when you leave the sheet, and after a restart. |
| **AI chat and math solver** | A floating card on the left from the sparkle button in the toolbar. Two modes, AI Chat and Math Solver, each with its own conversation. Math answers print the final answer first, then numbered steps. |
| **Export** | One tap saves a 2x PNG of the page to `Pictures/TerraPage`, or opens the Android share sheet. The toolbar and zoom controls are left out of the image. |
| **Layout** | The answer sheet opens as a side panel over a dimmed, blurred canvas. The floating toolbar can be dragged anywhere and stays where you leave it. It folds away only while you draw with pen or highlighter and returns when you lift your finger or pen; with the eraser selected it stays on screen. |

## AI chat and math solver

Tap the sparkle button in the toolbar, just before the calculator. The card
opens on the left with a switch at the top: **AI Chat** for normal questions,
**Math Solver** for a sum, an equation or a word problem. In solver mode the
reply shows an **Answer:** line first, then the steps, numbered.

The card keeps the last 10 messages as context. It needs internet; the drawing,
the answer sheet and the calculator do not. Without internet it shows
`No internet` and stops.

The AI uses the `openai/gpt-oss-120b` model on Groq. The app has no built-in
key. Open AI Chat and enter your own Groq API key in the setup field. The key is
stored only in private storage on the device, through the native bridge, and is
never kept in the page, the repo or logs. You can change or clear it at any
time. Free-plan rate limits apply.

## Google Lens card

Lasso part of your drawing, then tap **Ask AI** in the selection bar. The crop
is sent straight to Google Lens, and the real Google results page opens in a
card on the left side of the screen. The canvas stays visible beside the card.
You can scroll the page, open links inside the card, and close it with X.

This card needs internet. It uses Google's public Lens upload flow and needs no
API key. Google controls that page, so it can change or show a human check
inside the card. If the page cannot load, the card shows a message and a Retry
button. The AI chat card, the Math Solver and the Groq flow stay separate and
work as before from the sparkle button.

## Install

1. Open the [latest release](https://github.com/Monkey453qw/terrapage/releases/latest).
2. Download `terrapage-arm64-v8a.apk`.
3. Open the file on your phone or tablet. Android asks to allow installs from
   this source: allow it for your browser or file manager, then install.

Updates install over the previous version and keep your pages. Releases from
v0.3 onward use a new release signing key. If you installed the earlier v0.3
build, uninstall it once before you install this one.

### Requirements

- Android 7.0 (API 24) or newer
- 64-bit ARM device (`arm64-v8a`)
- About 1 MB of storage

## Build from source

You need JDK 17 and the Android SDK with platform 34 and build-tools 34.0.0.

```sh
./gradlew testDebugUnitTest
./gradlew assembleDebug
```

The debug APK lands at `app/build/outputs/apk/debug/app-debug.apk`.

Every push to `main` runs the JavaScript and Android unit tests on GitHub
Actions, then builds a signed release APK and updates
`terrapage-arm64-v8a.apk` in the `v0.3` release. The workflow signs with the
`TERRAPAGE_KEYSTORE_BASE64`, `TERRAPAGE_STORE_PASSWORD`,
`TERRAPAGE_KEY_PASSWORD` and `TERRAPAGE_KEY_ALIAS` repository secrets. No
keystore or password is stored in the repository. To build a release yourself,
set `TERRAPAGE_KEYSTORE_FILE` to a PKCS12 keystore path and set the other three
values, then run:

```sh
./gradlew assembleRelease
```

The release APK lands at `app/build/outputs/apk/release/app-release.apk`.

## Architecture

```
app/src/main/assets/index.html   markup and styling for the whole UI
app/src/main/assets/app.js       canvas engine, tools, dock, selection, export, scribble detection
app/src/main/assets/omr.js       answer sheet: bubbles, key, scoring
app/src/main/assets/ai.js        AI chat and math solver card, Groq call, lasso Ask AI bridge
app/src/main/java/...            WebView shell, PNG saving, share intent, AI bridge, Google Lens card
.github/workflows/apk.yml        CI: builds and signs the APK, publishes a release
tools/make_mipmaps.sh            rebuilds launcher icons from one source image
```

- **Rendering.** The canvas uses a spatial grid and draws only items whose
  grid cells touch the viewport, in original draw order, with the document
  transform applied to the context. Strokes are stored once in world
  coordinates and never re-sampled.
- **State.** Pages and tool settings live in `localStorage`, so a restart
  restores exactly what was open. Page saves are batched after strokes settle,
  stored in chunks so only the changed chunk is rewritten, and flushed when the
  app goes to the background.
- **Google Lens card.** A native second WebView is placed over the left card
  area. It uploads the selected crop to Google Lens, keeps the cookies from the
  redirect, and opens the real results page with a mobile Chrome user agent. The
  canvas page stays untouched behind it.
- **Safety.** No third-party libraries at runtime, no analytics, and no file
  access outside the app's own folder and the Pictures folder it writes to.
  Network access is used only for the AI chat, the math solver and the optional
  Google Lens card. The AI key is kept out of Android backup and device
  transfer, and the canvas WebView can only navigate inside its local assets.

## License

MIT. See [LICENSE](LICENSE).
