/**
 * World geometry of the machine. Everything is in world px: 820 x 1180, top-down,
 * the operator at the bottom and the lid hinged at the back (top).
 *
 * Laid out from photos of the real belt edge grinder with its lid open: the big
 * contact wheel front right with the blue abrasive belt wrapped round its front,
 * the belt running back to a ribbed tension pulley on a lever at the back left,
 * the clamp block and its chrome shaft front left, the green C-frame and the
 * motor box at the back right, a dimpled stainless table across the front and
 * the adjuster knobs on the left wall.
 */
import { clamp, fbm, vnoise } from './util';

export const W = 820, H = 1180;
export const CELL = 4, GW = W / CELL, GH = H / CELL; // water grid
export const FC = 2, FW = W / FC, FH = H / FC; // grime grid

export const HOUSE = { x0: 50, y0: 150, x1: 730, y1: 862, r: 26 };
export const RIM = 14, WALL = 34;
export const FLOOR = { x0: 98, y0: 198, x1: 682, y1: 800, r: 14 };
/** Closing day: the right side panel is off and the chassis channel behind it shows. */
export const BAY = { x0: 682, y0: 344, x1: 724, y1: 604 };
/** dimpled stainless table across the front, where the ski rides in */
export const PLATE = { x0: HOUSE.x0, y0: 798, x1: HOUSE.x1, y1: HOUSE.y1 };
export const MOTOR = { x0: 448, y0: 176, x1: 704, y1: 340, r: 8 };
/** contact wheel: steel face with four lightening holes, rubber tyre under the belt */
export const DISC = { x: 522, y: 664, r: 168, rimIn: 154, holeDist: 70, holeR: 22, hubR: 28 };
/** ribbed tension pulley */
export const PULLEY = { x: 214, y: 276, r: 56 };
/** green C-frame: a bar from the back wall to behind the wheel, and a web across to the right wall */
export const FRAME = [
  { x0: 384, y0: HOUSE.y0 + RIM, x1: 426, y1: 500 },
  { x0: 426, y0: 472, x1: HOUSE.x1 - RIM, y1: 488 },
  { x0: 236, y0: 326, x1: 384, y1: 390 }, // shelf the pulley arm is bolted to
];
/** clamp block, sitting against the table, with the upright plate on its right */
export const CARR = { x0: 92, y0: 684, x1: 266, y1: 796 };
export const SHAFT_X = 206;
/** black plastic stop the shaft spring seats against */
export const STOP = { x0: 64, y0: 538, x1: 246, y1: 566 };
/** the rods: shaft spring behind the clamp, and the tension lever */
export const RODS = [
  { ax: SHAFT_X, ay: STOP.y1, bx: SHAFT_X, by: CARR.y0, r: 8 },
  { ax: 268, ay: 344, bx: 318, by: 506, r: 6 },
];
export const OUTLET = { x: 322, y: 782, r: 13 };
export const FDRAIN = { x: 86, y: 1052, s: 48 }; // floor drain centre, half size
export const MAT = { x0: 150, y0: 884, x1: 772, y1: 1152, r: 10 };
export const HOSE_END = { x: 122, y: 1040 };
export const NOZZLE_HOME = { x: 705, y: 1135 };
export const POCKETS = [
  { x: 128, y: 470, r: 34, d: 0.55 },
  { x: 652, y: 418, r: 30, d: 0.5 },
  { x: 318, y: 600, r: 30, d: 0.32 },
  { x: 556, y: 430, r: 24, d: 0.3 },
];

/**
 * The belt: an open loop round the wheel and the pulley. Angles are where the two
 * straight runs leave each circle; the belt hugs the wheel from WRAP0 through the
 * front round to WRAP1, the side away from the pulley.
 */
const BR1 = DISC.r - 2.5, BR2 = PULLEY.r - 2;
const BD = Math.hypot(DISC.x - PULLEY.x, DISC.y - PULLEY.y);
const BBASE = Math.atan2(DISC.y - PULLEY.y, DISC.x - PULLEY.x);
const BOFF = Math.acos((BR2 - BR1) / BD);
export const BELT = {
  r1: BR1, r2: BR2, w: 7,
  /** wheel-side angle of the back run (top right) and of the front run (left) */
  a0: BBASE - BOFF, a1: BBASE + BOFF,
  /** length of one straight run */
  run: Math.sqrt(BD * BD - (BR1 - BR2) ** 2),
};
/** Point on the belt run: 0 = back run, 1 = front run; t from pulley (0) to wheel (1). */
export function beltRun(run: number, t: number) {
  const a = run ? BELT.a1 : BELT.a0;
  const px = PULLEY.x + Math.cos(a) * BR2, py = PULLEY.y + Math.sin(a) * BR2;
  const wx = DISC.x + Math.cos(a) * BR1, wy = DISC.y + Math.sin(a) * BR1;
  return { x: px + (wx - px) * t, y: py + (wy - py) * t };
}
/** true where angle a (radians, about the wheel centre) is under the belt wrap */
export const inWrap = (a: number) => a > BELT.a0 && a < BELT.a1;

export const enum Zone { None, Disc, Table, Rods, Pulley, Floor, Hidden }
export const ZONE_NAMES = ['', 'WHEEL', 'TABLE', 'RODS', 'PULLEY', 'FLOOR OF HOUSING', 'HIDDEN'];
export const enum Mat { Concrete, Rubber, Paint, Steel, Motor }
/** parts that stand above the pan: water runs underneath, spray stops on them (except the thin rods) */
export const enum Up { None, Rod, Block, Belt, Bracket, Plate, Frame }
export const enum Hid { None, Pulley, Clamp }
export const enum DZ { Out, Face, Hole, Rim, Hub }

