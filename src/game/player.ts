// First-person kinematic character controller. Pure logic, no rendering.
import { PHYS } from '../config';
import { overlaps, type AABB, type SolidState, type World } from './world';

export interface PlayerInput {
  /** strafe -1..1 (right positive) */
  mx: number;
  /** forward -1..1 (forward positive) */
  mz: number;
  jumpPressed: boolean;
  jumpHeld: boolean;
  sprint: boolean;
  slideHeld: boolean;
  slidePressed: boolean;
}

export type PlayerEvent =
  | 'jump'
  | 'doublejump'
  | 'land'
  | 'hardland'
  | 'slide'
  | 'jumppad'
  | 'boost'
  | 'gravityflip'
  | 'bonk'
  | 'mantle';

export const emptyInput = (): PlayerInput => ({
  mx: 0,
  mz: 0,
  jumpPressed: false,
  jumpHeld: false,
  sprint: false,
  slideHeld: false,
  slidePressed: false,
});

export class Player {
  x = 0;
  y = 0;
  z = 0;
  vx = 0;
  vy = 0;
  /** true while rising from a jump pad: ignores the variable-jump cut */
  padLaunch = false;
  /** Visual-only vertical offset (negative = camera lags below after a step/mantle); decayed by the camera. */
  stepVis = 0;
  vz = 0;
  yaw = 0;
  gDir: 1 | -1 = 1;
  gScale = 1;
  height = PHYS.HEIGHT;
  grounded = false;
  ground: SolidState | null = null;
  airJumps = 1;
  coyote = 0;
  jumpBuffer = 0;
  sliding = false;
  crouching = false;
  slideQueued = false;
  slideTime = 0;
  padCooldown = 0;
  lastLandSpeed = 0;
  airTime = 0;
  events: PlayerEvent[] = [];
  private box: AABB = { minX: 0, minY: 0, minZ: 0, maxX: 0, maxY: 0, maxZ: 0 };

  spawn(x: number, y: number, z: number, yaw: number, gDir: 1 | -1 = 1) {
    this.x = x;
    this.y = y;
    this.z = z;
    this.yaw = yaw;
    this.vx = this.vy = this.vz = 0;
    this.padLaunch = false;
    this.stepVis = 0;
    this.gDir = gDir;
    this.gScale = 1;
    this.height = PHYS.HEIGHT;
    this.grounded = false;
    this.ground = null;
    this.airJumps = 1;
    this.coyote = 0;
    this.jumpBuffer = 0;
    this.sliding = false;
    this.crouching = false;
    this.slideQueued = false;
    this.padCooldown = 0;
    this.airTime = 0;
  }

  get speed() {
    return Math.hypot(this.vx, this.vz);
  }

  aabb(height = this.height, out: AABB = this.box): AABB {
    const hw = PHYS.HALF_W;
    out.minX = this.x - hw;
    out.maxX = this.x + hw;
    out.minZ = this.z - hw;
    out.maxZ = this.z + hw;
    if (this.gDir === 1) {
      out.minY = this.y;
      out.maxY = this.y + height;
    } else {
      out.minY = this.y - height;
      out.maxY = this.y;
    }
    return out;
  }

  private blocked(world: World, height: number): boolean {
    const b = this.aabb(height, { minX: 0, minY: 0, minZ: 0, maxX: 0, maxY: 0, maxZ: 0 });
    for (const s of world.solids) if (s.active && overlaps(b, s, 0.001)) return true;
    return false;
  }

  setGravity(dir: 1 | -1) {
    if (dir === this.gDir) return;
    // pivot around the body centre so the player does not clip
    this.y += dir === -1 ? this.height : -this.height;
    this.gDir = dir;
    this.grounded = false;
    this.ground = null;
    this.vy *= 0.3;
    this.airJumps = 1;
    this.events.push('gravityflip');
  }

