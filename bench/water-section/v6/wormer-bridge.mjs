import {createCreatureEyeAtlas} from 'wormer/creature-eye-atlas.mjs'
// Bundle this entry against the external character-lab checkout, without
// moving Creator source or generated assets into the WaterKit repository.
import * as T from 'three'
import {createCreatureRig,createCreatureHead} from 'wormer/creature-rig.mjs'
import {BODY_FAMILIES,DEFAULT_DNA,radiusAt,creatorLength} from 'wormer/anatomy.mjs'
import {MOODS,headRadius} from 'wormer/face.mjs'
import {HEAD_SCULPT,mouthStudyShape} from 'wormer/head-sculpt.mjs'
import {ORGAN_DEFAULTS} from 'wormer/organs.mjs'
import {seededRandom} from '../../../src/core/hash.js'
const palette={'Caterpillar':0x99db44,'Worm':0xff8375,'Snail study':0x54d9ba,'Slug':0xe1b342}
export function factory(family){
 const dna={...DEFAULT_DNA,...HEAD_SCULPT,...ORGAN_DEFAULTS,...BODY_FAMILIES[family],seed:17}
 const length=creatorLength(dna),scale=1.28
 return {dna,length,scale,radius:u=>scale*(u===1?headRadius(dna):radiusAt(u,dna,0))}
}
export function mountWormer(family){
 const {dna,scale}=factory(family),mat=color=>new T.MeshStandardMaterial({color})
 const skin=mat(palette[family]),ink=mat(0x171731),{white}=createCreatureEyeAtlas(T,{width:256,ko:false}),lid=mat(palette[family])
 const eyeGeo=new T.SphereGeometry(1,20,16),tongueMaterial=mat(0xf47791),quality='economy'
 const rig=createCreatureRig(T,{quality,organQuality:'standard',skin,lid,seededRandom,antennaTipMaterial:mat(0xffcf49),
  headFactory:head=>createCreatureHead(T,head,{quality,eyeGeo,ink,white,lid,koWhite:white,interior:ink,headSkin:skin,tongueMaterial})})
 const path=new T.CatmullRomCurve3(),r=headRadius(dna)
 let previous=-1
 function pose(points,time,mood){
  const dt=Math.max(.001,Math.min(.08,time-previous));previous=time
  // A tail-local basis prevents the body frame flipping at vertical.
  const tail=points[0],next=points[1],a=Math.atan2(next.y-tail.y,next.x-tail.x)
  const c=Math.cos(a),s=Math.sin(a)
  path.points=points.map(p=>new T.Vector3(((p.x-tail.x)*c+(p.y-tail.y)*s)/scale,((p.y-tail.y)*c-(p.x-tail.x)*s)/scale,0))
  rig.group.rotation.z=a
  rig.group.position.set(tail.x,tail.y,0)
  const sample=(u,out)=>path.getPoint(u,out)
  rig.body.update(sample,dna)
  const tip=path.points.at(-1),v=path.getTangent(1)
  rig.head.position.copy(tip)
  rig.head.rotation.set(0,.82,Math.atan2(v.y,v.x),'ZXY')
  rig.skull.scale.setScalar(r)
  rig.face.update(dna,MOODS[mood],time%4.5>4.38?.15:1,dt)
  rig.antennae.update(dna,r,time,rig.face.mood,dt,rig.head)
  rig.sculpt.update(dna,{...mouthStudyShape('From expression',time,rig.face.mood),brow:rig.face.mood.brow,tilt:rig.face.mood.tilt})
  rig.appendages.update(rig.body,dna,time,{})
  rig.organs.update(rig.body,dna,time)
  rig.group.scale.setScalar(scale)
  rig.group.updateMatrixWorld(true)
  return rig.group
 }
 return {pose,dispose:()=>rig.dispose(),T}
}
