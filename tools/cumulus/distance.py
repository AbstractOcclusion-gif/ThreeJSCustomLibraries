import numpy as np
from scipy.ndimage import distance_transform_edt

a = np.fromfile("map.bin", "f").reshape(72, 224, 224)
b = np.fromfile("light.bin", "uint8").reshape((*a.shape, 4))
r = 18
outside = distance_transform_edt(
    np.pad(a < -36, ((0, 0), (r, r), (r, r)), mode="wrap"), sampling=(32, 40, 40)
)[:, r:-r, r:-r]
v = np.maximum(a, -outside - 45)
b[:, :, :, 0] = np.clip(np.round((v + 640) / 870 * 255), 0, 255)
b.tofile("refined.bin")
