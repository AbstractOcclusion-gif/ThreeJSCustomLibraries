// Coordinates increase along the wheel's path. Store the transverse groove independently of height.
function paint(tile,i,j,value,groove){
 if(!tile?.mm)return
 const k=j*jr+i
 if(groove&&tile.tread[k]!==groove){tile.tread[k]=groove;tile.ink++;l.add(tile)}
 if(tile.mm[k]===value)return
 tile.mm[k]=value;tile.bits[Math.floor(i/rs)*(jr/rs)+Math.floor((Pi-j)/rs)]=1
 tile.tracked=true;c.add(tile);y++
}
function write(x,z,tile,i,j,v,side){
 paint(tile,i,j,v,side)
 if(!i)paint(s.get(dc(x-1,z)),Pi,j,v,side)
 if(!j)paint(s.get(dc(x,z-1)),i,Pi,v,side)
 if(!i&&!j)paint(s.get(dc(x-1,z-1)),Pi,Pi,v,side)
}
const ring=new Float32Array(1024)
function W(x,z,radius,load,tx=0,tz=1){
 const gx=(x+xl)/Yr,gz=(z+xl)/Yr,reach=radius*1.38/Yr
 let lost=0,weights=0,count=0
 for(let row=Tl(gz-reach);row<=gz+reach;row++)for(let col=Tl(gx-reach);col<=gx+reach;col++){
  const uu=col-gx,vv=row-gz,cross=(uu*tz-vv*tx)*Yr/radius,along=(uu*tx+vv*tz)*Yr/.129
  const shoulder=hc(0,(z_(cross)-.35)/.65),d=Math.sqrt(shoulder*shoulder+along*along)
  if(d>=1.38)continue
  const X=Math.floor(col/Pi),Z=Math.floor(row/Pi),ii=col-X*Pi,jj=row-Z*Pi,tile=s.get(dc(X,Z)),idx=jj*jr+ii
  if(!tile?.h?.[idx])continue
  const prior=tile.mm[idx]
  if(d<1){
    const value=Il(Mf(0,xf,Qc,load*.35,Df(d)))
    const side=z_(uu*tx+vv*tz)<.57?128+Il(126*(uu*tz-vv*tx)*Yr/radius):0
    if(value<prior||side){lost+=hc(0,prior-value);write(X,Z,tile,ii,jj,Dp(prior,value),side)}
  }
  if(z_(cross)>.95&&prior>=Qc){
    let weight=hc(0,1-z_(z_(cross)-1.12)/.17);weight=weight*weight*(3-2*weight)
    ring[count++]=X;ring[count++]=Z;ring[count++]=ii;ring[count++]=jj;ring[count++]=weight;weights+=weight
  }
 }
 if(lost&&weights)for(let n=0;n<count;n+=5){
   const X=ring[n],Z=ring[n+1],ii=ring[n+2],jj=ring[n+3],tile=s.get(dc(X,Z))
   const rise=Il(lost*lXA*ring[n+4]/weights)
   if(rise)write(X,Z,tile,ii,jj,Dp(Qc+4,tile.mm[jj*jr+ii]+rise))
 }
 C++
}
