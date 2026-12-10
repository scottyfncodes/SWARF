/** World geometry of the machine. Everything is in world px: 820 x 1180, top-down. */
import { clamp, fbm, vnoise } from './util';

export const W = 820, H = 1180;
export const CELL = 4, GW = W / CELL, GH = H / CELL; // water grid
export const FC = 2, FW = W / FC, FH = H / FC; // grime grid

export const HOUSE = { x0: 50, y0: 150, x1: 730, y1: 862, r: 26 };
export const RIM = 14, WALL = 34;
export const FLOOR = { x0: 98, y0: 198, x1: 682, y1: 814, r: 14 };
export const BAY = { x0: 56, y0: 428, x1: 98, y1: 814 }; // exposed when the side panel is off
export const MOTOR = { x0: 104, y0: 204, x1: 316, y1: 400, r: 8 };
export const DISC = { x: 520, y: 366, r: 148, rimIn: 134, holeDist: 72, holeR: 21, hubR: 30 };
export const GUARD = { a0: (-82 * Math.PI) / 180, a1: (-6 * Math.PI) / 180, r0: 100, r1: 163 };
export const PULLEY = { x: 205, y: 690, r: 84 };
export const DRIVE = { x: 77, y: 486, r: 20 }; // small motor pulley, deep clean only
export const ROD = { ax: 140, ay: 455, bx: 500, by: 795, off: 15, r: 6.5 };
export const CARR = { x0: 536, y0: 572, x1: 676, y1: 716 };
export const SLOT = { x0: 552, y0: 630, x1: 660, y1: 648 };
export const RAILS = [{ x: 600, w: 11 }, { x: 650, w: 11 }];
export const RAIL_Y0 = 528, RAIL_Y1 = 806;
export const OUTLET = { x: 392, y: 790, r: 13 };
export const FDRAIN = { x: 86, y: 1052, s: 48 }; // floor drain centre, half size
export const MAT = { x0: 150, y0: 884, x1: 772, y1: 1152, r: 10 };
export const HOSE_END = { x: 122, y: 1040 };
export const NOZZLE_HOME = { x: 705, y: 1135 };
export const POCKETS = [
  { x: 128, y: 786, r: 36, d: 0.55 },
  { x: 654, y: 788, r: 32, d: 0.5 },
  { x: 606, y: 650, r: 54, d: 0.3 },
  { x: 372, y: 566, r: 27, d: 0.32 },
];

export const enum Zone { None, Disc, Carriage, Rods, Pulley, Floor, Hidden }
export const ZONE_NAMES = ['', 'DISC', 'CARRIAGE', 'RODS', 'PULLEY', 'FLOOR OF HOUSING', 'HIDDEN'];
export const enum Mat { Concrete, Rubber, Paint, Steel, Motor }
export const enum Up { None, Rod, Block, Guard, Bracket }
export const enum Hid { None, Pulley, Carriage }
export const enum DZ { Out, Face, Hole, Rim, Hub }

export const DN = 152; // disc-local grid, 2px cells, centred on the disc
const RL = Math.hypot(ROD.bx - ROD.ax, ROD.by - ROD.ay);
export const ROD_U = { x: (ROD.bx - ROD.ax) / RL, y: (ROD.by - ROD.ay) / RL };
export const ROD_N = { x: -ROD_U.y, y: ROD_U.x };
export const ROD_LEN = RL;
export const ROD_ANGLE = Math.atan2(ROD_U.y, ROD_U.x);

export function sdRoundRect(x: number, y: number, r: { x0: number; y0: number; x1: number; y1: number; r?: number }) {
  const rad = r.r ?? 0;
  const cx = (r.x0 + r.x1) / 2, cy = (r.y0 + r.y1) / 2;
  const qx = Math.abs(x - cx) - ((r.x1 - r.x0) / 2 - rad);
  const qy = Math.abs(y - cy) - ((r.y1 - r.y0) / 2 - rad);
  return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - rad;
}

const inRect = (x: number, y: number, r: { x0: number; y0: number; x1: number; y1: number }) =>
  x >= r.x0 && x < r.x1 && y >= r.y0 && y < r.y1;

/** Distance into the pan floor (positive inside). Accounts for the open bay. */
export function floorDepth(x: number, y: number, deep: boolean) {
  let d = -sdRoundRect(x, y, FLOOR);
  if (deep && y > BAY.y0 && y < BAY.y1 && x < FLOOR.x0 + 20) {
    d = Math.max(d, Math.min(x - BAY.x0, y - BAY.y0, BAY.y1 - y));
  }
  return d;
}

