// End-to-end smoke test of the production build in headless Chromium.
// Usage: npm run build && npx vite preview --port 4173 & node scripts/e2e.cjs [url]
// Requires Playwright (not a project dependency).
const { chromium } = require('playwright');
const URL = process.argv[2] || 'http://localhost:4173/';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let failures = 0;
const check = (cond, msg) => { console.log(`${cond ? '  ✓' : '  ✗'} ${msg}`); if (!cond) failures++; };

(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const page = await browser.newPage({ viewport: { width: 960, height: 540 } });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto(URL + (URL.includes('?') ? '&' : '?') + 'nolock');
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await sleep(1500);
  await page.mouse.click(480, 270);
  await sleep(800);
  const G = (fn, arg) => page.evaluate(fn, arg);
  check(await G(() => document.querySelector('#main').classList.contains('show')), 'main menu shown after boot click');
  const tp = async (args) => { await waitState('playing'); await G((a) => window.__ns.game.teleport(...a), args); };
  const waitState = async (s, ms = 9000) => { const t = Date.now(); while (Date.now() - t < ms) { if ((await G(() => window.__ns.game.state)) === s) return true; await sleep(100); } return false; };

  for (let i = 0; i < 10; i++) {
    const name = await G((i) => window.__ns.game.levels[i].name, i);
    console.log(`\nLevel ${i + 1}: ${name}`);
    const unlocked = await G((i) => window.__ns.game.levels && (i === 0 || JSON.parse(localStorage.getItem('neon-shift-save-v1') || '{"levels":[]}').levels[i - 1]?.completed), i);
    check(!!unlocked, 'level unlocked by previous completion');
    await G((i) => window.__ns.game.startLevel(i), i);
    check(await waitState('playing'), 'intro finishes into playing state');
    await sleep(800);
    let d = await G(() => window.__ns.game.debug());
    check(d.player.grounded && d.deaths === 0, `spawn is stable (grounded, no death) at ${d.player.x.toFixed(1)},${d.player.y.toFixed(1)},${d.player.z.toFixed(1)}`);
    const z0 = d.player.z;
    await G(() => { window.__ns.game.testInput = { mz: 1, sprint: true }; });
    await sleep(500);
    await G(() => { window.__ns.game.testInput = null; });
    d = await G(() => window.__ns.game.debug());
    check(Math.abs(d.player.z - z0) > 1 || Math.abs(d.player.x) > 1, `movement works (moved ${(z0 - d.player.z).toFixed(2)}m)`);
    check(d.time > 0, 'timer started on movement');
    if (i === 0) {
      await G(() => { window.__ns.game.testInput = { jumpPressed: true, jumpHeld: true }; });
      await sleep(120);
      await G(() => { window.__ns.game.testInput = null; });
      d = await G(() => window.__ns.game.debug());
      check(!d.player.grounded || d.player.y > 0.05, 'jump leaves the ground');
      await sleep(1200);
    }
    // death + respawn
    await G(() => { const g = window.__ns.game; g.teleport(0, g.def.killY - 2, 0); });
    await sleep(1600);
    d = await G(() => window.__ns.game.debug());
    check(d.deaths === 1 && d.state === 'playing', 'falling below kill plane kills and respawns');
    const ents = await G((i) => window.__ns.game.levels[i].ents, i);
    // checkpoints
    for (const cp of ents.filter((e) => e.kind === 'checkpoint')) {
      await tp([cp.pos[0], cp.pos[1] + 0.02 * cp.gravity, cp.pos[2], cp.gravity]);
      await sleep(1400);
      d = await G(() => window.__ns.game.debug());
      check(d.checkpoint === cp.id && d.deaths === 1, `checkpoint ${cp.id} activates and is safe to stand on`);
    }
    // shards
    for (const sh of ents.filter((e) => e.kind === 'shard')) {
      const flipped = await G((sh) => { const L = window.__ns.game.def; return L.ents.some((e) => e.kind === 'solid' && e.flip && Math.abs(e.center[2] - sh.pos[2]) < e.size[2] / 2 + 1 && e.center[1] > sh.pos[1]); }, sh);
      await G(() => { window.__ns.game.testInput = { slideHeld: true }; }); // crouch (some shards sit under high beams)
      await tp([sh.pos[0], sh.pos[1] + (flipped ? 0.5 : -0.5), sh.pos[2], flipped ? -1 : 1]);
      await sleep(250);
      await G(() => { window.__ns.game.testInput = null; });
      d = await G(() => window.__ns.game.debug());
      check(d.shards.includes(sh.index), `shard ${sh.index} collectable`);
    }
    // finish
    const fin = ents.find((e) => e.kind === 'finish');
    await tp([fin.pos[0], fin.pos[1] + 0.02, fin.pos[2] + 3, fin.gravity, 0]);
    await G(() => { window.__ns.game.testInput = { mz: 1 }; });
    check(await waitState('complete', 5000), 'reaching finish completes the level');
    await G(() => { window.__ns.game.testInput = null; });
    await sleep(1800);
    check(await G(() => document.querySelector('#complete').classList.contains('show')), 'level complete screen shown');
    const sv = await G(() => JSON.parse(localStorage.getItem('neon-shift-save-v1')));
    check(sv.levels[i].completed && sv.levels[i].best > 0 && sv.levels[i].stars >= 1, `progress saved (best ${sv.levels[i].best?.toFixed(2)}s, ${sv.levels[i].stars}★)`);
    check(sv.levels[i].shards.every(Boolean), 'shards saved');
    if (i === 3 && process.env.SHOT_DIR) await page.screenshot({ path: process.env.SHOT_DIR + '/complete.png' });
  }
  // menus
  await G(() => window.__ns.game.quitToMenu());
  await sleep(1000);
  for (const s of ['levels', 'achievements', 'stats', 'customize', 'settings', 'credits']) {
    await G((s) => window.__ns.ui.show(s), s);
    await sleep(500);
    const ok = await G((s) => { const el = document.getElementById(s); return el.classList.contains('show') && el.innerText.length > 50; }, s);
    check(ok, `${s} screen renders content`);
    if (process.env.SHOT_DIR) await page.screenshot({ path: `${process.env.SHOT_DIR}/screen-${s}.png` });
  }
  const sv = await G(() => JSON.parse(localStorage.getItem('neon-shift-save-v1')));
  check(Object.keys(sv.achievements).length >= 4, `achievements unlocked: ${Object.keys(sv.achievements).join(', ')}`);
  check(sv.stats.deaths >= 10 && sv.stats.playTime > 10, `stats tracked (deaths ${sv.stats.deaths}, playtime ${sv.stats.playTime.toFixed(0)}s)`);
  check(errors.length === 0, `no page errors ${errors.slice(0, 5).join(' | ')}`);
  await browser.close();
  console.log(failures ? `\n${failures} FAILED` : '\nALL E2E CHECKS PASSED');
  process.exit(failures ? 1 : 0);
})();
