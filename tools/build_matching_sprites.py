"""Refined cohesive high-res full-body arcade sprites for Durgesh & Adarsh
using their approved cel-shaded portraits (clean background removal + exact proportions)."""
from collections import deque
from PIL import Image, ImageDraw, ImageFilter


def remove_magenta_purple_bg(im):
    """Removes Adarsh's pink/purple studio gradient cleanly without touching hair or skin!"""
    im = im.convert('RGBA')
    w, h = im.size
    px = im.load()

    def is_bg(r, g, b):
        # Pink/magenta/purple studio background always has low green relative to red/blue
        return (g < 105 and (r > 100 or b > 120) and (b > 90 or r > 155)) or (b > r + 18 and b > 110 and g < 130)

    visited = [[False] * w for _ in range(h)]
    q = deque()
    for x in range(w):
        for y in (0, 1, h - 1, h - 2):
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
            if 0 <= nx < w and 0 <= ny < h and not visited[ny][nx]:
                if is_bg(*px[nx, ny][:3]):
                    visited[ny][nx] = True
                    q.append((nx, ny))

    # Strip bottom purple jacket collar pixels cleanly below chin
    for y in range(int(h * 0.89), h):
        for x in range(w):
            r, g, b, a = px[x, y]
            if b > r + 12 or (r < 90 and g < 90 and b < 110):
                px[x, y] = (r, g, b, 0)

    alpha = im.split()[3].filter(ImageFilter.GaussianBlur(0.5))
    im.putalpha(alpha)
    bbox = im.getbbox()
    return im.crop(bbox) if bbox else im


def remove_orange_bg(im):
    """Removes Durgesh's warm orange-peach studio gradient cleanly without touching hair or skin!"""
    im = im.convert('RGBA')
    w, h = im.size
    px = im.load()

    def is_bg(r, g, b):
        # Bright saturated orange/peach background (distinct from darker tan skin & black hair/beard!)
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
            if 0 <= nx < w and 0 <= ny < h and not visited[ny][nx]:
                if is_bg(*px[nx, ny][:3]):
                    visited[ny][nx] = True
                    q.append((nx, ny))

    # Strip bottom grey/white collar sliver
    for y in range(int(h * 0.90), h):
        for x in range(w):
            r, g, b, a = px[x, y]
            if b > 140 and abs(r - g) < 35 and abs(g - b) < 35:
                px[x, y] = (r, g, b, 0)

    alpha = im.split()[3].filter(ImageFilter.GaussianBlur(0.5))
    im.putalpha(alpha)
    bbox = im.getbbox()
    return im.crop(bbox) if bbox else im


def tint_body(src_rgba, jacket_rgb, pants_rgb, shoe_rgb):
    """Recolors jacket/pants/shoes with clean hem cutoff & preserves real leather folds + skin."""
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
            # Clear original head above neck cleanly (keep shaded neck intact!)
            if y < 126 and 188 < x < 326:
                px[x, y] = (0, 0, 0, 0)
                continue
            if is_skin:
                continue

            # Exact jacket bottom hem cutoff (~408) so jacket color finishes cleanly on the belt line
            if 126 <= y < 408:
                sh = min(1.38, max(0.2, lum * 2.15))
                px[x, y] = (
                    int(min(255, jacket_rgb[0] * sh)),
                    int(min(255, jacket_rgb[1] * sh)),
                    int(min(255, jacket_rgb[2] * sh)),
                    a,
                )
            elif 408 <= y < 658:
                sh = min(1.25, max(0.2, lum * 1.9))
                px[x, y] = (
                    int(min(255, pants_rgb[0] * sh)),
                    int(min(255, pants_rgb[1] * sh)),
                    int(min(255, pants_rgb[2] * sh)),
                    a,
                )
            elif y >= 658:
                sh = min(1.32, max(0.24, lum * 2.25))
                px[x, y] = (
                    int(min(255, shoe_rgb[0] * sh)),
                    int(min(255, shoe_rgb[1] * sh)),
                    int(min(255, shoe_rgb[2] * sh)),
                    a,
                )
    return im


