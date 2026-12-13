// WorldKit's enhanced response is optional; the ordinary water tools retain
// their original ripple coefficients. Courant number c*dt/dx is bounded.
export const SECTION_RIPPLES=Object.freeze({speed:2.4,velocityRetention:.984,heightRetention:.998,activeSeconds:9,splashRadius:.42,maxAmplitude:.18,maxCourant:.6,tapStrength:.72,wake:1.55,impactFoam:.28});
export function sectionRippleOptions(cell,mode='legacy'){
 if(mode==='legacy')return {};
 if(mode!=='enhanced'||!Number.isFinite(cell)||cell<=0)throw Error('Invalid section ripple profile');
 const p=SECTION_RIPPLES,substeps=Math.max(1,Math.ceil(p.speed/(60*cell*p.maxCourant)));
 return {substeps,waveCoefficient:(p.speed/(60*cell*substeps))**2,velocityRetention:p.velocityRetention,heightRetention:p.heightRetention,activeSeconds:p.activeSeconds,splashRadius:p.splashRadius,maxAmplitude:p.maxAmplitude};
}
