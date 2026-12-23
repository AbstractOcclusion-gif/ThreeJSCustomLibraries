"""Bakes the lunar albedo and tint cube maps from NASA's 8K LROC colour map.

The map is display-ready: contrast is stretched, and beyond about 50 degrees of latitude it contains sunlight and shadows.
Usage: colour.py <moon_8k_color_brim16.jpg> <output folder>
"""
import sys
import cv2
import numpy as np
from PIL import Image

ALBEDO_FACE, TINT_FACE = 2048, 256
HIGHLAND, HIGHLAND_LEVEL, CONTRAST = .15, .75, .68   # reflectance of bright highland, its level in the map, stretch to undo
ALBEDO_WHITE = .36                                   # stored as sqrt(albedo / ALBEDO_WHITE)
LIT_FROM, LIT_TO = 47., 62.                          # latitudes over which the shaded source hands over to its own average
SMOOTH_DEGREES = 2.6
TINT_STRENGTH, HIGHLAND_TINT = .55, (1.045, 1., .925)
PAD = 8


def smooth(image, degrees):
    """Gaussian of constant width on the ground: wider in longitude towards the poles."""
    height, width = image.shape[:2]
    lat = np.radians(90 - (np.arange(height) + .5) * 180 / height)
    sigma = np.minimum(degrees / np.maximum(np.cos(lat), .012), 120)
    k = np.fft.rfftfreq(width, 360 / width)
    out = np.empty_like(image)
    for c in range(image.shape[2]):
        spectrum = np.fft.rfft(image[..., c], axis=1) * np.exp(-2 * (np.pi * k[None] * sigma[:, None]) ** 2)
        out[..., c] = np.fft.irfft(spectrum, width, axis=1)
    return cv2.GaussianBlur(out, (0, 0), sigmaX=.01, sigmaY=degrees * height / 180, borderType=cv2.BORDER_REFLECT)


def gl_direction(face, s, t):
    o = np.ones_like(s)
    return [(o, -t, -s), (-o, -t, s), (s, o, t), (s, -o, -t), (s, -t, o), (-s, -t, -o)][face]


def cube_face(image, face, size):
    line = (np.arange(size) + .5) * 2 / size - 1
    s, t = np.meshgrid(line, line)
    x, y, z = gl_direction(face, s, t)
    lon, lat = np.degrees(np.arctan2(y, x)), np.degrees(np.arcsin(z / np.sqrt(1 + s * s + t * t)))
    ppd = image.shape[1] / 360
    wrapped = np.concatenate([image[:, -PAD:], image, image[:, :PAD]], 1)
    return cv2.remap(wrapped, ((lon + 180) * ppd - .5 + PAD).astype(np.float32), ((90 - lat) * ppd - .5).astype(np.float32),
                     cv2.INTER_CUBIC, borderMode=cv2.BORDER_REPLICATE)


rgb = cv2.cvtColor(cv2.imread(sys.argv[1]), cv2.COLOR_BGR2RGB).astype(np.float32) / 255
height, width = rgb.shape[:2]
grey = rgb @ np.array([.3, .6, .1], np.float32)
small = cv2.resize(np.dstack([rgb, grey]), (width // 4, height // 4), interpolation=cv2.INTER_AREA)
soft = smooth(small, SMOOTH_DEGREES)
lat = np.abs(90 - (np.arange(height) + .5) * 180 / height)
shaded = np.clip((lat - LIT_FROM) / (LIT_TO - LIT_FROM), 0, 1)[:, None]
shaded = shaded * shaded * (3 - 2 * shaded)
level = grey * (1 - shaded) + cv2.resize(soft[..., 3], (width, height), interpolation=cv2.INTER_CUBIC) * shaded
albedo = HIGHLAND * (np.clip(level, .02, 1) / HIGHLAND_LEVEL) ** CONTRAST
tint = smooth(small, .35)
q = shaded[::4]
tint = tint * (1 - q[..., None]) + soft * q[..., None]
tint = tint[..., :3] / tint[..., 3:]
bright = (soft[..., 3] > .6) & (shaded[::4] < .5)
tint = (tint / tint[bright].mean(0)) ** TINT_STRENGTH * np.array(HIGHLAND_TINT, np.float32)
print('maria', np.percentile(albedo, 3), 'highlands', np.percentile(albedo, 80), 'brightest', albedo.max())
stored = np.sqrt(albedo / ALBEDO_WHITE)[..., None]
for f in range(6):
    face = cube_face(stored, f, ALBEDO_FACE)
    Image.fromarray(np.clip(face * 255 + .5, 0, 255).astype(np.uint8)).save(f'{sys.argv[2]}/albedo{f}.avif', quality=82, speed=4, subsampling='4:0:0', range='full')
    face = cube_face(tint, f, TINT_FACE)
    Image.fromarray(np.clip(face * 127.5 + .5, 0, 255).astype(np.uint8)).save(f'{sys.argv[2]}/tint{f}.webp', lossless=True)
if len(sys.argv) > 3:
    view = np.clip((albedo[::4, ::4, None] * 4) * tint, 0, 1) ** (1 / 2.2)
    Image.fromarray((view * 255).astype(np.uint8)).save(sys.argv[3], quality=88)
