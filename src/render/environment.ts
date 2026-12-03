import * as THREE from 'three';
import type { Theme } from '../levels/types';
import { shared } from './materials';

export interface Bounds {
  min: THREE.Vector3;
  max: THREE.Vector3;
}

export interface EnvQuality {
  city: number;
  dust: number;
  traffic: number;
}

/** Sky dome, distant city, abyss grid, floating dust and sky traffic. */
export class Environment {
  group = new THREE.Group();
  private dust!: THREE.Points;
  private dustBase = new THREE.Vector3();
  private traffic!: THREE.InstancedMesh;
  private trafficData: { a: THREE.Vector3; b: THREE.Vector3; t: number; speed: number }[] = [];
  private tmp = new THREE.Object3D();
  private beams: { m: THREE.Mesh; base: number; speed: number; amp: number }[] = [];
  private rings: { m: THREE.Mesh; sx: number; sy: number }[] = [];
  private time = 0;

  constructor(theme: Theme, bounds: Bounds, q: EnvQuality, killY: number) {
    const center = bounds.min.clone().add(bounds.max).multiplyScalar(0.5);
    const extent = Math.max(bounds.max.x - bounds.min.x, bounds.max.z - bounds.min.z) / 2;
    this.group.add(this.makeSky(theme, center));
    this.group.add(this.makeCity(theme, center, extent, q.city, bounds));
    this.group.add(this.makeAbyss(theme, center, killY));
    this.dust = this.makeDust(theme, q.dust);
    this.group.add(this.dust);
    this.traffic = this.makeTraffic(theme, center, extent, q.traffic, bounds);
    this.group.add(this.traffic);
    this.makeBeams(theme, center, extent, bounds, Math.max(4, Math.round(q.traffic / 4)));
    this.makeRings(theme, center, extent, bounds);
  }

