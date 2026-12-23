"""Packs two ground sets of assets/terrain for the lunar soil: normal x and y, and brightness against its own average.

Usage: ground.py <output folder>
"""
import sys
import numpy as np
from PIL import Image

SETS = {'soil': 'gravelly_sand', 'rubble': 'rocky_terrain_02'}
AVERAGE = .5   # stored level of average brightness
for name, folder in SETS.items():
    image = lambda role: np.asarray(Image.open(f'assets/terrain/{folder}/{role}.jpg').convert('RGB')).astype(np.float32) / 255
    normal, grey = image('normal'), image('color') @ np.array([.3, .6, .1], np.float32)
    packed = np.dstack([normal[..., 0], normal[..., 1], np.clip(grey / grey.mean() * AVERAGE, 0, 1)])
    Image.fromarray((packed * 255 + .5).astype(np.uint8)).save(f'{sys.argv[1]}/{name}.avif', quality=72, speed=4, subsampling='4:4:4', range='full')
