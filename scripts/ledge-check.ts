// Verifies the mid-air ledge catch: low ledges are mantled, high walls are not.
import { Builder } from '../src/levels/builder';
import { World } from '../src/game/world';
import { Player } from '../src/game/player';
import { PHYS } from '../src/config';
import { getLevels } from '../src/levels/levels';

function run(ledgeTop: number) {
  const b = new Builder();
  b.plat({ len: 10, w: 10, style: 'start' });
  b.box(0, ledgeTop, -9, 10, 8, ledgeTop); // box whose top is at `ledgeTop`
  b.finish(0, 0, -4, 3);
  const def = b.build({ index: 0, name: 't', tagline: '', description: '', theme: getLevels()[0].theme, stars: [1, 2] });
  const world = new World(def);
  const p = new Player();
  p.spawn(0, 0.45, -4.0, 0, 1);
  p.vz = -6;
  p.grounded = false;
  p.vy = 0;
  const inp = { mx: 0, mz: 1, sprint: false, jumpPressed: false, jumpHeld: false, slideHeld: false, slidePressed: false };
  let mantle = false;
  for (let t = 0; t < 1.2; t += PHYS.STEP) {
    world.update(PHYS.STEP);
    p.step(PHYS.STEP, inp as never, world);
    if (p.events.includes('mantle')) mantle = true;
    p.events.length = 0;
  }
  return { y: p.y, z: p.z, mantle };
}
const low = run(0.8);
const high = run(1.6);
console.log('0.8m ledge ->', low);
console.log('1.6m wall  ->', high);
const ok = low.mantle && low.y > 0.75 && !high.mantle && high.y < 1.0;
console.log(ok ? 'ledge check OK' : 'ledge check FAILED');
process.exit(ok ? 0 : 1);
