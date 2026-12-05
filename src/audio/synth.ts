import type { Cue, SoundId } from './cues';

/**
 * Every sound in the game is made here, live, with the Web Audio API:
 * oscillators, filtered noise and envelopes. There are no audio files, so
 * there is nothing to license and nothing to download.
 *
 * Browsers only allow sound after the player has clicked or pressed a key,
 * so the audio context is created on the first such gesture.
 */

/** Pentatonic scale (C major pentatonic from G4) for card chimes and jingles. */
const SCALE = [392, 440, 523.25, 587.33, 659.25, 784, 880, 1046.5];

type Ctx = AudioContext;

export class Synth {
  private ctx: Ctx | null = null;
  private master: GainNode | null = null;
  private sfx: GainNode | null = null;
  private amb: GainNode | null = null;
  private noise: AudioBuffer | null = null;
  private birdTimer: ReturnType<typeof setTimeout> | null = null;
  private ambienceOn = false;
  /** What the world is doing (from src/world), which shapes the ambience. */
  private world = { rain: 0, night: 0, wind: 0.15, snow: 0 };
  private rainGain: GainNode | null = null;
  private surfFilter: BiquadFilterNode | null = null;
  private cricketTimer: ReturnType<typeof setTimeout> | null = null;
  private level = 0.7;
  private muted = false;

  /** Call from a user gesture. Safe to call again. Returns false where there is no Web Audio. */
  unlock(): boolean {
    if (!this.ctx) {
      const AC = typeof window === 'undefined' ? undefined : (window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext);
      if (!AC) return false;
      const ctx = new AC();
      this.ctx = ctx;
      this.master = ctx.createGain();
      // A gentle limiter so stacked sounds never clip.
      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -14;
      comp.ratio.value = 6;
      this.master.connect(comp).connect(ctx.destination);
      this.sfx = ctx.createGain();
      this.sfx.connect(this.master);
      this.amb = ctx.createGain();
      this.amb.gain.value = 0;
      this.amb.connect(this.master);
      this.noise = whiteNoise(ctx, 2);
      this.applyLevel();
      this.startAmbience();
    }
    if (this.ctx.state === 'suspended') void this.ctx.resume();
    return true;
  }

  get ready(): boolean {
    return this.ctx !== null;
  }

  /** Pause the audio clock while the tab is hidden. */
  suspend(hidden: boolean): void {
    if (!this.ctx) return;
    if (hidden) void this.ctx.suspend();
    else void this.ctx.resume();
  }

  setLevel(volume: number, muted: boolean): void {
    this.level = volume;
    this.muted = muted;
    this.applyLevel();
  }

  setAmbience(on: boolean): void {
    this.ambienceOn = on;
    if (!this.ctx || !this.amb) return;
    this.amb.gain.setTargetAtTime(on ? 0.55 : 0, this.ctx.currentTime, 0.6);
  }

  /**
   * Rain hisses, the surf rises with the wind, crickets sing at night and birds
   * only by day. Snow hushes everything: the surf goes duller and the birds and
   * crickets fall quiet.
   */
  setWorld(rain: number, night: number, wind: number, snow = 0): void {
    this.world = { rain, night, wind, snow };
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.rainGain?.gain.setTargetAtTime(rain * 0.22, t, 1.5);
    this.surfFilter?.frequency.setTargetAtTime((480 + wind * 500) * (1 - snow * 0.35), t, 2);
  }

  private applyLevel(): void {
    if (!this.ctx || !this.master) return;
    // Loudness feels logarithmic: square the slider so its middle is about half as loud.
    const g = this.muted ? 0 : this.level * this.level;
    this.master.gain.setTargetAtTime(g, this.ctx.currentTime, 0.05);
  }

  play(cues: Cue[]): void {
    if (!this.ctx || this.muted || this.level === 0) return;
    const now = this.ctx.currentTime + 0.02;
    for (const c of cues) this.sound(c.sound, now + c.delay, c.note ?? 0, c.gain ?? 1);
  }