  /** Sweeping searchlight cones rising from the city. */
  private makeBeams(t: Theme, center: THREE.Vector3, extent: number, b: Bounds, count: number) {
    const geo = new THREE.CylinderGeometry(9, 0.6, 320, 20, 1, true);
    geo.translate(0, 160, 0);
    const rng = mulberry(31);
    for (let i = 0; i < count; i++) {
      const col = new THREE.Color(i % 2 ? t.primary : t.secondary);
      const mat = new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        uniforms: { uColor: { value: col }, uTime: shared.uTime },
        vertexShader: /* glsl */ `
          varying float vH; varying vec3 vN; varying vec3 vV;
          void main() {
            vH = position.y / 320.0;
            vec4 w = modelMatrix * vec4(position, 1.0);
            vN = normalize(mat3(modelMatrix) * normal);
            vV = normalize(cameraPosition - w.xyz);
            gl_Position = projectionMatrix * viewMatrix * w;
          }`,
        fragmentShader: /* glsl */ `
          uniform vec3 uColor; uniform float uTime;
          varying float vH; varying vec3 vN; varying vec3 vV;
          void main() {
            float rim = pow(1.0 - abs(dot(vN, vV)), 1.5);
            float fade = (1.0 - vH) * smoothstep(0.0, 0.04, vH);
            float flick = 0.85 + 0.15 * sin(uTime * 3.0 + vH * 20.0);
            float a = (0.05 + 0.25 * (1.0 - rim)) * fade * flick;
            gl_FragColor = vec4(uColor * a * 1.4, a);
          }`,
      });
      const m = new THREE.Mesh(geo, mat);
      const a = rng() * Math.PI * 2;
      const r = extent + 60 + rng() * 120;
      m.position.set(center.x + Math.cos(a) * r, b.min.y - 30, center.z + Math.sin(a) * r);
      m.rotation.y = a;
      m.frustumCulled = false;
      m.renderOrder = -1;
      this.group.add(m);
      this.beams.push({ m, base: rng() * Math.PI * 2, speed: 0.15 + rng() * 0.25, amp: 0.25 + rng() * 0.3 });
    }
  }

  /** Giant slowly rotating holo rings floating far beyond the course. */
  private makeRings(t: Theme, center: THREE.Vector3, extent: number, b: Bounds) {
    const rng = mulberry(57);
    const cols = [t.primary, t.secondary, t.city];
    for (let i = 0; i < 3; i++) {
      const R = 40 + i * 22;
      const geo = new THREE.TorusGeometry(R, 0.5 + i * 0.2, 6, 96);
      const mat = new THREE.MeshBasicMaterial({ color: new THREE.Color(cols[i]).multiplyScalar(2.2), transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
      const m = new THREE.Mesh(geo, mat);
      const a = rng() * Math.PI * 2;
      const r = extent + 140 + i * 60;
      m.position.set(center.x + Math.cos(a) * r, b.max.y + 30 + rng() * 40, center.z + Math.sin(a) * r);
      m.lookAt(center);
      m.frustumCulled = false;
      this.group.add(m);
      // inner segmented ring
      const seg = new THREE.Mesh(new THREE.TorusGeometry(R * 0.82, 0.25, 4, 48, Math.PI * 1.4), mat.clone());
      m.add(seg);
      this.rings.push({ m: seg, sx: 0.2 + rng() * 0.2, sy: 0 });
      this.rings.push({ m, sx: 0, sy: 0.03 + rng() * 0.04 });
    }
  }

  private makeSky(t: Theme, center: THREE.Vector3) {
    const geo = new THREE.SphereGeometry(1400, 48, 24);
    const mat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: {
        uTop: { value: new THREE.Color(t.skyTop) },
        uHor: { value: new THREE.Color(t.skyHorizon) },
        uSun: { value: new THREE.Color(t.primary) },
        uSun2: { value: new THREE.Color(t.secondary) },
        uTime: shared.uTime,
      },
      vertexShader: /* glsl */ `
        varying vec3 vDir;
        void main(){ vDir = normalize(position); vec4 p = projectionMatrix * modelViewMatrix * vec4(position,1.0); gl_Position = p.xyww; }
      `,
      fragmentShader: /* glsl */ `
        uniform vec3 uTop; uniform vec3 uHor; uniform vec3 uSun; uniform vec3 uSun2; uniform float uTime;
        varying vec3 vDir;
        float hash(vec3 p){ p = fract(p*0.3183099+.1); p*=17.0; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
        void main(){
          vec3 d = normalize(vDir);
          float h = d.y;
          vec3 col = mix(uHor, uTop, smoothstep(-0.05, 0.55, h));
          col = mix(col, uHor * 0.35, smoothstep(0.0, -0.4, h));
          // horizon glow band
          col += uHor * 0.9 * exp(-abs(h) * 14.0);
          // synth sun
          vec3 sd = normalize(vec3(0.0, 0.11, -1.0));
          float ang = acos(clamp(dot(d, sd), -1.0, 1.0));
          float r = 0.16;
          if (ang < r) {
            float yy = (d.y - sd.y) / r;
            float stripe = step(0.0, sin((yy + uTime * 0.03) * 38.0)) ;
            float cut = yy < -0.05 ? stripe : 1.0;
            vec3 sc = mix(uSun2, uSun, clamp(yy * 0.5 + 0.5, 0.0, 1.0));
            col = mix(col, sc * 2.2, cut * smoothstep(r, r - 0.006, ang));
          }
          col += uSun * 0.35 * exp(-ang * 7.0);
          // stars
          vec3 sp = floor(d * 380.0);
          float s = hash(sp);
          float tw = 0.6 + 0.4 * sin(uTime * 2.0 + s * 50.0);
          col += vec3(step(0.9975, s)) * smoothstep(0.05, 0.4, h) * tw * 1.4;
          gl_FragColor = vec4(col, 1.0);
          #include <colorspace_fragment>
        }
      `,
    });
    const m = new THREE.Mesh(geo, mat);
    m.position.copy(center);
    m.renderOrder = -10;
    m.frustumCulled = false;
    m.onBeforeRender = (_r, _s, cam) => m.position.copy(cam.position);
    return m;
  }

  private makeCity(t: Theme, center: THREE.Vector3, extent: number, count: number, b: Bounds) {
    const geo = new THREE.BoxGeometry(1, 1, 1);
    geo.translate(0, 0.5, 0);
    const mat = new THREE.ShaderMaterial({
      fog: true,
      uniforms: {
        ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog),
        uCol: { value: new THREE.Color(t.city) },
        uSec: { value: new THREE.Color(t.secondary) },
        uTime: shared.uTime,
      },
      vertexShader: /* glsl */ `
        varying vec3 vW; varying vec3 vN; varying float vSeed; varying float vTopY;
        #include <common>
        #include <fog_pars_vertex>
        void main(){
          vec4 w = modelMatrix * instanceMatrix * vec4(position, 1.0);
          vW = w.xyz;
          vN = normal;
          vSeed = fract(sin(instanceMatrix[3].x * 12.9898 + instanceMatrix[3].z * 78.233) * 43758.5453);
          vTopY = instanceMatrix[3].y + instanceMatrix[1].y;
          vec4 mvPosition = viewMatrix * w;
          gl_Position = projectionMatrix * mvPosition;
          #include <fog_vertex>
        }
      `,
      fragmentShader: /* glsl */ `
        uniform vec3 uCol; uniform vec3 uSec; uniform float uTime;
        varying vec3 vW; varying vec3 vN; varying float vSeed; varying float vTopY;
        #include <common>
        #include <fog_pars_fragment>
        float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7))) * 43758.5453); }
        void main(){
          vec3 n = abs(vN);
          vec3 col = vec3(0.012, 0.014, 0.03);
          if (n.y < 0.5) {
            vec2 p = vec2(n.x > 0.5 ? vW.z : vW.x, vW.y);
            vec2 cell = floor(p / vec2(2.2, 3.0));
            vec2 f = fract(p / vec2(2.2, 3.0));
            float win = step(0.25, f.x) * step(f.x, 0.75) * step(0.3, f.y) * step(f.y, 0.7);
            float on = step(0.62 + 0.2 * vSeed, hash(cell + vSeed * 31.0));
            float flick = 0.75 + 0.25 * sin(uTime * (1.0 + hash(cell) * 3.0) + hash(cell) * 40.0);
            vec3 wc = mix(uCol, uSec, step(0.8, hash(cell * 1.7)));
            col += wc * win * on * flick * 1.3;
            // roof edge strip
            col += uCol * 2.5 * (1.0 - smoothstep(0.0, 0.6, vTopY - vW.y));
          } else {
            col += uCol * 0.05;
          }
          gl_FragColor = vec4(col, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
          #include <fog_fragment>
        }
      `,
    });
    const mesh = new THREE.InstancedMesh(geo, mat, count);
    const rng = mulberry(1337);
    const o = new THREE.Object3D();
    const baseY = b.min.y - 80;
    for (let i = 0; i < count; i++) {
      const a = rng() * Math.PI * 2;
      const r = extent + 70 + rng() * 360;
      const w = 12 + rng() * 26;
      const d = 12 + rng() * 26;
      const h = 60 + rng() * 140 + (b.max.y - b.min.y) * rng();
      o.position.set(center.x + Math.cos(a) * r, baseY, center.z + Math.sin(a) * r);
      o.scale.set(w, h, d);
      o.rotation.set(0, 0, 0);
      o.updateMatrix();
      mesh.setMatrixAt(i, o.matrix);
    }
    mesh.frustumCulled = false;
    return mesh;
  }

  private makeAbyss(t: Theme, center: THREE.Vector3, killY: number) {
    const geo = new THREE.PlaneGeometry(3000, 3000, 1, 1);
    geo.rotateX(-Math.PI / 2);
    const mat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: {
        uCol: { value: new THREE.Color(t.grid) },
        uTime: shared.uTime,
        uCenter: { value: center.clone() },
      },
      vertexShader: /* glsl */ `
        varying vec3 vW;
        void main(){ vec4 w = modelMatrix * vec4(position,1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }
      `,
      fragmentShader: /* glsl */ `
        uniform vec3 uCol; uniform float uTime; uniform vec3 uCenter;
        varying vec3 vW;
        void main(){
          vec2 p = vW.xz / 8.0;
          p.y += uTime * 0.4;
          vec2 f = abs(fract(p) - 0.5);
          float w = fwidth(p.x) + fwidth(p.y);
          float line = 1.0 - smoothstep(0.0, w * 1.2 + 0.01, 0.5 - max(f.x, f.y));
          float dist = length(vW.xz - uCenter.xz);
          float fade = exp(-dist * 0.0045);
          float a = line * fade * 0.9 + fade * 0.08;
          gl_FragColor = vec4(uCol * 1.5 * a, a);
        }
      `,
    });
    const m = new THREE.Mesh(geo, mat);
    m.position.set(center.x, killY - 40, center.z);
    return m;
  }

  private makeDust(t: Theme, count: number) {
    const geo = new THREE.BufferGeometry();
    const pos = new Float32Array(count * 3);
    const seed = new Float32Array(count);
    const rng = mulberry(42);
    for (let i = 0; i < count; i++) {
      pos[i * 3] = (rng() - 0.5) * 80;
      pos[i * 3 + 1] = (rng() - 0.5) * 50;
      pos[i * 3 + 2] = (rng() - 0.5) * 80;
      seed[i] = rng();
    }
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('seed', new THREE.BufferAttribute(seed, 1));
    const mat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uTime: shared.uTime,
        uCam: { value: new THREE.Vector3() },
        uA: { value: new THREE.Color(t.primary) },
        uB: { value: new THREE.Color(t.secondary) },
        uPR: { value: Math.min(window.devicePixelRatio, 2) },
      },
      vertexShader: /* glsl */ `
        attribute float seed;
        uniform float uTime; uniform vec3 uCam; uniform float uPR;
        varying float vSeed; varying float vFade;
        void main(){
          vec3 p = position;
          p.y += uTime * (0.3 + seed * 0.6);
          p.x += sin(uTime * 0.3 + seed * 30.0) * 1.5;
          vec3 box = vec3(80.0, 50.0, 80.0);
          vec3 rel = mod(p - uCam + box * 0.5, box) - box * 0.5;
          vec4 mv = viewMatrix * vec4(uCam + rel, 1.0);
          vFade = smoothstep(40.0, 10.0, length(rel)) * smoothstep(0.5, 3.0, -mv.z);
          vSeed = seed;
          gl_PointSize = (1.5 + seed * 3.0) * uPR * (24.0 / -mv.z);
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform vec3 uA; uniform vec3 uB;
        varying float vSeed; varying float vFade;
        void main(){
          vec2 c = gl_PointCoord - 0.5;
          float d = length(c);
          float a = smoothstep(0.5, 0.0, d) * vFade * 0.8;
          gl_FragColor = vec4(mix(uA, uB, step(0.5, vSeed)) * 2.0 * a, a);
        }
      `,
    });
    const pts = new THREE.Points(geo, mat);
    pts.frustumCulled = false;
    return pts;
  }

  private makeTraffic(t: Theme, center: THREE.Vector3, extent: number, count: number, b: Bounds) {
    const geo = new THREE.BoxGeometry(0.5, 0.5, 9);
    const mat = new THREE.MeshBasicMaterial({ color: new THREE.Color(t.secondary).multiplyScalar(3), fog: true });
    const mesh = new THREE.InstancedMesh(geo, mat, Math.max(1, count));
    const rng = mulberry(7);
    for (let i = 0; i < count; i++) {
      const a = rng() * Math.PI * 2;
      const r = extent + 40 + rng() * 160;
      const y = b.min.y + 15 + rng() * (b.max.y - b.min.y + 60);
      const p = new THREE.Vector3(center.x + Math.cos(a) * r, y, center.z + Math.sin(a) * r);
      const dir = new THREE.Vector3(-Math.sin(a), 0, Math.cos(a)).multiplyScalar(rng() > 0.5 ? 1 : -1);
      this.trafficData.push({ a: p.clone().addScaledVector(dir, -400), b: p.clone().addScaledVector(dir, 400), t: rng(), speed: 0.02 + rng() * 0.04 });
    }
    mesh.frustumCulled = false;
    return mesh;
  }

  update(dt: number, cam: THREE.Vector3) {
    this.time += dt;
    for (const b of this.beams) {
      b.m.rotation.z = Math.sin(this.time * b.speed + b.base) * b.amp;
      b.m.rotation.x = Math.cos(this.time * b.speed * 0.7 + b.base) * b.amp * 0.6;
    }
    for (const r of this.rings) {
      r.m.rotation.z += dt * (r.sx + r.sy); // Euler XYZ: z is the local axis
    }
    (this.dust.material as THREE.ShaderMaterial).uniforms.uCam.value.copy(cam);
    this.dustBase.copy(cam);
    for (let i = 0; i < this.trafficData.length; i++) {
      const d = this.trafficData[i];
      d.t = (d.t + dt * d.speed) % 1;
      this.tmp.position.lerpVectors(d.a, d.b, d.t);
      this.tmp.lookAt(d.b);
      this.tmp.updateMatrix();
      this.traffic.setMatrixAt(i, this.tmp.matrix);
    }
    this.traffic.instanceMatrix.needsUpdate = true;
  }

  dispose() {
    this.group.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.geometry) m.geometry.dispose();
      if (m.material) (Array.isArray(m.material) ? m.material : [m.material]).forEach((x) => x.dispose());
    });
  }
}

export function mulberry(a: number) {
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