export function rodDist(x: number, y: number) {
  const px = x - ROD.ax, py = y - ROD.ay;
  const t = px * ROD_U.x + py * ROD_U.y;
  const s = px * ROD_N.x + py * ROD_N.y;
  return { t, s, d: Math.min(Math.abs(s - ROD.off), Math.abs(s + ROD.off)) };
}

export function inGuard(x: number, y: number) {
  const dx = x - DISC.x, dy = y - DISC.y;
  const r = Math.hypot(dx, dy);
  if (r < GUARD.r0 || r > GUARD.r1) return false;
  const a = Math.atan2(dy, dx);
  return a > GUARD.a0 && a < GUARD.a1;
}

export function pocketAt(x: number, y: number) {
  let v = 0;
  for (const p of POCKETS) {
    const d = Math.hypot(x - p.x, y - p.y) / p.r;
    if (d < 1) v = Math.max(v, p.d * (1 - d * d) * (1 - d * d));
  }
  return v;
}

function panHeight(x: number, y: number) {
  const cy = clamp(y, FLOOR.y0, FLOOR.y1);
  return (
    0.0065 * (FLOOR.y1 - cy) +
    0.0022 * Math.abs(x - OUTLET.x) -
    pocketAt(x, y) +
    0.07 * (fbm(x / 70, y / 70, 91, 2) - 0.5) +
    0.012 * (vnoise(x / 5, y / 5, 7) - 0.5)
  );
}

export function heightAt(x: number, y: number, deep: boolean) {
  if (sdRoundRect(x, y, HOUSE) > 0) {
    return -20 + 0.004 * Math.hypot(x - FDRAIN.x, y - FDRAIN.y) + 0.01 * (vnoise(x / 6, y / 6, 3) - 0.5);
  }
  const d = floorDepth(x, y, deep);
  let h = panHeight(x, y);
  if (d >= 0) {
    if (deep && x < FLOOR.x0) h -= 0.25;
    const od = Math.hypot(x - OUTLET.x, y - OUTLET.y);
    if (od < 22) h -= 0.6 * (1 - od / 22);
    if (sdRoundRect(x, y, MOTOR) < 0) {
      const mx = (x - (MOTOR.x0 + MOTOR.x1) / 2) / 106, my = (y - (MOTOR.y0 + MOTOR.y1) / 2) / 98;
      return h + 5 + 0.5 * (1 - mx * mx) * (1 - my * my);
    }
    const dr = Math.hypot(x - DISC.x, y - DISC.y);
    if (dr < DISC.r || inGuard(x, y)) return 7 + 0.5 * (1 - (dr * dr) / (DISC.r * DISC.r));
    const pr = Math.hypot(x - PULLEY.x, y - PULLEY.y);
    if (pr < PULLEY.r) return h + 3 + 0.4 * (1 - (pr * pr) / (PULLEY.r * PULLEY.r));
    return h;
  }
  if (d > -WALL) return h + (-d / WALL) * 6;
  const t = clamp((-d - WALL) / RIM);
  return h + 6 + 3 * (1 - Math.abs(t - 0.45) * 2);
}

export interface Layout {
  deep: boolean;
  h: Float32Array; // water grid
  pocketG: Float32Array;
  motorG: Uint8Array;
  insideG: Uint8Array;
  zone: Uint8Array; // grime grid, lower layer
  hid: Uint8Array;
  up: Uint8Array;
  mat: Uint8Array;
  disc: Uint8Array; // 1 where the cell is on the disc
  wall: Uint8Array;
  dz: Uint8Array; // disc-local zones
  dhid: Uint8Array;
}

const cache = new Map<boolean, Layout>();