  step(dt: number, inp: PlayerInput, world: World) {
    const P = PHYS;
    const g = this.gDir;

    // ride moving platforms
    if (this.grounded && this.ground) {
      this.x += this.ground.dx;
      this.y += this.ground.dy;
      this.z += this.ground.dz;
    }

    this.coyote = this.grounded ? P.COYOTE : Math.max(0, this.coyote - dt);
    this.jumpBuffer = inp.jumpPressed ? P.JUMP_BUFFER : Math.max(0, this.jumpBuffer - dt);
    this.padCooldown = Math.max(0, this.padCooldown - dt);

    // wish direction
    const sy = Math.sin(this.yaw);
    const cy = Math.cos(this.yaw);
    const mx = inp.mx * g;
    let wx = -sy * inp.mz + cy * mx;
    let wz = -cy * inp.mz - sy * mx;
    const wl = Math.hypot(wx, wz);
    if (wl > 1e-4) {
      wx /= wl;
      wz /= wl;
    }
    const hasWish = wl > 1e-4;
    let spd = Math.hypot(this.vx, this.vz);

    // slide / crouch state
    if (inp.slidePressed && !this.grounded) this.slideQueued = true;
    if (!inp.slideHeld) this.slideQueued = false;
    if (this.grounded && !this.sliding && (inp.slidePressed || (this.slideQueued && inp.slideHeld)) && spd > P.SLIDE_MIN_START) {
      this.sliding = true;
      this.slideQueued = false;
      this.slideTime = 0;
      const dirx = this.vx / spd;
      const dirz = this.vz / spd;
      const ns = Math.min(P.SLIDE_MAX, spd + P.SLIDE_BOOST);
      this.vx = dirx * ns;
      this.vz = dirz * ns;
      spd = ns;
      this.events.push('slide');
    }
    const wantLow = inp.slideHeld;
    if (this.sliding) {
      this.slideTime += dt;
      if ((spd < P.SLIDE_END || !inp.slideHeld) && this.grounded) this.sliding = false;
    }
    const low = this.sliding || wantLow;
    if (low) {
      this.height = P.CROUCH_HEIGHT;
      this.crouching = !this.sliding;
    } else if (this.height < P.HEIGHT) {
      if (!this.blocked(world, P.HEIGHT)) {
        this.height = P.HEIGHT;
        this.crouching = false;
      } else {
        this.crouching = true; // stuck under a ceiling
      }
    }
    const isLow = this.height < P.HEIGHT;

    // horizontal movement
    if (this.grounded) {
      if (this.sliding) {
        const ns = Math.max(0, spd - P.SLIDE_FRICTION * dt);
        if (spd > 1e-4) {
          let dx = this.vx / spd;
          let dz = this.vz / spd;
          if (hasWish) {
            // gentle steering
            dx += wx * 1.6 * dt;
            dz += wz * 1.6 * dt;
            const l = Math.hypot(dx, dz);
            dx /= l;
            dz /= l;
          }
          this.vx = dx * ns;
          this.vz = dz * ns;
        }
      } else {
        const target = isLow ? P.CROUCH : inp.sprint ? P.SPRINT : P.WALK;
        if (hasWish && spd > target + 0.05 && (this.vx * wx + this.vz * wz) / spd > 0.3) {
          // keep momentum, slowly decay toward target and steer
          const ns = Math.max(target, spd - P.OVERSPEED_DECAY * dt);
          let dx = this.vx / spd + wx * 6 * dt;
          let dz = this.vz / spd + wz * 6 * dt;
          const l = Math.hypot(dx, dz);
          dx /= l;
          dz /= l;
          this.vx = dx * ns;
          this.vz = dz * ns;
        } else {
          const tx = hasWish ? wx * target : 0;
          const tz = hasWish ? wz * target : 0;
          const rate = (hasWish ? P.GROUND_ACCEL : P.GROUND_DECEL) * dt;
          const ddx = tx - this.vx;
          const ddz = tz - this.vz;
          const dl = Math.hypot(ddx, ddz);
          if (dl <= rate) {
            this.vx = tx;
            this.vz = tz;
          } else {
            this.vx += (ddx / dl) * rate;
            this.vz += (ddz / dl) * rate;
          }
        }
      }
    } else if (hasWish) {
      const cap = Math.max(spd, inp.sprint ? P.SPRINT : P.WALK);
      this.vx += wx * P.AIR_ACCEL * dt;
      this.vz += wz * P.AIR_ACCEL * dt;
      const ns = Math.hypot(this.vx, this.vz);
      if (ns > cap) {
        this.vx *= cap / ns;
        this.vz *= cap / ns;
      }
    }

    // jumping
    if (this.jumpBuffer > 0) {
      if (this.grounded || this.coyote > 0) {
        this.vy = g * P.JUMP;
        this.grounded = false;
        this.ground = null;
        this.coyote = 0;
        this.jumpBuffer = 0;
        this.airJumps = 1;
        if (this.sliding) {
          this.sliding = false;
        }
        this.events.push('jump');
      } else if (this.airJumps > 0) {
        this.airJumps--;
        this.vy = g * P.DOUBLE_JUMP;
        this.jumpBuffer = 0;
        if (hasWish) {
          const keep = Math.max(Math.hypot(this.vx, this.vz), P.WALK * 0.85);
          // blend direction toward wish for mid-air correction
          let dx = this.vx + wx * keep * 1.5;
          let dz = this.vz + wz * keep * 1.5;
          const l = Math.hypot(dx, dz) || 1;
          dx /= l;
          dz /= l;
          this.vx = dx * keep;
          this.vz = dz * keep;
        }
        this.events.push('doublejump');
      }
    }

    // gravity
    let grav = P.GRAVITY * this.gScale;
    if (this.vy * g <= 0) this.padLaunch = false;
    if (this.vy * g > 0 && !inp.jumpHeld && !this.padLaunch) grav *= 1.9; // variable jump height
    this.vy -= g * grav * dt;
    if (this.vy * g < -P.TERMINAL) this.vy = -g * P.TERMINAL;

    // move + collide
    const wasGrounded = this.grounded;
    const fallSpeed = -this.vy * g;
    // grounded: small steps; airborne while falling/near apex and pushing into a ledge: catch it
    const rise = wasGrounded ? PHYS.STEP_UP : hasWish && this.vy * g <= 3 ? PHYS.LEDGE_CATCH : 0;
    this.moveAxis(world, 0, this.vx * dt, rise, wasGrounded);
    this.moveAxis(world, 2, this.vz * dt, rise, wasGrounded);
    const landed = this.moveY(world, this.vy * dt);

    if (landed) {
      if (!wasGrounded) {
        this.lastLandSpeed = fallSpeed;
        this.events.push(fallSpeed > 17 ? 'hardland' : 'land');
        if (this.slideQueued && inp.slideHeld) {
          // slide straight out of a landing keeps flow
        }
      }
      this.grounded = true;
      this.airJumps = 1;
      this.airTime = 0;
    } else {
      this.grounded = false;
      this.ground = null;
      this.airTime += dt;
    }
    world.standing = this.grounded ? this.ground : null;

    // pads
    if (this.padCooldown <= 0) {
      for (const p of world.pads) {
        const hx = p.size[0] / 2 + 0.1;
        const hz = p.size[1] / 2 + 0.1;
        if (Math.abs(this.x - p.center[0]) > hx || Math.abs(this.z - p.center[2]) > hz) continue;
        if (Math.abs(this.y - p.center[1]) > 0.3 || !this.grounded) continue;
        if (p.type === 'jump') {
          this.vy = g * p.power;
          this.padLaunch = true;
          this.grounded = false;
          this.ground = null;
          this.airJumps = 1;
          this.sliding = false;
          this.events.push('jumppad');
        } else {
          const yaw = p.yaw ?? 0;
          const dx = -Math.sin(yaw);
          const dz = -Math.cos(yaw);
          const cur = Math.max(p.power, this.vx * dx + this.vz * dz);
          this.vx = dx * cur;
          this.vz = dz * cur;
          this.events.push('boost');
        }
        this.padCooldown = 0.35;
        break;
      }
    }

    // gravity zones
    this.gScale = 1;
    const cx = this.x;
    const cyy = this.y + (g * this.height) / 2;
    const cz = this.z;
    for (const zn of world.zones) {
      if (
        Math.abs(cx - zn.center[0]) <= zn.size[0] / 2 &&
        Math.abs(cyy - zn.center[1]) <= zn.size[1] / 2 &&
        Math.abs(cz - zn.center[2]) <= zn.size[2] / 2
      ) {
        if (zn.mode === 'low') this.gScale = PHYS.LOW_GRAVITY;
        else this.setGravity(zn.mode === 'up' ? -1 : 1);
      }
    }
  }

