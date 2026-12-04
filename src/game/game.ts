import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import type { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { createGradePass } from '../render/grade';
import { Arms } from '../render/arms';
import { COLORS, PHYS, TRAILS } from '../config';
import { audio, MENU_THEME } from '../core/audio';
import { checkAchievements, type AchievementDef } from '../core/achievements';
import { Input } from '../core/input';
import { save, type Settings } from '../core/save';
import { getLevels } from '../levels/levels';
import type { CheckpointEnt, LevelDef } from '../levels/types';
import { Environment } from '../render/environment';
import { Particles, Trail } from '../render/fx';
import { LevelView } from '../render/levelView';
import { shared } from '../render/materials';
import { Player, emptyInput, type PlayerInput } from './player';
import { overlaps, World } from './world';

export type GameState = 'boot' | 'menu' | 'intro' | 'playing' | 'paused' | 'dead' | 'complete';

export interface RunResult {
  level: number;
  time: number;
  best: number | null;
  prevBest: number | null;
  newRecord: boolean;
  stars: number;
  shards: boolean[];
  newShards: number;
  deaths: number;
  achievements: AchievementDef[];
  unlocks: string[];
}

export interface UIHooks {
  onState(s: GameState): void;
  onHud(h: { time: number; speed: number; shards: boolean[]; collectedNow: number; airJumps: number; grounded: boolean; fps: number }): void;
  onToast(title: string, sub: string, kind?: 'achievement' | 'checkpoint' | 'unlock' | 'info'): void;
  onComplete(r: RunResult): void;
  onIntro(def: LevelDef): void;
  onDeath(): void;
  onNeedClick(show: boolean): void;
  onFade(v: boolean): void;
}

const QUALITY = {
  low: { pr: 0.8, bloom: false, samples: 0, city: 140, dust: 300, traffic: 12, particles: 500, props: 14 },
  medium: { pr: 1, bloom: true, samples: 0, city: 260, dust: 700, traffic: 24, particles: 800, props: 40 },
  high: { pr: 1.5, bloom: true, samples: 4, city: 420, dust: 1300, traffic: 40, particles: 1100, props: 80 },
};

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export class Game {
  renderer: THREE.WebGLRenderer;
  scene = new THREE.Scene();
  camera: THREE.PerspectiveCamera;
  composer: EffectComposer | null = null;
  private grade: ShaderPass | null = null;
  private flash = 0;
  input: Input;
  ui!: UIHooks;
  state: GameState = 'boot';
  levels = getLevels();
  levelIndex = 0;
  def: LevelDef | null = null;
  world: World | null = null;
  view: LevelView | null = null;
  env: Environment | null = null;
  player = new Player();
  particles: Particles;
  trail: Trail;
  private menuOrb: THREE.Mesh;
  private clock = new THREE.Clock();
  private acc = 0;
  private fpsAcc = 0;
  private fpsFrames = 0;
  fps = 60;
  noLock = new URLSearchParams(location.search).has('nolock');

  // camera state
  pitch = 0;
  private roll = 0;
  private eye = PHYS.HEIGHT - PHYS.EYE_OFFSET;
  private bobPhase = 0;
  private dip = 0;
  private dipVel = 0;
  private shake = 0;
  private fovCur = 90;
  private tilt = 0;
  private lean = 0;
  private armPhase = 0;
  // camera impulse springs (pitch / roll in radians, fov in degrees)
  private pk = 0;
  private pkv = 0;
  private rk = 0;
  private rkv = 0;
  private fk = 0;
  arms = new Arms();

  // run state
  run = {
    time: 0,
    started: false,
    deaths: 0,
    shards: new Set<number>(),
    checkpoint: null as CheckpointEnt | null,
    deadT: 0,
    timeScale: 1,
  };
  private menuT = 0;
  private menuCurve: THREE.CatmullRomCurve3 | null = null;
  private loading = false;
  private introT = 0;
  private introFrom = new THREE.Vector3();
  private introLook = new THREE.Vector3();
  private playerColor = new THREE.Color();

  /** Debug/test hook: externally injected input (used by automated tests). */
  testInput: Partial<PlayerInput> | null = null;

  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.camera = new THREE.PerspectiveCamera(90, 1, 0.05, 3000);
    this.scene.add(this.camera);
    this.camera.add(this.arms.group);
    this.input = new Input(canvas);
    this.particles = new Particles(QUALITY[save.data.settings.quality].particles);
    this.trail = new Trail(this.particles);
    this.scene.add(this.particles.points);
    this.menuOrb = new THREE.Mesh(new THREE.SphereGeometry(0.35, 20, 12), new THREE.MeshBasicMaterial({ color: 0xffffff }));
    this.scene.add(this.menuOrb);
    this.applyQuality();
    this.applyCosmetics();
    window.addEventListener('resize', () => this.resize());
    this.resize();

    this.input.onLockChange = (locked) => {
      if (!locked && this.state === 'playing' && !this.noLock) this.pause();
      if (locked && this.state === 'playing') this.ui.onNeedClick(false);
    };
    this.input.onEscape = () => {
      if (this.state === 'playing' && (this.noLock || !this.input.locked)) this.pause();
      else if (this.state === 'paused' && this.noLock) this.resume();
    };
    canvas.addEventListener('click', () => {
      if (this.state === 'playing' && !this.input.locked && !this.noLock) {
        void this.input.requestLock();
      }
    });
    window.addEventListener('beforeunload', (e) => {
      if (this.state === 'playing' || this.state === 'paused' || this.state === 'dead') {
        e.preventDefault();
        e.returnValue = '';
      }
    });
    this.renderer.setAnimationLoop(() => this.frame());
  }

  // ------------------------------------------------------------ settings
  applyQuality() {
    const q = QUALITY[save.data.settings.quality];
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, q.pr));
    if (this.composer) {
      this.composer.dispose();
      this.composer = null;
      this.grade = null;
    }
    if (q.bloom) {
      const size = this.renderer.getDrawingBufferSize(new THREE.Vector2());
      const rt = new THREE.WebGLRenderTarget(size.x, size.y, { type: THREE.HalfFloatType, samples: q.samples });
      const composer = new EffectComposer(this.renderer, rt);
      composer.addPass(new RenderPass(this.scene, this.camera));
      const bloom = new UnrealBloomPass(new THREE.Vector2(window.innerWidth / 2, window.innerHeight / 2), 0.95, 0.55, 0.62);
      composer.addPass(bloom);
      composer.addPass(new OutputPass());
      this.grade = createGradePass();
      composer.addPass(this.grade);
      this.composer = composer;
    }
    this.resize();
  }

  applySettings(s: Settings = save.data.settings) {
    audio.setVolumes(s.master, s.music, s.sfx);
  }

  applyCosmetics() {
    const c = COLORS.find((x) => x.id === save.data.cosmetics.color) ?? COLORS[0];
    this.playerColor.setHex(c.id === 'spectrum' ? 0xffffff : c.hex);
    shared.uPlayerCol.value.copy(this.playerColor).multiplyScalar(0.55);
    (this.menuOrb.material as THREE.MeshBasicMaterial).color.copy(this.playerColor).multiplyScalar(4);
    this.arms.setColor(this.playerColor);
    document.documentElement.style.setProperty('--accent', c.id === 'spectrum' ? '#ffffff' : c.css);
  }

  private resize() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.composer?.setSize(w, h);
    if (this.grade) this.grade.uniforms.uRes.value.set(w, h);
  }

  // ------------------------------------------------------------ level management
  private async loadLevel(i: number) {
    this.unloadLevel();
    const def = this.levels[i];
    this.levelIndex = i;
    this.def = def;
    const t = def.theme;
    this.world = new World(def);
    this.view = new LevelView(def, this.world, QUALITY[save.data.settings.quality].props);
    this.scene.add(this.view.group);
    const q = QUALITY[save.data.settings.quality];
    this.env = new Environment(t, this.view.bounds, { city: q.city, dust: q.dust, traffic: q.traffic }, def.killY);
    this.scene.add(this.env.group);
    this.scene.fog = new THREE.FogExp2(t.fog, t.fogDensity);
    this.scene.background = new THREE.Color(t.skyTop);
    this.menuCurve = new THREE.CatmullRomCurve3(this.view.routePoints, false, 'centripetal');
    this.particles.clear();
    // compile shaders up-front to avoid hitches
    this.renderer.compile(this.scene, this.camera);
    await sleep(0);
  }

  private unloadLevel() {
    if (this.view) {
      this.scene.remove(this.view.group);
      this.view.dispose();
      this.view = null;
    }
    if (this.env) {
      this.scene.remove(this.env.group);
      this.env.dispose();
      this.env = null;
    }
    this.world = null;
  }

  async showMenu(level = save.data.lastLevel) {
    this.setState('menu');
    this.input.capture = false;
    this.input.exitLock();
    audio.setTheme(MENU_THEME);
    audio.setIntensity(1);
    if (!this.world || this.levelIndex !== level) await this.loadLevel(level);
    this.menuT = 0;
  }

  /** Switch the menu backdrop to another level (level select hover). */
  async previewLevel(i: number) {
    if (this.state !== 'menu' || this.loading || i === this.levelIndex) return;
    this.loading = true;
    this.ui.onFade(true);
    await sleep(220);
    await this.loadLevel(i);
    this.menuT = 0;
    this.ui.onFade(false);
    this.loading = false;
  }

  async startLevel(i: number) {
    if (this.loading) return;
    if (!save.isUnlocked(i)) return;
    this.loading = true;
    audio.unlock();
    if (!this.noLock) void this.input.requestLock();
    this.input.capture = true;
    this.ui.onFade(true);
    await sleep(380);
    await this.loadLevel(i);
    save.data.lastLevel = i;
    save.data.levels[i].attempts++;
    save.data.stats.sessions++;
    save.markDirty();
    this.resetRun();
    this.spawnPlayer();
    audio.setTheme(this.def!.theme.music);
    audio.setIntensity(1);
    // intro sweep
    this.introT = 0;
    this.view?.setBuild(0);
    const p = this.player;
    this.introLook.set(p.x - Math.sin(p.yaw) * 10, p.y + 1.5, p.z - Math.cos(p.yaw) * 10);
    this.introFrom.set(p.x + 14, p.y + 16, p.z + 22);
    this.setState('intro');
    this.ui.onIntro(this.def!);
    this.ui.onFade(false);
    this.loading = false;
  }

  private resetRun() {
    this.run.time = 0;
    this.run.started = false;
    this.run.deaths = 0;
    this.run.shards.clear();
    this.run.checkpoint = null;
    this.run.timeScale = 1;
    for (let k = 0; k < 3; k++) this.view?.setShardVisible(k, true);
  }

  private spawnPlayer() {
    const def = this.def!;
    const cp = this.run.checkpoint;
    if (cp) this.player.spawn(cp.pos[0], cp.pos[1] + (cp.gravity === 1 ? 0.01 : -0.01), cp.pos[2], cp.yaw, cp.gravity);
    else this.player.spawn(def.spawn[0], def.spawn[1] + 0.01, def.spawn[2], def.spawnYaw, 1);
    this.pitch = 0;
    this.roll = this.player.gDir === 1 ? 0 : Math.PI;
    this.eye = PHYS.HEIGHT - PHYS.EYE_OFFSET;
    this.dip = 0;
    this.dipVel = 0;
    this.world?.reset();
  }

  restart() {
    if (!this.def) return;
    void this.startLevel(this.levelIndex);
  }

  /** Quick restart without the intro (R key). */
  quickRestart() {
    if (!this.def || !this.world) return;
    save.data.levels[this.levelIndex].attempts++;
    save.markDirty();
    this.resetRun();
    this.spawnPlayer();
    this.view?.setBuild(1);
    this.setState('playing');
  }

  nextLevel() {
    const n = this.levelIndex + 1;
    if (n < this.levels.length && save.isUnlocked(n)) void this.startLevel(n);
    else void this.showMenu(this.levelIndex);
  }

  pause() {
    if (this.state !== 'playing') return;
    this.setState('paused');
    audio.setIntensity(0.35);
    this.input.clear();
  }

  async resume() {
    if (this.state !== 'paused') return;
    audio.unlock();
    if (!this.noLock) {
      const ok = await this.input.requestLock();
      if (!ok) {
        this.ui.onNeedClick(true);
      }
    }
    audio.setIntensity(1);
    this.clock.getDelta();
    this.setState('playing');
  }

  quitToMenu() {
    void this.showMenu(this.levelIndex);
  }

  private setState(s: GameState) {
    this.state = s;
    if (s !== 'playing') audio.setAmbience(0, 0, false);
    this.ui?.onState(s);
  }

  // ------------------------------------------------------------ main loop
  private frame() {
    let dt = this.clock.getDelta();
    if (dt > 0.1) dt = 0.1;
    this.fpsAcc += dt;
    this.fpsFrames++;
    if (this.fpsAcc >= 0.5) {
      this.fps = Math.round(this.fpsFrames / this.fpsAcc);
      this.fpsAcc = 0;
      this.fpsFrames = 0;
    }
    shared.uTime.value += dt;

    switch (this.state) {
      case 'menu':
      case 'boot':
        this.updateMenu(dt);
        break;
      case 'intro':
        this.updateIntro(dt);
        break;
      case 'playing':
        this.updatePlaying(dt);
        break;
      case 'dead':
        this.updateDead(dt);
        break;
      case 'complete':
        this.updateComplete(dt);
        break;
      case 'paused':
        break;
    }
    if (this.state !== 'paused') this.particles.update(dt * this.run.timeScale);
    if (this.view && this.world) this.view.sync(dt, this.run.checkpoint?.id ?? -1);
    if (this.env) this.env.update(dt, this.camera.position);
    this.flash = Math.max(0, this.flash - dt * 2.2);
    if (this.grade) {
      const u = this.grade.uniforms;
      u.uTime.value += dt;
      const sp = this.state === 'playing' ? Math.max(0, Math.min(1, (this.player.speed - 10) / 12)) : 0;
      u.uSpeed.value += (sp - u.uSpeed.value) * (1 - Math.exp(-dt * 6));
      u.uFlash.value = this.flash;
      if (this.def) {
        u.uTint.value.setHex(this.def.theme.primary);
        u.uFlashCol.value.setHex(this.def.theme.hazard);
      }
    }
    if (this.view) {
      const lp = shared.uLightPos.value;
      const n = this.view.nearestLights(this.camera.position, lp);
      const lc = shared.uLightCol.value;
      const hz = this.def?.theme.hazard ?? 0xff0000;
      for (let k = 0; k < 3; k++) lc[k].setHex(k < n ? hz : 0).multiplyScalar(0.5);
    }
    this.menuOrb.visible = this.state === 'menu' || this.state === 'boot';

    if (this.composer) this.composer.render();
    else this.renderer.render(this.scene, this.camera);
    this.input.endFrame();
  }

  private updateMenu(dt: number) {
    if (!this.world || !this.menuCurve) return;
    this.world.update(dt);
    this.menuT += dt;
    const len = this.menuCurve.getLength();
    const u = ((this.menuT * 9) / len) % 1;
    const p = this.menuCurve.getPointAt(u);
    const ahead = this.menuCurve.getPointAt(Math.min(1, u + 0.04));
    this.menuOrb.position.copy(p);
    const dir = ahead.clone().sub(p).setY(0).normalize();
    const cos = COLORS.find((x) => x.id === save.data.cosmetics.color);
    this.trail.update(dt, save.data.cosmetics.trail === 'none' ? 'pulse' : save.data.cosmetics.trail, cos?.id === 'spectrum' ? 'spectrum' : this.playerColor, p.x, p.y, p.z, 10, dir.x, dir.z);
    const camPos = p.clone().add(new THREE.Vector3(Math.sin(this.menuT * 0.15) * 9 - dir.x * 10, 5 + Math.sin(this.menuT * 0.2) * 1.5, -dir.z * 10 + 6));
    this.camera.position.lerp(camPos, 1 - Math.exp(-dt * 2));
    this.camera.up.set(0, 1, 0);
    this.camera.lookAt(p);
    this.camera.fov = 70;
    this.camera.updateProjectionMatrix();
    shared.uPlayerPos.value.copy(p);
  }

  private updateIntro(dt: number) {
    this.world!.update(dt);
    this.introT += dt;
    const k = Math.min(1, this.introT / 2.2);
    this.view?.setBuild(this.introT / 1.9);
    const e = 1 - Math.pow(1 - k, 3);
    const p = this.player;
    const eyePos = new THREE.Vector3(p.x, p.y + this.eye, p.z);
    this.camera.position.lerpVectors(this.introFrom, eyePos, e);
    const look = new THREE.Vector3().lerpVectors(new THREE.Vector3(p.x, p.y, p.z), this.introLook, e);
    this.camera.up.set(0, 1, 0);
    this.camera.lookAt(look);
    this.camera.fov = 70 + (save.data.settings.fov - 70) * e;
    this.camera.updateProjectionMatrix();
    shared.uPlayerPos.value.copy(eyePos);
    if (k >= 1) {
      this.view?.setBuild(1);
      this.setState('playing');
      this.clock.getDelta();
      if (!this.noLock && !this.input.locked) this.ui.onNeedClick(true);
    }
  }

  private readInput(): PlayerInput {
    const i = this.input;
    const inp = emptyInput();
    inp.mz = (i.isDown('KeyW', 'ArrowUp') ? 1 : 0) - (i.isDown('KeyS', 'ArrowDown') ? 1 : 0);
    inp.mx = (i.isDown('KeyD', 'ArrowRight') ? 1 : 0) - (i.isDown('KeyA', 'ArrowLeft') ? 1 : 0);
    inp.jumpPressed = i.wasPressed('Space');
    inp.jumpHeld = i.isDown('Space');
    inp.sprint = i.isDown('ShiftLeft', 'ShiftRight');
    inp.slideHeld = i.isDown('ControlLeft', 'ControlRight', 'KeyC');
    inp.slidePressed = i.wasPressed('ControlLeft', 'ControlRight', 'KeyC');
    if (this.testInput) Object.assign(inp, this.testInput);
    return inp;
  }

  private updatePlaying(dt: number) {
    const world = this.world!;
    const p = this.player;
    const s = save.data.settings;
    if (this.input.wasPressed('KeyR')) {
      this.quickRestart();
      return;
    }
    const needLock = !this.noLock && !this.input.locked;
    // mouse look
    const flip = Math.cos(this.roll) >= 0 ? 1 : -1;
    const sens = 0.0022 * s.sensitivity;
    p.yaw -= this.input.mouseDX * sens * flip;
    this.pitch -= this.input.mouseDY * sens * (s.invertY ? -1 : 1) * flip;
    this.pitch = Math.max(-1.55, Math.min(1.55, this.pitch));

    const inp = needLock ? emptyInput() : this.readInput();
    if (!this.run.started && (inp.mx || inp.mz || inp.jumpPressed)) this.run.started = true;

    this.acc += dt;
    let first = true;
    const startX = p.x;
    const startZ = p.z;
    while (this.acc >= PHYS.STEP) {
      this.acc -= PHYS.STEP;
      const stepInp = first ? inp : { ...inp, jumpPressed: false, slidePressed: false };
      first = false;
      world.update(PHYS.STEP);
      if (p.resolvePush(world)) {
        this.die();
        return;
      }
      p.step(PHYS.STEP, stepInp, world);
      if (this.checkHazards()) return;
    }
    if (this.run.started) this.run.time += dt;
    const st = save.data.stats;
    st.playTime += dt;
    save.data.levels[this.levelIndex].timePlayed += dt;
    st.distance += Math.hypot(p.x - startX, p.z - startZ);
    if (p.speed > st.maxSpeed) st.maxSpeed = p.speed;
    save.markDirty();

    this.handleEvents();
    this.checkTriggers();
    this.updateSoundscape(dt);
    this.updateCamera(dt, inp);
    const cos = COLORS.find((x) => x.id === save.data.cosmetics.color);
    const sp = p.speed;
    this.trail.update(dt, save.data.cosmetics.trail, cos?.id === 'spectrum' ? 'spectrum' : this.playerColor, p.x, p.y + p.gDir * 0.35, p.z, sp, sp > 0.1 ? p.vx / sp : 0, sp > 0.1 ? p.vz / sp : 0);
    this.ui.onHud({ time: this.run.time, speed: sp, shards: [0, 1, 2].map((k) => this.run.shards.has(k)), collectedNow: this.run.shards.size, airJumps: p.airJumps, grounded: p.grounded, fps: this.fps });
  }

  private stepAcc = 0;
  private warnedSolid: unknown = null;
  private shardPing = 0;

  /** Footsteps, world cues (collapses), blink warnings, laser hum, speed wind, shard shimmer. */
  private updateSoundscape(dt: number) {
    const p = this.player;
    const w = this.world!;
    if (p.grounded && !p.sliding && p.speed > 1.5) {
      this.stepAcc += p.speed * dt;
      if (this.stepAcc > (p.speed > 9 ? 2.6 : 2.1)) {
        this.stepAcc = 0;
        audio.play('step', Math.min(1, p.speed / 11));
      }
    } else this.stepAcc = 1.6;
    for (const s of w.sounds) {
      const d = Math.hypot(p.x - s.x, p.y - s.y, p.z - s.z);
      if (d < 30) audio.play(s.name, Math.max(0.25, 1 - d / 30));
    }
    w.sounds.length = 0;
    const g = p.ground;
    if (g && g.ent.blink && g.warn > 0.05) {
      if (this.warnedSolid !== g) {
        this.warnedSolid = g;
        audio.play('blinkwarn');
      }
    } else if (!g || g.warn === 0) this.warnedSolid = null;
    let hz = 0;
    const cy = p.y + p.gDir * 0.9;
    for (const l of w.lasers) {
      if (!l.active) continue;
      const dx = Math.max(l.minX - p.x, 0, p.x - l.maxX);
      const dy = Math.max(l.minY - cy, 0, cy - l.maxY);
      const dz = Math.max(l.minZ - p.z, 0, p.z - l.maxZ);
      const d = Math.hypot(dx, dy, dz);
      if (d < 6) hz = Math.max(hz, 1 - d / 6);
    }
    audio.setAmbience(p.speed, hz, !p.grounded);
    this.shardPing -= dt;
    if (this.shardPing <= 0) {
      this.shardPing = 0.3;
      for (const sh of w.shards) {
        if (this.run.shards.has(sh.index)) continue;
        if (Math.hypot(p.x - sh.pos[0], cy - sh.pos[1], p.z - sh.pos[2]) < 9) {
          audio.play('shardnear');
          this.shardPing = 1.1;
          break;
        }
      }
    }
  }

  private checkHazards(): boolean {
    const p = this.player;
    const w = this.world!;
    const def = this.def!;
    const b = p.aabb();
    const shrunk = { minX: b.minX + 0.08, maxX: b.maxX - 0.08, minY: b.minY + 0.05, maxY: b.maxY - 0.05, minZ: b.minZ + 0.08, maxZ: b.maxZ - 0.08 };
    if (w.hitsHazard(shrunk) || p.y < def.killY || p.y > def.killYTop) {
      this.die();
      return true;
    }
    return false;
  }

  private handleEvents() {
    const p = this.player;
    const st = save.data.stats;
    for (const e of p.events) {
      switch (e) {
        case 'jump':
          st.jumps++;
          audio.play('jump');
          this.pkv += 0.5;
          this.fk += 1.5;
          this.arms.kick('jump');
          break;
        case 'doublejump':
          st.doubleJumps++;
          audio.play('doublejump');
          this.pkv += 0.7;
          this.rkv += (Math.random() < 0.5 ? -1 : 1) * 0.9;
          this.fk += 5;
          this.arms.kick('doublejump');
          this.particles.ring(p.x, p.y, p.z, this.playerColor, 20, 4);
          break;
        case 'land':
          audio.play('land', Math.min(1, p.lastLandSpeed / 14));
          this.pkv -= Math.min(1, p.lastLandSpeed * 0.05);
          this.arms.kick('land', Math.min(1.4, p.lastLandSpeed / 12));
          this.view?.landOn(p.ground, Math.min(1.5, p.lastLandSpeed / 10));
          this.dipVel -= Math.min(2.4, p.lastLandSpeed * 0.12);
          break;
        case 'hardland':
          audio.play('hardland');
          this.pkv -= 1.5;
          this.arms.kick('hardland');
          this.view?.landOn(p.ground, 2);
          this.dipVel -= 3.2;
          if (save.data.settings.screenShake) this.shake = Math.max(this.shake, 0.25);
          for (let k = 0; k < 14; k++) this.particles.emit(p.x + (Math.random() - 0.5), p.y + 0.05 * p.gDir, p.z + (Math.random() - 0.5), (Math.random() - 0.5) * 5, p.gDir * Math.random() * 2, (Math.random() - 0.5) * 5, this.playerColor, 0.12, 0.5, 4, 0);
          break;
        case 'slide':
          st.slides++;
          audio.play('slide');
          this.arms.kick('slide');
          this.rkv += 0.4;
          break;
        case 'jumppad':
          st.padsUsed++;
          audio.play('jumppad');
          this.pkv += 1.1;
          this.fk += 10;
          this.arms.kick('pad');
          this.view?.kickPad(p.x, p.z);
          this.particles.burst(p.x, p.y, p.z, new THREE.Color(this.def!.theme.secondary), 30, 6, 0.2, 0.7, 0);
          break;
        case 'boost':
          st.padsUsed++;
          audio.play('boost');
          this.fk += 8;
          this.arms.kick('boost');
          this.view?.kickPad(p.x, p.z);
          if (save.data.settings.screenShake) this.shake = Math.max(this.shake, 0.12);
          break;
        case 'gravityflip':
          st.gravityFlips++;
          audio.play('gravity');
          break;
        case 'bonk':
          audio.play('bonk');
          this.pkv -= 0.6;
          break;
        case 'mantle':
          audio.play('mantle');
          this.pkv += 0.9;
          this.dipVel -= 1.5;
          this.arms.kick('mantle');
          break;
      }
    }
    p.events.length = 0;
  }

  private checkTriggers() {
    const p = this.player;
    const w = this.world!;
    const cy = p.y + (p.gDir * p.height) / 2;
    // shards
    for (const sh of w.shards) {
      if (this.run.shards.has(sh.index)) continue;
      const d = Math.hypot(p.x - sh.pos[0], cy - sh.pos[1], p.z - sh.pos[2]);
      if (d < 1.35) {
        this.run.shards.add(sh.index);
        this.view?.setShardVisible(sh.index, false);
        save.data.stats.shardsCollected++;
        audio.play('collect');
        this.particles.burst(sh.pos[0], sh.pos[1], sh.pos[2], new THREE.Color(0xffd23f), 50, 7, 0.22, 1);
        this.ui.onToast('DATA SHARD', `${this.run.shards.size} / 3 collected`, 'info');
      }
    }
    // checkpoints
    for (const cp of w.checkpoints) {
      if (this.run.checkpoint === cp || cp.gravity !== p.gDir) continue;
      if (Math.abs(p.x - cp.pos[0]) < 2.6 && Math.abs(p.z - cp.pos[2]) < 2.6 && Math.abs(p.y - cp.pos[1]) < 2.5) {
        // only progress forward along the level's checkpoint order
        const prevIdx = this.run.checkpoint ? w.checkpoints.indexOf(this.run.checkpoint) : -1;
        if (w.checkpoints.indexOf(cp) < prevIdx) continue;
        this.run.checkpoint = cp;
        save.data.stats.checkpoints++;
        audio.play('checkpoint');
        this.particles.ring(cp.pos[0], cp.pos[1] + 0.1 * cp.gravity, cp.pos[2], new THREE.Color(0x2bff88), 36, 7);
        this.ui.onToast('CHECKPOINT', 'Progress saved', 'checkpoint');
      }
    }
    // finish
    const f = w.finish;
    if (f && f.gravity === p.gDir) {
      const fb = { minX: f.pos[0] - f.width / 2, maxX: f.pos[0] + f.width / 2, minZ: f.pos[2] - 1.2, maxZ: f.pos[2] + 1.2, minY: f.gravity === 1 ? f.pos[1] - 0.5 : f.pos[1] - 5, maxY: f.gravity === 1 ? f.pos[1] + 5 : f.pos[1] + 0.5 };
      if (overlaps(p.aabb(), fb)) this.complete();
    }
  }

  private updateCamera(dt: number, inp: PlayerInput) {
    const p = this.player;
    const s = save.data.settings;
    const targetEye = p.height - PHYS.EYE_OFFSET;
    this.eye += (targetEye - this.eye) * (1 - Math.exp(-dt * 14));
    const targetRoll = p.gDir === 1 ? 0 : Math.PI;
    this.roll += (targetRoll - this.roll) * (1 - Math.exp(-dt * 7));
    // land dip spring
    this.dipVel += (-this.dip * 120 - this.dipVel * 14) * dt;
    this.dip += this.dipVel * dt;
    // impulse springs (jump / land / pad kicks)
    this.pkv += (-this.pk * 150 - this.pkv * 12) * dt;
    this.pk += this.pkv * dt;
    this.rkv += (-this.rk * 130 - this.rkv * 11) * dt;
    this.rk += this.rkv * dt;
    this.fk *= Math.exp(-dt * 4.5);
    // step / ledge visual smoothing (physics snaps instantly, the eye glides)
    p.stepVis *= Math.exp(-dt * 11);
    if (Math.abs(p.stepVis) < 1e-3) p.stepVis = 0;
    // run cycle bob: figure-eight, stronger when sprinting
    let bobY = 0;
    let bobX = 0;
    let bobRoll = 0;
    let bobPitch = 0;
    const running = p.grounded && !p.sliding && p.speed > 1;
    if (running) this.bobPhase += dt * p.speed * 1.25;
    if (s.headBob && running) {
      const amt = Math.min(1, p.speed / 9) * (p.speed > 9.5 ? 1.25 : 1);
      bobY = (Math.cos(this.bobPhase * 2) * 0.03 - 0.02) * amt;
      bobX = Math.sin(this.bobPhase) * 0.035 * amt;
      bobRoll = Math.sin(this.bobPhase) * 0.006 * amt;
      bobPitch = Math.cos(this.bobPhase * 2) * 0.004 * amt;
    }
    this.armPhase = this.bobPhase;
    // lean into strafing and into the lateral velocity (camera-space right = world right * gravity sign)
    const lat = (p.vx * Math.cos(p.yaw) - p.vz * Math.sin(p.yaw)) * p.gDir;
    const targetTilt = (p.grounded ? -inp.mx * 0.03 : -inp.mx * 0.018) - Math.max(-0.04, Math.min(0.04, lat * 0.0035)) + (p.sliding ? 0.05 : 0);
    this.tilt += (targetTilt - this.tilt) * (1 - Math.exp(-dt * 8));
    const lean = p.grounded && !p.sliding ? Math.min(0.02, Math.max(0, (p.speed - 8) * 0.006)) : 0;
    this.lean += (lean - this.lean) * (1 - Math.exp(-dt * 5));
    this.shake = Math.max(0, this.shake - dt * 1.5);
    const sh = this.shake * this.shake;
    const g = p.gDir;
    const cx = Math.cos(p.yaw);
    const sx = Math.sin(p.yaw);
    this.camera.position.set(
      p.x + cx * bobX * g + (Math.random() - 0.5) * sh,
      p.y + g * (this.eye + bobY + this.dip + p.stepVis) + (Math.random() - 0.5) * sh,
      p.z - sx * bobX * g + (Math.random() - 0.5) * sh,
    );
    this.camera.up.set(0, 1, 0);
    this.camera.rotation.set(this.pitch + (this.pk + bobPitch - this.lean) * g, p.yaw, this.roll + this.tilt + this.rk + bobRoll, 'YXZ');
    const fall = p.grounded ? 0 : Math.max(0, Math.min(8, (-p.vy * g - 12) * 0.4));
    const fovT = s.fov + Math.max(0, Math.min(16, (p.speed - 9) * 1.1)) + (p.sliding ? 4 : 0) + this.fk + fall;
    this.fovCur += (fovT - this.fovCur) * (1 - Math.exp(-dt * 5));
    this.camera.fov = this.fovCur;
    this.camera.updateProjectionMatrix();
    shared.uPlayerPos.value.set(p.x, p.y + g * 1.2, p.z);
    // first-person arms
    this.arms.group.visible = s.showArms && (this.state === 'playing' || this.state === 'paused');
    this.arms.update(dt, {
      speed: p.speed,
      vUp: p.vy * g,
      grounded: p.grounded,
      sliding: p.sliding,
      sprint: inp.sprint,
      phase: this.armPhase,
      strafe: inp.mx,
    });
  }

  private die() {
    if (this.state !== 'playing') return;
    const p = this.player;
    this.run.deaths++;
    save.data.stats.deaths++;
    save.data.levels[this.levelIndex].deaths++;
    save.markDirty();
    audio.play('death');
    this.flash = 0.9;
    this.particles.burst(p.x, p.y + p.gDir, p.z, new THREE.Color(this.def!.theme.hazard), 60, 9, 0.25, 1.1, 0);
    this.particles.burst(p.x, p.y + p.gDir, p.z, this.playerColor, 40, 6, 0.2, 1.2, 0);
    if (save.data.settings.screenShake) this.shake = 0.6;
    this.run.deadT = 0;
    this.setState('dead');
    this.ui.onDeath();
    const got = checkAchievements({});
    for (const a of got) this.ui.onToast('ACHIEVEMENT UNLOCKED', a.name, 'achievement');
  }

  private updateDead(dt: number) {
    this.run.deadT += dt;
    this.world!.update(dt);
    this.shake = Math.max(0, this.shake - dt);
    this.camera.position.x += (Math.random() - 0.5) * this.shake * 0.2;
    this.camera.position.y += (Math.random() - 0.5) * this.shake * 0.2;
    if (this.run.deadT > 0.75) {
      this.spawnPlayer();
      this.acc = 0;
      this.input.clear();
      this.setState('playing');
      audio.play('respawn');
      this.updateCamera(0.016, emptyInput());
    }
  }

  private complete() {
    const i = this.levelIndex;
    const def = this.def!;
    const L = save.data.levels[i];
    const time = this.run.time;
    const stars = time <= def.stars[0] ? 3 : time <= def.stars[1] ? 2 : 1;
    const prevBest = L.best;
    const newRecord = prevBest === null || time < prevBest;
    const beforeUnlocks = this.unlockedCosmetics();
    const prevShards = L.shards.filter(Boolean).length;
    L.completed = true;
    L.completions++;
    if (newRecord) L.best = time;
    L.stars = Math.max(L.stars, stars);
    for (const k of this.run.shards) L.shards[k] = true;
    if (this.run.deaths === 0) L.deathless = true;
    save.data.stats.completions++;
    if (i + 1 < this.levels.length) save.data.lastLevel = i + 1;
    save.saveNow();
    const achievements = checkAchievements({ level: i, deathsThisRun: this.run.deaths, shardsThisRun: this.run.shards.size, time, stars });
    const after = this.unlockedCosmetics();
    const unlocks = after.filter((x) => !beforeUnlocks.includes(x));
    audio.play('complete');
    this.particles.burst(this.player.x, this.player.y + 1.5 * this.player.gDir, this.player.z, new THREE.Color(def.theme.primary), 90, 10, 0.3, 1.6, -2);
    this.run.timeScale = 0.3;
    this.run.deadT = 0;
    this.setState('complete');
    this.input.capture = false;
    this.input.exitLock();
    this.ui.onComplete({
      level: i,
      time,
      best: L.best,
      prevBest,
      newRecord,
      stars,
      shards: [0, 1, 2].map((k) => this.run.shards.has(k)),
      newShards: L.shards.filter(Boolean).length - prevShards,
      deaths: this.run.deaths,
      achievements,
      unlocks,
    });
  }

  private unlockedCosmetics(): string[] {
    return [...COLORS.filter((c) => save.meets(c.req)).map((c) => 'Colour: ' + c.name), ...TRAILS.filter((t) => save.meets(t.req)).map((t) => 'Trail: ' + t.name)];
  }

  private updateComplete(dt: number) {
    // slow-motion orbit around the finish
    const sdt = dt * this.run.timeScale;
    this.world!.update(sdt);
    this.run.deadT += dt;
    this.run.timeScale = Math.min(1, this.run.timeScale + dt * 0.3);
    const p = this.player;
    const a = this.run.deadT * 0.25 + p.yaw;
    const r = 7 + this.run.deadT * 0.6;
    const g = p.gDir;
    const target = new THREE.Vector3(p.x + Math.sin(a) * r, p.y + g * (3 + this.run.deadT * 0.3), p.z + Math.cos(a) * r);
    this.camera.position.lerp(target, 1 - Math.exp(-dt * 1.5));
    this.camera.up.set(0, g, 0);
    this.camera.lookAt(p.x, p.y + g * 1.2, p.z);
    const cos = COLORS.find((x) => x.id === save.data.cosmetics.color);
    this.trail.update(dt, save.data.cosmetics.trail === 'none' ? 'pulse' : save.data.cosmetics.trail, cos?.id === 'spectrum' ? 'spectrum' : this.playerColor, p.x + Math.sin(this.run.deadT * 3) * 1.5, p.y + g * (1 + Math.sin(this.run.deadT * 2)), p.z + Math.cos(this.run.deadT * 3) * 1.5, 8, Math.cos(this.run.deadT * 3), -Math.sin(this.run.deadT * 3));
  }

  /** Test hook: move the player (automated browser tests only). */
  teleport(x: number, y: number, z: number, gDir: 1 | -1 = 1, yaw = this.player.yaw) {
    this.player.spawn(x, y, z, yaw, gDir);
    this.roll = gDir === 1 ? 0 : Math.PI;
  }

  /** Debug helpers for automated testing. */
  debug() {
    return {
      state: this.state,
      level: this.levelIndex,
      player: { x: this.player.x, y: this.player.y, z: this.player.z, vx: this.player.vx, vy: this.player.vy, vz: this.player.vz, grounded: this.player.grounded, gDir: this.player.gDir },
      time: this.run.time,
      deaths: this.run.deaths,
      shards: [...this.run.shards],
      checkpoint: this.run.checkpoint?.id ?? null,
    };
  }
}
