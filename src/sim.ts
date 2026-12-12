/**
 * The cleanup simulation: grime masks, water runoff, sediment transport and
 * redeposit, loose debris, the drain hose and the motor moisture meter.
 * Pure data, no DOM, so it runs under test.
 */
import {
  BELT, CARR, CELL, DISC, DN, DZ, FC, FDRAIN, FH, FLOOR, FW, GH, GW, Hid, HOSE_END, Layout, Mat, OUTLET, PLATE, PULLEY, RODS,
  Up, Zone, beltRun, buildLayout, pocketAt, floorDepth,
} from './geom';
import type { Shift } from './shifts';
import { clamp, fbm, hash, rng, vnoise } from './util';

export interface Pattern {
  name: string;
  power: number;
  reach: number;
  gpm: number;
  push: number;
  a0: number; as: number; b0: number; bs: number;
}
export const JET = 0, FLAT = 1, SHOWER = 2, MIST = 3;
export const PATTERNS: Pattern[] = [
  { name: 'JET', power: 1, reach: 430, gpm: 2.4, push: 0.3, a0: 7, as: 0.02, b0: 7, bs: 0.02 },
  { name: 'FLAT', power: 0.6, reach: 640, gpm: 3.2, push: 0.35, a0: 7, as: 0.02, b0: 16, bs: 0.17 },
  { name: 'SHOWER', power: 0.17, reach: 900, gpm: 4.6, push: 0.8, a0: 28, as: 0.14, b0: 28, bs: 0.14 },
  { name: 'MIST', power: 0.05, reach: 520, gpm: 0.8, push: 0, a0: 40, as: 0.2, b0: 40, bs: 0.2 },
];

/**
 * Equipment fitted for the shift (see progress.ts). Every field is a multiplier
 * on stock behaviour except flush, which is seconds; STOCK leaves the physics
 * exactly as it was.
 */
export interface Kit {
  power: number; // impact of every pattern
  reach: number; // distance before the stream loses its punch
  gpm: number; // water drawn
  fan: number; // width of the FLAT fan
  push: number; // how hard the impact shoves standing water and debris
  bite: number; // pressure needed to break paste loose (lower strips more easily)
  rinse: number; // film rinse rate
  jetRange: number; // range at which JET still lifts rust
  drain: number; // debris the drain hose takes before it clogs
  flush: number; // seconds of SHOWER on the outlet to clear a clog
}
export const STOCK: Kit = { power: 1, reach: 1, gpm: 1, fan: 1, push: 1, bite: 1, rinse: 1, jetRange: 1, drain: 1, flush: 1.5 };

export interface SprayInput {
  on: boolean;
  tx: number; ty: number; // where the water lands
  nx: number; ny: number; // nozzle tip
  hn: number; // nozzle height above the pan
  pattern: number;
  pressure?: number; // trigger squeeze 0..1, full when omitted
}

export interface SprayHit {
  on: boolean;
  a: number; b: number; ux: number; uy: number;
  d3: number; elev: number; strength: number;
  steel: number; paint: number; rubber: number; concrete: number;
  water: number; gunk: number; motor: number; blocked: number;
}

/** GRIT: loose abrasive crumbs that float. CURL: steel burr slivers that snag. */
export const GRIT = 0, CURL = 1;
export interface Debris {
  kind: number;
  x: number; y: number; vx: number; vy: number;
  rot: number; spin: number; seed: number; size: number;
  stuck: boolean; zone: number; upper: boolean; alive: boolean;
}

export interface HosePacket { s: number; kind: number; size: number }

// tuning
export const RET = 0.012; // water film held by surface tension
const K_FLOW = 0.13, SUB = 3;
const VOL = 16; // pan depth units per gallon-per-minute, per second
const EVAP = 0.004, SEEP = 0.03;
const SETTLE = 0.9, TRACE = 0.1;
const PASTE_RATE = 5, FILM_RATE = 9;
const FILM_MAX = 0.35;
const DRAIN_CAP = 110, DRAIN_CLOGGED = 3.5;
export const ELEV_PULLEY = (47 * Math.PI) / 180;
export const ELEV_HOLE = (44 * Math.PI) / 180;
export const ELEV_UNDER = (41 * Math.PI) / 180;
export const RUST_RANGE = 320;
const CX0F = (CARR.x0 / FC) | 0, CX1F = (CARR.x1 / FC) | 0, CY0F = (CARR.y0 / FC) | 0, CY1F = (CARR.y1 / FC) | 0;
/** where the belt carries the swarf off the wheel: the top of the wheel, flung back along the back run */
const FLING = (() => {
  const w = beltRun(0, 1), p = beltRun(0, 0), l = Math.hypot(p.x - w.x, p.y - w.y);
  return { x: w.x, y: w.y, dx: (p.x - w.x) / l, dy: (p.y - w.y) / l };
})();
const DIRT_LO = 0.025, DIRT_SPAN = 0.06;

export const dirtWeight = (g: number) => (g <= DIRT_LO ? 0 : g >= DIRT_LO + DIRT_SPAN ? 1 : (g - DIRT_LO) / DIRT_SPAN);

