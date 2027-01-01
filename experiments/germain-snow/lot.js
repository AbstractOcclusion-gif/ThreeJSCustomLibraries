async function BKA(scene,renderer,host){
 const T=oVA,rand=z8(732),pi=Math.PI,base=6
 const route=rXA([[-1,0],[0,9],[5,18],[14,20],[23,16],[26,7],[20,0],[10,-1],[-1,0],[-12,1],[-23,-1],[-29,-8],[-26,-17],[-16,-21],[-7,-18],[-2,-10]].map(([x,z])=>[x,base,z]),{spacing:1,bankSpeed:0})
 const pack=dXA(host,route,{})
 const bodies=[],obstacles=[]
 function solid(x,z,w,d,h,yaw=0){
  const b=host.addBox({halfExtents:[w*.5,h*.5,d*.5],position:[x,base+h*.5,z],quaternion:[0,Math.sin(yaw/2),0,Math.cos(yaw/2)]})
  bodies.push(b);obstacles.push({x,z,w,d,h});return b
 }
 let floor=null
 function surfaceMode(value){
   if(value===pack.enabled)return
   pack.enabled=value
   if(value){if(floor)host.remove(floor);floor=null}
   else floor=host.addBox({halfExtents:[52,.5,40],position:[0,base-.5,0]})
 }
 const [sky,shop,grain]=await Promise.all([assets.sky,assets.shop,assets.snow].map(v=>new Sl().loadAsync(v)))
 for(const t of [sky,shop,grain])t.colorSpace=uo
 grain.wrapS=grain.wrapT=zs;grain.anisotropy=2;shop.anisotropy=4;sky.wrapS=zs
 function canvas(w,h,paint,colour=true){
  const can=document.createElement('canvas');can.width=w;can.height=h;const c=can.getContext('2d')
  paint(c,w,h);const t=new yu(can);if(colour)t.colorSpace=uo;return t
 }
 const env=canvas(1024,512,(c,w,h)=>{
   c.drawImage(sky.image,0,0,w,h)
   c.globalAlpha=.91
   c.fillStyle='#182234';c.fillRect(630,210,270,66)
   for(let j=0;j<3;j++)c.drawImage(shop.image,0,342*j,1536,336,636+j*84,235,84,29)
   c.fillStyle='#ffdfab';c.fillRect(635,230,257,4)
   for(const x of [26,196,326,445,536,921]){
     c.fillStyle='#fff3c9';c.fillRect(x,204,11,5);c.fillRect(x,316,8,2)
   }
 })
 env.mapping=Al;scene.environment=env
 scene.fog=new j_(0x516995,.005)
 const sun=new ku(0xffeddb,1.3),amb=new v7(0xa6c8ff,0xaabbd3,.8),sunVector=new V(0,1,0)
 scene.add(sun,sun.target,amb);renderer.shadowMap.enabled=false
 const ground={userData:{powder:{value:1}},material:{color:new $t()}}
 const group=new Di();group.position.y=base;scene.add(group)
 const lamps=[],parked=[],glows=[],trash=[]
 const warm=0xffd69a,ice=0xb3d1ff,steel=0x5c6880,coal=0x1b2535
 const col=new $t(),p=[],rgb=[],lit=[],radiance=[]
 function quad(a,b,c,d,colour,power=1,glow=false){
  const pos=glow?lit:p,cs=glow?radiance:rgb
  col.set(colour).multiplyScalar(power)
  for(const v of [a,b,c,a,c,d]){pos.push(...v);cs.push(col.r,col.g,col.b)}
 }
 function box(x,y,z,w,h,d,c,light=0){
   const a=x-w/2,b=x+w/2,l=y-h/2,u=y+h/2,m=z-d/2,n=z+d/2
   const A=[a,l,m],B=[b,l,m],C=[b,u,m],D=[a,u,m],E=[a,l,n],F=[b,l,n],G=[b,u,n],H=[a,u,n]
   const face=(a,b,c1,d,gain)=>quad(a,b,c1,d,c,light||gain,!!light)
   face(A,D,C,B,1);face(E,F,G,H,.76);face(A,E,H,D,.7);face(B,C,G,F,.87);face(D,H,G,C,1.25);face(A,B,F,E,.42)
 }
 function post(x,z,r,h,c,y=0,N=8){
  let a=[x+r,y,z],b=[x+r,y+h,z]
  for(let i=1;i<=N;i++){
   let ang=i*2*pi/N,u=x+r*Math.cos(ang),v=z+r*Math.sin(ang)
   quad(a,b,[u,y+h,v],[u,y,v],c);a=[u,y,v];b=[u,y+h,v]
  }
 }
 function batch(pos,cs,mat,name){
  const g=new ni();g.setAttribute('position',new oo(new Float32Array(pos),3));g.setAttribute('color',new oo(new Float32Array(cs),3));g.computeVertexNormals()
  const mesh=new lr(g,mat);mesh.name=name;group.add(mesh);return mesh
 }
 function panel(tex,x,y,z,w,h,yaw=pi,from=0,to=1,bright=1){
  const g=new Xs(w,h),a=g.attributes.uv
  for(let k=0;k<a.count;k++)a.setY(k,from+(to-from)*a.getY(k))
  const b=new lr(g,new Bs({map:tex,color:new $t().setScalar(bright),transparent:false,alphaTest:.03,side:ti}))
  b.rotation.y=yaw;b.position.set(x,y,z);group.add(b);return b
 }
 // Illuminated storefront with recessed bays, a projecting cedar fascia and a covered walkway.
 box(0,4.1,43,70,8.2,17,0x354153)
 box(0,2.4,34.38,70,4.8,.22,0x242b37)
 box(0,6.45,34.08,70,3.8,.76,0x714634)
 for(let i=-174;i<=174;i++)box(i*.2,6.51,33.66,.155,3.49,.145,i%5===0?0xab7750:i%3===0?0x94613e:0x986a49)
 box(0,8.36,34,70.6,.24,1.65,coal);box(0,8.57,42,70.75,.22,17.5,ice)
 box(0,4.59,32.62,69.9,.38,4,0x273342);box(0,4.82,32.62,70,.15,4.06,ice)
 box(0,4.47,30.585,69.85,.055,.05,warm,3)
 box(0,.15,32.45,70,.29,4.35,0x818592)
 box(0,.29,30.32,70,.07,.15,0xccc6a4)
 for(let i=-2;i<=2;i++){
   const x=i*13.8,k=i===0?1:i===-1||i===2?2:0
   panel(shop,x,2.26,34.17,13.54,3.91,pi,(2-k)/3+.001,(3-k)/3-.001,1.78)
   box(x,4.28,34.03,13.6,.19,.32,0x20232b)
   for(let j=-1;j<=1;j++){
     const u=x+j*4.32
     box(u,4.365,31.72,3.45,.055,.21,warm,3.15);glows.push([u,4.18,31.65,3.8,1.15,0xffbb60,.16])
   }
   for(let j=0;j<=5;j++){
     const u=x-6.9+j*2.76
     if(i!==0)box(u,2.29,34.05,.065,4.08,.14,0x232334)
   }
 }
 for(let x=-34.5;x<35;x+=6.9){
   if(Math.abs(x)<.1)continue
   box(x,2.31,31.04,.22,4.56,.31,0x344055);box(x,.62,31.04,.32,.82,.39,0x767882)
   box(x,4.07,33.70,.36,.25,1.24,0x3e4a56)
 }
 for(let x=-33;x<=33;x+=3){
   if(Math.abs(x)<3)continue
   post(x,29.8,.095,1.01,0xd99028);post(x,29.8,.104,.11,0xfaf5df,.72);post(x,29.8,.10,.07,0x332f36,.99)
   solid(x,29.8,.24,.24,1.05)
 }
 const marque=canvas(2048,256,c=>{
   c.shadowColor='#ff912b';c.shadowBlur=14
   c.fillStyle='#ff7035';c.beginPath();c.roundRect(25,21,220,214,44);c.fill()
   c.fillStyle='#fffce7';c.shadowBlur=3;c.beginPath();c.moveTo(46,189);c.lineTo(115,68);c.lineTo(151,123);c.lineTo(175,88);c.lineTo(228,189);c.lineTo(195,189);c.lineTo(173,146);c.lineTo(146,183);c.lineTo(113,128);c.lineTo(81,189);c.fill()
   c.font='900 158px Arial,sans-serif';c.textBaseline='middle';c.shadowBlur=12;c.fillText('MARCHÉ DES CIMES',302,139,1710)
 })
 panel(marque,0,6.55,33.12,22,2.75,pi,0,1,2.4)
 for(let x of [-24,24]){
   const label=canvas(1024,128,c=>{c.font='bold 72px Arial';c.fillStyle='#ffeaca';c.textAlign='center';c.fillText(x>0?'BOULANGERIE':'PRODUITS FRAIS',512,91,968)})
   panel(label,x,6.4,33.10,10,1.25,pi,0,1,1.3)
 }
 // Trolley shelter and nested wire carts.
 for(const x of [-26,26]){
   for(const dx of [-3.1,3.1])for(const dz of [-1.4,1.4])post(x+dx,26+dz,.065,2.55,steel)
   box(x,2.53,26,6.7,.19,3.1,coal);box(x,2.68,26,6.74,.19,3.15,ice)
   box(x,2.4,24.51,6.6,.068,.071,warm,2)
   for(let i=-2;i<=2;i++)for(let j=0;j<4;j++){
    const u=x+i*1.04,v=25.3+j*.48
    box(u,.48,v,.59,.056,.76,steel);box(u,1.05,v-.36,.68,.069,.061,0xce381c)
    for(let d of [-.27,.27])box(u+d,.68,v-.34,.038,.72,.035,0xbec5ce)
    for(let n=0;n<4;n++)box(u,.54+n*.102,v-.33,.55,.019,.018,0xa5adbd)
   }
   solid(x,26,6.5,3.05,2.5)
 }
 for(const x of [-10.5,10.5,-38,38]){
   for(const z of Math.abs(x)<20?[-10.6,10.6]:[-26,0,22]){
     const dir=x<0?1:-1
     post(x,z,.115,7.36,0x465269);post(x,z,.27,.68,0x969088)
     post(x,z,.198,.25,0xffb636,.77)
     box(x+dir*.86,7.35,z,1.94,.13,.16,0x525a6c)
     box(x+dir*1.48,7.3,z,.94,.18,.61,0x304155)
     box(x+dir*1.48,7.20,z,.86,.06,.52,0xfff0d1,6)
     lamps.push([x+dir*1.48,z]);glows.push([x+dir*1.48,7.13,z,4.1,3.1,0xffd89d,.72])
     glows.push([x+dir*1.48,7.13,z,7,.38,0xffe6c6,.35])
     solid(x,z,.44,.44,7.4)
   }
 }
 // The collision boundary sits just inside a series of irregular ploughed berms.
 for(const sign of [-1,1])solid(sign*47.7,0,1.2,74,2)
 solid(0,-35.6,96,1.4,2);solid(0,30.97,71,1.45,3.9)
 for(const x of [-41,41])solid(x,33,13,1.7,2)
 function drift(x,z,dx,dz,length){
  let prev
  for(let k=0;k<=length*2;k++){
   let row=[],u=k*.5,h=.95+.31*Math.sin(u*1.9)+.24*Math.cos(u*.65)+rand()*.31
   for(const [w,rise] of [[-2,-.18],[-1.28,.19],[-.65,.78],[.12,1],[.89,.83],[2.5,-.1]]){
    const t=w+rand()*.3
    row.push([x+u*dx+t*dz,h*rise+rand()*.13,z+u*dz-t*dx])
   }
   if(prev)for(let j=0;j<5;j++)quad(prev[j],row[j],row[j+1],prev[j+1],j===0?0x9caabe:j===1?0xb5c6e1:0xd9e6f5)
   prev=row
  }
 }
 drift(-49,-37,1,0,98);drift(-48,-37,0,1,74);drift(48,-37,0,1,74);drift(-48,34,1,0,12);drift(36,34,1,0,12)
 // Low village silhouettes with pitched snow roofs, chimney stacks and warm room lights.
 for(let i=-6;i<=6;i++){
   const x=i*11+rand()*2,z=-52-rand()*12,y=3+rand()*4
   box(x,y/2,z,9,y,9,0x665848)
   for(let d of [-1,1]){quad([x,y+2.9,z-5],[x,y+2.9,z+5],[x+d*5.25,y,z+5],[x+d*5.25,y,z-5],0xbacbe2);quad([x,y+2.8,z+4.49],[x,y+2.8,z+4.49],[x+d*5,y,z+4.49],[x,y,z+4.49],0x695143)}
   box(x+1.9,y+2,z,.86,2.95,.73,0x434458)
   for(let j=0;j<4;j++)for(let n=1;n<y-.42;n+=2.32)box(x-3+j*2,n,z+4.53,1.1,1.12,.09,rand()<.49?0xffbe6e:0x172334,1.4)
 }
 // CARS
 // BATCHES
 function vehicle(x,z,yaw,model,paint){
  const co=Math.cos(yaw),si=Math.sin(yaw),SUV=model===1,wagon=model!==0
  const W=SUV?1:.92,H=SUV?1.2:1,Len=model===2?1.05:1
  const v=(u,y,l)=>[x+co*u*W+si*l*Len,.094+y*H,z-si*u*W+co*l*Len]
  const Q=(a,b,c,d,colour,power)=>quad(v(...a),v(...b),v(...c),v(...d),colour,power||1,!!power)
  const glass=0x263953,trim=0x151c24,chrome=0x94a9bb,top=wagon?-1.48:-.94
  // Longitudinal body stations from tail to nose. The rounded shoulders carry each shade of paint.
  const stations=[[-2.23,.74,.87],[-2.14,.873,.96],[-1.69,.92,.99],[-.85,.937,.956],[.4,.935,.91],[1.27,.915,.873],[1.85,.879,.79],[2.04,.84,.738],[2.19,.748,.64]]
  let last
  for(const [l,u,h] of stations){
    const row=[[-u*.93,.18,l],[-u,.34,l],[-u,h-.11,l],[-u*.91,h,l],[0,h+.029,l],[u*.91,h,l],[u,h-.11,l],[u,.34,l],[u*.93,.18,l]]
    if(last)for(let k=0;k<8;k++)Q(last[k],row[k],row[k+1],last[k+1],k===0||k===7?trim:paint)
    last=row
  }
  for(const d of [-1,1]){
    let z=d===1?2.19:-2.23,h=d===1?.64:.87
    const front=(a,b,y,r,c,p)=>Q([a,y,z],[b,y,z],[b,r,z],[a,r,z],c,p)
    front(-.744,.744,.18,h,paint);z+=d*.012
    front(-.665,.665,.235,.358,trim)
    z+=d*.002;front(-.605,.605,.277,.292,chrome)
    z+=d*.002;front(-.725,.725,.173,.206,trim)
    if(d===1)front(-.47,.47,.36,.594,0x151b26)
    z+=d*.01;front(-.26,.26,.38,.502,0xd5d9de)
    front(-.255,-.214,.38,.502,0x165ca1)
    z+=d*.006;for(let j=0;j<7;j++)front(-.16+j*.05,-.135+j*.05,.412,.473,0x13181a)
    front(-.035,.035,.552,.594,chrome)
    for(const side of [-1,1]){
      const a=side*.755,b=side*.452,low=d===1?.488:.619
      front(b,a,low,low+.132,d===1?0x9cadbe:0x9d180d)
      front(b,a,low+.072,low+.1,d===1?0xfff0d7:0xff3122,d===1?.6:1.55)
    }
  }
  Q([-.81,.93,.991],[.81,.93,.991],[.658,1.411,.196],[-.658,1.411,.196],glass)
  Q([-.81,.96,-1.89],[.81,.96,-1.89],[.668,1.438,top],[-.668,1.438,top],glass)
  Q([-.675,1.428,top],[.675,1.428,top],[.675,1.422,.206],[-.675,1.422,.206],paint)
  const snow=rand()>.37
  Q([-.68,1.116,.72],[.68,1.116,.72],[.596,1.404,.226],[-.596,1.404,.226],0x526581)
  if(snow){
    Q([-.68,1.45,top-.04],[.68,1.45,top-.04],[.68,1.455,.216],[-.68,1.455,.216],0xe2edff)
    Q([-.68,1.45,top],[.68,1.45,top],[.68,1.423,top],[-.68,1.423,top],0xc6d4e4)
    Q([-.786,.951,.92],[.784,.951,.92],[.698,.803,1.91],[-.755,.803,1.91],0xc1cfdf)
    Q([-.81,.958,.985],[.81,.958,.985],[.764,1.003,.92],[-.788,1.005,.92],0xc9d7e7)
  }
  for(let d of [-1,1]){
    const a=d*.84,b=d*.67
    if(wagon)Q([b,1.47,top],[b,1.47,.161],[b,1.526,.14],[b,1.526,top+.035],trim)
    for(const t of [-1.019,.02,.863])Q([d*.94,.268,t],[d*.94,.268,t+.012],[d*.94,.871,t+.012],[d*.94,.871,t],trim)
    Q([d*.95,.224,-1.02],[d*.95,.224,.98],[d*.95,.254,.98],[d*.95,.254,-1.02],trim)
    Q([a,.901,-1.91],[a,.895,1.02],[b,1.425,.205],[b,1.445,top],paint)
    Q([a*1.012,.98,-1.764],[a*1.012,.958,.906],[b*1.012,1.391,.173],[b*1.012,1.402,top+.033],glass)
    Q([a*1.013,.938,-.55],[a*1.013,.937,-.46],[b*1.018,1.4,-.426],[b*1.018,1.4,-.526],trim)
    Q([a*1.024,.929,-1.772],[a*1.024,.914,.932],[a*1.024,.935,.932],[a*1.024,.951,-1.772],chrome)
    Q([a,.966,.66],[d*1.077,.956,.62],[d*1.056,1.049,.68],[a,1.065,.758],paint)
    for(const t of [-1.17,-.16])Q([d*.945,.81,t],[d*.945,.81,t+.18],[d*.945,.84,t+.18],[d*.945,.84,t],chrome)
    for(const t of [-1.443,1.376]){
      const circle=(r,k,u)=>[d*u,.338+Math.cos(k*pi/7)*r/H,t+Math.sin(k*pi/7)*r/Len]
      for(let k=0;k<14;k++){
        Q(circle(.349,k,.717),circle(.349,k+1,.717),circle(.349,k+1,.96),circle(.349,k,.96),0x11151c)
        Q(circle(.349,k,.96),circle(.349,k+1,.96),circle(.227,k+1,.967),circle(.227,k,.967),0x1e2026)
        Q(circle(.227,k,.97),circle(.227,k+1,.97),circle(.055,k+1,.98),circle(.055,k,.98),k%2?0x495366:0xb8c0c6)
      }
    }
  }
  solid(x,z,1.84*W,4.42*Len,1.43*H,yaw)
  parked.push({x,z,yaw})
 }
 const paints=[0x697f91,0x172134,0x944439,0xd7d8d6,0x263e47,0x343646,0xaab3bd,0x406081]
 let count=0
 function park(x,z,angle){vehicle(x,z,angle+.045*(rand()-.5),count%3,paints[(count++*5)%8])}
 for(let k of [-13,-11,-7,-6,-4,4,5,6,11,12])park(k*3,25.3,rand()>.42?pi:0)
 for(let k of [-11,-7,-6,-2,3,4,9,10])park(k*3,-29,rand()>.55?pi:0)
 for(let sign of [-1,1])for(let n of [-6,-5,-1,2,4])park(sign*42,3*n,pi/2*sign)
 for(let k of [-8,-7,-6,-3])park(k*3,14,pi)
 for(let k of [3,6,7,9])park(k*3,-15,0)
 const Psign=canvas(256,320,c=>{
  c.fillStyle='#eee';c.fillRect(0,0,256,320);c.fillStyle='#1651a1';c.fillRect(7,7,242,242)
  c.fillStyle='#fff';c.font='bold 231px Arial';c.fillText('P',52,215);c.fillStyle='#13233a';c.font='bold 40px Arial';c.fillText('CLIENTS',43,298)
 })
 for(const x of [-10.5,10.5])for(const z of [-10.6,10.6]){
  const dir=z>0?1:-1
  panel(Psign,x,2.4,z-dir*.152,.7,.875,z>0?pi:0,0,1,.85)
 }
 // Banks of static objects share a material and a single submission.
 const batchOpaque=batch(p,rgb,new Dr({vertexColors:true,side:ti,metalness:.18,roughness:.43,envMapIntensity:.35}),'Car park')
 const luminous=batch(lit,radiance,new Bs({vertexColors:true,side:ti}),'Lamps')
 // Cluster the static geometry by location once. Only rewrite the index list when the visible cells change.
 function sections(mesh){
  const g=mesh.geometry,points=g.attributes.position,coords=points.array,bins=new Map(),tmp=new V()
  for(let i=0;i<points.count;i+=6){
   const key=Math.floor(coords[i*3]/9)*128+Math.floor(coords[i*3+2]/9)
   let bin=bins.get(key)
   if(!bin){bin={box:new Ci(),data:[],show:null};bins.set(key,bin)}
   for(let j=i;j<i+6;j++){bin.data.push(j);tmp.fromBufferAttribute(points,j);tmp.y+=base;bin.box.expandByPoint(tmp)}
  }
  const cells=[...bins.values()],Type=points.count>65535?Uint32Array:Uint16Array
  for(const bin of cells){bin.data=new Type(bin.data);bin.box.expandByScalar(.35)}
  const indices=new oo(new Type(points.count),1).setUsage(Tc);g.setIndex(indices)
  return frustum=>{
    let changed=false
    for(const bin of cells){let show=frustum.intersectsBox(bin.box);if(show!==bin.show){changed=true;bin.show=show}}
    if(!changed)return
    let n=0
    for(const bin of cells)if(bin.show){indices.array.set(bin.data,n);n+=bin.data.length}
    indices.clearUpdateRanges()
    if(n){indices.addUpdateRange(0,n);indices.needsUpdate=true}
    g.setDrawRange(0,n)
  }
 }
 const clipBuilt=sections(batchOpaque),clipLights=sections(luminous),vp=new se(),view=new Ra()
 const cheap=new Eu({vertexColors:true,side:ti}),finish=batchOpaque.material
 const fogBlue=new $t(0x4d6993),skyBlue=new $t(0xe4efff)
 const haloP=[],haloUv=[],haloColor=[]
 for(let [x,y,z,w,h,color,power] of glows){
   const col=new $t(color).multiplyScalar(power)
   for(let [u,v] of [[-1,-1],[1,-1],[1,1],[-1,-1],[1,1],[-1,1]]){
    haloP.push(x,y,z);haloUv.push(u*w*.5,v*h*.5,u,v);haloColor.push(col.r,col.g,col.b)
   }
 }
 const hg=new ni();hg.setAttribute('position',new oo(new Float32Array(haloP),3));hg.setAttribute('corners',new oo(new Float32Array(haloUv),4));hg.setAttribute('tint',new oo(new Float32Array(haloColor),3))
 const halos=new lr(hg,new Zi({transparent:true,depthWrite:false,blending:T.AdditiveBlending,vertexShader:`
  attribute vec4 corners;attribute vec3 tint;varying vec3 col;varying vec2 v;
  void main(){vec4 p=modelViewMatrix*vec4(position,1.);p.xy+=corners.xy;p.z+=.28;gl_Position=projectionMatrix*p;v=corners.zw;col=tint;}`,fragmentShader:`
  varying vec2 v;varying vec3 col;void main(){float r=length(v);float a=pow(max(0.,1.-r),3.);gl_FragColor=vec4(col,a);}`}))
 halos.renderOrder=5;group.add(halos)
 const lampFill=new T.PointLight(0xffd49d,59,15,2);scene.add(lampFill)
 const skyFill=new T.PointLight(0xffaf68,105,25,2);scene.add(skyFill)
 const lightMap=canvas(1024,768,(c,w,h)=>{
    c.fillStyle='#000';c.fillRect(0,0,w,h);c.scale(10,10);c.translate(51.2,38.4)
    function radial(x,z,a,b,rgb,alpha){
      c.save();c.translate(x,z);c.scale(a,b)
      const g=c.createRadialGradient(0,0,0,0,0,1)
      for(const [n,k] of [[0,1],[.22,.72],[.58,.22],[1,0]])g.addColorStop(n,'rgba('+rgb+','+(alpha*k)+')')
      c.fillStyle=g;c.fillRect(-1,-1,2,2);c.restore()
    }
    c.globalCompositeOperation='lighter'
    for(const [x,z] of lamps)radial(x,z,13,13,'255,0,0',.87)
    for(let i=-6;i<=6;i++)radial(i*5,31,9,16,'255,0,0',.84)
    for(const car of parked){
      c.save();c.translate(car.x,car.z);c.rotate(-car.yaw)
      radial(0,0,2.1,3.8,'0,255,0',1);radial(0,0,1.65,3.45,'0,255,0',1)
      c.restore()
    }
    for(const [x,z] of lamps)radial(x+(x>0?1.48:-1.48),z,1,1,'0,255,0',1)
 },false)
 lightMap.flipY=false
 const paint=canvas(2048,1536,(c,w,h)=>{
   c.fillStyle='#000';c.fillRect(0,0,w,h);c.scale(20,20);c.translate(51.2,38.4)
   function bays(x,z,n,yaw=0){
    c.save();c.translate(x,z);c.rotate(yaw)
    c.fillStyle='#fff'
    for(let i=0;i<=n;i++)c.fillRect(i*3-.055,-2.62,.11,5.24)
    c.fillRect(0,2.53,n*3,.1);c.restore()
   }
   bays(-40.5,25.3,27);bays(37.5,-29,25,pi)
   bays(-25.5,14,7);bays(28.5,-15,7,pi)
   bays(42,19.5,13,-pi/2);bays(-42,-19.5,13,pi/2)
   c.fillStyle='#000';c.fillRect(-5,21.8,10,7)
   c.fillStyle='#fff';for(let z=20;z<30;z+=.91)c.fillRect(-3,z,6,.46)
   c.fillStyle='#1e66ff';for(const x of [-15,-12]){c.fillRect(x-1.42,11.44,2.84,5.03)
     c.fillStyle='#fff';c.fillRect(x-1.48,11.45,.11,5.06);c.fillRect(x+1.37,11.45,.11,5.06)
     c.fillRect(x-1.45,11.46,2.9,.12);c.fillRect(x-1.45,16.4,2.9,.12)
     c.save();c.translate(x,14);c.scale(-1,-1);c.textAlign='center';c.font='bold 2px Arial';c.fillText('P',0,.66);c.restore()
     c.fillStyle='#1e66ff'}
 },false)
 paint.flipY=false;paint.anisotropy=4
 const hills={grain,group:{visible:true},stats:{total:parked.length,visible:parked.length,tiles:0},update(){}}
 return {route,pack,sky,ground,amb,sun,sunVector,surfaceMode,get roadBody(){return floor},hills,forests:[],field:{heightAt:()=>base},
  shop,parked,lamps,paint,lightMap,obstacles,lighting:{value:.16},update(car,level,camera,day,hour){
    const twilight=Math.max(0,1-Math.abs(hour-17.90)*1.5)
    camera.updateMatrixWorld()
    view.setFromProjectionMatrix(vp.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse))
    clipBuilt(view);clipLights(view);batchOpaque.material=level<2?cheap:finish
    this.lighting.value=day
    amb.intensity=.56+day*.65;amb.color.set(0xa6c8ff).lerp(skyBlue,day);amb.groundColor.set(0x8992a6)
    sun.position.set(-14,28,21);sun.target.position.set(0,6,0);sun.color.set(0xffebce);sun.intensity=.59+day*.95;sun.castShadow=false
    let nearest=Infinity
    for(const [x,z] of lamps){let d=(x-car.position.x)**2+(z-car.position.z)**2;if(d<nearest){nearest=d;lampFill.position.set(x,13.2,z)}}
    lampFill.intensity=63*(1-Gn.smoothstep(nearest,36,95))
    skyFill.position.set(Math.max(-29,Math.min(29,car.position.x)),10.4,29)
    scene.fog.density*=.68;scene.fog.color.lerp(fogBlue,.75*twilight)
  },dispose(){
   pack.dispose();cheap.dispose();finish.dispose();for(const b of bodies)host.remove(b);if(floor)host.remove(floor)
   group.traverse(o=>{o.geometry?.dispose();o.material?.dispose()});scene.remove(group)
   for(const t of [shop,marque,sky,env,grain,lightMap,paint,Psign])t.dispose()
  }}
}
