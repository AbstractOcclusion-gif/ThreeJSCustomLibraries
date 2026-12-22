import {readSurvey} from '../surveys.mjs';
import {writeFileSync} from 'node:fs';
import {indexPack,surfacePack} from '../../../bench/demo-earth/survey/format.js';
import {decodeChunk} from '../../../bench/demo-earth/survey/decode.js';
import {readSite} from '../../../bench/demo-earth/inland/decode.js';
import {homePose} from '../../../bench/demo-earth/inland/tour.js';
import {guard} from '../../../bench/demo-earth/inland/clearance.js';
import {nav} from '../../../bench/demo-earth/navigation.js';
const pack=await indexPack(new Blob([readSurvey('Lacabarede')]));
const root=await decodeChunk(pack,0);
const data=await readSite(pack,{},false);
const field=surfacePack(pack.m,root.h,data),base=surfacePack(pack.m,root.h);
const {core}=field,s=nav(),route=[],seam=[];
for(let i=0;i<=5100;i++){
 const t=i/30;
 homePose(s,t);
 if(s.km>3)continue;
 guard(s,{field,site:{ready:true}},2,1/30);
 if(s.clearance)route.push({t,...s.clearance});
}
for(let i=-1000;i<1000;i+=10){
 for(const [x,z] of [[-1000,i],[i,1000],[1000,-i],[-i,-1000]]){
 const n=core.normal(x,z),parent=base.sample(n,0)*1000;
 seam.push({x,z,parent,raw:core.level(x,z)-parent,matched:field.sample(n,0)*1000-parent});
 }
}
writeFileSync(process.argv[2]+'/flight.json',JSON.stringify({route,seam}));
