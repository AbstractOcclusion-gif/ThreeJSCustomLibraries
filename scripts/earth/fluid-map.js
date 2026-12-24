import {WIDTH as W,HEIGHT as H,STEPS,centres} from '../../bench/demo-earth/weather/fluid.js';
import {seasonalFluid} from '../../bench/demo-earth/weather/year-flow.js';

const $=q=>document.querySelector(q);
const canvas=$('canvas'), ctx=canvas.getContext('2d'), scale=canvas.width/W;
const layer=document.createElement('canvas');
layer.width=W;layer.height=H;
const pixels=layer.getContext('2d'), image=pixels.createImageData(W,H);
const packed=new Float32Array(Uint8Array.from(atob(MOISTURE_DATA),s=>s.charCodeAt(0)).buffer);
const seasons=Array.from({length:packed.length/(W*H)},(_,i)=>packed.subarray(i*W*H,(i+1)*W*H));
const winds=new Float32Array(W*H*4);
const flow=seasonalFluid(seasons,winds);
const data=flow.texture.image.data;
const date=new Intl.DateTimeFormat('en-GB',{month:'short',day:'2-digit',timeZone:'UTC'});
const slider=$('input'), field=$('#field'), speed=$('#speed');
let day=0, playing=true, last=performance.now(), dirty=true;
const enabled=id=>$(id).getAttribute('aria-pressed')==='true';
const mix=(a,b,t)=>a+(b-a)*t;
const wrap=x=>x-W*Math.floor(x/W);
const xScale=Float32Array.from({length:H},(_,j)=>1/Math.max(.26,Math.sin(Math.PI*(j+.5)/H)));

function drawWater(t) {
  const ch=field.selectedIndex;
  if(ch===2)return;
  for(let i=0;i<image.data.length;i+=4){
    const c=mix(data[i+ch],data[i+2+ch],t)/255;
    image.data[i]=ch?255:234;image.data[i+1]=ch?195:246;
    image.data[i+2]=ch?116:255;
    image.data[i+3]=ch?(c-.42)*550:(c-.17)*346;
  }
  pixels.putImageData(image,0,0);
  ctx.save();
  ctx.translate(0,canvas.height);ctx.scale(1,-1);
  ctx.drawImage(layer,0,0,canvas.width,canvas.height);
  ctx.restore();
}

// Trace short streamlines backwards through the same two velocity frames
// as the cloud map. A bright moving point marks the downstream direction.
const paths=Array.from({length:1150},(_,i)=>({
  x:W*((i*.754877666)%1),y:3+(H-6)*((i*.56984029)%1),phase:(i*.43721)%1,
}));
function drawWind(t) {
  ctx.lineWidth=1.6;
  ctx.strokeStyle='#032134aa';ctx.fillStyle='#edfff1';
  ctx.beginPath();
  const tips=[];
  for(const seed of paths){
    let x=seed.x,y=seed.y;
    const point=9-Math.floor(((day*3+seed.phase)%1)*10);
    ctx.moveTo(x*scale,(H-y)*scale);
    for(let n=0;n<10;n++){
      const row=Math.floor(y), k=(row*W+Math.floor(x))*4;
      const u=mix(winds[k],winds[k+2],t)*xScale[row],v=mix(winds[k+1],winds[k+3],t);
      if(u*u+v*v<.018)break;
      if(n===point)tips.push(x*scale,(H-y)*scale);
      x-=u*.27;y-=v*.27;
      if(y<=0||y>=H)break;
      if(x<0||x>=W){x=wrap(x);ctx.moveTo(x*scale,(H-y)*scale);}
      else ctx.lineTo(x*scale,(H-y)*scale);
    }
  }
  ctx.stroke();
  ctx.lineWidth=.85;ctx.strokeStyle='#99fff2bc';ctx.stroke();
  ctx.beginPath();
  for(let i=0;i<tips.length;i+=2){
    ctx.moveTo(tips[i]+1.66,tips[i+1]);
    ctx.arc(tips[i],tips[i+1],1.66,0,2*Math.PI);
  }
  ctx.fill();
}
function drawPressure(){
  ctx.font='bold 18px system-ui';ctx.textAlign='center';ctx.textBaseline='middle';
  for(const c of centres(day*STEPS)){
    const y=(H-c.y-.5)*scale;
    for(const dx of [-W,0,W]){
      const x=(c.x+.5+dx)*scale;
      if(x<-16||x>canvas.width+16)continue;
      ctx.fillStyle='#071929e8';ctx.strokeStyle=c.high?'#99f2e7':'#ffcb88';
      ctx.lineWidth=2;ctx.beginPath();ctx.arc(x,y,15,0,2*Math.PI);
      ctx.fill();ctx.stroke();ctx.fillStyle=ctx.strokeStyle;
      ctx.fillText(c.high?'H':'L',x,y+.6);
    }
  }
}
function draw(){
  const t=flow.update(day);
  ctx.clearRect(0,0,canvas.width,canvas.height);
  drawWater(t);
  ctx.strokeStyle='#ffffff80';ctx.lineWidth=1.5;ctx.setLineDash([6,8]);
  ctx.beginPath();ctx.moveTo(0,canvas.height/2);ctx.lineTo(canvas.width,canvas.height/2);ctx.stroke();ctx.setLineDash([]);
  if(enabled('#wind'))drawWind(t);
  if(enabled('#pressure'))drawPressure();
  const utc=new Date(Date.UTC(2025,0,1)+day*86400000);
  $('time').textContent=date.format(utc)+' · '+utc.toISOString().slice(11,16);
  if(!slider.matches(':active'))slider.value=day;
}
function play(on){
  playing=on;$('#play').textContent=on?'Pause':'Play';
  last=performance.now();
}
$('#play').onclick=()=>play(!playing);
slider.oninput=()=>{play(false);day=slider.valueAsNumber;dirty=true;};
for(const id of ['#wind','#pressure'])$(id).onclick=()=>{
  $(id).setAttribute('aria-pressed',String(!enabled(id)));dirty=true;
};
field.onchange=()=>{
  $('#note').textContent=['Brighter white means more simulated cloud water.',
    'Amber marks rising, moist air.','Bright points follow the wind.'][field.selectedIndex];
  dirty=true;
};
function tick(now){
  if(dirty||(playing&&now-last>=32)){
    if(playing)day=(day+Math.max(0,Math.min(.1,(now-last)/1000))*Number(speed.value))%365;
    last=now;draw();dirty=false;
  }
  requestAnimationFrame(tick);
}
requestAnimationFrame(tick);
