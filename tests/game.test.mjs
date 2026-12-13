import assert from 'node:assert/strict';
import test from 'node:test';
import { courses, Game } from '../game.js';
import { createRunner } from './runner.mjs';

function until(game, condition, runner, fps=60, seconds=90) {
  for (let frame=0; frame<fps*seconds; frame++) {
    if (condition()) return;
    game.step(1/fps,runner(game));
  }
  const p=game.player;
  assert.fail(`Timed out on ${game.level.name} at x=${p.x.toFixed(2)} y=${p.y.toFixed(2)} z=${p.z.toFixed(2)}, ${game.falls} falls`);
}

for (const level of courses) {
  test(`${level.name} only catches a reachable short jump with Jump held`, () => {
    function attempt(distance, holdJump) {
      const events = [];
      const game = new Game(level, (name, data) => events.push({name, data}));
      const runner = createRunner(level, { skipLedge: true });
      const start = level.platforms[0];
      const takeoff = start.z - start.d / 2 + distance;
      let jumped = false;
      game.start();
      until(game, () => game.falls || game.player.platformIndex === 1, () => {
        const input = runner(game);
        if (game.player.z <= takeoff && !jumped) {
          input.jump = true;
          jumped = true;
        }
        if (jumped) input.jumpHeld = holdJump;
        return input;
      });
      return { game, events };
    }

    const { game, events } = attempt(4.3, true);
    assert.equal(game.falls, 0);
    assert.equal(game.player.y, level.platforms[1].y);
    assert.equal(game.player.climbing, false);
    assert.deepEqual(events.filter(e => e.name === 'mantle').map(e => e.data.index), [1]);
    assert.ok(events.some(e => e.name === 'land' && e.data.index === 1));
    assert.equal(attempt(4.3, false).game.falls, 1);
    assert.equal(attempt(6, true).game.falls, 1);
    assert.equal(attempt(.85, true).events.some(e => e.name === 'mantle'), false);
  });

  test(`${level.name} rewards a clean hurdle takeoff with a brief speed boost`, () => {
    const events = [];
    const game = new Game(level, (name, data) => events.push({name, data}));
    const runner = createRunner(level);
    const hurdle = level.obstacles.find(o => o.type === 'hurdle');
    game.start();
    until(game, () => game.player.vaulting, runner);
    const takeoffSpeed = -game.player.vz;
    until(game, () => game.player.z <= hurdle.z, runner);
    assert.ok(game.player.y > hurdle.y + hurdle.h);
    assert.ok(-game.player.vz > takeoffSpeed);
    assert.equal(events.find(e => e.name === 'vault').data.index, level.obstacles.indexOf(hurdle));
    until(game, () => game.player.grounded, runner);
    assert.equal(game.player.vaulting, false);
    assert.equal(game.falls, 0);
  });

  for (const fps of [30, 60, 120]) {
    test(`${level.name} is clearable with every pickup and obstacle at ${fps} fps`, () => {
      const events=[], crossed=new Set(), landed=new Set(), hints=new Set();
      const game=new Game(level,(name,data)=>events.push({name,data}));
      const runner=createRunner(level);
      game.start();
      until(game,()=>game.state==='finished',g=>{
        const p=g.player;
        hints.add(g.hint);
        if (p.grounded && p.platformIndex>=0) landed.add(p.platformIndex);
        for (const [i,o] of level.obstacles.entries()) {
          if (Math.abs(p.z-o.z)>.31) continue;
          switch(o.type) {
            case 'wall':
            case 'hurdle':
              assert.ok(p.y>=o.y+o.h-.025,`Must clear the top of ${o.type} on roof ${o.platformIndex}`);
              break;
            case 'block':
              assert.ok(Math.abs(p.x-o.x)>o.w/2+.20,'Must steer around the offset block');
              break;
            case 'gate':
              assert.ok(p.crouched && p.y+p.bodyHeight<=o.y,'Must pass underneath the gate at reduced height');
              break;
          }
          crossed.add(i);
        }
        return runner(g);
      },fps);
      assert.equal(game.falls,0);
      assert.equal(crossed.size,level.obstacles.length);
      assert.equal(landed.size,level.platforms.length);
      assert.deepEqual(events.filter(e=>e.name==='climb').map(e=>e.data.index),
        level.obstacles.flatMap((o,i)=>o.type==='wall'?[i]:[]));
      assert.equal(events.filter(e=>e.name==='roll' && e.data.landing).length,1);
      for (const hint of ['climb','gate','hurdle','drop','roll']) assert.ok(hints.has(hint),'Missing cue for '+hint);
      assert.deepEqual(events.filter(e=>e.name==='pickup').map(e=>e.data.type),level.pickups.map(i=>i.type));
      assert.equal(game.checkpoints,level.platforms.filter(roof=>roof.checkpoint).length);
      assert.equal(game.progress,1);
      const time=game.elapsed;
      assert.ok(time>0);
      game.step(1,{forward:1});
      assert.equal(game.elapsed,time);
      assert.deepEqual(events.filter(e=>e.name==='finish').map(e=>e.data.time),[time]);
    });
  }

  for (const [type,option] of [['wall','skipClimb'],['hurdle','skipHurdle'],['block','skipDetour'],['gate','skipGate']]) {
    test(`${level.name} blocks a runner who runs straight into the ${type}`,()=>{
      const target=level.obstacles.find(o=>o.type===type), near=target.z+target.d/2+.27;
      const game=new Game(level);
      const runner=createRunner(level,{[option]:true});
      game.start();
      until(game,()=>game.player.z<near+.45,runner);
      for(let frame=0;frame<120;frame++) game.step(1/60,runner(game));
      assert.ok(Math.abs(game.player.z-near)<.18,'Runner must remain against the near face');
      assert.equal(game.falls,0);
      assert.equal(game.state,'playing');
    });
  }

  for (const early of [false,true]) test(`${level.name} returns a hard landing with ${early?'a premature':'no'} roll to the checkpoint`,()=>{
    const events=[];
    const game=new Game(level,(name,data)=>events.push({name,data}));
    const runner=createRunner(level,{skipLanding:true});
    const landing=level.platforms.findIndex(p=>p.dropLanding);
    const cliff=level.platforms[landing-1];
    game.start();
    let pressed=false;
    until(game,()=>game.falls>0,g=>{
      const input=runner(g), p=g.player;
      if (early && !pressed && !p.grounded && p.z < cliff.z-cliff.d/2) {
        input.roll=true;
        pressed=true;
      }
      return input;
    });
    assert.equal(pressed,early);
    assert.deepEqual(events.filter(e=>e.name==='fall').map(e=>e.data.reason),['impact']);
    assert.equal(game.falls,1);
    assert.equal(game.checkpointIndex,landing-1);
    assert.equal(game.player.platformIndex,landing-1);
    assert.equal(game.player.grounded,true);
    until(game,()=>game.state==='finished',createRunner(level));
    assert.equal(game.falls,1);
  });

  for (const retap of [false,true]) {
    const action = retap ? 'a fresh timed press saves the landing' : 'holding the early press cannot re-arm the roll';
    test(`${level.name}: ${action}`,()=>{
      const events=[];
      const game=new Game(level,(name,data)=>events.push({name,data}));
      const runner=createRunner(level,{skipLanding:true});
      const landing=level.platforms.findIndex(p=>p.dropLanding);
      game.start();
      until(game,()=>game.checkpointIndex===landing-1 && !game.player.grounded && game.hint==='drop',runner);
      events.length=0;
      game.step(1/60,{...runner(game),roll:true});
      assert.deepEqual(events.map(e=>e.name),['rollEarly']);
      assert.equal(game.player.rollArmed,false);
      // Keep E held in one case. Release it for the whole interval in the other.
      until(game,()=>game.hint==='roll',g=>({...runner(g),roll:!retap}));
      until(game,()=>game.falls>0 || game.player.platformIndex===landing,g=>({...runner(g),roll:true}));
      assert.equal(events.filter(e=>e.name==='rollEarly').length,1);
      const rolls=events.filter(e=>e.name==='roll').map(e=>e.data);
      assert.deepEqual(rolls,retap ? [
        {landing:false,airborne:true},
        {landing:true,airborne:false},
      ] : []);
      assert.deepEqual(events.filter(e=>e.name==='fall').map(e=>e.data.reason),retap?[]:['impact']);
    });
  }

  test(`${level.name} preserves a paused run and restores checkpoint items after a fall`,()=>{
    const game=new Game(level),runner=createRunner(level);
    game.start();
    until(game,()=>game.checkpoints===1,runner);
    const checkpoint=game.checkpointIndex, savedItems=new Set(game.player.collected);
    until(game,()=>game.player.collected.size>savedItems.size,runner);
    const beforePause={...game.player},time=game.elapsed;
    game.pause();
    game.step(1,{forward:1,jump:true,roll:true,lookX:.2});
    assert.equal(game.elapsed,time);
    assert.deepEqual(game.player,beforePause);
    game.resume();
    until(game,()=>game.falls===1,()=>({strafe:1}));
    assert.ok(game.elapsed>time);
    assert.equal(game.player.platformIndex,checkpoint);
    assert.deepEqual(game.player.collected,savedItems);
    assert.equal(game.player.jumpTime,0);
    until(game,()=>game.state==='finished',runner);
    assert.equal(game.falls,1);
    assert.equal(game.player.collected.size,level.pickups.length);
    game.reset();
    assert.equal(game.state,'ready');
    assert.equal(game.elapsed,0);
    assert.equal(game.falls,0);
  });
}
