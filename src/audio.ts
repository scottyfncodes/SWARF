// SWARF audio: everything is synthesized with the Web Audio API (no samples).
// A persistent graph of looped noise + filters is built once in start(); update() only
// steers AudioParams. Bubbles and one-shots are short-lived nodes that clean themselves up.

export interface SprayAudio {
  firing: boolean;
  pattern: 0 | 1 | 2 | 3;
  intensity: number;
  steel: number;
  paint: number;
  rubber: number;
  concrete: number;
  water: number;
  gunk: number;
  sizzle: number;
}

export interface AudioFrame {
  spray: SprayAudio;
  drainFlow: number;
  floorDrainFlow: number;
  clogged: boolean;
  backup: number;
}

const MASTER = 0.85;
const ROOM = 0.016;
const LOOKAHEAD = 0.1; // s of bubble scheduling ahead of currentTime
const MAX_BUBBLES = 14;

interface Pattern {
  f: number; // hiss band centre
  q: number;
  gain: number;
  base: number; // steady part of the hiss amplitude
  grain: number; // droplet-grain part of the hiss amplitude
  whistle: number;
  body: number;
  impact: number; // how hard this pattern drives the surface
}

const PATTERNS: readonly Pattern[] = [
  { f: 6000, q: 1.7, gain: 0.42, base: 1, grain: 0, whistle: 0.45, body: 0.18, impact: 1 }, // JET
  { f: 3300, q: 0.55, gain: 0.36, base: 0.9, grain: 0.2, whistle: 0, body: 0.24, impact: 0.8 }, // FLAT
  { f: 1500, q: 0.75, gain: 0.5, base: 0.3, grain: 1.7, whistle: 0, body: 0.3, impact: 0.65 }, // SHOWER
  { f: 8600, q: 0.9, gain: 0.11, base: 1, grain: 0, whistle: 0, body: 0.03, impact: 0.12 }, // MIST
];

const c01 = (x: number): number => (x > 0 ? (x < 1 ? x : 1) : 0); // also maps NaN to 0
const rand = (a: number, b: number): number => a + Math.random() * (b - a);

// ---------------------------------------------------------------- buffers

/** Fills a loopable mono buffer; the tail is crossfaded into the head so the loop has no seam. */
function makeBuffer(ctx: BaseAudioContext, seconds: number, fill: (out: Float32Array, sr: number) => void): AudioBuffer {
  const sr = ctx.sampleRate;
  const n = Math.floor(seconds * sr);
  const fade = Math.floor(0.06 * sr);
  const raw = new Float32Array(n + fade);
  fill(raw, sr);
  const buf = ctx.createBuffer(1, n, sr);
  const d = buf.getChannelData(0);
  d.set(raw.subarray(0, n));
  for (let i = 0; i < fade; i++) {
    const t = i / fade;
    d[i] = raw[i] * Math.sqrt(t) + raw[n + i] * Math.sqrt(1 - t);
  }
  return buf;
}

function normalize(a: Float32Array, peak: number): void {
  let m = 1e-6;
  for (let i = 0; i < a.length; i++) m = Math.max(m, Math.abs(a[i]));
  const k = peak / m;
  for (let i = 0; i < a.length; i++) a[i] *= k;
}

function fillWhite(a: Float32Array): void {
  for (let i = 0; i < a.length; i++) a[i] = Math.random() * 2 - 1;
}

function fillPink(a: Float32Array): void {
  let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
  for (let i = 0; i < a.length; i++) {
    const w = Math.random() * 2 - 1;
    b0 = 0.99886 * b0 + w * 0.0555179;
    b1 = 0.99332 * b1 + w * 0.0750759;
    b2 = 0.969 * b2 + w * 0.153852;
    b3 = 0.8665 * b3 + w * 0.3104856;
    b4 = 0.55 * b4 + w * 0.5329522;
    b5 = -0.7616 * b5 - w * 0.016898;
    a[i] = b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362;
    b6 = w * 0.115926;
  }
  normalize(a, 0.9);
}

function fillBrown(a: Float32Array): void {
  let last = 0;
  for (let i = 0; i < a.length; i++) {
    last = (last + 0.02 * (Math.random() * 2 - 1)) / 1.02;
    a[i] = last;
  }
  normalize(a, 0.9);
}