  private moveAxis(world: World, axis: 0 | 2, d: number, maxRise: number, wasGrounded: boolean) {
    if (d === 0) return;
    if (axis === 0) this.x += d;
    else this.z += d;
    const b = this.aabb();
    for (const s of world.solids) {
      if (!s.active || !overlaps(b, s, 0.0005)) continue;
      // step up small ledges
      if (maxRise > 0) {
        const rise = this.gDir === 1 ? s.maxY - this.y : this.y - s.minY;
        if (rise > 0 && rise <= maxRise) {
          const oldY = this.y;
          this.y += this.gDir * (rise + 0.001);
          if (!this.blocked(world, this.height)) {
            this.aabb();
            this.stepVis -= rise;
            if (!wasGrounded) {
              // pulled up onto the ledge: keep momentum and a little lift
              if (this.vy * this.gDir < 2.5) this.vy = this.gDir * 2.5;
              if (rise > 0.3) this.events.push('mantle');
            }
            continue;
          }
          this.y = oldY;
        }
      }
      const hw = PHYS.HALF_W;
      if (axis === 0) {
        this.x = d > 0 ? s.minX - hw - 0.0005 : s.maxX + hw + 0.0005;
        this.vx = 0;
      } else {
        this.z = d > 0 ? s.minZ - hw - 0.0005 : s.maxZ + hw + 0.0005;
        this.vz = 0;
      }
      this.aabb();
    }
  }

