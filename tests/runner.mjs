// A reference racing line. It steers, jumps and rolls through Game.step;
// it never assigns to the player, clock, checkpoint, or collision state.
export function createRunner(level, options = {}) {
  const clamp = (n, a, b) => Math.max(a, Math.min(b, n));
  const { platforms, obstacles } = level;
  let used = new Set(), lastFall = 0;
  function pressOnce(action) {
    if (used.has(action)) return false;
    used.add(action);
    return true;
  }
  return game => {
    if (lastFall !== game.falls) {
      used = new Set();
      lastFall = game.falls;
    }
    const p = game.player;
    const i = platforms.findIndex(roof => p.z >= roof.z - roof.d / 2);
    const index = i < 0 ? platforms.length - 1 : i;
    const roof = platforms[index], prev = platforms[index-1], next = platforms[index+1];
    const near = roof.z + roof.d/2, far = roof.z - roof.d/2;
    // Begin steering toward the next roof a few strides before takeoff.
    let x = roof.x;
    if (next && p.z < far+4.3) {
      const nextNear = next.z+next.d/2;
      const fraction = clamp((far+4.3-p.z)/(far+4.3-nextNear+4.3),0,1);
      x += (next.x-roof.x)*fraction;
    } else if (prev && p.z > near-4.3) {
      const prevFar = prev.z-prev.d/2;
      const fraction = clamp((prevFar+4.3-p.z)/(prevFar+4.3-near+4.3),0,1);
      x = prev.x + (roof.x-prev.x)*fraction;
    }
    let jump=false, roll=false, jumpHeld=false;
    const obstacle=obstacles.find(o=>o.platformIndex===index);
    if (obstacle) {
      const approach = p.z-(obstacle.z+obstacle.d/2);
      const cleared = p.z < obstacle.z-obstacle.d/2-.42;
      switch(obstacle.type) {
        case 'wall':
          if (!options.skipClimb && !cleared && approach<1.1) {
            jumpHeld=true;
            jump=pressOnce('climb'+index);
          }
          break;
        case 'hurdle':
          if (!options.skipHurdle && !cleared && p.grounded && approach < Math.max(2.2, -p.vz*.27)) {
            jump=pressOnce('hurdle'+index);
          }
          break;
        case 'gate':
          if (!options.skipGate && !cleared && p.grounded && approach<1.6) roll=pressOnce('gate'+index);
          break;
        case 'block':
          if (!options.skipDetour && !cleared && approach<7) {
            const openSide=Math.sign(roof.x-obstacle.x);
            const outerEdge = roof.x+openSide*roof.w/2;
            const blockEdge = obstacle.x+openSide*obstacle.w/2;
            x=(outerEdge+blockEdge)/2;
          }
          break;
      }
    }
    if (next && !next.dropLanding && !options.skipLedge && p.grounded && p.z <= far+.85) {
      jump=pressOnce('ledge'+index);
    }
    if (roof.dropLanding && !options.skipLanding && !p.grounded && p.vy < 0 && p.y-roof.y < 2.15) {
      roll=pressOnce('landing'+index);
    }
    const strafe=clamp((x-p.x)*.81,-.82,.82);
    return { forward: 1, strafe, jump, jumpHeld, roll };
  };
}
