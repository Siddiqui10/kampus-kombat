"""Clean chroma-key (#00FF00) background remover with edge despill & tight bottom-anchored trim."""
import sys
from PIL import Image

def chroma_cutout(src_path, dst_path, max_height=760):
    im = Image.open(src_path).convert('RGBA')
    w, h = im.size
    px = im.load()

    # Sample corner background color to handle slight tint variation
    corners = [px[4, 4], px[w - 5, 4], px[4, h - 5], px[w - 5, h - 5]]
    br = sum(c[0] for c in corners) / 4
    bg = sum(c[1] for c in corners) / 4
    bb = sum(c[2] for c in corners) / 4

    for y in range(h):
        for x in range(w):
            r, g, b, a = px[x, y]
            # Green dominance metric relative to max(r, b)
            rb_max = max(r, b)
            green_excess = g - rb_max

            # Strong green screen -> transparent
            if green_excess > 55 and g > 95:
                px[x, y] = (r, g, b, 0)
            elif green_excess > 22 and g > 75:
                # Feathered anti-aliased edge + despill
                alpha = int(max(0, min(255, (1.0 - (green_excess - 22) / 33.0) * 255)))
                new_g = min(g, rb_max + 8)
                px[x, y] = (r, new_g, b, alpha)
            else:
                # Subtle despill only if close to pure green background hue
                dist = abs(r - br) + abs(g - bg) + abs(b - bb)
                if dist < 110 and green_excess > 12:
                    px[x, y] = (r, min(g, rb_max + 4), b, 0)
                elif green_excess > 10 and g > 110:
                    px[x, y] = (r, min(g, rb_max + 10), b, a)

    # Tight bounding box trim around non-transparent pixels
    bbox = im.getbbox()
    if bbox:
        pad = 6
        x0 = max(0, bbox[0] - pad)
        y0 = max(0, bbox[1] - pad)
        x1 = min(w, bbox[2] + pad)
        y1 = min(h, bbox[3] + pad)
        im = im.crop((x0, y0, x1, y1))

    # Resize to crisp game sprite height while keeping exact aspect ratio
    cw, ch = im.size
    if ch > max_height:
        nw = max(1, int(cw * (max_height / ch)))
        im = im.resize((nw, max_height), Image.LANCZOS)

    im.save(dst_path)
    print(f"Cutout saved: {dst_path} ({im.size[0]}x{im.size[1]})")

if __name__ == '__main__':
    chroma_cutout(sys.argv[1], sys.argv[2], int(sys.argv[3]) if len(sys.argv) > 3 else 760)
