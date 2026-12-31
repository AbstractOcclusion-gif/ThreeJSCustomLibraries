import test from 'node:test';
import assert from 'node:assert/strict';
import {SimWindow} from '../../src/water/ocean/sim-window.js';

// Counts the passes of a window: enough of a renderer for createPass and createRenderScope.
function countingWindow() {
  const renderer = {passes: 0, autoClear: true, extensions: {has: () => true}, setRenderTarget() {}, getRenderTarget: () => null, getActiveCubeFace: () => 0, getActiveMipmapLevel: () => 0,
    clear() {}, render() { this.passes++; }, setClearColor() {}, getClearColor: color => color, getClearAlpha: () => 1, getScissorTest: () => false, setScissorTest() {},
    getViewport: v => v, setViewport() {}, getScissor: v => v, setScissor() {}, xr: {enabled: false}, shadowMap: {autoUpdate: true}, state: {}};
  const window = new SimWindow(renderer);
  const passes = work => { renderer.passes = 0; work(); return renderer.passes; };
  return {window, passes};
}

test('still water costs no pass, and a drop, a sphere, a mover or foam from outside wakes it', () => {
  const wakes = {
    drop: window => window.addDrop(0, 0, 1, .1),
    sphere: window => window.addSphere(0, 0, 0, .1, 0, 0, 1, 1, 1, 0, 1 / 60),
    mover: window => { window.obstacles.uObstacleOn.value = 1; },
    foam: window => window.disturb(),
  };
  for (const [name, wake] of Object.entries(wakes)) {
    const {window, passes} = countingWindow();
    window.track(0, 0);
    assert.equal(passes(() => window.update(1 / 30)), 0, 'still');
    assert.equal(passes(() => window.track(5, 0)), 1, 'only the foam that lasts follows the window');
    wake(window);
    assert.ok(passes(() => window.update(1 / 30)) > 0, name);
    assert.ok(passes(() => window.update(1 / 30)) > 0, `${name}, a frame later`);
    assert.equal(passes(() => window.track(9, 0)), 2);
    window.dispose();
  }
});
