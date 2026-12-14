#!/bin/sh
# Make the legacy launcher mipmaps from the one icon source:
# app/src/main/res/drawable-nodpi/ic_launcher_foreground.webp
# Uses Pillow (installed if missing). No redraw, no tint, no other source.
set -e
cd "$(dirname "$0")/.."

SRC=app/src/main/res/drawable-nodpi/ic_launcher_foreground.webp
python3 -c 'import PIL' 2>/dev/null || python3 -m pip install --quiet --break-system-packages pillow

python3 - "$SRC" <<'PY'
import os, sys
from PIL import Image, ImageDraw

base = Image.open(sys.argv[1]).convert('RGBA')
for density, n in [('mdpi', 48), ('hdpi', 72), ('xhdpi', 96), ('xxhdpi', 144), ('xxxhdpi', 192)]:
    out = 'app/src/main/res/mipmap-' + density
    os.makedirs(out, exist_ok=True)
    square = base.resize((n, n), Image.LANCZOS)
    square.save(out + '/ic_launcher.png')
    big = Image.new('L', (n * 4, n * 4), 0)
    ImageDraw.Draw(big).ellipse((0, 0, n * 4 - 1, n * 4 - 1), fill=255)
    round_icon = square.copy()
    round_icon.putalpha(big.resize((n, n), Image.LANCZOS))
    round_icon.save(out + '/ic_launcher_round.png')
    print('made', out, n)
PY