export function buildLayout(deep: boolean): Layout {
  const hit = cache.get(deep);
  if (hit) return hit;
  const h = new Float32Array(GW * GH), pocketG = new Float32Array(GW * GH);
  const motorG = new Uint8Array(GW * GH), insideG = new Uint8Array(GW * GH);
  for (let gy = 0; gy < GH; gy++)
    for (let gx = 0; gx < GW; gx++) {
      const x = gx * CELL + 2, y = gy * CELL + 2, i = gy * GW + gx;
      h[i] = heightAt(x, y, deep);
      const d = floorDepth(x, y, deep);
      if (d >= 0) {
        insideG[i] = 1;
        pocketG[i] = pocketAt(x, y);
        if (sdRoundRect(x, y, MOTOR) < 0) motorG[i] = 1;
      }
    }
  const n = FW * FH;
  const zone = new Uint8Array(n), hid = new Uint8Array(n), up = new Uint8Array(n);
  const mat = new Uint8Array(n), disc = new Uint8Array(n), wall = new Uint8Array(n);
  const awayX = -0.755, awayY = -0.656; // direction from the operator past the pulley
  for (let fy = 0; fy < FH; fy++)
    for (let fx = 0; fx < FW; fx++) {
      const x = fx * FC + 1, y = fy * FC + 1, i = fy * FW + fx;
      if (sdRoundRect(x, y, HOUSE) > 0) {
        mat[i] = sdRoundRect(x, y, MAT) < 0 ? Mat.Rubber : Mat.Concrete;
        continue;
      }
      mat[i] = Mat.Paint;
      const d = floorDepth(x, y, deep);
      if (d <= -WALL) continue; // rim
      if (d < 0) {
        zone[i] = Zone.Floor;
        wall[i] = 1;
        continue;
      }
      zone[i] = Zone.Floor;
      if (sdRoundRect(x, y, MOTOR) < 0) {
        zone[i] = Zone.None;
        mat[i] = Mat.Motor;
        continue;
      }
      const dr = Math.hypot(x - DISC.x, y - DISC.y);
      if (inGuard(x, y)) {
        up[i] = Up.Guard;
        zone[i] = Zone.None;
        mat[i] = Mat.Steel;
        if (dr < DISC.r) disc[i] = 1;
        continue;
      }
      if (dr < DISC.r) {
        disc[i] = 1;
        zone[i] = Zone.None;
        mat[i] = dr > DISC.rimIn ? Mat.Rubber : Mat.Steel;
        continue;
      }
      const pdx = x - PULLEY.x, pdy = y - PULLEY.y, pr = Math.hypot(pdx, pdy);
      if (pr < PULLEY.r) {
        zone[i] = Zone.Pulley;
        mat[i] = Mat.Steel;
      } else if (pr < PULLEY.r + 26 && (pdx * awayX + pdy * awayY) / pr > 0.3) {
        zone[i] = Zone.Hidden;
        hid[i] = Hid.Pulley;
      }
      for (const r of RAILS)
        if (x >= r.x && x < r.x + r.w && y >= RAIL_Y0 && y < RAIL_Y1) {
          zone[i] = Zone.Carriage;
          mat[i] = Mat.Steel;
        }
      // under the carriage block, plus the fringe that oozes out the front and left
      if (x >= CARR.x0 - 8 && x < CARR.x1 && y >= CARR.y0 && y < CARR.y1 + 10) {
        zone[i] = Zone.Hidden;
        hid[i] = Hid.Carriage;
        mat[i] = Mat.Paint;
      }
      if (inRect(x, y, CARR) && !inRect(x, y, SLOT)) {
        up[i] = Up.Block;
        mat[i] = Mat.Steel;
      }
      const rd = rodDist(x, y);
      if (rd.d < ROD.r && rd.t > 0 && rd.t < RL) {
        up[i] = Up.Rod;
        mat[i] = Mat.Steel;
      }
      if (Math.abs(rd.s) < 31 && (Math.abs(rd.t) < 20 || Math.abs(rd.t - RL) < 20)) {
        up[i] = Up.Bracket;
        mat[i] = Mat.Steel;
      }
    }
  const dz = new Uint8Array(DN * DN), dhid = new Uint8Array(DN * DN);
  for (let j = 0; j < DN; j++)
    for (let i = 0; i < DN; i++) {
      const lx = i * 2 + 1 - DN, ly = j * 2 + 1 - DN, r = Math.hypot(lx, ly), k = j * DN + i;
      if (r >= DISC.r) continue;
      let z: number = r > DISC.rimIn ? DZ.Rim : r < DISC.hubR ? DZ.Hub : DZ.Face;
      for (let q = 0; q < 4; q++) {
        const a = Math.PI / 4 + (q * Math.PI) / 2;
        if (Math.hypot(lx - Math.cos(a) * DISC.holeDist, ly - Math.sin(a) * DISC.holeDist) < DISC.holeR) z = DZ.Hole;
      }
      dz[k] = z;
      const a = Math.atan2(ly, lx);
      if (z === DZ.Hole || (r >= GUARD.r0 && a > GUARD.a0 && a < GUARD.a1)) dhid[k] = 1;
    }
  const L: Layout = { deep, h, pocketG, motorG, insideG, zone, hid, up, mat, disc, wall, dz, dhid };
  cache.set(deep, L);
  return L;
}
