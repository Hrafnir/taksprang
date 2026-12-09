import assert from 'node:assert/strict';
import test from 'node:test';
import { courses, Game } from '../game.js';

// Follow the roof centers using the same movement and camera inputs as a player.
function runFrame(game, fps = 60) {
  const { level, player } = game;
  const roof = level.platforms[player.platformIndex];
  const target = level.platforms.find((p, i) => i > 0 && player.z > p.z + 0.2)
    ?? level.platforms.at(-1);
  const targetZ = target.finish ? level.finishZ - 1 : target.z;
  const yaw = Math.atan2(player.x - target.x, player.z - targetZ);
  game.step(1 / fps, {
    forward: 1,
    lookX: Math.max(-0.12, Math.min(0.12, player.yaw - yaw)),
    jump: Boolean(roof && !roof.finish && player.z < roof.z - roof.d / 2 + 0.8),
  });
}

function until(condition, step) {
  for (let frame = 0; frame < 3600; frame++) {
    if (condition()) return;
    step();
  }
  assert.fail('The runner did not reach the expected state within 3600 frames');
}

for (const level of courses) {
  for (const fps of [30, 60, 120]) {
    test(`${level.name} can be completed with every pickup at ${fps} fps`, () => {
      const pickups = [];
      const finishes = [];
      const game = new Game(level, (name, data) => {
        if (name === 'pickup') pickups.push(data.type);
        if (name === 'finish') finishes.push(data.time);
      });
      game.start();
      until(() => game.state === 'finished', () => runFrame(game, fps));
      assert.equal(game.falls, 0);
      assert.deepEqual(pickups, level.pickups.map(item => item.type));
      assert.equal(game.checkpoints, level.platforms.filter(roof => roof.checkpoint).length);
      assert.equal(game.progress, 1);
      assert.ok(game.elapsed > 0);
      game.step(1, { forward: 1 });
      assert.deepEqual(finishes, [game.elapsed]);
    });
  }

  test(`${level.name} preserves a paused run and recovers from a missed jump`, () => {
    const game = new Game(level);
    game.start();
    until(() => game.checkpoints === 1, () => runFrame(game));
    const checkpoint = game.player.platformIndex;
    const savedItems = new Set(game.player.collected);
    until(() => game.player.collected.size > savedItems.size, () => runFrame(game));
    const beforePause = { ...game.player };
    const time = game.elapsed;
    game.pause();
    game.step(1, { forward: 1, jump: true, lookX: 0.2 });
    assert.equal(game.elapsed, time);
    assert.deepEqual(game.player, beforePause);
    game.resume();
    until(() => game.falls === 1, () => game.step(1 / 60, { strafe: 1 }));
    assert.ok(game.elapsed > time);
    assert.equal(game.player.platformIndex, checkpoint);
    assert.deepEqual(game.player.collected, savedItems);
    assert.equal(game.player.jumpTime, 0);
    until(() => game.state === 'finished', () => runFrame(game));
    assert.equal(game.falls, 1);
    assert.equal(game.player.collected.size, level.pickups.length);
    game.reset();
    assert.equal(game.state, 'ready');
    assert.equal(game.elapsed, 0);
    assert.equal(game.falls, 0);
  });
}
