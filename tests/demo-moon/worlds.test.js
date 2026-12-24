import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createWorlds} from '../../bench/demo-moon/worlds.js';

// A veil that remembers whether it is shut, and a page that says when it has drawn.
function page() {
  const log = [], veil = {style: {}, shut: false, classList: {toggle: (name, on) => { veil.shut = on; log.push(on ? 'shut' : 'open'); }, remove: () => { veil.shut = false; }}};
  const worlds = createWorlds({veil, fade: 1, enter: () => log.push('enter'), leave: () => log.push('leave')});
  return {log, veil, worlds};
}
const soon = () => new Promise(done => setTimeout(done, 10));

test('the world changes under a shut veil, which lifts only once the new world is drawn', async () => {
  const {log, veil, worlds} = page(), trip = worlds.enter();
  await soon();
  assert.deepEqual(log, ['shut', 'enter']);
  assert.ok(worlds.inside && worlds.busy && veil.shut);
  worlds.drawn();
  await trip;
  assert.deepEqual(log, ['shut', 'enter', 'open']);
  assert.ok(worlds.inside && !worlds.busy);
});
test('a second ask during a switch, or for the world on show, does nothing', async () => {
  const {log, worlds} = page(), trip = worlds.enter();
  await worlds.leave();
  await worlds.enter();
  await soon();
  worlds.drawn();
  await trip;
  await worlds.enter();
  assert.deepEqual(log, ['shut', 'enter', 'open']);
  const back = worlds.leave();
  await soon();
  worlds.drawn();
  await back;
  assert.deepEqual(log.slice(3), ['shut', 'leave', 'open']);
  assert.equal(worlds.inside, false);
});
test('in the lift the world changes at once, with no veil', async () => {
  const {log, veil, worlds} = page(), trip = worlds.enter(null);
  assert.deepEqual(log, ['enter']);
  assert.ok(worlds.inside && worlds.busy && !veil.shut);
  worlds.drawn();
  await trip;
  assert.deepEqual(log, ['enter']);
});
test('a veil takes the length it is asked for', async () => {
  const {veil, worlds} = page(), trip = worlds.enter(7);
  assert.equal(veil.style.transitionDuration, '7ms');
  await soon();
  worlds.drawn();
  await trip;
  const back = worlds.leave();
  assert.equal(veil.style.transitionDuration, '1ms');
  await soon();
  worlds.drawn();
  await back;
});
test('a world that fails to come on show lifts the veil and says so', async () => {
  const veil = {style: {}, shut: false, classList: {toggle: (name, on) => { veil.shut = on; }, remove: () => { veil.shut = false; }}};
  const worlds = createWorlds({veil, fade: 1, enter: () => { throw Error('no shader'); }, leave: () => {}});
  await assert.rejects(worlds.enter(), /no shader/);
  assert.ok(!veil.shut && !worlds.busy);
});
