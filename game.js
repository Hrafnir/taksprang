const roof = (x, z, y, w, d, extra = {}) => ({ x, z, y, w, d, ...extra });

function makeCourse(id, name, platforms, items) {
  const finish = platforms[platforms.length - 1];
  const pickups = items.map(([index, type, offsetX = 0, offsetZ = 0]) => {
    const platform = platforms[index];
    return { x: platform.x + offsetX, y: platform.y + 1.15, z: platform.z + offsetZ, type };
  });
  return { id, name, platforms, pickups, finishZ: finish.z - finish.d * 0.15 };
}

export const courses = [
  makeCourse(1, 'Taklinja', [
    roof(0, 0, 0, 11.6, 17),
    roof(1.6, -18.7, 0.65, 9.4, 12),
    roof(-3.2, -34.7, 0.95, 7.8, 12.8),
    roof(-7.8, -51, 1.45, 8.8, 12.2, { checkpoint: true }),
    roof(-1.6, -67.6, 2.05, 9.3, 12.4),
    roof(5.9, -84.8, 1.25, 7.8, 13),
    roof(3.4, -102.1, 2, 8.4, 13.6),
    roof(-1, -121.5, 2.6, 12.8, 16.8, { finish: true }),
  ], [[1, 'speed'], [4, 'jump']]),
  makeCourse(2, 'Containerhavna', [
    roof(0, 0, 0, 11.8, 16),
    roof(-2.9, -17.6, 0.65, 7.2, 10.6),
    roof(-7.3, -32.3, 1.45, 6.4, 9.8),
    roof(-3.5, -46.8, 0.8, 7.2, 10, { checkpoint: true }),
    roof(3.2, -62.1, 1.7, 7.2, 12),
    roof(8, -77.3, 2.65, 6.6, 10.4),
    roof(13, -92.5, 2.1, 7.4, 10.4),
    roof(8.1, -108, 3.05, 7.8, 11.8, { checkpoint: true }),
    roof(1, -125.4, 3.65, 6.9, 13.6),
    roof(-3.5, -144, 4.1, 13, 14.6, { finish: true }),
  ], [[1, 'speed'], [4, 'jump'], [8, 'speed']]),
];

const BODY_RADIUS = 0.27;
const GRAVITY = 18.5;
const RUN_SPEED = 9.8;
const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

function overlapsRoof(x, z, platform) {
  return Math.abs(x - platform.x) <= platform.w / 2 + BODY_RADIUS
      && Math.abs(z - platform.z) <= platform.d / 2 + BODY_RADIUS;
}

function makePlayer(platform, platformIndex, collected) {
  return {
    x: platform.x, z: platform.z + platform.d * 0.32, y: platform.y,
    yaw: 0, pitch: 0, vx: 0, vy: 0, vz: 0,
    grounded: true, platformIndex, collected,
    speedTime: 0, jumpTime: 0,
  };
}

export class Game {
  constructor(level = courses[0], onEvent = () => {}) {
    this.onEvent = onEvent;
    this.reset(level);
  }

  reset(level = this.level) {
    this.level = level;
    this.elapsed = 0;
    this.falls = 0;
    this.checkpoints = 0;
    this.checkpointIndex = 0;
    this.checkpointItems = new Set();
    this.player = makePlayer(level.platforms[0], 0, new Set());
    this.startZ = this.player.z;
    this.lastRoofHeight = this.player.y;
    this.jumpBuffer = 0;
    this.coyoteTime = 0;
    this.state = 'ready';
  }

  start() {
    if (this.state !== 'ready') return;
    this.state = 'playing';
    this.onEvent('start', {});
  }

  pause() {
    if (this.state !== 'playing') return;
    this.state = 'paused';
    this.onEvent('pause', {});
  }

  resume() {
    if (this.state !== 'paused') return;
    this.state = 'playing';
    this.onEvent('resume', {});
  }

  get progress() {
    return clamp((this.startZ - this.player.z) / (this.startZ - this.level.finishZ), 0, 1);
  }

  step(dt, input = {}) {
    if (this.state !== 'playing' || !Number.isFinite(dt) || dt <= 0) return;
    const p = this.player;
    p.yaw -= input.lookX || 0;
    p.pitch = clamp(p.pitch - (input.lookY || 0), -1.35, 1.35);
    if (input.jump) this.jumpBuffer = 0.15;

    // Bound collision steps while still charging the timer for a delayed frame.
    const duration = Math.min(dt, 0.25);
    this.elapsed += dt - duration;
    const steps = Math.ceil(duration * 120);
    const slice = duration / steps;
    for (let i = 0; i < steps && this.state === 'playing'; i++) {
      this.elapsed += slice;
      this.advance(slice, clamp(input.forward || 0, -1, 1), clamp(input.strafe || 0, -1, 1));
    }
  }

