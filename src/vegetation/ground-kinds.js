// What a ground scatter can strew besides blades: small plants, litter and stones, each built in code from a few triangles.
// A kind is (random) => {position, color, sway}: triangles in metres around its root (y up), one linear colour per corner,
// and the share of the wind it takes (0 for what lies on the ground). random() gives 0 to 1.
const TURN = Math.PI * 2;
const shade = ([r, g, b], by) => [r * by, g * by, b * by];
const LEAF = [.13, .27, .06], LEAF_LIGHT = [.2, .36, .09], STRAW = [.55, .45, .2], PETAL = [.86, .86, .8], GOLD = [.85, .6, .05];
const DEAD = [[.3, .17, .06], [.42, .26, .08], [.36, .12, .04]], ROCK = [.42, .4, .36];

function builder(coarse = false) {
  const position = [], color = [];
  const tri = (a, b, c, tint) => { position.push(...a, ...b, ...c); for (let i = 0; i < 3; i++) color.push(...tint); };
  return {position, color, tri, coarse};
}
// A point `out` m from a root along a bearing and `up` m over it.
const at = ([x, y, z], yaw, out, up) => [x + Math.cos(yaw) * out, y + up, z + Math.sin(yaw) * out];
// A leaf from a root along a bearing: widest half way, where it stands `rise` m high, down to `tipRise` at its tip.
function leaf(b, root, yaw, length, width, rise, tipRise, tint) {
  const mid = at(root, yaw, length / 2, rise), tip = at(root, yaw, length, tipRise);
  const sx = -Math.sin(yaw) * width / 2, sz = Math.cos(yaw) * width / 2;
  const left = [mid[0] - sx, mid[1], mid[2] - sz], right = [mid[0] + sx, mid[1], mid[2] + sz];
  if (b.coarse) {
    // At distance one broader triangle has the diamond's projected plan area and centroid.
    // The base is a quarter of the way along, so the width is divided by the remaining three quarters.
    const base = at(root, yaw, length / 4, rise), span = 4 / 3;
    b.tri([base[0] - sx * span, base[1], base[2] - sz * span], tip,
      [base[0] + sx * span, base[1], base[2] + sz * span], shade(tint, (1 + 1.15) / 2));
    return;
  }
  b.tri(root, left, right, tint);
  b.tri(left, tip, right, shade(tint, 1.15));
}
// A stalk as one thin triangle from the ground to its top.
function stalk(b, root, top, width, tint) {
  b.tri([root[0] - width / 2, root[1], root[2]], [root[0] + width / 2, root[1], root[2]], top, tint);
}

// A distant flower is a folded patch of petal colour on the same stem.
function flowerTip(b, top, radius, tint, sway) {
  const rim = i => at(top, i * TURN / 4, radius, i % 2 ? radius / 3 : 0);
  b.tri(rim(0), rim(1), rim(2), tint);
  b.tri(rim(0), rim(2), rim(3), tint);
  return {...b, sway};
}

export const GROUND_KINDS = Object.freeze({
  // A grass stem gone to seed: taller than the blades, with a straw ear.
  seedStalk(random) {
    const b = builder(), height = .5 + .35 * random(), top = at([0, 0, 0], random() * TURN, .05 + .08 * random(), height);
    stalk(b, [0, 0, 0], top, .008, shade(STRAW, .8));
    const foot = [top[0], top[1] - .16 * height, top[2]], belly = top[1] - .08 * height;
    b.tri(foot, [top[0] + .011, belly, top[2]], [top[0] - .011, belly, top[2]], STRAW);
    b.tri([top[0] + .011, belly, top[2]], top, [top[0] - .011, belly, top[2]], shade(STRAW, 1.2));
    return {...b, sway: 1};
  },
  daisy(random, tips = false) {
    const b = builder(), top = at([0, 0, 0], random() * TURN, .02, .13 + .1 * random());
    stalk(b, [0, 0, 0], top, .006, LEAF);
    if (tips) {
      random(); random(); // two basal leaves
      return flowerTip(b, top, .03, PETAL, .7);
    }
    for (let k = 0; k < 7; k++) leaf(b, top, k * TURN / 7, .035, .018, .004, -.002, PETAL);
    for (let k = 0; k < 3; k++) b.tri([top[0], top[1] + .006, top[2]], at(top, k * TURN / 3, .012, .004), at(top, (k + 1) * TURN / 3, .012, .004), GOLD);
    for (let k = 0; k < 2; k++) leaf(b, [0, 0, 0], random() * TURN, .07, .025, .02, .012, LEAF);
    return {...b, sway: .7};
  },
  dandelion(random, tips = false) {
    const b = builder(), turn = random() * TURN, top = at([0, 0, 0], turn, .015, .12 + .08 * random());
    if (tips) {
      for (let k = 0; k < 6; k++) random(); // six basal leaves
      stalk(b, [0, 0, 0], top, .006, LEAF_LIGHT);
      return flowerTip(b, top, .021, GOLD, .6);
    }
    for (let k = 0; k < 6; k++) leaf(b, [0, 0, 0], turn + k * TURN / 6, .1 + .04 * random(), .03, .02, .008, LEAF);
    stalk(b, [0, 0, 0], top, .006, LEAF_LIGHT);
    for (let k = 0; k < 6; k++) leaf(b, top, k * TURN / 6, .022, .016, .006, .002, GOLD);
    return {...b, sway: .6};
  },
  clover(random, coarse = false) {
    const b = builder(coarse);
    for (let stem = 0; stem < 5; stem++) {
      const root = at([0, 0, 0], random() * TURN, .07 * random(), 0), top = at(root, random() * TURN, .01, .05 + .04 * random());
      stalk(b, root, top, .004, LEAF);
      for (let k = 0; k < 3; k++) leaf(b, top, k * TURN / 3, .022, .02, .002, 0, LEAF_LIGHT);
    }
    return {...b, sway: .4};
  },
  // Arching fronds for the floor of a wood.
  fern(random) {
    const b = builder(), turn = random() * TURN;
    for (let k = 0; k < 6; k++) leaf(b, [0, 0, 0], turn + (k + .3 * random()) * TURN / 6, .35 + .15 * random(), .09, .22, .1, shade(LEAF, .6 + .25 * random()));
    return {...b, sway: .5};
  },
  // A few dead leaves lying on the ground.
  leafLitter(random, coarse = false) {
    const b = builder(coarse);
    for (let k = 0; k < 4; k++) {
      const root = at([0, 0, 0], random() * TURN, .25 * random(), .004 + .01 * random());
      leaf(b, root, random() * TURN, .06 + .03 * random(), .04, .004, .012 * random(), DEAD[Math.floor(random() * DEAD.length)]);
    }
    return {...b, sway: 0};
  },
  // A stone half sunk into the ground: a flattened, uneven eight-sided lump.
  stone(random) {
    const b = builder(), radius = .04 + .1 * random(), rise = radius * (.35 + .3 * random()), turn = random() * TURN;
    const rim = Array.from({length: 4}, (_, k) => at([0, 0, 0], turn + k * TURN / 4, radius * (.7 + .5 * random()), rise * .2));
    const top = [0, rise, 0], bottom = [0, -rise * .4, 0];
    for (let k = 0; k < 4; k++) {
      const tint = shade(ROCK, .8 + .35 * random());
      b.tri(top, rim[(k + 1) % 4], rim[k], tint);
      b.tri(bottom, rim[k], rim[(k + 1) % 4], shade(tint, .7));
    }
    return {...b, sway: 0};
  },
});
