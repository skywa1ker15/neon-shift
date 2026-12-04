import * as THREE from 'three';
import type { World, SolidState, LaserState } from '../game/world';
import type { LevelDef, SolidEnt, Theme } from '../levels/types';
import { fieldMaterial, glowMaterial, hex, shared, surfaceMaterial, textTexture } from './materials';
import { Scenery, sceneryShape } from './scenery';

const unitBox = new THREE.BoxGeometry(1, 1, 1);

interface SolidView {
  s: SolidState;
  mesh: THREE.Mesh;
  mat: THREE.ShaderMaterial;
  own: boolean;
  baseY: number;
  delay: number;
  dip: number;
  dipV: number;
}

/** A decorative mesh that follows the level build-in animation. */
interface Extra {
  mesh: THREE.Mesh;
  baseY: number;
  ref: [number, number, number];
  delay: number;
}

/** Turns a level's World into Three.js objects and keeps them in sync. */
export class LevelView {
  group = new THREE.Group();
  private solids: SolidView[] = [];
  private lasers: { l: LaserState; mesh: THREE.Mesh; glow: THREE.Mesh }[] = [];
  private sweepers: { group: THREE.Group; idx: number }[] = [];
  private shardMeshes = new Map<number, THREE.Group>();
  private checkpointMeshes = new Map<number, { band: THREE.Mesh; ring: THREE.Mesh; mat: THREE.MeshBasicMaterial; ringMat: THREE.MeshBasicMaterial }>();
  private pads: THREE.Mesh[] = [];
  private padKick = new Map<THREE.Mesh, number>();
  private padRings: { mesh: THREE.Mesh; mat: THREE.MeshBasicMaterial; base: number; phase: number }[] = [];
  private finishRings: THREE.Mesh[] = [];
  private extras: Extra[] = [];
  private scenery: Scenery | null = null;
  /** level build-in progress 0..1 (1 = fully built) */
  private buildT = 1;
  private lastBuild = 1;
  private disposables: { dispose(): void }[] = [];
  private lightTargets: THREE.Vector3[] = [];
  readonly bounds = { min: new THREE.Vector3(Infinity, Infinity, Infinity), max: new THREE.Vector3(-Infinity, -Infinity, -Infinity) };
  routePoints: THREE.Vector3[] = [];

