import {bell} from '../botany/shape.js';
import {broadleafAtlas} from './broadleaf-atlas.js';
export {shootStem as oakStem,shootRects} from './broadleaf-atlas.js';
export {woodRect} from './bark.js';

// Opposite rounded lobes, a bent midrib and angled lateral veins.
function pigment(plot,i,j,t,u,light,warm,phase){
  const rib=10*Math.PI*t+phase+.7*u;
  const edge=bell(t)**.54*(.59+.7*t)*(.81+.19*Math.cos(rib));
  if(Math.abs(u)>edge)return;
  const veins=Math.abs(u)<.045?.29:Math.cos(rib-2.7*Math.abs(u))>.92?.10:0;
  const shade=light*(.83+.24*t+.105*Math.sign(u)-.12*u*u+veins);
  plot(i,j,(99+warm)*shade,156*shade,58*shade);
}

const leaves={pigment,width:.22,widthJitter:.115,phaseRange:1.5,leaves:8,leafSize:39,leafJitter:24};
export const oakAtlas=(type='furrowed')=>broadleafAtlas(type,leaves);
