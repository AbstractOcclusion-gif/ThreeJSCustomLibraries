"""Rebuild two personal offline prototypes from the unmodified Snow Tracks export."""

import argparse
import base64
import hashlib
from pathlib import Path
import re

ROOT = Path(__file__).resolve().parent
BASE = '5d9d313a445400ed27afa7fc1816a5090800e0725b72c1a237fbcb3d502bfa7e'
EXPECTED = {
    'Germain-Snow-Meadow.html': '8ebb051378e5d5c44f1f5c5cee6464bd1a1fb43c379c8409a493b6d416cb1622',
    'Germain-Blue-Hour.html': '45f21ae2c4fd1285eb439f4085d493386e71cfc41196c71c86e4f1e5e51d922c',
}


def snippet(name):
    return (ROOT / name).read_text(encoding="utf-8")


def asset(name):
    raw = (ROOT / 'art' / name).read_bytes()
    return 'data:image/png;base64,' + base64.b64encode(raw).decode('ascii')


class Export:
    """Apply edits only at the expected anchors of the pinned export."""

    def __init__(self, source):
        self.html = source

    def sub(self, original, replacement):
        if self.html.count(original) != 1:
            raise ValueError(f'Expected one match for {original!r}')
        self.html = self.html.replace(original, replacement)

    def between(self, left, right, replacement):
        start = self.html.index(left)
        end = self.html.index(right, start)
        self.html = self.html[:start] + replacement + self.html[end:]


def meadow(source):
    page = Export(source)
    sub, between = page.sub, page.between
    between('"trees":"data:model','"soil":"data:','')
    sub('[f,m,E,g]=await Promise.all([assets.sky','[f,m,E]=await Promise.all([assets.sky')
    sub('.concat(new Z_().loadAsync(assets.trees))','')
    sub('let nA=0;nA<1700;nA++','let nA=0;nA<1060;nA++')
    between('if(nA<430){if(CA<0','(CA>0||Math.abs(CA)<9)','')
    between('const eA=g.scene;eA.updateMatrixWorld','const gA=new Dr({map:E','')
    sub('EZ-Tree by Dan Greenheck, kit spruce.','3kit Meadow grass.')
    sub('Snow Tracks · Germain','Snow Meadow · Germain')
    sub('b<715;b++','b<1160;b++')
    sub('w=.48+_()*1.8,B=.86+_()*4.1,M=(4.72+Math.pow(_(),1.85)*8.8)','w=.68+_()*2.36,B=1.36+_()*4.8,M=(5.24+Math.pow(_(),1.56)*12.6)')
    sub('R=.61+_()*.8;for(let Z=0,L=44+~~(_()*66)','R=.80+_()*.84;for(let Z=0,L=78+~~(_()*90)')
    sub('a(G,O).dist<4.48','a(G,O).dist<4.74')
    sub('y:W-.035,z:O','y:W-.049,z:O')
    sub('const g=MWA({scene:h','f.grassGeometries[0].setDrawRange(0,90);const g=MWA({scene:h')
    sub('density:[.48,.65,.82,1][T],lodDistance:[0,1.5,3.8,5][T],farDensity:.7','density:[.47,.62,.77,.94][T],lodDistance:[0,1.5,3.4,4.6][T],farDensity:.84')
    sub('germain.col.808.powder.v1.",lXA=.1','germain.col.808.meadow.v2.",lXA=.09')
    sub('function uXA(i){','function uXA(i,tread=false){')
    sub('r+c<=t.length&&l>=xf&&l<=Qc+25','r+c<=t.length&&(tread||l>=xf&&l<=Qc+25)')
    between('H.mm=uXA(cA),H.tracked=', 'j.add(H.id)', '''const [heights,detail]=cA.split("."),mm=uXA(heights),tread=uXA(detail,true);H.mm=mm;H.tread=tread;H.tracked=true;''')
    sub('H.mm??=new Uint8Array(jr*jr)','H.tread??=new Uint8Array(jr*jr);H.mm??=new Uint8Array(jr*jr)')
    sub('Ju+cA.id,jXA(cA.mm)','Ju+cA.id,jXA(cA.mm)+"."+jXA(cA.tread)')
    sub('H.fine.fill(0),H.layout++,H.mm.fill(Qc)','H.tread.fill(0),H.mm.fill(Qc)')
    sub('fine:new Uint8Array(256),layout:0','ink:0')
    between('function U(H,cA,gA){let yA=(gA>>3)','const AA=new Map;function pA(H)',snippet('footprint.js'))
    sub('const cA=H.settings.wheelWidth*.5;for(let gA of H.wheels){','const half=H.settings.wheelWidth*.5;for(let gA of H.wheels){const cA=half*(gA.name.startsWith("rear")?1.46:1.26);')
    sub('at.z+pt*LA/jA,cA,CA)','at.z+pt*LA/jA,cA,CA,N/nA,pt/nA)')
    between('function hXA(i,t,r,o,s){','const fXA=[{name:"clear"',snippet('surface.js'))
    sub('hXA(t,m,h.hills.grain,y.pave,h.road)','hXA(t,m,h.hills.grain,y.pave,h)')
    sub('k.update(E,r,o.level),m.save()','k.update(E,r,o.level,xA),m.save()')
    sub("vec3 c=texture2D(photo,uv).rgb;", """vec2 dxP=dFdx(uv),dyP=dFdy(uv);
 dxP.x-=round(dxP.x);dyP.x-=round(dyP.x);
 vec3 c=textureGrad(photo,uv,dxP,dyP).rgb;""")
    return page.html