  private sound(id: SoundId, t: number, note: number, gain: number): void {
    switch (id) {
      case 'dice':
        return this.dice(t);
      case 'card': {
        const f = SCALE[note % SCALE.length]! * 2;
        this.bell(t, f, 0.11 * gain, 0.5);
        return;
      }
      case 'build':
        this.thunk(t, 150, 0.5);
        this.knock(t + 0.005, 900, 0.12);
        return;
      case 'city':
        this.thunk(t, 110, 0.6);
        this.knock(t + 0.005, 700, 0.14);
        this.thunk(t + 0.11, 140, 0.3);
        return;
      case 'road':
        this.knock(t, 1400, 0.14);
        this.thunk(t, 240, 0.22);
        return;
      case 'yourTurn':
        this.bell(t, 659.25, 0.12, 0.9);
        this.bell(t + 0.16, 987.77, 0.12, 1.2);
        return;
      case 'robber':
        this.rumble(t, 0.32 * gain);
        return;
      case 'steal':
        this.swish(t, 700, 3200, 0.25, 0.1 * gain);
        return;
      case 'devCard':
        this.swish(t, 2500, 900, 0.18, 0.08);
        [0, 2, 4].forEach((n, i) => this.bell(t + 0.12 + i * 0.06, SCALE[n + 3]! * 2, 0.05, 0.5));
        return;
      case 'trade':
        this.bell(t, 1760, 0.07, 0.35);
        this.bell(t + 0.01, 2349, 0.05, 0.3);
        this.bell(t + 0.11, 2093, 0.07, 0.4);
        return;
      case 'award':
        [0, 2, 4, 5].forEach((n, i) => this.bell(t + i * 0.09, SCALE[n]! * 2, 0.08 * gain, 0.8));
        return;
      case 'win':
        [0, 2, 4, 5, 7].forEach((n, i) => this.bell(t + i * 0.12, SCALE[n]!, 0.12, 1.4));
        [0, 2, 4].forEach((n) => this.bell(t + 0.7, SCALE[n]!, 0.08, 2.5));
        return;
      case 'discard':
        this.bell(t, 440, 0.08, 0.5);
        this.bell(t + 0.14, 330, 0.08, 0.7);
        return;
      case 'click':
        this.knock(t, 2200, 0.035);
        return;
    }
  }

  // --- building blocks ---------------------------------------------------

  private env(t: number, peak: number, attack: number, decay: number): GainNode {
    const ctx = this.ctx!;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(peak, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
    g.connect(this.sfx!);
    return g;
  }

  private noiseSource(t: number, dur: number): AudioBufferSourceNode {
    const src = this.ctx!.createBufferSource();
    src.buffer = this.noise;
    src.start(t, Math.random() * Math.max(0, 2 - dur), dur);
    return src;
  }

  /** A soft bell: a sine with a quieter inharmonic partial that dies first. */
  private bell(t: number, f: number, peak: number, decay: number): void {
    const ctx = this.ctx!;
    const g = this.env(t, peak, 0.004, decay);
    const o = ctx.createOscillator();
    o.type = 'sine';
    o.frequency.value = f;
    o.connect(g);
    const g2 = this.env(t, peak * 0.35, 0.002, decay * 0.35);
    const o2 = ctx.createOscillator();
    o2.type = 'sine';
    o2.frequency.value = f * 2.76;
    o2.connect(g2);
    for (const x of [o, o2]) {
      x.start(t);
      x.stop(t + decay + 0.1);
    }
  }

  /** Wooden thud: a sine that drops in pitch, like a piece set down on a board. */
  private thunk(t: number, f: number, peak: number): void {
    const ctx = this.ctx!;
    const g = this.env(t, peak, 0.003, 0.16);
    const o = ctx.createOscillator();
    o.type = 'sine';
    o.frequency.setValueAtTime(f, t);
    o.frequency.exponentialRampToValueAtTime(f * 0.45, t + 0.12);
    o.connect(g);
    o.start(t);
    o.stop(t + 0.25);
  }

  /** A short filtered tick of noise: the attack of wood on wood. */
  private knock(t: number, f: number, peak: number): void {
    const ctx = this.ctx!;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = f;
    bp.Q.value = 2.5;
    bp.connect(this.env(t, peak, 0.001, 0.035));
    this.noiseSource(t, 0.06).connect(bp);
  }

  /** Two dice rattling and settling: hits come quicker and softer as they come to rest. */
  private dice(t: number): void {
    for (const [die, start] of [
      [0, 0.05],
      [1, 0.11],
    ] as const) {
      let at = t + start;
      let gap = 0.11 + Math.random() * 0.03;
      for (let n = 0; n < 7; n++) {
        const soft = 1 - n / 8;
        this.knock(at, 1800 + Math.random() * 1600 + die * 300, 0.22 * soft);
        this.knock(at + 0.004, 600 + Math.random() * 300, 0.1 * soft);
        at += gap;
        gap *= 0.78;
      }
    }
  }

  /** The bandit: a low growl swelling under a dark noise rumble. */
  private rumble(t: number, peak: number): void {
    const ctx = this.ctx!;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(220, t);
    lp.frequency.linearRampToValueAtTime(500, t + 0.35);
    lp.frequency.exponentialRampToValueAtTime(120, t + 1.1);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(peak, t + 0.25);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 1.2);
    lp.connect(g).connect(this.sfx!);
    for (const f of [55, 82.4]) {
      const o = ctx.createOscillator();
      o.type = 'sawtooth';
      o.frequency.value = f;
      o.connect(lp);
      o.start(t);
      o.stop(t + 1.3);
    }
    this.noiseSource(t, 1.3).connect(lp);
  }