/** Smooth random control signal in -1..1 (about 8 new targets per second at rate 1). */
function fillWander(a: Float32Array, sr: number): void {
  const step = Math.floor(sr / 8);
  let from = 0, to = Math.random() * 2 - 1;
  for (let i = 0; i < a.length; i++) {
    const k = i % step;
    if (k === 0) { from = to; to = Math.random() * 2 - 1; }
    const t = 0.5 - 0.5 * Math.cos((Math.PI * k) / step);
    a[i] = from + (to - from) * t;
  }
}

/** Random decaying impulses in 0..1: used as an amplitude control so noise reads as discrete droplets. */
function fillGrains(perSec: number, tau: number): (a: Float32Array, sr: number) => void {
  return (a, sr) => {
    const p = perSec / sr;
    const decay = Math.exp(-1 / (tau * sr));
    let e = 0;
    for (let i = 0; i < a.length; i++) {
      e *= decay;
      if (Math.random() < p) { const r = Math.random(); e = Math.max(e, 0.15 + 0.85 * r * r); }
      a[i] = e;
    }
  };
}

// ---------------------------------------------------------------- persistent graph

interface Graph {
  white: AudioBuffer;
  pink: AudioBuffer;
  brown: AudioBuffer;
  master: GainNode;
  sfx: GainNode;
  sprayBus: GainNode;
  hissBP: BiquadFilterNode;
  hissAmp: GainNode;
  hissGrain: GainNode;
  hissLevel: GainNode;
  whistle: GainNode;
  body: GainNode;
  impact: GainNode;
  impactShelf: BiquadFilterNode;
  steel: GainNode;
  paint: GainNode;
  rubber: GainNode;
  concrete: GainNode;
  water: GainNode;
  gunk: GainNode;
  sizzle: GainNode;
  buzz: GainNode;
  drainBed: GainNode;
  floorBed: GainNode;
  backup: GainNode;
  room: GainNode;
  drainBus: AudioNode;
  floorBus: AudioNode;
  splashBus: AudioNode;
}

