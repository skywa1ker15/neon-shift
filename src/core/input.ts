// Keyboard + mouse input with pointer lock.

export class Input {
  private down = new Set<string>();
  private pressed = new Set<string>();
  mouseDX = 0;
  mouseDY = 0;
  locked = false;
  onLockChange: (locked: boolean) => void = () => {};
  onEscape: () => void = () => {};
  /** set while gameplay is active so browser shortcuts are suppressed */
  capture = false;

  constructor(private el: HTMLElement) {
    window.addEventListener('keydown', (e) => {
      if (this.capture && (e.code === 'Space' || e.code.startsWith('Arrow') || e.code === 'Tab' || ((e.ctrlKey || e.metaKey) && ['KeyW', 'KeyS', 'KeyD', 'KeyA'].includes(e.code)))) {
        e.preventDefault();
      }
      if (e.code === 'Escape' && !e.repeat) this.onEscape();
      if (!e.repeat) this.pressed.add(e.code);
      this.down.add(e.code);
    });
    window.addEventListener('keyup', (e) => {
      this.down.delete(e.code);
    });
    window.addEventListener('blur', () => this.down.clear());
    document.addEventListener('mousemove', (e) => {
      if (!this.locked) return;
      // guard against the occasional huge spike some browsers emit on lock
      if (Math.abs(e.movementX) > 400 || Math.abs(e.movementY) > 400) return;
      this.mouseDX += e.movementX;
      this.mouseDY += e.movementY;
    });
    document.addEventListener('pointerlockchange', () => {
      this.locked = document.pointerLockElement === this.el;
      this.onLockChange(this.locked);
    });
    document.addEventListener('pointerlockerror', () => {
      this.locked = false;
    });
  }

  requestLock(): Promise<boolean> {
    if (document.pointerLockElement === this.el) return Promise.resolve(true);
    try {
      const r = this.el.requestPointerLock({ unadjustedMovement: false } as never) as unknown as Promise<void> | undefined;
      if (r && typeof r.then === 'function')
        return r.then(
          () => true,
          () => false,
        );
    } catch {
      return Promise.resolve(false);
    }
    return Promise.resolve(true);
  }

  exitLock() {
    if (document.pointerLockElement) document.exitPointerLock();
  }

  isDown(...codes: string[]) {
    return codes.some((c) => this.down.has(c));
  }

  wasPressed(...codes: string[]) {
    return codes.some((c) => this.pressed.has(c));
  }

  /** Call once per rendered frame after consuming input. */
  endFrame() {
    this.pressed.clear();
    this.mouseDX = 0;
    this.mouseDY = 0;
  }

  clear() {
    this.down.clear();
    this.pressed.clear();
  }
}
