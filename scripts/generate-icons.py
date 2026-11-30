#!/usr/bin/env python3
"""
Questmark Brand Icon & Adaptive Asset Generator (v2.0).

Renders production icons directly from master vector SVGs in `brand/` using
headless Chrome (Skia vector rasterization at 2048px -> Lanczos downsample)
with automatic fallback to `rsvg-convert`, `resvg`, or `cairosvg`.

Outputs:
  - Web / PWA / Store (`--web-only` or default):
      web/public/icons/{favicon.svg,icon-192.png,icon-512.png,
                        icon-maskable-512.png,apple-touch-icon.png,
                        icon-1024.png,play-store-512.png}
  - Android (`--android-only` or default):
      android/app/src/main/res/mipmap-{mdpi,hdpi,xhdpi,xxhdpi,xxxhdpi}/
          {ic_launcher,ic_launcher_round,ic_launcher_foreground}.png
      android/app/src/main/res/drawable/
          {ic_launcher_background,ic_launcher_foreground,ic_launcher_monochrome}.xml
      android/app/src/main/res/mipmap-anydpi-v26/
          {ic_launcher,ic_launcher_round}.xml
  - macOS (`--macos-iconset <dir>`, optionally `--macos-only`):
      <dir>/icon_{16,32,128,256,512}x...[@2x].png (Apple HIG squircle + shadow)
  - Visual Mask Proof (`--preview`):
      brand/icon-mask-preview.png (Circle, Squircle, Rounded Square, Teardrop,
      Material You Monochrome, 66dp Safe-Zone proof, macOS Dock, Micro sizes)
"""

from __future__ import annotations

import argparse
import os
import shutil
import subprocess
import tempfile
from pathlib import Path
from typing import Optional

from PIL import Image, ImageDraw, ImageFilter

# Exact master 108dp Android Adaptive Icon VectorDrawable paths (strictly inside 66dp safe zone)
ADAPTIVE_RING_PATH = (
    "M 60.70 71.22 A 22.43 22.43 0 1 1 71.22 60.70 "
    "L 63.80 53.27 A 13.00 13.00 0 1 0 53.27 63.80 Z"
)
ADAPTIVE_RIBBON_PATH = (
    "M 52.15 52.15 L 52.15 58.81 L 71.80 78.46 "
    "L 71.80 71.80 L 78.46 71.80 L 58.81 52.15 Z"
)


def find_chrome() -> Optional[str]:
    candidates = [
        os.environ.get("CHROME_BIN"),
        "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
        "/Applications/Chromium.app/Contents/MacOS/Chromium",
        shutil.which("google-chrome"),
        shutil.which("google-chrome-stable"),
        shutil.which("chromium"),
        shutil.which("chromium-browser"),
    ]
    for cand in candidates:
        if cand and Path(cand).is_file():
            return cand
    return None


