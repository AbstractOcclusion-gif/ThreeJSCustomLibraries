let targetBay=false,parkedFor=0,didPark=false,lastStamp=0
const guide=document.getElementById("guide"),notice=document.getElementById("guidance")
function practice(on){
 targetBay=on;parkedFor=0;didPark=false;guide.hidden=!on;guide.classList.remove('success')
 if(on)notice.textContent="Stop inside either blue bay"
}
document.getElementById("exitBay").onclick=()=>practice(false)
function guideCar(dt,now){
 if(!targetBay)return
 if(G){practice(false);return}
 guide.hidden=IA
 let x=E.position.x,z=E.position.z
 let dx=Math.min(Math.abs(x+15),Math.abs(x+12)),dz=Math.abs(z-14)
 const a=Math.abs(Math.sin(E.heading)),b=Math.abs(Math.cos(E.heading))
 let aligned=a<.14
 const fits=dx+.995*b+2.25*a<1.5&&dz+2.25*b+.995*a<2.61
 const near=Math.hypot(dx,dz)
 if(fits&&aligned&&Math.abs(E.speed)<.15)parkedFor+=Math.min(.1,dt)
 else parkedFor=0
 if(didPark||now-lastStamp<140)return
 lastStamp=now
 if(parkedFor>.85){didPark=true;guide.classList.add('success');notice.textContent="Parked  ·  "+Math.round(dx*100)+" cm off centre";return}
 notice.textContent=near>3.1?"Blue bays  ·  "+near.toFixed(1)+" m":!aligned?"Straighten the car":dx>.5?"Centre between the lines":!fits?(z<14?"Further in":"Past the bay centre"):"Hold still"
}
