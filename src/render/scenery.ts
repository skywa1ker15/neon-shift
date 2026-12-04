import * as THREE from 'three';
import type { LevelDef, SolidEnt, Theme } from '../levels/types';
import { mulberry } from './environment';
import { shared } from './materials';

interface Box {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  minZ: number;
  maxZ: number;
}

const solidBox = (e: SolidEnt, pad = 0): Box => ({
  minX: e.center[0] - e.size[0] / 2 - pad,
  maxX: e.center[0] + e.size[0] / 2 + pad,
  minY: e.center[1] - e.size[1] / 2 - pad,
  maxY: e.center[1] + e.size[1] / 2 + pad,
  minZ: e.center[2] - e.size[2] / 2 - pad,
  maxZ: e.center[2] + e.size[2] / 2 + pad,
});
const hit = (a: Box, b: Box) => a.minX < b.maxX && a.maxX > b.minX && a.minY < b.maxY && a.maxY > b.minY && a.minZ < b.maxZ && a.maxZ > b.minZ;

type Shape = 'rock' | 'slab' | 'orb' | 'shard';

/**
 * Decorative world dressing built around the playable route: gantry arches,
 * support trusses, drifting debris and data columns. Purely visual.
 */
export class Scenery {
  group = new THREE.Group();
  private center = new THREE.Vector3();
  private debris: {
    mesh: THREE.InstancedMesh;
    wire: THREE.InstancedMesh;
    items: { p: THREE.Vector3; s: THREE.Vector3; rs: THREE.Vector3; ph: number; amp: number }[];
  } | null = null;
  private disposables: { dispose(): void }[] = [];
  private tmp = new THREE.Object3D();
  private time = 0;

