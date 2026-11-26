#!/usr/bin/env python3
"""
Generate Questmark brand icons (Q + Bookmark geometric mark on primary #2F7A6B).

Outputs:
  - web/public/icons/{icon-1024,icon-512,icon-192,icon-maskable-512,apple-touch-icon}.png
  - android/app/src/main/res/mipmap-{mdpi,hdpi,xhdpi,xxhdpi,xxxhdpi}/
      {ic_launcher,ic_launcher_round,ic_launcher_foreground}.png
  - Optionally: macOS .iconset directory (--macos-iconset <path>) for iconutil -c icns
"""

import argparse
import math
import os
from pathlib import Path
from PIL import Image, ImageDraw, ImageFilter

PRIMARY_TOP = (56, 146, 128)      # #389280 subtle warm teal highlight
PRIMARY_MID = (47, 122, 107)      # #2F7A6B brand primary
PRIMARY_BOT = (31, 90, 78)        # #1F5A4E deep teal base
MARK_WHITE = (252, 251, 248, 255) # warm paper white
ACCENT_GOLD = (230, 173, 66, 255) # #E6AD42 warm amber bookmark
ACCENT_GOLD_HI = (244, 200, 108, 255)


def make_teal_background(size: int) -> Image.Image:
    """Create a smooth diagonal + radial gradient in brand #2F7A6B teal."""
    img = Image.new("RGBA", (size, size), (*PRIMARY_MID, 255))
    # Build gradient at 256x256 then upscale smoothly for speed & zero banding
    g = 256
    grad = Image.new("RGBA", (g, g))
    px = grad.load()
    for y in range(g):
        ny = y / (g - 1)
        for x in range(g):
            nx = x / (g - 1)
            # Subtle diagonal blend + top-left soft glow
            t = 0.55 * ny + 0.45 * nx
            dist = math.hypot(nx - 0.28, ny - 0.24)
            glow = max(0.0, 1.0 - dist * 1.4) * 0.22
            if t < 0.5:
                u = t * 2.0
                r = PRIMARY_TOP[0] * (1 - u) + PRIMARY_MID[0] * u
                gr = PRIMARY_TOP[1] * (1 - u) + PRIMARY_MID[1] * u
                b = PRIMARY_TOP[2] * (1 - u) + PRIMARY_MID[2] * u
            else:
                u = (t - 0.5) * 2.0
                r = PRIMARY_MID[0] * (1 - u) + PRIMARY_BOT[0] * u
                gr = PRIMARY_MID[1] * (1 - u) + PRIMARY_BOT[1] * u
                b = PRIMARY_MID[2] * (1 - u) + PRIMARY_BOT[2] * u
            r = min(255, int(r + glow * 45))
            gr = min(255, int(gr + glow * 55))
            b = min(255, int(b + glow * 48))
            px[x, y] = (r, gr, b, 255)
    return grad.resize((size, size), Image.Resampling.BICUBIC)


