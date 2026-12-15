from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parents[1]
RES = ROOT / "android" / "app" / "src" / "main" / "res"
GREEN = (12, 107, 82, 255)
CREAM = (243, 239, 231, 255)
PAPER = (243, 239, 231, 255)
FONT = ImageFont.truetype(r"C:\Windows\Fonts\georgiab.ttf", 1)


def draw_mark(size, background, padding):
    image = Image.new("RGBA", (size, size), background)
    draw = ImageDraw.Draw(image)
    inset = int(size * padding)
    radius = max(4, int(size * 0.18))
    draw.rounded_rectangle(
        (inset, inset, size - inset - 1, size - inset - 1),
        radius=radius,
        fill=CREAM,
    )
    font = ImageFont.truetype(r"C:\Windows\Fonts\georgiab.ttf", int(size * 0.42))
    box = draw.textbbox((0, 0), "C", font=font)
    x = (size - (box[2] - box[0])) / 2 - box[0]
    y = (size - (box[3] - box[1])) / 2 - box[1] - size * 0.02
    draw.text((x, y), "C", font=font, fill=GREEN)
    return image


def circle_mask(image):
    mask = Image.new("L", image.size, 0)
    ImageDraw.Draw(mask).ellipse((0, 0, image.size[0] - 1, image.size[1] - 1), fill=255)
    rounded = Image.new("RGBA", image.size, (0, 0, 0, 0))
    rounded.paste(image, (0, 0), mask)
    return rounded


LAUNCHER = {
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

for folder, size in LAUNCHER.items():
    mark = draw_mark(size, GREEN, 0.16)
    destination = RES / folder
    mark.save(destination / "ic_launcher.png")
    circle_mask(mark).save(destination / "ic_launcher_round.png")

for folder, size in FOREGROUND.items():
    draw_mark(size, (0, 0, 0, 0), 0.27).save(RES / folder / "ic_launcher_foreground.png")

splash_sizes = {
    "drawable": (480, 320),
    "drawable-port-mdpi": (320, 480),
    "drawable-port-hdpi": (480, 800),
    "drawable-port-xhdpi": (720, 1280),
    "drawable-port-xxhdpi": (960, 1600),
    "drawable-port-xxxhdpi": (1280, 1920),
    "drawable-land-mdpi": (480, 320),
    "drawable-land-hdpi": (800, 480),
    "drawable-land-xhdpi": (1280, 720),
    "drawable-land-xxhdpi": (1600, 960),
    "drawable-land-xxxhdpi": (1920, 1280),
}

for folder, (width, height) in splash_sizes.items():
    splash = Image.new("RGBA", (width, height), PAPER)
    mark_size = int(min(width, height) * 0.42)
    mark = draw_mark(mark_size, GREEN, 0.16)
    splash.paste(mark, ((width - mark_size) // 2, (height - mark_size) // 2), mark)
    splash.convert("RGB").save(RES / folder / "splash.png")