export class Sim {
  L: Layout;
  shift: Shift;
  kit: Kit;
  /** highest motor moisture reached and drain clogs this shift (for safe-operation scoring) */
  peakMoisture = 0; clogCount = 0;
  w: Float32Array; sed: Float32Array; wet: Float32Array;
  vx: Float32Array; vy: Float32Array; flux: Float32Array;
  private dw: Float32Array; private ds: Float32Array; private ax: Float32Array; private ay: Float32Array;
  paste: Float32Array; film: Float32Array; adh: Float32Array; grain: Float32Array;
  uPaste: Float32Array; uFilm: Float32Array;
  dPaste: Float32Array; dRust: Float32Array; dFilm: Float32Array;
  debris: Debris[] = [];
  packets: HosePacket[] = [];
  discAngle = 0; discFrom = 0; discTo = 0; discT = 1; discDir = 1;
  drainLoad = 0; clogged = false; flush = 0; drainFlow = 0; drainMurk = 0; floorDrainFlow = 0; backup = 0;
  moisture = 0; gallons = 0; elapsed = 0; tripped = false;
  hit: SprayHit = { on: false, a: 0, b: 0, ux: 0, uy: -1, d3: 0, elev: 1, strength: 0, steel: 0, paint: 0, rubber: 0, concrete: 0, water: 0, gunk: 0, motor: 0, blocked: 0 };
  zonePct = [0, 0, 0, 0, 0, 0, 0];
  zoneCells = [0, 0, 0, 0, 0, 0, 0];
  cleanPct = 0;
  grimeDirty = true; upperDirty = true; discDirty = true;
  events: string[] = [];
  private frame = 0;
  private rowP = new Float32Array(CY1F - CY0F);
  private rowWet = new Uint8Array(GH);
  private statRow = 0;
  private statDirty = [0, 0, 0, 0, 0, 0, 0];
  private statCells = [0, 0, 0, 0, 0, 0, 0];
  private outletCells: number[] = [];
  private fdrainCells: number[] = [];
  private hoseCell: number;
  private outletCell = ((OUTLET.y / CELL) | 0) * GW + ((OUTLET.x / CELL) | 0);

  constructor(shift: Shift, kit: Kit = STOCK) {
    this.shift = shift;
    this.kit = kit;
    const L = (this.L = buildLayout(!!shift.deep));
    const g = GW * GH, f = FW * FH, d = DN * DN;
    this.w = new Float32Array(g); this.sed = new Float32Array(g); this.wet = new Float32Array(g);
    this.vx = new Float32Array(g); this.vy = new Float32Array(g); this.flux = new Float32Array(g);
    this.dw = new Float32Array(g); this.ds = new Float32Array(g); this.ax = new Float32Array(g); this.ay = new Float32Array(g);
    this.paste = new Float32Array(f); this.film = new Float32Array(f);
    this.adh = new Float32Array(f); this.grain = new Float32Array(f);
    this.uPaste = new Float32Array(f); this.uFilm = new Float32Array(f);
    this.dPaste = new Float32Array(d); this.dRust = new Float32Array(d); this.dFilm = new Float32Array(d);
    for (let gy = 0; gy < GH; gy++)
      for (let gx = 0; gx < GW; gx++) {
        const x = gx * CELL + 2, y = gy * CELL + 2;
        if (Math.hypot(x - OUTLET.x, y - OUTLET.y) < OUTLET.r + 3) this.outletCells.push(gy * GW + gx);
        if (Math.abs(x - FDRAIN.x) < FDRAIN.s - 6 && Math.abs(y - FDRAIN.y) < FDRAIN.s - 6) this.fdrainCells.push(gy * GW + gx);
      }
    this.hoseCell = ((HOSE_END.y / CELL) | 0) * GW + ((HOSE_END.x / CELL) | 0);
    void L;
    this.seed();
    this.computeStats();
  }

