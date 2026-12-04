// Procedural Web Audio: generative synthwave music + synthesized SFX.
import type { MusicTheme } from '../levels/types';

const SCALES: Record<MusicTheme['scale'], number[]> = {
  minor: [0, 2, 3, 5, 7, 8, 10],
  dorian: [0, 2, 3, 5, 7, 9, 10],
  phrygian: [0, 1, 3, 5, 7, 8, 10],
  harmonic: [0, 2, 3, 5, 7, 8, 11],
};

const mtof = (m: number) => 440 * Math.pow(2, (m - 69) / 12);

export const MENU_THEME: MusicTheme = { bpm: 84, root: 45, scale: 'minor', progression: [0, 5, 2, 6], energy: 0.15 };

export class AudioEngine {
  ctx: AudioContext | null = null;
  private master!: GainNode;
  private music!: GainNode;
  private sfx!: GainNode;
  private reverb!: ConvolverNode;
  private reverbSend!: GainNode;
  private noiseBuf!: AudioBuffer;
  private theme: MusicTheme = MENU_THEME;
  private nextTime = 0;
  private step = 0;
  private timer: number | null = null;
  private drone: { osc: OscillatorNode[]; gain: GainNode; filter: BiquadFilterNode } | null = null;
  private vol = { master: 0.8, music: 0.6, sfx: 0.8 };
  private intensity = 1;
  private lastSlide = 0;
  private lastStep = 0;
  private windGain: GainNode | null = null;
  private windFilter: BiquadFilterNode | null = null;
  private humGain: GainNode | null = null;
  private humFilter: BiquadFilterNode | null = null;

  /** Must be called from a user gesture (autoplay policy). */
  unlock() {
    if (!this.ctx) {
      const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      this.build();
    }
    if (this.ctx.state === 'suspended') void this.ctx.resume();
  }

  get ready() {
    return !!this.ctx && this.ctx.state === 'running';
  }

