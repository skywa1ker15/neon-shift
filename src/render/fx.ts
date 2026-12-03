import * as THREE from 'three';

/** Pooled additive particle system used for trails, bursts and dust kicks. */
export class Particles {
  readonly points: THREE.Points;
  private pos: Float32Array;
  private col: Float32Array;
  private size: Float32Array;
  private alpha: Float32Array;
  private vel: Float32Array;
  private life: Float32Array;
  private maxLife: Float32Array;
  private baseSize: Float32Array;
  private drag: Float32Array;
  private grav: Float32Array;
  private cursor = 0;

  constructor(private count = 900) {
    this.pos = new Float32Array(count * 3);
    this.col = new Float32Array(count * 3);
    this.size = new Float32Array(count);
    this.alpha = new Float32Array(count);
    this.vel = new Float32Array(count * 3);
    this.life = new Float32Array(count);
    this.maxLife = new Float32Array(count);
    this.baseSize = new Float32Array(count);
    this.drag = new Float32Array(count);
    this.grav = new Float32Array(count);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('color', new THREE.BufferAttribute(this.col, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('size', new THREE.BufferAttribute(this.size, 1).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('alpha', new THREE.BufferAttribute(this.alpha, 1).setUsage(THREE.DynamicDrawUsage));
    const mat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: { uPR: { value: Math.min(window.devicePixelRatio, 2) } },
      vertexShader: /* glsl */ `
        attribute float size; attribute float alpha; attribute vec3 color;
        uniform float uPR;
        varying vec3 vCol; varying float vA;
        void main(){
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          gl_PointSize = size * uPR * (300.0 / max(0.1, -mv.z));
          vCol = color; vA = alpha;
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: /* glsl */ `
        varying vec3 vCol; varying float vA;
        void main(){
          float d = length(gl_PointCoord - 0.5);
          float a = smoothstep(0.5, 0.0, d) * vA;
          if (a < 0.003) discard;
          gl_FragColor = vec4(vCol * a * 2.5, a);
        }
      `,
    });
    this.points = new THREE.Points(geo, mat);
    this.points.frustumCulled = false;
  }

  emit(x: number, y: number, z: number, vx: number, vy: number, vz: number, color: THREE.Color, size: number, life: number, drag = 1, grav = 0) {
    const i = this.cursor;
    this.cursor = (this.cursor + 1) % this.count;
    this.pos[i * 3] = x;
    this.pos[i * 3 + 1] = y;
    this.pos[i * 3 + 2] = z;
    this.vel[i * 3] = vx;
    this.vel[i * 3 + 1] = vy;
    this.vel[i * 3 + 2] = vz;
    this.col[i * 3] = color.r;
    this.col[i * 3 + 1] = color.g;
    this.col[i * 3 + 2] = color.b;
    this.baseSize[i] = size;
    this.life[i] = life;
    this.maxLife[i] = life;
    this.drag[i] = drag;
    this.grav[i] = grav;
  }

  burst(x: number, y: number, z: number, color: THREE.Color, n = 40, speed = 6, size = 0.25, life = 0.9, grav = -6) {
    for (let k = 0; k < n; k++) {
      const u = Math.random() * 2 - 1;
      const th = Math.random() * Math.PI * 2;
      const r = Math.sqrt(1 - u * u);
      const s = speed * (0.4 + Math.random() * 0.6);
      this.emit(x, y, z, r * Math.cos(th) * s, u * s, r * Math.sin(th) * s, color, size * (0.6 + Math.random() * 0.8), life * (0.6 + Math.random() * 0.6), 2.2, grav);
    }
  }

  ring(x: number, y: number, z: number, color: THREE.Color, n = 24, speed = 5) {
    for (let k = 0; k < n; k++) {
      const th = (k / n) * Math.PI * 2;
      this.emit(x, y, z, Math.cos(th) * speed, 0.3, Math.sin(th) * speed, color, 0.18, 0.5, 4, 0);
    }
  }

  update(dt: number) {
    for (let i = 0; i < this.count; i++) {
      if (this.life[i] <= 0) {
        if (this.alpha[i] !== 0) {
          this.alpha[i] = 0;
          this.size[i] = 0;
        }
        continue;
      }
      this.life[i] -= dt;
      const d = Math.exp(-this.drag[i] * dt);
      this.vel[i * 3] *= d;
      this.vel[i * 3 + 1] = this.vel[i * 3 + 1] * d + this.grav[i] * dt;
      this.vel[i * 3 + 2] *= d;
      this.pos[i * 3] += this.vel[i * 3] * dt;
      this.pos[i * 3 + 1] += this.vel[i * 3 + 1] * dt;
      this.pos[i * 3 + 2] += this.vel[i * 3 + 2] * dt;
      const k = Math.max(0, this.life[i] / this.maxLife[i]);
      this.alpha[i] = k;
      this.size[i] = this.baseSize[i] * (0.4 + 0.6 * k);
    }
    const g = this.points.geometry;
    g.attributes.position.needsUpdate = true;
    g.attributes.color.needsUpdate = true;
    g.attributes.size.needsUpdate = true;
    g.attributes.alpha.needsUpdate = true;
  }

  clear() {
    this.life.fill(0);
  }

  dispose() {
    this.points.geometry.dispose();
    (this.points.material as THREE.Material).dispose();
  }
}

/** Emits the cosmetic player trail in the selected style. */
export class Trail {
  private acc = 0;
  private t = 0;
  private tmp = new THREE.Color();
  constructor(private ps: Particles) {}

  update(dt: number, style: string, color: THREE.Color | 'spectrum', x: number, y: number, z: number, speed: number, dirX: number, dirZ: number) {
    this.t += dt;
    if (style === 'none') return;
    const rate = style === 'comet' ? 70 : style === 'glitch' ? 40 : 45;
    const moving = Math.min(1, speed / 6);
    this.acc += dt * rate * (0.25 + moving);
    const c = color === 'spectrum' ? this.tmp.setHSL((this.t * 0.25) % 1, 1, 0.55) : color;
    while (this.acc >= 1) {
      this.acc -= 1;
      // emit slightly behind the movement direction
      const bx = x - dirX * 0.6;
      const bz = z - dirZ * 0.6;
      switch (style) {
        case 'pulse':
          this.ps.emit(bx + rnd(0.25), y + rnd(0.2), bz + rnd(0.25), rnd(0.3), 0.4, rnd(0.3), c, 0.16, 0.9, 1, 0);
          break;
        case 'comet':
          this.ps.emit(bx + rnd(0.12), y + rnd(0.12), bz + rnd(0.12), rnd(0.1), 0.1, rnd(0.1), c, 0.32, 1.6, 0.4, 0);
          break;
        case 'helix': {
          const a = this.t * 14;
          const px = -dirZ;
          const pz = dirX;
          this.ps.emit(bx + px * Math.cos(a) * 0.45, y + Math.sin(a) * 0.45, bz + pz * Math.cos(a) * 0.45, 0, 0, 0, c, 0.18, 1.1, 1, 0);
          this.ps.emit(bx - px * Math.cos(a) * 0.45, y - Math.sin(a) * 0.45, bz - pz * Math.cos(a) * 0.45, 0, 0, 0, c, 0.18, 1.1, 1, 0);
          break;
        }
        case 'glitch':
          if (Math.random() < 0.6)
            this.ps.emit(bx + Math.round(rnd(0.6) * 4) / 4, y + Math.round(rnd(0.5) * 4) / 4, bz + Math.round(rnd(0.6) * 4) / 4, 0, 0, 0, Math.random() < 0.2 ? WHITE : c, 0.22, 0.35 + Math.random() * 0.5, 0, 0);
          break;
        case 'prism': {
          const pc = this.tmp.setHSL((this.t * 0.6 + Math.random() * 0.15) % 1, 1, 0.6);
          this.ps.emit(bx + rnd(0.3), y + rnd(0.3), bz + rnd(0.3), rnd(0.6), rnd(0.6), rnd(0.6), pc, 0.2, 1.1, 1.2, 0);
          break;
        }
      }
    }
  }
}

const WHITE = new THREE.Color(1, 1, 1);
const rnd = (s: number) => (Math.random() * 2 - 1) * s;