function buildGraph(ctx: AudioContext): Graph {
  const white = makeBuffer(ctx, 2.7, fillWhite);
  const pink = makeBuffer(ctx, 4.1, fillPink);
  const brown = makeBuffer(ctx, 5.3, fillBrown);
  const wander = makeBuffer(ctx, 6.1, fillWander);
  const grains = makeBuffer(ctx, 4.7, fillGrains(40, 0.012));
  const crackle = makeBuffer(ctx, 3.3, fillGrains(11, 0.003));

  const gain = (v: number): GainNode => { const g = ctx.createGain(); g.gain.value = v; return g; };
  const biquad = (type: BiquadFilterType, f: number, q = 0.707, db = 0): BiquadFilterNode => {
    const b = ctx.createBiquadFilter();
    b.type = type; b.frequency.value = f; b.Q.value = q; b.gain.value = db;
    return b;
  };
  const loop = (buf: AudioBuffer, rate = 1): AudioBufferSourceNode => {
    const s = ctx.createBufferSource();
    s.buffer = buf; s.loop = true; s.playbackRate.value = rate;
    s.start(0, Math.random() * buf.duration);
    return s;
  };
  const chain = (...nodes: AudioNode[]): AudioNode => {
    for (let i = 1; i < nodes.length; i++) nodes[i - 1].connect(nodes[i]);
    return nodes[nodes.length - 1];
  };
  /** Adds a looped control buffer (scaled by depth) onto an AudioParam; returns the depth gain. */
  const mod = (buf: AudioBuffer, rate: number, depth: number, target: AudioParam): GainNode => {
    const d = gain(depth);
    loop(buf, rate).connect(d);
    d.connect(target);
    return d;
  };
  /** Gain whose value is base + depth * control: "drumming"/patter amplitude. */
  const patter = (base: number, buf: AudioBuffer, rate: number, depth: number): GainNode => {
    const g = gain(base);
    mod(buf, rate, depth, g.gain);
    return g;
  };

  const comp = ctx.createDynamicsCompressor();
  comp.threshold.value = -14; comp.knee.value = 10; comp.ratio.value = 6;
  comp.attack.value = 0.004; comp.release.value = 0.2;
  const master = gain(MASTER);
  chain(master, comp, ctx.destination);
  const sfx = gain(0.9);
  sfx.connect(master);

  const wSrc = loop(white), pSrc = loop(pink), bSrc = loop(brown);

  // --- hose: hiss band + pressure whistle + low rush of water in the nozzle
  const sprayBus = gain(0);
  sprayBus.connect(master);
  const hissBP = biquad("bandpass", 6000, 1.7);
  const hissAmp = gain(1);
  const hissGrain = mod(grains, 2.3, 0, hissAmp.gain);
  mod(wander, 0.3, 0.07, hissAmp.gain); // slow pressure breathing
  const hissLevel = gain(0);
  chain(wSrc, hissBP, biquad("highpass", 450), hissAmp, hissLevel, sprayBus);
  const whistleBP = biquad("bandpass", 7800, 45);
  mod(wander, 0.45, 160, whistleBP.frequency);
  const whistle = gain(0);
  chain(wSrc, whistleBP, whistle, sprayBus);
  const body = gain(0);
  chain(pSrc, biquad("bandpass", 320, 0.7), body, sprayBus);

  // --- impact: one sub-voice per surface, crossfaded by the surface mix
  const impact = gain(0);
  const impactShelf = biquad("highshelf", 2500, 0.707, -6);
  chain(impact, impactShelf, sprayBus);

  const steel = gain(0);
  const steelDrum = patter(0.2, grains, 1.6, 2.2);
  wSrc.connect(steelDrum);
  const ring: ReadonlyArray<readonly [number, number, number]> = [[1900, 28, 1], [2900, 36, 0.8], [4150, 42, 0.6]];
  for (const [f, q, g] of ring) chain(steelDrum, biquad("bandpass", f, q), gain(g), steel);
  chain(steelDrum, biquad("bandpass", 5200, 1.2), gain(0.05), steel); // un-pitched splash on top of the ring
  steel.connect(impact);

  const paint = gain(0);
  const paintDrum = patter(0.3, grains, 1.1, 1.8);
  pSrc.connect(paintDrum);
  chain(paintDrum, biquad("bandpass", 420, 5), paint);
  chain(paintDrum, biquad("bandpass", 790, 4), gain(0.6), paint);
  paint.connect(impact);

  const rubber = gain(0);
  chain(bSrc, patter(0.3, grains, 0.8, 2), biquad("lowpass", 350, 0.8), rubber, impact);

  const concrete = gain(0);
  chain(wSrc, patter(0.6, grains, 1.3, 0.9), biquad("bandpass", 1200, 0.8), concrete, impact);

  // --- standing water splash, sludge slurp (wandering formant), electrical sizzle
  const water = gain(0);
  chain(wSrc, patter(0.3, grains, 0.9, 1.6), biquad("bandpass", 850, 1.1), water, sprayBus);
  const gunkBP = biquad("bandpass", 460, 3.5);
  mod(wander, 1.7, 210, gunkBP.frequency);
  const gunk = gain(0);
  chain(pSrc, gunkBP, patter(0.4, grains, 0.5, 1.5), gunk, sprayBus);
  const sizzle = gain(0);
  chain(wSrc, biquad("highpass", 4500), patter(0.04, crackle, 1, 2.6), sizzle, sprayBus);
  const buzzOsc = ctx.createOscillator();
  buzzOsc.type = "sawtooth"; buzzOsc.frequency.value = 60;
  buzzOsc.start();
  const buzz = gain(0);
  chain(buzzOsc, biquad("lowpass", 520, 1.5), buzz, master);

  // --- drains: flow beds + buses that give scheduled bubbles a tube/pipe character
  const drainBed = gain(0);
  chain(pSrc, biquad("bandpass", 650, 1.4), drainBed, master);
  const floorBed = gain(0);
  chain(bSrc, biquad("bandpass", 240, 2), floorBed, master);
  const backup = gain(0);
  chain(bSrc, biquad("lowpass", 420, 0.9), patter(0.6, wander, 0.5, 0.4), backup, master);
  const drainBus = biquad("peaking", 520, 2, 6);
  drainBus.connect(master);
  const floorBus = biquad("lowpass", 900, 0.7);
  chain(floorBus, biquad("peaking", 260, 3, 9), master);
  const splashBus = gain(1);
  splashBus.connect(master);

  // --- room tone: ballast hum (120 Hz + partials) over a little compressor air
  const room = gain(ROOM);
  const hum: ReadonlyArray<readonly [OscillatorType, number, number]> = [["triangle", 120, 0.5], ["sine", 60, 0.5], ["sine", 180, 0.14], ["sine", 360, 0.05]];
  for (const [type, f, g] of hum) {
    const o = ctx.createOscillator();
    o.type = type; o.frequency.value = f;
    o.start();
    chain(o, gain(g), room);
  }
  chain(pSrc, biquad("lowpass", 260), gain(0.5), room);
  room.connect(master);

  return {
    white, pink, brown, master, sfx, sprayBus, hissBP, hissAmp, hissGrain, hissLevel, whistle, body,
    impact, impactShelf, steel, paint, rubber, concrete, water, gunk, sizzle, buzz,
    drainBed, floorBed, backup, room, drainBus, floorBus, splashBus,
  };
}