  constructor(def: LevelDef, bounds: { min: THREE.Vector3; max: THREE.Vector3 }, props: number, shape: Shape) {
    const t = def.theme;
    this.center.copy(bounds.min).add(bounds.max).multiplyScalar(0.5);
    const solids = def.ents.filter((e): e is SolidEnt => e.kind === 'solid' && !e.ghost);
    const rng = mulberry(def.index * 977 + 13);

    const dark: THREE.Matrix4[] = [];
    const glow: THREE.Matrix4[] = [];
    const glowAlt: THREE.Matrix4[] = [];
    const add = (list: THREE.Matrix4[], cx: number, cy: number, cz: number, sx: number, sy: number, sz: number) => {
      this.tmp.position.set(cx, cy, cz);
      this.tmp.rotation.set(0, 0, 0);
      this.tmp.scale.set(sx, sy, sz);
      this.tmp.updateMatrix();
      list.push(this.tmp.matrix.clone());
    };

    // obstacles that arches must keep clear of
    const obstacles: (Box & { id: number })[] = [];
    const push = (b: Box, id = -1) => obstacles.push({ ...b, id });
    for (const e of def.ents) {
      if (e.kind === 'solid') push(solidBox(e, 0.4), e.id);
      else if (e.kind === 'laser') {
        const o = e.motion?.offset ?? [0, 0, 0];
        push({
          minX: Math.min(e.center[0], e.center[0] + o[0]) - e.size[0] / 2 - 0.8,
          maxX: Math.max(e.center[0], e.center[0] + o[0]) + e.size[0] / 2 + 0.8,
          minY: Math.min(e.center[1], e.center[1] + o[1]) - e.size[1] / 2 - 0.8,
          maxY: Math.max(e.center[1], e.center[1] + o[1]) + e.size[1] / 2 + 0.8,
          minZ: Math.min(e.center[2], e.center[2] + o[2]) - e.size[2] / 2 - 0.8,
          maxZ: Math.max(e.center[2], e.center[2] + o[2]) + e.size[2] / 2 + 0.8,
        });
      } else if (e.kind === 'sweeper')
        push({ minX: e.center[0] - e.radius - 1, maxX: e.center[0] + e.radius + 1, minY: e.center[1] - 3, maxY: e.center[1] + 4, minZ: e.center[2] - e.radius - 1, maxZ: e.center[2] + e.radius + 1 });
      else if (e.kind === 'finish') push({ minX: e.pos[0] - e.width, maxX: e.pos[0] + e.width, minY: e.pos[1] - 8, maxY: e.pos[1] + 12, minZ: e.pos[2] - 3, maxZ: e.pos[2] + 3 });
      else if (e.kind === 'checkpoint') push({ minX: e.pos[0] - 3, maxX: e.pos[0] + 3, minY: e.pos[1] - 3, maxY: e.pos[1] + 5, minZ: e.pos[2] - 3, maxZ: e.pos[2] + 3 });
      else if (e.kind === 'sign') push({ minX: e.pos[0] - 3, maxX: e.pos[0] + 3, minY: e.pos[1] - 2, maxY: e.pos[1] + 2, minZ: e.pos[2] - 3, maxZ: e.pos[2] + 3 });
      else if (e.kind === 'pad') push({ minX: e.center[0] - 3, maxX: e.center[0] + 3, minY: e.center[1], maxY: e.center[1] + 12, minZ: e.center[2] - 3, maxZ: e.center[2] + 3 });
      else if (e.kind === 'gravity') push({ minX: e.center[0] - e.size[0] / 2 - 1, maxX: e.center[0] + e.size[0] / 2 + 1, minY: e.center[1] - e.size[1] / 2, maxY: e.center[1] + e.size[1] / 2, minZ: e.center[2] - e.size[2] / 2 - 1, maxZ: e.center[2] + e.size[2] / 2 + 1 });
    }
    const clear = (b: Box, ignoreId: number) => {
      for (const o of obstacles) if (o.id !== ignoreId && hit(b, o)) return false;
      return true;
    };

    // ---- gantry arches + support trusses on the long, wide route platforms
    for (const e of solids) {
      if (e.motion || e.blink || e.collapse || e.style === 'wall' || e.style === 'glass' || e.style === 'door' || e.style === 'pillar') continue;
      if (e.route === undefined) continue;
      const [w, h, len] = e.size;
      const dir = e.flip ? -1 : 1;
      const top = e.center[1] + (dir * h) / 2;
      if (len >= 12 && w >= 5 && w <= 15) {
        const count = Math.floor((len - 4) / 15) + 1;
        for (let i = 0; i < count; i++) {
          const z = e.center[2] + len / 2 - 4 - i * 15;
          const H = 7.5;
          const hw = w / 2 + 0.55;
          const probe: Box = {
            minX: e.center[0] - hw - 0.3,
            maxX: e.center[0] + hw + 0.3,
            minY: dir === 1 ? top + 0.2 : top - H - 0.8,
            maxY: dir === 1 ? top + H + 0.8 : top - 0.2,
            minZ: z - 0.6,
            maxZ: z + 0.6,
          };
          if (!clear(probe, e.id)) continue;
          const cy = top + (dir * H) / 2;
          for (const sx of [-hw, hw]) {
            add(dark, e.center[0] + sx, cy, z, 0.34, H, 0.34);
            add(glow, e.center[0] + sx * 1.0, cy, z - 0.19, 0.06, H - 0.4, 0.04);
          }
          add(dark, e.center[0], top + dir * (H + 0.1), z, hw * 2 + 0.5, 0.3, 0.44);
          add(i % 2 ? glowAlt : glow, e.center[0], top + dir * (H - 0.12), z, hw * 2 - 0.3, 0.07, 0.07);
          // hanging light drops
          for (const f of [-0.5, 0.5]) add(glow, e.center[0] + f * (hw * 1.3), top + dir * (H - 0.9), z, 0.05, 1.4, 0.05);
        }
      }
      // corner trusses under big static platforms
      if (!e.flip && w * len > 55 && e.style !== 'start') {
        const depth = 44;
        for (const sx of [-1, 1])
          for (const sz of [-1, 1]) {
            const px = e.center[0] + sx * (w / 2 - 0.5);
            const pz = e.center[2] + sz * (len / 2 - 0.5);
            add(dark, px, top - h - depth / 2, pz, 0.4, depth, 0.4);
            add(glowAlt, px, top - h - depth / 2, pz + sz * 0.21, 0.05, depth, 0.03);
          }
        // cross braces
        for (let k = 1; k <= 3; k++) {
          const y = top - h - k * 7;
          add(dark, e.center[0], y, e.center[2] - (len / 2 - 0.5), w - 1, 0.18, 0.18);
          add(dark, e.center[0], y, e.center[2] + (len / 2 - 0.5), w - 1, 0.18, 0.18);
        }
      }
    }

    // meshes for the structural pieces
    const mk = (list: THREE.Matrix4[], mat: THREE.Material) => {
      if (!list.length) return;
      const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), mat, list.length);
      list.forEach((m, i) => mesh.setMatrixAt(i, m));
      mesh.instanceMatrix.needsUpdate = true;
      mesh.frustumCulled = false;
      this.disposables.push(mesh.geometry, mat);
      this.group.add(mesh);
    };
    mk(dark, new THREE.MeshBasicMaterial({ color: 0x0b0e1c, fog: true }));
    mk(glow, new THREE.MeshBasicMaterial({ color: new THREE.Color(t.primary).multiplyScalar(2.6), fog: true }));
    mk(glowAlt, new THREE.MeshBasicMaterial({ color: new THREE.Color(t.secondary).multiplyScalar(2.6), fog: true }));

    this.makeDebris(t, solids, props, shape, rng);
    this.makeColumns(t, solids, bounds, props, rng);
  }

  private makeDebris(t: Theme, solids: SolidEnt[], count: number, shape: Shape, rng: () => number) {
    const route = solids.filter((e) => e.route !== undefined);
    if (!route.length || count <= 0) return;
    const geo: THREE.BufferGeometry =
      shape === 'slab' ? new THREE.BoxGeometry(1, 0.28, 1) : shape === 'orb' ? new THREE.IcosahedronGeometry(1, 1) : shape === 'shard' ? new THREE.TetrahedronGeometry(1, 0) : new THREE.OctahedronGeometry(1, 0);
    const mesh = new THREE.InstancedMesh(geo, new THREE.MeshBasicMaterial({ color: shape === 'orb' ? 0x0d1124 : 0x0b0e1c, fog: true }), count);
    const wire = new THREE.InstancedMesh(
      geo,
      new THREE.MeshBasicMaterial({ color: new THREE.Color(rng() > 0.5 ? t.primary : t.secondary).multiplyScalar(1.5), wireframe: true, transparent: true, opacity: 0.4, blending: THREE.AdditiveBlending, depthWrite: false, fog: true }),
      count,
    );
    this.disposables.push(geo, mesh.material as THREE.Material, wire.material as THREE.Material);
    const items: NonNullable<Scenery['debris']>['items'] = [];
    const boxes = solids.map((e) => solidBox(e, 3));
    let tries = 0;
    while (items.length < count && tries++ < count * 25) {
      const r = route[Math.floor(rng() * route.length)];
      const ang = rng() * Math.PI * 2;
      const dist = 9 + rng() * 30;
      const p = new THREE.Vector3(r.center[0] + Math.cos(ang) * dist, r.center[1] + (rng() - 0.35) * 30, r.center[2] + Math.sin(ang) * dist);
      const s = (shape === 'orb' ? 0.5 : 0.4) + rng() * (shape === 'slab' ? 3 : 1.7);
      const b: Box = { minX: p.x - s, maxX: p.x + s, minY: p.y - s, maxY: p.y + s, minZ: p.z - s, maxZ: p.z + s };
      if (boxes.some((o) => hit(b, o))) continue;
      items.push({ p, s: new THREE.Vector3(s, s, s), rs: new THREE.Vector3((rng() - 0.5) * 0.9, (rng() - 0.5) * 0.9, (rng() - 0.5) * 0.9), ph: rng() * 6.28, amp: 0.3 + rng() * 0.9 });
    }
    mesh.count = wire.count = items.length;
    mesh.frustumCulled = wire.frustumCulled = false;
    this.debris = { mesh, wire, items };
    this.group.add(mesh, wire);
    this.updateDebris();
  }

  private updateDebris() {
    const d = this.debris;
    if (!d) return;
    const t = this.time;
    d.items.forEach((it, i) => {
      this.tmp.position.set(it.p.x, it.p.y + Math.sin(t * 0.6 + it.ph) * it.amp, it.p.z);
      this.tmp.rotation.set(it.rs.x * t + it.ph, it.rs.y * t, it.rs.z * t);
      this.tmp.scale.copy(it.s);
      this.tmp.updateMatrix();
      d.mesh.setMatrixAt(i, this.tmp.matrix);
      d.wire.setMatrixAt(i, this.tmp.matrix);
    });
    d.mesh.instanceMatrix.needsUpdate = true;
    d.wire.instanceMatrix.needsUpdate = true;
  }

  /** Tall pulsing data columns rising from the void. */
  private makeColumns(t: Theme, solids: SolidEnt[], bounds: { min: THREE.Vector3; max: THREE.Vector3 }, count: number, rng: () => number) {
    const n = Math.floor(count * 0.35);
    if (n <= 0) return;
    const geo = new THREE.BoxGeometry(1, 1, 1);
    const mat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: { uTime: shared.uTime, uA: { value: new THREE.Color(t.primary) }, uB: { value: new THREE.Color(t.secondary) } },
      vertexShader: /* glsl */ `
        attribute float aSeed;
        varying float vY; varying float vSeed;
        void main() {
          vSeed = aSeed;
          vec4 w = modelMatrix * instanceMatrix * vec4(position, 1.0);
          vY = w.y;
          gl_Position = projectionMatrix * viewMatrix * w;
        }`,
      fragmentShader: /* glsl */ `
        uniform float uTime; uniform vec3 uA; uniform vec3 uB;
        varying float vY; varying float vSeed;
        void main() {
          float band = fract(vY * 0.045 - uTime * (0.18 + vSeed * 0.25) + vSeed * 7.0);
          float pulse = smoothstep(0.0, 0.08, band) * (1.0 - smoothstep(0.08, 0.42, band));
          vec3 c = mix(uA, uB, vSeed);
          float a = 0.025 + pulse * 0.26;
          gl_FragColor = vec4(c * a * 1.3, a);
        }`,
    });
    const mesh = new THREE.InstancedMesh(geo, mat, n);
    const seeds = new Float32Array(n);
    const boxes = solids.map((e) => solidBox(e, 12));
    const minY = bounds.min.y - 60;
    let k = 0;
    for (let tries = 0; tries < n * 20 && k < n; tries++) {
      const a = rng() * Math.PI * 2;
      const r = 30 + rng() * 120;
      const x = this.center.x + Math.cos(a) * r;
      const z = this.center.z + Math.sin(a) * r;
      if (boxes.some((o) => x > o.minX && x < o.maxX && z > o.minZ && z < o.maxZ)) continue;
      const h = 80 + rng() * 220;
      this.tmp.position.set(x, minY + h / 2, z);
      this.tmp.rotation.set(0, 0, 0);
      const wdt = 0.2 + rng() * 0.35;
      this.tmp.scale.set(wdt, h, wdt);
      this.tmp.updateMatrix();
      mesh.setMatrixAt(k, this.tmp.matrix);
      seeds[k] = rng();
      k++;
    }
    mesh.count = k;
    geo.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seeds, 1));
    mesh.instanceMatrix.needsUpdate = true;
    mesh.frustumCulled = false;
    this.disposables.push(geo, mat);
    this.group.add(mesh);
  }

  /** Reveal animation 0..1: the whole dressing blooms outward from the course centre. */
  setReveal(k: number) {
    const e = k >= 1 ? 1 : Math.max(0.0001, 1 - Math.pow(1 - Math.max(0, (k - 0.25) / 0.75), 3));
    this.group.scale.setScalar(e);
    this.group.position.copy(this.center).multiplyScalar(1 - e);
  }

  update(dt: number) {
    this.time += dt;
    this.updateDebris();
  }

  dispose() {
    for (const d of this.disposables) d.dispose();
    this.debris?.mesh.dispose();
    this.debris?.wire.dispose();
  }
}

export function sceneryShape(index: number): Shape {
  return index === 6 ? 'slab' : index === 7 ? 'orb' : index === 3 || index === 9 ? 'shard' : 'rock';
}