  // ------------------------------------------------------------------ seeding
  private seed() {
    const { L, shift } = this;
    const t = shift.load, sd = shift.id * 101;
    const R = rng(sd + 5);
    for (let fy = 0; fy < FH; fy++)
      for (let fx = 0; fx < FW; fx++) {
        const i = fy * FW + fx, x = fx * FC + 1, y = fy * FC + 1;
        this.grain[i] = hash(fx, fy, 11);
        this.adh[i] = clamp(fbm(x / 26, y / 26, sd + 3, 2) * 1.5 - 0.25);
        const z = L.zone[i], u = L.up[i];
        if (u === Up.Rod || u === Up.Bracket) {
          const n = fbm(x / 22, y / 22, sd + 40, 2);
          const v = (n - (0.64 - 0.3 * t)) * 5;
          if (v > 0) this.uPaste[i] = Math.min(1, v) * (0.45 + 0.5 * t);
          this.uFilm[i] = 0.05 + 0.1 * t * n;
        } else if (u === Up.Block) {
          const n = fbm(x / 30, y / 30, sd + 41, 3);
          const nearRight = clamp(1 - (CARR.x1 - x) / 40);
          const v = (n + 0.3 * nearRight - (0.74 - 0.3 * t)) * 5;
          if (v > 0) this.uPaste[i] = Math.min(1, v) * (0.4 + 0.5 * t);
          this.uFilm[i] = 0.04 + 0.12 * t * n;
        } else if (u === Up.Plate) {
          // swarf paste banks up on the table either side of where the belt meets the ski
          const n = fbm(x / 24, y / 24, sd + 42, 3);
          const near = Math.exp(-(((x - DISC.x) / 190) ** 2)) * clamp(1 - (y - PLATE.y0) / 60);
          const v = (n * 0.8 + 0.55 * near - (0.78 - 0.34 * t)) * 5;
          if (v > 0) this.uPaste[i] = Math.min(1, v) * (0.4 + 0.5 * t);
          this.uFilm[i] = 0.04 + 0.1 * t * n;
        }
        if (z === Zone.None) continue;
        const n1 = fbm(x / 90, y / 90, sd, 3), n2 = fbm(x / 28, y / 28, sd + 9, 2);
        this.film[i] = 0.035 + (0.03 + 0.12 * t) * n1;
        if (L.hid[i] === Hid.Pulley) {
          const pd = (Math.hypot(x - PULLEY.x, y - PULLEY.y) - PULLEY.r) / 26;
          this.paste[i] = (0.7 + 0.5 * n2) * (0.65 + 0.35 * t) * clamp((1 - pd) * 2.4 + (n2 - 0.5) * 2.4);
          continue;
        }
        if (L.hid[i] === Hid.Clamp) {
          const fringe = x >= CARR.x1 || y < CARR.y0;
          this.paste[i] = fringe ? clamp((n2 - 0.42 + 0.25 * t) * 6) * 0.8 : (0.8 + 0.5 * n2) * (0.7 + 0.3 * t);
          continue;
        }
        if (L.wall[i]) {
          const v = (n2 - (0.74 - 0.22 * t)) * 7;
          if (v > 0) this.paste[i] = Math.min(1, v) * (0.3 + 0.4 * t);
          continue;
        }
        if (z === Zone.Pulley) {
          const pr = Math.hypot(x - PULLEY.x, y - PULLEY.y);
          const groove = 0.5 + 0.5 * Math.sin(pr * 0.7);
          const v = (n2 * 0.7 + groove * 0.3 - (0.72 - 0.34 * t)) * 5;
          if (v > 0 && pr > 18) this.paste[i] = Math.min(1, v) * (0.4 + 0.5 * t);
          continue;
        }
        const low = pocketAt(x, y) * 2;
        const front = Math.pow(clamp((y - FLOOR.y0) / (FLOOR.y1 - FLOOR.y0)), 2);
        // swarf flung off the top of the wheel where the belt leaves it
        const ax = x - FLING.x, ay = y - FLING.y;
        const along = ax * FLING.dx + ay * FLING.dy, perp = -ax * FLING.dy + ay * FLING.dx;
        const wd = 40 + 0.25 * Math.max(0, along);
        const plume = along > -30 ? Math.exp(-(perp * perp) / (wd * wd)) * Math.exp(-Math.max(0, along) / 300) : 0;
        // and dripped off the tyre all the way round
        const ring = Math.exp(-(((Math.hypot(x - DISC.x, y - DISC.y) - DISC.r) / 26) ** 2));
        const edge = clamp(1 - floorDepth(x, y, L.deep) / 16) * 0.3;
        const bay = L.deep && x > FLOOR.x1 ? 0.5 : 0;
        const field = 0.6 * low + 0.28 * front + 0.7 * plume + 0.4 * ring + edge + bay + 0.5 * (n1 - 0.5) + 0.25 * (n2 - 0.5);
        const v = (field - (0.6 - 0.44 * t)) * 2.4;
        if (v > 0) this.paste[i] = Math.min(1.2, v) * (0.5 + 0.7 * t);
      }
    // wheel: rust bloom on the face, paste packed in the holes and on the tyre under the belt
    const holeFull = [0, 1, 2, 3].map((q) => R() < 0.3 + 0.7 * t || q === 3);
    for (let j = 0; j < DN; j++)
      for (let i = 0; i < DN; i++) {
        const k = j * DN + i, z = L.dz[k];
        if (z === DZ.Out) continue;
        const lx = i * 2 + 1 - DN, ly = j * 2 + 1 - DN, r = Math.hypot(lx, ly);
        const n = fbm(lx / 34 + 9, ly / 34 + 9, sd + 60, 3);
        if (z === DZ.Hole) {
          const q = (Math.round((Math.atan2(ly, lx) - Math.PI / 4) / (Math.PI / 2)) + 4) % 4;
          if (holeFull[q]) this.dPaste[k] = 0.8 + 0.4 * n;
          continue;
        }
        if (z === DZ.Hub) continue;
        this.dFilm[k] = 0.03 + 0.1 * t * n;
        if (L.dhid[k]) {
          this.dPaste[k] = clamp((n - 0.2) * 3) * (0.7 + 0.3 * t);
          continue;
        }
        if (z === DZ.Face) {
          const rv = (n - (0.7 - 0.42 * shift.rust)) * 4;
          if (rv > 0) this.dRust[k] = Math.min(1, rv) * (0.55 + 0.45 * shift.rust);
        }
        const smear = fbm((lx / r) * 1.8 + 7, (ly / r) * 1.8 + 7 + r / 80, sd + 61, 2);
        const pv = (smear + (z === DZ.Rim ? 0.12 : 0) - (0.78 - 0.3 * t)) * 6;
        if (pv > 0) this.dPaste[k] = Math.min(1, pv) * (0.35 + 0.45 * t);
      }
    // abrasive grit and dried swarf crumbs, shed where the belt meets the table and washed toward the outlet
    const nGrit = Math.round(shift.grit * (14 + 70 * t));
    for (let n = 0, tries = 0; n < nGrit && tries < 4000; tries++) {
      const a = R() * 6.283, d = Math.sqrt(-2 * Math.log(1 - R() * 0.98)) * 60;
      const x = 396 + Math.cos(a) * d * 1.5, y = 760 + Math.sin(a) * d * 0.7;
      const i = ((y / FC) | 0) * FW + ((x / FC) | 0);
      const u = L.up[i], upper = u === Up.Plate || u === Up.Block;
      if (!upper && floorDepth(x, y, L.deep) < 4) continue;
      if (L.disc[i] || u === Up.Frame || u === Up.Bracket || L.mat[i] === Mat.Motor) continue;
      this.debris.push({ kind: GRIT, x, y, vx: 0, vy: 0, rot: R() * 6.283, spin: 0, seed: R(), size: 0.7 + R() * 0.7, stuck: true, zone: upper ? Zone.Table : L.zone[i] || Zone.Floor, upper, alive: true });
      n++;
    }
    // steel burr curls thrown off the edges, snagged on the rods and the pulley
    const nCurl = Math.round(shift.curls * (3 + 11 * t));
    for (let n = 0; n < nCurl; n++) {
      let x: number, y: number, zone: number;
      if (R() < 0.6) {
        const s = RODS[R() < 0.5 ? 0 : 1], len = Math.hypot(s.bx - s.ax, s.by - s.ay);
        const tt = 14 + R() * (len - 28), side = (R() - 0.5) * s.r * 1.4;
        x = s.ax + ((s.bx - s.ax) / len) * tt - ((s.by - s.ay) / len) * side;
        y = s.ay + ((s.by - s.ay) / len) * tt + ((s.bx - s.ax) / len) * side;
        zone = Zone.Rods;
      } else {
        const a = R() * 6.283, r = 24 + R() * 26;
        x = PULLEY.x + Math.cos(a) * r;
        y = PULLEY.y + Math.sin(a) * r;
        zone = Zone.Pulley;
      }
      this.debris.push({ kind: CURL, x, y, vx: 0, vy: 0, rot: R() * 6.283, spin: 0, seed: R(), size: 0.8 + R() * 0.6, stuck: true, zone, upper: zone === Zone.Rods, alive: true });
    }
  }

