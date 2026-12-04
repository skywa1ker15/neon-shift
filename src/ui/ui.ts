import { COLORS, TRAILS } from '../config';
import { ACHIEVEMENTS } from '../core/achievements';
import { audio } from '../core/audio';
import { reqText, save, type Settings } from '../core/save';
import type { Game, GameState, RunResult, UIHooks } from '../game/game';
import { hex } from '../render/materials';

const $ = <T extends HTMLElement = HTMLElement>(sel: string, root: ParentNode = document) => root.querySelector(sel) as T;

export function fmtTime(t: number | null | undefined, short = false): string {
  if (t === null || t === undefined || !isFinite(t)) return '--:--.--';
  const m = Math.floor(t / 60);
  const s = Math.floor(t % 60);
  const cs = Math.floor((t * 100) % 100);
  if (short && m === 0) return `${s}.${String(cs).padStart(2, '0')}s`;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}.${String(cs).padStart(2, '0')}`;
}

function fmtDuration(sec: number) {
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = Math.floor(sec % 60);
  return h ? `${h}h ${m}m` : m ? `${m}m ${s}s` : `${s}s`;
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

const starsHtml = (n: number) => [0, 1, 2].map((i) => `<span class="${i < n ? 'on' : ''}">★</span>`).join('');
const shardsHtml = (s: boolean[]) => s.map((x) => `<span class="${x ? 'on' : ''}">◆</span>`).join('');

type Screen = 'boot' | 'main' | 'levels' | 'achievements' | 'stats' | 'settings' | 'customize' | 'credits' | 'pause' | 'complete' | 'none';

export class UI implements UIHooks {
  root = $('#ui');
  private screen: Screen = 'boot';
  private settingsReturn: Screen = 'main';
  private hudEls!: { timer: HTMLElement; shards: HTMLElement; speed: HTMLElement; sbar: HTMLElement; fps: HTMLElement; jumps: HTMLElement[]; speedfx: HTMLElement; cp: HTMLElement };

  constructor(private game: Game) {
    this.root.innerHTML = this.template();
    this.cacheHud();
    this.root.addEventListener('click', (e) => this.onClick(e));
    this.root.addEventListener('mouseover', (e) => {
      const b = (e.target as HTMLElement).closest('.btn, .lvl, .cos');
      if (b && !(b as HTMLElement).dataset.hovered) {
        (b as HTMLElement).dataset.hovered = '1';
        audio.play('hover');
        b.addEventListener('mouseleave', () => delete (b as HTMLElement).dataset.hovered, { once: true });
      }
      const lvl = (e.target as HTMLElement).closest('.lvl:not(.locked)') as HTMLElement | null;
      if (lvl && this.screen === 'levels') void this.game.previewLevel(Number(lvl.dataset.level));
    });
    $('#boot').addEventListener('click', () => this.boot());
    window.addEventListener('keydown', (e) => {
      if (this.screen === 'boot' && (e.code === 'Enter' || e.code === 'Space')) this.boot();
      else if (e.code === 'Escape' && ['levels', 'achievements', 'stats', 'customize', 'credits'].includes(this.screen)) this.show('main');
      else if (e.code === 'Escape' && this.screen === 'settings') this.show(this.settingsReturn);
      else if (e.code === 'Enter' && this.screen === 'complete') this.game.nextLevel();
      else if (e.code === 'KeyR' && this.screen === 'complete') this.game.restart();
    });
    $('#clickplay').addEventListener('click', async () => {
      audio.unlock();
      const ok = await this.game.input.requestLock();
      if (ok) $('#clickplay').classList.remove('show');
    });
  }

  private template() {
    return `