def draw_shaded_gamchha(canvas):
    """Shaded realistic-fold red gamchha scarf draped cleanly around Durgesh's shoulders."""
    layer = Image.new('RGBA', canvas.size, (0, 0, 0, 0))
    d = ImageDraw.Draw(layer, 'RGBA')

    # Back tail fluttering left with darker fold shadow
    d.polygon([(210, 158), (168, 178), (126, 250), (154, 266), (204, 198)], fill=(195, 16, 36, 255), outline=(95, 6, 18, 255))
    d.line([(135, 242), (160, 257)], fill=(255, 215, 110, 255), width=4)
    d.line([(144, 229), (169, 244)], fill=(255, 255, 255, 215), width=2)

    # Front chest drape tucked neatly on his right lapel
    d.polygon([(268, 166), (296, 168), (305, 312), (266, 308)], fill=(215, 18, 40, 255), outline=(105, 8, 20, 255))
    # Subtle fold highlight stripe down center
    d.polygon([(280, 172), (290, 172), (296, 306), (284, 306)], fill=(242, 48, 66, 170))
    d.line([(267, 294), (303, 297)], fill=(255, 215, 110, 255), width=4)
    d.line([(267, 286), (303, 289)], fill=(255, 255, 255, 215), width=2)
    for fx in range(269, 305, 6):
        d.line([(fx, 310), (fx, 326)], fill=(255, 225, 130, 245), width=2)

    # Collar wrap (soft shaded band)
    d.arc((198, 138, 304, 182), start=5, end=175, fill=(105, 6, 18, 255), width=22)
    d.arc((198, 138, 304, 182), start=10, end=170, fill=(224, 20, 42, 255), width=15)
    d.arc((202, 142, 300, 178), start=22, end=158, fill=(255, 215, 110, 230), width=3)

    canvas.alpha_composite(layer)


def draw_glow_heart_emblem(canvas, cx, cy, color_rgb, radius=42):
    """Draws a crisp glowing magical heart emblem orbiting behind Adarsh's shoulders."""
    layer = Image.new('RGBA', canvas.size, (0, 0, 0, 0))
    d = ImageDraw.Draw(layer, 'RGBA')
    for mult, alpha in [(2.1, 45), (1.55, 85), (1.2, 135)]:
        r = int(radius * mult)
        d.ellipse((cx - r, cy - r, cx + r, cy + r), fill=(*color_rgb, alpha))
    s = int(radius * 0.65)
    d.ellipse((cx - s - 4, cy - s + 2, cx + 4, cy + s * 0.65), fill=(*color_rgb, 245))
    d.ellipse((cx - 4, cy - s + 2, cx + s + 4, cy + s * 0.65), fill=(*color_rgb, 245))
    d.polygon([(cx - s - 2, cy + 4), (cx + s + 2, cy + 4), (cx, cy + int(s * 1.45))], fill=(*color_rgb, 245))
    d.ellipse((cx - s // 2, cy - s // 2, cx - 2, cy - 2), fill=(255, 255, 255, 195))
    layer = layer.filter(ImageFilter.GaussianBlur(0.8))
    canvas.alpha_composite(layer)


def build_durgesh():
    base = Image.open('clash-arena-3d/assets/sprites/jeet_idle.png').convert('RGBA')
    body = tint_body(base, jacket_rgb=(255, 116, 22), pants_rgb=(36, 44, 66), shoe_rgb=(132, 72, 34))
    draw_shaded_gamchha(body)

    head = remove_orange_bg(Image.open('clash-arena-3d/assets/characters/durgesh.png'))
    # Match Jeet/Sumit exact realistic head-to-body ratio (~126px wide!)
    hw = 128
    hh = int(head.height * (hw / head.width))
    head = head.resize((hw, hh), Image.LANCZOS)
    body.alpha_composite(head, (192, 18))

    bbox = body.getbbox()
    if bbox:
        body = body.crop(bbox)
    body.save('clash-arena-3d/assets/sprites/durgesh_idle.png')
    print('Saved clean durgesh_idle.png', body.size)


def build_adarsh():
    base = Image.open('clash-arena-3d/assets/sprites/jeet_idle.png').convert('RGBA')
    canvas = Image.new('RGBA', (580, 780), (0, 0, 0, 0))

    # Crisp glowing pink & purple twin magical aura orbs/hearts flanking his shoulders!
    draw_glow_heart_emblem(canvas, 82, 185, (255, 72, 166), radius=34)
    draw_glow_heart_emblem(canvas, 495, 165, (162, 62, 255), radius=34)

    body = tint_body(base, jacket_rgb=(92, 54, 195), pants_rgb=(30, 32, 44), shoe_rgb=(238, 240, 246))

    head = remove_magenta_purple_bg(Image.open('clash-arena-3d/assets/characters/adarsh.png'))
    hw = 134
    hh = int(head.height * (hw / head.width))
    head = head.resize((hw, hh), Image.LANCZOS)
    body.alpha_composite(head, (186, 22))

    canvas.alpha_composite(body, (40, 0))
    bbox = canvas.getbbox()
    if bbox:
        canvas = canvas.crop(bbox)
    canvas.save('clash-arena-3d/assets/sprites/adarsh_idle.png')
    print('Saved clean adarsh_idle.png', canvas.size)


if __name__ == '__main__':
    build_durgesh()
    build_adarsh()
