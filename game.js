export { courses } from './courses.js';
import { courses } from './courses.js';

const BODY_RADIUS = 0.27;
const STAND_HEIGHT = 1.72;
const ROLL_HEIGHT = 0.78;
const ROLL_DURATION = 0.68;
const ROLL_WINDOW = 0.52;
const HARD_DROP = 3.5;
const GRAVITY = 18.5;
const RUN_SPEED = 9.8;
const VAULT_LIFT = 6.4;
const VAULT_BOOST = 1.1;
const LEDGE_REACH = 1.15;
const EPS = 0.00001;
const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
const smooth = t => t * t * (3 - 2 * t);

function solid(box, bottom, top, platformIndex, obstacleIndex = -1) {
  return {
    minX: box.x - box.w / 2 - BODY_RADIUS, maxX: box.x + box.w / 2 + BODY_RADIUS,
    minZ: box.z - box.d / 2 - BODY_RADIUS, maxZ: box.z + box.d / 2 + BODY_RADIUS,
    bottom, top, platformIndex, obstacleIndex, type: box.type,
  };
}

function inside(x, z, s) {
  return x > s.minX + EPS && x < s.maxX - EPS && z > s.minZ + EPS && z < s.maxZ - EPS;
}

function makePlayer(platform, platformIndex, collected) {
  return {
    x: platform.x, z: platform.z + platform.d * 0.32, y: platform.y,
    yaw: 0, pitch: 0, vx: 0, vy: 0, vz: 0,
    grounded: true, platformIndex, collected, speedTime: 0, jumpTime: 0,
    climbing: false, vaulting: false, crouched: false, bodyHeight: STAND_HEIGHT,
    rollProgress: null, rollArmed: false,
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
    this.obstacles = (level.obstacles ?? []).map((o, i) => solid(o, o.y, o.y + o.h, o.platformIndex, i));
    this.solids = level.platforms.map((roof, i) => solid(roof, -Infinity, roof.y, i)).concat(this.obstacles);
    this.killY = Math.min(...level.platforms.map(roof => roof.y)) - 6;
    this.placeAtCheckpoint();
    this.startZ = this.player.z;
    this.state = 'ready';
  }

  placeAtCheckpoint() {
    const platform = this.level.platforms[this.checkpointIndex];
    this.player = makePlayer(platform, this.checkpointIndex, new Set(this.checkpointItems));
    this.apex = platform.y;
    this.jumped = false;
    this.jumpBuffer = 0;
    this.coyoteTime = 0;
    this.rollTime = 0;
    this.rollWindow = 0;
    this.rollPressed = false;
    this.climb = null;
    this.hint = '';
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
    if (input.roll && !this.rollPressed && !p.climbing) {
      if (p.grounded && this.rollTime <= 0) this.groundRoll(false);
      if (!p.grounded) {
        if (this.actionHint() === 'drop') {
          this.onEvent('rollEarly', {});
        } else {
          this.rollTime = 0;
          this.rollWindow = ROLL_WINDOW;
          p.rollArmed = true;
          this.onEvent('roll', { landing: false, airborne: true });
        }
      }
    }
    this.rollPressed = Boolean(input.roll);

    // Small collision steps keep movement stable across frame rates.
    const duration = Math.min(dt, 0.25);
    this.elapsed += dt - duration;
    const steps = Math.ceil(duration * 120);
    const slice = duration / steps;
    const forward = clamp(input.forward || 0, -1, 1);
    const strafe = clamp(input.strafe || 0, -1, 1);
    for (let i = 0; i < steps && this.state === 'playing'; i++) {
      this.elapsed += slice;
      this.advance(slice, forward, strafe, input.jumpHeld);
    }
    this.hint = this.state === 'playing' ? this.actionHint() : '';
  }

  groundRoll(landing) {
    const p = this.player;
    this.rollTime = ROLL_DURATION;
    const speed = Math.hypot(p.vx, p.vz);
    this.rollX = landing && speed > 1 ? p.vx / speed : -Math.sin(p.yaw);
    this.rollZ = landing && speed > 1 ? p.vz / speed : -Math.cos(p.yaw);
    this.jumpBuffer = 0;
    p.bodyHeight = ROLL_HEIGHT;
    p.crouched = true;
    p.rollProgress = 0;
    this.onEvent('roll', { landing, airborne: false });
  }

  updatePosture(dt) {
    const p = this.player;
    this.rollTime = Math.max(0, this.rollTime - dt);
    this.rollWindow = Math.max(0, this.rollWindow - dt);
    p.rollArmed = this.rollWindow > 0;
    p.rollProgress = this.rollTime > 0 ? 1 - this.rollTime / ROLL_DURATION
      : p.rollArmed ? 1 - this.rollWindow / ROLL_WINDOW : null;
    if (p.rollProgress !== null) {
      p.bodyHeight = ROLL_HEIGHT;
    } else if (p.bodyHeight < STAND_HEIGHT) {
      let space = STAND_HEIGHT;
      for (const s of this.obstacles) {
        if (s.bottom >= p.y && inside(p.x, p.z, s)) space = Math.min(space, s.bottom - p.y);
      }
      p.bodyHeight = Math.min(space, p.bodyHeight + 7 * dt);
    }
    p.crouched = p.bodyHeight < STAND_HEIGHT - EPS;
  }

  // Sweep one horizontal axis. The other axis stays free to slide along a face.
  moveAxis(axis, delta) {
    if (!delta) return null;
    const p = this.player;
    const alongX = axis === 'x';
    const perpendicular = alongX ? p.z : p.x;
    const start = p[axis];
    let end = start + delta;
    let hit = null;
    for (const s of this.solids) {
      if (p.y >= s.top - EPS || p.y + p.bodyHeight <= s.bottom + EPS) continue;
      if (perpendicular <= (alongX ? s.minZ : s.minX) + EPS ||
          perpendicular >= (alongX ? s.maxZ : s.maxX) - EPS) continue;
      const near = alongX ? s.minX : s.minZ;
      const far = alongX ? s.maxX : s.maxZ;
      if (delta > 0 && start <= near + EPS && end >= near) {
        end = near;
        hit = s;
      } else if (delta < 0 && start >= far - EPS && end <= far) {
        end = far;
        hit = s;
      }
    }
    p[axis] = end;
    if (hit) p[alongX ? 'vx' : 'vz'] = 0;
    return hit;
  }

  moveVertical(delta) {
    const p = this.player;
    const start = p.y;
    let end = start + delta;
    let hit = null;
    for (const s of this.solids) {
      if (!inside(p.x, p.z, s)) continue;
      if (delta <= 0 && start >= s.top - EPS && end <= s.top) {
        end = s.top;
        hit = s;
      } else if (delta > 0 && start + p.bodyHeight <= s.bottom + EPS && end + p.bodyHeight >= s.bottom) {
        end = s.bottom - p.bodyHeight;
        hit = s;
      }
    }
    p.y = end;
    if (hit) p.vy = 0;
    return hit;
  }

  // A running jump over a low rail can use a quicker arc. Require clearance
  // at both faces so a late press never pushes the runner through the rail.
  vaultTarget() {
    const p = this.player;
    if (p.jumpTime > 0 || Math.abs(p.vz) < 6 || -p.vz * Math.cos(p.yaw) < 4) return;
    const heightAt = t => p.y + (VAULT_LIFT - GRAVITY * t / 2) * t;
    return this.obstacles.find(s => {
      if (s.type !== 'hurdle') return false;
      const enter = ((p.vz < 0 ? s.maxZ : s.minZ) - p.z) / p.vz;
      const leave = enter + (s.maxZ - s.minZ) / Math.abs(p.vz);
      const x = p.x + p.vx * (enter + leave) / 2;
      return enter > 0 && x > s.minX && x < s.maxX &&
        Math.min(heightAt(enter), heightAt(leave)) > s.top + .10;
    });
  }

  beginClimb(wall, axis, direction) {
    const p = this.player;
    if (!wall) return false;
    const ledge = wall.obstacleIndex === -1;
    const rise = wall.top - p.y;
    if (ledge) {
      // A grab saves a short jump, never a walk off the roof or an unrolled drop.
      if (!this.jumped || p.vy > 0 || rise > LEDGE_REACH || this.apex - wall.top >= HARD_DROP) return false;
    } else if (wall.type !== 'wall' || p.y < wall.bottom - 0.2 || rise > 3.9) return false;
    const facing = axis === 'x' ? -Math.sin(p.yaw) : -Math.cos(p.yaw);
    if (facing * direction < 0.45) return false;
    // Move up along the contacted face, then inwards onto the cap.
    const inset = BODY_RADIUS + 0.23;
    this.climb = {
      wall, x: p.x, y: p.y, z: p.z, t: 0, duration: ledge ? .21 + rise / 7 : .35 + rise / 6,
      endX: clamp(p.x + (axis === 'x' ? direction * inset : 0), wall.minX + inset, wall.maxX - inset),
      endZ: clamp(p.z + (axis === 'z' ? direction * inset : 0), wall.minZ + inset, wall.maxZ - inset),
    };
    p.climbing = true;
    p.vaulting = false;
    this.jumped = false;
    p.grounded = false;
    p.platformIndex = -1;
    p.vx = p.vy = p.vz = 0;
    this.jumpBuffer = this.coyoteTime = this.rollWindow = this.rollTime = 0;
    if (ledge) this.onEvent('mantle', { index: wall.platformIndex });
    else this.onEvent('climb', { index: wall.obstacleIndex });
    return true;
  }

  advanceClimb(dt) {
    const p = this.player;
    const c = this.climb;
    c.t = Math.min(c.duration, c.t + dt);
    const fraction = c.t / c.duration;
    const y = c.y + (c.wall.top - c.y) * smooth(Math.min(1, fraction / 0.72));
    const ceiling = this.moveVertical(y - p.y);
    if (ceiling && p.y < y - EPS) {
      this.climb = null;
      p.climbing = false;
      this.apex = p.y;
      return;
    }
    const across = smooth(clamp((fraction - 0.72) / 0.28, 0, 1));
    this.moveAxis('x', c.x + (c.endX - c.x) * across - p.x);
    this.moveAxis('z', c.z + (c.endZ - c.z) * across - p.z);
    if (fraction < 1) return;
    p.climbing = false;
    this.climb = null;
    this.apex = p.y;
    p.grounded = inside(p.x, p.z, c.wall);
    p.platformIndex = p.grounded ? c.wall.platformIndex : -1;
    if (p.grounded && c.wall.obstacleIndex === -1) {
      this.onEvent('land', { index: p.platformIndex });
      this.checkProgress();
    }
  }

  advance(dt, forward, strafe, jumpHeld) {
    const p = this.player;
    p.speedTime = Math.max(0, p.speedTime - dt);
    p.jumpTime = Math.max(0, p.jumpTime - dt);
    this.updatePosture(dt);
    if (p.climbing) {
      this.advanceClimb(dt);
      return;
    }
    this.coyoteTime = p.grounded ? 0.105 : Math.max(0, this.coyoteTime - dt);
    if (this.jumpBuffer > 0 && this.coyoteTime > 0 && !p.crouched) {
      const vault = p.grounded && forward > .25 && this.vaultTarget();
      p.vaulting = Boolean(vault);
      p.vy = vault ? VAULT_LIFT : p.jumpTime > 0 ? 9.15 : 7.4;
      this.jumped = true;
      p.grounded = false;
      p.platformIndex = -1;
      this.coyoteTime = this.jumpBuffer = 0;
      this.onEvent('jump', {});
      if (vault) this.onEvent('vault', { index: vault.obstacleIndex });
    }
    this.jumpBuffer = Math.max(0, this.jumpBuffer - dt);

    const magnitude = Math.hypot(forward, strafe);
    const speed = (p.speedTime > 0 ? 13 : RUN_SPEED) + (p.vaulting ? VAULT_BOOST : 0);
    const scale = speed / Math.max(1, magnitude);
    const sin = Math.sin(p.yaw), cos = Math.cos(p.yaw);
    const goalX = this.rollTime > 0 ? this.rollX * speed : (strafe * cos - forward * sin) * scale;
    const goalZ = this.rollTime > 0 ? this.rollZ * speed : (-forward * cos - strafe * sin) * scale;
    const changeX = goalX - p.vx, changeZ = goalZ - p.vz;
    const acceleration = p.grounded ? 48 : (magnitude ? 17 : 2);
    const blend = Math.min(1, (acceleration * dt) / (Math.hypot(changeX, changeZ) || 1));
    p.vx += changeX * blend;
    p.vz += changeZ * blend;
    const dx = p.vx * dt, dz = p.vz * dt;
    const wallX = this.moveAxis('x', dx);
    const wallZ = this.moveAxis('z', dz);
    if (jumpHeld && forward > 0.25 && !p.crouched &&
        (this.beginClimb(wallX, 'x', Math.sign(dx)) || this.beginClimb(wallZ, 'z', Math.sign(dz)))) return;

    const wasGrounded = p.grounded;
    p.vy -= GRAVITY * dt;
    const descending = p.vy < 0;
    const hit = this.moveVertical(p.vy * dt);
    this.apex = Math.max(this.apex, p.y);
    p.grounded = Boolean(descending && hit);
    p.platformIndex = p.grounded ? hit.platformIndex : -1;
    if (p.grounded) {
      this.jumped = false;
      p.vaulting = false;
      if (!wasGrounded) {
        if (this.apex - p.y >= HARD_DROP) {
          if (!p.rollArmed) return this.respawn('impact');
          this.groundRoll(true);
        }
        this.onEvent('land', { index: p.platformIndex });
      }
      this.apex = p.y;
      this.rollWindow = 0;
      p.rollArmed = false;
    }
    if (p.y < this.killY) return this.respawn('void');

    this.checkProgress();
  }

  checkProgress() {
    const p = this.player;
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

  actionHint() {
    const p = this.player;
    if (p.climbing) return '';
    if (!p.grounded) {
      // Intersect the ballistic arc with the first roof or obstacle it will land on.
      let firstTime = Infinity, landingHeight = 0;
      for (const s of this.solids) {
        const discriminant = p.vy * p.vy + 2 * GRAVITY * (p.y - s.top);
        if (discriminant < 0) continue;
        const t = (p.vy + Math.sqrt(discriminant)) / GRAVITY;
        if (t <= EPS || t >= firstTime || !inside(p.x + p.vx * t, p.z + p.vz * t, s)) continue;
        firstTime = t;
        landingHeight = s.top;
      }
      const expectedApex = Math.max(this.apex, p.y + Math.max(0, p.vy) ** 2 / (2 * GRAVITY));
      if (Number.isFinite(firstTime) && expectedApex - landingHeight >= HARD_DROP) {
        return firstTime <= ROLL_WINDOW - 0.015 ? 'roll' : 'drop';
      }
    }
    const roof = this.level.platforms[p.platformIndex];
    const next = this.level.platforms[p.platformIndex + 1];
    if (roof && next?.dropLanding && p.y - next.y >= HARD_DROP && p.z < roof.z - roof.d / 2 + 5) return 'drop';

    const fx = -Math.sin(p.yaw), fz = -Math.cos(p.yaw);
    let distance = Infinity, hint = '';
    for (const s of this.obstacles) {
      if (s.type === 'block' || p.y >= s.top - EPS || p.y + STAND_HEIGHT <= s.bottom) continue;
      if (s.type === 'gate' && p.y + p.bodyHeight <= s.bottom + EPS) continue;
      // Ray against the expanded footprint. Parallel axes have no entry bound.
      let near = 0, far = s.type === 'hurdle' ? 4.1 : 4.8;
      for (const [pos, dir, min, max] of [[p.x, fx, s.minX, s.maxX], [p.z, fz, s.minZ, s.maxZ]]) {
        if (Math.abs(dir) < EPS) {
          if (pos < min || pos > max) far = -1;
        } else {
          const a = (min - pos) / dir, b = (max - pos) / dir;
          near = Math.max(near, Math.min(a, b));
          far = Math.min(far, Math.max(a, b));
        }
      }
      if (near > far || near >= distance) continue;
      distance = near;
      hint = s.type === 'wall' ? 'climb' : s.type;
    }
    return hint;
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

  respawn(reason) {
    this.falls++;
    this.placeAtCheckpoint();
    this.onEvent('fall', { count: this.falls, reason });
  }
}
