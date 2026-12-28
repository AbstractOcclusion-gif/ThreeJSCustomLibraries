"""Estimate local row direction, pitch and offset from the baked BD ORTHO
insets. Only search mapped vineyards. Requires Pillow and NumPy.
"""
from pathlib import Path
import gzip
import json
import numpy as np
from PIL import Image

ASSETS=Path(__file__).resolve().parents[1]/'bench/demo-flyby/assets'
TILE=12
HALF=48
FFT=256
SIDE=1024
MIN_PEAK=45  # peak power relative to mean power in plausible row band
atlas=Image.open(ASSETS/'insets.webp').convert('L')
pack=json.loads((ASSETS/'insets.json').read_text())
scale=pack['span']/SIDE
mask=np.frombuffer(gzip.decompress((ASSETS/'cover.gz').read_bytes()),'u1',4000**2).reshape(4000,4000)
window=np.outer(np.hanning(HALF*2),np.hanning(HALF*2))
v,u=np.meshgrid(np.fft.fftfreq(FFT),np.fft.fftfreq(FFT),indexing='ij')
freq=np.hypot(u,v)
band=(freq>scale/3.3)&(freq<scale/1.45)&(v>=0)

def fit(ortho,x,z,west,north):
    i,j=round((x-west)/scale),round((z-north)/scale)
    if min(i,j,SIDE-i,SIDE-j)<HALF:
        return None
    patch=ortho[j-HALF:j+HALF,i-HALF:i+HALF]
    # The darkest stripe in a vineyard is generally the canopy or its shadow.
    spectrum=np.fft.fft2(window*(patch-patch.mean()),s=(FFT,FFT))
    power=np.abs(spectrum)**2
    b,a=np.unravel_index((band*power).argmax(),power.shape)
    if power[b,a]<MIN_PEAK*power[band].mean():
        return None
    kx,kz=u[b,a]/scale,v[b,a]/scale
    x0,z0=west+(i-HALF+.5)*scale,north+(j-HALF+.5)*scale
    phase=(np.angle(spectrum[b,a])/(2*np.pi)-kx*x0-kz*z0-.5)%1
    return [int(u[b,a]*FFT),int(v[b,a]*FFT),round(phase*256)]

rows=[]
extra=[]
for n,(cx,cz) in enumerate(pack['centres']):
    ortho=np.asarray(atlas.crop((SIDE*(n%2),SIDE*(n//2),SIDE*(n%2+1),SIDE*(n//2+1))),float)
    r=pack['span']//2
    for i in range((cx-r+16)//TILE,(cx+r-16)//TILE):
        for j in range((cz-r+16)//TILE,(cz+r-16)//TILE):
            col,row=(i*TILE+4000)//2,(j*TILE+3000)//2
            if (mask[row:row+6,col:col+6]>=32).sum()<10:
                continue
            result=fit(ortho,(i+.5)*TILE,(j+.5)*TILE,cx-r,cz-r)
            if result:
                (rows if n<4 else extra).append([i,j,*result])
print('Confident row tiles',len(rows),len(extra))
(ASSETS/'rows.json').write_text(json.dumps(dict(period=FFT*scale,rows=rows,extra=extra),separators=(',',':'))+'\n')
