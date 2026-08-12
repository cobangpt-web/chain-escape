from pathlib import Path

from PIL import Image, ImageDraw, ImageFont, ImageOps


ROOT = Path(__file__).resolve().parents[1]
PUBLIC = ROOT / "public"
ASSETS = PUBLIC / "assets"


def font(size: int, bold: bool = False):
    candidates = [
        Path("C:/Windows/Fonts/malgunbd.ttf" if bold else "C:/Windows/Fonts/malgun.ttf"),
        Path("C:/Windows/Fonts/seguisb.ttf" if bold else "C:/Windows/Fonts/segoeui.ttf"),
    ]
    for candidate in candidates:
        if candidate.exists():
            return ImageFont.truetype(str(candidate), size)
    return ImageFont.load_default()


def icon(size: int) -> Image.Image:
    image = Image.new("RGBA", (size, size), "#071417")
    draw = ImageDraw.Draw(image)
    radius = max(12, size // 5)
    draw.rounded_rectangle((0, 0, size - 1, size - 1), radius=radius, fill="#071417")
    inset = size * 0.22
    bar = max(4, size // 9)
    aqua = "#78f7d4"
    orange = "#ff824d"
    for x in (inset, size * 0.45, size * 0.73):
        draw.rounded_rectangle((x, size * 0.16, x + bar, size * 0.84), radius=bar // 2, fill=aqua)
    draw.polygon(
        [(size * 0.43, size * 0.46), (size * 0.76, size * 0.25), (size * 0.83, size * 0.39), (size * 0.50, size * 0.60)],
        fill=orange,
    )
    return image


def main() -> None:
    PUBLIC.mkdir(exist_ok=True)
    ASSETS.mkdir(exist_ok=True)

    source = Image.open(ASSETS / "prison-industrial-bg.png").convert("RGB")
    card = ImageOps.fit(source, (1200, 630), method=Image.Resampling.LANCZOS, centering=(0.5, 0.45)).convert("RGBA")
    shade = Image.new("RGBA", card.size, (3, 12, 15, 128))
    card = Image.alpha_composite(card, shade)
    draw = ImageDraw.Draw(card)
    draw.rectangle((0, 0, 26, 630), fill="#78f7d4")
    draw.rectangle((26, 0, 34, 630), fill="#ff824d")

    label_font = font(24, bold=True)
    title_font = font(92, bold=True)
    sub_font = font(32)
    draw.rounded_rectangle((82, 78, 435, 128), radius=24, fill="#071417")
    draw.text((108, 89), "ASYNC CO-OP ESCAPE", font=label_font, fill="#78f7d4")
    draw.text((82, 190), "연쇄 탈옥", font=title_font, fill="#f4fbf8", stroke_width=2, stroke_fill="#071417")
    draw.text((88, 315), "내가 못 깬 감옥을, 친구가 이어서 탈출한다.", font=sub_font, fill="#d8e9e5")
    draw.text((88, 370), "20초 도전 · 한 칸 수정 · 유령 리플레이", font=sub_font, fill="#ffb494")
    draw.rounded_rectangle((82, 500, 510, 558), radius=28, fill="#ff824d")
    draw.text((114, 514), "너라면 깰 수 있어?", font=font(27, bold=True), fill="#071417")
    card.save(PUBLIC / "og.png", optimize=True)

    base = icon(512)
    base.save(PUBLIC / "icon-512.png", optimize=True)
    base.resize((192, 192), Image.Resampling.LANCZOS).save(PUBLIC / "icon-192.png", optimize=True)
    base.resize((180, 180), Image.Resampling.LANCZOS).save(PUBLIC / "apple-touch-icon.png", optimize=True)
    base.resize((32, 32), Image.Resampling.LANCZOS).save(PUBLIC / "favicon.ico", format="ICO", sizes=[(32, 32)])


if __name__ == "__main__":
    main()