  // ------------------------------------------------------------------- spray
  private applySpray(s: SprayInput, dt: number) {
    const hit = this.hit, L = this.L;
    hit.on = s.on;
    hit.gunk = hit.motor = hit.blocked = hit.steel = hit.paint = hit.rubber = hit.concrete = hit.water = 0;
    if (!s.on) return;
    const P = PATTERNS[s.pattern], K = this.kit;
    let dx = s.tx - s.nx, dy = s.ty - s.ny;
    const dh = Math.hypot(dx, dy) || 1;
    dx /= dh; dy /= dh;
    const d3 = Math.hypot(dh, s.hn), elev = Math.atan2(s.hn, dh);
    const q = d3 / (P.reach * K.reach), fall = 1 / (1 + q * q * q);
    const a = (P.a0 + P.as * d3) / Math.max(Math.sin(elev), 0.45), b = (P.b0 + P.bs * d3) * (s.pattern === FLAT ? K.fan : 1);
    const pr = s.pressure ?? 1, gpm = P.gpm * pr * K.gpm;
    const strength = P.power * fall * pr * K.power;
    hit.a = a; hit.b = b; hit.ux = dx; hit.uy = dy; hit.d3 = d3; hit.elev = elev; hit.strength = strength;
    const soft = s.pattern >= SHOWER;
    const sumProf = (Math.PI * a * b) / (FC * FC) * (soft ? 0.775 : 0.5);
    const wadd = (gpm * VOL * dt) / sumProf;
    this.gallons += (gpm * dt) / 60;
    const filmRate = FILM_RATE * (s.pattern === MIST ? 3.5 : 1) * K.rinse * dt, pasteRate = PASTE_RATE * dt;
    const jet = s.pattern === JET;
    const rustOK = jet && d3 < RUST_RANGE * K.jetRange, holeOK = jet && elev > ELEV_HOLE;
    // a jet driven leftward into the open right side of the clamp block carries on underneath it
    const pulleyOK = elev > ELEV_PULLEY, underOK = dx < -0.3 && s.pattern <= FLAT;
    const row = this.rowP;
    let rowHit = false;
    const ca = Math.cos(this.discAngle), sa = Math.sin(this.discAngle);
    const R = Math.max(a, b);
    const fx0 = Math.max(1, ((s.tx - R) / FC) | 0), fx1 = Math.min(FW - 2, ((s.tx + R) / FC) | 0);
    const fy0 = Math.max(1, ((s.ty - R) / FC) | 0), fy1 = Math.min(FH - 2, ((s.ty + R) / FC) | 0);
    const { paste, film, adh, uPaste, uFilm, dPaste, dRust, dFilm, w, sed } = this;
    const mats = [0, 0, 0, 0, 0];
    let n = 0, removed = 0, blocked = 0, wetHit = 0;
    for (let fy = fy0; fy <= fy1; fy++) {
      const py = fy * FC + 1 - s.ty, gyo = (fy >> 1) * GW;
      for (let fx = fx0; fx <= fx1; fx++) {
        const px = fx * FC + 1 - s.tx;
        const al = (px * dx + py * dy) / a, cr = (py * dx - px * dy) / b;
        const r2 = al * al + cr * cr;
        if (r2 >= 1) continue;
        const prof = soft ? 0.55 + 0.45 * (1 - r2) : 1 - r2;
        const p = strength * prof;
        const i = fy * FW + fx, gi = gyo + (fx >> 1);
        n += prof;
        mats[L.mat[i]] += prof;
        if (w[gi] > 0.06) wetHit += prof;
        w[gi] += wadd * prof;
        const u = L.up[i];
        if (u === Up.Belt) continue;
        const thr = (0.1 + 0.22 * adh[i]) * K.bite;
        let rem = 0;
        if (u !== Up.None) {
          const pv = uPaste[i];
          if (pv > 0 && p > thr) { const d = Math.min(pv, (p - thr) * pasteRate); uPaste[i] = pv - d; rem += d * 0.5; }
          const fv = uFilm[i];
          if (fv > 0) { const d = Math.min(fv, p * filmRate); uFilm[i] = fv - d; rem += d * 0.35; }
          if (rem > 0) this.upperDirty = true;
          if (u !== Up.Rod) { sed[gi] += rem; removed += rem; continue; }
        }
        if (L.disc[i]) {
          const lx = fx * FC + 1 - DISC.x, ly = fy * FC + 1 - DISC.y;
          const di = ((lx * ca + ly * sa + DN) / 2) | 0, dj = ((-lx * sa + ly * ca + DN) / 2) | 0;
          const k = dj * DN + di, z = L.dz[k];
          if (z === DZ.Hole && !holeOK) { blocked += prof; continue; }
          const pv = dPaste[k];
          if (pv > 0 && p > thr) { const d = Math.min(pv, (p - thr) * pasteRate); dPaste[k] = pv - d; rem += d * 0.5; }
          const fv = dFilm[k];
          if (fv > 0) { const d = Math.min(fv, p * filmRate); dFilm[k] = fv - d; rem += d * 0.35; }
          const rv = dRust[k];
          if (rv > 0 && rustOK) { const d = Math.min(rv, p * 2.6 * dt); dRust[k] = rv - d; rem += d * 0.2; }
          if (rem > 0) this.discDirty = true;
          sed[gi] += rem; removed += rem;
          continue;
        }
        const hd = L.hid[i];
        if (hd === Hid.Pulley && !pulleyOK) { blocked += prof; sed[gi] += rem; continue; }
        if (hd === Hid.Clamp && underOK && fx >= CX1F - 2) { const ryi = fy - CY0F; if (ryi >= 0 && ryi < row.length && p > row[ryi]) { row[ryi] = p; rowHit = true; } }
        const pp = p;
        const pv = paste[i];
        if (pv > 0 && pp > thr) { const d = Math.min(pv, (pp - thr) * pasteRate); paste[i] = pv - d; rem += d * 0.5; }
        const fv = film[i];
        if (fv > 0) { const d = Math.min(fv, pp * filmRate); film[i] = fv - d; rem += d * 0.35; }
        if (rem > 0) { sed[gi] += rem; removed += rem; this.grimeDirty = true; }
      }
    }
    if (rowHit) {
      for (let c = 0; c < row.length; c++) {
        const p0 = row[c];
        if (p0 <= 0) continue;
        row[c] = 0;
        const fy = CY0F + c;
        for (let fx = CX1F - 1, k = 0; fx >= CX0F; fx--, k++) {
          const i = fy * FW + fx, p = p0 * (1 - (k / (CX1F - CX0F)) * 0.62), thr = (0.1 + 0.22 * adh[i]) * K.bite;
          let rem = 0;
          const pv = paste[i];
          if (pv > 0 && p > thr) { const d = Math.min(pv, (p - thr) * pasteRate); paste[i] = pv - d; rem += d * 0.5; }
          const fv = film[i];
          if (fv > 0) { const d = Math.min(fv, p * filmRate); film[i] = fv - d; rem += d * 0.35; }
          if (rem > 0) { sed[(fy >> 1) * GW + (fx >> 1)] += rem; removed += rem; this.grimeDirty = true; }
        }
      }
    }
    if (n > 0) {
      hit.steel = (mats[Mat.Steel] + mats[Mat.Motor]) / n;
      hit.paint = mats[Mat.Paint] / n;
      hit.rubber = mats[Mat.Rubber] / n;
      hit.concrete = mats[Mat.Concrete] / n;
      hit.motor = mats[Mat.Motor] / n;
      hit.blocked = blocked / n;
      hit.water = wetHit / n;
    }
    hit.gunk = clamp(removed / (dt * 60) / 3.5);
    if (hit.motor > 0) this.moisture = Math.min(1, this.moisture + hit.motor * (0.12 + P.gpm * 0.045) * dt);

    // the impact shoves standing water (and what it carries) outward
    if (P.push > 0) {
      const h = L.h, k60 = Math.min(1, dt * 60) * 0.5 * P.push * K.push;
      const gx0 = Math.max(2, ((s.tx - R) / CELL) | 0), gx1 = Math.min(GW - 3, ((s.tx + R) / CELL) | 0);
      const gy0 = Math.max(2, ((s.ty - R) / CELL) | 0), gy1 = Math.min(GH - 3, ((s.ty + R) / CELL) | 0);
      for (let gy = gy0; gy <= gy1; gy++)
        for (let gx = gx0; gx <= gx1; gx++) {
          const i = gy * GW + gx, wi = w[i];
          if (wi <= RET) continue;
          const px = gx * CELL + 2 - s.tx, py = gy * CELL + 2 - s.ty;
          const al = (px * dx + py * dy) / a, cr = (py * dx - px * dy) / b;
          const r2 = al * al + cr * cr;
          if (r2 >= 1) continue;
          const len = Math.hypot(px, py) || 1;
          const ox = Math.round((px / len) * 1.4 + dx * 0.6), oy = Math.round((py / len) * 1.4 + dy * 0.6);
          if (!ox && !oy) continue;
          const j = i + ox + oy * GW;
          if (h[j] - h[i] > 0.8) continue;
          const fr = k60 * (1 - r2);
          const m = (wi - RET) * fr, sm = sed[i] * fr;
          w[i] -= m; w[j] += m; sed[i] -= sm; sed[j] += sm;
        }
    }

    // debris: knock loose, then shove
    for (const d of this.debris) {
      if (!d.alive) continue;
      const px = d.x - s.tx, py = d.y - s.ty;
      const al = (px * dx + py * dy) / a, cr = (py * dx - px * dy) / b;
      const r2 = al * al + cr * cr;
      if (r2 >= 1) continue;
      const p = strength * (1 - r2);
      if (d.stuck) {
        if (d.kind === GRIT ? p > 0.07 : jet && p > 0.42) {
          d.stuck = false; d.upper = false;
          d.spin = (d.seed - 0.5) * 14;
          if (d.kind === CURL) this.events.push('knock');
        } else continue;
      }
      const len = Math.hypot(px, py) || 1;
      const f = (P.push * K.push * 520 + p * 380) * (1 - r2) * dt * (d.kind === GRIT ? 1.5 : 1);
      d.vx += ((px / len) * 0.7 + dx * 0.5) * f;
      d.vy += ((py / len) * 0.7 + dy * 0.5) * f;
    }
  }

