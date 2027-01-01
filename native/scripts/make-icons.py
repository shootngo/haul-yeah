#!/usr/bin/env python3
"""Generate Android launcher, adaptive, and splash assets from the PWA icons."""
from pathlib import Path
from PIL import Image

ROOT = Path(__file__).resolve().parents[2]
NATIVE = Path(__file__).resolve().parents[1]
RES = NATIVE / "android" / "app" / "src" / "main" / "res"
SRC_ICON = ROOT / "icon-512-2.png"
SRC_MASK = ROOT / "icon-maskable-512.png"
ORANGE = (255, 130, 0, 255)

MIPMAP = {
    "mipmap-mdpi": 48,
    "mipmap-hdpi": 72,
    "mipmap-xhdpi": 96,
    "mipmap-xxhdpi": 144,
    "mipmap-xxxhdpi": 192,
}
FOREGROUND = {
    "mipmap-mdpi": 108,
    "mipmap-hdpi": 162,
    "mipmap-xhdpi": 216,
    "mipmap-xxhdpi": 324,
    "mipmap-xxxhdpi": 432,
}


def save_png(im: Image.Image, path: Path) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    im.save(path, "PNG")


def fit(im: Image.Image, size: int) -> Image.Image:
    return im.resize((size, size), Image.Resampling.LANCZOS)


def main() -> None:
    icon = Image.open(SRC_ICON).convert("RGBA")
    mask = Image.open(SRC_MASK).convert("RGBA")

    for folder, size in MIPMAP.items():
        save_png(fit(icon, size), RES / folder / "ic_launcher.png")
        save_png(fit(icon, size), RES / folder / "ic_launcher_round.png")

    for folder, size in FOREGROUND.items():
        # Adaptive foreground: keep the truck in the safe zone.
        canvas = Image.new("RGBA", (size, size), (0, 0, 0, 0))
        inner = int(size * 0.72)
        placed = fit(mask, inner)
        offset = (size - inner) // 2
        canvas.paste(placed, (offset, offset), placed)
        save_png(canvas, RES / folder / "ic_launcher_foreground.png")

    bg = RES / "values" / "ic_launcher_background.xml"
    bg.write_text(
        '<?xml version="1.0" encoding="utf-8"?>\n'
        "<resources>\n"
        '    <color name="ic_launcher_background">#FF8200</color>\n'
        "</resources>\n"
    )
    (RES / "drawable" / "ic_launcher_background.xml").write_text(
        '<?xml version="1.0" encoding="utf-8"?>\n'
        '<shape xmlns:android="http://schemas.android.com/apk/res/android" android:shape="rectangle">\n'
        '    <solid android:color="#FF8200" />\n'
        "</shape>\n"
    )

    splash = Image.new("RGBA", (1280, 1280), ORANGE)
    logo = fit(icon, 512)
    splash.paste(logo, ((1280 - 512) // 2, (1280 - 512) // 2), logo)
    for folder in [
        "drawable",
        "drawable-port-mdpi",
        "drawable-port-hdpi",
        "drawable-port-xhdpi",
        "drawable-port-xxhdpi",
        "drawable-port-xxxhdpi",
        "drawable-land-mdpi",
        "drawable-land-hdpi",
        "drawable-land-xhdpi",
        "drawable-land-xxhdpi",
        "drawable-land-xxxhdpi",
    ]:
        save_png(splash, RES / folder / "splash.png")

    print("Wrote launcher and splash assets under", RES)


if __name__ == "__main__":
    main()
