# Original BECOME mark, drawn procedurally (no external assets): topographic contours + ascending path.
import math, sys
from PIL import Image, ImageDraw, ImageFilter
out = sys.argv[1]
S = 4  # supersampling
def mark(size, bg=True, mono=False, pad=0.0):
    W = size * S
    im = Image.new('RGBA', (W, W), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    if bg:
        top, bot = (30, 42, 36), (13, 16, 15)
        for y in range(W):
            t = y / W
            c = tuple(int(top[i] * (1 - t) + bot[i] * t) for i in range(3))
            d.line([(0, y), (W, y)], fill=c + (255,))
        glow = Image.new('RGBA', (W, W), (0, 0, 0, 0))
        g = ImageDraw.Draw(glow)
        g.ellipse([W * 0.25, W * 0.15, W * 0.95, W * 0.85], fill=(208, 176, 109, 70))
        glow = glow.filter(ImageFilter.GaussianBlur(W * 0.12))
        im = Image.alpha_composite(im, glow); d = ImageDraw.Draw(im)
    brass = (255, 255, 255, 255) if mono else (208, 176, 109, 255)
    line = (243, 240, 231, 40) if not mono else (255, 255, 255, 60)
    cx, cy = W * 0.56, W * 0.46
    inset = pad * W
    ov = Image.new('RGBA', (W, W), (0, 0, 0, 0)); od = ImageDraw.Draw(ov)
    for k in range(1, 9):
        r = W * 0.06 * k
        pts = []
        for i in range(97):
            a = i / 96 * 2 * math.pi
            wob = 1 + 0.09 * math.sin(3 * a + k * 0.7) + 0.05 * math.sin(5 * a + k)
            pts.append((cx + math.cos(a) * r * wob * 1.2, cy + math.sin(a) * r * wob * 0.85))
        od.line(pts, fill=line, width=max(2, W // 300))
    im = Image.alpha_composite(im, ov); d = ImageDraw.Draw(im)
    # Ascending path: three steps rising to a summit point.
    m = inset + W * 0.22
    span = W - 2 * m
    p = [(m, m + span * 0.80), (m + span * 0.30, m + span * 0.80), (m + span * 0.30, m + span * 0.55), (m + span * 0.60, m + span * 0.55), (m + span * 0.60, m + span * 0.30), (m + span * 0.88, m + span * 0.30)]
    d.line(p, fill=brass, width=int(span * 0.09), joint='curve')
    r = span * 0.08
    sx, sy = m + span * 0.88, m + span * 0.30
    d.ellipse([sx - r, sy - r, sx + r, sy + r], fill=brass)
    return im.resize((size, size), Image.LANCZOS)

mark(1024).convert('RGB').save(f'{out}/icon.png')
mark(1024, bg=False, pad=0.12).save(f'{out}/android-icon-foreground.png')
bg = Image.new('RGB', (1024, 1024), (17, 21, 19)); bg.save(f'{out}/android-icon-background.png')
mark(1024, bg=False, mono=True, pad=0.12).save(f'{out}/android-icon-monochrome.png')
mark(1024, bg=False, pad=0.18).save(f'{out}/splash-icon.png')
mark(48).convert('RGB').save(f'{out}/favicon.png')
print('icons written')