  // -------------------------------------------------------------------- flow
  private flow() {
    const { w, sed, dw, ds, ax, ay, flux, rowWet } = this, h = this.L.h;
    // only rows that hold water (or border one that does) need work
    let any = false;
    for (let y = 0; y < GH; y++) {
      let wet = 0;
      for (let i = y * GW, e = i + GW; i < e; i++) if (w[i] > RET) { wet = 1; break; }
      rowWet[y] = wet;
      if (wet) any = true;
    }
    if (!any) return;
    for (let y = 1; y < GH - 1; y++) {
      if (!rowWet[y]) continue;
      let i = y * GW + 1;
      for (let x = 1; x < GW - 1; x++, i++) {
        const wi = w[i];
        if (wi <= RET + 0.0015) continue;
        const Hi = h[i] + wi;
        let d0 = Hi - h[i - 1] - w[i - 1]; if (d0 < 0) d0 = 0;
        let d1 = Hi - h[i + 1] - w[i + 1]; if (d1 < 0) d1 = 0;
        let d2 = Hi - h[i - GW] - w[i - GW]; if (d2 < 0) d2 = 0;
        let d3 = Hi - h[i + GW] - w[i + GW]; if (d3 < 0) d3 = 0;
        let d4 = Hi - h[i - GW - 1] - w[i - GW - 1]; d4 = d4 < 0 ? 0 : d4 * 0.7;
        let d5 = Hi - h[i - GW + 1] - w[i - GW + 1]; d5 = d5 < 0 ? 0 : d5 * 0.7;
        let d6 = Hi - h[i + GW - 1] - w[i + GW - 1]; d6 = d6 < 0 ? 0 : d6 * 0.7;
        let d7 = Hi - h[i + GW + 1] - w[i + GW + 1]; d7 = d7 < 0 ? 0 : d7 * 0.7;
        const sum = d0 + d1 + d2 + d3 + d4 + d5 + d6 + d7;
        if (sum <= 0) continue;
        const avail = wi - RET;
        let out = sum * K_FLOW;
        if (out > avail) out = avail;
        const k = out / sum, sk = (sed[i] / wi) * k;
        dw[i] -= out; ds[i] -= sk * sum;
        dw[i - 1] += k * d0; dw[i + 1] += k * d1; dw[i - GW] += k * d2; dw[i + GW] += k * d3;
        dw[i - GW - 1] += k * d4; dw[i - GW + 1] += k * d5; dw[i + GW - 1] += k * d6; dw[i + GW + 1] += k * d7;
        ds[i - 1] += sk * d0; ds[i + 1] += sk * d1; ds[i - GW] += sk * d2; ds[i + GW] += sk * d3;
        ds[i - GW - 1] += sk * d4; ds[i - GW + 1] += sk * d5; ds[i + GW - 1] += sk * d6; ds[i + GW + 1] += sk * d7;
        ax[i] += k * (d1 - d0 + d5 + d7 - d4 - d6);
        ay[i] += k * (d3 - d2 + d6 + d7 - d4 - d5);
        flux[i] += out;
      }
    }
    for (let y = 0; y < GH; y++) {
      if (!(rowWet[y] || (y > 0 && rowWet[y - 1]) || (y < GH - 1 && rowWet[y + 1]))) continue;
      for (let i = y * GW, e = i + GW; i < e; i++) {
        if (dw[i] !== 0) { const v = w[i] + dw[i]; w[i] = v < 0 ? 0 : v; dw[i] = 0; }
        if (ds[i] !== 0) { const v = sed[i] + ds[i]; sed[i] = v < 1e-7 ? 0 : v; ds[i] = 0; }
      }
    }
  }