// ---------------------------------------------------------------- engine

interface NoiseShot {
  buf?: "white" | "pink" | "brown";
  type: BiquadFilterType;
  f: number;
  f1?: number; // filter sweep target
  q?: number;
  a?: number; // attack s
  d: number; // decay s
  g: number;
}

interface ToneShot {
  type?: OscillatorType;
  f: number;
  f1?: number; // pitch glide target
  a?: number;
  d: number;
  g: number;
  bp?: number; // optional resonant bandpass after the oscillator
  q?: number;
}

export class AudioEngine {
  private ctx: AudioContext | null = null;
  private g: Graph | null = null;
  private muted = false;
  private hidden = false;
  private powered = true;
  private wasFiring = false;
  private bubbles = 0;
  private next: number[] = [0, 0, 0, 0]; // next bubble time per stream: drain, floor, splash, gunk
  private last = new Map<AudioParam, number>();

  start(): void {
    try {
      if (!this.ctx) {
        const w = window as unknown as { AudioContext?: typeof AudioContext; webkitAudioContext?: typeof AudioContext };
        const Ctor = w.AudioContext ?? w.webkitAudioContext;
        if (!Ctor) return;
        const ctx = new Ctor();
        try {
          const g = buildGraph(ctx);
          if (this.muted) g.master.gain.value = 0;
          if (!this.powered) g.room.gain.value = 0;
          this.ctx = ctx;
          this.g = g;
        } catch {
          void ctx.close().catch(() => undefined);
          return;
        }
      }
      const ctx = this.ctx;
      if (ctx.state !== "running" && !this.hidden) void ctx.resume().catch(() => undefined);
      // iOS unlock: a source must be started from inside the gesture.
      const s = ctx.createBufferSource();
      s.buffer = ctx.createBuffer(1, 1, 22050);
      s.connect(ctx.destination);
      s.onended = () => s.disconnect();
      s.start(0);
    } catch {
      /* audio unavailable: stay silent */
    }
  }

  setMuted(m: boolean): void {
    this.muted = m;
    if (!this.ctx || !this.g) return;
    try { this.g.master.gain.setTargetAtTime(m ? 0 : MASTER, this.ctx.currentTime, 0.06); } catch { /* ignore */ }
  }

  setSuspended(s: boolean): void {
    this.hidden = s;
    if (!this.ctx) return;
    try {
      void (s ? this.ctx.suspend() : this.ctx.resume()).catch(() => undefined);
    } catch { /* ignore */ }
  }

  /** Not in the original spec: restores the room hum / buzz after trip() (e.g. on a new round). */
  setPower(on: boolean): void {
    this.powered = on;
    if (!this.ctx || !this.g) return;
    try {
      const p = this.g.room.gain, t = this.ctx.currentTime;
      p.cancelScheduledValues(t);
      p.setTargetAtTime(on ? ROOM : 0, t, on ? 0.4 : 0.03);
    } catch { /* ignore */ }
  }