  constructor(public def: LevelDef, public world: World, props = 40) {
    const t = def.theme;
    const mats = this.makeMaterials(t);
    const worldSolids = new Map<number, SolidState>();
    for (const s of world.solids) worldSolids.set(s.ent.id, s);

    for (const e of def.ents) {
      switch (e.kind) {
        case 'solid': {
          const s = worldSolids.get(e.id);
          this.addSolid(e, s, mats, t);
          const b = this.bounds;
          b.min.min(new THREE.Vector3(e.center[0] - e.size[0] / 2, e.center[1] + (e.style === 'pillar' ? 0 : -e.size[1] / 2), e.center[2] - e.size[2] / 2));
          b.max.max(new THREE.Vector3(e.center[0] + e.size[0] / 2, e.center[1] + e.size[1] / 2, e.center[2] + e.size[2] / 2));
          break;
        }
        case 'laser':
          break;
        case 'sweeper': {
          const g = new THREE.Group();
          g.position.set(...e.center);
          const armMat = glowMaterial(t.hazard, 4);
          const haloMat = glowMaterial(t.hazard, 1.2, 0.35);
          this.disposables.push(armMat, haloMat);
          for (let i = 0; i < e.arms; i++) {
            const a = (i * Math.PI * 2) / e.arms;
            const arm = new THREE.Mesh(unitBox, armMat);
            arm.scale.set(e.radius, e.thickness * 1.2, e.thickness * 1.2);
            const halo = new THREE.Mesh(unitBox, haloMat);
            halo.scale.set(e.radius, e.thickness * 4, e.thickness * 4);
            const holder = new THREE.Group();
            holder.rotation.y = -a;
            arm.position.x = e.radius / 2;
            halo.position.x = e.radius / 2;
            holder.add(arm, halo);
            g.add(holder);
          }
          const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.45, 0.5, 16), glowMaterial(t.hazard, 2));
          g.add(hub);
          this.disposables.push(hub.geometry, hub.material as THREE.Material);
          this.group.add(g);
          this.sweepers.push({ group: g, idx: world.sweepers.findIndex((s) => s.ent === e) });
          this.lightTargets.push(new THREE.Vector3(...e.center));
          break;
        }
        case 'pad': {
          const isJump = e.type === 'jump';
          const color = isJump ? t.secondary : t.primary;
          const tex = padTexture(hex(color), isJump);
          this.disposables.push(tex);
          const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, color: new THREE.Color(2, 2, 2) });
          this.disposables.push(mat);
          const m = new THREE.Mesh(new THREE.PlaneGeometry(e.size[0], e.size[1]), mat);
          this.disposables.push(m.geometry);
          m.rotation.x = -Math.PI / 2;
          m.rotation.z = isJump ? 0 : -(e.yaw ?? 0);
          m.position.set(e.center[0], e.center[1] + 0.03, e.center[2]);
          m.userData.scroll = !isJump;
          this.pads.push(m);
          this.group.add(m);
          if (isJump) {
            const cone = new THREE.Mesh(new THREE.CylinderGeometry(e.size[0] * 0.35, e.size[0] * 0.45, 3, 20, 1, true), fieldMaterial(color, -1, 0.8));
            cone.position.set(e.center[0], e.center[1] + 1.5, e.center[2]);
            this.disposables.push(cone.geometry, cone.material as THREE.Material);
            this.group.add(cone);
            for (let i = 0; i < 3; i++) {
              const rm = new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(2.6), transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
              const ring = new THREE.Mesh(new THREE.RingGeometry(e.size[0] * 0.42, e.size[0] * 0.5, 40), rm);
              ring.rotation.x = -Math.PI / 2;
              ring.position.set(e.center[0], e.center[1], e.center[2]);
              this.disposables.push(rm, ring.geometry);
              this.group.add(ring);
              this.padRings.push({ mesh: ring, mat: rm, base: e.center[1], phase: i / 3 });
            }
          }
          break;
        }
        case 'gravity': {
          const color = e.mode === 'low' ? t.primary : t.secondary;
          const mat = fieldMaterial(color, e.mode === 'down' ? -1 : 1, e.mode === 'low' ? 0.35 : 1);
          const m = new THREE.Mesh(new THREE.BoxGeometry(...e.size), mat);
          m.position.set(...e.center);
          this.disposables.push(m.geometry, mat);
          this.group.add(m);
          if (e.mode !== 'low') {
            const tex = textTexture(e.mode === 'up' ? '▲ ▲ ▲' : '▼ ▼ ▼', 'GRAVITY ' + (e.mode === 'up' ? 'INVERT' : 'RESTORE'), hex(t.secondary), 1024, 320);
            const sm = new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide });
            const sign = new THREE.Mesh(new THREE.PlaneGeometry(4.5, 1.4), sm);
            sign.position.set(e.center[0], e.mode === 'up' ? e.center[1] - e.size[1] / 2 + 3.2 : e.center[1] + e.size[1] / 2 - 3.2, e.center[2] + e.size[2] / 2 + 0.05);
            if (e.mode === 'down') sign.rotation.z = Math.PI;
            this.disposables.push(tex, sm, sign.geometry);
            this.group.add(sign);
          }
          break;
        }
        case 'checkpoint': {
          const mat = glowMaterial(0x9ab4ff, 1.2, 0.5);
          const ringMat = glowMaterial(0x9ab4ff, 2.5);
          this.disposables.push(mat, ringMat);
          const up = e.gravity;
          const g = new THREE.Group();
          g.position.set(...e.pos);
          if (up === -1) g.rotation.z = Math.PI;
          g.rotation.y = e.yaw;
          for (const sx of [-1.6, 1.6]) {
            const pole = new THREE.Mesh(unitBox, ringMat);
            pole.scale.set(0.12, 2.6, 0.12);
            pole.position.set(sx, 1.3, 0);
            g.add(pole);
          }
          const band = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 2.4), mat);
          band.position.y = 1.2;
          (band.material as THREE.Material).side = THREE.DoubleSide;
          const ring = new THREE.Mesh(new THREE.RingGeometry(1.1, 1.3, 40), ringMat);
          ring.rotation.x = -Math.PI / 2;
          ring.position.y = 0.04;
          this.disposables.push(band.geometry, ring.geometry);
          g.add(band, ring);
          this.group.add(g);
          this.checkpointMeshes.set(e.id, { band, ring, mat, ringMat });
          break;
        }
        case 'shard': {
          const g = new THREE.Group();
          g.position.set(...e.pos);
          const core = new THREE.Mesh(new THREE.OctahedronGeometry(0.42, 0), glowMaterial(0xffd23f, 3.2));
          const shell = new THREE.Mesh(new THREE.OctahedronGeometry(0.7, 0), new THREE.MeshBasicMaterial({ color: new THREE.Color(0xffd23f).multiplyScalar(1.4), wireframe: true, transparent: true, opacity: 0.6, blending: THREE.AdditiveBlending, depthWrite: false }));
          const halo = new THREE.Mesh(new THREE.RingGeometry(0.85, 0.95, 32), glowMaterial(0xffb020, 2, 0.6));
          this.disposables.push(core.geometry, core.material as THREE.Material, shell.geometry, shell.material as THREE.Material, halo.geometry, halo.material as THREE.Material);
          const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 9, 8, 1, true), glowMaterial(0xffd23f, 1.6, 0.16));
          beam.position.y = 4.5;
          this.disposables.push(beam.geometry, beam.material as THREE.Material);
          g.add(core, shell, halo, beam);
          g.userData.phase = e.index * 1.7;
          this.group.add(g);
          this.shardMeshes.set(e.index, g);
          break;
        }
        case 'finish': {
          const g = new THREE.Group();
          g.position.set(...e.pos);
          if (e.gravity === -1) g.rotation.z = Math.PI;
          const frame = glowMaterial(t.primary, 3.5);
          this.disposables.push(frame);
          const H = 5;
          for (const sx of [-e.width / 2, e.width / 2]) {
            const p = new THREE.Mesh(unitBox, frame);
            p.scale.set(0.35, H, 0.35);
            p.position.set(sx, H / 2, 0);
            g.add(p);
          }
          const top = new THREE.Mesh(unitBox, frame);
          top.scale.set(e.width + 0.35, 0.35, 0.35);
          top.position.y = H;
          g.add(top);
          const curtain = new THREE.Mesh(new THREE.PlaneGeometry(e.width, H), fieldMaterial(0xffffff, 1, 1.2));
          curtain.position.y = H / 2;
          this.disposables.push(curtain.geometry, curtain.material as THREE.Material);
          g.add(curtain);
          const tex = textTexture('FINISH', undefined, hex(t.primary), 1024, 256);
          const sm = new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide });
          const sign = new THREE.Mesh(new THREE.PlaneGeometry(e.width, e.width / 4), sm);
          sign.position.y = H + 1.2;
          this.disposables.push(tex, sm, sign.geometry);
          g.add(sign);
          const beamMat = fieldMaterial(t.primary, 1, 0.55);
          const beam = new THREE.Mesh(new THREE.CylinderGeometry(e.width * 0.38, e.width * 0.38, 220, 20, 1, true), beamMat);
          beam.position.y = 110;
          this.disposables.push(beam.geometry, beamMat);
          g.add(beam);
          for (let i = 0; i < 2; i++) {
            const rm = glowMaterial(i ? t.secondary : t.primary, 2.6, 0.7);
            const ring = new THREE.Mesh(new THREE.TorusGeometry(e.width * (0.62 + i * 0.16), 0.07, 6, 64), rm);
            ring.position.y = H + 3.2 + i * 1.1;
            ring.rotation.x = Math.PI / 2;
            this.disposables.push(rm, ring.geometry);
            g.add(ring);
            this.finishRings.push(ring);
          }
          this.group.add(g);
          this.lightTargets.push(new THREE.Vector3(e.pos[0], e.pos[1] + 2, e.pos[2]));
          break;
        }
        case 'sign': {
          const col = e.color ?? t.primary;
          const tex = textTexture(e.text, e.sub, hex(col));
          const sm = new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, color: new THREE.Color(0.85, 0.85, 0.85) });
          const s = e.scale ?? 1;
          const sign = new THREE.Mesh(new THREE.PlaneGeometry(4.8 * s, 1.5 * s), sm);
          sign.position.set(...e.pos);
          sign.rotation.y = e.yaw;
          this.disposables.push(tex, sm, sign.geometry);
          this.group.add(sign);
          break;
        }
      }
    }

    for (const l of world.lasers) {
      const mesh = new THREE.Mesh(unitBox, glowMaterial(l.ent.color ?? t.hazard, 5));
      mesh.scale.set(...l.ent.size);
      const glow = new THREE.Mesh(unitBox, glowMaterial(l.ent.color ?? t.hazard, 1.4, 0.3));
      const [sx, sy, sz] = l.ent.size;
      glow.scale.set(sx < 0.5 ? sx * 4 : sx, sy < 0.5 ? sy * 4 : sy, sz < 0.5 ? sz * 4 : sz);
      this.disposables.push(mesh.material as THREE.Material, glow.material as THREE.Material);
      this.group.add(mesh, glow);
      // emitter caps at both ends
      const long = sx >= sy && sx >= sz ? 0 : sy >= sz ? 1 : 2;
      for (const sgn of [-1, 1]) {
        const cap = new THREE.Mesh(unitBox, glowMaterial(0x222233, 1));
        cap.scale.set(0.35, 0.35, 0.35);
        const off: [number, number, number] = [0, 0, 0];
        off[long] = (sgn * l.ent.size[long]) / 2;
        cap.position.set(...off);
        cap.scale.setComponent(long, 0.35 / Math.max(0.01, l.ent.size[long]));
        cap.scale.set(0.35 / sx, 0.35 / sy, 0.35 / sz);
        this.disposables.push(cap.material as THREE.Material);
        mesh.add(cap);
      }
      this.lasers.push({ l, mesh, glow });
      this.lightTargets.push(new THREE.Vector3(...l.ent.center));
    }

    // route points for menu flyover
    const route = def.ents
      .filter((e): e is SolidEnt => e.kind === 'solid' && e.route !== undefined)
      .sort((a, b) => a.route! - b.route!);
    for (const r of route) {
      const y = r.flip ? r.center[1] - r.size[1] / 2 - 2.2 : r.center[1] + r.size[1] / 2 + 2.2;
      this.routePoints.push(new THREE.Vector3(r.center[0], y, r.center[2]));
    }
    if (def.ents.find((e) => e.kind === 'finish')) {
      const f = def.ents.find((e) => e.kind === 'finish')!;
      if (f.kind === 'finish') this.routePoints.push(new THREE.Vector3(f.pos[0], f.pos[1] + 2.2, f.pos[2]));
    }
    if (this.routePoints.length < 2) this.routePoints.push(new THREE.Vector3(0, 3, 0), new THREE.Vector3(0, 3, -30));
    if (!isFinite(this.bounds.min.x)) {
      this.bounds.min.set(-50, -10, -100);
      this.bounds.max.set(50, 10, 0);
    }
    // build-in animation delays (by distance from the spawn point)
    const sp = new THREE.Vector3(...def.spawn);
    let maxD = 1;
    for (const v of this.solids) maxD = Math.max(maxD, sp.distanceTo(new THREE.Vector3(...v.s.ent.center)));
    for (const x of this.extras) maxD = Math.max(maxD, sp.distanceTo(new THREE.Vector3(...x.ref)));
    for (const v of this.solids) v.delay = Math.min(1, sp.distanceTo(new THREE.Vector3(...v.s.ent.center)) / maxD);
    for (const x of this.extras) x.delay = Math.min(1, sp.distanceTo(new THREE.Vector3(...x.ref)) / maxD);
    this.scenery = new Scenery(def, this.bounds, props, sceneryShape(def.index));
    this.group.add(this.scenery.group);
    this.sync(0, -1);
  }

  private makeMaterials(t: Theme) {
    const m = {
      platform: surfaceMaterial({ base: 0x0b0f1e, edge: t.primary, grid: t.grid, gridAmt: 0.45 }),
      start: surfaceMaterial({ base: 0x0b1020, edge: t.secondary, grid: t.secondary, gridAmt: 0.6, stripes: 0.6 }),
      wall: surfaceMaterial({ base: 0x080a16, edge: t.secondary, grid: t.grid, gridAmt: 0.22, glow: 1.6 }),
      pillar: surfaceMaterial({ base: 0x070912, edge: t.primary, grid: t.grid, gridAmt: 0.15, glow: 1.4 }),
      ceiling: surfaceMaterial({ base: 0x0a0c18, edge: t.hazard, grid: t.secondary, gridAmt: 0.3, glow: 2 }),
      door: surfaceMaterial({ base: 0x1a0812, edge: t.hazard, grid: t.hazard, gridAmt: 0.5, stripes: 1, glow: 3 }),
      glass: surfaceMaterial({ base: 0x0a1424, edge: t.secondary, grid: t.secondary, gridAmt: 0.25, transparent: true, glow: 1.5 }),
      deco: surfaceMaterial({ base: 0x0a0c16, edge: t.secondary, gridAmt: 0.1 }),
    };
    m.glass.uniforms.uAlpha.value = 0.28;
    for (const k of Object.values(m)) this.disposables.push(k);
    return m;
  }

  private addSolid(e: SolidEnt, s: SolidState | undefined, mats: ReturnType<LevelView['makeMaterials']>, t: Theme) {
    let mat: THREE.ShaderMaterial = mats[e.style as keyof typeof mats] ?? mats.platform;
    let own = false;
    if (e.collapse || e.blink) {
      own = true;
      mat = surfaceMaterial({
        base: e.collapse ? 0x160a10 : 0x0b0f1e,
        edge: e.collapse ? t.hazard : t.secondary,
        grid: e.collapse ? t.hazard : t.secondary,
        gridAmt: 0.5,
        transparent: true,
        stripes: e.collapse ? 0.5 : 0,
        warn: 0xffffff,
      });
      this.disposables.push(mat);
    } else if (e.motion && e.style === 'platform') {
      mat = mats.start;
    }
    const mesh = new THREE.Mesh(unitBox, mat);
    mesh.position.set(...e.center);
    mesh.scale.set(...e.size);
    this.group.add(mesh);
    if (s) this.solids.push({ s, mesh, mat, own, baseY: e.center[1], delay: 0, dip: 0, dipV: 0 });
    // decorative under-pillar for big static route platforms
    if (!e.motion && !e.blink && !e.collapse && e.style === 'platform' && !e.flip && e.size[0] * e.size[2] > 30 && e.route !== undefined && e.route % 2 === 0) {
      const p = new THREE.Mesh(unitBox, mats.pillar);
      const depth = 40;
      p.scale.set(Math.min(2, e.size[0] * 0.3), depth, Math.min(2, e.size[2] * 0.3));
      p.position.set(e.center[0], e.center[1] - e.size[1] / 2 - depth / 2, e.center[2]);
      this.group.add(p);
      this.extras.push({ mesh: p, baseY: p.position.y, ref: [...e.center], delay: 0 });
    }
    if (e.flip && !e.motion && e.size[0] * e.size[2] > 30) {
      const p = new THREE.Mesh(unitBox, mats.pillar);
      p.scale.set(1.2, 30, 1.2);
      p.position.set(e.center[0], e.center[1] + e.size[1] / 2 + 15, e.center[2]);
      this.group.add(p);
      this.extras.push({ mesh: p, baseY: p.position.y, ref: [...e.center], delay: 0 });
    }
  }

  /** Update visuals from simulation state. */
  sync(dt: number, activeCheckpoint: number) {
    const time = shared.uTime.value;
    const building = this.buildT < 1 || this.lastBuild < 1;
    for (const v of this.solids) {
      const s = v.s;
      // landing "press" spring
      if (v.dip !== 0 || v.dipV !== 0) {
        v.dipV += (-v.dip * 260 - v.dipV * 16) * dt;
        v.dip += v.dipV * dt;
        if (Math.abs(v.dip) < 1e-4 && Math.abs(v.dipV) < 1e-3) v.dip = v.dipV = 0;
      }
      let off = v.dip;
      let shown = true;
      if (building) {
        const local = this.buildLocal(v.delay);
        off += -(1 - local) * 18;
        shown = local > 0.001;
      }
      if (s.dynamic) {
        v.mesh.position.set(s.cx, s.cy + off, s.cz);
        v.mesh.visible = s.alpha > 0.01 && shown;
        if (v.own) {
          v.mat.uniforms.uAlpha.value = 0.25 + 0.75 * s.alpha;
          if (!s.active) v.mat.uniforms.uAlpha.value = s.alpha * 0.5;
          v.mat.uniforms.uWarn.value = s.warn;
        }
      } else if (off !== 0 || building) {
        v.mesh.position.y = v.baseY + off;
        v.mesh.visible = shown;
      } else if (v.mesh.position.y !== v.baseY) v.mesh.position.y = v.baseY;
    }
    if (building) {
      for (const x of this.extras) {
        const local = this.buildLocal(x.delay);
        x.mesh.position.y = x.baseY - (1 - local) * 18;
        x.mesh.visible = local > 0.001;
      }
      this.scenery?.setReveal(this.buildT);
    }
    this.lastBuild = this.buildT;
    this.scenery?.update(dt);
    for (const r of this.padRings) {
      const k = (time * 0.8 + r.phase) % 1;
      r.mesh.position.y = r.base + 0.05 + k * 2.4;
      r.mesh.scale.setScalar(1.15 - k * 0.5);
      r.mat.opacity = Math.sin(k * Math.PI) * 0.75;
    }
    for (const [m, kick] of this.padKick) {
      const nk = kick * Math.exp(-dt * 5);
      m.scale.setScalar(1 + nk * 0.4);
      if (nk < 0.01) {
        this.padKick.delete(m);
        m.scale.setScalar(1);
      } else this.padKick.set(m, nk);
    }
    for (let i = 0; i < this.finishRings.length; i++) {
      const r = this.finishRings[i];
      r.rotation.z = time * (i ? -1.1 : 0.8);
      r.rotation.x = Math.PI / 2 + Math.sin(time * 0.9 + i) * 0.35;
    }
    for (const L of this.lasers) {
      const l = L.l;
      L.mesh.position.set(l.cx, l.cy, l.cz);
      L.glow.position.copy(L.mesh.position);
      const vis = l.active || (l.warn > 0 && Math.sin(time * 50) > 0);
      L.mesh.visible = vis;
      L.glow.visible = l.active;
      if (!l.active && l.warn > 0) L.mesh.scale.set(...(l.ent.size.map((v) => (v < 0.5 ? v * 0.35 : v)) as [number, number, number]));
      else L.mesh.scale.set(...l.ent.size);
    }
    for (const sw of this.sweepers) {
      const st = this.world.sweepers[sw.idx];
      if (st) sw.group.rotation.y = -st.angle;
    }
    for (const [, g] of this.shardMeshes) {
      if (!g.visible) continue;
      const ph = g.userData.phase as number;
      g.children[0].rotation.y = time * 2 + ph;
      g.children[1].rotation.y = -time * 1.3 + ph;
      g.children[1].rotation.x = time * 0.7;
      g.children[2].lookAt(g.position.x, g.position.y, g.position.z + 10);
      g.children[2].scale.setScalar(1 + 0.15 * Math.sin(time * 4 + ph));
      g.position.y += Math.sin(time * 2 + ph) * 0.004;
    }
    for (const p of this.pads) {
      const tex = (p.material as THREE.MeshBasicMaterial).map!;
      if (p.userData.scroll) tex.offset.y = -((time * 1.5) % 1);
      else tex.rotation = time;
    }
    for (const [id, c] of this.checkpointMeshes) {
      const on = id === activeCheckpoint;
      const col = on ? 0x2bff88 : 0x9ab4ff;
      c.mat.color.setHex(col).multiplyScalar(on ? 1.6 : 0.8);
      c.ringMat.color.setHex(col).multiplyScalar(on ? 3.5 : 2);
      c.band.scale.y = on ? 1 : 0.55 + 0.1 * Math.sin(time * 3);
      c.ring.rotation.z = time * (on ? 2 : 0.5);
    }
    void dt;
  }

  /** 0..1 level build-in progress; platforms rise out of the void from the spawn outwards. */
  setBuild(k: number) {
    this.buildT = Math.max(0, Math.min(1, k));
  }

  private buildLocal(delay: number) {
    const local = Math.max(0, Math.min(1, (this.buildT - delay * 0.6) / 0.4));
    return 1 - Math.pow(1 - local, 3);
  }

  /** Press the platform under the player down a little (visual spring). */
  landOn(s: SolidState | null, strength: number) {
    const v = s && this.solids.find((x) => x.s === s);
    if (v) v.dipV -= 1.2 * strength;
  }

  /** Punch the pad nearest to a world position. */
  kickPad(x: number, z: number) {
    let best: THREE.Mesh | null = null;
    let bd = 9;
    for (const p of this.pads) {
      const d = Math.hypot(p.position.x - x, p.position.z - z);
      if (d < bd) {
        bd = d;
        best = p;
      }
    }
    if (best) this.padKick.set(best, 1);
  }

  setShardVisible(index: number, v: boolean) {
    const g = this.shardMeshes.get(index);
    if (g) g.visible = v;
  }

  /** Nearest hazard light positions for the shader's dynamic lights. */
  nearestLights(p: THREE.Vector3, out: THREE.Vector3[]): number {
    const pts = this.lasers.map((l) => l.mesh.position).concat(this.lightTargets.slice(0, 0));
    pts.sort((a, b) => a.distanceToSquared(p) - b.distanceToSquared(p));
    let n = 0;
    for (; n < out.length && n < pts.length; n++) out[n].copy(pts[n]);
    return n;
  }

  dispose() {
    this.scenery?.dispose();
    for (const d of this.disposables) d.dispose();
  }
}

function padTexture(color: string, jump: boolean): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d')!;
  g.strokeStyle = color;
  g.fillStyle = color;
  g.shadowColor = color;
  g.shadowBlur = 18;
  g.lineWidth = 10;
  g.strokeRect(14, 14, 228, 228);
  if (jump) {
    for (let r = 30; r <= 100; r += 35) {
      g.beginPath();
      g.arc(128, 128, r, 0, Math.PI * 2);
      g.stroke();
    }
  } else {
    g.lineWidth = 18;
    for (let i = 0; i < 3; i++) {
      const y = 70 + i * 60;
      g.beginPath();
      g.moveTo(60, y + 30);
      g.lineTo(128, y - 25);
      g.lineTo(196, y + 30);
      g.stroke();
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.center.set(0.5, 0.5);
  return t;
}