def rasterize_svg(svg_path: Path, size: int = 2048, chrome_bin: Optional[str] = None) -> Image.Image:
    """Rasterize an SVG file to a crisp RGBA PIL Image at `size x size`."""
    chrome = chrome_bin or find_chrome()
    svg_markup = svg_path.read_text(encoding="utf-8")

    if chrome:
        with tempfile.TemporaryDirectory(prefix="qm-svg-") as td:
            html_file = Path(td) / "render.html"
            png_file = Path(td) / "render.png"
            html_file.write_text(
                f"""<!doctype html>
<html>
<head><meta charset="utf-8"><style>
  html, body {{ margin: 0; padding: 0; width: {size}px; height: {size}px; overflow: hidden; background: transparent; }}
  svg {{ display: block; width: {size}px; height: {size}px; }}
</style></head>
<body>{svg_markup}</body>
</html>""",
                encoding="utf-8",
            )
            subprocess.run(
                [
                    chrome,
                    "--headless=new",
                    "--disable-gpu",
                    "--no-sandbox",
                    "--disable-software-rasterizer",
                    "--hide-scrollbars",
                    "--force-device-scale-factor=1",
                    "--default-background-color=00000000",
                    f"--window-size={size},{size}",
                    f"--screenshot={png_file}",
                    html_file.as_uri(),
                ],
                check=True,
                stdout=subprocess.DEVNULL,
                stderr=subprocess.DEVNULL,
            )
            img = Image.open(png_file).convert("RGBA")
            if img.size != (size, size):
                img = img.resize((size, size), Image.Resampling.LANCZOS)
            return img.copy()

    # Fallback 1: resvg CLI
    resvg = shutil.which("resvg")
    if resvg:
        with tempfile.TemporaryDirectory(prefix="qm-resvg-") as td:
            png_file = Path(td) / "render.png"
            subprocess.run(
                [resvg, "-w", str(size), "-h", str(size), str(svg_path), str(png_file)],
                check=True,
                stdout=subprocess.DEVNULL,
                stderr=subprocess.DEVNULL,
            )
            return Image.open(png_file).convert("RGBA").copy()

    # Fallback 2: rsvg-convert CLI
    rsvg = shutil.which("rsvg-convert")
    if rsvg:
        with tempfile.TemporaryDirectory(prefix="qm-rsvg-") as td:
            png_file = Path(td) / "render.png"
            subprocess.run(
                [rsvg, "-w", str(size), "-h", str(size), str(svg_path), "-o", str(png_file)],
                check=True,
                stdout=subprocess.DEVNULL,
                stderr=subprocess.DEVNULL,
            )
            return Image.open(png_file).convert("RGBA").copy()

    # Fallback 3: cairosvg Python module
    try:
        import io
        import cairosvg  # type: ignore

        raw = cairosvg.svg2png(url=str(svg_path), output_width=size, output_height=size)
        return Image.open(io.BytesIO(raw)).convert("RGBA")
    except Exception as exc:
        raise RuntimeError(
            "No SVG rasterizer available. Install Google Chrome, resvg, rsvg-convert, or cairosvg."
        ) from exc


def rasterize_html(html_markup: str, width: int, height: int, out_png: Path, dpr: int = 2) -> None:
    """Render an HTML document to a crisp PNG using headless Chrome."""
    chrome = find_chrome()
    if not chrome:
        raise RuntimeError("Google Chrome is required to render HTML preview sheets.")
    with tempfile.TemporaryDirectory(prefix="qm-html-") as td:
        html_file = Path(td) / "sheet.html"
        html_file.write_text(html_markup, encoding="utf-8")
        out_png.parent.mkdir(parents=True, exist_ok=True)
        subprocess.run(
            [
                chrome,
                "--headless=new",
                "--disable-gpu",
                "--no-sandbox",
                "--hide-scrollbars",
                f"--force-device-scale-factor={dpr}",
                f"--window-size={width},{height}",
                f"--screenshot={out_png}",
                html_file.as_uri(),
            ],
            check=True,
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
        )


def apply_rounded_rect_mask(img: Image.Image, radius_ratio: float) -> Image.Image:
    w, h = img.size
    ss = max(w, h) * 4
    mask = Image.new("L", (ss, ss), 0)
    d = ImageDraw.Draw(mask)
    r = int(round(ss * radius_ratio))
    d.rounded_rectangle([0, 0, ss - 1, ss - 1], radius=r, fill=255)
    mask = mask.resize((w, h), Image.Resampling.LANCZOS)
    out = img.copy()
    out.putalpha(mask)
    return out


def apply_circle_mask(img: Image.Image) -> Image.Image:
    w, h = img.size
    ss = max(w, h) * 4
    mask = Image.new("L", (ss, ss), 0)
    d = ImageDraw.Draw(mask)
    d.ellipse([0, 0, ss - 1, ss - 1], fill=255)
    mask = mask.resize((w, h), Image.Resampling.LANCZOS)
    out = img.copy()
    out.putalpha(mask)
    return out


def load_masters(root: Path, raster_size: int = 2048) -> dict[str, Image.Image]:
    brand = root / "brand"
    tile_svg = brand / "logo-app-tile.svg"
    bg_svg = brand / "logo-adaptive-bg.svg"
    fg_svg = brand / "logo-adaptive-fg.svg"
    for p in (tile_svg, bg_svg, fg_svg):
        if not p.is_file():
            raise FileNotFoundError(f"Missing master brand SVG: {p}")

    chrome = find_chrome()
    tile_master = rasterize_svg(tile_svg, raster_size, chrome)
    bg_master = rasterize_svg(bg_svg, raster_size, chrome)
    fg_master = rasterize_svg(fg_svg, raster_size, chrome)

    maskable_master = bg_master.copy()
    maskable_master.alpha_composite(fg_master)
    return {
        "tile": tile_master,
        "bg": bg_master,
        "fg": fg_master,
        "maskable": maskable_master,
    }