  private build() {
    const ctx = this.ctx!;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14;
    comp.ratio.value = 4;
    comp.attack.value = 0.005;
    comp.release.value = 0.2;
    this.master = ctx.createGain();
    this.master.connect(comp).connect(ctx.destination);
    this.music = ctx.createGain();
    this.sfx = ctx.createGain();
    this.music.connect(this.master);
    this.sfx.connect(this.master);
    // reverb
    this.reverb = ctx.createConvolver();
    const len = ctx.sampleRate * 2.6;
    const ir = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = ir.getChannelData(ch);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3.2);
    }
    this.reverb.buffer = ir;
    this.reverbSend = ctx.createGain();
    this.reverbSend.gain.value = 0.35;
    this.reverbSend.connect(this.reverb).connect(this.master);
    // noise
    this.noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const nd = this.noiseBuf.getChannelData(0);
    for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1;
    this.buildAmbience();
    this.applyVolumes();
    this.startScheduler();
  }

  setVolumes(master: number, music: number, sfx: number) {
    this.vol = { master, music, sfx };
    this.applyVolumes();
  }

  private applyVolumes() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.master.gain.setTargetAtTime(this.vol.master * this.vol.master, t, 0.05);
    this.music.gain.setTargetAtTime(this.vol.music * this.vol.music * 0.55 * this.intensity, t, 0.2);
    this.sfx.gain.setTargetAtTime(this.vol.sfx * this.vol.sfx, t, 0.05);
  }

  /** Duck music (e.g. pause menu). */
  setIntensity(v: number) {
    this.intensity = v;
    this.applyVolumes();
  }

  setTheme(theme: MusicTheme) {
    this.theme = theme;
    if (!this.ctx) return;
    this.step = 0;
    this.nextTime = this.ctx.currentTime + 0.1;
    this.startDrone();
  }

  private startScheduler() {
    if (this.timer !== null) return;
    this.nextTime = this.ctx!.currentTime + 0.1;
    this.startDrone();
    this.timer = window.setInterval(() => this.schedule(), 25);
  }

  private startDrone() {
    const ctx = this.ctx;
    if (!ctx) return;
    if (this.drone) {
      const old = this.drone;
      old.gain.gain.setTargetAtTime(0, ctx.currentTime, 0.6);
      setTimeout(() => old.osc.forEach((o) => o.stop()), 3000);
    }
    const gain = ctx.createGain();
    gain.gain.value = 0;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 420;
    filter.Q.value = 2;
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 0.07;
    const lfoGain = ctx.createGain();
    lfoGain.gain.value = 260;
    lfo.connect(lfoGain).connect(filter.frequency);
    const root = this.theme.root - 12;
    const osc: OscillatorNode[] = [lfo];
    for (const [interval, det] of [
      [0, -7],
      [0, 7],
      [7, 0],
      [12, 4],
    ]) {
      const o = ctx.createOscillator();
      o.type = 'sawtooth';
      o.frequency.value = mtof(root + interval);
      o.detune.value = det;
      o.connect(filter);
      osc.push(o);
    }
    filter.connect(gain);
    gain.connect(this.music);
    gain.connect(this.reverbSend);
    osc.forEach((o) => o.start());
    gain.gain.setTargetAtTime(0.05, ctx.currentTime, 1.5);
    this.drone = { osc, gain, filter };
  }

  private schedule() {
    const ctx = this.ctx;
    if (!ctx || ctx.state !== 'running') return;
    const th = this.theme;
    const s16 = 60 / th.bpm / 4;
    if (this.nextTime < ctx.currentTime - 0.5) this.nextTime = ctx.currentTime + 0.05;
    while (this.nextTime < ctx.currentTime + 0.12) {
      this.playStep(this.step, this.nextTime, s16);
      this.nextTime += s16;
      this.step = (this.step + 1) % 256;
    }
  }

  private degree(deg: number, octave = 0) {
    const sc = SCALES[this.theme.scale];
    const o = Math.floor(deg / 7);
    const d = ((deg % 7) + 7) % 7;
    return this.theme.root + sc[d] + 12 * (o + octave);
  }

  private playStep(step: number, t: number, s16: number) {
    const th = this.theme;
    const e = th.energy;
    const bar = Math.floor(step / 16) % 4;
    const s = step % 16;
    const chordRoot = th.progression[bar];
    const section = Math.floor(step / 64) % 4; // variation across 4-bar phrases
    // pad chord at bar start
    if (s === 0) {
      for (const d of [0, 2, 4]) this.pad(mtof(this.degree(chordRoot + d, 0)), t, s16 * 16, 0.035 + 0.02 * (1 - e));
      this.pad(mtof(this.degree(chordRoot, -1)), t, s16 * 16, 0.03);
    }
    if (e < 0.2) {
      // menu: sparse arpeggio only
      if (s % 4 === 0 && (step * 7) % 3 !== 0) this.pluck(mtof(this.degree(chordRoot + [0, 2, 4, 7][(s / 4) % 4], 1)), t, 0.045, 0.6);
      return;
    }
    // drums
    const four = s % 4 === 0;
    if (four && (e > 0.5 || s === 0 || s === 8)) this.kick(t, 0.55);
    if ((s === 4 || s === 12) && e > 0.35) this.snare(t, 0.22);
    if (s % 2 === 0 && e > 0.3) this.hat(t, s % 4 === 2 ? 0.07 : 0.035);
    if (e > 0.85 && s % 2 === 1) this.hat(t, 0.02);
    // bass: offbeat 8ths, root & fifth
    if (s % 2 === 0) {
      const n = this.degree(chordRoot, -2) + (s % 8 === 6 ? 7 : 0) + (s % 4 === 0 && e < 0.6 ? 0 : 0);
      this.bass(mtof(n), t, s16 * 1.8, s % 4 === 0 ? 0.16 : 0.12);
    }
    // arp
    if (e > 0.45 && section !== 0) {
      const pat = [0, 2, 4, 7, 4, 2, 0, 4];
      if (s % (e > 0.8 ? 1 : 2) === 0) {
        const deg = chordRoot + pat[(s / (e > 0.8 ? 1 : 2)) % pat.length];
        this.pluck(mtof(this.degree(deg, 1)), t, 0.04, 0.25);
      }
    }
    // lead motif on later sections
    if (section >= 2 && e > 0.55 && (s === 0 || s === 3 || s === 6 || s === 10)) {
      const motif = [4, 2, 0, -1];
      this.lead(mtof(this.degree(chordRoot + motif[[0, 3, 6, 10].indexOf(s)], 1)), t, s16 * 2.5, 0.05);
    }
  }

  // ---------------------------------------------------------------- instruments
  private env(g: GainNode, t: number, a: number, peak: number, d: number) {
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + a);
    g.gain.exponentialRampToValueAtTime(0.0001, t + a + d);
  }

  private pad(f: number, t: number, dur: number, vol: number) {
    const ctx = this.ctx!;
    const g = ctx.createGain();
    const flt = ctx.createBiquadFilter();
    flt.type = 'lowpass';
    flt.frequency.setValueAtTime(600, t);
    flt.frequency.linearRampToValueAtTime(1400, t + dur * 0.5);
    flt.frequency.linearRampToValueAtTime(700, t + dur);
    for (const det of [-9, 9]) {
      const o = ctx.createOscillator();
      o.type = 'sawtooth';
      o.frequency.value = f;
      o.detune.value = det;
      o.connect(flt);
      o.start(t);
      o.stop(t + dur + 0.1);
    }
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vol, t + dur * 0.3);
    g.gain.linearRampToValueAtTime(0.0001, t + dur);
    flt.connect(g);
    g.connect(this.music);
    g.connect(this.reverbSend);
  }

  private pluck(f: number, t: number, vol: number, dec: number) {
    const ctx = this.ctx!;
    const o = ctx.createOscillator();
    o.type = 'square';
    o.frequency.value = f;
    const flt = ctx.createBiquadFilter();
    flt.type = 'lowpass';
    flt.frequency.setValueAtTime(3200, t);
    flt.frequency.exponentialRampToValueAtTime(400, t + dec);
    const g = ctx.createGain();
    this.env(g, t, 0.005, vol, dec);
    o.connect(flt).connect(g);
    g.connect(this.music);
    g.connect(this.reverbSend);
    o.start(t);
    o.stop(t + dec + 0.05);
  }

  private lead(f: number, t: number, dur: number, vol: number) {
    const ctx = this.ctx!;
    const o = ctx.createOscillator();
    o.type = 'sawtooth';
    o.frequency.value = f;
    const vib = ctx.createOscillator();
    vib.frequency.value = 5.5;
    const vg = ctx.createGain();
    vg.gain.value = 6;
    vib.connect(vg).connect(o.detune);
    const flt = ctx.createBiquadFilter();
    flt.type = 'lowpass';
    flt.frequency.value = 2200;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.03);
    g.gain.setTargetAtTime(0.0001, t + dur * 0.7, 0.08);
    o.connect(flt).connect(g);
    g.connect(this.music);
    g.connect(this.reverbSend);
    o.start(t);
    vib.start(t);
    o.stop(t + dur + 0.5);
    vib.stop(t + dur + 0.5);
  }

  private bass(f: number, t: number, dur: number, vol: number) {
    const ctx = this.ctx!;
    const o = ctx.createOscillator();
    o.type = 'sawtooth';
    o.frequency.value = f;
    const sub = ctx.createOscillator();
    sub.type = 'sine';
    sub.frequency.value = f / 2;
    const flt = ctx.createBiquadFilter();
    flt.type = 'lowpass';
    flt.Q.value = 6;
    flt.frequency.setValueAtTime(900, t);
    flt.frequency.exponentialRampToValueAtTime(140, t + dur);
    const g = ctx.createGain();
    this.env(g, t, 0.006, vol, dur);
    o.connect(flt);
    sub.connect(flt);
    flt.connect(g).connect(this.music);
    o.start(t);
    sub.start(t);
    o.stop(t + dur + 0.05);
    sub.stop(t + dur + 0.05);
  }

  private kick(t: number, vol: number) {
    const ctx = this.ctx!;
    const o = ctx.createOscillator();
    o.frequency.setValueAtTime(150, t);
    o.frequency.exponentialRampToValueAtTime(42, t + 0.12);
    const g = ctx.createGain();
    this.env(g, t, 0.002, vol, 0.28);
    o.connect(g).connect(this.music);
    o.start(t);
    o.stop(t + 0.35);
  }

  private noise(t: number, dur: number, type: BiquadFilterType, freq: number, vol: number, dest: AudioNode, q = 1) {
    const ctx = this.ctx!;
    const n = ctx.createBufferSource();
    n.buffer = this.noiseBuf;
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    f.Q.value = q;
    const g = ctx.createGain();
    this.env(g, t, 0.002, vol, dur);
    n.connect(f).connect(g).connect(dest);
    n.start(t, Math.random() * 0.5);
    n.stop(t + dur + 0.05);
    return { f, g };
  }

  private snare(t: number, vol: number) {
    this.noise(t, 0.18, 'bandpass', 1800, vol, this.music, 0.8);
    const ctx = this.ctx!;
    const o = ctx.createOscillator();
    o.type = 'triangle';
    o.frequency.setValueAtTime(220, t);
    o.frequency.exponentialRampToValueAtTime(120, t + 0.1);
    const g = ctx.createGain();
    this.env(g, t, 0.002, vol * 0.6, 0.12);
    o.connect(g).connect(this.music);
    o.start(t);
    o.stop(t + 0.2);
    const r = this.noise(t, 0.25, 'bandpass', 2500, vol * 0.5, this.reverbSend);
    void r;
  }

  private hat(t: number, vol: number) {
    this.noise(t, 0.05, 'highpass', 7500, vol, this.music);
  }

  // ---------------------------------------------------------------- ambience
  /** Continuous layers: speed wind and a hazard hum driven every frame. */
  private buildAmbience() {
    const ctx = this.ctx!;
    const wind = ctx.createBufferSource();
    wind.buffer = this.noiseBuf;
    wind.loop = true;
    this.windFilter = ctx.createBiquadFilter();
    this.windFilter.type = 'bandpass';
    this.windFilter.frequency.value = 500;
    this.windFilter.Q.value = 0.7;
    this.windGain = ctx.createGain();
    this.windGain.gain.value = 0;
    wind.connect(this.windFilter).connect(this.windGain).connect(this.sfx);
    wind.start();
    this.humFilter = ctx.createBiquadFilter();
    this.humFilter.type = 'lowpass';
    this.humFilter.frequency.value = 400;
    this.humGain = ctx.createGain();
    this.humGain.gain.value = 0;
    for (const [f, type] of [[55, 'sawtooth'], [110.6, 'square'], [220, 'sine']] as const) {
      const o = ctx.createOscillator();
      o.type = type;
      o.frequency.value = f;
      const g = ctx.createGain();
      g.gain.value = type === 'sine' ? 0.5 : 0.25;
      o.connect(g).connect(this.humFilter);
      o.start();
    }
    this.humFilter.connect(this.humGain).connect(this.sfx);
  }

  /** speed: m/s of the player (0 when not playing); hazard: 0..1 proximity to the nearest laser. */
  setAmbience(speed: number, hazard: number, airborne: boolean) {
    if (!this.ctx || !this.windGain || !this.humGain) return;
    const t = this.ctx.currentTime;
    const s = Math.max(0, Math.min(1, (speed - 4) / 18));
    const w = s * s * (airborne ? 0.22 : 0.13);
    this.windGain.gain.setTargetAtTime(w, t, 0.12);
    this.windFilter!.frequency.setTargetAtTime(350 + s * 1600, t, 0.15);
    const h = Math.max(0, Math.min(1, hazard));
    this.humGain.gain.setTargetAtTime(h * h * 0.09, t, 0.08);
    this.humFilter!.frequency.setTargetAtTime(250 + h * 1400, t, 0.1);
  }

  // ---------------------------------------------------------------- sfx
  private tone(type: OscillatorType, f0: number, f1: number, dur: number, vol: number, delay = 0, rev = 0.2) {
    const ctx = this.ctx;
    if (!ctx) return;
    const t = ctx.currentTime + delay;
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(f0, t);
    o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    const g = ctx.createGain();
    this.env(g, t, 0.004, vol, dur);
    o.connect(g);
    g.connect(this.sfx);
    if (rev > 0) {
      const s = ctx.createGain();
      s.gain.value = rev;
      g.connect(s).connect(this.reverbSend);
    }
    o.start(t);
    o.stop(t + dur + 0.05);
  }

  private nz(dur: number, type: BiquadFilterType, freq: number, vol: number, sweepTo?: number, delay = 0) {
    const ctx = this.ctx;
    if (!ctx) return;
    const t = ctx.currentTime + delay;
    const { f } = this.noise(t, dur, type, freq, vol, this.sfx, 1.2);
    if (sweepTo) f.frequency.exponentialRampToValueAtTime(sweepTo, t + dur);
  }

  play(name: string, p = 1) {
    if (!this.ctx || this.ctx.state !== 'running') return;
    switch (name) {
      case 'jump':
        this.tone('square', 260, 520, 0.12, 0.08, 0, 0.1);
        this.nz(0.08, 'highpass', 3000, 0.05);
        break;
      case 'doublejump':
        this.tone('sawtooth', 380, 900, 0.16, 0.07, 0, 0.3);
        this.tone('sine', 760, 1500, 0.18, 0.06, 0.02, 0.3);
        this.nz(0.14, 'bandpass', 2000, 0.06, 6000);
        break;
      case 'land':
        this.nz(0.09, 'lowpass', 600, 0.16 * p);
        this.tone('sine', 110, 50, 0.1, 0.18 * p, 0, 0);
        break;
      case 'hardland':
        this.nz(0.2, 'lowpass', 900, 0.3);
        this.tone('sine', 120, 35, 0.25, 0.35, 0, 0);
        break;
      case 'slide': {
        const now = this.ctx.currentTime;
        if (now - this.lastSlide < 0.15) return;
        this.lastSlide = now;
        this.nz(0.45, 'bandpass', 1200, 0.14, 300);
        break;
      }
      case 'collect':
        [0, 4, 7, 12].forEach((n, i) => this.tone('triangle', mtof(81 + n), mtof(81 + n), 0.16, 0.08, i * 0.05, 0.5));
        break;
      case 'checkpoint':
        [0, 7, 12].forEach((n, i) => this.tone('sine', mtof(72 + n), mtof(72 + n), 0.3, 0.1, i * 0.07, 0.6));
        this.nz(0.4, 'highpass', 5000, 0.04, 9000);
        break;
      case 'death':
        this.tone('sawtooth', 420, 40, 0.6, 0.16, 0, 0.4);
        this.nz(0.5, 'lowpass', 2000, 0.25, 100);
        this.tone('square', 90, 30, 0.5, 0.1, 0.05, 0);
        break;
      case 'complete':
        [0, 4, 7, 11, 12, 16, 19, 24].forEach((n, i) => this.tone('triangle', mtof(69 + n), mtof(69 + n), 0.5, 0.07, i * 0.07, 0.6));
        this.tone('sawtooth', mtof(45), mtof(45), 1.4, 0.06, 0, 0.5);
        break;
      case 'jumppad':
        this.tone('sine', 200, 1200, 0.35, 0.14, 0, 0.4);
        this.nz(0.3, 'bandpass', 800, 0.1, 5000);
        break;
      case 'boost':
        this.tone('sawtooth', 120, 600, 0.4, 0.08, 0, 0.3);
        this.nz(0.45, 'bandpass', 600, 0.14, 4000);
        break;
      case 'gravity':
        this.tone('sine', 900, 150, 0.6, 0.12, 0, 0.6);
        this.tone('sine', 150, 900, 0.6, 0.08, 0.05, 0.6);
        break;
      case 'bonk':
        this.tone('square', 160, 80, 0.08, 0.06, 0, 0);
        break;
      case 'ui':
        this.tone('sine', 1200, 1400, 0.05, 0.04, 0, 0.1);
        break;
      case 'hover':
        this.tone('sine', 2200, 2200, 0.025, 0.012, 0, 0);
        break;
      case 'back':
        this.tone('sine', 900, 600, 0.07, 0.04, 0, 0.1);
        break;
      case 'unlock':
        [0, 7, 12, 19].forEach((n, i) => this.tone('square', mtof(76 + n), mtof(76 + n), 0.2, 0.05, i * 0.08, 0.6));
        break;
      case 'step': {
        const now = this.ctx.currentTime;
        if (now - this.lastStep < 0.12) return;
        this.lastStep = now;
        const v = 0.5 + Math.random() * 0.5;
        this.nz(0.05, 'bandpass', 1400 + Math.random() * 900, 0.05 * p * v);
        this.tone('sine', 140 + Math.random() * 30, 60, 0.06, 0.07 * p * v, 0, 0);
        break;
      }
      case 'mantle':
        this.nz(0.22, 'bandpass', 900, 0.1, 3000);
        this.tone('sine', 180, 90, 0.12, 0.14, 0.12, 0);
        this.nz(0.08, 'lowpass', 500, 0.14, undefined, 0.12);
        break;
      case 'crack':
        this.nz(0.12, 'highpass', 2500, 0.12);
        this.nz(0.35, 'bandpass', 500, 0.1, 150, 0.05);
        this.tone('square', 90, 45, 0.25, 0.05, 0.03, 0.2);
        break;
      case 'crumble':
        this.nz(0.8, 'lowpass', 1200, 0.16 * p, 120);
        this.tone('sine', 70, 28, 0.7, 0.14 * p, 0, 0.3);
        break;
      case 'blinkwarn':
        this.tone('square', 1500, 1500, 0.05, 0.03, 0, 0);
        this.tone('square', 1500, 1500, 0.05, 0.03, 0.12, 0);
        this.tone('square', 1500, 1500, 0.05, 0.03, 0.24, 0);
        break;
      case 'respawn':
        this.tone('sine', 300, 1100, 0.35, 0.09, 0, 0.5);
        this.nz(0.4, 'bandpass', 3000, 0.05, 800);
        break;
      case 'shardnear':
        this.tone('sine', mtof(93), mtof(93), 0.3, 0.025, 0, 0.8);
        break;
      case 'countdown':
        this.tone('sine', p > 0 ? 880 : 1320, p > 0 ? 880 : 1320, p > 0 ? 0.12 : 0.35, 0.1, 0, 0.3);
        break;
    }
  }
}

export const audio = new AudioEngine();