  update(_dt: number, f: AudioFrame): void {
    const ctx = this.ctx, g = this.g;
    if (!ctx || !g || !f || !f.spray || ctx.state !== "running") return;
    try {
      const s = f.spray;
      const pat = PATTERNS[s.pattern] ?? PATTERNS[0];
      const k = c01(s.intensity);
      const firing = !!s.firing;

      this.set(g.sprayBus.gain, firing ? 1 : 0, firing ? 0.02 : 0.05);
      this.set(g.hissBP.frequency, pat.f * (0.92 + 0.16 * k));
      this.set(g.hissBP.Q, pat.q);
      this.set(g.hissAmp.gain, pat.base);
      this.set(g.hissGrain.gain, pat.grain);
      this.set(g.hissLevel.gain, pat.gain * (0.75 + 0.25 * k));
      this.set(g.whistle.gain, pat.whistle * (0.5 + 0.5 * k));
      this.set(g.body.gain, pat.body);

      // closer = louder and brighter impact
      this.set(g.impact.gain, pat.impact * (0.25 + 0.75 * k), 0.05);
      this.set(g.impactShelf.gain, -9 + 12 * k, 0.05);
      this.set(g.steel.gain, 2.4 * c01(s.steel), 0.05);
      this.set(g.paint.gain, 2.5 * c01(s.paint), 0.05);
      this.set(g.rubber.gain, 0.4 * c01(s.rubber), 0.05);
      this.set(g.concrete.gain, 0.45 * c01(s.concrete), 0.05);

      const water = c01(s.water) * (0.3 + 0.7 * pat.impact);
      const gunk = c01(s.gunk);
      const sizzle = c01(s.sizzle);
      this.set(g.water.gain, 0.5 * water, 0.06);
      this.set(g.gunk.gain, 0.8 * gunk, 0.06);
      this.set(g.sizzle.gain, 0.45 * sizzle, 0.03);
      this.set(g.buzz.gain, firing && this.powered ? 0.07 * sizzle : 0, 0.04);

      if (firing && !this.wasFiring) this.pfft(ctx.currentTime + 0.004, pat);
      this.wasFiring = firing;

      const drain = c01(f.drainFlow), floor = c01(f.floorDrainFlow), backup = c01(f.backup);
      this.set(g.drainBed.gain, (f.clogged ? 0.04 : 0.14) * drain, 0.1);
      this.set(g.floorBed.gain, 0.2 * floor, 0.1);
      this.set(g.backup.gain, 0.16 * backup, 0.15);

      if (f.clogged) {
        // strangled: sparse, low, long glugs that keep going while water is standing
        const amt = Math.max(drain, 0.6 * backup);
        this.stream(0, amt > 0.02 ? 0.8 + 1.2 * amt : 0, (t) =>
          this.bubble(t, rand(105, 190), rand(1.1, 1.3), rand(0.16, 0.3), 0.16 + 0.1 * amt, g.drainBus));
      } else {
        this.stream(0, drain > 0.02 ? 3 + 22 * drain : 0, (t) =>
          this.bubble(t, rand(320, 700 + 600 * drain), rand(1.25, 1.6), rand(0.04, 0.09), (0.05 + 0.07 * drain) * rand(0.5, 1), g.drainBus));
      }
      this.stream(1, floor > 0.02 ? 2.5 + 13 * floor : 0, (t) =>
        this.bubble(t, rand(130, 300 + 160 * floor), rand(1.2, 1.5), rand(0.07, 0.16), (0.09 + 0.09 * floor) * rand(0.5, 1), g.floorBus));
      const splash = firing ? water : 0;
      this.stream(2, splash > 0.02 ? 4 + 26 * splash : 0, (t) =>
        this.bubble(t, rand(700, 2600), rand(1.3, 1.8), rand(0.02, 0.05), 0.045 * splash * rand(0.4, 1), g.splashBus));
      const slurp = firing ? gunk : 0;
      this.stream(3, slurp > 0.02 ? 2 + 9 * slurp : 0, (t) =>
        this.bubble(t, rand(190, 480), rand(0.8, 1.4), rand(0.05, 0.11), 0.06 * slurp * rand(0.4, 1), g.splashBus));
    } catch {
      /* never throw from the frame loop */
    }
  }

  // ------------------------------------------------------------ one-shots

  tick(): void {
    this.shot((t) => {
      // pawl snap + tiny after-click, with a short steel body under it
      this.noise(t, { type: "bandpass", f: 3300, q: 3, d: 0.012, g: 0.55 });
      this.tone(t, { type: "triangle", f: 1950, f1: 1500, d: 0.028, g: 0.22 });
      this.tone(t, { f: 250, f1: 150, d: 0.045, g: 0.32 });
      this.noise(t + 0.021, { type: "bandpass", f: 4300, q: 4, d: 0.008, g: 0.22 });
      this.tone(t + 0.021, { type: "triangle", f: 2600, f1: 2200, d: 0.02, g: 0.08 });
    });
  }

  dial(): void {
    this.shot((t) => {
      this.noise(t, { type: "bandpass", f: 2200, q: 2, d: 0.01, g: 0.32 });
      this.tone(t, { type: "triangle", f: 920, f1: 700, d: 0.018, g: 0.12 });
    });
  }

