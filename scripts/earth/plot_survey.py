"""Generate the French coverage figure from the actual route and TerraSketch DEM."""
import subprocess
import json
import numpy as np
from matplotlib import pyplot as plt
from matplotlib.patches import Rectangle, Circle
from matplotlib.colors import LinearSegmentedColormap
from bake_survey import ROOT, FLY, unpack

sample = """
import {vermeille} from './bench/demo-earth/flight/vermeille.js';
import {localPoint} from './bench/demo-earth/flight/track.js';
import {nav} from './bench/demo-earth/navigation.js';
let s=nav()
console.log(JSON.stringify(Array.from({length:681},(_,i)=>{
 vermeille(s,i/10)
 const {x,z}=localPoint(s)
 return [x/1000,-z/1000]
})))
"""
route=np.array(json.loads(subprocess.check_output(['node','--input-type=module','-e',sample],cwd=ROOT)))
h=np.cumsum(np.frombuffer(unpack(FLY/'collioure.gz'),'<u2',1024**2).reshape(1024,1024),axis=1,dtype='<u2')/32-64
fig,(a,b)=plt.subplots(1,2,figsize=(12,6.6),facecolor='#f6f7f5')
fig.subplots_adjust(left=.055,right=.97,top=.81,bottom=.18,wspace=.16)
fig.text(.055,.923,'Côte Vermeille    /    Survey limits',weight='bold',size=20,color='#152e3e')
fig.text(.055,.87,'Kilometres east and north of Lambert-93  (707000, 6159000)     •     Height grid and shore mask share each square.',color='#364e5f',size=11)
cmap=LinearSegmentedColormap.from_list('relief',['#e8e1c0','#a4bc87','#477562','#1a4742'])
cmap.set_bad('#bcdbe6')
for ax in [a,b]:
 ax.imshow(np.ma.masked_less_equal(h,0),extent=(-16,16,-16,16),vmin=0,vmax=940,cmap=cmap)
 ax.set_facecolor('#e6ebed')
 ax.set_aspect('equal')
 ax.tick_params(labelsize=8,colors='#405467',length=0,pad=5)
 for s in ax.spines.values():s.set_visible(False)
 def rect(x,y,w,color,label,style='-'):
  ax.add_patch(Rectangle((x,y),w,w,ec=color,fc='none',lw=1.6,ls=style,label=label))
 rect(-16,-16,32,'#214963','32 km region')
 rect(-4,-5,8,'#814727','8 km bay + E05 vectors')
 rect(1,-10,8,'#026ca4','8 km pack')
 rect(2.12,-8.88,5.76,'#026ca4','Full southern clearance','--')
 for r,style in [(6.4,'-'),(10,'--')]:
  ax.add_patch(Circle((0,0),r,ec='#563f78',fc='none',ls=style,lw=1.4,label=f'E12 radius {r:g} km'))
 ax.plot(*route.T,color='#feffff',lw=4)
 ax.plot(*route.T,color='#b82243',lw=2,label='68 s flight')
for x,y,t,align in [(0,-.55,'Collioure','right'),(1.97,-1.42,'Port-Vendres','right'),(3.54,-5.42,'Banyuls','right'),(6.18,-8.08,'Cerbère','right')]:
 b.scatter(x,y,s=23,facecolor='#172d3a',edgecolor='white',zorder=6)
 b.text(x-.22,y,t,ha=align,va='center',color='#142f38',fontsize=9,bbox=dict(boxstyle='round,pad=.2',fc='#fffffff0',ec='none'))
a.set(xlim=(-16.5,16.5),ylim=(-16.5,16.5))
b.set(xlim=(-2.8,10.5),ylim=(-10.8,2.5))
a.legend(loc='lower left',fontsize=8,ncol=2,framealpha=.95)
fig.text(.055,.083,'The variable outer apron is modified. IGN and TerraSketch via Flyby 17, 21 Dec 2026. Offshore depth is simulated.',size=10,color='#364e5f')
fig.text(.055,.045,'The inner blue dashed square adds low flight only while the matching DEM is resident. The purple band marks the E12 transition.',size=9,color='#364e5f')
fig.savefig(ROOT/'docs/E13-Coverage.png',dpi=140)
