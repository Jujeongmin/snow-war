# Clean a generated UI image's cut-out: the generator leaves a faint coloured haze (alpha 1-127) and coloured fringe
# around the object. Keep the solid object (alpha >= 128, the big pieces, holes filled), pull the edge in by `shrink` px,
# repaint the edge band with colours from just inside (no fringe colour left), feather 1.2 px, crop to the object.
#   python tools/ui-clean.py in.png out.webp [shrink=2] [--cream]  (--cream: the image sits on a cream sheet with no
#   alpha: cut out what is not cream instead)
import sys, numpy as np
from PIL import Image
from scipy import ndimage as nd

src, dst = sys.argv[1], sys.argv[2]
shrink = int(sys.argv[3]) if len(sys.argv) > 3 and sys.argv[3].isdigit() else 2
cream = '--cream' in sys.argv
im = np.array(Image.open(src).convert('RGBA')).astype(np.float32)
rgb, a = im[..., :3], im[..., 3]
if cream:
    r, g, b = rgb[..., 0], rgb[..., 1], rgb[..., 2]
    sat = (np.max(rgb, -1) - np.min(rgb, -1)) / (np.max(rgb, -1) + 1)
    solid = (sat > 0.42) | (r < 150)  # felt red / dark stitches; the cream sheet is pale and low in saturation
else:
    solid = a >= 128
solid = nd.binary_opening(solid, iterations=2)
lab, n = nd.label(solid)
if n:
    size = nd.sum(solid, lab, range(1, n + 1)); keep = size >= size.max() * 0.04
    solid = keep[lab - 1] & (lab > 0)
# fill only small holes (specks inside the felt); big see-through gaps (inside the hourglass, under a runner) stay open
holes = nd.binary_fill_holes(solid) & ~solid
hl, hn = nd.label(holes)
if hn:
    hs = nd.sum(holes, hl, range(1, hn + 1)); small = hs < solid.size * 0.0015
    solid |= small[hl - 1] & (hl > 0)
if shrink: solid = nd.binary_erosion(solid, iterations=shrink)
# edge band: take the colour from 3 px further in
inner = nd.binary_erosion(solid, iterations=3)
_, (iy, ix) = nd.distance_transform_edt(~inner, return_indices=True)
band = solid & ~inner
rgb[band] = rgb[iy[band], ix[band]]
# feathered alpha from the distance to the edge
d_in = nd.distance_transform_edt(solid); d_out = nd.distance_transform_edt(~solid)
alpha = np.clip(0.5 + (d_in - d_out) / 2.4, 0, 1) * 255
if '--soft' in sys.argv:  # a picture with a cut-off ground (snow to the frame's edge): fade the left, right and bottom out
    ys, xs = np.nonzero(alpha > 0); x0, x1, y1 = xs.min(), xs.max(), ys.max(); H, W = alpha.shape
    yy, xx = np.mgrid[0:H, 0:W]; f = 0.16 * (x1 - x0)
    edge = np.minimum(np.minimum(xx - x0, x1 - xx), y1 - yy) / f
    alpha *= np.clip(edge, 0, 1) ** 1.6
out = np.dstack([rgb, alpha]).clip(0, 255).astype(np.uint8)
ys, xs = np.nonzero(alpha > 0); pad = 4
out = out[max(0, ys.min() - pad):ys.max() + pad + 1, max(0, xs.min() - pad):xs.max() + pad + 1]
Image.fromarray(out).save(dst, quality=90, method=6) if dst.endswith('.webp') else Image.fromarray(out).save(dst)
print(dst, out.shape[1], 'x', out.shape[0])
