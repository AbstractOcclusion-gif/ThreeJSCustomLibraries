// The other drivers: one of the track tool's drivers per rival car, with what a driver alone does not know: the cars
// around it. A rival closing on a car in its line moves to the free side of it, and one that has stopped making
// ground is put back on the road.
import {createTrackDriver} from '../../src/track/index.js';
import {RIVALS, RIVAL_CAR, STUCK} from './settings.js';

const PASS = {ahead: 28, beside: 3.2, room: 3};   // m: how far ahead a car is seen, how close across counts as in the way, and the gap left when passing it

// entries: [{car, racer}] of the rivals, in grid order. half: m from the centre line to the edge of the road.
export function createRivals({route, entries, half}) {
 const drivers = entries.map(({car, racer}, index) => {
  const style = RIVALS[index % RIVALS.length];
  return {car, racer, style, driver: createTrackDriver({route, ...RIVAL_CAR, ...style}), mark: 0, waited: 0};
 });
 const state = {x: 0, z: 0, heading: 0, speed: 0};
 return {
  // The vehicle input of a car's driver for this step. field: every racer of the race, for the traffic.
  drive(entry, field) {
   const {car, racer, driver, style} = entry;
   let lane = style.lane;
   for (const other of field) {
    const gap = other.progress - racer.progress;
    if (other === racer || gap <= 0 || gap > PASS.ahead || Math.abs(other.lateral - racer.lateral) > PASS.beside) continue;
    const side = other.lateral > 0 ? -1 : 1;
    lane = Math.max(-half + PASS.room, Math.min(half - PASS.room, other.lateral + side * PASS.room));
   }
   driver.settings.lane = lane;
   state.x = car.position.x; state.z = car.position.z; state.heading = car.heading; state.speed = car.speed;
   return driver.drive(state, racer.distance);
  },
  entries: drivers,
  // After a step of dt s: the rivals that have stopped making ground, for the host to put back.
  stuck(dt) {
   const found = [];
   for (const entry of drivers) {
    if (Math.abs(entry.racer.progress - entry.mark) > STUCK.distance) { entry.mark = entry.racer.progress; entry.waited = 0; }
    else if ((entry.waited += dt) >= STUCK.seconds) { entry.waited = 0; found.push(entry); }
   }
   return found;
  },
  reset() { for (const entry of drivers) { entry.mark = entry.racer.progress; entry.waited = 0; } },
 };
}
