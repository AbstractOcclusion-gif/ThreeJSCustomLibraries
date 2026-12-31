// A race on a route: who is where, on which lap, in which place, and what time each lap took. The host says where
// each racer is (track) once a step and listens to what happens (subscribe); the race moves nothing and draws
// nothing. On a circuit a race is `laps` long; on a stage it runs once, from the start to the end of the route.
export const RACE_DEFAULTS = Object.freeze({
  laps: 3,               // of a circuit
  sectors: 3,            // split times per lap
  halfWidth: 6,          // m from the centre line to the edge of the road
  offMargin: 4,          // m past that edge before a racer has left the road
  offDrop: 5,            // m under the road surface before it has fallen off it
  offSeconds: 1.2,       // s off the road before the host is told
  wrongWaySpeed: 2,      // m/s back along the road that counts as going the wrong way
  wrongWaySeconds: 1.5,  // s of it before the host is told
  gridBack: 8,           // m from the start line to the first row of the grid
  gridRow: 9,            // m between two rows
  gridLane: 2.4,         // m from the centre line to each of the two columns
  runOff: 90,            // m of road a stage keeps past its finish line, to stop on
});
export const RACE_STATES = Object.freeze({grid: 'grid', running: 'running', finished: 'finished'});

export function createRace({route, ...options} = {}) {
  if (typeof route?.locate !== 'function') throw TypeError('A race needs a route');
  const unknown = Object.keys(options).filter(key => !(key in RACE_DEFAULTS));
  if (unknown.length) throw Error('Unknown race option: ' + unknown.join(', '));
  const o = {...RACE_DEFAULTS, ...options};
  for (const [key, value] of Object.entries(o)) if (!Number.isFinite(value) || value < 0) throw RangeError(`Invalid race setting: ${key}`);
  if (!Number.isInteger(o.laps) || o.laps < 1 || !Number.isInteger(o.sectors) || o.sectors < 1) throw RangeError('A race has whole laps and sectors, one or more');
  const laps = route.closed ? o.laps : 1;
  const racers = [], listeners = new Set(), found = {}, frame = {position: {}, tangent: {}, left: {}, up: {}};
  const tell = event => { for (const listener of listeners) listener(Object.freeze(event)); };
  // A stage starts a grid's length in, so the whole grid stands on the road.
  const startLine = () => route.closed ? 0 : o.gridBack + o.gridRow * Math.ceil(racers.length / 2);
  // A lap: once round a circuit; on a stage, from the start line to the finish line, a run-off short of the road's end.
  const lapLength = () => route.closed ? route.length : route.length - startLine() - o.runOff;
  if (!route.closed && !(route.length > o.runOff + o.gridBack + o.gridRow)) throw RangeError('The road of a stage is shorter than its grid and run-off');
  let state = RACE_STATES.grid, time = 0;

  const race = {
    racers, laps, route,
    get state() { return state; },
    get time() { return time; },   // s since the start
    // listener(event): 'track:sector' {racer, lap, sector, time}, 'track:lap' {racer, lap, time, best}, 'track:finish'
    // {racer, time, place}, 'track:off' {racer}, 'track:wrongway' {racer, on}. Returns unsubscribe.
    subscribe(listener) { listeners.add(listener); return () => listeners.delete(listener); },
    // A racer, in the grid order they are added in. Its fields are read by the host; the race writes them.
    add(id) {
      if (state !== RACE_STATES.grid) throw Error('Racers join before the start');
      const racer = {id, slot: racers.length, distance: 0, lateral: 0, height: 0, progress: 0, lap: 1, sector: 0, lapStart: 0, lapTimes: [], best: null,
        finished: false, time: null, place: racers.length + 1, off: false, wrongWay: false, safe: 0, offFor: 0, backFor: 0, moved: 0};
      racers.push(racer);
      return racer;
    },
    // Where a racer stands before the start: {x, y, z (on the road surface), heading, distance}. Two columns, the
    // first racer nearest the line.
    gridSlot(racer, out = {}) {
      const row = Math.floor(racer.slot / 2), distance = startLine() - o.gridBack - row * o.gridRow;
      return race.place(distance, racer.slot % 2 ? -o.gridLane : o.gridLane, out);
    },
    // A place on the road: `lateral` m to the left of its centre at `distance`.
    place(distance, lateral = 0, out = {}) {
      route.frame(distance, frame);
      out.x = frame.position.x + frame.left.x * lateral; out.y = frame.position.y + frame.left.y * lateral; out.z = frame.position.z + frame.left.z * lateral;
      out.heading = Math.atan2(frame.tangent.x, frame.tangent.z);
      out.distance = frame.distance;
      return out;
    },
    // Puts every racer on its grid slot's distance; the host has set the cars there.
    line() {
      for (const racer of racers) {
        const row = Math.floor(racer.slot / 2), back = o.gridBack + row * o.gridRow;
        racer.distance = route.wrap(startLine() - back); racer.progress = -back; racer.safe = racer.distance;
      }
    },
    start() {
      if (state !== RACE_STATES.grid) throw Error('The race has started');
      race.line();
      state = RACE_STATES.running; time = 0;
    },
    // Where a racer is now, in the world. Call it for each racer, then update(dt), once a step.
    track(racer, x, y, z) {
      route.locate(x, y, z, racer.distance, found);
      let moved = found.distance - racer.distance;
      if (route.closed) moved = ((moved + route.length / 2) % route.length + route.length) % route.length - route.length / 2;
      racer.moved = moved;
      racer.distance = found.distance; racer.lateral = found.lateral; racer.height = found.height;
      if (state === RACE_STATES.running && !racer.finished) racer.progress += moved;
    },
    update(dt) {
      if (state !== RACE_STATES.running) return;
      time += dt;
      const length = lapLength(), total = laps * length, sectorLength = length / o.sectors;
      for (const racer of racers) {
        if (racer.finished) continue;
        const outside = Math.abs(racer.lateral) > o.halfWidth + o.offMargin || racer.height < -o.offDrop;
        racer.offFor = outside ? racer.offFor + dt : 0;
        if (!outside && Math.abs(racer.lateral) <= o.halfWidth) racer.safe = racer.distance;
        if (racer.offFor >= o.offSeconds && !racer.off) { racer.off = true; tell({type: 'track:off', racer}); }
        if (!outside) racer.off = false;
        racer.backFor = dt > 0 && racer.moved / dt < -o.wrongWaySpeed ? racer.backFor + dt : 0;
        const wrong = racer.backFor >= o.wrongWaySeconds;
        if (wrong !== racer.wrongWay) { racer.wrongWay = wrong; tell({type: 'track:wrongway', racer, on: wrong}); }
        // Sectors and laps, as the progress crosses them.
        const done = Math.max(0, racer.progress), lap = Math.min(laps, Math.floor(done / length) + 1);
        const sector = done >= total ? 0 : Math.floor((done - (lap - 1) * length) / sectorLength);
        if (done >= total || lap > racer.lap) {
          const lapTime = time - racer.lapStart;
          racer.lapTimes.push(lapTime); racer.best = Math.min(racer.best ?? Infinity, lapTime); racer.lapStart = time;
          tell({type: 'track:lap', racer, lap: racer.lap, time: lapTime, best: racer.best});
        } else if (sector > racer.sector) tell({type: 'track:sector', racer, lap, sector, time: time - racer.lapStart});
        racer.lap = lap; racer.sector = sector;
        if (done >= total) {
          racer.finished = true; racer.time = time;
          racer.place = racers.filter(other => other.finished).length;
          tell({type: 'track:finish', racer, time, place: racer.place});
        }
      }
      // Places: those who finished keep theirs; the others follow by progress.
      const running = racers.filter(racer => !racer.finished).sort((a, b) => b.progress - a.progress), ahead = racers.length - running.length;
      running.forEach((racer, index) => { racer.place = ahead + index + 1; });
      if (!running.length) state = RACE_STATES.finished;
    },
    // Where to put back a racer that left the road: the centre of the road where it was last on it.
    rescue(racer, out = {}) { return race.place(racer.safe, 0, out); },
    // Back to the grid, for another race with the same racers.
    reset() {
      state = RACE_STATES.grid; time = 0;
      for (const racer of racers) Object.assign(racer, {lap: 1, sector: 0, lapStart: 0, lapTimes: [], best: null, finished: false, time: null,
        place: racer.slot + 1, off: false, wrongWay: false, offFor: 0, backFor: 0, moved: 0});
      race.line();
    },
  };
  return race;
}
