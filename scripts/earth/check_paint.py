"""Render real worker masks at two flow times. Run from the repository root."""
import json
import os
import subprocess

from playwright.sync_api import sync_playwright


# Use the shipped classifier and fragment functions. The atlas is a single
# fully loaded quarter, with all lighting and atmosphere held constant.
fixture = """
import {rasterWays} from './bench/demo-earth/france/ways.js';
import {BANKED_WATER} from './bench/demo-earth/networks/hierarchy.js';
import {corridorGLSL} from './bench/demo-earth/networks/surface.js';
const lines = (...rows) => ({
  length:rows.length,
  feature(i){
    const [y,properties]=rows[i];
    return {properties, type:2, extent:256, loadGeometry:()=>[[{x:0,y},{x:256,y}]]};
  }
});
const permanent = {nature:'Ecoulement naturel',persistance:'Permanent'};
const branch = {...permanent,classe_de_largeur:'Entre 5 et 15 m',reseau_principal_coulant:true,type_de_bras:'Principal'};
const polygon = {length:1,feature:()=>({
  type:3,extent:256,properties:permanent,
  loadGeometry:()=>[[{x:0,y:190},{x:256,y:190},{x:256,y:194},{x:0,y:194}]],
})};
const map = rasterWays({
  surface_hydrographique:polygon,
  troncon_de_route:lines([32,{nature:'Sentier',largeur_de_chaussee:6}],[64,{nature:'Chemin',largeur_de_chaussee:6}],[96,{largeur_de_chaussee:10,importance:4}]),
  troncon_hydrographique:lines([128,{...branch,numero_d_ordre:2}],[160,{...branch,numero_d_ordre:4}])
},256*3.5);
// A bank filtered with 1/8 of a neutral neighbour. Old sum-based
// classification mistook this paint for a moving current.
for(let y=221;y<227;y++)for(let x=0;x<256;x++){
  const edge=Math.abs(y+.5-224)-2;
  map.set([255,Math.round(170+17*3.5*edge),16,Math.round(BANKED_WATER*.875+16)],4*(256*y+x));
}
console.log(JSON.stringify({glsl:corridorGLSL,bytes:Buffer.from(map).toString('base64')}));
"""

render = """({glsl,bytes})=>{
  const canvas=document.createElement('canvas');
  canvas.width=canvas.height=1024;
  const gl=canvas.getContext('webgl2');
  const program=gl.createProgram();
  function attach(type,source){
    const shader=gl.createShader(type);
    gl.shaderSource(shader,'#version 300 es\\n'+source);
    gl.compileShader(shader);
    if(!gl.getShaderParameter(shader,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(shader));
    gl.attachShader(program,shader);
  }
  attach(gl.VERTEX_SHADER,`
    void main(){
      vec2 p=vec2(gl_VertexID==1?3.:-1.,gl_VertexID==2?3.:-1.);
      gl_Position=vec4(p,0.,1.);
    }`);
  attach(gl.FRAGMENT_SHADER,`
    precision highp float;
    #define STREAMED_MARKINGS
    vec2 corridorUV(vec2 uv){return uv;}
    float mappedFade(vec2 uv){return 1.;}
    ${glsl}
    uniform float km;
    out vec4 colour;
    void main(){
      float ink;
      vec2 uv=gl_FragCoord.xy/1024.;
      vec3 rgb=paintWays(vec3(.12,.21,.08),uv*896.,uv,.5,1.,.14,0.,km,ink);
      colour=vec4(rgb,1.);
    }`);
  gl.linkProgram(program);
  if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(program));
  gl.useProgram(program);
  gl.bindTexture(gl.TEXTURE_2D,gl.createTexture());
  gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,256,256,0,gl.RGBA,gl.UNSIGNED_BYTE,
                Uint8Array.from(atob(bytes),c=>c.charCodeAt(0)));
  for(const param of [gl.TEXTURE_MAG_FILTER,gl.TEXTURE_MIN_FILTER])
    gl.texParameteri(gl.TEXTURE_2D,param,gl.LINEAR);
  function draw(t,roads,water,distance=.03) {
    gl.uniform1f(gl.getUniformLocation(program,'km'),distance);
    gl.uniform1f(gl.getUniformLocation(program,'routeTime'),t);
    gl.uniform3f(gl.getUniformLocation(program,'visibleNetworks'),roads,water,0);
    gl.drawArrays(gl.TRIANGLES,0,3);
    const pixels=new Uint8Array(1024*1024*4);
    gl.readPixels(0,0,1024,1024,gl.RGBA,gl.UNSIGNED_BYTE,pixels);
    if(gl.getError()!==gl.NO_ERROR)throw Error('WebGL paint test failed');
    return new Uint32Array(pixels.buffer);
  }
  const both=draw(0,1,1),later=draw(2,1,1),roads=draw(0,1,0),water=draw(0,0,1);
  const mid=draw(0,1,1,.15),far=draw(0,1,1,.24),farLater=draw(2,1,1,1.);
  return [32,64,96,128,160,192,224].map(y=>{
    let changed=0,road=0,river=0;
    for(let i=1024*(4*y-16);i<1024*(4*y+16);i++){
      changed+=both[i]!==later[i];
      road+=both[i]!==water[i];
      river+=both[i]!==roads[i];
    }
    const at=1024*4*y+512;
    let farInk=0,farMotion=0;
    for(let i=1024*(4*y-16);i<1024*(4*y+16);i++){
      farInk+=far[i]!==roads[i];
      farMotion+=farLater[i]!==far[i];
    }
    return {changed,road,river,centre:both[at],mid:mid[at],far:far[at],farInk,farMotion};
  });
}"""

data = json.loads(subprocess.check_output(['node', '--input-type=module', '-e', fixture]))
with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=os.getenv('CHROMIUM'),
                                 args=['--enable-unsafe-swiftshader', '--use-angle=swiftshader'])
    try:
        page = browser.new_page()
        page.context.set_offline(True)
        rows = page.evaluate(render, data)
        print(rows)
        assert all(r['changed'] == 0 for r in rows[:4])
        assert all(r['road'] > 0 and not r['river'] for r in rows[:3])
        assert len({r['centre'] for r in rows[:3]}) == 3
        # Full asphalt retains 35% of the photograph in linear light.
        base, pigment = (.12, .21, .08), (.076, .079, .081)
        for k, (ground, tint) in enumerate(zip(base, pigment)):
            channel = (rows[2]['centre'] >> (8 * k)) & 255
            assert abs(channel - 255 * (.35 * ground + .65 * tint)) <= 1
        assert all(r['river'] > 0 and not r['road'] for r in rows[3:])
        assert rows[4]['changed'] > 0
        assert rows[5]['changed'] == 0
        # The whole minor stream, including its filtered bank, fades away.
        assert rows[3]['farInk'] == rows[3]['farMotion'] == 0
        assert rows[4]['farMotion'] == rows[4]['changed']
        assert rows[5]['farInk'] > 0 and not rows[5]['farMotion']
        assert rows[6]['changed'] == rows[6]['farMotion'] == 0 and rows[6]['farInk'] > 0
        green = lambda value: (value >> 8) & 255
        assert green(rows[3]['centre']) < green(rows[3]['mid']) < green(rows[3]['far'])
        for row, red, strength in zip(rows[:2], (.29, .245), (.66, .74)):
            expected = 255 * (.12 + (red - .12) * .65 * strength)
            assert abs((row['centre'] & 255) - expected) <= 1
            assert row['centre'] == row['far']
    finally:
        browser.close()