<div id="fade"></div>
<div id="speedfx"></div>
<div id="hud">
  <div class="tl"><div class="lv" id="h-lv">LEVEL 01</div><div class="nm" id="h-nm"></div><div class="cp" id="h-cp"></div></div>
  <div class="tc"><div class="timer idle" id="h-time">00:00.00</div><div class="pb" id="h-pb"></div></div>
  <div class="tr"><div class="lbl">DATA SHARDS</div><div class="shards" id="h-shards"></div></div>
  <div class="br"><div class="speed"><span id="h-speed">0.0</span><small>M/S</small></div><div class="sbar"><i id="h-sbar"></i></div></div>
  <div class="bl" id="h-hint"><kbd>ESC</kbd> pause &nbsp; <kbd>R</kbd> restart</div>
  <div class="cross"><div class="j"><i></i><i></i></div></div>
  <div class="fps" id="h-fps"></div>
</div>
<div id="deathfx"><div class="txt">SIGNAL LOST</div></div>
<div id="intro"><div class="n" id="i-n"></div><div class="line"></div><div class="t" id="i-t"></div><div class="line"></div><div class="s" id="i-s"></div></div>
<div id="toasts"></div>

<div class="screen show" id="boot">
  <div class="logo" data-text="NEON SHIFT">NEON SHIFT</div>
  <div class="tagline">RUN · JUMP · SHIFT</div>
  <div class="press">CLICK TO ENTER</div>
  <div class="warn">Best with headphones · Mouse + keyboard</div>
</div>

<div class="screen side" id="main">
  <div class="logo" data-text="NEON SHIFT">NEON SHIFT</div>
  <div class="tagline">FIRST-PERSON PARKOUR PROTOCOL</div>
  <div class="menu">
    <button class="btn primary" data-a="play">Play <span class="k" id="m-cont"></span></button>
    <button class="btn" data-a="levels">Level Select</button>
    <button class="btn" data-a="customize">Customize</button>
    <button class="btn" data-a="achievements">Achievements</button>
    <button class="btn" data-a="stats">Statistics</button>
    <button class="btn" data-a="settings">Settings</button>
    <button class="btn" data-a="credits">Credits</button>
  </div>
  <div class="meta" id="m-meta"></div>
  <div class="version">v1.0 · WEBGL</div>
</div>

<div class="screen dim" id="levels"><div class="panel">
  <h2>LEVEL <span>SELECT</span></h2><div class="subtitle" id="lv-sub"></div>
  <div class="scroll"><div class="levels" id="lv-grid"></div></div>
  <div class="footer"><button class="btn" data-a="back">Back</button></div>
</div></div>

<div class="screen dim" id="achievements"><div class="panel">
  <h2>ACHIEVE<span>MENTS</span></h2><div class="subtitle" id="ach-sub"></div>
  <div class="scroll"><div class="ach-grid" id="ach-grid"></div></div>
  <div class="footer"><button class="btn" data-a="back">Back</button></div>
</div></div>

<div class="screen dim" id="stats"><div class="panel">
  <h2>STATIS<span>TICS</span></h2><div class="subtitle">Your run history</div>
  <div class="scroll" id="stats-body"></div>
  <div class="footer"><button class="btn" data-a="back">Back</button></div>
</div></div>

<div class="screen dim" id="customize"><div class="panel">
  <h2>CUSTO<span>MIZE</span></h2><div class="subtitle">Unlock colours and trails by progressing · Preview runs in the background</div>
  <div class="scroll" id="cos-body"></div>
  <div class="footer"><button class="btn" data-a="back">Back</button></div>
</div></div>

<div class="screen dim" id="settings"><div class="panel">
  <h2>SET<span>TINGS</span></h2><div class="subtitle">Changes apply instantly and are saved</div>
  <div class="scroll" id="set-body"></div>
  <div class="footer"><button class="btn danger" data-a="reset">Reset Progress</button><button class="btn" data-a="fullscreen">Toggle Fullscreen</button><button class="btn primary" data-a="settings-back">Done</button></div>
</div></div>