  private depositAt(gi: number, dep: number) {
    const gx = gi % GW, gy = (gi / GW) | 0, L = this.L;
    const f0 = gy * 2 * FW + gx * 2;
    for (let q = 0; q < 4; q++) {
      const fi = f0 + (q & 1) + (q >> 1) * FW;
      const amt = dep * 0.25 * (0.35 + 1.3 * this.grain[fi]);
      if (L.disc[fi] && L.up[fi] !== Up.Belt) {
        const lx = (gx * 2 + (q & 1)) * FC + 1 - DISC.x, ly = (gy * 2 + (q >> 1)) * FC + 1 - DISC.y;
        const ca = Math.cos(this.discAngle), sa = Math.sin(this.discAngle);
        const k = (((-lx * sa + ly * ca + DN) / 2) | 0) * DN + (((lx * ca + ly * sa + DN) / 2) | 0);
        if (this.L.dz[k] !== DZ.Out) { this.dFilm[k] = Math.min(FILM_MAX, this.dFilm[k] + amt); this.discDirty = true; }
        continue;
      }
      let v = this.film[fi] + amt;
      if (v > FILM_MAX) { this.paste[fi] += v - FILM_MAX; v = FILM_MAX; }
      this.film[fi] = v;
    }
    this.grimeDirty = true;
  }

  private settle(dt: number) {
    const { w, sed, wet, flux, ax, ay, vx, vy, film } = this, pocket = this.L.pocketG;
    const wetDecay = dt * 0.022;
    for (let i = 0, n = GW * GH; i < n; i++) {
      let wi = w[i];
      if (wet[i] > 0) wet[i] = Math.max(0, wet[i] - wetDecay);
      if (wi <= 0) {
        if (sed[i] > 0) { this.depositAt(i, sed[i]); sed[i] = 0; }
        flux[i] = 0; ax[i] = ay[i] = 0; vx[i] = vy[i] = 0;
        continue;
      }
      const wv = wi * 45;
      if (wv > wet[i]) wet[i] = wv > 1 ? 1 : wv;
      const m = Math.min(1, flux[i] / (wi * SUB * 0.35 + 1e-4)); // 0 still .. 1 running
      let v = vx[i] + (ax[i] / (wi + 0.02) - vx[i]) * 0.35;
      vx[i] = v < 1e-4 && v > -1e-4 ? 0 : v;
      v = vy[i] + (ay[i] / (wi + 0.02) - vy[i]) * 0.35;
      vy[i] = v < 1e-4 && v > -1e-4 ? 0 : v;
      flux[i] = 0; ax[i] = ay[i] = 0;
      wi -= (EVAP + (pocket[i] > 0.02 ? SEEP : 0)) * dt;
      if (wi < 1e-5) wi = 0;
      w[i] = wi;
      const s = sed[i];
      if (s > 1e-5) {
        const rate = wi <= RET * 1.6 ? 5 : SETTLE * (1 - m) * (1 - m) + TRACE;
        const dep = wi <= 0 ? s : s * Math.min(1, rate * dt);
        sed[i] = s - dep;
        this.depositAt(i, dep);
      } else sed[i] = 0;
      // running water lifts thin film back into suspension
      if (m > 0.35 && wi > RET * 2) {
        const gx = i % GW, gy = (i / GW) | 0, f0 = gy * 2 * FW + gx * 2, k = 0.5 * m * dt;
        let lifted = 0;
        for (let q = 0; q < 4; q++) {
          const fi = f0 + (q & 1) + (q >> 1) * FW, fv = film[fi];
          if (fv > 0.002) { const d = fv * k; film[fi] = fv - d; lifted += d; }
        }
        if (lifted > 0) { sed[i] += lifted * 0.8; this.grimeDirty = true; }
      }
    }
  }

