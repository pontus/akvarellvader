"""Packs the PNGs rendered by preview/render.html into WebP drawables for the watch face.

Usage: python3 pack_assets.py <folder with rendered PNGs> <res/drawable folder>

- bg_*, cloud_*, fog_*, ambient_*: static WebP at full size.
- anim_<name>__NNN.png frames: one animated WebP per animation, at half resolution
  (the watch scales them back up; this keeps decoded frames at a quarter of the memory).
"""
import re
import sys
from collections import defaultdict
from pathlib import Path

from PIL import Image

src, dst = Path(sys.argv[1]), Path(sys.argv[2])
dst.mkdir(parents=True, exist_ok=True)

# Frame durations in milliseconds; the flash is a long pause followed by a few quick flickers.
FRAME_MS = {
    "anim_snow_light": 100, "anim_snow_heavy": 100,
    "anim_rain_day": 67, "anim_rain_night": 67,
    "anim_drizzle_day": 67, "anim_drizzle_night": 67,
}
FLASH_MS = [5200, 70, 70, 90, 60, 80, 140]

frames = defaultdict(list)
static = 0
for f in sorted(src.glob("*.png")):
    m = re.fullmatch(r"(anim_[a-z_]+)__(\d+)\.png", f.name)
    if m:
        frames[m.group(1)].append(f)
        continue
    img = Image.open(f).convert("RGBA")
    if f.name.startswith("plate_"):   # the painted patches are tuned down to a soft hint
        k = 0.55 if "light" in f.name else 0.4
        img.putalpha(img.getchannel("A").point(lambda v: int(v * k)))
    lossless = f.name.startswith("ambient")
    img.save(dst / (f.stem + ".webp"), "WEBP", quality=90, method=6, lossless=lossless)
    static += 1

for name, files in frames.items():
    imgs = [Image.open(f).convert("RGBA").resize((225, 225), Image.LANCZOS) for f in files]
    durations = FLASH_MS if name == "anim_flash" else [FRAME_MS[name]] * len(imgs)
    imgs[0].save(dst / f"{name}.webp", "WEBP", save_all=True, append_images=imgs[1:],
                 duration=durations, loop=0, quality=85, method=6, minimize_size=True)
    print(f"{name}: {len(imgs)} frames")

print(f"{static} static images")
