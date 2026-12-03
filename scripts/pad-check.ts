// Measures jump-pad apex with no input held (regression check for pad launch height).
import { getLevels } from '../src/levels/levels';
import { World } from '../src/game/world';
import { Player } from '../src/game/player';
import { PHYS } from '../src/config';

let fail = 0;
for (const L of getLevels()) {
  const world = new World(L);
  for (const pad of world.pads.filter((p) => p.type === 'jump')) {
    const p = new Player();
    p.spawn(pad.center[0], pad.center[1] + 0.01, pad.center[2], 0, 1);
    const inp = { mx: 0, mz: 0, sprint: false, jumpPressed: false, jumpHeld: false, slideHeld: false, slidePressed: false };
    let apex = -Infinity;
    for (let t = 0; t < 3; t += PHYS.STEP) {
      world.update(PHYS.STEP);
      p.step(PHYS.STEP, inp as never, world);
      apex = Math.max(apex, p.y - pad.center[1]);
    }
    const expect = (pad.power * pad.power) / (2 * PHYS.GRAVITY);
    const ok = apex > expect * 0.85;
    if (!ok) fail++;
    console.log(`${ok ? 'ok ' : 'LOW'} ${L.name}: power ${pad.power.toFixed(1)} apex ${apex.toFixed(2)}m (ideal ${expect.toFixed(2)}m)`);
  }
}
process.exit(fail ? 1 : 0);