def draw_questmark_glyph(size: int, scale: float = 1.0) -> Image.Image:
    """
    Draw the crisp Questmark geometric Q-bookmark glyph on a transparent canvas.
    `scale` adjusts glyph proportion (1.0 for standard icons, ~0.72 for maskable/adaptive safe zone).
    """
    layer = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    draw = ImageDraw.Draw(layer)

    cx = size * 0.49
    cy = size * 0.455
    outer_r = size * 0.305 * scale
    stroke_w = size * 0.088 * scale
    inner_r = outer_r - stroke_w

    # 1. Subtle soft drop shadow beneath glyph
    shadow = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    sdraw = ImageDraw.Draw(shadow)
    sy = size * 0.018 * scale
    sdraw.ellipse(
        [cx - outer_r, cy - outer_r + sy, cx + outer_r, cy + outer_r + sy],
        fill=(14, 42, 36, 90),
    )
    # Bookmark shadow
    bm_left = cx + outer_r * 0.24
    bm_right = bm_left + stroke_w * 1.48
    bm_top = cy + outer_r * 0.22 + sy
    bm_bottom = cy + outer_r * 1.24 + sy
    bm_mid_x = (bm_left + bm_right) * 0.5
    bm_notch_y = bm_bottom - (bm_right - bm_left) * 0.44
    sdraw.polygon(
        [
            (bm_left, bm_top),
            (bm_right, bm_top),
            (bm_right, bm_bottom),
            (bm_mid_x, bm_notch_y),
            (bm_left, bm_bottom),
        ],
        fill=(14, 42, 36, 95),
    )
    shadow = shadow.filter(ImageFilter.GaussianBlur(radius=max(1.0, size * 0.018 * scale)))
    layer.alpha_composite(shadow)

    # 2. Geometric white Q ring (outer solid circle minus inner hole via mask)
    ring = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    rdraw = ImageDraw.Draw(ring)
    rdraw.ellipse(
        [cx - outer_r, cy - outer_r, cx + outer_r, cy + outer_r],
        fill=MARK_WHITE,
    )
    # Cut inner circle cleanly
    hole_mask = Image.new("L", (size, size), 255)
    hdraw = ImageDraw.Draw(hole_mask)
    hdraw.ellipse(
        [cx - inner_r, cy - inner_r, cx + inner_r, cy + inner_r],
        fill=0,
    )
    r_alpha = ring.getchannel("A")
    # Multiply ring alpha by hole_mask
    combined_alpha = Image.composite(r_alpha, Image.new("L", (size, size), 0), hole_mask)
    ring.putalpha(combined_alpha)
    layer.alpha_composite(ring)

    # 3. Diagonal connector bar inside the lower-right of Q leading cleanly into the bookmark ribbon
    bar_w = stroke_w * 0.88
    p1 = (cx + inner_r * 0.28, cy + inner_r * 0.26)
    p2 = (cx + outer_r * 0.54, cy + outer_r * 0.52)
    dx, dy = p2[0] - p1[0], p2[1] - p1[1]
    length = math.hypot(dx, dy) or 1.0
    nx, ny = -dy / length * (bar_w * 0.5), dx / length * (bar_w * 0.5)
    draw.polygon(
        [
            (p1[0] + nx, p1[1] + ny),
            (p2[0] + nx, p2[1] + ny),
            (p2[0] - nx, p2[1] - ny),
            (p1[0] - nx, p1[1] - ny),
        ],
        fill=MARK_WHITE,
    )
    # Round cap at inner start of Q tail
    cap_r = bar_w * 0.5
    draw.ellipse([p1[0] - cap_r, p1[1] - cap_r, p1[0] + cap_r, p1[1] + cap_r], fill=MARK_WHITE)

    # 4. Crisp amber bookmark ribbon descending from the Q tail
    bm_top_actual = cy + outer_r * 0.24
    bm_bottom_actual = cy + outer_r * 1.24
    bm_mid_x = (bm_left + bm_right) * 0.5
    bm_notch_y = bm_bottom_actual - (bm_right - bm_left) * 0.44
    bm_radius = (bm_right - bm_left) * 0.20

    # Top rounded shoulders + crisp notched ribbon body
    draw.rounded_rectangle(
        [bm_left, bm_top_actual, bm_right, bm_top_actual + bm_radius * 2.2],
        radius=bm_radius,
        fill=ACCENT_GOLD,
    )
    draw.polygon(
        [
            (bm_left, bm_top_actual + bm_radius),
            (bm_right, bm_top_actual + bm_radius),
            (bm_right, bm_bottom_actual),
            (bm_mid_x, bm_notch_y),
            (bm_left, bm_bottom_actual),
        ],
        fill=ACCENT_GOLD,
    )

    # Subtle top highlight bar on bookmark for dimensional polish
    hi_pad = (bm_right - bm_left) * 0.16
    draw.rounded_rectangle(
        [
            bm_left + hi_pad,
            bm_top_actual + hi_pad * 0.85,
            bm_right - hi_pad,
            bm_top_actual + hi_pad * 1.9,
        ],
        radius=hi_pad * 0.45,
        fill=ACCENT_GOLD_HI,
    )

    return layer


def make_full_icon(out_size: int, glyph_scale: float = 1.0) -> Image.Image:
    ss = max(1024, out_size * 2)
    bg = make_teal_background(ss)
    glyph = draw_questmark_glyph(ss, scale=glyph_scale)
    bg.alpha_composite(glyph)
    return bg.resize((out_size, out_size), Image.Resampling.LANCZOS)


def apply_rounded_rect_mask(img: Image.Image, radius_ratio: float) -> Image.Image:
    w, h = img.size
    mask = Image.new("L", (w, h), 0)
    d = ImageDraw.Draw(mask)
    r = int(round(min(w, h) * radius_ratio))
    d.rounded_rectangle([0, 0, w - 1, h - 1], radius=r, fill=255)
    out = img.copy()
    out.putalpha(mask)
    return out