<div class="screen dim" id="credits"><div class="panel" style="width:min(640px,92vw)">
  <h2>CRE<span>DITS</span></h2><div class="subtitle">NEON SHIFT v1.0</div>
  <div class="scroll credits">
    <h3>DESIGN · CODE · LEVELS</h3><p>Built as a complete original game with Three.js, TypeScript and Vite.</p>
    <h3>AUDIO</h3><p>All music and sound effects are synthesized live in your browser with the Web Audio API — no audio files.</p>
    <h3>VISUALS</h3><p>Every model, texture and shader is generated procedurally at runtime.</p>
    <h3>TECHNOLOGY</h3><p>Three.js r187 · WebGL 2 · UnrealBloom post-processing · TypeScript · Vite</p>
    <h3>SAVE DATA</h3><p>Your progress is stored locally in this browser (localStorage). Nothing is sent to any server.</p>
    <h3>THANK YOU FOR PLAYING</h3><p>Run fast. Fall rarely. Shift often.</p>
  </div>
  <div class="footer"><button class="btn" data-a="back">Back</button></div>
</div></div>

<div class="screen dim" id="pause">
  <div class="logo" data-text="PAUSED" style="font-size:64px">PAUSED</div>
  <div class="info" id="p-info"></div>
  <div class="menu">
    <button class="btn primary" data-a="resume">Resume</button>
    <button class="btn" data-a="restart">Restart Level</button>
    <button class="btn" data-a="settings">Settings</button>
    <button class="btn" data-a="pause-levels">Level Select</button>
    <button class="btn" data-a="quit">Quit to Menu</button>
  </div>
</div>

<div class="screen dim" id="complete"><div class="panel">
  <div class="tagline" id="c-lv" style="margin:0"></div>
  <h2 style="margin-top:8px">LEVEL <span>COMPLETE</span></h2>
  <div class="big" id="c-time"></div>
  <div class="rec" id="c-rec"></div>
  <div class="stars" id="c-stars"></div>
  <div class="goal" id="c-goal"></div>
  <div class="kv"><div><b id="c-best"></b><span>Best</span></div><div><b id="c-shards" class="shards"></b><span>Shards</span></div><div><b id="c-deaths"></b><span>Deaths</span></div></div>
  <div class="unl" id="c-unl"></div>
  <div class="footer" style="justify-content:center">
    <button class="btn" data-a="menu">Menu</button>
    <button class="btn" data-a="restart">Retry <span style="opacity:.5">[R]</span></button>
    <button class="btn primary" data-a="next" id="c-next">Next Level <span style="opacity:.5">[ENTER]</span></button>
  </div>
</div></div>

<div id="clickplay"><div class="b">CLICK TO PLAY</div><div class="s">Mouse is captured while playing · ESC to pause</div></div>
<div id="modal"><div class="panel"><h2>ARE YOU <span>SURE?</span></h2><p>This permanently erases all level progress, times, achievements, cosmetics and statistics. Settings are kept.</p>
  <div class="footer" style="justify-content:center"><button class="btn" data-a="modal-no">Cancel</button><button class="btn danger" data-a="modal-yes">Erase</button></div></div></div>