  private drains(dt: number) {
    const { w, sed } = this;
    let avail = 0;
    for (const i of this.outletCells) avail += Math.max(0, w[i] - RET);
    const cap = (this.clogged ? DRAIN_CLOGGED : DRAIN_CAP) * dt;
    const take = Math.min(avail, cap), fr = avail > 0 ? take / avail : 0;
    let sedOut = 0;
    if (fr > 0)
      for (const i of this.outletCells) {
        const m = Math.max(0, w[i] - RET) * fr, sf = w[i] > 0 ? m / w[i] : 0;
        sedOut += sed[i] * sf; sed[i] -= sed[i] * sf; w[i] -= m;
      }
    const k = Math.min(1, dt * 6);
    this.drainFlow += (clamp(take / dt / 45) - this.drainFlow) * k;
    this.drainMurk += (clamp(take > 0 ? (sedOut / take) * 1.2 : 0) - this.drainMurk) * k;
    w[this.hoseCell] += take; // the hose empties over the floor drain
    this.drainLoad = this.drainLoad * Math.exp(-dt / 4) + sedOut * 0.0045;
    if (!this.clogged && this.drainLoad > this.shift.clogLimit * this.kit.drain) {
      this.clogged = true; this.flush = 0; this.clogCount++; this.events.push('clog');
    }
    let fd = 0;
    for (const i of this.fdrainCells) { const m = w[i] * Math.min(1, dt * 7); fd += m; w[i] -= m; sed[i] *= 1 - Math.min(1, dt * 7); }
    this.floorDrainFlow += (clamp(fd / dt / 40) - this.floorDrainFlow) * k;
    this.backup += (clamp((w[this.outletCell] - 0.55) * 2) - this.backup) * Math.min(1, dt * 2);
    for (const p of this.packets) p.s += dt * (this.clogged ? 0.02 : 0.2 + 0.5 * this.drainFlow);
    if (this.packets.length && this.packets[0].s > 1) this.packets.shift();
  }

  private moveDebris(dt: number) {
    const { w, vx, vy } = this, h = this.L.h, L = this.L;
    for (const d of this.debris) {
      if (!d.alive || d.stuck) continue;
      const gx = (d.x / CELL) | 0, gy = (d.y / CELL) | 0, gi = gy * GW + gx;
      const wi = w[gi], need = d.kind === GRIT ? 0.022 : 0.05;
      if (wi > need) {
        const c = Math.min(1, dt * (d.kind === GRIT ? 9 : 5));
        d.vx += (clamp(vx[gi], -2.5, 2.5) * CELL * 60 - d.vx) * c;
        d.vy += (clamp(vy[gi], -2.5, 2.5) * CELL * 60 - d.vy) * c;
      } else {
        const fr = Math.exp(-dt * 7);
        d.vx *= fr; d.vy *= fr;
      }
      const sp = Math.hypot(d.vx, d.vy);
      if (sp > 0.5) {
        let nx = d.x + d.vx * dt, ny = d.y + d.vy * dt;
        const hi = h[gi];
        if (h[((d.y / CELL) | 0) * GW + ((nx / CELL) | 0)] - hi > 1.2) { nx = d.x; d.vx *= -0.2; }
        if (h[((ny / CELL) | 0) * GW + ((nx / CELL) | 0)] - hi > 1.2) { ny = d.y; d.vy *= -0.2; }
        d.x = nx; d.y = ny;
        d.rot += d.spin * dt * Math.min(1, sp / 80);
      }
      const od = Math.hypot(d.x - OUTLET.x, d.y - OUTLET.y);
      if (od < OUTLET.r + 2) {
        d.alive = false;
        this.packets.push({ s: 0, kind: d.kind, size: d.size });
        this.drainLoad += d.kind === GRIT ? 0.05 : 0.17;
        this.events.push('gulp');
      } else if (od < 60 && wi > need) {
        d.vx += ((OUTLET.x - d.x) / od) * 260 * dt * this.drainFlow;
        d.vy += ((OUTLET.y - d.y) / od) * 260 * dt * this.drainFlow;
      }
      const fi = ((d.y / FC) | 0) * FW + ((d.x / FC) | 0);
      d.zone = L.disc[fi] ? Zone.Disc : L.zone[fi];
    }
  }

  // ------------------------------------------------------------------- frame
  jog(dir: number) {
    if (this.discT < 1) return false;
    this.discFrom = this.discAngle;
    this.discTo = this.discAngle + (dir * Math.PI) / 2;
    this.discT = 0; this.discDir = dir;
    return true;
  }