def generate_web_icons(root: Path, masters: dict[str, Image.Image]) -> None:
    web_icons = root / "web" / "public" / "icons"
    web_icons.mkdir(parents=True, exist_ok=True)

    tile = masters["tile"]
    maskable = masters["maskable"]

    # Ensure opaque RGB/RGBA PNGs for full-bleed icons (Play Store & iOS require opaque full-bleed)
    def save_resized(img: Image.Image, px: int, out_path: Path, opaque: bool = False) -> None:
        resized = img.resize((px, px), Image.Resampling.LANCZOS)
        if opaque:
            bg = Image.new("RGB", (px, px), (47, 122, 107))
            bg.paste(resized, mask=resized.getchannel("A"))
            bg.save(out_path, "PNG", optimize=True)
        else:
            resized.save(out_path, "PNG", optimize=True)

    save_resized(tile, 1024, web_icons / "icon-1024.png", opaque=True)
    save_resized(tile, 512, web_icons / "icon-512.png", opaque=True)
    save_resized(tile, 192, web_icons / "icon-192.png", opaque=True)
    save_resized(tile, 180, web_icons / "apple-touch-icon.png", opaque=True)
    save_resized(tile, 512, web_icons / "play-store-512.png", opaque=True)
    save_resized(maskable, 512, web_icons / "icon-maskable-512.png", opaque=True)

    print(f"Generated web/PWA/Play Store icons in {web_icons}")


def generate_android_icons(root: Path, masters: dict[str, Image.Image]) -> None:
    res_dir = root / "android" / "app" / "src" / "main" / "res"
    tile = masters["tile"]
    fg = masters["fg"]

    densities = {
        "mdpi": (48, 108),
        "hdpi": (72, 162),
        "xhdpi": (96, 216),
        "xxhdpi": (144, 324),
        "xxxhdpi": (192, 432),
    }

    for density, (legacy_px, fg_px) in densities.items():
        mip = res_dir / f"mipmap-{density}"
        mip.mkdir(parents=True, exist_ok=True)

        legacy_base = tile.resize((legacy_px, legacy_px), Image.Resampling.LANCZOS)
        apply_rounded_rect_mask(legacy_base, 0.22).save(
            mip / "ic_launcher.png", "PNG", optimize=True
        )
        apply_circle_mask(legacy_base).save(
            mip / "ic_launcher_round.png", "PNG", optimize=True
        )
        fg.resize((fg_px, fg_px), Image.Resampling.LANCZOS).save(
            mip / "ic_launcher_foreground.png", "PNG", optimize=True
        )

    # Native Android VectorDrawable adaptive icon layers (crisp at any DPI + Android 13+ Material You monochrome)
    drawable_dir = res_dir / "drawable"
    drawable_dir.mkdir(parents=True, exist_ok=True)

    (drawable_dir / "ic_launcher_background.xml").write_text(
        """<?xml version="1.0" encoding="utf-8"?>
<vector xmlns:android="http://schemas.android.com/apk/res/android"
    xmlns:aapt="http://schemas.android.com/aapt"
    android:width="108dp"
    android:height="108dp"
    android:viewportWidth="108"
    android:viewportHeight="108">
    <path android:pathData="M0,0h108v108h-108z">
        <aapt:attr name="android:fillColor">
            <gradient
                android:startX="0"
                android:startY="0"
                android:endX="108"
                android:endY="108"
                android:type="linear">
                <item android:offset="0.0" android:color="#FF338272" />
                <item android:offset="0.52" android:color="#FF2F7A6B" />
                <item android:offset="1.0" android:color="#FF246155" />
            </gradient>
        </aapt:attr>
    </path>
</vector>
""",
        encoding="utf-8",
    )

    (drawable_dir / "ic_launcher_foreground.xml").write_text(
        f"""<?xml version="1.0" encoding="utf-8"?>
<vector xmlns:android="http://schemas.android.com/apk/res/android"
    android:width="108dp"
    android:height="108dp"
    android:viewportWidth="108"
    android:viewportHeight="108">
    <path
        android:fillColor="#FFF6F5F1"
        android:pathData="{ADAPTIVE_RING_PATH}" />
    <path
        android:fillColor="#FFE0A63F"
        android:pathData="{ADAPTIVE_RIBBON_PATH}" />
</vector>
""",
        encoding="utf-8",
    )

    (drawable_dir / "ic_launcher_monochrome.xml").write_text(
        f"""<?xml version="1.0" encoding="utf-8"?>
<vector xmlns:android="http://schemas.android.com/apk/res/android"
    android:width="108dp"
    android:height="108dp"
    android:viewportWidth="108"
    android:viewportHeight="108">
    <path
        android:fillColor="#FFFFFFFF"
        android:pathData="{ADAPTIVE_RING_PATH}" />
    <path
        android:fillColor="#FFFFFFFF"
        android:pathData="{ADAPTIVE_RIBBON_PATH}" />
</vector>
""",
        encoding="utf-8",
    )

    anydpi_dir = res_dir / "mipmap-anydpi-v26"
    anydpi_dir.mkdir(parents=True, exist_ok=True)
    adaptive_xml = """<?xml version="1.0" encoding="utf-8"?>
<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">
    <background android:drawable="@drawable/ic_launcher_background" />
    <foreground android:drawable="@drawable/ic_launcher_foreground" />
    <monochrome android:drawable="@drawable/ic_launcher_monochrome" />
</adaptive-icon>
"""
    (anydpi_dir / "ic_launcher.xml").write_text(adaptive_xml, encoding="utf-8")
    (anydpi_dir / "ic_launcher_round.xml").write_text(adaptive_xml, encoding="utf-8")

    print(f"Generated Android mipmaps & adaptive vector XMLs in {res_dir}")