  jog(): void {
    this.shot((t) => {
      this.noise(t, { buf: "brown", type: "lowpass", f: 200, f1: 90, a: 0.04, d: 0.26, g: 0.6 });
      this.noise(t, { buf: "pink", type: "bandpass", f: 520, f1: 300, q: 2.5, a: 0.05, d: 0.22, g: 0.16 });
      const c = t + 0.27;
      this.tone(c, { f: 135, f1: 68, d: 0.09, g: 0.5 });
      this.noise(c, { type: "bandpass", f: 950, q: 1.5, d: 0.016, g: 0.3 });
      this.tone(c, { f: 1460, d: 0.06, g: 0.04 });
    });
  }

  lid(open: boolean): void {
    this.shot((t) => {
      if (open) {
        this.noise(t, { type: "bandpass", f: 420, f1: 1500, q: 1.2, a: 0.14, d: 0.36, g: 0.13 }); // strut gas
        this.noise(t, { type: "highpass", f: 3500, a: 0.1, d: 0.3, g: 0.03 });
        // hinge creak: slow stick-slip pulses through a small resonance
        this.tone(t + 0.12, { type: "sawtooth", f: 36, f1: 92, a: 0.06, d: 0.26, g: 0.1, bp: 1500, q: 7 });
        this.clunk(t + 0.52, 0.45);
      } else {
        this.clunk(t, 1);
        this.clunk(t + 0.085, 0.3); // bounce
      }
    });
  }

  knock(): void {
    this.shot((t) => {
      this.noise(t, { type: "bandpass", f: 1400, q: 1.2, d: 0.035, g: 0.34 });
      this.tone(t, { f: 330, f1: 175, d: 0.05, g: 0.26 });
      const g = this.g;
      if (g) this.bubble(t + 0.03, 620, 1.5, 0.05, 0.07, g.splashBus, true);
    });
  }

  clog(): void {
    this.shot((t) => {
      const g = this.g;
      if (!g) return;
      this.noise(t, { buf: "pink", type: "bandpass", f: 620, f1: 190, q: 3, a: 0.03, d: 0.4, g: 0.3 });
      // pitch falls as the air path closes
      this.bubble(t + 0.02, 260, 0.75, 0.11, 0.3, g.drainBus, true);
      this.bubble(t + 0.16, 205, 0.72, 0.15, 0.3, g.drainBus, true);
      this.bubble(t + 0.36, 150, 0.68, 0.24, 0.32, g.drainBus, true);
    });
  }

  unclog(): void {
    this.shot((t) => {
      const g = this.g;
      if (!g) return;
      this.noise(t, { type: "bandpass", f: 260, f1: 2300, q: 2.5, a: 0.18, d: 0.75, g: 0.3 });
      this.noise(t, { buf: "pink", type: "lowpass", f: 500, a: 0.1, d: 0.8, g: 0.2 });
      this.tone(t, { f: 150, f1: 330, a: 0.02, d: 0.2, g: 0.28 }); // the plug letting go
      for (let i = 0; i < 12; i++) {
        const u = i / 11;
        this.bubble(t + 0.08 + 0.85 * u * u + rand(0, 0.03), 260 + 900 * u + rand(0, 150), 1.45, 0.07 - 0.035 * u, 0.16 - 0.08 * u, g.drainBus, true);
      }
    });
  }

  trip(): void {
    this.shot((t) => {
      for (let i = 0; i < 6; i++) {
        this.noise(t + i * 0.014 + rand(0, 0.008), { type: "highpass", f: rand(2800, 5500), d: rand(0.004, 0.012), g: rand(0.25, 0.5) });
      }
      this.tone(t, { type: "sawtooth", f: 120, d: 0.09, g: 0.16, bp: 900, q: 1 });
      const c = t + 0.1; // relay
      this.noise(c, { type: "bandpass", f: 1800, q: 1.4, d: 0.026, g: 0.95 });
      this.tone(c, { type: "square", f: 720, f1: 300, d: 0.03, g: 0.2 });
      this.tone(c, { f: 155, f1: 78, d: 0.1, g: 0.7 });
      this.powered = false;
      const g = this.g;
      if (g) {
        g.room.gain.cancelScheduledValues(t);
        g.room.gain.setTargetAtTime(0, c, 0.03);
      }
    });
  }

