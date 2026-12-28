"""Lens and grading: bloom, vignette, contrast, grain. Works on the linear EXR, so it can be rerun without rendering.

  python post.py downtown.exr downtown.png [exposure]
"""
import sys

import bpy
import numpy as np


def blur(img, s):
    """gaussian by FFT, edges padded"""
    h, w, _ = img.shape
    p = int(min(s * 3, h // 2, w // 2))
    a = np.pad(img, ((p, p), (p, p), (0, 0)), 'edge')
    fy, fx = np.fft.fftfreq(a.shape[0])[:, None], np.fft.rfftfreq(a.shape[1])[None]
    k = np.exp(-2 * (np.pi * s) ** 2 * (fy ** 2 + fx ** 2))[..., None]
    a = np.fft.irfft2(np.fft.rfft2(a, axes=(0, 1)) * k, s=a.shape[:2], axes=(0, 1))
    return a[p:p + h, p:p + w].astype(np.float32)


def finish(src, dst, exposure=None):
    im = bpy.data.images.load(src, check_existing=False)
    w, h = im.size
    px = np.empty(w * h * 4, np.float32)
    im.pixels.foreach_get(px)
    c = np.nan_to_num(px.reshape(h, w, 4)[..., :3])
    lum = c @ np.array([.2126, .7152, .0722], np.float32)
    if exposure is None:
        exposure = .165 / np.exp(np.mean(np.log(lum + 1e-3)))
    c = c * exposure
    u = h / 1080
    hot = np.maximum(c - 1.1, 0)
    hot = hot * np.minimum(1, 14 / (hot.max(-1, keepdims=True) + 1e-6))
    c = c + .22 * blur(hot, 2.5 * u) + .10 * blur(hot, 10 * u) + .05 * blur(hot, 45 * u)
    c = c * .95 + .05 * blur(c, 28 * u)
    y, x = np.mgrid[0:h, 0:w]
    r2 = ((x / w - .5) ** 2 * (w / h) ** 2 + (y / h - .5) ** 2) / ((w / h) ** 2 / 4 + .25)
    c = c * (1 - .38 * r2[..., None] ** 1.3)
    l = (c @ np.array([.2126, .7152, .0722], np.float32))[..., None]
    c = np.maximum(l + (c - l) * 1.12, 0)
    shadow = np.exp(-l * 7)
    c = c * (1 + shadow * np.array([-.07, .0, .11], np.float32))
    c = c * (1 + np.random.default_rng(1).normal(0, .016, (h, w, 1)).astype(np.float32))
    px = np.concatenate([c, np.ones((h, w, 1), np.float32)], -1)
    out = bpy.data.images.new('graded', w, h, float_buffer=True)
    out.colorspace_settings.name = im.colorspace_settings.name
    out.pixels.foreach_set(px.astype(np.float32).ravel())
    s = bpy.context.scene
    s.render.engine = 'CYCLES'
    s.view_settings.view_transform = 'AgX'
    s.view_settings.look = 'AgX - Medium High Contrast'
    s.render.image_settings.file_format = 'PNG'
    s.render.image_settings.color_mode = 'RGB'
    s.render.image_settings.color_depth = '8'
    out.save_render(dst, scene=s)
    print('exposure', round(float(exposure), 3))


if __name__ == '__main__':
    a = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else sys.argv[1:]
    finish(a[0], a[1], float(a[2]) if len(a) > 2 else None)
