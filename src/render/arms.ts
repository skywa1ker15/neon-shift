import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

export interface ArmState {
  speed: number;
  /** vertical speed, positive = away from the floor (relative to gravity) */
  vUp: number;
  grounded: boolean;
  sliding: boolean;
  sprint: boolean;
  /** run-cycle phase (radians) */
  phase: number;
  /** camera-space strafe input -1..1 */
  strafe: number;
}

type Kick = 'jump' | 'doublejump' | 'land' | 'hardland' | 'pad' | 'boost' | 'mantle' | 'slide';

interface Pose {
  x: number;
  y: number;
  z: number;
  rx: number;
  ry: number;
  rz: number;
}

const POSE_KEYS: (keyof Pose)[] = ['x', 'y', 'z', 'rx', 'ry', 'rz'];

/** Stylised neon-gauntlet first-person arms with a procedural pose machine. */
export class Arms {
  group = new THREE.Group();
  private arms: { root: THREE.Group; side: number; cur: Pose }[] = [];
  private suit: THREE.ShaderMaterial;
  private trim: THREE.MeshBasicMaterial;
  private t = 0;
  // impulse springs
  private thrust = 0;
  private thrustV = 0;
  private drop = 0;
  private dropV = 0;
  private lift = 0;
  private liftV = 0;
  private disposables: { dispose(): void }[] = [];

