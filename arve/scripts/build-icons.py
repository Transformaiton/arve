#!/usr/bin/env python3
"""Build the Windows icon and the PNG sizes from the swappable logo source.

Replace arve/branding/logo-source.jpg (or logo-source.png) and run:

    npm run icons

Every UI surface and the installer read the generated files, not the source,
so swapping the mascot (including the chest mark) is a one-file change.
"""
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parents[1] / "branding"
SIZES = (16, 24, 32, 48, 64, 128, 256, 512)
ICO_SIZES = (16, 24, 32, 48, 64, 128, 256)


def source() -> Path:
    for name in ("logo-source.png", "logo-source.jpg", "logo-source.jpeg", "logo-source.webp"):
        path = ROOT / name
        if path.exists():
            return path
    raise SystemExit(f"No logo source in {ROOT}. Add logo-source.jpg and run this again.")


def square(image: Image.Image) -> Image.Image:
    image = image.convert("RGBA")
    width, height = image.size
    side = min(width, height)
    left = (width - side) // 2
    top = (height - side) // 2
    return image.crop((left, top, left + side, top + side))


def main() -> None:
    master = square(Image.open(source()))
    frames = []
    for size in SIZES:
        frame = master.resize((size, size), Image.Resampling.LANCZOS)
        frame.save(ROOT / f"icon-{size}.png", "PNG")
        frames.append(frame)
    # Pillow builds every smaller size from one image. Saving the 16px frame first
    # keeps only that frame, which Windows then uses as the whole icon.
    largest = master.resize((max(ICO_SIZES), max(ICO_SIZES)), Image.Resampling.LANCZOS)
    largest.save(ROOT / "icon.ico", format="ICO", sizes=[(size, size) for size in ICO_SIZES])
    frames[SIZES.index(256)].save(ROOT / "icon.png", "PNG")
    print(f"Wrote icon.ico and {len(SIZES)} PNGs from {source().name}")


if __name__ == "__main__":
    main()
