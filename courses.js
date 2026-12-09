// X points across the lane. Z decreases along the run. Each gap is measured
// from the preceding roof's far edge to this roof's near edge, in metres.
function roof(x, y, w, d, gap = 0, flags = {}) {
  return { x, y, w, d, gap, ...flags };
}

function obstacle(type, platformIndex, along = 0, side = 0) {
  return { type, platformIndex, along, side };
}

function makeCourse(id, name, roofs, items, barriers) {
  let farEdge = 0;
  const platforms = roofs.map(({ gap, ...p }, i) => {
    const z = i === 0 ? 0 : farEdge - gap - p.d / 2;
    farEdge = z - p.d / 2;
    return { ...p, z };
  });
  const pickups = items.map(([index, type, along = 0]) => {
    const p = platforms[index];
    return { x: p.x, y: p.y + 1.15, z: p.z + along, type };
  });
  const obstacles = barriers.map(({ type, platformIndex, along, side }) => {
    const p = platforms[platformIndex];
    // Full-width structures slightly overhang both parapets. An offset block
    // occupies the centerline and leaves a wide, walkable lane on one side.
    const w = type === 'block' ? p.w * .64 : p.w + .75;
    const x = p.x + (type === 'block' ? side * (p.w - w) / 2 : 0);
    const dimensions = {
      wall: [2.65, 1.65], hurdle: [.82, .65], block: [3.25, 3.25], gate: [2.5, 1.7],
    };
    const [h, d] = dimensions[type];
    const y = p.y + (type === 'gate' ? 1.08 : 0);
    return { type, x, z: p.z + along, y, w, d, h, platformIndex };
  });
  const end = platforms.at(-1);
  return { id, name, platforms, pickups, obstacles, finishZ: end.z - end.d * .20 };
}

export const courses = [
  makeCourse(1, 'Taklinja', [
    roof(0,     0,    11.6, 29),
    roof(1.6,    .65, 10.4, 15, 3.4),
    roof(-3.2,   .95, 10.4, 24, 3.7),
    roof(-7.8,  1.45, 11.2, 23, 3.6, { checkpoint: true }),
    roof(-4.8, -3.65, 12.4, 24, 2.1, { dropLanding: true }),
    roof(1.5,  -3.35, 10.6, 25, 3.4),
    roof(3.4,  -2.95, 10.0, 24, 3.6),
    roof(-1,   -2.55, 12.8, 18, 3.7, { finish: true }),
  ], [[1,'speed'], [4,'jump']], [
    obstacle('wall', 0, .5),
    obstacle('hurdle', 2),
    obstacle('block', 3, -.7, -1),
    obstacle('gate', 5),
    obstacle('hurdle', 6),
  ]),
  makeCourse(2, 'Containerhavna', [
    roof(0,     0,    11.8, 28),
    roof(-2.9,   .65,  9.6, 25, 3.8),
    roof(-7.3,  1.45,  8.4, 23, 4.0),
    roof(-3.5,   .8,   8.6, 25, 3.8, { checkpoint: true }),
    roof(3.2,   1.7,  10.0, 30, 3.9),
    roof(8,     2.65,  9.0, 22, 3.9),
    roof(12,    2.1,   9.0, 25, 3.9),
    roof(8.1,   3.05,  9.4, 19, 4.0, { checkpoint: true }),
    roof(4.5,  -2.25, 11.0, 23, 2.2, { dropLanding: true }),
    roof(-1,   -1.8,  13.0, 30, 3.8, { finish: true }),
  ], [[1,'speed',6], [4,'jump',7], [8,'speed']], [
    obstacle('wall', 0),
    obstacle('block', 1, -2, 1),
    obstacle('hurdle', 2),
    obstacle('gate', 3, -.6),
    obstacle('wall', 4, -1.5),
    obstacle('block', 5, 0, -1),
    obstacle('gate', 6),
    obstacle('hurdle', 9, 4),
  ]),
];