def generate_macos_iconset(root: Path, iconset_dir: Path, masters: dict[str, Image.Image]) -> None:
    """Generate macOS HIG squircle .iconset (~82.4% rounded tile with soft dock shadow)."""
    iconset_dir.mkdir(parents=True, exist_ok=True)
    ss = 2048
    canvas = Image.new("RGBA", (ss, ss), (0, 0, 0, 0))
    tile_size = int(round(ss * 0.824))
    margin = (ss - tile_size) // 2

    # Soft natural macOS drop shadow
    shadow = Image.new("RGBA", (ss, ss), (0, 0, 0, 0))
    sdraw = ImageDraw.Draw(shadow)
    r = int(round(tile_size * 0.225))
    s_off = int(round(ss * 0.018))
    sdraw.rounded_rectangle(
        [margin, margin + s_off, margin + tile_size, margin + tile_size + s_off],
        radius=r,
        fill=(14, 24, 21, 90),
    )
    shadow = shadow.filter(ImageFilter.GaussianBlur(radius=ss * 0.022))
    canvas.alpha_composite(shadow)

    tile = masters["tile"].resize((tile_size, tile_size), Image.Resampling.LANCZOS)
    tile = apply_rounded_rect_mask(tile, 0.225)
    canvas.alpha_composite(tile, (margin, margin))

    specs = [
        ("icon_16x16.png", 16),
        ("icon_16x16@2x.png", 32),
        ("icon_32x32.png", 32),
        ("icon_32x32@2x.png", 64),
        ("icon_128x128.png", 128),
        ("icon_128x128@2x.png", 256),
        ("icon_256x256.png", 256),
        ("icon_256x256@2x.png", 512),
        ("icon_512x512.png", 512),
        ("icon_512x512@2x.png", 1024),
    ]
    for name, px in specs:
        canvas.resize((px, px), Image.Resampling.LANCZOS).save(
            iconset_dir / name, "PNG", optimize=True
        )
    print(f"Generated macOS iconset in {iconset_dir}")


