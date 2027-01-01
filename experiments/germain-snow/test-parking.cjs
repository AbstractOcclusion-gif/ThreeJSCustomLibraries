// Run with node --test test-parking.cjs. Use the same snippet as the offline drive.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const source = fs.readFileSync(path.join(__dirname, 'parking.js'), 'utf8');

function attempt({x = -15, z = 14, heading = 0, speed = 0, frames = 60} = {}) {
  const elements = {};
  const document = {getElementById(id) {
    return elements[id] ??= {classList: {add() {}, remove() {}}};
  }};
  const context = {document, E: {position: {x,z}, heading, speed}, G: false, IA: false};
  vm.runInNewContext(source, context);
  context.practice(true);
  for (let frame = 1; frame <= frames; frame++) context.guideCar(1/60, frame*1000/60);
  return elements.guidance.textContent;
}

test('either bay accepts a stopped car in either direction', () => {
  for (const x of [-15, -12]) {
    for (const heading of [0, Math.PI]) assert.match(attempt({x, heading}), /^Parked/);
  }
});

test('reject moving, misaligned, out of bounds and short stops', () => {
  for (const state of [{speed: 1}, {heading: 0.3}, {x: -14}, {z: 15}, {frames: 30}]) {
    assert.doesNotMatch(attempt(state), /^Parked/);
  }
});
