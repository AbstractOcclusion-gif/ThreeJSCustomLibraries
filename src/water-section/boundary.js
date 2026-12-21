// A controlled external source or sink; rate in m³/s, opening 0..1.
// supply: m³ it can still give or take in all (a finite emitter); without one it never runs out.
export function createBoundary({id, rate = 0, open = 1, supply = Infinity, transfer}) {
  const nonnegative = v => { if (!Number.isFinite(v) || v < 0) throw new RangeError('Boundary rate must be finite and nonnegative'); return v; };
  const fraction = v => { if (!Number.isFinite(v) || v < 0 || v > 1) throw new RangeError('Boundary opening must be 0..1'); return v; };
  rate = nonnegative(rate); open = fraction(open);
  if (!(supply >= 0)) throw new RangeError('Boundary supply must be 0 or more');
  let total=0, actualRate=0;
  return {id,
    get rate(){return rate;}, set rate(v){rate=nonnegative(v);},
    get open(){return open;}, set open(v){open=fraction(v);},
    get total(){return total;}, get actualRate(){return actualRate;}, get supply(){return supply;},
    step(dt){const moved=transfer(Math.min(rate*open*dt,supply));supply-=moved;total+=moved;actualRate=moved/dt;}
  };
}