  advance(dt, forward, strafe) {
    const p = this.player;
    p.speedTime = Math.max(0, p.speedTime - dt);
    p.jumpTime = Math.max(0, p.jumpTime - dt);
    this.coyoteTime = p.grounded ? 0.105 : Math.max(0, this.coyoteTime - dt);
    if (this.jumpBuffer > 0 && this.coyoteTime > 0) {
      p.vy = p.jumpTime > 0 ? 9.15 : 7.4;
      p.grounded = false;
      p.platformIndex = -1;
      this.coyoteTime = 0;
      this.jumpBuffer = 0;
      this.onEvent('jump', {});
    }
    this.jumpBuffer = Math.max(0, this.jumpBuffer - dt);

    const magnitude = Math.hypot(forward, strafe);
    const scale = (p.speedTime > 0 ? 13 : RUN_SPEED) / Math.max(1, magnitude);
    const sin = Math.sin(p.yaw), cos = Math.cos(p.yaw);
    const goalX = (strafe * cos - forward * sin) * scale;
    const goalZ = (-forward * cos - strafe * sin) * scale;
    const changeX = goalX - p.vx, changeZ = goalZ - p.vz;
    const acceleration = p.grounded ? 48 : (magnitude ? 17 : 2);
    const blend = Math.min(1, (acceleration * dt) / (Math.hypot(changeX, changeZ) || 1));
    p.vx += changeX * blend;
    p.vz += changeZ * blend;

    const oldX = p.x, oldY = p.y, oldZ = p.z;
    p.x += p.vx * dt;
    p.z += p.vz * dt;
    p.vy -= GRAVITY * dt;
    p.y += p.vy * dt;
    const wasGrounded = p.grounded;
    p.grounded = false;
    p.platformIndex = -1;
    for (const [i, platform] of this.level.platforms.entries()) {
      if (!overlapsRoof(p.x, p.z, platform)) continue;
      if (oldY >= platform.y - 0.001 && p.y <= platform.y && p.vy <= 0) {
        p.y = platform.y;
        p.vy = 0;
        p.grounded = true;
        p.platformIndex = i;
        this.lastRoofHeight = p.y;
        if (!wasGrounded) this.onEvent('land', { index: i });
      } else if (Math.max(oldY, p.y) < platform.y) {
        // Block the vertical building faces and preserve tangential movement.
        if (Math.abs(oldX - platform.x) > platform.w / 2 + BODY_RADIUS) {
          p.x = oldX;
          p.vx = 0;
        }
        if (Math.abs(oldZ - platform.z) > platform.d / 2 + BODY_RADIUS) {
          p.z = oldZ;
          p.vz = 0;
        }
      }
    }

    if (p.y < this.lastRoofHeight - 6) {
      this.respawn();
      return;
    }
    this.collectPickups();
    const floor = this.level.platforms[p.platformIndex];
    if (floor?.checkpoint && p.platformIndex > this.checkpointIndex) {
      this.checkpointIndex = p.platformIndex;
      this.checkpointItems = new Set(p.collected);
      this.checkpoints++;
      this.onEvent('checkpoint', { index: p.platformIndex, count: this.checkpoints });
    }
    if (floor?.finish && p.z <= this.level.finishZ) {
      this.state = 'finished';
      this.onEvent('finish', { time: this.elapsed });
    }
  }

  collectPickups() {
    const p = this.player;
    this.level.pickups.forEach((item, index) => {
      if (p.collected.has(index)) return;
      if (Math.hypot(p.x - item.x, p.z - item.z) > 1.45 || Math.abs(p.y + 0.95 - item.y) > 1.5) return;
      const duration = item.type === 'speed' ? 4 : 5;
      p[item.type === 'speed' ? 'speedTime' : 'jumpTime'] = duration;
      p.collected.add(index);
      this.onEvent('pickup', { type: item.type, index, duration });
    });
  }

  respawn() {
    this.falls++;
    const platform = this.level.platforms[this.checkpointIndex];
    this.player = makePlayer(platform, this.checkpointIndex, new Set(this.checkpointItems));
    this.jumpBuffer = 0;
    this.coyoteTime = 0;
    this.lastRoofHeight = platform.y;
    this.onEvent('fall', { count: this.falls });
  }
}
