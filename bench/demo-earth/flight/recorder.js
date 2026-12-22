import {TOP, BASE} from './track.js';
const $ = (id) => document.getElementById(id);
export function sector(km) {
  if (km > TOP) return 'Planet';
  if (km > BASE) return 'Blend';
  if (km > 0.52) return 'Clouds';
  if (km > 0.04) return 'Bay';
  return 'Waves';
}
export function measures(rows) {
  const times = rows.map((r) => r.interval).sort((a, b) => a - b);
  const frames = times.length;
  if (!frames) return null;
  return {
    frames,
    fps: (1000 * frames) / times.reduce((a, b) => a + b),
    median: times[Math.ceil(frames * 0.5) - 1],
    p95: times[Math.ceil(frames * 0.95) - 1],
    p99: times[Math.ceil(frames * 0.99) - 1],
    over33: times.filter((t) => t > 1000 / 30).length,
    over50: times.filter((t) => t > 50).length,
    p90: times[Math.ceil(frames * 0.9) - 1],
    worst: times.at(-1),
    over35: times.filter((t) => t > 35).length,
  };
}
// Record the guided flight separately from the fixed-resolution E02 A/B run.
export function recorder(signal) {
  let prior = null,
    log = [],
    report;
  function finish() {
    if (log.length >= 10) {
      const summary = {};
      for (const key of new Set(log.map((r) => r.band))) {
        summary[key] = measures(log.filter((r) => r.band === key));
      }
      const total = measures(log);
      const active = log.filter((r) => r.routeTime != null);
      const seconds = active.reduce((a, r) => a + r.interval, 0) / 1000;
      const simulationFactor = seconds ? (active.at(-1).routeTime - active[0].routeTime) / seconds : null;
      report = {simulationFactor, version: 'E22', summary, total, frames: log};
      $('flightInfo').textContent = Object.entries(summary)
        .map(([k, v]) => k + '   ' + v.fps.toFixed(1) + ' FPS   ·   p90 ' + v.p90.toFixed(1) + ' ms')
        .join('\n');
      $('record').hidden = false;
    }
    prior = null;
    log = [];
  }
  document.addEventListener(
    'visibilitychange',
    () => {
      prior = null;
    },
    {signal},
  );
  $('saveFlight').onclick = () => {
    if (!report) return;
    const a = document.createElement('a');
    const url = URL.createObjectURL(new Blob([JSON.stringify(report)], {type: 'application/json'}));
    a.href = url;
    a.download = 'Earth-E22-flight.json';
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  };
  return (s, now, canvas, level, stats) => {
    if (s.plane?.stream) {
      if (log.length) finish();
      prior = null;
      return;
    }
    if (prior && now > prior.now) {
      prior.interval = now - prior.now;
      log.push(prior);
    }
    prior = null;
    if (!s.guided) {
      if (log.length) finish();
      return;
    }
    if (s.hold) return;
    prior = {
      now,
      survey: {...s.surveyStats},
      routeTime: s.routeTime,
      speed: s.clearance?.speed,
      floor: s.clearance?.reason,
      predicted: s.clearance?.predicted,
      correction: s.clearance?.correction,
      acceleration: s.clearance?.acceleration,
      cloudSeconds: s.homeTime,
      cloudPass: s.cloudPass,
      meshBytes: s.surveyStats?.mesh ?? 0,
      km: s.eyeKm,
      band: s.clearance ? 'Thoré' : sector(s.km),
      agl: s.clearance?.agl,
      margin: s.clearance?.margin,
      homeWeather: s.homeWeather,
      engine: document.querySelector('.switch .active').id,
      width: canvas.width,
      height: canvas.height,
      tier: level + 1,
      mist: stats.mist ?? null,
      mistSteps: stats.mistSteps ?? 0,
      inside: stats.inside ?? 0,
      storm: !!s.storm,
      cellSeconds: s.cellTime ?? null,
      weatherUTC: s.weatherUTC,
      decks: s.decks?.slice(),
      flow: s.flow,
      rain: stats.rain ?? 0,
      column: stats.cover ?? null,
      stormEnergy: stats.energy ?? null,
      strike: !!stats.thunder,
      clouds: $('clouds').checked,
      cumulus: $('puffs').checked,
      banks: $('banks').checked,
      beams: $('beams').checked,
      shadows: $('shadows').checked,
      fastWind: $('fastWind').checked,
      normals: $('relief').checked,
      limited: $('pace').checked,
    };
  };
}