  /** Returns true when the player ends on the ground. */
  private moveY(world: World, d: number): boolean {
    this.y += d;
    const g = this.gDir;
    const b = this.aabb();
    const towardGround = d * g <= 0;
    let landed = false;
    let best: SolidState | null = null;
    for (const s of world.solids) {
      if (!s.active || !overlaps(b, s, 0.0005)) continue;
      if (towardGround) {
        const surf = g === 1 ? s.maxY : s.minY;
        // only accept as floor if we came from above it
        const prevFeet = this.y - d;
        if ((g === 1 && prevFeet >= surf - 0.25) || (g === -1 && prevFeet <= surf + 0.25)) {
          if (!best || (g === 1 ? surf > best.maxY : surf < best.minY)) best = s;
        }
      } else {
        // head bonk
        if (g === 1) this.y = s.minY - this.height - 0.0005;
        else this.y = s.maxY + this.height + 0.0005;
        if (Math.abs(this.vy) > 3) this.events.push('bonk');
        this.vy = 0;
        this.aabb();
      }
    }
    if (best) {
      this.y = g === 1 ? best.maxY : best.minY;
      this.vy = 0;
      landed = true;
      this.ground = best;
    } else if (towardGround && this.grounded) {
      // ground probe: stay grounded if a surface is right below (moving platforms)
      const probe = this.aabb(this.height, { minX: 0, minY: 0, minZ: 0, maxX: 0, maxY: 0, maxZ: 0 });
      if (g === 1) probe.minY -= 0.06;
      else probe.maxY += 0.06;
      for (const s of world.solids) {
        if (s.active && overlaps(probe, s, 0.0005)) {
          const surf = g === 1 ? s.maxY : s.minY;
          if (Math.abs(surf - this.y) < 0.08) {
            this.y = surf;
            this.vy = 0;
            this.ground = s;
            landed = true;
            break;
          }
        }
      }
    }
    return landed;
  }

  /** Push out of solids that moved into the player. Returns true if crushed. */
  resolvePush(world: World): boolean {
    const b = this.aabb();
    let pushed = false;
    for (const s of world.solids) {
      if (!s.active || !s.dynamic || !overlaps(b, s, 0.002)) continue;
      const pxp = s.maxX - b.minX;
      const pxn = b.maxX - s.minX;
      const pzp = s.maxZ - b.minZ;
      const pzn = b.maxZ - s.minZ;
      const pyp = s.maxY - b.minY;
      const pyn = b.maxY - s.minY;
      const m = Math.min(pxp, pxn, pzp, pzn, pyp, pyn);
      if (m === pyp && this.gDir === 1) {
        this.y += pyp;
      } else if (m === pyn && this.gDir === -1) {
        this.y -= pyn;
      } else if (m === pyp) this.y += pyp;
      else if (m === pyn) this.y -= pyn;
      else if (m === pxp) this.x += pxp;
      else if (m === pxn) this.x -= pxn;
      else if (m === pzp) this.z += pzp;
      else this.z -= pzn;
      pushed = true;
      this.aabb();
    }
    if (!pushed) return false;
    const b2 = this.aabb();
    for (const s of world.solids) if (s.active && overlaps(b2, s, 0.05)) return true;
    return false;
  }
}