export const DN = 172; // disc-local grid, 2px cells, centred on the disc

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
  if (deep && y > BAY.y0 && y < BAY.y1 && x > FLOOR.x1 - 20) {
    d = Math.max(d, Math.min(BAY.x1 - x, y - BAY.y0, BAY.y1 - y));
  }
  return d;
}

/** Distance from (x, y) to rod segment s, and how far along it. */
export function segDist(x: number, y: number, s: { ax: number; ay: number; bx: number; by: number }) {
  const vx = s.bx - s.ax, vy = s.by - s.ay, len = Math.hypot(vx, vy);
  const t = ((x - s.ax) * vx + (y - s.ay) * vy) / len;
  const tc = clamp(t, 0, len);
  return { t, len, d: Math.hypot(x - (s.ax + (vx * tc) / len), y - (s.ay + (vy * tc) / len)) };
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
  const dr = Math.hypot(x - DISC.x, y - DISC.y);
  if (dr < DISC.r) return 7 + 0.5 * (1 - (dr * dr) / (DISC.r * DISC.r));
  if (d > -WALL && sdRoundRect(x, y, MOTOR) < 0) {
    const mx = (x - (MOTOR.x0 + MOTOR.x1) / 2) / 128, my = (y - (MOTOR.y0 + MOTOR.y1) / 2) / 82;
    return Math.max(h, 0) + 5 + 0.5 * (1 - mx * mx) * (1 - my * my);
  }
  if (d >= 0) {
    if (deep && x > FLOOR.x1) h -= 0.25;
    const od = Math.hypot(x - OUTLET.x, y - OUTLET.y);
    if (od < 22) h -= 0.6 * (1 - od / 22);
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
      }
      if (d > -WALL && sdRoundRect(x, y, MOTOR) < 0) motorG[i] = 1;
    }
  const n = FW * FH;
  const zone = new Uint8Array(n), hid = new Uint8Array(n), up = new Uint8Array(n);
  const mat = new Uint8Array(n), disc = new Uint8Array(n), wall = new Uint8Array(n);
  // direction from the operator past the pulley, toward the back wall
  const ox = PULLEY.x - 600, oy = PULLEY.y - 1100, ol = Math.hypot(ox, oy), awayX = ox / ol, awayY = oy / ol;
  for (let fy = 0; fy < FH; fy++)
    for (let fx = 0; fx < FW; fx++) {
      const x = fx * FC + 1, y = fy * FC + 1, i = fy * FW + fx;
      if (sdRoundRect(x, y, HOUSE) > 0) {
        mat[i] = sdRoundRect(x, y, MAT) < 0 ? Mat.Rubber : Mat.Concrete;
        continue;
      }
      mat[i] = Mat.Paint;
      // the wheel stands over everything round it, the table included
      const ddx = x - DISC.x, ddy = y - DISC.y, dr = Math.hypot(ddx, ddy);
      if (dr < DISC.r) {
        disc[i] = 1;
        mat[i] = dr > DISC.rimIn ? Mat.Rubber : Mat.Steel;
        if (dr > DISC.r - BELT.w && inWrap(Math.atan2(ddy, ddx))) up[i] = Up.Belt;
        continue;
      }
      if (y >= PLATE.y0) {
        up[i] = Up.Plate;
        mat[i] = Mat.Steel;
        continue;
      }
      const d = floorDepth(x, y, deep);
      if (d <= -WALL) continue; // rim
      if (sdRoundRect(x, y, MOTOR) < 0) {
        mat[i] = Mat.Motor;
        continue;
      }
      // behind the pulley, between it and the back wall
      const pdx = x - PULLEY.x, pdy = y - PULLEY.y, pr = Math.hypot(pdx, pdy);
      if (pr >= PULLEY.r && pr < PULLEY.r + 26 && (pdx * awayX + pdy * awayY) / pr > 0.3) {
        zone[i] = Zone.Hidden;
        hid[i] = Hid.Pulley;
        if (d < 0) wall[i] = 1;
      } else if (d < 0) {
        zone[i] = Zone.Floor;
        wall[i] = 1;
      } else if (pr < PULLEY.r) {
        zone[i] = Zone.Pulley;
        mat[i] = Mat.Steel;
      } else zone[i] = Zone.Floor;
      // under the clamp block, plus the fringe that oozes out of its open sides
      if (x >= CARR.x0 && x < CARR.x1 + 8 && y >= CARR.y0 - 8 && y < CARR.y1) {
        zone[i] = Zone.Hidden;
        hid[i] = Hid.Clamp;
      }
      if (inRect(x, y, CARR)) {
        up[i] = Up.Block;
        mat[i] = Mat.Steel;
      }
      for (const f of FRAME)
        if (inRect(x, y, f)) {
          up[i] = Up.Frame;
          zone[i] = Zone.None;
          hid[i] = Hid.None;
        }
      if (inRect(x, y, STOP)) {
        up[i] = Up.Bracket;
        mat[i] = Mat.Steel;
        if (zone[i] === Zone.Floor) zone[i] = Zone.None;
      }
      for (const s of RODS) {
        const rd = segDist(x, y, s);
        if (rd.d < s.r && rd.t > 0 && rd.t < rd.len && up[i] !== Up.Block) {
          up[i] = Up.Rod;
          mat[i] = Mat.Steel;
        }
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
      // the holes, and the tyre where the belt hides it when the wheel is at rest
      if (z === DZ.Hole || (r > DISC.r - BELT.w && inWrap(Math.atan2(ly, lx)))) dhid[k] = 1;
    }
  const L: Layout = { deep, h, pocketG, motorG, insideG, zone, hid, up, mat, disc, wall, dz, dhid };
  cache.set(deep, L);
  return L;
}
