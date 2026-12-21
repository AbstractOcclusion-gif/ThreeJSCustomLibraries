export function makeAudio() {
  let ctx,
    master,
    motor,
    wind,
    noise,
    active = false,
    until = 0;
  function air(cut, vol, loop = true) {
    const src = ctx.createBufferSource(),
      filter = ctx.createBiquadFilter(),
      gain = ctx.createGain();
    src.buffer = noise;
    src.loop = loop;
    filter.frequency.value = cut;
    gain.gain.value = vol;
    src.connect(filter).connect(gain).connect(master);
    src.start();
    return gain.gain;
  }
  function init() {
    ctx = new AudioContext();
    master = ctx.createGain();
    master.gain.value = 0.18;
    master.connect(ctx.destination);
    noise = ctx.createBuffer(1, ctx.sampleRate * 3, ctx.sampleRate);
    const data = noise.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = 2 * Math.random() - 1;
    wind = air(1400, 0.15);
    motor = [1, 2.01, 3, 4.04].map((factor, i) => {
      const src = ctx.createOscillator(),
        gain = ctx.createGain();
      src.type = i === 0 ? 'triangle' : 'sine';
      gain.gain.value = 0.29 / (i + 1);
      src.frequency.value = 50 * factor;
      src.connect(gain).connect(master);
      src.start();
      return {src, factor};
    });
  }
  return {
    dispose() {
      ctx?.close();
    },
    toggle(on) {
      active = on;
      if (on && !ctx) init();
      this.visible();
    },
    visible() {
      if (!ctx) return;
      if (active && !document.hidden) ctx.resume();
      else ctx.suspend();
    },
    frame(throttle, rain, running) {
      if (!active) return;
      for (const {src, factor} of motor)
        src.frequency.setTargetAtTime((running ? 36 + 51 * throttle : 31) * factor, ctx.currentTime, 0.12);
      wind.setTargetAtTime(running ? 0.14 + 0.48 * rain + 0.21 * throttle : 0.08, ctx.currentTime, 0.18);
    },
    thunder() {
      if (!active || ctx.currentTime < until) return;
      const start = ctx.currentTime + 0.48;
      until = start + 2;
      const g = air(155, 0, false);
      g.setValueAtTime(0, start);
      g.linearRampToValueAtTime(2.4, start + 0.08);
      g.exponentialRampToValueAtTime(0.001, start + 2.35);
    },
  };
}