def blue_hour(source):
    page = Export(source)
    sub, between = page.sub, page.between
    between('"sky":"data:','"soil":"data:','"sky":"'+asset('sky.png')+'","shop":"'+asset('shop.png')+'",')
    for k in ['grass','leaves','soil','rock']:
        page.html = re.sub('"'+k+'":"data:[^"]*"', '"'+k+'":null',page.html,count=1)
    sub('germain.col.808.meadow.v2.','germain.cimes.lot.v1.')
    between('_=r.outer+.16,h=R_(t,','u=h.positions,f=h.indices','_=0,h={positions:[-52,6,-40,52,6,-40,-52,6,40,52,6,40],indices:[0,1,2,1,3,2]},')
    between('async function BKA(i,t,r){','function kKA(i)',snippet('lot.js'))
    between('const _=XXA(r),h={stoneAlbedo:', '_.dispose(),l.dispose(),j.dispose()','''const h={stoneAlbedo:{value:l},stoneSlope:{value:j},water:{value:0},lowLight:{value:0},braking:{value:0},carFrame:{value:new se}}
return{u:h,update(car,camera,wet,snow,night,brake){car.group.updateWorldMatrix(true,false);h.carFrame.value.copy(car.group.matrixWorld).invert();h.water.value=wet;h.lowLight.value=Math.max(.56,night);h.braking.value=brake},dispose(){''')
    sub('_.dispose(),l.dispose(),j.dispose()','l.dispose(),j.dispose()')
    between('function hXA(scene,pack,grain,pave,pass){','const fXA=[{name:"clear"',snippet('lotground.js'))
    sub('return yA(W),N(),{sky:h,system:c','return b.select(17.90),yA(W),N(),{sky:h,system:c')
    sub('vA=.35,xA=0','vA=.085,xA=0')
    sub('distance:7.15,pitch:.265,fov:51','distance:6.85,pitch:.218,fov:52')
    sub('GKA={topSpeed:16,lookAhead:6,lookAheadTime:.33,fullLock:.38,cornerGrip:4.2,braking:3.6,throttleBand:6,brakeBand:4,lane:-.72}', 'GKA={topSpeed:10.8,lookAhead:4.3,lookAheadTime:.27,fullLock:.45,cornerGrip:3.25,braking:3.1,throttleBand:4.8,brakeBand:4,lane:0}')
    sub('function at(){G=!G,yA("mode"','function at(){if(!G&&Math.abs(gt.lateral||0)>2.7)N();G=!G,yA("mode"')
    sub('xA=f.locate(E.position.x,E.position.y,E.position.z,xA,gt).distance','xA=f.locate(E.position.x,E.position.y,E.position.z,G?xA:undefined,gt).distance')
    between('xt.copy(NA.left)','C.readDrivetrain(cA)','st.position.set(E.position.x,m.enabled?6.095:6.016,E.position.z),st.rotation.y=E.heading,st.visible=!K,')
    sub('h.hills.group.visible?"":" · no grass"','h.hills.group.visible?"":" · dry"')
    sub('i.update(o,jA,a),i.hills.update','i.update(o,jA,a,Rt,j.hour),i.hills.update')
    sub('vec2 uv=vec2(fract(atan(d.z,d.x)*.15915494+.7212),.5+latitude*.31830989);','vec2 uv=vec2(fract(atan(d.z,d.x)*.15915494+.31),.458+latitude*.405);')
    between('float l=dot(c,vec3(.31,.59,.10));','if(skyCloud>0.){','''float h=smoothstep(.04,.44,d.y),high=h;
   vec3 blue=vec3(.10,.24,.50);
   float lum=dot(c,vec3(.28,.61,.11));
   vec3 base=mix(c*1.10,(c*.8+vec3(.25,.36,.49)*smoothstep(.0,.44,d.y)+vec3(lum)*.7),light);
   float evening=1.-smoothstep(.04,.92,light);
   base=mix(base,vec3(lum)*vec3(.81,.89,1.15),cloud*.19);
   base*=.98+.23*light;
   base+=flash*.24;
 ''')
    sub('fogMix+(.13+.22*cloud)*(1.-h)','fogMix+.026*(1.-h)')
    sub('snow:1,rain:0,wind:5,visibility:900','snow:.70,rain:0,wind:3,visibility:900')
    sub('count:4800,radius:12','count:3300,radius:12')
    sub('t.environmentIntensity=.17+1.24*ft+.15*Rt+vA','t.environmentIntensity=1.38+1.15*ft+vA')
    sub('Le Col · Snow Meadow','Marché des Cimes · Blue hour')
    page.html = page.html.replace('Le Col','Marché des Cimes').replace('Meadow grass','Wet reflections').replace('Road surface','Car park surface').replace('return to the road','recover on the figure eight').replace('the current road and tracks','the current surface and tracks').replace('ploughs the road','ploughs the car park').replace('return the car to the road at rest','reset the car on the loop').replace('Original road and lighting.','Original mountain supermarket, parking layout, light pools and vehicles.').replace('The mountain panorama is generated','The store interiors and mountain panorama are generated').replace('Grass Ground, Forest Leaves 02 and Snow 02','Snow 02').replace('3kit Meadow grass. Poly Haven terrain maps, Dry Ground Rocks and Rock Wall 02, CC0.','').replace('15:42','17:54')
    sub('Private drive · "+Math.round(f.length)+" m · Ferrari 458 · Snow tracks','Free drive · Ferrari 458 · Auto follows a "+Math.round(f.length)+" m figure eight')
    sub('Tap Auto to let Germain drive.', 'Tap Auto for a figure eight. When far from the loop, Auto recentres the car first. The blue bays are yours to park in.')
    sub('<div class="grid" id="air">','<div class="grid" id="presets"><button id="blue">Blue hour</button><button id="parkBay">Parking</button><button id="startLot">Start</button></div><div class="grid" id="air">')
    sub('function N(){let YA=f.frame(xA);','''function N(spawn){let YA=spawn?.position?spawn:f.frame(xA);''')
    sub('i.info.autoReset=!1;const pt=', '''function jump(px,pz,yaw){
 if(G)at();const spot={position:{x:px,y:6,z:pz},tangent:{x:Math.sin(yaw),z:Math.cos(yaw)}}
 N(spot);xA=f.locate(px,6,pz,undefined,gt).distance;vA=0;S(false)
}
$e("startLot").onclick=()=>jump(-1,0,.085)
$e("parkBay").onclick=()=>jump(-16,7,0)
$e("blue").onclick=()=>{$e("cycle").checked=false;y.system.weather.setAuto(false);y.choose("snowy");y.clock.select(17.90);oA(true);S(false)}
i.info.autoReset=!1;const pt=''')
    sub('Laying fresh snow…','Opening the market…')
    sub('</style></head>',snippet('lot.css')+'</style></head>')
    sub('vA=.085,xA=0','vA=-.242,xA=0')
    sub('pitch:.218,fov:52','pitch:.144,fov:54')
    sub('vec2 uv=vec2(fract(atan(d.z,d.x)*.15915494+.31),.458+latitude*.405);','vec2 uv=vec2(fract(atan(d.z,d.x)*.15915494+.31),.44+latitude*.542);')
    sub('vec3 base=mix(c*1.10,(c*.8+vec3(.25,.36,.49)*smoothstep(.0,.44,d.y)+vec3(lum)*.7),light);','vec3 base=mix(c*.76,(c*.8+vec3(.25,.36,.49)*smoothstep(.0,.44,d.y)+vec3(lum)*.75),smoothstep(.42,.93,light))*(.2+.8*smoothstep(.02,.4,light));')
    sub('t.environmentIntensity=1.38+1.15*ft+vA','t.environmentIntensity=.89+.62*ft+vA')
    sub('s.color.set(14881292),s.roughness=.235,s.metalness=.56','s.color.set(0xdd1807),s.roughness=.28,s.metalness=.32')
    sub('const B=t.getObjectByName("brakes").material;function M(){B.emissiveIntensity>2&&(B.emissiveIntensity=1.65)}','''const B=t.getObjectByName("brakes").material;B.emissive.set(0xff0801);B.roughness=.48;B.metalness=.06
 for(const n of ["lights","leds"]){
   const el=t.getObjectByName(n)
   if(el)el.material=new Bs({color:new $t().setRGB(2.4,2.68,3.2)})
 }
 function M(){B.emissiveIntensity=B.emissiveIntensity>2?3.5:1.04}''')
    sub('function jump(px,pz,yaw){',snippet('parking.js')+'function jump(px,pz,yaw){practice(false);')
    sub('$e("parkBay").onclick=()=>jump(-16,7,0)','$e("parkBay").onclick=()=>{jump(-15,3.3,0);practice(true)}')
    sub('T.advance(YA,Qt),!pA','T.advance(YA,Qt),guideCar(YA,ee),!pA')
    sub('<div hidden id="sheet">','<div id="guide" hidden><span id="guidance"></span><button id="exitBay" aria-label="End parking practice">×</button></div><div hidden id="sheet">')
    sub('The blue bays are yours to park in.','Tap the weather button and choose Parking to line up with the blue bays. Stop inside one for a second. Start returns you to the loop.')
    sub('g.lamps(),f.frame(xA,NA)','if(targetBay&&!K){r.position.y+=1.72;r.lookAt($.x,$.y-.18,$.z)}g.lamps(),f.frame(xA,NA)')
    sub('if(!G&&Math.abs(gt.lateral||0)>2.7)N();G=!G','if(!G&&(Math.abs(gt.lateral||0)>2.7||Math.cos(E.heading-f.headingAt(xA))<.2))N();G=!G')
    return page.html


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("baseline", type=Path, help="Local Germain-Snow-Tracks.html")
    parser.add_argument("--out", type=Path, default=ROOT / "out")
    parser.add_argument("--verify", action="store_true", help="Require the two tested exports byte for byte")
    args = parser.parse_args()
    data = args.baseline.read_bytes()
    if hashlib.sha256(data).hexdigest() != BASE:
        parser.error("Unexpected input. Use the original Snow Tracks export, unchanged.")
    source = data.decode("utf-8")
    outputs = {}
    for filename, apply in zip(EXPECTED, (meadow, blue_hour)):
        source = apply(source)
        raw = source.encode("utf-8")
        digest = hashlib.sha256(raw).hexdigest()
        print(digest, filename)
        if args.verify and digest != EXPECTED[filename]:
            parser.error(f"Build differs from tested export: {filename}")
        outputs[filename] = raw
    args.out.mkdir(parents=True, exist_ok=True)
    for filename, raw in outputs.items():
        (args.out / filename).write_bytes(raw)


if __name__ == "__main__":
    main()