  flashlight(): void {
    this.shot((t) => {
      this.noise(t, { type: "bandpass", f: 2600, q: 2, d: 0.006, g: 0.12 });
      this.noise(t + 0.03, { type: "bandpass", f: 3800, q: 2.5, d: 0.009, g: 0.32 });
      this.tone(t + 0.03, { type: "triangle", f: 1350, f1: 1100, d: 0.014, g: 0.1 });
    });
  }

  outline(): void {
    this.shot((t) => {
      this.tone(t, { f: 300, f1: 215, d: 0.06, g: 0.18 });
      this.noise(t, { type: "lowpass", f: 700, d: 0.015, g: 0.1 });
    });
  }

  stamp(grade: number): void {
    this.shot((t) => {
      const q = c01((Number.isFinite(grade) ? grade : 0) / 4);
      this.tone(t, { f: 96, f1: 54, d: 0.14 + 0.06 * q, g: 0.5 + 0.28 * q });
      this.noise(t, { buf: "brown", type: "lowpass", f: 480 + 320 * q, d: 0.06, g: 0.5 + 0.2 * q });
      this.noise(t, { type: "bandpass", f: 1800, q: 0.8, d: 0.02, g: 0.12 }); // rubber on paper
      if (q > 0) this.tone(t + 0.004, { f: 190, f1: 150, d: 0.12 + 0.1 * q, g: 0.14 * q }); // desk answering back
    });
  }

  /** Score counter: one light ratchet tooth of a punch clock. */
  count(): void {
    this.shot((t) => {
      this.noise(t, { type: "bandpass", f: 4200, q: 4, d: 0.006, g: 0.16 });
      this.tone(t, { type: "triangle", f: 2400, f1: 2100, d: 0.012, g: 0.04 });
    });
  }

  /** Shop Credits landing: a stamped token dropped on a steel bench. */
  credit(): void {
    this.shot((t) => {
      this.noise(t, { type: "bandpass", f: 3000, q: 3, d: 0.01, g: 0.3 });
      this.tone(t, { f: 2093, d: 0.22, g: 0.07 });
      this.tone(t, { f: 3136, d: 0.16, g: 0.04 });
      this.tone(t + 0.07, { f: 2637, d: 0.3, g: 0.07 });
      this.tone(t + 0.07, { f: 3951, d: 0.18, g: 0.03 });
    });
  }

  /** Unlock or purchase: latch snaps, then a bright two-note ring off the part. */
  unlock(): void {
    this.shot((t) => {
      this.noise(t, { type: "bandpass", f: 1600, q: 1.5, d: 0.02, g: 0.45 });
      this.tone(t, { f: 180, f1: 110, d: 0.07, g: 0.35 });
      this.tone(t + 0.05, { f: 1568, d: 0.35, g: 0.06 });
      this.tone(t + 0.13, { f: 2349, d: 0.45, g: 0.06 });
      this.tone(t + 0.13, { f: 3520, d: 0.25, g: 0.02 });
    });
  }

  ui(): void {
    this.shot((t) => {
      this.tone(t, { f: 210, f1: 160, d: 0.035, g: 0.16 });
      this.noise(t, { type: "lowpass", f: 1200, d: 0.008, g: 0.08 });
    });
  }

  // ------------------------------------------------------------ internals

  private set(p: AudioParam, v: number, tc = 0.04): void {
    if (!this.ctx || this.last.get(p) === v) return;
    this.last.set(p, v);
    p.setTargetAtTime(v, this.ctx.currentTime, tc);
  }

  /** Runs a one-shot builder only when the context is live, and swallows any failure. */
  private shot(build: (t: number) => void): void {
    const ctx = this.ctx;
    if (!ctx || !this.g || ctx.state !== "running") return;
    try { build(ctx.currentTime + 0.005); } catch { /* ignore */ }
  }

  private env(p: AudioParam, t: number, a: number, d: number, peak: number): number {
    p.setValueAtTime(0, t);
    p.linearRampToValueAtTime(peak, t + a);
    p.exponentialRampToValueAtTime(0.0001, t + a + d);
    return t + a + d + 0.02;
  }

