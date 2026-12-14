#!/bin/sh
# Make the legacy launcher mipmaps from the one icon source:
# app/src/main/res/drawable-nodpi/ic_launcher_foreground.webp
# Needs ImageMagick (magick or convert). No redraw, no tint, no other source.
set -e
cd "$(dirname "$0")/.."

IM=$(command -v magick || command -v convert)
SRC=app/src/main/res/drawable-nodpi/ic_launcher_foreground.webp

for pair in mdpi:48 hdpi:72 xhdpi:96 xxhdpi:144 xxxhdpi:192; do
  d=${pair%%:*}
  n=${pair##*:}
  out=app/src/main/res/mipmap-$d
  mkdir -p "$out"
  "$IM" "$SRC" -resize ${n}x${n} "$out/ic_launcher.png"
  "$IM" "$SRC" -resize ${n}x${n} \
    \( -size ${n}x${n} xc:none -fill white -draw "circle $((n / 2)),$((n / 2)) $((n / 2)),0" \) \
    -compose DstIn -composite "$out/ic_launcher_round.png"
  echo "made $out $n"
done