def generate_mask_preview(root: Path, out_path: Path) -> None:
    """Render high-craft visual proof of Questmark across all Android/iOS/macOS icon masks."""
    brand = root / "brand"
    mark_light = (brand / "logo-mark.svg").read_text(encoding="utf-8")
    mark_dark = (brand / "logo-mark-dark.svg").read_text(encoding="utf-8")
    mark_mono = (brand / "logo-mark-mono.svg").read_text(encoding="utf-8")
    wordmark_light = (brand / "wordmark-light.svg").read_text(encoding="utf-8")
    wordmark_dark = (brand / "wordmark-dark.svg").read_text(encoding="utf-8")

    # Reusable inline 108dp adaptive icon compositor clipped to any launcher mask shape (72dp visible viewport)
    def adaptive_masked(clip_id: str, clip_shape: str, monochrome: Optional[tuple[str, str]] = None, safe_overlay: bool = False) -> str:
        if monochrome:
            bg_fill, fg_fill = monochrome
            content = f"""
            <rect width="108" height="108" fill="{bg_fill}"/>
            <path d="{ADAPTIVE_RING_PATH}" fill="{fg_fill}"/>
            <path d="{ADAPTIVE_RIBBON_PATH}" fill="{fg_fill}"/>"""
        else:
            content = f"""
            <rect width="108" height="108" fill="url(#qm-prev-bg)"/>
            <path d="{ADAPTIVE_RING_PATH}" fill="#F6F5F1"/>
            <path d="{ADAPTIVE_RIBBON_PATH}" fill="#E0A63F"/>"""
        overlay = ""
        if safe_overlay:
            # Show full 108dp canvas + 72dp viewport + 66dp inner safe zone
            return f"""<svg viewBox="0 0 108 108" width="128" height="128" xmlns="http://www.w3.org/2000/svg">
              <defs><linearGradient id="qm-prev-bg-grid" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0%" stop-color="#338272"/><stop offset="52%" stop-color="#2F7A6B"/><stop offset="100%" stop-color="#246155"/>
              </linearGradient></defs>
              <rect width="108" height="108" rx="6" fill="url(#qm-prev-bg-grid)"/>
              <path d="{ADAPTIVE_RING_PATH}" fill="#F6F5F1"/>
              <path d="{ADAPTIVE_RIBBON_PATH}" fill="#E0A63F"/>
              <rect x="18" y="18" width="72" height="72" fill="none" stroke="rgba(255,255,255,0.45)" stroke-width="0.9" stroke-dasharray="2.5 2"/>
              <circle cx="54" cy="54" r="33" fill="none" stroke="#FFD166" stroke-width="1.1" stroke-dasharray="3 2"/>
              <line x1="54" y1="0" x2="54" y2="108" stroke="rgba(255,255,255,0.18)" stroke-width="0.6"/>
              <line x1="0" y1="54" x2="108" y2="54" stroke="rgba(255,255,255,0.18)" stroke-width="0.6"/>
            </svg>"""
        # Crop to the 72dp center viewport (viewBox="18 18 72 72") exactly as Android Launcher renders adaptive icons!
        return f"""<svg viewBox="18 18 72 72" width="108" height="108" xmlns="http://www.w3.org/2000/svg">
          <defs>
            <linearGradient id="qm-prev-bg" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stop-color="#338272"/><stop offset="52%" stop-color="#2F7A6B"/><stop offset="100%" stop-color="#246155"/>
            </linearGradient>
            <clipPath id="{clip_id}">{clip_shape}</clipPath>
          </defs>
          <g clip-path="url(#{clip_id})">{content}</g>
        </svg>"""

    circle_svg = adaptive_masked("c-circle", '<circle cx="54" cy="54" r="36"/>')
    # True squircle superellipse path inside [18..90]
    squircle_svg = adaptive_masked(
        "c-squircle",
        '<path d="M 54 18 C 78 18 90 30 90 54 C 90 78 78 90 54 90 C 30 90 18 78 18 54 C 18 30 30 18 54 18 Z"/>',
    )
    rounded_svg = adaptive_masked(
        "c-round",
        '<rect x="18" y="18" width="72" height="72" rx="16" ry="16"/>',
    )
    teardrop_svg = adaptive_masked(
        "c-tear",
        '<path d="M 54 18 C 73.88 18 90 34.12 90 54 L 90 83 C 90 86.87 86.87 90 83 90 L 54 90 C 34.12 90 18 73.88 18 54 C 18 34.12 34.12 18 54 18 Z"/>',
    )
    mono_light_svg = adaptive_masked(
        "c-mono-l",
        '<circle cx="54" cy="54" r="36"/>',
        monochrome=("#DCEDE8", "#1B4D43"),
    )
    mono_dark_svg = adaptive_masked(
        "c-mono-d",
        '<circle cx="54" cy="54" r="36"/>',
        monochrome=("#1D332E", "#8ED5C3"),
    )
    safe_grid_svg = adaptive_masked("c-grid", "", safe_overlay=True)

    html = f"""<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<style>
  * {{ box-sizing: border-box; }}
  body {{
    margin: 0; padding: 34px 40px 38px;
    background: #F6F5F1;
    color: #1E2227;
    font-family: -apple-system, BlinkMacSystemFont, "SF Pro Display", "Noto Sans", sans-serif;
    width: 1160px;
  }}
  header {{
    display: flex; justify-content: space-between; align-items: flex-end;
    border-bottom: 1px solid #DEDAD0; padding-bottom: 16px; margin-bottom: 24px;
  }}
  .eyebrow {{
    font-size: 11px; font-weight: 700; letter-spacing: 0.12em; text-transform: uppercase;
    color: #2F7A6B; margin-bottom: 4px;
  }}
  h1 {{ margin: 0; font-size: 22px; font-weight: 700; letter-spacing: -0.025em; }}
  .meta {{ font-size: 12px; color: #4E5561; text-align: right; line-height: 1.55; white-space: nowrap; }}
  .section-title {{
    font-size: 11.5px; font-weight: 700; letter-spacing: 0.08em; text-transform: uppercase;
    color: #4E5561; margin: 0 0 12px;
  }}
  .grid-6 {{
    display: grid; grid-template-columns: repeat(6, 1fr); gap: 16px; margin-bottom: 22px;
  }}
  .mask-card {{
    background: #FFFFFF; border: 1px solid #DEDAD0; border-radius: 16px;
    padding: 20px 12px 15px; display: flex; flex-direction: column; align-items: center; gap: 12px;
    box-shadow: 0 1px 3px rgba(30,34,39,0.05);
  }}
  .mask-card.dark {{
    background: #181B1E; border-color: #30363C; color: #E7E5DF;
  }}
  .mask-card .icon-wrap {{
    filter: drop-shadow(0 6px 14px rgba(17, 19, 21, 0.14));
    display: flex; align-items: center; justify-content: center;
  }}
  .mask-card .name {{ font-size: 12.5px; font-weight: 600; }}
  .mask-card .sub {{ font-size: 10.5px; color: #7C838E; margin-top: -8px; }}
  .mask-card.dark .sub {{ color: #858C95; }}

  .lower {{
    display: grid; grid-template-columns: 1.18fr 1.24fr 0.96fr; gap: 16px;
  }}
  .panel {{
    background: #FFFFFF; border: 1px solid #DEDAD0; border-radius: 16px; padding: 18px 20px;
  }}
  .panel.dark {{ background: #111315; border-color: #30363C; color: #F6F5F1; }}
  .safe-row {{ display: flex; align-items: center; gap: 16px; }}
  .legend {{ font-size: 12px; color: #4E5561; line-height: 1.65; }}
  .legend strong {{ color: #1E2227; }}
  .swatch-dot {{ display: inline-block; width: 8px; height: 8px; border-radius: 99px; margin-right: 6px; vertical-align: middle; }}

  .lockup-stack {{ display: flex; flex-direction: column; gap: 10px; }}
  .lockup-bar {{
    border-radius: 12px; padding: 10px 16px; display: flex; align-items: center; justify-content: space-between;
  }}
  .lockup-bar.light {{ background: #F6F5F1; border: 1px solid #DEDAD0; }}
  .lockup-bar.dark {{ background: #181B1E; border: 1px solid #30363C; }}
  .lockup-bar svg {{ height: 40px; width: auto; }}
  .badge {{ font-size: 10.5px; font-weight: 600; color: #7C838E; }}

  .marks-row {{
    display: flex; align-items: center; justify-content: space-around; gap: 10px;
    padding: 10px 12px; border-radius: 12px; background: #F6F5F1; border: 1px solid #DEDAD0;
    margin-bottom: 10px;
  }}
  .marks-row svg {{ width: 42px; height: 42px; }}
  .dark-chip {{
    background: #181B1E; border-radius: 10px; padding: 7px; display: flex; align-items: center; justify-content: center;
  }}
  .micro-strip {{
    display: flex; align-items: flex-end; justify-content: space-around; gap: 8px;
    padding: 10px 12px; border-radius: 12px; background: #EFEDE7;
  }}
  .micro-item {{ display: flex; flex-direction: column; align-items: center; gap: 4px; font-size: 10px; color: #4E5561; font-weight: 600; }}
</style>
</head>
<body>
  <header>
    <div>
      <div class="eyebrow">Questmark Brand System v2.0 — Visual Mask &amp; Optical Proof</div>
      <h1>Monogram, Wordmark &amp; Android Adaptive Safe-Zone Verification</h1>
    </div>
    <div class="meta">
      Primary Emerald <strong>#2F7A6B</strong> · Warm Amber <strong>#C98A1E</strong><br/>
      108dp Canvas · 72dp Viewport · 66dp Safe Circle (max r = 30.25dp)
    </div>
  </header>

  <div class="section-title">Android Adaptive Masks &amp; Material You Monochrome (API 26–35)</div>
  <div class="grid-6">
    <div class="mask-card">
      <div class="icon-wrap">{circle_svg}</div>
      <div class="name">Circle</div>
      <div class="sub">Pixel / Stock</div>
    </div>
    <div class="mask-card">
      <div class="icon-wrap">{squircle_svg}</div>
      <div class="name">Squircle</div>
      <div class="sub">Samsung / One UI</div>
    </div>
    <div class="mask-card">
      <div class="icon-wrap">{rounded_svg}</div>
      <div class="name">Rounded Square</div>
      <div class="sub">Play Store / macOS</div>
    </div>
    <div class="mask-card">
      <div class="icon-wrap">{teardrop_svg}</div>
      <div class="name">Teardrop</div>
      <div class="sub">OEM Launcher</div>
    </div>
    <div class="mask-card">
      <div class="icon-wrap">{mono_light_svg}</div>
      <div class="name">Material You</div>
      <div class="sub">Light Themed</div>
    </div>
    <div class="mask-card dark">
      <div class="icon-wrap">{mono_dark_svg}</div>
      <div class="name">Material You</div>
      <div class="sub">Dark Themed</div>
    </div>
  </div>

  <div class="lower">
    <div class="panel">
      <div class="section-title">66dp Safe-Zone Proof</div>
      <div class="safe-row">
        {safe_grid_svg}
        <div class="legend">
          <div><span class="swatch-dot" style="background:#FFD166"></span><strong>66dp Safe Circle</strong> (r = 33dp)</div>
          <div><span class="swatch-dot" style="background:#9BB9B1"></span><strong>72dp Viewport</strong> (mask boundary)</div>
          <div style="margin-top:8px">Max ring r: <strong>26.67dp</strong><br/>Max nib-tail r: <strong>30.25dp</strong><br/>Safe clearance: <strong>2.75dp</strong> (0% clip)</div>
        </div>
      </div>
    </div>

    <div class="panel">
      <div class="section-title">Primary Wordmark Lockups</div>
      <div class="lockup-stack">
        <div class="lockup-bar light">{wordmark_light}<span class="badge">Light Paper</span></div>
        <div class="lockup-bar dark">{wordmark_dark}<span class="badge">Dark Graphite</span></div>
      </div>
    </div>

    <div class="panel">
      <div class="section-title">Marks &amp; Micro Legibility</div>
      <div class="marks-row">
        {mark_light}
        <div class="dark-chip">{mark_dark}</div>
        {mark_mono}
      </div>
      <div class="micro-strip">
        <div class="micro-item"><svg viewBox="0 0 100 100" width="42" height="42"><rect width="100" height="100" rx="22" fill="#2F7A6B"/><g transform="translate(50 50) scale(0.76) translate(-49.88 -49.88)"><path d="M 60.92 77.11 A 34.50 34.50 0 1 1 77.11 60.92 L 65.69 49.50 A 20.00 20.00 0 1 0 49.50 65.69 Z" fill="#F6F5F1"/><path d="M 47.77 47.77 L 47.77 58.02 L 78.00 88.25 L 78.00 78.00 L 88.25 78.00 L 58.02 47.77 Z" fill="#E0A63F"/></g></svg>42px</div>
        <div class="micro-item"><svg viewBox="0 0 100 100" width="32" height="32"><rect width="100" height="100" rx="22" fill="#2F7A6B"/><g transform="translate(50 50) scale(0.76) translate(-49.88 -49.88)"><path d="M 60.92 77.11 A 34.50 34.50 0 1 1 77.11 60.92 L 65.69 49.50 A 20.00 20.00 0 1 0 49.50 65.69 Z" fill="#F6F5F1"/><path d="M 47.77 47.77 L 47.77 58.02 L 78.00 88.25 L 78.00 78.00 L 88.25 78.00 L 58.02 47.77 Z" fill="#E0A63F"/></g></svg>32px</div>
        <div class="micro-item"><svg viewBox="0 0 100 100" width="24" height="24"><rect width="100" height="100" rx="22" fill="#2F7A6B"/><g transform="translate(50 50) scale(0.76) translate(-49.88 -49.88)"><path d="M 60.92 77.11 A 34.50 34.50 0 1 1 77.11 60.92 L 65.69 49.50 A 20.00 20.00 0 1 0 49.50 65.69 Z" fill="#F6F5F1"/><path d="M 47.77 47.77 L 47.77 58.02 L 78.00 88.25 L 78.00 78.00 L 88.25 78.00 L 58.02 47.77 Z" fill="#E0A63F"/></g></svg>24px</div>
        <div class="micro-item"><svg viewBox="0 0 100 100" width="16" height="16"><rect width="100" height="100" rx="22" fill="#2F7A6B"/><g transform="translate(50 50) scale(0.76) translate(-49.88 -49.88)"><path d="M 60.92 77.11 A 34.50 34.50 0 1 1 77.11 60.92 L 65.69 49.50 A 20.00 20.00 0 1 0 49.50 65.69 Z" fill="#F6F5F1"/><path d="M 47.77 47.77 L 47.77 58.02 L 78.00 88.25 L 78.00 78.00 L 88.25 78.00 L 58.02 47.77 Z" fill="#E0A63F"/></g></svg>16px</div>
      </div>
    </div>
  </div>
</body>
</html>
"""
    rasterize_html(html, width=1160, height=640, out_png=out_path, dpr=2)
    print(f"Generated adaptive icon mask proof at {out_path}")


