"""Updates ONLY durgesh_idle.png to the new Engineering Student + Bihar wali GF theme!
Casual teal-navy college hoodie, dark jeans, sneakers, glowing </> laptop, and pink GF heart badge."""
from collections import deque
from PIL import Image, ImageDraw, ImageFilter, ImageFont


def remove_orange_bg(im):
    im = im.convert('RGBA')
    w, h = im.size
    px = im.load()

    def is_bg(r, g, b):
        return r > 210 and g > 115 and b < 165 and (r - b) > 75

    visited = [[False] * w for _ in range(h)]
    q = deque()
    for x in range(w):
        for y in (0, 1):
            if not visited[y][x] and is_bg(*px[x, y][:3]):
                visited[y][x] = True; q.append((x, y))
    for y in range(h):
        for x in (0, 1, w - 1, w - 2):
            if not visited[y][x] and is_bg(*px[x, y][:3]):
                visited[y][x] = True; q.append((x, y))
    while q:
        x, y = q.popleft()
        r, g, b, a = px[x, y]
        px[x, y] = (r, g, b, 0)
        for nx, ny in ((x + 1, y), (x - 1, y), (x, y + 1), (x, y - 1)):
            if 0 <= nx < w and 0 <= ny < h and not visited[ny][nx] and is_bg(*px[nx, ny][:3]):
                visited[ny][nx] = True; q.append((nx, ny))
    for y in range(int(h * 0.90), h):
        for x in range(w):
            r, g, b, a = px[x, y]
            if b > 140 and abs(r - g) < 35 and abs(g - b) < 35:
                px[x, y] = (r, g, b, 0)
    im.putalpha(im.split()[3].filter(ImageFilter.GaussianBlur(0.5)))
    bbox = im.getbbox()
    return im.crop(bbox) if bbox else im


def tint_coder_body(src_rgba):
    im = src_rgba.copy().convert('RGBA')
    w, h = im.size
    px = im.load()
    for y in range(h):
        for x in range(w):
            r, g, b, a = px[x, y]
            if a < 10:
                continue
            lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255.0
            is_skin = (r > g + 16 and g > b + 10 and r > 110 and y < 385)
            if y < 126 and 188 < x < 326:
                px[x, y] = (0, 0, 0, 0)
                continue
            if is_skin:
                continue
            if 126 <= y < 408:
                # Casual teal-navy college coding hoodie!
                sh = min(1.38, max(0.22, lum * 2.15))
                px[x, y] = (int(min(255, 34 * sh)), int(min(255, 118 * sh)), int(min(255, 158 * sh)), a)
            elif 408 <= y < 658:
                # Casual dark blue college jeans
                sh = min(1.25, max(0.22, lum * 1.9))
                px[x, y] = (int(min(255, 38 * sh)), int(min(255, 52 * sh)), int(min(255, 82 * sh)), a)
            elif y >= 658:
                # White/grey casual sneakers
                sh = min(1.35, max(0.28, lum * 2.25))
                px[x, y] = (int(min(255, 225 * sh)), int(min(255, 232 * sh)), int(min(255, 240 * sh)), a)
    return im


def draw_laptop_badge(canvas, cx, cy):
    """Draws a crisp glowing coding laptop floating right near Durgesh's fist."""
    layer = Image.new('RGBA', canvas.size, (0, 0, 0, 0))
    d = ImageDraw.Draw(layer, 'RGBA')
    # Glow aura
    d.ellipse((cx - 72, cy - 60, cx + 72, cy + 56), fill=(0, 229, 160, 58))
    # Screen bezel
    d.rounded_rectangle((cx - 56, cy - 42, cx + 56, cy + 22), radius=8, fill=(18, 24, 38, 255), outline=(0, 229, 160, 255), width=4)
    # Code lines inside screen
    d.line([(cx - 40, cy - 24), (cx + 12, cy - 24)], fill=(0, 229, 160, 255), width=5)
    d.line([(cx - 40, cy - 10), (cx + 34, cy - 10)], fill=(0, 198, 255, 255), width=5)
    d.line([(cx - 40, cy + 4), (cx - 4, cy + 4)], fill=(255, 211, 42, 255), width=5)
    # Keyboard base
    d.polygon([(cx - 64, cy + 24), (cx + 64, cy + 24), (cx + 50, cy + 38), (cx - 50, cy + 38)], fill=(185, 195, 210, 255), outline=(35, 42, 56, 255))
    canvas.alpha_composite(layer)


def draw_gf_heart_badge(canvas, cx, cy):
    """Draws his Bihar wali GF's cute pink glowing calling-heart badge beside his shoulder!"""
    layer = Image.new('RGBA', canvas.size, (0, 0, 0, 0))
    d = ImageDraw.Draw(layer, 'RGBA')
    for r, a in [(68, 45), (50, 90)]:
        d.ellipse((cx - r, cy - r, cx + r, cy + r), fill=(255, 64, 156, a))
    # Glowing pink heart bubble
    s = 28
    d.ellipse((cx - s - 4, cy - s + 4, cx + 4, cy + s * 0.65), fill=(255, 46, 136, 250))
    d.ellipse((cx - 4, cy - s + 4, cx + s + 4, cy + s * 0.65), fill=(255, 46, 136, 250))
    d.polygon([(cx - s - 2, cy + 8), (cx + s + 2, cy + 8), (cx, cy + int(s * 1.48))], fill=(255, 46, 136, 250))
    d.ellipse((cx - 14, cy - 12, cx - 4, cy - 2), fill=(255, 255, 255, 215))
    canvas.alpha_composite(layer)


def build():
    base = Image.open('clash-arena-3d/assets/sprites/jeet_idle.png').convert('RGBA')
    canvas = Image.new('RGBA', (620, 780), (0, 0, 0, 0))

    body = tint_coder_body(base)
    head = remove_orange_bg(Image.open('clash-arena-3d/assets/characters/durgesh.png'))
    hw = 128
    hh = int(head.height * (hw / head.width))
    head = head.resize((hw, hh), Image.LANCZOS)
    body.alpha_composite(head, (192, 18))

    # Pink Bihar wali GF heart call icon behind left shoulder, glowing </> laptop near right side!
    draw_gf_heart_badge(canvas, 86, 190)
    canvas.alpha_composite(body, (62, 0))
    draw_laptop_badge(canvas, 535, 340)

    bbox = canvas.getbbox()
    if bbox:
        canvas = canvas.crop(bbox)
    canvas.save('clash-arena-3d/assets/sprites/durgesh_idle.png')
    print('Updated durgesh_idle.png (Code & Crush!):', canvas.size)


if __name__ == '__main__':
    build()