  step(dt: number, s: SprayInput) {
    if (dt > 0.05) dt = 0.05;
    this.elapsed += dt;
    if (this.discT < 1) {
      this.discT = Math.min(1, this.discT + dt / 0.55);
      const e = this.discT, k = e * e * (3 - 2 * e);
      this.discAngle = this.discT >= 1 ? Math.round(this.discTo / (Math.PI / 2)) * (Math.PI / 2) : this.discFrom + (this.discTo - this.discFrom) * k;
      this.discDirty = true;
    }
    this.applySpray(s, dt);
    for (let n = 0; n < SUB; n++) this.flow();
    this.settle(dt);
    this.moveDebris(dt);
    this.drains(dt);
    if (this.clogged) {
      const over = s.on && s.pattern === SHOWER && Math.hypot(s.tx - OUTLET.x, s.ty - OUTLET.y) < this.hit.b * 0.8;
      this.flush = over ? this.flush + dt : Math.max(0, this.flush - dt * 0.5);
      if (this.flush > this.kit.flush) {
        this.clogged = false; this.drainLoad = 0.15; this.flush = 0; this.events.push('unclog');
      }
    }
    if (!s.on || this.hit.motor <= 0) this.moisture = Math.max(0, this.moisture - dt * 0.02);
    if (this.moisture > this.peakMoisture) this.peakMoisture = this.moisture;
    if (this.moisture >= 1 && !this.tripped) { this.tripped = true; this.events.push('trip'); }
    this.frame++;
    this.scanStats(FH / 10);
  }

  /** Dirt weight 0..1 at a disc-local cell. */
  private discDirt(k: number) {
    return dirtWeight(this.dPaste[k] + this.dFilm[k] * 1.2 + this.dRust[k] * 0.5);
  }

  /** Full recount now. */
  computeStats() {
    this.statRow = 0;
    this.scanStats(FH);
  }

  /** Zone counts are spread over several frames so the recount never hitches. */
  private scanStats(rows: number) {
    const L = this.L, dirty = this.statDirty, cells = this.statCells;
    const { paste, film, uPaste, uFilm } = this;
    if (this.statRow === 0) { dirty.fill(0); cells.fill(0); }
    const y1 = Math.min(FH, this.statRow + rows);
    for (let i = this.statRow * FW, n = y1 * FW; i < n; i++) {
      const z = L.zone[i];
      if (z) { cells[z]++; const g = paste[i] + film[i] * 1.2; if (g > DIRT_LO) dirty[z] += dirtWeight(g); }
      const u = L.up[i];
      if (u !== Up.None && u !== Up.Belt && u !== Up.Frame) {
        const zz = u === Up.Block || u === Up.Plate ? Zone.Table : Zone.Rods;
        cells[zz]++; const g = uPaste[i] + uFilm[i] * 1.2; if (g > DIRT_LO) dirty[zz] += dirtWeight(g);
      }
    }
    this.statRow = y1;
    if (y1 < FH) return;
    this.statRow = 0;
    for (let k = 0, n = DN * DN; k < n; k++) {
      const z = L.dz[k];
      if (z === DZ.Out || z === DZ.Hub) continue;
      const zz = L.dhid[k] ? Zone.Hidden : Zone.Disc;
      cells[zz]++; dirty[zz] += this.discDirt(k);
    }
    for (const d of this.debris) if (d.alive && d.zone) dirty[d.zone] += d.kind === GRIT ? 14 : 46;
    let allD = 0, allC = 0;
    const was = this.zonePct;
    const pct = [0, 0, 0, 0, 0, 0, 0];
    for (let z = 1; z <= 6; z++) {
      pct[z] = clamp(1 - dirty[z] / cells[z]) * 100;
      if (pct[z] >= 99.5 && was[z] < 99.5 && this.frame > 0) this.events.push('zone:' + z);
      // hysteresis so a zone does not chatter around the line
      if (was[z] >= 99.5 && pct[z] > 98.5 && pct[z] < 99.5) pct[z] = 99.5;
      if (z !== Zone.Hidden) { allD += dirty[z]; allC += cells[z]; }
    }
    this.zonePct = pct; this.zoneCells = cells.slice();
    this.cleanPct = clamp(1 - allD / allC) * 100;
  }

  /** World-space dirt map (grime grid) for the inspection pass. */
  dirtField(): Float32Array {
    const L = this.L, out = new Float32Array(FW * FH);
    const ca = Math.cos(this.discAngle), sa = Math.sin(this.discAngle);
    for (let fy = 0; fy < FH; fy++)
      for (let fx = 0; fx < FW; fx++) {
        const i = fy * FW + fx, u = L.up[i];
        let v = 0;
        if (u === Up.Rod || u === Up.Bracket || u === Up.Block || u === Up.Plate) v = dirtWeight(this.uPaste[i] + this.uFilm[i] * 1.2);
        if (L.zone[i]) v = Math.max(v, dirtWeight(this.paste[i] + this.film[i] * 1.2));
        else if (L.disc[i]) {
          const lx = fx * FC + 1 - DISC.x, ly = fy * FC + 1 - DISC.y;
          const k = (((-lx * sa + ly * ca + DN) / 2) | 0) * DN + (((lx * ca + ly * sa + DN) / 2) | 0);
          if (L.dz[k] !== DZ.Out && L.dz[k] !== DZ.Hub) v = this.discDirt(k);
        }
        out[i] = v;
      }
    for (const d of this.debris) {
      if (!d.alive || !d.zone) continue;
      const r = d.kind === GRIT ? 3 : 5, cx = (d.x / FC) | 0, cy = (d.y / FC) | 0;
      for (let y = -r; y <= r; y++)
        for (let x = -r; x <= r; x++)
          if (x * x + y * y <= r * r) {
            const fx = cx + x, fy = cy + y;
            if (fx >= 0 && fy >= 0 && fx < FW && fy < FH) out[fy * FW + fx] = 1;
          }
    }
    return out;
  }
}

void vnoise;