def main() -> None:
    parser = argparse.ArgumentParser(description="Generate Questmark brand icons from master SVGs")
    parser.add_argument(
        "--root",
        default=str(Path(__file__).resolve().parent.parent),
        help="Questmark repository root",
    )
    parser.add_argument(
        "--web-only",
        action="store_true",
        help="Only generate web/PWA/Play Store PNGs (does not modify android/ or macos/)",
    )
    parser.add_argument(
        "--android-only",
        action="store_true",
        help="Only generate Android mipmap PNGs and adaptive vector XMLs",
    )
    parser.add_argument(
        "--macos-iconset",
        default=None,
        help="If provided, generate macOS .iconset PNGs into this directory",
    )
    parser.add_argument(
        "--macos-only",
        action="store_true",
        help="Only generate macOS iconset (requires --macos-iconset)",
    )
    parser.add_argument(
        "--preview",
        action="store_true",
        help="Generate brand/icon-mask-preview.png visual mask verification sheet",
    )
    parser.add_argument(
        "--preview-out",
        default=None,
        help="Custom output path for the mask preview PNG",
    )
    args = parser.parse_args()
    root = Path(args.root).resolve()

    any_only = args.web_only or args.android_only or args.macos_only
    need_web = args.web_only or (not any_only)
    need_android = args.android_only or (not any_only)
    need_macos = bool(args.macos_iconset)

    masters = None
    if need_web or need_android or need_macos:
        masters = load_masters(root, raster_size=2048)

    if need_web and masters is not None:
        generate_web_icons(root, masters)
    if need_android and masters is not None:
        generate_android_icons(root, masters)
    if need_macos and masters is not None:
        generate_macos_iconset(root, Path(args.macos_iconset).resolve(), masters)
    if args.preview or args.preview_out:
        out = Path(args.preview_out).resolve() if args.preview_out else (root / "brand" / "icon-mask-preview.png")
        generate_mask_preview(root, out)


if __name__ == "__main__":
    main()
