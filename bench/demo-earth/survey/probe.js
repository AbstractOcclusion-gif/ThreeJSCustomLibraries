import {lensSettings} from '../aviation/chase.js';

// Diagnostic sampling only. The inherited E57.6 centre-line check can
// flag a dark ocean at night. Keep it out of the rendering decisions.
const SAMPLE_ROWS = [0.23, 0.52, 0.79];
const DARK_RGB_SUM = 3;
const CAPTURE_QUALITY = 0.94;

// Publish after the aircraft, before the HUD. A new frame object is the
// synchronization signal for Playwright. Keep the flight reference live.
export function publishFrame(probe, state, view, renderer, sky, stats, now, utc) {
  const canvas = renderer.domElement;
  probe.flight = state.plane;
  probe.weather = {
    conditions: view.atlas.explain(state.up), phase: sky.phase, light: sky.illuminated, declination: sky.sun.z,
    valid: view.atlas.clock.validUtcMs, generation: view.atlas.clock.generation,
    source: view.sky.source, rain: view.sky.rain, base: view.sky.base,
    amount: view.sky.amount, snowy: view.sky.weights.snowy, blending: view.sky.restoring,
    drift: view.atlas.uniforms.cellPhase.value.toArray(),
  };
  let blank = null;
  if (probe.read) {
    const gl = renderer.getContext(),
      pixel = new Uint8Array(4);
    blank = true;
    for (const y of SAMPLE_ROWS) {
      gl.readPixels(
        canvas.width >> 1,
        Math.floor(canvas.height * y),
        1,
        1,
        gl.RGBA,
        gl.UNSIGNED_BYTE,
        pixel,
      );
      if (pixel[0] + pixel[1] + pixel[2] > DARK_RGB_SUM) blank = false;
    }
  }
  probe.frame = {
    ...view.survey.stats,
    routeTime: state.routeTime,
    plane: state.plane && {
      auto: state.plane.auto,
      xyz: state.plane.sim.pos.toArray(),
      bank: state.plane.bank,
      cam: state.plane.cabin,
      lens: {...state.plane.chase, mode: lensSettings.mode, fov: state.plane.fov, arm: state.plane.offset.length()},
      remaining: state.plane.remaining,
      block: state.plane.block,
      finished: state.plane.arrived,
    },
    eyeGain: view.post.gain,
    sea: stats.local ? null : {...view.sea.heights, speed: view.sea.speed},
    mist: {
      steps: view.fog.uniforms.zoneSteps.value,
      share: view.fog.uniforms.volumeMist.value,
      grid: view.fog.uniforms.mistGrid.value.toArray(),
      sun: view.fog.uniforms.fogSun.value.toArray(),
      ambient: view.fog.uniforms.fogAmbient.value.toArray(),
    },
    cloudHistory: state.cloudHistory,
    cloudPass: state.cloudPass,
    columnRefresh: state.columnRefresh,
    detailSeconds: view.cloudSeconds,
    atlantic: view.atlas.uniforms.atlanticTime.value.toArray(),
    year: state.year?.day,
    yearView: state.year?.view,
    yearProfile: state.year?.profile,
    yearRain: state.year?.rain,
    yearCover: state.year?.cover,
    yearHeading: state.year?.heading,
    yearTilt: state.year?.tilt,
    yearGround: state.year?.ground,
    seasonPair: view.atlas.uniforms.yearTime.value.toArray(),
    banks: view.atlas.coverage(state.up),
    fxaa: view.post.antialias,
    orbitMotion: view.atlas.uniforms.orbitMotion.value.toArray(),
    cloudReport: state.cloudReport,
    frames: renderer.info.memory.geometries,
    textures: renderer.info.memory.textures,
    programs: renderer.info.programs.length,
    links: renderer.info.programs.filter((p) => p.diagnostics?.runnable === false).length,
    clearance: state.clearance,
    depthWeather: stats.depthWeather,
    weather: state.homeWeather,
    clock: state.homeTime,
    now,
    km: state.eyeKm,
    local: !!stats.local,
    visible: stats.visible,
    level: stats.level,
    blank,
    utc,
    up: state.up.toArray(),
  };
  if (probe.capture) {
    probe.image = canvas.toDataURL('image/jpeg', CAPTURE_QUALITY);
    probe.capture = false;
  }
}