  constructor() {
    this.suit = new THREE.ShaderMaterial({
      transparent: true,
      depthTest: false,
      depthWrite: false,
      fog: false,
      uniforms: { uBase: { value: new THREE.Color(0x141a34) }, uRim: { value: new THREE.Color(0x22e6ff) } },
      vertexShader: /* glsl */ `
        varying vec3 vN; varying vec3 vP;
        void main() {
          vN = normalize(normalMatrix * normal);
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          vP = mv.xyz;
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: /* glsl */ `
        uniform vec3 uBase; uniform vec3 uRim;
        varying vec3 vN; varying vec3 vP;
        void main() {
          vec3 n = normalize(vN);
          vec3 v = normalize(-vP);
          float diff = max(dot(n, normalize(vec3(-0.35, 0.85, 0.45))), 0.0);
          float fres = pow(1.0 - max(dot(n, v), 0.0), 2.6);
          float under = max(dot(n, vec3(0.0, -1.0, 0.0)), 0.0);
          vec3 col = uBase * (0.6 + 2.2 * diff) + uRim * (fres * 0.55 + under * 0.08);
          gl_FragColor = vec4(col, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    });
    this.trim = new THREE.MeshBasicMaterial({ color: new THREE.Color(0x22e6ff).multiplyScalar(0.85), transparent: true, depthTest: false, depthWrite: false, fog: false });
    this.disposables.push(this.suit, this.trim);
    for (const side of [-1, 1]) this.arms.push(this.makeArm(side));
    this.group.renderOrder = 1000;
    this.group.scale.setScalar(0.88);
    this.group.visible = false;
  }

  private mesh(geo: THREE.BufferGeometry, mat: THREE.Material, order: number) {
    const m = new THREE.Mesh(geo, mat);
    m.renderOrder = 1000 + order;
    m.frustumCulled = false;
    this.disposables.push(geo);
    return m;
  }

  private makeArm(side: number) {
    const root = new THREE.Group();
    // forearm (extends along -z from the elbow)
    const fore = this.mesh(new RoundedBoxGeometry(0.105, 0.105, 0.5, 3, 0.035), this.suit, 0);
    fore.position.z = -0.25;
    // armour plate on top of the forearm
    const plate = this.mesh(new RoundedBoxGeometry(0.115, 0.03, 0.26, 2, 0.012), this.suit, 1);
    plate.position.set(0, 0.062, -0.27);
    // glowing conduit on the plate
    const strip = this.mesh(new THREE.BoxGeometry(0.018, 0.012, 0.22), this.trim, 2);
    strip.position.set(0, 0.082, -0.27);
    // wrist ring
    const ring = this.mesh(new RoundedBoxGeometry(0.125, 0.125, 0.024, 2, 0.01), this.trim, 2);
    ring.position.z = -0.5;
    // hand
    const hand = this.mesh(new RoundedBoxGeometry(0.118, 0.07, 0.17, 3, 0.03), this.suit, 3);
    hand.position.set(0, -0.005, -0.6);
    const knuckle = this.mesh(new THREE.BoxGeometry(0.1, 0.012, 0.02), this.trim, 4);
    knuckle.position.set(0, 0.034, -0.66);
    const thumb = this.mesh(new RoundedBoxGeometry(0.04, 0.045, 0.1, 2, 0.015), this.suit, 3);
    thumb.position.set(-side * 0.07, 0.0, -0.57);
    thumb.rotation.y = side * 0.35;
    // finger block
    const fingers = this.mesh(new RoundedBoxGeometry(0.108, 0.055, 0.075, 2, 0.022), this.suit, 3);
    fingers.position.set(0, -0.012, -0.7);
    fingers.rotation.x = -0.25;
    root.add(fore, plate, strip, ring, hand, knuckle, thumb, fingers);
    this.group.add(root);
    return { root, side, cur: { x: 0.34 * side, y: -0.42, z: -0.12, rx: 0.2, ry: 0.18 * side, rz: -0.1 * side } };
  }

  setColor(c: THREE.Color) {
    this.trim.color.copy(c).multiplyScalar(0.85);
    this.suit.uniforms.uRim.value.copy(c);
  }

  kick(k: Kick, strength = 1) {
    switch (k) {
      case 'jump':
        this.liftV += 4.5 * strength;
        break;
      case 'doublejump':
        this.thrustV += 9 * strength;
        this.liftV += 5 * strength;
        break;
      case 'land':
        this.dropV -= 3.5 * strength;
        break;
      case 'hardland':
        this.dropV -= 8 * strength;
        break;
      case 'pad':
        this.liftV += 9 * strength;
        this.thrustV += 5 * strength;
        break;
      case 'boost':
        this.thrustV += 10 * strength;
        break;
      case 'mantle':
        this.thrustV += 8 * strength;
        this.dropV -= 4 * strength;
        break;
      case 'slide':
        this.dropV -= 2.5 * strength;
        break;
    }
  }

  update(dt: number, s: ArmState) {
    this.t += dt;
    const spring = (x: number, v: number, k: number, c: number): [number, number] => {
      v += (-x * k - v * c) * dt;
      return [x + v * dt, v];
    };
    [this.thrust, this.thrustV] = spring(this.thrust, this.thrustV, 110, 11);
    [this.drop, this.dropV] = spring(this.drop, this.dropV, 120, 12);
    [this.lift, this.liftV] = spring(this.lift, this.liftV, 90, 10);
    const run = s.grounded && !s.sliding ? Math.min(1, s.speed / 9) : 0;
    const sprint = s.sprint && s.speed > 8.5 ? 1 : 0;
    const air = s.grounded ? 0 : 1;
    const rising = Math.max(0, Math.min(1, s.vUp / 9));
    const falling = Math.max(0, Math.min(1, -s.vUp / 14));
    const slide = s.sliding ? 1 : 0;

    for (const a of this.arms) {
      const sd = a.side;
      const ph = s.phase + (sd > 0 ? 0 : Math.PI);
      const sw = Math.sin(ph);
      const tgt: Pose = { x: 0.34 * sd, y: -0.42, z: -0.12, rx: 0.2, ry: 0.18 * sd, rz: -0.1 * sd };
      // idle breathing
      tgt.y += Math.sin(this.t * 1.4 + sd) * 0.006;
      tgt.rx += Math.sin(this.t * 1.1 + sd * 2) * 0.012;
      // run cycle: arms pump front/back, fists rise when sprinting
      tgt.z += sw * 0.1 * run * (0.7 + 0.5 * sprint);
      tgt.rx += sw * 0.34 * run * (0.7 + 0.5 * sprint) + sprint * 0.3 * run;
      tgt.y += Math.cos(ph * 2) * 0.012 * run + sprint * 0.05 * run;
      tgt.ry += sprint * 0.1 * sd * run;
      tgt.x -= sprint * 0.04 * sd * run;
      // strafing leans the arms into the move
      tgt.x += s.strafe * 0.05;
      tgt.rz += s.strafe * 0.12;
      // airborne: arms lift on the way up, spread and flail on the way down
      tgt.rx += air * (rising * 0.75 + falling * 0.35);
      tgt.y += air * (rising * 0.1 + falling * 0.05);
      tgt.x += air * falling * 0.12 * sd;
      tgt.rz += air * falling * -0.5 * sd;
      tgt.rx += air * falling * Math.sin(this.t * 16 + sd) * 0.12;
      tgt.ry -= air * rising * 0.1 * sd;
      // slide: arms drawn low and back, near hand braces the ground
      if (slide) {
        tgt.y -= 0.17;
        tgt.z += 0.14;
        tgt.ry += 0.3 * sd;
        tgt.rz += 0.35 * sd;
        tgt.rx += sd > 0 ? -0.55 : 0.0;
        tgt.x += sd > 0 ? 0.1 : -0.02;
      }
      // impulses
      tgt.z -= this.thrust * 0.14;
      tgt.rx += this.thrust * 0.45;
      tgt.y += this.drop * 0.14 + this.lift * 0.1;
      tgt.rx += this.lift * 0.6 + this.drop * 0.5;
      // ease toward the target pose (fast, slightly springy)
      const k = 1 - Math.exp(-dt * 18);
      for (const key of POSE_KEYS) a.cur[key] += (tgt[key] - a.cur[key]) * k;
      a.root.position.set(a.cur.x, a.cur.y, a.cur.z);
      a.root.rotation.set(a.cur.rx, a.cur.ry, a.cur.rz, 'YXZ');
    }
  }

  dispose() {
    for (const d of this.disposables) d.dispose();
  }
}