  private noise(t: number, o: NoiseShot): void {
    const ctx = this.ctx, g = this.g;
    if (!ctx || !g) return;
    const a = o.a ?? 0.001;
    const src = ctx.createBufferSource();
    src.buffer = g[o.buf ?? "white"];
    src.loop = true;
    const flt = ctx.createBiquadFilter();
    flt.type = o.type;
    flt.frequency.setValueAtTime(o.f, t);
    if (o.f1) flt.frequency.exponentialRampToValueAtTime(o.f1, t + a + o.d);
    flt.Q.value = o.q ?? 0.707;
    const amp = ctx.createGain();
    const end = this.env(amp.gain, t, a, o.d, o.g);
    src.connect(flt); flt.connect(amp); amp.connect(g.sfx);
    src.onended = () => { src.disconnect(); flt.disconnect(); amp.disconnect(); };
    src.start(t, Math.random() * (src.buffer.duration - 0.1));
    src.stop(end);
  }

  private tone(t: number, o: ToneShot): void {
    const ctx = this.ctx, g = this.g;
    if (!ctx || !g) return;
    const a = o.a ?? 0.001;
    const osc = ctx.createOscillator();
    osc.type = o.type ?? "sine";
    osc.frequency.setValueAtTime(o.f, t);
    if (o.f1) osc.frequency.exponentialRampToValueAtTime(o.f1, t + a + o.d);
    const amp = ctx.createGain();
    const end = this.env(amp.gain, t, a, o.d, o.g);
    let flt: BiquadFilterNode | null = null;
    if (o.bp) {
      flt = ctx.createBiquadFilter();
      flt.type = "bandpass"; flt.frequency.value = o.bp; flt.Q.value = o.q ?? 1;
      osc.connect(flt); flt.connect(amp);
    } else {
      osc.connect(amp);
    }
    amp.connect(g.sfx);
    osc.onended = () => { osc.disconnect(); flt?.disconnect(); amp.disconnect(); };
    osc.start(t);
    osc.stop(end);
  }

  /** Sheet-steel lid landing: low body, short slap, two inharmonic ring partials. */
  private clunk(t: number, k: number): void {
    this.tone(t, { f: 118, f1: 62, d: 0.14, g: 0.7 * k });
    this.noise(t, { type: "lowpass", f: 950, d: 0.05, g: 0.5 * k });
    this.tone(t, { f: 1830, d: 0.3, g: 0.035 * k });
    this.tone(t, { f: 2760, d: 0.2, g: 0.022 * k });
  }

  /** Spray onset: a short burst of pressure before the hiss settles. */
  private pfft(t: number, pat: Pattern): void {
    this.noise(t, { type: "bandpass", f: Math.min(pat.f * 0.45, 3200), f1: pat.f * 0.8, q: 0.9, a: 0.004, d: 0.07, g: 0.4 * pat.gain });
    this.noise(t, { buf: "pink", type: "lowpass", f: 600, a: 0.003, d: 0.05, g: 0.5 * pat.gain });
  }

  /** Poisson scheduler for one bubble stream, a short way ahead of the audio clock. */
  private stream(i: number, rate: number, make: (t: number) => void): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const now = ctx.currentTime;
    if (rate <= 0) { this.next[i] = now; return; }
    let t = this.next[i];
    if (t < now) t = now + Math.random() * 0.02; // frame hitch or resume: never schedule in the past
    t = Math.min(t, now + 2 / rate); // rate went up: don't wait out a long old gap
    let n = 0;
    while (t < now + LOOKAHEAD && n++ < 4) {
      make(t);
      t += Math.max(0.008, -Math.log(1 - Math.random()) / rate);
    }
    this.next[i] = t;
  }

  /** Minnaert-style bubble: sine blip, pitch glide (up as the bubble shrinks), fast decay. */
  private bubble(t: number, f: number, glide: number, dur: number, gain: number, dest: AudioNode, force = false): void {
    const ctx = this.ctx;
    if (!ctx || (!force && this.bubbles >= MAX_BUBBLES)) return;
    const osc = ctx.createOscillator();
    osc.frequency.setValueAtTime(f, t);
    osc.frequency.exponentialRampToValueAtTime(f * glide, t + dur);
    const amp = ctx.createGain();
    const end = this.env(amp.gain, t, Math.min(0.004, dur * 0.2), dur, gain);
    osc.connect(amp); amp.connect(dest);
    this.bubbles++;
    osc.onended = () => { this.bubbles--; osc.disconnect(); amp.disconnect(); };
    osc.start(t);
    osc.stop(end);
  }
}