`;
  }

  private cacheHud() {
    this.hudEls = {
      timer: $('#h-time'),
      shards: $('#h-shards'),
      speed: $('#h-speed'),
      sbar: $('#h-sbar'),
      fps: $('#h-fps'),
      jumps: [...this.root.querySelectorAll<HTMLElement>('.cross .j i')],
      speedfx: $('#speedfx'),
      cp: $('#h-cp'),
    };
  }

  private boot() {
    if (this.screen !== 'boot') return;
    audio.unlock();
    this.game.applySettings();
    audio.play('ui');
    this.show('main');
  }

  show(s: Screen) {
    this.screen = s;
    for (const el of this.root.querySelectorAll('.screen')) el.classList.toggle('show', el.id === s);
    switch (s) {
      case 'main':
        this.renderMain();
        break;
      case 'levels':
        this.renderLevels();
        break;
      case 'achievements':
        this.renderAchievements();
        break;
      case 'stats':
        this.renderStats();
        break;
      case 'settings':
        this.renderSettings();
        break;
      case 'customize':
        this.renderCustomize();
        break;
      case 'pause':
        $('#p-info').textContent = `${this.game.def?.name ?? ''} · ${fmtTime(this.game.run.time)} · ${this.game.run.deaths} deaths`;
        break;
    }
  }

  private onClick(e: MouseEvent) {
    const t = e.target as HTMLElement;
    const btn = t.closest('[data-a]') as HTMLElement | null;
    const lvl = t.closest('.lvl') as HTMLElement | null;
    const cos = t.closest('.cos') as HTMLElement | null;
    if (lvl && !lvl.classList.contains('locked')) {
      audio.play('ui');
      this.game.startLevel(Number(lvl.dataset.level));
      return;
    }
    if (cos && !cos.classList.contains('locked')) {
      audio.play('ui');
      if (cos.dataset.color) save.data.cosmetics.color = cos.dataset.color;
      if (cos.dataset.trail) save.data.cosmetics.trail = cos.dataset.trail;
      save.saveNow();
      this.game.applyCosmetics();
      this.renderCustomize();
      return;
    }
    if (!btn) return;
    const a = btn.dataset.a!;
    audio.play(a === 'back' ? 'back' : 'ui');
    switch (a) {
      case 'play': {
        const next = this.continueLevel();
        this.game.startLevel(next);
        break;
      }
      case 'levels':
      case 'achievements':
      case 'stats':
      case 'customize':
      case 'credits':
        this.show(a);
        break;
      case 'settings':
        this.settingsReturn = this.screen === 'pause' ? 'pause' : 'main';
        this.show('settings');
        break;
      case 'settings-back':
        this.show(this.settingsReturn);
        break;
      case 'back':
        this.show('main');
        break;
      case 'resume':
        void this.game.resume();
        break;
      case 'restart':
        this.game.restart();
        break;
      case 'quit':
      case 'menu':
        this.game.quitToMenu();
        break;
      case 'pause-levels':
        void this.game.showMenu(this.game.levelIndex).then(() => this.show('levels'));
        break;
      case 'next':
        this.game.nextLevel();
        break;
      case 'reset':
        $('#modal').classList.add('show');
        break;
      case 'modal-no':
        $('#modal').classList.remove('show');
        break;
      case 'modal-yes':
        save.reset();
        $('#modal').classList.remove('show');
        this.game.applyCosmetics();
        this.onToast('PROGRESS RESET', 'All progress erased', 'info');
        this.renderSettings();
        break;
      case 'fullscreen':
        void this.toggleFullscreen();
        break;
    }
  }

  private async toggleFullscreen() {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else {
        await document.documentElement.requestFullscreen();
        // Keyboard Lock stops Ctrl+W & friends from closing the tab mid-run (Chromium).
        const kb = (navigator as unknown as { keyboard?: { lock?: (k: string[]) => Promise<void> } }).keyboard;
        await kb?.lock?.(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ControlLeft', 'ControlRight', 'Space', 'ShiftLeft', 'KeyC', 'KeyR']).catch(() => {});
      }
    } catch {
      this.onToast('FULLSCREEN', 'Not available in this browser', 'info');
    }
  }

  private continueLevel() {
    const L = save.data.levels;
    const firstIncomplete = L.findIndex((l) => !l.completed);
    if (firstIncomplete >= 0) return firstIncomplete;
    return save.data.lastLevel;
  }

  // ------------------------------------------------------------ renderers
  private renderMain() {
    const next = this.continueLevel();
    const L = save.data.levels;
    $('#m-cont').textContent = `${L.every((l) => l.completed) ? 'REPLAY' : 'CONTINUE'} · ${String(next + 1).padStart(2, '0')}`;
    const pct = save.completion;
    $('#m-meta').innerHTML = `
      <div><b>${pct}%</b>Complete<div class="bar"><i style="width:${pct}%"></i></div></div>
      <div><b>${save.totalStars}<span style="color:var(--gold)">★</span></b>Stars / 30</div>
      <div><b>${save.totalShards}<span style="color:var(--gold)">◆</span></b>Shards / 30</div>
      <div><b>${Object.keys(save.data.achievements).length}</b>Achievements / ${ACHIEVEMENTS.length}</div>`;
    if (!save.persistent) this.onToast('STORAGE BLOCKED', 'Progress will not be saved in this browser', 'info');
  }

  private renderLevels() {
    $('#lv-sub').textContent = `${save.completedCount} / 10 complete · ${save.totalStars} / 30 stars · hover to preview`;
    $('#lv-grid').innerHTML = this.game.levels
      .map((d, i) => {
        const p = save.data.levels[i];
        const locked = !save.isUnlocked(i);
        return `<div class="lvl ${locked ? 'locked' : ''}" data-level="${i}" style="--lc:${hex(d.theme.primary)}">
          ${p.completed ? '<div class="done">CLEARED</div>' : ''}
          <div class="num">${String(i + 1).padStart(2, '0')}</div>
          <div class="name">${esc(d.name)}</div>
          <div class="tag">${esc(d.tagline)}</div>
          <div class="info"><div class="best"><small>BEST</small>${fmtTime(p.best)}</div>
          <div style="text-align:right"><div class="stars">${starsHtml(p.stars)}</div><div class="shards">${shardsHtml(p.shards)}</div></div></div>
          ${locked ? '<div class="lock">◢ LOCKED ◣</div>' : ''}
        </div>`;
      })
      .join('');
  }

  private renderAchievements() {
    const got = Object.keys(save.data.achievements).length;
    $('#ach-sub').textContent = `${got} / ${ACHIEVEMENTS.length} unlocked`;
    $('#ach-grid').innerHTML = ACHIEVEMENTS.map((a) => {
      const when = save.data.achievements[a.id];
      return `<div class="ach ${when ? 'got' : ''}"><div class="ic">${a.icon}</div><div><div class="t">${esc(a.name)}</div><div class="d">${esc(a.desc)}</div>${when ? `<div class="when">UNLOCKED ${new Date(when).toLocaleDateString()}</div>` : ''}</div></div>`;
    }).join('');
  }

  private renderStats() {
    const s = save.data.stats;
    const cells: [string, string][] = [
      ['Completion', `${save.completion}%`],
      ['Play Time', fmtDuration(s.playTime)],
      ['Deaths', String(s.deaths)],
      ['Levels Cleared', `${save.completedCount} / 10`],
      ['Jumps', String(s.jumps)],
      ['Double Jumps', String(s.doubleJumps)],
      ['Slides', String(s.slides)],
      ['Distance', s.distance >= 1000 ? `${(s.distance / 1000).toFixed(2)} km` : `${Math.round(s.distance)} m`],
      ['Top Speed', `${s.maxSpeed.toFixed(1)} m/s`],
      ['Checkpoints', String(s.checkpoints)],
      ['Shards Picked Up', String(s.shardsCollected)],
      ['Total Clears', String(s.completions)],
    ];
    const rows = this.game.levels
      .map((d, i) => {
        const p = save.data.levels[i];
        return `<tr><td class="n">${String(i + 1).padStart(2, '0')} ${esc(d.name.toUpperCase())}</td><td>${fmtTime(p.best)}</td><td class="stars">${starsHtml(p.stars)}</td><td class="shards">${shardsHtml(p.shards)}</td><td>${p.attempts}</td><td>${p.completions}</td><td>${p.deaths}</td><td>${fmtDuration(p.timePlayed)}</td></tr>`;
      })
      .join('');
    $('#stats-body').innerHTML = `<div class="stat-grid">${cells.map(([k, v]) => `<div class="stat"><b>${v}</b><span>${k}</span></div>`).join('')}</div>
      <table class="lt"><thead><tr><th>Level</th><th>Best</th><th>Stars</th><th>Shards</th><th>Attempts</th><th>Clears</th><th>Deaths</th><th>Time</th></tr></thead><tbody>${rows}</tbody></table>`;
  }

  private renderCustomize() {
    const c = save.data.cosmetics;
    const colors = COLORS.map((x) => {
      const ok = save.meets(x.req);
      return `<div class="cos ${ok ? '' : 'locked'} ${c.color === x.id ? 'sel' : ''}" data-color="${x.id}"><div class="sw" style="background:${x.css};color:${x.id === 'spectrum' ? '#fff' : x.css}"></div><div class="t">${esc(x.name)}</div><div class="d">${ok ? (c.color === x.id ? 'Equipped' : 'Unlocked') : reqText(x.req)}</div></div>`;
    }).join('');
    const trails = TRAILS.map((x) => {
      const ok = save.meets(x.req);
      return `<div class="cos ${ok ? '' : 'locked'} ${c.trail === x.id ? 'sel' : ''}" data-trail="${x.id}"><div class="t">${esc(x.name)}</div><div class="d">${ok ? esc(x.desc) : reqText(x.req)}</div></div>`;
    }).join('');
    $('#cos-body').innerHTML = `<div class="set-h">COLOUR</div><br><div class="cos-grid">${colors}</div><div class="set-h">TRAIL</div><br><div class="cos-grid">${trails}</div>`;
  }

  private renderSettings() {
    const s = save.data.settings;
    const slider = (k: keyof Settings, label: string, min: number, max: number, step: number, fmt: (v: number) => string) =>
      `<div class="set"><label>${label}</label><div class="ctl"><input type="range" data-k="${k}" min="${min}" max="${max}" step="${step}" value="${s[k]}"><output>${fmt(s[k] as number)}</output></div></div>`;
    const toggle = (k: keyof Settings, label: string) => `<div class="set"><label>${label}</label><div class="ctl"><div class="toggle ${s[k] ? 'on' : ''}" data-t="${k}"></div></div></div>`;
    const pct = (v: number) => `${Math.round(v * 100)}%`;
    $('#set-body').innerHTML = `<div class="settings">
      <div class="set-h">AUDIO</div>
      ${slider('master', 'Master Volume', 0, 1, 0.01, pct)}
      ${slider('music', 'Music Volume', 0, 1, 0.01, pct)}
      ${slider('sfx', 'Effects Volume', 0, 1, 0.01, pct)}
      <div></div>
      <div class="set-h">CONTROLS &amp; CAMERA</div>
      ${slider('sensitivity', 'Mouse Sensitivity', 0.1, 3, 0.05, (v) => v.toFixed(2))}
      ${slider('fov', 'Field of View', 70, 110, 1, (v) => `${v}°`)}
      ${toggle('invertY', 'Invert Mouse Y')}
      ${toggle('headBob', 'Head Bob')}
      ${toggle('showArms', 'First-Person Arms')}
      ${toggle('screenShake', 'Screen Shake')}
      ${toggle('showFps', 'Show FPS')}
      <div class="set-h">GRAPHICS</div>
      <div class="set"><label>Quality</label><div class="ctl"><div class="seg" id="q-seg">${(['low', 'medium', 'high'] as const).map((q) => `<button class="${s.quality === q ? 'on' : ''}" data-q="${q}">${q.toUpperCase()}</button>`).join('')}</div></div></div>
      <div class="set"><label style="color:var(--dim);font-size:14px">Low: no bloom · Medium: bloom · High: bloom + MSAA + denser city</label></div>
      <div class="set-h">KEY BINDINGS</div>
      <div class="keys" style="grid-column:1/-1">
        <kbd>W A S D</kbd><span>Move (arrow keys also work)</span>
        <kbd>MOUSE</kbd><span>Look around</span>
        <kbd>SPACE</kbd><span>Jump · press again in mid-air to double jump · hold for higher jumps</span>
        <kbd>SHIFT</kbd><span>Sprint</span>
        <kbd>CTRL / C</kbd><span>Slide while running · crouch when slow (C avoids browser Ctrl shortcuts)</span>
        <kbd>R</kbd><span>Instant restart</span>
        <kbd>ESC</kbd><span>Pause</span>
      </div>
    </div>`;
    const body = $('#set-body');
    body.querySelectorAll<HTMLInputElement>('input[type=range]').forEach((inp) => {
      inp.addEventListener('input', () => {
        const k = inp.dataset.k as keyof Settings;
        (s as unknown as Record<string, number>)[k] = Number(inp.value);
        const out = inp.nextElementSibling as HTMLOutputElement;
        const v = Number(inp.value);
        out.textContent = k === 'sensitivity' ? v.toFixed(2) : k === 'fov' ? `${v}°` : pct(v);
        save.markDirty();
        this.game.applySettings();
      });
    });
    body.querySelectorAll<HTMLElement>('.toggle').forEach((t) =>
      t.addEventListener('click', () => {
        const k = t.dataset.t as keyof Settings;
        (s as unknown as Record<string, boolean>)[k] = !s[k];
        t.classList.toggle('on', !!s[k]);
        audio.play('ui');
        save.markDirty();
        this.applyHudSettings();
      }),
    );
    body.querySelectorAll<HTMLElement>('#q-seg button').forEach((b) =>
      b.addEventListener('click', () => {
        s.quality = b.dataset.q as Settings['quality'];
        save.markDirty();
        this.game.applyQuality();
        audio.play('ui');
        this.renderSettings();
      }),
    );
  }

  applyHudSettings() {
    this.hudEls.fps.style.display = save.data.settings.showFps ? 'block' : 'none';
  }

  // ------------------------------------------------------------ UIHooks
  onState(s: GameState) {
    const hud = $('#hud');
    hud.classList.toggle('show', s === 'playing' || s === 'dead' || s === 'paused');
    if (s !== 'playing') $('#clickplay').classList.remove('show');
    if (s === 'menu') {
      if (this.screen === 'boot') return;
      if (!['levels', 'achievements', 'stats', 'customize', 'credits', 'settings'].includes(this.screen)) this.show('main');
    } else if (s === 'paused') this.show('pause');
    else if (s === 'intro' || s === 'playing' || s === 'dead') {
      if (this.screen !== 'none') this.show('none');
    }
    if (s === 'intro') {
      const d = this.game.def!;
      $('#h-lv').textContent = `LEVEL ${String(d.index + 1).padStart(2, '0')}`;
      $('#h-nm').textContent = d.name;
      const best = save.data.levels[d.index].best;
      $('#h-pb').textContent = `BEST ${fmtTime(best)} · ★★★ ${fmtTime(d.stars[0], true)}`;
      $('#h-hint').innerHTML = `<kbd>ESC</kbd> pause &nbsp; <kbd>R</kbd> restart${d.index === 0 ? ' &nbsp; <kbd>C</kbd> slide (alt. to Ctrl)' : ''}`;
      this.applyHudSettings();
    }
  }

  onHud(h: { time: number; speed: number; shards: boolean[]; collectedNow: number; airJumps: number; grounded: boolean; fps: number }) {
    const e = this.hudEls;
    e.timer.textContent = fmtTime(h.time);
    e.timer.classList.toggle('idle', h.time === 0);
    e.shards.innerHTML = shardsHtml(h.shards);
    e.speed.textContent = h.speed.toFixed(1);
    e.sbar.style.width = `${Math.min(100, (h.speed / 22) * 100)}%`;
    e.jumps[0].classList.toggle('off', !h.grounded);
    e.jumps[1].classList.toggle('off', !(h.grounded || h.airJumps > 0));
    e.speedfx.style.opacity = String(Math.max(0, Math.min(1, (h.speed - 11) / 9)));
    if (save.data.settings.showFps) e.fps.textContent = `${h.fps} FPS`;
    const cp = this.game.run.checkpoint;
    e.cp.textContent = cp ? `◆ CHECKPOINT ${this.game.world!.checkpoints.indexOf(cp) + 1} / ${this.game.world!.checkpoints.length}` : '';
  }

  onToast(title: string, sub: string, kind: 'achievement' | 'checkpoint' | 'unlock' | 'info' = 'info') {
    const box = $('#toasts');
    const t = document.createElement('div');
    t.className = `toast ${kind}`;
    t.innerHTML = `<div class="a">${esc(title)}</div><div class="b">${esc(sub)}</div>`;
    box.appendChild(t);
    if (kind === 'achievement') audio.play('unlock');
    setTimeout(() => t.remove(), 3200);
    while (box.children.length > 4) box.firstElementChild!.remove();
  }

  onIntro(def: { index: number; name: string; description: string }) {
    const el = $('#intro');
    $('#i-n').textContent = `LEVEL ${String(def.index + 1).padStart(2, '0')} / 10`;
    $('#i-t').textContent = def.name;
    $('#i-s').textContent = def.description;
    el.classList.remove('show');
    void el.offsetWidth;
    el.classList.add('show');
  }

  onDeath() {
    const d = $('#deathfx');
    d.classList.remove('go');
    void d.offsetWidth;
    d.classList.add('go');
    this.hudEls.speedfx.style.opacity = '0';
  }

  onNeedClick(show: boolean) {
    $('#clickplay').classList.toggle('show', show);
  }

  onFade(v: boolean) {
    $('#fade').classList.toggle('on', v);
  }

  onComplete(r: RunResult) {
    const def = this.game.levels[r.level];
    setTimeout(() => {
      if (this.game.state !== 'complete') return;
      this.show('complete');
      $('#c-lv').textContent = `LEVEL ${String(r.level + 1).padStart(2, '0')} · ${def.name.toUpperCase()}`;
      $('#c-time').textContent = fmtTime(r.time);
      $('#c-rec').textContent = r.newRecord ? (r.prevBest === null ? 'FIRST CLEAR' : `NEW RECORD  −${(r.prevBest! - r.time).toFixed(2)}s`) : '';
      const st = $('#c-stars');
      st.innerHTML = [0, 1, 2].map((i) => `<span class="${i < r.stars ? 'on' : ''}">★</span>`).join('');
      st.querySelectorAll('span').forEach((s, i) =>
        setTimeout(() => {
          s.classList.add('in');
          if (i < r.stars) audio.play('ui');
        }, 300 + i * 280),
      );
      $('#c-goal').textContent = r.stars < 3 ? `Next star: ${fmtTime(r.stars === 1 ? def.stars[1] : def.stars[0], true)}` : 'Perfect rating';
      $('#c-best').textContent = fmtTime(r.best);
      $('#c-shards').innerHTML = shardsHtml(r.shards);
      $('#c-deaths').textContent = String(r.deaths);
      const lines: string[] = [];
      if (r.unlocks.length) lines.push(`Unlocked: ${r.unlocks.map(esc).join(' · ')}`);
      if (r.level + 1 < 10 && !save.data.levels[r.level + 1].completed && r.prevBest === null) lines.push(`Level ${r.level + 2} unlocked`);
      $('#c-unl').innerHTML = lines.join('<br>');
      const next = $('#c-next') as HTMLButtonElement;
      next.innerHTML = r.level + 1 < 10 ? 'Next Level <span style="opacity:.5">[ENTER]</span>' : 'Finish <span style="opacity:.5">[ENTER]</span>';
      for (const a of r.achievements) this.onToast('ACHIEVEMENT UNLOCKED', a.name, 'achievement');
      for (const u of r.unlocks) this.onToast('NEW COSMETIC', u, 'unlock');
    }, 1400);
  }
}