def apply_circle_mask(img: Image.Image) -> Image.Image:
    w, h = img.size
    mask = Image.new("L", (w, h), 0)
    d = ImageDraw.Draw(mask)
    d.ellipse([0, 0, w - 1, h - 1], fill=255)
    out = img.copy()
    out.putalpha(mask)
    return out


def make_macos_squircle_icon(out_size: int) -> Image.Image:
    """macOS Big Sur / Sequoia icon proportions (~82% rounded tile centered with subtle drop shadow)."""
    ss = max(1024, out_size * 2)
    canvas = Image.new("RGBA", (ss, ss), (0, 0, 0, 0))
    tile_size = int(round(ss * 0.82))
    margin = (ss - tile_size) // 2

    # Soft shadow under tile
    shadow = Image.new("RGBA", (ss, ss), (0, 0, 0, 0))
    sdraw = ImageDraw.Draw(shadow)
    r = int(round(tile_size * 0.225))
    s_off = int(round(ss * 0.018))
    sdraw.rounded_rectangle(
        [margin, margin + s_off, margin + tile_size, margin + tile_size + s_off],
        radius=r,
        fill=(0, 0, 0, 95),
    )
    shadow = shadow.filter(ImageFilter.GaussianBlur(radius=max(1.0, ss * 0.022)))
    canvas.alpha_composite(shadow)

    tile = make_full_icon(tile_size, glyph_scale=0.98)
    tile = apply_rounded_rect_mask(tile, 0.225)
    canvas.alpha_composite(tile, (margin, margin))
    return canvas.resize((out_size, out_size), Image.Resampling.LANCZOS)


def generate_web_and_android(root: Path) -> None:
    web_icons = root / "web" / "public" / "icons"
    web_icons.mkdir(parents=True, exist_ok=True)

    master_1024 = make_full_icon(1024, glyph_scale=1.0)
    master_1024.save(web_icons / "icon-1024.png", "PNG", optimize=True)
    master_1024.resize((512, 512), Image.Resampling.LANCZOS).save(
        web_icons / "icon-512.png", "PNG", optimize=True
    )
    master_1024.resize((192, 192), Image.Resampling.LANCZOS).save(
        web_icons / "icon-192.png", "PNG", optimize=True
    )
    master_1024.resize((180, 180), Image.Resampling.LANCZOS).save(
        web_icons / "apple-touch-icon.png", "PNG", optimize=True
    )

    maskable_512 = make_full_icon(512, glyph_scale=0.76)
    maskable_512.save(web_icons / "icon-maskable-512.png", "PNG", optimize=True)

    # Android mipmaps (adaptive foreground + legacy + round)
    res_dir = root / "android" / "app" / "src" / "main" / "res"
    densities = {
        "mdpi": (48, 108),
        "hdpi": (72, 162),
        "xhdpi": (96, 216),
        "xxhdpi": (144, 324),
        "xxxhdpi": (192, 432),
    }
    fg_master = draw_questmark_glyph(1024, scale=0.66)

    for density, (legacy_px, fg_px) in densities.items():
        mip = res_dir / f"mipmap-{density}"
        mip.mkdir(parents=True, exist_ok=True)

        legacy_base = master_1024.resize((legacy_px, legacy_px), Image.Resampling.LANCZOS)
        apply_rounded_rect_mask(legacy_base, 0.22).save(mip / "ic_launcher.png", "PNG", optimize=True)
        apply_circle_mask(legacy_base).save(mip / "ic_launcher_round.png", "PNG", optimize=True)
        fg_master.resize((fg_px, fg_px), Image.Resampling.LANCZOS).save(
            mip / "ic_launcher_foreground.png", "PNG", optimize=True
        )

    print(f"Generated web icons in {web_icons} and Android mipmaps in {res_dir}")


def generate_macos_iconset(iconset_dir: Path) -> None:
    iconset_dir.mkdir(parents=True, exist_ok=True)
    master = make_macos_squircle_icon(1024)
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
        resized = master if px == 1024 else master.resize((px, px), Image.Resampling.LANCZOS)
        resized.save(iconset_dir / name, "PNG", optimize=True)
    print(f"Generated macOS iconset in {iconset_dir}")


def main() -> None:
    parser = argparse.ArgumentParser(description="Generate Questmark app icons")
    parser.add_argument(
        "--root",
        default=str(Path(__file__).resolve().parent.parent),
        help="Questmark repository root",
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
    args = parser.parse_args()
    root = Path(args.root).resolve()

    if not args.macos_only:
        generate_web_and_android(root)
    if args.macos_iconset:
        generate_macos_iconset(Path(args.macos_iconset).resolve())


if __name__ == "__main__":
    main()