  /** A card slid across the table: noise swept through a band filter. */
  private swish(t: number, from: number, to: number, dur: number, peak: number): void {
    const ctx = this.ctx!;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.Q.value = 1.2;
    bp.frequency.setValueAtTime(from, t);
    bp.frequency.exponentialRampToValueAtTime(to, t + dur);
    bp.connect(this.env(t, peak, dur * 0.4, dur * 0.8));
    this.noiseSource(t, dur * 1.4).connect(bp);
  }

  // --- ambience ----------------------------------------------------------

  /** Surf on the shore, rising and falling, and now and then a bird. */
  private startAmbience(): void {
    const ctx = this.ctx!;
    const surf = ctx.createBufferSource();
    surf.buffer = this.noise;
    surf.loop = true;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 520;
    const swell = ctx.createGain();
    swell.gain.value = 0.16;
    // Two slow, unrelated swells, so the waves never repeat exactly.
    for (const [hz, depth] of [
      [0.11, 0.1],
      [0.047, 0.06],
    ] as const) {
      const lfo = ctx.createOscillator();
      lfo.frequency.value = hz;
      const d = ctx.createGain();
      d.gain.value = depth;
      lfo.connect(d).connect(swell.gain);
      lfo.start();
    }
    // Foam: the same noise, high and thin, riding the same swell.
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 3500;
    const foam = ctx.createGain();
    foam.gain.value = 0.12;
    this.surfFilter = lp;
    surf.connect(lp).connect(swell);
    surf.connect(hp).connect(foam).connect(swell);
    swell.connect(this.amb!);
    surf.start();
    // Rain: the same noise, band-limited to a soft hiss, faded in and out with the weather.
    const rainHp = ctx.createBiquadFilter();
    rainHp.type = 'highpass';
    rainHp.frequency.value = 1400;
    const rainLp = ctx.createBiquadFilter();
    rainLp.type = 'lowpass';
    rainLp.frequency.value = 7000;
    this.rainGain = ctx.createGain();
    this.rainGain.gain.value = 0;
    surf.connect(rainHp).connect(rainLp).connect(this.rainGain).connect(this.amb!);
    this.setAmbience(this.ambienceOn);
    this.setWorld(this.world.rain, this.world.night, this.world.wind, this.world.snow);
    this.scheduleBird();
    this.scheduleCricket();
  }

  private scheduleCricket(): void {
    this.cricketTimer = setTimeout(
      () => {
        const w = this.world;
        if (this.ctx && this.ctx.state === 'running' && this.ambienceOn && w.night > 0.5 && w.rain < 0.3 && w.snow < 0.3) this.cricket(this.ctx.currentTime + 0.05);
        this.scheduleCricket();
      },
      700 + Math.random() * 900,
    );
  }

  /** A cricket: a quick burst of three or four high pulses. */
  private cricket(t: number): void {
    const ctx = this.ctx!;
    const f = 4300 + Math.random() * 500;
    const n = 3 + Math.floor(Math.random() * 2);
    for (let i = 0; i < n; i++) {
      const at = t + i * 0.045;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0, at);
      g.gain.linearRampToValueAtTime(0.012, at + 0.008);
      g.gain.exponentialRampToValueAtTime(0.0001, at + 0.03);
      g.connect(this.amb!);
      const o = ctx.createOscillator();
      o.type = 'sine';
      o.frequency.value = f;
      o.connect(g);
      o.start(at);
      o.stop(at + 0.04);
    }
  }

  private scheduleBird(): void {
    this.birdTimer = setTimeout(
      () => {
        const w = this.world;
        if (this.ctx && this.ctx.state === 'running' && this.ambienceOn && w.night < 0.5 && w.rain < 0.3 && w.snow < 0.3) this.bird(this.ctx.currentTime + 0.05);
        this.scheduleBird();
      },
      6000 + Math.random() * 12000,
    );
  }

  /** A small songbird: two to four quick upward chirps. */
  private bird(t: number): void {
    const ctx = this.ctx!;
    const n = 2 + Math.floor(Math.random() * 3);
    const base = 2600 + Math.random() * 900;
    for (let i = 0; i < n; i++) {
      const at = t + i * (0.09 + Math.random() * 0.04);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0, at);
      g.gain.linearRampToValueAtTime(0.025, at + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, at + 0.07);
      g.connect(this.amb!);
      const o = ctx.createOscillator();
      o.type = 'sine';
      o.frequency.setValueAtTime(base, at);
      o.frequency.exponentialRampToValueAtTime(base * 1.45, at + 0.05);
      o.connect(g);
      o.start(at);
      o.stop(at + 0.09);
    }
  }

  dispose(): void {
    if (this.birdTimer) clearTimeout(this.birdTimer);
    if (this.cricketTimer) clearTimeout(this.cricketTimer);
    void this.ctx?.close();
    this.ctx = null;
  }
}

function whiteNoise(ctx: Ctx, seconds: number): AudioBuffer {
  const buf = ctx.createBuffer(1, Math.floor(ctx.sampleRate * seconds), ctx.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  return buf;
}
