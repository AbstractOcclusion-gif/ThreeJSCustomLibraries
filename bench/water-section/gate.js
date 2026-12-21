// The gated pipe of the page and the goal it serves: a plate on the bank opens the pipe while the critter stands on
// it, the pipe fills the cistern, and the library's puzzle is solved when the cistern holds its line for a while.
// What is drawn here is markers only: the pipe on the cut, the plate, the line to reach.
import * as THREE from 'three';
import {createPuzzle, createConditionRule} from '../../src/puzzle/index.js';
import {SECTION, CISTERN, PIPE, PLATE, groundAt} from './scene.js';

const GOAL_HOLD_SECONDS = 3;
// Markers, m: the pipe's drawn thickness, the plate's, how far they stand out of the cut, how near its top the
// critter's underside must be to press the plate.
const MARK = Object.freeze({pipe: .14, plate: .06, proud: .02, press: .12});
const COLORS = Object.freeze({shut: 0x5a4632, open: 0x4fb3c8, plate: 0x9a8f7c, pressed: 0xf1c45a, goal: 0xf1c45a, solved: 0x7ddc7a});

// pipe: the water-section pipe. cistern: its basin. critter: {mesh, settings: {radius}}. state: {gate} (0..1, the
// panel's own opening). Returns {puzzle, pressed, update(dt), dispose()}.
export function createGate({scene, pipe, cistern, critter, state}) {
  const front = SECTION.z[1] + MARK.proud, depth = SECTION.z[1] - SECTION.z[0];
  const box = (width, height, deep, color) => new THREE.Mesh(new THREE.BoxGeometry(width, height, deep), new THREE.MeshStandardMaterial({color, roughness: .7}));
  const tube = box(PIPE.x[1] - PIPE.x[0], MARK.pipe, MARK.proud, COLORS.shut);
  tube.position.set((PIPE.x[0] + PIPE.x[1]) / 2, PIPE.height, front);
  const plateX = (PLATE.x[0] + PLATE.x[1]) / 2, plateTop = groundAt(plateX) + MARK.plate;
  const plate = box(PLATE.x[1] - PLATE.x[0], MARK.plate, depth, COLORS.plate);
  plate.position.set(plateX, plateTop - MARK.plate / 2, (SECTION.z[0] + SECTION.z[1]) / 2);
  plate.rotation.z = Math.atan2(groundAt(PLATE.x[1]) - groundAt(PLATE.x[0]), PLATE.x[1] - PLATE.x[0]);   // it lies on the bank
  const line = box(CISTERN.x[1] - CISTERN.x[0], MARK.proud, MARK.proud, COLORS.goal);
  line.position.set((CISTERN.x[0] + CISTERN.x[1]) / 2, CISTERN.goal, front);
  const marks = [tube, plate, line];
  scene.add(...marks);
  const puzzle = createPuzzle({id: 'fill-cistern', rule: createConditionRule({test: ({level}) => level >= CISTERN.goal, holdSeconds: GOAL_HOLD_SECONDS})});
  let pressed = false;

  return {
    puzzle,
    get pressed() { return pressed; },
    update(dt) {
      const {x, y} = critter.mesh.position, under = y - critter.settings.radius;
      pressed = x >= PLATE.x[0] && x <= PLATE.x[1] && Math.abs(under - groundAt(x)) < MARK.press + MARK.plate;
      pipe.open = Math.max(state.gate, Number(pressed));
      puzzle.observe({level: cistern.level}, dt);
      tube.material.color.set(pipe.open > 0 ? COLORS.open : COLORS.shut);
      plate.material.color.set(pressed ? COLORS.pressed : COLORS.plate);
      line.material.color.set(puzzle.solved ? COLORS.solved : COLORS.goal);
    },
    dispose() { puzzle.dispose(); for (const mark of marks) { scene.remove(mark); mark.geometry.dispose(); mark.material.dispose(); } },
  };
}
