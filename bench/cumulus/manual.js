import * as THREE from 'three';
import {FlyControls} from 'three/addons/controls/FlyControls.js';
import {createTouchControls} from '../kit/touch-controls.js';
const SPEED = 145,
  CLIMB = 122,
  MIN_HEIGHT = 12;
export function createPilot(renderer, camera, panel, signal) {
  const $ = (id) => document.getElementById(id);
  const touch = createTouchControls({
    onPress() {},
    onRelease() {},
    force: new URLSearchParams(location.search).has('touch'),
  });
  const flight = new FlyControls(camera, renderer.domElement);
  flight.movementSpeed = SPEED;
  flight.rollSpeed = 0.7;
  flight.dragToLook = true;
  let free = false;
  let lift = 0,
    aim = null;
  for (const [id, direction] of [
    ['ascend', 1],
    ['descend', -1],
  ]) {
    const btn = $(id);
    btn.onpointerdown = (e) => {
      btn.setPointerCapture(e.pointerId);
      lift = direction;
    };
    btn.onpointerup =
      btn.onpointercancel =
      btn.onlostpointercapture =
        () => {
          if (lift === direction) lift = 0;
        };
  }
  const canvas = renderer.domElement;
  canvas.style.touchAction = 'none';
  const lookAngles = new THREE.Euler(0, 0, 0, 'YXZ');
  canvas.addEventListener(
    'pointerdown',
    (e) => {
      if (!panel.classList.contains('closed')) {
        panel.classList.add('closed');
        $('settings').setAttribute('aria-pressed', 'false');
        e.stopImmediatePropagation();
        return;
      }
      if (!free) return;
      e.stopImmediatePropagation();
      canvas.setPointerCapture(e.pointerId);
      aim = {x: e.clientX, y: e.clientY, id: e.pointerId};
    },
    {capture: true, signal},
  );
  canvas.addEventListener(
    'pointermove',
    (e) => {
      if (e.pointerId !== aim?.id || !free) return;
      e.stopImmediatePropagation();
      lookAngles.setFromQuaternion(camera.quaternion, 'YXZ');
      const rate = 1.5 / innerHeight;
      lookAngles.y -= (e.clientX - aim.x) * rate;
      lookAngles.x = THREE.MathUtils.clamp(lookAngles.x - (e.clientY - aim.y) * rate, -1.54, 1.54);
      lookAngles.z = 0;
      camera.quaternion.setFromEuler(lookAngles);
      aim.x = e.clientX;
      aim.y = e.clientY;
    },
    {capture: true, signal},
  );
  for (const event of ['pointerup', 'pointercancel', 'lostpointercapture'])
    canvas.addEventListener(
      event,
      (e) => {
        if (free) e.stopImmediatePropagation();
        if (e.pointerId === aim?.id) aim = null;
      },
      {capture: true, signal},
    );
  window.addEventListener(
    'blur',
    () => {
      lift = 0;
      aim = null;
    },
    {signal},
  );
  canvas.addEventListener(
    'click',
    () => {
      if (!free) document.body.classList.toggle('cinema');
    },
    {signal},
  );

  return {
    touch: touch.active,
    get free() {
      return free;
    },
    set free(on) {
      free = on;
      lift = 0;
      aim = null;
      document.body.classList.toggle('manual', free);
    },
    update(dt) {
      camera.position.y += lift * dt * CLIMB;
      flight.update(dt);
      if (touch.active) {
        camera.translateX(-touch.move.x * SPEED * dt);
        camera.translateZ(-touch.move.y * SPEED * dt);
      }
      camera.position.y = Math.max(MIN_HEIGHT, camera.position.y);
    },
    dispose() {
      flight.dispose();
      touch.dispose();
    },
  };
}
